'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { ErrorBox } from '@/components/ui';

type Log = { id: string; action: string; entityType: string; entityId: string; details: unknown; createdAt: string; user: { fullName: string; role: string } };

export default function AuditPage() {
  const { data, error, isLoading } = useQuery({ queryKey: ['audit'], queryFn: () => api<Log[]>('/api/audit?limit=200') });

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Audit Log</h1>
          <p className="page-subtitle">Every change to jobs, invoices and records is logged with user and time (administrators only)</p>
        </div>
      </div>
      <ErrorBox error={error} />
      <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="data-table">
          <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
          <tbody>
            {data?.map(l => (
              <tr key={l.id}>
                <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{new Date(l.createdAt).toLocaleString()}</td>
                <td>{l.user.fullName}<div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{l.user.role}</div></td>
                <td style={{ fontWeight: 600 }}>{l.action}</td>
                <td style={{ fontSize: 12 }}>{l.entityType}</td>
                <td style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-muted)', maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.details ? JSON.stringify(l.details) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {isLoading && <div style={{ padding: 40, textAlign: 'center' }}>Loading…</div>}
      </div>
    </div>
  );
}
