# Consultancy workflow

## Installation

Apply database/consultancy.sql to DATABASE_URL after the Grow phase 1–3, health and user schemas. Run node scripts/test-engagements.js against a migrated local test database. The test rolls back its own rows. Existing scans and enquiries stay in their current systems. The trigger handles new verified unlocks. No bulk migration runs.

Set COMMERCIAL_ADMIN_PASSWORD for /sd-ops-8f4k2m/dsa.html, DSA operations, Grow leads and monitoring approval. Set a different ADMIN_PASSWORD for the forensic console. Rotate the former shared password before rollout and issue the new secrets separately. Both consoles use shared staff credentials within their own area. Events identify a role, not an individually authenticated operator. The tables share a database connection. Restrict database access accordingly.

Keep CLIENT_PORTAL_JWT_SECRET configured and set URL to the trusted site origin. Email sign-in requires RESEND_API_KEY and the configured verified sender. Workspace links expire after 30 minutes and work once. Existing report links remain scoped to the assessment.

## Operating the workspace

- Open Engagements or follow an SD reference from Grow Leads. The visitor entry records where a scan or enquiry began. Anonymous page views are not tracked.
- Grow, Secure and technical review requests enter the commercial queue. Investigate and unclassified requests remain in restricted intake. An unverified form submission cannot append to a verified assessment.
- Assign a follow-up and private note. Check the recipient's email before publishing a quote. Each person signed in with that email can see their proposals and public events under /client.html#work. Notify the recipient separately. Publishing does not send email or collect payment.
- A client can request changes or accept. Acceptance creates or reuses a commercial client by email. This is separate from issuing DSA audit credentials. Start work, post updates and provide delivery instructions. Do not put secrets or forensic evidence in the timeline.
- Client confirmation opens aftercare. Domain monitoring requires a separate ownership check and managed plan approval. Review dates are manual follow-ups. A renewal requires a fresh quotation and acceptance. Ending an engagement does not cancel an independent monitoring plan.
