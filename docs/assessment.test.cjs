const test=require('node:test');
const assert=require('node:assert/strict');
const {assess,comparison,present}=require('../netlify/functions/_assessment');
const row=(id,category,points)=>({id,category,label:id,points,maxPoints:10,status:points===10?'pass':'fail'});
// Every essential check needs a result, or the category score is withheld.
const base=[...['title','https','indexing','x_robots_tag'].map(id=>row(id,'website_seo',10)),
  row('content_depth','ai_discoverability',10),...['hsts','sec_headers','csp'].map(id=>row(id,'web_security',0)),
  ...['mx','spf','dmarc'].map(id=>row(id,'email_security',10))];
test('web security contributes a quarter and optional records never contribute',()=>{
  const rows=[...base,row('llms','ai_discoverability',0),row('bimi','email_security',10),{...row('dkim','email_security',0),status:'unknown'}];
  const {summary,topFindings}=assess(rows);
  assert.equal(summary.overall,75);
  assert.equal(summary.unknownCount,1);
  assert.equal(summary.infoCount,2);
  assert.deepEqual(topFindings.map(c=>c.id),['hsts','sec_headers','csp']);
});
test('missing evidence is not a perfect or failing category',()=>{
  const data=assess(base.map(c=>c.id==='hsts'?{...c,status:'unknown'}:c));
  assert.equal(data.summary.overall,null);
  assert.equal(data.summary.categories.web_security.score,null);
  assert.deepEqual(data.topFindings.map(c=>c.id),['sec_headers','csp']);
});
test('historical values and status survive without old instructions',()=>{
  const c=present({id:'dkim',status:'warn',fix:'old instructions',effort:'estimate'},true);
  assert.equal(c.status,'warn');
  assert(!('fix' in c || 'effort' in c));
});
test('only confirmed changes are reported, and changing coverage suppresses score deltas',()=>{
  const scan=rows=>{const {checks,summary}=assess(rows);return {summary_json:summary,checks_json:checks};};
  const before=scan([...base,{...row('dmarc','email_security',10),evidence:'one'}]);
  const after=scan([...base.slice(1),{...row('dmarc','email_security',10),evidence:'two'}].map(c=>c.id==='hsts'?{...c,status:'pass',points:10}:c));
  const diff=comparison(before,after);
  assert.equal(diff.previous,null);
  assert.deepEqual(diff.resolved,['hsts']);
  assert.deepEqual(diff.configuration,['dmarc']);
});
