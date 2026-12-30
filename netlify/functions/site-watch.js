// On-demand, read-only check of one public page. Never submits a form or runs page scripts.
const {parse} = require('parse5');
const {safeFetchText} = require('./_scan-network');
const {pageSignals} = require('./_scan-page');

const TRACKERS = [
  ['Google Analytics or Ads', /googletagmanager\.com\/gtag|google-analytics\.com|\bgtag\(\s*['"]config/i],
  ['Google Tag Manager', /googletagmanager\.com\/gtm/i],
  ['Meta Pixel', /connect\.facebook\.net|\bfbq\(/i],
  ['LinkedIn Insight', /snap\.licdn\.com/i],
  ['Microsoft Clarity', /clarity\.ms\/tag/i],
  ['Hotjar', /static\.hotjar\.com/i],
  ['TikTok Pixel', /analytics\.tiktok\.com/i],
];
const CONSENT = /gtag\(\s*['"]consent['"]\s*,\s*['"]default|cookiebot|cookieyes|onetrust|cookielaw\.org|iubenda|termly|complianz|cookieconsent|cookie-consent|consent\.js/i;

function walk(node, visit) {
  visit(node);
  for (const child of node.childNodes || []) walk(child, visit);
}
const attrs = node => Object.fromEntries((node.attrs || []).map(a => [a.name, a.value]));

function inspect(html, meta) {
  const forms = [];
  let messageBox = false;
  walk(parse(html), node => {
    if (node.tagName === 'textarea') messageBox = true;
    if (node.tagName !== 'form') return;
    const a = attrs(node), fields = [];
    walk(node, child => {
      if (!['input','textarea','select'].includes(child.tagName)) return;
      const f = attrs(child);
      if (!['hidden','submit','button'].includes((f.type || '').toLowerCase()))
        fields.push([child.tagName, f.type, f.name, f.id].filter(Boolean).join(' ').toLowerCase());
    });
    // Search boxes and sign-up strips are not enquiry forms.
    if (!fields.some(f => /textarea|message|enquir|inquir/.test(f))) return;
    let insecure = false;
    try { insecure = new URL(a.action || meta.finalUrl, meta.finalUrl).protocol !== 'https:'; } catch { insecure = true; }
    forms.push({fields: fields.length, email: fields.some(f => /email/.test(f)), insecure});
  });
  const page = pageSignals(html, meta);
  const trackers = TRACKERS.filter(([, pattern]) => pattern.test(html)).map(([name]) => name);
  const consent = CONSENT.test(html);
  const out = [];
  const add = (id, label, status, detail) => out.push({id, label, status, detail});

  if (!forms.length && messageBox) add('form', 'Enquiry form', 'warn', 'A message box was found outside a standard form, so a script probably sends it. Use the delivery test below.');
  else if (!forms.length) add('form', 'Enquiry form', 'warn', 'No enquiry form found in the page HTML. Forms added by scripts or embeds are not visible to this check.');
  else {
    add('form', 'Enquiry form', 'pass', forms.length + ' found.');
    add('form-email', 'Form asks for an email address', forms.every(f => f.email) ? 'pass' : 'warn', forms.every(f => f.email) ? 'Yes.' : 'At least one form has no email field.');
    add('form-https', 'Form sends over HTTPS', forms.some(f => f.insecure) ? 'fail' : 'pass', forms.some(f => f.insecure) ? 'A form sends to an address without HTTPS.' : 'Yes.');
  }
  add('consent', 'Tracking and consent',
    !trackers.length ? 'pass' : consent ? 'warn' : 'fail',
    !trackers.length ? 'No common tracking scripts found in the HTML.'
      : trackers.join(', ') + (consent ? '. A consent setup is present. Test in a browser that nothing tracks before the visitor agrees.' : '. No consent setup found in the HTML.'));
  add('title', 'Page title', page.title ? 'pass' : 'fail', page.title || 'Missing.');
  add('description', 'Meta description', page.desc ? 'pass' : 'warn', page.desc ? 'Present.' : 'Missing.');
  add('index', 'Search indexing', page.blocked.length ? 'fail' : 'pass', page.blocked.length ? 'The page asks search engines not to index it.' : 'No blocking tag found.');
  add('canonical', 'Canonical link', page.canonical[0] === 'pass' ? 'pass' : 'warn', page.canonical[2]);
  const h = page.security;
  for (const [id, label, ok] of [['hsts','HTTPS enforcement (HSTS)',h.hsts],['framing','Framing protection',h.framing],
    ['nosniff','Content type protection',h.nosniff],['csp','Script restrictions (CSP)',h.constrained]])
    add('header-' + id, label, ok ? 'pass' : 'warn', ok ? 'Present.' : 'Missing or too broad.');
  return out;
}

const json = (statusCode, body) => ({statusCode,
  headers: {'Content-Type':'application/json','Cache-Control':'no-store'}, body: JSON.stringify(body)});

async function check(event, {fetchPage = safeFetchText, limit} = {}) {
  if (event.httpMethod !== 'POST') return json(405, {error:'Method not allowed'});
  if (typeof event.body !== 'string' || event.body.length > 4096) return json(400, {error:'Invalid request.'});
  let url;
  try {
    const value = String(JSON.parse(event.body).url || '').trim();
    url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value);
    if (!url.hostname.includes('.')) throw Error();
  } catch { return json(400, {error:'Enter a public web address, for example example.com/contact.'}); }
  url.hash = '';

  try {
    const attempt = await (limit || (() => {
      const {reserve, visitor} = require('./_guard');
      return reserve([['watch:' + visitor(event), 10]]);
    }))();
    if (!attempt.allowed) return json(429, {error:'Too many checks. Please wait 15 minutes.'});
  } catch { return json(503, {error:'Checks are temporarily unavailable.'}); }

  try {
    const meta = await fetchPage(url.href);
    if (meta.status !== 200) return json(502, {error:'The page returned status ' + meta.status + '.'});
    return json(200, {url: meta.finalUrl, checkedAt: new Date().toISOString(), checks: inspect(meta.text, meta)});
  } catch { return json(502, {error:'The page could not be read.'}); }
}

exports.handler = event => check(event);
exports.check = check;
exports.inspect = inspect;
