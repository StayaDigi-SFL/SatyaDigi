(() => {
  const KEY = 'sd-supplier-pack';
  const AREAS = {
    'Firewalls': ['Is a firewall turned on for your office network and every work laptop?', 'Have the default router and device passwords been changed?'],
    'Secure setup': ['Do you remove software and accounts you no longer use?', 'Do all devices lock and need a PIN, password or biometric to open?'],
    'Updates': ['Are security updates installed within 14 days?', 'Is every operating system and app still supported by its maker?'],
    'Access': ['Does each person have their own account?', 'Is multi-factor authentication on for email and cloud services?', 'Are administrator accounts used only for administration?', 'Is access removed promptly when someone leaves?'],
    'Malware': ['Is anti-malware protection, or an approved-apps control, active on every device?'],
    'Data and response': ['Are important files backed up, and has a restore been tested?', 'Do staff know how to report a suspicious email or lost device?', 'Do you have a written plan for a security incident?'],
  };
  const ANSWERS = ['Not answered', 'Yes', 'Partly', 'No', 'Not sure', 'Not applicable'];
  const items = Object.entries(AREAS).flatMap(([area, list]) => list.map(q => ({area, q})));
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
    for (const {area:name, q} of items) {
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
      const set = el('fieldset'); set.append(el('legend', q), field('Answer', select, 'answer'), field('Proof and where it is kept', proof, 'proof'));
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
