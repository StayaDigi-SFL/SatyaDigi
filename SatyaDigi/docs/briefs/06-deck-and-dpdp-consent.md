# Brief 06: Client Deck Upgrade + DPDP Cookie Consent & Privacy Alignment

Status: Done (implemented locally, awaiting owner review before deploy)

## Goal
1. Enlarge the **Platforms & Businesses** stacked deck (`#client-deck`) in `index.html`, give each card a distinct accent color, and make the scroll/click transition visibly pronounced.
2. Audit and fix **Cookies, Analytics & DPDPA 2023** compliance by gating GTM behind Google Consent Mode v2 (`denied` by default) with an interactive consent banner and updating `privacy.html`.

## Target Files
- `assets/consent.js` (new)
- `index.html`
- `grow.html`
- `contact.html`
- `privacy.html`

## Changes Made
- **`index.html`**: Increased `.deck-card` width (`780px`), padding (`44px 48px`), `.deck-stage` height (`490px`), added per-card `--card-c` accent colors (`#9BE3B0`, `#8FC7FF`, `#F3C88B`, `#B7ABFF`), and added 3D fan + active pop-in transitions + matching button colors.
- **`assets/consent.js` + `index.html`, `grow.html`, `contact.html`**: Added `gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ... })` before GTM loads, plus the DPDPA 2023 consent banner (`Accept Analytics` / `Essential Only`) and footer `Cookie Preferences` trigger.
- **`privacy.html`**: Added Section 5 (Cookies, Analytics & Consent under DPDPA 2023) and Section 6 (Grievance Officer & Contact).

## Not Checked
- Not deployed to production (per `AGENTS.md`).
- Live GTM tag firing under Consent Mode v2 was not verified in Tag Assistant.
