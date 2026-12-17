# Brief 08: Worldwide Positioning, Organization `contactPoint` & SEO Fixes

Status: Done (implemented locally, awaiting owner review before deploy)

## Goal
Strengthen SatyaDigi's worldwide positioning for **Grow & Secure** while fixing the technical SEO gaps identified in the 6-category audit.

## Target Files
- `index.html`
- `grow.html`
- `about.html`
- `contact.html`
- `sitemap.xml`

## Changes Made
- **`index.html`**: Added `contactPoint` (`areaServed: "Worldwide"`, `availableLanguage: ["English", "Hindi"]`) to `Organization` JSON-LD and trimmed `<meta name="description">` to `<= 160` chars.
- **`grow.html`**: Trimmed `<meta name="description">` to `<= 160` chars (`areaServed: "Worldwide"` already present on `Service` JSON-LD).
- **`about.html`**: Added worldwide remote delivery framing for Grow & Secure alongside the Chandigarh & Delhi NCR forensics practice, and trimmed `<meta name="description">` to `<= 160` chars.
- **`contact.html`**: Added `ContactPage` JSON-LD linked to `https://satyadigi.com/#organization`.
- **`sitemap.xml`**: Added `https://satyadigi.com/contact`.

## Not Checked
- Not deployed to production (per `AGENTS.md`).
