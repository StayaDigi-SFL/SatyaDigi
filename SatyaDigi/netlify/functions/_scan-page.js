const {parse} = require('parse5');
const {schema,headers} = require('../../assets/web-policy');
const rel = (attrs, value) => (attrs.rel||'').toLowerCase().split(/\s+/).includes(value);

function canonical(links, base, finalUrl) {
  const targets = links.filter(a=>rel(a,'canonical'));
  if (!targets.length) return ['warn',0,'No canonical link found in the document head.'];
  if (targets.length!==1) return ['warn',0,'Multiple canonical links found. Confirm the preferred URL.'];
  const href = targets[0].href?.trim();
  try {
    if (!href || href.startsWith('#') || /[\s\\]/.test(href)) throw Error();
    const url = new URL(href,base);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw Error();
    // Query strings may contain private campaign or session identifiers.
    const display = (url.origin+url.pathname+(url.search?'?…':'')).slice(0,220);
    if (url.hostname!==new URL(finalUrl).hostname) return ['warn',4,'Different canonical host · '+display+'. Confirm this is intentional.'];
    if (url.hash || (finalUrl.startsWith('https:') && url.protocol==='http:')) return ['warn',4,'Review the preferred address · '+display];
    const route=value=>value.replace(/\/(index\.(html?|php|aspx))?$/i,'')||'/';
    if (route(url.pathname)!==route(new URL(finalUrl).pathname))
      return ['warn',4,'Points to a different page · '+display+'. Search engines may index that page instead of this one.'];
    return ['pass',8,'Preferred address · '+display];
  } catch { return ['warn',0,'Canonical link has no usable HTTP or HTTPS address.']; }
}

function pageSignals(html,meta) {
  const root=parse(html);
  const pending=[{node:root,head:false,hidden:false}];
  const metas=[],links=[],documents=[],images=[];
  let title='',lang='',base,invalidLd=0,h1Count=0,subHeadings=0,wordCount=0;
  while (pending.length) {
    const {node,head,hidden}=pending.pop();
    const tag=node.tagName;
    if (node.nodeName==='#text') {
      if (!head && !hidden) wordCount+=(node.value.match(/\S{2,}/gu)||[]).length;
      continue;
    }
    if (['template','style','noscript','svg','math','iframe'].includes(tag)) continue;
    const a=Object.fromEntries((node.attrs||[]).map(({name,value})=>[name,value]));
    const invisible=hidden || Object.hasOwn(a,'hidden') || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!important\s*)?(?:;|$)/i.test(a.style||'');
    if (tag==='html') lang=a.lang||'';
    if (tag==='title' && head && !title) title=node.childNodes.map(n=>n.value||'').join('').replace(/\s+/g,' ').trim();
    if (tag==='meta') metas.push(a);
    if (head && tag==='link') links.push(a);
    if (head && tag==='base' && a.href && !base) {
      try { base=new URL(a.href,meta.finalUrl).href; } catch {}
    }
    if (tag==='script') {
      if (a.type?.split(';')[0].trim().toLowerCase()==='application/ld+json') {
        try {
          const doc=JSON.parse(node.childNodes.map(n=>n.value||'').join(''));
          if (!doc || typeof doc!=='object') invalidLd++;
          else documents.push(doc);
        } catch { invalidLd++; }
      }
      continue;
    }
    if (!invisible && !head) {
      if(tag==='h1') h1Count++;
      if(tag==='h2'||tag==='h3') subHeadings++;
      if(tag==='img') images.push(a);
    }
    for(let i=(node.childNodes?.length||0)-1;i>=0;i--)
      pending.push({node:node.childNodes[i],head:head||tag==='head',hidden:invisible});
  }
  const content=(key,type='name')=>metas.find(a=>a[type]?.trim().toLowerCase()===key && a.content?.trim())?.content.trim()||'';
  const blocked=new Set();
  for(const a of metas) {
    const name=a.name?.trim().toLowerCase();
    if (['robots','googlebot','bingbot','googlebot-news'].includes(name) &&
        /(?:^|[\s,])(noindex|none)(?=[\s,]|$)/i.test(a.content||'')) blocked.add(name);
  }
  const missing=images.filter(a=>!Object.hasOwn(a,'alt')).length;
  const empty=images.filter(a=>a.alt!==undefined && !a.alt.trim()).length;
  return {
    title,desc:content('description'),h1Count,subHeadings,wordCount,
    canonical:canonical(links,base||meta.finalUrl,meta.finalUrl),
    viewport:Boolean(content('viewport')),og:Boolean(content('og:title','property')&&content('og:description','property')),
    lang:/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i.test(lang.trim()),
    favicon:links.some(a=>a.href?.trim() && (rel(a,'icon')||rel(a,'apple-touch-icon'))),
    images:images.length,missing,empty,blocked:[...blocked],
    ld:{...schema(documents),count:documents.length,invalid:invalidLd},
    security:headers(meta.headers||{},meta.finalUrl.startsWith('https://'))
  };
}
module.exports={pageSignals};
