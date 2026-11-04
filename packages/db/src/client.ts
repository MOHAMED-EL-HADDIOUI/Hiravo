import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { sql } from 'drizzle-orm';
import * as schema from './schema/index.js';
import * as dotenv from 'dotenv';
import * as fs from 'node:fs';

const envPaths = ['.env', '../../.env', '../.env'];
for (const p of envPaths) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
    break;
  }
}

const { Pool } = pg;

export const appPool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://hiravo:CHANGE-ME-app-password@localhost:5432/hiravo',
  max: parseInt(process.env.DATABASE_POOL_SIZE || '20', 10),
  idleTimeoutMillis: 30000,
});

export const migrationPool = new Pool({
  connectionString: process.env.DATABASE_MIGRATION_URL || 'postgres://hiravo_owner:CHANGE-ME-owner-password@localhost:5432/hiravo',
  max: 5,
});

// Runtime database instance (connected as runtime application role 'hiravo')
export const db = drizzle(appPool, { schema });

// Migration database instance (connected as schema owner 'hiravo_owner')
export const migrationDb = drizzle(migrationPool, { schema });

export type DatabaseInstance = typeof db;
export type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface TenantContextOptions {
  isSuperAdmin?: boolean;
}

/**
 * Executes a callback within a strict transaction-scoped tenant context.
 * Utilizes `SET LOCAL` to guarantee that app.tenant_id is discarded on COMMIT or ROLLBACK.
 */
export async function withTenantContext<T>(
  tenantId: string | null | undefined,
  work: (tx: DatabaseTransaction) => Promise<T>,
  options: TenantContextOptions = {}
): Promise<T> {
  const isSuper = options.isSuperAdmin === true;

  if (!tenantId && !isSuper) {
    throw new Error('Tenant context missing: tenantId is required for tenant-scoped operations');
  }

  return await db.transaction(async (tx) => {
    // Parameter 3 ('true') marks the setting as LOCAL to this transaction block only.
    // It is immediately wiped upon COMMIT or ROLLBACK, preventing pool contamination.
    await tx.execute(
      sql`SELECT set_config('app.tenant_id', ${tenantId || ''}, true),
                 set_config('app.is_super_admin', ${isSuper ? 'true' : 'false'}, true)`
    );

    return await work(tx);
  });
}
