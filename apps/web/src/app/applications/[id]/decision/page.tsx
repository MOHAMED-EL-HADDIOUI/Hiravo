'use client';

import { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { DecisionStatus } from '@hiravo/contracts';

interface InterviewSummary {
  applicationId: string;
  candidateName: string;
  jobTitle: string;
  currentStageId: string;
  currentStageName: string;
  totalInterviews: number;
  completedInterviews: number;
  totalEvaluations: number;
  pendingEvaluations: number;
  recommendations: Record<string, number>;
  averageScore: number | null;
  interviews: Array<{
    id: string;
    title: string;
    roundName: string;
    scheduledStartTime: string;
    status: string;
    evaluations: Array<{
      id: string;
      interviewerName: string;
      recommendation: string;
      overallFeedback: string;
      submittedAt: string;
      scores: Array<{
        questionText: string;
        rating: number;
      }>;
    }>;
  }>;
  availableStages: Array<{
    id: string;
    name: string;
  }>;
}

export default function ApplicationDecisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<InterviewSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [decision, setDecision] = useState<DecisionStatus>('approved');
  const [notes, setNotes] = useState('');
  const [nextStageId, setNextStageId] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');

  useEffect(() => {
    async function loadSummary() {
      try {
        setLoading(true);
        const res = await fetch(`/api/applications/${id}/interview-summary`);
        if (!res.ok) {
          throw new Error(`Failed to load interview summary: ${res.statusText}`);
        }
        const json = await res.json();
        setData(json);
        if (json.availableStages && json.availableStages.length > 0) {
          setNextStageId(json.availableStages[0].id);
        }
      } catch (err: any) {
        setError(err.message || 'Error loading decision summary');
      } finally {
        setLoading(false);
      }
    }
    loadSummary();
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setError(null);

      const payload = {
        decision,
        notes: notes || undefined,
        nextStageId: decision === 'approved' ? nextStageId || undefined : undefined,
        rejectionReason: decision === 'rejected' ? rejectionReason || undefined : undefined,
      };

      const res = await fetch(`/api/applications/${id}/interview-decisions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || body.message || 'Failed to submit decision');
      }

      alert('Hiring decision recorded successfully!');
      router.push(`/applications/${id}`);
    } catch (err: any) {
      setError(err.message || 'Error submitting hiring decision');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <div className="rounded-md bg-red-50 p-4 text-red-800">
          <p className="font-semibold">Error Loading Decision Summary</p>
          <p className="text-sm">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6">
      {/* Header */}
      <div className="border-b border-gray-200 pb-5">
        <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          Collaborative Hiring Decision
        </span>
        <h1 className="text-2xl font-bold text-gray-900">{data?.candidateName}</h1>
        <p className="text-sm text-gray-600">
          Job: <span className="font-medium text-gray-900">{data?.jobTitle}</span> &middot; Current Stage:{' '}
          <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800">
            {data?.currentStageName || 'Review'}
          </span>
        </p>
      </div>

      {/* Warning if feedback missing */}
      {data && data.pendingEvaluations > 0 && (
        <div className="rounded-md bg-amber-50 border-l-4 border-amber-400 p-4">
          <div className="flex">
            <div className="ml-3">
              <p className="text-sm text-amber-700">
                <strong>Attention:</strong> There are still {data.pendingEvaluations} pending scorecard(s) from assigned interviewers.
                You can still record an interim decision, but collaborative consensus may be incomplete.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Metrics & Recommendation Tally */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-gray-900">{data?.completedInterviews} / {data?.totalInterviews}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Interviews Completed</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-gray-900">{data?.totalEvaluations}</div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Scorecards Submitted</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-indigo-600">
            {data?.averageScore ? data.averageScore.toFixed(1) : '—'} <span className="text-xs text-gray-400">/ 5.0</span>
          </div>
          <div className="text-xs text-gray-500 uppercase tracking-wide">Average Rating</div>
        </div>
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-gray-500 uppercase tracking-wide mb-2 text-center">Recommendation Breakdown</div>
          <div className="flex justify-around text-xs font-semibold">
            <span className="text-emerald-700" title="Strong Hire">SH: {data?.recommendations?.strong_hire || 0}</span>
            <span className="text-green-700" title="Hire">H: {data?.recommendations?.hire || 0}</span>
            <span className="text-teal-700" title="Lean Hire">LH: {data?.recommendations?.lean_hire || 0}</span>
            <span className="text-amber-700" title="Lean No Hire">LNH: {data?.recommendations?.lean_no_hire || 0}</span>
            <span className="text-rose-700" title="No Hire">NH: {data?.recommendations?.no_hire || 0}</span>
          </div>
        </div>
      </div>

      {/* Rounds & Interviewer Evaluations Feed */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900">Interview Rounds &amp; Feedback</h2>
        {data?.interviews && data.interviews.length > 0 ? (
          <div className="space-y-4">
            {data.interviews.map((iv) => (
              <div key={iv.id} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b pb-2">
                  <div>
                    <h3 className="text-base font-semibold text-gray-900">{iv.title}</h3>
                    <p className="text-xs text-gray-500">
                      Round: {iv.roundName} &middot; Scheduled: {new Date(iv.scheduledStartTime).toLocaleString()}
                    </p>
                  </div>
                  <span className="rounded bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700 uppercase">
                    {iv.status}
                  </span>
                </div>

                {iv.evaluations && iv.evaluations.length > 0 ? (
                  <div className="space-y-3 pt-2">
                    {iv.evaluations.map((ev) => (
                      <div key={ev.id} className="rounded border border-gray-100 bg-gray-50 p-3 text-sm space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-gray-800">{ev.interviewerName}</span>
                          <span className="rounded px-2 py-0.5 text-xs font-bold uppercase bg-indigo-100 text-indigo-800">
                            {ev.recommendation.replace('_', ' ')}
                          </span>
                        </div>
                        {ev.overallFeedback && (
                          <p className="text-gray-700 text-xs italic">&ldquo;{ev.overallFeedback}&rdquo;</p>
                        )}
                        {ev.scores && ev.scores.length > 0 && (
                          <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-gray-600">
                            {ev.scores.map((sc, i) => (
                              <div key={i} className="flex justify-between border-t border-gray-200 py-0.5">
                                <span className="truncate pr-2">{sc.questionText}</span>
                                <span className="font-semibold text-gray-900">{sc.rating} / 5</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 italic">No submitted evaluations for this interview yet.</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500">No interviews scheduled for this candidate application.</p>
        )}
      </section>

      {/* Decision Form */}
      <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-5">
        <h2 className="text-lg font-semibold text-gray-900">Record Final Decision</h2>
        {error && <div className="rounded bg-red-50 p-3 text-xs text-red-700">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Outcome</label>
            <div className="grid grid-cols-4 gap-3">
              {[
                { value: 'approved', label: 'Approved (Advance)', color: 'bg-emerald-600 text-white' },
                { value: 'under_review', label: 'Under Review / Debrief', color: 'bg-indigo-600 text-white' },
                { value: 'deferred', label: 'Deferred (Hold)', color: 'bg-amber-600 text-white' },
                { value: 'rejected', label: 'Rejected', color: 'bg-rose-600 text-white' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDecision(opt.value as DecisionStatus)}
                  className={`py-2 px-3 text-center rounded-md text-sm font-semibold transition-all border ${
                    decision === opt.value
                      ? `${opt.color} shadow`
                      : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {decision === 'approved' && data?.availableStages && data.availableStages.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Advance to Stage</label>
              <select
                value={nextStageId}
                onChange={(e) => setNextStageId(e.target.value)}
                className="w-full rounded-md border border-gray-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {data.availableStages.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {decision === 'rejected' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Rejection Reason</label>
              <input
                type="text"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Insufficient technical architecture experience"
                className="w-full rounded-md border border-gray-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Debrief &amp; Decision Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Summary of panel alignment, offer recommendations, salary expectations..."
              className="w-full rounded-md border border-gray-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end pt-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {submitting ? 'Recording Decision...' : 'Confirm Decision'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
