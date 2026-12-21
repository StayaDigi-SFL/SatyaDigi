# Phase 1 · Email accuracy and scoring

Status — Implemented and reviewed locally. Awaiting owner review before Phase 2.

Method 3.0 retains the four category weights. Each required observation must have a result. A confirmed missing record can receive a finding. An unavailable essential lookup withholds its category and the overall score. The essential observations are HTTPS and both indexing checks for website SEO, readable initial content for AI, all three response header observations for web security, and MX, SPF and DMARC lookups for email. A deliberate Null MX counts as an answered observation with no points in the denominator.

The browser-only SPF and DMARC helpers share the scanner policy interpretation. These are checks of the submitted or directly observed records. They do not resolve a sender's full SPF include tree, determine inherited DMARC policies or verify delivery. DKIM samples six selectors and only awards points for a recognised public key structure. A revoked key does not prove the entire domain lacks signing. Legacy DMARC percentages below 100 and current testing requests receive review notices.

Older reports keep their original scores and references. A method change suppresses score and finding comparisons. Workspace averages and trends use Method 3.0. Comparisons with different sets of scored checks suppress score deltas. Existing grow-health.sql supports withheld scores. Production schema remains unchecked.

## Local verification

- Run `node --test --test-name-pattern="phase 1:" scripts/test-scan-accuracy.js` for 16 active tests. The unfiltered file also runs 13 pending Phase 2 fixtures.
- Run `node --test scripts/test-scan-safety.js` with SD_TEST_POSTGRES_PORT, PGUSER and PGDATABASE for a local PostgreSQL instance. The suite includes 28 Phase 0 tests and a temporary-schema test covering incomplete scores, owner unlock, historical references, dashboard trends and certificate errors.
- Run `node scripts/test-discovery.js` and `node scripts/test-engagements.js` with the latter pointed to a migrated local database. Engagement fixtures roll back.
- Checked the SPF and DMARC tools and simulated full report in a local desktop browser. Network answers and browser report data were simulated. No production or Netlify tests, mobile device testing, email delivery or physical print tests were performed.

Phase 2 remains deferred. Website parsing, header policy interpretation, crawler and sitemap changes are outside this brief.

## Second review fixes

Implemented by the reviewer. These changes have not had a further independent review.

- SPF terms that cannot be read, and repeated `redirect` or `exp` modifiers, now fail.
- DMARC `sp=none`, an invalid `sp` value and unreadable optional tags are marked for review. An unreadable tag no longer fails the record.
- DKIM RSA keys under 1024 bits earn no points.
- The monthly notice reports a new baseline instead of "0 findings now pass".
- Reports from earlier methods no longer describe their scoring with Method 3.0 rules.

Before any deployment, confirm that `database/grow-health.sql` has run on production. It allows withheld scores to be saved.
