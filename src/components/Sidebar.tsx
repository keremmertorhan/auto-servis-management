'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Users, Car, Wrench, FileText,
  LogOut, ChevronRight, Gauge
} from 'lucide-react';

const navItems = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/customers', icon: Users, label: 'Customers' },
  { href: '/vehicles', icon: Car, label: 'Vehicles' },
  { href: '/services', icon: Wrench, label: 'Service Orders' },
  { href: '/invoices', icon: FileText, label: 'Invoices' },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div className="sidebar-logo">
        <div className="logo-icon">
          <Gauge size={20} />
        </div>
        <div>
          <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text-primary)' }}>
            AutoServis
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>
            Pro Management
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav">
        <div className="nav-section-title">Main Menu</div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              id={`nav-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
              className={`nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} className="nav-icon" />
              <span style={{ flex: 1 }}>{item.label}</span>
              {isActive && <ChevronRight size={14} style={{ opacity: 0.6 }} />}
            </Link>
          );
        })}

        {/* Bottom */}
        <div style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid var(--border-color)', marginTop: '32px' }}>
          <div className="nav-section-title">Account</div>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '10px',
            padding: '10px 12px', borderRadius: '10px',
            background: 'rgba(255,255,255,0.03)', marginBottom: '8px'
          }}>
            <div className="avatar" style={{ width: '32px', height: '32px', fontSize: '12px' }}>KO</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>Kerem Orhan</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Administrator</div>
            </div>
          </div>
          <Link href="/" className="nav-item" style={{ color: '#ef4444' }}>
            <LogOut size={18} />
            <span>Sign Out</span>
          </Link>
        </div>
      </nav>
    </aside>
  );
}
