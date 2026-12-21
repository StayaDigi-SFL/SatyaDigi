// Known wrong results from the two independent reviews. Run: node --test scripts/test-scan-accuracy.js
// Phase 1 is enforced. Phase 2 fixtures remain diagnostic until their phase starts.
// When fixing one, set fixed:true. All DNS and web transports are fixtures.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {Readable}=require('node:stream');
const dns=require('node:dns').promises;
const db=require('../netlify/functions/_db');
db.getDb=()=>Object.assign(async()=>[{hit_count:1}],{json:JSON.stringify});
require('../netlify/functions/_logger').createLogger=()=>({warn(){},info(){}});
const assessment=require('../netlify/functions/_assessment');
const assess=assessment.assess;
let last;
assessment.assess=rows=>(last=assess(rows));
const scanner=require('../netlify/functions/site-scan');
let world;
const answer=name=>async host=>{
  const value=world.dns[name==='resolveTxt'?host:name];
  if(value==='unavailable')throw Object.assign(Error(),{code:'ESERVFAIL'});
  if(!value)throw Object.assign(Error(),{code:'ENODATA'});
  return value;
};
dns.lookup=async()=>[{address:'93.184.216.34'}];
for(const name of ['resolveMx','resolveTxt','resolveCaa'])dns[name]=answer(name);
for(const transport of ['node:http','node:https'])require(transport).request=(opts,cb)=>{
  const req=new EventEmitter();
  req.end=()=>{
    const file=world.files[opts.path];
    const res=Readable.from(file?[Buffer.from(file.body||'')]:[],{objectMode:false});
    Object.assign(res,{statusCode:file?200:404,headers:file?.headers||{}});
    cb(res);
  };
  return req;
};
async function scan({records={},files={}}){
  world={dns:records,files:{'/':{body:'<html><body>hi</body></html>'},...files}};
  const r=await scanner.handler({httpMethod:'POST',headers:{'x-nf-client-connection-ip':'8.8.8.8'},body:'{"domain":"example.org"}'});
  assert.equal(r.statusCode,200);
  return {...last,check:id=>last.checks.find(c=>c.id===id)};
}
const txt=(...values)=>values.map(v=>[v]);
const page=body=>({files:{'/':{body}}});
const head=headers=>({files:{'/':{body:'<html>x</html>',headers}}});
const spf=v=>({records:{'example.org':txt(...v)}});
const dmarc=v=>({records:{'_dmarc.example.org':txt(...v)}});
const robots=body=>({files:{'/robots.txt':{body}}});
const status=(id,...allowed)=>r=>assert.ok(allowed.includes(r.check(id).status),id+' was '+r.check(id).status);

// phase, input, expected classification, expected scoring impact, customer explanation
const cases=[
  [1,'two SPF records',spf(['v=spf1 -all','v=spf1 ~all']),status('spf','fail'),'No SPF points','More than one SPF record is published, which receivers treat as an error.'],
  [1,'SPF +all',spf(['v=spf1 +all']),status('spf','fail'),'No SPF points','This record authorises any server to send for the domain.'],
  [1,'two DMARC records',dmarc(['v=DMARC1; p=reject','v=DMARC1; p=none']),status('dmarc','fail'),'No DMARC points','Conflicting DMARC records can cause the policy to be ignored.'],
  [1,'invalid DMARC policy',dmarc(['v=DMARC1; p=banana']),status('dmarc','fail'),'No DMARC points','The published policy value is not valid.'],
  [1,'DMARC pct=0',dmarc(['v=DMARC1; p=reject; pct=0']),status('dmarc','warn'),'Partial DMARC points','Behaviour depends on the receiving provider.'],
  [1,'empty DKIM key',{records:{'google._domainkey.example.org':txt('v=DKIM1; k=rsa; p=')}},r=>assert.notEqual(r.check('dkim').status,'pass'),'No DKIM points','An empty key means it has been revoked.'],
  [1,'null MX',{records:{resolveMx:[{exchange:'',priority:0}]}},status('mx','info'),'Excluded from score','Incoming email is intentionally disabled. Confirm this is intended.'],
  [1,'only MX answers',{records:{resolveMx:[{exchange:'mail.example.org',priority:1}],'example.org':'unavailable','_dmarc.example.org':'unavailable'}},r=>assert.equal(r.emailScore,null),'No email score or overall score','Essential email checks could not be completed.'],
  [2,'HSTS max-age=0',head({'strict-transport-security':'max-age=0'}),status('hsts','warn','fail'),'No HSTS points','The header switches this protection off.'],
  [2,'permissive CSP',head({'content-security-policy':"default-src * 'unsafe-inline'"}),status('csp','warn','fail'),'No full CSP points','A policy is present but restricts very little.'],
  [2,'canonical without address',page('<link rel="canonical">'),status('canonical','warn','fail'),'No canonical points','The canonical tag names no address.'],
  [2,'canonical to another site',page('<link rel="canonical" href="https://other.example.net/">'),status('canonical','warn'),'Partial canonical points','Another website is named as preferred. Confirm this is intended.'],
  [2,'reversed noindex attributes',page('<meta content="noindex" name="robots">'),status('indexing','fail'),'No indexing points','The page asks search engines not to list it.'],
  [2,'googlebot noindex',page('<meta name="googlebot" content="noindex">'),status('indexing','fail','warn'),'No full indexing points','Google is asked not to list this page.'],
  [2,'heading only in a comment',page('<!-- <h1>x</h1> --><p>a</p>'),status('h1','fail'),'No heading points','No main heading is visible.'],
  [2,'Organization as a plain word',page('<script type="application/ld+json">{"name":"Organization"}</script>'),r=>assert.notEqual(r.check('jsonld').status,'pass'),'No full structured data points','No business entity type is declared.'],
  [2,'decorative image with empty alt',page('<img src="a" alt="">'),r=>assert.notEqual(r.check('img_alt').status,'fail'),'No penalty','Empty alternative text is valid for decorative images.'],
  [2,'GPTBot allowed, another bot blocked',robots('User-agent: GPTBot\nAllow: /\n\nUser-agent: OtherBot\nDisallow: /\n'),r=>assert.doesNotMatch(r.check('ai_crawlers').evidence,/GPTBot/),'None (informational)','Only the blocked service is named.'],
  [2,'all crawlers blocked',robots('User-agent: *\nDisallow: /\n'),r=>assert.doesNotMatch(r.check('ai_crawlers').evidence,/^No blanket/),'None (informational)','All automated visitors are asked to stay out.'],
  [2,'llms.txt is an HTML page',{files:{'/llms.txt':{body:'<html>Not found</html>'}}},r=>assert.doesNotMatch(r.check('llms').evidence,/^Present/),'None (optional)','No usable guide file was found.'],
  [2,'sitemap declared in robots.txt',{files:{'/robots.txt':{body:'Sitemap: https://example.org/map.xml\n'},'/map.xml':{body:'<urlset></urlset>'}}},status('sitemap','pass'),'Sitemap points awarded','The declared sitemap was found.'],
];
for(const [phase,name,input,expect,scoring,explanation,fixed] of cases){
  test(`phase ${phase}: ${name} | ${scoring} | ${explanation} | method 3.0`,{todo:phase===2&&!fixed},async()=>expect(await scan(input)));
}

test('phase 1: findings are not compared across methodology versions | no resolved or regressed items | A new baseline starts with this method | method 3.0',()=>{
  const row=(version,status)=>({created_at:'2026-01-01',summary_json:{version,overall:50},checks_json:[{id:'spf',label:'SPF',status,category:'email_security'}]});
  const diff=assessment.comparison(row('2.0','pass'),row('3.0','fail'));
  assert.deepEqual([diff?.regressed??[],diff?.resolved??[]],[[],[]]);
});

const good={
  resolveMx:[{exchange:'mail.example.org',priority:10}],
  'example.org':[['v=spf1 ','-all']],
  '_dmarc.example.org':txt('v=DMARC1; p=reject')
};
test('phase 1: method 3.0 distinguishes missing records from unavailable lookups',async()=>{
  const complete=await scan({records:good});
  assert.equal(complete.summary.version,'3.0');
  assert.equal(complete.emailScore,100);
  assert.equal(complete.check('dkim').status,'unknown');
  assert.equal(complete.summary.categories.email_security.counted,3);
  for(const [key,id] of [['resolveMx','mx'],['example.org','spf'],['_dmarc.example.org','dmarc']]){
    const r=await scan({records:{...good,[key]:'unavailable'}});
    assert.equal(r.emailScore,null);
    assert.equal(r.summary.overall,null);
    assert.deepEqual(r.summary.categories.email_security.missing,[id]);
    assert.equal(r.check(id).status,'unknown');
    assert.equal(r.check(id).points,0);
    const absent=await scan({records:{...good,[key]:[]}});
    assert.ok(Number.isFinite(absent.emailScore));
    assert.equal(absent.check(id).status,id==='mx'?'warn':'fail');
  }
});
test('phase 1: each essential observation gates its own category and overall score',async()=>{
  const baseline=await scan({records:good});
  assert.ok(Number.isFinite(baseline.summary.overall));
  for(const id of ['https','indexing','x_robots_tag','content_depth','hsts','sec_headers','csp','mx','spf','dmarc']){
    const category=baseline.check(id).category;
    const result=assess(baseline.checks.filter(c=>c.id!==id));
    assert.equal(result.summary.categories[category].score,null,id);
    assert.equal(result.summary.overall,null,id);
    assert.equal(result.readinessLabel,'Incomplete');
  }
});
test('phase 1: sender policy points and legacy or current DMARC testing flags',async()=>{
  for(const [record,status,points] of [['v=spf1 all','fail',0],['v=spf1 +all -all','fail',0],['v=spf1 -all','pass',25],['v=spf1 ?all','warn',15],['other v=spf1 -all','fail',0]]){
    const c=(await scan(spf([record]))).check('spf');
    assert.equal(c.status,status);assert.equal(c.points,points);
  }
  for(const [tags,status,points] of [['p=reject; t=y','warn',16],['p=reject; t=n','pass',30],['p=none','warn',16],['p=reject; pct=0','warn',16],['p=quarantine; pct=50','warn',16],['p=reject;p=none','fail',0],['p=banana','fail',0]]){
    const c=(await scan(dmarc(['v=DMARC1; '+tags]))).check('dmarc');
    assert.equal(c.status,status,tags);assert.equal(c.points,points);
  }
});
test('phase 1: Null MX is excluded, mixed declarations fail',async()=>{
  const empty={priority:0,exchange:'.'};
  const r=await scan({records:{...good,resolveMx:[empty]}});
  assert.equal(r.summary.categories.email_security.counted,2);
  assert.equal(r.emailScore,100);
  assert.equal(r.check('mx').points,0);
  const mixed=await scan({records:{...good,resolveMx:[empty,...good.resolveMx]}});
  assert.equal(mixed.check('mx').status,'fail');
});
test('phase 1: a selector can be revoked while another still publishes a usable key',async()=>{
  const records={...good,'google._domainkey.example.org':txt('v=DKIM1; p=')};
  const c=(await scan({records})).check('dkim');
  assert.equal(c.points,0);assert.match(c.evidence,/Revoked/);
  records['selector1._domainkey.example.org']=txt('v=DKIM1; p=broken');
  assert.equal((await scan({records})).check('dkim').points,0);
  const {publicKey}=require('node:crypto').generateKeyPairSync('rsa',{modulusLength:2048});
  records['selector1._domainkey.example.org']=txt('v=DKIM1; p='+publicKey.export({format:'der',type:'spki'}).toString('base64'));
  const valid=(await scan({records})).check('dkim');
  assert.equal(valid.status,'pass');assert.match(valid.evidence,/selector1/);assert.match(valid.evidence,/Revoked/);
});
test('phase 1: same-method findings compare, different or missing versions reset everything',async()=>{
  const a=await scan({records:good}),b=await scan({records:{...good,...spf(['v=spf1 +all']).records}});
  const row=r=>({summary_json:r.summary,checks_json:r.checks});
  assert.deepEqual(assessment.comparison(row(a),row(b)).regressed,['SPF Record']);
  assert.deepEqual(assessment.comparison(row(b),row(a)).resolved,['SPF Record']);
  for(const version of ['2.0',undefined]){
    const old={...row(a),summary_json:{...a.summary,version}};
    assert.equal(assessment.comparison(old,row(b)),null);
  }
});
test('phase 1: standalone tools surface the same review and failure reasons',()=>{
  const {inspectPublicText}=require('../assets/discovery');
  assert.match(inspectPublicText('spf-checker','v=spf1 +all')[0],/Failed/);
  assert.match(inspectPublicText('dmarc-checker','v=DMARC1; p=reject; pct=0')[0],/receiving provider/);
  assert.throws(()=>inspectPublicText('dmarc-checker','v=DMARC1; p=banana'),/invalid/);
});
test('phase 1: unreadable SPF terms fail, valid syntax does not',()=>{
  const {spf}=require('../assets/email-policy');
  for(const terms of ['incldue:x.com','ip4:999.1.1.1','ip4:1.2.3','ip4:1.2.3.4/33','include:','redirect=','garbage','redirect=a.com redirect=b.com'])
    assert.equal(spf(['v=spf1 '+terms+' -all']).status,'fail',terms);
  assert.equal(spf(['v=spf1 a a/24 mx:example.org//64 ptr ip4:192.0.2.0/24 ip6:2001:db8::/32 include:_spf.example.org exists:%{i}.example.org exp=why.example.org -all']).status,'pass');
});
test('phase 1: DMARC subdomain policy and unreadable tags are reviewed, not failed or ignored',()=>{
  const {dmarc}=require('../assets/email-policy');
  for(const tags of ['sp=none','sp=banana','rua='])assert.equal(dmarc(['v=DMARC1; p=reject; '+tags]).status,'warn',tags);
  assert.equal(dmarc(['v=DMARC1; p=reject; sp=quarantine']).status,'pass');
});
test('phase 1: a published RSA key under 1024 bits earns nothing',async()=>{
  const {publicKey}=require('node:crypto').generateKeyPairSync('rsa',{modulusLength:512});
  const c=(await scan({records:{...good,'google._domainkey.example.org':txt('v=DKIM1; p='+publicKey.export({format:'der',type:'spki'}).toString('base64'))}})).check('dkim');
  assert.equal(c.points,0);assert.match(c.evidence,/Unusable/);
});
test('phase 1: the monthly notice after a method change reports a new baseline',async()=>{
  let notice;
  const tx=async(s,...values)=>{
    const text=s.join('');
    if(text.includes('FOR UPDATE'))return [{}];
    if(text.includes('UPDATE grow_scans'))return [{summary_json:{version:'3.0'},checks_json:[]}];
    if(text.includes('SET last_run'))notice=values[0];
    return [];
  };
  const sql=async s=>s.join('').includes('WITH due')?[{owner_email:'a@example.org',domain:'example.org',challenge:'x'}]:[{summary_json:{version:'2.0'},checks_json:[]}];
  sql.begin=fn=>fn(tx);
  await require('../netlify/functions/_monthly').run(sql,async()=>true,async()=>({body:'{"saved":true,"scanId":"s"}'}));
  assert.match(notice,/new baseline/);
});

test('phase 1.1: malformed SPF names, addresses and prefixes receive no points',async()=>{
  for(const term of ['include:invalid..example.org','include:example.org/24','ip4:192.0.2.1/024','ip4:192.0.2.01','ip6:2001:db8::/064','a:example.org/00','mx:example.org//129','redirect=bad..example.org','exists:bad..example.org']){
    const c=(await scan(spf(['v=spf1 '+term+' -all']))).check('spf');
    assert.equal(c.status,'fail',term);assert.equal(c.points,0,term);
  }
});
test('phase 1.1: unrestricted positive ranges fail and negative or unreachable matches are distinct',async()=>{
  for(const term of ['ip4:0.0.0.0/0','+ip6:::/0','ip4:192.0.2.1/0']){
    const c=(await scan(spf(['v=spf1 '+term+' -all']))).check('spf');
    assert.equal(c.priority,'High');assert.equal(c.points,0);assert.match(c.evidence,/entire IP/);
  }
  const check=require('../assets/email-policy').spf;
  assert.equal(check(['v=spf1 -ip4:0.0.0.0/0 -all']).status,'pass');
  assert.equal(check(['v=spf1 -all ip4:0.0.0.0/0']).status,'warn');
});
test('phase 1.1: valid SPF macros, modifiers and dual prefixes remain accepted',()=>{
  const check=require('../assets/email-policy').spf;
  for(const term of ['include:_spf.example.org.','ip4=192.0.2.1','ip4:192.0.2.0/24','ip6:2001:db8::/32','exists:%{ir}.%{v}._spf.%{d2}','mx:example.org/24//64','a:%{d}//64','exp=why.example.org'])
    assert.equal(check(['v=spf1 '+term+' -all']).status,'pass',term);
});
test('phase 1.1: review unreadable DMARC destinations, allow common reporting mailboxes',async()=>{
  const {inspectPublicText}=require('../assets/discovery');
  for(const rua of ['bad','mailto:broken','mailto:missing@','mailto:a@invalid..example.org','mailto:good@example.org,bad']){
    const record='v=DMARC1; p=reject; rua='+rua;
    const c=(await scan(dmarc([record]))).check('dmarc');
    assert.equal(c.status,'warn',rua);assert.equal(c.points,16);
    assert.match(inspectPublicText('dmarc-checker',record)[0],/Review.*rua/);
  }
  for(const rua of ['mailto:reports+team@example.org','mailto:r@example.org!10m, mailto:a@other.example.org']){
    assert.equal((await scan(dmarc(['v=DMARC1; p=reject; rua='+rua]))).check('dmarc').status,'pass');
  }
});
test('phase 1.1: distinguish non-existent subdomain policy from domain and subdomain defaults',async()=>{
  for(const [tags,status] of [['np=none','warn'],['np=invalid','warn'],['np=reject','pass'],['sp=none; np=reject','warn']]){
    const c=(await scan(dmarc(['v=DMARC1; p=reject; '+tags]))).check('dmarc');
    assert.equal(c.status,status,tags);
    if(tags==='np=none')assert.match(c.evidence,/non-existent/);
  }
});
test('phase 1.1: standalone reports separate empty reporting addresses from unrelated warnings',()=>{
  const {inspectPublicText}=require('../assets/discovery');
  assert.match(inspectPublicText('dmarc-checker','v=DMARC1; p=reject; rua=')[1],/Review the destination/);
  assert.match(inspectPublicText('dmarc-checker','v=DMARC1; p=reject; np=none; rua=mailto:reports@example.org')[1],/delivery unverified/);
  assert.match(inspectPublicText('spf-checker','v=spf1 ip4:192.0.2.01 -all')[0],/Failed/);
});
