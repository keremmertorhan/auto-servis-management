/**
 * Realistic HTTP-level concurrent benchmark against a production Next.js server
 * backed by the isolated test PostgreSQL database (`autoservis_test`).
 *
 * Unlike `scripts/benchmark.ts` (which calls service functions directly), this
 * script measures full end-to-end HTTP overhead: Next.js routing, cookie auth,
 * SHA-256 session lookup, Zod validation, Prisma/PostgreSQL execution, and JSON
 * serialisation under 16 concurrent workshop clients polling every 5 seconds.
 *
 * Usage:
 *   npm run bench:http
 */
import { config } from 'dotenv';

config({ path: '.env.test', override: true });

import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { JobStatus, LineItemType, Role } from '@prisma/client';
import { prisma } from '../src/server/db';
import { hashPassword } from '../src/server/auth/password';

const PORT = Number(process.env.BENCH_PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TOTAL_JOBS = Number(process.env.BENCH_JOBS ?? 25_000);
const SAMPLE_RUNS = 200;
const FOREGROUND_CONCURRENCY = 4;
const POLL_INTERVAL_MS = 5_000;

type Stats = {
  operation: string;
  runs: number;
  errors: number;
  targetP95Ms: number;
  minMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  reqPerSec: number;
  pass: boolean;
};

class SessionClient {
  cookie = '';
  constructor(private readonly ip: string) {}

  async request(urlPath: string, init: { method?: string; json?: unknown } = {}) {
    const headers: Record<string, string> = {
      'x-forwarded-for': this.ip,
    };
    if (this.cookie) headers.cookie = this.cookie;
    if (init.json !== undefined) headers['content-type'] = 'application/json';

    const res = await fetch(`${BASE_URL}${urlPath}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const m = /as_session=([^;]+)/.exec(setCookie);
      if (m) this.cookie = `as_session=${m[1]}`;
    }
    return res;
  }

  async login(username: string, password: string) {
    const res = await this.request('/api/auth/login', {
      method: 'POST',
      json: { username, password },
    });
    if (res.status !== 200) {
      throw new Error(`Login failed for ${username}: HTTP ${res.status} ${await res.text()}`);
    }
  }
}

function summarize(operation: string, samples: number[], errors: number, elapsedSec: number, targetP95Ms: number): Stats {
  const sorted = [...samples].sort((a, b) => a - b);
  const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
  const sum = sorted.reduce((a, b) => a + b, 0);
  const p95 = Number(pct(95).toFixed(2));
  return {
    operation,
    runs: sorted.length,
    errors,
    targetP95Ms,
    minMs: Number((sorted[0] ?? 0).toFixed(2)),
    meanMs: Number((sorted.length ? sum / sorted.length : 0).toFixed(2)),
    p50Ms: Number(pct(50).toFixed(2)),
    p95Ms: p95,
    p99Ms: Number(pct(99).toFixed(2)),
    maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
    reqPerSec: Number((elapsedSec > 0 ? sorted.length / elapsedSec : 0).toFixed(1)),
    pass: errors === 0 && p95 <= targetP95Ms,
  };
}

async function measureConcurrent(
  operation: string,
  targetP95Ms: number,
  totalRuns: number,
  concurrency: number,
  fn: (index: number) => Promise<Response>,
): Promise<Stats> {
  const samples: number[] = [];
  let errors = 0;
  let nextIdx = 0;
  const wallStart = performance.now();

  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= totalRuns) return;
      const t0 = performance.now();
      try {
        const res = await fn(idx);
        // Read full body so JSON serialisation and network transfer are included.
        await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        if (res.status >= 200 && res.status < 300) {
          samples.push(elapsed);
        } else {
          errors += 1;
        }
      } catch {
        errors += 1;
      }
    }
  });

  await Promise.all(workers);
  const elapsedSec = (performance.now() - wallStart) / 1000;
  return summarize(operation, samples, errors, elapsedSec, targetP95Ms);
}

async function seedDataset() {
  console.log(`Seeding autoservis_test with ${TOTAL_JOBS.toLocaleString()} service jobs...`);
  await prisma.$executeRawUnsafe(`TRUNCATE locations, users, sessions, customers, vehicles, parts, service_jobs,
    job_line_items, job_status_history, invoices, invoice_lines, invoice_counters, audit_logs RESTART IDENTITY CASCADE`);

  const location = await prisma.location.create({ data: { name: 'HTTP Benchmark Workshop', address: 'Ankara' } });
  const passwordHash = await hashPassword('Bench123!');

  // 16 distinct workshop staff accounts (2 admins, 4 receptionists, 10 technicians)
  const staffDefs: { username: string; fullName: string; role: Role }[] = [
    { username: 'bench_admin1', fullName: 'Admin One', role: 'ADMIN' },
    { username: 'bench_admin2', fullName: 'Admin Two', role: 'ADMIN' },
    ...Array.from({ length: 4 }, (_, i) => ({ username: `bench_rec${i + 1}`, fullName: `Reception ${i + 1}`, role: 'RECEPTIONIST' as Role })),
    ...Array.from({ length: 10 }, (_, i) => ({ username: `bench_tech${i + 1}`, fullName: `Tech ${i + 1}`, role: 'TECHNICIAN' as Role })),
  ];
  const users = await Promise.all(
    staffDefs.map(u => prisma.user.create({ data: { ...u, passwordHash, locationId: location.id } })),
  );
  const adminUser = users[0];
  const technicians = users.filter(u => u.role === 'TECHNICIAN');

  const partsData = [
    { id: randomUUID(), sku: 'OIL-5W30', name: 'Engine Oil 5W-30', unitPrice: '1250.00' },
    { id: randomUUID(), sku: 'FLT-OIL', name: 'Oil Filter', unitPrice: '220.00' },
    { id: randomUUID(), sku: 'BRK-PAD', name: 'Brake Pads', unitPrice: '1450.00' },
    { id: randomUUID(), sku: 'SPK-PLUG', name: 'Spark Plug', unitPrice: '180.00' },
    { id: randomUUID(), sku: 'LAB-HOUR', name: 'Workshop Labour', unitPrice: '600.00' },
  ];
  await prisma.part.createMany({ data: partsData });

  // 1,000 customers
  const customers = Array.from({ length: 1_000 }, (_, i) => ({
    id: randomUUID(),
    fullName: `Benchmark Customer ${String(i + 1).padStart(4, '0')}`,
    phone: `0532 ${String(100 + (i % 900)).padStart(3, '0')} ${String(1000 + (i % 9000)).padStart(4, '0')}`,
    email: `customer${i + 1}@example.com`,
    address: 'Ankara',
  }));
  await prisma.customer.createMany({ data: customers });

  // 2,500 vehicles
  const brands = ['Toyota', 'Ford', 'Honda', 'Volkswagen', 'Renault', 'Hyundai', 'Fiat'];
  const models = ['Corolla', 'Focus', 'Civic', 'Golf', 'Clio', 'i20', 'Egea'];
  const vehicles = Array.from({ length: 2_500 }, (_, i) => {
    const prefix = i % 25 === 0 ? '06 B' : '06 A';
    return {
      id: randomUUID(),
      customerId: customers[i % customers.length].id,
      plate: `${prefix}${String(i + 1).padStart(4, '0')}`,
      brand: brands[i % brands.length],
      model: models[i % models.length],
      year: 2015 + (i % 11),
      color: 'Silver',
    };
  });
  await prisma.vehicle.createMany({ data: vehicles });

  const targetVehicleId = vehicles[0].id;
  const statuses: JobStatus[] = ['PENDING', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED', 'INVOICED', 'CANCELLED'];
  const fiveYearsMs = 5 * 365 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  const invoiceCandidateJobIds: string[] = [];
  const propagationJobIds: string[] = [];
  let totalLineItems = 0;

  const jobBatch: {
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

  const itemBatch: {
    jobId: string;
    partId: string;
    type: LineItemType;
    description: string;
    quantity: string;
    unitPrice: string;
  }[] = [];

  const flushBatches = async () => {
    if (jobBatch.length) {
      await prisma.serviceJob.createMany({ data: jobBatch });
      jobBatch.length = 0;
    }
    if (itemBatch.length) {
      await prisma.jobLineItem.createMany({ data: itemBatch });
      totalLineItems += itemBatch.length;
      itemBatch.length = 0;
    }
  };

  for (let i = 0; i < TOTAL_JOBS; i++) {
    const id = randomUUID();
    const isTargetHistory = i < 30;
    const isInvoiceCandidate = i >= 30 && i < 30 + SAMPLE_RUNS;
    const isPropagationCandidate = i >= 30 + SAMPLE_RUNS && i < 30 + SAMPLE_RUNS + 5;
    const vehicleId = isTargetHistory ? targetVehicleId : vehicles[(i % (vehicles.length - 1)) + 1].id;
    const status: JobStatus = isInvoiceCandidate
      ? 'COMPLETED'
      : isPropagationCandidate
        ? 'PENDING'
        : isTargetHistory
          ? 'COMPLETED'
          : statuses[i % statuses.length];
    const createdAt = new Date(now - Math.floor((i / TOTAL_JOBS) * fiveYearsMs));

    jobBatch.push({
      id,
      vehicleId,
      locationId: location.id,
      technicianId: technicians[i % technicians.length].id,
      createdById: adminUser.id,
      description: `Scheduled workshop service #${i + 1}`,
      mileage: 15_000 + (i % 200) * 1_000,
      status,
      createdAt,
      updatedAt: createdAt,
      completedAt: status === 'COMPLETED' || status === 'INVOICED' ? createdAt : null,
    });

    if (isInvoiceCandidate) {
      invoiceCandidateJobIds.push(id);
      for (let k = 0; k < 25; k++) {
        const part = partsData[k % partsData.length];
        itemBatch.push({
          jobId: id,
          partId: part.id,
          type: part.sku.startsWith('LAB-') ? 'LABOR' : 'PART',
          description: `${part.name} (line ${k + 1})`,
          quantity: '1.00',
          unitPrice: part.unitPrice,
        });
      }
    } else {
      if (isPropagationCandidate) propagationJobIds.push(id);
      const count = 2 + (i % 2);
      for (let k = 0; k < count; k++) {
        const part = partsData[(i + k) % partsData.length];
        itemBatch.push({
          jobId: id,
          partId: part.id,
          type: part.sku.startsWith('LAB-') ? 'LABOR' : 'PART',
          description: part.name,
          quantity: '1.00',
          unitPrice: part.unitPrice,
        });
      }
    }

    if (jobBatch.length >= 2_500 || itemBatch.length >= 8_000) {
      await flushBatches();
    }
  }
  await flushBatches();
  await prisma.$executeRawUnsafe('ANALYZE;');

  console.log(`Seeded: ${customers.length} customers, ${vehicles.length} vehicles, ${TOTAL_JOBS} jobs, ${totalLineItems} line items.`);
  return { staffDefs, targetVehicleId, invoiceCandidateJobIds, propagationJobIds };
}

function startNextServer(): ChildProcess {
  const nextDir = path.resolve('.next');
  if (!fs.existsSync(path.join(nextDir, 'BUILD_ID'))) {
    throw new Error('Production build missing (.next/BUILD_ID not found). Run `npm run build` before `npm run bench:http`.');
  }
  const nextBin = path.resolve('node_modules', 'next', 'dist', 'bin', 'next');
  const child = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      INSECURE_COOKIES: '1',
      TRUST_PROXY: '1',
      WORKSHOP_TIMEZONE: process.env.WORKSHOP_TIMEZONE || 'Europe/Istanbul',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr?.on('data', chunk => {
    const msg = String(chunk).trim();
    if (msg) console.error('[next]', msg);
  });
  return child;
}

async function waitForHealth(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.status === 200) return;
    } catch {
      // server starting
    }
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(`Next.js server on ${BASE_URL} did not become healthy within ${timeoutMs} ms`);
}

async function main() {
  const t0 = performance.now();
  const { staffDefs, targetVehicleId, invoiceCandidateJobIds, propagationJobIds } = await seedDataset();
  console.log(`Dataset ready in ${((performance.now() - t0) / 1000).toFixed(2)}s. Starting production Next.js server on port ${PORT}...`);

  const server = startNextServer();
  let pollingActive = true;
  const pollTimers: NodeJS.Timeout[] = [];
  const pollSamples: number[] = [];
  let pollErrors = 0;

  try {
    await waitForHealth();
    console.log('Server healthy. Authenticating 16 concurrent workshop clients...');

    const clients = staffDefs.map((_, idx) => new SessionClient(`10.10.0.${idx + 10}`));
    await Promise.all(staffDefs.map((u, idx) => clients[idx].login(u.username, 'Bench123!')));

    // Start 16 realistic background polling clients (every 5 seconds, staggered across 0..5000ms)
    const pollEndpoints = staffDefs.map(u =>
      u.role === 'TECHNICIAN'
        ? '/api/jobs?pageSize=25'
        : u.role === 'RECEPTIONIST'
          ? '/api/dashboard'
          : '/api/jobs?status=COMPLETED&pageSize=25',
    );

    const pollStartWall = performance.now();
    clients.forEach((client, idx) => {
      const staggerMs = Math.floor((idx / clients.length) * POLL_INTERVAL_MS);
      const endpoint = pollEndpoints[idx];
      const runPoll = async () => {
        if (!pollingActive) return;
        const ts = performance.now();
        try {
          const res = await client.request(endpoint);
          await res.arrayBuffer();
          if (res.status === 200) pollSamples.push(performance.now() - ts);
          else pollErrors += 1;
        } catch {
          pollErrors += 1;
        }
      };
      const initial = setTimeout(() => {
        void runPoll();
        const interval = setInterval(() => void runPoll(), POLL_INTERVAL_MS);
        pollTimers.push(interval);
      }, staggerMs);
      pollTimers.push(initial);
    });

    // Dedicated authenticated admin clients for foreground 4-way concurrent measurements
    const fgClients = await Promise.all(
      Array.from({ length: FOREGROUND_CONCURRENCY }, async (_, i) => {
        const c = new SessionClient(`10.20.0.${i + 1}`);
        await c.login('bench_admin1', 'Bench123!');
        return c;
      }),
    );

    // Warm-up requests
    await fgClients[0].request('/api/jobs?status=IN_PROGRESS&page=1&pageSize=25');
    await fgClients[0].request(`/api/vehicles/${targetVehicleId}`);
    await fgClients[0].request('/api/dashboard');

    const results: Stats[] = [];
    results.push(await measureConcurrent(
      '1. HTTP GET /api/jobs?status=IN_PROGRESS (25k rows)',
      500, SAMPLE_RUNS, FOREGROUND_CONCURRENCY,
      i => fgClients[i % FOREGROUND_CONCURRENCY].request('/api/jobs?status=IN_PROGRESS&page=1&pageSize=25'),
    ));
    results.push(await measureConcurrent(
      '2. HTTP GET /api/jobs?search=06 B (25k rows)',
      500, SAMPLE_RUNS, FOREGROUND_CONCURRENCY,
      i => fgClients[i % FOREGROUND_CONCURRENCY].request('/api/jobs?search=06%20B&page=1&pageSize=25'),
    ));
    results.push(await measureConcurrent(
      '3. HTTP GET /api/vehicles/:id (30 jobs / 25k total)',
      250, SAMPLE_RUNS, FOREGROUND_CONCURRENCY,
      i => fgClients[i % FOREGROUND_CONCURRENCY].request(`/api/vehicles/${targetVehicleId}`),
    ));
    results.push(await measureConcurrent(
      '4. HTTP POST /api/jobs/:id/invoice (25 lines, ACID + version)',
      1000, invoiceCandidateJobIds.length, FOREGROUND_CONCURRENCY,
      i => fgClients[i % FOREGROUND_CONCURRENCY].request(`/api/jobs/${invoiceCandidateJobIds[i]}/invoice`, {
        method: 'POST',
        json: { version: 1 },
      }),
    ));
    results.push(await measureConcurrent(
      '5. HTTP GET /api/customers?search=Customer 042 (pg_trgm)',
      250, SAMPLE_RUNS, FOREGROUND_CONCURRENCY,
      i => fgClients[i % FOREGROUND_CONCURRENCY].request('/api/customers?search=Customer%20042&page=1&pageSize=25'),
    ));
    results.push(await measureConcurrent(
      '6. HTTP GET /api/dashboard (admin + 6-month history, 25k rows)',
      500, SAMPLE_RUNS, FOREGROUND_CONCURRENCY,
      i => fgClients[i % FOREGROUND_CONCURRENCY].request('/api/dashboard'),
    ));

    // 7. Real 5-second cadence NFR-03 propagation trials (5 trials with staggered observer phase)
    const propagationSamples: number[] = [];
    const observer = clients[2]; // receptionist session
    const writer = fgClients[0]; // admin session
    for (let t = 0; t < propagationJobIds.length; t++) {
      const jobId = propagationJobIds[t];
      // Simulate real-world phase offset across a 5,000 ms poll cycle (0.5s, 1.5s, 2.5s, 3.5s, 4.5s)
      const waitBeforeNextPollMs = 500 + t * 1000;
      const writeStart = performance.now();
      const upd = await writer.request(`/api/jobs/${jobId}/status`, {
        method: 'POST',
        json: { toStatus: 'IN_PROGRESS', version: 1 },
      });
      if (upd.status !== 200) throw new Error(`Propagation trial update failed: HTTP ${upd.status}`);
      await new Promise(r => setTimeout(r, waitBeforeNextPollMs));
      const seenRes = await observer.request(`/api/jobs/${jobId}`);
      const seenBody = await seenRes.json();
      if (seenBody.status !== 'IN_PROGRESS') throw new Error('Observer did not receive updated status on next poll');
      propagationSamples.push(Number((performance.now() - writeStart).toFixed(1)));
    }

    pollingActive = false;
    for (const timer of pollTimers) clearTimeout(timer);
    const pollElapsedSec = (performance.now() - pollStartWall) / 1000;
    const pollStats = summarize(
      'Background 16 clients polling every 5s (mixed endpoints)',
      pollSamples, pollErrors, pollElapsedSec, 500,
    );

    const output = {
      dataset: { customers: 1_000, vehicles: 2_500, jobs: TOTAL_JOBS },
      concurrency: { backgroundPollingClients: clients.length, pollIntervalMs: POLL_INTERVAL_MS, foregroundWorkers: FOREGROUND_CONCURRENCY },
      foreground: results,
      backgroundPolling: pollStats,
      nfr03PropagationMs: propagationSamples,
    };

    console.log('\n--- HTTP BENCHMARK SUMMARY (JSON) ---');
    console.log(JSON.stringify(output, null, 2));

    console.log('\n| Operation | Runs | Errors | Target p95 | Min (ms) | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Req/s | Result |');
    console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|');
    for (const r of [...results, pollStats]) {
      console.log(`| ${r.operation} | ${r.runs} | ${r.errors} | <= ${r.targetP95Ms} ms | ${r.minMs} | ${r.meanMs} | ${r.p50Ms} | ${r.p95Ms} | ${r.p99Ms} | ${r.maxMs} | ${r.reqPerSec} | ${r.pass ? 'PASS' : 'FAIL'} |`);
    }
    console.log(`\nNFR-03 5s-polling propagation trials (ms): ${propagationSamples.join(', ')} (max = ${Math.max(...propagationSamples)} ms)`);

    if (results.some(r => !r.pass) || !pollStats.pass) {
      process.exitCode = 1;
    }
  } finally {
    pollingActive = false;
    for (const timer of pollTimers) clearTimeout(timer);
    server.kill();
    await prisma.$disconnect();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
