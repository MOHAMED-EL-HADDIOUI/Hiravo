import argon2 from 'argon2';
import { migrationPool } from './client.js';

export const SEED_DATA = {
  tenants: {
    acme: {
      id: 'c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31',
      slug: 'acme',
      name: 'Acme Corporation',
    },
    techcorp: {
      id: '84f93a10-449e-4a6c-9407-7bb2a4a75549',
      slug: 'techcorp',
      name: 'TechCorp Global',
    },
  },
  users: {
    superAdmin: {
      id: '11111111-1111-4111-a111-111111111111',
      email: 'superadmin@hiravo.com',
      fullName: 'Platform Super Admin',
      isPlatformSuperAdmin: true,
    },
    companyAdmin: {
      id: '22222222-2222-4222-a222-222222222222',
      email: 'admin@acme.com',
      fullName: 'Alice Admin',
      isPlatformSuperAdmin: false,
    },
    recruiter: {
      id: '33333333-3333-4333-a333-333333333333',
      email: 'recruiter@acme.com',
      fullName: 'Bob Recruiter',
      isPlatformSuperAdmin: false,
    },
    hiringManager: {
      id: '44444444-4444-4444-a444-444444444444',
      email: 'hm@acme.com',
      fullName: 'Helen HiringManager',
      isPlatformSuperAdmin: false,
    },
    interviewer: {
      id: '55555555-5555-4555-a555-555555555555',
      email: 'interviewer@acme.com',
      fullName: 'Ian Interviewer',
      isPlatformSuperAdmin: false,
    },
    consultant: {
      id: '66666666-6666-4666-a666-666666666666',
      email: 'consultant@external.com',
      fullName: 'Chris Consultant',
      isPlatformSuperAdmin: false,
    },
  },
};

export async function runSeeds() {
  const client = await migrationPool.connect();
  console.log('Seeding Hiravo database with tenants, roles, and test users...');

  try {
    await client.query('BEGIN');

    // Default password hash for seed users
    const defaultPasswordHash = await argon2.hash('Password123!', {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    // 1. Tenants
    for (const t of Object.values(SEED_DATA.tenants)) {
      await client.query(
        `INSERT INTO tenants (id, slug, name, status, settings)
         VALUES ($1, $2, $3, 'active', '{"timezone": "UTC", "currency": "USD"}'::jsonb)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name`,
        [t.id, t.slug, t.name]
      );
    }

    // 2. Custom Domain
    await client.query(
      `INSERT INTO tenant_domains (tenant_id, domain, verified_at, ssl_status)
       VALUES ($1, 'careers.acme.com', NOW(), 'active')
       ON CONFLICT (domain) DO NOTHING`,
      [SEED_DATA.tenants.acme.id]
    );

    // 3. Users
    for (const u of Object.values(SEED_DATA.users)) {
      await client.query(
        `INSERT INTO users (id, email, password_hash, full_name, is_platform_super_admin, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name`,
        [u.id, u.email, defaultPasswordHash, u.fullName, u.isPlatformSuperAdmin]
      );
    }

    // 4. Memberships for Acme Corp
    const acmeId = SEED_DATA.tenants.acme.id;
    const techcorpId = SEED_DATA.tenants.techcorp.id;

    const memberships = [
      { tenantId: acmeId, userId: SEED_DATA.users.superAdmin.id, role: 'super_admin' },
      { tenantId: acmeId, userId: SEED_DATA.users.companyAdmin.id, role: 'company_admin' },
      { tenantId: acmeId, userId: SEED_DATA.users.recruiter.id, role: 'recruiter' },
      { tenantId: acmeId, userId: SEED_DATA.users.hiringManager.id, role: 'hiring_manager' },
      { tenantId: acmeId, userId: SEED_DATA.users.interviewer.id, role: 'interviewer' },
      // Multi-tenant memberships: consultant belongs to both Acme and TechCorp!
      { tenantId: acmeId, userId: SEED_DATA.users.consultant.id, role: 'recruiter' },
      { tenantId: techcorpId, userId: SEED_DATA.users.consultant.id, role: 'recruiter' },
    ];

    for (const m of memberships) {
      await client.query(
        `INSERT INTO memberships (tenant_id, user_id, role, is_active)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
        [m.tenantId, m.userId, m.role]
      );
    }

    // 5. Seed Audit Log for Acme
    await client.query(
      `INSERT INTO audit_logs (tenant_id, actor_id, actor_type, action, entity_type, entity_id, diff)
       VALUES ($1, $2, 'user', 'tenant.initialized', 'tenant', $1, '{"seed": true}'::jsonb)`,
      [acmeId, SEED_DATA.users.companyAdmin.id]
    );

    await client.query('COMMIT');
    console.log('✅ Hiravo seed data loaded successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Seeding failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.includes('seed')) {
  runSeeds()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
