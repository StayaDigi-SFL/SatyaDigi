# 30. User and admin details, GDPR consent, deletion

Status: proposed, waiting for owner answers. Nothing is implemented.

This builds the tools. It does not by itself make the business GDPR compliant; have the privacy wording and retention periods checked. Never describe this as "certification".

## Gaps today
- Google sign-in creates an account without showing terms or recording acceptance (`_grow-users.js`).
- `contact.html` has no consent checkbox. `submit-query.js` stores `dpdpa_consent = true` for security-audit enquiries all the same.
- `privacy.html` offers access and deletion, but only by email; there is no export or delete tool.
- Admin is one shared key per area: no named admins and no record of which person did what.

## Build
1. **User profile:** name, business, domain, type (exists), plus phone (optional), country, time zone.
2. **Consent record:** one append-only table: person, purpose (terms, privacy notice, digest, alerts, analytics), granted or withdrawn, exact wording version, time, source. Marketing boxes start unticked.
3. **Capture points:** first sign-in, contact form, account settings.
4. **Your data:** download as a file; request account deletion, with an email confirmation and a cooling-off period (proposed: 14 days).
5. **Deletion:** remove profile, scans, reports and sign-in tokens. Keep invoices and consent records as long as law requires. **Never auto-delete forensic case files or evidence**; those follow the engagement and any legal hold.
6. **Admin users:** named accounts with roles (owner, staff, forensics), individual sign-in, activity log. Replaces the shared keys.

## Owner questions
- Where are your clients: UK, India, both, elsewhere?
- Retention periods for enquiries, scans and accounts?
- Who needs admin access today?
- Have you registered with the UK ICO, or checked whether you must?

## Done when
A test user can accept, change and withdraw consent, export their data and delete the account; forensic records are untouched.
