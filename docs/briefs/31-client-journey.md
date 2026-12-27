# 31. Client journey: "Your progress with us"

Status: proposed. Build after brief 30. Nothing is implemented.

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
