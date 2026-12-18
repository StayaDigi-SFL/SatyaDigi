# Brief 11: Fix DSA Portal Backend/Error Handling + Forested Glassmorphic Admin UI

Status: Done (implemented locally, awaiting env vars & deploy)

## Goal
1. Fix why DSA portal submissions and client creation fail silently.
2. Audit and upgrade `sd-ops-8f4k2m/dsa.html` and `sd-ops-8f4k2m/index.html` using `forested-glassmorphic-admin`.

## Root Causes Found
1. **`DSA_DATABASE_URL` vs `DATABASE_URL` mismatch:** `dsa-portal.js`, `client-auth.js`, and `client-portal.js` required `DSA_DATABASE_URL` without falling back to `DATABASE_URL`.
2. **Unhandled startup errors in `dsa-portal.js`:** `getSql()` and `ensurePortalSchema(sql)` ran outside the `try/catch` block.
3. **Silent UI failures & broken CSS variables in `sd-ops-8f4k2m/`:** `doLogin()` opened the portal even on HTTP 500, `post()` / `createClient()` swallowed errors silently, and `--dsa-accent`, `--ivory`, `--serif`, `--mono`, `--sidebar` were undefined in `:root`.

## Changes Made
- **`netlify/functions/_db.js`**: Added automatic fallback from `DSA_DATABASE_URL` to `DATABASE_URL` when `DSA_DATABASE_URL` is unset.
- **`netlify/functions/dsa-portal.js`**: Moved `getSql()` and `ensurePortalSchema(sql)` inside `try/catch` so DB errors return clean JSON.
- **`sd-ops-8f4k2m/dsa.html` & `sd-ops-8f4k2m/index.html`**: Fixed `doLogin()` and `post()` error handling, defined missing `:root` variables, and applied the forested glassmorphic palette (`#1E3A2F`, `#2A6B4A`, `#C5A059`, `#f4f0e6`, frosted `.stat-card` with corner blooms).

## Not Checked
- Live DB writes require `DATABASE_URL` (or `DSA_DATABASE_URL`) and `ADMIN_PASSWORD` to be set in Netlify Dashboard and deployed.
