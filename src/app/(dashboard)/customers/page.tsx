'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Plus, Phone, Mail, Car } from 'lucide-react';
import { api, date } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { ErrorBox, Field, Modal, inputStyle } from '@/components/ui';

type Customer = { id: string; fullName: string; phone: string; email: string | null; address: string | null; createdAt: string; _count: { vehicles: number } };

export default function CustomersPage() {
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const { can } = useMe();

  const { data, error, isLoading } = useQuery({
    queryKey: ['customers', search],
    queryFn: () => api<{ items: Customer[]; total: number }>(`/api/customers?pageSize=100&search=${encodeURIComponent(search)}`),
  });

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="page-subtitle">{data?.total ?? 0} registered customers</p>
        </div>
        {can('customer:write') && <button className="btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> Add Customer</button>}
      </div>

      <div className="glass-card" style={{ padding: '12px 16px', marginBottom: 20 }}>
        <div style={{ position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input className="search-input" placeholder="Search by name, phone or email…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: '100%' }} />
        </div>
      </div>
      <ErrorBox error={error} />

      <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="data-table">
          <thead><tr><th>Name</th><th>Contact</th><th>Address</th><th>Vehicles</th><th>Since</th></tr></thead>
          <tbody>
            {data?.items.map(c => (
              <tr key={c.id}>
                <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{c.fullName}</td>
                <td style={{ fontSize: 12 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Phone size={11} /> {c.phone}</div>
                  {c.email && <div style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--text-muted)' }}><Mail size={11} /> {c.email}</div>}
                </td>
                <td style={{ fontSize: 12 }}>{c.address ?? '—'}</td>
                <td><span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Car size={12} /> {c._count.vehicles}</span></td>
                <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{date(c.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {isLoading && <div style={{ padding: 40, textAlign: 'center' }}>Loading…</div>}
      </div>

      {creating && <CustomerModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function CustomerModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', address: '' });
  const m = useMutation({
    mutationFn: () => api('/api/customers', { method: 'POST', json: form }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['customers'] }); onClose(); },
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const details = (m.error as { details?: Record<string, string[]> } | null)?.details ?? {};

  return (
    <Modal title="Add Customer" onClose={onClose}>
      <ErrorBox error={m.error} />
      <Field label="Full name" error={details.fullName?.[0]}><input className="form-input" style={inputStyle} value={form.fullName} onChange={set('fullName')} /></Field>
      <Field label="Phone" error={details.phone?.[0]}><input className="form-input" style={inputStyle} value={form.phone} onChange={set('phone')} /></Field>
      <Field label="Email" error={details.email?.[0]}><input className="form-input" style={inputStyle} value={form.email} onChange={set('email')} /></Field>
      <Field label="Address"><input className="form-input" style={inputStyle} value={form.address} onChange={set('address')} /></Field>
      <button className="btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={m.isPending} onClick={() => m.mutate()}>Save</button>
    </Modal>
  );
}
