# Brief 32: Change Guard and supplier security pack

Status: implemented locally, not deployed
Asked for by the owner on 2026-12-31 (build now, add to the website). No deployment.

## Scope
- `netlify/functions/site-watch.js` and `api/site-watch.js`: on-demand check of one public page (enquiry forms, tracking and consent signals, search tags, security headers). Read-only. Never submits a form.
- `grow/change-guard.html`, `assets/change-guard.js`: run a check, compare with the last one in this browser, guided manual delivery test.
- `secure/supplier-security-pack.html`, `assets/supplier-pack.js`: questions, proof notes, gaps, export. Stored in this browser only.
- Headings on `grow.html` and `secure.html`, menu links, sitemap, `public-files.json`.

## Limits to state on the pages
- The check reads page HTML. It does not run scripts, so it cannot prove consent behaviour.
- It cannot confirm that an enquiry reaches an inbox. That step is manual.
- The pack is preparation, not Cyber Essentials or any other certification.
- No prices until the owner sets them.

## Done
Both pages, the check function, headings, menu links on existing pages, sitemap, llms files and `scripts/test-site-watch.js`. Page, hosting, scan safety and new tests passed (hosting suite skips 2).

## Not checked
The function on Netlify or Vercel, and its rate limit against a real database. The privacy page does not mention the new check yet. Existing enquiry options are used for the contact links.
