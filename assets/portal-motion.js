(() => {
  if (typeof window === 'undefined') return;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;

  const SELECTOR = 'button, .btn-primary, .btn-ghost, .btn-danger, .login-btn, .nav-logout, .mini-btn, .topbar-btn, .wf-task, .stat-card, .dash-card, .fg-ring-card';
  const BTN_SELECTOR = 'button, .btn-primary, .btn-ghost, .btn-danger, .login-btn, .nav-logout, .mini-btn';
  let activeEl = null;

  if (fine) {
    document.addEventListener('pointermove', (e) => {
      const target = e.target && e.target.closest ? e.target.closest(SELECTOR) : null;
      if (activeEl && activeEl !== target) {
        activeEl.style.removeProperty('--mx');
        activeEl.style.removeProperty('--my');
        activeEl = null;
      }
      if (!target || target.disabled) return;
      activeEl = target;
      const r = target.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const maxShift = target.classList.contains('stat-card') || target.classList.contains('dash-card') || target.classList.contains('fg-ring-card') ? 3 : 4.5;
      const dx = ((e.clientX - r.left) / r.width - 0.5) * 2 * maxShift;
      const dy = ((e.clientY - r.top) / r.height - 0.5) * 2 * maxShift;
      target.style.setProperty('--mx', dx.toFixed(2) + 'px');
      target.style.setProperty('--my', dy.toFixed(2) + 'px');
    }, { passive: true });

    document.addEventListener('pointerleave', () => {
      if (!activeEl) return;
      activeEl.style.removeProperty('--mx');
      activeEl.style.removeProperty('--my');
      activeEl = null;
    });
  }

  document.addEventListener('pointerdown', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest(BTN_SELECTOR) : null;
    if (!btn || btn.disabled) return;
    const r = btn.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const pos = getComputedStyle(btn).position;
    if (pos === 'static') btn.style.position = 'relative';
    btn.style.overflow = 'hidden';
    const dot = document.createElement('span');
    const size = Math.max(r.width, r.height) * 1.4;
    dot.style.cssText = `position:absolute;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px;width:${size}px;height:${size}px;border-radius:999px;background:rgba(42,107,74,0.22);transform:scale(0);opacity:0.75;pointer-events:none;transition:transform .48s cubic-bezier(.2,.8,.2,1),opacity .48s ease;`;
    btn.appendChild(dot);
    requestAnimationFrame(() => { dot.style.transform = 'scale(1)'; dot.style.opacity = '0'; });
    setTimeout(() => dot.remove(), 520);
  }, { passive: true });
})();
