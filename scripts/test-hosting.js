const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wrap = require('../api/_adapter');
const { rateIdentity } = require('../netlify/functions/_rate');
const { origin } = require('../netlify/functions/_origin');
const cron = require('../api/monthly-monitor');
async function call(handler, headers, method = 'GET', url = '/api/monthly-monitor') {
  const res = { setHeader() {}, end(body) { this.body = body; } };
  await handler({ url, headers, method, body: '' }, res);
  return res;
}
test('only the platform connection determines the rate bucket', async () => {
  const fake = { 'x-nf-client-connection-ip':'192.0.2.11', 'x-forwarded-for':'192.0.2.12', 'x-real-ip':'192.0.2.13' };
  const handler = wrap(event => ({body: JSON.stringify(rateIdentity(event.headers))}));
  for (const [ip, result] of [[undefined,null],['bad',null],['192.0.2.3, 192.0.2.4',null],
    ['192.0.2.4','192.0.2.4'],['2001:db8::3','2001:db8:0:0::/64']]) {
    const r = await call(handler, {...fake,'X-Vercel-Forwarded-For':ip});
    assert.equal(JSON.parse(r.body),result);
  }
  assert.equal(rateIdentity(fake),'192.0.2.11');
});
test('links use HTTPS configuration, independent of caller headers', () => {
  assert.equal(origin({VERCEL_URL:'preview.example'}),'https://preview.example');
  assert.equal(origin({VERCEL_ENV:'production',VERCEL_PROJECT_PRODUCTION_URL:'prod.example',VERCEL_URL:'deploy.example'}),'https://prod.example');
  assert.equal(origin({URL:'https://native.example/'}),'https://native.example');
  assert.equal(origin({SD_PUBLIC_URL:'https://app.example',URL:'https://native.example'}),'https://app.example');
  for(const value of ['http://app.example','https://user@app.example','https://app.example/path','https://app.example?x']) {
    assert.equal(origin({SD_PUBLIC_URL:value,VERCEL_URL:'preview.example'}),'');
  }
});
test('both Vercel paths require an authenticated GET even when monitoring is disabled', async t => {
  const saved = {...process.env};
  t.after(() => {for(const k of ['SD_MONTHLY_ENABLED','CRON_SECRET']) {
    if(saved[k]===undefined) delete process.env[k]; else process.env[k]=saved[k];
  }});
  delete process.env.SD_MONTHLY_ENABLED;
  for(const url of ['/api/monthly-monitor','/.netlify/functions/monthly-monitor']) {
    delete process.env.CRON_SECRET;
    const invoke = (authorization,method) => call(cron,{authorization},method,url);
    assert.equal((await invoke('Bearer undefined')).statusCode,503);
    process.env.CRON_SECRET='fixture';
    assert.equal((await invoke()).statusCode,401);
    assert.equal((await invoke('Bearer invalid')).statusCode,401);
    assert.equal((await invoke('Bearer fixture','POST')).statusCode,405);
    assert.equal(JSON.parse((await invoke('Bearer fixture')).body).skipped,true);
  }
});
test('both builds use a restricted public directory and preserve the legacy API route', () => {
  const config = require('../vercel.json');
  assert.equal(config.outputDirectory,'public-build');
  assert.match(fs.readFileSync(path.join(__dirname,'../netlify.toml'),'utf8'),/publish = "public-build"/);
  assert.ok(config.rewrites.some(r=>r.source==='/.netlify/functions/:fn' && r.destination==='/api/:fn'));
  const files=require('../public-files.json');
  for(const name of ['index.html','grow/scan.html','client.html','sd-ops-8f4k2m/dsa.html','assets/email-policy.js','assets/horizontal-midnight.svg','assets/horizontal-paper.svg','assets/mark-gold.svg','apple-touch-icon.png','favicon.svg','logo.png'])assert.ok(files.includes(name));
  for(const name of files) {
    assert.match(name,/^(?:assets\/(?:horizontal-(?:midnight|paper)|mark-gold)\.svg|assets\/[\w.-]+\.(?:css|png|webp|js)|[\w.-]+\.(?:html|svg|png|xml|txt)|(?:sd-ops-8f4k2m|grow|guides|research|secure|services|tools)\/[\w.-]+\.html)$/);
    assert.ok(fs.statSync(path.join(__dirname,'..',name)).isFile());
  }
});

test('one shared database works only when explicitly allowed',()=>{
  const {getDb}=require('../netlify/functions/_db');
  const saved={...process.env};
  try{
    const url='postgres://owner:x@localhost/shared';
    Object.assign(process.env,{DATABASE_URL:url,DSA_DATABASE_URL:url});
    delete process.env.SD_SHARED_DATABASE;
    assert.throws(()=>getDb('DSA_DATABASE_URL'),/separate database/);
    process.env.SD_SHARED_DATABASE='yes';
    assert.ok(getDb('DSA_DATABASE_URL'));
  }finally{process.env=saved;}
});
