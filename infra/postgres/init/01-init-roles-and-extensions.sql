-- =============================================================================
-- Hiravo ATS: Database Initialization
-- Runs as superuser during first container start
-- =============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "vector";

-- 2. Create Application Runtime Role (NOBYPASSRLS, NOSUPERUSER)
-- This role is used by apps/api and apps/worker. It CANNOT bypass RLS.
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'hiravo') THEN
        CREATE ROLE hiravo WITH
            LOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOBYPASSRLS
            PASSWORD 'CHANGE-ME-app-password';
    ELSE
        ALTER ROLE hiravo WITH
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOBYPASSRLS
            PASSWORD 'CHANGE-ME-app-password';
    END IF;
END
$$;

-- 3. Grants for Application Runtime Role
DO $$
BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO hiravo', current_database());
END
$$;
GRANT USAGE, CREATE ON SCHEMA public TO hiravo;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hiravo;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO hiravo;

-- Ensure schema owner (hiravo_owner) has BYPASSRLS for migrations
ALTER ROLE hiravo_owner WITH BYPASSRLS;
