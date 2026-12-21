(() => {
  if (typeof window === 'undefined') return;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!fine || reduced) return;

  const SELECTOR = 'button, .btn-primary, .btn-ghost, .btn-danger, .login-btn, .nav-logout, .mini-btn, .topbar-btn, .wf-task, .stat-card, .dash-card, .fg-ring-card';
  let activeEl = null;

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
})();
