import { invoices } from '@/lib/mockData';
import { FileText, CheckCircle2, Clock, TrendingUp } from 'lucide-react';

export default function InvoicesPage() {
  const totalPaid = invoices.filter(i => i.status === 'Paid').reduce((s, i) => s + i.total, 0);
  const totalUnpaid = invoices.filter(i => i.status === 'Unpaid').reduce((s, i) => s + i.total, 0);

  return (
    <div className="page-content">
      <div className="page-header animate-fade-in-up">
        <div>
          <h1 className="page-title">Invoices</h1>
          <p className="page-subtitle">{invoices.length} invoices generated</p>
        </div>
        <button id="create-invoice-btn" className="btn-primary">
          <FileText size={16} />
          Create Invoice
        </button>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '24px' }}>
        {[
          { label: 'Total Invoiced', value: `₺${(totalPaid + totalUnpaid).toLocaleString()}`, icon: TrendingUp, color: 'blue', bg: 'rgba(59,130,246,0.15)', iconColor: '#60a5fa' },
          { label: 'Total Paid', value: `₺${totalPaid.toLocaleString()}`, icon: CheckCircle2, color: 'green', bg: 'rgba(16,185,129,0.15)', iconColor: '#10b981' },
          { label: 'Awaiting Payment', value: `₺${totalUnpaid.toLocaleString()}`, icon: Clock, color: 'orange', bg: 'rgba(245,158,11,0.15)', iconColor: '#f59e0b' },
        ].map((s, i) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className={`stat-card ${s.color} animate-fade-in-up delay-${i + 1}`}>
              <div className="stat-icon" style={{ background: s.bg }}>
                <Icon size={20} color={s.iconColor} />
              </div>
              <div className="stat-value">{s.value}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          );
        })}
      </div>

      {/* Invoice Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {invoices.map((invoice, i) => (
          <div key={invoice.id} className={`glass-card animate-fade-in-up delay-${i + 1}`} style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{
                  width: '40px', height: '40px', borderRadius: '10px',
                  background: 'rgba(59,130,246,0.15)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <FileText size={18} color="#60a5fa" />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-primary)' }}>
                    Invoice #{invoice.id}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Service Order #{invoice.serviceOrderId} · {invoice.createdAt}
                  </div>
                </div>
              </div>
              <span className={`badge ${invoice.status === 'Paid' ? 'badge-paid' : 'badge-unpaid'}`}>
                {invoice.status === 'Paid' ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                {invoice.status}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>Customer</div>
                <div style={{ fontSize: '14px', color: 'var(--text-primary)', fontWeight: 600 }}>{invoice.customerName}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{invoice.vehiclePlate}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>Items</div>
                {invoice.items.map((item, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                    <span>{item.description}</span>
                    <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>₺{item.amount.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              paddingTop: '14px', borderTop: '1px solid var(--border-color)',
            }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn-ghost" style={{ padding: '7px 14px', fontSize: '13px' }}>
                  Print Invoice
                </button>
                {invoice.status === 'Unpaid' && (
                  <button className="btn-primary" style={{ padding: '7px 14px', fontSize: '13px' }}>
                    Mark as Paid
                  </button>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Total Amount</div>
                <div style={{ fontSize: '22px', fontWeight: 800, color: invoice.status === 'Paid' ? '#10b981' : '#f59e0b' }}>
                  ₺{invoice.total.toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
