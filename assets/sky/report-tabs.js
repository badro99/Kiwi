/* Kiwi · the day's report and the reports of a period are one page, under the living sky (partner, 29 Dec 2026).
 *
 * One entry in the menu, one title, one row: « Journée » first, then every report. The row is a single thing that
 * goes from one half to the other and stays where the eye left it; what is pressed is lit at once. The halves stay
 * what they are (report.js, reports.js) and say what they are doing through an event sent from their own page:
 *
 *   kiwi:report-tabs   { id: 'rapport' | 'reports', list?: [{ id, t, icon }], on?: 'summary' }
 *
 * The names and the pictures come from the reports themselves (assets/pages-pro/reports-hub.js answers
 * « kiwi-reports-list » without working any of them out). A shop, or a person, that has only one of the two pages
 * keeps it alone: no « Journée » there. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const W = { fr: { day: 'Journée', margin: 'Marge', kinds: 'Rapports' }, en: { day: 'Day', margin: 'Margin', kinds: 'Reports' }, ar: { day: 'اليومي', margin: 'الهامش', kinds: 'التقارير' } };
  const w = (k) => (W[root.lang] || W.fr)[k], esc = (s) => window.KiwiSkyDrawing.esc(s), H = () => window.Kiwi.handlers, two = () => !!window.KiwiSkyLive.mates('rapport'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const head = document.createElement('div'), nav = document.createElement('nav'); head.className = 'rs-head'; nav.className = 'rs-nav'; head.append(nav); head.dataset.wait = '';
  let at = '', lit = '', key = '', last = 'summary', turn = 0, held = null;

  function light(k) { lit = k; [...nav.children].forEach((b) => { const is = b.dataset.kind === k; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); }); }
  function draw(list) {
    const L = [...(two() ? [{ id: 'day', t: w('day'), icon: 'receipt_long' }] : []), ...list.filter((r) => r.id !== 'margin' || !window.KiwiSkyRole.no('marge')).map((r) => (r.id === 'margin' ? { ...r, t: w('margin') } : r))], k = L.map((r) => r.id + r.t).join(); if (k === key) return;
    const late = 'wait' in head.dataset && at === 'rapport' && head.checkVisibility(); key = k; delete head.dataset.wait; nav.setAttribute('aria-label', w('kinds')); nav.innerHTML = L.map((r) => `<button type="button" data-kind="${esc(r.id)}">${window.KiwiReportViews.ic(r.icon)}<span>${esc(r.t)}</span></button>`).join(''); light(lit);
    /* the names were still on their way when the page came in: they take the room kept for them */
    if (late && !calm.matches) [...nav.children].forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 18, fill: 'backwards', easing: 'cubic-bezier(.16,1,.3,1)' }));
  }
  const known = () => { let L = null; document.dispatchEvent(new CustomEvent('kiwi-reports-list', { detail: { take: (l) => { L = l; } } })); return L; };
  /* the reports are fetched the first time one of the two pages opens: a press that asks for nothing brings them in */
  function names() { const L = known(); if (L) { draw(L); return; } Promise.resolve(H()['rp-tab'](null, '')).then(() => { const M = known(); if (M) { draw(M); fit(); } }, () => {}); }
  const fit = () => nav.dispatchEvent(new Event('kw:drawn', { bubbles: true }));

  document.addEventListener('kiwi:report-tabs', (e) => {
    const d = e.detail, slot = e.target.querySelector('.rs-slot'); if (!slot) return; at = d.id; if (d.on) last = d.on;
    if (head.parentElement !== slot) { const y = head._y; head._y = null; slot.append(head); if (y != null && !calm.matches) { const z = y - head.getBoundingClientRect().top; if (Math.abs(z) > 1) head.animate([{ transform: `translateY(${z}px)` }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)' }); } }
    light(d.id === 'rapport' ? 'day' : d.on || lit); if (d.list) draw(d.list); else names();
    /* the row was carried over: the keyboard stays on what it pressed */
    if (held) { const f = held.isConnected ? held : nav.querySelector('.on'); held = null; if (f && !head.contains(document.activeElement)) f.focus({ preventScroll: true }); }
  });
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'), k = b && b.dataset.kind; if (!k || k === lit && at) return; const r = (b._by || b).getBoundingClientRect(), T = window.KiwiSkyTrip; window.KiwiSky.ripple(r.left + r.width / 2, r.top + 20, .6); light(k); fit(); held = b._by || (document.activeElement === b ? b : null);
    /* it is lit first, and seen lit: only then is the page below worked out */
    const n = ++turn; requestAnimationFrame(() => setTimeout(() => { if (n !== turn || !head.isConnected) return; if (k === 'day') T.open('rapport'); else if (at === 'rapport') T.open('reports', k); else H()['rp-tab'](null, k); }, 0));
  });
  /* the finger is down on the report that was open last: it can already be worked out */
  nav.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-kind]'), P = window.KiwiSkyPages.reports; if (b && at === 'rapport' && b.dataset.kind === last && P) P.prepare(); }, { passive: true });
  addEventListener('kiwi:langchange', () => setTimeout(() => { if (head.isConnected) { const L = known(); if (L) { draw(L); fit(); } } }, 0));
})();
