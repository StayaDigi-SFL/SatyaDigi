// Run against a migrated local test database. Roll back all test records.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {advance} = require('../netlify/functions/_engagements');
const {getDb} = require('../netlify/functions/_db');
assert(['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname));
const sql = getDb();
const rollback = new Error('test rollback');
async function journey(tx) {
  const uid = randomUUID();
  const email = uid+'@example.com';
  const due = new Date(Date.now()+86400000).toISOString().slice(0,10);
  await tx`INSERT INTO grow_scans(id,domain,readiness_label) VALUES(${uid},'example.com','Test')`;
  await tx`UPDATE grow_scans SET unlocked_by=${email} WHERE id=${uid}`;
  const [{id}] = await tx`SELECT id FROM engagements WHERE email=${email}`;
  const stages = async () => (await tx`SELECT stage FROM engagement_events WHERE engagement_id=${id} ORDER BY id`).map(x=>x.stage);
  assert.deepEqual(await stages(),['Visitor','Scanner','Lead']);
  let revision=0;
  async function move(user,action,fields={}){
    await advance(tx,{id,revision,action,due,...fields},user);
    revision++;
  }
  const quote={currency:'USD',amount:'250',term:'Monthly',scope:'Test maintenance'};
  await assert.rejects(move(email,'quote',quote),{status:403});
  await move(null,'quote',quote);
  await assert.rejects(move('other@example.com','accept'),{status:404});
  await assert.rejects(advance(tx,{id,revision:0,action:'accept'},email),{status:409});
  await move(email,'decline',{note:'Add backup review'});
  await assert.rejects(move(email,'accept'),{status:409});
  await move(null,'quote',{...quote,scope:'Test maintenance and backup review'});
  await move(email,'accept');
  await move(null,'start',{note:'Scope'});
  await move(null,'deliver',{note:'Handover'});
  await move(email,'correct',{note:'Please include handover'});
  await assert.rejects(move(email,'confirm'),{status:409});
  await move(null,'deliver',{note:'Revised handover'});
  await move(email,'confirm');
  await tx`INSERT INTO grow_monitor(owner_email,domain,challenge) VALUES(${email},'example.com','test')`;
  await tx`DELETE FROM grow_monitor WHERE owner_email=${email}`;
  await move(email,'renew');
  await move(null,'quote',quote);
  await move(email,'accept');
  assert.deepEqual((await stages()).slice(3),['Quotation','Revision','Quotation','Client','Project','Delivery','Corrections','Delivery','Monitoring','Monitoring','Monitoring','Renewal','Quotation','Renewed']);
  const [renewed]=await tx`SELECT periods,proposals FROM engagements WHERE id=${id}`;
  assert.equal(renewed.periods[0].delivery,'Revised handover');
  assert.equal(renewed.proposals.length,3);
  await move(null,'start',{note:'New period'});
  assert.equal((await tx`SELECT * FROM commercial_clients WHERE email=${email}`).length,1);
  throw rollback;
}
sql.begin(journey).catch(err=>{
  if(err!==rollback)throw err;
  console.log('Engagement journey passed. Test records rolled back.');
}).finally(()=>sql.end());
