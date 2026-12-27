// Consent history, data download, deletion requests and the client journey.
// Commercial database only: forensic records are never read or changed here.
const {asObject}=require('./_assessment');
const VERSION='2026-12-28';
const COOLING_DAYS=14;
// The exact words shown beside each choice. Change VERSION when any of them changes.
const WORDING={
  terms:'By signing in you accept the Terms and the Privacy Policy.',
  enquiry:'I agree SatyaDigi may use these details to reply to my enquiry, as described in the Privacy Policy.',
  alerts:'Domain and DNS alert emails',
  digest:'Monthly readiness digest'
};

// Same statements as database/accounts.sql. The host does not ship .sql files.
const SCHEMA=[
`CREATE TABLE IF NOT EXISTS sd_consents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL, purpose text NOT NULL, granted boolean NOT NULL,
  wording text NOT NULL, version text NOT NULL, source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
`CREATE INDEX IF NOT EXISTS sd_consents_email ON sd_consents(email, created_at)`,
`CREATE TABLE IF NOT EXISTS sd_deletion_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL, cancelled_at timestamptz, completed_at timestamptz
)`,
`CREATE UNIQUE INDEX IF NOT EXISTS sd_deletion_open ON sd_deletion_requests(email)
  WHERE cancelled_at IS NULL AND completed_at IS NULL`,
];
let ready=null;
async function ensureSchema(sql){
  if(process.env.SD_SCHEMA_MANAGED==='yes')return;
  if(!ready)ready=(async()=>{for(const statement of SCHEMA)await sql.unsafe(statement);})()
    .catch(error=>{ready=null;throw error;});
  return ready;
}

// Returns false instead of failing the action the person was taking.
async function recordConsent(sql,{email,purpose,granted=true,source}){
  try{
    await ensureSchema(sql);
    await sql`INSERT INTO sd_consents(email,purpose,granted,wording,version,source)
      VALUES(${String(email).trim().toLowerCase()},${purpose},${granted},${WORDING[purpose]},${VERSION},${source})`;
    return true;
  }catch(error){console.error('Consent record failed',error.code);return false;}
}

// A missing table (feature not yet set up) must not break the download.
const optional=async query=>{try{return await query;}catch{return [];}};

async function exportData(sql,email){
  return {
    generatedAt:new Date().toISOString(),email,
    note:'Website account records. Forensic engagement records are held separately: ask info@satyadigi.com.',
    profile:await optional(sql`SELECT * FROM grow_users WHERE email=${email}`),
    scans:await optional(sql`SELECT id,domain,business_email,business_type,seo_score,email_score,readiness_label,summary_json,checks_json,created_at
      FROM grow_scans WHERE lower(unlocked_by)=${email} OR (unlocked_by IS NULL AND lower(business_email)=${email})`),
    sharedLinks:await optional(sql`SELECT scan_id,expires_at FROM grow_reports WHERE lower(owner_email)=${email}`),
    monitoredDomains:await optional(sql`SELECT domain,verified_at,approved_at,last_run FROM grow_monitor WHERE lower(owner_email)=${email}`),
    projects:await optional(sql`SELECT id,source,domain,service,brief,stage,phone,organisation,name,created_at,updated_at FROM engagements WHERE email=${email}`),
    projectHistory:await optional(sql`SELECT e.engagement_id,e.stage,e.detail,e.created_at FROM engagement_events e
      JOIN engagements g ON g.id=e.engagement_id WHERE g.email=${email} AND NOT e.internal`),
    consents:await optional(sql`SELECT purpose,granted,wording,version,source,created_at FROM sd_consents WHERE email=${email} ORDER BY created_at`),
    deletionRequests:await optional(sql`SELECT requested_at,due_at,cancelled_at,completed_at FROM sd_deletion_requests WHERE email=${email}`)
  };
}

async function openDeletion(sql,email){
  const [row]=await optional(sql`SELECT id,due_at FROM sd_deletion_requests
    WHERE email=${email} AND cancelled_at IS NULL AND completed_at IS NULL`);
  return row||null;
}
// Records the request and tells both sides. Nothing is deleted automatically.
async function requestDeletion(sql,email){
  await ensureSchema(sql);
  const due=new Date(Date.now()+COOLING_DAYS*86400000);
  const [row]=await sql`INSERT INTO sd_deletion_requests(email,due_at) VALUES(${email},${due.toISOString()})
    ON CONFLICT DO NOTHING RETURNING id,due_at`;
  if(!row)return openDeletion(sql,email);
  const emails=require('./_emails');
  const date=due.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  await Promise.all([emails.deliver(email,'deletionRequested',{date}),
    emails.deliver(emails.alertAddress(),'deletionAlert',{ref:'DEL-'+row.id})]);
  return row;
}
async function cancelDeletion(sql,email){
  await ensureSchema(sql);
  await sql`UPDATE sd_deletion_requests SET cancelled_at=now()
    WHERE email=${email} AND cancelled_at IS NULL AND completed_at IS NULL`;
}

// Recorded facts only. Scores are compared only between scans of the same method version.
function buildJourney(joined,scans,events){
  const rows=[...scans].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  const domains=new Map();
  for(const scan of rows){
    const {version,overall}=asObject(scan.summary_json);
    if(!domains.has(scan.domain))domains.set(scan.domain,[]);
    domains.get(scan.domain).push({date:scan.created_at,version,score:overall});
  }
  const growth=[...domains].map(([domain,list])=>{
    const scored=list.filter(x=>Number.isFinite(x.score));
    const latest=scored.at(-1);
    const points=latest?scored.filter(x=>x.version===latest.version):[];
    return {domain,scans:list.length,points:points.map(({date,score})=>({date,score})),
      first:points.length>1?points[0].score:null,latest:latest?latest.score:null};
  });
  const timeline=[{date:joined,text:'Joined SatyaDigi'},
    ...[...domains].map(([domain,list])=>({date:list[0].date,text:'First scan of '+domain})),
    ...[...domains].filter(([,list])=>list.length>1).map(([domain,list])=>({date:list.at(-1).date,text:'Latest scan of '+domain})),
    ...events.map(e=>({date:e.created_at,text:e.service+': '+e.stage}))
  ].filter(x=>x.date).sort((a,b)=>new Date(a.date)-new Date(b.date));
  return {joined,scans:rows.length,domains:domains.size,growth,timeline};
}
async function journey(sql,email,joined){
  const scans=await optional(sql`SELECT domain,summary_json,created_at FROM grow_scans
    WHERE lower(unlocked_by)=${email} OR (unlocked_by IS NULL AND lower(business_email)=${email})
    ORDER BY created_at DESC LIMIT 200`);
  const events=await optional(sql`SELECT g.service,e.stage,e.created_at FROM engagement_events e
    JOIN engagements g ON g.id=e.engagement_id WHERE g.email=${email} AND NOT e.internal ORDER BY e.id DESC LIMIT 50`);
  return buildJourney(joined,scans,events);
}

module.exports={VERSION,WORDING,ensureSchema,recordConsent,exportData,openDeletion,requestDeletion,cancelDeletion,journey,buildJourney};
