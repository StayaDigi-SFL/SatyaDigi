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
  let rows=[];
  function draw(){
    const s=el('si-search').value.trim().toLowerCase();
    const list=rows.filter(r=>r[0].toLowerCase().includes(s));
    const clicks=list.reduce((n,r)=>n+r[1],0),views=list.reduce((n,r)=>n+r[2],0);
    const sort=Number(el('si-sort').value);
    list.sort((a,b)=>sort===4?a[4]-b[4]:b[sort]-a[sort]);
    el('si-totals').textContent=list.length+' rows · '+clicks+' clicks · '+views+' impressions · '+(views?(100*clicks/views).toFixed(2)+'% CTR':'CTR unavailable')+' · Showing up to 100 rows';
    table(el('si-table'),['Query, page or date','Clicks','Impressions','CTR','Avg position'],list.slice(0,100));
  }
  el('si-file').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    try{
      if(file.size>5000000)throw Error('Choose a CSV under 5 MB.');
      rows=searchRows(await file.text());draw();
    }catch(error){rows=[];el('si-table').replaceChildren();el('si-totals').textContent=error.message;}
  };
  el('si-sort').onchange=draw;el('si-search').oninput=draw;
  const notes=el('si-observations');
  let log=[];
  function renderLog(){
    table(el('si-log'),['Date','Measure','Page or prompt','Value','Source'],log);
    const citations=log.filter(r=>r[1]==='AI answer');
    el('si-summary').textContent=citations.length?citations.filter(r=>r[3]==='Citation').length+' citations across '+citations.length+' recorded answers.':'No AI observations recorded.';
  }
  notes.onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(notes);
    const item=['date','metric','subject','value','source'].map(k=>data.get(k).trim());
    if(item[1]==='AI answer'&&!['Citation','Mention','Absent'].includes(item[3])){el('si-summary').textContent='Enter Citation, Mention or Absent.';return;}
    log.unshift(item);renderLog();notes.reset();
  };
  el('si-export').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(log,null,2)],{type:'application/json'}));
    a.download='search-observations.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  el('si-restore').onchange=async ev=>{
    try{
      const f=ev.target.files[0];if(!f||f.size>1000000)throw Error();
      const saved=JSON.parse(await f.text());
      if(!Array.isArray(saved)||!saved.every(r=>Array.isArray(r)&&r.length===5&&r.every(x=>typeof x==='string')))throw Error();
      log=saved;renderLog();
    }catch{el('si-summary').textContent='Select a valid saved observations file.';}
  };
  window.loadIntelligence=async key=>{
    const target=el('si-scans');
    try{
      const res=await fetch('/.netlify/functions/search-intelligence',{headers:{'x-admin-key':key},cache:'no-store'});
      const d=await res.json();if(!res.ok)throw Error(d.error);
      table(target,['Entry point','Scans','Unlocks','Quoted','Converted'],d.sources.map(r=>[r.source,r.scans,r.unlocks,r.quoted,r.converted]));
    }catch{target.textContent='Scan reporting unavailable. Check sign-in and database configuration.';}
  };
}
