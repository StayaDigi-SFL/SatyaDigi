# 29. Email communication, sign-up to account deletion

Status: live. On 2026-12-31 the owner reported setup updated, and the live public-config showed email access on. A real delivery (welcome, acknowledgement, alert) is not yet confirmed.

## Where things are
- All wording: `netlify/functions/_emails.js`. Samples: `mockups/email-samples.html`.
- Connected: welcome, sign-in link, portal invite, report ready (first report per website), enquiry received, new enquiry alert, project stage change, monthly check ready.
- Written only, no trigger yet: monthly digest (needs recorded opt-in and unsubscribe), setting-changed alert, export ready, deletion requested/completed/alert (brief 30).
- Tests: `scripts/test-emails.js`, stand-in provider. No real email has been sent.

## Emails to have
| When | To | Notes |
|---|---|---|
| First sign-in | user | welcome, what is stored, privacy link |
| Sign-in link | user | exists |
| Portal invite | client | exists |
| Report ready | user | link only, no findings in the email |
| Enquiry received | user | acknowledgement with reference |
| New enquiry | owner | first to build |
| Project stage change | client | exists |
| Monthly readiness digest | user | only if opted in |
| Domain or DNS alert | user | only if opted in |
| Data export ready | user | from brief 30 |
| Deletion requested, then completed | user and owner | from brief 30 |

## Rules
- Service emails need no opt-in. Digest and marketing need a recorded opt-in and a one-click unsubscribe.
- No forensic case details in any email.
- A failed send never undoes the action that triggered it.

## Owner setup, in order (an agent must not do these)
1. Create an account at postmarkapp.com and a "server" in it.
2. Add `satyadigi.com` as a sending domain. Copy the DKIM and Return-Path records into Hostinger DNS. Leave the existing MX and SPF records as they are.
3. Request account approval. Until approved, Postmark limits who you can send to.
4. In Vercel, Production environment variables: `SD_MAIL_ENABLED=yes`, `SD_MAIL_FROM=info@satyadigi.com`, `SD_ALERT_TO=` (your inbox for enquiries, defaults to info@), `SD_PUBLIC_URL=https://satyadigi.com`, `POSTMARK_SERVER_TOKEN` (paste it yourself).
5. Deploy. Turning mail on also shows the "email me a sign-in link" option on the site.
6. Send yourself a contact message: you should get both an acknowledgement and an alert.
7. Add Postmark to the privacy page as a provider that processes email addresses.
8. Later, once delivery reports look right: change `_dmarc.satyadigi.com` to `v=DMARC1; p=quarantine; rua=mailto:info@satyadigi.com`.

## Done when
The owner has received a real welcome, enquiry acknowledgement and enquiry alert.
