'use client';

import { useEffect, useState, use } from 'react';

interface CandidateOfferView {
  id: string;
  companyName: string;
  jobTitle: string;
  candidateName: string;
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
  expiresAt: string;
}

export default function CandidateOfferPortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);

  const [loading, setLoading] = useState(true);
  const [offer, setOffer] = useState<CandidateOfferView | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'sign' | 'decline' | 'negotiate'>('view');

  // Form states
  const [signatoryName, setSignatoryName] = useState('');
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [counterSalary, setCounterSalary] = useState('');
  const [counterStartDate, setCounterStartDate] = useState('');
  const [negotiationNotes, setNegotiationNotes] = useState('');

  useEffect(() => {
    async function loadOffer() {
      try {
        setLoading(true);
        const res = await fetch(`/api/v1/public/offers/${token}`);
        if (!res.ok) {
          throw new Error(`Failed to load offer: ${res.statusText}`);
        }
        const data = await res.json();
        setOffer(data);
        setSignatoryName(data.candidateName || '');
      } catch (err: any) {
        setError(err.message || 'Error loading offer details');
      } finally {
        setLoading(false);
      }
    }
    loadOffer();
  }, [token]);

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setError(null);
      const res = await fetch(`/api/v1/public/offers/${token}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signatoryName,
          signatureType: 'electronic',
          declarationAccepted,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || body.message || 'Failed to sign offer');
      }

      alert('Congratulations! Offer signed and accepted successfully.');
      setOffer((prev) => (prev ? { ...prev, status: 'accepted' } : null));
      setMode('view');
    } catch (err: any) {
      setError(err.message || 'Error signing offer');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRespond = async (action: 'decline' | 'negotiate') => {
    try {
      setSubmitting(true);
      setError(null);
      const payload: any = { action };
      if (action === 'decline') {
        payload.declineReason = declineReason;
      } else {
        payload.negotiationNotes = negotiationNotes;
        if (counterSalary) payload.counterSalary = Number(counterSalary);
        if (counterStartDate) payload.counterStartDate = counterStartDate;
      }

      const res = await fetch(`/api/v1/public/offers/${token}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || body.message || 'Failed to submit response');
      }

      alert(action === 'decline' ? 'Offer declined.' : 'Counter-proposal submitted to recruitment team.');
      setOffer((prev) => (prev ? { ...prev, status: action } : null));
      setMode('view');
    } catch (err: any) {
      setError(err.message || 'Error responding to offer');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
      </div>
    );
  }

  if (error && !offer) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50 p-4">
        <div className="max-w-md rounded-lg bg-white p-6 shadow text-center space-y-3">
          <h2 className="text-xl font-bold text-red-600">Offer Invitation Error</h2>
          <p className="text-sm text-gray-600">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-10 px-4">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Company Header */}
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm text-center space-y-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Employment Agreement &middot; Candidate Portal
          </span>
          <h1 className="text-2xl font-bold text-gray-900">{offer?.companyName}</h1>
          <p className="text-sm text-gray-600">
            Offer of Employment for <span className="font-semibold text-gray-900">{offer?.candidateName}</span>
          </p>
        </div>

        {error && <div className="rounded bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        {/* Offer Terms Card */}
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b pb-3">
            <div>
              <h2 className="text-xl font-bold text-gray-900">{offer?.positionTitle}</h2>
              <p className="text-xs text-gray-500">Employment Type: {offer?.employmentType.replace('_', ' ')}</p>
            </div>
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold uppercase text-indigo-700">
              {offer?.status.replace('_', ' ')}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-xs text-gray-400 uppercase">Base Salary</div>
              <div className="text-lg font-bold font-mono text-gray-900">
                ${Number(offer?.baseSalary).toLocaleString()} {offer?.currency}
              </div>
              <div className="text-xs text-gray-500 capitalize">{offer?.payFrequency}</div>
            </div>
            <div>
              <div className="text-xs text-gray-400 uppercase">Anticipated Start Date</div>
              <div className="text-base font-semibold text-gray-900">
                {offer?.startDate ? new Date(offer.startDate).toLocaleDateString() : '—'}
              </div>
            </div>
            {offer?.bonusTarget && (
              <div>
                <div className="text-xs text-gray-400 uppercase">Incentive / Bonus</div>
                <div className="text-sm font-semibold text-gray-900">
                  ${Number(offer.bonusTarget).toLocaleString()} {offer.currency}
                </div>
                {offer.bonusDescription && <div className="text-xs text-gray-500">{offer.bonusDescription}</div>}
              </div>
            )}
            {offer?.vacationDaysPerYear && (
              <div>
                <div className="text-xs text-gray-400 uppercase">Paid Time Off</div>
                <div className="text-sm font-semibold text-gray-900">{offer.vacationDaysPerYear} days annually</div>
              </div>
            )}
          </div>

          {offer?.benefitsSummary && (
            <div className="border-t pt-3 text-sm">
              <span className="font-semibold text-gray-800">Benefits: </span>
              <span className="text-gray-600">{offer.benefitsSummary}</span>
            </div>
          )}

          {offer?.specialConditions && (
            <div className="border-t pt-3 text-sm">
              <span className="font-semibold text-gray-800">Conditions: </span>
              <span className="text-gray-600">{offer.specialConditions}</span>
            </div>
          )}

          {/* Document Download Link */}
          <div className="border-t pt-4 flex justify-between items-center text-sm">
            <span className="text-gray-500">Official Employment Agreement</span>
            <a
              href={`/api/v1/public/offers/${token}/document`}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-indigo-600 hover:text-indigo-800"
            >
              Download PDF / Document &darr;
            </a>
          </div>
        </div>

        {/* Action Controls */}
        {offer?.status === 'sent' && mode === 'view' && (
          <div className="flex space-x-3 justify-center">
            <button
              type="button"
              onClick={() => setMode('sign')}
              className="rounded-md bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-700"
            >
              Accept &amp; E-Sign
            </button>
            <button
              type="button"
              onClick={() => setMode('negotiate')}
              className="rounded-md border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Request Changes / Negotiate
            </button>
            <button
              type="button"
              onClick={() => setMode('decline')}
              className="rounded-md border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50"
            >
              Decline Offer
            </button>
          </div>
        )}

        {/* E-Sign Form */}
        {mode === 'sign' && (
          <form onSubmit={handleSign} className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-bold text-gray-900">Execute Electronic Signature</h3>
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">Legal Full Name</label>
              <input
                type="text"
                required
                value={signatoryName}
                onChange={(e) => setSignatoryName(e.target.value)}
                className="w-full rounded border border-gray-300 p-2 text-sm focus:border-indigo-500"
              />
            </div>
            <div className="flex items-start space-x-2 pt-2">
              <input
                type="checkbox"
                id="declaration"
                required
                checked={declarationAccepted}
                onChange={(e) => setDeclarationAccepted(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
              <label htmlFor="declaration" className="text-xs text-gray-600">
                I hereby accept this offer of employment and confirm that my electronic signature represents a legally binding commitment to the terms outlined herein.
              </label>
            </div>
            <div className="flex justify-end space-x-3 pt-3">
              <button
                type="button"
                onClick={() => setMode('view')}
                className="rounded px-4 py-2 text-sm text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !declarationAccepted}
                className="rounded bg-emerald-600 px-6 py-2 text-sm font-bold text-white shadow hover:bg-emerald-700"
              >
                {submitting ? 'Signing...' : 'Confirm Acceptance & E-Sign'}
              </button>
            </div>
          </form>
        )}

        {/* Negotiation Form */}
        {mode === 'negotiate' && (
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-bold text-gray-900">Request Clarifications / Counter-Offer</h3>
            <p className="text-xs text-gray-500">
              Your requested adjustments will be securely communicated to the hiring team for review.
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase">Proposed Annual Salary ($)</label>
                <input
                  type="number"
                  placeholder="e.g. 175000"
                  value={counterSalary}
                  onChange={(e) => setCounterSalary(e.target.value)}
                  className="w-full rounded border border-gray-300 p-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase">Proposed Start Date</label>
                <input
                  type="date"
                  value={counterStartDate}
                  onChange={(e) => setCounterStartDate(e.target.value)}
                  className="w-full rounded border border-gray-300 p-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">Notes &amp; Details</label>
              <textarea
                rows={3}
                placeholder="Explain proposed adjustments regarding compensation, relocation, or start date..."
                value={negotiationNotes}
                onChange={(e) => setNegotiationNotes(e.target.value)}
                className="w-full rounded border border-gray-300 p-2 text-sm"
              />
            </div>
            <div className="flex justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setMode('view')}
                className="rounded px-4 py-2 text-sm text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRespond('negotiate')}
                className="rounded bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow hover:bg-indigo-700"
              >
                {submitting ? 'Submitting...' : 'Submit Counter-Proposal'}
              </button>
            </div>
          </div>
        )}

        {/* Decline Form */}
        {mode === 'decline' && (
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-bold text-rose-600">Decline Employment Offer</h3>
            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase">Reason for Declining (Optional)</label>
              <textarea
                rows={3}
                placeholder="e.g. Accepted another offer, compensation misalignment..."
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                className="w-full rounded border border-gray-300 p-2 text-sm"
              />
            </div>
            <div className="flex justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setMode('view')}
                className="rounded px-4 py-2 text-sm text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRespond('decline')}
                className="rounded bg-rose-600 px-5 py-2 text-sm font-bold text-white shadow hover:bg-rose-700"
              >
                {submitting ? 'Submitting...' : 'Confirm Decline'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
