'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Users, Car, Wrench, CheckCircle2, TrendingUp, FileText, Download } from 'lucide-react';
import { api, money, POLL_INTERVAL_MS, STATUS_BADGE, STATUS_LABEL } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { ErrorBox } from '@/components/ui';

type MonthlyRow = {
  month: string;
  label: string;
  completedJobs: number;
  invoicedJobs: number | null;
  invoicedRevenue: string | null;
  paidRevenue: string | null;
};

type Dashboard = {
  statusCounts: Record<string, number>;
  activeJobs: number; completedToday: number; customers: number; vehicles: number;
  finance: { monthlyRevenue: string; unpaidCount: number; unpaidTotal: string } | null;
  monthlyHistory: MonthlyRow[];
  recentJobs: { id: string; jobNumber: number; description: string; status: string; updatedAt: string; estimatedTotal: string;
    vehicle: { plate: string; brand: string; model: string; customer: { fullName: string } }; technician: { fullName: string } | null }[];
};

const BAR_STATUSES = ['PENDING', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED', 'INVOICED'];
const BAR_COLORS: Record<string, string> = { PENDING: '#f59e0b', IN_PROGRESS: '#3b82f6', WAITING_PARTS: '#a855f7', COMPLETED: '#10b981', INVOICED: '#06b6d4' };

export default function DashboardPage() {
  const { me, can } = useMe();
  const { data, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<Dashboard>('/api/dashboard'),
    refetchInterval: POLL_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  const cards = [
    { label: 'Active jobs', value: data?.activeJobs, icon: Wrench, cls: 'blue' },
    { label: 'Completed today', value: data?.completedToday, icon: CheckCircle2, cls: 'green' },
    { label: 'Customers', value: data?.customers, icon: Users, cls: 'purple' },
    { label: 'Vehicles', value: data?.vehicles, icon: Car, cls: 'orange' },
  ];
  const maxBar = Math.max(1, ...BAR_STATUSES.map(s => data?.statusCounts[s] ?? 0));
  const maxMonthlyJobs = Math.max(1, ...(data?.monthlyHistory.map(m => m.completedJobs) ?? [1]));

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Welcome, {me?.fullName.split(' ')[0] ?? ''}</h1>
          <p className="page-subtitle">Live workshop overview · refreshes every {POLL_INTERVAL_MS / 1000}s</p>
        </div>
      </div>
      <ErrorBox error={error} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 20 }}>
        {cards.map(c => (
          <div key={c.label} className={`stat-card ${c.cls}`}>
            <div className="stat-icon"><c.icon size={18} /></div>
            <div className="stat-value">{c.value ?? '–'}</div>
            <div className="stat-label">{c.label}</div>
          </div>
        ))}
      </div>

      {data?.finance && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
          <div className="stat-card green"><div className="stat-icon"><TrendingUp size={18} /></div>
            <div className="stat-value" style={{ fontSize: 22 }}>{money(data.finance.monthlyRevenue)}</div><div className="stat-label">Invoiced this month</div></div>
          <div className="stat-card orange"><div className="stat-icon"><FileText size={18} /></div>
            <div className="stat-value" style={{ fontSize: 22 }}>{money(data.finance.unpaidTotal)}</div><div className="stat-label">{data.finance.unpaidCount} unpaid invoices</div></div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 20, marginBottom: 20 }}>
        <div className="glass-card" style={{ padding: 20 }}>
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>Jobs by status</h3>
          {BAR_STATUSES.map(s => {
            const n = data?.statusCounts[s] ?? 0;
            return (
              <div key={s} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', fontSize: 12, marginBottom: 4 }}><span style={{ flex: 1 }}>{STATUS_LABEL[s]}</span><b>{n}</b></div>
                <div style={{ height: 8, background: 'rgba(255,255,255,0.05)', borderRadius: 4 }}>
                  <div style={{ width: `${(n / maxBar) * 100}%`, height: '100%', background: BAR_COLORS[s], borderRadius: 4, transition: 'width .4s' }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="glass-card" style={{ padding: 20 }}>
          <h3 style={{ fontWeight: 700, marginBottom: 12 }}>{me?.role === 'TECHNICIAN' ? 'My recent jobs' : 'Recently updated jobs'}</h3>
          <table className="data-table">
            <tbody>
              {data?.recentJobs.map(j => (
                <tr key={j.id}>
                  <td><Link href={`/services/${j.id}`} style={{ color: '#60a5fa', fontWeight: 700 }}>#{j.jobNumber}</Link></td>
                  <td><b>{j.vehicle.plate}</b><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{j.vehicle.customer.fullName}</div></td>
                  <td style={{ fontSize: 12 }}>{j.description}</td>
                  <td style={{ fontSize: 12 }}>{j.technician?.fullName ?? '—'}</td>
                  <td><span className={`badge ${STATUS_BADGE[j.status]}`}>{STATUS_LABEL[j.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {data?.monthlyHistory && (
        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 16 }}>
            <h3 style={{ fontWeight: 700, flex: 1 }}>6-Month Service &amp; Revenue Summary</h3>
            {can('report:revenue') && (
              <a
                href="/api/reports/monthly?format=csv&months=6"
                download="monthly-summary.csv"
                className="btn-ghost"
                style={{ fontSize: 12, padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Download size={14} /> Export CSV
              </a>
            )}
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Month</th>
                <th>Completed Jobs</th>
                <th style={{ width: '28%' }}>Volume</th>
                {data.finance && <th>Invoiced</th>}
                {data.finance && <th>Invoiced Revenue</th>}
                {data.finance && <th>Paid Revenue</th>}
              </tr>
            </thead>
            <tbody>
              {data.monthlyHistory.map(row => (
                <tr key={row.month}>
                  <td style={{ fontWeight: 600 }}>{row.label}</td>
                  <td>{row.completedJobs}</td>
                  <td>
                    <div style={{ height: 8, background: 'rgba(255,255,255,0.06)', borderRadius: 4 }}>
                      <div style={{ width: `${(row.completedJobs / maxMonthlyJobs) * 100}%`, height: '100%', background: '#3b82f6', borderRadius: 4 }} />
                    </div>
                  </td>
                  {data.finance && <td>{row.invoicedJobs ?? 0}</td>}
                  {data.finance && <td style={{ fontWeight: 700 }}>{money(row.invoicedRevenue)}</td>}
                  {data.finance && <td style={{ color: '#10b981' }}>{money(row.paidRevenue)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
