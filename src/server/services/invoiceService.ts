import { Prisma, type JobStatus } from '@prisma/client';
import { prisma } from '../db';
import { authorize, type Actor } from '../auth/permissions';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { calculateTotals, DEFAULT_TAX_RATE, lineTotal } from '../domain/money';
import { workshopYear } from '../domain/time';
import { invoiceListQuerySchema, issueInvoiceSchema, parse, voidInvoiceSchema } from '../validation';
import { audit } from './auditService';

/**
 * Reserves the next invoice number for the given year. The counter row is
 * locked with SELECT ... FOR UPDATE, so concurrent invoice issuing produces
 * a gap-free, duplicate-free sequence (INV-2026-000001, INV-2026-000002, ...).
 */
async function nextInvoiceNumber(tx: Prisma.TransactionClient, year: number): Promise<string> {
  await tx.$executeRaw`INSERT INTO invoice_counters (year, last_number) VALUES (${year}, 0) ON CONFLICT (year) DO NOTHING`;
  const [row] = await tx.$queryRaw<{ last_number: number }[]>`
    SELECT last_number FROM invoice_counters WHERE year = ${year} FOR UPDATE`;
  const next = row.last_number + 1;
  await tx.$executeRaw`UPDATE invoice_counters SET last_number = ${next} WHERE year = ${year}`;
  return `INV-${year}-${String(next).padStart(6, '0')}`;
}

/**
 * Issues an invoice for a completed job in a single ACID transaction.
 *
 * Concurrency: the job row is locked with SELECT ... FOR UPDATE (pessimistic
 * lock). A technician updating the same job at the same moment blocks until
 * this transaction finishes; their update then fails the version check and
 * they receive 409 Conflict. Either the invoice reflects exactly the final
 * state of the job, or the invoice is rejected - never a mix of both.
 */
export async function issueInvoice(actor: Actor, jobId: string, input: unknown) {
  authorize(actor, 'invoice:issue');
  const { version, taxRate } = parse(issueInvoiceSchema, input);

  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<{ id: string; status: JobStatus; version: number; location_id: string }[]>`
      SELECT id, status, version, location_id FROM service_jobs WHERE id = ${jobId}::uuid FOR UPDATE`;
    const row = locked[0];
    if (!row || row.location_id !== actor.locationId) throw new NotFoundError('Service job');
    if (row.status === 'INVOICED') throw new ConflictError('This job has already been invoiced', 'ALREADY_INVOICED');
    if (row.status !== 'COMPLETED') {
      throw new ConflictError(`Only completed jobs can be invoiced (current status: ${row.status})`, 'INVALID_STATE');
    }
    if (row.version !== version) {
      throw new ConflictError(
        'This job was modified after you loaded it. Reload to review the latest items before invoicing.',
        'VERSION_CONFLICT',
      );
    }

    const job = await tx.serviceJob.findUniqueOrThrow({
      where: { id: jobId },
      include: { lineItems: { orderBy: { createdAt: 'asc' } }, vehicle: { include: { customer: true } } },
    });
    if (job.lineItems.length === 0) throw new ValidationError('Cannot invoice a job without line items');

    const totals = calculateTotals(job.lineItems, taxRate ?? DEFAULT_TAX_RATE);
    const number = await nextInvoiceNumber(tx, workshopYear());

    const invoice = await tx.invoice.create({
      data: {
        number,
        jobId,
        issuedById: actor.id,
        customerName: job.vehicle.customer.fullName,
        vehiclePlate: job.vehicle.plate,
        subtotal: totals.subtotal,
        taxRate: totals.taxRate,
        taxAmount: totals.taxAmount,
        total: totals.total,
        lines: {
          create: job.lineItems.map(li => ({
            type: li.type,
            description: li.description,
            quantity: li.quantity,
            unitPrice: li.unitPrice,
            lineTotal: lineTotal(li),
          })),
        },
      },
    });

    await tx.serviceJob.update({
      where: { id: jobId },
      data: { status: 'INVOICED', version: { increment: 1 } },
    });
    await tx.jobStatusHistory.create({
      data: { jobId, fromStatus: 'COMPLETED', toStatus: 'INVOICED', changedById: actor.id },
    });
    await audit(tx, actor, 'invoice.issue', 'Invoice', invoice.id, { number, jobId, total: totals.total.toString() });
    return invoice;
  });
}

export async function listInvoices(actor: Actor, query: unknown) {
  authorize(actor, 'invoice:read');
  const { search, status, page, pageSize } = parse(invoiceListQuerySchema, query);

  const where: Prisma.InvoiceWhereInput = {
    job: { locationId: actor.locationId },
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { number: { contains: search.toUpperCase() } },
            { customerName: { contains: search, mode: 'insensitive' } },
            { vehiclePlate: { contains: search.toUpperCase() } },
          ],
        }
      : {}),
  };

  const [items, total, summary] = await prisma.$transaction([
    prisma.invoice.findMany({
      where,
      orderBy: { issuedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { job: { select: { jobNumber: true } }, _count: { select: { lines: true } } },
    }),
    prisma.invoice.count({ where }),
    prisma.invoice.groupBy({
      by: ['status'],
      where: { job: { locationId: actor.locationId } },
      orderBy: { status: 'asc' },
      _sum: { total: true },
      _count: { _all: true },
    }),
  ]);

  return { items, total, page, pageSize, summary };
}

export async function getInvoice(actor: Actor, id: string) {
  authorize(actor, 'invoice:read');
  const invoice = await prisma.invoice.findFirst({
    where: { id, job: { locationId: actor.locationId } },
    include: {
      lines: true,
      issuedBy: { select: { fullName: true } },
      job: { select: { id: true, jobNumber: true, description: true, mileage: true, vehicle: { include: { customer: true } } } },
    },
  });
  if (!invoice) throw new NotFoundError('Invoice');
  return invoice;
}

/** Invoices are immutable; the only allowed changes are status transitions. */
export async function markInvoicePaid(actor: Actor, id: string) {
  authorize(actor, 'invoice:markPaid');
  return prisma.$transaction(async tx => {
    await getScopedInvoice(tx, actor, id);
    const { count } = await tx.invoice.updateMany({
      where: { id, status: 'ISSUED' },
      data: { status: 'PAID', paidAt: new Date() },
    });
    if (count === 0) throw new ConflictError('Only issued invoices can be marked as paid', 'INVALID_STATE');
    await audit(tx, actor, 'invoice.pay', 'Invoice', id);
    return { id, status: 'PAID' as const };
  });
}

/**
 * Voids an unpaid invoice (e.g. it was issued by mistake). The invoice is kept
 * for the audit trail and the job returns to COMPLETED so it can be corrected
 * and invoiced again under a new number.
 */
export async function voidInvoice(actor: Actor, id: string, input: unknown) {
  authorize(actor, 'invoice:void');
  const { reason } = parse(voidInvoiceSchema, input);
  return prisma.$transaction(async tx => {
    const invoice = await getScopedInvoice(tx, actor, id);
    const { count } = await tx.invoice.updateMany({
      where: { id, status: 'ISSUED' },
      data: { status: 'VOID', voidedAt: new Date() },
    });
    if (count === 0) throw new ConflictError('Only unpaid issued invoices can be voided', 'INVALID_STATE');

    // The voided invoice is kept for the audit trail; the job is reopened so
    // it can be corrected and invoiced again under a new number.
    await tx.serviceJob.update({
      where: { id: invoice.jobId },
      data: { status: 'COMPLETED', version: { increment: 1 } },
    });
    await tx.jobStatusHistory.create({
      data: { jobId: invoice.jobId, fromStatus: 'INVOICED', toStatus: 'COMPLETED', changedById: actor.id },
    });
    await audit(tx, actor, 'invoice.void', 'Invoice', id, { reason });
    return { id, status: 'VOID' as const };
  });
}

async function getScopedInvoice(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const invoice = await tx.invoice.findFirst({
    where: { id, job: { locationId: actor.locationId } },
    select: { id: true, jobId: true, status: true },
  });
  if (!invoice) throw new NotFoundError('Invoice');
  return invoice;
}
