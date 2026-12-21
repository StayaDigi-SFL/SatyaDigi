# SatyaDigi sales kit v1.1 · Local release checklist

Open index.html. This is an internal library. Send only the relevant completed documents to a customer. Do not send the full library, internal playbook or an incomplete proposal.

## Nine review decisions

1. One brochure source produces regional and print editions. The earlier standalone and dossier copies are untouched historical drafts outside this kit. Exclude them from a future commit.
2. Removed the ten-second scan promise. Essential checks can be incomplete.
3. Replaced absolute security, delivery and AI claims with specific observations and limits.
4. Removed the unlisted India starter. Rates use assets/report-prices.js. Recheck against plans.html before release.
5. Embedded PDF links and printable QR codes. Destination strings were tested offline. Live availability remains unchecked.
6. No named customer claims or invented results. Get written permission for names, logos, visuals and evidence before publishing client examples. Verify any reported outcomes.
7. The ten-slide deck uses 960 × 540 PDF points, a 16:9 ratio.
8. Use USD globally and INR for India. Documents without rates are shared.
9. Investigate has separate confidential intake and pricing by quote. Keep case evidence out of commercial systems.

## Design and distribution

The website's gold canvas supplies the globe, shield and fingerprint. Local homepage, assessment and plans previews show SatyaDigi's own work. Case scenarios and reports are illustrative. The founder introduction uses the role from about.html. Responsive HTML, enlarged headings, line icons and light print editions support different reading conditions.

- Initial enquiry — 01 and, if requested, 00 or 09. Choose one region.
- Discovery — 02, 08 and selected examples from 04. Use 10 for support.
- Assessment — 05 explains the format. Use actual authorised findings for the customer's private report.
- Proposal — 03 has editable bracketed HTML fields. Complete terms, review for overflow and print to a new PDF before closing. Edits are not saved automatically. Confirm the contracting entity, fees, payment, liability, data terms and signatures independently before use.
- Onboarding and delivery — 06, 13 and 14. Replace samples with real records.
- Other documents — 07 internal correspondence, 11 FAQ, 12 separate confidential practice, 15 partner enquiries.

## Build and verification

The canonical text and layout are in source/build.cjs and source/style.css. Generation overwrites rendered files. From the repository, use Node with playwright-core 1.66.1 and qrcode 1.5.4 available via NODE_PATH. Set BROWSER_BIN to a local Chromium executable and run node source/build.cjs from this folder. The browser intercepts website requests and serves local files only. Run node source/verify.cjs with Poppler, jsqr 1.4.0 and pngjs 7.0.0 available. The review build produced 36 PDFs, 70 pages and 42 decoded QR codes. No horizontal overflow was detected at 375 CSS pixels. No physical prints or live website requests were tested.
