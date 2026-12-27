// Run with node --test scripts/test-scan-safety.js. All DNS and web transports are fixtures.
// Optional SD_TEST_POSTGRES_PORT uses TEMP tables on a loopback-only PostgreSQL connection.
const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {Readable}=require('node:stream');
const zlib=require('node:zlib');
const dns=require('node:dns').promises;
const fs=require('node:fs');
const vm=require('node:vm');
const {publicAddress,safeFetchText}=require('../netlify/functions/_scan-network');
const db=require('../netlify/functions/_db');
let sql,requests,lookups,records,reply;
db.getDb=()=>{if(!sql)throw Error('private database details');return sql;};
let logs=[];
require('../netlify/functions/_logger').createLogger=()=>({warn:(...a)=>logs.push(a),info(){}});
const scanner=require('../netlify/functions/site-scan');
const headers={'x-nf-client-connection-ip':'192.0.2.9'};
const event={httpMethod:'POST',headers,body:JSON.stringify({domain:'example.org'})};
const address='93.184.216.34';
const html='<html lang="en"><title>Sample business page</title><h1>Example</h1></html>';
const ok=()=>({statusCode:200,headers:{},chunks:[html]});
dns.lookup=async host=>{lookups.push(host);return records;};
for(const key of ['resolveMx','resolveTxt','resolveCaa'])dns[key]=async()=>[];
for(const transport of ['node:http','node:https']){
  require(transport).request=(opts,cb)=>{
    requests.push(opts);
    const req=new EventEmitter();
    req.end=()=>{
      const fixture=reply(opts);
      if(!fixture){opts.signal.addEventListener('abort',()=>req.emit('error',Error('Timeout')));return;}
      if(fixture instanceof Error){req.emit('error',fixture);return;}
      const res=Readable.from((fixture.chunks||[]).map(c=>Buffer.from(c)),{objectMode:false});
      Object.assign(res,{statusCode:fixture.statusCode,headers:fixture.headers});
      cb(res);
    };
    return req;
  };
}
beforeEach(()=>{
  sql=Object.assign(async()=>[{hit_count:1}],{json:JSON.stringify});
  requests=[];lookups=[];logs=[];records=[{address}];reply=ok;
});
function noNetwork(){assert.equal(lookups.length,0);assert.equal(requests.length,0);}
test('exclude non-public and mapped addresses, allow native public IPs',()=>{
  for(const ip of ['','127.0.0.1','10.1.1.1','169.254.1.1','100.64.1.1','192.168.0.1','198.18.1.1','224.0.0.1','::1','::ffff:127.0.0.1','::ffff:7f00:1','fc00::1','fe80::1','2001:db8::1','2002::1','ff02::1'])assert.equal(publicAddress(ip),false,ip);
  for(const ip of [address,'2606:4700:4700::1111'])assert.ok(publicAddress(ip));
});
test('mixed DNS answers stop before a connection',async()=>{
  records.push({address:'::ffff:127.0.0.1'});
  assert.equal((await scanner.handler(event)).statusCode,400);
  assert.equal(requests.length,0);
});
test('connection uses only checked literal, original Host and TLS name',async()=>{
  const result=await safeFetchText('https://example.org/test?x=y');
  assert.equal(result.text,html);assert.deepEqual(lookups,['example.org']);
  const [o]=requests;
  assert.equal(o.hostname,address);assert.equal(o.servername,'example.org');
  assert.equal(o.headers.Host,'example.org');assert.equal(o.rejectUnauthorized,true);
  assert.equal(o.agent,false);assert.equal(o.path,'/test?x=y');
});
const redirect=location=>({statusCode:302,headers:{location}});
test('redirect destination checked independently',async()=>{
  reply=()=>{records=[{address:'10.0.0.1'}];return redirect('https://other.example.org/');};
  await assert.rejects(safeFetchText('https://example.org/'));
  assert.equal(requests.length,1);assert.equal(lookups.length,2);
});
test('relative redirect and redirect budget',async()=>{
  reply=()=>requests.length===1?redirect('/home'):ok();
  assert.equal((await safeFetchText('https://example.org/')).redirects,1);
  requests=[];reply=()=>redirect('/loop');
  await assert.rejects(safeFetchText('https://example.org/'),/Redirect limit/);
  assert.equal(requests.length,5);
});
test('reject unsupported destinations before lookup',async()=>{
  for(const url of ['file:///tmp/example','https://user@example.org','https://example.org:8443','http://127.0.0.1','http://[::1]','https://service.internal'])
    await assert.rejects(safeFetchText(url));
  noNetwork();
});
test('oversized, encoded and stalled bodies never become partial reports',async()=>{
  for(const response of [{...ok(),headers:{'content-length':'500'}},{...ok(),chunks:['123','456']},{...ok(),headers:{'content-encoding':'gzip'}}]){
    reply=()=>response;await assert.rejects(safeFetchText('https://example.org',5));
  }
  reply=()=>null;
  await assert.rejects(safeFetchText('https://example.org',50,{timeout:15}),/Timeout/);
});
test('TLS errors never expose details or trigger HTTP fallback',async()=>{
  reply=()=>Error('secret infrastructure details');
  const r=await scanner.handler(event);assert.equal(r.statusCode,400);
  assert.doesNotMatch(r.body,/secret/);assert.equal(requests.length,1);
});
test('missing, malformed or forwarded IP alone cannot start a scan',async()=>{
  for(const h of [{},{'x-forwarded-for':'192.0.2.10'},{'x-nf-client-connection-ip':'bad'}])
    assert.equal((await scanner.handler({...event,headers:h})).statusCode,503);
  noNetwork();
});
test('missing DB, error, invalid counters and second limit failure close admission',async()=>{
  for(sql of [null,async()=>{throw Error('secret');},async()=>[],async()=>[{hit_count:0}],async(_,key,minutes)=>minutes===60?[{hit_count:1}]:[]]){
    const r=await scanner.handler(event);
    assert.equal(r.statusCode,503);assert.equal(r.headers['Retry-After'],'60');assert.doesNotMatch(r.body,/secret|database/);
  }
  noNetwork();
});
test('database timeout pauses admission',async()=>{
  sql=()=>new Promise(()=>{});
  assert.equal((await scanner.handler(event)).statusCode,503);noNetwork();
});
test('both quotas reject excess requests',async()=>{
  for(const counts of [[16],[15,6]]){
    sql=async()=>[{hit_count:counts.shift()}];
    assert.equal((await scanner.handler(event)).statusCode,429);
  }
  noNetwork();
});
test('forwarded headers cannot rotate the caller quota',async()=>{
  const keys=new Set();
  sql=async(_,key)=>{keys.add(key);return [{hit_count:16}];};
  for(const ip of ['192.0.2.9','::ffff:192.0.2.9'])
    await scanner.handler({...event,headers:{'x-nf-client-connection-ip':ip,'x-forwarded-for':ip}});
  assert.equal(keys.size,1);noNetwork();
});
test('valid scan and private monitor both consume quotas and save reports',async()=>{
  const counters=[];
  sql=Object.assign(async(_,key,minutes)=>{counters.push(minutes);return [{hit_count:minutes===60?15:5}];},{json:JSON.stringify});
  for(const r of [await scanner.handler(event),await scanner.monitorScan({...event,headers:{}})]){
    const data=JSON.parse(r.body);assert.ok(data.saved);assert.equal(data.checksCount,31);
  }
  assert.deepEqual(counters.filter(Number.isInteger),[60,10,60,10]);
});
test('invalid and oversized requests do no work',async()=>{
  for(const body of ['{','null','x'.repeat(8193),'{}'])assert.equal((await scanner.handler({...event,body})).statusCode,400);
  noNetwork();
});
test('outage shows retry action, preserves domain and resets on retry',async()=>{
  const page=fs.readFileSync('grow/scan.html','utf8');
  const nodes={};
  const getElementById=id=>nodes[id]??={value:'',style:{}};
  getElementById('s-domain').value='example.org';
  let status=503;
  const run=vm.runInNewContext(page.slice(page.indexOf('async function runScan'),page.indexOf('async function requestMagicLink'))+';runScan',
    {document:{getElementById},location:{search:''},URLSearchParams,AbortSignal,fetch:async()=>({status,text:async()=>JSON.stringify({error:'Limit'})})});
  await run();assert.equal(nodes['scan-outage'].hidden,false);assert.equal(nodes['scan-btn'].disabled,false);
  assert.match(nodes['scan-btn'].textContent,/Try again/);assert.equal(nodes['s-domain'].value,'example.org');
  status=429;await run();assert.ok(nodes['scan-outage'].hidden);assert.equal(nodes['err-box'].textContent,'Limit');
});
const port=Number(process.env.SD_TEST_POSTGRES_PORT);
test('local Postgres atomic limits, expiry and persisted report',{skip:!port},async()=>{
  const postgres=require('postgres');sql=(postgres.default||postgres)({host:'127.0.0.1',port,database:process.env.PGDATABASE||'postgres',username:process.env.PGUSER||process.env.USER,max:1,prepare:false});
  const client=sql;
  try{
    await sql.unsafe('SET search_path TO pg_temp');
    const schema=fs.readFileSync('database/grow-scanner-schema.sql','utf8');
    for(const name of ['grow_rate_limits','grow_scans']){
      const start=schema.indexOf('CREATE TABLE IF NOT EXISTS '+name+' (');
      assert.ok(start>=0);
      await sql.unsafe(schema.slice(start,schema.indexOf(';',start)).replace('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE'));
    }
    const batch=await Promise.all(Array.from({length:7},()=>scanner.handler(event)));
    assert.equal(batch.filter(r=>r.statusCode===429).length,2);
    assert.equal(batch.filter(r=>JSON.parse(r.body).saved).length,5);
    await sql`UPDATE grow_rate_limits SET window_start=NOW()-INTERVAL '61 minutes'`;
    assert.equal((await scanner.handler(event)).statusCode,200);
    assert.equal((await sql`SELECT * FROM grow_scans`).length,6);
  } finally {await client.end();}
});
test('all four domain tools display contact, release inputs and accept retry',async()=>{
  for(const tool of ['seo-checker','ai-visibility','email-security','website-health']){
    const output=[],domain={value:'example.org'},button={};
    const status={replaceChildren(){output.length=0;},append(e){output.push(e);}};
    const form={dataset:{tool},elements:{domain},querySelector:q=>q==='.example'?null:q==='[role=status]'?status:button};
    let response={status:503};
    vm.runInNewContext(fs.readFileSync('assets/web-policy.js','utf8')+'\n'+fs.readFileSync('assets/email-policy.js','utf8')+'\n'+fs.readFileSync('assets/discovery.js','utf8'),{
      document:{querySelector:()=>form,createElement:()=>({})},AbortSignal,fetch:async()=>response
    });
    const submit=()=>form.onsubmit({preventDefault(){}});
    await submit();
    assert.match(output[0].textContent,/temporarily unavailable/);
    assert.equal(output.at(-1).href,'/contact');assert.equal(button.disabled,false);assert.equal(domain.readOnly,false);
    assert.equal(domain.value,'example.org');
    const data=JSON.parse((await scanner.handler(event)).body);
    response={ok:true,status:200,json:async()=>data};
    await submit();assert.match(output[0].textContent,/example.org/);
    assert.match(output.at(-1).href,/^\/grow\/scan\?scanId=scan_/);
  }
});
test('offline tools continue with network disabled',async()=>{
  for(const tool of ['schema-checker','dmarc-checker','spf-checker','security-headers']){
    const output=[],example={},textarea={focus(){}},button={};
    const status={replaceChildren(){output.length=0;},append(e){output.push(e);}};
    const form={dataset:{tool},elements:{},querySelector:q=>q==='.example'?example:q==='textarea'?textarea:q==='[role=status]'?status:button};
    vm.runInNewContext(fs.readFileSync('assets/web-policy.js','utf8')+'\n'+fs.readFileSync('assets/email-policy.js','utf8')+'\n'+fs.readFileSync('assets/discovery.js','utf8'),{
      document:{querySelector:()=>form,createElement:()=>({})}
    });
    example.onclick();await form.onsubmit({preventDefault(){}});
    assert.ok(output.length>0,tool);assert.equal(button.disabled,false);
  }
  noNetwork();
});
test('DNS deadline and rejection before opening socket',async()=>{
  await assert.rejects(safeFetchText('https://example.org',512,{timeout:10,lookup:()=>new Promise(()=>{})}),/Deadline/);
  assert.equal(requests.length,0);
});
test('OPTIONS and unsupported methods use no database or network',async()=>{
  sql=null;
  for(const [method,code] of [['OPTIONS',200],['GET',405]])assert.equal((await scanner.handler({httpMethod:method})).statusCode,code);
  noNetwork();
});
const fail=code=>Object.assign(Error('private '+code),{code});
const scan=async()=>{const r=await scanner.handler(event);return {...r,data:JSON.parse(r.body)};};
const site=o=>o.path==='/'?ok():{statusCode:404,headers:{}};
test('pages over 512 KB are assessed, pages over 2 MB are not',async()=>{
  reply=o=>o.path==='/'?{...ok(),chunks:[html,'x'.repeat(600*1024)]}:site(o);
  assert.equal((await scan()).statusCode,200);
  reply=o=>o.path==='/'?{...ok(),chunks:[html,'x'.repeat(2*1024*1024)]}:site(o);
  assert.equal((await scan()).statusCode,400);
});
test('compressed responses are decoded within the limit',async()=>{
  for(const [encoding,pack] of [['gzip',zlib.gzipSync],['deflate',zlib.deflateSync],['br',zlib.brotliCompressSync]]){
    reply=()=>({statusCode:200,headers:{'content-encoding':encoding},chunks:[pack(html)]});
    assert.equal((await safeFetchText('https://example.org')).text,html,encoding);
    reply=()=>({statusCode:200,headers:{'content-encoding':encoding},chunks:[pack('x'.repeat(5000))]});
    await assert.rejects(safeFetchText('https://example.org',1000),/too large/,encoding);
  }
  for(const encoding of ['gzip','compress']){
    reply=()=>({statusCode:200,headers:{'content-encoding':encoding},chunks:['not compressed']});
    await assert.rejects(safeFetchText('https://example.org'),/encod/i);
  }
});
test('a certificate failure becomes a finding without a website score',async()=>{
  reply=o=>o.port===443?fail('CERT_HAS_EXPIRED'):ok();
  const {statusCode,data}=await scan();
  assert.equal(statusCode,200);
  assert.ok(requests.every(o=>o.port===443&&o.rejectUnauthorized===true));
  assert.equal(data.topFindings[0].id,'https');
  assert.match(data.topFindings[0].evidence,/certificate could not be verified/);
  for(const name of ['website_seo','ai_discoverability','web_security'])assert.equal(data.summary.categories[name].score,null,name);
  assert.equal(data.seoScore,null);assert.equal(data.overall,null);assert.equal(data.readinessLabel,'Incomplete');
});
test('connection failures fall back to HTTP',async()=>{
  for(const code of ['ETIMEDOUT','ECONNREFUSED','ECONNRESET','ABORT_ERR']){
    requests=[];reply=o=>o.port===443?fail(code):site(o);
    assert.equal((await scan()).statusCode,200,code);
    assert.ok(requests.some(o=>o.port===80),code);
  }
});
test('a long sitemap is read from its opening part',async()=>{
  reply=o=>o.path==='/sitemap.xml'?{statusCode:200,headers:{'content-length':'200000'},chunks:['<urlset>','x'.repeat(200000)]}:site(o);
  const r=await safeFetchText('https://example.org/sitemap.xml',65536,{truncate:true});
  assert.equal(r.text.length,65536);assert.ok(r.text.startsWith('<urlset>'));
});
test('failure reason is logged but not returned',async()=>{
  reply=()=>fail('ERR_EXAMPLE');
  const {body,statusCode}=await scan();
  assert.equal(statusCode,400);assert.doesNotMatch(body,/ERR_EXAMPLE|private/);
  assert.equal(logs.at(-1)[1].reason,'ERR_EXAMPLE');
});
test('IPv6 callers share one allowance per /64',async()=>{
  const keys=[];
  sql=Object.assign(async(_,key)=>{keys.push(key);return [{hit_count:1}];},{json:JSON.stringify});
  const from=async ip=>{keys.length=0;await scanner.handler({...event,headers:{'x-nf-client-connection-ip':ip}});return keys[0];};
  const first=await from('2606:4700:1:2::1');
  assert.equal(await from('2606:4700:0001:0002:ffff:ffff:ffff:ffff'),first);
  assert.notEqual(await from('2606:4700:1:3::1'),first);
});

test('phase 1: PostgreSQL saves, unlocks and verifies incomplete reports across a baseline reset',{skip:!port},async()=>{
  const pg=require('postgres');
  sql=(pg.default||pg)({host:'127.0.0.1',port,database:process.env.PGDATABASE||'postgres',
    username:process.env.PGUSER||process.env.USER,max:1,prepare:false});
  const client=sql;
  const original=dns.resolveTxt;
  const oldSecret=process.env.CLIENT_PORTAL_JWT_SECRET;
  try {
    await sql.unsafe('SET search_path TO pg_temp');
    for(const file of ['grow-scanner-schema','grow-phase3-schema','grow-health']){
      await sql.unsafe(fs.readFileSync('database/'+file+'.sql','utf8'));
    }
    const secret=process.env.CLIENT_PORTAL_JWT_SECRET=require('crypto').randomUUID();
    const email='owner@example.org';
    const token=require('../netlify/functions/_portal-auth').signPortalToken({type:'grow_user',email},secret,300);
    const headers={authorization:'Bearer '+token};
    const unlock=require('../netlify/functions/report-unlock').handler;
    const post=async(body,auth=headers)=>{
      const result=await unlock({httpMethod:'POST',headers:auth,body:JSON.stringify(body)});
      assert.equal(result.statusCode,200,result.body);
      return JSON.parse(result.body);
    };
    const old={version:'3.0',overall:100,reference:'SD-00000000000000000000'};
    await sql`INSERT INTO grow_scans(id,domain,unlocked_by,readiness_label,summary_json,email_score,created_at)
      VALUES ('old','example.org',${email},'Historical',${sql.json(old)},100,NOW()-INTERVAL '1 day')`;
    dns.resolveTxt=async host=>{
      if(host==='_dmarc.example.org')throw Object.assign(Error(),{code:'ESERVFAIL'});
      return [];
    };
    const data=JSON.parse((await scanner.handler(event)).body);
    assert.equal(data.saved,true);assert.equal(data.emailScore,null);
    const report=await post({scanId:data.scanId});
    assert.equal(report.newBaseline,true);assert.equal(report.comparison,null);
    assert.equal(report.emailScore,null);assert.equal(report.checks.length,31);
    assert.equal(report.summary.version,'3.1');
    const ref=await post({verify:report.summary.reference},{});
    assert.equal(ref.score,null);assert.equal(ref.version,'3.1');
    const portal=JSON.parse((await require('../netlify/functions/portal-scans').handler({httpMethod:'GET',headers})).body);
    assert.equal(portal.domains[0].resolvedCount,null);
    assert.equal(portal.domains[0].emailDelta,null);
    const account=JSON.parse((await require('../netlify/functions/grow-account').handler({httpMethod:'GET',headers})).body);
    assert.deepEqual(account.trend,[]);assert.equal(account.metrics.avgEmail,null);
    assert.equal((await post({scanId:'old'})).emailScore,100);
    assert.equal((await post({verify:old.reference},{})).score,100);
    dns.resolveTxt=original;
    reply=()=>fail('CERT_HAS_EXPIRED');
    const cert=JSON.parse((await scanner.handler(event)).body);
    assert.equal(cert.saved,true);
    const unlocked=await post({scanId:cert.scanId});
    assert.equal(unlocked.seoScore,null);assert.equal(unlocked.readinessLabel,'Incomplete');
  }finally{
    dns.resolveTxt=original;
    if(oldSecret===undefined)delete process.env.CLIENT_PORTAL_JWT_SECRET;
    else process.env.CLIENT_PORTAL_JWT_SECRET=oldSecret;
    await client.end();
  }
});

test('phase 2: declared sitemap redirects cannot leave their approved origin',async()=>{
  reply=()=>redirect('https://elsewhere.example.org/index.xml');
  await assert.rejects(safeFetchText('https://example.org/map.xml',65536,{requiredOrigin:'https://example.org'}),/origin/);
  assert.equal(requests.length,1);assert.equal(lookups.length,1);
});
