(() => {
  const KEY = 'sd-supplier-pack';
  // Our own wording, based on NCSC Requirements for IT Infrastructure v3.3. Source: docs/plans/cyber-essentials-questionnaire.md
  const AREAS = {
    "Your business and scope": [
      ["Have you decided the scope: the whole organisation, or a justified part of it?", "A partial scope must be clearly separated and justified, and agreed with the certification body"],
      ["Have you listed all laptops, desktops, phones, tablets, servers, routers and firewalls used for work?", "End-user devices cannot be left out"],
      ["Have you listed every cloud service holding business data (for example Microsoft 365, Google Workspace, accounts, CRM)?", "Cloud services cannot be left out"],
      ["Have you listed all personal devices used for work data, or confirmed there are none?", "Those devices are in scope. Use only for calls, texts or MFA codes is not"],
      ["Have you recorded who works from home or away, and who supplied their router?", "A router you supplied is in scope. Otherwise the device's own firewall must do the job"],
      ["Have you listed the accounts that suppliers or an IT provider use, or confirmed there are none?", "Those accounts are in scope"],
    ],
    "Firewalls": [
      ["Is every device in scope protected by a firewall?", "Boundary firewall or the device's software firewall"],
      ["Is the software firewall on for devices used on public or untrusted networks?", "On"],
      ["Have default administrator passwords on routers and firewalls been changed, or remote administration turned off?", "Strong, unique password or no remote access"],
      ["Is the firewall's admin page closed to the internet?", "If open: a documented business need, plus MFA or a small IP allow list with a properly managed password"],
      ["Are unexpected incoming connections blocked by default?", "Yes"],
      ["Is each inbound rule approved, documented with its reason, and removed when no longer needed?", "Yes"],
    ],
    "Secure settings": [
      ["Have unused accounts, including guest and spare admin accounts, been removed or disabled?", "Yes"],
      ["Have default or guessable passwords been changed?", "Yes"],
      ["Have unnecessary apps, tools and services been removed or disabled?", "Yes"],
      ["Is automatic running of downloaded or removable-media files turned off?", "No file runs without the user allowing it"],
      ["Must users sign in before reaching business data or services?", "Always"],
      ["Does every device unlock only with a biometric, password or PIN?", "At least 6 characters if used only to unlock"],
      ["Are repeated unlock guesses limited?", "No more than 10 guesses in 5 minutes, or lock after no more than 10 failures. If it cannot be set, the maker's default"],
    ],
    "Security updates": [
      ["Is all software, including operating systems, extensions and router firmware, licensed and still supported?", "Yes"],
      ["Is unsupported software removed, or isolated from all internet traffic?", "Removed or in a separated part outside scope"],
      ["Are automatic updates on wherever possible?", "Yes"],
      ["Are important fixes installed within 14 days of release?", "Vendor \"critical\" or \"high risk\", CVSS v3 score 7 or above, or severity not stated"],
    ],
    "User access": [
      ["Is there a process to request and approve new accounts?", "Yes"],
      ["Does each person have their own sign-in?", "Unique credentials"],
      ["Are accounts removed or disabled when people leave or stop using them?", "Yes"],
      ["Is MFA on for every cloud service?", "Always for cloud services, and elsewhere where available"],
      ["Do administrators use a separate admin account, with no email or web browsing on it?", "Yes"],
      ["Are special access rights removed when a role changes?", "Yes"],
      ["Are password guesses limited?", "MFA, or increasing delays (no more than 10 guesses in 5 minutes), or lock after no more than 10 failures"],
      ["Are password length rules met?", "With MFA: at least 8. Without: at least 12, or at least 8 with common passwords blocked. No maximum length"],
      ["Are staff helped to use unique passwords, with a password manager or secure storage, without forced expiry or complexity rules?", "Yes"],
      ["Is there a way to change passwords quickly after a suspected compromise?", "Yes"],
    ],
    "Malware protection": [
      ["Does every device in scope use anti-malware (Windows or macOS) or application allow-listing (any device)?", "At least one, active"],
      ["If anti-malware: is it updated, blocking malware and malicious code, and blocking malicious websites?", "All of these"],
      ["If allow-listing: are apps approved before use, the list kept current, and unsigned apps blocked?", "All of these"],
    ],
    "Good practice (not required for certification)": [
      ["Are important files backed up automatically, and has a restore been tested?", ""],
      ["Do staff know how to report a suspicious email or lost device?", ""],
      ["Is there a written incident plan?", ""],
    ],
  };
  const ANSWERS = ['Not answered', 'Yes', 'Partly', 'No', 'Not sure', 'Not applicable'];
  const items = Object.entries(AREAS).flatMap(([area, list]) => list.map(([q, need]) => ({area, q, need})));
  const $ = id => document.getElementById(id);
  const el = (tag, text) => { const n = document.createElement(tag); if (text) n.textContent = text; return n; };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}

  const gaps = () => items.filter(i => !['Yes','Not applicable'].includes(saved[i.q]?.answer) || (saved[i.q]?.answer === 'Yes' && !saved[i.q]?.proof?.trim()));
  const why = i => saved[i.q]?.answer === 'Yes' ? 'Add proof' : saved[i.q]?.answer || 'Not answered';
  function showGaps() {
    const list = gaps();
    $('gap-list').replaceChildren(el('p', list.length + ' of ' + items.length + ' need attention.'), ...list.map(i => el('p', why(i) + ' · ' + i.area + ': ' + i.q)));
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); showGaps(); }
    catch { $('gap-list').replaceChildren(el('p', 'This browser could not save. Download a backup before leaving.')); }
  }
  function render() {
    const root = $('questions'); root.replaceChildren();
    let area = '';
    for (const {area:name, q, need} of items) {
      if (name !== area) root.append(el('h3', area = name));
      const entry = saved[q] || {};
      const field = (label, node, key) => {
        const wrap = el('label', label);
        node.value = entry[key] || (key === 'answer' ? ANSWERS[0] : '');
        node.addEventListener('input', () => {
          saved[q] = {...saved[q], [key]:node.value, updated:new Date().toISOString().slice(0,10)}; save();
        });
        wrap.append(node); return wrap;
      };
      const select = el('select'); select.append(...ANSWERS.map(a => el('option', a)));
      const proof = el('input'); proof.maxLength = 500; proof.placeholder = 'For example: screenshot in shared drive, Security folder';
      const set = el('fieldset'); set.append(el('legend', q), ...(need ? [el('p', 'What is needed: ' + need)] : []), field('Answer', select, 'answer'), field('Proof and where it is kept', proof, 'proof'));
      root.append(set);
    }
    showGaps();
  }
  function download(name, type, text) {
    const link = el('a'); link.href = URL.createObjectURL(new Blob([text], {type})); link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  $('export-text').addEventListener('click', () => download('supplier-security-summary.txt', 'text/plain',
    'Supplier security summary (self-declared, not certification)\n\n' + items.map(({area, q}) => {
      const e = saved[q] || {};
      return area + ': ' + q + '\nAnswer: ' + (e.answer || 'Not answered') + '\nProof: ' + (e.proof || 'None recorded') + '\nUpdated: ' + (e.updated || '-') + '\n';
    }).join('\n')));
  $('export-data').addEventListener('click', () => download('supplier-pack-backup.json', 'application/json', JSON.stringify(saved, null, 2)));
  $('import').addEventListener('change', async event => {
    try {
      const data = JSON.parse(await event.target.files[0].text());
      const clean = {};
      for (const {q} of items) if (data[q] && typeof data[q] === 'object') clean[q] = {
        answer:ANSWERS.includes(data[q].answer) ? data[q].answer : ANSWERS[0],
        proof:String(data[q].proof || '').slice(0,500), updated:String(data[q].updated || '').slice(0,10)};
      if (!Object.keys(clean).length) throw Error();
      saved = clean; save(); render();
    } catch { $('gap-list').replaceChildren(el('p', 'That file is not a pack backup.')); }
    event.target.value = '';
  });
  $('clear').addEventListener('click', () => {
    if (!confirm('Delete all answers in this browser?')) return;
    saved = {}; try { localStorage.removeItem(KEY); } catch {} render();
  });
  $('pack-form').addEventListener('submit', e => e.preventDefault());
  render();
})();
