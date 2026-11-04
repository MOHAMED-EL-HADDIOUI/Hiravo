'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';

interface CandidateProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  location?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  tags: string[];
  skills: string[];
  employmentHistory: Array<{
    title: string;
    company: string;
    startDate?: string;
    endDate?: string;
    isCurrent?: boolean;
    description?: string;
  }>;
  education: Array<{
    institution: string;
    degree: string;
    graduationYear?: number;
  }>;
  isMerged: boolean;
  mergedIntoCandidateId?: string;
  applications: Array<{
    id: string;
    jobId: string;
    jobTitle: string;
    currentStageId: string;
    stageName: string;
    stageType: string;
    status: string;
    appliedAt: string;
    rating?: number;
    version: number;
  }>;
  notes: Array<{
    id: string;
    authorUserId: string;
    authorName?: string;
    authorEmail?: string;
    content: string;
    isPrivate: boolean;
    mentions: string[];
    createdAt: string;
  }>;
  activity: Array<{
    id: string;
    action: string;
    actorName?: string;
    actorType: string;
    metadata: any;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    fileName: string;
    fileSizeBytes: number;
    mimeType: string;
    virusScanStatus: string;
    createdAt: string;
  }>;
}

export default function CandidateDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const candidateId = resolvedParams.id;

  const [candidate, setCandidate] = useState<CandidateProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'timeline' | 'notes' | 'attachments'>('timeline');

  // Note composer state
  const [noteContent, setNoteContent] = useState('');
  const [isPrivateNote, setIsPrivateNote] = useState(false);
  const [isSubmittingNote, setIsSubmittingNote] = useState(false);

  // Duplicates state
  const [duplicates, setDuplicates] = useState<any[]>([]);
  const [isScanningDuplicates, setIsScanningDuplicates] = useState(false);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  const fetchCandidate = async () => {
    try {
      setLoading(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/candidates/${candidateId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        throw new Error('Failed to load candidate profile');
      }

      const data = await res.json();
      setCandidate(data);

      // Check for duplicates
      const dupRes = await fetch(`${apiUrl}/api/v1/candidates/${candidateId}/duplicates`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (dupRes.ok) {
        const dupData = await dupRes.json();
        setDuplicates(dupData || []);
      }
    } catch (err: any) {
      setError(err.message || 'Error loading candidate');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCandidate();
  }, [candidateId]);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent.trim()) return;

    try {
      setIsSubmittingNote(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/candidates/${candidateId}/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          content: noteContent,
          isPrivate: isPrivateNote,
          mentions: [],
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to add note');
      }

      setNoteContent('');
      await fetchCandidate();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsSubmittingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!confirm('Are you sure you want to delete this note?')) return;

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/candidates/${candidateId}/notes/${noteId}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        throw new Error('Failed to delete note');
      }

      await fetchCandidate();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleParseResume = async (attachmentId: string) => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/attachments/${attachmentId}/parse`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || err.message || 'Failed to parse resume');
      }

      alert('Resume parsed successfully! Skills and profile enriched.');
      await fetchCandidate();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleMergeCandidate = async (duplicateCandidateId: string) => {
    if (!confirm('Are you sure you want to merge this duplicate candidate? All applications, notes, and records will be linked to this candidate.')) return;

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/candidates/merge`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          primaryCandidateId: candidateId,
          duplicateCandidateId,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || err.message || 'Failed to merge candidate');
      }

      alert('Candidate merged successfully!');
      await fetchCandidate();
    } catch (err: any) {
      alert(err.message);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
        Loading candidate profile...
      </div>
    );
  }

  if (error || !candidate) {
    return (
      <div style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
        <p style={{ color: '#ef4444' }}>{error || 'Candidate not found'}</p>
        <Link href="/candidates" style={{ color: '#0284c7' }}>← Back to Candidates</Link>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      {/* Back button */}
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/candidates" style={{ color: '#64748b', fontSize: '0.875rem', textDecoration: 'none' }}>
          ← Back to Candidates
        </Link>
      </div>

      {/* Duplicate detection banner */}
      {duplicates.length > 0 && (
        <div
          style={{
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            padding: '1rem 1.5rem',
            borderRadius: '8px',
            marginBottom: '1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <span style={{ fontWeight: '600', color: '#92400e' }}>
              ⚠️ Potential Duplicate Candidates Detected ({duplicates.length})
            </span>
            <div style={{ fontSize: '0.825rem', color: '#b45309', marginTop: '0.25rem' }}>
              {duplicates.map((d, i) => (
                <span key={i} style={{ marginRight: '1rem' }}>
                  {d.duplicateCandidate.firstName} {d.duplicateCandidate.lastName} ({d.duplicateCandidate.email}) - {d.confidenceScore}% confidence
                </span>
              ))}
            </div>
          </div>
          <button
            onClick={() => handleMergeCandidate(duplicates[0].duplicateCandidate.id)}
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: '#d97706',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              fontSize: '0.875rem',
              fontWeight: '600',
              cursor: 'pointer',
            }}
          >
            Review & Merge
          </button>
        </div>
      )}

      {/* Header section */}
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
            <h1 style={{ fontSize: '1.75rem', fontWeight: '700', color: '#0f172a', margin: 0 }}>
              {candidate.firstName} {candidate.lastName}
            </h1>
            {candidate.isMerged && (
              <span
                style={{
                  fontSize: '0.75rem',
                  backgroundColor: '#fee2e2',
                  color: '#b91c1c',
                  padding: '2px 8px',
                  borderRadius: '4px',
                  fontWeight: '600',
                }}
              >
                Merged Record
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '1.5rem', color: '#64748b', fontSize: '0.875rem', marginTop: '0.5rem' }}>
            <span>✉️ {candidate.email}</span>
            {candidate.phone && <span>📞 {candidate.phone}</span>}
            {candidate.location && <span>📍 {candidate.location}</span>}
          </div>

          {/* Social Links */}
          <div style={{ display: 'flex', gap: '1rem', marginTop: '0.75rem', fontSize: '0.825rem' }}>
            {candidate.linkedinUrl && (
              <a href={candidate.linkedinUrl} target="_blank" rel="noreferrer" style={{ color: '#0284c7' }}>
                LinkedIn Profile ↗
              </a>
            )}
            {candidate.githubUrl && (
              <a href={candidate.githubUrl} target="_blank" rel="noreferrer" style={{ color: '#0284c7' }}>
                GitHub Profile ↗
              </a>
            )}
            {candidate.portfolioUrl && (
              <a href={candidate.portfolioUrl} target="_blank" rel="noreferrer" style={{ color: '#0284c7' }}>
                Portfolio Website ↗
              </a>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1.5rem' }}>
        {/* Left Column: Applications, Tabs (Timeline, Notes, Attachments) */}
        <div>
          {/* Applications Section */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '1.25rem',
              marginBottom: '1.5rem',
            }}
          >
            <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#1e293b', margin: '0 0 1rem 0' }}>
              Applications ({candidate.applications.length})
            </h3>
            {candidate.applications.length === 0 ? (
              <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>No active applications</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {candidate.applications.map((app) => (
                  <div
                    key={app.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.875rem',
                      backgroundColor: '#f8fafc',
                      borderRadius: '6px',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <div>
                      <Link
                        href={`/jobs/${app.jobId}/pipeline`}
                        style={{
                          fontWeight: '600',
                          fontSize: '0.925rem',
                          color: '#0284c7',
                          textDecoration: 'none',
                        }}
                      >
                        {app.jobTitle}
                      </Link>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
                        Applied on {new Date(app.appliedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          backgroundColor: '#e0f2fe',
                          color: '#0369a1',
                          padding: '3px 8px',
                          borderRadius: '12px',
                        }}
                      >
                        {app.stageName}
                      </span>
                      <Link
                        href={`/jobs/${app.jobId}/pipeline`}
                        style={{
                          fontSize: '0.75rem',
                          color: '#64748b',
                          padding: '3px 8px',
                          border: '1px solid #cbd5e1',
                          borderRadius: '4px',
                          textDecoration: 'none',
                          backgroundColor: '#ffffff',
                        }}
                      >
                        View Kanban
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tab Navigation */}
          <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', marginBottom: '1rem' }}>
            <button
              onClick={() => setActiveTab('timeline')}
              style={{
                padding: '0.75rem 1.25rem',
                border: 'none',
                background: 'none',
                fontWeight: activeTab === 'timeline' ? '600' : '400',
                color: activeTab === 'timeline' ? '#0284c7' : '#64748b',
                borderBottom: activeTab === 'timeline' ? '2px solid #0284c7' : 'none',
                cursor: 'pointer',
              }}
            >
              Activity Timeline
            </button>
            <button
              onClick={() => setActiveTab('notes')}
              style={{
                padding: '0.75rem 1.25rem',
                border: 'none',
                background: 'none',
                fontWeight: activeTab === 'notes' ? '600' : '400',
                color: activeTab === 'notes' ? '#0284c7' : '#64748b',
                borderBottom: activeTab === 'notes' ? '2px solid #0284c7' : 'none',
                cursor: 'pointer',
              }}
            >
              Notes ({candidate.notes.length})
            </button>
            <button
              onClick={() => setActiveTab('attachments')}
              style={{
                padding: '0.75rem 1.25rem',
                border: 'none',
                background: 'none',
                fontWeight: activeTab === 'attachments' ? '600' : '400',
                color: activeTab === 'attachments' ? '#0284c7' : '#64748b',
                borderBottom: activeTab === 'attachments' ? '2px solid #0284c7' : 'none',
                cursor: 'pointer',
              }}
            >
              Attachments ({candidate.attachments.length})
            </button>
          </div>

          {/* Tab 1: Timeline */}
          {activeTab === 'timeline' && (
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '1.25rem' }}>
              {candidate.activity.length === 0 ? (
                <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>No activity recorded yet</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {candidate.activity.map((act) => (
                    <div
                      key={act.id}
                      style={{
                        display: 'flex',
                        gap: '0.875rem',
                        borderLeft: '2px solid #e2e8f0',
                        paddingLeft: '1rem',
                        position: 'relative',
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          left: '-5px',
                          top: '4px',
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          backgroundColor: '#0284c7',
                        }}
                      />
                      <div>
                        <div style={{ fontSize: '0.875rem', fontWeight: '600', color: '#1e293b' }}>
                          {act.action.replace(/_/g, ' ').toUpperCase()}
                        </div>
                        <div style={{ fontSize: '0.775rem', color: '#64748b', marginTop: '0.2rem' }}>
                          By {act.actorName || act.actorType} on {new Date(act.createdAt).toLocaleString()}
                        </div>
                        {act.metadata && (
                          <pre
                            style={{
                              backgroundColor: '#f8fafc',
                              padding: '0.5rem',
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              color: '#334155',
                              marginTop: '0.4rem',
                            }}
                          >
                            {JSON.stringify(act.metadata, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Notes */}
          {activeTab === 'notes' && (
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '1.25rem' }}>
              {/* Note composer */}
              <form onSubmit={handleCreateNote} style={{ marginBottom: '1.5rem' }}>
                <textarea
                  placeholder="Add an evaluation note or comment... Tag members with @email"
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.875rem',
                    minHeight: '80px',
                    fontFamily: 'inherit',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
                  <label style={{ fontSize: '0.8rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <input
                      type="checkbox"
                      checked={isPrivateNote}
                      onChange={(e) => setIsPrivateNote(e.target.checked)}
                    />
                    Private Note (Hiring team only)
                  </label>
                  <button
                    type="submit"
                    disabled={isSubmittingNote || !noteContent.trim()}
                    style={{
                      padding: '0.4rem 1rem',
                      backgroundColor: '#0284c7',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontSize: '0.875rem',
                      fontWeight: '500',
                      cursor: 'pointer',
                    }}
                  >
                    Add Note
                  </button>
                </div>
              </form>

              {/* Notes list */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {candidate.notes.length === 0 ? (
                  <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>No notes added yet</p>
                ) : (
                  candidate.notes.map((note) => (
                    <div
                      key={note.id}
                      style={{
                        padding: '1rem',
                        backgroundColor: '#f8fafc',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontWeight: '600', fontSize: '0.875rem', color: '#1e293b' }}>
                            {note.authorName || 'Team Member'}
                          </span>
                          {note.isPrivate && (
                            <span style={{ fontSize: '0.7rem', backgroundColor: '#fee2e2', color: '#b91c1c', padding: '1px 5px', borderRadius: '3px' }}>
                              Private
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                            {new Date(note.createdAt).toLocaleDateString()}
                          </span>
                          <button
                            onClick={() => handleDeleteNote(note.id)}
                            style={{
                              border: 'none',
                              background: 'none',
                              color: '#ef4444',
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.875rem', color: '#334155', whiteSpace: 'pre-wrap' }}>
                        {note.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Attachments */}
          {activeTab === 'attachments' && (
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '1.25rem' }}>
              {candidate.attachments.length === 0 ? (
                <p style={{ color: '#94a3b8', fontSize: '0.875rem' }}>No attachments uploaded</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {candidate.attachments.map((att) => (
                    <div
                      key={att.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.875rem',
                        backgroundColor: '#f8fafc',
                        borderRadius: '6px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: '600', fontSize: '0.875rem', color: '#1e293b' }}>
                          📄 {att.fileName}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          {(att.fileSizeBytes / 1024).toFixed(1)} KB • Virus Status: {att.virusScanStatus}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          onClick={() => handleParseResume(att.id)}
                          style={{
                            padding: '0.35rem 0.75rem',
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            fontWeight: '500',
                            cursor: 'pointer',
                          }}
                        >
                          Parse Resume Skills
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Skills, Employment, Education */}
        <div>
          {/* Skills Card */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '1.25rem',
              marginBottom: '1.5rem',
            }}
          >
            <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#1e293b', margin: '0 0 0.75rem 0' }}>
              Skills & Expertise
            </h3>
            {candidate.skills && candidate.skills.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {candidate.skills.map((skill, i) => (
                  <span
                    key={i}
                    style={{
                      fontSize: '0.75rem',
                      backgroundColor: '#e0f2fe',
                      color: '#0369a1',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      fontWeight: '500',
                    }}
                  >
                    {skill}
                  </span>
                ))}
              </div>
            ) : (
              <p style={{ color: '#94a3b8', fontSize: '0.825rem' }}>No skills extracted yet</p>
            )}
          </div>

          {/* Employment History */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '1.25rem',
              marginBottom: '1.5rem',
            }}
          >
            <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#1e293b', margin: '0 0 0.75rem 0' }}>
              Work History
            </h3>
            {candidate.employmentHistory && candidate.employmentHistory.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {candidate.employmentHistory.map((exp, i) => (
                  <div key={i} style={{ borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                    <div style={{ fontWeight: '600', fontSize: '0.85rem', color: '#1e293b' }}>
                      {exp.title}
                    </div>
                    <div style={{ fontSize: '0.775rem', color: '#64748b' }}>
                      {exp.company} {exp.startDate ? `• ${exp.startDate} - ${exp.endDate || 'Present'}` : ''}
                    </div>
                    {exp.description && (
                      <p style={{ fontSize: '0.75rem', color: '#475569', margin: '0.25rem 0 0 0' }}>
                        {exp.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ color: '#94a3b8', fontSize: '0.825rem' }}>No work history available</p>
            )}
          </div>

          {/* Education */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '1.25rem',
            }}
          >
            <h3 style={{ fontSize: '1rem', fontWeight: '600', color: '#1e293b', margin: '0 0 0.75rem 0' }}>
              Education
            </h3>
            {candidate.education && candidate.education.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {candidate.education.map((edu, i) => (
                  <div key={i}>
                    <div style={{ fontWeight: '600', fontSize: '0.85rem', color: '#1e293b' }}>
                      {edu.degree}
                    </div>
                    <div style={{ fontSize: '0.775rem', color: '#64748b' }}>
                      {edu.institution} {edu.graduationYear ? `(${edu.graduationYear})` : ''}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ color: '#94a3b8', fontSize: '0.825rem' }}>No education details available</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
