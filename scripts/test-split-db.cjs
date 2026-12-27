// Disposable local PostgreSQL cluster only. No application environment file is loaded.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync: run} = require('node:child_process');
const path = require('node:path');
const cwd = path.resolve(__dirname,'..');
const socket = fs.mkdtempSync('/tmp/sd-split-');
const data = path.join(socket,'data');
const port = '54827';
function command(cmd,...args) {
  return run(cmd,args,{cwd,env:{PATH:process.env.PATH,LC_ALL:'C'},stdio:'pipe'});
}
let started=false;
async function main(){
  command('initdb','-D',data,'-U','sdtest','-A','trust');
  command('pg_ctl','-D',data,'-o',"-h '' -k "+socket+' -p '+port,'-l',socket+'/log','start');
  started=true;
  const psql=(user,db,...args)=>command('psql','-Xq','-v','ON_ERROR_STOP=1','-h',socket,'-p',port,'-U',user,'-d',db,...args);
  psql('sdtest','postgres','-f','database/split-fresh.sql');
  for(const [role,db] of [['sd_commercial_app','sd_restricted'],['sd_restricted_app','sd_commercial']])
    assert.throws(()=>psql(role,db,'-c','select 1'),/permission denied for database/);
  const postgres=require('postgres');
  require.cache[require.resolve('postgres')].exports=(url,options)=>{
    const u=new URL(url);
    return postgres({...options,path:socket+'/.s.PGSQL.'+port,user:u.username,database:u.pathname.slice(1)});
  };
  const {getDb,separated}=require('../netlify/functions/_db');
  const env=process.env;
  env.SD_SCHEMA_MANAGED='yes';
  env.DATABASE_URL='postgres://sd_commercial_app@localhost/sd_commercial';
  for(const invalid of ['',env.DATABASE_URL,env.DATABASE_URL.replace('commercial_app','restricted_app'),env.DATABASE_URL.replace('/sd_commercial','/sd_restricted')]){
    env.DSA_DATABASE_URL=invalid;
    assert.equal(separated(),false);
    assert.throws(()=>getDb('DSA_DATABASE_URL'),/separate/);
  }
  env.DSA_DATABASE_URL='postgres://sd_restricted_app@localhost/sd_restricted';
  const c=getDb(),d=getDb('DSA_DATABASE_URL');
  try {
    await require('../netlify/functions/_portal-schema').ensurePortalSchema(d);
    await require('../netlify/functions/_grow-users').ensureGrowUsersSchema(c);
    const submit=require('../netlify/functions/submit-query').handler;
    for(const service of ['Grow — Website','Forensic enquiry']){
      const body=JSON.stringify({name:'Fixture',email:'test@example.invalid',clientType:'Business',consent:true,service,description:'Local rehearsal',domain:'saprie.in'});
      const res=await submit({httpMethod:'POST',headers:{},body});
      assert.equal(res.statusCode,200,res.body);
    }
    assert.equal((await c`select * from engagements`).length,1);
    assert.equal((await d`select * from queries`).length,1);
    assert.equal((await c`select to_regclass('queries') as t`)[0].t,null);
    assert.equal((await d`select to_regclass('engagements') as t`)[0].t,null);
    const {advance}=require('../netlify/functions/_engagements');
    for(const currency of ['GBP','EUR','INR','USD']){
      const email=currency.toLowerCase()+'@example.invalid';
      const [{id}]=await c`INSERT INTO engagements(source,email,service) VALUES('Contact',${email},'Grow') RETURNING id`;
      const due=new Date(Date.now()+86400000).toISOString().slice(0,10);
      await c.begin(tx=>advance(tx,{id,revision:0,action:'quote',due,currency,amount:'75',term:'Monthly',scope:'Test maintenance'},null));
      await c.begin(tx=>advance(tx,{id,revision:1,action:'accept',due},email));
      const [saved]=await c`SELECT accepted_terms FROM engagements WHERE id=${id}`;
      assert.equal(saved.accepted_terms.currency,currency);
    }
    console.log('Four quote currencies retained through acceptance');
    console.log('Split databases, denied cross-connections, schema access and enquiry routing passed');
  } finally {await Promise.all([c.end(),d.end()]);}
}
main().catch(e=>{console.error(e.stderr?.toString().slice(-500)||e);process.exitCode=1;}).finally(()=>{
  if(started)command('pg_ctl','-D',data,'-m','fast','stop');
  fs.rmSync(socket,{recursive:true});
});
