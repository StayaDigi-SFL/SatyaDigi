# 33. Keywords and search titles for satyadigi.com

Status: stage 1 applied locally on 2026-12-31 (titles, descriptions, and the opening paragraph of the chain-of-custody and mobile forensics pages; the Section 63 opening was already an answer). test-discovery.js passed. Not deployed and not viewed in a browser. Owner has not confirmed the country wording for stage 2.

## Baseline (Search Console, web search, export labelled last 3 months)
- Small sample: 17 clicks and 193 impressions by device. Treat every figure as an early signal.
- India: 16 clicks, 98 impressions. United States: 1 click, 37. United Kingdom: 0 clicks, 1 (position 62). Australia and New Zealand: none listed.
- Home page: 15 clicks from 65 impressions.
- `/guides/chain-of-custody-hashes`: 48 impressions, position 9.4, no clicks.
- `/services/mobile-forensics`: 19 impressions, position 5.8, no clicks.
- `/guides/section-63-bsa-2023`: 13 impressions, position 3.1, no clicks.
- Grow and Secure pages: two impressions or fewer each.

## Stage 1: titles and descriptions
Rewrite each description to match its title and the page. UK spelling.

| Page | Proposed title |
|---|---|
| `/` | Websites, SEO and Email Security for Small Businesses \| SatyaDigi |
| `/grow` | Small Business Website Design and SEO \| SatyaDigi |
| `/grow/website-development` | Small Business Website Design and Redesign \| SatyaDigi |
| `/grow/seo-services` | SEO Services for Small Businesses \| SatyaDigi |
| `/secure` | Email and Account Security for Small Businesses \| SatyaDigi |
| `/tools/website-health` | Free Website Health Check \| SatyaDigi |
| `/tools/email-security` | Free Online Email Security Check \| SatyaDigi |
| `/guides/chain-of-custody-hashes` | Chain of Custody and Hash Values for Digital Evidence |
| `/services/mobile-forensics` | Mobile Forensics India: Phone and WhatsApp Evidence |
| `/guides/section-63-bsa-2023` | Section 63 BSA Certificate Guide (Replaces 65B) |

For the three India pages, the first paragraph should answer the main question in two or three sentences.

## Stage 2: page content and links
- Use each page's main phrase in its main heading and first paragraph, written naturally.
- On Grow and Secure pages, say once that the business is UK-based and works remotely with clients in India, the US, Australia and New Zealand. Owner to confirm.
- Link from the home page and related guides to `/tools/website-health` and `/tools/email-security`, using descriptive link text.
- Review overlapping pages before adding keywords: `/tools/seo-checker` with `/grow/seo-ai-visibility-checker`, and `/tools/dmarc-checker` and `/tools/spf-checker` with `/grow/dmarc-spf-dkim-checker`. Give each its own purpose, or merge with a redirect.

## Behind the scenes
- Allowed: titles, descriptions, structured data that matches the visible page, honest image descriptions.
- Not allowed: hidden text, keyword lists, country names stuffed into code. Do not add a `keywords` meta tag; Google ignores it.
- Keep `areaServed` accurate. Forensic pages stay India. It is not a ranking shortcut.
- No `hreflang` while there is one English version of each page.

## Later: country pages
Only when there is real local content, such as prices in local currency, local privacy law or local work. Copies that differ only by country name are not to be made.

## Outside the site (owner)
- Ask genuine partners and directories in the UK, Australia and New Zealand to link to the site.
- Set up a Google Business Profile only if the business meets Google's eligibility rules.

## Done when
- Approved titles and descriptions are live and each is unique.
- `node scripts/test-discovery.js` passes.
- Search Console is compared again after 28 and 90 days, by country and page, with branded searches separate.
