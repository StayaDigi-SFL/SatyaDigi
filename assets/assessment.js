const sessionToken=()=>sessionStorage.getItem('sd_client_token')||localStorage.getItem('sd_grow_token');
const statuses={fail:'High priority',warn:'Review',pass:'Passed',unknown:'Unable to verify',info:'Informational'};
const reportDate=value=>new Date(value).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const byId=id=>document.getElementById(id);
function renderCheckCard(f){
  const issue=['fail','warn'].includes(f.status);
  return `<article class="finding" data-status="${esc(f.status)}">
    <div class="finding-head"><div><div class="cap">${esc(CAT_LABELS[f.category])}</div><h3>${esc(f.label)}</h3></div>
    <span class="badge ${esc(f.status)}">${esc(statuses[f.status])}</span></div>
    <p><strong>Evidence</strong><span>${esc(f.evidence)}</span></p>
    <p><strong>Why it matters</strong><span>${esc(f.why)}</span></p>
    ${issue?`<p><strong>Remediation scope</strong><span>${esc(f.scope)}</span></p>`:''}
    ${issue||f.status==='unknown'?`<p><strong>Verification</strong><span>${esc(f.verification)}</span></p>`:''}
  </article>`;
}
function renderTriageCard(f){
  const issue=['fail','warn'].includes(f.status);
  return `<article class="triage-card ${esc(f.status)}" data-status="${esc(f.status)}">
    <div class="triage-head"><div><div class="cap">${esc(CAT_LABELS[f.category])}</div><h3>${esc(f.label)}</h3></div>
    <span class="badge ${esc(f.status)}">${esc(statuses[f.status])}</span></div>
    <div class="triage-ev">${esc(f.evidence)}</div>
    <p class="triage-why">${esc(f.why)}</p>
    ${issue||f.status==='unknown'?`<details class="triage-details"><summary>Scope &amp; verification ▾</summary><div class="triage-more">
      ${issue?`<p><strong>Remediation scope</strong><span>${esc(f.scope)}</span></p>`:''}
      <p><strong>Verification</strong><span>${esc(f.verification)}</span></p>
    </div></details>`:''}
  </article>`;
}
function renderCompactCheck(f){
  return `<details class="passed-item ${esc(f.status)}" data-status="${esc(f.status)}">
    <summary><div class="passed-meta"><strong>${esc(f.label)}</strong><span>${esc(CAT_LABELS[f.category])} · ${esc(f.evidence)}</span></div>
    <span class="badge ${esc(f.status)}">${esc(statuses[f.status])}</span></summary>
    <div class="passed-more"><p><strong>Why it matters</strong><span>${esc(f.why)}</span></p></div>
  </details>`;
}
function dial(score){
  const n=score??0;
  return `<svg class="health-ring" viewBox="-126 -126 252 252" role="img" aria-label="Readiness ${score??'unavailable'}">
    <defs><radialGradient id="metal"><stop stop-color="#dcb771" stop-opacity=".13"/><stop offset="1" stop-color="#dcb771" stop-opacity="0"/></radialGradient></defs>
    <circle r="118" fill="url(#metal)" stroke="currentColor" stroke-opacity=".22"/>
    <circle r="110" stroke="currentColor" fill="none" stroke-width="6" stroke-opacity=".58" pathLength="100" stroke-dasharray=".13 .87"/>
    <circle r="96" fill="none" stroke="currentColor" stroke-width="4" opacity=".15"/>
    <circle r="96" fill="none" stroke="currentColor" pathLength="100" transform="rotate(-90)" stroke-width="4" stroke-linecap="round" stroke-dasharray="${n} 100"/>
    <g text-anchor="middle" fill="currentColor"><text y="10" font-family="Georgia" font-size="78">${score??'—'}</text><text y="42" font-size="10" letter-spacing="2.5">READINESS / 100</text></g></svg>`;
}
function showScoreHeader(d){
  currentScanId=d.scanId;
  currentDomain=d.domain;
  byId('s-domain').value=d.domain;
  const s=d.summary||d;
  const legacy=!s.categories;
  const groups=s.categories||{website_seo:{score:d.seoScore},email_security:{score:d.emailScore}};
  const message=legacy?'This report retains the recorded scores and findings.':
    s.overall==null?'Not enough evidence to calculate an overall score. Review the unverified checks.':
    s.failCount?'Review the highest-priority findings first. Confirm the business impact before making changes.':
    s.warnCount?'Review the flagged settings against your requirements.':'No high-priority findings in the checks completed.';
  const recipient = !d.shareExpiresAt && d.checks && (d.preparedFor?.trim() || d.email?.trim());
  byId('health').innerHTML=`<div class="mast"><img src="/assets/horizontal-midnight.svg" alt="SatyaDigi" width="165" height="35" style="vertical-align:middle;max-width:100%;height:auto"><div class="report-heading"><span class="cap">Digital health assessment</span>
      ${recipient?`<div class="report-recipient">Prepared for <strong>${esc(recipient)}</strong></div>`:''}</div></div>
    <div class="health-hero"><div><div class="cap">${esc(d.readinessLabel)} · ${reportDate(d.scannedAt)}</div>
    <h2>${d.sample?'Sample <em>report</em>':esc(d.domain)}</h2>
    <p>${d.sample?'Illustrative results for a fictional website. No live domain was scanned.':message}</p>
    ${!d.sample&&s.version!=='3.1'?'<p class="health-meta">Earlier assessment method. Run a new scan to establish a current baseline.</p>':''}
    ${d.newBaseline?'<p class="health-meta">New baseline. Earlier methods used different scoring rules, so changes are not shown.</p>':''}
    <div class="health-meta report-id"><span>${esc(s.reference||d.scanId)}</span>Method ${esc(s.version||'legacy')} · ${s.checksCount??d.checks?.length} checks</div></div>
    ${legacy?'':dial(s.overall)}</div>
    <div class="health-scores">${Object.keys(CAT_LABELS).filter(key=>groups[key]).map(key=>[key,groups[key]]).map(([key,g])=>`<div><div class="cap">${esc(CAT_LABELS[key])}</div>
    ${g.score==null?'<strong>Incomplete</strong>':'<b>'+Number(g.score)+' <small>/ 100</small></b>'}<i><span style="width:${g.score||0}%"></span></i>
    ${legacy?'':`<small class="score-detail"><span>${g.passed} of ${g.counted} passed</span><span>${g.weight}% weight</span></small>`}</div>`).join('')}</div>
    <div class="health-counts">${Object.entries(statuses).map(([k,v])=>`<span><b>${s[k+'Count']??d.checks?.filter(c=>c.status===k).length??0}</b>${v}</span>`).join('')}</div>`;
  // Method note and verification link sit under the report, not above the findings.
  byId('r-meta').innerHTML=`This snapshot covers public website and DNS records. It does not certify security, email delivery or rankings. ${legacy?'':['3.0','3.1'].includes(s.version)?'Unavailable essential checks withhold the category and overall scores. Informational and unverified supporting checks are excluded.':'Optional and unverified checks are excluded from scoring.'}`+
    (s.reference&&!d.sample&&d.checks&&/^SD-[0-9a-f]{20}$/i.test(s.reference)?` Verify the report reference at <a href="/verify">satyadigi.com/verify</a> using ${esc(s.reference)}.`:'');
  byId('results').style.display='block';
}
function renderProposal(d) {
  const diff=d.comparison;
  const delta=diff?.previous!=null?`Readiness ${diff.previous} → ${d.summary.overall}   ·   `:'';
  const comparison=diff?`<div class="health-diff"><div class="cap">Since ${reportDate(diff.date)}</div>
    <p class="health-copy">${delta}${diff.resolved.length} now passing · ${diff.regressed.length} newly flagged · ${diff.changed.length} changed priority</p>
    ${[['Resolved',diff.resolved],['Newly flagged',diff.regressed],['Changed',diff.changed],['Configuration changed',diff.configuration||[]]].filter(([,v])=>v.length).map(([k,v])=>`<p class="health-meta">${k} · ${esc(v.join(', '))}</p>`).join('')}</div>`:'';
  const issues=allUnlockedChecks.filter(c=>['fail','warn'].includes(c.status));
  const focus=issues.slice(1,3).map(c=>c.label).join(' · ');
  const services=new Set(issues.map(c=>c.category==='email_security'?'email':
    c.category==='web_security'||['https','speed','viewport'].includes(c.id)?'fix':'seo'));
  const cta=d.shareExpiresAt?'/contact?service=review':'/contact?service=review&report='+encodeURIComponent(d.scanId);
  if(d.clientPlan){
    byId('proposal').innerHTML=comparison+'<div class="health-next private-plan"><div class="cap">Private · Professional review</div><h3>Your implementation plan</h3><p style="white-space:pre-wrap" class="health-copy">'+esc(d.clientPlan)+'</p></div>';
    return;
  }
  byId('proposal').innerHTML=comparison+(issues.length?`<div class="health-next"><div class="cap">Recommended next step</div>
    <h3>${esc(issues[0].label)}</h3><p class="health-copy">${esc(issues[0].scope)}</p>
    ${focus?'<p class="health-meta">Also review · '+esc(focus)+'</p>':''}
    <div class="health-links">${[...services].map(k=>{
      const plan=window.sdOffers[k];
      const currency=window.sdCurrency;
      return `<a href="/${plan.group}#${k}"><span>${esc(plan.title)} ↗</span><small>From ${plan[currency]} ${plan.unit}</small></a>`;
    }).join('')}</div>
    <div class="health-row"><p class="health-meta">Request a tailored plan, implementation and a follow-up assessment.<br>Scope and fees are confirmed before work begins.</p>
    <a class="btn" href="${cta}">Request a quotation ↗</a></div></div>`:'');
}
function filterChecks(status,btn){
  document.querySelectorAll('.f-btn').forEach(b=>{b.classList.toggle('active',b===btn);b.setAttribute('aria-pressed',String(b===btn));});
  const list=byId('fr-checks');
  const items=status==='all'?allUnlockedChecks:allUnlockedChecks.filter(c=>c.status===status);
  byId('filter-empty').hidden=!!items.length;
  if(!items.length){list.innerHTML='';return;}
  if(status==='pass'||status==='info'){
    list.innerHTML=`<div class="passed-grid">${items.map(renderCompactCheck).join('')}</div>`;
    return;
  }
  if(status!=='all'){
    list.innerHTML=`<div class="triage-grid">${items.map(renderTriageCard).join('')}</div>`;
    return;
  }
  const priority=items.filter(c=>['fail','warn','unknown'].includes(c.status));
  const passed=items.filter(c=>c.status==='pass');
  const info=items.filter(c=>c.status==='info');
  let html='';
  if(priority.length){
    html+=`<div class="triage-section-title">Priority &amp; review (${priority.length})</div><div class="triage-grid">${priority.map(renderTriageCard).join('')}</div>`;
  }
  if(passed.length){
    html+=`<div class="triage-section-title passed">Passed checks (${passed.length})</div><div class="passed-grid">${passed.map(renderCompactCheck).join('')}</div>`;
  }
  if(info.length){
    html+=`<div class="triage-section-title info">Informational (${info.length})</div><div class="passed-grid">${info.map(renderCompactCheck).join('')}</div>`;
  }
  list.innerHTML=html;
}
if(typeof window!=='undefined'){
  window.addEventListener('beforeprint',()=>document.querySelectorAll('#fr-checks .triage-details').forEach(d=>{d.open=true;}));
}
function fullReport(d) {
  showScoreHeader(d);
  const order=['fail','warn','unknown','info','pass'];
  allUnlockedChecks=[...d.checks].sort((a,b)=>Number(b.id==='https'&&b.status==='fail')-Number(a.id==='https'&&a.status==='fail')||order.indexOf(a.status)-order.indexOf(b.status)||b.maxPoints-a.maxPoints);
  byId('teaser-wrap').style.display='none';
  byId('unlock-box').style.display='none';
  byId('full-report').style.display='block';
  byId('fr-title').textContent='Assessment details';
  byId('full-report').querySelector('.report-bar .tag').textContent=d.sample?'Sample findings':'Full report';
  byId('fr-cat-summary').textContent=Object.entries(CAT_LABELS).map(([k,label])=>{
    const items=d.checks.filter(c=>c.category===k);
    return items.length?label+' · '+items.length:'';
  }).filter(Boolean).join('   /   ');
  byId('share-ok').style.display='none';
  document.querySelectorAll('[data-owner]').forEach(n=>n.hidden=!!(d.shareExpiresAt||d.sample));
  filterChecks('all',document.querySelector('.filters .f-btn'));
  renderProposal(d);
  byId('results').scrollIntoView({block:'start'});
}
async function shareAction(revoke=false){
  const msg=byId('share-ok');
  msg.style.display='block';
  try{
    const res=await fetch('/.netlify/functions/report-unlock',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionToken()},body:JSON.stringify({scanId:currentScanId,createShare:!revoke,revoke})});
    const d=await res.json();
    if(!res.ok)throw Error(d.error);
    msg.textContent=revoke?'All existing links for this assessment have been revoked.':'Anyone with this link can read the report for seven days. '+d.shareUrl;
    if(!revoke)try{await navigator.clipboard.writeText(d.shareUrl);msg.textContent+=' · Copied';}catch{}
  }catch{msg.textContent='Unable to update sharing. Please sign in and retry.';}
}
