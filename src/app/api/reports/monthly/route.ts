import { NextResponse } from 'next/server';
import { route, requireActor, searchParams } from '@/server/http';
import { exportMonthlySummaryCsv, getMonthlySummary } from '@/server/services/dashboardService';

export const GET = route(async request => {
  const actor = await requireActor();
  const q = searchParams(request);
  const parsed = Number(q.months ?? 6);
  const months = Number.isFinite(parsed) && parsed >= 1 ? Math.min(24, Math.floor(parsed)) : 6;

  if (q.format === 'csv') {
    const csv = await exportMonthlySummaryCsv(actor, months);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="monthly-summary.csv"',
      },
    });
  }

  const rows = await getMonthlySummary(actor, months);
  return { months: rows.length, rows };
});
