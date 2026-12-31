/* Kiwi · what is the owner's alone, under the living sky.
 *
 * A manager's code opens the dashboard without the costs, the margins and the expenses; a team member's code, without
 * the reports, the team and the pay either. Today's pages already refuse them: this keeps the menu, the search and the
 * lines of the home from offering a door that is shut, and says so, where a door is reached all the same.
 *
 * Nothing is opened here that was not: the list only takes away. The entries are put aside with their own `hidden`,
 * which the menu (live.js), the search (find.js) and the home (due.js) already respect, and come back with the owner.
 * The card of the person says who typed the code, not the owner's name.
 * tools/sky-role-test.mjs */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky')) return;
  const OWNER = ['marge', 'finance', 'expenses', 'depenses', 'promos', 'invoicing'], NO = { manager: OWNER, staff: [...OWNER, 'cheques', 'reports', 'rapport', 'payroll', 'equipe', 'conformite'] };
  const W = {
    fr: { no: 'Cette page est réservée au propriétaire', manager: 'Gérance', staff: 'Équipe' },
    en: { no: 'This page is for the owner only', manager: 'Manager', staff: 'Team' },
    ar: { no: 'هذه الصفحة خاصة بالمالك', manager: 'التسيير', staff: 'الفريق' }
  }, w = (k) => (W[root.lang] || W.fr)[k];
  const is = () => String(window.__kiwiRole || 'owner'), no = (id) => (NO[is()] || []).includes(String(id || '').replace(/^nav-/, ''));

  /* the menu: an entry taken away for a role is given back when the owner is here again, and only those */
  const entries = () => [...document.querySelectorAll('.sidebar nav a')], MARK = 'data-sk-shut';
  let said = '';
  function apply() {
    entries().forEach((a) => { const shut = no(a.dataset.nav || a.dataset.action); if (shut && !a.hidden) { a.hidden = true; a.setAttribute(MARK, ''); } else if (!shut && a.hasAttribute(MARK)) { a.hidden = false; a.removeAttribute(MARK); } });
    const r = is(); if (root.dataset.skRole !== r) root.dataset.skRole = r; person(r);
  }
  /* whose card it is. The shipped word is kept aside, and put back for the owner */
  function person(r) {
    const mine = w(r), who = String(window.__kiwiStaffName || '').trim(), sig = r + root.lang + who; document.querySelectorAll('.merchant').forEach((m) => {
      const R = m.querySelector('.r'), N = m.querySelector('.n'); if (!R) return;
      if (mine) { if (!R._sk) { R._sk = [R.getAttribute('data-i18n'), R.textContent]; R.removeAttribute('data-i18n'); } if (R.textContent !== mine) R.textContent = mine; if (who && N) { if (N._sk == null) N._sk = N.textContent; if (N.textContent !== who) N.textContent = who; } }
      else if (R._sk && said !== sig) { if (R._sk[0]) R.setAttribute('data-i18n', R._sk[0]); R.textContent = R._sk[1]; delete R._sk; if (N && N._sk != null) { N.textContent = N._sk; delete N._sk; } }
    }); said = sig;
  }
  const deny = () => { if (window.Kiwi && window.Kiwi.toast) window.Kiwi.toast(w('no'), { type: 'info' }); };
  /* a press that leads to a shut door stays where it is */
  function stop(b, e) { const d = b.dataset, id = d.nav || d.to || d.action; if (!id || !no(id)) return false; e.preventDefault(); e.stopImmediatePropagation(); deny(); return true; }

  window.KiwiSkyRole = Object.freeze({ no, stop, get is() { return is(); } });
  let t = 0; const soon = () => { cancelAnimationFrame(t); t = requestAnimationFrame(apply); };
  apply(); addEventListener('kiwi:code-unlocked', soon); addEventListener('kiwi:langchange', soon); document.addEventListener('kiwi-identity', soon); document.addEventListener('kiwi:dashboard-owners-ready', soon);
  /* the code is typed after the page is there, a trade brings its own entries, and a formula shows some again */
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class'] }); const n = document.querySelector('.sidebar nav'); if (n) new MutationObserver((L) => { if (L.some((m) => m.type === 'childList' || !m.target.hidden)) soon(); }).observe(n, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
})();
