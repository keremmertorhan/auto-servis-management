import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { authorize, can, type Actor } from '../auth/permissions';
import { ACTIVE_STATUSES } from '../domain/jobStatus';
import { round2, sumLines } from '../domain/money';
import { workshopDayStart, workshopMonthStart, workshopRecentMonthRanges } from '../domain/time';
import { audit } from './auditService';

export type MonthlySummaryRow = {
  month: string; // YYYY-MM
  label: string; // e.g. "Dec 2026"
  completedJobs: number;
  invoicedJobs: number | null;
  invoicedRevenue: string | null;
  paidRevenue: string | null;
};

export async function getMonthlySummary(actor: Actor, months = 6): Promise<MonthlySummaryRow[]> {
  authorize(actor, 'job:read');
  const ranges = workshopRecentMonthRanges(months);
  const since = ranges[0].start;
  const location = { locationId: actor.locationId };
  const includeRevenue = can(actor.role, 'report:revenue');

  const [completedJobs, invoices] = await Promise.all([
    prisma.serviceJob.findMany({
      where: { ...location, completedAt: { gte: since } },
      select: { completedAt: true },
    }),
    includeRevenue
      ? prisma.invoice.findMany({
          where: { job: location, status: { not: 'VOID' }, issuedAt: { gte: since } },
          select: { issuedAt: true, status: true, total: true },
        })
      : Promise.resolve([]),
  ]);

  return ranges.map(range => {
    const startMs = range.start.getTime();
    const endMs = range.end.getTime();
    const completedCount = completedJobs.filter(j => {
      const t = j.completedAt?.getTime();
      return t !== undefined && t >= startMs && t < endMs;
    }).length;

    if (!includeRevenue) {
      return {
        month: range.key,
        label: range.label,
        completedJobs: completedCount,
        invoicedJobs: null,
        invoicedRevenue: null,
        paidRevenue: null,
      };
    }

    const monthInvoices = invoices.filter(inv => {
      const t = inv.issuedAt.getTime();
      return t >= startMs && t < endMs;
    });
    const invoicedSum = monthInvoices.reduce((acc, inv) => acc.add(inv.total), new Prisma.Decimal(0));
    const paidSum = monthInvoices
      .filter(inv => inv.status === 'PAID')
      .reduce((acc, inv) => acc.add(inv.total), new Prisma.Decimal(0));

    return {
      month: range.key,
      label: range.label,
      completedJobs: completedCount,
      invoicedJobs: monthInvoices.length,
      invoicedRevenue: round2(invoicedSum).toFixed(2),
      paidRevenue: round2(paidSum).toFixed(2),
    };
  });
}

export async function exportMonthlySummaryCsv(actor: Actor, months = 6): Promise<string> {
  authorize(actor, 'report:revenue');
  const rows = await getMonthlySummary(actor, months);
  await audit(prisma, actor, 'report.export', 'Report', 'monthly-summary', { months: rows.length });
  const header = 'month,completed_jobs,invoiced_jobs,invoiced_revenue_try,paid_revenue_try';
  const body = rows.map(r =>
    `${r.month},${r.completedJobs},${r.invoicedJobs ?? 0},${r.invoicedRevenue ?? '0.00'},${r.paidRevenue ?? '0.00'}`);
  return [header, ...body].join('\n') + '\n';
}

export async function getDashboard(actor: Actor) {
  authorize(actor, 'job:read');
  const now = new Date();
  const startOfDay = workshopDayStart(now);
  const startOfMonth = workshopMonthStart(now);
  const location = { locationId: actor.locationId };

  const [statusCounts, completedToday, customers, vehicles, recentJobs, monthlyHistory] = await Promise.all([
    prisma.serviceJob.groupBy({ by: ['status'], where: location, _count: { _all: true } }),
    prisma.serviceJob.count({ where: { ...location, completedAt: { gte: startOfDay } } }),
    prisma.customer.count(),
    prisma.vehicle.count(),
    prisma.serviceJob.findMany({
      where: actor.role === 'TECHNICIAN' ? { ...location, technicianId: actor.id } : location,
      orderBy: { updatedAt: 'desc' },
      take: 6,
      include: {
        vehicle: { select: { plate: true, brand: true, model: true, customer: { select: { fullName: true } } } },
        technician: { select: { fullName: true } },
        lineItems: { select: { quantity: true, unitPrice: true } },
      },
    }),
    getMonthlySummary(actor, 6),
  ]);

  const counts = Object.fromEntries(statusCounts.map(s => [s.status, s._count._all]));
  const activeJobs = ACTIVE_STATUSES.reduce((n, s) => n + (counts[s] ?? 0), 0);

  let finance: { monthlyRevenue: string; unpaidCount: number; unpaidTotal: string } | null = null;
  if (can(actor.role, 'report:revenue')) {
    const [revenue, unpaid] = await Promise.all([
      prisma.invoice.aggregate({
        where: { job: location, status: { not: 'VOID' }, issuedAt: { gte: startOfMonth } },
        _sum: { total: true },
      }),
      prisma.invoice.aggregate({
        where: { job: location, status: 'ISSUED' },
        _sum: { total: true },
        _count: { _all: true },
      }),
    ]);
    finance = {
      monthlyRevenue: (revenue._sum.total ?? 0).toString(),
      unpaidCount: unpaid._count._all,
      unpaidTotal: (unpaid._sum.total ?? 0).toString(),
    };
  }

  return {
    statusCounts: counts,
    activeJobs,
    completedToday,
    customers,
    vehicles,
    finance,
    monthlyHistory,
    recentJobs: recentJobs.map(({ lineItems, ...j }) => ({ ...j, estimatedTotal: sumLines(lineItems) })),
  };
}
