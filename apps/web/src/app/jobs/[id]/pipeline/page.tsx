'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import {
  DndContext,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  useDroppable,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';

interface CandidateCard {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  email: string;
  phone?: string;
  location?: string;
  appliedAt: string;
  rating?: number;
  status: string;
  version: number;
  tags: string[];
  assignedRecruiter?: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  hasResume: boolean;
  resumeAttachmentId?: string | null;
  resumeFileName?: string | null;
}

interface StageColumn {
  id: string;
  name: string;
  stageType: string;
  stageOrder: number;
  isDefault: boolean;
  candidateCount: number;
  candidates: CandidateCard[];
}

interface PipelineData {
  job: {
    id: string;
    title: string;
    slug: string;
    status: string;
  };
  totalCandidates: number;
  stages: StageColumn[];
}

function KanbanColumn({
  stage,
  candidates,
  searchQuery,
}: {
  stage: StageColumn;
  candidates: CandidateCard[];
  searchQuery: string;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: stage.id,
  });

  const filteredCandidates = candidates.filter((c) =>
    searchQuery
      ? c.candidateName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.tags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()))
      : true
  );

  const getStageHeaderColor = (type: string) => {
    switch (type) {
      case 'hired':
        return '#10b981';
      case 'rejected':
        return '#ef4444';
      case 'offer':
        return '#8b5cf6';
      case 'interview':
        return '#3b82f6';
      default:
        return '#64748b';
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={{
        flex: '0 0 320px',
        backgroundColor: isOver ? '#eff6ff' : '#f8fafc',
        borderRadius: '10px',
        border: isOver ? '2px dashed #3b82f6' : '1px solid #e2e8f0',
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'calc(100vh - 220px)',
        minHeight: '400px',
        transition: 'background-color 0.15s ease',
      }}
    >
      {/* Column Header */}
      <div
        style={{
          padding: '1rem',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: '#ffffff',
          borderTopLeftRadius: '10px',
          borderTopRightRadius: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              backgroundColor: getStageHeaderColor(stage.stageType),
            }}
          />
          <h3 style={{ fontSize: '0.925rem', fontWeight: '600', color: '#1e293b', margin: 0 }}>
            {stage.name}
          </h3>
        </div>
        <span
          style={{
            backgroundColor: '#e2e8f0',
            color: '#475569',
            fontSize: '0.75rem',
            fontWeight: '600',
            padding: '2px 8px',
            borderRadius: '12px',
          }}
        >
          {filteredCandidates.length}
        </span>
      </div>

      {/* Cards List */}
      <div
        style={{
          padding: '0.75rem',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          flex: 1,
        }}
      >
        {filteredCandidates.length === 0 ? (
          <div
            style={{
              padding: '2rem 1rem',
              textAlign: 'center',
              color: '#94a3b8',
              fontSize: '0.825rem',
              fontStyle: 'italic',
            }}
          >
            No candidates in this stage
          </div>
        ) : (
          filteredCandidates.map((card) => (
            <KanbanCard key={card.applicationId} card={card} />
          ))
        )}
      </div>
    </div>
  );
}

function KanbanCard({ card }: { card: CandidateCard }) {
  const [isDragging, setIsDragging] = useState(false);

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', JSON.stringify({ applicationId: card.applicationId, version: card.version }));
        setIsDragging(true);
      }}
      onDragEnd={() => setIsDragging(false)}
      style={{
        backgroundColor: '#ffffff',
        borderRadius: '8px',
        padding: '0.875rem',
        border: '1px solid #cbd5e1',
        boxShadow: isDragging ? '0 10px 15px -3px rgba(0, 0, 0, 0.1)' : '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
        cursor: 'grab',
        opacity: isDragging ? 0.5 : 1,
        transition: 'transform 0.1s ease, box-shadow 0.1s ease',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
        <Link
          href={`/candidates/${card.candidateId}`}
          style={{
            fontWeight: '600',
            fontSize: '0.925rem',
            color: '#0284c7',
            textDecoration: 'none',
          }}
        >
          {card.candidateName}
        </Link>
        {card.rating && (
          <span style={{ fontSize: '0.75rem', color: '#f59e0b', fontWeight: 'bold' }}>
            ★ {card.rating}
          </span>
        )}
      </div>

      <div style={{ fontSize: '0.775rem', color: '#64748b', marginBottom: '0.5rem' }}>
        <div>{card.email}</div>
        {card.location && <div>📍 {card.location}</div>}
      </div>

      {card.tags && card.tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', marginBottom: '0.625rem' }}>
          {card.tags.slice(0, 3).map((tag, i) => (
            <span
              key={i}
              style={{
                fontSize: '0.7rem',
                backgroundColor: '#f1f5f9',
                color: '#475569',
                padding: '2px 6px',
                borderRadius: '4px',
              }}
            >
              #{tag}
            </span>
          ))}
          {card.tags.length > 3 && (
            <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>+{card.tags.length - 3}</span>
          )}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderTop: '1px solid #f1f5f9',
          paddingTop: '0.5rem',
          fontSize: '0.725rem',
          color: '#94a3b8',
        }}
      >
        <div>
          {card.assignedRecruiter ? (
            <span style={{ color: '#0f172a', fontWeight: '500' }}>
              👤 {card.assignedRecruiter.fullName}
            </span>
          ) : (
            <span>Unassigned</span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          {card.hasResume && (
            <span
              title="Resume Attached"
              style={{
                backgroundColor: '#e0f2fe',
                color: '#0284c7',
                padding: '1px 5px',
                borderRadius: '3px',
                fontWeight: '600',
              }}
            >
              PDF
            </span>
          )}
          <span>v{card.version}</span>
        </div>
      </div>
    </div>
  );
}

export default function JobPipelinePage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const jobId = resolvedParams.id;

  const [pipeline, setPipeline] = useState<PipelineData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  const fetchPipeline = async () => {
    try {
      setLoading(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/jobs/${jobId}/pipeline`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) {
        throw new Error(`Failed to load pipeline: ${res.statusText}`);
      }

      const data = await res.json();
      setPipeline(data);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Error loading pipeline');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPipeline();
  }, [jobId]);

  const handleStageDrop = async (applicationId: string, targetStageId: string, expectedVersion: number) => {
    if (!pipeline) return;

    // 1. Optimistic UI update
    const previousStages = [...pipeline.stages];
    let movedCandidate: CandidateCard | null = null;

    const newStages = pipeline.stages.map((stage) => {
      const remainingCandidates = stage.candidates.filter((c) => {
        if (c.applicationId === applicationId) {
          movedCandidate = { ...c, version: c.version + 1 };
          return false;
        }
        return true;
      });

      return {
        ...stage,
        candidates: remainingCandidates,
        candidateCount: remainingCandidates.length,
      };
    });

    if (movedCandidate) {
      const targetStage = newStages.find((s) => s.id === targetStageId);
      if (targetStage) {
        targetStage.candidates.unshift(movedCandidate);
        targetStage.candidateCount = targetStage.candidates.length;
      }
      setPipeline({ ...pipeline, stages: newStages });
    }

    // 2. Authoritative API Call
    try {
      setIsSubmitting(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/applications/${applicationId}/stage`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          stageId: targetStageId,
          expectedVersion,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.detail || errorData.message || 'Failed to update stage');
      }

      // Success: update candidate version from response
      const updatedApp = await res.json();
      setPipeline((current) => {
        if (!current) return current;
        return {
          ...current,
          stages: current.stages.map((st) => ({
            ...st,
            candidates: st.candidates.map((cd) =>
              cd.applicationId === applicationId ? { ...cd, version: updatedApp.version } : cd
            ),
          })),
        };
      });
    } catch (err: any) {
      // 3. Rollback on failure (Optimistic concurrency error or network failure)
      setPipeline({ ...pipeline, stages: previousStages });
      alert(`Stage transition failed: ${err.message}. Pipeline state has been restored.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  return (
    <div style={{ padding: '1.5rem', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Link
              href="/jobs"
              style={{
                fontSize: '0.875rem',
                color: '#64748b',
                textDecoration: 'none',
              }}
            >
              ← Back to Jobs
            </Link>
            <span style={{ color: '#cbd5e1' }}>/</span>
            <span
              style={{
                fontSize: '0.75rem',
                textTransform: 'uppercase',
                fontWeight: 'bold',
                backgroundColor: pipeline?.job.status === 'published' ? '#dcfce7' : '#f1f5f9',
                color: pipeline?.job.status === 'published' ? '#15803d' : '#64748b',
                padding: '2px 8px',
                borderRadius: '4px',
              }}
            >
              {pipeline?.job.status || 'Active'}
            </span>
          </div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: '700', color: '#0f172a', margin: '0.25rem 0 0 0' }}>
            {pipeline?.job.title || 'Pipeline Kanban'}
          </h1>
        </div>

        {/* Toolbar & Search */}
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <input
            type="text"
            placeholder="Filter candidates or tags..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              padding: '0.5rem 0.875rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              width: '240px',
            }}
          />
          <button
            onClick={fetchPipeline}
            disabled={loading || isSubmitting}
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              cursor: 'pointer',
              fontSize: '0.875rem',
              color: '#334155',
            }}
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Main Kanban Content */}
      {loading && !pipeline ? (
        <div style={{ padding: '4rem', textAlign: 'center', color: '#64748b' }}>
          Loading recruitment pipeline...
        </div>
      ) : error ? (
        <div
          style={{
            padding: '2rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '8px',
            color: '#b91c1c',
          }}
        >
          <p style={{ margin: 0, fontWeight: '600' }}>Error loading pipeline</p>
          <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.875rem' }}>{error}</p>
          <button
            onClick={fetchPipeline}
            style={{
              marginTop: '1rem',
              padding: '0.5rem 1rem',
              backgroundColor: '#ef4444',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      ) : pipeline ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const dataStr = e.dataTransfer.getData('text/plain');
            if (!dataStr) return;
            try {
              const { applicationId, version } = JSON.parse(dataStr);
              // Find drop target column
              const target = (e.target as HTMLElement).closest('[data-stage-id]');
              if (target) {
                const targetStageId = target.getAttribute('data-stage-id');
                if (targetStageId) {
                  handleStageDrop(applicationId, targetStageId, version);
                }
              }
            } catch (err) {
              console.error(err);
            }
          }}
          style={{
            display: 'flex',
            gap: '1rem',
            overflowX: 'auto',
            paddingBottom: '1rem',
            alignItems: 'flex-start',
          }}
        >
          {pipeline.stages.map((stage) => (
            <div
              key={stage.id}
              data-stage-id={stage.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.stopPropagation();
                const dataStr = e.dataTransfer.getData('text/plain');
                if (!dataStr) return;
                try {
                  const { applicationId, version } = JSON.parse(dataStr);
                  handleStageDrop(applicationId, stage.id, version);
                } catch (err) {
                  console.error(err);
                }
              }}
            >
              <KanbanColumn stage={stage} candidates={stage.candidates} searchQuery={searchQuery} />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
