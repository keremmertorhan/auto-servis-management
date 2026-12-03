'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Printer, XCircle } from 'lucide-react';
import { api, date, money } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { ErrorBox, Field, Modal, inputStyle } from '@/components/ui';

type InvoiceDetail = {
  id: string; number: string; status: string; customerName: string; vehiclePlate: string;
  subtotal: string; taxRate: string; taxAmount: string; total: string; issuedAt: string; paidAt: string | null; voidedAt: string | null;
  issuedBy: { fullName: string };
  lines: { id: string; type: string; description: string; quantity: string; unitPrice: string; lineTotal: string }[];
  job: { id: string; jobNumber: number; description: string; mileage: number | null; vehicle: { brand: string; model: string; customer: { phone: string; address: string | null } } };
};

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const { can } = useMe();
  const [voiding, setVoiding] = useState(false);

  const { data: inv, error, isLoading } = useQuery({ queryKey: ['invoice', id], queryFn: () => api<InvoiceDetail>(`/api/invoices/${id}`) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['invoice', id] }); qc.invalidateQueries({ queryKey: ['invoices'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const pay = useMutation({ mutationFn: () => api(`/api/invoices/${id}/pay`, { method: 'POST' }), onSuccess: refresh });

  if (isLoading) return <div className="page-content">Loading…</div>;
  if (!inv) return <div className="page-content"><ErrorBox error={error} /></div>;

  return (
    <div className="page-content">
      <div className="no-print" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <Link href="/invoices" className="btn-ghost" style={{ padding: '6px 10px', fontSize: 12 }}><ArrowLeft size={14} /> Back</Link>
        <button className="btn-ghost" style={{ fontSize: 12 }} onClick={() => window.print()}><Printer size={14} /> Print</button>
        {inv.status === 'ISSUED' && can('invoice:markPaid') && (
          <button className="btn-primary" style={{ fontSize: 12 }} disabled={pay.isPending} onClick={() => pay.mutate()}><CheckCircle2 size={14} /> Mark as paid</button>
        )}
        {inv.status === 'ISSUED' && can('invoice:void') && (
          <button className="btn-ghost" style={{ fontSize: 12, color: '#f87171' }} onClick={() => setVoiding(true)}><XCircle size={14} /> Void</button>
        )}
      </div>
      <ErrorBox error={pay.error} />

      <div className="glass-card print-area" style={{ padding: 32, maxWidth: 820 }}>
        <div style={{ display: 'flex', marginBottom: 24 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 22, fontWeight: 800 }}>INVOICE</div>
            <div style={{ fontSize: 16, color: '#60a5fa', fontWeight: 700 }}>{inv.number}</div>
            {inv.status !== 'ISSUED' && <div style={{ fontWeight: 800, color: inv.status === 'PAID' ? '#10b981' : '#ef4444' }}>{inv.status}{inv.paidAt ? ` · ${date(inv.paidAt)}` : ''}{inv.voidedAt ? ` · ${date(inv.voidedAt)}` : ''}</div>}
          </div>
          <div style={{ textAlign: 'right', fontSize: 13 }}>
            <div style={{ fontWeight: 700 }}>AutoServis Pro — Main Workshop</div>
            <div>Issued {date(inv.issuedAt)} by {inv.issuedBy.fullName}</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, fontSize: 13, marginBottom: 24 }}>
          <div><b>Bill to</b><div>{inv.customerName}</div><div>{inv.job.vehicle.customer.phone}</div><div>{inv.job.vehicle.customer.address}</div></div>
          <div><b>Vehicle</b><div>{inv.vehiclePlate} · {inv.job.vehicle.brand} {inv.job.vehicle.model}</div>
            <div>Job <Link href={`/services/${inv.job.id}`} style={{ color: '#60a5fa' }}>#{inv.job.jobNumber}</Link>{inv.job.mileage ? ` · ${inv.job.mileage.toLocaleString()} km` : ''}</div></div>
        </div>
        <table className="data-table">
          <thead><tr><th>Description</th><th>Type</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Unit</th><th style={{ textAlign: 'right' }}>Total</th></tr></thead>
          <tbody>
            {inv.lines.map(l => (
              <tr key={l.id}><td>{l.description}</td><td style={{ fontSize: 11 }}>{l.type}</td>
                <td style={{ textAlign: 'right' }}>{Number(l.quantity)}</td><td style={{ textAlign: 'right' }}>{money(l.unitPrice)}</td><td style={{ textAlign: 'right' }}>{money(l.lineTotal)}</td></tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginLeft: 'auto', width: 280, marginTop: 16, fontSize: 14, lineHeight: 2 }}>
          <div style={{ display: 'flex' }}><span style={{ flex: 1 }}>Subtotal</span>{money(inv.subtotal)}</div>
          <div style={{ display: 'flex' }}><span style={{ flex: 1 }}>VAT ({(Number(inv.taxRate) * 100).toFixed(0)}%)</span>{money(inv.taxAmount)}</div>
          <div style={{ display: 'flex', fontWeight: 800, fontSize: 18, borderTop: '1px solid var(--border-color)' }}><span style={{ flex: 1 }}>Total</span>{money(inv.total)}</div>
        </div>
      </div>

      {voiding && <VoidModal id={id} onClose={() => setVoiding(false)} onDone={refresh} />}
    </div>
  );
}

function VoidModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const m = useMutation({
    mutationFn: () => api(`/api/invoices/${id}/void`, { method: 'POST', json: { reason } }),
    onSuccess: () => { onDone(); onClose(); },
  });
  return (
    <Modal title="Void invoice" onClose={onClose}>
      <ErrorBox error={m.error} />
      <p style={{ fontSize: 13, marginBottom: 12, color: 'var(--text-secondary)' }}>The invoice stays in the system marked as VOID, and the job returns to Completed so it can be corrected and invoiced again.</p>
      <Field label="Reason (recorded in the audit log)"><input className="form-input" style={inputStyle} value={reason} onChange={e => setReason(e.target.value)} /></Field>
      <button className="btn-primary" style={{ width: '100%', justifyContent: 'center', background: '#dc2626' }} disabled={!reason || m.isPending} onClick={() => m.mutate()}>Void invoice</button>
    </Modal>
  );
}
