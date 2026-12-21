const weights = { website_seo:30, ai_discoverability:15, web_security:25, email_security:30 };
const VERSION='3.0';
const core={
  website_seo:['https','indexing','x_robots_tag'],
  ai_discoverability:['content_depth'],
  web_security:['hsts','sec_headers','csp'],
  email_security:['mx','spf','dmarc']
};
const optional = new Set(['bimi','llms','caa','tls_rpt','mta_sts','ai_crawlers']);
const outcomes = {
  https:['Restore reliable encrypted access to the site.','Check the final address and response on both desktop and mobile.'],
  title:['Give the page a distinctive title that describes its purpose.','Compare the published title with the page content.'],
  description:['Summarise the page for prospective visitors.','Review the description in the published page source.'],
  canonical:['Agree on the preferred address for this content.','Confirm that alternate URLs point to the intended live page.'],
  h1:['Give visitors a clear main heading.','Review the heading hierarchy on the published page.'],
  viewport:['Adapt the layout for small screens.','Test text, navigation and forms on phones.'],
  img_alt:['Describe meaningful images for people using assistive technology.','Review a sample with a screen reader, excluding decorative images.'],
  opengraph:['Set the title, description and image used for social previews.','Preview the shared page on the relevant platforms.'],
  jsonld:['Describe the business and its services consistently.','Validate the published data against visible page content.'],
  indexing:['Confirm which pages should appear in search.','Review the effective indexing settings after publication.'],
  x_robots_tag:['Align server indexing rules with the intended audience.','Check that the final response matches the publishing policy.'],
  html_lang:['Identify the main language of the page.','Confirm the declared language matches the text.'],
  favicon:['Provide a recognisable site icon.','Check the icon on desktop and mobile.'],
  speed:['Review delays in the initial response.','Compare several measurements under similar conditions.'],
  entity_sameas:['Connect the business identity to relevant public profiles and services.','Validate references against official business records.'],
  content_depth:['Make key information available in the initial page content.','Compare the initial text with the rendered page.'],
  robots:['Review which sections public crawlers may access.','Confirm the published policy reflects the intended audience.'],
  sitemap:['Provide a current inventory of public pages.','Check that listed addresses are accessible and current.'],
  ai_crawlers:['Decide which automated services should access the content.','Confirm that access rules reflect the owner’s preferences.'],
  llms:['Decide whether an optional content guide would help readers.','Review any published guide for accuracy.'],
  hsts:['Review encrypted transport coverage before expanding enforcement.','Check availability across affected sites and subdomains.'],
  sec_headers:['Review framing permissions and content handling.','Confirm intended embeds and downloads still work.'],
  csp:['Document the resources required by the site and plan a staged policy review.','Retest checkout, forms and third-party integrations.'],
  mx:['Confirm whether this domain should receive mail.','Test inbound delivery to the intended mailbox.'],
  spf:['Reconcile authorised senders with the services the business uses.','Review delivery from each approved sending service.'],
  dkim:['Confirm signing with the email provider.','Inspect a representative message from each sender.'],
  dmarc:['Align the domain’s email policy with legitimate senders.','Check invoices, notifications and campaigns before enforcement changes.'],
  mta_sts:['Assess transport policy with the receiving provider.','Review mail delivery across supported systems.'],
  tls_rpt:['Consider whether the team can monitor delivery reports.','Confirm reports reach the intended team.'],
  bimi:['Consider whether brand identification suits the business.','Check the result with participating mail providers.'],
  caa:['Review certificate issuance preferences with the domain owner.','Confirm normal certificate renewal remains available.']
};
const actionable = c => ['warn','fail'].includes(c.status) && !c.optional;
function asArray(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') {
    try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch (_) { return []; }
  }
  return [];
}
function asObject(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  if (typeof v === 'string') {
    try { const p = JSON.parse(v); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; } catch (_) { return {}; }
  }
  return {};
}
function present(c, legacy=false) {
  const {fix, effort, ...out}=c;
  const [scope,verification]=outcomes[c.id]||['Review the finding with the service owner.','Repeat the check after any change.'];
  if(!legacy){
    out.optional=optional.has(c.id);
    if(out.optional && out.status!=='unknown') out.status='info';
  }
  if(out.status==='unknown') {
    out.points=0;
    out.evidence=c.id==='dkim'?out.evidence:'A reliable result was unavailable during this assessment.';
    out.why='No conclusion can be drawn from this attempt.';
  }
  out.priority=out.status==='fail'?'High':out.status==='warn'?'Review':null;
  return {...out,scope,verification};
}
function assess(rows) {
  const checks=asArray(rows).map(c=>present(c));
  const categories={};
  for(const [name,weight] of Object.entries(weights)){
    const all=checks.filter(c=>c.category===name);
    const eligible=all.filter(c=>!c.optional && ['pass','warn','fail'].includes(c.status));
    const max=eligible.reduce((sum,c)=>sum+c.maxPoints,0);
    const earned=eligible.reduce((sum,c)=>sum+c.points,0);
    const missing=core[name].filter(id=>!all.some(c=>c.id===id &&
      (['pass','warn','fail'].includes(c.status) || (id==='mx' && c.status==='info'))));
    categories[name]={weight,missing,score:!missing.length && max?Math.round(100*earned/max):null, counted:eligible.length,
      total:all.length,passed:eligible.filter(c=>c.status==='pass').length};
  }
  const groups=Object.values(categories);
  const overall=groups.some(g=>g.score===null)?null:Math.round(groups.reduce((n,g)=>n+g.weight*g.score,0)/100);
  const count=status=>checks.filter(c=>c.status===status).length;
  const summary={version:VERSION,overall,categories,checksCount:checks.length,passCount:count('pass'),
    failCount:count('fail'),warnCount:count('warn'),unknownCount:count('unknown'),infoCount:count('info')};
  const readinessLabel=overall===null?'Incomplete':summary.failCount?'Priority review':overall>=80?'Strong foundation':'Needs attention';
  const topFindings=checks.filter(actionable).sort((a,b)=>Number(b.status==='fail')-Number(a.status==='fail')||b.maxPoints-a.maxPoints).slice(0,3);
  return {checks,summary,topFindings,readinessLabel,seoScore:categories.website_seo.score,emailScore:categories.email_security.score};
}
function comparison(before,after) {
  if(!before) return null;
  const a=asObject(before.summary_json),b=asObject(after.summary_json);
  if(!a.version || a.version!==b.version) return null;
  const beforeChecks=asArray(before.checks_json);
  const afterChecks=asArray(after.checks_json);
  const prior=new Map(beforeChecks.map(c=>[c.id,c]));
  const resolved=[],regressed=[],changed=[],configuration=[];
  const stable=new Set(['canonical','indexing','x_robots_tag','mx','spf','dmarc','dkim','hsts','sec_headers','csp']);
  for(const c of afterChecks){
    const old=prior.get(c.id);
    if(!old || [old,c].some(x=>!['pass','warn','fail'].includes(x.status)))continue;
    if(actionable(old)&&c.status==='pass')resolved.push(c.label);
    else if(old.status==='pass'&&actionable(c))regressed.push(c.label);
    else if(old.status!==c.status)changed.push(c.label);
    else if(stable.has(c.id) && old.evidence && c.evidence && old.evidence!==c.evidence)configuration.push(c.label);
  }
  const comparable=[a.overall,b.overall].every(Number.isFinite)
    && [beforeChecks,afterChecks].map(list=>list.filter(c=>!c.optional&&['pass','warn','fail'].includes(c.status)).map(c=>c.id).sort().join(',')).every((v,i,arr)=>v===arr[0]);
  return {date:before.created_at,resolved,regressed,changed,configuration,previous:comparable?a.overall:null};
}
module.exports={VERSION,assess,present,actionable,comparison,outcomes,asArray,asObject};
