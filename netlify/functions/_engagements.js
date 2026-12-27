const {identity}=require('./_report-owner');
class Problem extends Error {
  constructor(message,status=400){super(message);this.status=status;}
}
const field=(value,max=200)=>{
  const text=String(value||'').trim();
  if(!text || text.length>max)throw new Problem('Complete all required fields within the size limits.');
  return text;
};
function date(value){
  if(!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||
      new Date(value).toISOString().slice(0,10)!==value||value<new Date().toISOString().slice(0,10))
    throw new Problem('Choose today or a future date.');
  return value;
}
async function record(tx,id,stage,actor,detail,internal=false){
  await tx`INSERT INTO engagement_events (engagement_id,stage,actor,detail,internal)
    VALUES (${id},${stage},${actor},${detail},${internal})`;
}
async function enquiry(sql,event,data){
  const {name,org,phone,service,description,urgency,reportId}=data;
  const email=data.email.trim().toLowerCase();
  let domain=String(data.domain||'').trim().toLowerCase().replace(/^https?:\/\//,'').split(/[/?#]/)[0];
  if(domain && (domain.length>253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(domain)))
    throw new Problem('Enter a valid website address.');
  const source=reportId?'Report':data.source==='dsa-page'?'Security audit':'Contact';
  return sql.begin(async tx=>{
    let id;
    if(reportId){
      const owner=await identity(tx,event);
      if(!owner||owner!==email)throw new Problem('Use your signed-in email for report enquiries.',403);
      const [scan]=await tx`SELECT s.domain,s.id,l.engagement_id FROM grow_scans s LEFT JOIN engagement_scans l ON l.scan_id=s.id
        WHERE s.id=${String(reportId)} AND lower(s.unlocked_by)=${owner} FOR UPDATE OF s`;
      if(!scan)throw new Problem('Sign in as the report owner.',403);
      domain=scan.domain;
      id=scan.engagement_id;
    }
    if(!id && domain){
      await tx`SELECT pg_advisory_xact_lock(hashtext(${email}),hashtext(${domain}))`;
      const [existing]=await tx`SELECT id FROM engagements WHERE email=${email} AND domain=${domain}
        AND stage='Lead' AND brief IS NULL AND source='Scanner' FOR UPDATE`;
      // Only a signed-in owner can append to an existing assessment.
      if(existing && await identity(tx,event)===email)id=existing.id;
    }
    let row;
    if(id){
      [row]=await tx`UPDATE engagements SET
          name=${name},organisation=coalesce(${org||null},organisation),phone=${phone||null},
          service=${service},brief=${description},urgency=${urgency||null},updated_at=now(),revision=revision+1
        WHERE id=${id} AND email=${email} AND stage='Lead' RETURNING *`;
    }
    if(!row){
      [row]=await tx`INSERT INTO engagements(source,email,name,organisation,phone,domain,service,brief,urgency)
        VALUES(${source},${email},${name},${org||null},${phone||null},${domain||null},${service},${description},${urgency||null}) RETURNING *`;
      await record(tx,row.id,'Visitor','Website',source);
      if(reportId){
        await tx`INSERT INTO engagement_scans VALUES(${reportId},${row.id}) ON CONFLICT DO NOTHING`;
        await record(tx,row.id,'Scanner','Assessment',domain+' · '+reportId,true);
      }
    }
    await record(tx,row.id,'Lead','Website',service+' · '+description,true);
    return row;
  });
}

async function advance(tx,input,user){
  const admin=!user;
  const actor=admin?'Consultant':'Client';
  const [row]=await tx`SELECT * FROM engagements WHERE id=${input.id} AND (${admin} OR email=${user}) FOR UPDATE`;
  if(!row)throw new Problem('Engagement unavailable.',404);
  if(row.revision!==input.revision)throw new Problem('This record changed. Refresh before continuing.',409);
  const allow=(...states)=>{
    if(!states.includes(row.stage))throw new Problem('Action unavailable at this stage.',409);
  };
  const action=input.action;
  if(action!=='accept'&&admin===['decline','reject','correct','confirm','renew','finish'].includes(action))
    throw new Problem('This action belongs to the other workspace.',403);
  let stage=row.stage, detail, internal=false;
  const patch={};
  switch(action){
    case 'completeFollowup':
      if(!row.followup_on||row.stage==='Closed')throw new Problem('No open follow-up.',409);
      internal=true;patch.followup_on=null;detail='Follow-up completed';break;
    case 'assign':
      allow('Lead','Quotation','Revision','Client','Renewed','Project','Delivery','Corrections','Monitoring','Renewal');
      patch.assigned_to=field(input.assignee,90);
      patch.followup_on=date(input.due);
      internal=true;
      detail=patch.assigned_to+' · Follow up '+patch.followup_on+' · '+String(input.note||'').slice(0,800);
      break;
    case 'quote':{
      allow('Lead','Renewal','Quotation','Revision');
      if(!['USD','INR','GBP','EUR'].includes(input.currency)||!/^[1-9]\d{0,8}(\.\d{1,2})?$/.test(String(input.amount)))throw new Problem('Choose a currency and a positive price.');
      if(!['One time','Monthly','Annual'].includes(input.term))throw new Problem('Choose the billing frequency.');
      const quote={version:row.proposals.length+1,publishedAt:new Date().toISOString(),scope:field(input.scope,2400),currency:input.currency,amount:input.amount,term:input.term,
        validUntil:date(input.due),renewal:row.stage==='Renewal'||(['Quotation','Revision'].includes(row.stage)&&!!row.quote?.renewal)};
      patch.quote=tx.json(quote);
      patch.proposals=tx.json([...row.proposals,quote]);
      patch.feedback=null;
      patch.next_on=quote.validUntil;
      stage='Quotation';
      detail=`${quote.currency} ${quote.amount} · ${quote.term} · Valid through ${quote.validUntil} · ${quote.scope}`;
      break;
    }
    case 'accept':{
      allow('Quotation');
      date(row.quote.validUntil);
      const [client]=await tx`INSERT INTO commercial_clients(email,name,organisation) VALUES(${row.email},${row.name},${row.organisation})
        ON CONFLICT(email) DO UPDATE SET email=EXCLUDED.email RETURNING id`;
      patch.client_id=client.id;
      if(row.quote.renewal){
        patch.periods=tx.json([...row.periods,{terms:row.accepted_terms,project:row.project,
          delivery:row.delivery,started:row.started_at,ended:new Date().toISOString(),target:row.target_date}]);
      }
      patch.accepted_terms=tx.json(row.quote);
      patch.started_at=new Date();
      patch.project=patch.delivery=patch.renewal_on=patch.target_date=null;
      const note=admin&&input.note?String(input.note).trim().slice(0,400):'';
      stage=row.quote.renewal?'Renewed':'Client';detail=(row.quote.renewal?'Renewal':'Quotation')+(admin?' approved by Consultant on client behalf'+(note?' · '+note:''):' accepted in the client portal');
      patch.next_on=null;
      await tx`UPDATE grow_scans SET lead_status='Converted',last_activity_at=now() WHERE id IN
        (SELECT scan_id FROM engagement_scans WHERE engagement_id=${row.id})`;
      break;
    }
    case 'decline':
      allow('Quotation');stage='Revision';patch.feedback=field(input.note,1000);detail='Changes requested · '+patch.feedback;patch.next_on=null;break;
    case 'reject':
      allow('Quotation');stage='Closed';patch.feedback=field(input.note,1000);detail='Quotation declined by client · '+patch.feedback;patch.next_on=null;break;
    case 'start':
      allow('Client','Renewed');patch.target_date=date(input.due);stage='Project';patch.project=field(input.note,1600);patch.next_on=date(input.due);
      detail=patch.project+' · Target '+patch.next_on;break;
    case 'progress':
      allow('Project','Corrections');detail=field(input.note,1600);break;
    case 'deliver':
      allow('Project','Corrections');patch.feedback=null;stage='Delivery';patch.delivery=field(input.note,2400);detail=patch.delivery;patch.next_on=null;break;
    case 'correct':
      allow('Delivery');stage='Corrections';patch.feedback=field(input.note,1000);
      detail='Delivery changes requested · '+patch.feedback;break;
    case 'confirm':
      allow('Delivery');stage='Monitoring';detail='Delivery accepted. Monitoring is optional and requires separate activation.';break;
    case 'schedule':
      allow('Monitoring');patch.renewal_on=date(input.due);patch.next_on=patch.renewal_on;
      detail='Renewal review scheduled for '+patch.renewal_on;break;
    case 'renew':
      allow('Monitoring');stage='Renewal';detail='Renewal quotation requested';patch.next_on=null;break;
    case 'review':
      allow('Monitoring');stage='Renewal';detail='Renewal review opened';patch.next_on=null;break;
    case 'finish':
      allow('Monitoring','Renewal');stage='Closed';detail='Client completed the engagement without renewal';patch.next_on=null;break;
    case 'close':
      allow('Lead','Quotation','Revision','Monitoring','Renewal');stage='Closed';detail=field(input.note,500);patch.next_on=null;break;
    default:throw new Problem('Unknown action.');
  }

  if(stage==='Closed')patch.followup_on=null;
  patch.stage=stage;
  await tx`UPDATE engagements SET ${tx(patch)},revision=revision+1,updated_at=now() WHERE id=${row.id}`;
  await record(tx,row.id,stage,actor,detail,internal);
  return {id:row.id,email:row.email,action,renewal:action==='quote' &&
    (row.stage==='Renewal'||(['Quotation','Revision'].includes(row.stage)&&!!row.quote?.renewal))};
}
module.exports={advance,enquiry,Problem};
