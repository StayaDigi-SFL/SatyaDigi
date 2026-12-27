# Phase 4.2 — Hosted staging verification

Status: proposed only. Baseline 97570d2. No permission to push, deploy, change DNS, send mail or modify hosted data yet.

## Decisions and access

- Recommended order is Netlify first, then Vercel as a compatibility check. Use separate protected staging projects and stable HTTPS addresses. Provider addresses are sufficient. Confirm project names and access. Keep production domains and automatic production publishing untouched.
- Confirm permission to provision isolated empty PostgreSQL databases or nominate existing staging databases. Use synthetic data only, with separate commercial and forensic credentials. Confirm any spend before provisioning.
- Nominate a test Google account, a controlled receiving inbox, and a verified Postmark sender. Confirm permission for test emails and a staging Google client with both exact HTTPS origins. Configure credentials privately in provider settings.
- Keep saprie.in and Sakshi Gattani Sharma as a synthetic journey. For real scanner and ownership tests nominate a controlled domain and someone who can add and remove the temporary TXT challenge. Without this, record the live DNS test as pending.
- Approve staging deployments separately from any Git push. Production release needs a later decision.

## Execution after approval

1. Record staging project identifiers, deployment protections and restore points. Confirm no production database, webhook, email recipients or shared schedule. Check runtime, function count, time limits and plan costs on both hosts. Apply the fresh schema sequence in brief 23 only to empty staging databases. Verify nullable scores and role separation.
2. Set DATABASE_URL, DSA_DATABASE_URL, CLIENT_PORTAL_JWT_SECRET, distinct ADMIN_PASSWORD and COMMERCIAL_ADMIN_PASSWORD, and SD_PUBLIC_URL per host. Keep CLIENT_PORTAL_URL relative or on that origin. Configure GOOGLE_CLIENT_ID, SD_MAIL_FROM and POSTMARK_SERVER_TOKEN. Leave SD_MAIL_ENABLED and SD_MONTHLY_ENABLED off initially. Set CRON_SECRET privately on Vercel. Do not copy secrets into evidence.
3. Deploy the approved revision to staging only. Compare the 91-file manifest and 16 function routes. Check clean URLs, redirects, Markdown negotiation, restricted paths, noindex headers, cache behaviour, trusted rate identity and scanner timeout handling. Verify no login or share links target production.
4. Enable test mail only after recipient controls are in place. Exercise Google and single-use email access, replay rejection, report sharing and revocation. Run admin and client quotation, revision, delivery, correction, renewal, DSA invitation and confidential enquiry checks. Verify a second client cannot see the first client's data. Check mobile widths and PDFs.
5. Test ownership, approval and cancellation with controlled DNS. Verify disabled and unauthorised requests before enabling monitoring. Use one active scheduler per database. Confirm a due run, retry behaviour and no duplicate notices. Record manual trigger and automatic scheduler evidence separately. If previews cannot schedule, leave automatic execution unverified. Run node scripts/check-release.js --config only in a trusted configured environment. It expects monitoring enabled, so document the intentional exception on standby.
6. Record pass, fail or untested per host with redacted screenshots, timings and logs. Stop on data crossover, unintended recipients, exposed internal files or access failures. Disable jobs and mail, revert staging or remove the staging build, clean up temporary records and TXT entries. Keep production unchanged.

## Exit decision

Recommend a primary host only after comparing results, cost and outstanding risks. Any skipped integration remains explicit. No automatic promotion.

## Local database separation rehearsal

Status — local fresh installation tested, hosted migration pending. Use database/split-fresh.sql only on an empty target through a direct psql connection as a migration owner. Run node scripts/test-split-db.cjs to rehearse in a disposable local cluster. No existing data is copied by that installer.

Set distinct private passwords for sd_commercial_app and sd_restricted_app. Use DATABASE_URL for sd_commercial and DSA_DATABASE_URL for sd_restricted with the corresponding roles. Set SD_SCHEMA_MANAGED=yes to prevent runtime DDL. Verify provider role memberships, effective privileges and denied cross-connections. Neither role should inherit owner privileges. Both strings may be available to the application, so database separation alone does not isolate a compromised application runtime.

Before cutover, back up and restore-test the existing shared database. Rehearse copying commercial tables to the commercial target and forensic and DSA tables including queries to the restricted target. Inventory legacy enquiries before classification. Preserve identifiers, sequence values and foreign keys. Check counts and report access, freeze writes for final reconciliation, switch both URLs and code together, then verify role isolation and both complete customer journeys. Retain a protected rollback copy and reconcile any writes before rollback. Do not deploy against the current shared settings. The restricted path deliberately refuses them.

## Shared database exception (2026-12-28)

Production uses one database and one login for both areas (the two URLs are identical). The owner chose to keep that for now. Set `SD_SHARED_DATABASE=yes` on the host before deploying, or password sign-in, forensic admin and forensic enquiries stop. Remove the setting once the databases are separated as above.
