// Offline fixtures. Set SD_TEST_POSTGRES_PORT and PGUSER/PGDATABASE for isolated temporary tables.
const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {Readable}=require('node:stream');
const dns=require('node:dns').promises;
const db=require('../netlify/functions/_db');
let inserted,statements;
const prospect={id:7,domain:'example.org',business_name:'Example',category:'c',city:'x',country:'y',evidence_json:[]};
const mockSql=async(strings,...values)=>{
  const text=strings.join('?');
  statements.push(text);
  if(text.includes('SELECT * FROM direct_prospects WHERE id'))return [prospect];
  if(text.includes('INSERT INTO engagements')){inserted=values;return [{id:1}];}
  return [];
};
require('../netlify/functions/_logger').createLogger=()=>({warn(){},info(){},error(){}});
// The sign-in limit has its own tests in test-guard.js; here it must not touch the mock database.
Object.assign(require('../netlify/functions/_rate'),{checkRateLimit:async()=>true,releaseRateLimit:async()=>{}});
require('../netlify/functions/_portal-auth').verifyAdminKey=event=>event.headers?.['x-admin-key']==='test';
mockSql.begin=fn=>fn(mockSql); let current=mockSql; db.getDb=()=>current;
const prospects=require('../netlify/functions/prospects');
let address,reply,requests,records;
dns.lookup=async()=>[{address}];
for(const name of ['resolveMx','resolveTxt'])dns[name]=async host=>{
  const value=records[name==='resolveTxt'?host:name];
  if(value==='unavailable')throw Object.assign(Error(),{code:'ESERVFAIL'});
  if(!value)throw Object.assign(Error(),{code:'ENODATA'});
  return value;
};
for(const transport of ['node:http','node:https'])require(transport).request=(opts,cb)=>{
  requests.push(opts);
  const req=new EventEmitter();
  req.end=()=>{
    const fixture=reply(opts);
    if(fixture instanceof Error)return req.emit('error',fixture);
    const res=Readable.from([Buffer.from(fixture.body||'')],{objectMode:false});
    Object.assign(res,{statusCode:fixture.status||200,headers:fixture.headers||{}});
    cb(res);
  };
  return req;
};
const good='<html><head><title>Example business</title><meta name="viewport" content="x"><meta name="description" content="A business that does example things."><script type="application/ld+json">{"@type":"Store"}</script></head><body><h1>Example</h1></body></html>';
beforeEach(()=>{
  address='93.184.216.34';requests=[];statements=[];inserted=null;reply=()=>({body:good});
  records={resolveMx:[{exchange:'mail.example.org',priority:1}],'example.org':[['v=spf1 -all']],'_dmarc.example.org':[['v=DMARC1; p=reject']]};
});
const check=url=>prospects.qualifyWebsite(url||'https://example.org',4.5,20);
test('a listing that resolves inside the network is never requested or recorded',async()=>{
  for(const ip of ['127.0.0.1','10.0.0.5','169.254.169.254','::ffff:127.0.0.1']){
    address=ip;assert.equal(await check(),null,ip);
  }
  assert.equal(requests.length,0);
});
test('a redirect into the network is refused',async()=>{
  reply=()=>({status:302,headers:{location:'http://127.0.0.1/admin'}});
  assert.equal(await check(),null);assert.equal(requests.length,1);
});
test('blocked, oversized and bot-protected sites produce no finding',async()=>{
  reply=()=>({body:'x'.repeat(2*1024*1024+1)});assert.equal(await check(),null);
  for(const status of [403,429,503]){reply=()=>({status});assert.equal(await check(),null,String(status));}
});
test('connection and certificate failures are recorded as such',async()=>{
  for(const [code,text] of [['ECONNREFUSED',/did not respond/],['CERT_HAS_EXPIRED',/certificate/]]){
    reply=()=>Object.assign(Error(),{code});
    const r=await check();assert.equal(r.bucket,'review');assert.match(r.evidence[0],text);
  }
});
test('a failed DNS lookup is not reported as a missing record',async()=>{
  records={resolveMx:'unavailable','example.org':'unavailable','_dmarc.example.org':'unavailable'};
  const r=await check();assert.equal(r.bucket,'review');
  assert.deepEqual(r.evidence,['Some email records could not be checked']);
  records={};
  assert.equal((await check()).bucket,'weak_email');
});
const promote=email=>prospects.handler({httpMethod:'POST',headers:{'x-admin-key':'test'},body:JSON.stringify({action:'promote',collection:'direct',id:7,email})});
test('promotion never guesses a contact address',async()=>{
  assert.equal((await promote('')).statusCode,200);
  assert.equal(inserted[0],'direct-7@pending.satyadigi.invalid');
  inserted=null;assert.equal((await promote('not-an-email')).statusCode,400);assert.equal(inserted,null);
  await promote('Owner@Example.org');assert.equal(inserted[0],'owner@example.org');
});
test('the endpoint needs the admin key',async()=>{
  assert.equal((await prospects.handler({httpMethod:'GET',headers:{}})).statusCode,401);assert.equal(statements.length,0);
});
const fs=require('node:fs'), vm=require('node:vm');
const html=fs.readFileSync('sd-ops-8f4k2m/dsa.html','utf8');
const ui=html.split('// Direct enquiries and referrals')[1].split('</script>')[0];
test('admin scripts compile and CSV excludes legacy records and internal fields',()=>{
  for(const [,a,s] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/src=|type=/.test(a))new vm.Script(s);
  const csv=vm.runInNewContext(ui+'\nprospectCsv');
  const row={origin:'enquiry',business_name:'A, "B"\nC',notes:'SECRET'};
  const out=csv([row,{...row,place_id:'old'},{business_name:'legacy'}]);
  assert.equal(out.split('\r\n').length,2);
  assert.match(out,/"A, ""B"" C"/);assert.doesNotMatch(out,/SECRET|legacy|place_id/);
  for(const name of ['=1','\t+12','\n -1','\ufeff@x','\u200b＝1','＋1','＠x'])
    assert.ok(csv([{...row,business_name:name}]).split('\r\n')[1].startsWith('"\''));
});
test('short metadata and a missing viewport do not prove missing tags or mobile failure',async()=>{
  reply=()=>({body:good.replace('Example business','ABC').replace('A business that does example things.','Short').replace('viewport','other')});
  const r=await check();assert.equal(r.bucket,'weak_seo');assert.match(r.evidence.join(),/Short page title/);
  assert.doesNotMatch(r.evidence.join(),/Missing|Not mobile/);
});
test('null MX and a single gap require review, not a sales diagnosis',async()=>{
  assert.equal((await check()).bucket,'clear');
  records.resolveMx=[{priority:0,exchange:'.'}];
  assert.match((await check()).evidence.join(),/intentionally disabled/);
  reply=()=>({body:good.replace('viewport','other')});
  assert.equal((await check()).bucket,'review');
});
test('non HTML, challenges and unrelated redirects are inconclusive',async()=>{
  for(const fixture of [{body:good,headers:{'content-type':'application/json'}},{body:'<title>Just a moment...</title>'},{body:''}]){
    reply=()=>fixture;assert.equal(await check(),null);
  }
  reply=o=>o.headers.Host==='example.org'?{status:302,headers:{location:'https://other.example/'}}:{body:good};
  assert.equal(await check(),null);
});
const post=data=>prospects.handler({httpMethod:'POST',headers:{'x-admin-key':'test'},body:JSON.stringify(data)});
const add={action:'add',origin:'enquiry',name:'Example',confirmed:true};
test('retired import and invalid provenance are rejected before network or storage',async()=>{
  assert.equal((await post({action:'discover'})).statusCode,410);
  for(const extra of [{origin:'places'},{confirmed:false},{gbp_reviews:1},{place_id:'foo'},{domain:'https://example.org@other.test'},{assess:true},{domain:'facebook.com'}])
    assert.equal((await post({...add,...extra})).statusCode,400);
  for(const action of ['promote','status']) assert.equal((await post({action,id:1})).statusCode,409);
  assert.equal(statements.length+requests.length,0);
});
test('local Postgres storage, isolation, filters, pagination, transaction rollback and repeat promotion',{skip:!process.env.SD_TEST_POSTGRES_PORT},async()=>{
  const sql=(require('postgres').default||require('postgres'))({host:'127.0.0.1',port:+process.env.SD_TEST_POSTGRES_PORT,username:process.env.PGUSER,database:process.env.PGDATABASE,max:1,onnotice(){}});
  current=sql;
  const get=async params=>JSON.parse((await prospects.handler({httpMethod:'GET',headers:{'x-admin-key':'test'},queryStringParameters:params})).body);
  try{
    await sql.unsafe("SET search_path TO pg_temp; CREATE TEMP TABLE lead_prospects(id int, business_name text); INSERT INTO lead_prospects VALUES(800,'Legacy');");
    const ddl=fs.readFileSync('database/consultancy.sql','utf8');
    for(const table of ['commercial_clients','engagements','engagement_events']){
      const start=ddl.indexOf('CREATE TABLE IF NOT EXISTS '+table+' (');
      await sql.unsafe(ddl.slice(start,ddl.indexOf(';',start)).replace('CREATE TABLE','CREATE TEMP TABLE'));
    }
    const schema=fs.readFileSync('database/prospects.sql','utf8').replace('CREATE TABLE','CREATE TEMP TABLE');
    await sql.unsafe(schema);await sql.unsafe(schema);
    assert.equal((await post({...add,domain:'example.org'})).statusCode,201); assert.equal(requests.length,0);
    assert.equal((await get({})).items[0].bucket,'unassessed');
    assert.equal((await post({...add,domain:'example.org',city:'Test',assess:true})).statusCode,201);
    const r=await get({city:'Test'});assert.equal(r.items.length,1);assert.equal(r.items[0].bucket,'clear');assert.equal(r.items[0].evidence_json.length,1);
    assert.equal((await get({search:'Legacy'})).items.length,0);
    assert.equal((await post({action:'promote',collection:'direct',id:800})).statusCode,404);
    const id=r.items[0].id;
    assert.equal((await post({action:'status',collection:'direct',id,status:'reviewed'})).statusCode,200);
    await sql.unsafe('ALTER TABLE engagement_events ADD CONSTRAINT force_failure CHECK(false)');
    const promoteRow=()=>post({action:'promote',collection:'direct',id});
    assert.equal((await promoteRow()).statusCode,500);
    assert.equal((await sql.unsafe('SELECT * FROM engagements')).length,0);
    await sql.unsafe('ALTER TABLE engagement_events DROP CONSTRAINT force_failure');
    const a=await promoteRow(), b=await promoteRow();assert.equal(a.statusCode,200);assert.equal(a.body,b.body);
    assert.equal((await sql.unsafe('SELECT * FROM engagement_events')).length,1);
    assert.equal((await post({action:'status',collection:'direct',id,status:'new'})).statusCode,409);
    await sql.unsafe("INSERT INTO direct_prospects(origin,business_name,bucket) SELECT 'referral','Test','review' FROM generate_series(1,50)");
    for(const action of ['status','promote']){
      assert.equal((await post({action,collection:'places',id:1,status:'new'})).statusCode,409);
    }
    assert.ok((await get({collection:'places',export:'1'})).error);
    const exported=await get({export:'1',offset:'50'});
    assert.equal(exported.items.length,52);
    assert.ok(exported.items.every(row=>!('notes' in row || 'evidence_json' in row)));
    await sql.unsafe("INSERT INTO direct_prospects(origin,business_name,bucket) SELECT 'referral','More','review' FROM generate_series(1,1949)");
    assert.match((await get({export:'1'})).error,/2,000/);
    assert.equal((await get({export:'1',city:'Test'})).items.length,1);
    await sql.unsafe("DELETE FROM pg_temp.direct_prospects WHERE business_name='More'");
    assert.equal((await get({})).more,true);assert.equal((await get({offset:'50'})).items.length,2);
  } finally {await sql.end();}
});
test('admin form, table rendering, status, CSV download and failed refresh',async()=>{
  const nodes=Object.fromEntries([...html.matchAll(/id="((?:pr-|pf-|prospects-)[^"]+)"/g)].map(m=>[m[1],{value:''}]));
  const row={id:1,business_name:'=Name <test>',origin:'referral',bucket:'review',status:'new'};
  let sent,download,clicked=false,fail=false;
  const context=vm.createContext({adminKey:'test',URLSearchParams,Blob,setTimeout:fn=>fn(),
    URL:{createObjectURL(blob){download=blob;return 'blob:local'},revokeObjectURL(){}},
    document:{getElementById:id=>nodes[id],createElement:()=>({click(){clicked=true}})},
    fetch:async(url,opts)=>{
      if(opts.body)sent=JSON.parse(opts.body);
      return {ok:!fail,json:async()=>({success:!fail,items:[row]})};
    }});
  vm.runInContext(html.match(/const growText=.*;/)[0]+'\n'+ui,context);
  nodes['pr-name'].value=row.business_name; nodes['pr-origin'].value=row.origin;
  nodes['pr-confirm'].checked=true;nodes['pr-assess'].checked=false;
  await context.addProspect({preventDefault(){},currentTarget:{reset(){}}});
  assert.equal(sent.action,'add');assert.equal(sent.assess,false);
  assert.match(nodes['prospects-table'].innerHTML,/&lt;test&gt;/);
  await context.updateProspectStatus(1,'reviewed');assert.equal(sent.status,'reviewed');assert.equal(sent.collection,'direct');
  await context.exportProspectsCsv(); assert.ok(clicked);assert.match(await download.text(),/"'=Name/);
  fail=true;await context.loadProspects();assert.equal(vm.runInContext('PROSPECT_ITEMS.length',context),0);
});
