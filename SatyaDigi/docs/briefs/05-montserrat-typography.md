# Brief 05: Apply Montserrat + Cormorant/EB Garamond + DM Mono Typography

Status: Done (implemented locally, awaiting owner review before deploy)

## Goal
Adopt the geometric sans-serif + editorial serif pairing (`Montserrat` + `Cormorant Garamond` / `EB Garamond` + `DM Mono`) across `index.html`, `grow.html`, and `contact.html` for crisper navigation, buttons, and uppercase display contrast.

## Target Files
- `index.html`
- `grow.html`
- `contact.html`

## Changes Made
- Loaded `Montserrat:wght@500;600;700` from Google Fonts in `index.html`, `grow.html`, and `contact.html`.
- Added `--sans:'Montserrat',system-ui,sans-serif` and applied it to `.logo`, `.links`, `.eyebrow`, `.btn`, `.nav-cta`, and `h1` (keeping `Cormorant Garamond` / `EB Garamond` for editorial serif copy and `DM Mono` for tags/metadata).

## Not Checked
- Not deployed to production (per `AGENTS.md`).
