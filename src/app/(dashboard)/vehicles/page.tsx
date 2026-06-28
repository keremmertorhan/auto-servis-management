'use client';

import { useState } from 'react';
import { vehicles } from '@/lib/mockData';
import { Car, Search, Plus, User, Calendar, Palette } from 'lucide-react';

const brandColors: Record<string, string> = {
  Toyota: '#eb0a1e', Ford: '#003476', Honda: '#cc0000',
  Volkswagen: '#001e50', Renault: '#efdf00', Hyundai: '#002c5f',
};

export default function VehiclesPage() {
  const [search, setSearch] = useState('');

  const filtered = vehicles.filter(v =>
    v.plate.toLowerCase().includes(search.toLowerCase()) ||
    v.brand.toLowerCase().includes(search.toLowerCase()) ||
    v.customerName.toLowerCase().includes(search.toLowerCase()) ||
    v.model.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="page-content">
      <div className="page-header animate-fade-in-up">
        <div>
          <h1 className="page-title">Vehicles</h1>
          <p className="page-subtitle">{vehicles.length} registered vehicles in the system</p>
        </div>
        <button id="add-vehicle-btn" className="btn-primary">
          <Plus size={16} />
          Add Vehicle
        </button>
      </div>

      {/* Search */}
      <div className="glass-card animate-fade-in-up delay-1" style={{ padding: '16px 20px', marginBottom: '20px' }}>
        <div style={{ position: 'relative' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            id="vehicle-search"
            type="text"
            className="search-input"
            placeholder="Search by plate, brand, model or customer..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
      </div>

      {/* Vehicles Table */}
      <div className="glass-card animate-fade-in-up delay-2" style={{ padding: '0', overflow: 'hidden' }}>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-color)' }}>
          <span style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
            Showing {filtered.length} of {vehicles.length} vehicles
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>License Plate</th>
                <th>Brand & Model</th>
                <th>Year</th>
                <th>Color</th>
                <th>Owner</th>
                <th>Last Service</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((vehicle, i) => (
                <tr key={vehicle.id} className={`animate-fade-in delay-${i % 3}`}>
                  <td>
                    <div style={{
                      background: 'rgba(59,130,246,0.1)',
                      border: '1px solid rgba(59,130,246,0.2)',
                      borderRadius: '8px',
                      padding: '5px 10px',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: '#60a5fa',
                      display: 'inline-block',
                      letterSpacing: '0.05em',
                    }}>
                      {vehicle.plate}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{
                        width: '32px', height: '32px', borderRadius: '8px',
                        background: `${brandColors[vehicle.brand] || '#334155'}22`,
                        border: `1px solid ${brandColors[vehicle.brand] || '#334155'}44`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0,
                      }}>
                        <Car size={14} color={brandColors[vehicle.brand] || '#94a3b8'} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>{vehicle.brand}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{vehicle.model}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Calendar size={13} color="var(--text-muted)" />
                      {vehicle.year}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{
                        width: '14px', height: '14px', borderRadius: '50%',
                        background: vehicle.color.toLowerCase() === 'white' ? '#e5e7eb' :
                          vehicle.color.toLowerCase() === 'black' ? '#1f2937' :
                          vehicle.color.toLowerCase() === 'silver' ? '#9ca3af' :
                          vehicle.color.toLowerCase() === 'blue' ? '#3b82f6' :
                          vehicle.color.toLowerCase() === 'red' ? '#ef4444' : '#6b7280',
                        border: '1px solid rgba(255,255,255,0.2)',
                        flexShrink: 0,
                      }} />
                      <Palette size={12} color="var(--text-muted)" />
                      {vehicle.color}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div className="avatar" style={{ width: '26px', height: '26px', fontSize: '10px' }}>
                        {vehicle.customerName.split(' ').map(n => n[0]).join('').slice(0, 2)}
                      </div>
                      <span style={{ fontSize: '13px', color: 'var(--text-primary)' }}>{vehicle.customerName}</span>
                    </div>
                  </td>
                  <td style={{ fontSize: '13px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <User size={12} color="var(--text-muted)" />
                      {vehicle.lastService}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button className="btn-ghost" style={{ padding: '5px 10px', fontSize: '12px' }}>Details</button>
                      <button className="btn-primary" style={{ padding: '5px 10px', fontSize: '12px' }}>New Service</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
