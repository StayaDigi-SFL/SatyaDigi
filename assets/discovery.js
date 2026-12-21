// Four offline helpers operate only on supplied public text.
function inspectPublicText(tool,value){
  const text=value.trim();
  if(!text)throw Error('Enter a value or use the example.');
  if(tool==='schema-checker'){
    let doc;
    try{doc=JSON.parse(text);}catch{throw Error('Invalid JSON. Paste the contents without the script tags and check commas and quotation marks.');}
    const nodes=Array.isArray(doc)?doc:doc?.['@graph']??[doc];
    if(!Array.isArray(nodes)||!nodes.length||nodes.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('Expected one or more JSON-LD objects.');
    const out=[nodes.length+(nodes.length===1?' top-level entity.':' top-level entities.')+' JSON syntax is valid.'];
    const signals=(typeof module==='undefined'?webPolicy:require('./web-policy')).schema([doc]);
    out.push(signals.organisation?'Business type detected.':'No recognised business type detected.');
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
      if(pair){
        const key=pair[1].toLowerCase();
        fields.set(key,(fields.has(key)?fields.get(key)+', ':'')+pair[2].trim());
      }
    }
    if(!fields.size)throw Error('Use one header per line with a colon between name and value.');
    const policy=(typeof module==='undefined'?webPolicy:require('./web-policy')).headers(Object.fromEntries(fields));
    return [policy.transportText.startsWith('HSTS')?policy.transportText:'HSTS · '+policy.transportText,
      'Content Security Policy · '+policy.cspText,
      'Framing · '+(policy.framing?'Restriction detected. Review permitted origins.':'No recognised restriction supplied.'),
      'MIME type handling · '+(policy.nosniff?'nosniff present':'Review nosniff setting')];
  }
  if(/[\r\n]/.test(text))throw Error('Paste one TXT record on one line.');
  const policy=typeof module==='undefined'?emailPolicy:require('./email-policy');
  const describe=r=>({pass:'Detected',warn:'Review',fail:'Failed'}[r.status]+' · '+r.evidence);
  if(tool==='spf-checker'){
    if(!/^v=spf1(?:\s|$)/i.test(text))throw Error('Expected one SPF record starting with v=spf1.');
    return [describe(policy.spf([text])),
      'Includes · '+text.split(/\s+/).filter(x=>/^[+?~-]?include:.+/i.test(x)).length];
  }
  if(tool!=='dmarc-checker')throw Error('Unknown tool.');
  const verdict=policy.dmarc([text]);
  if(verdict.status==='fail')throw Error(verdict.evidence);
  return [describe(verdict),
    'Aggregate reporting · '+(/;\s*rua\s*=/i.test(text)?(verdict.reviewDestination?'Review the destination':'Destination declared, delivery unverified'):'No rua tag supplied'),
    'Subdomain policy · '+(text.match(/;\s*sp\s*=\s*([^;]+)/i)?.[1]||'No separate sp tag supplied')];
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

