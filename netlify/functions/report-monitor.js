const {randomUUID}=require('crypto');
const dns=require('dns').promises;
const {getDb}=require('./_db');
const {identity}=require('./_report-owner');
const {verifyAdminKey}=require('./_portal-auth');
const json=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(data)});
async function verified(domain,challenge){
  const rows=await dns.resolveTxt('_satyadigi.'+domain).catch(()=>[]);
  return rows.some(r=>r.join('')===challenge);
}
exports.verified=verified;
exports.handler=async event=>{
  if(event.httpMethod!=='POST')return json(405,{});
  try{
    const sql=getDb();
    const {domain,action,email}=JSON.parse(event.body||'{}');
    const admin=action==='approve' && verifyAdminKey(event);
    const owner=admin?String(email).toLowerCase():await identity(sql,event);
    if(!owner)return json(401,{error:'Sign in to manage monitoring.'});
    const [record]=await sql`SELECT domain FROM grow_scans WHERE domain=${domain} AND lower(unlocked_by)=${owner} LIMIT 1`;
    if(!record)return json(403,{error:'An unlocked assessment is required.'});
    if(action==='stop'){
      await sql`DELETE FROM grow_monitor WHERE owner_email=${owner} AND domain=${domain}`;
      return json(200,{message:'Monitoring stopped.'});
    }
    if(action==='request'){
      await sql`INSERT INTO grow_monitor(owner_email,domain,challenge) VALUES(${owner},${domain},${'sd-verify='+randomUUID()}) ON CONFLICT DO NOTHING`;
    }
    const [row]=await sql`SELECT * FROM grow_monitor WHERE owner_email=${owner} AND domain=${domain}`;
    if(!row)return json(200,{message:'No monitoring requested.'});
    if(action==='verify'||admin){
      if(!await verified(domain,row.challenge))return json(409,{error:'Ownership record not confirmed. Check the record and retry later.'});
      await sql`UPDATE grow_monitor SET verified_at=NOW(),approved_at=CASE WHEN ${admin} THEN NOW() ELSE approved_at END,
        next_run=CASE WHEN ${admin} THEN NOW() ELSE next_run END WHERE domain=${domain} AND owner_email=${owner} AND challenge=${row.challenge}`;
      return json(200,{message:admin?'Monthly monitoring approved.':'Ownership confirmed. Monitoring requires managed plan approval.'});
    }
    return json(200,{message:row.approved_at?'Monthly monitoring approved.':row.verified_at?'Ownership verified. Awaiting plan approval.':'Add a TXT record at _satyadigi.'+domain+' with value '+row.challenge});
  }catch{return json(500,{error:'Monitoring unavailable.'});}
};

exports.handler = require('./_guard').guardAdmin(exports.handler);
