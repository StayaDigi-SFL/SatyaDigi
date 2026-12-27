# 27. Login and free-scan flow

Status: implemented locally on 2026-12-28, not deployed.

Changed: `client.html` (Google sign-in first, shown only when the button is available; managed clients below) and the note under the `grow/scan.html` form. Checked with a stand-in Google setting on desktop and mobile; hosting, launch and discovery tests passed. Not checked: a real Google sign-in, the scan page note in a browser.

## Current flow (checked 2026-12-28)
1. `/grow/scan`: anyone scans without signing in and sees scores and top findings. The email field is optional.
2. Full report: needs Google sign-in (`auth-request-link.js`, `report-unlock.js`). Email links are off on the live site (`emailAccess: false`).
3. Nav "Login" opens `/client.html`, which serves two audiences: managed clients (email and password, invite only) and free-scan users (Google).

Live site: `GOOGLE_CLIENT_ID` is set and the Google button renders on `/client`. A real Google sign-in has not been tested.

## Problems
- `/client.html` says "Authorised access only" and "Need access? Contact info@satyadigi.com" above the Google button, so free-scan users think they need an admin.
- If a visitor types one email in the scan form and signs in with a different Google account, `report-unlock.js` refuses with "Use the email associated with this report."

## Proposed changes
1. `client.html`: Google button first, under "Ran a free scan? Sign in with Google to see your reports." Email and password below, under "Managed clients (invite only)". Remove the "Need access?" line from the Google area.
2. `grow/scan.html`: under the email field, say "Use the same email you will sign in with."
3. No change to the scan itself: visitors can still scan and leave.

## Done when
- A new visitor can tell from `/client.html` that Google sign-in is open to them.
- A real Google sign-in on the live site reaches the dashboard (owner to test).
