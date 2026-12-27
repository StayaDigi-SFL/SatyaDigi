# Homepage animation: Secure and Investigate stages

Status: Implemented locally in `assets/hero-stages.js`. Owner approved the mockup. Fingerprint sits on a glass sphere. Not checked: a real phone, Safari, frame rate on a visible screen, reduced-motion view.

## Problem (seen at 1280 × 800)
- **Grow** (glass globe) works. Keep it unchanged.
- **Secure** is a faint dotted outline. It has no solid body or depth, the bottom tip bunches into small loops, and nothing shows "email" or "domain".
- **Investigate** is nested ovals with scattered dark dots. It reads as a target or wood grain, not a fingerprint.

## One visual language
Both new stages use the globe's materials: dark glass body, gold detail, soft rim light, one orbiting point of light. One idea per stage, readable in two seconds.

## Secure: "Protect your domain"
- A solid glass shield, lit like the globe, with a simple envelope in gold at its centre.
- Small points of light travel towards it. Genuine ones pass in; others stop at the edge and fade.
- Three small labels light in turn: SPF, DKIM, DMARC.
- The motion is an illustration. It must not suggest that all bad mail is blocked.

## Investigate: "Trace the evidence"
- A clear fingerprint with real ridge flow (a loop pattern with breaks and forks), not concentric ovals.
- A glass magnifying lens moves slowly across it. Under the lens the ridges are brighter and sharper.
- Three points found by the lens join into a short line labelled "Collect · Preserve · Report".
- No invented hashes, case numbers, names or times.

Other options if the owner prefers: a glass phone whose data lays out into a timeline, or a sealed evidence cube.

## Transitions
Globe dots gather into the shield, then into the fingerprint ridges, as now. Labels appear only once a shape has settled.

## Build notes
- New modules beside `assets/glass-globe.js`, for example `glass-shield.js` and `glass-lens.js`. Changes to `assets/gold-art.js` only where the shapes are defined.
- Add new files to `public-files.json`.
- Reduced motion and short screens: show the finished still of each stage.
- No new libraries.

## Done when
- Each stage is recognisable from a still screenshot without reading the heading.
- Checked at mobile and desktop widths, with smooth scrolling and no console errors.
- Hosting and discovery tests pass.

## Follow-up: smoother transitions (2026-12-28)
The owner found the changes abrupt on the live site. Each shape now rests for less of the scroll, old and new shapes overlap, the story section is longer (320vh) and the scroll follow is softer. The headline and copy now fade out and in between stages. Checked in the desktop pane only, not on a phone. The owner approved deploying it the same day.
