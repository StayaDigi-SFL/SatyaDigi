-- Consent history and deletion requests (brief 30). Commercial database only.
CREATE TABLE IF NOT EXISTS sd_consents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL, purpose text NOT NULL, granted boolean NOT NULL,
  wording text NOT NULL, version text NOT NULL, source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sd_consents_email ON sd_consents(email, created_at);
CREATE TABLE IF NOT EXISTS sd_deletion_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL, cancelled_at timestamptz, completed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS sd_deletion_open ON sd_deletion_requests(email)
  WHERE cancelled_at IS NULL AND completed_at IS NULL;
