// Offline checks for every email, with a stand-in mail provider.
const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fn=name=>require('../netlify/functions/'+name);
let sent,isNew;
const sql=async parts=>{
  const text=parts.join('?');
  if(text.includes('grow_rate_limits'))return [{hit_count:1}];
  if(text.includes('INSERT INTO queries'))return [{id:42,created_at:new Date()}];
  if(text.includes('INSERT INTO grow_users'))return [{email:'a@example.org',is_new:isNew}];
  return [];
};
fn('_db').getDb=()=>sql;
beforeEach(()=>{
  sent=[];isNew=true;
  Object.assign(process.env,{SD_MAIL_ENABLED:'yes',SD_MAIL_FROM:'info@example.org',URL:'https://app.example.org',
    POSTMARK_SERVER_TOKEN:'fixture',SD_SCHEMA_MANAGED:'yes',SD_ALERT_TO:'owner@example.org'});
  global.fetch=async(url,opts)=>{sent.push(JSON.parse(opts.body));return {ok:true,json:async()=>({ErrorCode:0})};};
});
const emails=fn('_emails');
const sample={link:'/client.html#access=x',scanId:'s1',ref:'SD-7',area:'Forensics',action:'quote',id:7,
  domain:'example.org',date:'11 January 2027'};

test('every email sends with a link on our own site and no blank values',async()=>{
  for(const name of emails.names)assert.equal(await emails.deliver('a@example.org',name,sample),true,name);
  for(const m of sent){
    assert(m.Subject && m.HtmlBody.includes('https://app.example.org/'),m.Subject);
    assert(!/undefined|\[object/.test(m.Subject+m.TextBody),m.Subject);
  }
});
test('a link to another site is never sent',async()=>{
  assert.equal(await emails.deliver('a@example.org','signInLink',{link:'https://evil.example/x'}),false);
  assert.equal(sent.length,0);
});
test('an enquiry is acknowledged and the owner alerted, without repeating what was typed',async()=>{
  const res=await fn('submit-query').handler({httpMethod:'POST',headers:{},body:JSON.stringify({name:'Secret Name',
    email:'victim@example.org',clientType:'Individual',service:'Mobile forensics',description:'private words',consent:true})});
  assert.equal(res.statusCode,200);
  assert.deepEqual(sent.map(m=>m.To).sort(),['owner@example.org','victim@example.org']);
  for(const m of sent)assert(!/Secret Name|private words|Mobile forensics/.test(m.Subject+m.TextBody));
});
test('only a new self-service sign-in is welcomed',async()=>{
  const {upsertGrowUser}=fn('_grow-users');
  const user=await upsertGrowUser(sql,{email:'a@example.org',authProvider:'google'});
  assert.equal(sent.length,1);assert(!('is_new' in user));
  isNew=false;await upsertGrowUser(sql,{email:'a@example.org',authProvider:'google'});
  assert.equal(sent.length,1);
});
test('nothing is sent while mail is off',async()=>{
  delete process.env.SD_MAIL_ENABLED;
  assert.equal(await emails.deliver('a@example.org','welcome'),false);
  assert.equal(sent.length,0);
});
