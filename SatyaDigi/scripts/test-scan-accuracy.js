// Known wrong results from the two independent reviews. Run: node --test scripts/test-scan-accuracy.js
// All cases are enforced. DNS and web transports are simulated.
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
for(const [phase,name,input,expect,scoring,explanation] of cases){
  test(`phase ${phase}: ${name} | ${scoring} | ${explanation} | method 3.1`,async()=>expect(await scan(input)));
}

test('phase 1: findings are not compared across methodology versions | no resolved or regressed items | A new baseline starts with this method | method 3.1',()=>{
  const row=(version,status)=>({created_at:'2026-01-01',summary_json:{version,overall:50},checks_json:[{id:'spf',label:'SPF',status,category:'email_security'}]});
  const diff=assessment.comparison(row('2.0','pass'),row('3.1','fail'));
  assert.deepEqual([diff?.regressed??[],diff?.resolved??[]],[[],[]]);
});

const good={
  resolveMx:[{exchange:'mail.example.org',priority:10}],
  'example.org':[['v=spf1 ','-all']],
  '_dmarc.example.org':txt('v=DMARC1; p=reject')
};
test('phase 1: method 3.1 distinguishes missing records from unavailable lookups',async()=>{
  const complete=await scan({records:good});
  assert.equal(complete.summary.version,'3.1');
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
  for(const version of ['2.0','3.0',undefined]){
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
    if(text.includes('UPDATE grow_scans'))return [{summary_json:{version:'3.1'},checks_json:[]}];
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

test('phase 2: DOM attributes, entities, hidden nodes and decorative images',async()=>{
  const r=await scan(page(`<html lang="zh-Hant-TW"><head><title>A &amp; B Business Studio</title>
    <meta content="width=device-width" name=viewport><link href="/" rel=canonical>
    <meta content="index, follow" name=robots></head><body><h1>Business</h1>
    <!-- <h1>comment</h1> --><script>"<h1>script</h1>"</script><template><h1>inactive</h1></template>
    <aside hidden><h1>hidden</h1><img src="x"></aside><img alt="" src="deco"></body></html>`));
  for(const id of ['h1','title','html_lang','canonical','viewport','indexing','img_alt'])assert.equal(r.check(id).status,'pass',id);
  assert.match(r.check('title').evidence,/A & B/);
  assert.match(r.check('img_alt').evidence,/1 explicitly empty/);
  assert.equal((await scan(page('<img alt=""><img>'))).check('img_alt').status,'warn');
});
test('phase 2: conflicting, invalid and external canonicals do not receive full credit',async()=>{
  for(const link of ['<link rel=canonical href="">','<link rel=canonical href="#fragment">','<link rel=canonical href="mailto:hello@example.org">','<link rel=canonical href="/a"><link rel=canonical href="/b">']){
    assert.equal((await scan(page(link))).check('canonical').points,0);
  }
  const cross=(await scan(page('<base href="https://other.example.org/"><link rel=canonical href="offer?ref=private">'))).check('canonical');
  assert.equal(cross.points,4);assert.match(cross.evidence,/other.example.org\/offer/);assert.doesNotMatch(cross.evidence,/private/);
});
test('phase 2: noindex is distinct from image-preview restrictions and includes targeted directives',async()=>{
  for(const [value,expected] of [['max-image-preview:none','pass'],['googlebot: noindex, follow','fail'],['none','fail']]){
    assert.equal((await scan(head({'x-robots-tag':value}))).check('x_robots_tag').status,expected);
  }
  const r=await scan(page('<meta content="all" name=robots><meta content="NONE" name=GoogleBot>'));
  assert.match(r.check('indexing').evidence,/googlebot/);
});
test('phase 2: typed JSON-LD graphs and sameAs URLs are evaluated independently',async()=>{
  const ld=data=>scan(page('<script type="application/ld+json">'+JSON.stringify(data)+'</script>'));
  const typed=await ld({'@context':'https://schema.org','@graph':[{'@type':['Organization','Service'],sameAs:['https://example.org/profile']}]});
  assert.equal(typed.check('jsonld').status,'pass');assert.equal(typed.check('entity_sameas').status,'pass');
  const fake=await ld({'@context':{'@type':'Organization'},name:'Product',sameAs:[]});
  assert.equal(fake.check('jsonld').points,0);assert.equal(fake.check('entity_sameas').points,0);
});
test('phase 2: positive HSTS needs HTTPS and one valid age, report-only CSP is not enforcement',async()=>{
  const {headers}=require('../assets/web-policy');
  const valid={'strict-transport-security':'max-age=15552000; includeSubDomains','content-security-policy':"default-src 'self'; frame-ancestors 'none'",'x-content-type-options':'Nosniff'};
  const r=await scan(head(valid));
  for(const id of ['hsts','csp','sec_headers'])assert.equal(r.check(id).status,'pass');
  assert.equal(headers(valid,false).hsts,false);
  assert.equal(headers({'strict-transport-security':'max-age=0; max-age=100'}).hsts,false);
  const weak=await scan(head({'x-frame-options':'ALLOWALL','content-security-policy-report-only':"default-src 'none'",'x-content-type-options':'not-nosniff'}));
  assert.equal(weak.check('csp').points,0);assert.equal(weak.check('sec_headers').points,0);
  assert.equal(headers({'content-security-policy':"default-src 'self'; script-src *; frame-ancestors *",'x-frame-options':'DENY'}).framing,false);
});
test('phase 2: browser text tools reuse server policy and schema rules',()=>{
  const {inspectPublicText}=require('../assets/discovery');
  const lines=inspectPublicText('security-headers',"Strict-Transport-Security: max-age=0\nContent-Security-Policy: default-src *\nX-Frame-Options: invalid");
  assert.match(lines[0],/disabled/);assert.match(lines[1],/Review script/);assert.match(lines[2],/No recognised/);
  assert.match(inspectPublicText('schema-checker','{"name":"Organization"}').join(),/No recognised business/);
});
test('phase 2: specific crawler groups override wildcard and merge duplicate groups',()=>{
  const {robots}=require('../netlify/functions/_scan-files');
  const group=robots('User-agent: *\nDisallow: / # general\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nAllow: /\nUser-agent: gptbot\nDisallow: /private');
  assert.deepEqual(group.blocked,['PerplexityBot','Google-Extended','OAI-SearchBot']);
  assert.deepEqual(robots('User-agent: GPTBot\nDisallow: /\nUser-agent: GPTBot\nAllow: /').blocked,[]);
});
test('phase 2: HTML fallback files are not robots directives, sitemaps or text guides',async()=>{
  const fake={body:'<!doctype html><title>Missing</title><!-- <urlset> -->'};
  const r=await scan({files:{'/robots.txt':fake,'/sitemap.xml':fake,'/llms.txt':fake}});
  assert.equal(r.check('robots').status,'warn');assert.equal(r.check('sitemap').status,'warn');
  assert.equal(r.check('llms').points,0);assert.equal(r.check('ai_crawlers').status,'unknown');
});
test('phase 2: external sitemap declarations remain unverified and alternate local index is recognised',async()=>{
  const external='Sitemap: https://other.example.org/external.xml';
  let r=await scan({files:{'/robots.txt':{body:external},'/external.xml':{body:'<urlset/>'}}});
  assert.equal(r.check('sitemap').status,'unknown');
  r=await scan({files:{'/robots.txt':{body:external+'\nSitemap: /index.xml'},'/index.xml':{body:'<?xml version="1.0"?><!-- test --><sitemapindex/>'}}});
  assert.equal(r.check('sitemap').status,'pass');assert.match(r.check('sitemap').evidence,/index.xml/);
});
test('phase 2: a non-HTML response cannot generate website or AI scores',async()=>{
  const r=await scan({files:{'/':{body:'{"domain":"example.org"}',headers:{'content-type':'application/json'}}}});
  assert.equal(r.seoScore,null);assert.equal(r.summary.categories.ai_discoverability.score,null);
  assert.equal(r.summary.overall,null);
});
test('phase 2: a sitemap with a stylesheet instruction is found',async()=>{
  const body='\uFEFF<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="s.xsl"?>\n<!-- note --><urlset></urlset>';
  assert.equal((await scan({files:{'/sitemap.xml':{body}}})).check('sitemap').status,'pass');
});
test('phase 2: a homepage canonical naming another page is reviewed',async()=>{
  for(const [href,status] of [['/old-page','warn'],['https://example.org/','pass'],['/index.html','pass']]){
    const c=(await scan(page('<head><link rel="canonical" href="'+href+'"></head>'))).check('canonical');
    assert.equal(c.status,status,href);
  }
});
test('phase 2: common local business types are recognised',async()=>{
  for(const type of ['Dentist','Restaurant','LegalService','https://schema.org/BeautySalon'])
    assert.equal((await scan(page('<script type="application/ld+json">{"@type":"'+type+'"}</script>'))).check('jsonld').status,'pass',type);
});
test('phase 2: a nonce with strict-dynamic is accepted, inline script alone is not',async()=>{
  for(const [policy,status] of [["script-src 'nonce-abc123' 'strict-dynamic' 'unsafe-inline' https:",'pass'],
    ["script-src 'strict-dynamic' 'unsafe-inline'",'warn'],["script-src 'unsafe-inline' https:",'warn']])
    assert.equal((await scan(head({'content-security-policy':policy}))).check('csp').status,status,policy);
});
test('phase 2: a text guide may mention HTML tags',async()=>{
  const c=(await scan({files:{'/llms.txt':{body:'# Guide\n\nAdd the <script> tag to each page.'}}})).check('llms');
  assert.match(c.evidence,/Non-empty text/);
});
