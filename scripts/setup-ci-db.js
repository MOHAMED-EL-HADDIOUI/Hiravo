const pg = require('pg');
const fs = require('node:fs');
const path = require('node:path');

async function setup() {
  const connectionString =
    process.env.DATABASE_MIGRATION_URL ||
    'postgres://hiravo_owner:CHANGE-ME-owner-password@localhost:5432/hiravo';

  console.log('Connecting to PostgreSQL to initialize roles & extensions...');
  const client = new pg.Client({ connectionString });
  await client.connect();

  const initSqlPath = path.resolve(__dirname, '../infra/postgres/init/01-init-roles-and-extensions.sql');
  const initSql = fs.readFileSync(initSqlPath, 'utf8');

  console.log('Executing 01-init-roles-and-extensions.sql...');
  await client.query(initSql);
  console.log('✅ Roles and extensions initialized successfully.');

  await client.end();
}

setup().catch((err) => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
