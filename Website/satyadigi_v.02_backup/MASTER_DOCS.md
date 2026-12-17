# SatyaDigi — Master Documentation Reference
*Last updated: March 2026 | Version 2.0*

---

## 1. Brand Identity

| Element | Value |
|---|---|
| Company name | SatyaDigi |
| Full name | SatyaDigi — Digital Forensics & Cyber Investigations |
| Tagline | Truth in the Digital Age |
| Founder | Prince |
| Email | info@satyadigi.com |
| Website | satyadigi.com |
| Locations | Chandigarh & Delhi |
| Target market | India (Tier-1 cities first, then national) |

**Colours:** Charcoal (#2c2c2c) + Warm Ivory (#faf6ee)
**Font:** Cormorant Garamond / EB Garamond (serif, wide spaced)
**Logo icon:** Concentric circles with crosshairs (forensic targeting mark)

---

## 2. Services

| # | Service | Target Segment | Price Range (INR, ex-GST) |
|---|---|---|---|
| 01 | Mobile Forensics | All | ₹8,000 – ₹1,00,000 |
| 02 | UPI & Financial Fraud | Individuals, SMEs, Law Firms | ₹15,000 – ₹1,50,000 |
| 03 | Corporate IP Theft & Insider Threat | Corporates, Law Firms | ₹60,000 – ₹2,50,000 |
| 04 | Email & Social Media Forensics | All | ₹5,000 – ₹60,000 |
| 05 | Computer Forensics | SMEs, Corporates | ₹10,000 – ₹1,75,000 |
| 06 | Data Recovery | All | ₹5,000 – ₹80,000 |
| 07 | Drone & IoT Forensics | Corporates, Law Enforcement | ₹25,000 – ₹1,50,000 |
| 08 | Vehicle Forensics | Insurance, Law Firms | ₹20,000 – ₹1,50,000 |
| 09 | AI & Deepfake Detection | All | ₹15,000 – ₹1,20,000 |
| + | Section 65B Affidavit | Law Firms | ₹5,000 – ₹15,000 |
| + | Expert Witness | Law Firms | ₹15,000 – ₹40,000 per hearing |
| + | Emergency Surcharge | All | +50–75% on base price |

**GST:** 18% on all services | SAC Code: 998313

---

## 3. Technology Stack

| Component | Technology |
|---|---|
| Website | Single-file HTML/CSS/JS |
| Hosting | Netlify (free tier) |
| Domain | Hostinger → satyadigi.com |
| Database | Neon Postgres (Netlify integration) |
| Functions | Netlify Serverless Functions (Node.js) |
| Email alerts | Resend API |
| File storage | Netlify Blobs / future: Cloudflare R2 |
| Admin dashboard | Password-protected HTML at /admin |

### Environment Variables (Netlify)
```
DATABASE_URL      → Auto-added by Neon integration
ADMIN_PASSWORD    → Password for /admin dashboard
RESEND_API_KEY    → From resend.com for email notifications
```

---

## 4. Database Schema v2.0

### Tables (15)

| Table | Purpose | Key Fields |
|---|---|---|
| `team` | Staff members | role, certifications, active |
| `clients` | All client records | client_type, source, dpdpa_consent |
| `consent_log` | DPDPA 2023 audit trail | action, purpose, channel |
| `queries` | Inbound enquiries | status, urgency, estimated_value |
| `cases` | Active/closed cases | case_ref, status, sec65b_required |
| `exhibits` | Physical devices submitted | barcode, device_type, sha256 hashes |
| `chain_of_custody` | Every exhibit handoff | action, from/to person, hash_verified |
| `tasks` | Per-case task management | task_type, status, due_date |
| `forensic_reports` | Report versions & approvals | version, status, tools_used[] |
| `documents` | All case files | doc_type, sha256_hash, classification |
| `invoices` | GST-compliant billing | CGST/SGST/IGST split, SAC 998313 |
| `communications` | All client contacts | direction, channel, is_privileged |
| `activity_log` | Immutable audit trail | entity_type, action, performed_by |
| `tools_inventory` | Forensic software/hardware | version, licence_expiry, validated |
| `retention_policy` | DPDPA deletion schedule | retention_days, auto_delete |

### Auto-generated References
- **Case:** `SD-2025-0001`
- **Exhibit:** `SD-2025-0001-EX-001`
- **Invoice:** `SD-INV-2025-0001`

### Views (6)
- `v_dashboard` — real-time operational summary
- `v_active_cases` — pipeline with exhibit count + pending tasks
- `v_exhibit_register` — full exhibit log with CoC entry count
- `v_revenue_by_service` — revenue analytics by service line
- `v_acquisition_queue` — exhibits pending forensic imaging
- `v_deletion_due` — DPDPA data deletion schedule

### India Law Compliance Built-in
| Law | Field / Table |
|---|---|
| DPDPA 2023 | `consent_log`, `retention_policy`, `data_deletion_due` on cases/clients |
| Section 65B (Evidence Act) | `sec65b_required`, `sec65b_issued` on cases; `sec65b_included` on reports |
| BNSS 2023 S.105 | `bnss_s105_recorded` on cases and reports |
| IT Act 2000 | `applicable_laws[]` on cases |
| GST Act | Full CGST/SGST/IGST split, 7-year invoice retention |
| ISO 17025 alignment | `tools_inventory` validation tracking |

### To Deploy
1. Open Neon SQL Editor (Netlify → Integrations → Neon → Open)
2. Paste contents of `schema_v2.sql`
3. Click Run
4. All tables, indexes, triggers, functions, and seed data created automatically

---

## 5. What Was Added in v2.0 (Research-backed additions)

The following were identified as missing after reviewing INTERPOL DFL Guidelines, NIST IR 8387, Monolith Forensics, Magnet Forensics, NIMBUS CMS, and Indian legal requirements:

**`exhibits` table** — Physical device register with barcode, condition on receipt, Faraday bag status, write-blocker usage, storage location, MD5/SHA-256 hashes of both original and forensic image. Required by NIST IR 8387 and INTERPOL guidelines. Without this, the chain of custody is legally undefendable.

**`chain_of_custody` table** — Every single handoff of an exhibit separately logged (who, when, why, from where, to where, seal status, hash check). This is the NIST definition of CoC and is what gets scrutinised in Indian courts under Section 65B.

**`tasks` table** — Per-case task assignment per examiner, with due dates and time tracking. Monolith Forensics' core differentiating feature — prevents cases from stalling and provides billable time records.

**`forensic_reports` table** — Separate from documents, tracks report versions (v1.0, v1.1, final), which tools were used, which exhibits were covered, approval workflow (draft → reviewed → approved → delivered). Required for ISO 17025 alignment and court reproducibility.

**`tools_inventory` table** — Records which forensic tools are installed, what version, whether validated. This feeds into reports (tools_used[] field) so every finding can be reproduced and challenged in court.

**`consent_log` table** — DPDPA 2023 requires an auditable record of every consent action — grant, withdrawal, update. Not just a flag on the client record.

**`retention_policy` table** — DPDPA requires documented, purposeful data retention. Different categories have different retention periods: invoices 7 years (GST Act), case records 7 years (IT Act), client PII 5 years (DPDPA purpose limitation).

**India-specific legal fields added to `cases`:**
- `applicable_laws[]` — array of applicable acts per case
- `fir_number` / `court_case_number` — for cases already in the legal system
- `bnss_s105_recorded` — BNSS 2023 Section 105 requires audio-visual recording of seizure operations
- `sec65b_required` / `sec65b_issued` — tracks Section 65B affidavit lifecycle

**GST fields expanded on `invoices`:**
- Split into CGST + SGST (intra-state) vs IGST (inter-state)
- `supply_type` field for correct GST treatment
- `our_gstin` + `client_gstin` for B2B invoice compliance
- `line_items` as JSONB for flexible billing structures

---

## 6. Netlify Functions

### `submit-query.js`
Handles POST from website contact form:
1. Validates required fields
2. Creates `queries` table if not exists (backward compat)
3. Inserts row into `queries`
4. Sends email notification via Resend API
5. Returns `{success: true, queryId}`

### `admin-queries.js`
Password-protected admin API:
- GET: fetch queries with filter (status, search, page)
- POST: update query status
- Returns queries + stats (new/progress/resolved/total counts)

---

## 7. Deployment Instructions

### Initial Deploy
1. Unzip `satyadigi_complete.zip`
2. Netlify → Deploys → Drag `satyadigi/` folder onto deploy area
3. Netlify → Integrations → Enable Neon
4. Netlify → Site Config → Environment Variables → Add `ADMIN_PASSWORD` + `RESEND_API_KEY`
5. Open Neon SQL Editor → Paste `schema_v2.sql` → Run
6. Test: submit a query → check `/admin` → check `info@satyadigi.com`

### DNS (Hostinger → Netlify)
1. Netlify → Domain Management → Add custom domain `satyadigi.com`
2. Hostinger → Domains → Change Nameservers → Add Netlify nameservers
3. Wait 10–48 hours for propagation
4. Netlify → HTTPS → Provision certificate (free SSL)

**Important:** If using Hostinger email (`info@satyadigi.com`), add Hostinger MX records back into Netlify DNS panel after switching nameservers.

---

## 8. Admin Dashboard (/admin)

URL: `satyadigi.com/admin`
Password: set via `ADMIN_PASSWORD` environment variable

Features:
- Stats bar: New / In Progress / Resolved / Total queries
- Filter by status, search by name/email/service
- Click any row to open detail panel
- Update status: New → In Progress → Resolved
- Email link on every query for direct reply

---

## 9. LinkedIn & Brand Assets

**Company page:** LinkedIn — SatyaDigi
**Personal page:** Prince (founder posts drive more reach)

### Posting schedule (recommended)
- 3x per week: Tuesday, Wednesday, Thursday
- Best times: 8–10am IST or 12–1pm IST
- Never put external links in post body (LinkedIn suppresses reach)
- Reply to all comments within first hour

### Content pillars
1. Case type education (what is mobile forensics, how does UPI fraud trace work)
2. India cybercrime statistics and news
3. Founder insights on digital evidence and Indian courts
4. Service-specific posts (one per service line)
5. Privacy and DPDPA awareness

---

## 10. Files Reference

| File | Purpose |
|---|---|
| `index.html` | Main website (5 pages) |
| `admin/index.html` | Admin dashboard |
| `netlify/functions/submit-query.js` | Form → DB + email |
| `netlify/functions/admin-queries.js` | Admin API |
| `netlify.toml` | Netlify build config |
| `package.json` | Node dependencies |
| `schema_v2.sql` | Full database schema |
| `README.md` | Setup instructions |
| `SatyaDigi_Logo_Dark.svg` | Vector logo (dark) |
| `SatyaDigi_Logo_Dark.png` | PNG logo 300dpi |
| `SatyaDigi_Pricing_Model.xlsx` | 4-sheet pricing model |

---

*SatyaDigi — Truth in the Digital Age*
