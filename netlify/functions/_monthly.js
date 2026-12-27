// Private job. No public handler. Run daily with node netlify/functions/_monthly.js.
const {getDb}=require('./_db');
const {comparison}=require('./_assessment');
const {verified}=require('./report-monitor');
const scanner=require('./site-scan');
// Honour the alert setting. A failure here must not mark a finished check as failed.
async function tell(sql,owner,domain){
  try{
    const [user]=await sql`SELECT security_alerts FROM grow_users WHERE email=${owner}`;
    if(user?.security_alerts!==false)await require('./_emails').deliver(owner,'monitorReady',{domain});
  }catch{}
}
async function run(sql=getDb(), owns=verified, scan=scanner.monitorScan) {
  const rows=await sql`WITH due AS (SELECT domain,owner_email FROM grow_monitor WHERE next_run<=NOW()
    AND approved_at IS NOT NULL AND verified_at IS NOT NULL ORDER BY next_run LIMIT 10 FOR UPDATE SKIP LOCKED)
    UPDATE grow_monitor m SET next_run=NOW()+interval '1 day' FROM due
    WHERE m.domain=due.domain AND m.owner_email=due.owner_email RETURNING m.*`;
  for(const row of rows){
    const {owner_email:owner,domain,challenge}=row;
    let ran=false;
    try{
      if(!await owns(domain,challenge))throw Error('Ownership could not be confirmed. No assessment ran.');
      const [prior]=await sql`SELECT * FROM grow_scans WHERE lower(unlocked_by)=${owner} AND domain=${domain} ORDER BY created_at DESC LIMIT 1`;
      const result=await scan({httpMethod:'POST',headers:{},body:JSON.stringify({domain})});
      const data=JSON.parse(result.body);
      if(!data.saved)throw Error('Assessment unavailable. Retrying tomorrow.');
      await sql.begin(async tx=>{
        const [active]=await tx`SELECT 1 FROM grow_monitor WHERE owner_email=${owner} AND domain=${domain} AND challenge=${challenge} AND approved_at IS NOT NULL FOR UPDATE`;
        if(!active)return;
        const [current]=await tx`UPDATE grow_scans SET unlocked_by=${owner},business_email=${owner} WHERE id=${data.scanId} AND domain=${domain} AND unlocked_by IS NULL RETURNING *`;
        const diff=comparison(prior,current);
        const changes=[...(diff?.regressed||[]),...(diff?.changed||[]),...(diff?.configuration||[])];
        const notice=!diff?'Monthly assessment ready. A new baseline was recorded, so no changes are compared.':changes.length?'Review changes: '+changes.join(', '):'Monthly assessment ready. '+diff.resolved.length+' findings now pass.';
        await tx`UPDATE grow_monitor SET last_run=NOW(),next_run=NOW()+interval '1 month',notice=${notice} WHERE owner_email=${owner} AND domain=${domain}`;
        ran=true;
      });
      if(ran)await tell(sql,owner,domain);
    }catch(err){
      const notice=err.message.startsWith('Ownership')?err.message:'Assessment unavailable. Retrying tomorrow.';
      await sql`UPDATE grow_monitor SET notice=${notice} WHERE owner_email=${owner} AND domain=${domain}`;
    }
  }
}
module.exports={run};
if(require.main===module && process.env.SD_MONTHLY_ENABLED==='yes')run().catch(()=>{process.exitCode=1;});
