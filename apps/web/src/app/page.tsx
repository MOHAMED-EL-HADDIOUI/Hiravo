import React from 'react';

export default function HomePage() {
  return (
    <main style={{ padding: '3rem', maxWidth: '800px', margin: '0 auto' }}>
      <h1>Hiravo ATS</h1>
      <p>Modern, multi-tenant Applicant Tracking System for mid-size and enterprise companies.</p>
      <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem' }}>
        <a
          href="/login"
          style={{
            padding: '0.75rem 1.5rem',
            backgroundColor: '#0f172a',
            color: '#fff',
            textDecoration: 'none',
            borderRadius: '6px',
            fontWeight: 600,
          }}
        >
          Staff Sign In
        </a>
      </div>
    </main>
  );
}
