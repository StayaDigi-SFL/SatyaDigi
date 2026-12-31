// One timeline, with server-enforced permissions for staff and customers.
function createEngagements(root,admin,headers){
  const endpoint='/.netlify/functions/engagements';
  const steps=['Lead','Quotation','Client','Project','Delivery','Monitoring','Renewal'];
  const labels={completeFollowup:'Complete follow-up',correct:'Request corrections',assign:'Assign follow-up',quote:'Publish quotation',accept:admin?'Approve on client behalf':'Accept quotation',decline:'Request changes',reject:'Decline quotation',start:'Start project',progress:'Post update',deliver:'Send delivery',confirm:'Accept delivery',schedule:'Set renewal date',review:'Open renewal',renew:'Request renewal',finish:'Finish without renewal',close:'Close engagement'};
  const operations=admin?{
    Revision:['quote','assign','close'],Renewed:['start','assign'],Corrections:['deliver','progress','assign'],Lead:['quote','assign','close'],Quotation:['quote','accept','assign','close'],Client:['start','assign'],
    Project:['progress','deliver','assign'],Delivery:['assign'],Monitoring:['schedule','review','close'],Renewal:['quote','assign','close']
  }:{Quotation:['accept','decline','reject'],Delivery:['confirm','correct'],Monitoring:['renew','finish'],Renewal:['finish']};
  const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const day=d=>d?new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'';
  const today=()=>new Date().toISOString().slice(0,10);
  const money=q=>new Intl.NumberFormat('en',{style:'currency',currency:q.currency,maximumFractionDigits:2}).format(q.amount);
  const names={Revision:'Quote changes requested',Client:'Ready to start',Corrections:'Delivery changes requested',Monitoring:'Aftercare',Renewed:'Renewed',Project:'In progress'};
  const status=r=>names[r.stage]||r.stage;
  const planList=Object.entries(window.sdOffers||{});
  const expiredQuote=r=>r.stage==='Quotation'&&(r.expiry||r.quote?.validUntil)<today();
  const next=r=>admin&&r.pending&&r.followup_on?.slice(0,10)<=today()?'Follow up':
    admin&&r.stage==='Project'&&r.pending?'Review delivery deadline':
    admin&&r.stage==='Quotation'&&r.pending&&!expiredQuote(r)?'Quote expires today':
    expiredQuote(r)?(admin?'Replace expired quote':'Awaiting updated terms'):(admin?{
    Lead:'Prepare quotation',Revision:'Revise quotation',Quotation:'Awaiting client approval',Client:'Start project',
    Renewed:'Start new period',Project:'Post progress or deliver',Corrections:'Review feedback and redeliver',
    Delivery:'Awaiting delivery review',Monitoring:r.renewal_on?'Review on '+day(r.renewal_on):'Schedule renewal',Renewal:'Prepare renewal'
  }:{Quotation:'Review quotation',Revision:'Waiting for revised terms',Client:'Waiting for project start',
    Renewed:'Renewal accepted · awaiting start',Project:'Work in progress',Delivery:'Review delivery',
    Corrections:'Waiting for corrections',Monitoring:'Review aftercare options',Renewal:'Awaiting renewal quotation'})[r.stage]||'Closed';
  const needs=r=>r.pending;
  const home=document.getElementById('work-home');
  const reminders=(r,compact)=>{
    if(r.stage==='Closed')return '';
    const items=[];
    if(r.followup_on)items.push(['Follow-up',r.followup_on,r.followup_on.slice(0,10)<=today()]);
    if(r.target_date&&['Project','Corrections','Delivery'].includes(r.stage))items.push(['Target delivery',r.target_date,r.target_date.slice(0,10)<=today()&&['Project','Corrections','Delivery'].includes(r.stage)]);
    if(r.renewal_on&&r.stage==='Monitoring')items.push(['Renewal',r.renewal_on,r.renewal_on.slice(0,10)<=today()]);
    if(!items.length&&r.next_on)items.push(['Due',r.next_on,r.next_on.slice(0,10)<=today()]);
    if(!items.length)return '';
    return `<span class="wf-reminders">${items.map(([label,d,due])=>`<span class="wf-reminder${due?' wf-due':''}">${compact?label:e(label)} ${day(d)}</span>`).join('')}</span>`;
  };
  let directory=[],counts=null,directoryMore=false,dirOffset=0,pageSize=50,profile=[],historyRows=[],section='Overview',account='',mode='overview',fingerprint='',lastSyncAt='',disposed=false;
  function overview(){
    const todo=directory.filter(needs);
    const active=directory.filter(r=>r.client_id&&r.stage!=='Closed');
    const grouped=new Map();
    for(const r of directory){
      if(!grouped.has(r.email))grouped.set(r.email,[]);
      grouped.get(r.email).push(r);
    }
    const summary=(list)=>{
      const totals={};
      for(const r of list){
        const q=r.accepted_terms;
        if(q?.term==='Monthly'&&r.stage!=='Closed')totals[q.currency]=(totals[q.currency]||0)+Number(q.amount);
      }
      return Object.entries(totals).map(([currency,amount])=>money({currency,amount})).join(' + ')||'—';
    };
    const todoCount=counts?.todo??counts?.actionRequired??todo.length;
    const activeCount=counts?.active??counts?.activeServices??active.length;
    const monthlyText=Object.entries(counts?.monthlyTotals||{}).map(([currency,amount])=>money({currency,amount})).join(' + ')||'—';
    const cards=list=>list.map(r=>`<button class="wf-task" data-open="${r.id}">
      <span><b>${e(admin?r.organisation||r.name:r.domain||r.organisation)}</b> · SD-${r.id}<small>${e(r.service)} · ${status(r)}</small></span>
      <strong>${next(r)} →</strong></button>`).join('');
    const tabs={overview:'Overview',tasks:'Action required ('+todoCount+')',services:admin?'Client 360°':'My services',catalogue:'Service catalogue'};
    const nav=`<div class="wf-tabs">${Object.entries(tabs).map(([k,label])=>`<button data-mode="${k}" aria-pressed="${mode===k}">${label}</button>`).join('')}</div>`;
    const stats=`<div class="wf-stats">${[[todoCount,'Action required'],[activeCount,'Active services'],[monthlyText,'Monthly terms']].map(([v,l])=>`<div><small>${l}</small><strong>${v}</strong></div>`).join('')}</div>`;
    const catalogue=`<div class="wf-catalogue">${planList.map(([,p])=>`<article><small>${e(p.group)}</small><b>${e(p.title)}</b>${e(p[window.sdCurrency] || p.USD)} ${e(p.unit)}</article>`).join('')}</div>`;
    const profiles=[...grouped.values()].map(list=>{
      const r=list[0];
      return `<button class="wf-task" data-account="${e(r.email)}"><span><b>${e(r.organisation||r.name)}</b> · ${e(r.name)}<small>${e(r.email)} · ${list.length} engagements · ${summary(list)} monthly</small></span><strong>View profile →</strong></button>`;
    }).join('');
    const dirPaging=(dirOffset>0||directoryMore)?`<div class="wf-paging">${dirOffset?'<button data-dir-page="-${pageSize}">← Previous</button>':''}${directoryMore?'<button data-dir-page="${pageSize}">Next →</button>':''}</div>`:'';
    const queue=cards(mode==='tasks'?todo:todo.slice(0,3))||'<p>No pending decisions.</p>';
    const html=nav+(account&&mode==='overview'?'':mode==='catalogue'?catalogue:mode==='services'?((admin?profiles:cards(active))||'<p>No services yet.</p>')+dirPaging:
      (mode==='overview'?stats:'')+queue+(mode==='tasks'?dirPaging:''));
    if(home&&home.innerHTML!==html)home.innerHTML=html;
    if($('.wf-hub').innerHTML!==html)$('.wf-hub').innerHTML=html;
    const navCount=document.getElementById('work-count');
    if(navCount)navCount.textContent=todoCount?' · '+todoCount:'';
    const group=account&&profile.length?profile:null;
    const seenScans=new Set(),reportScans=[];
    if(group){
      for(const eng of group){
        if(!Array.isArray(eng.scans))continue;
        for(const s of eng.scans){
          if(!s?.id||seenScans.has(s.id))continue;
          seenScans.add(s.id);
          reportScans.push({...s,engagementId:eng.id,domain:eng.domain,service:eng.service});
        }
      }
    }
    const reportsHtml=reportScans.length?reportScans.map(s=>`<div class="wf-report-row"><div><b>${e(s.ref||s.id)}</b>${s.domain?' · '+e(s.domain):''}<small>SD-${s.engagementId}${s.date?' · '+day(s.date):''} · ${s.score==null?'Incomplete':e(s.score)+'/100'}${s.version==='3.1'?'':' · Earlier method'}</small></div>${admin?`<button type="button" data-report="${e(s.id)}">Preview &amp; print</button>`:`<a href="/grow/scan?scanId=${encodeURIComponent(s.id)}">Open assessment ↗</a>`}</div>`).join(''):'';
    const events=historyRows.filter(x=>section==='Internal notes'?x.internal:section==='Reports'?x.stage==='Scanner':section==='Quotations'?x.stage==='Quotation'&&!x.internal:true);
    const history=events.map(x=>`<div class="wf-event"><time>${day(x.date)}<br>SD-${x.id}</time><div><b>${e(x.stage)} · ${e(x.actor)}${x.internal?' · Internal':''}</b><p>${e(x.detail)}</p></div></div>`).join('');
    $('.wf-profile').innerHTML=group?`<section class="wf-profile-card"><button data-clear>All engagements</button>
      <small>Client 360° · ${e(group[0].email)}</small><h2>${e(group[0].organisation||group[0].name)}</h2>
      <p>${e(group[0].name)} · ${e([...new Set(group.map(x=>x.domain).filter(Boolean))].join(', '))}</p>
      <p>${group.length} engagements · ${group.reduce((n,r)=>n+(Array.isArray(r.scans)?r.scans.length:Number(r.scans||0)),0)} assessments · ${summary(group)} monthly</p>
      <p>${e([...new Set(group.map(x=>x.consultant).filter(Boolean))].join(', ')||'No consultant assigned')} · ${group.filter(needs).length} pending action${group.filter(needs).length===1?'':'s'}</p>
      <div class="wf-tabs">${['Overview','Timeline','Quotations','Reports','Internal notes'].map(x=>`<button data-section="${x}" aria-pressed="${x===section}">${x}</button>`).join('')}</div>
      ${section==='Overview'?'':section==='Reports'?`<div class="wf-history">${reportsHtml||history||'No assessments or report activity found.'}</div>`:`<div class="wf-history">${history||'No matching activity in the latest 100 events.'}</div>`}</section>`:'';
  }
  function navigate(button){
    if(!button)return;
    const d=button.dataset;
    if(d.section){section=d.section;overview();return;}
    if(d.mode){
      mode=d.mode;dirOffset=0;
      if(mode==='services'&&$('input[type=search]').value.startsWith('SD-')){
        $('input[type=search]').value='';offset=0;
      }
      load();return;
    }
    if(!d.open&&!d.account&&!('clear' in d))return;
    if(root.offsetWidth===0)showView('work');
    clearTimeout(timer);
    section='Overview';account=d.account||'';dirOffset=0;
    offset=0;
    $('.wf-tools select').value='';
    $('input[type=search]').value=d.open?'SD-'+d.open:'';
    mode='overview';
    load(d.open).then(()=>$(account?'.wf-profile':'.wf-grid').scrollIntoView({block:'start'}));
  }
  if(home)home.onclick=ev=>navigate(ev.target.closest('button'));

  let rows=[],offset=0,current,sequence=0;
  root.innerHTML=`<div class="wf-hub"></div><div class="wf-profile"></div><div class="wf-tools"><input type="search" aria-label="Search engagements" placeholder="Search by name, domain or service">
  <select aria-label="Filter by stage"><option value="">All stages</option>${[...steps,'Revision','Corrections','Renewed','Closed'].map(s=>`<option value="${s}">${s==='Monitoring'?'Aftercare & monitoring':names[s]||s}</option>`).join('')}</select>
  <button data-refresh>Refresh</button><span class="wf-sync" aria-live="polite"></span></div><div class="wf-message" role="status"></div>
  <div class="wf-grid"><div><div class="wf-list"></div><div class="wf-paging"></div></div><div class="wf-detail"></div></div>`;
  const $=s=>root.querySelector(s);
  const message=$('.wf-message');
  const detail=$('.wf-detail');
  function render(id){
    current=rows.find(r=>r.id===id)||rows.find(needs)||rows[0];
    $('.wf-list').innerHTML=rows.map(r=>`<button data-id="${r.id}" aria-pressed="${r===current}">
      <span class="wf-meta">SD-${r.id} · ${e(status(r))}</span>
      <strong>${e(admin?r.name:r.domain||r.service)}</strong>
      <span>${e(admin?[r.domain,r.service].filter(Boolean).join(' · '):r.service)}</span>
      ${reminders(r,true)}
    </button>`).join('');
    if(!current){detail.innerHTML='';message.textContent=admin?'No matching engagements.':'No matching projects. Your consultant’s quotations will appear here.';return;}
    const r=current,q=r.quote;
    const actions=[...(operations[r.stage]||[])];
    if(admin&&r.followup_on&&r.stage!=='Closed')actions.push('completeFollowup');
    const expired=r.stage==='Quotation'&&q.validUntil<today();
    const phase=q?.renewal&&['Quotation','Revision'].includes(r.stage)?'Renewal':({Revision:'Quotation',Renewed:'Client',Corrections:'Project'})[r.stage]||r.stage;
    const tracking=r.approved_at?'Monthly monitoring approved':r.verified_at?'Ownership verified · awaiting approval':'Monitoring not active';
    detail.innerHTML=`<div class="wf-meta">SD-${r.id} · ${e(status(r))} ${r.client_id?' · Client C-'+r.client_id:''}</div>
      <h2>${e(r.name)}</h2><p>${[r.organisation,r.domain,r.service].filter(Boolean).map(e).join(' · ')}</p>
      ${admin?`<p>${[r.email,r.phone,r.urgency].filter(Boolean).map(e).join(' · ')}</p>`:''}
      <div class="wf-next"><small>${needs(r)?'Action required':'Next step'}</small><b>${next(r)}</b>
        ${reminders(r,false)}
        ${r.feedback?`<p>${e(r.feedback)}</p>`:''}</div>
      ${admin&&!account?`<button data-account="${e(r.email)}">Client 360° →</button>`:''}
      <ol>${steps.map((s,i)=>`<li class="${phase===s?'now':steps.indexOf(s)<steps.indexOf(phase)?'done':''}">${s==='Monitoring'?'Aftercare':s==='Client'?'Approved':s}</li>`).join('')}</ol>
      ${admin?`<p>${e(r.assigned_to||'Unassigned')}</p>${r.brief?`<p class="wf-copy">${e(r.brief)}</p>`:''}`:''}
      ${r.scans?.length?`<div class="wf-chip">${admin?'Assessment':'<a href="/grow/scan?scanId='+encodeURIComponent(r.scans[0].id)+'">Open assessment ↗</a>'} · ${e(r.scans[0].ref||r.scans[0].id)} · ${r.scans[0].score==null?'Incomplete':e(r.scans[0].score)+'/100'}${r.scans[0].version==='3.1'?'':' · Earlier method'}${admin?` <button type="button" class="wf-inline-btn" data-report="${e(r.scans[0].id)}">Preview &amp; print</button>`:''}</div>`:''}
      ${q?`<div class="wf-quote"><div class="wf-meta">${q.renewal?'Renewal quotation':'Quotation'} v${q.version||1} · ${r.stage==='Quotation'?(expired?'Expired':'Valid through '+day(q.validUntil)):r.stage==='Revision'?'Revision requested':'Recorded terms'}</div>
        <strong>${money(q)} <small>${e(q.term)}</small></strong><p class="wf-copy">${e(q.scope)}</p></div>`:''}
      ${r.project?`<p><b>Project</b> · ${e(r.project)}</p>`:''}
      ${r.delivery?`<p class="wf-copy"><b>Delivery</b> · ${e(r.delivery)}</p>`:''}
      ${r.domain?`<p>${tracking} ${r.next_run?' · Next check '+day(r.next_run):''}</p>`:''}
      ${r.notice?`<p>${e(r.notice)}</p>`:''}
      ${!admin&&r.stage==='Monitoring'?'<p>Monitoring is separate from the project. Manage verified sites in Grow Scans.</p><button data-monitoring>Open Grow Scans →</button>':''}
      <div class="wf-actions">${actions.filter(a=>!(expired&&a==='accept')).map(a=>`<button data-action="${a}">${a==='quote'&&['Quotation','Revision'].includes(r.stage)?'Revise quotation':a==='start'&&r.stage==='Renewed'?'Start new period':labels[a]}</button>`).join('')}</div>
      <div class="wf-editor"></div>
      ${r.periods?.length?`<details><summary>Previous service periods (${r.periods.length})</summary>${r.periods.map(p=>`<article><b>${day(p.started)||'Earlier period'} – ${day(p.ended)}</b><p>${p.terms?money(p.terms)+' · '+e(p.terms.term):''} · ${e(p.project)}</p><p>${e(p.delivery)}</p></article>`).join('')}</details>`:''}
      ${r.proposals?.length>1?`<details><summary>Quotation history (${r.proposals.length})</summary>${r.proposals.map((p,i)=>`<article><b>v${i+1} · ${money(p)} ${e(p.term)}</b> · ${day(p.publishedAt)}<p>${e(p.scope)}</p></article>`).join('')}</details>`:''}
      <h3>Activity</h3>${(r.events||[]).map(h=>`<div class="wf-event"><time>${day(h.date)}<br>${new Date(h.date).toISOString().slice(11,16)} UTC</time><div><b>${e(h.stage)} · ${e(h.actor)}${h.internal?' · Internal':''}</b><p>${e(h.detail)}</p></div></div>`).join('')}`;
  }
  function editor(action){
    const r=current,q=r.quote;
    const due=`<label>${action==='quote'?'Valid through':action==='start'?'Target delivery':'Review date'}<input type="date" name="due" min="${today()}" required></label>`;
    const note=`<label>${({assign:'Internal note (optional)',deliver:'Delivery summary and handover instructions',start:'Project scope',progress:'Client-visible update',correct:'What needs correcting?',decline:'What needs changing?',reject:'Why are you declining this quotation?',close:'Reason for closing'})[action]||'Note'}<textarea name="note" maxlength="${action==='close'?500:['decline','reject','correct'].includes(action)?1000:action==='deliver'?2400:action==='assign'?800:1600}" ${action==='assign'?'':'required'}></textarea></label>`;
    const quote=`<label>Service catalogue<select name="plan"><option value="">Custom terms</option>${planList.map(([k,p])=>`<option value="${k}">${e(p.title)}</option>`).join('')}</select></label>
      <label>Scope and terms<textarea name="scope" required maxlength="2400">${e(q?.scope||'')}</textarea></label>
      <label>Price<input name="amount" type="number" required min="1" step=".01" value="${e(q?.amount)}"></label>
      <label>Currency<select name="currency"><option>USD</option><option>GBP</option><option>EUR</option><option>INR</option></select></label>
      <label>Billing<select name="term"><option>One time</option><option>Monthly</option><option>Annual</option></select></label>${due}<p>Publishing makes the terms available in the customer’s portal. You’ll see whether the email was submitted. Acceptance does not collect payment.</p>`;
    const content={completeFollowup:'Mark this follow-up as done? Other deadlines will stay unchanged.',assign:`<label>Consultant<input name="assignee" maxlength="90" value="${e(r.assigned_to)}" required></label>${due}${note}`,quote,start:note+due,progress:note,deliver:note,decline:note,reject:note,schedule:due,close:note,
      correct:note,confirm:'Accept this handover and move to aftercare? Monitoring requires separate approval.',
      renew:'Ask for new terms? This does not commit you to a payment.',
      accept:admin?`Approve the displayed scope and price of ${money(q||{currency:'USD',amount:0})} (${e(q?.term)}) on the client’s behalf.<label>Approval note (optional, visible in timeline)<textarea name="note" maxlength="400" placeholder="e.g. Confirmed via WhatsApp / email"></textarea></label>`:`Confirm the displayed scope and price of ${money(q||{currency:'USD',amount:0})} (${e(q?.term)}). No payment is taken here.`,
      finish:'Close this project without renewal. Stop any separate monitoring plan in Grow Scans.'};
    $('.wf-editor').innerHTML=`<form data-op="${action}"><h3>${labels[action]}</h3>${content[action]||'Confirm this change to the project timeline.'}
      <div class="wf-actions"><button type="submit">Confirm</button><button type="button" data-cancel>Cancel</button></div><p role="alert"></p></form>`;
    if(action==='quote'){
      $('[name=currency]').value=q?.currency||r.service.match(/\((USD|GBP|EUR|INR)\)$/)?.[1]||(r.source==='Security audit'?'INR':'USD');
      $('[name=term]').value=q?.term||'One time';
      const plan=$('[name=plan]'), currency=$('[name=currency]'), scope=$('[name=scope]');
      const matchedKey=planList.find(([,p])=>p.title===scope.value)?.[0]||'';
      if(matchedKey)plan.value=matchedKey;
      let scopeEdited=Boolean(scope.value && !matchedKey);
      scope.oninput=()=>{scopeEdited=Boolean(scope.value.trim());};
      const renderPlanOptions=()=>{
        const cur=currency.value, current=plan.value;
        plan.innerHTML=`<option value="">Custom terms</option>`+planList.map(([k,p])=>`<option value="${k}">${e(p.title)} · ${e(p[cur]||'')} (${e(p.unit)})</option>`).join('');
        plan.value=current;
      };
      const applyPlan=(fromPlanChange)=>{
        const p=window.sdOffers?.[plan.value];
        if(!p)return;
        $('[name=amount]').value=String(p[currency.value]||'').replace(/[^0-9.]/g,'');
        $('[name=term]').value=p.unit==='per month'?'Monthly':'One time';
        if(fromPlanChange && !scopeEdited)scope.value=p.title;
      };
      renderPlanOptions();
      plan.onchange=()=>applyPlan(true);
      currency.onchange=()=>{renderPlanOptions();applyPlan(false);};
    }
    $('.wf-editor').scrollIntoView({block:'nearest'});
  }
  async function openReport(scanId){
    const dialog=document.createElement('dialog');
    dialog.className='wf-preview';
    dialog.setAttribute('aria-label','Digital health assessment');
    dialog.innerHTML=`<div><span role="status">Preparing report…</span><button type="button">Close preview</button></div>`;
    document.body.append(dialog);
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    dialog.showModal();
    const status=dialog.querySelector('span');
    try{
      const res=await fetch(endpoint+'?report='+encodeURIComponent(scanId),{headers:headers(),cache:'no-store'});
      const data=await res.json();
      if(!res.ok)throw Error(data.error||'Report unavailable.');
      if(!dialog.open||disposed)return;
      const frame=document.createElement('iframe');
      frame.title='Assessment details';
      frame.src='/grow/scan#staff-preview';
      frame.onload=()=>{
        try{
          frame.contentWindow.fullReport({...data.report,staffPreview:true});
          status.textContent=data.report.domain+' · Assessment preview';
        }catch{status.textContent='Unable to render the report. Close and retry.';}
      };
      dialog.append(frame);
    }catch(error){status.textContent=error.message;}
  }
  function sync(text,failed=false){
    for(const el of [$('.wf-sync'),document.getElementById('dashboard-sync')]){
      if(el){el.textContent=text;el.classList.toggle('wf-due',failed);}
    }
  }
  async function load(id,quiet=false){
    const dashboard=home&&home.offsetWidth>0&&root.offsetWidth===0;
    if(disposed||quiet&&(document.hidden||(!root.offsetWidth&&!dashboard)||$('.wf-editor form')))return;

    const request=++sequence;
    if(!quiet)message.textContent='Loading…';
    const params=new URLSearchParams({offset,account,mode,dirOffset,summary:dashboard?'1':'0',search:$('input[type=search]').value,stage:$('.wf-tools select').value});
    try{
      const result=await fetch(endpoint+'?'+params,{headers:headers(),cache:'no-store'});
      const data=await result.json();
      if(disposed||request!==sequence||quiet&&$('.wf-editor form'))return;
      if(!result.ok)throw Error(data.error);
      lastSyncAt=new Date().toTimeString().slice(0,5);
      sync('Synced '+lastSyncAt);
      const stamp=JSON.stringify(data);
      if(quiet&&stamp===fingerprint&&rows.length)return;
      fingerprint=stamp;
      historyRows=data.history||[];
      if(data.counts)counts=data.counts;
      directory=data.directory;
      pageSize=data.pageSize;
      profile=data.profile||[];
      if(dirOffset>0&&!directory.length){dirOffset=Math.max(0,dirOffset-pageSize);return load(id);}

      directoryMore=Boolean(data.directoryMore);
      overview();
      if(dashboard){message.textContent='';return;}
      rows=data.items;
      message.textContent='';
      $('.wf-paging').innerHTML=(offset?'<button data-page="-20">← Previous</button>':'')+(data.more?'<button data-page="20">Next →</button>':'');
      render(id);
      if(quiet&&current)message.textContent='Updated just now';
    }catch(err){
      if(!disposed&&request===sequence){
        sync(lastSyncAt?'Sync failed · Last synced '+lastSyncAt:'Sync failed',true);
        if(!quiet){
          message.textContent=err.message;detail.innerHTML='';$('.wf-list').innerHTML='';
        }
      }
    }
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
      if(disposed)return;
      if(!result.ok)throw Error(data.error);
      $('.wf-tools select').value='';offset=0;
      await load(id);
      if (admin && typeof data.emailSent==='boolean' && !disposed) {
        message.textContent=data.emailSent ? 'Saved. Client notification submitted for email delivery.'
          : 'Saved in the portal. Email was not sent. Please contact the client directly.';
        message.scrollIntoView({block:'nearest'});
      }
    }catch(error){form.querySelector('[role=alert]').textContent=error.message;submit.disabled=false;}
  };
  root.onclick=event=>{
    const b=event.target.closest('button');
    if(!b)return;
    navigate(b);
    if(b.dataset.id){render(b.dataset.id);if(innerWidth<850)detail.scrollIntoView({block:'start'});}
    if(b.dataset.action)editor(b.dataset.action);
    if(b.dataset.report)openReport(b.dataset.report);
    if(b.hasAttribute('data-cancel')){ $('.wf-editor').innerHTML='';poll(); }
    if(b.hasAttribute('data-refresh'))load(current?.id);
    if(b.hasAttribute('data-monitoring'))showView('scans');
    if(b.dataset.page){offset+=Number(b.dataset.page);load();}
    if(b.dataset.dirPage){dirOffset=Math.max(0,dirOffset+Number(b.dataset.dirPage));load();}
  };
  let timer;
  const reset=()=>{offset=0;dirOffset=0;load();};
  $('.wf-tools select').onchange=reset;
  $('input[type=search]').oninput=()=>{clearTimeout(timer);timer=setTimeout(reset,250);};
  const poll=()=>load(current?.id,true);
  const interval=setInterval(poll,15000);
  window.addEventListener('focus',poll);
  document.addEventListener('visibilitychange',poll);
  load.resetFilters=()=>{clearTimeout(timer);section='Overview';account='';mode='overview';offset=0;dirOffset=0;$('.wf-tools select').value='';$('input[type=search]').value='';};
  load.dispose=()=>{
    disposed=true;
    clearInterval(interval);
    clearTimeout(timer);
    window.removeEventListener('focus',poll);
    document.removeEventListener('visibilitychange',poll);
    if(home)home.replaceChildren();
    document.querySelectorAll('dialog.wf-preview').forEach(el=>el.close());
    sync('');
  };
  return load;
}
