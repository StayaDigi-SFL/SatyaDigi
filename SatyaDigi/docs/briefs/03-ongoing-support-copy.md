# Brief 03: Add Ongoing Care & Support copy to grow.html and index.html

Status: Done (implemented locally, awaiting owner review before deploy)

## Goal
Clarify the day-to-day ongoing support SatyaDigi provides to businesses after launch—covering **Site & Growth Ops**, **Account & Email Hygiene**, and **Rapid Incident Help**—without locking in a fixed SLA yet.

## Target Files
- `grow.html`
- `index.html`

## Changes Made
1. **`grow.html`**: Added a new `#support` (`Ongoing Care & Support`) 3-card band between `#security` and `#plans` covering:
   - **Site & Growth Ops**: Routine site updates, landing page tweaks, uptime and broken-link checks, plus ongoing SEO/AEO/GEO and ad adjustments.
   - **Account & Email Hygiene**: Team 2FA and access clean-up, SPF/DKIM/DMARC email deliverability checks, and verified backups so nothing is lost.
   - **Rapid Incident Help**: Quick help when something looks off—suspicious logins, phishing or impersonation emails, compromised social/ad accounts, or accidental site breakage—tracked in your client portal.
2. **`index.html`**:
   - Updated the `Maintain` step in `#secure` to specify day-to-day site updates, backup & email hygiene checks, client portal tracking, and quick help when something looks off.
   - Added a `Day-to-day site & security support` bullet to the `Grow + Protect` plan in `#plans`.

## Not Checked
- Not deployed to production (per `AGENTS.md`: do not deploy or publish without owner approval).
- Visual browser check was not run (Chrome remote debugging is not enabled).
