import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/server/db';
import { resetDb, type Fixture } from '../helpers';
import { login, resetLoginThrottle } from '@/server/services/authService';
import { validateSession, revokeAllSessions } from '@/server/auth/session';
import { addLineItem, createJob } from '@/server/services/jobService';
import { issueInvoice, listInvoices, markInvoicePaid } from '@/server/services/invoiceService';
import { getVehicleHistory } from '@/server/services/vehicleService';
import { listAuditLogs } from '@/server/services/auditService';
import { exportMonthlySummaryCsv, getDashboard } from '@/server/services/dashboardService';
import { hashPassword } from '@/server/auth/password';

let f: Fixture;

beforeEach(async () => {
  f = await resetDb();
  resetLoginThrottle();
  await prisma.user.update({ where: { username: 'admin' }, data: { passwordHash: await hashPassword('Secret123!') } });
});

describe('Authentication', () => {
  it('TC-AUTH-01: valid login creates a server-side session; only the token hash is stored', async () => {
    const { session } = await login({ username: 'admin', password: 'Secret123!' });
    const actor = await validateSession(session.token);
    expect(actor?.role).toBe('ADMIN');
    const stored = await prisma.session.findMany();
    expect(stored).toHaveLength(1);
    expect(stored[0].id).not.toBe(session.token);
  });

  it('TC-AUTH-02: wrong password and unknown user return the same error', async () => {
    const a = await login({ username: 'admin', password: 'wrong' }).catch(e => e);
    const b = await login({ username: 'nobody', password: 'wrong' }).catch(e => e);
    expect(a.status).toBe(401);
    expect(a.message).toBe(b.message);
  });

  it('TC-AUTH-03: login is throttled per (username, IP) after 5 failed attempts without locking out other IPs', async () => {
    for (let i = 0; i < 5; i++) {
      await login({ username: 'admin', password: 'wrong' }, '10.0.0.99').catch(() => undefined);
    }
    await expect(login({ username: 'admin', password: 'Secret123!' }, '10.0.0.99')).rejects.toMatchObject({ status: 429 });
    // Legitimate administrator on a different IP must not be locked out (DoS protection).
    const { user } = await login({ username: 'admin', password: 'Secret123!' }, '10.0.0.10');
    expect(user.username).toBe('admin');
  });

  it('TC-AUTH-04: deactivating a user and revoking sessions takes effect immediately', async () => {
    const { session, user } = await login({ username: 'admin', password: 'Secret123!' });
    await revokeAllSessions(user.id);
    expect(await validateSession(session.token)).toBeNull();
  });

  it('TC-AUTH-05: expired sessions are rejected', async () => {
    const { session } = await login({ username: 'admin', password: 'Secret123!' });
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await validateSession(session.token)).toBeNull();
  });

  it('TC-AUTH-06: login throttling applies progressive exponential backoff and clears on valid login', async () => {
    let clock = Date.now();
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => clock);
    try {
      for (let i = 0; i < 5; i++) {
        await login({ username: 'admin', password: 'wrong' }, 'local').catch(() => undefined);
      }
      // 5th failure sets an initial 15-second cooldown rather than an immediate 15-minute lockout.
      const firstBlock = await login({ username: 'admin', password: 'Secret123!' }, 'local').catch(e => e);
      expect(firstBlock.status).toBe(429);
      expect(firstBlock.retryAfterSeconds).toBe(15);

      // Once 15s pass, another failed attempt doubles the cooldown to 30s.
      clock += 16_000;
      const sixthFail = await login({ username: 'admin', password: 'wrong' }, 'local').catch(e => e);
      expect(sixthFail.status).toBe(401);

      const secondBlock = await login({ username: 'admin', password: 'Secret123!' }, 'local').catch(e => e);
      expect(secondBlock.status).toBe(429);
      expect(secondBlock.retryAfterSeconds).toBe(30);

      // After the 30s cooldown expires, a valid login succeeds and resets the failure counter.
      clock += 31_000;
      const { user } = await login({ username: 'admin', password: 'Secret123!' }, 'local');
      expect(user.username).toBe('admin');
    } finally {
      nowSpy.mockRestore();
    }
  });
});

describe('Authorisation (RBAC) on the service layer', () => {
  it('TC-RBAC-01: technician cannot issue invoices', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x' });
    await expect(issueInvoice(f.tech, job.id, { version: job.version })).rejects.toMatchObject({ status: 403 });
  });

  it('TC-RBAC-02: technician cannot list invoices or mark them paid', async () => {
    await expect(listInvoices(f.tech, {})).rejects.toMatchObject({ status: 403 });
    await expect(markInvoicePaid(f.tech, '00000000-0000-0000-0000-000000000000')).rejects.toMatchObject({ status: 403 });
  });

  it('TC-RBAC-03: technician cannot add an item with a custom price', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x', technicianId: f.tech.id });
    await expect(addLineItem(f.tech, job.id, { type: 'PART', description: 'gold', unitPrice: '1', quantity: '1', version: 1 }))
      .rejects.toMatchObject({ status: 403 });
  });

  it('TC-RBAC-04: technician cannot override a catalogue price', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'x', technicianId: f.tech.id });
    const { item } = await addLineItem(f.tech, job.id, { partId: f.oil.id, unitPrice: '1.00', quantity: '1', version: 1 });
    expect(item.unitPrice.toFixed(2)).toBe('1250.00');
  });

  it('TC-RBAC-05: receptionist cannot read the audit log', async () => {
    await expect(listAuditLogs(f.reception)).rejects.toMatchObject({ status: 403 });
  });

  it('TC-RBAC-06: invoice data is hidden from technicians in vehicle history and dashboard', async () => {
    const h = await getVehicleHistory(f.tech, f.vehicle.id);
    expect(h.jobs.every(j => j.invoice === null)).toBe(true);
    const dash = await getDashboard(f.tech);
    expect(dash.finance).toBeNull();
    expect(dash.monthlyHistory.every(m => m.invoicedRevenue === null)).toBe(true);
  });

  it('TC-RBAC-07: receptionist cannot create jobs with invalid input (validation)', async () => {
    await expect(createJob(f.reception, { vehicleId: 'not-a-uuid', description: '' })).rejects.toMatchObject({ status: 400 });
  });

  it('TC-RBAC-08: technicians and receptionists cannot export monthly revenue CSV', async () => {
    await expect(exportMonthlySummaryCsv(f.tech, 6)).rejects.toMatchObject({ status: 403 });
    await expect(exportMonthlySummaryCsv(f.reception, 6)).rejects.toMatchObject({ status: 403 });
  });
});
