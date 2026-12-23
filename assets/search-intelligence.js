// Imported data stays in this tab. Parse quoted cells and CRLF without evaluating spreadsheet expressions.
function searchRows(text){
  let row=[],value='',quoted=false;
  const rows=[];
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<=text.length;i++){
    const c=text[i]??'\n';
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){value+='"';i++;}
      else quoted=!quoted;
    }else if(!quoted&&[',','\r','\n'].includes(c)){
      row.push(value.trim());value='';
      if(c!==','){if(row.some(Boolean))rows.push(row);row=[];}
    }else value+=c;
  }
  if(quoted||rows.length<2)throw Error('Choose a CSV containing headers and at least one complete row.');
  const headers=rows.shift().map(x=>x.toLowerCase());
  const idx=k=>headers.indexOf(k);
  const column=['top queries','top pages','query','page','date'].find(k=>idx(k)>=0);
  if(!column||['clicks','impressions','position'].some(k=>idx(k)<0))throw Error('Use an English Search Console Queries, Pages or Dates CSV.');
  return rows.map(r=>{
    const number=k=>{const raw=r[idx(k)]?.replaceAll(',','');if(!raw||!Number.isFinite(Number(raw))||Number(raw)<0)throw Error('Check the numeric columns in the export.');return Number(raw);};
    const clicks=number('clicks'), impressions=number('impressions');
    return [r[idx(column)],clicks,impressions,impressions?(100*clicks/impressions).toFixed(2)+'%':'—',number('position')];
  });
}
if(typeof module!=='undefined')module.exports={searchRows};
if(typeof document!=='undefined'){
  const el=id=>document.getElementById(id);
  function table(target,head,rows){
    target.replaceChildren();
    if(!rows.length){target.textContent='No matching data.';return;}
    const t=document.createElement('table');
    for(const [index,values] of [head,...rows].entries()){
      const tr=t.insertRow();
      for(const value of values){
        const cell=document.createElement(index?'td':'th');
        cell.textContent=value;tr.append(cell);
      }
    }
    target.append(t);
  }
  let activeKey='';
  let latestData=null;
  let selectedSource='';

  const pct=(part,total)=>total?Math.round((part/total)*100)+'%':'0%';
  const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

  function renderAll(){
    if(!latestData)return;
    const {totals={},sources=[],readiness=[],recent=[],days,generatedAt}=latestData;
    const q=(el('si-filter')?.value||'').trim().toLowerCase();

    if(el('si-kpis')){
      const cards=[
        ['Total Scans',totals.scans??0,`${totals.unique_domains??0} unique domains`],
        ['Unlocked',totals.unlocks??0,`${pct(totals.unlocks,totals.scans)} unlock rate`],
        ['Quoted',totals.quoted??0,`${pct(totals.quoted,totals.unlocks)} of unlocked`],
        ['Converted',totals.converted??0,`${pct(totals.converted,totals.scans)} overall`],
        ['Avg SEO Score',totals.avg_seo??0,`Avg Email ${totals.avg_email??0}/100`]
      ];
      el('si-kpis').innerHTML=cards.map(([label,val,sub])=>`<div class="stat-card"><div class="stat-num">${esc(val)}</div><div class="stat-label">${esc(label)}</div><div style="font-size:11px;opacity:.72;margin-top:4px">${esc(sub)}</div></div>`).join('');
    }

    if(el('si-readiness')){
      el('si-readiness').innerHTML=readiness.map(r=>`<span class="badge" style="padding:5px 11px;border:1px solid var(--border,rgba(30,58,47,.18));background:rgba(255,253,249,.78);color:var(--text,#18241e);border-radius:999px;font-size:11.5px">${esc(r.label)}: <b>${esc(r.scans)}</b> (${esc(r.unlocks)} unlocked · ${esc(r.converted)} converted)</span>`).join('');
    }

    if(el('si-updated')){
      const label=days==='all'?'All time':`Last ${days} days`;
      const time=generatedAt?new Date(generatedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'';
      el('si-updated').textContent=`${label} · Updated ${time}${selectedSource?' · Filtering source: '+selectedSource+' (click again to clear)':''}`;
    }

    const filteredSources=sources.filter(r=>!q||String(r.source).toLowerCase().includes(q));
    table(el('si-scans'),['Entry point','Scans','Unlocks','Unlock %','Quoted','Converted','Conv %','Avg SEO','Avg Email'],
      filteredSources.map(r=>[
        r.source,
        r.scans,
        r.unlocks,
        pct(r.unlocks,r.scans),
        r.quoted,
        r.converted,
        pct(r.converted,r.scans),
        r.avg_seo??0,
        r.avg_email??0
      ])
    );

    const rows=el('si-scans')?.querySelectorAll('tr');
    if(rows){
      rows.forEach((tr,idx)=>{
        if(idx===0)return;
        const src=filteredSources[idx-1]?.source;
        tr.style.cursor='pointer';
        if(src&&src===selectedSource)tr.style.background='rgba(223,191,137,.14)';
        tr.onclick=()=>{selectedSource=selectedSource===src?'':src;renderAll();};
      });
    }

    const filteredRecent=recent.filter(r=>{
      if(selectedSource&&r.source!==selectedSource)return false;
      if(!q)return true;
      return String(r.domain).toLowerCase().includes(q)||String(r.source).toLowerCase().includes(q)||String(r.stage).toLowerCase().includes(q);
    });
    if(el('si-recent-note')){
      el('si-recent-note').textContent=`(${filteredRecent.length}${selectedSource?' · '+selectedSource:''})`;
    }
    if(el('si-recent')){
      table(el('si-recent'),['Domain','Entry point','SEO','Email','Readiness','Unlocked','Stage','Scanned'],
        filteredRecent.map(r=>[
          r.domain,
          r.source,
          r.seo_score,
          r.email_score,
          r.readiness_label,
          r.unlocked?'Yes':'No',
          r.stage,
          new Date(r.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'})
        ])
      );
    }
  }

  async function fetchIntelligence(){
    if(!activeKey)return;
    const days=el('si-days')?.value||'30';
    if(el('si-updated'))el('si-updated').textContent='Refreshing…';
    try{
      const res=await fetch('/.netlify/functions/search-intelligence?days='+encodeURIComponent(days),{headers:{'x-admin-key':activeKey},cache:'no-store'});
      const d=await res.json();if(!res.ok)throw Error(d.error);
      latestData=d;
      renderAll();
    }catch{
      if(el('si-updated'))el('si-updated').textContent='Scan reporting unavailable. Check sign-in and database configuration.';
      el('si-scans')?.replaceChildren();
    }
  }

  if(el('si-days'))el('si-days').onchange=()=>{selectedSource='';fetchIntelligence();};
  if(el('si-filter'))el('si-filter').oninput=renderAll;
  if(el('si-refresh'))el('si-refresh').onclick=fetchIntelligence;

  window.loadIntelligence=async key=>{
    activeKey=key;
    await fetchIntelligence();
  };
}
