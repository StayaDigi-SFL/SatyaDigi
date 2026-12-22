# SatyaDigi launch readiness

Status — Phases 1–3 implemented locally. Phase 4 local rehearsal passed. Live release on hold.

## Changes

- Fixed client script termination inside the printable audit template. A completed audit without a matching finding no longer implies that a control was verified. An unassigned overall risk stays unset.
- Added optional transactional delivery through Postmark. Access links remain single-use for 30 minutes, with connection and address limits. Invitations expire after 72 hours. Redelivery after a failed invitation is manual using the private link or an invitation reset.
- An accepted quotation does not collect a payment. Quotes, handovers and renewal review events request client email after database commit. Success means provider acceptance only. If submission fails, staff see a manual follow-up prompt. There is no background retry worker. Monitor delivery failures and bounces separately.
- Fixed navigation and opening an email link in the same tab. Commercial contact requests now have different guidance from confidential enquiries.
- The only current brochure set is in mockups/sales-kit-v1.1. Use Int for global USD, IND for India INR. The extra editions and v1.0 were archived outside the project. The public domain assessment is Method 3.1 with 31 observations. Its score is not a ranking.
- Excluded local prospect exports and office locks. A local-only replacement of the latest commit removed two paths without changing other tracked content. The private spreadsheet remains on the workstation. Ignore rules do not erase old local Git objects or backups. Do not use listing-derived data in the direct-enquiry workflow.

## Local checks

Run node scripts/check-release.js from the repository root. Use scripts/test-discovery.js for sitemap, canonical, structured data and offline tools. Use node --test scripts/test-launch.js for the mail and HTML regressions. Run scan safety, accuracy, Prospects, engagement and browser suites only with disposable loopback database fixtures. No customer mail should be sent in tests.

The rehearsal applied the forensics, DSA, DSA portal, scanner, phase 2, phase 3, Grow users, health, consultancy, workspace, reminders and direct prospect schemas to a fresh local database. A separate restore matched the original table contents. These scripts describe a fresh build. Do not replay all setup scripts indiscriminately on an existing deployment.

## Phase 4 release gates

1. With release settings available, run node scripts/check-release.js --config in a trusted environment. It checks presence and selected invariants only. Keep secret values out of logs and Git. Check DATABASE_URL, DSA_DATABASE_URL, CLIENT_PORTAL_JWT_SECRET, distinct ADMIN_PASSWORD and COMMERCIAL_ADMIN_PASSWORD, and the canonical HTTPS URL. Verify the intended database separation and access permissions.
2. Check GOOGLE_CLIENT_ID and authorised origins. For transactional mail, configure a verified SD_MAIL_FROM address, POSTMARK_SERVER_TOKEN and SD_MAIL_ENABLED=yes. Leave the flag off until sender approval. Use the same origin for CLIENT_PORTAL_URL if specified. Sign-in links and invitations should have tracking disabled. Verify delivery, expiry, rejection and provider bounce handling with controlled inboxes before enabling customer traffic.
3. Confirm existing schema state, nullable scores, trigger definitions, indexes, reminder fields, direct_prospects, backup retention and restore capability. Never copy legacy Places rows into direct_prospects.
4. Verify the daily 04:00 UTC function and SD_MONTHLY_ENABLED=yes only for authorised monitoring. Confirm DNS ownership, review approval, successful run, retry after failure and cancellation. The job handles at most ten due rows per run. Check real execution duration and available capacity before increasing volume.
5. Check hosted asset paths, protected paths, response headers, real redirect rules, PDF rendering, mobile devices, domain scan timeouts, real identity callbacks, regional pricing and the full client journey in a separate authorised staging environment.
6. Confirm commercial ownership, invoice handling and client publication permissions. No payment processing or external sending was performed in this rehearsal. Keep production deployment separate from local approval.

## Phase 4.1 — local dual-host rehearsal

Both providers run node build-public.cjs. Add new public pages and assets to public-files.json. The generated public-build directory is disposable. Neither the project root nor a directory containing server sources should be published. Vercel keeps the legacy function URLs through a rewrite. Its adapter discards caller Netlify IP headers and accepts only a single valid x-vercel-forwarded-for address. Netlify retains native rate identity.

Use SD_PUBLIC_URL for an explicit HTTPS origin, otherwise URL or the Vercel production/deployment host. Keep preview and production settings separate. Set a strong CRON_SECRET for Vercel and enable SD_MONTHLY_ENABLED=yes on just one scheduler per database. Netlify uses its internal schedule. Check the host's runtime and function quotas before launch.

Local evidence includes 110 automated tests, 56 pages, two isolated Saprie browser rehearsals, 15 GET comparisons, and a separate compiled cron rehearsal with simulated DNS and mail. The offline Vercel build and Netlify publish directory matched across 91 files. Recheck real headers, cold starts, scheduling, identity, DNS and transactional delivery on authorised staging. No hosted checks or production changes were made.
