# Brief 13: Phase 1 — Launch Free Scanner MVP (`/grow/scan`)

Status: Done (implemented, migrated to Neon, ready for deploy & live test)

## Goal
Launch the `/grow/scan` MVP allowing visitors to scan a domain for Website/SEO/AI-Discoverability and Domain Email Security (`MX`, `SPF`, `DMARC`, `DKIM`, `MTA-STS`, `TLS-RPT`) with SSRF protection, rate limiting, and evidence-first findings.

## Target Files
- `database/grow-scanner-schema.sql` (new)
- `netlify/functions/site-scan.js` (new)
- `grow/scan.html` (new)
- `grow.html` (link CTA to `/grow/scan`)
- `sitemap.xml` (add `/grow/scan`)
- `scripts/smoke-test.js` (add `/grow/scan` and `site-scan` checks)
