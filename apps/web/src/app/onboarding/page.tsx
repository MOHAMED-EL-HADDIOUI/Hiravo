'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

interface OnboardingProcessItem {
  id: string;
  candidateName: string;
  jobTitle: string;
  startDate: string;
  status: string;
  totalTasks: number;
  completedTasks: number;
  progressPercent: number;
}

export default function OnboardingDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [processes, setProcesses] = useState<OnboardingProcessItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadOnboarding() {
      try {
        setLoading(true);
        const res = await fetch('/api/onboarding');
        if (!res.ok) {
          throw new Error(`Failed to load onboarding processes: ${res.statusText}`);
        }
        const data = await res.json();
        setProcesses(Array.isArray(data) ? data : []);
      } catch (err: any) {
        setError(err.message || 'Error loading onboarding data');
      } finally {
        setLoading(false);
      }
    }
    loadOnboarding();
  }, []);

  const activeCount = processes.filter((p) => p.status === 'in_progress').length;
  const completedCount = processes.filter((p) => p.status === 'completed').length;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex items-center justify-between border-b border-gray-200 pb-5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Employee Lifecycle &middot; Phase 5
          </span>
          <h1 className="text-2xl font-bold text-gray-900">Employee Onboarding</h1>
          <p className="text-sm text-gray-500">
            Coordinate preboarding checklists, verify identity documents, and track first-day readiness.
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

      {/* Metrics Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-gray-900">{processes.length}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Total Processes</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-indigo-600">{activeCount}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">In Progress</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-emerald-600">{completedCount}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Completed</div>
        </div>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
        </div>
      ) : error ? (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">{error}</div>
      ) : processes.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center">
          <p className="text-sm text-gray-500">No active employee onboarding processes.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
            <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                <th className="px-6 py-3">New Hire &amp; Role</th>
                <th className="px-6 py-3">Start Date</th>
                <th className="px-6 py-3">Progress</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Checklist</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {processes.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4">
                    <div className="font-semibold text-gray-900">{p.candidateName}</div>
                    <div className="text-xs text-gray-500">{p.jobTitle}</div>
                  </td>
                  <td className="px-6 py-4 text-gray-600">
                    {new Date(p.startDate).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-2">
                      <div className="w-24 bg-gray-200 rounded-full h-2">
                        <div
                          className="bg-indigo-600 h-2 rounded-full"
                          style={{ width: `${p.progressPercent}%` }}
                        ></div>
                      </div>
                      <span className="text-xs font-medium text-gray-700">{p.progressPercent}%</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        p.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {p.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link
                      href={`/onboarding/${p.id}`}
                      className="font-medium text-indigo-600 hover:text-indigo-900"
                    >
                      View Tasks &rarr;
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
