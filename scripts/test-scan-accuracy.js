// Known wrong results from the two independent reviews. Run: node --test scripts/test-scan-accuracy.js
// Each case is marked todo until its phase fixes it, so it reports without failing the run.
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
  test(`phase ${phase}: ${name} | ${scoring} | ${explanation} | method 3.0`,{todo:!fixed},async()=>expect(await scan(input)));
}

test('phase 1: findings are not compared across methodology versions | no resolved or regressed items | A new baseline starts with this method | method 3.0',{todo:true},()=>{
  const row=(version,status)=>({created_at:'2026-01-01',summary_json:{version,overall:50},checks_json:[{id:'spf',label:'SPF',status,category:'email_security'}]});
  const diff=assessment.comparison(row('2.0','pass'),row('3.0','fail'));
  assert.deepEqual([diff?.regressed??[],diff?.resolved??[]],[[],[]]);
});
