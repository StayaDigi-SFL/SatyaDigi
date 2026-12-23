# Digital Health Assessment · local implementation

The application uses the existing Netlify handlers and Postgres. The sample uses a fictional domain and simulated HTTP and DNS responses. No public site or mail provider is required to run the scoring tests.

Run `node --test docs/assessment.test.cjs` from the repository root. Regenerate the price index with `python3 docs/catalogue.py` when changing offers.

## Data and access

Use an isolated development database. Apply grow-scanner-schema.sql, grow-phase2-schema.sql, grow-phase3-schema.sql, grow-users-schema.sql and grow-health.sql from database/ in that order. The portfolio and admin screens also require the existing client and query schemas.

The report owner can create seven-day links and revoke all existing links for the report. Shared responses omit the previous assessment, owner email and private plan. The public reference check returns domain, date, methodology and overall score. It does not validate file contents. A downloaded PDF cannot be revoked.

In Grow Leads, mark a signed-in engagement Converted after confirming payment outside this application. Save, refresh the list and publish the private plan. It is available on the original owner’s report and omitted from print and shared views. A later assessment compares matched checks with the previous assessment for the same owner and domain. A score delta requires the same scoring version and comparable check coverage.

## Optional monthly review

The customer requests a TXT challenge from assessment history and verifies the published value. After confirming the managed engagement, staff can approve monitoring from Grow Leads. Approval and every monthly reassessment require a successful verification. Customers can stop monitoring in the portal.

The private job is netlify/functions/_monthly.js. It has no HTTP handler. A daily worker with SD_MONTHLY_ENABLED=yes runs it with Node, using the same development database settings as the scanner. It claims up to ten due rows at a time and records changes and retries in the client portal. It does not send alert emails. No scheduler is enabled by default.

Only the temporary test database was exercised. No production migration, deployment, live DNS change, external message or scheduled run was performed.
