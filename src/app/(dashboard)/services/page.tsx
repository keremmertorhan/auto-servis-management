'use client';

import { useState } from 'react';
import { serviceOrders, ServiceStatus } from '@/lib/mockData';
import { Wrench, Search, Plus, Filter, Clock, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';

const statusConfig = {
  'Waiting': { class: 'badge-waiting', icon: Clock, color: '#f59e0b' },
  'In Progress': { class: 'badge-progress', icon: Wrench, color: '#60a5fa' },
  'Completed': { class: 'badge-completed', icon: CheckCircle2, color: '#10b981' },
  'Cancelled': { class: 'badge-cancelled', icon: XCircle, color: '#ef4444' },
};

export default function ServicesPage() {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('All');

  const filtered = serviceOrders.filter(s => {
    const matchSearch =
      s.customerName.toLowerCase().includes(search.toLowerCase()) ||
      s.vehiclePlate.toLowerCase().includes(search.toLowerCase()) ||
      String(s.id).includes(search);
    const matchStatus = filterStatus === 'All' || s.status === filterStatus;
    return matchSearch && matchStatus;
  });

  const counts = {
    All: serviceOrders.length,
    Waiting: serviceOrders.filter(s => s.status === 'Waiting').length,
    'In Progress': serviceOrders.filter(s => s.status === 'In Progress').length,
    Completed: serviceOrders.filter(s => s.status === 'Completed').length,
  };

  return (
    <div className="page-content">
      <div className="page-header animate-fade-in-up">
        <div>
          <h1 className="page-title">Service Orders</h1>
          <p className="page-subtitle">Track and manage all workshop service requests</p>
        </div>
        <button id="add-service-btn" className="btn-primary">
          <Plus size={16} />
          New Service Order
        </button>
      </div>

      {/* Status Filter Tabs */}
      <div className="glass-card animate-fade-in-up delay-1" style={{ padding: '12px 16px', marginBottom: '20px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        {Object.entries(counts).map(([status, count]) => (
          <button
            key={status}
            id={`filter-${status.toLowerCase().replace(' ', '-')}`}
            onClick={() => setFilterStatus(status)}
            style={{
              padding: '7px 16px',
              borderRadius: '8px',
              border: filterStatus === status ? '1px solid rgba(59,130,246,0.5)' : '1px solid var(--border-color)',
              background: filterStatus === status ? 'rgba(59,130,246,0.15)' : 'transparent',
              color: filterStatus === status ? '#60a5fa' : 'var(--text-secondary)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            {status}
            <span style={{
              background: filterStatus === status ? '#3b82f6' : 'var(--border-light)',
              color: 'white',
              fontSize: '11px',
              fontWeight: 700,
              borderRadius: '999px',
              padding: '1px 7px',
            }}>{count}</span>
          </button>
        ))}

        <div style={{ position: 'relative', marginLeft: 'auto' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            id="service-search"
            type="text"
            className="search-input"
            placeholder="Search orders..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: '220px' }}
          />
        </div>
      </div>

      {/* Service Orders Table */}
      <div className="glass-card animate-fade-in-up delay-2" style={{ padding: '0', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Customer</th>
                <th>Vehicle</th>
                <th>Description</th>
                <th>Technician</th>
                <th>Date</th>
                <th>Est. Cost</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((order) => {
                const cfg = statusConfig[order.status as ServiceStatus];
                const StatusIcon = cfg.icon;
                return (
                  <tr key={order.id}>
                    <td>
                      <span style={{ color: '#60a5fa', fontWeight: 700, fontSize: '13px' }}>#{order.id}</span>
                    </td>
                    <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{order.customerName}</td>
                    <td>
                      <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-primary)', letterSpacing: '0.04em' }}>{order.vehiclePlate}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{order.brand} {order.model}</div>
                    </td>
                    <td>
                      <div style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '13px' }}>
                        {order.description}
                      </div>
                    </td>
                    <td style={{ fontSize: '13px' }}>{order.technicianName}</td>
                    <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{order.createdAt}</td>
                    <td>
                      <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '14px' }}>
                        ₺{order.estimatedCost.toLocaleString()}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${cfg.class}`}>
                        <StatusIcon size={10} />
                        {order.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn-ghost" style={{ padding: '5px 10px', fontSize: '12px' }}>
                          Update
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <div style={{ padding: '60px', textAlign: 'center' }}>
            <AlertCircle size={40} color="var(--text-muted)" style={{ margin: '0 auto 12px' }} />
            <p style={{ color: 'var(--text-muted)' }}>No service orders found</p>
          </div>
        )}
      </div>
    </div>
  );
}
