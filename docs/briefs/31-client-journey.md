# 31. Client journey: "Your progress with us"

Status: client view implemented locally on 2026-12-28, not deployed.

## Client view (workspace)
- **Since you joined:** join date, scans run, domains, projects.
- **Growth:** first score against latest, per category and domain, with a line over time.
- **Timeline:** joined, first scan, enquiry, quote, work started, delivered, follow-up scan, renewal.
- **Next step:** one suggested action from the latest report.

## Admin view
The same timeline per client, plus internal notes and stage.

## Data
Mostly exists: `grow_users.created_at`, `grow_scans` (scores by date), `engagement_events` (stages; hide `internal` rows from clients), `grow_monitor`. No new tracking cookies or behaviour tracking.

## Rules
- Show real recorded scores only. Compare only scans made with the same method version.
- Say when there is too little history instead of drawing a trend.
- Scores are not rankings or traffic; never present them as such.
- Keep forensic engagements out of this view.

## Done when
A test account with three scans and one project shows the correct timeline and trend, and a new account shows a clear empty state.

## Implemented (2026-12-28)
"Your progress with us" on the workspace dashboard: join date, scan and website counts, first-to-latest score per website (same method version only), and a timeline of joining, scans and project stages. Checked with example data only. Not built: admin timeline, suggested next step (the dashboard's existing findings cover part of it).
