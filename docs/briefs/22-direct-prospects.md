# Direct prospects

Admin staff can add independently obtained enquiries and referrals. Confirm permission before saving. Assessment requires separate permission. This is an operator declaration. The software cannot verify the true origin of text or domain ownership.

Places discovery is retired. Do not copy listing content into the form. See the [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) and [Maps Platform terms](https://cloud.google.com/maps-platform/terms). Review any proposed future integration against applicable terms before enabling it.

## Before any release

- Apply database/prospects.sql after database/consultancy.sql. It creates direct_prospects. No automatic import, deletion or reuse of lead_prospects.
- Separately audit any legacy data, exports and already promoted engagements for source, retention, unsupported claims and guessed contacts before use. The new table does not correct historical engagements.
- Export includes all filtered direct records across pages. Above 2,000 matches the admin must narrow the filters. Notes and evidence stay internal. Import CSV as text and keep spreadsheet formula execution disabled.
- Checks sample initial HTML and selected DNS records. Review findings with the business. No opportunity score, guaranteed diagnosis or outreach automation.

## Local checks

Run node --test scripts/test-prospects.js with SD_TEST_POSTGRES_PORT, PGUSER and PGDATABASE for loopback temporary tables. Network answers are simulated. Run `node scripts/test-prospects-browser.js <scratch-directory>` with the same settings, playwright-core available and BROWSER_BIN set to a Chromium executable. It downloads two synthetic CSVs into the scratch directory.

Brave passed the form, pagination, filters, export, review and promotion checks. The local handler used temporary PostgreSQL tables. Admin authentication, the engagements dashboard and the external domain response were simulated. LibreOffice Calc imported both files with no formula cells. No production database, external assessment, Excel or live deployment was tested.
