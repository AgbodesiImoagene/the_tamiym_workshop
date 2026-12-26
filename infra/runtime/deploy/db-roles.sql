-- TTW-401 — least-privilege roles for the self-hosted PostgreSQL (idempotent).
-- tamiym_migrator owns the schema and runs `prisma migrate deploy` (migrate.env).
-- tamiym_app is what api/worker/scheduler use (secrets.env DATABASE_URL): data
-- read/write only, no DDL. Passwords come from /etc/tamiym/postgres.env inside
-- the container, passed in as psql variables by deploy.sh.
\set ON_ERROR_STOP on

SELECT 'CREATE ROLE tamiym_migrator LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tamiym_migrator') \gexec
SELECT 'CREATE ROLE tamiym_app LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tamiym_app') \gexec

ALTER ROLE tamiym_migrator WITH LOGIN PASSWORD :'mig_pw';
ALTER ROLE tamiym_app WITH LOGIN PASSWORD :'app_pw' CONNECTION LIMIT 40;

ALTER DATABASE tamiym OWNER TO tamiym_migrator;
ALTER SCHEMA public OWNER TO tamiym_migrator;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

GRANT CONNECT ON DATABASE tamiym TO tamiym_app;
GRANT USAGE ON SCHEMA public TO tamiym_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO tamiym_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO tamiym_app;
ALTER DEFAULT PRIVILEGES FOR ROLE tamiym_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tamiym_app;
ALTER DEFAULT PRIVILEGES FOR ROLE tamiym_migrator IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO tamiym_app;
