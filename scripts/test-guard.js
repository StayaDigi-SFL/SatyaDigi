// Offline checks for the sign-in and form limits. The database is a fixture.
const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fn=name=>require('../netlify/functions/'+name);
let counts,down;
const sql=async(parts,key)=>{
  if(down)throw Error('offline');
  const text=parts.join('?');
  if(text.includes('INSERT INTO grow_rate_limits'))return [{hit_count:counts[key]=(counts[key]||0)+1}];
  if(text.includes('UPDATE grow_rate_limits')){counts[key]--;return [];}
  return [];
};
fn('_db').getDb=()=>sql;
beforeEach(()=>{counts={};down=false;Object.assign(process.env,{COMMERCIAL_ADMIN_PASSWORD:'right',ADMIN_PASSWORD:'other'});});
const {guardAdmin}=fn('_guard');
let reached;
const handler=guardAdmin(async()=>{reached++;return {statusCode:200};});
const call=(key,ip='192.0.2.1')=>handler({httpMethod:'GET',headers:{'x-nf-client-connection-ip':ip,...(key?{'x-admin-key':key}:{})}});

test('a correct admin key is never limited',async()=>{
  for(let i=0;i<60;i++)assert.equal((await call('right')).statusCode,200);
});
test('wrong keys are cut off, and the right key cannot be used to confirm a guess',async()=>{
  for(let i=0;i<10;i++)await call('wrong');
  reached=0;
  assert.equal((await call('wrong')).statusCode,429);
  assert.equal((await call('right')).statusCode,429);
  assert.equal(reached,0);
  assert.equal((await call('right','192.0.2.2')).statusCode,200);
});
test('parallel guesses cannot exceed the limit',async()=>{
  reached=0;
  await Promise.all(Array.from({length:80},()=>call('wrong')));
  assert.equal(reached,10);
});
test('requests without a key skip the counter, and an unreachable counter refuses keys',async()=>{
  down=true;
  assert.equal((await call()).statusCode,200);
  assert.equal((await call('right')).statusCode,503);
});
test('the contact form stops after five messages',async()=>{
  const send=()=>fn('submit-query').handler({httpMethod:'POST',headers:{'x-nf-client-connection-ip':'192.0.2.9'},
    body:JSON.stringify({name:'A',email:'a@example.org',clientType:'SME',service:'Other',description:'Hi',consent:true})});
  for(let i=0;i<5;i++)assert.notEqual((await send()).statusCode,429);
  assert.equal((await send()).statusCode,429);
});
test('client password sign-in stops after ten tries from one address',async()=>{
  process.env.CLIENT_PORTAL_JWT_SECRET='fixture';
  fn('_portal-schema').ensurePortalSchema=async()=>{};
  const login=()=>fn('client-auth').handler({httpMethod:'POST',headers:{'x-nf-client-connection-ip':'192.0.2.3'},
    body:JSON.stringify({action:'login',email:'a@example.org',password:'guess'})});
  for(let i=0;i<10;i++)assert.equal((await login()).statusCode,401);
  assert.equal((await login()).statusCode,429);
});
