import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { resetDb, type Fixture } from '../helpers';
import { addLineItem, changeStatus, createJob, getJob } from '@/server/services/jobService';
import { issueInvoice, markInvoicePaid, voidInvoice } from '@/server/services/invoiceService';
import { getVehicleHistory } from '@/server/services/vehicleService';
import { exportMonthlySummaryCsv, getMonthlySummary } from '@/server/services/dashboardService';
import { ConflictError, ForbiddenError, NotFoundError } from '@/server/errors';

let f: Fixture;

beforeEach(async () => {
  f = await resetDb();
});

async function completedJob(items = 2) {
  const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'Service', technicianId: f.tech.id });
  let v = job.version;
  ({ version: v } = await changeStatus(f.tech, job.id, { toStatus: 'IN_PROGRESS', version: v }));
  for (let i = 0; i < items; i++) {
    ({ version: v } = await addLineItem(f.tech, job.id, { partId: i % 2 ? f.labour.id : f.oil.id, quantity: '1', version: v }));
  }
  ({ version: v } = await changeStatus(f.tech, job.id, { toStatus: 'COMPLETED', version: v }));
  return { id: job.id, version: v };
}

describe('Service job workflow (UAT)', () => {
  it('TC-JOB-01: creates a job in PENDING with a history entry', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'Oil change' });
    const detail = await getJob(f.admin, job.id);
    expect(detail.status).toBe('PENDING');
    expect(detail.statusHistory).toHaveLength(1);
  });

  it('TC-JOB-02: rejects an invalid status transition', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x', technicianId: f.tech.id });
    await expect(changeStatus(f.tech, job.id, { toStatus: 'COMPLETED', version: 1 })).rejects.toThrow(ConflictError);
  });

  it('TC-JOB-03: a technician cannot change a job assigned to someone else', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x', technicianId: f.tech.id });
    await expect(changeStatus(f.tech2, job.id, { toStatus: 'IN_PROGRESS', version: 1 })).rejects.toThrow(ForbiddenError);
  });

  it('TC-JOB-04: catalogue price is copied into the line item', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x', technicianId: f.tech.id });
    await addLineItem(f.tech, job.id, { partId: f.oil.id, quantity: '1', version: 1 });
    await prisma.part.update({ where: { id: f.oil.id }, data: { unitPrice: '9999.00' } });
    const detail = await getJob(f.admin, job.id);
    expect(detail.lineItems[0].unitPrice.toFixed(2)).toBe('1250.00');
  });

  it('TC-HIST-01: vehicle history lists all jobs newest first', async () => {
    await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'first' });
    await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'second' });
    const h = await getVehicleHistory(f.reception, f.vehicle.id);
    expect(h.jobs.map(j => j.description)).toEqual(['second', 'first']);
  });
});

describe('Invoicing (UAT)', () => {
  it('TC-INV-01: issues an invoice with correct totals and locks the job', async () => {
    const job = await completedJob(2);
    const inv = await issueInvoice(f.admin, job.id, { version: job.version });
    expect(inv.number).toMatch(/^INV-\d{4}-000001$/);
    expect(inv.subtotal.toFixed(2)).toBe('1850.00');
    expect(inv.total.toFixed(2)).toBe('2220.00');
    expect((await getJob(f.admin, job.id)).status).toBe('INVOICED');
  });

  it('TC-INV-02: only completed jobs can be invoiced', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x' });
    await expect(issueInvoice(f.admin, job.id, { version: job.version })).rejects.toThrow(ConflictError);
  });

  it('TC-INV-03: a job cannot be invoiced twice', async () => {
    const job = await completedJob();
    await issueInvoice(f.admin, job.id, { version: job.version });
    const latest = await getJob(f.admin, job.id);
    await expect(issueInvoice(f.admin, job.id, { version: latest.version })).rejects.toThrow(/already been invoiced/);
  });

  it('TC-INV-04: invoiced job items can no longer be changed', async () => {
    const job = await completedJob();
    await issueInvoice(f.admin, job.id, { version: job.version });
    const { version } = await getJob(f.admin, job.id);
    await expect(addLineItem(f.admin, job.id, { partId: f.oil.id, quantity: '1', version })).rejects.toThrow(ConflictError);
  });

  it('TC-INV-05: voiding reopens the job and a new number is used next time', async () => {
    const job = await completedJob();
    const first = await issueInvoice(f.admin, job.id, { version: job.version });
    await voidInvoice(f.admin, first.id, { reason: 'wrong price' });
    const reopened = await getJob(f.admin, job.id);
    expect(reopened.status).toBe('COMPLETED');
    const second = await issueInvoice(f.admin, job.id, { version: reopened.version });
    expect(second.number).toMatch(/000002$/);
  });

  it('TC-INV-06: a paid invoice cannot be voided', async () => {
    const job = await completedJob();
    const inv = await issueInvoice(f.admin, job.id, { version: job.version });
    await markInvoicePaid(f.admin, inv.id);
    await expect(voidInvoice(f.admin, inv.id, { reason: 'x' })).rejects.toThrow(ConflictError);
  });

  it('TC-INV-07: every invoice action is written to the audit log', async () => {
    const job = await completedJob();
    const inv = await issueInvoice(f.admin, job.id, { version: job.version });
    await markInvoicePaid(f.admin, inv.id);
    const logs = await prisma.auditLog.findMany({ where: { entityId: inv.id }, orderBy: { createdAt: 'asc' } });
    expect(logs.map(l => l.action)).toEqual(['invoice.issue', 'invoice.pay']);
  });
});

describe('Location isolation', () => {
  it('TC-LOC-01: users cannot see jobs of another branch', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x' });
    await expect(getJob(f.foreignAdmin, job.id)).rejects.toThrow(NotFoundError);
  });
});

describe('Monthly reporting and CSV export', () => {
  it('TC-RPT-01: admin retrieves 6-month summary totals and exports CSV with audit log', async () => {
    const job = await completedJob(2);
    const inv = await issueInvoice(f.admin, job.id, { version: job.version });
    await markInvoicePaid(f.admin, inv.id);

    const summary = await getMonthlySummary(f.admin, 6);
    expect(summary).toHaveLength(6);
    const current = summary[summary.length - 1];
    expect(current.completedJobs).toBe(1);
    expect(current.invoicedJobs).toBe(1);
    expect(current.invoicedRevenue).toBe('2220.00');
    expect(current.paidRevenue).toBe('2220.00');

    const csv = await exportMonthlySummaryCsv(f.admin, 6);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('month,completed_jobs,invoiced_jobs,invoiced_revenue_try,paid_revenue_try');
    expect(lines).toHaveLength(7);
    expect(lines[lines.length - 1]).toContain(',1,1,2220.00,2220.00');

    const logs = await prisma.auditLog.findMany({ where: { action: 'report.export' } });
    expect(logs).toHaveLength(1);
  });
});
