'use client';

import React, { useState } from 'react';

export default function SuperAdminSaasPage() {
  const [tenants, setTenants] = useState([
    { id: 'c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31', name: 'Acme Corp', slug: 'acme', status: 'active', plan: 'professional', mrr: '$249', users: 6, jobs: 8 },
    { id: 'd4f4e29b-0b00-4896-9f8d-c7b06a0d7e42', name: 'TechCorp Solutions', slug: 'techcorp', status: 'active', plan: 'starter', mrr: '$99', users: 3, jobs: 2 },
    { id: 'e5f5e30c-1c11-4907-0a9e-d8c17b1e8f53', name: 'Global Logistics Inc', slug: 'globallogistics', status: 'suspended', plan: 'enterprise', mrr: '$799', users: 45, jobs: 18 },
  ]);

  const overview = {
    totalTenants: 124,
    activeSubscriptions: 118,
    trialingTenants: 6,
    mrrFormatted: '$34,850.00',
    arrFormatted: '$418,200.00',
  };

  const toggleStatus = (id: string) => {
    setTenants((prev) =>
      prev.map((t) => (t.id === id ? { ...t, status: t.status === 'active' ? 'suspended' : 'active' } : t))
    );
  };

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">SaaS Super-Admin Console</h1>
        <p className="text-slate-600 mt-1">
          Platform-wide subscriber management, Monthly Recurring Revenue (MRR), and tenant operational controls.
        </p>
      </div>

      {/* Overview Stat Cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white p-5 border rounded-xl shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">Monthly Recurring Revenue</div>
          <div className="text-2xl font-black text-slate-900 mt-2">{overview.mrrFormatted}</div>
          <div className="text-xs text-emerald-600 mt-1">ARR: {overview.arrFormatted}</div>
        </div>
        <div className="bg-white p-5 border rounded-xl shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">Total Tenants</div>
          <div className="text-2xl font-black text-slate-900 mt-2">{overview.totalTenants}</div>
          <div className="text-xs text-slate-500 mt-1">Across 18 enterprise clusters</div>
        </div>
        <div className="bg-white p-5 border rounded-xl shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">Active Subscriptions</div>
          <div className="text-2xl font-black text-indigo-600 mt-2">{overview.activeSubscriptions}</div>
          <div className="text-xs text-slate-500 mt-1">95.2% retention rate</div>
        </div>
        <div className="bg-white p-5 border rounded-xl shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">Free Trials Active</div>
          <div className="text-2xl font-black text-amber-600 mt-2">{overview.trialingTenants}</div>
          <div className="text-xs text-slate-500 mt-1">14-day evaluation period</div>
        </div>
      </div>

      {/* Tenants Table */}
      <div className="bg-white border rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b flex justify-between items-center">
          <h2 className="font-bold text-slate-900">All Tenants & Commercial Status</h2>
          <input
            type="text"
            placeholder="Search tenant or slug..."
            className="p-1.5 border rounded-md text-xs w-64"
          />
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b">
            <tr>
              <th className="py-3 px-4">Company Name</th>
              <th className="py-3 px-4">Subdomain Slug</th>
              <th className="py-3 px-4">Plan Tier</th>
              <th className="py-3 px-4">Monthly Rate</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y text-xs">
            {tenants.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50">
                <td className="py-3 px-4 font-semibold text-slate-900">{t.name}</td>
                <td className="py-3 px-4 font-mono text-slate-500">{t.slug}.hiravo.com</td>
                <td className="py-3 px-4">
                  <span className="capitalize font-medium text-slate-700">{t.plan}</span>
                </td>
                <td className="py-3 px-4 font-semibold text-slate-900">{t.mrr}</td>
                <td className="py-3 px-4">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                      t.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {t.status.toUpperCase()}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleStatus(t.id)}
                    className={`px-3 py-1 rounded text-xs font-semibold ${
                      t.status === 'active'
                        ? 'border border-rose-200 text-rose-600 hover:bg-rose-50'
                        : 'border border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                    }`}
                  >
                    {t.status === 'active' ? 'Suspend' : 'Reactivate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
