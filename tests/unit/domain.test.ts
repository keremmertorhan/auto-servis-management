import { describe, expect, it } from 'vitest';
import { calculateTotals, lineTotal } from '@/server/domain/money';
import { canTransition, JOB_TRANSITIONS } from '@/server/domain/jobStatus';
import { can, ROLE_PERMISSIONS } from '@/server/auth/permissions';
import { workshopDayStart, workshopMonthStart, workshopRecentMonthRanges, workshopYear } from '@/server/domain/time';

describe('money calculations', () => {
  it('uses exact decimal arithmetic (no floating point drift)', () => {
    // 0.1 + 0.2 in floating point is 0.30000000000000004
    const t = calculateTotals([{ quantity: 1, unitPrice: '0.10' }, { quantity: 1, unitPrice: '0.20' }], 0);
    expect(t.subtotal.toString()).toBe('0.3');
  });

  it('rounds line totals half-up to 2 decimals', () => {
    expect(lineTotal({ quantity: '0.5', unitPrice: '0.05' }).toFixed(2)).toBe('0.03');
  });

  it('calculates VAT and total', () => {
    const t = calculateTotals([{ quantity: 1, unitPrice: '1250.00' }, { quantity: '1.5', unitPrice: '600.00' }], '0.20');
    expect(t.subtotal.toFixed(2)).toBe('2150.00');
    expect(t.taxAmount.toFixed(2)).toBe('430.00');
    expect(t.total.toFixed(2)).toBe('2580.00');
  });
});

describe('job status state machine', () => {
  it('allows the normal workflow', () => {
    expect(canTransition('PENDING', 'IN_PROGRESS')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'COMPLETED')).toBe(true);
  });

  it('never allows manual transition to INVOICED', () => {
    for (const from of Object.keys(JOB_TRANSITIONS) as (keyof typeof JOB_TRANSITIONS)[]) {
      expect(canTransition(from, 'INVOICED')).toBe(false);
    }
  });

  it('treats INVOICED and CANCELLED as final', () => {
    expect(JOB_TRANSITIONS.INVOICED).toHaveLength(0);
    expect(JOB_TRANSITIONS.CANCELLED).toHaveLength(0);
  });
});

describe('RBAC matrix', () => {
  it('denies all financial permissions to technicians', () => {
    for (const p of ['invoice:read', 'invoice:issue', 'invoice:markPaid', 'invoice:void', 'job:overridePrice', 'report:revenue'] as const) {
      expect(can('TECHNICIAN', p)).toBe(false);
    }
  });

  it('lets receptionists view but not issue invoices', () => {
    expect(can('RECEPTIONIST', 'invoice:read')).toBe(true);
    expect(can('RECEPTIONIST', 'invoice:issue')).toBe(false);
  });

  it('gives administrators every permission', () => {
    const all = new Set(Object.values(ROLE_PERMISSIONS).flat());
    for (const p of all) expect(can('ADMIN', p)).toBe(true);
  });
});

describe('workshop timezone calculations', () => {
  it('computes year, day start, and month start in Europe/Istanbul across UTC midnight', () => {
    // 2026-12-31 21:30 UTC is already 2027-01-01 00:30 in Europe/Istanbul (UTC+3).
    const instant = new Date('2026-12-31T21:30:00.000Z');
    expect(workshopYear(instant, 'Europe/Istanbul')).toBe(2027);
    expect(workshopDayStart(instant, 'Europe/Istanbul').toISOString()).toBe('2026-12-31T21:00:00.000Z');
    expect(workshopMonthStart(instant, 'Europe/Istanbul').toISOString()).toBe('2026-12-31T21:00:00.000Z');
  });

  it('builds 6 contiguous recent month ranges in the workshop timezone', () => {
    const instant = new Date('2026-12-10T12:00:00.000Z');
    const ranges = workshopRecentMonthRanges(6, instant, 'Europe/Istanbul');
    expect(ranges.map(r => r.key)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i].start.getTime()).toBe(ranges[i - 1].end.getTime());
    }
  });
});
