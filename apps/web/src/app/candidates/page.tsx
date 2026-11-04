'use client';

import React, { useState, useEffect } from 'react';

interface Candidate {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  location?: string;
  source: string;
  createdAt: string;
}

export default function CandidatesPage() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  useEffect(() => {
    async function loadCandidates() {
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      try {
        const url = search ? `${apiUrl}/api/v1/candidates?search=${encodeURIComponent(search)}` : `${apiUrl}/api/v1/candidates`;
        const res = await fetch(url, {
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
    }
    loadCandidates();
  }, [search, apiUrl]);

  return (
    <div style={{ padding: '2rem', maxWidth: '1100px', margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: '700', color: '#0f172a', margin: 0 }}>Candidate Talent Pool</h1>
          <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Unified applicant profiles, talent tags, and compliance records.
          </p>
        </div>
      </div>

      <div style={{ marginBottom: '1.5rem' }}>
        <input
          type="text"
          placeholder="Search by candidate name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            padding: '0.625rem 1rem',
            width: '100%',
            maxWidth: '400px',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
            fontSize: '0.875rem',
          }}
        />
      </div>

      {loading ? (
        <div>Loading candidates...</div>
      ) : candidates.length === 0 ? (
        <div style={{ padding: '3rem', textAlign: 'center', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
          <h3>No candidates found</h3>
          <p style={{ color: '#64748b', fontSize: '0.875rem' }}>Candidates who apply through your careers portal will appear here.</p>
        </div>
      ) : (
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <tr>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Candidate Name</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Email</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Location</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Source</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Added Date</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((cand) => (
                <tr key={cand.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '1rem', fontWeight: '600', color: '#0f172a' }}>
                    {cand.firstName} {cand.lastName}
                  </td>
                  <td style={{ padding: '1rem', color: '#334155' }}>{cand.email}</td>
                  <td style={{ padding: '1rem', color: '#64748b' }}>{cand.location || '—'}</td>
                  <td style={{ padding: '1rem' }}>
                    <span style={{ padding: '0.2rem 0.5rem', backgroundColor: '#f1f5f9', color: '#475569', borderRadius: '4px', fontSize: '0.75rem', textTransform: 'capitalize' }}>
                      {cand.source.replace('_', ' ')}
                    </span>
                  </td>
                  <td style={{ padding: '1rem', color: '#64748b' }}>
                    {new Date(cand.createdAt).toLocaleDateString()}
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
