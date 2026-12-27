# 29. Email communication, sign-up to account deletion

Status: proposed, waiting for owner answers. Nothing is implemented.

## Today
- `netlify/functions/_mail.js` sends through Postmark, but mail is off on the live site.
- Code exists for: sign-in link, portal invite, project stage updates. Nothing else sends.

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

## Owner steps (an agent must not do these)
1. Create a Postmark account (or name another provider).
2. Add its DKIM and Return-Path DNS records for satyadigi.com.
3. Set `SD_MAIL_ENABLED=yes`, `SD_MAIL_FROM`, `POSTMARK_SERVER_TOKEN` in Vercel.
4. DMARC: the record is `p=none` today. Once reports show all senders pass, change `_dmarc.satyadigi.com` to `v=DMARC1; p=quarantine; rua=mailto:info@satyadigi.com`.

## Questions
- Postmark, or another provider?
- Sender address and the address that receives enquiry alerts?

## Done when
Each row sends once in a test with a stand-in provider, and the owner has received a real welcome and a real enquiry alert.
