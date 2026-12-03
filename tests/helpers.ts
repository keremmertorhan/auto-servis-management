import { prisma } from '@/server/db';
import type { Actor } from '@/server/auth/permissions';
import type { Role } from '@prisma/client';

/** Empties all tables and creates a minimal fixture used by integration tests. */
export async function resetDb() {
  await prisma.$executeRawUnsafe(`TRUNCATE locations, users, sessions, customers, vehicles, parts, service_jobs,
    job_line_items, job_status_history, invoices, invoice_lines, invoice_counters, audit_logs RESTART IDENTITY CASCADE`);

  const location = await prisma.location.create({ data: { name: 'Test Workshop', address: 'Test' } });
  const otherLocation = await prisma.location.create({ data: { name: 'Other Branch', address: 'Test' } });
  // A precomputed bcrypt hash of "Secret123!" (cost 4) keeps tests fast.
  const passwordHash = '$2b$04$5Ih0UgGWTHm6xY5vZJk9yuhnX0Z2kD5p1aZ1CX8u0SgaxY2g4p9tK';

  const mk = (username: string, role: Role, locationId = location.id) =>
    prisma.user.create({ data: { username, fullName: username, role, passwordHash, locationId } });

  const [admin, reception, tech, tech2, foreignAdmin] = await Promise.all([
    mk('admin', 'ADMIN'), mk('reception', 'RECEPTIONIST'), mk('tech', 'TECHNICIAN'), mk('tech2', 'TECHNICIAN'),
    mk('foreign', 'ADMIN', otherLocation.id),
  ]);

  const customer = await prisma.customer.create({ data: { fullName: 'Test Customer', phone: '0500 000 0000' } });
  const vehicle = await prisma.vehicle.create({ data: { customerId: customer.id, plate: '06 TST 01', brand: 'Fiat', model: 'Egea', year: 2022 } });
  const oil = await prisma.part.create({ data: { sku: 'OIL', name: 'Engine oil', unitPrice: '1250.00' } });
  const labour = await prisma.part.create({ data: { sku: 'LAB-HOUR', name: 'Labour', unitPrice: '600.00' } });

  const actor = (u: { id: string; username: string; fullName: string; role: Role; locationId: string }): Actor =>
    ({ id: u.id, username: u.username, fullName: u.fullName, role: u.role, locationId: u.locationId });

  return {
    location, customer, vehicle, oil, labour,
    admin: actor(admin), reception: actor(reception), tech: actor(tech), tech2: actor(tech2), foreignAdmin: actor(foreignAdmin),
  };
}

export type Fixture = Awaited<ReturnType<typeof resetDb>>;
