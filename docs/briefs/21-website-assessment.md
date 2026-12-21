# Phase 2 · Website, crawler and header checks

Status — Implemented locally. Method 3.1 starts a new baseline. Method 3.0 reports retain their previous results and description of essential checks. No database migration or deployment was performed.

The scanner uses parse5 on initial HTML. It evaluates canonical destinations against the document base, checks indexing directives by agent, separates empty image alternatives from missing attributes, and excludes comments and inactive markup from heading counts. Client-rendered content and external stylesheets are outside this sample.

The text tools share JSON-LD type and HTTP policy observations with the scanner. The structured data check inspects declared types and linked profiles. Header checks consider HTTPS context, HSTS duration, enforcing CSP, script source restrictions, framing and MIME settings. Complex policies receive conservative review messages. These checks do not establish full schema compliance or application security.

Crawler results apply to the root URL and the named agents only. Rules in other groups do not affect them. Alternative sitemap requests are capped at two, share the final homepage HTTPS origin and stay on that origin through redirects. Only the opening XML is checked. External declarations remain unverified. A generic HTML response does not count as a text guide.

## Verification

All 13 previously pending cases now run as required tests. Use the local database settings from brief 18 to run `node --test scripts/test-scan-safety.js scripts/test-scan-accuracy.js`, plus `node scripts/test-discovery.js` and the migrated localhost engagement tests. The scanner suites cover 30 safety and integration cases and 49 accuracy cases.

The incomplete report was checked at 320, 360, 390, 430, 768 and 1280 CSS pixels. The scored report was checked at 390 pixels. The schema and header tools were exercised at 320 pixels. Both simulated Chromium PDF exports contain 31 findings across seven A4 pages with text within page and footer boundaries.

No external target scans, live Netlify requests, production database checks, physical device or paper printing tests. Before publishing, check real response times and the production migration state. No additional phase was started.

## Review fixes

Implemented by the reviewer, not yet independently reviewed.

- Sitemaps with stylesheet instructions, comments or a DOCTYPE before the root are found.
- A homepage canonical naming a different path is marked for review. One existing fixture changed from `/home` to `/`.
- Common LocalBusiness subtypes count as business entities.
- A CSP using `'strict-dynamic'` with a nonce or hash is accepted. `llms.txt` may mention HTML tags.

## Prospects (not part of Phase 2, commit separately)

- Listing websites are fetched through the guarded scanner transport. Blocked, oversized or bot-protected responses are skipped, with no finding saved.
- Failed DNS lookups are no longer reported as missing records.
- Promotion without an email uses a `.invalid` placeholder and never guesses `contact@domain`.
- CSV export neutralises spreadsheet formulas.
- Tests: `node --test scripts/test-prospects.js`.
- Open: check Google Places terms on storing results. Rows saved before this change may hold unsupported findings or guessed addresses.
