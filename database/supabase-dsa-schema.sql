-- ============================================================
-- SatyaDigi — Digital Security Audit (DSA) & Client Portal Schema
-- Compatible with Supabase PostgreSQL / standard PostgreSQL 15+
-- Derived and verified against:
--   - netlify/functions/dsa-portal.js
--   - netlify/functions/client-auth.js
--   - netlify/functions/client-portal.js
--   - netlify/functions/_portal-schema.js
--   - admin/dsa.html & client.html
-- ============================================================

-- ── 1. DSA CLIENTS ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dsa_clients (
  id                BIGSERIAL PRIMARY KEY,
  name              TEXT        NOT NULL,
  email             TEXT        NOT NULL,
  phone             TEXT,
  org               TEXT,
  designation       TEXT,
  client_type       TEXT        NOT NULL DEFAULT 'SME',
  city              TEXT,
  source            TEXT,
  notes             TEXT,
  dpdpa_consent     BOOLEAN     NOT NULL DEFAULT false,
  total_audits      INTEGER     NOT NULL DEFAULT 0,
  total_billed_inr  NUMERIC(12,2) NOT NULL DEFAULT 0,
  on_retainer       BOOLEAN     NOT NULL DEFAULT false,
  retainer_fee_qtr  NUMERIC(12,2),
  retainer_started  TIMESTAMPTZ,
  retainer_next_due DATE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dsa_clients_email ON dsa_clients(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_dsa_clients_retainer ON dsa_clients(on_retainer);

-- ── 2. DSA AUDITS ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dsa_audits (
  id                     BIGSERIAL PRIMARY KEY,
  client_id              BIGINT      NOT NULL REFERENCES dsa_clients(id) ON DELETE CASCADE,
  audit_ref              TEXT        NOT NULL UNIQUE,
  package                TEXT        NOT NULL DEFAULT 'Business',
  status                 TEXT        NOT NULL DEFAULT 'Scheduled',
    -- Scheduled | In Progress | Report Sent | Closed
  overall_risk           TEXT,
    -- Critical | High | Medium | Low
  fee_agreed_inr         NUMERIC(12,2),
  platforms_in_scope     TEXT[]      NOT NULL DEFAULT '{}',
  accounts_count         INTEGER,
  scope_notes            TEXT,
  scope_agreed           BOOLEAN     NOT NULL DEFAULT false,
  access_method          TEXT,
  scheduled_date         DATE,
  audit_date             TIMESTAMPTZ,
  findings_count         INTEGER     NOT NULL DEFAULT 0,
  critical_count         INTEGER     NOT NULL DEFAULT 0,
  high_count             INTEGER     NOT NULL DEFAULT 0,
  medium_count           INTEGER     NOT NULL DEFAULT 0,
  low_count              INTEGER     NOT NULL DEFAULT 0,
  dpdpa_check_done       BOOLEAN     NOT NULL DEFAULT false,
  dpdpa_notes            TEXT,
  report_file_ref        TEXT,
  report_delivered       BOOLEAN     NOT NULL DEFAULT false,
  report_sent_date       TIMESTAMPTZ,
  retainer_offered       BOOLEAN     NOT NULL DEFAULT false,
  retainer_accepted      BOOLEAN,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dsa_audits_client_id ON dsa_audits(client_id);
CREATE INDEX IF NOT EXISTS idx_dsa_audits_status ON dsa_audits(status);

-- Auto-generate audit_ref (e.g. SD-DSA-2026-0001) when empty/NULL
CREATE OR REPLACE FUNCTION generate_dsa_audit_ref()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  yr TEXT := EXTRACT(YEAR FROM NOW())::TEXT;
  seq_num INTEGER;
BEGIN
  IF NEW.audit_ref IS NULL OR TRIM(NEW.audit_ref) = '' THEN
    SELECT COALESCE(MAX(id), 0) + 1 INTO seq_num FROM dsa_audits;
    NEW.audit_ref := 'SD-DSA-' || yr || '-' || LPAD(seq_num::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dsa_audit_ref ON dsa_audits;
CREATE TRIGGER trg_dsa_audit_ref
  BEFORE INSERT ON dsa_audits
  FOR EACH ROW
  EXECUTE FUNCTION generate_dsa_audit_ref();

-- ── 3. DSA FINDINGS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dsa_findings (
  id                       BIGSERIAL PRIMARY KEY,
  audit_id                 BIGINT      NOT NULL REFERENCES dsa_audits(id) ON DELETE CASCADE,
  platform                 TEXT        NOT NULL,
  category                 TEXT        NOT NULL,
  severity                 TEXT        NOT NULL,
    -- Critical | High | Medium | Low
  finding                  TEXT        NOT NULL,
  evidence                 TEXT,
  recommendation           TEXT,
  remediated_during_audit  BOOLEAN     NOT NULL DEFAULT false,
  remediated               BOOLEAN     NOT NULL DEFAULT false,
  remediated_at            TIMESTAMPTZ,
  remediation_notes        TEXT,
  hibp_checked             BOOLEAN     NOT NULL DEFAULT false,
  hibp_breached            BOOLEAN     NOT NULL DEFAULT false,
  hibp_breach_count        INTEGER     NOT NULL DEFAULT 0,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dsa_findings_audit_id ON dsa_findings(audit_id);
CREATE INDEX IF NOT EXISTS idx_dsa_findings_severity ON dsa_findings(severity);

-- ── 4. DSA INVOICES ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dsa_invoices (
  id              BIGSERIAL PRIMARY KEY,
  audit_id        BIGINT        NOT NULL REFERENCES dsa_audits(id) ON DELETE CASCADE,
  client_id       BIGINT        NOT NULL REFERENCES dsa_clients(id) ON DELETE CASCADE,
  invoice_ref     TEXT          NOT NULL UNIQUE,
  invoice_date    DATE          NOT NULL DEFAULT CURRENT_DATE,
  base_amount_inr NUMERIC(12,2) NOT NULL,
  cgst_inr        NUMERIC(12,2),
  sgst_inr        NUMERIC(12,2),
  igst_inr        NUMERIC(12,2),
  total_inr       NUMERIC(12,2) NOT NULL,
  supply_type     TEXT          NOT NULL DEFAULT 'intra-state',
  client_gstin    TEXT,
  payment_status  TEXT          NOT NULL DEFAULT 'Unpaid',
  payment_date    DATE,
  payment_method  TEXT,
  line_item_desc  TEXT          NOT NULL DEFAULT 'Digital Security Audit Services',
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dsa_invoices_client_id ON dsa_invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_dsa_invoices_status ON dsa_invoices(payment_status);

-- ── 5. DSA RETAINERS ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dsa_retainers (
  id                 BIGSERIAL PRIMARY KEY,
  client_id          BIGINT        NOT NULL REFERENCES dsa_clients(id) ON DELETE CASCADE,
  initial_audit_id   BIGINT        REFERENCES dsa_audits(id) ON DELETE SET NULL,
  fee_quarterly_inr  NUMERIC(12,2) NOT NULL,
  active             BOOLEAN       NOT NULL DEFAULT true,
  last_review_date   TIMESTAMPTZ,
  next_review_due    DATE          NOT NULL,
  reviews_completed  INTEGER       NOT NULL DEFAULT 0,
  cancelled_date     TIMESTAMPTZ,
  cancel_reason      TEXT,
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dsa_retainers_active ON dsa_retainers(active, next_review_due);

-- ── 6. DSA ACTIVITY LOG ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS dsa_activity_log (
  id           BIGSERIAL PRIMARY KEY,
  entity_type  TEXT        NOT NULL,
  entity_id    BIGINT,
  action       TEXT        NOT NULL,
  old_value    TEXT,
  new_value    TEXT,
  description  TEXT        NOT NULL,
  ip_address   TEXT,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dsa_activity_performed_at ON dsa_activity_log(performed_at DESC);

-- ── 7. DSA CLIENT PORTAL USERS ──────────────────────────────
CREATE TABLE IF NOT EXISTS dsa_portal_users (
  id                 BIGSERIAL PRIMARY KEY,
  client_id          BIGINT      NOT NULL REFERENCES dsa_clients(id) ON DELETE CASCADE,
  full_name          TEXT        NOT NULL,
  email              TEXT        NOT NULL UNIQUE,
  role               TEXT        NOT NULL DEFAULT 'viewer',
  status             TEXT        NOT NULL DEFAULT 'invited',
  password_hash      TEXT,
  invite_token_hash  TEXT,
  invite_expires_at  TIMESTAMPTZ,
  last_login_at      TIMESTAMPTZ,
  last_login_ip      TEXT,
  token_version      INTEGER     NOT NULL DEFAULT 1,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT dsa_portal_users_role_check CHECK (role IN ('owner', 'admin', 'viewer')),
  CONSTRAINT dsa_portal_users_status_check CHECK (status IN ('invited', 'active', 'disabled'))
);

CREATE INDEX IF NOT EXISTS idx_dsa_portal_users_client_id ON dsa_portal_users(client_id);
CREATE INDEX IF NOT EXISTS idx_dsa_portal_users_email ON dsa_portal_users(email);
CREATE INDEX IF NOT EXISTS idx_dsa_portal_users_status ON dsa_portal_users(status);

-- ── 8. AUTO-UPDATE TIMESTAMPS ───────────────────────────────
CREATE OR REPLACE FUNCTION dsa_update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dsa_clients_upd ON dsa_clients;
CREATE TRIGGER trg_dsa_clients_upd BEFORE UPDATE ON dsa_clients FOR EACH ROW EXECUTE FUNCTION dsa_update_updated_at();

DROP TRIGGER IF EXISTS trg_dsa_audits_upd ON dsa_audits;
CREATE TRIGGER trg_dsa_audits_upd BEFORE UPDATE ON dsa_audits FOR EACH ROW EXECUTE FUNCTION dsa_update_updated_at();

DROP TRIGGER IF EXISTS trg_dsa_findings_upd ON dsa_findings;
CREATE TRIGGER trg_dsa_findings_upd BEFORE UPDATE ON dsa_findings FOR EACH ROW EXECUTE FUNCTION dsa_update_updated_at();

DROP TRIGGER IF EXISTS trg_dsa_invoices_upd ON dsa_invoices;
CREATE TRIGGER trg_dsa_invoices_upd BEFORE UPDATE ON dsa_invoices FOR EACH ROW EXECUTE FUNCTION dsa_update_updated_at();

DROP TRIGGER IF EXISTS trg_dsa_retainers_upd ON dsa_retainers;
CREATE TRIGGER trg_dsa_retainers_upd BEFORE UPDATE ON dsa_retainers FOR EACH ROW EXECUTE FUNCTION dsa_update_updated_at();

DROP TRIGGER IF EXISTS trg_dsa_portal_users_upd ON dsa_portal_users;
CREATE TRIGGER trg_dsa_portal_users_upd BEFORE UPDATE ON dsa_portal_users FOR EACH ROW EXECUTE FUNCTION dsa_update_updated_at();

-- ── 9. VIEWS FOR ADMIN & DASHBOARD ──────────────────────────
CREATE OR REPLACE VIEW v_dsa_dashboard AS
SELECT
  (SELECT COUNT(*) FROM dsa_audits WHERE status IN ('Scheduled', 'In Progress')) AS active_audits,
  (SELECT COUNT(*) FROM dsa_audits WHERE status = 'Scheduled') AS new_enquiries,
  (SELECT COUNT(*) FROM dsa_retainers WHERE active = true) AS active_retainers,
  (SELECT COALESCE(SUM(total_inr), 0)
     FROM dsa_invoices
     WHERE payment_status = 'Paid'
       AND EXTRACT(YEAR FROM COALESCE(payment_date, invoice_date)) = EXTRACT(YEAR FROM CURRENT_DATE)
  ) AS revenue_ytd_inr;

CREATE OR REPLACE VIEW v_dsa_active_audits AS
SELECT
  a.*,
  c.name AS client_name,
  c.org,
  c.email
FROM dsa_audits a
JOIN dsa_clients c ON c.id = a.client_id
WHERE a.status IN ('Scheduled', 'In Progress', 'Report Sent')
ORDER BY a.scheduled_date ASC NULLS LAST, a.created_at DESC;

CREATE OR REPLACE VIEW v_dsa_retainers_due AS
SELECT
  r.id,
  r.client_id,
  c.name AS client_name,
  c.org,
  c.email,
  r.fee_quarterly_inr,
  r.next_review_due,
  (r.next_review_due - CURRENT_DATE)::INTEGER AS days_until_due,
  r.last_review_date,
  r.reviews_completed AS review_count,
  r.reviews_completed
FROM dsa_retainers r
JOIN dsa_clients c ON c.id = r.client_id
WHERE r.active = true
ORDER BY r.next_review_due ASC;
