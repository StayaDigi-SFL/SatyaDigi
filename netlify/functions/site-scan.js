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

const MAX_HTML_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 6000;
const DNS_TIMEOUT_MS = 3500;

function json(statusCode, body) {
  return { statusCode, headers: HEADERS, body: JSON.stringify(body) };
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const low = ip.toLowerCase();
  if (low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80:')) return true;
  return false;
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

async function assertPublicHost(hostname) {
  const records = await Promise.race([
    dns.lookup(hostname, { all: true }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('DNS lookup timed out')), DNS_TIMEOUT_MS)),
  ]);
  if (!records || !records.length) throw new Error('Domain did not resolve to an IP address');
  for (const r of records) {
    if (isPrivateIp(r.address)) throw new Error('Blocked private or reserved network target');
  }
}

async function safeFetchText(url, maxBytes = MAX_HTML_BYTES) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  const start = Date.now();
  try {
    let currentUrl = url;
    let redirects = 0;
    let res;
    while (redirects <= 4) {
      const parsed = new URL(currentUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Unsupported protocol');
      }
      await assertPublicHost(parsed.hostname);
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'User-Agent': 'SatyaDigi-GrowScan/1.0 (+https://satyadigi.com/grow/scan)' },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        currentUrl = new URL(res.headers.get('location'), currentUrl).toString();
        redirects++;
        continue;
      }
      break;
    }
    const elapsedMs = Date.now() - start;
    const reader = res.body?.getReader ? res.body.getReader() : null;
    let text = '';
    if (reader) {
      let received = 0;
      const dec = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        text += dec.decode(value, { stream: true });
        if (received >= maxBytes) {
          await reader.cancel();
          break;
        }
      }
    } else {
      text = (await res.text()).slice(0, maxBytes);
    }
    const headers = {};
    if (res.headers && typeof res.headers.forEach === 'function') {
      res.headers.forEach((v, k) => { headers[String(k).toLowerCase()] = v; });
    }
    return { status: res.status, finalUrl: currentUrl, redirects, elapsedMs, headers, text };
  } finally {
    clearTimeout(timer);
  }
}

async function dnsWithTimeout(fn) {
  try {
    return await Promise.race([
      fn(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('DNS timeout')), DNS_TIMEOUT_MS)),
    ]);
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
  return (rows[0]?.hit_count || 1) <= limit;
}

function analyzeHtml(html, meta) {
  const checks = [];
  const add = (id, label, status, points, maxPoints, evidence, why, fix) => {
    checks.push({ id, category: 'website_seo', label, status, points, maxPoints, evidence, why, fix });
  };

  const isHttps = meta.finalUrl.startsWith('https://') && meta.status >= 200 && meta.status < 400;
  add('https', 'HTTPS & Live Status', isHttps ? 'pass' : 'fail', isHttps ? 15 : 0, 15,
    `HTTP ${meta.status} at ${meta.finalUrl} (${meta.redirects} redirect${meta.redirects === 1 ? '' : 's'})`,
    'Browsers warn visitors off non-HTTPS sites and search engines expect a clean 200 response.',
    'Serve the primary site over HTTPS with a single clean redirect from HTTP and www/non-www.');

  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/\s+/g, ' ').trim() || '';
  const titleOk = title.length >= 15 && title.length <= 65;
  add('title', 'Page Title Tag', title ? (titleOk ? 'pass' : 'warn') : 'fail', title ? (titleOk ? 10 : 6) : 0, 10,
    title ? `${title.length} chars: "${title.slice(0, 70)}"` : 'Missing <title>',
    'The title tag is the primary headline shown in Google search results.',
    'Write a unique, intent-led title between 30 and 60 characters.');

  const desc = (html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i)
    || html.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i) || [])[1]?.trim() || '';
  const descOk = desc.length >= 80 && desc.length <= 165;
  add('description', 'Meta Description', desc ? (descOk ? 'pass' : 'warn') : 'fail', desc ? (descOk ? 10 : 5) : 0, 10,
    desc ? `${desc.length} chars` : 'Missing meta description',
    'Clear descriptions improve click-through rates from search and AI summaries.',
    'Add a concise 130–160 character meta description summarizing your core service and location.');

  const hasCanon = /<link[^>]*rel=["']canonical["'][^>]*>/i.test(html);
  add('canonical', 'Canonical URL', hasCanon ? 'pass' : 'warn', hasCanon ? 8 : 0, 8,
    hasCanon ? 'rel="canonical" tag present' : 'No canonical link tag found',
    'Canonical tags prevent duplicate URLs from splitting search authority.',
    'Add <link rel="canonical" href="https://yourdomain.com/"> in the document head.');

  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  add('h1', 'Single H1 Heading', h1Count === 1 ? 'pass' : (h1Count > 1 ? 'warn' : 'fail'), h1Count === 1 ? 8 : (h1Count > 1 ? 4 : 0), 8,
    `Found ${h1Count} <h1> element(s)`,
    'A single clear H1 tells search engines and visitors what the page is about.',
    'Use exactly one <h1> for the main page headline and <h2>/<h3> for sub-sections.');

  const hasViewport = /<meta[^>]*name=["']viewport["']/i.test(html);
  add('viewport', 'Mobile Viewport', hasViewport ? 'pass' : 'fail', hasViewport ? 8 : 0, 8,
    hasViewport ? 'Mobile viewport meta tag present' : 'Missing viewport meta tag',
    'Mobile-first indexing requires responsive viewport configuration.',
    'Include <meta name="viewport" content="width=device-width, initial-scale=1">.');

  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const imgsWithAlt = imgs.filter((tag) => /\balt\s*=\s*["'][^"']+["']/i.test(tag)).length;
  const altRatio = imgs.length ? Math.round((imgsWithAlt / imgs.length) * 100) : 100;
  add('img_alt', 'Image Alt Coverage', altRatio >= 85 ? 'pass' : (altRatio >= 50 ? 'warn' : 'fail'), altRatio >= 85 ? 6 : (altRatio >= 50 ? 3 : 0), 6,
    imgs.length ? `${imgsWithAlt}/${imgs.length} images have alt text (${altRatio}%)` : 'No <img> tags on homepage',
    'Alt attributes support accessibility and image search indexing.',
    'Add descriptive alt="..." text to every meaningful <img> element.');

  const hasOg = /<meta[^>]*property=["']og:title["']/i.test(html) && /<meta[^>]*property=["']og:description["']/i.test(html);
  add('opengraph', 'Open Graph Metadata', hasOg ? 'pass' : 'warn', hasOg ? 5 : 0, 5,
    hasOg ? 'og:title and og:description present' : 'Missing Open Graph tags',
    'Open Graph controls how your site previews on WhatsApp, LinkedIn, and X.',
    'Add og:title, og:description, og:url, and og:image tags.');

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
    'Structured data helps search engines and AI assistants verify your business identity and services.',
    'Add valid Organization/LocalBusiness + WebSite JSON-LD with your official URL, email, and sameAs profiles.');

  const noindex = /<meta[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html);
  add('indexing', 'Indexing Directives', noindex ? 'fail' : 'pass', noindex ? 0 : 6, 6,
    noindex ? 'Found noindex directive on homepage' : 'No noindex directive blocking search',
    'A stray noindex tag keeps your homepage out of Google completely.',
    'Remove noindex from public marketing pages.');

  const xRobots = String(meta.headers?.['x-robots-tag'] || '').trim();
  const xRobotsBlocked = /\b(noindex|none)\b/i.test(xRobots);
  add('x_robots_tag', 'X-Robots-Tag Header', xRobotsBlocked ? 'fail' : 'pass', xRobotsBlocked ? 0 : 4, 4,
    xRobots ? `X-Robots-Tag: ${xRobots.slice(0, 80)}` : 'No blocking X-Robots-Tag HTTP header',
    'Server-level X-Robots-Tag headers override HTML meta tags and can silently deindex pages.',
    'Remove noindex/none from X-Robots-Tag headers on public pages.');

  const hasLang = /<html[^>]*\blang\s*=\s*["'][a-z]{2,}(?:-[a-z0-9]+)?["']/i.test(html);
  add('html_lang', 'HTML Language Attribute', hasLang ? 'pass' : 'warn', hasLang ? 3 : 0, 3,
    hasLang ? 'Valid <html lang="..."> attribute present' : 'Missing lang attribute on <html>',
    'Search engines and screen readers use the lang attribute to identify page language and region.',
    'Add lang="en" (or your primary language code) to the opening <html> tag.');

  const hasFavicon = /<link[^>]*rel=["'][^"']*(?:icon|apple-touch-icon)[^"']*["']/i.test(html);
  add('favicon', 'SERP Favicon', hasFavicon ? 'pass' : 'warn', hasFavicon ? 3 : 0, 3,
    hasFavicon ? 'Favicon / touch-icon link tag present' : 'No favicon <link rel="icon"> found in HTML',
    'Google Search displays your favicon next to search results, improving brand recognition and CTR.',
    'Add <link rel="icon" href="/favicon.ico"> (and a PNG/SVG icon) in the document head.');

  const fastTtfb = meta.elapsedMs <= 1500;
  add('speed', 'Initial Response Time', fastTtfb ? 'pass' : 'warn', fastTtfb ? 5 : 2, 5,
    `Fetched in ${meta.elapsedMs} ms`,
    'Slow initial server responses hurt Core Web Vitals and crawl efficiency.',
    'Enable CDN/edge caching and minimize blocking server-side work.');

  // AI Discoverability checks derived from homepage HTML
  checks.push({
    id: 'entity_sameas', category: 'ai_discoverability', label: 'Entity & Rich Schema (sameAs / FAQ)',
    status: (hasSameAs && hasRichEntity) ? 'pass' : (hasSameAs || hasRichEntity) ? 'warn' : 'fail',
    points: (hasSameAs && hasRichEntity) ? 5 : (hasSameAs || hasRichEntity) ? 3 : 0, maxPoints: 5,
    evidence: `sameAs=${hasSameAs}, FAQ/Service/Product schema=${hasRichEntity}`,
    why: 'AI answer engines rely on sameAs links and FAQ/Service schema to disambiguate your brand and cite services accurately.',
    fix: 'Add official social/directory URLs to sameAs and mark up key services or FAQs with Service/FAQPage JSON-LD.',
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
    fix: 'Ensure core service explanations and structured H2/H3 sections are rendered directly in initial HTML.',
  });

  // Web Security Header checks derived from HTTP response headers
  const h = meta.headers || {};
  const hasHsts = Boolean(h['strict-transport-security']);
  checks.push({
    id: 'hsts', category: 'web_security', label: 'HSTS (Strict-Transport-Security)',
    status: hasHsts ? 'pass' : 'warn', points: hasHsts ? 5 : 0, maxPoints: 5,
    evidence: hasHsts ? h['strict-transport-security'].slice(0, 80) : 'Missing Strict-Transport-Security header',
    why: 'HSTS instructs browsers to always connect over HTTPS, preventing protocol downgrade attacks.',
    fix: 'Send Strict-Transport-Security: max-age=31536000; includeSubDomains over HTTPS.',
  });

  const hasXfo = Boolean(h['x-frame-options']) || /frame-ancestors\b/i.test(h['content-security-policy'] || '');
  const hasNosniff = /nosniff/i.test(h['x-content-type-options'] || '');
  const secHdrStatus = (hasXfo && hasNosniff) ? 'pass' : (hasXfo || hasNosniff) ? 'warn' : 'fail';
  checks.push({
    id: 'sec_headers', category: 'web_security', label: 'Clickjacking & MIME Headers',
    status: secHdrStatus, points: secHdrStatus === 'pass' ? 5 : secHdrStatus === 'warn' ? 3 : 0, maxPoints: 5,
    evidence: `X-Frame-Options/frame-ancestors=${hasXfo}, nosniff=${hasNosniff}`,
    why: 'X-Frame-Options and X-Content-Type-Options: nosniff prevent clickjacking overlays and MIME-sniffing exploits.',
    fix: 'Add X-Frame-Options: DENY (or SAMEORIGIN) and X-Content-Type-Options: nosniff to HTTP responses.',
  });

  const hasCsp = Boolean(h['content-security-policy']);
  checks.push({
    id: 'csp', category: 'web_security', label: 'Content Security Policy (CSP)',
    status: hasCsp ? 'pass' : 'warn', points: hasCsp ? 4 : 0, maxPoints: 4,
    evidence: hasCsp ? 'Content-Security-Policy header present' : 'No Content-Security-Policy header detected',
    why: 'CSP restricts where scripts and frames can load from, reducing cross-site scripting (XSS) impact.',
    fix: 'Define a baseline Content-Security-Policy header restricting script-src, object-src, and frame-ancestors.',
  });

  return checks;
}

async function analyzeEmailDns(domain) {
  const checks = [];
  const add = (id, label, status, points, maxPoints, evidence, why, fix) => {
    checks.push({ id, category: 'email_security', label, status, points, maxPoints, evidence, why, fix });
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

  const mxList = (mx || []).map((r) => `${r.exchange} (prio ${r.priority})`);
  add('mx', 'MX Mail Routing', mxList.length ? 'pass' : 'warn', mxList.length ? 15 : 5, 15,
    mxList.length ? mxList.slice(0, 3).join(', ') : 'No MX records found',
    'MX records show where business email is hosted and whether the domain sends/receives mail.',
    'If this domain sends email, configure MX records with your mail provider.');

  const flatTxt = (txt || []).map((chunks) => chunks.join(''));
  const spf = flatTxt.find((t) => /^v=spf1\b/i.test(t) || /\bv=spf1\b/i.test(t)) || null;
  const spfStrict = spf && /(-all|~all)\b/i.test(spf);
  add('spf', 'SPF Record', spf ? (spfStrict ? 'pass' : 'warn') : 'fail', spf ? (spfStrict ? 25 : 15) : 0, 25,
    spf ? spf : 'No SPF (v=spf1) TXT record found',
    'Without SPF, receiving servers cannot verify which mail servers are authorized to send for your domain.',
    'Publish a single v=spf1 TXT record authorizing only your real mail senders and ending with ~all or -all.');

  const flatDmarc = (dmarcTxt || []).map((chunks) => chunks.join(''));
  const dmarc = flatDmarc.find((t) => /^v=DMARC1\b/i.test(t)) || null;
  const dmarcPolicy = dmarc ? (dmarc.match(/\bp=([a-z]+)/i)?.[1]?.toLowerCase() || 'none') : null;
  const dmarcStrong = dmarcPolicy === 'reject' || dmarcPolicy === 'quarantine';
  add('dmarc', 'DMARC Policy', dmarc ? (dmarcStrong ? 'pass' : 'warn') : 'fail', dmarc ? (dmarcStrong ? 30 : 16) : 0, 30,
    dmarc ? `${dmarc} (p=${dmarcPolicy})` : `Checked _dmarc.${domain} — no DMARC record found`,
    'Without DMARC, attackers can spoof your domain name in phishing emails to customers and staff.',
    'Publish a _dmarc TXT record starting with p=none; rua=mailto:... and move to quarantine/reject after verifying SPF & DKIM.');

  const selectors = ['google', 'selector1', 'selector2', 'default', 'k1', 's1'];
  const dkimHits = await Promise.all(selectors.map(async (sel) => {
    const rec = await dnsWithTimeout(() => dns.resolveTxt(`${sel}._domainkey.${domain}`));
    const joined = (rec || []).map((c) => c.join('')).find((t) => /v=DKIM1|k=rsa|p=/i.test(t));
    return joined ? sel : null;
  }));
  const foundDkim = dkimHits.filter(Boolean);
  add('dkim', 'DKIM Selector Check', foundDkim.length ? 'pass' : 'warn', foundDkim.length ? 15 : 5, 15,
    foundDkim.length ? `Found DKIM selector(s): ${foundDkim.join(', ')}` : `No common DKIM selectors (${selectors.join(', ')}) detected`,
    'DKIM cryptographically signs outgoing email so recipients know messages were not altered.',
    'Enable DKIM signing in Google Workspace, Microsoft 365, or your mail provider and publish its TXT/CNAME record.');

  const mtaSts = (mtaStsTxt || []).map((c) => c.join('')).find((t) => /v=STSv1/i.test(t));
  add('mta_sts', 'MTA-STS Transport Policy', mtaSts ? 'pass' : 'warn', mtaSts ? 8 : 0, 8,
    mtaSts || `No _mta-sts.${domain} record`,
    'MTA-STS enforces encrypted TLS connections for incoming mail.',
    'Optionally publish _mta-sts TXT and policy file for strict TLS mail delivery.');

  const tlsRpt = (tlsRptTxt || []).map((c) => c.join('')).find((t) => /v=TLSRPTv1/i.test(t));
  add('tls_rpt', 'TLS-RPT Reporting', tlsRpt ? 'pass' : 'warn', tlsRpt ? 7 : 0, 7,
    tlsRpt || `No _smtp._tls.${domain} record`,
    'TLS-RPT alerts you when mail delivery TLS negotiations fail.',
    'Optionally add a _smtp._tls TXT record with rua=mailto:... for delivery reports.');

  const hasCaa = Array.isArray(caaRecs) && caaRecs.length > 0;
  add('caa', 'CAA Certificate Authority Record', hasCaa ? 'pass' : 'warn', hasCaa ? 5 : 0, 5,
    hasCaa ? `${caaRecs.length} CAA record(s) configured` : 'No DNS CAA record found',
    'CAA records restrict which Certificate Authorities are allowed to issue SSL certificates for your domain.',
    'Publish DNS CAA records authorizing only your SSL certificate issuer (e.g. letsencrypt.org).');

  const bimi = (bimiTxt || []).map((c) => c.join('')).find((t) => /v=BIMI1/i.test(t));
  add('bimi', 'BIMI Brand Logo Record (Optional)', bimi ? 'pass' : 'info', bimi ? 3 : 0, 3,
    bimi || `No default._bimi.${domain} record (optional)`,
    'BIMI displays your verified brand logo next to emails in supported inboxes once DMARC is at quarantine or reject.',
    'Once DMARC is enforced and you have an SVG Tiny-PS logo, publish a default._bimi TXT record.');

  const results={mx,spf:txt,dmarc:dmarcTxt,mta_sts:mtaStsTxt,tls_rpt:tlsRptTxt,caa:caaRecs};
  for(const c of checks) if(results[c.id]===null)c.status='unknown';
  return checks;
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, '');
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const log = createLogger('site-scan', event);

  try {
    const body = JSON.parse(event.body || '{}');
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

    const ip = event.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';
    const ipHash = crypto.createHash('sha256').update(ip).digest('hex');

    let sql = null;
    if (process.env.DATABASE_URL || process.env.DSA_DATABASE_URL) {
      sql = getDb('DATABASE_URL');
      try {
        const ipAllowed = await checkRateLimit(sql, `ip:${ip}`, 15, 60);
        if (!ipAllowed) return json(429, { error: 'Rate limit reached. Please try again in a little while.' });
        const domAllowed = await checkRateLimit(sql, `dom:${domain}`, 5, 10);
        if (!domAllowed) return json(429, { error: 'This domain was scanned recently. Please wait a few minutes.' });
      } catch (rlErr) {
        log.warn('Rate limit check skipped', { reason: rlErr.message });
      }
    }

    await assertPublicHost(domain);

    let siteRes;
    try {
      siteRes = await safeFetchText(`https://${domain}/`);
    } catch {
      siteRes = await safeFetchText(`http://${domain}/`);
    }

    const [robotsRes, sitemapRes, llmsRes, emailChecks] = await Promise.all([
      safeFetchText(`https://${domain}/robots.txt`, 32 * 1024).catch(() => null),
      safeFetchText(`https://${domain}/sitemap.xml`, 64 * 1024).catch(() => null),
      safeFetchText(`https://${domain}/llms.txt`, 32 * 1024).catch(() => null),
      analyzeEmailDns(domain),
    ]);

    const webChecks = analyzeHtml(siteRes.text, siteRes);

    const hasRobots = Boolean(robotsRes && robotsRes.status === 200);
    webChecks.push({
      id: 'robots', category: 'website_seo', label: 'robots.txt',
      status: hasRobots ? 'pass' : 'warn', points: hasRobots ? 5 : 0, maxPoints: 5,
      evidence: hasRobots ? `HTTP 200 at /robots.txt` : 'No accessible /robots.txt (200)',
      why: 'robots.txt guides search crawlers and points to your sitemap.',
      fix: 'Publish a clean /robots.txt allowing public pages and referencing your sitemap.xml.',
    });

    const hasSitemap = Boolean(sitemapRes && sitemapRes.status === 200 && /<urlset|<sitemapindex/i.test(sitemapRes.text));
    webChecks.push({
      id: 'sitemap', category: 'website_seo', label: 'XML Sitemap',
      status: hasSitemap ? 'pass' : 'warn', points: hasSitemap ? 5 : 0, maxPoints: 5,
      evidence: hasSitemap ? 'Valid XML sitemap at /sitemap.xml' : 'No valid /sitemap.xml detected',
      why: 'An XML sitemap helps Google discover new and updated pages quickly.',
      fix: 'Generate /sitemap.xml with your canonical URLs and submit it in Search Console.',
    });

    const hasLlms = Boolean(llmsRes && llmsRes.status === 200);
    webChecks.push({
      id: 'llms', category: 'ai_discoverability', label: 'llms.txt (Optional)',
      status: hasLlms ? 'pass' : 'warn', points: hasLlms ? 2 : 0, maxPoints: 2,
      evidence: hasLlms ? 'Present at /llms.txt' : 'Not present (optional)',
      why: 'Low-weight optional index for external AI agents; Google Search ignores llms.txt.',
      fix: 'Optionally add a concise /llms.txt listing your core services and contact URL.',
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
      fix: 'Allow public marketing pages for AI search bots in /robots.txt (and optionally set Content-Signal directives).',
    });

    const files={robots:robotsRes,ai_crawlers:robotsRes,sitemap:sitemapRes,llms:llmsRes};
    for(const c of webChecks) {
      if(Object.hasOwn(files,c.id)) {
        if(![200,404,410].includes(files[c.id]?.status)) c.status='unknown';
      } else if(siteRes.status!==200 || !siteRes.text.trim()) c.status='unknown';
    }
    const {checks:allChecks,summary,seoScore,emailScore,readinessLabel,topFindings}=assess([...webChecks,...emailChecks]);
    const scanId='scan_'+crypto.randomUUID().replace(/-/g,'');
    const scannedAt = new Date().toISOString();
    summary.reference='SD-'+crypto.randomBytes(10).toString('hex').toUpperCase();
    let saved=false;
    if (sql) {
      try {
        await sql`
          INSERT INTO grow_scans (id, domain, business_email, business_type, location, seo_score, email_score, readiness_label, findings_json, checks_json, summary_json, ip_hash)
          VALUES (${scanId}, ${domain}, ${email}, ${businessType}, ${location}, ${seoScore}, ${emailScore}, ${readinessLabel}, ${sql.json(topFindings)}, ${sql.json(allChecks)}, ${sql.json(summary)}, ${ipHash})
        `;
        saved=true;
      } catch (dbErr) {
        log.warn('Failed to persist grow_scan', { reason: dbErr.message });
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
    log.error('site-scan failed', err);
    return json(400, {
      error: err.message || 'Unable to scan this domain right now.',
      requestId: log.requestId,
    });
  }
};
