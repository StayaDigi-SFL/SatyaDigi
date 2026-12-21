// Four offline helpers operate only on supplied public text.
function inspectPublicText(tool,value){
  const text=value.trim();
  if(!text)throw Error('Enter a value or use the example.');
  if(tool==='schema-checker'){
    let doc;
    try{doc=JSON.parse(text);}catch{throw Error('Invalid JSON. Paste the contents without the script tags and check commas and quotation marks.');}
    const nodes=Array.isArray(doc)?doc:doc?.['@graph']??[doc];
    if(!Array.isArray(nodes)||!nodes.length||nodes.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('Expected one or more JSON-LD objects.');
    const out=[nodes.length+' top-level entities. JSON syntax is valid.'];
    if(!doc?.['@context']&&!nodes.every(x=>x['@context']))out.push('Review the missing @context.');
    nodes.slice(0,25).forEach((x,i)=>{
      const missing=['name','@id'].filter(field=>!x[field]);
      out.push((i+1)+'. '+String(x['@type']||'Missing @type').slice(0,160)+(missing.length?' · Review '+missing.join(' and ')+' if relevant to this type.':' · Name and identifier present.'));
    });
    if(nodes.length>25)out.push('Showing the first 25 entities.');
    return out;
  }
  if(tool==='security-headers'){
    const fields=new Map();
    for(const line of text.split(/\r?\n/)){
      const pair=line.match(/^([a-z-]+):\s*(.+)$/i);
      if(pair)fields.set(pair[1].toLowerCase(),pair[2].trim());
    }
    if(!fields.size)throw Error('Use one header per line with a colon between name and value.');
    const h=fields.get('strict-transport-security')||'';
    const age=h.match(/(?:^|;)\s*max-age\s*=\s*(\d+)\s*(?:;|$)/i);
    const csp=fields.get('content-security-policy')||'';
    return ['HSTS · '+(age&&Number(age[1])>0?'Positive max-age declared':'No positive max-age found'),
      'Content Security Policy · '+(csp?'Present, policy strength requires a separate review':'No enforcing header supplied'),
      'Framing · '+(/(?:^|;)\s*frame-ancestors\s+\S/i.test(csp)||/^(deny|sameorigin)$/i.test(fields.get('x-frame-options'))?'Restriction directive present, review permitted origins':'No recognised control supplied'),
      'MIME type handling · '+(/^nosniff$/i.test(fields.get('x-content-type-options'))?'nosniff present':'Review nosniff setting')];
  }
  if(/[\r\n]/.test(text))throw Error('Paste one TXT record on one line.');
  if(tool==='spf-checker'){
    const [version,...terms]=text.split(/\s+/);
    if(!/^v=spf1$/i.test(version))throw Error('Expected a single SPF record beginning with v=spf1.');
    const index=terms.findIndex(x=>/^[+?~-]?all$/i.test(x));
    const labels={'-':'Fail','~':'Softfail','?':'Neutral','+':'Pass for all senders. Review this policy.'};
    return ['SPF version recognised. This is a summary, not full validation.',
      'Includes · '+terms.filter(x=>/^[+?~-]?include:.+/i.test(x)).length,
      'Unmatched senders · '+(index<0?terms.some(x=>/^redirect=./i.test(x))?'Redirect declared, destination not evaluated':'No explicit all or redirect':labels[terms[index][0]]||labels['+']),
      ...(index>=0&&index<terms.length-1?['Check terms after all. Later mechanisms cannot match.']:[])];
  }
  if(tool!=='dmarc-checker')throw Error('Unknown tool.');
  const tags=text.split(';').map(x=>x.trim()).filter(Boolean);
  if(!/^v\s*=\s*DMARC1$/i.test(tags.shift()))throw Error('Expected a DMARC record beginning with v=DMARC1.');
  const map=new Map();
  for(const tag of tags){
    const pair=tag.match(/^([a-z]+)\s*=\s*(.+)$/i);
    if(!pair||map.has(pair[1].toLowerCase()))throw Error('Check for repeated, empty or malformed tags.');
    map.set(pair[1].toLowerCase(),pair[2]);
  }
  const policy=map.get('p')?.toLowerCase();
  return ['Policy · '+(['none','quarantine','reject'].includes(policy)?policy:'Missing or unrecognised p tag'),
    'Aggregate reporting · '+(map.has('rua')?'Destination declared, delivery unverified':'No rua tag supplied'),
    'Subdomain policy · '+(map.get('sp')||'No separate sp tag supplied')];
}

if(typeof module!=='undefined')module.exports={inspectPublicText};
if(typeof document!=='undefined')(()=>{
  const form=document.querySelector('[data-tool]');
  if(!form)return;
  const tool=form.dataset.tool;
  const status=form.querySelector('[role=status]');
  const examples={
    'schema-checker':JSON.stringify({'@context':'https://schema.org','@type':'Organization',name:'Example studio','@id':'https://example.org/#studio'},null,2),
    'security-headers':"Content-Type: text/html\nX-Content-Type-Options: nosniff\nX-Frame-Options: SAMEORIGIN",
    'spf-checker':'v=spf1 include:mail.example.org ~all',
    'dmarc-checker':'v=DMARC1; p=none; rua=mailto:reports@example.org'
  };
  const example=form.querySelector('.example');
  if(example)example.onclick=()=>{form.querySelector("textarea").value=examples[tool];status.replaceChildren();form.querySelector("textarea").focus();};
  const line=(text,tag='p')=>{
    const el=document.createElement(tag);
    el.textContent=text;status.append(el);return el;
  };
  const types={website_seo:'Website SEO',ai_discoverability:'AI readiness',web_security:'Web security',email_security:'Email security'};
  const categories={'seo-checker':'website_seo','ai-visibility':'ai_discoverability','email-security':'email_security'};
  form.onsubmit=async ev=>{
    ev.preventDefault();status.replaceChildren();
    const btn=form.querySelector('[type=submit]');
    try{
      if(example){inspectPublicText(tool,form.querySelector("textarea").value).forEach(x=>line(x));return;}
      const domain=form.elements.domain.value.trim().replace(/^https?:\/\//i,'').replace(/\/$/,'').toLowerCase();
      if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain))throw Error('Enter a domain such as example.org without a path or email address.');
      btn.disabled=true;form.elements.domain.readOnly=true;line('Checking public signals…');
      const res=await fetch('/.netlify/functions/site-scan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({domain,entry:tool}),signal:AbortSignal.timeout(30000)});
      if(res.status===503){
        status.replaceChildren();
        line('Assessment temporarily unavailable','h3');
        line('Please try again shortly.');
        line('Contact SatyaDigi ↗','a').href='/contact';
        return;
      }
      const d=await res.json();
      status.replaceChildren();
      if(!res.ok||!d.success)throw Error(d.error||'The assessment could not be completed.');
      const focus=categories[tool],scores=d.summary.categories;
      const score=n=>Number.isFinite(n)?n+'/100':'Incomplete';
      line(d.domain+' · '+score(focus?scores[focus].score:d.summary.overall),'h3');
      for(const [key,group] of Object.entries(scores)){
        if(focus&&key!==focus)continue;
        line(types[key]+' · '+score(group.score)+' · '+group.passed+' of '+group.counted+' scored checks passed');
      }
      if(!focus){
        const gaps=Object.keys(scores).filter(k=>Number.isFinite(scores[k].score)).sort((a,b)=>(100-scores[b].score)*scores[b].weight-(100-scores[a].score)*scores[a].weight);
        if(gaps.length&&scores[gaps[0]].score<100)line('Largest weighted gap · '+types[gaps[0]]);
      }
      for(const f of d.topFindings||[])if(!focus||focus===f.category)line(f.label+' · '+f.scope);
      if(d.saved&&d.scanId)line('View full assessment ↗','a').href='/grow/scan?scanId='+encodeURIComponent(d.scanId);
      else line('This assessment was not saved.');
    }catch(err){status.textContent=err.name==='TimeoutError'?'The check timed out. Try again later.':err.message;}
    finally{btn.disabled=false;if(form.elements.domain)form.elements.domain.readOnly=false;}
  };
})();

