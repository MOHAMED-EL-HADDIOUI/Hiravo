'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

interface OfferItem {
  id: string;
  candidateName: string;
  jobTitle: string;
  positionTitle: string;
  employmentType: string;
  baseSalary: string;
  currency: string;
  status: string;
  startDate: string;
  createdAt: string;
}

export default function OffersDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [offersList, setOffersList] = useState<OfferItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadOffers() {
      try {
        setLoading(true);
        const res = await fetch('/api/offers');
        if (!res.ok) {
          throw new Error(`Failed to load offers: ${res.statusText}`);
        }
        const data = await res.json();
        setOffersList(Array.isArray(data) ? data : []);
      } catch (err: any) {
        setError(err.message || 'Error loading offers');
      } finally {
        setLoading(false);
      }
    }
    loadOffers();
  }, []);

  const filteredOffers = offersList.filter((o) => {
    if (statusFilter === 'all') return true;
    return o.status === statusFilter;
  });

  const totalOffers = offersList.length;
  const pendingApprovals = offersList.filter((o) => o.status === 'approval_pending').length;
  const sentOffers = offersList.filter((o) => ['sent', 'viewed', 'negotiation', 'accepted', 'declined'].includes(o.status)).length;
  const acceptedOffers = offersList.filter((o) => o.status === 'accepted').length;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-gray-200 pb-5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Talent Acquisition &middot; Phase 5
          </span>
          <h1 className="text-2xl font-bold text-gray-900">Employment Offers</h1>
          <p className="text-sm text-gray-500">
            Create, approve, send, negotiate, and track formal job offers and agreements.
          </p>
        </div>
        <div className="flex space-x-3">
          <Link
            href="/analytics"
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
          >
            Offer Analytics
          </Link>
          <Link
            href="/onboarding"
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
          >
            Onboarding Dashboard
          </Link>
        </div>
      </div>

      {/* Metrics Banner */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-gray-900">{totalOffers}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Total Offers</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-amber-600">{pendingApprovals}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Pending Approval</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-indigo-600">{sentOffers}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Sent to Candidates</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-emerald-600">{acceptedOffers}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Accepted</div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex space-x-2 border-b border-gray-200 pb-2 text-sm font-medium">
        {['all', 'draft', 'approval_pending', 'approved', 'sent', 'negotiation', 'accepted', 'declined'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-md px-3 py-1.5 capitalize transition-colors ${
              statusFilter === st
                ? 'bg-indigo-100 text-indigo-700 font-semibold'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Offers Table */}
      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
        </div>
      ) : error ? (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">{error}</div>
      ) : filteredOffers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center">
          <p className="text-sm text-gray-500">No employment offers found matching status &ldquo;{statusFilter}&rdquo;.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
            <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                <th className="px-6 py-3">Candidate &amp; Job</th>
                <th className="px-6 py-3">Position</th>
                <th className="px-6 py-3">Compensation</th>
                <th className="px-6 py-3">Start Date</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredOffers.map((o) => (
                <tr key={o.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4">
                    <div className="font-semibold text-gray-900">{o.candidateName}</div>
                    <div className="text-xs text-gray-500">{o.jobTitle}</div>
                  </td>
                  <td className="px-6 py-4 text-gray-800">
                    <div>{o.positionTitle}</div>
                    <span className="text-xs text-gray-400 capitalize">{o.employmentType.replace('_', ' ')}</span>
                  </td>
                  <td className="px-6 py-4 font-mono font-medium text-gray-900">
                    {o.baseSalary} {o.currency}
                  </td>
                  <td className="px-6 py-4 text-gray-600">
                    {new Date(o.startDate).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        o.status === 'accepted'
                          ? 'bg-emerald-100 text-emerald-800'
                          : o.status === 'approved'
                          ? 'bg-blue-100 text-blue-800'
                          : o.status === 'sent'
                          ? 'bg-indigo-100 text-indigo-800'
                          : o.status === 'approval_pending'
                          ? 'bg-amber-100 text-amber-800'
                          : o.status === 'declined'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-gray-100 text-gray-800'
                      }`}
                    >
                      {o.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link
                      href={`/offers/${o.id}`}
                      className="font-medium text-indigo-600 hover:text-indigo-900"
                    >
                      View Details &rarr;
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
