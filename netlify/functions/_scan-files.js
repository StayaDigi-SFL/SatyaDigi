const {safeFetchText}=require('./_scan-network');
const bots=['GPTBot','ClaudeBot','PerplexityBot','Google-Extended','OAI-SearchBot'];
const usable=res=>res?.status===200 && !/text\/html|application\/xhtml/i.test(res.headers?.['content-type']||'') &&
  !/<(?:!doctype\s+html|html|head|body|title|script|div|main|form)(?:\s|>)/i.test(res.text.slice(0,2048));
const known=res=>[200,404,410].includes(res?.status);

function robots(text) {
  const groups=[],maps=[];
  let group;
  for(const raw of text.split(/[\r\n]+/)){
    const line=raw.split('#',1)[0].trim();
    const colon=line.indexOf(':');
    if (colon<1) continue;
    const key=line.slice(0,colon).trim().toLowerCase(), value=line.slice(colon+1).trim();
    if(key==='sitemap' && value && maps.length<32) maps.push(value);
    if(key==='user-agent' && value){
      if(!group || group.rules.length){
        group={agents:new Set(),rules:[]};
        groups.push(group);
      }
      group.agents.add(value.toLowerCase());
    }else if(group && (key==='allow'||key==='disallow')){
      group.rules.push({allow:key==='allow',value});
    }
  }
  // Only the homepage "/" is evaluated. A named group supersedes the wildcard.
  const blocked=bots.filter(bot=>{
    const exact=groups.filter(g=>g.agents.has(bot.toLowerCase()));
    const selected=exact.length?exact:groups.filter(g=>g.agents.has('*'));
    let best=-1,allowed=true;
    for(const g of selected)for(const rule of g.rules){
      if(!/^\/\**\$?$/.test(rule.value)) continue;
      const length=rule.value.length;
      if(length>best || (length===best && rule.allow)){best=length;allowed=rule.allow;}
    }
    return !allowed;
  });
  return {maps,blocked,groups:groups.length};
}

function sitemapRoot(res) {
  if(!usable(res)) return false;
  // A bounded prefix can establish a root element, never full XML validity.
  // Declarations, stylesheet instructions and comments may all precede the root.
  let start=res.text.replace(/^\uFEFF/,'').trimStart();
  for(;;){
    const close=start.startsWith('<!--')?'-->':start.startsWith('<?')?'?>':start.startsWith('<!DOCTYPE')?'>':null;
    if(!close) break;
    const end=start.indexOf(close,2);
    if(end<0) return false;
    start=start.slice(end+close.length).trimStart();
  }
  return /^<(?:[a-zA-Z_][\w.-]*:)?(?:urlset|sitemapindex)(?:\s|\/?>)/.test(start);
}

async function inspectFiles(origin, robotsRes, mapRes, llmsRes) {
  const parsed=robots(usable(robotsRes)?robotsRes.text:'');
  const hasRobots=parsed.groups>0 || parsed.maps.length>0;
  const {maps,blocked}=parsed;
  let hasMap=sitemapRoot(mapRes);
  let location=hasMap ? new URL(mapRes.finalUrl).pathname.slice(0,160) : '/sitemap.xml';
  let mapUnknown=!known(mapRes);
  if(!hasMap && maps.length){
    const alternatives=new Set();
    let external=false;
    for(const address of maps){
      try {
        const url=new URL(address,origin);
        if(url.origin!==origin || url.username || url.password || url.protocol!=='https:'){
          external=true;
          continue;
        }
        url.hash='';
        if(url.pathname+url.search!=='/sitemap.xml') alternatives.add(url.href);
      }catch { /* malformed declarations do not establish a sitemap */ }
    }
    // At most two additional requests in parallel, restricted to this origin on every hop.
    const selected=[...alternatives].slice(0,2);
    const results=await Promise.all(selected.map(url=>safeFetchText(url,65536,
      {truncate:true,timeout:2500,requiredOrigin:origin}).catch(()=>null)));
    const match=results.find(sitemapRoot);
    if(match){
      hasMap=true;
      location=new URL(match.finalUrl).pathname.slice(0,160);
    }else if(external || alternatives.size>selected.length || results.some(r=>!known(r))) mapUnknown=true;
  }
  // A text guide may mention HTML tags in prose. Only a document that is markup is rejected.
  const llms=llmsRes?.status===200 && !/text\/html|application\/xhtml/i.test(llmsRes.headers?.['content-type']||'') &&
    !/^\uFEFF?\s*</.test(llmsRes.text) && llmsRes.text.trim().length>0 && !llmsRes.text.includes('\0');
  const check=(id,category,label,status,maxPoints,evidence,why)=>({
    id,category,label,status,maxPoints,points:status==='pass'?maxPoints:0,evidence,why
  });
  return [
    check('robots','website_seo','robots.txt',hasRobots?'pass':known(robotsRes)?'warn':'unknown',5,
      hasRobots?'Crawler or sitemap directives detected.':'No usable directives detected at /robots.txt.',
      'Robots directives guide crawlers and can point to a sitemap.'),
    check('sitemap','website_seo','XML Sitemap',hasMap?'pass':mapUnknown?'unknown':'warn',5,
      hasMap?'Sitemap XML root detected at '+location+'.':'No sitemap root found in the sampled files.',
      'A sitemap helps search engines discover URLs. This check samples the opening XML only.'),
    check('llms','ai_discoverability','llms.txt (Optional)',llms?'pass':known(llmsRes)?'warn':'unknown',2,
      llms?'Non-empty text detected at /llms.txt.':'No usable text guide detected at /llms.txt.',
      'This optional file does not establish visibility or citations.'),
    check('ai_crawlers','ai_discoverability','AI Crawler Access (robots.txt)',
      !known(robotsRes) || (robotsRes.status===200 && !usable(robotsRes))?'unknown':blocked.length?'warn':'pass',4,
      blocked.length?'Homepage disallowed for '+blocked.join(', ')+'.':'No homepage restriction found for the sampled agents.',
      'This samples rules for the root path. It cannot confirm actual crawling, indexing or use for training.')
  ];
}
module.exports={inspectFiles,robots,sitemapRoot};
