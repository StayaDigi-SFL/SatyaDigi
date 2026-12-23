# Phase 0 · Scanner safeguards

Status — Implemented and tested locally. Review complete.

The public handler requires the Netlify connection IP header. It ignores forwarded chains. Missing identity, missing database configuration, malformed counters and unavailable quota checks return 503 before target resolution. Existing limits remain 15 per caller per hour and 5 per domain per 10 minutes. A missing report save after successful admission still permits a clearly marked unsaved preview. The private monitor uses its own shared caller quota. No new schedule was added.

Each HTTP hop checks the entire DNS answer, connects to a single approved address and keeps the domain for HTTP and TLS. Only standard HTTP and HTTPS ports are allowed. Each resource has a six-second budget and at most four redirects. A DNS or database wait deadline stops the caller waiting, but an underlying operation may still complete.

The scanner and four domain tools provide a retry path and contact link during outages. The local text tools remain independent. Historical reports are unchanged. Certificate failures now withhold scores.

## Verification

Run `node --test scripts/test-scan-safety.js`. Supply `SD_TEST_POSTGRES_PORT`, `PGUSER` and `PGDATABASE` for a loopback database with temporary table permission. The database test runs only with an explicit port and uses a single connection with the temporary schema as its search path.

All 28 checks passed locally with simulated HTTP, DNS, form controls and a temporary PostgreSQL schema. Seven simultaneous requests for one domain gave five saves and two rate-limit responses. After simulating expiry, the next request succeeded. `node scripts/test-discovery.js` also passed on 56 public URLs.

Before release, verify the platform supplies and overwrites the connection header, verify real TLS and redirect behaviour on an owned test site, confirm deployed timeout settings, and visually check the retry panel on mobile and desktop. No production database, external scanner targets or deployments were used.

## Review fixes

Status — Implemented here after independent review. Retested locally including the database case.

- Pages up to 2 MB are read. gzip, deflate and Brotli are decoded, with the limit applied to both compressed and decoded size. Sitemaps and llms.txt are read from their opening part.
- A certificate failure returns an incomplete report with the certificate as the first finding. Verification is never turned off, and website, AI and security categories have no score.
- HTTP fallback applies to connection failures and timeouts, not certificate, size or blocked-destination errors.
- Failure reasons go to the server log only.
- IPv6 callers share one allowance per /64.
- `scripts/test-scan-accuracy.js` records 22 known wrong results as `todo` tests. At the Phase 0 checkpoint all 22 failed as expected. See the Phase 1 brief for subsequent results.

## Score storage

The initial schema requires scores. The existing migration in `database/grow-health.sql` removes both constraints. Both fields were confirmed nullable in local PostgreSQL. A simulated certificate failure saved and unlocked successfully with an incomplete result and 31 checks. No additional local migration is needed. Check production column nullability before release. Production was not inspected or changed.
