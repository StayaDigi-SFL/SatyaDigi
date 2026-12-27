(() => {
  const nav = document.querySelector('.sd-nav');
  nav.classList.add('interactive');
  const toggle = nav.querySelector('.sd-toggle');
  const drops = [...nav.querySelectorAll('.sd-drop')];
  function openDrop(active) {
    drops.forEach(drop => {
      drop.classList.toggle('open', drop === active);
      drop.querySelector('button').setAttribute('aria-expanded', String(drop === active));
    });
  }
  function menu(open) {
    nav.classList.toggle('expanded',open);
    toggle.setAttribute('aria-expanded',String(open));
    if (!open) openDrop(null);
  }
  toggle.onclick = () => menu(!nav.classList.contains('expanded'));
  for (const drop of drops) {
    const button = drop.querySelector('button');
    button.onclick = e => {
      const hovered = e.detail && innerWidth > 850 && matchMedia('(hover: hover)').matches;
      openDrop(hovered || !drop.classList.contains('open') ? drop : null);
    };
    drop.onpointerenter = e => {
      if (e.pointerType === 'mouse' && innerWidth > 850) openDrop(drop);
    };
    drop.onpointerleave = () => {
      if (innerWidth > 850) openDrop(null);
    };
  }
  document.addEventListener('click', e => {
    if (!nav.contains(e.target) || e.target.closest('a')) menu(false);
  });
  document.addEventListener('focusin', e => {
    if (!nav.contains(e.target)) menu(false);
    else if (!e.target.closest('.sd-drop.open')) openDrop(null);
  });
  nav.onkeydown = e => {
    if (e.key !== 'Escape') return;
    const button=nav.querySelector('.open button');
    if (button) { openDrop(null); button.focus(); }
    else {menu(false);toggle.focus();}
  };
  const path=location.pathname.replace(/\.html$/, '');
  nav.querySelectorAll('.sd-links > a,.sd-drop > a').forEach(a => {
    if (a.pathname===path) a.setAttribute('aria-current','page');
  });
  const tabs=[...document.querySelectorAll('.sd-tabs a')];
  function showGroup() {
    if (!tabs.length) return;
    const selected=tabs.find(a=>a.hash===location.hash)||tabs[0];
    tabs.forEach(a=>a===selected?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current'));
    document.querySelectorAll('.sd-list').forEach(list=>list.hidden='#'+list.dataset.group!==selected.hash);
  }
  showGroup();
  window.addEventListener('hashchange',showGroup);
  const selects=document.querySelectorAll('.sd-region select');
  function region(currency) {
    window.sdCurrency=currency;
    selects.forEach(select=>select.value=currency);
    document.querySelectorAll('[data-usd]').forEach(el=>{
      const link=el.closest('article')?.querySelector('a[href^="/contact?service="]');
      const key=link && new URL(link.href).searchParams.get('service');
      el.textContent=window.sdOffers?.[key]?.[currency] || el.dataset[currency.toLowerCase()] || el.dataset.usd;
    });
    document.querySelectorAll('.sd-list:not([data-group="investigate"]) article a[href^="/contact"]').forEach(a=>{
      const url=new URL(a.href);
      url.searchParams.set('currency',currency);
      a.href=url.pathname+url.search;
    });
  }
  region(window.sdCurrency || 'USD');
  selects.forEach(select=>select.onchange=()=>{
    region(select.value);
    try {localStorage.setItem('sd-region',select.value);} catch {}
  });
  const legacy = { '/':{plans:'/plans',investigate:'/investigate',repair:'/grow#fix',support:'/grow#maintenance',security:'/secure'},
                   '/grow':{repair:'/grow#fix',support:'/grow#maintenance',security:'/secure'} };
  function legacyLink() {
    const dest=legacy[path]?.[location.hash.slice(1)];
    if(typeof dest==='string') location.replace(dest);
  }
  legacyLink();
  window.addEventListener('hashchange',legacyLink);
  if (!['localhost', '127.0.0.1'].includes(location.hostname) && !document.querySelector('script[src="/_vercel/speed-insights/script.js"]')) {
    window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };
    const s = document.createElement('script');
    s.defer = true;
    s.src = '/_vercel/speed-insights/script.js';
    document.head.append(s);
  }
})();
