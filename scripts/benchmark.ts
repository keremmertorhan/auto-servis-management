import { config } from 'dotenv';

// Always run benchmarks against the isolated test database, never the dev database.
config({ path: '.env.test', override: true });

import { randomUUID } from 'node:crypto';
import type { JobStatus, LineItemType } from '@prisma/client';
import { prisma } from '../src/server/db';
import type { Actor } from '../src/server/auth/permissions';
import { listCustomers } from '../src/server/services/customerService';
import { listJobs } from '../src/server/services/jobService';
import { getVehicleHistory } from '../src/server/services/vehicleService';
import { issueInvoice } from '../src/server/services/invoiceService';

type Stats = {
  operation: string;
  runs: number;
  targetMs: number;
  minMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  pass: boolean;
};

function summarize(operation: string, samples: number[], targetMs: number): Stats {
  const sorted = [...samples].sort((a, b) => a - b);
  const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
  const sum = sorted.reduce((a, b) => a + b, 0);
  const p95 = Number(pct(95).toFixed(2));
  return {
    operation,
    runs: sorted.length,
    targetMs,
    minMs: Number(sorted[0].toFixed(2)),
    meanMs: Number((sum / sorted.length).toFixed(2)),
    p50Ms: Number(pct(50).toFixed(2)),
    p95Ms: p95,
    p99Ms: Number(pct(99).toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    pass: p95 <= targetMs,
  };
}

async function measure(operation: string, targetMs: number, runs: number, fn: (i: number) => Promise<unknown>): Promise<Stats> {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    await fn(i);
    samples.push(performance.now() - start);
  }
  return summarize(operation, samples, targetMs);
}

async function seedLargeDataset() {
  console.log('Resetting autoservis_test and seeding 10,000 service jobs...');
  await prisma.$executeRawUnsafe(`TRUNCATE locations, users, sessions, customers, vehicles, parts, service_jobs,
    job_line_items, job_status_history, invoices, invoice_lines, invoice_counters, audit_logs RESTART IDENTITY CASCADE`);

  const location = await prisma.location.create({ data: { name: 'Benchmark Workshop', address: 'Ankara' } });
  const passwordHash = '$2b$04$5Ih0UgGWTHm6xY5vZJk9yuhnX0Z2kD5p1aZ1CX8u0SgaxY2g4p9tK';

  const adminUser = await prisma.user.create({
    data: { username: 'bench_admin', fullName: 'Bench Admin', role: 'ADMIN', passwordHash, locationId: location.id },
  });
  const tech1 = await prisma.user.create({
    data: { username: 'bench_tech1', fullName: 'Tech One', role: 'TECHNICIAN', passwordHash, locationId: location.id },
  });
  const tech2 = await prisma.user.create({
    data: { username: 'bench_tech2', fullName: 'Tech Two', role: 'TECHNICIAN', passwordHash, locationId: location.id },
  });

  const partsData = [
    { id: randomUUID(), sku: 'OIL-5W30', name: 'Engine Oil 5W-30', unitPrice: '1250.00' },
    { id: randomUUID(), sku: 'FLT-OIL', name: 'Oil Filter', unitPrice: '220.00' },
    { id: randomUUID(), sku: 'BRK-PAD', name: 'Brake Pads', unitPrice: '1450.00' },
    { id: randomUUID(), sku: 'SPK-PLUG', name: 'Spark Plug', unitPrice: '180.00' },
    { id: randomUUID(), sku: 'LAB-HOUR', name: 'Workshop Labour', unitPrice: '600.00' },
  ];
  await prisma.part.createMany({ data: partsData });

  // 500 customers
  const customers = Array.from({ length: 500 }, (_, i) => ({
    id: randomUUID(),
    fullName: `Benchmark Customer ${String(i + 1).padStart(3, '0')}`,
    phone: `0532 ${String(100 + (i % 900)).padStart(3, '0')} ${String(1000 + i).padStart(4, '0')}`,
    email: `customer${i + 1}@example.com`,
    address: 'Ankara',
  }));
  await prisma.customer.createMany({ data: customers });

  // 1,000 vehicles (some plates deliberately start with '06 B' for plate substring search)
  const brands = ['Toyota', 'Ford', 'Honda', 'Volkswagen', 'Renault', 'Hyundai', 'Fiat'];
  const models = ['Corolla', 'Focus', 'Civic', 'Golf', 'Clio', 'i20', 'Egea'];
  const vehicles = Array.from({ length: 1000 }, (_, i) => {
    const prefix = i % 20 === 0 ? '06 B' : `06 A`;
    return {
      id: randomUUID(),
      customerId: customers[i % customers.length].id,
      plate: `${prefix}${String(i + 1).padStart(4, '0')}`,
      brand: brands[i % brands.length],
      model: models[i % models.length],
      year: 2015 + (i % 10),
      color: 'Silver',
    };
  });
  await prisma.vehicle.createMany({ data: vehicles });

  const targetVehicleId = vehicles[0].id;
  const statuses: JobStatus[] = ['PENDING', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED', 'INVOICED', 'CANCELLED'];
  const fiveYearsMs = 5 * 365 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  // Build 10,000 service jobs:
  // - first 25 belong to targetVehicleId (full vehicle history benchmark)
  // - next 30 are COMPLETED jobs each with 25 line items (invoice generation benchmark)
  // - remaining 9,945 distributed across 1,000 vehicles over 5 years
  const jobs: {
    id: string;
    vehicleId: string;
    locationId: string;
    technicianId: string;
    createdById: string;
    description: string;
    mileage: number;
    status: JobStatus;
    createdAt: Date;
    updatedAt: Date;
    completedAt: Date | null;
  }[] = [];

  const invoiceCandidateJobIds: string[] = [];
  const lineItems: {
    jobId: string;
    partId: string;
    type: LineItemType;
    description: string;
    quantity: string;
    unitPrice: string;
  }[] = [];

  for (let i = 0; i < 10_000; i++) {
    const id = randomUUID();
    const isTargetHistory = i < 25;
    const isInvoiceCandidate = i >= 25 && i < 55;
    const vehicleId = isTargetHistory ? targetVehicleId : vehicles[(i % 999) + 1].id;
    const status: JobStatus = isInvoiceCandidate
      ? 'COMPLETED'
      : isTargetHistory
        ? 'COMPLETED'
        : statuses[i % statuses.length];
    const createdAt = new Date(now - Math.floor((i / 10_000) * fiveYearsMs));

    jobs.push({
      id,
      vehicleId,
      locationId: location.id,
      technicianId: i % 2 === 0 ? tech1.id : tech2.id,
      createdById: adminUser.id,
      description: `Scheduled workshop service #${i + 1}`,
      mileage: 20_000 + (i % 180) * 1_000,
      status,
      createdAt,
      updatedAt: createdAt,
      completedAt: status === 'COMPLETED' || status === 'INVOICED' ? createdAt : null,
    });

    if (isInvoiceCandidate) {
      invoiceCandidateJobIds.push(id);
      for (let k = 0; k < 25; k++) {
        const part = partsData[k % partsData.length];
        lineItems.push({
          jobId: id,
          partId: part.id,
          type: part.sku.startsWith('LAB-') ? 'LABOR' : 'PART',
          description: `${part.name} (line ${k + 1})`,
          quantity: '1.00',
          unitPrice: part.unitPrice,
        });
      }
    } else {
      // 2-3 line items per general job (~25,000+ total line items)
      const count = 2 + (i % 2);
      for (let k = 0; k < count; k++) {
        const part = partsData[(i + k) % partsData.length];
        lineItems.push({
          jobId: id,
          partId: part.id,
          type: part.sku.startsWith('LAB-') ? 'LABOR' : 'PART',
          description: part.name,
          quantity: '1.00',
          unitPrice: part.unitPrice,
        });
      }
    }
  }

  for (let i = 0; i < jobs.length; i += 2000) {
    await prisma.serviceJob.createMany({ data: jobs.slice(i, i + 2000) });
  }
  for (let i = 0; i < lineItems.length; i += 5000) {
    await prisma.jobLineItem.createMany({ data: lineItems.slice(i, i + 5000) });
  }

  // Ensure PostgreSQL planner statistics reflect the seeded 10k dataset.
  await prisma.$executeRawUnsafe('ANALYZE;');

  const actor: Actor = {
    id: adminUser.id,
    username: adminUser.username,
    fullName: adminUser.fullName,
    role: adminUser.role,
    locationId: adminUser.locationId,
  };

  console.log(`Seeded: ${customers.length} customers, ${vehicles.length} vehicles, ${jobs.length} jobs, ${lineItems.length} line items.`);
  return { actor, targetVehicleId, invoiceCandidateJobIds };
}

async function main() {
  const t0 = performance.now();
  const { actor, targetVehicleId, invoiceCandidateJobIds } = await seedLargeDataset();
  console.log(`Dataset ready in ${((performance.now() - t0) / 1000).toFixed(2)}s. Running warm-up...`);

  // Warm up connection pool & JIT
  await listJobs(actor, { status: 'IN_PROGRESS', page: 1, pageSize: 25 });
  await getVehicleHistory(actor, targetVehicleId);
  await listCustomers(actor, { search: 'Customer 42', page: 1, pageSize: 25 });

  const results: Stats[] = [];
  results.push(await measure('1. List jobs by status (10k rows, page 25)', 500, 30, () =>
    listJobs(actor, { status: 'IN_PROGRESS', page: 1, pageSize: 25 })));
  results.push(await measure('2. Search jobs by plate substring (10k rows)', 500, 30, () =>
    listJobs(actor, { search: '06 B', page: 1, pageSize: 25 })));
  results.push(await measure('3. Vehicle full history (25 jobs / 10k total)', 250, 30, () =>
    getVehicleHistory(actor, targetVehicleId)));
  results.push(await measure('4. Issue invoice (25 line items, ACID + FOR UPDATE)', 1000, invoiceCandidateJobIds.length, i =>
    issueInvoice(actor, invoiceCandidateJobIds[i], { version: 1 })));
  results.push(await measure('5. Customer search (pg_trgm GIN index)', 250, 30, () =>
    listCustomers(actor, { search: 'Customer 42', page: 1, pageSize: 25 })));

  console.log('\n--- BENCHMARK SUMMARY (JSON) ---');
  console.log(JSON.stringify(results, null, 2));

  console.log('\n| Operation | Runs | Target p95 | Min (ms) | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Result |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const r of results) {
    console.log(`| ${r.operation} | ${r.runs} | <= ${r.targetMs} ms | ${r.minMs} | ${r.meanMs} | ${r.p50Ms} | ${r.p95Ms} | ${r.p99Ms} | ${r.maxMs} | ${r.pass ? 'PASS' : 'FAIL'} |`);
  }

  if (results.some(r => !r.pass)) {
    process.exitCode = 1;
  }
}

main()
  .catch(err => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
