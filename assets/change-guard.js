(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
  const words = {pass:'OK', warn:'Check', fail:'Problem'};

  $('watch').addEventListener('submit', async event => {
    event.preventDefault();
    const box = $('result'), button = event.target.querySelector('button');
    button.disabled = true; box.replaceChildren(el('p', 'Checking…'));
    try {
      const response = await fetch('/.netlify/functions/site-watch', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({url:$('url').value})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.error || 'The check is unavailable.');
      const key = 'sd-guard:' + data.url, last = read(key);
      const before = new Map((last?.checks || []).map(c => [c.id, c.status]));
      const changed = data.checks.filter(c => before.has(c.id) && before.get(c.id) !== c.status);
      box.replaceChildren(el('h3', data.url), el('p', !last ? 'First check saved. Run it again after your next change.' :
        changed.length ? changed.length + ' result(s) changed since ' + new Date(last.checkedAt).toLocaleString() + '.' :
        'No change in status since ' + new Date(last.checkedAt).toLocaleString() + '.'));
      for (const c of data.checks) {
        const was = changed.includes(c) ? ' (was ' + words[before.get(c.id)] + ')' : '';
        box.append(el('p', words[c.status] + was + ' · ' + c.label + ': ' + c.detail));
      }
      write(key, data);
    } catch (error) { box.replaceChildren(el('p', error.message)); }
    finally { button.disabled = false; }
  });

  const newCode = () => 'SD-TEST-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  let code = newCode(), log = read('sd-guard-delivery') || [];
  const show = () => {
    $('code').textContent = code;
    $('delivery-log').replaceChildren(...log.map(e => el('p', e.date + ' · ' + e.code + ' · ' + e.outcome)));
  };
  for (const button of document.querySelectorAll('[data-outcome]')) button.addEventListener('click', () => {
    log = [{date:new Date().toLocaleDateString(), code, outcome:button.dataset.outcome}, ...log].slice(0, 10);
    write('sd-guard-delivery', log); code = newCode(); show();
  });
  show();
})();
