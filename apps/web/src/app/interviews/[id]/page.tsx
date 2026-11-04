'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';

interface InterviewDetail {
  id: string;
  title: string;
  status: string;
  interviewType: string;
  startTime: string;
  endTime: string;
  timezone: string;
  location?: string;
  version: number;
  cancellationReason?: string;
  candidate: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
  };
  job: {
    id: string;
    title: string;
  };
  round?: {
    id: string;
    name: string;
    description?: string;
  } | null;
  kit?: {
    id: string;
    name: string;
    objectives?: string;
    instructions?: string;
    questions?: Array<{
      id: string;
      questionText: string;
      competencyCategory: string;
      questionType: string;
    }>;
  } | null;
  participants: Array<{
    userId: string;
    role: string;
    fullName: string;
    email: string;
    acceptedStatus: string;
  }>;
}

export default function InterviewDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const interviewId = resolvedParams.id;

  const [interview, setInterview] = useState<InterviewDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reschedule state
  const [showReschedule, setShowReschedule] = useState(false);
  const [newStartTime, setNewStartTime] = useState('');
  const [newEndTime, setNewEndTime] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [isRescheduling, setIsRescheduling] = useState(false);

  // Cancel state
  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  const fetchInterview = async () => {
    try {
      setLoading(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/interviews/${interviewId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        throw new Error('Failed to load interview');
      }

      const data = await res.json();
      setInterview(data);
    } catch (err: any) {
      setError(err.message || 'Error loading interview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInterview();
  }, [interviewId]);

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStartTime || !newEndTime) return;

    try {
      setIsRescheduling(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/interviews/${interviewId}/reschedule`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          startTime: new Date(newStartTime).toISOString(),
          endTime: new Date(newEndTime).toISOString(),
          reason: rescheduleReason,
          expectedVersion: interview?.version,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || err.message || 'Failed to reschedule');
      }

      setShowReschedule(false);
      await fetchInterview();
      alert('Interview rescheduled successfully!');
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsRescheduling(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelReason.trim()) return;

    try {
      setIsCancelling(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/interviews/${interviewId}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          reason: cancelReason,
          expectedVersion: interview?.version,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || err.message || 'Failed to cancel interview');
      }

      setShowCancel(false);
      await fetchInterview();
      alert('Interview cancelled successfully!');
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsCancelling(false);
    }
  };

  if (loading) {
    return <div style={{ padding: '3rem', textAlign: 'center', fontFamily: 'system-ui' }}>Loading interview...</div>;
  }

  if (error || !interview) {
    return (
      <div style={{ padding: '2rem', fontFamily: 'system-ui' }}>
        <p style={{ color: '#ef4444' }}>{error || 'Interview not found'}</p>
        <Link href="/interviews" style={{ color: '#0284c7' }}>← Back to Interviews</Link>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '1100px', margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/interviews" style={{ color: '#64748b', fontSize: '0.875rem', textDecoration: 'none' }}>
          ← Back to Interview Calendar
        </Link>
      </div>

      {/* Header */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '10px',
          padding: '1.5rem',
          marginBottom: '1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: '700', color: '#0f172a', margin: 0 }}>
              {interview.title}
            </h1>
            <span
              style={{
                fontSize: '0.75rem',
                backgroundColor: interview.status === 'confirmed' ? '#dcfce7' : '#e0f2fe',
                color: interview.status === 'confirmed' ? '#15803d' : '#0369a1',
                padding: '2px 8px',
                borderRadius: '4px',
                fontWeight: '600',
                textTransform: 'capitalize',
              }}
            >
              {interview.status.replace(/_/g, ' ')}
            </span>
          </div>

          <div style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.5rem' }}>
            Position: <strong>{interview.job.title}</strong> • Candidate:{' '}
            <Link href={`/candidates/${interview.candidate.id}`} style={{ color: '#0284c7' }}>
              {interview.candidate.firstName} {interview.candidate.lastName}
            </Link>
          </div>

          <div style={{ color: '#334155', fontSize: '0.875rem', marginTop: '0.5rem' }}>
            📅 {new Date(interview.startTime).toLocaleDateString()} from{' '}
            {new Date(interview.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} to{' '}
            {new Date(interview.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (UTC)
          </div>

          {interview.location && (
            <div style={{ color: '#0284c7', fontSize: '0.875rem', marginTop: '0.25rem' }}>
              🔗 Meeting URL: <a href={interview.location} target="_blank" rel="noreferrer">{interview.location}</a>
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link
            href={`/interviews/${interview.id}/evaluation`}
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: '#0284c7',
              color: '#ffffff',
              borderRadius: '6px',
              textDecoration: 'none',
              fontSize: '0.875rem',
              fontWeight: '600',
            }}
          >
            Open Scorecard
          </Link>
          {interview.status !== 'cancelled' && (
            <>
              <button
                onClick={() => setShowReschedule(true)}
                style={{
                  padding: '0.5rem 1rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                }}
              >
                Reschedule
              </button>
              <button
                onClick={() => setShowCancel(true)}
                style={{
                  padding: '0.5rem 1rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #fca5a5',
                  color: '#b91c1c',
                  borderRadius: '6px',
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </>
          )}
          <a
            href={`${apiUrl}/api/v1/interviews/${interview.id}/ics`}
            style={{
              padding: '0.5rem 0.75rem',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              color: '#475569',
              fontSize: '0.875rem',
              textDecoration: 'none',
            }}
          >
            Download ICS
          </a>
        </div>
      </div>

      {/* Reschedule Modal */}
      {showReschedule && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 100,
          }}
        >
          <form
            onSubmit={handleReschedule}
            style={{ backgroundColor: '#ffffff', padding: '1.5rem', borderRadius: '8px', width: '400px' }}
          >
            <h3 style={{ margin: '0 0 1rem 0' }}>Reschedule Interview</h3>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
              New Start Time
            </label>
            <input
              type="datetime-local"
              required
              value={newStartTime}
              onChange={(e) => setNewStartTime(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '1rem' }}
            />
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
              New End Time
            </label>
            <input
              type="datetime-local"
              required
              value={newEndTime}
              onChange={(e) => setNewEndTime(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '1rem' }}
            />
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
              Reschedule Reason
            </label>
            <textarea
              value={rescheduleReason}
              onChange={(e) => setRescheduleReason(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '1rem' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setShowReschedule(false)}
                style={{ padding: '0.4rem 0.8rem', border: '1px solid #cbd5e1', borderRadius: '6px', background: '#fff' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isRescheduling}
                style={{ padding: '0.4rem 0.8rem', backgroundColor: '#0284c7', color: '#fff', border: 'none', borderRadius: '6px' }}
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Modal */}
      {showCancel && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 100,
          }}
        >
          <form
            onSubmit={handleCancel}
            style={{ backgroundColor: '#ffffff', padding: '1.5rem', borderRadius: '8px', width: '400px' }}
          >
            <h3 style={{ margin: '0 0 1rem 0' }}>Cancel Interview</h3>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
              Cancellation Reason *
            </label>
            <textarea
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '1rem' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setShowCancel(false)}
                style={{ padding: '0.4rem 0.8rem', border: '1px solid #cbd5e1', borderRadius: '6px', background: '#fff' }}
              >
                Dismiss
              </button>
              <button
                type="submit"
                disabled={isCancelling}
                style={{ padding: '0.4rem 0.8rem', backgroundColor: '#ef4444', color: '#fff', border: 'none', borderRadius: '6px' }}
              >
                Confirm Cancellation
              </button>
            </div>
          </form>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        {/* Participants Section */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '1.25rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#1e293b', margin: '0 0 1rem 0' }}>
            Assigned Interview Panel ({interview.participants.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {interview.participants.map((p) => (
              <div
                key={p.userId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.75rem',
                  backgroundColor: '#f8fafc',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div>
                  <div style={{ fontWeight: '600', fontSize: '0.875rem', color: '#1e293b' }}>{p.fullName}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{p.email}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.75rem', textTransform: 'capitalize', color: '#475569' }}>
                    Role: {p.role}
                  </span>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      backgroundColor: p.acceptedStatus === 'accepted' ? '#dcfce7' : '#f1f5f9',
                      color: p.acceptedStatus === 'accepted' ? '#15803d' : '#64748b',
                    }}
                  >
                    {p.acceptedStatus}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Interview Kit & Questions */}
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '1.25rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#1e293b', margin: '0 0 1rem 0' }}>
            Evaluation Kit: {interview.kit?.name || 'Standard Rubric'}
          </h3>

          {interview.kit?.objectives && (
            <p style={{ fontSize: '0.825rem', color: '#475569', marginBottom: '1rem' }}>
              <strong>Objectives:</strong> {interview.kit.objectives}
            </p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {interview.kit?.questions && interview.kit.questions.length > 0 ? (
              interview.kit.questions.map((q, idx) => (
                <div
                  key={q.id || idx}
                  style={{
                    padding: '0.75rem',
                    backgroundColor: '#f8fafc',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                    <span style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: '#0369a1', fontWeight: '600' }}>
                      {q.competencyCategory}
                    </span>
                    <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{q.questionType}</span>
                  </div>
                  <div style={{ fontSize: '0.875rem', color: '#1e293b' }}>{q.questionText}</div>
                </div>
              ))
            ) : (
              <p style={{ color: '#94a3b8', fontSize: '0.825rem' }}>No specific question rubric attached</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
