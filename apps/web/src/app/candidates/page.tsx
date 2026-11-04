'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

interface Candidate {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  location?: string;
  tags: string[];
  skills: string[];
  source: string;
  createdAt: string;
}

export default function CandidatesPage() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkOperating, setIsBulkOperating] = useState(false);

  // Bulk Tag modal
  const [tagInput, setTagInput] = useState('');
  const [showTagModal, setShowTagModal] = useState(false);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  const loadCandidates = async () => {
    setLoading(true);
    const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
    try {
      let url = `${apiUrl}/api/v1/candidates/search?`;
      const params = new URLSearchParams();
      if (search) params.append('query', search);
      if (skillFilter) params.append('skills', skillFilter);

      const res = await fetch(`${apiUrl}/api/v1/candidates/search?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (res.ok) {
        const data = await res.json();
        setCandidates(data.items || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCandidates();
  }, [search, skillFilter]);

  const toggleSelectAll = () => {
    if (selectedIds.length === candidates.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(candidates.map((c) => c.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((item) => item !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleBulkAddTags = async () => {
    if (!tagInput.trim() || selectedIds.length === 0) return;

    try {
      setIsBulkOperating(true);
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      const res = await fetch(`${apiUrl}/api/v1/candidates/bulk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'add_tags',
          applicationIds: selectedIds,
          tags: tagInput.split(',').map((t) => t.trim()).filter(Boolean),
        }),
      });

      if (!res.ok) {
        throw new Error('Bulk tagging failed');
      }

      setShowTagModal(false);
      setTagInput('');
      setSelectedIds([]);
      await loadCandidates();
      alert('Tags applied successfully!');
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsBulkOperating(false);
    }
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      {/* Title & Navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: '700', color: '#0f172a', margin: 0 }}>Candidate Talent Pool</h1>
          <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Unified applicant search, skills intelligence, and bulk operations.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <Link
            href="/jobs"
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: '#f1f5f9',
              color: '#334155',
              borderRadius: '6px',
              textDecoration: 'none',
              fontSize: '0.875rem',
              fontWeight: '500',
            }}
          >
            View Jobs
          </Link>
        </div>
      </div>

      {/* Search & Filter bar */}
      <div
        style={{
          display: 'flex',
          gap: '1rem',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <input
          type="text"
          placeholder="FTS & Trigram Search (Name, email, location)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            padding: '0.625rem 1rem',
            width: '320px',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
            fontSize: '0.875rem',
          }}
        />

        <input
          type="text"
          placeholder="Filter by skill (e.g. React, TypeScript)..."
          value={skillFilter}
          onChange={(e) => setSkillFilter(e.target.value)}
          style={{
            padding: '0.625rem 1rem',
            width: '240px',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
            fontSize: '0.875rem',
          }}
        />

        <button
          onClick={loadCandidates}
          style={{
            padding: '0.625rem 1.25rem',
            backgroundColor: '#0284c7',
            color: '#ffffff',
            border: 'none',
            borderRadius: '8px',
            fontSize: '0.875rem',
            fontWeight: '500',
            cursor: 'pointer',
          }}
        >
          Search
        </button>
      </div>

      {/* Bulk actions toolbar (visible when items selected) */}
      {selectedIds.length > 0 && (
        <div
          style={{
            backgroundColor: '#0f172a',
            color: '#ffffff',
            padding: '0.75rem 1.5rem',
            borderRadius: '8px',
            marginBottom: '1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ fontSize: '0.875rem', fontWeight: '500' }}>
            {selectedIds.length} candidate(s) selected
          </div>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              onClick={() => setShowTagModal(true)}
              disabled={isBulkOperating}
              style={{
                padding: '0.4rem 0.875rem',
                backgroundColor: '#334155',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              🏷️ Add Tags
            </button>
            <button
              onClick={() => setSelectedIds([])}
              style={{
                padding: '0.4rem 0.875rem',
                backgroundColor: 'transparent',
                color: '#94a3b8',
                border: '1px solid #475569',
                borderRadius: '6px',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Tag Modal */}
      {showTagModal && (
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
          <div style={{ backgroundColor: '#ffffff', padding: '1.5rem', borderRadius: '8px', width: '380px' }}>
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem' }}>Add Tags to Selected</h3>
            <input
              type="text"
              placeholder="e.g. senior, high-priority, engineering"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '1rem' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                onClick={() => setShowTagModal(false)}
                style={{ padding: '0.5rem 1rem', border: '1px solid #cbd5e1', borderRadius: '6px', background: '#fff', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={handleBulkAddTags}
                disabled={isBulkOperating}
                style={{ padding: '0.5rem 1rem', backgroundColor: '#0284c7', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
              >
                Apply Tags
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Candidates List / Table */}
      {loading ? (
        <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>Searching candidates...</div>
      ) : candidates.length === 0 ? (
        <div style={{ padding: '3rem', textAlign: 'center', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
          <h3>No candidates found</h3>
          <p style={{ color: '#64748b', fontSize: '0.875rem' }}>Try adjusting your search criteria or skill filters.</p>
        </div>
      ) : (
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '0.75rem 1rem', width: '40px' }}>
                  <input
                    type="checkbox"
                    checked={selectedIds.length === candidates.length && candidates.length > 0}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Candidate</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Contact</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Skills & Tags</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Source</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => {
                const isSelected = selectedIds.includes(c.id);
                return (
                  <tr
                    key={c.id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      backgroundColor: isSelected ? '#f0f9ff' : 'transparent',
                    }}
                  >
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(c.id)}
                      />
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <Link
                        href={`/candidates/${c.id}`}
                        style={{ fontWeight: '600', color: '#0284c7', textDecoration: 'none' }}
                      >
                        {c.firstName} {c.lastName}
                      </Link>
                      {c.location && (
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>📍 {c.location}</div>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#334155' }}>
                      <div>{c.email}</div>
                      {c.phone && <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{c.phone}</div>}
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', maxWidth: '300px' }}>
                        {c.skills?.slice(0, 3).map((s, i) => (
                          <span
                            key={i}
                            style={{
                              fontSize: '0.7rem',
                              backgroundColor: '#e0f2fe',
                              color: '#0369a1',
                              padding: '2px 6px',
                              borderRadius: '4px',
                            }}
                          >
                            {s}
                          </span>
                        ))}
                        {c.tags?.slice(0, 2).map((t, i) => (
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
                            #{t}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          backgroundColor: '#f8fafc',
                          color: '#475569',
                          padding: '3px 8px',
                          borderRadius: '12px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        {c.source}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <Link
                        href={`/candidates/${c.id}`}
                        style={{
                          fontSize: '0.75rem',
                          color: '#0284c7',
                          textDecoration: 'none',
                          fontWeight: '500',
                        }}
                      >
                        View Profile →
                      </Link>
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
