'use client';

import { dashboardStats, serviceOrders } from '@/lib/mockData';
import {
  Users, Car, Wrench, FileText, TrendingUp,
  Clock, CheckCircle2, AlertCircle, ArrowUpRight
} from 'lucide-react';

const barHeights = [35, 55, 45, 70, 60, 80, 90, 65, 75, 85, 70, 95];
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getStatusClass(status: string) {
  switch (status) {
    case 'Waiting': return 'badge-waiting';
    case 'In Progress': return 'badge-progress';
    case 'Completed': return 'badge-completed';
    default: return 'badge-cancelled';
  }
}

export default function DashboardPage() {
  const recent = serviceOrders.slice(0, 5);

  return (
    <div className="page-content">
      {/* Header */}
      <div className="page-header animate-fade-in-up">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Welcome back! Here&apos;s what&apos;s happening today.</p>
        </div>
        <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
          {new Date().toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </div>
      </div>

      {/* Stats Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '24px' }}>
        {[
          { label: 'Total Customers', value: dashboardStats.totalCustomers, icon: Users, color: 'blue', bg: 'rgba(59,130,246,0.15)', iconColor: '#60a5fa', change: '+2 this month' },
          { label: 'Active Services', value: dashboardStats.activeServices, icon: Wrench, color: 'orange', bg: 'rgba(245,158,11,0.15)', iconColor: '#f59e0b', change: '2 waiting, 2 in progress' },
          { label: 'Completed Today', value: dashboardStats.completedToday, icon: CheckCircle2, color: 'green', bg: 'rgba(16,185,129,0.15)', iconColor: '#10b981', change: 'On track' },
          { label: 'Monthly Revenue', value: `₺${dashboardStats.monthlyRevenue.toLocaleString()}`, icon: TrendingUp, color: 'purple', bg: 'rgba(139,92,246,0.15)', iconColor: '#a78bfa', change: '+12% vs last month' },
        ].map((stat, i) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className={`stat-card ${stat.color} animate-fade-in-up delay-${i + 1}`}>
              <div className="stat-icon" style={{ background: stat.bg }}>
                <Icon size={20} color={stat.iconColor} />
              </div>
              <div className="stat-value">{stat.value}</div>
              <div className="stat-label">{stat.label}</div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '8px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <ArrowUpRight size={12} color="#10b981" />
                {stat.change}
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts + Activity Row */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '16px', marginBottom: '24px' }}>
        {/* Monthly Revenue Chart */}
        <div className="glass-card animate-fade-in-up delay-2" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>Monthly Revenue</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Last 12 months performance</p>
            </div>
            <span className="badge badge-completed">
              <TrendingUp size={11} /> +12%
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px', height: '120px' }}>
            {barHeights.map((h, i) => (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', height: '100%', justifyContent: 'flex-end' }}>
                <div
                  className="bar-item"
                  style={{
                    height: `${h}%`,
                    background: i === 11
                      ? 'linear-gradient(to top, #3b82f6, #06b6d4)'
                      : 'rgba(59,130,246,0.25)',
                    width: '100%',
                  }}
                />
                <span style={{ fontSize: '9px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{months[i]}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Stats */}
        <div className="glass-card animate-fade-in-up delay-3" style={{ padding: '24px' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '16px' }}>Quick Overview</h2>
          {[
            { label: 'Waiting', count: 2, color: '#f59e0b', icon: Clock },
            { label: 'In Progress', count: 2, color: '#60a5fa', icon: Wrench },
            { label: 'Completed', count: 2, color: '#10b981', icon: CheckCircle2 },
            { label: 'Pending Invoices', count: 1, color: '#ef4444', icon: AlertCircle },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '12px 0', borderBottom: '1px solid rgba(30,41,59,0.5)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Icon size={16} color={item.color} />
                  <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{item.label}</span>
                </div>
                <span style={{
                  fontSize: '18px', fontWeight: 700, color: item.color
                }}>{item.count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Service Orders */}
      <div className="glass-card animate-fade-in-up delay-4" style={{ padding: '0', overflow: 'hidden' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>Recent Service Orders</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Latest 5 service requests</p>
          </div>
          <a href="/services" className="btn-ghost" style={{ fontSize: '13px', padding: '7px 14px' }}>View All</a>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Customer</th>
                <th>Vehicle</th>
                <th>Description</th>
                <th>Technician</th>
                <th>Status</th>
                <th>Cost</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((order) => (
                <tr key={order.id}>
                  <td style={{ color: '#60a5fa', fontWeight: 600 }}>#{order.id}</td>
                  <td style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{order.customerName}</td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)' }}>{order.vehiclePlate}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{order.brand} {order.model}</div>
                  </td>
                  <td style={{ maxWidth: '180px' }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px', fontSize: '13px' }}>
                      {order.description}
                    </div>
                  </td>
                  <td>{order.technicianName}</td>
                  <td>
                    <span className={`badge ${getStatusClass(order.status)}`}>
                      {order.status}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>₺{order.estimatedCost.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
