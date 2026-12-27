// Offline checks for the journey, consent, export and deletion request.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const account=require('../netlify/functions/_account');
const scan=(domain,day,score,version='3.1')=>({domain,created_at:`2026-12-${day}T10:00:00Z`,summary_json:{overall:score,version}});

test('growth compares only scans made with the same method',()=>{
  const j=account.buildJourney('2026-12-01',[scan('a.org','03',40,'3.0'),scan('a.org','05',60),scan('a.org','09',75),scan('b.org','07',50)],
    [{service:'Website',stage:'Project',created_at:'2026-12-06'}]);
  const [a,b]=j.growth;
  assert.deepEqual([a.first,a.latest,a.points.length],[60,75,2]);
  assert.deepEqual([b.first,b.latest],[null,50]);
  assert.equal(j.timeline[0].text,'Joined SatyaDigi');
  assert(j.timeline.some(t=>t.text==='Website: Project'));
});
test('a new account has an empty history, not an invented trend',()=>{
  const j=account.buildJourney('2026-12-01',[],[]);
  assert.deepEqual([j.scans,j.growth.length,j.timeline.length],[0,0,1]);
});
const stub=log=>{
  const sql=async(parts,...values)=>{log.push({text:parts.join('?'),values});
    return parts[0].includes('INSERT INTO sd_deletion_requests')?[{id:3,due_at:new Date()}]:[];};
  sql.unsafe=async()=>[];
  return sql;
};
test('consent keeps the wording and version that were shown',async()=>{
  const log=[];
  assert.equal(await account.recordConsent(stub(log),{email:'A@Example.org',purpose:'digest',granted:false,source:'account settings'}),true);
  assert.deepEqual(log[0].values,['a@example.org','digest',false,account.WORDING.digest,account.VERSION,'account settings']);
});
test('export and deletion never read forensic tables, and a request deletes nothing',async()=>{
  const log=[];const sql=stub(log);
  await account.exportData(sql,'a@example.org');
  await account.requestDeletion(sql,'a@example.org');
  assert(!log.some(q=>/dsa_|\bclients\b|cases|exhibits|DELETE/i.test(q.text)));
});
