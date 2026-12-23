-- Only restore a legacy follow-up if an assignment event confirms it.
BEGIN;
ALTER TABLE engagements ADD COLUMN IF NOT EXISTS followup_on date;
UPDATE engagements e SET followup_on = e.next_on
  WHERE e.followup_on IS NULL AND e.next_on IS NOT NULL AND e.assigned_to IS NOT NULL
    AND e.stage <> 'Closed' AND (
      SELECT position(' · Follow up ' || to_char(e.next_on,'YYYY-MM-DD') || ' · ' IN h.detail)>0
      FROM engagement_events h WHERE h.engagement_id=e.id AND h.internal AND h.actor='Consultant'
      ORDER BY h.id DESC LIMIT 1
    );
UPDATE engagements SET followup_on=NULL WHERE stage='Closed' AND followup_on IS NOT NULL;
COMMIT;
