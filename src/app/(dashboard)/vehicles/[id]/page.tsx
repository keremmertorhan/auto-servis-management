'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { api, date, money, STATUS_BADGE, STATUS_LABEL } from '@/lib/api';
import { ErrorBox } from '@/components/ui';

type History = {
  plate: string; vin: string | null; brand: string; model: string; year: number; color: string | null;
  customer: { fullName: string; phone: string; email: string | null };
  jobs: {
    id: string; jobNumber: number; description: string; status: string; mileage: number | null; createdAt: string;
    estimatedTotal: string; technician: { fullName: string } | null; location: { name: string };
    lineItems: { description: string; quantity: string }[];
    invoice: { id: string; number: string; total: string; status: string } | null;
  }[];
};

export default function VehicleHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, isLoading } = useQuery({ queryKey: ['vehicle', id], queryFn: () => api<History>(`/api/vehicles/${id}`) });

  if (isLoading) return <div className="page-content">Loading…</div>;
  if (!data) return <div className="page-content"><ErrorBox error={error} /></div>;

  return (
    <div className="page-content">
      <Link href="/vehicles" className="btn-ghost" style={{ padding: '6px 10px', fontSize: 12, marginBottom: 16, display: 'inline-flex' }}>
        <ArrowLeft size={14} /> Back to vehicles
      </Link>
      <div className="page-header">
        <div>
          <h1 className="page-title">{data.plate}</h1>
          <p className="page-subtitle">
            {data.brand} {data.model} ({data.year}{data.color ? `, ${data.color}` : ''}){data.vin ? ` · VIN ${data.vin}` : ''} · Owner: {data.customer.fullName}, {data.customer.phone}
          </p>
        </div>
      </div>

      <h3 style={{ fontWeight: 700, marginBottom: 12 }}>Service history ({data.jobs.length} jobs)</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {data.jobs.map(j => (
          <div key={j.id} className="glass-card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <Link href={`/services/${j.id}`} style={{ color: '#60a5fa', fontWeight: 700 }}>#{j.jobNumber}</Link>
              <span className={`badge ${STATUS_BADGE[j.status]}`}>{STATUS_LABEL[j.status]}</span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{date(j.createdAt)} · {j.location.name} · {j.technician?.fullName ?? 'Unassigned'}{j.mileage ? ` · ${j.mileage.toLocaleString()} km` : ''}</span>
              <span style={{ marginLeft: 'auto', fontWeight: 700 }}>{j.invoice ? `${j.invoice.number}: ${money(j.invoice.total)}` : money(j.estimatedTotal)}</span>
            </div>
            <div style={{ fontSize: 13 }}>{j.description}</div>
            {j.lineItems.length > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                {j.lineItems.map(li => `${li.description} ×${Number(li.quantity)}`).join(' · ')}
              </div>
            )}
          </div>
        ))}
        {data.jobs.length === 0 && <div style={{ color: 'var(--text-muted)' }}>No service history yet.</div>}
      </div>
    </div>
  );
}
