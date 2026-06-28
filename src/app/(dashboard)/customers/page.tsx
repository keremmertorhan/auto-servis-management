'use client';

import { useState } from 'react';
import { customers } from '@/lib/mockData';
import { Users, Search, Plus, Phone, Mail, MapPin, Calendar } from 'lucide-react';

export default function CustomersPage() {
  const [search, setSearch] = useState('');

  const filtered = customers.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.phone.includes(search) ||
    c.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="page-content">
      <div className="page-header animate-fade-in-up">
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="page-subtitle">{customers.length} registered customers in the system</p>
        </div>
        <button id="add-customer-btn" className="btn-primary">
          <Plus size={16} />
          Add Customer
        </button>
      </div>

      {/* Search */}
      <div className="glass-card animate-fade-in-up delay-1" style={{ padding: '16px 20px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            id="customer-search"
            type="text"
            className="search-input"
            placeholder="Search by name, phone or email..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
        <div style={{ fontSize: '13px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {filtered.length} result{filtered.length !== 1 ? 's' : ''}
        </div>
      </div>

      {/* Customer Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px' }}>
        {filtered.map((customer, i) => (
          <div key={customer.id} className={`glass-card animate-fade-in-up delay-${(i % 4) + 1}`} style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
              <div className="avatar" style={{ width: '44px', height: '44px', fontSize: '16px', flexShrink: 0 }}>
                {customer.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-primary)' }}>{customer.name}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Customer #{customer.id}</div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {[
                { icon: Phone, text: customer.phone },
                { icon: Mail, text: customer.email },
                { icon: MapPin, text: customer.address },
                { icon: Calendar, text: `Member since ${customer.createdAt}` },
              ].map(({ icon: Icon, text }) => (
                <div key={text} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                  <Icon size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                  {text}
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px', marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
              <button className="btn-ghost" style={{ flex: 1, justifyContent: 'center', fontSize: '12px', padding: '7px' }}>
                View Details
              </button>
              <button className="btn-ghost" style={{ flex: 1, justifyContent: 'center', fontSize: '12px', padding: '7px' }}>
                View Vehicles
              </button>
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="glass-card" style={{ padding: '60px', textAlign: 'center' }}>
          <Users size={48} color="var(--text-muted)" style={{ margin: '0 auto 16px' }} />
          <p style={{ color: 'var(--text-muted)', fontSize: '16px' }}>No customers found</p>
        </div>
      )}
    </div>
  );
}
