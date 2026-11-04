'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

interface OfferAnalytics {
  totalOffers: number;
  pendingApproval: number;
  sentOffers: number;
  acceptedOffers: number;
  declinedOffers: number;
  negotiationCount: number;
  acceptanceRate: number;
  declineRate: number;
  negotiationRate: number;
  averageSalary: number | string;
}

interface OnboardingAnalytics {
  totalProcesses: number;
  activeProcesses: number;
  completedProcesses: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  taskCompletionRate: number;
}

export default function AnalyticsDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [offerStats, setOfferStats] = useState<OfferAnalytics | null>(null);
  const [onboardingStats, setOnboardingStats] = useState<OnboardingAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const [offerRes, onbRes] = await Promise.all([
          fetch('/api/analytics/offers'),
          fetch('/api/analytics/onboarding'),
        ]);

        if (offerRes.ok) {
          const oData = await offerRes.json();
          setOfferStats(oData);
        }
        if (onbRes.ok) {
          const onbData = await onbRes.json();
          setOnboardingStats(onbData);
        }
      } catch (err: any) {
        setError(err.message || 'Error loading analytics');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-6">
      <div className="flex items-center justify-between border-b border-gray-200 pb-5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Performance Intelligence &middot; Phase 5
          </span>
          <h1 className="text-2xl font-bold text-gray-900">Recruitment &amp; Onboarding Analytics</h1>
          <p className="text-sm text-gray-500">
            Real-time conversion metrics, approval cycle velocity, and employee checklist completion.
          </p>
        </div>
        <div>
          <Link
            href="/offers"
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
          >
            &larr; Back to Offers
          </Link>
        </div>
      </div>

      {error && <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {/* Offer Conversion Section */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900">Offer Funnel &amp; Acceptance Metrics</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm text-center">
            <div className="text-3xl font-extrabold text-emerald-600">
              {offerStats?.acceptanceRate !== undefined ? `${offerStats.acceptanceRate}%` : '—'}
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">Acceptance Rate</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm text-center">
            <div className="text-3xl font-extrabold text-rose-600">
              {offerStats?.declineRate !== undefined ? `${offerStats.declineRate}%` : '—'}
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">Decline Rate</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm text-center">
            <div className="text-3xl font-extrabold text-amber-600">
              {offerStats?.negotiationRate !== undefined ? `${offerStats.negotiationRate}%` : '—'}
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">Negotiation Frequency</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm text-center">
            <div className="text-2xl font-bold font-mono text-gray-900">
              {offerStats?.averageSalary !== undefined
                ? typeof offerStats.averageSalary === 'number'
                  ? `$${offerStats.averageSalary.toLocaleString()}`
                  : offerStats.averageSalary
                : '—'}
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">Average Base Compensation</div>
          </div>
        </div>
      </section>

      {/* Onboarding Health Section */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900">Onboarding Health &amp; Task Velocity</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm text-center">
            <div className="text-3xl font-extrabold text-indigo-600">
              {onboardingStats?.taskCompletionRate !== undefined ? `${onboardingStats.taskCompletionRate}%` : '—'}
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">Checklist Completion Rate</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm text-center">
            <div className="text-3xl font-extrabold text-gray-900">
              {onboardingStats?.activeProcesses ?? 0}
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">Active New Hires</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm text-center">
            <div className="text-3xl font-extrabold text-emerald-600">
              {onboardingStats?.completedProcesses ?? 0}
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">Completed Onboardings</div>
          </div>
          <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm text-center">
            <div className="text-3xl font-extrabold text-red-600">
              {onboardingStats?.overdueTasks ?? 0}
            </div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mt-1">Overdue Tasks</div>
          </div>
        </div>
      </section>
    </div>
  );
}
