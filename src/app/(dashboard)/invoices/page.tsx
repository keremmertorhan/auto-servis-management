'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api, date, money } from '@/lib/api';
import { ErrorBox } from '@/components/ui';

type Invoice = {
  id: string; number: string; customerName: string; vehiclePlate: string; status: string; total: string; issuedAt: string;
  job: { jobNumber: number }; _count: { lines: number };
};
type Summary = { status: string; _sum: { total: string | null }; _count: { _all: number } };

const BADGE: Record<string, string> = { ISSUED: 'badge-unpaid', PAID: 'badge-paid', VOID: 'badge-cancelled' };

export default function InvoicesPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const { data, error, isLoading } = useQuery({
    queryKey: ['invoices', search, status],
    queryFn: () => api<{ items: Invoice[]; total: number; summary: Summary[] }>(
      `/api/invoices?pageSize=100&search=${encodeURIComponent(search)}${status ? `&status=${status}` : ''}`),
  });
  const sum = (s: string) => data?.summary.find(x => x.status === s);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Invoices</h1>
          <p className="page-subtitle">Invoices are created from completed service jobs and cannot be edited after issue</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 20 }}>
        {(['ISSUED', 'PAID', 'VOID'] as const).map((s, i) => (
          <div key={s} className={`stat-card ${['orange', 'green', 'purple'][i]}`}>
            <div className="stat-label">{s === 'ISSUED' ? 'Unpaid' : s === 'PAID' ? 'Paid' : 'Voided'} ({sum(s)?._count._all ?? 0})</div>
            <div className="stat-value" style={{ fontSize: 22 }}>{money(sum(s)?._sum.total)}</div>
          </div>
        ))}
      </div>

      <div className="glass-card" style={{ padding: '12px 16px', marginBottom: 20, display: 'flex', gap: 12 }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input className="search-input" placeholder="Invoice no, customer, plate…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: '100%' }} />
        </div>
        <select className="search-input" value={status} onChange={e => setStatus(e.target.value)} style={{ width: 160, paddingLeft: 10 }}>
          <option value="">All statuses</option><option value="ISSUED">Unpaid</option><option value="PAID">Paid</option><option value="VOID">Void</option>
        </select>
      </div>
      <ErrorBox error={error} />

      <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="data-table">
          <thead><tr><th>Number</th><th>Customer</th><th>Vehicle</th><th>Job</th><th>Lines</th><th>Issued</th><th>Total</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {data?.items.map(inv => (
              <tr key={inv.id}>
                <td style={{ fontWeight: 700, color: '#60a5fa' }}>{inv.number}</td>
                <td>{inv.customerName}</td>
                <td>{inv.vehiclePlate}</td>
                <td>#{inv.job.jobNumber}</td>
                <td>{inv._count.lines}</td>
                <td style={{ fontSize: 12 }}>{date(inv.issuedAt)}</td>
                <td style={{ fontWeight: 700 }}>{money(inv.total)}</td>
                <td><span className={`badge ${BADGE[inv.status]}`}>{inv.status === 'ISSUED' ? 'Unpaid' : inv.status === 'PAID' ? 'Paid' : 'Void'}</span></td>
                <td><Link href={`/invoices/${inv.id}`} className="btn-ghost" style={{ padding: '5px 10px', fontSize: 12 }}>View</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!isLoading && data?.items.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>No invoices yet. Complete a service job and issue an invoice from its page.</div>}
        {isLoading && <div style={{ padding: 40, textAlign: 'center' }}>Loading…</div>}
      </div>
    </div>
  );
}
