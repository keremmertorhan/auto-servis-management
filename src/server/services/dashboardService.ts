import { prisma } from '../db';
import { authorize, can, type Actor } from '../auth/permissions';
import { ACTIVE_STATUSES } from '../domain/jobStatus';
import { sumLines } from '../domain/money';
import { workshopDayStart, workshopMonthStart } from '../domain/time';

export async function getDashboard(actor: Actor) {
  authorize(actor, 'job:read');
  const now = new Date();
  const startOfDay = workshopDayStart(now);
  const startOfMonth = workshopMonthStart(now);
  const location = { locationId: actor.locationId };

  const [statusCounts, completedToday, customers, vehicles, recentJobs] = await Promise.all([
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
    recentJobs: recentJobs.map(({ lineItems, ...j }) => ({ ...j, estimatedTotal: sumLines(lineItems) })),
  };
}
