const {verifyAdminKey}=require('./_portal-auth');
const {getDb}=require('./_db');
const reply=(statusCode,value)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'},body:JSON.stringify(value)});
exports.handler=async event=>{
  if(event.httpMethod!=='GET')return reply(405,{error:'Read only'});
  if(!verifyAdminKey(event))return reply(401,{error:'Commercial sign-in required'});
  try{
    const sql=getDb();
    const sources=await sql`SELECT coalesce(nullif(s.summary_json->>'entry',''),'Unspecified') AS source,
      count(*)::int AS scans, count(s.unlocked_by)::int AS unlocks,
      count(distinct e.id) FILTER (WHERE e.quote IS NOT NULL)::int AS quoted,
      count(distinct e.id) FILTER (WHERE e.client_id IS NOT NULL)::int AS converted
      FROM grow_scans s LEFT JOIN engagement_scans l ON l.scan_id=s.id
      LEFT JOIN engagements e ON e.id=l.engagement_id
      WHERE s.created_at>=now()-interval '30 days'
      GROUP BY 1 ORDER BY scans DESC,source`;
    return reply(200,{sources});
  }catch{return reply(503,{error:'Scan reporting is unavailable. Check the workspace schema and database connection.'});}
};
