// One timeline, with server-enforced permissions for staff and customers.
function createEngagements(root,admin,headers){
  const endpoint='/.netlify/functions/engagements';
  const steps=['Lead','Quotation','Client','Project','Delivery','Monitoring','Renewal'];
  const labels={assign:'Assign follow-up',quote:'Publish quotation',accept:'Accept quotation',decline:'Request changes',start:'Start project',progress:'Post update',deliver:'Send delivery',confirm:'Accept delivery',schedule:'Set renewal date',review:'Open renewal',renew:'Request renewal',finish:'Finish without renewal',close:'Close engagement'};
  const operations=admin?{
    Lead:['quote','assign','close'],Quotation:['quote','assign','close'],Client:['start','assign'],
    Project:['progress','deliver','assign'],Delivery:['assign'],Monitoring:['schedule','review','close'],Renewal:['quote','assign','close']
  }:{Quotation:['accept','decline'],Delivery:['confirm'],Monitoring:['renew','finish'],Renewal:['finish']};
  const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const day=d=>d?new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'';
  const today=()=>new Date().toISOString().slice(0,10);
  const money=q=>new Intl.NumberFormat('en',{style:'currency',currency:q.currency,maximumFractionDigits:2}).format(q.amount);
  const status=r=>r.stage==='Monitoring'&&!r.approved_at?'Aftercare':r.stage;
  let rows=[],offset=0,current,sequence=0;
  root.innerHTML=`<div class="wf-tools"><input type="search" aria-label="Search engagements" placeholder="Search by name, domain or service">
  <select aria-label="Filter by stage"><option value="">All stages</option>${[...steps,'Closed'].map(s=>`<option value="${s}">${s==='Monitoring'?'Aftercare & monitoring':s}</option>`).join('')}</select>
  <button data-refresh>Refresh</button></div><div class="wf-message" role="status"></div>
  <div class="wf-grid"><div><div class="wf-list"></div><div class="wf-paging"></div></div><div class="wf-detail"></div></div>`;
  const $=s=>root.querySelector(s);
  const message=$('.wf-message');
  const detail=$('.wf-detail');
  function render(id){
    current=rows.find(r=>r.id===id)||rows[0];
    $('.wf-list').innerHTML=rows.map(r=>`<button data-id="${r.id}" aria-pressed="${r===current}">
      <span class="wf-meta">SD-${r.id} · ${e(status(r))}</span>
      <strong>${e(admin?r.name:r.domain||r.service)}</strong>
      <span>${e(admin?r.domain||r.service:r.service)}</span>
      ${r.next_on?`<span class="${r.next_on.slice(0,10)<=today()?'wf-due':''}">Due ${day(r.next_on)}</span>`:''}
    </button>`).join('');
    if(!current){detail.innerHTML='';message.textContent=admin?'No matching engagements.':'No matching projects. Your consultant’s quotations will appear here.';return;}
    const r=current,q=r.quote;
    const actions=operations[r.stage]||[];
    const expired=r.stage==='Quotation'&&q.validUntil<today();
    const tracking=r.approved_at?'Monthly monitoring approved':r.verified_at?'Ownership verified · awaiting approval':'Monitoring not active';
    detail.innerHTML=`<div class="wf-meta">SD-${r.id} · ${e(status(r))} ${r.client_id?' · Client C-'+r.client_id:''}</div>
      <h2>${e(r.name)}</h2><p>${[r.organisation,r.domain,r.service].filter(Boolean).map(e).join(' · ')}</p>
      ${admin?`<p>${[r.email,r.phone,r.urgency].filter(Boolean).map(e).join(' · ')}</p>`:''}
      <ol>${steps.map((s,i)=>`<li class="${r.stage===s?'now':r.events?.some(h=>h.stage===s)?'done':''}">${s==='Monitoring'?'Aftercare':s}</li>`).join('')}</ol>
      ${admin?`<p>${e(r.assigned_to||'Unassigned')} ${r.next_on?' · Due '+day(r.next_on):''}</p>${r.brief?`<p class="wf-copy">${e(r.brief)}</p>`:''}`:''}
      ${r.scans?.length?`<div class="wf-chip">${admin?'Assessment':'<a href="/grow/scan?scanId='+encodeURIComponent(r.scans[0].id)+'">Open assessment ↗</a>'} · ${e(r.scans[0].ref||r.scans[0].id)} · ${r.scans[0].score==null?'Incomplete':e(r.scans[0].score)+'/100'}</div>`:''}
      ${q?`<div class="wf-quote"><div class="wf-meta">${q.renewal?'Renewal quotation':'Quotation'} · ${r.stage==='Quotation'?(expired?'Expired':'Valid through '+day(q.validUntil)):r.stage==='Lead'?'Revision requested':'Recorded terms'}</div>
        <strong>${money(q)} <small>${e(q.term)}</small></strong><p class="wf-copy">${e(q.scope)}</p></div>`:''}
      ${r.project?`<p><b>Project</b> · ${e(r.project)}</p>`:''}
      ${r.delivery?`<p class="wf-copy"><b>Delivery</b> · ${e(r.delivery)}</p>`:''}
      ${r.domain?`<p>${tracking} ${r.next_run?' · Next check '+day(r.next_run):''} ${r.renewal_on?' · Renewal '+day(r.renewal_on):''}</p>`:''}
      ${r.notice?`<p>${e(r.notice)}</p>`:''}
      ${!admin&&r.stage==='Monitoring'?'<p>Monitoring is separate from the project. Manage verified sites in Grow Scans.</p><button data-monitoring>Open Grow Scans →</button>':''}
      <div class="wf-actions">${actions.filter(a=>!(expired&&a==='accept')).map(a=>`<button data-action="${a}">${a==='quote'&&r.stage==='Quotation'?'Revise quotation':labels[a]}</button>`).join('')}</div>
      <div class="wf-editor"></div>
      <h3>Activity</h3>${(r.events||[]).map(h=>`<div class="wf-event"><time>${day(h.date)}</time><div><b>${e(h.stage)} · ${e(h.actor)}${h.internal?' · Internal':''}</b><p>${e(h.detail)}</p></div></div>`).join('')}`;
  }
  function editor(action){
    const r=current,q=r.quote;
    const due=`<label>${action==='quote'?'Valid through':action==='start'?'Target delivery':'Review date'}<input type="date" name="due" min="${today()}" required></label>`;
    const note=`<label>${({assign:'Internal note (optional)',deliver:'Delivery summary and handover instructions',start:'Project scope',progress:'Client-visible update',decline:'What needs changing?',close:'Reason for closing'})[action]||'Note'}<textarea name="note" maxlength="${action==='close'?500:action==='decline'?1000:action==='deliver'?2400:action==='assign'?800:1600}" ${action==='assign'?'':'required'}></textarea></label>`;
    const quote=`<label>Scope and terms<textarea name="scope" required maxlength="2400">${e(q?.scope||'')}</textarea></label>
      <label>Price<input name="amount" type="number" required min="1" step=".01" value="${e(q?.amount)}"></label>
      <label>Currency<select name="currency"><option>USD</option><option>INR</option></select></label>
      <label>Billing<select name="term"><option>One time</option><option>Monthly</option><option>Annual</option></select></label>${due}<p>Publishing makes the terms available in the customer’s portal. No email is sent.</p>`;
    const content={assign:`<label>Consultant<input name="assignee" maxlength="90" value="${e(r.assigned_to)}" required></label>${due}${note}`,quote,start:note+due,progress:note,deliver:note,decline:note,schedule:due,close:note,
      accept:`Confirm the displayed scope and price of ${money(q||{currency:'USD',amount:0})}. No payment is taken here.`,
      finish:'Close this project without renewal. Stop any separate monitoring plan in Grow Scans.'};
    $('.wf-editor').innerHTML=`<form data-op="${action}"><h3>${labels[action]}</h3>${content[action]||'Confirm this change to the project timeline.'}
      <div class="wf-actions"><button type="submit">Confirm</button><button type="button" data-cancel>Cancel</button></div><p role="alert"></p></form>`;
    if(action==='quote'){
      $('[name=currency]').value=q?.currency||(r.service.includes('INR')||r.source==='Security audit'?'INR':'USD');
      $('[name=term]').value=q?.term||'One time';
    }
    $('.wf-editor').scrollIntoView({block:'nearest'});
  }
  async function load(id){
    const request=++sequence;
    message.textContent='Loading…';
    const params=new URLSearchParams({offset,search:$('input[type=search]').value,stage:$('.wf-tools select').value});
    try{
      const result=await fetch(endpoint+'?'+params,{headers:headers(),cache:'no-store'});
      const data=await result.json();
      if(request!==sequence)return;
      if(!result.ok)throw Error(data.error);
      rows=data.items;
      message.textContent='';
      $('.wf-paging').innerHTML=(offset?'<button data-page="-20">← Previous</button>':'')+(data.more?'<button data-page="20">Next →</button>':'');
      render(id);
    }catch(err){if(request===sequence){message.textContent=err.message;detail.innerHTML='';$('.wf-list').innerHTML='';}}
  }
  root.onsubmit=async ev=>{
    ev.preventDefault();
    const form=ev.target;
    const submit=form.querySelector('[type=submit]');
    submit.disabled=true;
    const id=current.id;
    try{
      const result=await fetch(endpoint,{method:'POST',headers:{...headers(),'Content-Type':'application/json'},
        body:JSON.stringify({...Object.fromEntries(new FormData(form)),action:form.dataset.op,id,revision:current.revision})});
      const data=await result.json();
      if(!result.ok)throw Error(data.error);
      $('.wf-tools select').value='';offset=0;
      await load(id);
    }catch(error){form.querySelector('[role=alert]').textContent=error.message;submit.disabled=false;}
  };
  root.onclick=event=>{
    const b=event.target.closest('button');
    if(!b)return;
    if(b.dataset.id){render(b.dataset.id);if(innerWidth<850)detail.scrollIntoView({block:'start'});}
    if(b.dataset.action)editor(b.dataset.action);
    if(b.hasAttribute('data-cancel'))$('.wf-editor').innerHTML='';
    if(b.hasAttribute('data-refresh'))load(current?.id);
    if(b.hasAttribute('data-monitoring'))showView('scans');
    if(b.dataset.page){offset+=Number(b.dataset.page);load();}
  };
  let timer;
  const reset=()=>{offset=0;load();};
  $('.wf-tools select').onchange=reset;
  $('input[type=search]').oninput=()=>{clearTimeout(timer);timer=setTimeout(reset,250);};
  return load;
}
