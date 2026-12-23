# SatyaDigi Grow: Scanner & Portal Roadmap

## Phase 0 — Stabilise the foundation
Before launching the scanner:
- Verify Netlify environment variables (`DATABASE_URL`, `ADMIN_PASSWORD`, `PORTAL_SECRET`, `RESEND_API_KEY`).
- Verify Postgres connectivity, migrations, and indexes.
- Fix DSA submissions, client creation, login, and portal query saving.
- Add structured server logs with request IDs (`netlify/functions/_logger.js`).
- Add automated smoke tests (`scripts/smoke-test.js`) for:
  - DSA form submission
  - Client login
  - Portal data retrieval
  - Password/magic-link flow
- Separate public leads, portal users, organisations, and scan records.

## Phase 1 — Launch the free scanner MVP (`/grow/scan`)
Visitor enters: Domain, optional business email, optional business type or location.
- **Website health:** HTTPS/HTTP status, redirect chain, title & meta description, canonical URL, H1 structure, `robots.txt`, sitemap, mobile viewport, image alt coverage, Open Graph, JSON-LD/schema, basic page speed indicators, broken links.
- **Search and AI discoverability:** Crawlability, indexing directives, service/location info, FAQ/answer content, Organization/LocalBusiness schema, consistent identity, machine-readable contact info, optional `llms.txt` (low scoring weight).
- **Domain email security:** MX, SPF, DMARC policy, discoverable DKIM, MTA-STS, TLS-RPT, DNSSEC.
- **Teaser UI:** SEO/Discoverability score, Email Security score, overall readiness label, 2–3 highest-impact findings, "Last scanned" timestamp, clear snapshot disclaimer (no invented "AI citation probability").

## Phase 2 — Report unlock
- Primary 1-click Google Sign-In + passwordless magic-link fallback.
- Save scan before authentication using a temporary scan ID; attach to organisation after verification.
- Full report: every check (`pass`/`warning`/`fail`), evidence detected, why it matters, recommended fix, priority & estimated effort, technical instructions, Rescan button, downloadable PDF, shareable report link with expiry.

## Phase 3 — Client portal integration (`client.html`)
- Add "Grow Scans" area scoped strictly by organisation on the server:
  - Domain history, previous scores, score changes over time, open/resolved findings, Rescan button, downloadable reports, recommended SatyaDigi services.
- Internal team view (`sd-ops-8f4k2m`): new scanned domains, verification status, score & critical findings, source page, last activity, lead status, notes & follow-up owner.

## Phase 4 — Conversion and automation
- Email report delivery, 24–48h follow-up, "Book a technical review" CTA, enquiry creation from scan, CRM lead statuses (`New`, `Report opened`, `Contacted`, `Consultation booked`, `Converted`, `Not a fit`), 14/30-day rescan reminders, before/after comparison.

## Core Tables (Phase 1+)
`organisations`, `users`, `organisation_members`, `leads`, `scans`, `scan_checks`, `scan_findings`, `reports`, `portal_events`, `rate_limits`.

## Security Requirements
- SSRF protection, private-IP/localhost blocking, redirect validation, request timeouts, response-size limits, IP/domain rate limiting, bot protection, input validation, audit logging, organisation-level access checks, no secrets in frontend code.
