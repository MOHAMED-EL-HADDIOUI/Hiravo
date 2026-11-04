'use client';

import { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

interface ApprovalStep {
  id: string;
  stepOrder: number;
  status: string;
  decisionReason?: string;
  decidedAt?: string;
  approverName: string;
  approverEmail: string;
}

interface OfferDetail {
  id: string;
  candidateName: string;
  candidateEmail: string;
  jobTitle: string;
  positionTitle: string;
  employmentType: string;
  startDate: string;
  baseSalary: string;
  currency: string;
  payFrequency: string;
  bonusTarget?: string;
  bonusDescription?: string;
  benefitsSummary?: string;
  vacationDaysPerYear?: number;
  specialConditions?: string;
  status: string;
  version: number;
  expiresAt: string;
  sentAt?: string;
  viewedAt?: string;
  acceptedAt?: string;
  creatorName?: string;
  approvalSteps?: ApprovalStep[];
}

export default function OfferDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [offer, setOffer] = useState<OfferDetail | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadOffer() {
      try {
        setLoading(true);
        const res = await fetch(`/api/offers/${id}`);
        if (!res.ok) {
          throw new Error(`Failed to load offer: ${res.statusText}`);
        }
        const data = await res.json();
        setOffer(data);
      } catch (err: any) {
        setError(err.message || 'Error loading offer details');
      } finally {
        setLoading(false);
      }
    }
    loadOffer();
  }, [id]);

  const handleSendOffer = async () => {
    try {
      setActionLoading(true);
      setError(null);
      const res = await fetch(`/api/offers/${id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || body.message || 'Failed to send offer');
      }

      const result = await res.json();
      alert(`Offer successfully sent to candidate! Candidate invitation link generated.`);
      setOffer((prev) => (prev ? { ...prev, status: 'sent', sentAt: new Date().toISOString() } : null));
    } catch (err: any) {
      setError(err.message || 'Error sending offer');
    } finally {
      setActionLoading(false);
    }
  };

  const handleWithdrawOffer = async () => {
    const reason = prompt('Please enter the reason for withdrawing this offer:');
    if (!reason) return;

    try {
      setActionLoading(true);
      setError(null);
      const res = await fetch(`/api/offers/${id}/withdraw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || body.message || 'Failed to withdraw offer');
      }

      alert('Offer has been withdrawn.');
      setOffer((prev) => (prev ? { ...prev, status: 'withdrawn' } : null));
    } catch (err: any) {
      setError(err.message || 'Error withdrawing offer');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
      </div>
    );
  }

  if (error && !offer) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-800">
          <p className="font-semibold">Error Loading Offer</p>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      {/* Breadcrumb Navigation */}
      <div className="text-sm text-gray-500">
        <Link href="/offers" className="hover:text-indigo-600">&larr; Back to Offers</Link>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-200 pb-5">
        <div>
          <div className="flex items-center space-x-3">
            <h1 className="text-2xl font-bold text-gray-900">{offer?.positionTitle}</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                offer?.status === 'accepted'
                  ? 'bg-emerald-100 text-emerald-800'
                  : offer?.status === 'approved'
                  ? 'bg-blue-100 text-blue-800'
                  : offer?.status === 'sent'
                  ? 'bg-indigo-100 text-indigo-800'
                  : offer?.status === 'approval_pending'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-gray-100 text-gray-800'
              }`}
            >
              {offer?.status.replace('_', ' ')}
            </span>
          </div>
          <p className="text-sm text-gray-600 mt-1">
            Candidate: <span className="font-semibold text-gray-900">{offer?.candidateName}</span> &middot; Job:{' '}
            <span className="font-medium text-gray-900">{offer?.jobTitle}</span> &middot; Version: v{offer?.version}
          </p>
        </div>

        <div className="flex space-x-3">
          {(offer?.status === 'draft' || offer?.status === 'approved') && (
            <button
              type="button"
              onClick={handleSendOffer}
              disabled={actionLoading}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              {actionLoading ? 'Sending...' : 'Send Offer to Candidate'}
            </button>
          )}

          {offer?.status !== 'withdrawn' && offer?.status !== 'accepted' && (
            <button
              type="button"
              onClick={handleWithdrawOffer}
              disabled={actionLoading}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
            >
              Withdraw Offer
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {/* Compensation & Terms Card */}
      <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-semibold text-gray-900 border-b pb-2">Employment &amp; Compensation Terms</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-xs text-gray-500 uppercase">Base Compensation</div>
            <div className="text-base font-bold font-mono text-gray-900">
              {offer?.baseSalary} {offer?.currency}
            </div>
            <div className="text-xs text-gray-400 capitalize">{offer?.payFrequency}</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase">Target Bonus</div>
            <div className="text-base font-semibold text-gray-900">
              {offer?.bonusTarget ? `${offer.bonusTarget} ${offer.currency}` : 'None'}
            </div>
            {offer?.bonusDescription && <div className="text-xs text-gray-500">{offer.bonusDescription}</div>}
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase">Start Date</div>
            <div className="text-base font-medium text-gray-900">
              {offer?.startDate ? new Date(offer.startDate).toLocaleDateString() : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase">Vacation Entitlement</div>
            <div className="text-base font-medium text-gray-900">
              {offer?.vacationDaysPerYear ? `${offer.vacationDaysPerYear} days/year` : 'Standard'}
            </div>
          </div>
        </div>

        {offer?.benefitsSummary && (
          <div className="border-t pt-3 text-sm">
            <span className="font-medium text-gray-700">Benefits Summary: </span>
            <span className="text-gray-600">{offer.benefitsSummary}</span>
          </div>
        )}

        {offer?.specialConditions && (
          <div className="border-t pt-3 text-sm">
            <span className="font-medium text-gray-700">Special Conditions: </span>
            <span className="text-gray-600">{offer.specialConditions}</span>
          </div>
        )}
      </section>

      {/* Approval Workflow Chain */}
      {offer?.approvalSteps && offer.approvalSteps.length > 0 && (
        <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-lg font-semibold text-gray-900 border-b pb-2">Approval Chain</h2>
          <div className="space-y-3">
            {offer.approvalSteps.map((step) => (
              <div
                key={step.id}
                className="flex items-center justify-between rounded border border-gray-100 bg-gray-50 p-3 text-sm"
              >
                <div>
                  <span className="font-semibold text-gray-800">
                    Step {step.stepOrder}: {step.approverName}
                  </span>
                  <span className="text-xs text-gray-500 ml-2">({step.approverEmail})</span>
                  {step.decisionReason && (
                    <p className="text-xs text-gray-600 italic mt-1">&ldquo;{step.decisionReason}&rdquo;</p>
                  )}
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    step.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : step.status === 'rejected'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {step.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
