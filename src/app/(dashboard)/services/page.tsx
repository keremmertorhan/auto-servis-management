'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wrench, Search, Plus, AlertCircle, RefreshCw } from 'lucide-react';
import { api, money, date, POLL_INTERVAL_MS, STATUS_BADGE, STATUS_LABEL } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { Modal, Field, ErrorBox, inputStyle } from '@/components/ui';

type Job = {
  id: string; jobNumber: number; description: string; status: string; version: number; createdAt: string;
  estimatedTotal: string;
  vehicle: { plate: string; brand: string; model: string; customer: { fullName: string } };
  technician: { fullName: string } | null;
};
type JobList = { items: Job[]; total: number; statusCounts: Record<string, number> };

const FILTERS = ['ALL', 'PENDING', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED', 'INVOICED', 'CANCELLED'];

export default function ServicesPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [creating, setCreating] = useState(false);
  const { can } = useMe();

  const params = new URLSearchParams({ pageSize: '50' });
  if (search) params.set('search', search);
  if (status !== 'ALL') params.set('status', status);

  // Near-real-time: the list is refetched every POLL_INTERVAL_MS, including in
  // background tabs so passive workshop status displays stay synchronized.
  const { data, isLoading, error, dataUpdatedAt, isFetching } = useQuery({
    queryKey: ['jobs', search, status],
    queryFn: () => api<JobList>(`/api/jobs?${params}`),
    refetchInterval: POLL_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  const counts = data?.statusCounts ?? {};
  const totalAll = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="page-content">
      <div className="page-header animate-fade-in-up">
        <div>
          <h1 className="page-title">Service Jobs</h1>
          <p className="page-subtitle" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={12} className={isFetching ? 'spin' : ''} />
            Auto-refresh every {POLL_INTERVAL_MS / 1000}s · last update {dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleTimeString() : '—'}
          </p>
        </div>
        {can('job:create') && (
          <button className="btn-primary" onClick={() => setCreating(true)}>
            <Plus size={16} /> New Service Job
          </button>
        )}
      </div>

      <div className="glass-card" style={{ padding: '12px 16px', marginBottom: '20px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        {FILTERS.map(s => {
          const active = status === s;
          const count = s === 'ALL' ? totalAll : counts[s] ?? 0;
          return (
            <button key={s} onClick={() => setStatus(s)} className="btn-ghost"
              style={{
                padding: '6px 12px', fontSize: '12px',
                borderColor: active ? 'rgba(59,130,246,0.5)' : undefined,
                background: active ? 'rgba(59,130,246,0.15)' : undefined,
                color: active ? '#60a5fa' : undefined,
              }}>
              {s === 'ALL' ? 'All' : STATUS_LABEL[s]} <span style={{ opacity: 0.7 }}>({count})</span>
            </button>
          );
        })}
        <div style={{ position: 'relative', marginLeft: 'auto' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input className="search-input" placeholder="Plate, customer, job #…" value={search}
            onChange={e => setSearch(e.target.value)} style={{ width: '230px' }} />
        </div>
      </div>

      <ErrorBox error={error} />

      <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Job #</th><th>Customer</th><th>Vehicle</th><th>Description</th>
                <th>Technician</th><th>Created</th><th>Estimate</th><th>Status</th><th></th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map(job => (
                <tr key={job.id}>
                  <td><span style={{ color: '#60a5fa', fontWeight: 700 }}>#{job.jobNumber}</span></td>
                  <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{job.vehicle.customer.fullName}</td>
                  <td>
                    <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{job.vehicle.plate}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{job.vehicle.brand} {job.vehicle.model}</div>
                  </td>
                  <td><div style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{job.description}</div></td>
                  <td>{job.technician?.fullName ?? <span style={{ color: 'var(--text-muted)' }}>Unassigned</span>}</td>
                  <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{date(job.createdAt)}</td>
                  <td style={{ fontWeight: 700 }}>{money(job.estimatedTotal)}</td>
                  <td><span className={`badge ${STATUS_BADGE[job.status]}`}>{STATUS_LABEL[job.status]}</span></td>
                  <td><Link href={`/services/${job.id}`} className="btn-ghost" style={{ padding: '5px 10px', fontSize: '12px' }}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!isLoading && data?.items.length === 0 && (
          <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-muted)' }}>
            <AlertCircle size={40} style={{ margin: '0 auto 12px' }} />No service jobs found
          </div>
        )}
        {isLoading && <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>}
      </div>

      {creating && <CreateJobModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateJobModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [form, setForm] = useState({ vehicleId: '', description: '', technicianId: '', mileage: '' });

  const vehicles = useQuery({
    queryKey: ['vehicles', 'picker', vehicleSearch],
    queryFn: () => api<{ items: { id: string; plate: string; brand: string; model: string; customer: { fullName: string } }[] }>(
      `/api/vehicles?pageSize=20&search=${encodeURIComponent(vehicleSearch)}`),
  });
  const ref = useQuery({ queryKey: ['reference'], queryFn: () => api<{ technicians: { id: string; fullName: string }[] }>('/api/reference') });

  const create = useMutation({
    mutationFn: () => api<{ id: string }>('/api/jobs', {
      method: 'POST',
      json: {
        vehicleId: form.vehicleId, description: form.description,
        technicianId: form.technicianId || null,
        mileage: form.mileage ? Number(form.mileage) : undefined,
      },
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['jobs'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onClose(); },
  });

  return (
    <Modal title="New Service Job" onClose={onClose}>
      <ErrorBox error={create.error} />
      <Field label="Find vehicle (plate / customer)">
        <input className="form-input" style={inputStyle} value={vehicleSearch} onChange={e => setVehicleSearch(e.target.value)} placeholder="e.g. 06 ABC" />
      </Field>
      <Field label="Vehicle">
        <select className="form-input" style={inputStyle} value={form.vehicleId} onChange={e => setForm({ ...form, vehicleId: e.target.value })}>
          <option value="">Select a vehicle…</option>
          {vehicles.data?.items.map(v => (
            <option key={v.id} value={v.id}>{v.plate} — {v.brand} {v.model} ({v.customer.fullName})</option>
          ))}
        </select>
      </Field>
      <Field label="Description of work">
        <textarea className="form-input" style={{ ...inputStyle, minHeight: 80 }} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Technician">
          <select className="form-input" style={inputStyle} value={form.technicianId} onChange={e => setForm({ ...form, technicianId: e.target.value })}>
            <option value="">Unassigned</option>
            {ref.data?.technicians.map(t => <option key={t.id} value={t.id}>{t.fullName}</option>)}
          </select>
        </Field>
        <Field label="Mileage (km)">
          <input className="form-input" style={inputStyle} type="number" min={0} value={form.mileage} onChange={e => setForm({ ...form, mileage: e.target.value })} />
        </Field>
      </div>
      <button className="btn-primary" disabled={!form.vehicleId || !form.description || create.isPending}
        onClick={() => create.mutate()} style={{ width: '100%', justifyContent: 'center' }}>
        <Wrench size={16} /> {create.isPending ? 'Creating…' : 'Create Job'}
      </button>
    </Modal>
  );
}
