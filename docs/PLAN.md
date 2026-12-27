# Plan: add growth services to satyadigi.com

Last updated: 2026-12-17

## Positioning
One brand, three areas. Headline: **"Grow online. Stay secure."**

| Area | Services | Buyer |
|---|---|---|
| Grow | Website creation, SEO/AEO/GEO, performance marketing | SME owners |
| Secure | Existing Digital Security Audit, email and account hardening, DPDP readiness, monthly care | SME owners |
| Investigate | Existing forensics and Section 63 BSA certification | Lawyers, individuals, companies |

The owner approved the headline and confirmed keeping the **dark theme** (`#1a1a1a` charcoal, `#9BE3B0` Grow, `#8FC7FF` Secure, `#B7ABFF` Investigate). The rest is the recommended direction used in the sample, still open to change.

## Reference design
`mockups/home-sample.html` (colours, fonts, layout, copy).

## Steps
| # | Work | Status |
|---|---|---|
| 1 | Sample homepage | Done (sample only) |
| 2 | Grow page (`docs/briefs/01-grow-page.md`) | Done (drafted with `noindex`, awaiting review) |
| 3 | Replace live homepage with the approved design (`docs/briefs/02-home-upgrade.md`) | Done |
| 4 | Service pages: websites, search visibility, performance marketing | Implemented locally · [Search visibility](briefs/17-search-visibility.md) |
| 5 | Update sitemap, `llms.txt`, `llms-full.txt` and structured data | No brief yet |
| 6 | UK AI visibility (`docs/briefs/25-uk-ai-visibility.md`) | Plan written, waiting for owner answers |
| 7 | Homepage Secure and Investigate animation (`docs/briefs/26-hero-secure-investigate.md`) | Implemented locally, not deployed |
| 8 | Login and scan flow (`docs/briefs/27-login-and-scan-flow.md`) | Implemented locally, not deployed |
| 9 | Site review fixes (`docs/briefs/28-site-review.md`) | Mostly implemented locally; enquiry alert waits on brief 29 |
| 10 | Email communication (`docs/briefs/29-email-communication.md`) | Code implemented locally; waits on Postmark setup |
| 11 | Accounts, consent and deletion (`docs/briefs/30-accounts-consent-deletion.md`) | Partly implemented locally; deletion is manual, named admins not built |
| 12 | Client journey (`docs/briefs/31-client-journey.md`) | Client view implemented locally |

## Open questions for the owner
- Prices: Grow plans are billed in **USD** for worldwide customers (`One-Time Audit` `$149`, `Secure Launch` custom from `$499`, `Grow + Protect` `$199+/month` — confirmed by owner).
- Does the company's objects clause cover marketing and web work? Check with the CA.
- Who delivers ads, content and web work?
- Verify DPDP dates against the official notification before publishing them.

## Assessment engine

[Phase 0 · Scanner safeguards](briefs/18-scan-safety.md) is implemented and tested locally. [Phase 1 · Email and scoring](briefs/19-email-scoring.md) is implemented locally for review. [Phase 1.1 · Email checks and layout](briefs/20-email-layout.md) passed local review. [Phase 2 · Website, crawler and header checks](briefs/21-website-assessment.md) is implemented locally for review.

## Prospects

[Direct enquiries and referrals](briefs/22-direct-prospects.md) are implemented locally. Deployment and the database change are on hold.

## Launch readiness

[Phases 1–4](briefs/23-launch-readiness.md) cover client access, notifications, contact routing, regional sales materials and release verification. Local rehearsal passed. Staging, real delivery checks and deployment remain on hold.

### Phase 4.1 — local verification complete

Shared static allowlist, hosting-aware rate identity and HTTPS origins, and protected Vercel monitoring are implemented locally. Both Saprie rehearsals passed. See [launch readiness](briefs/23-launch-readiness.md) for configuration and outstanding hosted checks. No deployment.

### Phase 4.2 — proposed

[Hosted staging verification](briefs/24-hosted-staging.md) awaits separate authorisation. No hosting changes have been made.

### Homepage scoring chart

The homepage chart uses the overall score weights in _assessment.js. Review these together when changing assessment methodology. Desktop and mobile rendering tested locally.

### Database separation

Local rehearsal complete. See [Phase 4.2](briefs/24-hosted-staging.md) for the pending hosted migration and release conditions.
