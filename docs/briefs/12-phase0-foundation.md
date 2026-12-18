# Brief 12: Phase 0 — Stabilise Portal Foundation, Structured Logging & Smoke Tests

Status: Done (implemented locally; live smoke test ran 9 passed, 2 failed due to missing CLIENT_PORTAL_JWT_SECRET on Netlify)

## Goal
Stabilise the existing Netlify Functions and Postgres portal before building the `/grow/scan` MVP.

## Target Files
- `docs/plans/grow-scanner-roadmap.md`
- `netlify/functions/_logger.js` (new)
- `netlify/functions/dsa-portal.js`
- `netlify/functions/submit-query.js`
- `netlify/functions/client-auth.js`
- `netlify/functions/client-portal.js`
- `scripts/smoke-test.js` (new)

## Acceptance Criteria
- All 4 core functions emit structured JSON logs with `requestId` and `durationMs`.
- `scripts/smoke-test.js` passes against live or local Netlify functions.
- `node --check` passes on all modified JS files.
