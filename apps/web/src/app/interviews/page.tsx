'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

interface InterviewItem {
  id: string;
  title: string;
  jobTitle: string;
  roundName?: string;
  interviewType: string;
  status: string;
  startTime: string;
  endTime: string;
  location?: string;
  candidate: {
    id: string;
    fullName: string;
    email: string;
  };
}

export default function InterviewsCalendarPage() {
  const [interviewsList, setInterviewsList] = useState<InterviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Form state
  const [formApplicationId, setFormApplicationId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formType, setFormType] = useState('remote');
  const [formStartTime, setFormStartTime] = useState('');
  const [formEndTime, setFormEndTime] = useState('');
  const [formLocation, setFormLocation] = useState('https://meet.hiravo.com/interview');
  const [formParticipantIds, setFormParticipantIds] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  const loadInterviews = async () => {
    try {
      setLoading(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      let url = `${apiUrl}/api/v1/interviews`;
      if (statusFilter) {
        url += `?status=${encodeURIComponent(statusFilter)}`;
      }

      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (res.ok) {
        const data = await res.json();
        setInterviewsList(data.items || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInterviews();
  }, [statusFilter]);

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formApplicationId || !formTitle || !formStartTime || !formEndTime) {
      alert('Please fill out all required fields.');
      return;
    }

    try {
      setIsSubmitting(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const participantUserIds = formParticipantIds
        ? formParticipantIds.split(',').map((id) => id.trim()).filter(Boolean)
        : [];

      const res = await fetch(`${apiUrl}/api/v1/interviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          applicationId: formApplicationId,
          title: formTitle,
          interviewType: formType,
          startTime: new Date(formStartTime).toISOString(),
          endTime: new Date(formEndTime).toISOString(),
          timezone: 'UTC',
          location: formLocation,
          participantUserIds,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || err.message || 'Failed to schedule interview');
      }

      setShowScheduleModal(false);
      await loadInterviews();
      alert('Interview scheduled successfully!');
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBadgeColor = (status: string) => {
    switch (status) {
      case 'confirmed':
        return { bg: '#dcfce7', text: '#15803d' };
      case 'completed':
        return { bg: '#f1f5f9', text: '#475569' };
      case 'cancelled':
        return { bg: '#fee2e2', text: '#b91c1c' };
      case 'rescheduled':
        return { bg: '#fef3c7', text: '#b45309' };
      default:
        return { bg: '#e0f2fe', text: '#0369a1' };
    }
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: '700', color: '#0f172a', margin: 0 }}>
            Interview Calendar & Scheduling
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Structured panel interviews, conflict detection, scorecards, and calendar sync.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            onClick={() => setShowScheduleModal(true)}
            style={{
              padding: '0.625rem 1.25rem',
              backgroundColor: '#0284c7',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '0.875rem',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            + Schedule Interview
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', alignItems: 'center' }}>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: '0.5rem 0.875rem',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            fontSize: '0.875rem',
            backgroundColor: '#ffffff',
          }}
        >
          <option value="">All Statuses</option>
          <option value="scheduled">Scheduled</option>
          <option value="confirmed">Confirmed</option>
          <option value="completed">Completed</option>
          <option value="rescheduled">Rescheduled</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button
          onClick={loadInterviews}
          style={{
            padding: '0.5rem 1rem',
            backgroundColor: '#f1f5f9',
            border: '1px solid #cbd5e1',
            borderRadius: '6px',
            fontSize: '0.875rem',
            cursor: 'pointer',
          }}
        >
          Refresh
        </button>
      </div>

      {/* Modal */}
      {showScheduleModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 100,
          }}
        >
          <form
            onSubmit={handleScheduleInterview}
            style={{
              backgroundColor: '#ffffff',
              padding: '1.75rem',
              borderRadius: '10px',
              width: '480px',
              maxWidth: '90%',
            }}
          >
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.25rem', color: '#0f172a' }}>
              Schedule Candidate Interview
            </h3>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
                Application UUID *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 92222222-2222-4222-f222-222222222222"
                value={formApplicationId}
                onChange={(e) => setFormApplicationId(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              />
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
                Interview Title *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Technical Deep Dive Round"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
                  Interview Type
                </label>
                <select
                  value={formType}
                  onChange={(e) => setFormType(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                >
                  <option value="remote">Remote Video</option>
                  <option value="onsite">Onsite</option>
                  <option value="telephone">Telephone</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
                  Meeting URL / Location
                </label>
                <input
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
                  Start Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={formStartTime}
                  onChange={(e) => setFormStartTime(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
                  End Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={formEndTime}
                  onChange={(e) => setFormEndTime(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
            </div>

            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: '600', marginBottom: '0.25rem' }}>
                Interviewer User IDs (comma-separated UUIDs) *
              </label>
              <input
                type="text"
                required
                placeholder="33333333-3333-4333-a333-333333333333, 55555555-5555-4555-a555-555555555555"
                value={formParticipantIds}
                onChange={(e) => setFormParticipantIds(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                style={{
                  padding: '0.5rem 1rem',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  backgroundColor: '#ffffff',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  padding: '0.5rem 1rem',
                  backgroundColor: '#0284c7',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                {isSubmitting ? 'Scheduling...' : 'Confirm Schedule'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Interviews Table */}
      {loading ? (
        <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>Loading interviews...</div>
      ) : interviewsList.length === 0 ? (
        <div
          style={{
            padding: '3rem',
            textAlign: 'center',
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
          }}
        >
          <h3>No interviews found</h3>
          <p style={{ color: '#64748b', fontSize: '0.875rem' }}>
            Scheduled interviews and candidate evaluations will appear here.
          </p>
        </div>
      ) : (
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Interview / Job</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Candidate</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Schedule (UTC)</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Type</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Status</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {interviewsList.map((item) => {
                const badge = getStatusBadgeColor(item.status);
                return (
                  <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <Link
                        href={`/interviews/${item.id}`}
                        style={{ fontWeight: '600', color: '#0284c7', textDecoration: 'none' }}
                      >
                        {item.title}
                      </Link>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
                        {item.jobTitle} {item.roundName ? `• ${item.roundName}` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <Link
                        href={`/candidates/${item.candidate.id}`}
                        style={{ color: '#0f172a', textDecoration: 'none', fontWeight: '500' }}
                      >
                        {item.candidate.fullName}
                      </Link>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{item.candidate.email}</div>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#334155' }}>
                      <div>{new Date(item.startTime).toLocaleDateString()}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {new Date(item.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -{' '}
                        {new Date(item.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <span
                        style={{
                          textTransform: 'capitalize',
                          fontSize: '0.75rem',
                          color: '#475569',
                          backgroundColor: '#f1f5f9',
                          padding: '2px 8px',
                          borderRadius: '4px',
                        }}
                      >
                        {item.interviewType}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          backgroundColor: badge.bg,
                          color: badge.text,
                          padding: '3px 8px',
                          borderRadius: '12px',
                          textTransform: 'capitalize',
                        }}
                      >
                        {item.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <Link
                          href={`/interviews/${item.id}/evaluation`}
                          style={{
                            fontSize: '0.75rem',
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                            padding: '4px 8px',
                            borderRadius: '4px',
                            textDecoration: 'none',
                            fontWeight: '500',
                          }}
                        >
                          Scorecard
                        </Link>
                        <a
                          href={`${apiUrl}/api/v1/interviews/${item.id}/ics`}
                          style={{
                            fontSize: '0.75rem',
                            border: '1px solid #cbd5e1',
                            color: '#475569',
                            padding: '4px 8px',
                            borderRadius: '4px',
                            textDecoration: 'none',
                          }}
                        >
                          ICS
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
