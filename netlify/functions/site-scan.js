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

  const isHttps = meta.finalUrl.startsWith('https://') && meta.status >= 200 && meta.status < 400;
  add('https', 'HTTPS & Live Status', isHttps ? 'pass' : 'fail', isHttps ? 15 : 0, 15,
    `HTTP ${meta.status} at ${meta.finalUrl} (${meta.redirects} redirect${meta.redirects === 1 ? '' : 's'})`,
    'Browsers warn visitors off non-HTTPS sites and search engines expect a clean 200 response.');

  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/\s+/g, ' ').trim() || '';
  const titleOk = title.length >= 15 && title.length <= 65;
  add('title', 'Page Title Tag', title ? (titleOk ? 'pass' : 'warn') : 'fail', title ? (titleOk ? 10 : 6) : 0, 10,
    title ? `${title.length} chars: "${title.slice(0, 70)}"` : 'Missing <title>',
    'The title tag is the primary headline shown in Google search results.');

  const desc = (html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i)
    || html.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i) || [])[1]?.trim() || '';
  const descOk = desc.length >= 80 && desc.length <= 165;
  add('description', 'Meta Description', desc ? (descOk ? 'pass' : 'warn') : 'fail', desc ? (descOk ? 10 : 5) : 0, 10,
    desc ? `${desc.length} chars` : 'Missing meta description',
    'A clear summary helps people decide whether a page meets their needs.');

  const hasCanon = /<link[^>]*rel=["']canonical["'][^>]*>/i.test(html);
  add('canonical', 'Canonical URL', hasCanon ? 'pass' : 'warn', hasCanon ? 8 : 0, 8,
    hasCanon ? 'rel="canonical" tag present' : 'No canonical link tag found',
    'Canonical tags prevent duplicate URLs from splitting search authority.');

  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  add('h1', 'Single H1 Heading', h1Count === 1 ? 'pass' : (h1Count > 1 ? 'warn' : 'fail'), h1Count === 1 ? 8 : (h1Count > 1 ? 4 : 0), 8,
    `Found ${h1Count} <h1> element(s)`,
    'A single clear H1 tells search engines and visitors what the page is about.');

  const hasViewport = /<meta[^>]*name=["']viewport["']/i.test(html);
  add('viewport', 'Mobile Viewport', hasViewport ? 'pass' : 'fail', hasViewport ? 8 : 0, 8,
    hasViewport ? 'Mobile viewport meta tag present' : 'Missing viewport meta tag',
    'Mobile-first indexing requires responsive viewport configuration.');

  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const imgsWithAlt = imgs.filter((tag) => /\balt\s*=\s*["'][^"']+["']/i.test(tag)).length;
  const altRatio = imgs.length ? Math.round((imgsWithAlt / imgs.length) * 100) : 100;
  add('img_alt', 'Image Alt Coverage', altRatio >= 85 ? 'pass' : (altRatio >= 50 ? 'warn' : 'fail'), altRatio >= 85 ? 6 : (altRatio >= 50 ? 3 : 0), 6,
    imgs.length ? `${imgsWithAlt}/${imgs.length} images have alt text (${altRatio}%)` : 'No <img> tags on homepage',
    'Alt attributes support accessibility and image search indexing.');

  const hasOg = /<meta[^>]*property=["']og:title["']/i.test(html) && /<meta[^>]*property=["']og:description["']/i.test(html);
  add('opengraph', 'Open Graph Metadata', hasOg ? 'pass' : 'warn', hasOg ? 5 : 0, 5,
    hasOg ? 'og:title and og:description present' : 'Missing Open Graph tags',
    'Open Graph controls how your site previews on WhatsApp, LinkedIn, and X.');

  const ldBlocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let validLd = 0;
  let hasOrgSchema = false;
  let hasSameAs = false;
  let hasRichEntity = false;
  for (const b of ldBlocks) {
    try {
      const parsed = JSON.parse(b[1]);
      validLd++;
      const str = JSON.stringify(parsed);
      if (/"Organization"|"LocalBusiness"|"ProfessionalService"/i.test(str)) hasOrgSchema = true;
      if (/"sameAs"\s*:/i.test(str)) hasSameAs = true;
      if (/"FAQPage"|"Service"|"Product"|"Article"|"HowTo"/i.test(str)) hasRichEntity = true;
    } catch {}
  }
  add('jsonld', 'Structured Data (JSON-LD)', validLd > 0 ? (hasOrgSchema ? 'pass' : 'warn') : 'fail', validLd > 0 ? (hasOrgSchema ? 12 : 7) : 0, 12,
    validLd > 0 ? `${validLd} valid JSON-LD block(s), Org/Business=${hasOrgSchema}` : 'No JSON-LD structured data found',
    'Structured data helps search engines and AI assistants verify your business identity and services.');

  const noindex = /<meta[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html);
  add('indexing', 'Indexing Directives', noindex ? 'fail' : 'pass', noindex ? 0 : 6, 6,
    noindex ? 'Found noindex directive on homepage' : 'No noindex directive blocking search',
    'A stray noindex tag keeps your homepage out of Google completely.');

  const xRobots = String(meta.headers?.['x-robots-tag'] || '').trim();
  const xRobotsBlocked = /\b(noindex|none)\b/i.test(xRobots);
  add('x_robots_tag', 'X-Robots-Tag Header', xRobotsBlocked ? 'fail' : 'pass', xRobotsBlocked ? 0 : 4, 4,
    xRobots ? `X-Robots-Tag: ${xRobots.slice(0, 80)}` : 'No blocking X-Robots-Tag HTTP header',
    'Server-level X-Robots-Tag headers override HTML meta tags and can silently deindex pages.');

  const hasLang = /<html[^>]*\blang\s*=\s*["'][a-z]{2,}(?:-[a-z0-9]+)?["']/i.test(html);
  add('html_lang', 'HTML Language Attribute', hasLang ? 'pass' : 'warn', hasLang ? 3 : 0, 3,
    hasLang ? 'Valid <html lang="..."> attribute present' : 'Missing lang attribute on <html>',
    'Search engines and screen readers use the lang attribute to identify page language and region.');

  const hasFavicon = /<link[^>]*rel=["'][^"']*(?:icon|apple-touch-icon)[^"']*["']/i.test(html);
  add('favicon', 'SERP Favicon', hasFavicon ? 'pass' : 'warn', hasFavicon ? 3 : 0, 3,
    hasFavicon ? 'Favicon / touch-icon link tag present' : 'No favicon <link rel="icon"> found in HTML',
    'Google Search displays your favicon next to search results, improving brand recognition and CTR.');

  const fastTtfb = meta.elapsedMs <= 1500;
  add('speed', 'Initial Response Time', fastTtfb ? 'pass' : 'warn', fastTtfb ? 5 : 2, 5,
    `Fetched in ${meta.elapsedMs} ms`,
    'Slow initial server responses hurt Core Web Vitals and crawl efficiency.');

  // AI Discoverability checks derived from homepage HTML
  checks.push({
    id: 'entity_sameas', category: 'ai_discoverability', label: 'Entity & Rich Schema (sameAs / FAQ)',
    status: (hasSameAs && hasRichEntity) ? 'pass' : (hasSameAs || hasRichEntity) ? 'warn' : 'fail',
    points: (hasSameAs && hasRichEntity) ? 5 : (hasSameAs || hasRichEntity) ? 3 : 0, maxPoints: 5,
    evidence: `sameAs=${hasSameAs}, FAQ/Service/Product schema=${hasRichEntity}`,
    why: 'AI answer engines rely on sameAs links and FAQ/Service schema to disambiguate your brand and cite services accurately.',
  });

  const visibleText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const wordCount = visibleText ? visibleText.split(' ').filter((w) => w.length > 1).length : 0;
  const subHeadings = (html.match(/<h[23][\s>]/gi) || []).length;
  const depthStatus = wordCount >= 180 && subHeadings >= 2 ? 'pass' : wordCount >= 60 ? 'warn' : 'fail';
  checks.push({
    id: 'content_depth', category: 'ai_discoverability', label: 'Server-Rendered Content Depth',
    status: depthStatus,
    points: depthStatus === 'pass' ? 5 : depthStatus === 'warn' ? 3 : 0, maxPoints: 5,
    evidence: `${wordCount} visible words, ${subHeadings} H2/H3 heading(s) in initial HTML`,
    why: 'Many AI crawlers do not execute heavy client-side JavaScript; thin HTML shells leave assistants with nothing to cite.',
  });

  // Web Security Header checks derived from HTTP response headers
  const h = meta.headers || {};
  const hasHsts = Boolean(h['strict-transport-security']);
  checks.push({
    id: 'hsts', category: 'web_security', label: 'HSTS (Strict-Transport-Security)',
    status: hasHsts ? 'pass' : 'warn', points: hasHsts ? 5 : 0, maxPoints: 5,
    evidence: hasHsts ? h['strict-transport-security'].slice(0, 80) : 'Missing Strict-Transport-Security header',
    why: 'HSTS instructs browsers to always connect over HTTPS, preventing protocol downgrade attacks.',
  });

  const hasXfo = Boolean(h['x-frame-options']) || /frame-ancestors\b/i.test(h['content-security-policy'] || '');
  const hasNosniff = /nosniff/i.test(h['x-content-type-options'] || '');
  const secHdrStatus = (hasXfo && hasNosniff) ? 'pass' : (hasXfo || hasNosniff) ? 'warn' : 'fail';
  checks.push({
    id: 'sec_headers', category: 'web_security', label: 'Clickjacking & MIME Headers',
    status: secHdrStatus, points: secHdrStatus === 'pass' ? 5 : secHdrStatus === 'warn' ? 3 : 0, maxPoints: 5,
    evidence: `X-Frame-Options/frame-ancestors=${hasXfo}, nosniff=${hasNosniff}`,
    why: 'X-Frame-Options and X-Content-Type-Options: nosniff prevent clickjacking overlays and MIME-sniffing exploits.',
  });

  const hasCsp = Boolean(h['content-security-policy']);
  checks.push({
    id: 'csp', category: 'web_security', label: 'Content Security Policy (CSP)',
    status: hasCsp ? 'pass' : 'warn', points: hasCsp ? 4 : 0, maxPoints: 4,
    evidence: hasCsp ? 'Content-Security-Policy header present' : 'No Content-Security-Policy header detected',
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

    const [robotsRes, sitemapRes, llmsRes, emailChecks] = await Promise.all([
      safeFetchText(`https://${domain}/robots.txt`, 512 * 1024).catch(() => null),
      safeFetchText(`https://${domain}/sitemap.xml`, 64 * 1024, {truncate:true}).catch(() => null),
      safeFetchText(`https://${domain}/llms.txt`, 32 * 1024, {truncate:true}).catch(() => null),
      analyzeEmailDns(domain),
    ]);

    const webChecks = analyzeHtml(siteRes.text, siteRes);

    const hasRobots = Boolean(robotsRes && robotsRes.status === 200);
    webChecks.push({
      id: 'robots', category: 'website_seo', label: 'robots.txt',
      status: hasRobots ? 'pass' : 'warn', points: hasRobots ? 5 : 0, maxPoints: 5,
      evidence: hasRobots ? `HTTP 200 at /robots.txt` : 'No accessible /robots.txt (200)',
      why: 'robots.txt guides search crawlers and points to your sitemap.',
    });

    const hasSitemap = Boolean(sitemapRes && sitemapRes.status === 200 && /<urlset|<sitemapindex/i.test(sitemapRes.text));
    webChecks.push({
      id: 'sitemap', category: 'website_seo', label: 'XML Sitemap',
      status: hasSitemap ? 'pass' : 'warn', points: hasSitemap ? 5 : 0, maxPoints: 5,
      evidence: hasSitemap ? 'Valid XML sitemap at /sitemap.xml' : 'No valid /sitemap.xml detected',
      why: 'An XML sitemap helps Google discover new and updated pages quickly.',
    });

    const hasLlms = Boolean(llmsRes && llmsRes.status === 200);
    webChecks.push({
      id: 'llms', category: 'ai_discoverability', label: 'llms.txt (Optional)',
      status: hasLlms ? 'pass' : 'warn', points: hasLlms ? 2 : 0, maxPoints: 2,
      evidence: hasLlms ? 'Present at /llms.txt' : 'Not present (optional)',
      why: 'Low-weight optional index for external AI agents; Google Search ignores llms.txt.',
    });

    const robotsText = hasRobots ? robotsRes.text : '';
    const aiBotMatches = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'OAI-SearchBot']
      .filter((bot) => new RegExp(`User-agent:\\s*${bot}[\\s\\S]{0,160}?Disallow:\\s*\\/\\s*$`, 'im').test(robotsText));
    const hasContentSignal = /Content-Signal\s*:/i.test(robotsText);
    webChecks.push({
      id: 'ai_crawlers', category: 'ai_discoverability', label: 'AI Crawler Access (robots.txt)',
      status: aiBotMatches.length ? 'warn' : 'pass',
      points: aiBotMatches.length ? 1 : 4, maxPoints: 4,
      evidence: aiBotMatches.length
        ? `Blocked in robots.txt: ${aiBotMatches.join(', ')}`
        : (hasRobots ? `No blanket AI crawler blocks${hasContentSignal ? ' · Content-Signal present' : ''}` : 'No robots.txt blocking AI crawlers'),
      why: 'Blanket Disallow rules for GPTBot, ClaudeBot, or PerplexityBot prevent AI search assistants from indexing your pages.',
    });

    const files={robots:robotsRes,ai_crawlers:robotsRes,sitemap:sitemapRes,llms:llmsRes};
    for(const c of webChecks) {
      if(Object.hasOwn(files,c.id)) {
        if(![200,404,410].includes(files[c.id]?.status)) c.status='unknown';
      } else if(certificateError && c.id==='https') {
        c.evidence=`The security certificate could not be verified (${certificateError}).`;
        c.why='Browsers warn or block visitors when a site or its redirect presents a certificate that cannot be verified.';
      } else if(siteRes.status!==200 || !siteRes.text.trim()) c.status='unknown';
    }
    let {checks:allChecks,summary,seoScore,emailScore,readinessLabel,topFindings}=assess([...webChecks,...emailChecks]);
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
