-- ============================================================
-- SatyaDigi — Comprehensive Database Schema v2.0
-- Neon Postgres (Serverless)
--
-- Research sources:
-- • INTERPOL Global Guidelines for Digital Forensics Laboratories
-- • NIST IR 8387 — Digital Evidence Preservation
-- • NIST SP 800-72 — Chain of Custody definitions
-- • Monolith Forensics / NIMBUS CMS — industry feature benchmarks
-- • Magnet Forensics — exhibit & case management patterns
-- • DPDPA 2023 (India) — consent, retention, deletion obligations
-- • IT Act 2000 / Amendment 2008 — legal compliance
-- • BNSS 2023 Section 105 — audio-visual seizure recording
-- • Indian Evidence Act Section 65B — digital evidence admissibility
-- • BSA 2023 Section 63(4)(C) — digital certification
--
-- Run this once in your Neon SQL Editor to initialise all tables
-- ============================================================


-- ── EXTENSIONS ──────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- ════════════════════════════════════════════════════════════
-- 1. TEAM
-- SatyaDigi staff: founder, analysts, investigators, admin
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS team (
  id              SERIAL PRIMARY KEY,
  name            TEXT        NOT NULL,
  email           TEXT        NOT NULL UNIQUE,
  phone           TEXT,
  role            TEXT        NOT NULL DEFAULT 'analyst',
    -- founder | lead_investigator | analyst | admin | consultant
  certifications  TEXT[],
    -- e.g. ['CHFI', 'EnCE', 'GCFE', 'GCFA']
  active          BOOLEAN     NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO team (name, email, role, certifications)
  VALUES ('Prince', 'prince@satyadigi.com', 'founder', ARRAY[]::TEXT[])
  ON CONFLICT (email) DO NOTHING;


-- ════════════════════════════════════════════════════════════
-- 2. CLIENTS
-- Every individual or organisation that engages SatyaDigi
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS clients (
  id                  SERIAL PRIMARY KEY,
  name                TEXT        NOT NULL,
  email               TEXT        NOT NULL,
  phone               TEXT,
  alt_phone           TEXT,
  org                 TEXT,
  designation         TEXT,                   -- role/title at org
  client_type         TEXT        NOT NULL,
    -- Individual | Law Firm / Advocate | SME / Startup |
    -- Corporate / Enterprise | Government / Law Enforcement | NGO
  city                TEXT,
  state               TEXT,
  country             TEXT        NOT NULL DEFAULT 'India',
  gstin               TEXT,                   -- for GST invoicing
  pan_number          TEXT,                   -- for payments above ₹50k

  -- Acquisition
  source              TEXT,
    -- Website | LinkedIn | Google | Referral | Walk-in |
    -- Conference | Law Firm Partner | Cold Outreach
  referral_by         TEXT,                   -- name of referrer
  first_contact_date  DATE,

  -- Relationship
  is_repeat           BOOLEAN     NOT NULL DEFAULT false,
  total_cases         INTEGER     NOT NULL DEFAULT 0,
  total_billed_inr    NUMERIC(14,2) NOT NULL DEFAULT 0,
  relationship_status TEXT        NOT NULL DEFAULT 'prospect',
    -- prospect | active | retained | inactive | blacklisted

  -- DPDPA 2023 Compliance
  dpdpa_consent       BOOLEAN     NOT NULL DEFAULT false,
  dpdpa_consent_date  TIMESTAMPTZ,
  dpdpa_consent_ip    TEXT,                   -- IP at consent time
  data_retention_days INTEGER     NOT NULL DEFAULT 1825, -- 5 years default
  data_deletion_due   DATE,                   -- auto-calculated
  data_deleted_at     TIMESTAMPTZ,            -- when data was purged

  -- Internal
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clients_email    ON clients(email);
CREATE INDEX IF NOT EXISTS idx_clients_type     ON clients(client_type);
CREATE INDEX IF NOT EXISTS idx_clients_status   ON clients(relationship_status);


-- ════════════════════════════════════════════════════════════
-- 3. CONSENT LOG
-- DPDPA 2023 — auditable record of every consent action
-- Required: consent grant, withdrawal, purpose change
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS consent_log (
  id              SERIAL PRIMARY KEY,
  client_id       INTEGER     NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  action          TEXT        NOT NULL,
    -- granted | withdrawn | updated | expired | reconfirmed
  purpose         TEXT        NOT NULL,
    -- case_management | marketing | research | third_party_sharing
  channel         TEXT        NOT NULL,
    -- website_form | email | in_person | phone | portal
  consent_text    TEXT,                       -- exact wording shown to client
  ip_address      TEXT,
  user_agent      TEXT,
  performed_by    INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consent_client ON consent_log(client_id);


-- ════════════════════════════════════════════════════════════
-- 4. QUERIES
-- Every inbound enquiry (website, email, walk-in, referral)
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS queries (
  id              SERIAL PRIMARY KEY,
  client_id       INTEGER     REFERENCES clients(id) ON DELETE SET NULL,

  -- Contact snapshot (captured at time of enquiry)
  contact_name    TEXT        NOT NULL,
  contact_email   TEXT        NOT NULL,
  contact_phone   TEXT,
  contact_org     TEXT,
  contact_city    TEXT,

  -- Enquiry details
  service         TEXT        NOT NULL,
    -- Mobile Forensics | UPI & Financial Fraud | Corporate IP Theft |
    -- Email & Social Media | Computer Forensics | Data Recovery |
    -- Drone & IoT Forensics | Vehicle Forensics |
    -- AI & Deepfake Detection | Expert Witness |
    -- Section 65B Affidavit | OSINT | Not Sure
  client_type     TEXT        NOT NULL,
  urgency         TEXT,
    -- Standard (5-10 days) | Priority (2-4 days) | Emergency (<48 hrs)
  description     TEXT        NOT NULL,
  device_count    INTEGER,                    -- how many devices mentioned
  incident_date   DATE,                       -- when incident allegedly occurred

  -- Workflow
  status          TEXT        NOT NULL DEFAULT 'new',
    -- new | contacted | qualified | proposal_sent | converted |
    -- rejected | spam | duplicate
  priority        TEXT        NOT NULL DEFAULT 'normal',
    -- low | normal | high | critical
  assigned_to     INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  source          TEXT        NOT NULL DEFAULT 'website',

  -- Pipeline
  estimated_value NUMERIC(12,2),
  follow_up_date  DATE,
  rejection_reason TEXT,
  internal_notes  TEXT,

  -- Timestamps
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  contacted_at    TIMESTAMPTZ,
  converted_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_queries_status   ON queries(status);
CREATE INDEX IF NOT EXISTS idx_queries_service  ON queries(service);
CREATE INDEX IF NOT EXISTS idx_queries_created  ON queries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_queries_assigned ON queries(assigned_to);
CREATE INDEX IF NOT EXISTS idx_queries_followup ON queries(follow_up_date);


-- ════════════════════════════════════════════════════════════
-- 5. CASES
-- Active and closed investigation cases
-- ════════════════════════════════════════════════════════════
CREATE SEQUENCE IF NOT EXISTS case_ref_seq START 1;
CREATE SEQUENCE IF NOT EXISTS invoice_ref_seq START 1;

CREATE OR REPLACE FUNCTION generate_case_ref()
RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
  RETURN 'SD-' || EXTRACT(YEAR FROM NOW())::TEXT || '-' ||
         LPAD(nextval('case_ref_seq')::TEXT, 4, '0');
END; $$;

CREATE TABLE IF NOT EXISTS cases (
  id                  SERIAL PRIMARY KEY,
  query_id            INTEGER     REFERENCES queries(id) ON DELETE SET NULL,
  client_id           INTEGER     NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  assigned_to         INTEGER     REFERENCES team(id) ON DELETE SET NULL,

  -- Identification
  case_ref            TEXT        NOT NULL UNIQUE DEFAULT generate_case_ref(),
  case_title          TEXT        NOT NULL,
  case_type           TEXT        NOT NULL,
    -- civil | criminal | corporate | insurance | regulatory | internal_hr

  -- Service & scope
  service             TEXT        NOT NULL,
  scope_notes         TEXT,
  objectives          TEXT,                   -- stated investigation objectives
  devices_count       INTEGER     NOT NULL DEFAULT 0,

  -- Legal context (India-specific)
  applicable_laws     TEXT[],
    -- e.g. ['IT Act S.66', 'IPC S.408', 'DPDPA 2023', 'BNSS S.105']
  fir_number          TEXT,                   -- if police FIR filed
  court_case_number   TEXT,                   -- if matter in court
  court_name          TEXT,
  opposing_party      TEXT,                   -- name of opposing party

  -- Status lifecycle
  status              TEXT        NOT NULL DEFAULT 'intake',
    -- intake | nda_pending | evidence_collection | acquisition |
    -- analysis | report_drafting | review | client_review |
    -- delivered | closed | on_hold | withdrawn
  priority            TEXT        NOT NULL DEFAULT 'normal',
  on_hold_reason      TEXT,

  -- NDA & Engagement
  nda_signed          BOOLEAN     NOT NULL DEFAULT false,
  nda_date            DATE,
  nda_document_url    TEXT,
  engagement_letter   BOOLEAN     NOT NULL DEFAULT false,
  engagement_date     DATE,

  -- Financials (INR)
  fee_quoted          NUMERIC(12,2),
  fee_agreed          NUMERIC(12,2),
  fee_paid            NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_status      TEXT        NOT NULL DEFAULT 'unpaid',
    -- unpaid | advance_received | partial | paid | overdue | waived
  advance_amount      NUMERIC(12,2),
  advance_date        DATE,
  retainer_monthly    NUMERIC(12,2),          -- if on retainer

  -- Key dates
  start_date          DATE,
  deadline_date       DATE,
  delivered_date      DATE,
  close_date          DATE,

  -- Deliverables
  report_required     BOOLEAN     NOT NULL DEFAULT true,
  sec65b_required     BOOLEAN     NOT NULL DEFAULT false,
  sec65b_issued       BOOLEAN     NOT NULL DEFAULT false,
  sec65b_date         DATE,
  expert_witness_req  BOOLEAN     NOT NULL DEFAULT false,
  bnss_s105_recorded  BOOLEAN     NOT NULL DEFAULT false,
    -- BNSS 2023 S.105: audio-visual recording of seizure

  -- Outcome
  outcome             TEXT,
    -- evidence_found | inconclusive | no_evidence | withdrawn | referred
  outcome_notes       TEXT,
  court_submitted     BOOLEAN     NOT NULL DEFAULT false,
  court_submit_date   DATE,

  -- Data retention (DPDPA)
  data_retention_days INTEGER     NOT NULL DEFAULT 1825,
  data_deletion_due   DATE,
  data_deleted_at     TIMESTAMPTZ,

  internal_notes      TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cases_status    ON cases(status);
CREATE INDEX IF NOT EXISTS idx_cases_client    ON cases(client_id);
CREATE INDEX IF NOT EXISTS idx_cases_ref       ON cases(case_ref);
CREATE INDEX IF NOT EXISTS idx_cases_deadline  ON cases(deadline_date);
CREATE INDEX IF NOT EXISTS idx_cases_assigned  ON cases(assigned_to);


-- ════════════════════════════════════════════════════════════
-- 6. EXHIBITS
-- Physical devices and media submitted for examination
-- INTERPOL / NIST standard: every exhibit gets its own record
-- with barcode, condition, storage location, and hash values
-- ════════════════════════════════════════════════════════════
CREATE SEQUENCE IF NOT EXISTS exhibit_seq START 1;

CREATE OR REPLACE FUNCTION generate_exhibit_ref(case_ref TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
  RETURN case_ref || '-EX-' || LPAD(nextval('exhibit_seq')::TEXT, 3, '0');
END; $$;

CREATE TABLE IF NOT EXISTS exhibits (
  id                  SERIAL PRIMARY KEY,
  case_id             INTEGER     NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,
  exhibit_ref         TEXT        NOT NULL UNIQUE,
    -- Format: SD-2025-0001-EX-001
  barcode             TEXT        UNIQUE,     -- physical barcode label

  -- Device details
  device_type         TEXT        NOT NULL,
    -- mobile_phone | laptop | desktop | hard_drive | usb_drive |
    -- tablet | ssd | memory_card | sim_card | router | server |
    -- drone | vehicle_ecu | smartwatch | iot_device | other
  manufacturer        TEXT,
  model               TEXT,
  serial_number       TEXT,
  imei                TEXT,                   -- for mobile devices
  capacity_gb         NUMERIC(10,2),
  operating_system    TEXT,
  os_version          TEXT,
  is_encrypted        BOOLEAN,
  passcode_provided   BOOLEAN     NOT NULL DEFAULT false,

  -- Physical condition on receipt
  condition_received  TEXT        NOT NULL DEFAULT 'unknown',
    -- good | damaged | partial | tampered | unknown
  condition_notes     TEXT,
  packaging_intact    BOOLEAN,
  faraday_bagged      BOOLEAN     NOT NULL DEFAULT false,
    -- BNSS/forensic best practice: Faraday bag prevents remote wipe

  -- Chain of custody — receipt
  received_from       TEXT        NOT NULL,   -- person who submitted
  received_by         INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  received_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  receipt_signed      BOOLEAN     NOT NULL DEFAULT false,
  receipt_document_url TEXT,

  -- Storage
  storage_location    TEXT,
    -- e.g. "Evidence Locker A, Shelf 2, Box 3"
  storage_temp_celsius NUMERIC(4,1),
  anti_static_bag     BOOLEAN     NOT NULL DEFAULT false,

  -- Forensic acquisition
  acquisition_status  TEXT        NOT NULL DEFAULT 'pending',
    -- pending | in_progress | completed | failed | not_required
  acquisition_tool    TEXT,
    -- FTK Imager | Cellebrite UFED | Magnet AXIOM | Autopsy |
    -- Oxygen Forensics | dd | EnCase | MSAB XRY | Other
  acquisition_type    TEXT,
    -- physical | logical | filesystem | chip-off | jtag | cloud
  write_blocked       BOOLEAN,               -- write blocker used?
  acquisition_date    TIMESTAMPTZ,
  acquired_by         INTEGER     REFERENCES team(id) ON DELETE SET NULL,

  -- Hash verification (NIST IR 8387 standard)
  md5_original        TEXT,                   -- hash of original exhibit
  sha256_original     TEXT,                   -- SHA-256 of original
  md5_image           TEXT,                   -- hash of forensic image
  sha256_image        TEXT,                   -- SHA-256 of forensic image
  hash_verified       BOOLEAN     NOT NULL DEFAULT false,
  hash_verify_date    TIMESTAMPTZ,

  -- Image storage
  image_file_name     TEXT,
  image_storage_url   TEXT,
  image_size_gb       NUMERIC(10,2),

  -- Return
  return_status       TEXT        NOT NULL DEFAULT 'held',
    -- held | returned | destroyed | court_submitted | transferred
  returned_to         TEXT,
  returned_at         TIMESTAMPTZ,
  return_receipt_url  TEXT,

  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exhibits_case      ON exhibits(case_id);
CREATE INDEX IF NOT EXISTS idx_exhibits_ref       ON exhibits(exhibit_ref);
CREATE INDEX IF NOT EXISTS idx_exhibits_barcode   ON exhibits(barcode);
CREATE INDEX IF NOT EXISTS idx_exhibits_status    ON exhibits(acquisition_status);


-- ════════════════════════════════════════════════════════════
-- 7. CHAIN OF CUSTODY
-- Every transfer, access, or movement of an exhibit logged
-- NIST definition: "documents each person who handled the
-- evidence, date/time collected or transferred, purpose"
-- This is the legal backbone of every case
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS chain_of_custody (
  id                  SERIAL PRIMARY KEY,
  exhibit_id          INTEGER     NOT NULL REFERENCES exhibits(id) ON DELETE RESTRICT,
  case_id             INTEGER     NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,

  -- Transfer details
  action              TEXT        NOT NULL,
    -- received | transferred | accessed | imaged | analysed |
    -- returned | court_submitted | destroyed | repackaged |
    -- storage_moved | checked_out | checked_in
  from_person         TEXT,                   -- name of transferring party
  to_person           TEXT,                   -- name of receiving party
  from_location       TEXT,
  to_location         TEXT,
  purpose             TEXT        NOT NULL,   -- reason for this action

  -- Verification
  seal_intact         BOOLEAN,               -- tamper seal status
  hash_checked        BOOLEAN     NOT NULL DEFAULT false,
  hash_match          BOOLEAN,               -- did hashes match?

  -- Signatures
  from_signature_url  TEXT,                   -- digital signature
  to_signature_url    TEXT,
  witnessed_by        TEXT,

  performed_by        INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  performed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes               TEXT
);

CREATE INDEX IF NOT EXISTS idx_coc_exhibit  ON chain_of_custody(exhibit_id);
CREATE INDEX IF NOT EXISTS idx_coc_case     ON chain_of_custody(case_id);
CREATE INDEX IF NOT EXISTS idx_coc_time     ON chain_of_custody(performed_at DESC);


-- ════════════════════════════════════════════════════════════
-- 8. TASKS
-- Per-case tasks assigned to team members
-- Monolith Forensics core feature — ensures nothing falls through
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS tasks (
  id              SERIAL PRIMARY KEY,
  case_id         INTEGER     NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  exhibit_id      INTEGER     REFERENCES exhibits(id) ON DELETE SET NULL,
  assigned_to     INTEGER     REFERENCES team(id) ON DELETE SET NULL,

  title           TEXT        NOT NULL,
  description     TEXT,
  task_type       TEXT        NOT NULL DEFAULT 'general',
    -- intake | acquisition | analysis | report | review |
    -- court_prep | communication | admin | general
  priority        TEXT        NOT NULL DEFAULT 'normal',
  status          TEXT        NOT NULL DEFAULT 'pending',
    -- pending | in_progress | blocked | completed | cancelled
  blocked_reason  TEXT,

  due_date        DATE,
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  time_spent_mins INTEGER,                    -- billable time tracking

  created_by      INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_case     ON tasks(case_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_status   ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due      ON tasks(due_date);


-- ════════════════════════════════════════════════════════════
-- 9. FORENSIC REPORTS
-- Tracks report versions, approvals, and delivery
-- Separate from documents for version control workflow
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS forensic_reports (
  id              SERIAL PRIMARY KEY,
  case_id         INTEGER     NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,

  report_type     TEXT        NOT NULL,
    -- preliminary | interim | final | supplementary | sec65b_affidavit
  version         TEXT        NOT NULL DEFAULT '1.0',
  title           TEXT        NOT NULL,

  -- Content
  tools_used      TEXT[],
    -- e.g. ['FTK Imager 4.7', 'Autopsy 4.21', 'Cellebrite UFED 7.0']
  exhibits_covered INTEGER[],                 -- exhibit IDs covered
  methodology     TEXT,                       -- summary of methodology used
  findings        TEXT,                       -- key findings summary

  -- Workflow
  status          TEXT        NOT NULL DEFAULT 'drafting',
    -- drafting | internal_review | approved | delivered | superseded
  drafted_by      INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  reviewed_by     INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  approved_by     INTEGER     REFERENCES team(id) ON DELETE SET NULL,

  drafted_at      TIMESTAMPTZ,
  reviewed_at     TIMESTAMPTZ,
  approved_at     TIMESTAMPTZ,
  delivered_at    TIMESTAMPTZ,

  -- Delivery
  delivery_method TEXT,
    -- email | secure_portal | hand_delivery | courier | court_filing
  recipient_name  TEXT,
  file_url        TEXT,
  sha256_hash     TEXT,                       -- tamper detection

  -- India-specific
  sec65b_included BOOLEAN     NOT NULL DEFAULT false,
  sec65b_signatory TEXT,                      -- name of certifying examiner
  bnss_s105_ref   TEXT,                       -- BNSS recording reference

  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_case   ON forensic_reports(case_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON forensic_reports(status);


-- ════════════════════════════════════════════════════════════
-- 10. DOCUMENTS
-- All files: evidence, reports, NDAs, invoices, correspondence
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS documents (
  id                  SERIAL PRIMARY KEY,
  case_id             INTEGER     REFERENCES cases(id) ON DELETE CASCADE,
  exhibit_id          INTEGER     REFERENCES exhibits(id) ON DELETE SET NULL,
  report_id           INTEGER     REFERENCES forensic_reports(id) ON DELETE SET NULL,

  doc_type            TEXT        NOT NULL,
    -- forensic_image | extracted_data | screenshot | video |
    -- forensic_report | sec65b_affidavit | invoice | nda |
    -- engagement_letter | chain_of_custody_form |
    -- court_submission | correspondence | tool_output | other
  title               TEXT        NOT NULL,
  file_name           TEXT        NOT NULL,
  file_size_kb        INTEGER,
  mime_type           TEXT,
  storage_url         TEXT,
  storage_key         TEXT,

  -- Integrity (NIST standard)
  md5_hash            TEXT,
  sha256_hash         TEXT,
  is_verified         BOOLEAN     NOT NULL DEFAULT false,
  verified_at         TIMESTAMPTZ,

  -- Access control
  classification      TEXT        NOT NULL DEFAULT 'confidential',
    -- public | internal | confidential | restricted
  is_client_visible   BOOLEAN     NOT NULL DEFAULT false,
  is_court_ready      BOOLEAN     NOT NULL DEFAULT false,

  uploaded_by         INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  version             TEXT        NOT NULL DEFAULT '1.0',
  replaces_doc_id     INTEGER     REFERENCES documents(id), -- version chain
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_docs_case    ON documents(case_id);
CREATE INDEX IF NOT EXISTS idx_docs_type    ON documents(doc_type);
CREATE INDEX IF NOT EXISTS idx_docs_exhibit ON documents(exhibit_id);


-- ════════════════════════════════════════════════════════════
-- 11. INVOICES
-- GST-compliant invoicing (SAC 998313)
-- ════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION generate_invoice_number()
RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
  RETURN 'SD-INV-' || EXTRACT(YEAR FROM NOW())::TEXT || '-' ||
         LPAD(nextval('invoice_ref_seq')::TEXT, 4, '0');
END; $$;

CREATE TABLE IF NOT EXISTS invoices (
  id                  SERIAL PRIMARY KEY,
  case_id             INTEGER     NOT NULL REFERENCES cases(id) ON DELETE RESTRICT,
  client_id           INTEGER     NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,

  invoice_number      TEXT        NOT NULL UNIQUE DEFAULT generate_invoice_number(),
  invoice_type        TEXT        NOT NULL DEFAULT 'standard',
    -- standard | advance | retainer | credit_note | proforma
  invoice_date        DATE        NOT NULL DEFAULT CURRENT_DATE,
  due_date            DATE,

  -- Line items stored as JSON array for flexibility
  -- [{description, quantity, rate, amount}]
  line_items          JSONB,

  -- Amounts (INR)
  subtotal_inr        NUMERIC(12,2) NOT NULL,
  discount_inr        NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable_amount      NUMERIC(12,2) NOT NULL,
  gst_rate_pct        NUMERIC(5,2)  NOT NULL DEFAULT 18.00,
  cgst_inr            NUMERIC(12,2),          -- 9% if intra-state
  sgst_inr            NUMERIC(12,2),          -- 9% if intra-state
  igst_inr            NUMERIC(12,2),          -- 18% if inter-state
  total_inr           NUMERIC(12,2) NOT NULL,
  amount_paid_inr     NUMERIC(12,2) NOT NULL DEFAULT 0,
  balance_due_inr     NUMERIC(12,2),

  -- GST compliance
  sac_code            TEXT        NOT NULL DEFAULT '998313',
  our_gstin           TEXT,                   -- SatyaDigi GSTIN
  client_gstin        TEXT,
  supply_type         TEXT        NOT NULL DEFAULT 'intra_state',
    -- intra_state | inter_state | export

  -- Payment
  payment_status      TEXT        NOT NULL DEFAULT 'unpaid',
    -- unpaid | partial | paid | overdue | waived | disputed
  payment_date        DATE,
  payment_method      TEXT,
    -- upi | neft | rtgs | cheque | cash | card | crypto
  payment_ref         TEXT,                   -- UTR / transaction ID
  payment_screenshot  TEXT,                   -- proof URL

  -- Late payment
  late_fee_rate_pct   NUMERIC(4,2) NOT NULL DEFAULT 1.50,
    -- 1.5% per month per engagement letter standard
  late_fee_applied    NUMERIC(12,2) NOT NULL DEFAULT 0,

  notes               TEXT,
  created_by          INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  sent_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_case    ON invoices(case_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client  ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status  ON invoices(payment_status);
CREATE INDEX IF NOT EXISTS idx_invoices_date    ON invoices(invoice_date DESC);


-- ════════════════════════════════════════════════════════════
-- 12. COMMUNICATIONS
-- Full log: email, phone, WhatsApp, in-person, video calls
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS communications (
  id              SERIAL PRIMARY KEY,
  query_id        INTEGER     REFERENCES queries(id) ON DELETE SET NULL,
  case_id         INTEGER     REFERENCES cases(id) ON DELETE SET NULL,
  client_id       INTEGER     REFERENCES clients(id) ON DELETE SET NULL,

  direction       TEXT        NOT NULL,
    -- inbound | outbound
  channel         TEXT        NOT NULL,
    -- email | phone | whatsapp | in_person | video_call |
    -- secure_portal | letter | court_filing
  subject         TEXT,
  body            TEXT,
  summary         TEXT,                       -- brief summary for quick scan

  sent_by         INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  sent_to         TEXT,                       -- email / phone of recipient
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  is_automated    BOOLEAN     NOT NULL DEFAULT false,
  is_privileged   BOOLEAN     NOT NULL DEFAULT false,
    -- legal privilege — extra access restriction
  attachment_urls TEXT[],
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comms_client ON communications(client_id);
CREATE INDEX IF NOT EXISTS idx_comms_case   ON communications(case_id);
CREATE INDEX IF NOT EXISTS idx_comms_time   ON communications(sent_at DESC);


-- ════════════════════════════════════════════════════════════
-- 13. ACTIVITY LOG
-- Immutable audit trail — who did what and when
-- Covers all entities for legal defensibility
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS activity_log (
  id              SERIAL PRIMARY KEY,
  entity_type     TEXT        NOT NULL,
    -- query | case | exhibit | chain_of_custody | document |
    -- report | invoice | client | task | communication | team
  entity_id       INTEGER     NOT NULL,
  action          TEXT        NOT NULL,
    -- created | updated | deleted | status_changed | assigned |
    -- note_added | document_uploaded | exhibit_received |
    -- exhibit_returned | coc_logged | email_sent | report_delivered |
    -- invoice_raised | payment_received | consent_granted |
    -- data_deleted | hash_verified
  old_value       TEXT,
  new_value       TEXT,
  description     TEXT        NOT NULL,
  performed_by    INTEGER     REFERENCES team(id) ON DELETE SET NULL,
  performed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address      TEXT,
  user_agent      TEXT,
  session_id      TEXT
);

CREATE INDEX IF NOT EXISTS idx_log_entity ON activity_log(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_log_time   ON activity_log(performed_at DESC);
CREATE INDEX IF NOT EXISTS idx_log_user   ON activity_log(performed_by);


-- ════════════════════════════════════════════════════════════
-- 14. TOOLS INVENTORY
-- Forensic software and hardware used by SatyaDigi
-- Tracks versions, licence expiry — required for report
-- reproducibility and ISO 17025 alignment
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS tools_inventory (
  id              SERIAL PRIMARY KEY,
  name            TEXT        NOT NULL,
  category        TEXT        NOT NULL,
    -- acquisition | analysis | mobile | network | password |
    -- imaging | osint | reporting | write_blocker | hardware
  vendor          TEXT,
  version         TEXT,
  licence_key     TEXT,
  licence_type    TEXT,
    -- perpetual | annual | subscription | open_source
  licence_expiry  DATE,
  validated       BOOLEAN     NOT NULL DEFAULT false,
    -- has tool been validated per NIST/SWGDE guidelines?
  validation_date DATE,
  validation_notes TEXT,
  active          BOOLEAN     NOT NULL DEFAULT true,
  notes           TEXT,
  added_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed: common tools
INSERT INTO tools_inventory (name, category, vendor, licence_type, validated) VALUES
  ('FTK Imager', 'acquisition', 'Exterro', 'open_source', true),
  ('Autopsy', 'analysis', 'Basis Technology', 'open_source', true),
  ('Cellebrite UFED', 'mobile', 'Cellebrite', 'annual', true),
  ('Oxygen Forensics', 'mobile', 'Oxygen Forensics Inc', 'annual', false),
  ('Magnet AXIOM', 'analysis', 'Magnet Forensics', 'annual', false),
  ('Wireshark', 'network', 'Wireshark Foundation', 'open_source', true),
  ('Volatility', 'analysis', 'Volatility Foundation', 'open_source', true),
  ('ExifTool', 'analysis', 'Phil Harvey', 'open_source', true),
  ('Hive Moderation', 'analysis', 'Hive AI', 'subscription', false),
  ('OSINT Framework', 'osint', 'Open Source', 'open_source', false)
ON CONFLICT DO NOTHING;


-- ════════════════════════════════════════════════════════════
-- 15. DATA RETENTION SCHEDULE
-- DPDPA 2023 — documented retention and deletion policy
-- per data category
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS retention_policy (
  id              SERIAL PRIMARY KEY,
  data_category   TEXT        NOT NULL UNIQUE,
    -- client_pii | case_records | forensic_images | communications |
    -- invoices | audit_logs | consent_records | evidence_exhibits
  retention_days  INTEGER     NOT NULL,
  legal_basis     TEXT        NOT NULL,
    -- dpdpa_2023 | it_act_2000 | companies_act | gst_act | court_order
  description     TEXT        NOT NULL,
  auto_delete     BOOLEAN     NOT NULL DEFAULT false,
  review_date     DATE,
  approved_by     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed: default retention policies
INSERT INTO retention_policy (data_category, retention_days, legal_basis, description, auto_delete) VALUES
  ('client_pii',        1825, 'dpdpa_2023',    '5 years — DPDPA purpose limitation', false),
  ('case_records',      2555, 'it_act_2000',   '7 years — IT Act & legal proceedings', false),
  ('forensic_images',   1825, 'court_order',   '5 years or until court order lifts', false),
  ('communications',    1825, 'dpdpa_2023',    '5 years — client communications', false),
  ('invoices',          2555, 'gst_act',       '7 years — GST Act requirement', false),
  ('audit_logs',        2555, 'it_act_2000',   '7 years — security audit trail', false),
  ('consent_records',   2555, 'dpdpa_2023',    '7 years — proof of lawful basis', false),
  ('evidence_exhibits', 1825, 'court_order',   '5 years or per court direction', false)
ON CONFLICT DO NOTHING;


-- ════════════════════════════════════════════════════════════
-- AUTO-UPDATE TRIGGERS
-- ════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$;

CREATE OR REPLACE TRIGGER trg_clients_upd   BEFORE UPDATE ON clients   FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE OR REPLACE TRIGGER trg_queries_upd   BEFORE UPDATE ON queries   FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE OR REPLACE TRIGGER trg_cases_upd     BEFORE UPDATE ON cases     FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE OR REPLACE TRIGGER trg_exhibits_upd  BEFORE UPDATE ON exhibits  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE OR REPLACE TRIGGER trg_tasks_upd     BEFORE UPDATE ON tasks     FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE OR REPLACE TRIGGER trg_reports_upd   BEFORE UPDATE ON forensic_reports FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE OR REPLACE TRIGGER trg_invoices_upd  BEFORE UPDATE ON invoices  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ════════════════════════════════════════════════════════════
-- VIEWS
-- ════════════════════════════════════════════════════════════

-- Dashboard summary
CREATE OR REPLACE VIEW v_dashboard AS
SELECT
  (SELECT COUNT(*) FROM queries  WHERE status = 'new')                    AS new_queries,
  (SELECT COUNT(*) FROM queries  WHERE urgency LIKE 'Emergency%'
    AND status = 'new')                                                    AS emergency_queries,
  (SELECT COUNT(*) FROM queries  WHERE follow_up_date = CURRENT_DATE)     AS followups_today,
  (SELECT COUNT(*) FROM cases    WHERE status NOT IN ('closed','withdrawn')) AS active_cases,
  (SELECT COUNT(*) FROM cases    WHERE deadline_date <= CURRENT_DATE + 3
    AND status NOT IN ('closed','delivered','withdrawn'))                  AS cases_due_soon,
  (SELECT COUNT(*) FROM exhibits WHERE acquisition_status = 'pending')    AS exhibits_pending,
  (SELECT COUNT(*) FROM tasks    WHERE status = 'pending'
    AND due_date <= CURRENT_DATE)                                          AS overdue_tasks,
  (SELECT COUNT(*) FROM invoices WHERE payment_status = 'overdue')        AS overdue_invoices,
  (SELECT COALESCE(SUM(fee_paid),0) FROM cases)                           AS total_revenue_inr,
  (SELECT COALESCE(SUM(balance_due_inr),0) FROM invoices
    WHERE payment_status IN ('unpaid','partial','overdue'))                AS outstanding_inr;

-- Active case pipeline with full context
CREATE OR REPLACE VIEW v_active_cases AS
SELECT
  c.id, c.case_ref, c.case_title, c.service, c.status, c.priority,
  c.deadline_date, c.fee_agreed, c.fee_paid, c.payment_status,
  c.sec65b_required, c.sec65b_issued, c.nda_signed,
  cl.name AS client_name, cl.email AS client_email,
  cl.org AS client_org, cl.client_type,
  t.name AS assigned_to_name,
  (SELECT COUNT(*) FROM exhibits e WHERE e.case_id = c.id) AS exhibit_count,
  (SELECT COUNT(*) FROM tasks tk WHERE tk.case_id = c.id AND tk.status = 'pending') AS pending_tasks
FROM cases c
LEFT JOIN clients cl ON c.client_id = cl.id
LEFT JOIN team t     ON c.assigned_to = t.id
WHERE c.status NOT IN ('closed','withdrawn')
ORDER BY
  CASE c.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,
  c.deadline_date ASC NULLS LAST;

-- Full exhibit register with chain of custody count
CREATE OR REPLACE VIEW v_exhibit_register AS
SELECT
  ex.id, ex.exhibit_ref, ex.barcode, ex.case_id,
  c.case_ref, c.case_title,
  ex.device_type, ex.manufacturer, ex.model, ex.serial_number,
  ex.condition_received, ex.acquisition_status, ex.return_status,
  ex.hash_verified, ex.faraday_bagged, ex.write_blocked,
  ex.received_at, ex.storage_location,
  t.name AS received_by_name,
  (SELECT COUNT(*) FROM chain_of_custody coc WHERE coc.exhibit_id = ex.id) AS coc_entries
FROM exhibits ex
LEFT JOIN cases c ON ex.case_id = c.id
LEFT JOIN team t  ON ex.received_by = t.id
ORDER BY ex.received_at DESC;

-- Revenue by service line
CREATE OR REPLACE VIEW v_revenue_by_service AS
SELECT
  service,
  COUNT(*)                            AS case_count,
  COALESCE(SUM(fee_agreed),0)         AS total_agreed_inr,
  COALESCE(SUM(fee_paid),0)           AS total_collected_inr,
  ROUND(AVG(fee_agreed),0)            AS avg_case_value_inr,
  COUNT(*) FILTER (WHERE status = 'closed') AS closed_count
FROM cases WHERE status != 'on_hold'
GROUP BY service ORDER BY total_collected_inr DESC;

-- Exhibits pending acquisition (daily work queue)
CREATE OR REPLACE VIEW v_acquisition_queue AS
SELECT
  ex.exhibit_ref, ex.device_type, ex.manufacturer, ex.model,
  ex.received_at, ex.faraday_bagged, ex.is_encrypted,
  c.case_ref, c.priority, c.deadline_date,
  cl.name AS client_name,
  t.name  AS assigned_to
FROM exhibits ex
JOIN cases c   ON ex.case_id = c.id
JOIN clients cl ON c.client_id = cl.id
LEFT JOIN team t ON c.assigned_to = t.id
WHERE ex.acquisition_status = 'pending'
ORDER BY
  CASE c.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 ELSE 3 END,
  c.deadline_date ASC NULLS LAST;

-- Data deletion due report (DPDPA compliance)
CREATE OR REPLACE VIEW v_deletion_due AS
SELECT 'case' AS record_type, id AS record_id, case_ref AS reference,
  data_deletion_due, data_deleted_at
FROM cases WHERE data_deletion_due IS NOT NULL AND data_deleted_at IS NULL
UNION ALL
SELECT 'client', id, email, data_deletion_due, data_deleted_at
FROM clients WHERE data_deletion_due IS NOT NULL AND data_deleted_at IS NULL
ORDER BY data_deletion_due ASC;


-- ============================================================
-- Schema v2.0 complete.
--
-- Tables (15):
--   team, clients, consent_log, queries, cases,
--   exhibits, chain_of_custody, tasks, forensic_reports,
--   documents, invoices, communications, activity_log,
--   tools_inventory, retention_policy
--
-- Views (6):
--   v_dashboard, v_active_cases, v_exhibit_register,
--   v_revenue_by_service, v_acquisition_queue, v_deletion_due
--
-- Auto-generated references:
--   case_ref (SD-YYYY-NNNN)
--   exhibit_ref (SD-YYYY-NNNN-EX-NNN)
--   invoice_number (SD-INV-YYYY-NNNN)
--
-- India law compliance:
--   DPDPA 2023 — consent_log, retention_policy, deletion tracking
--   Section 65B — sec65b_required/issued fields on cases & reports
--   BNSS 2023 S.105 — bnss_s105_recorded on cases & reports
--   IT Act 2000 — applicable_laws[] on cases
--   GST Act — full GST fields, SAC 998313, CGST/SGST/IGST split
--   7-year audit trail — activity_log retention
-- ============================================================
