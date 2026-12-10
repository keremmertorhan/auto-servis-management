import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { resetDb, type Fixture } from '../helpers';
import { addLineItem, changeStatus, createJob, getJob } from '@/server/services/jobService';
import { issueInvoice } from '@/server/services/invoiceService';

/**
 * Concurrency control integration tests covering optimistic locking (version),
 * pessimistic row locking (SELECT ... FOR UPDATE), and gap-free invoice numbering.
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
        issueInvoice(f.admin, job.id, { version: job.version }),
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
    const invoices = await Promise.all(jobs.map(j => issueInvoice(f.admin, j.id, { version: j.version })));
    const numbers = invoices.map(i => Number(i.number.slice(-6))).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('TC-CONC-05: double-click on "Issue invoice" creates only one invoice', async () => {
    const job = await completedJob();
    const results = await Promise.allSettled([
      issueInvoice(f.admin, job.id, { version: job.version }),
      issueInvoice(f.admin, job.id, { version: job.version }),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.invoice.count({ where: { jobId: job.id } })).toBe(1);
  });

  it('TC-CONC-06: issuing an invoice with a stale version after items were added is rejected with 409', async () => {
    const job = await completedJob();
    const adminSeenVersion = job.version;
    // Technician reopens the job, adds an extra item, and re-completes it after admin reviewed the page.
    let v = adminSeenVersion;
    ({ version: v } = await changeStatus(f.tech, job.id, { toStatus: 'IN_PROGRESS', version: v }));
    ({ version: v } = await addLineItem(f.tech, job.id, { partId: f.labour.id, quantity: '2', version: v }));
    ({ version: v } = await changeStatus(f.tech, job.id, { toStatus: 'COMPLETED', version: v }));

    await expect(issueInvoice(f.admin, job.id, { version: adminSeenVersion }))
      .rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' });
    expect(await prisma.invoice.count({ where: { jobId: job.id } })).toBe(0);

    // After reloading to the latest version, issuing succeeds and includes the newly added item.
    const invoice = await issueInvoice(f.admin, job.id, { version: v });
    expect(await prisma.invoiceLine.count({ where: { invoiceId: invoice.id } })).toBe(2);
  });
});
