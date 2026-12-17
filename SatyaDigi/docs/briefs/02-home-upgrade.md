# Brief 02: Replace live homepage with Grow · Secure · Investigate design

Status: Not started (awaiting owner approval to edit live index.html)

## Goal
Update `index.html` to present SatyaDigi's three areas — **Grow**, **Secure**, and **Investigate** — using the approved dark theme (`#1a1a1a`, `#222222`, `#9BE3B0` Grow, `#8FC7FF` Secure, `#B7ABFF` Investigate) from `mockups/home-sample.html` while preserving all existing SEO, schema, enquiry form, and navigation functionality.

## Target File
- `index.html` (and remove `noindex` on `grow.html` only when owner approves publishing)

## Requirements
- Keep the existing `submit-query` enquiry form (including the `f-website` honeypot), `@graph` JSON-LD, `<title>` (`<=60` chars), `<meta name="description">` (`140–160` chars), `canonical`, `og:image`, and `max-image-preview:large`.
- Keep forensic services (`Investigate`) visibly separate from growth and marketing services (`Grow`).
- Link cleanly to `/grow`, `/dsa`, `/about`, `/chandigarh`, `/delhi`, `/services/*`, `/guides/*`, `/privacy`, and `/terms` using standard `<a href="...">` tags.
- No prices unless confirmed by the owner.
- Follow all rules in `AGENTS.md`.

## Done when
- `index.html` passes `h1=1`, valid JSON-LD, `node --check` on inline scripts, and responsive checks at `375px` and desktop widths.
- Owner reviews locally before any deploy to `satyadigi.com`.
