-- ============================================================
-- SatyaDigi Grow — Phase 2: Magic-Link Auth & Shareable Reports
-- ============================================================

CREATE TABLE IF NOT EXISTS grow_auth_tokens (
  token_hash  TEXT        PRIMARY KEY,
  email       TEXT        NOT NULL,
  scan_id     TEXT,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grow_auth_tokens_email ON grow_auth_tokens(LOWER(email));

CREATE TABLE IF NOT EXISTS grow_reports (
  share_id    TEXT        PRIMARY KEY,
  scan_id     TEXT        NOT NULL REFERENCES grow_scans(id) ON DELETE CASCADE,
  owner_email TEXT        NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grow_reports_scan ON grow_reports(scan_id);
