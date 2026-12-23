# Brief 10: Consistent Rounded Pill Styling for All `.eyebrow` and `.tag` Headings

Status: Done (implemented locally, awaiting owner review before deploy)

## Goal
Ensure every `.eyebrow` and `.tag` section/card heading uses a compact, rounded pill badge (`display: inline-block; width: fit-content; border-radius: 999px`) matching the DSA pill style—fixing both missing pill backgrounds and full-width horizontal stretching inside flex cards.

## Target Files
- `index.html`
- `grow.html`
- `contact.html`

## Changes Made
- Updated `.eyebrow` and `.tag` in `index.html`, `grow.html`, and `contact.html` with `display: inline-block; width: fit-content; padding: 5px 13px; border-radius: 999px;` and pillar-tinted subtle background/border via `color-mix`.

## Not Checked
- Not deployed to production yet.
