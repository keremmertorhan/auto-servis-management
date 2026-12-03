'use client';

import { X } from 'lucide-react';

export function Modal({ title, onClose, children, width = 520 }: {
  title: string; onClose: () => void; children: React.ReactNode; width?: number;
}) {
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 50,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
      }}
    >
      <div
        className="glass-card"
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: width, maxHeight: '90vh', overflowY: 'auto', padding: '24px', background: 'var(--bg-secondary, #111827)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700, flex: 1 }}>{title}</h2>
          <button onClick={onClose} className="btn-ghost" style={{ padding: '6px' }} aria-label="Close"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, error }: { label: string; children: React.ReactNode; error?: string }) {
  return (
    <div className="input-group">
      <label className="input-label">{label}</label>
      {children}
      {error && <div style={{ color: '#fca5a5', fontSize: '12px', marginTop: '4px' }}>{error}</div>}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <div style={{
      background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
      borderRadius: '8px', padding: '10px 14px', marginBottom: '16px', fontSize: '13px', color: '#fca5a5',
    }}>
      {message}
    </div>
  );
}

export const inputStyle: React.CSSProperties = { paddingLeft: '14px' };
