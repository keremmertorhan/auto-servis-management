import { Prisma, type JobStatus } from '@prisma/client';
import { prisma } from '../db';
import { authorize, can, type Actor } from '../auth/permissions';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { canTransition, isEditable } from '../domain/jobStatus';
import { sumLines } from '../domain/money';
import {
  addLineItemSchema, assignSchema, changeStatusSchema, createJobSchema,
  jobListQuerySchema, parse, removeLineItemSchema,
} from '../validation';
import { audit } from './auditService';

const jobListInclude = {
  vehicle: { select: { id: true, plate: true, brand: true, model: true, customer: { select: { id: true, fullName: true } } } },
  technician: { select: { id: true, fullName: true } },
  lineItems: { select: { quantity: true, unitPrice: true } },
} satisfies Prisma.ServiceJobInclude;

/** Jobs are always scoped to the actor's workshop location. */
function scopedWhere(actor: Actor, extra: Prisma.ServiceJobWhereInput = {}): Prisma.ServiceJobWhereInput {
  return { locationId: actor.locationId, ...extra };
}

export async function listJobs(actor: Actor, query: unknown) {
  authorize(actor, 'job:read');
  const { search, status, page, pageSize } = parse(jobListQuerySchema, query);

  const filters: Prisma.ServiceJobWhereInput[] = [];
  if (status) filters.push({ status });
  if (search) {
    const asNumber = Number(search.replace(/^#/, ''));
    filters.push({
      OR: [
        { vehicle: { plate: { contains: search.toUpperCase() } } },
        { vehicle: { customer: { fullName: { contains: search, mode: 'insensitive' } } } },
        { description: { contains: search, mode: 'insensitive' } },
        ...(Number.isInteger(asNumber) && asNumber > 0 ? [{ jobNumber: asNumber }] : []),
      ],
    });
  }
  const where = scopedWhere(actor, filters.length ? { AND: filters } : {});

  const [items, total, statusCounts] = await prisma.$transaction([
    prisma.serviceJob.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: jobListInclude,
    }),
    prisma.serviceJob.count({ where }),
    prisma.serviceJob.groupBy({
      by: ['status'],
      where: scopedWhere(actor),
      orderBy: { status: 'asc' },
      _count: { _all: true },
    }),
  ]);

  return {
    items: items.map(({ lineItems, ...job }) => ({ ...job, estimatedTotal: sumLines(lineItems) })),
    total,
    page,
    pageSize,
    statusCounts: Object.fromEntries(
      statusCounts.map(s => [s.status, (s._count as { _all: number })._all]),
    ) as Partial<Record<JobStatus, number>>,
  };
}

export async function getJob(actor: Actor, id: string) {
  authorize(actor, 'job:read');
  const job = await prisma.serviceJob.findFirst({
    where: scopedWhere(actor, { id }),
    include: {
      vehicle: { include: { customer: true } },
      technician: { select: { id: true, fullName: true } },
      createdBy: { select: { id: true, fullName: true } },
      lineItems: { orderBy: { createdAt: 'asc' } },
      statusHistory: {
        orderBy: { changedAt: 'asc' },
        include: { changedBy: { select: { fullName: true, role: true } } },
      },
      invoices: {
        where: { status: { not: 'VOID' } },
        select: { id: true, number: true, status: true, total: true },
        take: 1,
      },
    },
  });
  if (!job) throw new NotFoundError('Service job');
  const { invoices, ...rest } = job;
  return {
    ...rest,
    estimatedTotal: sumLines(job.lineItems),
    invoice: can(actor.role, 'invoice:read') ? invoices[0] ?? null : null,
  };
}

export async function createJob(actor: Actor, input: unknown) {
  authorize(actor, 'job:create');
  const data = parse(createJobSchema, input);

  return prisma.$transaction(async tx => {
    const vehicle = await tx.vehicle.findUnique({ where: { id: data.vehicleId }, select: { id: true } });
    if (!vehicle) throw new NotFoundError('Vehicle');
    if (data.technicianId) await assertTechnician(tx, actor, data.technicianId);

    const job = await tx.serviceJob.create({
      data: {
        vehicleId: data.vehicleId,
        description: data.description,
        mileage: data.mileage,
        technicianId: data.technicianId ?? null,
        locationId: actor.locationId,
        createdById: actor.id,
      },
    });
    await tx.jobStatusHistory.create({
      data: { jobId: job.id, fromStatus: null, toStatus: 'PENDING', changedById: actor.id },
    });
    await audit(tx, actor, 'job.create', 'ServiceJob', job.id, { jobNumber: job.jobNumber });
    return job;
  });
}

async function assertTechnician(tx: Prisma.TransactionClient, actor: Actor, technicianId: string) {
  const tech = await tx.user.findFirst({
    where: { id: technicianId, role: 'TECHNICIAN', isActive: true, locationId: actor.locationId },
    select: { id: true },
  });
  if (!tech) throw new ValidationError('Technician not found at this location');
}

/** Loads a job for modification and checks object-level permissions. */
async function loadForUpdate(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const job = await tx.serviceJob.findFirst({
    where: scopedWhere(actor, { id }),
    select: { id: true, status: true, version: true, technicianId: true },
  });
  if (!job) throw new NotFoundError('Service job');
  // Technicians may only work on jobs assigned to them.
  if (actor.role === 'TECHNICIAN' && job.technicianId !== actor.id) {
    throw new ForbiddenError('This job is not assigned to you');
  }
  return job;
}

/**
 * Optimistic concurrency control: the update only succeeds if the row still
 * has the version the client read. If another user changed the job in the
 * meantime (or an invoice is being issued and holds the row lock), zero rows
 * match and the caller receives 409 Conflict instead of silently overwriting.
 */
async function bumpVersion(
  tx: Prisma.TransactionClient,
  id: string,
  expectedVersion: number,
  data: Prisma.ServiceJobUncheckedUpdateManyInput = {},
) {
  const { count } = await tx.serviceJob.updateMany({
    where: { id, version: expectedVersion },
    data: { ...data, version: { increment: 1 } },
  });
  if (count === 0) {
    throw new ConflictError(
      'This job was modified by another user. Reload to see the latest version.',
      'VERSION_CONFLICT',
    );
  }
}

export async function changeStatus(actor: Actor, id: string, input: unknown) {
  authorize(actor, 'job:updateStatus');
  const { toStatus, version } = parse(changeStatusSchema, input);

  return prisma.$transaction(async tx => {
    const job = await loadForUpdate(tx, actor, id);
    if (job.version !== version) {
      throw new ConflictError('This job was modified by another user. Reload to see the latest version.', 'VERSION_CONFLICT');
    }
    if (!canTransition(job.status, toStatus)) {
      throw new ConflictError(`Cannot change status from ${job.status} to ${toStatus}`, 'INVALID_TRANSITION');
    }

    await bumpVersion(tx, id, version, {
      status: toStatus,
      completedAt: toStatus === 'COMPLETED' ? new Date() : toStatus === 'IN_PROGRESS' ? null : undefined,
    });
    await tx.jobStatusHistory.create({
      data: { jobId: id, fromStatus: job.status, toStatus, changedById: actor.id },
    });
    await audit(tx, actor, 'job.status', 'ServiceJob', id, { from: job.status, to: toStatus });
    return { id, status: toStatus, version: version + 1 };
  });
}

export async function assignTechnician(actor: Actor, id: string, input: unknown) {
  authorize(actor, 'job:assign');
  const { technicianId, version } = parse(assignSchema, input);

  return prisma.$transaction(async tx => {
    const job = await loadForUpdate(tx, actor, id);
    if (job.status === 'INVOICED' || job.status === 'CANCELLED') {
      throw new ConflictError(`A ${job.status.toLowerCase()} job cannot be reassigned`, 'INVALID_STATE');
    }
    if (technicianId) await assertTechnician(tx, actor, technicianId);
    await bumpVersion(tx, id, version, { technicianId });
    await audit(tx, actor, 'job.assign', 'ServiceJob', id, { technicianId });
    return { id, technicianId, version: version + 1 };
  });
}

export async function addLineItem(actor: Actor, jobId: string, input: unknown) {
  authorize(actor, 'job:editItems');
  const data = parse(addLineItemSchema, input);
  const mayOverridePrice = can(actor.role, 'job:overridePrice');

  return prisma.$transaction(async tx => {
    const job = await loadForUpdate(tx, actor, jobId);
    if (!isEditable(job.status)) {
      throw new ConflictError(`Line items cannot be changed when the job is ${job.status}`, 'INVALID_STATE');
    }

    let type = data.type;
    let description = data.description;
    let unitPrice: Prisma.Decimal | string | undefined = data.unitPrice;

    if (data.partId) {
      const part = await tx.part.findUnique({ where: { id: data.partId } });
      if (!part) throw new NotFoundError('Part');
      // The catalogue price is copied, so later price changes do not affect this job.
      type ??= part.sku.startsWith('LAB-') ? 'LABOR' : 'PART';
      description ??= part.name;
      if (!mayOverridePrice || unitPrice === undefined) unitPrice = part.unitPrice;
    } else if (!mayOverridePrice) {
      // Staff without pricing rights must pick a catalogue item; they cannot
      // invent prices (protects financial data).
      throw new ForbiddenError('Only administrators can add items with a custom price');
    }

    if (!type || !description || unitPrice === undefined) {
      throw new ValidationError('type, description and unitPrice are required for custom items');
    }

    await bumpVersion(tx, jobId, data.version);
    const item = await tx.jobLineItem.create({
      data: { jobId, partId: data.partId, type, description, quantity: data.quantity, unitPrice },
    });
    await audit(tx, actor, 'job.item.add', 'ServiceJob', jobId, {
      itemId: item.id, description, quantity: data.quantity, unitPrice: String(unitPrice),
    });
    return { item, version: data.version + 1 };
  });
}

export async function removeLineItem(actor: Actor, jobId: string, itemId: string, input: unknown) {
  authorize(actor, 'job:editItems');
  const { version } = parse(removeLineItemSchema, input);

  return prisma.$transaction(async tx => {
    const job = await loadForUpdate(tx, actor, jobId);
    if (!isEditable(job.status)) {
      throw new ConflictError(`Line items cannot be changed when the job is ${job.status}`, 'INVALID_STATE');
    }
    await bumpVersion(tx, jobId, version);
    const { count } = await tx.jobLineItem.deleteMany({ where: { id: itemId, jobId } });
    if (count === 0) throw new NotFoundError('Line item');
    await audit(tx, actor, 'job.item.remove', 'ServiceJob', jobId, { itemId });
    return { version: version + 1 };
  });
}
