-- ============================================================
-- SatyaDigi Grow — Free Scanner MVP Schema (Phase 1)
-- Separate from public queries and dsa_* forensic/audit tables.
-- ============================================================

CREATE TABLE IF NOT EXISTS grow_scans (
  id              TEXT        PRIMARY KEY,
  domain          TEXT        NOT NULL,
  business_email  TEXT,
  business_type   TEXT,
  location        TEXT,
  seo_score       INTEGER     NOT NULL,
  email_score     INTEGER     NOT NULL,
  readiness_label TEXT        NOT NULL,
  findings_json   JSONB       NOT NULL DEFAULT '[]'::jsonb,
  checks_json     JSONB       NOT NULL DEFAULT '[]'::jsonb,
  summary_json    JSONB       NOT NULL DEFAULT '{}'::jsonb,
  ip_hash         TEXT,
  unlocked_by     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grow_scans_domain ON grow_scans(domain, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_grow_scans_created_at ON grow_scans(created_at DESC);

CREATE TABLE IF NOT EXISTS grow_rate_limits (
  key_hash     TEXT        PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  hit_count    INTEGER     NOT NULL DEFAULT 1
);
