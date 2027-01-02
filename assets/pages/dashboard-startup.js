/* Les fichiers du tableau de bord, en deux vagues et dans un seul ordre.
 *
 * Une première visite en 4G attendait 330 fichiers (4 Mo, 4,9 s) avant que le code puisse ouvrir
 * l'accueil, qui se dessine à l'identique avec le tiers (mesuré le 23 déc. 2026, un fichier retiré
 * à la fois, cinq métiers). L'écran de code et l'accueil passent devant : des scripts `defer`
 * ordinaires, exécutés avant DOMContentLoaded. Les pages, les tiroirs et l'assistant gardent leur
 * place dans dashboard.html et dans la liste ci-dessous, mais en `type="kiwi/later"` : le navigateur
 * n'y touche pas, la seconde vague (plus bas) les exécute dans ce même ordre, page déjà ouverte.
 *
 * Pour un nouveau fichier : `kiwi/later`, sauf si l'accueil ou l'écran de code le lit avant qu'on ait
 * touché quoi que ce soit (tools/dashboard-second-wave-browser-test.mjs le dit). Les outils facultatifs
 * restent dans pages/dashboard-loader.js, au premier clic. */
(() => {
  'use strict';
  if (document.readyState !== 'loading') throw new Error('Dashboard startup requires the HTML parser');
  const later = (url, module) => '<script type="kiwi/later"' + (module ? ' data-module' : '') + ' data-src="' + url + '"><\/script>';
  if (document.currentScript?.dataset.startup === 'menu') {
    const menuScripts = [
      'assets/menu-catalog/state.js?v=38',
      'assets/menu-catalog/modifiers.js?v=8',
      'assets/menu-catalog/formulas.js?v=3',
      'assets/menu-catalog/item-editor.js?v=11',
      'assets/menu-catalog/media.js?v=3',
      'assets/menu-catalog/availability.js?v=3',
      'assets/menu-catalog.js?v=55',
    ];
    document.write(menuScripts.map(url => later(url)).join('\n'));
    return;
  }
  const scripts = [
    'assets/starter-copy.js?v=3',
    'assets/pages-pro-office.js?v=63',
    'assets/pages-pro.js?v=2391',
    'assets/inventory-rows.js?v=1',
    'assets/pages-pro-boutique.js?v=336',
    'assets/inventory-scan.js?v=1',
    'assets/owner-approvals.js?v=6',
    'assets/boutique-stock-correct.js?v=6',
    'assets/boutique-categories-view.js?v=18',
    'assets/pages-pro-spa-starter.js?v=32',
    'assets/sale-method-fix.js?v=2',
    'assets/sale-sheet.js?v=11',
    'assets/restaurant-units.js?v=2',
    'assets/stock-identity.js?v=4',
    'assets/menu-nutrition.js?v=4',
    'assets/restaurant-recipes.js?v=38',
    'assets/menu-option-stock.js?v=4',
    'assets/menu-i18n.js?v=12',
    'assets/kiwi-select.js?v=5',
    'assets/food-trade-settings.js?v=4',
    'assets/menu-promos.js?v=32',
    'assets/menu-promos-dashboard.js?v=15',
    'assets/menu-promos-studio.js?v=8',
    'assets/restaurant-menu/strings.js?v=46',
    'assets/restaurant-menu/recipes.js?v=29',
    'assets/restaurant-menu/styles.js?v=30',
    'assets/restaurant-menu/fiche.js?v=5',
    'assets/restaurant-menu/packs.js?v=2',
    'assets/restaurant-menu-workspace.js?v=179',
    'assets/sold-insights.js?v=55',
    'assets/boutique-promos-dashboard.js?v=79',
    'assets/day-report.js?v=116',
    'assets/day-report-archive.js?v=7',
    'assets/plan-request.js?v=2',
    'assets/z-reconciliation.js?v=48',
    'assets/kiwi-chime.js?v=7',
    'assets/notifications-feed.js?v=25',
    'assets/search-records.js?v=3',
    'assets/month-report.js?v=20',
    'assets/day-report-export.js?v=39',
    'assets/day-report-conflicts.js?v=3',
    'assets/day-report-spend.js?v=3',
    'assets/cash-gaps.js?v=6',
    'assets/day-report-dash.js?v=107',
    'assets/day-report-refused.js?v=2',
    'assets/stock/strings.js?v=44',
    'assets/stock/state.js?v=19',
    'assets/stock.js?v=253',
    'assets/catalog-workspace.js?v=9',
    'assets/planning-core.js?v=17',
    'assets/team/catalog.js?v=2',
    'assets/team.js?v=398',
    'assets/team/profile-ui.js?v=71',
    'assets/team-hours.js?v=72',
    'assets/team/job-labels.js?v=5',
    'assets/cancellation-history.js?v=4',
    'assets/cash-sessions.js?v=19',
    'assets/weather.js?v=1',
    'assets/briefing-rules.js?v=11',
    'assets/briefing-persistence.js?v=27',
    'assets/briefing.js?v=59',
    'assets/simple-food-cost.js?v=33',
    'assets/finance.js?v=33',
    'assets/margin-steps-view.js?v=11',
    'assets/delivery.js?v=36',
    'assets/production-action-guard.js?v=13',
    'assets/staff-roles.js?v=8',
    'assets/help-centre.js?v=10',
    'assets/account-plan.js?v=7',
    'assets/account-usage.js?v=3',
    'assets/account.js?v=51',
    'assets/account-actions.js?v=6',
    'assets/data-export.js?v=1',
    'assets/booking-share.js?v=4',
    'assets/design-2026.js?v=2',
    'assets/design-vexel-layout.js?v=2121',
    'assets/kpi-picker.js?v=5',
    'assets/liquid-glass.js?v=2',
    'assets/hotel/bills.js?v=4',
    'assets/hotel-language.js?v=28',
    'assets/hotel-housekeeping.js?v=3',
    'assets/hotel/model.js?v=13',
    'assets/hotel.js?v=128',
    'assets/agent-doc-followup.js?v=2',
    'assets/kiwi-ai/host.js?v=78',
    'assets/packaging-setup.js?v=29',
    'assets/team/advances.js?v=2',
    'assets/lock-till.js?v=4',
  ];
  /* Ce avec quoi l'accueil se dessine. */
  const FIRST = new Set([
    'assets/owner-approvals.js',
    'assets/stock-identity.js',
    'assets/day-report.js',
    'assets/z-reconciliation.js',
    'assets/kiwi-chime.js',
    'assets/notifications-feed.js',
    'assets/cancellation-history.js',
    'assets/cash-sessions.js',
    'assets/weather.js',
    'assets/briefing-rules.js',
    'assets/briefing-persistence.js',
    'assets/briefing.js',
    'assets/delivery.js',
    'assets/account-plan.js',
    'assets/design-2026.js',
    'assets/design-vexel-layout.js',
    'assets/kpi-picker.js',
    'assets/liquid-glass.js',
    'assets/lock-till.js',
  ]);
  const MODULES = ['assets/team.js', 'assets/team-hours.js'];
  document.write(scripts.map((url) => {
    const file = url.split('?')[0];
    if (!FIRST.has(file)) return later(url, MODULES.includes(file));
    return '<script src="' + url + '" defer' + (file === 'assets/design-vexel-layout.js' ? '' : ' fetchpriority="low"') + '><\/script>';
  }).join('\n'));

  if (typeof Document === 'undefined') return;   // les outils lisent la liste sans navigateur (tools/dashboard-dependencies.cjs)

  /* ── La seconde vague ──────────────────────────────────────────────────────────────────────────
   * Ce qu'elle garantit :
   *   · la même chronologie qu'avant : tous les fichiers, puis DOMContentLoaded pour ceux qui
   *     l'attendent encore, puis `load` pour TOUT LE MONDE (première vague comprise : venues.js,
   *     merchant-config.js et view-link.js y posent leurs derniers branchements), dans l'ordre des
   *     inscriptions, et `readyState` ne dit « complete » qu'à ce moment ;
   *   · un doigt posé trop tôt attend, puis joue : jamais une ancienne page, jamais rien ;
   *   · rien ne s'exécute entre le premier chiffre du code et les chiffres de l'accueil.
   * Tant qu'elle court, <html> porte data-kiwi-later ; à la fin part kiwi:dashboard-owners-ready. */
  const html = document.documentElement, listen = EventTarget.prototype.addEventListener;
  const AHEAD = 32, CHUNK = 8;   // fichiers demandés d'avance, fichiers exécutés d'affilée
  const HOLD = 4000;             // la porte s'ouvre en moins d'une seconde ; au-delà (code faux, réseau), on reprend
  const WAIT = { fr: 'Encore une seconde, la page arrive.', en: 'One second, the page is on its way.', ar: 'لحظة، الصفحة تُفتح.' };
  /* La coque du tableau de bord attend ; l'écran de code, le bonjour, l'installation et les fenêtres, non.
     Le menu et la barre du bas sont nommés : sur un téléphone, mobile-nav.js les sort de .app.
     FREE : ce que la première vague fait seule, du bouton jusqu'au résultat. */
  const SHELL = '.app, .sidebar, .kw-tabbar, .kw-capsule, #kcl-chip';
  const TOUCH = 'a, button, [role="button"], [role="tab"], [role="menuitem"], [data-action], [data-nav], [data-kpi], [tabindex="0"]';
  const FREE = '.kw-hamburger, .kw-topbar-brand, [data-kw-tab="menu"], [data-kw-tab="accueil"], [data-action="toggle-theme"], [data-action="date-range"], [data-action="open-date-picker"], [data-action="rev-compare"], [data-action="customize-kpi"], .dr-popover, [data-dash-more-toggle], [data-briefing-reset], [data-oppo-dismiss], [data-pwa-install], [data-pwa-dismiss], .merchant-logout, .skip-link';
  const queued = { DOMContentLoaded: [], load: [] };
  let queue = [], ready = false, held = 0, resume = null, hurry = false, wanted = null, replaying = false;

  const divert = (target, type, now) => {
    target.addEventListener = function (name, fn, options) {
      if (name === type && fn && now()) { queued[type].push([target, fn]); return undefined; }
      return listen.call(target, name, fn, options);
    };
  };
  /* Un MessageChannel : un écouteur natif par inscrit, donc les promesses de l'un passent avant le
     suivant et une erreur n'arrête personne, comme pour le vrai événement. */
  const announce = (type, then) => {
    const { port1, port2 } = new MessageChannel(), event = new Event(type);
    queued[type].splice(0).forEach(([target, fn]) => port1.addEventListener('message', () => (typeof fn === 'function' ? fn.call(target, event) : fn.handleEvent(event))));
    port1.addEventListener('message', () => { port1.close(); then(); });
    port1.start();
    port2.postMessage(0);
  };

  const ahead = () => {
    const upto = hurry ? queue.length : Math.min(queue.length, AHEAD);
    for (let i = 0; i < upto; i++) {
      const tag = queue[i];
      if (tag.kiwiAsked) continue;
      tag.kiwiAsked = true;
      const link = document.createElement('link');
      if (tag.hasAttribute('data-module')) link.rel = 'modulepreload';
      else { link.rel = 'preload'; link.as = 'script'; }
      link.setAttribute('fetchpriority', 'low');
      link.href = tag.getAttribute('data-src');
      document.head.appendChild(link);
    }
  };
  const run = (tag, then) => {
    const script = document.createElement('script');
    if (tag.hasAttribute('data-module')) script.type = 'module';
    script.async = false;
    script.src = tag.getAttribute('data-src');
    script.onload = () => then(true);
    script.onerror = () => { script.remove(); then(false); };
    document.head.appendChild(script);
  };
  /* Un fichier perdu en route est redemandé une fois ; un `defer` perdu, lui, manquait à la page. */
  const again = (lost, then) => { if (lost.length) run(lost.shift(), () => again(lost, then)); else then(); };
  const breathe = () => {
    if (hurry || document.hidden) pump();
    else if (window.requestIdleCallback) requestIdleCallback(pump, { timeout: 120 });
    else setTimeout(pump, 16);
  };
  function pump() {
    if (held && !hurry) { resume = pump; return; }
    if (!queue.length) { announce('DOMContentLoaded', finish); return; }
    const part = queue.splice(0, hurry ? queue.length : CHUNK), lost = [];
    let left = part.length;
    ahead();
    part.forEach((tag) => run(tag, (ok) => {
      if (!ok) lost.push(tag);
      left -= 1;
      if (!left) again(lost, breathe);
    }));
  }
  const finish = () => {
    delete window.addEventListener;
    delete document.addEventListener;
    delete document.readyState;
    announce('load', () => {
      ready = true;
      html.removeAttribute('data-kiwi-later');
      ['click', 'submit', 'keydown', 'input'].forEach((type) => window.removeEventListener(type, onUser, true));
      document.dispatchEvent(new Event('kiwi:dashboard-owners-ready'));
      if (wanted) wanted();
    });
  };

  /* Se taire pendant que la porte s'ouvre. */
  const hold = () => { if (!hurry) { clearTimeout(held); held = setTimeout(release, HOLD); } };
  const release = () => {
    clearTimeout(held);
    held = 0;
    const go = resume;
    resume = null;
    if (go) go();
  };

  /* Le doigt posé trop tôt. Le dernier compte : deux tapes sur « Stock » ouvrent Stock une fois. */
  const same = (el) => {
    if (el.isConnected) return el;
    const mark = ['data-action', 'data-nav', 'data-kw-tab', 'data-kpi', 'data-arg'].filter((name) => el.hasAttribute(name))
      .map((name) => '[' + name + '="' + CSS.escape(el.getAttribute(name)) + '"]').join('');
    return mark ? document.querySelector(mark) : null;
  };
  const want = (el, play) => {
    if (wanted) wanted(true);
    hurry = true;
    const note = setTimeout(() => {
      el.setAttribute('aria-busy', 'true');
      document.dispatchEvent(new CustomEvent('kiwi:dashboard-wait', { detail: WAIT[html.lang] || WAIT.fr }));   // assets/ux.js l'affiche
    }, 900);
    wanted = (dropped) => {
      wanted = null;
      clearTimeout(note);
      el.removeAttribute('aria-busy');
      const now = !dropped && same(el);
      if (!now) return;
      replaying = true;
      try { play(now); } finally { replaying = false; }
    };
    ahead();
    release();
  };
  function onUser(e) {
    const el = e.target instanceof Element ? e.target : null;
    if (replaying || ready || !el) return;
    if (e.type === 'input') { if (el.closest('[data-kiwi-lock]')) hold(); return; }
    let play = null, who = el;
    if (e.type === 'keydown') {
      /* La recherche (⌘K, ⌘J, « / » hors d'un champ) mène à des pages : elle attend aussi. */
      const { key, metaKey, ctrlKey } = e, command = metaKey || ctrlKey;
      if (command ? !/^[kj]$/i.test(key) : key !== '/' || el.matches('input, textarea')) return;
      play = () => document.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey, ctrlKey, bubbles: true, cancelable: true }));
      who = document.body;
    } else if (e.type === 'submit') {
      if (!el.closest('.app')) return;
      play = (form) => form.requestSubmit();
    } else {
      who = el.closest(TOUCH);
      if (!who || !who.closest(SHELL) || who.closest(FREE)) return;
      play = (now) => now.click();
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    want(who, play);
  }

  html.setAttribute('data-kiwi-later', '');
  const state = Object.getOwnPropertyDescriptor(Document.prototype, 'readyState').get;
  Object.defineProperty(document, 'readyState', { configurable: true, get() { const s = state.call(document); return s === 'complete' ? 'interactive' : s; } });
  let parsed = false;
  divert(window, 'load', () => true);
  divert(document, 'DOMContentLoaded', () => parsed);
  ['click', 'submit', 'keydown', 'input'].forEach((type) => listen.call(window, type, onUser, true));
  listen.call(window, 'kiwi:server-unlocked', hold);
  listen.call(window, 'kiwi:dashboard-unlocked', () => requestAnimationFrame(() => requestAnimationFrame(release)));
  listen.call(document, 'DOMContentLoaded', () => {
    queue = Array.from(document.querySelectorAll('script[type="kiwi/later"]'));
    /* Des chiffres déjà tapés : la porte est en train de s'ouvrir. */
    if (document.querySelector('[data-kiwi-lock] [data-kiwi-pin-input]')?.value) hold();
    /* Après la première image ; un onglet ouvert derrière un autre n'en peint aucune. */
    let started = false;
    const start = () => { if (!started) { started = parsed = true; ahead(); breathe(); } };
    requestAnimationFrame(start);
    setTimeout(start, 300);
  }, { once: true });
})();
