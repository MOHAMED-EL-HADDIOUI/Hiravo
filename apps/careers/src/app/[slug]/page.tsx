import React from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';

interface PublicJobItem {
  id: string;
  title: string;
  slug: string;
  departmentId?: string;
  locationId?: string;
  employmentType: string;
  remotePolicy: string;
  experienceLevel: string;
  salary?: { currency: string; min: string; max: string } | null;
  publishedAt: string;
}

interface PublicJobsResponse {
  tenant: {
    id: string;
    slug: string;
    name: string;
    logoUrl?: string;
  };
  items: PublicJobItem[];
}

async function getCareersData(slug: string): Promise<PublicJobsResponse | null> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  try {
    const res = await fetch(`${apiUrl}/api/v1/public/${slug}/jobs`, {
      next: { revalidate: 30 },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCareersData(slug);
  if (!data) return { title: 'Careers Portal — Hiravo' };

  return {
    title: `Careers at ${data.tenant.name} — Opportunities & Job Openings`,
    description: `Explore open engineering, product, and leadership roles at ${data.tenant.name}. Apply in minutes.`,
    openGraph: {
      title: `Careers at ${data.tenant.name}`,
      description: `Join the team at ${data.tenant.name}. View all open opportunities.`,
    },
  };
}

export default async function TenantCareersPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await getCareersData(slug);

  if (!data) {
    notFound();
  }

  const { tenant, items: jobs } = data;

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {/* Branded Header */}
      <header style={{ backgroundColor: '#ffffff', borderBottom: '1px solid #e2e8f0', padding: '2rem 1.5rem' }}>
        <div style={{ maxWidth: '1000px', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ fontSize: '1.875rem', fontWeight: '700', color: '#0f172a', margin: 0 }}>
              {tenant.name}
            </h1>
            <p style={{ color: '#64748b', marginTop: '0.25rem', fontSize: '1rem', margin: 0 }}>
              Careers & Open Positions
            </p>
          </div>
          <span style={{ fontSize: '0.875rem', padding: '0.375rem 0.75rem', backgroundColor: '#e0f2fe', color: '#0369a1', borderRadius: '9999px', fontWeight: '500' }}>
            {jobs.length} {jobs.length === 1 ? 'Open Role' : 'Open Roles'}
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: '1000px', margin: '2rem auto', padding: '0 1.5rem' }}>
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: '600', color: '#1e293b' }}>
            Current Openings
          </h2>
          <p style={{ color: '#64748b', fontSize: '0.875rem' }}>
            Find the right team and role for your next career milestone.
          </p>
        </div>

        {jobs.length === 0 ? (
          <div style={{ backgroundColor: '#ffffff', padding: '3rem 2rem', textAlign: 'center', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
            <h3 style={{ fontSize: '1.125rem', fontWeight: '600', color: '#334155' }}>No open positions currently published</h3>
            <p style={{ color: '#94a3b8', fontSize: '0.875rem', marginTop: '0.5rem' }}>
              We are constantly growing. Please check back regularly for new updates.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {jobs.map((job) => (
              <div
                key={job.id}
                style={{
                  backgroundColor: '#ffffff',
                  padding: '1.5rem',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
                }}
              >
                <div>
                  <h3 style={{ fontSize: '1.125rem', fontWeight: '600', color: '#0f172a', margin: '0 0 0.5rem 0' }}>
                    {job.title}
                  </h3>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', backgroundColor: '#f1f5f9', color: '#475569', borderRadius: '4px', textTransform: 'capitalize' }}>
                      {job.remotePolicy.replace('_', ' ')}
                    </span>
                    <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', backgroundColor: '#f1f5f9', color: '#475569', borderRadius: '4px', textTransform: 'capitalize' }}>
                      {job.employmentType.replace('_', ' ')}
                    </span>
                    <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', backgroundColor: '#f1f5f9', color: '#475569', borderRadius: '4px', textTransform: 'capitalize' }}>
                      {job.experienceLevel} Level
                    </span>
                    {job.salary && (
                      <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', backgroundColor: '#ecfdf5', color: '#047857', borderRadius: '4px', fontWeight: '500' }}>
                        {job.salary.currency} {Number(job.salary.min).toLocaleString()} - {Number(job.salary.max).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                <Link
                  href={`/${slug}/jobs/${job.slug}`}
                  style={{
                    padding: '0.625rem 1.25rem',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    borderRadius: '8px',
                    fontWeight: '500',
                    fontSize: '0.875rem',
                    textDecoration: 'none',
                    display: 'inline-block',
                    flexShrink: 0,
                  }}
                >
                  View Role →
                </Link>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
