import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
dotenv.config({ path: '../../.env' });

export default defineConfig({
  schema: './src/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_MIGRATION_URL || 'postgres://hiravo_owner:CHANGE-ME-owner-password@localhost:5432/hiravo',
  },
  verbose: true,
  strict: true,
});
