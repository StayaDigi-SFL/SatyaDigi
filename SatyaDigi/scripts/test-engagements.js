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
const isoDay = d => d instanceof Date ? d.toISOString().slice(0,10) : String(d).slice(0,10);
async function testAssignAndReject(tx) {
  const due = new Date(Date.now()+86400000).toISOString().slice(0,10);
  const followupDue = new Date(Date.now()+2*86400000).toISOString().slice(0,10);
  const followupDue2 = new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  const quote = {currency:'USD',amount:'250',term:'Monthly',scope:'Test maintenance'};

  // 1. Reject moves Quotation -> Closed.
  const uid1 = randomUUID(), email1 = uid1+'@example.com';
  await tx`INSERT INTO grow_scans(id,domain,readiness_label) VALUES(${uid1},'example.com','Test')`;
  await tx`UPDATE grow_scans SET unlocked_by=${email1} WHERE id=${uid1}`;
  const [{id:id1}] = await tx`SELECT id FROM engagements WHERE email=${email1}`;
  await advance(tx,{id:id1,revision:0,action:'quote',due,...quote},null);
  await assert.rejects(advance(tx,{id:id1,revision:1,action:'reject',note:'Staff cannot reject'},null),{status:403});
  await advance(tx,{id:id1,revision:1,action:'reject',note:'Budget paused'},email1);
  const [closed] = await tx`SELECT stage,feedback,next_on FROM engagements WHERE id=${id1}`;
  assert.equal(closed.stage,'Closed');
  assert.equal(closed.feedback,'Budget paused');
  assert.equal(closed.next_on,null);
  const rejectStages = (await tx`SELECT stage FROM engagement_events WHERE engagement_id=${id1} ORDER BY id`).map(x=>x.stage);
  assert.deepEqual(rejectStages.slice(-2),['Quotation','Closed']);

  // 2. Assign sets followup_on without overwriting target_date or renewal_on.
  const uid2 = randomUUID(), email2 = uid2+'@example.com';
  await tx`INSERT INTO grow_scans(id,domain,readiness_label) VALUES(${uid2},'example.com','Test')`;
  await tx`UPDATE grow_scans SET unlocked_by=${email2} WHERE id=${uid2}`;
  const [{id:id2}] = await tx`SELECT id FROM engagements WHERE email=${email2}`;
  let rev=0;
  const step=async(user,action,fields={})=>{await advance(tx,{id:id2,revision:rev,action,due,...fields},user);rev++;};
  await step(null,'quote',quote);
  await step(email2,'accept');
  await step(null,'start',{note:'Scope'});
  await step(null,'assign',{assignee:'Consultant A',due:followupDue,note:'Check progress'});
  const [afterTarget]=await tx`SELECT assigned_to,followup_on,target_date,renewal_on FROM engagements WHERE id=${id2}`;
  assert.equal(afterTarget.assigned_to,'Consultant A');
  assert.equal(isoDay(afterTarget.followup_on),followupDue);
  assert.equal(isoDay(afterTarget.target_date),due);
  assert.equal(afterTarget.renewal_on,null);

  await step(null,'deliver',{note:'Handover'});
  await step(email2,'confirm');
  await step(null,'schedule',{due});
  await step(null,'assign',{assignee:'Consultant B',due:followupDue2,note:'Renewal check'});
  const [afterRenewal]=await tx`SELECT assigned_to,followup_on,target_date,renewal_on FROM engagements WHERE id=${id2}`;
  assert.equal(afterRenewal.assigned_to,'Consultant B');
  assert.equal(isoDay(afterRenewal.followup_on),followupDue2);
  assert.equal(isoDay(afterRenewal.renewal_on),due);
  throw rollback;
}
async function testWorkspace(tx){
  const {workspace}=require('../netlify/functions/engagements');
  const read=async (query={},user=null)=>JSON.parse((await workspace(tx,!user,user,query)).body);
  const tag=randomUUID();
  const email=tag+'@example.com';
  const base=(await read({summary:'1'})).counts;
  const [client]=await tx`INSERT INTO commercial_clients(email,name) VALUES(${email},'Test') RETURNING id`;
  await tx`INSERT INTO engagements(email,source,service,stage,client_id,accepted_terms,quote)
    SELECT ${tag}||n||'@example.com','Test','Test','Project',${client.id},
      '{"currency":"USD","amount":"100","term":"Monthly"}','{}' FROM generate_series(1,60) n`;
  const first=await read({search:tag,mode:'services',summary:'1'});
  const second=await read({search:tag,mode:'services',dirOffset:first.pageSize,summary:'1'});
  assert.equal(first.directory.length,50);
  assert.equal(second.directory.length,10);
  assert.equal(new Set([...first.directory,...second.directory].map(r=>r.email)).size,60);
  assert.equal(first.counts.monthlyTotals.USD,(base.monthlyTotals.USD||0)+6000);
  assert.equal(first.counts.activeServices,base.activeServices+60);
  await tx`INSERT INTO engagements(email,source,service,stage,followup_on)
    VALUES(${email},'Test','Closed','Closed',current_date-1)`;
  assert.equal((await read()).counts.actionRequired,base.actionRequired);
  const [{id}]=await tx`INSERT INTO engagements(email,source,service,stage,followup_on,quote,target_date)
    VALUES(${email},'Test','Due','Project',current_date-1,'{}',current_date+5) RETURNING id`;
  const task=await read({mode:'tasks',account:email});
  assert.equal(task.counts.actionRequired,base.actionRequired+1);
  const selected=await read({search:'SD-'+id});
  assert.deepEqual(selected.items.map(x=>x.id),[id]);
  const clientView=await read({search:'SD-'+id},email);
  assert.equal(clientView.items[0].followup_on,undefined);
  assert.equal(clientView.items[0].pending,false);
  assert.equal((await read({search:'SD-'+id},'other@example.com')).items.length,0);
  assert.equal(task.profile.find(x=>x.id===id).pending,true);
  assert.equal((await read({},email)).counts.actionRequired,0);
  await advance(tx,{id,revision:0,action:'completeFollowup'},null);
  assert.equal((await read()).counts.actionRequired,base.actionRequired);
  await tx`UPDATE engagements SET target_date=current_date-1,followup_on=current_date+2 WHERE id=${id}`;
  assert.equal((await read({search:'SD-'+id})).items[0].pending,true);
  await tx`UPDATE engagements SET stage='Monitoring',renewal_on=current_date-1 WHERE id=${id}`;
  assert.equal((await read()).counts.actionRequired,base.actionRequired+1);
  await advance(tx,{id,revision:1,action:'close',note:'Completed'},null);
  const finished=await read({search:'SD-'+id});
  assert.equal(finished.items[0].followup_on,null);
  assert.equal(finished.counts.actionRequired,base.actionRequired);
  await tx`INSERT INTO grow_scans(id,domain,readiness_label) VALUES(${tag},'example.com','Test')`;
  await tx`UPDATE grow_scans SET unlocked_by=${email} WHERE id=${tag}`;
  assert.equal((await read({report:tag})).report.scanId,tag);
  assert.equal((await read({report:tag},email)).report.scanId,tag);
  assert.equal((await workspace(tx,false,'other@example.com',{report:tag})).statusCode,404);
  throw rollback;
}

Promise.all([
  sql.begin(testWorkspace).catch(err=>{if(err!==rollback)throw err;}),
  sql.begin(journey).catch(err=>{if(err!==rollback)throw err;}),
  sql.begin(testAssignAndReject).catch(err=>{if(err!==rollback)throw err;})
]).then(()=>{
  console.log('Engagement journey, directory, report access, reminder and rejection tests passed. Test records rolled back.');
}).finally(()=>sql.end());
