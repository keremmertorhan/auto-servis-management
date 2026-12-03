import type { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { authorize, type Actor } from '../auth/permissions';
import { NotFoundError } from '../errors';
import { customerSchema, listQuerySchema, parse } from '../validation';
import { audit } from './auditService';

export async function listCustomers(actor: Actor, query: unknown) {
  authorize(actor, 'customer:read');
  const { search, page, pageSize } = parse(listQuerySchema, query);

  const where: Prisma.CustomerWhereInput = search
    ? {
        OR: [
          { fullName: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      }
    : {};

  const [items, total] = await prisma.$transaction([
    prisma.customer.findMany({
      where,
      orderBy: { fullName: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { _count: { select: { vehicles: true } } },
    }),
    prisma.customer.count({ where }),
  ]);

  return { items, total, page, pageSize };
}

export async function getCustomer(actor: Actor, id: string) {
  authorize(actor, 'customer:read');
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: { vehicles: { orderBy: { plate: 'asc' } } },
  });
  if (!customer) throw new NotFoundError('Customer');
  return customer;
}

export async function createCustomer(actor: Actor, input: unknown) {
  authorize(actor, 'customer:write');
  const data = parse(customerSchema, input);
  return prisma.$transaction(async tx => {
    const customer = await tx.customer.create({ data });
    await audit(tx, actor, 'customer.create', 'Customer', customer.id);
    return customer;
  });
}

export async function updateCustomer(actor: Actor, id: string, input: unknown) {
  authorize(actor, 'customer:write');
  const data = parse(customerSchema.partial(), input);
  return prisma.$transaction(async tx => {
    const exists = await tx.customer.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new NotFoundError('Customer');
    const customer = await tx.customer.update({ where: { id }, data });
    await audit(tx, actor, 'customer.update', 'Customer', id, { fields: Object.keys(data) });
    return customer;
  });
}
