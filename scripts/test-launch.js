// Offline regression checks. All external services and database calls are fixtures.
const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {parse}=require('parse5');
const fn=name=>require('../netlify/functions/'+name);
let sent,deleted,allowed,accepted,committed;
const sql=async parts=>{
  const text=parts.join('?');
  if(text.includes('grow_rate_limits'))return [{hit_count:allowed?1:4}];
  if(text.includes('DELETE FROM grow_auth_tokens'))deleted=true;
  if(text.includes('FROM grow_scans'))return [{id:'test'}];
  return [];
};
sql.begin=async cb=>{const value=await cb(sql);committed=true;return value;};
fn('_db').getDb=()=>sql;
fn('_engagements').advance=async()=>({id:7,email:'client@example.org',action:'quote'});
beforeEach(()=>{
  Object.assign(process.env,{SD_MAIL_ENABLED:'yes',SD_MAIL_FROM:'test@example.org',
    URL:'https://app.example.org',POSTMARK_SERVER_TOKEN:'fixture',
    CLIENT_PORTAL_JWT_SECRET:'fixture',COMMERCIAL_ADMIN_PASSWORD:'test',ADMIN_PASSWORD:'other'});
  sent=[];deleted=false;allowed=true;accepted=true;committed=false;
  global.fetch=async(url,opts)=>{
    sent.push({url,data:JSON.parse(opts.body),committed});
    return {ok:accepted,json:async()=>({ErrorCode:accepted?0:1})};
  };
});
const request=(fields={})=>fn('auth-request-link').handler({httpMethod:'POST',
  headers:{'x-nf-client-connection-ip':'192.0.2.1'},body:JSON.stringify({email:'client@example.org',...fields})});

test('HTML parser sees complete inline scripts including the print template',()=>{
  for(const file of ['client.html','grow/scan.html','contact.html','sd-ops-8f4k2m/dsa.html']){
    let count=0;
    function visit(node){
      if(node.nodeName==='script'&&!node.attrs.some(a=>a.name==='src'||(a.name==='type'&&/module|json/.test(a.value)))){
        new vm.Script(node.childNodes.map(c=>c.value).join(''),{filename:file});count++;
      }
      for(const c of node.childNodes||[])visit(c);
    }
    visit(parse(fs.readFileSync(file,'utf8')));assert(count>0);
  }
});
test('workspace and report access use private, single-use link formats',async()=>{
  for(const fields of [{},{scanId:'test'}]){
    const res=await request(fields);
    assert.equal(res.statusCode,200);
    const {url,data}=sent.at(-1);
    assert.equal(url,'https://api.postmarkapp.com/email');
    assert.equal(data.TrackLinks,'None');
    const link=new URL(data.TextBody.split('\n\n').find(part=>part.startsWith('https://')));
    assert.equal(link.origin,process.env.URL);
    assert.equal(link.pathname,fields.scanId?'/grow/scan':'/client.html');
    const token=new URLSearchParams(link.hash.slice(1)).get(fields.scanId?'token':'access');
    assert.equal(token.length,48);
    assert(!res.body.includes(token));
  }
});
test('missing configuration hides sign-in and refuses token requests',async()=>{
  delete process.env.POSTMARK_SERVER_TOKEN;
  assert.equal(JSON.parse((await fn('public-config').handler()).body).emailAccess,false);
  assert.equal((await request()).statusCode,503);assert.equal(sent.length,0);
});
test('rejected mail invalidates pending token and reports failure',async()=>{
  accepted=false;assert.equal((await request()).statusCode,503);assert(deleted);
});
test('rate limiting stops delivery',async()=>{
  allowed=false;assert.equal((await request()).statusCode,429);assert.equal(sent.length,0);
});
test('invites and customer updates exclude placeholder recipients and foreign links',async()=>{
  const send=fn('_portal-auth').sendInviteEmail;
  assert.equal(await send({to:'client@example.org',inviteUrl:'/client.html?invite=test'}),true);
  assert.equal(await send({to:'client@example.org',inviteUrl:'https://unrelated.example/'}),false);
  assert.equal(await fn('_mail').notify({email:'direct-1@pending.satyadigi.invalid',action:'deliver'}),false);
  assert.equal(fn('_mail').notify({email:'client@example.org',action:'assign'}),null);
  assert.equal(sent.length,1);
});
test('quote delivery failure does not roll back the committed quote',async()=>{
  accepted=false;
  const res=await fn('engagements').handler({httpMethod:'POST',headers:{'x-admin-key':'test'},body:'{}'});
  assert.equal(sent[0].committed,true);
  assert.deepEqual(JSON.parse(res.body),{success:true,emailSent:false});
});
test('email notices cover delivery and renewal without client details',async()=>{
  for(const action of ['schedule','deliver','review','quote']){
    assert(await fn('_mail').notify({email:'client@example.org',id:55,action,renewal:action==='quote',detail:'PRIVATE'}));
    assert(!sent.at(-1).data.TextBody.includes('PRIVATE'));
  }
  assert.match(sent.at(-1).data.Subject,/renewal quotation/);
});
