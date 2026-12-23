# Brief 04: Move Confidential Enquiry Form to Dedicated `contact.html`

Status: Done (implemented locally, awaiting owner review before deploy)

## Goal
Shorten `index.html` by moving the full "Tell us what you need" enquiry form (`#contact`) onto a dedicated `/contact` page (`contact.html`), while keeping all `submit-query` functionality and honeypot protection intact.

## Target Files
- `contact.html` (new)
- `index.html`
- `grow.html`

## Changes Made
1. **`contact.html`**: Created dedicated Confidential Enquiry page with the existing `submit-query` form, `f-website` honeypot, NDA/lawful-mandate notice, `index, follow` metadata, and matching SatyaDigi header/footer.
2. **`index.html`**: Replaced the long `#contact` form block (and its `submitQuery()` JS and `.form-*` CSS) with a compact `#contact` CTA card linking to `/contact`. Updated nav and plan CTA links (`Enquire`, `Request a quote`, `Talk to us`) to point to `/contact`.
3. **`grow.html`**: Updated `#contact` CTA links to point to `/contact`.

## Not Checked
- Not deployed to production (per `AGENTS.md`).
- Live form submission to `/.netlify/functions/submit-query` was not tested in a browser.
