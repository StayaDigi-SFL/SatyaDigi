-- ============================================================
-- SatyaDigi — Full Database Schema
-- Neon Postgres (Serverless)
-- Run this once in your Neon SQL editor to set up all tables
-- ============================================================


-- ── EXTENSIONS ──────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";  -- for gen_random_uuid()


-- ── 1. TEAM ─────────────────────────────────────────────────
-- SatyaDigi staff members who handle cases
CREATE TABLE IF NOT EXISTS team (
  id            SERIAL PRIMARY KEY,
  name          TEXT        NOT NULL,
  email         TEXT        NOT NULL UNIQUE,
  role          TEXT        NOT NULL DEFAULT 'analyst',
    -- roles: founder | analyst | investigator | admin
  active        BOOLEAN     NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed: founder record
INSERT INTO team (name, email, role) VALUES ('Prince', 'prince@satyadigi.com', 'founder')
  ON CONFLICT (email) DO NOTHING;


-- ── 2. CLIENTS ──────────────────────────────────────────────
-- Every person or organisation that contacts SatyaDigi
CREATE TABLE IF NOT EXISTS clients (
  id            SERIAL PRIMARY KEY,
  name          TEXT        NOT NULL,
  email         TEXT        NOT NULL,
  phone         TEXT,
  org           TEXT,                         -- organisation / firm name
  client_type   TEXT        NOT NULL,
    -- Individual | Law Firm / Advocate | SME / Startup | Corporate / Enterprise
  city          TEXT,                         -- client's city
  state         TEXT,                         -- client's state
  country       TEXT        NOT NULL DEFAULT 'India',
  source        TEXT,                         -- how they found SatyaDigi
    -- LinkedIn | Google | Referral | Website | Walk-in | Other
  referral_name TEXT,                         -- if referred, by whom
  is_repeat     BOOLEAN     NOT NULL DEFAULT false,
  total_cases   INTEGER     NOT NULL DEFAULT 0,
  gdpr_consent  BOOLEAN     NOT NULL DEFAULT true,  -- DPDPA 2023 consent
  notes         TEXT,                         -- internal notes on client
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clients_email ON clients(email);
CREATE INDEX IF NOT EXISTS idx_clients_type  ON clients(client_type);


-- ── 3. QUERIES ──────────────────────────────────────────────
-- Every inbound enquiry (website form, email, referral, walk-in)
CREATE TABLE IF NOT EXISTS queries (
  id              SERIAL PRIMARY KEY,
  client_id       INTEGER     REFERENCES clients(id) ON DELETE SET NULL,
  
  -- Contact details (duplicated here for walk-ins / pre-client-creation)
  contact_name    TEXT        NOT NULL,
  contact_email   TEXT        NOT NULL,
  contact_phone   TEXT,
  contact_org     TEXT,

  -- Case details
  service         TEXT        NOT NULL,
    -- Mobile Forensics | UPI & Financial Fraud | Corporate IP Theft |
    -- Email & Social Media | Computer Forensics | Data Recovery |
    -- Drone & IoT Forensics | Vehicle Forensics | AI & Deepfake Detection |
    -- Expert Witness | Section 65B Affidavit | Not Sure
  client_type     TEXT        NOT NULL,
  urgency         TEXT,
    -- Standard (5-10 days) | Priority (2-4 days) | Emergency (within 48 hours)
  description     TEXT        NOT NULL,
  
  -- Workflow
  status          TEXT        NOT NULL DEFAULT 'new',
    -- new | contacted | qualified | converted | rejected | spam
  assigned_to     INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  priority        TEXT        NOT NULL DEFAULT 'normal',
    -- low | normal | high | critical
  
  -- Lead tracking
  source          TEXT,                       -- website | email | referral | linkedin | walk-in
  estimated_value NUMERIC(12,2),              -- estimated case fee in INR
  follow_up_date  DATE,                       -- next follow-up date
  
  -- Internal
  internal_notes  TEXT,                       -- notes visible only in admin
  rejection_reason TEXT,                      -- if status = rejected
  
  -- Timestamps
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  contacted_at    TIMESTAMPTZ,                -- when first response was sent
  converted_at    TIMESTAMPTZ                 -- when query became a case
);

CREATE INDEX IF NOT EXISTS idx_queries_status     ON queries(status);
CREATE INDEX IF NOT EXISTS idx_queries_service    ON queries(service);
CREATE INDEX IF NOT EXISTS idx_queries_created    ON queries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_queries_client     ON queries(client_id);
CREATE INDEX IF NOT EXISTS idx_queries_assigned   ON queries(assigned_to);
CREATE INDEX IF NOT EXISTS idx_queries_followup   ON queries(follow_up_date);


-- ── 4. CASES ────────────────────────────────────────────────
-- Active and closed investigation cases
CREATE TABLE IF NOT EXISTS cases (
  id              SERIAL PRIMARY KEY,
  query_id        INTEGER     REFERENCES queries(id) ON DELETE SET NULL,
  client_id       INTEGER     NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  assigned_to     INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  
  -- Identification
  case_ref        TEXT        NOT NULL UNIQUE,
    -- Format: SD-YYYY-NNNN e.g. SD-2025-0001
  case_title      TEXT        NOT NULL,       -- brief internal title
  
  -- Service & scope
  service         TEXT        NOT NULL,
  scope_notes     TEXT,                       -- what is / isn't included
  devices_count   INTEGER     DEFAULT 0,      -- number of devices / accounts
  
  -- Status
  status          TEXT        NOT NULL DEFAULT 'intake',
    -- intake | evidence_collection | analysis | report_drafting |
    -- review | delivered | closed | on_hold
  priority        TEXT        NOT NULL DEFAULT 'normal',
  
  -- Financials (INR)
  fee_quoted      NUMERIC(12,2),
  fee_agreed      NUMERIC(12,2),
  fee_paid        NUMERIC(12,2) DEFAULT 0,
  payment_status  TEXT        NOT NULL DEFAULT 'unpaid',
    -- unpaid | partial | paid | overdue | waived
  invoice_number  TEXT,
  gst_applicable  BOOLEAN     NOT NULL DEFAULT true,
  gst_amount      NUMERIC(12,2),
  
  -- Dates
  start_date      DATE,
  deadline_date   DATE,
  delivered_date  DATE,
  close_date      DATE,
  
  -- Outcome
  outcome         TEXT,
    -- evidence_found | inconclusive | no_evidence | withdrawn | referred
  outcome_notes   TEXT,
  court_submitted BOOLEAN     NOT NULL DEFAULT false,
  sec65b_issued   BOOLEAN     NOT NULL DEFAULT false,  -- Section 65B affidavit issued
  
  -- Confidentiality
  nda_signed      BOOLEAN     NOT NULL DEFAULT false,
  nda_date        DATE,
  
  -- Internal
  internal_notes  TEXT,
  
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cases_status    ON cases(status);
CREATE INDEX IF NOT EXISTS idx_cases_client    ON cases(client_id);
CREATE INDEX IF NOT EXISTS idx_cases_assigned  ON cases(assigned_to);
CREATE INDEX IF NOT EXISTS idx_cases_ref       ON cases(case_ref);
CREATE INDEX IF NOT EXISTS idx_cases_deadline  ON cases(deadline_date);


-- ── 5. DOCUMENTS ────────────────────────────────────────────
-- All files associated with a case: evidence, reports, affidavits, invoices
CREATE TABLE IF NOT EXISTS documents (
  id              SERIAL PRIMARY KEY,
  case_id         INTEGER     NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  
  doc_type        TEXT        NOT NULL,
    -- evidence | forensic_report | section65b | invoice |
    -- nda | chain_of_custody | court_submission | correspondence | other
  file_name       TEXT        NOT NULL,
  file_size_kb    INTEGER,
  mime_type       TEXT,
  storage_url     TEXT,                       -- Netlify Blob / S3 / Cloudflare R2 URL
  storage_key     TEXT,                       -- internal storage key
  
  -- Integrity
  sha256_hash     TEXT,                       -- file hash for tamper detection
  is_verified     BOOLEAN     NOT NULL DEFAULT false,
  
  -- Access control
  is_client_visible BOOLEAN   NOT NULL DEFAULT false,  -- visible to client portal (future)
  is_court_ready  BOOLEAN     NOT NULL DEFAULT false,
  
  uploaded_by     INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  upload_notes    TEXT,
  
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_case     ON documents(case_id);
CREATE INDEX IF NOT EXISTS idx_documents_type     ON documents(doc_type);


-- ── 6. COMMUNICATIONS ───────────────────────────────────────
-- Full log of all client communications (email, call, WhatsApp, in-person)
CREATE TABLE IF NOT EXISTS communications (
  id              SERIAL PRIMARY KEY,
  query_id        INTEGER     REFERENCES queries(id) ON DELETE SET NULL,
  case_id         INTEGER     REFERENCES cases(id) ON DELETE SET NULL,
  client_id       INTEGER     REFERENCES clients(id) ON DELETE SET NULL,
  
  direction       TEXT        NOT NULL,
    -- inbound | outbound
  channel         TEXT        NOT NULL,
    -- email | phone | whatsapp | in_person | video_call | portal
  subject         TEXT,
  body            TEXT,
  
  sent_by         INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  is_automated    BOOLEAN     NOT NULL DEFAULT false,  -- system-generated emails
  attachment_urls TEXT[],                     -- array of attachment URLs
  
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comms_client   ON communications(client_id);
CREATE INDEX IF NOT EXISTS idx_comms_case     ON communications(case_id);
CREATE INDEX IF NOT EXISTS idx_comms_query    ON communications(query_id);
CREATE INDEX IF NOT EXISTS idx_comms_sent     ON communications(sent_at DESC);


-- ── 7. INVOICES ─────────────────────────────────────────────
-- Proper invoice records for GST compliance
CREATE TABLE IF NOT EXISTS invoices (
  id              SERIAL PRIMARY KEY,
  case_id         INTEGER     NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,
  client_id       INTEGER     NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  
  invoice_number  TEXT        NOT NULL UNIQUE,
    -- Format: SD-INV-YYYY-NNNN
  invoice_date    DATE        NOT NULL DEFAULT CURRENT_DATE,
  due_date        DATE,
  
  -- Amounts (INR)
  subtotal        NUMERIC(12,2) NOT NULL,
  gst_rate        NUMERIC(5,2)  NOT NULL DEFAULT 18.00,  -- 18% GST
  gst_amount      NUMERIC(12,2) NOT NULL,
  total_amount    NUMERIC(12,2) NOT NULL,
  amount_paid     NUMERIC(12,2) NOT NULL DEFAULT 0,
  
  -- GST details
  sac_code        TEXT        NOT NULL DEFAULT '998313',  -- IT/Tech consulting
  gstin_client    TEXT,                       -- client's GSTIN if applicable
  
  payment_status  TEXT        NOT NULL DEFAULT 'unpaid',
  payment_date    DATE,
  payment_method  TEXT,
    -- upi | neft | rtgs | cheque | cash | card
  payment_ref     TEXT,                       -- UTR / transaction ID
  
  notes           TEXT,
  created_by      INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_case    ON invoices(case_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client  ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status  ON invoices(payment_status);
CREATE INDEX IF NOT EXISTS idx_invoices_date    ON invoices(invoice_date DESC);


-- ── 8. ACTIVITY LOG ─────────────────────────────────────────
-- Audit trail of all changes — who did what and when
CREATE TABLE IF NOT EXISTS activity_log (
  id              SERIAL PRIMARY KEY,
  entity_type     TEXT        NOT NULL,
    -- query | case | client | document | invoice | communication
  entity_id       INTEGER     NOT NULL,
  action          TEXT        NOT NULL,
    -- created | updated | status_changed | assigned | note_added |
    -- document_uploaded | email_sent | invoice_raised | payment_received
  old_value       TEXT,                       -- previous value (for status changes)
  new_value       TEXT,                       -- new value
  description     TEXT,                       -- human-readable summary
  performed_by    INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  performed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address      TEXT,                       -- for security audit
  user_agent      TEXT
);

CREATE INDEX IF NOT EXISTS idx_activity_entity  ON activity_log(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_activity_time    ON activity_log(performed_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_user    ON activity_log(performed_by);


-- ── AUTO-UPDATE TIMESTAMPS ───────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_clients_updated
  BEFORE UPDATE ON clients FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE OR REPLACE TRIGGER trg_queries_updated
  BEFORE UPDATE ON queries FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE OR REPLACE TRIGGER trg_cases_updated
  BEFORE UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE OR REPLACE TRIGGER trg_invoices_updated
  BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ── CASE REFERENCE GENERATOR ────────────────────────────────
-- Auto-generates case refs like SD-2025-0001
CREATE SEQUENCE IF NOT EXISTS case_ref_seq START 1;

CREATE OR REPLACE FUNCTION generate_case_ref()
RETURNS TEXT AS $$
BEGIN
  RETURN 'SD-' || EXTRACT(YEAR FROM NOW())::TEXT || '-' ||
         LPAD(nextval('case_ref_seq')::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;


-- ── INVOICE NUMBER GENERATOR ─────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS invoice_ref_seq START 1;

CREATE OR REPLACE FUNCTION generate_invoice_number()
RETURNS TEXT AS $$
BEGIN
  RETURN 'SD-INV-' || EXTRACT(YEAR FROM NOW())::TEXT || '-' ||
         LPAD(nextval('invoice_ref_seq')::TEXT, 4, '0');
END;
$$ LANGUAGE plpgsql;


-- ── USEFUL VIEWS ────────────────────────────────────────────

-- Dashboard summary view
CREATE OR REPLACE VIEW dashboard_summary AS
SELECT
  (SELECT COUNT(*) FROM queries WHERE status = 'new')                    AS new_queries,
  (SELECT COUNT(*) FROM queries WHERE status = 'contacted')              AS contacted_queries,
  (SELECT COUNT(*) FROM cases   WHERE status NOT IN ('closed','on_hold'))AS active_cases,
  (SELECT COUNT(*) FROM cases   WHERE status = 'closed')                 AS closed_cases,
  (SELECT COALESCE(SUM(fee_paid),0) FROM cases)                          AS total_revenue_inr,
  (SELECT COUNT(*) FROM invoices WHERE payment_status = 'overdue')       AS overdue_invoices,
  (SELECT COUNT(*) FROM queries WHERE follow_up_date = CURRENT_DATE)     AS followups_today,
  (SELECT COUNT(*) FROM queries WHERE urgency LIKE 'Emergency%'
    AND status = 'new')                                                   AS emergency_queries;

-- Active cases with client name
CREATE OR REPLACE VIEW active_cases_view AS
SELECT
  c.id, c.case_ref, c.case_title, c.service, c.status, c.priority,
  c.deadline_date, c.fee_agreed, c.fee_paid, c.payment_status,
  cl.name AS client_name, cl.email AS client_email,
  cl.org AS client_org, cl.client_type,
  t.name AS assigned_to_name
FROM cases c
LEFT JOIN clients cl ON c.client_id = cl.id
LEFT JOIN team t ON c.assigned_to = t.id
WHERE c.status NOT IN ('closed')
ORDER BY c.deadline_date ASC NULLS LAST, c.priority DESC;

-- Query pipeline view
CREATE OR REPLACE VIEW query_pipeline AS
SELECT
  q.id, q.contact_name, q.contact_email, q.contact_org,
  q.service, q.urgency, q.status, q.priority,
  q.estimated_value, q.follow_up_date,
  q.created_at, q.internal_notes,
  t.name AS assigned_to_name,
  cl.id AS client_id
FROM queries q
LEFT JOIN team t ON q.assigned_to = t.id
LEFT JOIN clients cl ON q.client_id = cl.id
WHERE q.status NOT IN ('converted','rejected','spam')
ORDER BY
  CASE q.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,
  q.created_at DESC;

-- Revenue by service (for analytics)
CREATE OR REPLACE VIEW revenue_by_service AS
SELECT
  service,
  COUNT(*) AS case_count,
  COALESCE(SUM(fee_agreed),0) AS total_agreed_inr,
  COALESCE(SUM(fee_paid),0)   AS total_collected_inr,
  ROUND(AVG(fee_agreed),0)    AS avg_case_value_inr
FROM cases
WHERE status != 'on_hold'
GROUP BY service
ORDER BY total_collected_inr DESC;


-- ============================================================
-- Schema complete.
-- Tables: team, clients, queries, cases, documents,
--         communications, invoices, activity_log
-- Views:  dashboard_summary, active_cases_view,
--         query_pipeline, revenue_by_service
-- Functions: generate_case_ref(), generate_invoice_number(),
--            update_updated_at()
-- ============================================================
