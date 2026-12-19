-- Run after the existing Grow scanner, phase 2 and phase 3 migrations.
ALTER TABLE grow_scans ALTER COLUMN seo_score DROP NOT NULL, ALTER COLUMN email_score DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS grow_reference ON grow_scans ((summary_json->>'reference'));
CREATE TABLE IF NOT EXISTS grow_monitor (
  owner_email text NOT NULL, domain text NOT NULL, challenge text NOT NULL,
  verified_at timestamptz, approved_at timestamptz, next_run timestamptz,
  last_run timestamptz, notice text,
  PRIMARY KEY (owner_email,domain)
);
CREATE INDEX IF NOT EXISTS grow_next_run ON grow_monitor(next_run) WHERE approved_at IS NOT NULL;
ALTER TABLE grow_scans ADD COLUMN IF NOT EXISTS client_plan text;
