-- psql only. Fresh empty branch, with a database-creating migration owner.
-- No passwords in source. Set role passwords privately before use.
\set ON_ERROR_STOP on
CREATE ROLE sd_commercial_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE sd_restricted_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE sd_commercial;
CREATE DATABASE sd_restricted;
REVOKE ALL ON DATABASE sd_commercial, sd_restricted FROM PUBLIC;
GRANT CONNECT ON DATABASE sd_commercial TO sd_commercial_app;
GRANT CONNECT ON DATABASE sd_restricted TO sd_restricted_app;

\connect sd_commercial
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
\ir grow-scanner-schema.sql
\ir grow-phase2-schema.sql
\ir grow-phase3-schema.sql
\ir grow-users-schema.sql
\ir grow-health.sql
\ir consultancy.sql
\ir workspace.sql
\ir reminders.sql
\ir prospects.sql
GRANT USAGE ON SCHEMA public TO sd_commercial_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sd_commercial_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sd_commercial_app;

\connect sd_restricted
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
\ir supabase-forensics-schema.sql
\ir supabase-dsa-schema.sql
\ir dsa-client-portal.sql
GRANT USAGE ON SCHEMA public TO sd_restricted_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sd_restricted_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sd_restricted_app;
