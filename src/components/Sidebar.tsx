'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard, Users, Car, Wrench, FileText, ScrollText,
  LogOut, ChevronRight, Gauge,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/useMe';

const navItems = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', perm: 'job:read' },
  { href: '/customers', icon: Users, label: 'Customers', perm: 'customer:read' },
  { href: '/vehicles', icon: Car, label: 'Vehicles', perm: 'vehicle:read' },
  { href: '/services', icon: Wrench, label: 'Service Jobs', perm: 'job:read' },
  { href: '/invoices', icon: FileText, label: 'Invoices', perm: 'invoice:read' },
  { href: '/audit', icon: ScrollText, label: 'Audit Log', perm: 'audit:read' },
];

const ROLE_LABEL = { ADMIN: 'Administrator', RECEPTIONIST: 'Receptionist', TECHNICIAN: 'Technician' } as const;

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { me, can } = useMe();

  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    queryClient.clear();
    router.replace('/');
  };

  const initials = me?.fullName.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() ?? '··';

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <div className="logo-icon">
          <Gauge size={20} />
        </div>
        <div>
          <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text-primary)' }}>AutoServis</div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>Pro Management</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        <div className="nav-section-title">Main Menu</div>

        {navItems.filter(item => can(item.perm)).map(item => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
          return (
            <Link key={item.href} href={item.href} className={`nav-item ${isActive ? 'active' : ''}`}>
              <Icon size={18} className="nav-icon" />
              <span style={{ flex: 1 }}>{item.label}</span>
              {isActive && <ChevronRight size={14} style={{ opacity: 0.6 }} />}
            </Link>
          );
        })}

        <div style={{ paddingTop: '16px', borderTop: '1px solid var(--border-color)', marginTop: '32px' }}>
          <div className="nav-section-title">Account</div>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px',
            padding: '10px 12px', borderRadius: '10px',
            background: 'rgba(255,255,255,0.03)', marginBottom: '8px',
          }}>
            <div className="avatar" style={{ width: '32px', height: '32px', fontSize: '12px' }}>{initials}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{me?.fullName ?? '…'}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{me ? ROLE_LABEL[me.role] : ''}</div>
            </div>
          </div>
          <button onClick={logout} className="nav-item" style={{ color: '#ef4444', background: 'none', border: 'none', width: '100%', cursor: 'pointer' }}>
            <LogOut size={18} />
            <span>Sign Out</span>
          </button>
        </div>
      </nav>
    </aside>
  );
}
