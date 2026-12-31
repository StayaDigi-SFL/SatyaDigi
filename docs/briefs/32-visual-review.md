# 32. Visual review section in the assessment report

Status: proposed, waiting for owner approval. Nothing built.

## Why
The readiness score covers public website and DNS checks. It does not cover how a site looks or how easy it is to buy or enquire. A site can score 80 and still have text that is hard to read.

## What
An optional "Visual review" section, written by a person, attached to one scan.

- Reviewer and review date.
- Screen sizes looked at (for example phone and desktop).
- One thing that works well.
- Up to five findings, each with: where it is, what we saw, why it matters, suggested change.

No screenshots in this version.

## Where
- **Admin:** a form on the scan, next to the existing private plan (`client_plan`, saved in `netlify/functions/portal-scans.js`). Follow the same access rules.
- **Report:** `assets/assessment.js`, after the findings and before the recommended next step.
- **Database:** a nullable `visual_review` JSON column on `grow_scans`, added by a new script in `database/`.

This brief allows changes to those parts. Ask the owner before running the script on any hosted database.

## Rules
- Label it as a reviewer's opinion, separate from the automated checks.
- It does not change the score, category scores, counts or method version.
- No automated or AI-generated design scoring.
- No claims about sales, conversion or rankings.
- Show it only to the report owner and admins, never on a shared link.
- Show nothing when there is no review.
- Escape all entered text. Limit each field to 500 characters.
- A new scan starts with no review. Do not copy the old one.

## Done when
- A test admin can add, edit and remove a review.
- The test report owner sees it, on a phone width too.
- A shared link, another user and a scan without a review show nothing new.
- The score is identical before and after adding a review.

## Ask the owner
- Is the review free with the report, or part of a paid service?
- Should it appear in the printed or saved copy of the report?

## Meanwhile
The existing private plan field can hold a short written review with no code change. It takes the place of the recommended next step on that report, so include the next step in the text.
