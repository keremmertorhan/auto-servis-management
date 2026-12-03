import type { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { authorize, can, type Actor } from '../auth/permissions';
import { NotFoundError } from '../errors';
import { sumLines } from '../domain/money';
import { listQuerySchema, parse, vehicleSchema } from '../validation';
import { audit } from './auditService';

export async function listVehicles(actor: Actor, query: unknown) {
  authorize(actor, 'vehicle:read');
  const { search, page, pageSize } = parse(listQuerySchema, query);

  const where: Prisma.VehicleWhereInput = search
    ? {
        OR: [
          { plate: { contains: search.toUpperCase() } },
          { vin: { contains: search.toUpperCase() } },
          { brand: { contains: search, mode: 'insensitive' } },
          { model: { contains: search, mode: 'insensitive' } },
          { customer: { fullName: { contains: search, mode: 'insensitive' } } },
        ],
      }
    : {};

  const [items, total] = await prisma.$transaction([
    prisma.vehicle.findMany({
      where,
      orderBy: { plate: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        customer: { select: { id: true, fullName: true, phone: true } },
        jobs: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, status: true } },
      },
    }),
    prisma.vehicle.count({ where }),
  ]);

  return {
    items: items.map(({ jobs, ...v }) => ({ ...v, lastJob: jobs[0] ?? null })),
    total,
    page,
    pageSize,
  };
}

export async function createVehicle(actor: Actor, input: unknown) {
  authorize(actor, 'vehicle:write');
  const data = parse(vehicleSchema, input);
  return prisma.$transaction(async tx => {
    const owner = await tx.customer.findUnique({ where: { id: data.customerId }, select: { id: true } });
    if (!owner) throw new NotFoundError('Customer');
    const vehicle = await tx.vehicle.create({ data });
    await audit(tx, actor, 'vehicle.create', 'Vehicle', vehicle.id, { plate: vehicle.plate });
    return vehicle;
  });
}

/**
 * Full service history of a vehicle across all locations, newest first.
 * This is the operation measured in the "vehicle history retrieval" benchmark.
 */
export async function getVehicleHistory(actor: Actor, id: string) {
  authorize(actor, 'vehicle:read');
  const vehicle = await prisma.vehicle.findUnique({
    where: { id },
    include: {
      customer: true,
      jobs: {
        orderBy: { createdAt: 'desc' },
        include: {
          technician: { select: { fullName: true } },
          location: { select: { name: true } },
          lineItems: { select: { description: true, quantity: true, unitPrice: true, type: true } },
          invoices: {
            where: { status: { not: 'VOID' } },
            select: { id: true, number: true, total: true, status: true },
            take: 1,
          },
        },
      },
    },
  });
  if (!vehicle) throw new NotFoundError('Vehicle');

  const showInvoices = can(actor.role, 'invoice:read');
  return {
    ...vehicle,
    jobs: vehicle.jobs.map(({ invoices, ...job }) => ({
      ...job,
      estimatedTotal: sumLines(job.lineItems),
      invoice: showInvoices ? invoices[0] ?? null : null,
    })),
  };
}
