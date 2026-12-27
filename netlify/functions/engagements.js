const {getDb}=require('./_db');
const {identity}=require('./_report-owner');
const {verifyAdminKey}=require('./_portal-auth');
const {advance,Problem}=require('./_engagements');
const {present,asArray,asObject}=require('./_assessment');
const reply=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'},body:JSON.stringify(data)});
exports.handler=async event=>{
  try{
    if(!['GET','POST'].includes(event.httpMethod))return reply(405,{error:'Method not allowed'});
    const sql=getDb();
    const admin=verifyAdminKey(event);
    const user=admin?null:await identity(sql,event);
    if(!admin&&!user)return reply(401,{error:'Please sign in.'});
    if(event.httpMethod==='POST'){
      const input=JSON.parse(event.body||'{}');
      const change=await sql.begin(tx=>advance(tx,input,user));
      // Delivery failure must never undo or duplicate a committed transition.
      const emailSent=await require('./_mail').notify(change);
      return reply(200,{success:true,emailSent});
    }
    return await workspace(sql,admin,user,event.queryStringParameters||{});
  }catch(error){
    if(error instanceof Problem)return reply(error.status,{error:error.message});
    console.error('Engagement operation failed',error.code);
    return reply(500,{error:'Could not update the engagement. Refresh and retry.'});
  }
};

// Accept a transaction for isolated workflow tests.
async function workspace(sql,admin,user,q){
  if(q.report){
    const scanId=String(q.report).trim();
    const [scan]=admin
      ?await sql`SELECT id,domain,seo_score,email_score,readiness_label,created_at,summary_json,checks_json FROM grow_scans WHERE id=${scanId}`
      :await sql`SELECT id,domain,seo_score,email_score,readiness_label,created_at,summary_json,checks_json FROM grow_scans
          WHERE id=${scanId} AND (lower(unlocked_by)=${user} OR EXISTS (
            SELECT 1 FROM engagement_scans l JOIN engagements e ON e.id=l.engagement_id
            WHERE l.scan_id=grow_scans.id AND e.email=${user}
          ))`;
    if(!scan)return reply(404,{error:'Report unavailable.'});
    const summary=asObject(scan.summary_json);
    return reply(200,{report:{
      scanId:scan.id,domain:scan.domain,seoScore:scan.seo_score,emailScore:scan.email_score,
      readinessLabel:scan.readiness_label,scannedAt:scan.created_at,summary,
      checks:asArray(scan.checks_json).map(c=>present(c,!summary.version))
    }});
  }
  const filter=String(q.stage||'');
  const term=String(q.search||'').trim().slice(0,90);
  const reference=/^SD-([0-9]+)$/i.exec(term)?.[1]||'';
  const search='%'+term+'%';
  const offset=Math.min(100000,Math.max(0,parseInt(q.offset,10)||0));
  const dirOffset=Math.min(100000,Math.max(0,parseInt(q.dirOffset,10)||0));
  const account=String(q.account||'').toLowerCase();
  const mode=q.mode||'overview';
  const pageSize=50;
  const today=sql`(now() AT TIME ZONE 'UTC')::date`;
  const visible=sql`(${admin} OR (e.email=${user} AND e.quote IS NOT NULL))`;
  const active=sql`(e.client_id IS NOT NULL AND e.stage<>'Closed')`;
  // The same expression drives counts, cards, profile and detail views.
  const pending=admin?sql`(e.stage<>'Closed' AND (
    e.stage IN ('Lead','Revision','Client','Renewed','Corrections','Renewal')
    OR (e.stage='Quotation' AND (e.quote->>'validUntil')::date <= ${today})
    OR (e.stage='Monitoring' AND (e.renewal_on IS NULL OR e.renewal_on<=${today}))
    OR (e.stage='Project' AND e.target_date<=${today})
    OR e.followup_on<=${today}))`
    :sql`(e.stage='Delivery' OR (e.stage='Quotation' AND (e.quote->>'validUntil')::date>=${today}))`;
  const [counts]=await sql`WITH totals AS (
    SELECT count(*) FILTER (WHERE ${pending})::int AS "actionRequired",
      count(*) FILTER (WHERE ${active})::int AS "activeServices"
    FROM engagements e WHERE ${visible}
  ), amounts AS (
    SELECT e.accepted_terms->>'currency' AS currency,sum((e.accepted_terms->>'amount')::numeric) AS total
    FROM engagements e WHERE ${visible} AND ${active}
      AND e.accepted_terms->>'term'='Monthly' AND e.accepted_terms->>'currency' IS NOT NULL
    GROUP BY 1
  ) SELECT totals.*,coalesce((SELECT json_object_agg(currency,total) FROM amounts),'{}'::json) AS "monthlyTotals"
    FROM totals`;
  const fields=sql`e.email,coalesce(nullif(e.name,''),u.full_name,e.email) AS name,
    coalesce(e.organisation,u.org_name) AS organisation,e.domain,e.service,e.id,e.stage,e.revision,
    e.updated_at,e.client_id,e.renewal_on,e.target_date,e.accepted_terms-'scope' AS accepted_terms,e.quote->>'validUntil' AS expiry,
    CASE WHEN ${admin} THEN e.followup_on END AS followup_on,
    CASE WHEN ${admin} THEN e.assigned_to END AS consultant,
    coalesce(${pending},false) AS pending`;
  const source=sql`engagements e LEFT JOIN grow_users u ON lower(u.email)=e.email`;
  let directory=[],directoryMore=false;
  if(mode==='services'&&admin){
    // Page by account so engagements belonging to one client never split across pages.
    const emails=await sql`SELECT e.email FROM ${source}
      WHERE concat_ws(' ',e.id,e.email,e.name,e.organisation,u.full_name,u.org_name,e.domain,e.service) ILIKE ${search}
      GROUP BY e.email ORDER BY max(e.updated_at) DESC,e.email LIMIT ${pageSize+1} OFFSET ${dirOffset}`;
    directoryMore=emails.length>pageSize;
    if(emails.length)directory=await sql`SELECT ${fields} FROM ${source}
      WHERE e.email IN ${sql(emails.slice(0,pageSize).map(x=>x.email))}
      ORDER BY e.updated_at DESC,e.id DESC`;
  }else if(mode!=='catalogue'){
    const limit=mode==='overview'?3:pageSize;
    const list=await sql`SELECT ${fields} FROM ${source}
      WHERE ${visible} AND ${mode==='services'?active:pending}
      ORDER BY e.updated_at DESC,e.id DESC LIMIT ${limit+1} OFFSET ${mode==='overview'?0:dirOffset}`;
    directoryMore=mode!=='overview'&&list.length>limit;
    directory=list.slice(0,limit);
  }
  const hub={counts,directory,directoryMore,pageSize};
  if(q.summary==='1')return reply(200,hub);
  const profile=admin&&account?await sql`SELECT ${fields},
    (SELECT json_agg(json_build_object('id',s.id,'version',s.summary_json->>'version','score',s.summary_json->>'overall','ref',s.summary_json->>'reference','date',s.created_at) ORDER BY s.created_at DESC)
      FROM engagement_scans l JOIN grow_scans s ON s.id=l.scan_id WHERE l.engagement_id=e.id) AS scans
    FROM ${source} WHERE e.email=${account} ORDER BY e.updated_at DESC,e.id DESC`:[];

  // Account-wide events include private notes only for commercial staff.
  const history=admin&&account?await sql`SELECT h.engagement_id AS id,h.stage,h.actor,h.detail,h.internal,h.created_at AS date
    FROM engagement_events h JOIN engagements e ON e.id=h.engagement_id
    WHERE e.email=${account} ORDER BY h.created_at DESC,h.id DESC LIMIT 100`:[];
  const rows=await sql`SELECT e.*,coalesce(${pending},false) AS pending,u.full_name,u.org_name,m.approved_at,m.verified_at,m.next_run,m.notice,
    (SELECT json_agg(json_build_object('id',s.id,'version',s.summary_json->>'version','score',s.summary_json->>'overall','ref',s.summary_json->>'reference','date',s.created_at) ORDER BY s.created_at DESC)
      FROM engagement_scans l JOIN grow_scans s ON s.id=l.scan_id WHERE l.engagement_id=e.id) AS scans,
    (SELECT json_agg(json_build_object('stage',h.stage,'actor',h.actor,'detail',h.detail,'date',h.created_at,'internal',h.internal) ORDER BY h.id DESC)
      FROM engagement_events h WHERE h.engagement_id=e.id AND (${admin} OR NOT h.internal)) AS events
    FROM engagements e LEFT JOIN grow_users u ON lower(u.email)=e.email
    LEFT JOIN grow_monitor m ON m.owner_email=e.email AND m.domain=e.domain
    WHERE (${admin} OR (e.email=${user} AND e.quote IS NOT NULL))
    AND (${account}='' OR e.email=${account})
    AND (${filter}='' OR e.stage=${filter})
    AND CASE WHEN ${reference}<>'' THEN e.id::text=${reference} ELSE concat_ws(' ',e.id,e.name,u.full_name,e.email,e.domain,e.service,e.organisation,CASE WHEN ${admin} THEN e.assigned_to END) ILIKE ${search} END
    ORDER BY e.updated_at DESC,e.id DESC LIMIT 21 OFFSET ${offset}`;
  const items=rows.slice(0,20).map(row=>{
    const {brief,phone,assigned_to,urgency,next_on,followup_on,source,...safe}=row;
    const item=admin?row:safe;
    item.name=row.name||row.full_name||row.email;
    item.organisation=row.organisation||row.org_name;
    return item;
  });
  return reply(200,{items,...hub,profile,history,more:rows.length>20});
}
exports.workspace=workspace;

exports.handler = require('./_guard').guardAdmin(exports.handler);
