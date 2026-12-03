import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { resetDb, type Fixture } from '../helpers';
import { addLineItem, changeStatus, createJob, getJob } from '@/server/services/jobService';
import { issueInvoice } from '@/server/services/invoiceService';

/**
 * Concurrency tests. These answer the supervisor's question:
 * "What happens if a technician updates a job status at the exact same moment
 *  the administrator generates an invoice for that same job?"
 */
let f: Fixture;

beforeEach(async () => {
  f = await resetDb();
});

async function completedJob() {
  const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x', technicianId: f.tech.id });
  let v = 1;
  ({ version: v } = await changeStatus(f.tech, job.id, { toStatus: 'IN_PROGRESS', version: v }));
  ({ version: v } = await addLineItem(f.tech, job.id, { partId: f.oil.id, quantity: '1', version: v }));
  ({ version: v } = await changeStatus(f.tech, job.id, { toStatus: 'COMPLETED', version: v }));
  return { id: job.id, version: v };
}

describe('Concurrency control', () => {
  it('TC-CONC-01: lost update is prevented — second writer with a stale version gets 409', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x', technicianId: f.tech.id });
    // Both users loaded version 1.
    await changeStatus(f.tech, job.id, { toStatus: 'IN_PROGRESS', version: 1 });
    await expect(changeStatus(f.admin, job.id, { toStatus: 'CANCELLED', version: 1 }))
      .rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' });
    expect((await getJob(f.admin, job.id)).status).toBe('IN_PROGRESS');
  });

  it('TC-CONC-02: simultaneous updates with the same version — exactly one succeeds', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x', technicianId: f.tech.id });
    const results = await Promise.allSettled([
      changeStatus(f.tech, job.id, { toStatus: 'IN_PROGRESS', version: 1 }),
      changeStatus(f.admin, job.id, { toStatus: 'CANCELLED', version: 1 }),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    const history = await prisma.jobStatusHistory.count({ where: { jobId: job.id } });
    expect(history).toBe(2); // creation + the one successful change
  });

  it('TC-CONC-03: status update racing with invoice issuing never produces an inconsistent invoice', async () => {
    for (let round = 0; round < 10; round++) {
      f = await resetDb();
      const job = await completedJob();
      const [inv, upd] = await Promise.allSettled([
        issueInvoice(f.admin, job.id),
        changeStatus(f.tech, job.id, { toStatus: 'IN_PROGRESS', version: job.version }),
      ]);
      const final = await getJob(f.admin, job.id);

      if (inv.status === 'fulfilled') {
        // Invoice won: the technician's change must have been rejected.
        expect(upd.status).toBe('rejected');
        expect(final.status).toBe('INVOICED');
      } else {
        // Technician won: job was reopened, invoicing correctly refused.
        expect(upd.status).toBe('fulfilled');
        expect(final.status).toBe('IN_PROGRESS');
        expect(await prisma.invoice.count()).toBe(0);
      }
    }
  });

  it('TC-CONC-04: parallel invoice issuing produces unique, gap-free numbers', async () => {
    const jobs = [];
    for (let i = 0; i < 8; i++) jobs.push(await completedJob());
    const invoices = await Promise.all(jobs.map(j => issueInvoice(f.admin, j.id)));
    const numbers = invoices.map(i => Number(i.number.slice(-6))).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('TC-CONC-05: double-click on "Issue invoice" creates only one invoice', async () => {
    const job = await completedJob();
    const results = await Promise.allSettled([issueInvoice(f.admin, job.id), issueInvoice(f.admin, job.id)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.invoice.count({ where: { jobId: job.id } })).toBe(1);
  });
});
