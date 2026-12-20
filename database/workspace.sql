-- Run after consultancy.sql. Existing engagements retain their history.
BEGIN;
ALTER TABLE engagements
  DROP CONSTRAINT IF EXISTS engagements_stage_check,
  ADD COLUMN IF NOT EXISTS periods jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS proposals jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS target_date date,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_terms jsonb,
  ADD COLUMN IF NOT EXISTS feedback text;
ALTER TABLE engagements ADD CONSTRAINT engagements_stage_check CHECK(stage IN
 ('Lead','Quotation','Revision','Client','Renewed','Project','Delivery','Corrections','Monitoring','Renewal','Closed'));
UPDATE engagements SET proposals=jsonb_build_array(quote)
  WHERE quote IS NOT NULL AND proposals='[]';
UPDATE engagements SET accepted_terms=quote WHERE accepted_terms IS NULL AND
  stage IN ('Client','Project','Delivery','Monitoring','Renewal') AND client_id IS NOT NULL AND revision>0;
UPDATE engagements SET stage='Revision' WHERE stage='Lead' AND quote IS NOT NULL;
UPDATE engagements SET stage='Renewed' WHERE stage='Client' AND quote->>'renewal'='true';
COMMIT;
