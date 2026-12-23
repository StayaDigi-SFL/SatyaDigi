// Offline checks. Run from the site root with node scripts/test-discovery.js
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
const {inspectPublicText:inspect}=require('../assets/discovery');
const {searchRows}=require('../assets/search-intelligence');
async function test(){
  const urls=Array.from(read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]);
  assert.ok(urls.length>0);
  assert.equal(urls.length,new Set(urls).size);
  const titles=new Set();
  for(const url of urls){
    const file=(new URL(url).pathname.slice(1)||'index')+'.html';
    const html=read(file);
    assert.equal((html.match(/<h1\b/gi)||[]).length,1,file);
    assert.ok(html.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i)?.[0].includes('href="'+url+'"'),file);
    assert.match(html,/<meta\b[^>]*name=["']description["'][^>]*>/i,file);
    const title=html.match(/<title>(.*?)<\/title>/i)?.[1];
    assert.ok(title&&!titles.has(title),file);
    titles.add(title);
    for(const mirror of ['llms.txt','llms-full.txt'])assert.ok(read(mirror).includes(url),file);
    let graphs=0;
    for(const [,attrs,body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
      if(attrs.includes('application/ld+json')){JSON.parse(body);graphs++;}
      else if(!/src=|type=/.test(attrs))new vm.Script(body,{filename:file});
    }
    assert.ok(graphs,file);
  }
  assert.match(inspect('spf-checker','v=spf1 include:example.org ~all').join(),/Softfail/);
  assert.match(inspect('dmarc-checker','v=DMARC1; p=reject').join(),/reject/);
  assert.throws(()=>inspect('dmarc-checker','v=DMARC1; p=none; p=reject'));
  assert.match(inspect('security-headers','Strict-Transport-Security: max-age=60').join(),/Positive/);
  assert.match(inspect('schema-checker','{"@type":"Organization"}').join(),/Organization/);
  assert.throws(()=>inspect('schema-checker','{'));
  assert.deepEqual(searchRows('Top queries,Clicks,Impressions,CTR,Position\r\n"web, seo",5,"1,000",0.5%,4.2'),[['web, seo',5,1000,'0.50%',4.2]]);
  assert.throws(()=>searchRows('bad,headers\n1,2'));
  const edge=await import('data:text/javascript;base64,'+Buffer.from(read('netlify/edge-functions/markdown-negotiation.js')).toString('base64'));
  const res=await edge.default(new Request('https://satyadigi.com/grow/seo-services',{headers:{Accept:'text/markdown'}}),{next:async()=>new Response(read('grow/seo-services.html'),{headers:{'Content-Type':'text/html'}})});
  assert.match(await res.text(),/^# .+[\s\S]*### .+[\s\S]*## Related pages/m);
  console.log(urls.length+' pages, offline tools, search imports and Markdown passed');
}
test().catch(e=>{console.error(e.message.slice(0,250),e.stack.split('\n').find(x=>x.includes('test-discovery.js')));process.exitCode=1;});
