// Seeds demo data. Idempotent: does nothing if users already exist.
// Run with: npx tsx prisma/seed.ts   (or SEED_FORCE=1 to wipe and reseed)
import { PrismaClient, type JobStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const PARTS = [
  { sku: 'LAB-HOUR', name: 'Labour (per hour)', unitPrice: '600.00' },
  { sku: 'LAB-DIAG', name: 'Computer diagnostics', unitPrice: '450.00' },
  { sku: 'OIL-5W30-5L', name: 'Engine oil 5W-30 (5 L)', unitPrice: '1250.00' },
  { sku: 'FLT-OIL', name: 'Oil filter', unitPrice: '220.00' },
  { sku: 'FLT-AIR', name: 'Air filter', unitPrice: '310.00' },
  { sku: 'FLT-CABIN', name: 'Cabin filter', unitPrice: '280.00' },
  { sku: 'BRK-PAD-F', name: 'Front brake pads (set)', unitPrice: '1450.00' },
  { sku: 'BRK-DISC-F', name: 'Front brake discs (pair)', unitPrice: '2900.00' },
  { sku: 'SPK-PLUG', name: 'Spark plug', unitPrice: '180.00' },
  { sku: 'AC-GAS', name: 'A/C refrigerant R1234yf (per 100 g)', unitPrice: '350.00' },
  { sku: 'BAT-70AH', name: 'Battery 70 Ah', unitPrice: '3400.00' },
  { sku: 'TIRE-ALIGN', name: 'Wheel alignment', unitPrice: '750.00' },
];

const CUSTOMERS = [
  ['Ahmet Yılmaz', '0532 123 4567', 'ahmet@example.com'],
  ['Fatma Demir', '0541 987 6543', 'fatma@example.com'],
  ['Mehmet Kaya', '0555 456 7890', 'mehmet@example.com'],
  ['Ayşe Çelik', '0506 234 5678', 'ayse@example.com'],
  ['Ali Şahin', '0533 876 5432', 'ali@example.com'],
  ['Zeynep Arslan', '0549 345 6789', 'zeynep@example.com'],
] as const;

const VEHICLES = [
  [0, '06 ABC 123', 'Toyota', 'Corolla', 2020, 'White'],
  [0, '06 DEF 456', 'Ford', 'Focus', 2018, 'Black'],
  [1, '34 GHI 789', 'Honda', 'Civic', 2021, 'Silver'],
  [2, '35 JKL 012', 'Volkswagen', 'Golf', 2019, 'Blue'],
  [3, '16 MNO 345', 'Renault', 'Clio', 2022, 'Red'],
  [4, '07 PQR 678', 'Hyundai', 'i20', 2020, 'Gray'],
  [5, '06 STU 901', 'Fiat', 'Egea', 2023, 'White'],
] as const;

async function main() {
  if (process.env.SEED_FORCE === '1') {
    await prisma.$executeRawUnsafe(`TRUNCATE locations, users, sessions, customers, vehicles, parts, service_jobs,
      job_line_items, job_status_history, invoices, invoice_lines, invoice_counters, audit_logs RESTART IDENTITY CASCADE`);
  } else if ((await prisma.user.count()) > 0) {
    console.log('Database already seeded, skipping.');
    return;
  }

  const location = await prisma.location.create({ data: { name: 'Main Workshop', address: 'Ankara, Çankaya' } });
  const hash = (p: string) => bcrypt.hash(p, 12);
  const mk = async (username: string, fullName: string, role: 'ADMIN' | 'RECEPTIONIST' | 'TECHNICIAN', pw: string) =>
    prisma.user.create({ data: { username, fullName, role, passwordHash: await hash(pw), locationId: location.id } });

  const admin = await mk('admin', 'Kerem Orhan', 'ADMIN', 'Admin123!');
  const reception = await mk('reception', 'Elif Aydın', 'RECEPTIONIST', 'Reception123!');
  const tech1 = await mk('tech1', 'Kemal Usta', 'TECHNICIAN', 'Tech123!');
  const tech2 = await mk('tech2', 'Orhan Usta', 'TECHNICIAN', 'Tech123!');

  const parts = await Promise.all(PARTS.map(p => prisma.part.create({ data: p })));
  const part = (sku: string) => parts.find(p => p.sku === sku)!;

  const customers = await Promise.all(CUSTOMERS.map(([fullName, phone, email]) =>
    prisma.customer.create({ data: { fullName, phone, email, address: 'Ankara' } })));
  const vehicles = await Promise.all(VEHICLES.map(([c, plate, brand, model, year, color]) =>
    prisma.vehicle.create({ data: { customerId: customers[c].id, plate, brand, model, year, color } })));

  const jobs: { v: number; d: string; s: JobStatus; t: string | null; items: [string, string][] }[] = [
    { v: 0, d: 'Periodic maintenance: oil and filter change', s: 'COMPLETED', t: tech1.id, items: [['OIL-5W30-5L', '1'], ['FLT-OIL', '1'], ['LAB-HOUR', '1']] },
    { v: 2, d: 'Engine warning light, diagnostics and spark plugs', s: 'IN_PROGRESS', t: tech2.id, items: [['LAB-DIAG', '1'], ['SPK-PLUG', '4']] },
    { v: 3, d: 'Wheel alignment', s: 'PENDING', t: tech1.id, items: [] },
    { v: 4, d: '30,000 km service', s: 'WAITING_PARTS', t: tech2.id, items: [['OIL-5W30-5L', '1'], ['FLT-AIR', '1'], ['FLT-CABIN', '1']] },
    { v: 5, d: 'A/C service and refrigerant refill', s: 'COMPLETED', t: tech2.id, items: [['AC-GAS', '5'], ['LAB-HOUR', '0.5']] },
    { v: 1, d: 'Front brake pads and discs', s: 'IN_PROGRESS', t: tech1.id, items: [['BRK-PAD-F', '1'], ['BRK-DISC-F', '1'], ['LAB-HOUR', '2']] },
    { v: 6, d: 'Battery replacement', s: 'PENDING', t: null, items: [] },
  ];

  for (const j of jobs) {
    const job = await prisma.serviceJob.create({
      data: {
        vehicleId: vehicles[j.v].id, locationId: location.id, technicianId: j.t, createdById: reception.id,
        description: j.d, status: j.s, completedAt: j.s === 'COMPLETED' ? new Date() : null,
        lineItems: {
          create: j.items.map(([sku, qty]) => ({
            partId: part(sku).id, type: sku.startsWith('LAB-') ? 'LABOR' : 'PART',
            description: part(sku).name, quantity: qty, unitPrice: part(sku).unitPrice,
          })),
        },
        statusHistory: { create: [{ fromStatus: null, toStatus: 'PENDING', changedById: reception.id }] },
      },
    });
    if (j.s !== 'PENDING') {
      await prisma.jobStatusHistory.create({
        data: { jobId: job.id, fromStatus: 'PENDING', toStatus: j.s, changedById: j.t ?? admin.id },
      });
    }
  }

  console.log('Seed complete. Logins: admin/Admin123!  reception/Reception123!  tech1/Tech123!');
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
