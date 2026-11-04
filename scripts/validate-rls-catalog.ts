import { Client } from 'pg';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env' });

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_MIGRATION_URL || 'postgres://hiravo_owner:CHANGE-ME-owner-password@localhost:5432/hiravo'
  });
  await client.connect();

  console.log('--- 1. POSTGRESQL ROLES AUDIT ---');
  const rolesRes = await client.query(`
    SELECT rolname, rolsuper, rolbypassrls, rolcanlogin 
    FROM pg_roles 
    WHERE rolname IN ('hiravo', 'hiravo_owner', 'postgres')
    ORDER BY rolname;
  `);
  console.table(rolesRes.rows);

  console.log('--- 2. ENUMERATE ALL TENANT-OWNED TABLES & RLS STATUS ---');
  const rlsRes = await client.query(`
    SELECT 
      c.relname AS table_name,
      c.relrowsecurity AS rls_enabled,
      c.relforcerowsecurity AS rls_forced,
      EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = c.relname AND column_name = 'tenant_id'
      ) AS has_tenant_id_column
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' 
      AND c.relkind = 'r'
      AND c.relname NOT LIKE 'pg_%'
    ORDER BY c.relname;
  `);
  console.table(rlsRes.rows);

  console.log('--- 3. VERIFY POLICIES ON PUBLIC SCHEMA ---');
  const policiesRes = await client.query(`
    SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check 
    FROM pg_policies 
    WHERE schemaname = 'public'
    ORDER BY tablename;
  `);
  console.log(`Total active RLS policies: ${policiesRes.rows.length}`);
  policiesRes.rows.forEach(p => {
    console.log(`- [${p.tablename}] ${p.policyname} (cmd: ${p.cmd}, roles: ${p.roles})`);
  });

  await client.end();

  console.log('\n--- 4. DIRECT CROSS-TENANT ATTACK SIMULATION AS RUNTIME ROLE "hiravo" ---');
  const appClient = new Client({
    connectionString: process.env.DATABASE_URL || 'postgres://hiravo:CHANGE-ME-app-password@localhost:5432/hiravo'
  });
  await appClient.connect();

  // Test tenant A and tenant B
  const tenantA = 'c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31';
  const tenantB = 'd4f4e18a-9a99-4785-8e7c-b6a95f9c6d32';

  // Check 4a: Without setting app.current_tenant_id, SELECT must return 0 rows
  await appClient.query('BEGIN');
  const unauthRes = await appClient.query('SELECT count(*) FROM jobs');
  console.log(`4a. Anonymous/Unset tenant SELECT jobs count: ${unauthRes.rows[0].count} (Expected: 0)`);
  await appClient.query('ROLLBACK');

  // Check 4b: Setting Tenant A context, SELECT returns Tenant A rows only
  await appClient.query('BEGIN');
  await appClient.query(`SET LOCAL app.current_tenant_id = '${tenantA}'`);
  const tenantARes = await appClient.query('SELECT count(*) FROM jobs');
  console.log(`4b. Tenant A context SELECT jobs count: ${tenantARes.rows[0].count}`);

  // Check 4c: Cross-tenant SELECT attack (trying to read Tenant B records while scoped to Tenant A)
  const crossSelectRes = await appClient.query(`SELECT count(*) FROM jobs WHERE tenant_id = '${tenantB}'`);
  console.log(`4c. Tenant A reading Tenant B jobs count: ${crossSelectRes.rows[0].count} (Expected: 0)`);

  // Check 4d: Cross-tenant INSERT attack (Tenant A trying to insert record with tenant_id = Tenant B)
  let insertBlocked = false;
  try {
    await appClient.query('BEGIN');
    await appClient.query(`SET LOCAL app.current_tenant_id = '${tenantA}'`);
    await appClient.query(`
      INSERT INTO jobs (id, tenant_id, title, slug) 
      VALUES (gen_random_uuid(), '${tenantB}', 'Malicious Job', 'malicious-job-${Date.now()}')
    `);
    await appClient.query('COMMIT');
  } catch (err: any) {
    insertBlocked = true;
    console.log(`4d. Tenant A inserting as Tenant B: BLOCKED BY POSTGRESQL RLS (${err.message})`);
    await appClient.query('ROLLBACK');
  }
  if (!insertBlocked) {
    console.error('CRITICAL VULNERABILITY: Cross-tenant INSERT succeeded!');
  }

  // Check 4e: Cross-tenant UPDATE attack (Tenant A trying to update Tenant B job)
  await appClient.query('BEGIN');
  await appClient.query(`SET LOCAL app.current_tenant_id = '${tenantA}'`);
  const updateRes = await appClient.query(`
    UPDATE jobs SET title = 'Hacked' WHERE tenant_id = '${tenantB}'
  `);
  console.log(`4e. Tenant A updating Tenant B jobs affected rows: ${updateRes.rowCount} (Expected: 0)`);
  await appClient.query('ROLLBACK');

  // Check 4f: Cross-tenant DELETE attack (Tenant A trying to delete Tenant B job)
  await appClient.query('BEGIN');
  await appClient.query(`SET LOCAL app.current_tenant_id = '${tenantA}'`);
  const deleteRes = await appClient.query(`
    DELETE FROM jobs WHERE tenant_id = '${tenantB}'
  `);
  console.log(`4f. Tenant A deleting Tenant B jobs affected rows: ${deleteRes.rowCount} (Expected: 0)`);
  await appClient.query('ROLLBACK');

  await appClient.end();
  console.log('✅ ALL POSTGRESQL RLS PROGRAMMATIC CHECKS COMPLETED.');
}

main().catch(err => {
  console.error('Error during RLS validation:', err);
  process.exit(1);
});
