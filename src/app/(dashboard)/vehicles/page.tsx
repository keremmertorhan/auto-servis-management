'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Plus } from 'lucide-react';
import { api, date, STATUS_BADGE, STATUS_LABEL } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { ErrorBox, Field, Modal, inputStyle } from '@/components/ui';

type Vehicle = {
  id: string; plate: string; vin: string | null; brand: string; model: string; year: number; color: string | null;
  customer: { fullName: string; phone: string };
  lastJob: { createdAt: string; status: string } | null;
};

export default function VehiclesPage() {
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const { can } = useMe();

  const { data, error, isLoading } = useQuery({
    queryKey: ['vehicles', search],
    queryFn: () => api<{ items: Vehicle[]; total: number }>(`/api/vehicles?pageSize=100&search=${encodeURIComponent(search)}`),
  });

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Vehicles</h1>
          <p className="page-subtitle">{data?.total ?? 0} registered vehicles · open a vehicle to see its full service history</p>
        </div>
        {can('vehicle:write') && <button className="btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> Add Vehicle</button>}
      </div>

      <div className="glass-card" style={{ padding: '12px 16px', marginBottom: 20 }}>
        <div style={{ position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input className="search-input" placeholder="Plate, VIN, brand, owner…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: '100%' }} />
        </div>
      </div>
      <ErrorBox error={error} />

      <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="data-table">
          <thead><tr><th>Plate</th><th>Vehicle</th><th>Owner</th><th>Last service</th><th></th></tr></thead>
          <tbody>
            {data?.items.map(v => (
              <tr key={v.id}>
                <td style={{ fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '0.04em' }}>{v.plate}</td>
                <td>{v.brand} {v.model} <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>({v.year}{v.color ? `, ${v.color}` : ''})</span></td>
                <td>{v.customer.fullName}<div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{v.customer.phone}</div></td>
                <td>{v.lastJob ? <>{date(v.lastJob.createdAt)} <span className={`badge ${STATUS_BADGE[v.lastJob.status]}`}>{STATUS_LABEL[v.lastJob.status]}</span></> : '—'}</td>
                <td><Link href={`/vehicles/${v.id}`} className="btn-ghost" style={{ padding: '5px 10px', fontSize: 12 }}>History</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        {isLoading && <div style={{ padding: 40, textAlign: 'center' }}>Loading…</div>}
      </div>

      {creating && <VehicleModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function VehicleModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [customerSearch, setCustomerSearch] = useState('');
  const [form, setForm] = useState({ customerId: '', plate: '', vin: '', brand: '', model: '', year: String(new Date().getFullYear()), color: '' });
  const customers = useQuery({
    queryKey: ['customers', 'picker', customerSearch],
    queryFn: () => api<{ items: { id: string; fullName: string; phone: string }[] }>(`/api/customers?pageSize=20&search=${encodeURIComponent(customerSearch)}`),
  });
  const m = useMutation({
    mutationFn: () => api('/api/vehicles', { method: 'POST', json: form }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['vehicles'] }); qc.invalidateQueries({ queryKey: ['customers'] }); onClose(); },
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const details = (m.error as { details?: Record<string, string[]> } | null)?.details ?? {};

  return (
    <Modal title="Add Vehicle" onClose={onClose}>
      <ErrorBox error={m.error} />
      <Field label="Find owner"><input className="form-input" style={inputStyle} value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} /></Field>
      <Field label="Owner" error={details.customerId?.[0]}>
        <select className="form-input" style={inputStyle} value={form.customerId} onChange={set('customerId')}>
          <option value="">Select…</option>
          {customers.data?.items.map(c => <option key={c.id} value={c.id}>{c.fullName} ({c.phone})</option>)}
        </select>
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Plate" error={details.plate?.[0]}><input className="form-input" style={inputStyle} value={form.plate} onChange={set('plate')} /></Field>
        <Field label="VIN (optional)" error={details.vin?.[0]}><input className="form-input" style={inputStyle} value={form.vin} onChange={set('vin')} /></Field>
        <Field label="Brand" error={details.brand?.[0]}><input className="form-input" style={inputStyle} value={form.brand} onChange={set('brand')} /></Field>
        <Field label="Model" error={details.model?.[0]}><input className="form-input" style={inputStyle} value={form.model} onChange={set('model')} /></Field>
        <Field label="Year" error={details.year?.[0]}><input className="form-input" style={inputStyle} value={form.year} onChange={set('year')} /></Field>
        <Field label="Colour"><input className="form-input" style={inputStyle} value={form.color} onChange={set('color')} /></Field>
      </div>
      <button className="btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={m.isPending} onClick={() => m.mutate()}>Save</button>
    </Modal>
  );
}
