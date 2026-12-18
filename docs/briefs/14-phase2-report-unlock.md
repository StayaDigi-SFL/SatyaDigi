# Brief 14: Phase 2 — Report Unlock (Magic-Link, Google Sign-In, PDF & Share Links)

Status: Done (implemented, migrated to Neon, ready for deploy & live test)

## Goal
Allow visitors on `/grow/scan` to unlock the complete 20-check technical report via passwordless magic-link or 1-click Google Sign-In, filter checks, print/export PDF, rescan, and generate 7-day shareable links.

## Target Files
- `database/grow-phase2-schema.sql`
- `netlify/functions/public-config.js`
- `netlify/functions/auth-request-link.js`
- `netlify/functions/report-unlock.js`
- `grow/scan.html`
- `scripts/smoke-test.js`
