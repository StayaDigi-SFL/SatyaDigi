# Brief 07: Upgrade `grow.html` Hero with CLI 3-Door Switcher

Status: Done (implemented locally, awaiting owner review before deploy)

## Goal
Replace the centered hero in `grow.html` with a 2-column split hero featuring the combined **"Grow Online. Stay Secure."** messaging on the left and the interactive **Monospace CLI 3-Door Switcher** (`> grow`, `> secure`, `> support`) on the right.

## Target File
- `grow.html`

## Changes Made
- Added `.hero-split`, `.cli-console`, `.cli-bar`, `.cli-cmd`, `.cli-body` CSS (stacking cleanly on mobile).
- Updated the hero copy to:
  - Heading: `Grow Online. Stay Secure.` (with *Secure* in `Cormorant Garamond` italic `#9BE3B0`)
  - Lead: `Get discovered on Google and AI assistants while keeping your business email, domains, and accounts locked down. Websites, search visibility (SEO/AEO/GEO), and ongoing protection—built together from day one.`
- Added interactive `setCliTab()` JS for switching between `> grow`, `> secure`, and `> support`.

## Not Checked
- Not deployed to production (per `AGENTS.md`).
