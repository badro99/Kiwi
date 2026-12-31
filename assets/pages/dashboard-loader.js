/* Owner: first-use dashboard dependencies. Exposes KiwiDashboardLoader.load;
 * needs Kiwi.handlers and the hotel owner. Registry order is the ownership record:
 * hotel state/model stay in the shell, UI factories wait for a hotel action. */
(() => {
  'use strict';
  const H = window.Kiwi?.handlers;
  if (!H) return;
  const REGISTRY = Object.freeze({
    workspace: { dependencies: [], scripts: [
      'assets/order-qr.js?v=6',
      'assets/ramadan.js?v=3',
      'assets/catalog-import.js?v=77',
      'assets/past-sales.js?v=7',
      'assets/ai-image-import.js?v=10',
      'assets/menu-scan-reader.js?v=9',
      'assets/menu-scan.js?v=22',
      'assets/salle-scan.js?v=16',
    ] },
    hotel: { dependencies: [], scripts: [
      'assets/hotel/arrivals.js?v=14',
      'assets/hotel/room-board.js?v=6',
      'assets/hotel/folio-actions.js?v=4',
      'assets/hotel/rate-actions.js?v=6',
      'assets/hotel-rates.js?v=2',
      'assets/hotel-folio.js?v=15',
      'assets/hotel-channels.js?v=12',
      'assets/hotel/views.js?v=19',
      'assets/hotel/forecast.js?v=2',
      'assets/hotel/rack-toolbar.js?v=1',
      'assets/hotel/head-actions.js?v=1',
      'assets/hotel/demo-cards.js?v=1',
      'assets/hotel/page-actions.js?v=1',
      'assets/hotel/editors.js?v=30',
      'assets/hotel/rack-sheet.js?v=2',
      'assets/hotel/journal-list.js?v=2',
      'assets/hotel/reception-shift-mount.js?v=4',
      'assets/hotel/tourist-tax-mount.js?v=2',
      'assets/hotel-paper.js?v=4',
    ] },
    groups: { dependencies: ['hotel'], scripts: ['assets/hotel/groups.js?v=12'] },
    economat: { dependencies: ['hotel'], scripts: ['assets/hotel-economat.js?v=70'] },
    /* Paramètres → « Annuaire Kiwi »: the opt-in sheet, fetched on first open. */
    directory: { dependencies: [], scripts: ['assets/directory-optin.js?v=2'] },
    /* « Dépenses » (interrupteur par commerçant) : un module ES, ouvert au premier clic. */
    expenses: { dependencies: [], scripts: ['assets/expenses/index.js?v=65'], module: true },
    /* « Marge réelle » (restaurant, café) : la cascade CA → résultat net, au premier clic. */
    marge: { dependencies: [], scripts: ['assets/marge-reelle.js?v=17'] },
    /* Intégrations → Glovo : le panneau du patron (adresses, carte, fermeture), au premier clic. */
    glovo: { dependencies: [], scripts: ['assets/channel-glovo.js?v=2'] },
    /* Programme de fidélité → « Carte Wallet » : la section se pose dans la fenêtre ouverte. */
    wallet: { dependencies: [], scripts: ['assets/wallet-dashboard.js?v=17', 'assets/loyalty-performance.js?v=1'] },
    /* « Ajouter Karim ? » : les noms tapés à la caisse, proposés au patron après le chargement (le module attend et se tait hors d'une vraie session). */
    tillNewcomers: { dependencies: [], scripts: ['assets/till-newcomers.js?v=5'] },
    /* « G » puis une lettre, et la section « Aller à » de l'aide « ? ». */
    goto: { dependencies: [], scripts: ['assets/shortcuts-goto.js?v=4'] },
    /* Cuisine › la vraie file en lecture seule pour un vrai restaurant (la démo garde son tableau). */
    /* Réservations › acompte reçu et confirmation WhatsApp : attend la page et ne touche à rien avant. */
    reservationsDeposit: { dependencies: [], scripts: ['assets/reservations-deposit.js?v=8'] },
    kitchenLive: { dependencies: [], scripts: ['assets/kitchen-live.js?v=6'] },
    dayShare: { dependencies: [], scripts: ['assets/day-report-share.js?v=2'] },
    kpiDrill: { dependencies: [], scripts: ['assets/kpi-drill.js?v=2'] },
    /* La ligne directe : une vente ou un mouvement de stock s'affiche en une seconde. Attend le code, se tait en démo. */
    live: { dependencies: [], scripts: ['assets/live-socket.js?v=12', 'assets/dashboard-live.js?v=2', 'assets/keep-typing.js?v=2'] },
    /* « Nouveautés » : quinze secondes de vidéo au patron, une fois ; se tait hors d'une vraie session. */
    whatsNew: { dependencies: [], scripts: ['assets/whats-new.js?v=9'] },
    /* PIN 0505 on the demo gate: the keynote-style preview, fetched only when asked for. */
    tease: { dependencies: [], scripts: ['assets/marketing-suite-tease.js?v=2'] },
  });
  const pending = new Map(), scripts = new Map(), ready = new Set();
  function script(url, module) {
    if (scripts.has(url)) return scripts.get(url);
    const request = new Promise((resolve, reject) => {
      const node = document.createElement('script');
      if (module) node.type = 'module';
      node.async = false;
      node.src = url;
      node.onload = resolve;
      node.onerror = () => { node.remove(); scripts.delete(url); reject(new Error('Module indisponible')); };
      document.head.appendChild(node);
    });
    scripts.set(url, request);
    return request;
  }
  function load(name) {
    if (pending.has(name)) return pending.get(name);
    const entry = REGISTRY[name];
    if (!entry) return Promise.reject(new Error('Unknown dashboard owner: ' + name));
    /* Tout demander d'un coup, exécuter dans l'ordre : les 19 fichiers de l'hôtel coûtaient 19 allers-retours. */
    entry.scripts.slice(1).filter(url => !scripts.has(url)).forEach(url => {
      const hint = document.createElement('link');
      hint.rel = entry.module ? 'modulepreload' : 'preload';
      if (!entry.module) hint.as = 'script';
      hint.href = url;
      document.head.appendChild(hint);
    });
    const request = entry.dependencies.reduce((p, dep) => p.then(() => load(dep)), Promise.resolve())
      .then(() => entry.scripts.reduce((p, url) => p.then(() => script(url, entry.module)), Promise.resolve()))
      .then(() => {
        document.dispatchEvent(new Event('kiwi:dashboard-owners-ready'));
        ready.add(name);
      })
      .catch(error => { pending.delete(name); throw error; });
    pending.set(name, request);
    return request;
  }
  window.KiwiDashboardLoader = Object.freeze({ load });
  /* PIN 0505 (demo gate): dashboard.html asks, the tease plays itself once loaded. */
  document.addEventListener('kiwi:marketing-tease', () => { load('tease').catch(() => {}); });
  window.addEventListener('load', () => { load('live').catch(() => {}); load('tillNewcomers').catch(() => {}); load('goto').catch(() => {}); load('kitchenLive').catch(() => {}); load('dayShare').catch(() => {}); load('kpiDrill').catch(() => {}); load('reservationsDeposit').catch(() => {}); load('whatsNew').catch(() => {}); }, { once: true });
  window.addEventListener('click', event => {
    if (ready.has('glovo')) return;
    const card = event.target.closest?.('[data-action="integration-connect"][data-channel="glovo"]');
    if (!card) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    load('glovo').then(() => { if (card.isConnected) card.click(); }, unavailable);
  }, true);
  window.addEventListener('click', () => setTimeout(() => {
    if (!ready.has('wallet') && document.querySelector('.kiwi-modal .loy-preview')) load('wallet').catch(() => {});
  }, 0), true);
  let replaying = false;
  function firstUse(event, target, activate) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return load('workspace').then(() => {
      if (!target.isConnected) return;
      replaying = true;
      try { activate(); } finally { replaying = false; }
    }).catch(unavailable);
  }
  function unavailable() {
    const lang = window.KiwiI18n?.getLang?.() || 'fr';
    const message = {fr:'Chargement impossible. Réessayez.',en:'Unable to load. Please retry.',ar:'تعذر التحميل. حاول مجددا.'};
    window.Kiwi?.toast?.(message[lang] || message.fr, {type:'error'});
  }
  /* The directory row's handler is a stub until directory-optin.js registers the real one. */
  if (!H['settings-directory']) {
    const stub = function () {
      const self = this, args = arguments;
      return load('directory').then(() => {
        if (H['settings-directory'] !== stub) return H['settings-directory'].apply(self, args);
      }, unavailable);
    };
    H['settings-directory'] = stub;
  }
  /* Same for the owner's expenses page: assets/expenses/index.js replaces it. */
  if (!H['nav-expenses']) {
    const stub = function () {
      const self = this, args = arguments, from = window.Kiwi?.activePage;
      return load('expenses').then(() => {
        if (window.Kiwi?.activePage === from && H['nav-expenses'] !== stub) return H['nav-expenses'].apply(self, args);
      }, unavailable);
    };
    H['nav-expenses'] = stub;
  }
  /* « Marge réelle » : assets/marge-reelle.js remplace ce relais par la page. */
  if (!H['nav-marge']) {
    const stub = function () {
      const self = this, args = arguments;
      return load('marge').then(() => {
        if (H['nav-marge'] !== stub) return H['nav-marge'].apply(self, args);
      }, unavailable);
    };
    H['nav-marge'] = stub;
  }
  /* « Cuisine » ouverte avant que kitchen-live.js soit là, ou sans réseau : on l'attend, ou on le dit. restaurant-stations.js
     montrait sinon à un vrai patron sa cuisine de démonstration, des commandes inventées. Le module seul sait si la session
     est vraie : il répond null pour la démo, qui retrouve alors son tableau. */
  if (!H['kds-live']) {
    const stub = () => load('kitchenLive').then(() => {
      if (H['kds-live'] !== stub) return H['kds-live']() || H['nav-kds']();
    }, unavailable);
    H['kds-live'] = stub;
  }
  /* « Ajouter aux dépenses » sur une facture de l'assistant : même chargement. */
  if (!H['expense-from-doc']) {
    const stub = function () {
      const self = this, args = arguments;
      return load('expenses').then(() => {
        if (H['expense-from-doc'] !== stub) return H['expense-from-doc'].apply(self, args);
        return false;
      }, () => false);
    };
    H['expense-from-doc'] = stub;
  }
  window.addEventListener('click', event => {
    if (replaying || ready.has('workspace')) return;
    const target = event.target.closest?.('[data-nav], [data-action], [data-fa-open], [data-kv-action], [data-pds-action="scan-salle"]');
    if (!target) return;
    const nav = target.getAttribute('data-nav');
    const action = target.getAttribute('data-action') || '';
    const optional = target.matches?.('[data-pds-action="scan-salle"]');
    // Eager pages and the date picker keep their synchronous click contract.
    // Only intents owned by the optional workspace graph may be replayed.
    if (!optional && !target.hasAttribute('data-fa-open') && !target.hasAttribute('data-kv-action') && !/^(?:clients-directory|order-qr|mx-import|bqx-import|rmw-menu-scan|scan-salle|past-sales-open)$/.test(action)) return;
    if (['home', 'accueil'].includes(nav) || ['nav-home', 'nav-accueil'].includes(action)) return;
    firstUse(event, target, () => target.click());
  }, true);
  window.addEventListener('submit', event => {
    if (replaying || ready.has('workspace')) return;
    const form = event.target.closest?.('form.hai-input');
    if (form) firstUse(event, form, () => form.requestSubmit());
  }, true);
  const navigation = ['nav-reception', 'nav-chambres', 'nav-sejours', 'nav-menage', 'nav-tarifs', 'nav-hotes', 'nav-folios', 'nav-canaux', 'nav-hotelintel', 'nav-points-vente'];
  for (const name of Object.keys(H).filter(name => name.startsWith('hx-') || navigation.includes(name))) {
    const real = H[name];
    H[name] = function () {
      const self = this, args = arguments;
      const owner = name === 'hx-group-new' || name === 'hx-group-resume' ? 'groups' : 'hotel';
      return ready.has(owner) ? real.apply(self, args) : load(owner).then(() => real.apply(self, args));
    };
  }
  // Late module registration must retain guards that captured the first-use stub.
  for (const name of ['nav-economat', 'eco-sync', 'eco-receive', 'eco-receive-save']) {
    let live, real, forwarding = false;
    function stub() {
      const self = this, args = arguments;
      function forward() {
        if (forwarding) return real?.apply(self, args);
        forwarding = true;
        try { return H[name].apply(self, args); }
        finally { forwarding = false; }
      }
      return load('economat').then(forward);
    }
    live = stub;
    Object.defineProperty(H, name, {
      configurable: true, enumerable: true, get: () => live,
      set(fn) {
        if (document.currentScript?.src === new URL(REGISTRY.economat.scripts[0], document.baseURI).href) {
          real = fn;
          if (live === stub) live = fn;
        } else live = fn;
      },
    });
  }
})();
