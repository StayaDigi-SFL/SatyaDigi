# Phase 1.1 · Email checks and report layout

Implemented locally for review. Method 3.0 stays in place. Phase 2 remains deferred.

The public scanner and standalone tools share checks for SPF domain arguments, IPv4 octets and prefix formatting. Positive IPv4 and IPv6 /0 mechanisms before the first all term fail the assessment because they authorise an unrestricted address family. Negative and unreachable terms are distinguished. Unknown modifiers remain ignored. SPF macros are screened without expanding them or following their DNS dependencies.

The DMARC check flags unreadable aggregate reporting addresses and monitoring-only exceptions for non-existent subdomains under an enforcing default. Reporting feedback is a syntax review. It does not establish mailbox delivery or external domain authorisation.

The print stylesheet keeps the midnight and gold palette, compacts the evidence rows and adds page numbering. Simulated references have no verification prompt.

## Local results

- 29 safety and database tests, 26 active accuracy tests and 13 pending Phase 2 cases. Run the two scanner test files together using the loopback database settings in brief 18.
- The engagement suite passed with rollback. All 56 public pages passed the discovery suite.
- Tested the incomplete report with a long recipient at 320, 360, 390, 430, 768 and 1280 CSS pixels. The scored report was checked at 390 pixels and the two offline tools at 320 pixels. No horizontal page overflow was observed.
- Rendered scored and incomplete A4 reports with Chromium using simulated responses. Each retained 31 evidence rows on seven pages. Inspected page thumbnails and checked extracted text bounds, footer clearance and finding counts. Layout can vary with real report length and print settings.
- No live DNS, physical phones, paper printer, production database or Netlify deployment tests. No score or schema migration required for this patch.
