const {getDb}=require('./_db');
const {identity}=require('./_report-owner');
const {verifyAdminKey}=require('./_portal-auth');
const {advance,Problem}=require('./_engagements');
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
      await sql.begin(tx=>advance(tx,input,user));
      return reply(200,{success:true});
    }
    const q=event.queryStringParameters||{};
    const filter=String(q.stage||'');
    const term=String(q.search||'').trim().slice(0,90);
    const reference=/^SD-([0-9]+)$/i.exec(term)?.[1]||'';
    const search='%'+term+'%';
    const offset=Math.min(100000,Math.max(0,parseInt(q.offset,10)||0));
    const account=String(q.account||'').toLowerCase();
    const directory=await sql`SELECT e.email,coalesce(nullif(e.name,''),u.full_name,e.email) AS name,
      coalesce(e.organisation,u.org_name) AS organisation,e.domain,e.service,e.id,e.stage,e.revision,
      e.updated_at,e.client_id,e.renewal_on,e.target_date,e.accepted_terms-'scope' AS accepted_terms,e.quote->>'validUntil' AS expiry,
      CASE WHEN ${admin} THEN e.next_on END AS due,
      CASE WHEN ${admin} THEN e.assigned_to END AS consultant,
      (SELECT count(*) FROM engagement_scans l WHERE l.engagement_id=e.id) AS scans
      FROM engagements e LEFT JOIN grow_users u ON lower(u.email)=e.email
      WHERE ${admin} OR (e.email=${user} AND e.quote IS NOT NULL)
      ORDER BY e.updated_at DESC,e.id DESC`;
    if(q.summary==='1')return reply(200,{directory});
    // Account-wide events include private notes only for commercial staff.
    const history=admin&&account?await sql`SELECT h.engagement_id AS id,h.stage,h.actor,h.detail,h.internal,h.created_at AS date
      FROM engagement_events h JOIN engagements e ON e.id=h.engagement_id
      WHERE e.email=${account} ORDER BY h.created_at DESC,h.id DESC LIMIT 100`:[];
    const rows=await sql`SELECT e.*,u.full_name,u.org_name,m.approved_at,m.verified_at,m.next_run,m.notice,
      (SELECT json_agg(json_build_object('id',s.id,'score',s.summary_json->>'overall','ref',s.summary_json->>'reference','date',s.created_at) ORDER BY s.created_at DESC)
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
      const {brief,phone,assigned_to,urgency,next_on,source,...safe}=row;
      const item=admin?row:safe;
      item.name=row.name||row.full_name||row.email;
      item.organisation=row.organisation||row.org_name;
      return item;
    });
    return reply(200,{items,directory,history,more:rows.length>20});
  }catch(error){
    if(error instanceof Problem)return reply(error.status,{error:error.message});
    console.error('Engagement operation failed',error.code);
    return reply(500,{error:'Could not update the engagement. Refresh and retry.'});
  }
};
