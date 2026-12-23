-- Apply after grow-health, grow-phase3 and grow-users. No forensic tables are touched.
BEGIN;
CREATE TABLE IF NOT EXISTS commercial_clients (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK(email=lower(email)),
  name text NOT NULL, organisation text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS engagements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source text NOT NULL, email text NOT NULL CHECK(email=lower(email)), name text NOT NULL DEFAULT '',
  organisation text, phone text, domain text, service text NOT NULL, brief text, urgency text,
  client_id bigint REFERENCES commercial_clients(id),
  stage text NOT NULL DEFAULT 'Lead' CHECK(stage IN ('Lead','Quotation','Client','Project','Delivery','Monitoring','Renewal','Closed')),
  assigned_to text, next_on date, quote jsonb, project text, delivery text, renewal_on date,
  revision int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS engagement_owner ON engagements(email,updated_at DESC);
CREATE INDEX IF NOT EXISTS engagement_stage ON engagements(stage,next_on);
CREATE TABLE IF NOT EXISTS engagement_scans (
  scan_id text PRIMARY KEY REFERENCES grow_scans(id), engagement_id bigint NOT NULL REFERENCES engagements(id)
);
CREATE INDEX IF NOT EXISTS engagement_scan_parent ON engagement_scans(engagement_id);
CREATE TABLE IF NOT EXISTS engagement_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, engagement_id bigint NOT NULL REFERENCES engagements(id),
  stage text NOT NULL, actor text NOT NULL, detail text NOT NULL, internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS engagement_timeline ON engagement_events(engagement_id,id);

-- Attach only a verified unlock, never a typed email or an anonymous visit.
CREATE OR REPLACE FUNCTION link_grow_assessment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE contact text:=lower(NEW.unlocked_by); target bigint; person text; org text;
BEGIN
  IF contact IS NULL OR contact='' OR EXISTS(SELECT FROM engagement_scans WHERE scan_id=NEW.id) THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(contact),hashtext(NEW.domain));
  SELECT id INTO target FROM engagements WHERE email=contact AND domain=NEW.domain AND stage<>'Closed'
    ORDER BY updated_at DESC,id DESC LIMIT 1;
  IF target IS NULL THEN
    SELECT full_name,org_name INTO person,org FROM grow_users WHERE email=contact;
    INSERT INTO engagements(source,email,name,organisation,domain,service,created_at)
      VALUES('Scanner',contact,coalesce(person,''),org,NEW.domain,'Digital health assessment',NEW.created_at) RETURNING id INTO target;
    INSERT INTO engagement_events(engagement_id,stage,actor,detail,created_at)
      VALUES(target,'Visitor','Website',coalesce(NEW.summary_json->>'entry','Domain scanner'),NEW.created_at);
  END IF;
  INSERT INTO engagement_scans VALUES(NEW.id,target);
  INSERT INTO engagement_events(engagement_id,stage,actor,detail,created_at)
    VALUES(target,'Scanner','Assessment',coalesce(NEW.summary_json->>'reference',NEW.id)||' · '||NEW.domain,NEW.created_at);
  IF NOT EXISTS(SELECT FROM engagement_events WHERE engagement_id=target AND stage='Lead') THEN
    INSERT INTO engagement_events(engagement_id,stage,actor,detail) VALUES(target,'Lead','Website','Report unlocked by verified account');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS assessment_journey ON grow_scans;
CREATE TRIGGER assessment_journey AFTER UPDATE OF unlocked_by ON grow_scans
  FOR EACH ROW WHEN (OLD.unlocked_by IS NULL AND NEW.unlocked_by IS NOT NULL) EXECUTE FUNCTION link_grow_assessment();
-- Mirror approval changes only. Never start monitoring from a quotation.
CREATE OR REPLACE FUNCTION log_monitoring_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE account text; site text; message text;
BEGIN
  IF TG_OP='DELETE' THEN
    account:=OLD.owner_email; site:=OLD.domain; message:='Monitoring stopped';
  ELSE
    account:=NEW.owner_email; site:=NEW.domain;
    IF TG_OP='INSERT' THEN message:='Monitoring requested';
    ELSIF OLD.approved_at IS NULL AND NEW.approved_at IS NOT NULL THEN message:='Monthly monitoring approved';
    ELSIF OLD.verified_at IS NULL AND NEW.verified_at IS NOT NULL THEN message:='Domain ownership verified';
    ELSE RETURN NULL;
    END IF;
  END IF;
  INSERT INTO engagement_events(engagement_id,stage,actor,detail)
    SELECT id,stage,'Grow monitoring',message FROM engagements
    WHERE email=lower(account) AND domain=site AND stage<>'Closed';
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS monitoring_journey ON grow_monitor;
CREATE TRIGGER monitoring_journey AFTER INSERT OR UPDATE OF approved_at,verified_at OR DELETE ON grow_monitor
  FOR EACH ROW EXECUTE FUNCTION log_monitoring_change();
COMMIT;
