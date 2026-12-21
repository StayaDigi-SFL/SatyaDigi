// One interpretation for pasted policies and public DNS. No network operations.
const emailPolicy = (() => {
  const result = (status, evidence) => ({status, evidence});
  const fail = reason => result('fail', reason);
  // RFC 7208 term grammar. An unreadable term makes receivers reject the whole record.
  const ip4 = v => /^((25[0-5]|2[0-4]\d|1?\d?\d)(\.|$)){4}(?<!\.)$/.test(v);
  const ip6 = v => { try { return /^[0-9a-f:.]+$/i.test(v) && Boolean(new URL('http://['+v+']/')); } catch { return false; } };
  function spfTerm(term) {
    if (/^[a-z][a-z0-9_.-]*=/i.test(term)) return !/^(redirect|exp)=$/i.test(term);
    const body = term.replace(/^[+?~-]/, '');
    if (/^all$/i.test(body)) return true;
    if (/^(include|exists):\S+$/i.test(body) || /^ptr(:\S+)?$/i.test(body)) return true;
    if (/^(a|mx)(:(%\{[^}]*\}|[^/\s])+)?(\/(3[0-2]|[12]?\d))?(\/\/(12[0-8]|1[01]\d|[1-9]?\d))?$/i.test(body)) return true;
    const address = body.match(/^(ip4|ip6):([^/]+)(?:\/(\d{1,3}))?$/i);
    if (!address) return false;
    const four = address[1].toLowerCase() === 'ip4';
    return (four ? ip4 : ip6)(address[2]) && (address[3] === undefined || Number(address[3]) <= (four ? 32 : 128));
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
    if (unreadable) notes.push('An unreadable tag is ignored by receivers');
    if (tags.get('t') === 'y') notes.push('Testing requested. Full enforcement cannot be assumed');
    if (tags.has('pct')) {
      const pct = tags.get('pct');
      if (!/^\d{1,3}$/.test(pct) || Number(pct)>100) notes.push('Invalid legacy percentage');
      else if (Number(pct)<100) notes.push('Legacy pct='+pct+'. Behaviour depends on the receiving provider');
    }
    return result(notes.length>1 ? 'warn' : 'pass', notes.join('. '));
  }
  return {spf,dmarc};
})();
if (typeof module !== 'undefined') module.exports = emailPolicy;
