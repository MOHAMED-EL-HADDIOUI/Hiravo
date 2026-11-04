'use client';

import { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { Recommendation } from '@hiravo/contracts';

interface Question {
  id: string;
  category: string;
  questionText: string;
  competencyRubric: Record<string, string>;
  isRequired: boolean;
  displayOrder: number;
}

interface ScorecardData {
  interview: {
    id: string;
    title: string;
    candidateName: string;
    jobTitle: string;
    roundName?: string;
  };
  kit?: {
    id: string;
    name: string;
    versionNumber: number;
    questions: Question[];
  };
  existingEvaluation?: {
    id: string;
    recommendation: Recommendation;
    overallFeedback: string;
    strengths: string[];
    risks: string[];
    privateNotes?: string;
    isDraft: boolean;
    scores: Array<{
      questionId: string;
      rating: number;
      feedbackNote: string;
    }>;
  };
}

export default function InterviewEvaluationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<ScorecardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [recommendation, setRecommendation] = useState<Recommendation>('hire');
  const [overallFeedback, setOverallFeedback] = useState('');
  const [strengthsText, setStrengthsText] = useState('');
  const [risksText, setRisksText] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [scores, setScores] = useState<Record<string, { rating: number; feedbackNote: string }>>({});

  useEffect(() => {
    async function loadScorecard() {
      try {
        setLoading(true);
        const res = await fetch(`/api/interviews/${id}/evaluation`);
        if (!res.ok) {
          throw new Error(`Failed to load evaluation: ${res.statusText}`);
        }
        const json = await res.json();
        setData(json);

        if (json.existingEvaluation) {
          setRecommendation(json.existingEvaluation.recommendation || 'hire');
          setOverallFeedback(json.existingEvaluation.overallFeedback || '');
          setStrengthsText((json.existingEvaluation.strengths || []).join('\n'));
          setRisksText((json.existingEvaluation.risks || []).join('\n'));
          setPrivateNotes(json.existingEvaluation.privateNotes || '');

          const scMap: Record<string, { rating: number; feedbackNote: string }> = {};
          for (const s of json.existingEvaluation.scores || []) {
            scMap[s.questionId] = { rating: s.rating, feedbackNote: s.feedbackNote || '' };
          }
          setScores(scMap);
        } else if (json.kit?.questions) {
          const initScores: Record<string, { rating: number; feedbackNote: string }> = {};
          json.kit.questions.forEach((q: Question) => {
            initScores[q.id] = { rating: 3, feedbackNote: '' };
          });
          setScores(initScores);
        }
      } catch (err: any) {
        setError(err.message || 'Error loading scorecard');
      } finally {
        setLoading(false);
      }
    }
    loadScorecard();
  }, [id]);

  const handleScoreChange = (qId: string, rating: number, feedbackNote?: string) => {
    setScores((prev) => ({
      ...prev,
      [qId]: {
        rating,
        feedbackNote: feedbackNote !== undefined ? feedbackNote : prev[qId]?.feedbackNote || '',
      },
    }));
  };

  const handleSave = async (isDraft: boolean) => {
    try {
      setSaving(true);
      setError(null);

      const payload = {
        recommendation,
        overallFeedback,
        strengths: strengthsText.split('\n').map((s) => s.trim()).filter(Boolean),
        risks: risksText.split('\n').map((s) => s.trim()).filter(Boolean),
        privateNotes: privateNotes || undefined,
        scores: Object.entries(scores).map(([questionId, s]) => ({
          questionId,
          rating: s.rating,
          feedbackNote: s.feedbackNote || undefined,
        })),
      };

      const url = isDraft ? `/api/interviews/${id}/evaluation/draft` : `/api/interviews/${id}/evaluation`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || body.message || 'Failed to save scorecard');
      }

      alert(isDraft ? 'Draft scorecard saved successfully.' : 'Scorecard submitted successfully!');
      router.push(`/interviews/${id}`);
    } catch (err: any) {
      setError(err.message || 'Error submitting scorecard');
    } finally {
      setSaving(false);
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
          <p className="font-semibold">Error Loading Scorecard</p>
          <p className="text-sm">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6">
      {/* Header */}
      <div className="border-b border-gray-200 pb-5">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Structured Evaluation
            </span>
            <h1 className="text-2xl font-bold text-gray-900">{data?.interview.title}</h1>
            <p className="text-sm text-gray-600">
              Candidate: <span className="font-medium text-gray-900">{data?.interview.candidateName}</span> &middot; Job:{' '}
              <span className="font-medium text-gray-900">{data?.interview.jobTitle}</span>
              {data?.interview.roundName && ` · Round: ${data.interview.roundName}`}
            </p>
          </div>
          <div className="flex space-x-3">
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {saving ? 'Saving...' : 'Save Draft'}
            </button>
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {saving ? 'Submitting...' : 'Submit Final Evaluation'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Structured Rubric / Questions */}
      <section className="space-y-6">
        <h2 className="text-lg font-semibold text-gray-900">1. Competency Rubric &amp; Questions</h2>
        {data?.kit?.questions && data.kit.questions.length > 0 ? (
          <div className="space-y-6">
            {data.kit.questions.map((q, idx) => (
              <div key={q.id} className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-800">
                      {q.category}
                    </span>
                    <h3 className="mt-2 text-base font-medium text-gray-900">
                      {idx + 1}. {q.questionText}
                      {q.isRequired && <span className="ml-1 text-red-500">*</span>}
                    </h3>
                  </div>
                  {/* Rating Selector */}
                  <div className="flex items-center space-x-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => handleScoreChange(q.id, star)}
                        className={`h-8 w-8 rounded-full text-xs font-bold transition-colors ${
                          (scores[q.id]?.rating ?? 3) >= star
                            ? 'bg-amber-400 text-gray-900'
                            : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                        }`}
                      >
                        {star}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rubric Descriptions */}
                {q.competencyRubric && Object.keys(q.competencyRubric).length > 0 && (
                  <div className="rounded-md bg-gray-50 p-3 text-xs text-gray-600 grid grid-cols-5 gap-2">
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <div key={lvl} className={scores[q.id]?.rating === lvl ? 'font-semibold text-indigo-700' : ''}>
                        <div className="text-[10px] uppercase text-gray-400">Score {lvl}</div>
                        <div>{q.competencyRubric[String(lvl)] || '—'}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Written Feedback for Question */}
                <div>
                  <textarea
                    rows={2}
                    value={scores[q.id]?.feedbackNote || ''}
                    onChange={(e) => handleScoreChange(q.id, scores[q.id]?.rating ?? 3, e.target.value)}
                    placeholder="Specific observations, signals, or answers for this question..."
                    className="w-full rounded-md border border-gray-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500 italic">No structured kit assigned to this interview.</p>
        )}
      </section>

      {/* Overall Assessment */}
      <section className="space-y-6">
        <h2 className="text-lg font-semibold text-gray-900">2. Overall Recommendation &amp; Summary</h2>
        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm space-y-5">
          {/* Recommendation 5-point scale */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Recommendation</label>
            <div className="grid grid-cols-5 gap-3">
              {[
                { value: 'strong_hire', label: 'Strong Hire', color: 'bg-emerald-600 text-white' },
                { value: 'hire', label: 'Hire', color: 'bg-green-600 text-white' },
                { value: 'lean_hire', label: 'Lean Hire', color: 'bg-teal-600 text-white' },
                { value: 'lean_no_hire', label: 'Lean No Hire', color: 'bg-amber-600 text-white' },
                { value: 'no_hire', label: 'No Hire', color: 'bg-rose-600 text-white' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRecommendation(opt.value as Recommendation)}
                  className={`py-2 px-3 text-center rounded-md text-sm font-semibold transition-all border ${
                    recommendation === opt.value
                      ? `${opt.color} shadow`
                      : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Overall Evaluation</label>
            <textarea
              rows={4}
              value={overallFeedback}
              onChange={(e) => setOverallFeedback(e.target.value)}
              placeholder="Synthesize candidate performance, technical depth, communication, and team fit..."
              className="w-full rounded-md border border-gray-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Key Strengths (one per line)</label>
              <textarea
                rows={3}
                value={strengthsText}
                onChange={(e) => setStrengthsText(e.target.value)}
                placeholder="High code readability&#10;Clear architecture articulation&#10;Proactive problem solving"
                className="w-full rounded-md border border-gray-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Risks / Areas of Growth (one per line)</label>
              <textarea
                rows={3}
                value={risksText}
                onChange={(e) => setRisksText(e.target.value)}
                placeholder="Limited distributed systems experience&#10;Needs ramp-up on Kubernetes"
                className="w-full rounded-md border border-gray-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Private Notes <span className="text-xs text-gray-400 font-normal">(Visible only to you and Admins)</span>
            </label>
            <textarea
              rows={2}
              value={privateNotes}
              onChange={(e) => setPrivateNotes(e.target.value)}
              placeholder="Confidential impressions or questions to discuss in debrief..."
              className="w-full rounded-md border border-gray-300 p-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
