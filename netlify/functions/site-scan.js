const { assess } = require('./_assessment');
const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { getDb } = require('./_db');
const { createLogger } = require('./_logger');

const HEADERS = {
  'Access-Control-Allow-Origin': process.env.URL || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

const {safeFetchText, bounded, certificateProblem, connectionProblem} = require('./_scan-network');
const DNS_TIMEOUT_MS = 3500;

function json(statusCode, body) {
  return { statusCode, headers: HEADERS, body: JSON.stringify(body) };
}

function rateIdentity(headers) {
  // Netlify's connection header only. Never accept a caller's forwarding chain.
  const ip = headers?.['x-nf-client-connection-ip'];
  if (typeof ip !== 'string' || ip.includes('%') || !net.isIP(ip)) return null;
  if (net.isIPv4(ip)) return ip;
  const canonical = new URL('http://['+ip+']/').hostname.slice(1,-1);
  if (canonical.startsWith('::ffff:')) {
    const n = parseInt(canonical.split(':').slice(-2).map(x=>x.padStart(4,'0')).join(''),16);
    return [n>>>24,n>>>16&255,n>>>8&255,n&255].join('.');
  }
  // One connection usually holds a whole /64, so the allowance belongs to the block.
  const [head, tail] = canonical.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(8-left.length-right.length).fill('0'), ...right];
  return groups.slice(0,4).join(':') + '::/64';
}

function normalizeDomain(raw) {
  let d = String(raw || '').trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').split('/')[0].split('?')[0].split('#')[0].split(':')[0];
  d = d.replace(/\.$/, '');
  if (!d || d.length > 253) return null;
  if (net.isIP(d)) return null;
  if (d === 'localhost' || d.endsWith('.localhost') || d.endsWith('.local') || d.endsWith('.internal')) return null;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d)) return null;
  return d;
}

async function dnsWithTimeout(fn) {
  try {
    return await bounded(fn(), DNS_TIMEOUT_MS);
  } catch (error) {
    return ['ENODATA','ENOTFOUND'].includes(error.code) ? [] : null;
  }
}

async function checkRateLimit(sql, key, limit, windowMinutes) {
  const keyHash = crypto.createHash('sha256').update(key).digest('hex');
  const rows = await sql`
    INSERT INTO grow_rate_limits (key_hash, window_start, hit_count)
    VALUES (${keyHash}, NOW(), 1)
    ON CONFLICT (key_hash) DO UPDATE
    SET hit_count = CASE
          WHEN grow_rate_limits.window_start < NOW() - (${windowMinutes} * INTERVAL '1 minute') THEN 1
          ELSE grow_rate_limits.hit_count + 1
        END,
        window_start = CASE
          WHEN grow_rate_limits.window_start < NOW() - (${windowMinutes} * INTERVAL '1 minute') THEN NOW()
          ELSE grow_rate_limits.window_start
        END
    RETURNING hit_count
  `;
  const count = rows[0]?.hit_count;
  if (!Number.isSafeInteger(count) || count < 1) throw Error('Invalid limit response');
  return count <= limit;
}

function analyzeHtml(html, meta) {
  const checks = [];
  const add = (id, label, status, points, maxPoints, evidence, why) => {
    checks.push({ id, category: 'website_seo', label, status, points, maxPoints, evidence, why });
  };

  const address=new URL(meta.finalUrl);
  const isHttps = meta.finalUrl.startsWith('https://') && meta.status >= 200 && meta.status < 400;
  add('https', 'HTTPS & Live Status', isHttps ? 'pass' : 'fail', isHttps ? 15 : 0, 15,
    `HTTP ${meta.status} at ${(address.origin+address.pathname).slice(0,220)} (${meta.redirects} redirect${meta.redirects === 1 ? '' : 's'})`,
    'Browsers warn visitors off non-HTTPS sites and search engines expect a clean 200 response.');

  const page = require('./_scan-page').pageSignals(html,meta);
  const {title,desc,h1Count,subHeadings,wordCount,ld,security}=page;
  const titleOk = title.length >= 15 && title.length <= 65;
  add('title', 'Page Title Tag', title ? (titleOk ? 'pass' : 'warn') : 'fail', title ? (titleOk ? 10 : 6) : 0, 10,
    title ? `${title.length} chars: "${title.slice(0, 70)}"` : 'Missing <title>',
    'The title tag is the primary headline shown in Google search results.');


  const descOk = desc.length >= 80 && desc.length <= 165;
  add('description', 'Meta Description', desc ? (descOk ? 'pass' : 'warn') : 'fail', desc ? (descOk ? 10 : 5) : 0, 10,
    desc ? `${desc.length} chars` : 'Missing meta description',
    'A clear summary helps people decide whether a page meets their needs.');

  const [canonStatus,canonPoints,destination]=page.canonical;
  add('canonical','Canonical URL',canonStatus,canonPoints,8,destination,
    'The preferred address helps search engines consolidate duplicate content.');
  add('h1', 'Single H1 Heading', h1Count === 1 ? 'pass' : (h1Count > 1 ? 'warn' : 'fail'), h1Count === 1 ? 8 : (h1Count > 1 ? 4 : 0), 8,
    `Found ${h1Count} <h1> element(s)`,
    'A single clear H1 tells search engines and visitors what the page is about.');

  const hasViewport=page.viewport;
  add('viewport', 'Mobile Viewport', hasViewport ? 'pass' : 'fail', hasViewport ? 8 : 0, 8,
    hasViewport ? 'Mobile viewport meta tag present' : 'Missing viewport meta tag',
    'A viewport directive helps browsers size content on small screens.');

  const {images,missing,empty}=page;
  const allMissing=images>0 && missing===images;
  add('img_alt','Image Alt Coverage',allMissing?'fail':missing?'warn':'pass',allMissing?0:missing?3:6,6,
    images ? images+' images · '+missing+' missing alt · '+empty+' explicitly empty · '+(images-missing-empty)+' with text.' : 'No images found in the initial HTML.',
    'An empty alt can be appropriate for decoration. Confirm that meaningful images have useful descriptions.');
  const hasOg=page.og;
  add('opengraph', 'Open Graph Metadata', hasOg ? 'pass' : 'warn', hasOg ? 5 : 0, 5,
    hasOg ? 'og:title and og:description present' : 'Missing Open Graph tags',
    'Open Graph controls how your site previews on WhatsApp, LinkedIn, and X.');

  const business=ld.organisation && !ld.invalid;
  add('jsonld','Structured Data (JSON-LD)',business?'pass':ld.typed?'warn':'fail',business?12:ld.typed?7:0,12,
    ld.count+' readable blocks · '+ld.invalid+' malformed · '+(ld.organisation?'Business type detected':ld.typed?'No recognised business type':'No declared entity type'),
    'Declared entity types help identify the business. Check properties against visible content.');
  const hasSameAs=ld.sameAs, hasRichEntity=ld.rich;
  const noindex=page.blocked.length>0;
  add('indexing','Indexing Directives',noindex?'fail':'pass',noindex?0:6,6,
    noindex?'Indexing restricted by meta directives for '+page.blocked.join(', '):'No blocking robots, Googlebot or Bingbot meta directive detected.',
    'A restriction can keep this page out of the affected search results.');

  const xRobots = String(meta.headers?.['x-robots-tag'] || '').trim();
  const xRobotsBlocked = xRobots.split(',').some(value=>{
    const directive=value.trim().replace(/^(?:googlebot(?:-news)?|bingbot|[a-z0-9_-]*bot|\*)\s*:\s*/i,'');
    return /^(?:noindex|none)(?:\s|$)/i.test(directive);
  });
  add('x_robots_tag', 'X-Robots-Tag Header', xRobotsBlocked ? 'fail' : 'pass', xRobotsBlocked ? 0 : 4, 4,
    xRobots ? `X-Robots-Tag: ${xRobots.slice(0, 80)}` : 'No blocking X-Robots-Tag HTTP header',
    'Check both the response headers and the page for restrictions on indexing.');

  const hasLang=page.lang;
  add('html_lang', 'HTML Language Attribute', hasLang ? 'pass' : 'warn', hasLang ? 3 : 0, 3,
    hasLang ? 'Language attribute detected on the document' : 'Missing or unrecognised document language',
    'Search engines and screen readers use the lang attribute to identify page language and region.');

  const hasFavicon=page.favicon;
  add('favicon', 'SERP Favicon', hasFavicon ? 'pass' : 'warn', hasFavicon ? 3 : 0, 3,
    hasFavicon ? 'Favicon / touch-icon link tag present' : 'No favicon <link rel="icon"> found in HTML',
    'A declared icon can help people recognise a site in search results.');

  const fastTtfb = meta.elapsedMs <= 1500;
  add('speed', 'Initial Response Time', fastTtfb ? 'pass' : 'warn', fastTtfb ? 5 : 2, 5,
    `Fetched in ${meta.elapsedMs} ms`,
    'Slow initial server responses hurt Core Web Vitals and crawl efficiency.');

  // AI Discoverability checks derived from homepage HTML
  checks.push({
    id: 'entity_sameas', category: 'ai_discoverability', label: 'Entity & Rich Schema (sameAs / FAQ)',
    status: (hasSameAs && hasRichEntity) ? 'pass' : (hasSameAs || hasRichEntity) ? 'warn' : 'fail',
    points: (hasSameAs && hasRichEntity) ? 5 : (hasSameAs || hasRichEntity) ? 3 : 0, maxPoints: 5,
    evidence: 'Linked profile · '+(hasSameAs?'detected':'not detected')+'. Content or service type · '+(hasRichEntity?'detected':'not detected')+'.',
    why: 'Linked profiles and typed descriptions give readers and crawlers context. Actual AI citations are not measured.',
  });


  const depthStatus = wordCount >= 180 && subHeadings >= 2 ? 'pass' : wordCount >= 60 ? 'warn' : 'fail';
  checks.push({
    id: 'content_depth', category: 'ai_discoverability', label: 'Server-Rendered Content Depth',
    status: depthStatus,
    points: depthStatus === 'pass' ? 5 : depthStatus === 'warn' ? 3 : 0, maxPoints: 5,
    evidence: `${wordCount} sampled words, ${subHeadings} H2/H3 heading(s) in initial HTML`,
    why: 'Pages that need JavaScript to display their main content can be harder for text-only crawlers to read.',
  });

  // Web Security Header checks derived from HTTP response headers
  const hasHsts=security.hsts;
  checks.push({
    id: 'hsts', category: 'web_security', label: 'HSTS (Strict-Transport-Security)',
    status: hasHsts ? 'pass' : 'warn', points: hasHsts ? 5 : 0, maxPoints: 5,
    evidence:security.transportText,
    why: 'HSTS instructs browsers to always connect over HTTPS, preventing protocol downgrade attacks.',
  });

  const {framing:hasXfo,nosniff:hasNosniff}=security;
  const secHdrStatus = (hasXfo && hasNosniff) ? 'pass' : (hasXfo || hasNosniff) ? 'warn' : 'fail';
  checks.push({
    id: 'sec_headers', category: 'web_security', label: 'Clickjacking & MIME Headers',
    status: secHdrStatus, points: secHdrStatus === 'pass' ? 5 : secHdrStatus === 'warn' ? 3 : 0, maxPoints: 5,
    evidence: 'Framing restriction · '+(hasXfo?'detected':'unconfirmed')+'. MIME protection · '+(hasNosniff?'detected':'unconfirmed')+'.',
    why: 'X-Frame-Options and X-Content-Type-Options: nosniff prevent clickjacking overlays and MIME-sniffing exploits.',
  });

  checks.push({
    id: 'csp', category: 'web_security', label: 'Content Security Policy (CSP)',
    status: security.constrained?'pass':'warn', points:security.constrained?4:0, maxPoints:4,
    evidence:security.cspText,
    why: 'CSP restricts where scripts and frames can load from, reducing cross-site scripting (XSS) impact.',
  });

  return checks;
}

const emailPolicy = require('../../assets/email-policy');

// Check published public key structure only. No claim that a live message was signed.
function selectorState(records) {
  if (!records) return 'unavailable';
  const candidates=records.map(parts=>parts.join('')).filter(t=>/(?:^|;)\s*p\s*=/i.test(t));
  if (!candidates.length) return 'absent';
  if (candidates.length!==1) return 'invalid';
  const tags=new Map();
  for (const tag of candidates[0].split(';').filter(s=>s.trim())) {
    const field=tag.trim().match(/^([a-z]+)\s*=\s*(.*)$/i);
    if (!field || tags.has(field[1])) return 'invalid';
    tags.set(field[1],field[2]);
  }
  if (tags.has('v') && tags.get('v')!=='DKIM1') return 'invalid';
  const value=tags.get('p')?.replace(/\s/g,'');
  if (value==='') return 'revoked';
  if (!value || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return 'invalid';
  const der=Buffer.from(value,'base64');
  if (der.toString('base64').replace(/=+$/,'')!==value.replace(/=+$/,'')) return 'invalid';
  if (tags.get('k')==='ed25519') return der.length===32 ? 'published' : 'invalid';
  if ((tags.get('k')||'rsa')!=='rsa') return 'invalid';
  try {
    const key=crypto.createPublicKey({key:der,format:'der',type:'spki'});
    // Keys under 1024 bits must not be treated as valid (RFC 8301).
    return key.asymmetricKeyType==='rsa' && key.asymmetricKeyDetails.modulusLength>=1024 ? 'published' : 'invalid';
  } catch { return 'invalid'; }
}

async function analyzeEmailDns(domain) {
  const checks = [];
  const add = (id, label, status, points, maxPoints, evidence, why) => {
    checks.push({ id, category: 'email_security', label, status, points, maxPoints, evidence, why });
  };

  const [mx, txt, dmarcTxt, mtaStsTxt, tlsRptTxt, caaRecs, bimiTxt] = await Promise.all([
    dnsWithTimeout(() => dns.resolveMx(domain)),
    dnsWithTimeout(() => dns.resolveTxt(domain)),
    dnsWithTimeout(() => dns.resolveTxt(`_dmarc.${domain}`)),
    dnsWithTimeout(() => dns.resolveTxt(`_mta-sts.${domain}`)),
    dnsWithTimeout(() => dns.resolveTxt(`_smtp._tls.${domain}`)),
    dnsWithTimeout(() => dns.resolveCaa(domain)),
    dnsWithTimeout(() => dns.resolveTxt(`default._bimi.${domain}`)),
  ]);

  const routes=mx||[];
  const empty=routes.filter(r=>r.exchange==='' || r.exchange==='.');
  const nullMx=routes.length===1 && empty.length===1 && empty[0].priority===0;
  if (nullMx) add('mx','MX Mail Routing','info',0,15,
    'Incoming email is intentionally disabled (Null MX). Confirm this is intended.',
    'This declaration concerns incoming mail. Outgoing mail needs separate assessment.');
  else if (empty.length) add('mx','MX Mail Routing','fail',0,15,
    'An empty destination conflicts with the published mail routing configuration.',
    'Null MX must stand alone with priority zero.');
  else add('mx','MX Mail Routing',routes.length?'pass':'warn',routes.length?15:5,15,
    routes.length?routes.slice(0,3).map(r=>r.exchange+' (prio '+r.priority+')').join(', '):'No explicit MX route found.',
    'MX records identify incoming mail destinations. Delivery was not tested.');

  const policies=[
    ['spf','SPF Record',txt,25,15,'SPF describes which systems can send on behalf of the domain.'],
    ['dmarc','DMARC Policy',dmarcTxt,30,16,'DMARC informs receivers how to handle messages that fail alignment.']
  ];
  for (const [id,label,records,max,partial,why] of policies) {
    const verdict=emailPolicy[id]((records||[]).map(parts=>parts.join('')));
    add(id,label,verdict.status,verdict.status==='pass'?max:verdict.status==='warn'?partial:0,max,verdict.evidence,why);
  }

  const selectors=['google','selector1','selector2','default','k1','s1'];
  const states=await Promise.all(selectors.map(async sel=>
    selectorState(await dnsWithTimeout(()=>dns.resolveTxt(sel+'._domainkey.'+domain)))));
  const evidence=[];
  for (const [state,label] of [['published','Published key'],['revoked','Revoked key (empty p)'],['invalid','Unusable or ambiguous record']]) {
    const names=selectors.filter((_,i)=>states[i]===state);
    if (names.length) evidence.push(label+' · '+names.join(', '));
  }
  const published=states.includes('published');
  add('dkim','DKIM Selector Check',published?'pass':evidence.length?'info':'unknown',published?15:0,15,
    evidence.join('. ')||'Signing could not be confirmed from the sampled selectors.',
    'Other selectors may be active. Only a signed message can confirm signing for a particular sender.');

  const mtaSts = (mtaStsTxt || []).map((c) => c.join('')).find((t) => /v=STSv1/i.test(t));
  add('mta_sts', 'MTA-STS Transport Policy', mtaSts ? 'pass' : 'warn', mtaSts ? 8 : 0, 8,
    mtaSts || `No _mta-sts.${domain} record`,
    'MTA-STS enforces encrypted TLS connections for incoming mail.');

  const tlsRpt = (tlsRptTxt || []).map((c) => c.join('')).find((t) => /v=TLSRPTv1/i.test(t));
  add('tls_rpt', 'TLS-RPT Reporting', tlsRpt ? 'pass' : 'warn', tlsRpt ? 7 : 0, 7,
    tlsRpt || `No _smtp._tls.${domain} record`,
    'TLS-RPT alerts you when mail delivery TLS negotiations fail.');

  const hasCaa = Array.isArray(caaRecs) && caaRecs.length > 0;
  add('caa', 'CAA Certificate Authority Record', hasCaa ? 'pass' : 'warn', hasCaa ? 5 : 0, 5,
    hasCaa ? `${caaRecs.length} CAA record(s) configured` : 'No DNS CAA record found',
    'CAA records restrict which Certificate Authorities are allowed to issue SSL certificates for your domain.');

  const bimi = (bimiTxt || []).map((c) => c.join('')).find((t) => /v=BIMI1/i.test(t));
  add('bimi', 'BIMI Brand Logo Record (Optional)', bimi ? 'pass' : 'info', bimi ? 3 : 0, 3,
    bimi || `No default._bimi.${domain} record (optional)`,
    'BIMI displays your verified brand logo next to emails in supported inboxes once DMARC is at quarantine or reject.');

  const results={mx,spf:txt,dmarc:dmarcTxt,mta_sts:mtaStsTxt,tls_rpt:tlsRptTxt,caa:caaRecs,bimi:bimiTxt};
  for(const c of checks) if(results[c.id]===null)c.status='unknown';
  return checks;
}

exports.handler = event => scan(event, rateIdentity(event.headers));
// A separate in-process entry, never selected by an HTTP header or request body.
exports.monitorScan = event => scan(event, 'scheduled-monitor');

async function scan(event, ip) {
  if (event.httpMethod === 'OPTIONS') return json(200, '');
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const log = createLogger('site-scan', {httpMethod:event.httpMethod, headers:{'x-nf-request-id':event.headers?.['x-nf-request-id']}});
  const unavailable = () => ({...json(503, {error:'Assessment temporarily unavailable. Please try again shortly.'}),
    headers:{...HEADERS,'Retry-After':'60','Cache-Control':'no-store'}});
  if (typeof event.body !== 'string' || Buffer.byteLength(event.body)>8192) return json(400,{error:'Invalid scan request.'});

  try {
    let body;
    try { body = JSON.parse(event.body); } catch { return json(400,{error:'Invalid scan request.'}); }
    if (typeof body?.domain !== 'string') return json(400,{error:'Please enter a valid domain.'});
    const domain = normalizeDomain(body.domain);
    if (!domain) {
      return json(400, { error: 'Please enter a valid public domain (e.g. example.com).' });
    }

    const email = body.email ? String(body.email).trim().toLowerCase() : null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json(400, { error: 'Please enter a valid email address or leave it blank.' });
    }
    const businessType = body.businessType ? String(body.businessType).trim().slice(0, 60) : null;
    const location = body.location ? String(body.location).trim().slice(0, 80) : null;

    if (!ip) return unavailable();
    const ipHash = crypto.createHash('sha256').update(ip).digest('hex');
    let sql;
    try {
      sql = getDb('DATABASE_URL');
      if (!await bounded(checkRateLimit(sql, 'ip:'+ip, 15, 60), 2000))
        return json(429,{error:'Rate limit reached. Please try again in a little while.'});
      if (!await bounded(checkRateLimit(sql, 'dom:'+domain, 5, 10), 2000))
        return json(429,{error:'This domain was scanned recently. Please wait a few minutes.'});
    } catch {
      log.warn('Scan paused because rate limiting is unavailable');
      return unavailable();
    }

    let siteRes, certificateError = null;
    try {
      siteRes = await safeFetchText(`https://${domain}/`);
    } catch (err) {
      if (certificateProblem(err)) {
        // Verification stays on. The failure itself is the finding.
        certificateError = err.code;
        siteRes = {status:0, finalUrl:`https://${domain}/`, redirects:0, elapsedMs:0, headers:{}, text:''};
      } else if (connectionProblem(err)) {
        siteRes = await safeFetchText(`http://${domain}/`);
      } else throw err;
    }

    const origin=new URL(siteRes.finalUrl).origin;
    const fileChecks=Promise.all([
      safeFetchText(origin+'/robots.txt',512*1024).catch(()=>null),
      safeFetchText(origin+'/sitemap.xml',65536,{truncate:true}).catch(()=>null),
      safeFetchText(origin+'/llms.txt',32768,{truncate:true}).catch(()=>null)
    ]).then(files=>require('./_scan-files').inspectFiles(origin,...files));
    const [files,emailChecks]=await Promise.all([fileChecks,analyzeEmailDns(domain)]);

    const contentType=siteRes.headers?.['content-type']?.split(';')[0].trim().toLowerCase();
    const readable=siteRes.status===200 && siteRes.text.trim() &&
      (!contentType || ['text/html','application/xhtml+xml'].includes(contentType));
    const webChecks=analyzeHtml(readable?siteRes.text:'',siteRes);
    for(const c of webChecks) {
      if(certificateError && c.id==='https') {
        c.evidence=`The security certificate could not be verified (${certificateError}).`;
        c.why='Browsers warn or block visitors when a site or its redirect presents a certificate that cannot be verified.';
      } else if(!readable) c.status='unknown';
    }
    let {checks:allChecks,summary,seoScore,emailScore,readinessLabel,topFindings}=assess([...webChecks,...files,...emailChecks]);
    if(certificateError) {
      // The page was never read, so one failed check must not become a website score.
      for(const name of ['website_seo','ai_discoverability','web_security']) summary.categories[name].score=null;
      summary.overall=null;
      seoScore=null;
      readinessLabel='Incomplete';
      // Visitors are stopped by this first, whatever its point weight.
      topFindings=[allChecks.find(c=>c.id==='https'),...topFindings.filter(c=>c.id!=='https')].slice(0,3);
    }
    const scanId='scan_'+crypto.randomUUID().replace(/-/g,'');
    const scannedAt = new Date().toISOString();
    const toolEntries=['seo-checker','ai-visibility','email-security','website-health'];
    const guideEntries=['seo-ai-visibility-checker','dmarc-spf-dkim-checker'];
    summary.entry=toolEntries.includes(body.entry)?'/tools/'+body.entry:
      guideEntries.includes(body.entry)?'/grow/'+body.entry:
      body.entry==='home'?'Homepage domain form':'Domain scanner';
    summary.reference='SD-'+crypto.randomBytes(10).toString('hex').toUpperCase();
    let saved=false;
    if (sql) {
      try {
        await bounded(sql`
          INSERT INTO grow_scans (id, domain, business_email, business_type, location, seo_score, email_score, readiness_label, findings_json, checks_json, summary_json, ip_hash)
          VALUES (${scanId}, ${domain}, ${email}, ${businessType}, ${location}, ${seoScore}, ${emailScore}, ${readinessLabel}, ${sql.json(topFindings)}, ${sql.json(allChecks)}, ${sql.json(summary)}, ${ipHash})
        `, 2000);
        saved=true;
      } catch {
        log.warn('Failed to persist grow_scan');
      }
    }

    log.info('Scan completed', { domain, seoScore, emailScore, readinessLabel });

    return json(200, {
      success: true,
      scanId,
      domain,
      seoScore,
      emailScore,
      readinessLabel,
      topFindings,
      saved, summary, ...summary,
      scannedAt,
    });
  } catch (err) {
    // Server log only. The caller never receives the reason.
    log.warn('Public assessment unavailable', {reason:String(err?.code || err?.message || 'unknown').slice(0,200)});
    return json(400, {
      error: 'Unable to assess this domain. Check the address or try again later.',
      requestId: log.requestId,
    });
  }
};
