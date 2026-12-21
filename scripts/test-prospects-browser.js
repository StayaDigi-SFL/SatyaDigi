// Run from repo root with playwright-core, BROWSER_BIN, local PG settings and a scratch directory argument.
const {chromium}=require('playwright-core');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const postgres=require('postgres');
async function run(){
  assert(process.env.SD_TEST_POSTGRES_PORT && process.argv[2]);
  const sql=(postgres.default||postgres)({host:'127.0.0.1',port:+process.env.SD_TEST_POSTGRES_PORT,username:process.env.PGUSER,database:process.env.PGDATABASE,max:1,onnotice(){}});
  let browser;
  try {
    await sql.unsafe("SET search_path TO pg_temp; CREATE TEMP TABLE lead_prospects(id int, business_name text); INSERT INTO lead_prospects VALUES(800,'Legacy');");
    const ddl=fs.readFileSync('database/consultancy.sql','utf8');
    for(const table of ['commercial_clients','engagements','engagement_events']){
      const start=ddl.indexOf('CREATE TABLE IF NOT EXISTS '+table+' (');
      await sql.unsafe(ddl.slice(start,ddl.indexOf(';',start)).replace('CREATE TABLE','CREATE TEMP TABLE'));
    }
    const schema=fs.readFileSync('database/prospects.sql','utf8').replace('CREATE TABLE','CREATE TEMP TABLE');
    await sql.unsafe(schema);await sql.unsafe(schema);
    await sql.unsafe("INSERT INTO direct_prospects(origin,business_name,bucket,city,notes) SELECT 'referral','Sample '||n,'review','Test','PRIVATE' FROM generate_series(1,52) n");
    require('../netlify/functions/_db').getDb=()=>sql;
    require('../netlify/functions/_portal-auth').verifyAdminKey=e=>e.headers['x-admin-key']==='fixture';
    require('../netlify/functions/_scan-network').safeFetchText=async()=>({status:403,text:'',headers:{},finalUrl:'https://saprie.in/'});
    const {handler}=require('../netlify/functions/prospects');
    browser=await chromium.launch({executablePath:process.env.BROWSER_BIN,headless:true});
    const page=await browser.newPage({acceptDownloads:true,serviceWorkers:'block'});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('dialog',d=>d.type()==='prompt'?d.accept(''):d.dismiss());
    await page.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url()), p=url.pathname;
      if(url.origin!=='http://127.0.0.1')return route.abort();
      if(p==='/sd-ops-8f4k2m/dsa.html'||/^\/assets\/[\w.-]+$/.test(p))return route.fulfill({path:p.slice(1)});
      if(p==='/.netlify/functions/engagements')return route.fulfill({json:{success:true,items:[],directory:[],counts:{}}});
      if(p!=='/.netlify/functions/prospects')return route.abort();
      const r=await handler({httpMethod:req.method(),headers:req.headers(),body:req.postData(),queryStringParameters:Object.fromEntries(url.searchParams)});
      if(r.statusCode>=400)console.log(r.statusCode,r.body);
      await route.fulfill({status:r.statusCode,body:r.body,contentType:'application/json'});
    });
    const el=s=>page.locator(s), rows=el('#prospects-table tbody tr');
    try {
      await page.goto('http://127.0.0.1/sd-ops-8f4k2m/dsa.html');
      await el('#login-pw').fill('fixture');await el('#login-pw').press('Enter');
      await el('#nav-prospects').click();
      await rows.nth(49).waitFor();
      await page.getByText('Next →',{exact:true}).last().click();
      await el('#prospects-table').getByText('← Previous').waitFor();
      assert.equal(await rows.count(),2);
      const download=async name=>{
        const pending=page.waitForEvent('download');
        await page.getByText('Export Filtered CSV').click();
        const file=await pending;
        await file.saveAs(path.join(process.argv[2],name+'.csv'));
        return fs.readFileSync(path.join(process.argv[2],name+'.csv'),'utf8').split('\r\n');
      };
      await el('#pf-city').selectOption('Test');
      await rows.nth(49).waitFor();
      await el('#pr-name').fill('=1+1, "Sāprie"');
      await el('#pr-domain').fill('saprie.in');
      await el('#pr-cat').fill('=1+1');
      await el('#pr-phone').fill('+91 0000000000');
      await el('#pr-run-btn').click();
      assert.equal((await sql.unsafe('SELECT * FROM direct_prospects')).length,52);
      await el('#pr-confirm').check();await el('#pr-assess').check();
      await el('#pr-run-btn').click();
      await el('#pr-run-status').getByText(/Check unavailable/).waitFor();
      await el('#pf-city').selectOption('Test');
      await rows.first().getByText('Sample 52',{exact:true}).waitFor();
      const batch=await download('batch');
      assert.equal(batch.length,53);assert.doesNotMatch(batch.join(),/PRIVATE|Legacy|Sāprie/);
      await el('#pf-city').selectOption('');await el('#pf-search').fill('saprie.in');
      await rows.first().getByText(/Sāprie/).waitFor();
      await rows.nth(1).waitFor({state:'detached'});
      await rows.first().locator('select').selectOption('reviewed');
      await el('#prospects-table option[value=reviewed][selected]').waitFor({state:'attached'});
      const one=await download('single');
      assert.ok(one[1].includes("'=1+1"+String.fromCharCode(34)));
      assert.equal(one.length,2);assert.match(one[1],/"'=1\+1, ""Sāprie"""/);assert.match(one[1],/"reviewed"$/);
      await rows.first().getByText('Promote →').click();
      await rows.first().getByText(/SD-/).waitFor();
      await page.reload();await el('#nav-prospects').click();
      await el('#pf-status').selectOption('promoted');await rows.first().getByText(/SD-/).waitFor();
      assert.equal((await sql.unsafe('SELECT * FROM engagements')).length,1);
      assert.deepEqual(errors,[]);
      console.log('Browser workflow passed, 52 filtered + 1 reviewed record downloaded, promotion persisted');
    }catch(e){console.error((await el('body').innerText()).slice(0,600));throw e;}
  } finally {await browser?.close();await sql.end();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
