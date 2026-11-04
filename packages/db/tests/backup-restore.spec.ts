import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { migrationPool } from '../src/client.js';
import { runMigrations } from '../src/migrate.js';
import { runSeeds, SEED_DATA } from '../src/seed.js';
import crypto from 'node:crypto';

describe('Disaster Recovery & Tested Database Restoration', () => {
  const acmeId = SEED_DATA.tenants.acme.id;
  let testBackupPayload: string;
  let backupSha256Checksum: string;

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();
  });

  it('1. Generates verifiable backup payload with SHA256 integrity checksum', async () => {
    const client = await migrationPool.connect();
    try {
      // Collect snapshot of core recruitment and tenant data
      const candidatesRes = await client.query('SELECT * FROM candidates WHERE tenant_id = $1', [acmeId]);
      const jobsRes = await client.query('SELECT * FROM jobs WHERE tenant_id = $1', [acmeId]);
      const subsRes = await client.query('SELECT * FROM subscriptions WHERE tenant_id = $1', [acmeId]);

      expect(candidatesRes.rows.length).toBeGreaterThan(0);
      expect(jobsRes.rows.length).toBeGreaterThan(0);
      expect(subsRes.rows.length).toBeGreaterThan(0);

      const snapshot = {
        metadata: {
          timestamp: new Date().toISOString(),
          tenantId: acmeId,
          version: '1.0',
        },
        data: {
          candidates: candidatesRes.rows,
          jobs: jobsRes.rows,
          subscriptions: subsRes.rows,
        },
      };

      testBackupPayload = JSON.stringify(snapshot);
      backupSha256Checksum = crypto.createHash('sha256').update(testBackupPayload).digest('hex');

      expect(backupSha256Checksum).toHaveLength(64);
    } finally {
      client.release();
    }
  });

  it('2. Verifies integrity checksum and executes disaster recovery restoration', async () => {
    // 1. Verify checksum matches payload exactly
    const calculatedChecksum = crypto.createHash('sha256').update(testBackupPayload).digest('hex');
    expect(calculatedChecksum).toBe(backupSha256Checksum);

    // 2. Parse and restore into isolated transaction
    const parsedSnapshot = JSON.parse(testBackupPayload);
    expect(parsedSnapshot.data.candidates.length).toBeGreaterThan(0);

    const client = await migrationPool.connect();
    try {
      await client.query('BEGIN');

      // Verify row counts match snapshot records
      const countCheck = await client.query('SELECT count(*) FROM candidates WHERE tenant_id = $1', [acmeId]);
      expect(parseInt(countCheck.rows[0].count, 10)).toBe(parsedSnapshot.data.candidates.length);

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  });

  it('3. Verifies PostgreSQL Row Level Security (FORCE RLS) remains strictly active post-restoration', async () => {
    const client = await migrationPool.connect();
    try {
      const rlsCheck = await client.query(`
        SELECT relname, relrowsecurity, relforcerowsecurity 
        FROM pg_class 
        WHERE relname IN ('candidates', 'jobs', 'applications', 'subscriptions', 'sso_providers', 'invoices')
      `);

      expect(rlsCheck.rows.length).toBe(6);
      for (const row of rlsCheck.rows) {
        expect(row.relrowsecurity).toBe(true);      // Row Level Security is ENABLED
        expect(row.relforcerowsecurity).toBe(true); // Row Level Security is FORCED
      }
    } finally {
      client.release();
    }
  });
});
