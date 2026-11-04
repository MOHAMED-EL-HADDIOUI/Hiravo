'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

interface Job {
  id: string;
  title: string;
  status: string;
  employmentType: string;
  remotePolicy: string;
  createdAt: string;
  publishedAt?: string;
}

export default function JobsDashboardPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  useEffect(() => {
    async function loadJobs() {
      const token = typeof window !== 'undefined' ? localStorage.getItem('hiravo_access_token') : null;
      try {
        const url = statusFilter ? `${apiUrl}/api/v1/jobs?status=${statusFilter}` : `${apiUrl}/api/v1/jobs`;
        const res = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const data = await res.json();
          setJobs(data.items || []);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadJobs();
  }, [statusFilter, apiUrl]);

  return (
    <div style={{ padding: '2rem', maxWidth: '1100px', margin: '0 auto', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: '700', color: '#0f172a', margin: 0 }}>Job Openings</h1>
          <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Manage requisitions, approval chains, and published career listings.
          </p>
        </div>
        <Link
          href="/jobs/new"
          style={{
            padding: '0.625rem 1.25rem',
            backgroundColor: '#2563eb',
            color: '#ffffff',
            borderRadius: '8px',
            textDecoration: 'none',
            fontWeight: '600',
            fontSize: '0.875rem',
          }}
        >
          + Create Job
        </Link>
      </div>

      <div style={{ marginBottom: '1.5rem', display: 'flex', gap: '0.5rem' }}>
        {['', 'published', 'draft', 'pending_approval', 'closed'].map((status) => (
          <button
            key={status}
            onClick={() => setStatusFilter(status)}
            style={{
              padding: '0.375rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              backgroundColor: statusFilter === status ? '#2563eb' : '#ffffff',
              color: statusFilter === status ? '#ffffff' : '#334155',
              cursor: 'pointer',
              fontSize: '0.8125rem',
              textTransform: 'capitalize',
            }}
          >
            {status || 'All'}
          </button>
        ))}
      </div>

      {loading ? (
        <div>Loading jobs...</div>
      ) : jobs.length === 0 ? (
        <div style={{ padding: '3rem', textAlign: 'center', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
          <h3>No jobs found</h3>
          <p style={{ color: '#64748b', fontSize: '0.875rem' }}>Create a job to start receiving candidate applications.</p>
        </div>
      ) : (
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <tr>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Job Title</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Status</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Type</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Remote Policy</th>
                <th style={{ padding: '0.75rem 1rem', color: '#475569', fontWeight: '600' }}>Created</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '1rem', fontWeight: '500', color: '#0f172a' }}>{job.title}</td>
                  <td style={{ padding: '1rem' }}>
                    <span
                      style={{
                        padding: '0.2rem 0.5rem',
                        borderRadius: '4px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        backgroundColor:
                          job.status === 'published' ? '#dcfce7' : job.status === 'pending_approval' ? '#fef3c7' : '#f1f5f9',
                        color:
                          job.status === 'published' ? '#15803d' : job.status === 'pending_approval' ? '#b45309' : '#475569',
                        textTransform: 'capitalize',
                      }}
                    >
                      {job.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td style={{ padding: '1rem', color: '#64748b', textTransform: 'capitalize' }}>
                    {job.employmentType.replace('_', ' ')}
                  </td>
                  <td style={{ padding: '1rem', color: '#64748b', textTransform: 'capitalize' }}>
                    {job.remotePolicy.replace('_', ' ')}
                  </td>
                  <td style={{ padding: '1rem', color: '#64748b' }}>
                    {new Date(job.createdAt).toLocaleDateString()}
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
