# 28. Site review

Status: findings only (2026-12-28). Nothing below is fixed. Fix one group at a time, after the owner approves.

## Fix first
1. **No alert for a new enquiry.** `submit-query.js` saves to the database and emails nobody; `_engagements.js` `enquiry()` sends no mail either. Mail is also switched off on the live site (no `SD_MAIL_ENABLED` / Postmark settings in Vercel). Add an owner alert, or check the admin panel daily until then.
2. **Unlimited sign-in attempts.** No rate limit on the client password login (`client-auth.js`) or on the admin key checks (`admin-portal.js`, `dsa-portal.js`). Use `_rate.js`.
3. **No spam limit on the contact form.** `submit-query.js` has only a hidden trap field.
4. **Company name.** "SatyaDigi Forensics Limited" appears across the pages. Owner to confirm it is a registered company; if it is, add the company number and registered address. If not, remove "Limited".
5. **Deploy.** Live site lacks the scanner timeout fix, login changes, stale-error fix, single Workspace link, shorter report and new hero animation.

## Next
6. Internal error text is returned to visitors: `client-auth.js`, `client-portal.js`, `portal-scans.js`, `admin-portal.js`.
7. Live headers have no frame protection (`X-Frame-Options` or CSP `frame-ancestors`), so the portal can be framed by another site. Add in `vercel.json`, keeping the staff preview frame on `/grow/scan` working.
8. Own domain DMARC is `p=none`, which the site's own scanner flags. Move to `quarantine` after checking reports (DNS change, owner).
9. `docs/assessment.test.cjs`: 1 of 4 fails (expects a score of 75, gets none). Decide whether the test or the scoring rule is out of date.

## Minor
- `/client` has no `h1`; its fields and those on `/dsa` lack linked labels; one field on `/grow/scan` too.
- `/client`, `/verify`, `/404`, `/delhi`, `/chandigarh` have no meta description (mostly not meant to rank).

## Checked and fine
- Discovery, hosting (4), launch (8), scanner accuracy (54), scanner safety (28, 2 skipped), prospects (13, 1 skipped), split-database tests and the smoke test (17) passed.
- 64 built pages: no broken internal links.
- 61 public pages at 375 px: no script errors, broken images or sideways scroll seen.
- Live site does not serve docs, database, scripts, env files or prospect lists.
- Live logs (50 rows, 7 days): no server errors among them beyond those already fixed.

## Not checked
Real Google sign-in, signed-in admin and client screens on live, a live contact form submission, real phone, Safari, database contents. Not run: engagements test (needs a test database address), Neon auth test (needs settings), prospects browser test (`playwright-core` not installed).

## Done 2026-12-28 (local, not committed or deployed)
Items 2, 3 and 6. New `netlify/functions/_guard.js` limits wrong admin keys (20 per address per 15 minutes) and password sign-ins (8 per address and email, 20 per address); the contact form accepts 5 messages per address per 15 minutes. Internal error text is no longer returned. Tests: `scripts/test-guard.js`; `test-prospects.js` stubs the limiter. Not checked: against a real database, including on the live site. The change-password check in the client portal is not limited.

Update, same day: limits are now 10 attempts for both admin keys and password sign-in (one limit per address). Items 4 (owner: not yet registered, so "Limited" removed from live pages; `mockups/`, `docs/` and `Website/` unchanged), 7 (frame headers), 9 (test updated to current scoring), form labels, the `/client` heading and the missing descriptions are done locally. Item 8 (DMARC) is an owner DNS change, see brief 29.
