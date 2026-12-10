'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2, FileText, AlertTriangle } from 'lucide-react';
import { api, ApiError, money, date, NEXT_STATUSES, POLL_INTERVAL_MS, STATUS_BADGE, STATUS_LABEL } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { ErrorBox, Field, Modal, inputStyle } from '@/components/ui';

type JobDetail = {
  id: string; jobNumber: number; description: string; status: string; version: number; mileage: number | null;
  createdAt: string; completedAt: string | null; estimatedTotal: string;
  vehicle: { id: string; plate: string; brand: string; model: string; year: number; customer: { fullName: string; phone: string } };
  technician: { id: string; fullName: string } | null;
  createdBy: { fullName: string };
  lineItems: { id: string; type: string; description: string; quantity: string; unitPrice: string }[];
  statusHistory: { id: string; fromStatus: string | null; toStatus: string; changedAt: string; changedBy: { fullName: string; role: string } }[];
  invoice: { id: string; number: string; status: string; total: string } | null;
};

const EDITABLE = ['PENDING', 'IN_PROGRESS', 'WAITING_PARTS'];

export default function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const { me, can } = useMe();
  const [adding, setAdding] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);

  const { data: job, error, isLoading } = useQuery({
    queryKey: ['job', id],
    queryFn: () => api<JobDetail>(`/api/jobs/${id}`),
    refetchInterval: POLL_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['job', id] });
    qc.invalidateQueries({ queryKey: ['jobs'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  // On 409 the user is told someone else changed the job and the fresh data
  // is loaded; nothing is silently overwritten.
  const onError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 409) {
      setConflict(e.message);
      refresh();
    }
  };

  const statusM = useMutation({
    mutationFn: (toStatus: string) => api(`/api/jobs/${id}/status`, { method: 'POST', json: { toStatus, version: job!.version } }),
    onSuccess: () => { setConflict(null); refresh(); },
    onError,
  });
  const assignM = useMutation({
    mutationFn: (technicianId: string | null) => api(`/api/jobs/${id}/assign`, { method: 'POST', json: { technicianId, version: job!.version } }),
    onSuccess: () => { setConflict(null); refresh(); },
    onError,
  });
  const removeM = useMutation({
    mutationFn: (itemId: string) => api(`/api/jobs/${id}/items/${itemId}?version=${job!.version}`, { method: 'DELETE' }),
    onSuccess: () => { setConflict(null); refresh(); },
    onError,
  });
  const invoiceM = useMutation({
    mutationFn: () => api<{ id: string }>(`/api/jobs/${id}/invoice`, { method: 'POST', json: { version: job!.version } }),
    onSuccess: () => { setConflict(null); refresh(); qc.invalidateQueries({ queryKey: ['invoices'] }); },
    onError,
  });

  const ref = useQuery({
    queryKey: ['reference'],
    queryFn: () => api<{ technicians: { id: string; fullName: string }[] }>('/api/reference'),
    enabled: can('job:assign'),
  });

  if (isLoading) return <div className="page-content">Loading…</div>;
  if (!job) return <div className="page-content"><ErrorBox error={error} /></div>;

  const isMine = me?.role !== 'TECHNICIAN' || job.technician?.id === me?.id;
  const editable = EDITABLE.includes(job.status) && can('job:editItems') && isMine;
  const nextStatuses = can('job:updateStatus') && isMine ? NEXT_STATUSES[job.status] : [];
  const mutationError = [statusM, assignM, removeM, invoiceM].map(m => m.error).find(e => e && !(e instanceof ApiError && e.status === 409));

  return (
    <div className="page-content">
      <Link href="/services" className="btn-ghost" style={{ padding: '6px 10px', fontSize: 12, marginBottom: 16, display: 'inline-flex' }}>
        <ArrowLeft size={14} /> Back to jobs
      </Link>

      <div className="page-header">
        <div>
          <h1 className="page-title">Job #{job.jobNumber} <span className={`badge ${STATUS_BADGE[job.status]}`} style={{ verticalAlign: 'middle', marginLeft: 8 }}>{STATUS_LABEL[job.status]}</span></h1>
          <p className="page-subtitle">{job.description}</p>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>version {job.version}</div>
      </div>

      {conflict && (
        <div style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)', color: '#fbbf24', borderRadius: 8, padding: '10px 14px', marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
          <AlertTriangle size={16} /> {conflict} The latest data has been loaded.
        </div>
      )}
      <ErrorBox error={mutationError} />

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 20 }}>
        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ fontWeight: 700, flex: 1 }}>Work items</h3>
            {editable && <button className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setAdding(true)}><Plus size={14} /> Add item</button>}
          </div>
          <table className="data-table">
            <thead><tr><th>Type</th><th>Description</th><th>Qty</th><th>Unit price</th><th>Total</th><th></th></tr></thead>
            <tbody>
              {job.lineItems.map(li => (
                <tr key={li.id}>
                  <td style={{ fontSize: 11 }}>{li.type}</td>
                  <td>{li.description}</td>
                  <td>{Number(li.quantity)}</td>
                  <td>{money(li.unitPrice)}</td>
                  <td style={{ fontWeight: 700 }}>{money(Number(li.quantity) * Number(li.unitPrice))}</td>
                  <td>{editable && <button className="btn-ghost" style={{ padding: 4 }} onClick={() => removeM.mutate(li.id)} aria-label="Remove"><Trash2 size={13} /></button>}</td>
                </tr>
              ))}
              {job.lineItems.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No items yet</td></tr>}
            </tbody>
          </table>
          <div style={{ textAlign: 'right', marginTop: 12, fontWeight: 700 }}>Subtotal (excl. VAT): {money(job.estimatedTotal)}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="glass-card" style={{ padding: 20, fontSize: 13, lineHeight: 1.9 }}>
            <div><b>Vehicle:</b> <Link href={`/vehicles/${job.vehicle.id}`} style={{ color: '#60a5fa' }}>{job.vehicle.plate}</Link> · {job.vehicle.brand} {job.vehicle.model} ({job.vehicle.year})</div>
            <div><b>Customer:</b> {job.vehicle.customer.fullName} · {job.vehicle.customer.phone}</div>
            <div><b>Mileage:</b> {job.mileage?.toLocaleString() ?? '—'} km</div>
            <div><b>Created:</b> {date(job.createdAt)} by {job.createdBy.fullName}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><b>Technician:</b>
              {can('job:assign') && !['INVOICED', 'CANCELLED'].includes(job.status) ? (
                <select className="form-input" style={{ ...inputStyle, padding: '4px 8px', width: 'auto' }}
                  value={job.technician?.id ?? ''} onChange={e => assignM.mutate(e.target.value || null)}>
                  <option value="">Unassigned</option>
                  {ref.data?.technicians.map(t => <option key={t.id} value={t.id}>{t.fullName}</option>)}
                </select>
              ) : job.technician?.fullName ?? 'Unassigned'}
            </div>
          </div>

          <div className="glass-card" style={{ padding: 20 }}>
            <h3 style={{ fontWeight: 700, marginBottom: 12 }}>Actions</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {nextStatuses.map(s => (
                <button key={s} className="btn-ghost" disabled={statusM.isPending} onClick={() => statusM.mutate(s)} style={{ fontSize: 12 }}>
                  → {STATUS_LABEL[s]}
                </button>
              ))}
              {job.status === 'COMPLETED' && can('invoice:issue') && (
                <button className="btn-primary" disabled={invoiceM.isPending} onClick={() => invoiceM.mutate()} style={{ fontSize: 12 }}>
                  <FileText size={14} /> Issue invoice
                </button>
              )}
              {job.invoice && (
                <Link href={`/invoices/${job.invoice.id}`} className="btn-ghost" style={{ fontSize: 12 }}>
                  <FileText size={14} /> {job.invoice.number}
                </Link>
              )}
              {nextStatuses.length === 0 && !job.invoice && job.status !== 'COMPLETED' && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No actions available for your role.</span>
              )}
            </div>
          </div>

          <div className="glass-card" style={{ padding: 20 }}>
            <h3 style={{ fontWeight: 700, marginBottom: 12 }}>Status history</h3>
            {job.statusHistory.map(h => (
              <div key={h.id} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid var(--border-color)' }}>
                <b>{h.fromStatus ? `${STATUS_LABEL[h.fromStatus]} → ` : ''}{STATUS_LABEL[h.toStatus]}</b>
                <div style={{ color: 'var(--text-muted)' }}>{new Date(h.changedAt).toLocaleString()} · {h.changedBy.fullName}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {adding && <AddItemModal jobId={id} version={job.version} onClose={() => setAdding(false)} onDone={refresh} onConflict={onError} />}
    </div>
  );
}

function AddItemModal({ jobId, version, onClose, onDone, onConflict }: {
  jobId: string; version: number; onClose: () => void; onDone: () => void; onConflict: (e: unknown) => void;
}) {
  const { can } = useMe();
  const custom = can('job:overridePrice');
  const ref = useQuery({ queryKey: ['reference'], queryFn: () => api<{ parts: { id: string; sku: string; name: string; unitPrice: string }[] }>('/api/reference') });
  const [form, setForm] = useState({ partId: '', quantity: '1', description: '', unitPrice: '', type: 'PART' });

  const add = useMutation({
    mutationFn: () => api(`/api/jobs/${jobId}/items`, {
      method: 'POST',
      json: form.partId
        ? { partId: form.partId, quantity: form.quantity, version }
        : { type: form.type, description: form.description, unitPrice: form.unitPrice, quantity: form.quantity, version },
    }),
    onSuccess: () => { onDone(); onClose(); },
    onError: e => { onConflict(e); if (e instanceof ApiError && e.status === 409) onClose(); },
  });

  return (
    <Modal title="Add work item" onClose={onClose}>
      <ErrorBox error={add.error} />
      <Field label="Catalogue item">
        <select className="form-input" style={inputStyle} value={form.partId} onChange={e => setForm({ ...form, partId: e.target.value })}>
          <option value="">{custom ? 'Custom item (admin only)…' : 'Select…'}</option>
          {ref.data?.parts.map(p => <option key={p.id} value={p.id}>{p.name} — {money(p.unitPrice)}</option>)}
        </select>
      </Field>
      {!form.partId && custom && (
        <>
          <Field label="Description"><input className="form-input" style={inputStyle} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Type">
              <select className="form-input" style={inputStyle} value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
                <option value="PART">Part</option><option value="LABOR">Labour</option>
              </select>
            </Field>
            <Field label="Unit price (₺)"><input className="form-input" style={inputStyle} value={form.unitPrice} onChange={e => setForm({ ...form, unitPrice: e.target.value })} /></Field>
          </div>
        </>
      )}
      <Field label="Quantity"><input className="form-input" style={inputStyle} value={form.quantity} onChange={e => setForm({ ...form, quantity: e.target.value })} /></Field>
      <button className="btn-primary" style={{ width: '100%', justifyContent: 'center' }}
        disabled={add.isPending || (!form.partId && !custom)} onClick={() => add.mutate()}>
        <Plus size={16} /> Add
      </button>
    </Modal>
  );
}
