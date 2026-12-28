/* Tableau de bord · aller quelque part sans la souris.
 *   · « G » puis une lettre ouvre une rubrique du menu latéral (G A Accueil,
 *     G T Transactions, G R Rapport, G C Clients, G E Équipe, G S Stock, …).
 *     Seules les rubriques visibles pour ce commerce répondent : la touche
 *     clique le vrai lien, rien n'est inventé.
 *   · la recherche (⌘K) dit dans son pied qu'il existe une aide « ? » ;
 *   · l'aide « ? » (ux.js) gagne une section « Aller à » qui liste ce qui
 *     répond vraiment ici.
 * Chargé après le chargement de la page par pages/dashboard-loader.js. */
(function () {
  'use strict';
  if (window.__kiwiGoto) return;
  window.__kiwiGoto = true;

  const T = {
    fr: { goto: 'Aller à', then: 'puis', help: 'Raccourcis', accueil: 'Accueil', transactions: 'Transactions', rapport: 'Rapport', clients: 'Clients', equipe: 'Équipe', stock: 'Stock', menu: 'Menu', reservations: 'Réservations', depenses: 'Dépenses', payroll: 'Paie', promos: 'Promotions', terminaux: 'Terminaux' },
    en: { goto: 'Go to', then: 'then', help: 'Shortcuts', accueil: 'Home', transactions: 'Transactions', rapport: 'Report', clients: 'Customers', equipe: 'Team', stock: 'Stock', menu: 'Menu', reservations: 'Bookings', depenses: 'Expenses', payroll: 'Payroll', promos: 'Promotions', terminaux: 'Terminals' },
    ar: { goto: 'انتقل إلى', then: 'ثم', help: 'الاختصارات', accueil: 'الرئيسية', transactions: 'المعاملات', rapport: 'التقرير', clients: 'الزبناء', equipe: 'الفريق', stock: 'المخزون', menu: 'القائمة', reservations: 'الحجوزات', depenses: 'المصاريف', payroll: 'الأجور', promos: 'العروض', terminaux: 'الأجهزة' },
  };
  /* touche → rubrique ; plusieurs sélecteurs quand deux habillages coexistent */
  const KEYS = [
    ['a', 'accueil', ['[data-nav="accueil"]']],
    ['t', 'transactions', ['[data-nav="transactions"]']],
    ['r', 'rapport', ['[data-nav="rapport"]', '[data-nav="reports"]']],
    ['c', 'clients', ['[data-action="clients-directory"]']],
    ['e', 'equipe', ['[data-nav="equipe"]']],
    ['s', 'stock', ['[data-nav="stock"]']],
    ['m', 'menu', ['[data-nav="menu"]']],
    ['b', 'reservations', ['[data-nav="reservations"]']],
    ['d', 'depenses', ['[data-nav="expenses"]', '[data-nav="depenses"]']],
    ['p', 'payroll', ['[data-nav="payroll"]']],
    ['o', 'promos', ['[data-nav="promos"]']],
    ['x', 'terminaux', ['[data-nav="terminaux"]']],
  ];
  const lang = () => { try { const l = window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang(); return T[l] ? l : 'fr'; } catch (_) { return 'fr'; } };
  const S = () => T[lang()];

  function target(sels) {
    for (const sel of sels) {
      const all = document.querySelectorAll('.sidebar ' + sel);
      for (const a of all) if (a.offsetParent !== null) return a;
    }
    return null;
  }
  const live = () => KEYS.map(([k, id, sels]) => ({ k, id, el: target(sels) })).filter((x) => x.el);

  const typing = (e) => {
    const t = e.target;
    return !!(t && typeof t.matches === 'function' && t.matches('input, textarea, select, [contenteditable], [contenteditable] *'));
  };
  /* kiwi-ai : ce qui s'y tape vient d'un champ que cette page ne voit pas (assets/kiwi-ai/ui/app.mjs) */
  const blocked = () => !!document.querySelector('kiwi-ai, .kp, .kb-overlay-backdrop, .kiwi-modal, [aria-modal="true"]');

  let armed = 0;
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || typing(e)) { armed = 0; return; }
    const k = String(e.key || '').toLowerCase();
    if (armed && Date.now() - armed < 1200) {
      armed = 0;
      const hit = KEYS.find((x) => x[0] === k);
      if (!hit || blocked()) return;
      /* la seconde touche appartient au « G » : elle ne lance jamais aussi N ou E (ux.js) */
      e.preventDefault(); e.stopImmediatePropagation();
      const el = target(hit[2]);
      if (el) el.click();
      return;
    }
    armed = 0;
    if (k === 'g' && !e.shiftKey && !blocked()) { armed = Date.now(); e.preventDefault(); }
  }, true);

  function kbd(t) { const k = document.createElement('kbd'); k.textContent = t; return k; }
  /* Pied de la recherche : un rappel discret qu'une aide existe. */
  function paletteFoot(foot) {
    if (!foot || foot.querySelector('[data-goto-help]')) return;
    const s = document.createElement('span');
    s.setAttribute('data-goto-help', '');
    s.append(kbd('?'), document.createTextNode(' ' + S().help));
    const count = foot.querySelector('.kp-count');
    foot.insertBefore(s, count || null);
  }
  /* Aide « ? » : la section « Aller à », seulement ce qui répond ici. */
  function overlaySection(list) {
    if (!list || list.querySelector('[data-goto-section]')) return;
    const rows = live();
    if (!rows.length) return;
    const s = S(), frag = document.createDocumentFragment();
    const head = document.createElement('div');
    head.className = 'kb-section-head'; head.setAttribute('data-goto-section', ''); head.textContent = s.goto;
    frag.appendChild(head);
    const grid = document.createElement('div'); grid.className = 'kb-goto';
    frag.appendChild(grid);
    rows.forEach((r) => {
      const row = document.createElement('div'); row.className = 'kb-row';
      const label = document.createElement('div'); label.className = 'kb-label'; label.textContent = s[r.id];
      const keys = document.createElement('div'); keys.className = 'kb-keys';
      keys.append(kbd('G'), document.createTextNode(' ' + s.then + ' '), kbd(r.k.toUpperCase()));
      row.append(label, keys); grid.appendChild(row);
    });
    const general = [...list.querySelectorAll('.kb-section-head')].pop();
    list.insertBefore(frag, general || null);
  }
  function scan(node) {
    if (!node || node.nodeType !== 1) return;
    const foot = node.matches('.kp-foot') ? node : node.querySelector('.kp-foot');
    if (foot) paletteFoot(foot);
    const list = node.querySelector('.kb-overlay .kb-list');
    if (list) overlaySection(list);
  }
  new MutationObserver((muts) => { for (const m of muts) m.addedNodes.forEach(scan); }).observe(document.body, { childList: true });

  window.KiwiGoto = Object.freeze({ keys: () => KEYS.map(([k, id]) => [k, id]), live: () => live().map((x) => [x.k, x.id]) });
})();
