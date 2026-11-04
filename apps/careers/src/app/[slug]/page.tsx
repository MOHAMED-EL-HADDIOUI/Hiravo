import React from 'react';
import { notFound } from 'next/navigation';

interface TenantData {
  id: string;
  slug: string;
  name: string;
  logoUrl?: string;
}

async function getTenant(slug: string): Promise<TenantData | null> {
  try {
    const res = await fetch(`http://localhost:4000/api/v1/tenants/resolve?identifier=${slug}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default async function TenantCareersPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tenant = await getTenant(slug);

  if (!tenant) {
    notFound();
  }

  return (
    <main style={{ padding: '3rem', maxWidth: '800px', margin: '0 auto' }}>
      <h1>{tenant.name} Careers</h1>
      <p>Welcome to {tenant.name} employment portal. Explore open positions below.</p>
      <div style={{ marginTop: '2rem', padding: '1.5rem', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
        <h3>No open positions currently published</h3>
        <p style={{ color: '#64748b' }}>Check back soon for new opportunities.</p>
      </div>
    </main>
  );
}
