'use client';

import React, { useState } from 'react';

export default function BillingPage() {
  const [selectedPlan, setSelectedPlan] = useState<'starter' | 'professional' | 'enterprise'>('professional');
  const [billingInterval, setBillingInterval] = useState<'month' | 'year'>('month');

  const currentPlan = {
    name: 'Professional Plan',
    tier: 'professional',
    status: 'active',
    renewalDate: 'November 29, 2026',
    priceFormatted: '$249 / month',
  };

  const usageMetrics = [
    { label: 'Active Jobs', used: 8, limit: 20, unit: 'jobs' },
    { label: 'Recruitment Team Seats', used: 6, limit: 15, unit: 'users' },
    { label: 'AI Operations & Copilot', used: 342, limit: 1000, unit: 'ops' },
    { label: 'Candidate Applications', used: 412, limit: 2500, unit: 'apps' },
    { label: 'Resume Parsings', used: 125, limit: 1000, unit: 'parses' },
  ];

  const plans = [
    {
      tier: 'starter',
      name: 'Starter Plan',
      priceMonthly: '$99',
      priceAnnual: '$990',
      description: 'Foundational recruitment tracking for small recruiting teams.',
      features: ['Up to 5 active jobs', '5 user seats', '200 AI operations/mo', 'Basic integrations'],
    },
    {
      tier: 'professional',
      name: 'Professional Plan',
      priceMonthly: '$249',
      priceAnnual: '$2,490',
      description: 'Full candidate intelligence and collaborative hiring workflows.',
      features: ['Up to 20 active jobs', '15 user seats', '1,000 AI operations/mo', 'Webhooks & Developer API', 'Custom domain'],
      popular: true,
    },
    {
      tier: 'enterprise',
      name: 'Enterprise Plan',
      priceMonthly: '$799',
      priceAnnual: '$7,990',
      description: 'Dedicated scalability, custom identity, SSO, and SCIM provisioning.',
      features: ['Unlimited jobs & users', '10,000 AI operations/mo', 'Enterprise SSO & SAML', 'SCIM 2.0 provisioning', 'Dedicated support'],
    },
  ];

  const invoices = [
    { id: 'INV-2026-10', date: 'Oct 29, 2026', amount: '$249.00', status: 'Paid', pdfUrl: '#' },
    { id: 'INV-2026-09', date: 'Sep 29, 2026', amount: '$249.00', status: 'Paid', pdfUrl: '#' },
  ];

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Subscription & Billing Management</h1>
        <p className="text-slate-600 mt-1">
          Manage your Hiravo SaaS subscription plan, track monthly usage quotas, and view invoices.
        </p>
      </div>

      {/* Current Plan Overview Card */}
      <div className="bg-white p-6 border rounded-xl shadow-sm flex justify-between items-center">
        <div>
          <div className="flex items-center space-x-3">
            <h2 className="text-xl font-bold text-slate-900">{currentPlan.name}</h2>
            <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-xs font-semibold">
              {currentPlan.status.toUpperCase()}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Current billing period ends on <strong>{currentPlan.renewalDate}</strong> • {currentPlan.priceFormatted}
          </p>
        </div>
        <div className="space-x-3">
          <button className="px-4 py-2 border rounded-md text-sm font-medium hover:bg-slate-50">
            Payment Details
          </button>
          <button className="px-4 py-2 bg-indigo-600 text-white rounded-md text-sm font-medium hover:bg-indigo-700">
            Manage Subscription
          </button>
        </div>
      </div>

      {/* Usage Metering Quotas */}
      <div className="bg-white p-6 border rounded-xl shadow-sm space-y-5">
        <h3 className="text-base font-semibold text-slate-900">Monthly Usage vs Plan Entitlements</h3>
        <div className="grid grid-cols-2 gap-6">
          {usageMetrics.map((meter) => {
            const pct = Math.round((meter.used / meter.limit) * 100);
            return (
              <div key={meter.label} className="space-y-1.5">
                <div className="flex justify-between text-xs font-medium text-slate-700">
                  <span>{meter.label}</span>
                  <span>{meter.used} / {meter.limit} {meter.unit} ({pct}%)</span>
                </div>
                <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct > 90 ? 'bg-rose-500' : pct > 75 ? 'bg-amber-500' : 'bg-indigo-600'
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Available Plans Catalog */}
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-bold text-slate-900">Change Subscription Plan</h3>
          <div className="flex items-center space-x-2 text-sm bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => setBillingInterval('month')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${
                billingInterval === 'month' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
              }`}
            >
              Monthly Billing
            </button>
            <button
              onClick={() => setBillingInterval('year')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${
                billingInterval === 'year' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
              }`}
            >
              Annual Billing (-17%)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6">
          {plans.map((p) => {
            const isCurrent = p.tier === currentPlan.tier;
            return (
              <div
                key={p.tier}
                className={`bg-white p-6 border rounded-xl shadow-sm flex flex-col justify-between ${
                  p.popular ? 'ring-2 ring-indigo-600' : ''
                }`}
              >
                <div>
                  <div className="flex justify-between items-center">
                    <h4 className="font-bold text-base text-slate-900">{p.name}</h4>
                    {p.popular && (
                      <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 text-[10px] font-bold rounded-full">
                        POPULAR
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-baseline">
                    <span className="text-2xl font-extrabold text-slate-900">
                      {billingInterval === 'year' ? p.priceAnnual : p.priceMonthly}
                    </span>
                    <span className="text-xs text-slate-500 ml-1">/{billingInterval}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-2">{p.description}</p>
                  <ul className="mt-4 space-y-2 text-xs text-slate-600">
                    {p.features.map((f, i) => (
                      <li key={i} className="flex items-center">
                        <span className="text-emerald-500 font-bold mr-1.5">✓</span> {f}
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  disabled={isCurrent}
                  className={`mt-6 w-full py-2 rounded-md text-xs font-semibold transition-colors ${
                    isCurrent
                      ? 'bg-slate-100 text-slate-400 cursor-default'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  {isCurrent ? 'Current Plan' : 'Select Plan'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Invoices History Table */}
      <div className="bg-white p-6 border rounded-xl shadow-sm space-y-4">
        <h3 className="text-base font-semibold text-slate-900">Billing Invoices</h3>
        <div className="divide-y border rounded-lg text-sm">
          {invoices.map((inv) => (
            <div key={inv.id} className="p-3.5 flex justify-between items-center">
              <div>
                <span className="font-mono font-medium text-slate-900">{inv.id}</span>
                <span className="text-xs text-slate-500 ml-3">{inv.date}</span>
              </div>
              <div className="flex items-center space-x-4">
                <span className="font-semibold text-slate-900">{inv.amount}</span>
                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-xs font-medium">
                  {inv.status}
                </span>
                <button className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">
                  Download PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
