// One interpretation for pasted policies and public DNS. No network operations.
const emailPolicy = (() => {
  const result = (status, evidence) => ({status, evidence});
  const fail = reason => result('fail', reason);
  // RFC 7208 sections 5 and 7. Check literal labels without expanding DNS macros.
  const ip4 = value => {
    const parts = value.split('.');
    return parts.length === 4 && parts.every(v => /^(0|[1-9]\d{0,2})$/.test(v) && Number(v) <= 255);
  };
  const ip6 = value => {
    if (!/^[a-f0-9:.]+$/i.test(value)) return false;
    try { return Boolean(new URL('http://['+value+']/')); } catch { return false; }
  };
  const prefix = (value, max) => value === undefined ||
    (/^(0|[1-9]\d{0,2})$/.test(value) && Number(value) <= max);
  function domainSpec(value) {
    const literal = value.replace(/%\{[slodipvh]\d*r?[.\-+,/_=]*\}/gi,'x');
    const host = literal.replace(/\.$/,'');
    const labels = host.split('.');
    if (!host || host.length>253 || labels.some(label=>!label || label.length>63 ||
        !/^[a-z0-9_-]+$/i.test(label) || /^-|-$/.test(label))) return false;
    return value.endsWith('}') || (labels.length>1 && /^[a-z0-9-]*[a-z][a-z0-9-]*$/i.test(labels.at(-1)));
  }
  function spfTerm(term) {
    const modifier = term.match(/^([a-z][a-z0-9_.-]*)=(.*)$/i);
    if (modifier) return !/^(redirect|exp)$/i.test(modifier[1]) || domainSpec(modifier[2]);
    const body = term.replace(/^[+?~-]/, '');
    if (/^(all|ptr)$/i.test(body)) return true;
    const domain = body.match(/^(?:include|exists|ptr):(.+)$/i);
    if (domain) return domainSpec(domain[1]);
    const route = body.match(/^(?:a|mx)(?::([^:]+?))?(?:\/(\d{1,3}))?(?:\/\/(\d{1,3}))?$/i);
    if (route) return (!route[1] || domainSpec(route[1])) && prefix(route[2],32) && prefix(route[3],128);
    const address = body.match(/^(ip4|ip6):([^/]+)(?:\/(\d{1,3}))?$/i);
    if (!address) return false;
    const four = address[1].toLowerCase() === 'ip4';
    return (four ? ip4 : ip6)(address[2]) && prefix(address[3],four ? 32 : 128);
  }

  // Only assess reporting address syntax. Delivery and external authorisation need separate checks.
  function reportMailbox(uri) {
    const match = uri.trim().match(/^mailto:([^@\s]+)@([^!@\s]+)(?:!\d+[kmgt]?)?$/i);
    if (!match || !domainSpec(match[2]) || /[%_]/.test(match[2])) return false;
    try {
      const local = decodeURIComponent(match[1]);
      return /^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+$/i.test(local) &&
        !/^\.|\.$|\.\./.test(local) && local.length<=64;
    } catch { return false; }
  }
  function spf(records) {
    const policies = records.filter(s => /^v=spf1(?:\s|$)/i.test(s));
    if (!policies.length) return fail('No SPF record found at the checked domain.');
    if (policies.length > 1) return fail('Multiple SPF records at this domain cause an SPF error.');
    const terms = policies[0].trim().split(/\s+/).slice(1);
    if (!terms.every(spfTerm)) return fail('SPF contains a term that cannot be read, which causes an SPF error.');
    if (['redirect','exp'].some(name => terms.filter(t => t.toLowerCase().startsWith(name+'=')).length > 1))
      return fail('A repeated SPF modifier causes an SPF error.');
    const index = terms.findIndex(t => /^[+?~-]?all$/i.test(t));
    const active = index < 0 ? terms : terms.slice(0,index);
    if (active.some(t=>/^\+?ip[46]:[^/]+\/0$/i.test(t)))
      return fail('SPF authorises an entire IP address family for unmatched senders. Review this unrestricted range.');
    if (index < 0) return result('warn', terms.some(t => /^redirect=./i.test(t))
      ? 'SPF redirects to another policy. The destination was not evaluated.'
      : 'No explicit SPF fallback for unmatched senders.');
    const policy = terms[index].toLowerCase();
    if (policy === 'all' || policy === '+all') return fail('SPF allows every unmatched sender. Review sender authorisation.');
    const label = {'-all':'Fail','~all':'Softfail','?all':'Neutral'}[policy];
    const extra = terms.slice(index+1).some(t => !t.includes('='));
    return result(extra || policy === '?all' ? 'warn' : 'pass',
      'SPF fallback · '+label+(extra ? '. Later mechanisms cannot match.' : '.')+' Sender coverage was not tested.');
  }

  function dmarc(records) {
    const policies = records.filter(s => /^v\s*=\s*DMARC1\s*(?:;|$)/i.test(s));
    if (!policies.length) return fail('No DMARC record found at the checked name. Inherited policies were not assessed.');
    if (policies.length > 1) return fail('Multiple DMARC records at the same name prevent a unique policy selection.');
    const tags = new Map();
    let unreadable = false;
    for (const field of policies[0].split(';')) {
      if (!field.trim()) continue;
      const pair = field.trim().match(/^([a-z][a-z0-9_-]*)\s*=\s*(.+)$/i);
      // Receivers skip an unreadable tag. A repeated one leaves the intent unclear.
      if (!pair) { unreadable = true; continue; }
      if (tags.has(pair[1].toLowerCase())) return fail('Repeated DMARC tag.');
      tags.set(pair[1].toLowerCase(), pair[2].toLowerCase());
    }
    const policy = tags.get('p');
    if (!['none','quarantine','reject'].includes(policy)) return fail('Missing or invalid DMARC policy (p).');
    if (tags.has('t') && !['y','n'].includes(tags.get('t'))) return fail('Invalid DMARC testing flag.');
    const notes = ['Policy · '+policy];
    if (policy === 'none') notes.push('Monitoring only');
    const sub = tags.get('sp');
    if (sub !== undefined && !['none','quarantine','reject'].includes(sub)) notes.push('Invalid subdomain policy (sp)');
    else if (sub === 'none' && policy !== 'none') notes.push('Subdomains are monitoring only');
    const np = tags.get('np');
    if (np !== undefined && !['none','quarantine','reject'].includes(np)) notes.push('Invalid non-existent subdomain policy (np)');
    else if (np === 'none' && (sub || policy) !== 'none') notes.push('Mail claiming non-existent subdomains is set to monitoring only (np=none)');
    const reviewDestination = tags.has('rua') && !tags.get('rua').split(',').every(reportMailbox);
    if (reviewDestination)
      notes.push('Check the aggregate reporting destination (rua). At least one address could not be confirmed');
    if (unreadable) notes.push('An unreadable tag is ignored by receivers');
    if (tags.get('t') === 'y') notes.push('Testing requested. Full enforcement cannot be assumed');
    if (tags.has('pct')) {
      const pct = tags.get('pct');
      if (!/^\d{1,3}$/.test(pct) || Number(pct)>100) notes.push('Invalid legacy percentage');
      else if (Number(pct)<100) notes.push('Legacy pct='+pct+'. Behaviour depends on the receiving provider');
    }
    return {...result(notes.length>1 ? 'warn' : 'pass', notes.join('. ')), reviewDestination:reviewDestination || (!tags.has('rua') && /;\s*rua\s*=/i.test(policies[0]))};
  }
  return {spf,dmarc};
})();
if (typeof module !== 'undefined') module.exports = emailPolicy;
