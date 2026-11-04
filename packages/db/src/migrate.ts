import { migrationPool } from './client.js';

export async function runMigrations() {
  const client = await migrationPool.connect();
  console.log('Starting Hiravo database schema & RLS migration as hiravo_owner...');

  try {
    await client.query('BEGIN');

    // 1. Core tables DDL
    await client.query(`
      CREATE TABLE IF NOT EXISTS tenants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        slug VARCHAR(63) NOT NULL UNIQUE,
        name VARCHAR(255) NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'active',
        logo_url TEXT,
        settings JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS tenant_domains (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        domain VARCHAR(255) NOT NULL UNIQUE,
        verified_at TIMESTAMPTZ,
        ssl_status VARCHAR(32) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255),
        full_name VARCHAR(255) NOT NULL,
        avatar_url TEXT,
        is_active BOOLEAN NOT NULL DEFAULT true,
        is_platform_super_admin BOOLEAN NOT NULL DEFAULT false,
        mfa_secret VARCHAR(255),
        mfa_enabled BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS memberships (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(32) NOT NULL,
        department_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_memberships_tenant_user UNIQUE(tenant_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        refresh_token_hash VARCHAR(255) NOT NULL,
        ip_address VARCHAR(45) NOT NULL,
        user_agent TEXT,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        actor_id UUID,
        actor_type VARCHAR(32) NOT NULL DEFAULT 'user',
        action VARCHAR(64) NOT NULL,
        entity_type VARCHAR(64) NOT NULL,
        entity_id UUID NOT NULL,
        ip_address VARCHAR(45),
        user_agent TEXT,
        diff JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS outbox_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        event_name VARCHAR(128) NOT NULL,
        aggregate_type VARCHAR(64) NOT NULL,
        aggregate_id UUID NOT NULL,
        payload JSONB NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        next_retry_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        published_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS processed_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        event_id UUID NOT NULL,
        handler_name VARCHAR(128) NOT NULL,
        processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_processed_events_dedup UNIQUE(tenant_id, event_id, handler_name)
      );

      CREATE TABLE IF NOT EXISTS idempotency_keys (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        key VARCHAR(255) NOT NULL,
        handler VARCHAR(128) NOT NULL,
        response_status INTEGER NOT NULL,
        response_headers JSONB NOT NULL DEFAULT '{}'::jsonb,
        response_body JSONB NOT NULL DEFAULT '{}'::jsonb,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_idempotency_tenant_key UNIQUE(tenant_id, key)
      );
    `);

    // 2. Row-Level Security Enable & Force
    const rlsTables = [
      'tenant_domains',
      'memberships',
      'sessions',
      'audit_logs',
      'outbox_events',
      'processed_events',
      'idempotency_keys',
    ];

    for (const table of rlsTables) {
      await client.query(`
        ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
      `);
    }

    // 3. Drop existing policies to ensure idempotency
    for (const table of rlsTables) {
      await client.query(`
        DROP POLICY IF EXISTS ${table}_isolation_policy ON ${table};
        DROP POLICY IF EXISTS ${table}_insert_policy ON ${table};
        DROP POLICY IF EXISTS ${table}_select_policy ON ${table};
      `);
    }

    // 4. Standard Tenant Isolation Policies for runtime role 'hiravo'
    const standardTables = [
      'tenant_domains',
      'memberships',
      'sessions',
      'outbox_events',
      'processed_events',
      'idempotency_keys',
    ];

    for (const table of standardTables) {
      await client.query(`
        CREATE POLICY ${table}_isolation_policy ON ${table}
        FOR ALL TO hiravo
        USING (
          current_setting('app.is_super_admin', true) = 'true'
          OR
          tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
        )
        WITH CHECK (
          current_setting('app.is_super_admin', true) = 'true'
          OR
          tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
        );
      `);
    }

    // 5. Immutable Audit Logs Policy: INSERT & SELECT only, UPDATE/DELETE strictly prohibited
    await client.query(`
      CREATE POLICY audit_logs_insert_policy ON audit_logs
      FOR INSERT TO hiravo
      WITH CHECK (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
      );

      CREATE POLICY audit_logs_select_policy ON audit_logs
      FOR SELECT TO hiravo
      USING (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
      );
    `);

    // 6. Grant runtime privileges to role 'hiravo'
    await client.query(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hiravo;
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hiravo;
    `);

    await client.query('COMMIT');
    console.log('✅ Hiravo database migrations completed successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.includes('migrate')) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
