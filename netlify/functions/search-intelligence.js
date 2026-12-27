const {verifyAdminKey}=require('./_portal-auth');
const {getDb}=require('./_db');
const reply=(statusCode,value)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'},body:JSON.stringify(value)});
exports.handler=async event=>{
  if(event.httpMethod!=='GET')return reply(405,{error:'Read only'});
  if(!verifyAdminKey(event))return reply(401,{error:'Commercial sign-in required'});
  try{
    const sql=getDb();
    const rawDays=String(event.queryStringParameters?.days||'30').toLowerCase();
    const days=rawDays==='all'?null:([7,30,90].includes(Number(rawDays))?Number(rawDays):30);
    const windowSql=days?sql`s.created_at>=now()-make_interval(days=>${days})`:sql`true`;

    const [totals]=await sql`SELECT
      count(*)::int AS scans,
      count(s.unlocked_by)::int AS unlocks,
      count(distinct s.domain)::int AS unique_domains,
      coalesce(round(avg(s.seo_score))::int,0) AS avg_seo,
      coalesce(round(avg(s.email_score))::int,0) AS avg_email,
      count(distinct e.id) FILTER (WHERE e.quote IS NOT NULL)::int AS quoted,
      count(distinct e.id) FILTER (WHERE e.client_id IS NOT NULL)::int AS converted
      FROM grow_scans s
      LEFT JOIN engagement_scans l ON l.scan_id=s.id
      LEFT JOIN engagements e ON e.id=l.engagement_id
      WHERE ${windowSql}`;

    const sources=await sql`SELECT coalesce(nullif(s.summary_json->>'entry',''),'Unspecified') AS source,
      count(*)::int AS scans, count(s.unlocked_by)::int AS unlocks,
      coalesce(round(avg(s.seo_score))::int,0) AS avg_seo,
      coalesce(round(avg(s.email_score))::int,0) AS avg_email,
      count(distinct e.id) FILTER (WHERE e.quote IS NOT NULL)::int AS quoted,
      count(distinct e.id) FILTER (WHERE e.client_id IS NOT NULL)::int AS converted
      FROM grow_scans s LEFT JOIN engagement_scans l ON l.scan_id=s.id
      LEFT JOIN engagements e ON e.id=l.engagement_id
      WHERE ${windowSql}
      GROUP BY 1 ORDER BY scans DESC,source`;

    const readiness=await sql`SELECT coalesce(nullif(s.readiness_label,''),'Unknown') AS label,
      count(*)::int AS scans, count(s.unlocked_by)::int AS unlocks,
      count(distinct e.id) FILTER (WHERE e.client_id IS NOT NULL)::int AS converted
      FROM grow_scans s LEFT JOIN engagement_scans l ON l.scan_id=s.id
      LEFT JOIN engagements e ON e.id=l.engagement_id
      WHERE ${windowSql}
      GROUP BY 1 ORDER BY scans DESC,label`;

    const recent=await sql`SELECT s.id, s.domain,
      coalesce(nullif(s.summary_json->>'entry',''),'Unspecified') AS source,
      s.seo_score, s.email_score, s.readiness_label,
      (s.unlocked_by IS NOT NULL) AS unlocked,
      coalesce(e.stage,'Scan only') AS stage,
      (e.quote IS NOT NULL) AS has_quote,
      (e.client_id IS NOT NULL) AS converted,
      s.created_at
      FROM grow_scans s LEFT JOIN engagement_scans l ON l.scan_id=s.id
      LEFT JOIN engagements e ON e.id=l.engagement_id
      WHERE ${windowSql}
      ORDER BY s.created_at DESC LIMIT 50`;

    return reply(200,{days:days||'all',generatedAt:new Date().toISOString(),totals,sources,readiness,recent});
  }catch{return reply(503,{error:'Scan reporting is unavailable. Check the workspace schema and database connection.'});}
};

exports.handler = require('./_guard').guardAdmin(exports.handler);
