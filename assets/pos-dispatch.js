/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · POS DISPATCH · one terminal, every métier.
 * ---------------------------------------------------------------------------
 * The kiwi-caisse PIN screen routes one 4-digit code per vertical:
 *
 *   0000  pressing            Pressing Marshan
 *   0001  écran cuisine (KDS) (built into kiwi-caisse.html)
 *   0002  boutique            Maison Mansour
 *   0003  spa / bien-être     Spa Bahia
 *   0004  hôtel / riad        Riad Yasmina
 *   0005  fast-food / snack   Snack Chamal
 *   0006  boulangerie         Boulangerie Bab Kasbah
 *   0007  pizzeria            Pizzeria La Marsa
 *   0008  traiteur            Traiteur Dar Zellij
 *   0009  food truck          Karavan
 *   0010  épicerie            Épicerie Si Brahim
 *   0011  pharmacie           Pharmacie Ibn Batouta
 *   0012  librairie           Librairie Al Boughaz
 *   0013  fleuriste           Fleurs du Détroit
 *   0014  coiffure            Salon Yasmine
 *   0015  salle de sport      Atlas Fitness
 *   0016  autre activité      Caisse polyvalente
 *   autre → caisse restaurant (Café Atlas) · the main demo, untouched.
 *
 * Each vertical lives in its own pair assets/pos-<id>.{js,css}, lazy-loaded
 * on first unlock (nothing weighs on the restaurant caisse). A vertical
 * module self-registers:
 *
 *   window.KiwiPosDispatch.register({
 *     id: 'boutique',                       // EXACTLY the registry id
 *     greet: { line1: 'Bonjour Salma,', em: 'bienvenue.',
 *              sub: 'Maison Mansour · ouverture boutique' },
 *     mount(rootEl) { ... },                // called ONCE, build the app here
 *     onShow() { ... },                     // optional · every re-unlock
 *     idle() { ... },                       // optional · true when no sale is in progress
 *   });
 *
 * The dispatcher owns the PIN-screen choreography (dot success animation,
 * fade, greeting flash, body classes `is-pos is-pos-<id> is-unlocked`) and
 * the way back: verticals call KiwiPosDispatch.lock() from their own
 * « Verrouiller » button · it clears classes and resets the PIN screen via
 * window.__kiwiPinReset() (exposed by kiwi-caisse.html).
 *
 * Roots are created per vertical as  <div class="vx-screen" id="pos-<id>">
 * (fixed, inset 0, z-index 90 · same layer recipe as the pressing). The
 * vertical styles its own interior with its OWN class prefix and reuses the
 * caisse modal kit (.modal-veil, .modal, .ma-btn, .cash-*, .reader-*) and
 * the shared #toast-stack.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const REGISTRY = {
    /* '0000' n'est PAS un index de tableau canonique · la clé reste une chaîne
     * et Object.entries() garde l'ordre d'insertion. Le pressing est donc un
     * vertical ordinaire, en tête de liste, et non plus une branche codée en
     * dur dans kiwi-caisse.html. */
    '0000': { id: 'pressing',    file: 'pressing-caisse', rev: '146', module: true, deps: [{ file: 'pressing-numbering', rev: '12' }], label: 'Pressing · Pressing Marshan' },
    '0002': { id: 'boutique',    file: 'pos-boutique',    rev: '753', module: true, label: 'Boutique · Maison Mansour' },
    '0003': { id: 'spa',         file: 'pos-spa',         rev: '23', label: 'Spa · Spa Bahia' },
    '0004': { id: 'hotel',       file: 'pos-hotel',       rev: '56', deps: [{ file: 'pos-hotel/stays-board', rev: '12' }], label: 'Hôtel / Riad' },
    '0005': { id: 'fastfood',    file: 'pos-fastfood',    rev: '20', label: 'Fast-food · Snack Chamal' },
    '0006': { id: 'boulangerie', file: 'pos-boulangerie', rev: '16', label: 'Boulangerie · Bab Kasbah' },
    '0007': { id: 'pizzeria',    file: 'pos-pizzeria',    rev: '12', label: 'Pizzeria · La Marsa' },
    '0008': { id: 'traiteur',    file: 'pos-traiteur',    rev: '21', label: 'Traiteur · Dar Zellij' },
    '0009': { id: 'foodtruck',   file: 'pos-foodtruck',   rev: '14', label: 'Food truck · Karavan' },
    '0010': { id: 'epicerie',    file: 'pos-epicerie',    rev: '69', deps: [{ file: 'till-price-list', rev: '8' }, { file: 'pos-epicerie/carnet', rev: '64' }, { file: 'pos-epicerie/kit-2027', rev: '1' }], label: 'Épicerie · Si Brahim' },
    '0011': { id: 'pharmacie',   file: 'pos-pharmacie',   rev: '14', label: 'Pharmacie · Ibn Batouta' },
    '0012': { id: 'librairie',   file: 'pos-librairie',   rev: '23', deps: [{ file: 'money-cents', rev: '8' }, { file: 'librairie-loyalty', rev: '27' }], label: 'Librairie · Al Boughaz' },
    '0013': { id: 'fleuriste',   file: 'pos-fleuriste',   rev: '20', label: 'Fleuriste · Fleurs du Détroit' },
    '0014': { id: 'coiffure',    file: 'pos-coiffure',    rev: '15', label: 'Coiffure · Salon Yasmine' },
    '0015': { id: 'gym',         file: 'pos-gym',         rev: '16', label: 'Salle de sport · Atlas Fitness' },
    '0016': { id: 'autre',       file: 'pos-autre',       rev: '19', label: 'Autre activité · caisse polyvalente' },
    '0017': { id: 'maison',      file: 'pos-maison',      rev: '483', module: true, label: 'Maison · Vogue Home' },
  };

  const apps = {};       /* id → registered spec */
  const mounted = {};    /* id → true once mount() ran */
  const loading = {};    /* file → Promise */
  let current = null;    /* id of the open vertical */
  const pairingKey = (pairing) => String((pairing && (pairing.merchant || pairing.venueId || pairing.id)) || '');
  const readPairedMerchant = () => {
    try {
      if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedMerchant === 'function') {
        return window.KiwiPlatform.pairedMerchant();
      }
      return pairingKey(JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'));
    }
    catch (_) { return ''; }
  };
  let pairedMerchant = readPairedMerchant();

  /* The active specialist till and the owner's dashboard read the same paid
     ledger. When pos-sale finishes a tenant-bound day reconciliation, let the
     métier refresh its native counters without teaching the shared ledger how
     a bakery, truck or pharmacy lays out its screen. */
  document.addEventListener('kiwi-pos-sales-synced', (event) => {
    const detail = (event && event.detail) || {};
    if (!current || detail.vertical !== current) return;
    const spec = apps[current];
    if (!spec) return;
    try {
      if (typeof spec.onSalesSync === 'function') spec.onSalesSync(detail);
      else if (typeof spec.onShow === 'function') spec.onShow();
    } catch (_) {}
  });

  /* A loaded vertical is a long-lived closure: boutique SALES, pressing ORDERS
   * and several catalog maps survive removing their DOM.  Storage is purged by
   * caisse-pairing before this event, but remounting the same script would still
   * expose the previous shop's in-memory objects and its next autosave could put
   * them back.  A merchant change is rare and security-sensitive, so restart the
   * document at that boundary.  A first pairing, or a refresh for the same
   * merchant, stays in place. */
  document.addEventListener('kiwi-paired', (event) => {
    const next = pairingKey(event && event.detail);
    if (pairedMerchant && next && pairedMerchant !== next) {
      try { window.location.reload(); } catch (_) {}
      return;
    }
    if (next) pairedMerchant = next;
  });
  /* Le même changement, fait dans un AUTRE onglet du navigateur : `kiwi-paired`
     ne traverse pas les onglets, `storage` si. Le 28 oct. 2026, une caisse
     boutique ouverte a vendu deux pièces d'Amira Boutique rangées chez Amira
     Cafe : un autre onglet l'avait ré-appairée au café, elle lisait le commerce
     dans le stockage partagé, le catalogue dans sa mémoire. */
  window.addEventListener('storage', () => {
    const next = readPairedMerchant();
    if (pairedMerchant && next && pairedMerchant !== next) { try { window.location.reload(); } catch (_) {} }
  });

  /* ---------- base CSS (the shared screen shell only) ---------- */
  function injectBaseCss() {
    if (document.getElementById('vx-base-css')) return;
    const st = document.createElement('style');
    st.id = 'vx-base-css';
    st.textContent = `
      body.is-pos .shell, body.is-pos .topbar,
      body.is-pos .clockin-screen, body.is-pos .welcome-banner { display: none !important; }
      /* Action confirmations stay above every métier modal and camera overlay. */
      body.is-pos #toast-stack { z-index: 10050; }
      .vx-screen {
        --atlas: #0B6E4F; --riad: #053B2C;
        position: fixed; inset: 0; z-index: 90; display: none;
        background: var(--paper); color: var(--ink); font-family: var(--sans);
      }
      .vx-screen.is-on { display: flex; }
      .kiwi-pos-logo {
        display: block; width: auto; height: 28px;
        pointer-events: none; user-select: none; -webkit-user-drag: none;
      }
      .vx-screen.is-entering { animation: vx-dive 300ms cubic-bezier(0.32, 0.72, 0, 1) both; }
      /* Between an accepted code and a painted till there must never be a bare
         page: the lock is already gone and a blank sheet read as a cheap system
         (owner, 2026-11-23). This sits under the till, carries the logo, and
         only stays visible while a module is still loading. */
      .vx-veil {
        position: fixed; inset: 0; z-index: 89;
        display: flex; align-items: center; justify-content: center;
        background: var(--paper, #F7F5F0); pointer-events: none;
      }
      html[data-skin-2027="till"] .vx-veil { background: var(--k-bg, var(--paper, #F7F5F0)); }
      .vx-veil img { display: block; height: 44px; width: auto; user-select: none; -webkit-user-drag: none; }
      .vx-veil .vx-veil-dark { display: none; }
      html[data-theme="dark"] .vx-veil .vx-veil-light { display: none; }
      html[data-theme="dark"] .vx-veil .vx-veil-dark { display: block; }
      @keyframes vx-dive { from { opacity: 0; transform: scale(1.04); } to { opacity: 1; transform: scale(1); } }
      @media (prefers-reduced-motion: reduce) { .vx-screen.is-entering { animation: none !important; } }
      /* PIN-screen code legend (tap the foot note) */
      .vx-codes {
        position: absolute; left: 50%; bottom: 64px; transform: translateX(-50%);
        width: min(340px, calc(100vw - 32px));
        background: rgba(10, 15, 13, 0.92);
        -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 16px;
        padding: 14px 16px;
        z-index: 5;
        max-height: min(430px, 62vh); overflow-y: auto;
        display: none;
      }
      .vx-codes.is-open { display: block; animation: vx-codes-in 200ms ease-out; }
      @keyframes vx-codes-in { from { opacity: 0; transform: translate(-50%, 6px); } to { opacity: 1; transform: translate(-50%, 0); } }
      .vx-codes-title {
        font-family: var(--mono); font-size: 10px; font-weight: 600;
        letter-spacing: 0.1em; text-transform: uppercase;
        color: rgba(255,255,255,0.55); margin-bottom: 9px;
      }
      .vx-code-row { display: flex; align-items: baseline; gap: 12px; padding: 4.5px 0; }
      .vx-code-row b { font-family: var(--mono); font-size: 12.5px; font-weight: 600; color: #7DF2B0; flex: 0 0 40px; }
      .vx-code-row span { font-size: 12px; color: rgba(255,255,255,0.85); }
      .vx-code-row.mut span, .vx-code-row.mut b { color: rgba(255,255,255,0.5); }
      .pin-foot { cursor: pointer; }
    `;
    document.head.appendChild(st);
  }

  /* ---------- lazy loading ---------- */
  /* A vertical may list classic scripts it needs first (`deps`), in order. */
  function loadDep(dep) {
    const key = `dep:${dep.file}`;
    if (!loading[key]) {
      loading[key] = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = `assets/${dep.file}.js?v=${encodeURIComponent(dep.rev)}`;
        el.onload = resolve;
        el.onerror = () => { delete loading[key]; el.remove(); reject(new Error(`assets/${dep.file}.js introuvable`)); };
        document.head.appendChild(el);
      });
    }
    return loading[key];
  }
  /* Every file is asked for at once and still runs in its order: a grocery till
     waited for four round trips before its first line of code. */
  function askAhead(entry) {
    const ask = (href, as) => {
      const el = document.createElement('link');
      el.rel = as ? 'preload' : 'modulepreload';
      if (as) el.as = as;
      el.href = href;
      document.head.appendChild(el);
    };
    const rev = entry.rev ? `?v=${encodeURIComponent(entry.rev)}` : '';
    entry.deps.slice(1).forEach((dep) => ask(`assets/${dep.file}.js?v=${encodeURIComponent(dep.rev)}`, 'script'));
    ask(`assets/${entry.file}.css${rev}`, 'style');
    ask(`assets/${entry.file}.js${rev}`, entry.module ? '' : 'script');
  }
  /* « Espèces reçues » : ce qu'on tape remplace le montant proposé, dans tous les métiers. */
  const EVERY_TILL = { deps: [{ file: 'caisse/cash-typing', rev: '2' }] };
  function ensureLoaded(entry) {
    if (apps[entry.id]) return Promise.resolve();
    EVERY_TILL.deps.forEach((dep) => loadDep(dep).catch(() => {}));
    if (loading[entry.file]) return loading[entry.file];
    let sc = null, link = null;
    const start = () => new Promise((resolve, reject) => {
      const rev = entry.rev ? `?v=${encodeURIComponent(entry.rev)}` : '';
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `assets/${entry.file}.css${rev}`;
      document.head.appendChild(link);
      sc = document.createElement('script');
      if (entry.module) sc.type = 'module';
      sc.src = `assets/${entry.file}.js${rev}`;
      sc.onload = () => (apps[entry.id] ? resolve() : reject(new Error(`${entry.file}.js loaded but never registered "${entry.id}"`)));
      sc.onerror = () => reject(new Error(`assets/${entry.file}.js introuvable`));
      document.head.appendChild(sc);
    });
    /* Without deps the tag is created at once; with deps, once they are in. */
    if (entry.deps && entry.deps.length) askAhead(entry);
    loading[entry.file] = entry.deps && entry.deps.length
      ? entry.deps.reduce((chain, dep) => chain.then(() => loadDep(dep)), Promise.resolve()).then(start)
      : start();
    /* Ticket #0021 · a failed load must not poison the cache: drop the
     * rejected promise and its dead tags so the next unlock retries cleanly
     * instead of looping on the same rejection until full reload. */
    loading[entry.file].catch(() => {
      delete loading[entry.file];
      try { if (sc && sc.parentNode) sc.parentNode.removeChild(sc); } catch (_) {}
      try { if (link && link.parentNode) link.parentNode.removeChild(link); } catch (_) {}
    });
    return loading[entry.file];
  }

  function rootFor(id) {
    let el = document.getElementById(`pos-${id}`);
    if (!el) {
      el = document.createElement('div');
      el.className = 'vx-screen';
      el.id = `pos-${id}`;
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    return el;
  }

  function toast(msg, tone) {
    if (typeof window.KiwiCaisseToast === 'function') { window.KiwiCaisseToast(msg, tone); return; }
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const lower = String(msg || '').toLowerCase();
    const kind = /refus|erreur|illisible|impossible|requis/.test(lower) ? 'danger' : /d'abord|attention|déjà|scannez/.test(lower) ? 'warn' : 'success';
    const el = document.createElement('div');
    el.className = `toast is-${kind}`;
    el.setAttribute('role', kind === 'danger' ? 'alert' : 'status');
    const copy = document.createElement('span'); copy.className = 'toast-copy';
    const title = document.createElement('span'); title.className = 'toast-title'; title.textContent = msg;
    copy.appendChild(title); el.appendChild(copy);
    stack.appendChild(el);
    setTimeout(() => el.classList.add('fade'), 2200);
    setTimeout(() => el.remove(), 2480);
  }

  /* ---------- unlock / lock choreography (mirrors the pressing) ---------- */
  function showVeil() {
    if (document.getElementById('vx-veil')) return;
    const v = document.createElement('div');
    v.id = 'vx-veil'; v.className = 'vx-veil'; v.setAttribute('aria-hidden', 'true');
    v.innerHTML = '<img class="vx-veil-light" src="assets/kiwi-newlogo.svg" alt="" draggable="false"><img class="vx-veil-dark" src="assets/kiwi-newlogo-inverse.svg" alt="" draggable="false">';
    document.body.appendChild(v);
  }
  function dropVeil() { const v = document.getElementById('vx-veil'); if (v) v.remove(); }

  function unlock(pin) {
    const entry = REGISTRY[pin];
    if (!entry) return;
    const pinScreen = document.getElementById('pin-screen');
    /* A paired till's lock (staff pad or the 2027 pad) is already hidden when
       it calls us: no pad to fade out, so the till opens at once. Only the
       demo pad still on screen keeps its 220 / 380 ms exit. */
    const pinUp = !!(pinScreen && pinScreen.isConnected && getComputedStyle(pinScreen).display !== 'none');
    const later = (fn, ms) => (pinUp ? setTimeout(fn, ms) : fn());
    showVeil();
    document.querySelectorAll('#pin-dots .pin-dot').forEach((d, i) =>
      setTimeout(() => d.classList.add('is-success'), i * 40));

    const ready = ensureLoaded(entry).catch((err) => {
      /* Le métier ne se charge pas : souvent des fichiers d'avant gardés sous
         les adresses neuves (Santos Rabat, 15 déc. 2026). La caisse vide son
         cache et recharge, une fois par 10 min au plus et jamais hors ligne
         (assets/till-repair.js). */
      try { window.dispatchEvent(new CustomEvent('kiwi:till-repair', { detail: { reason: 'module ' + entry.file + ' : ' + (err && err.message), auto: true } })); } catch (_) {}
      /* module missing (not built yet / bad path): be honest, reset the PIN */
      setTimeout(() => {
        dropVeil();
        toast('La caisse n’a pas pu s’ouvrir · vérifiez la connexion, puis réessayez', 'danger');
        if (typeof window.__kiwiPinReset === 'function') window.__kiwiPinReset();
        document.querySelectorAll('#pin-dots .pin-dot').forEach((d) => d.classList.remove('is-success'));
      }, 500);
      return Promise.reject(err);
    });

    later(() => {
      ready.then(() => {
        if (pinScreen && pinUp) pinScreen.classList.add('is-leaving');
        document.body.classList.add('is-pos', `is-pos-${entry.id}`, 'is-unlocked');
      }).catch(() => {});
    }, 220);

    later(() => {
      ready.then(() => {
        if (pinScreen) pinScreen.style.display = 'none';
        entryFlash(apps[entry.id], (instant) => show(entry.id, instant));
      }).catch(() => {});
    }, 380);
  }

  function pvPaired() {
    try {
      if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedVenue === 'function') {
        return window.KiwiPlatform.pairedVenue();
      }
      return JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
    } catch (_) { return null; }
  }
  function escGreet(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  function entryFlash(spec, done) {
    const g = document.createElement('div');
    g.className = 'kiwi-greet';
    g.setAttribute('aria-hidden', 'true');
    const greet = spec.greet || {};
    /* Real / paired store → the unlock flash must not name a demo employee
       ("Bonjour Salma / Reda") or a demo venue ("Maison Mansour · …"). Show
       a neutral greeting, subtitled with the real store name when we have it.
       Local demo (unpaired localhost) keeps the full flavoured greeting.

       Unless we know WHO just unlocked: the staff code they entered names them
       (assets/caisse-pairing.js → window.KiwiStaff), and greeting the actual
       person is the whole point of asking for a personal code. That beats both
       the neutral real-store line and the demo's hardcoded cast. */
    const p = pvPaired();
    const real = !!p || (window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal());
    const me = window.KiwiStaff || null;
    const who = me && (me.first || me.name);
    /* Once per person and business day (5 h), like the dashboard: a vendeuse
       unlocks the till dozens of times a day and a 2 s hello each time was
       waiting, not welcome. Every later unlock goes straight to the till. */
    const day = new Date(Date.now() - 5 * 3600e3), dayKey = day.getFullYear() + '-' + (day.getMonth() + 1) + '-' + day.getDate();
    const seenKey = String((p && (p.merchant || p.slug)) || '') + '|' + String(who || '').toLowerCase();
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem('kiwiTillGreetedDay') || '{}') || {}; } catch (_) {}
    if (seen[seenKey] === dayKey) { done(true); return; }
    try { seen = { [seenKey]: dayKey, ...Object.fromEntries(Object.entries(seen).filter(([k, v]) => k !== seenKey && v === dayKey)) }; localStorage.setItem('kiwiTillGreetedDay', JSON.stringify(seen)); } catch (_) {}
    const line1 = who ? ('Bonjour ' + escGreet(who) + ',')
      : (real ? 'Bonjour,' : (greet.line1 || 'Bonjour,'));
    const sub   = real ? (p && p.name ? escGreet(p.name) : '') : (greet.sub || '');
    g.innerHTML = `<div class="kiwi-greet-inner">
      <h1>${line1} <em>${greet.em || 'bienvenue.'}</em></h1>
      <div class="kiwi-greet-sub">${sub}</div>
    </div>`;
    document.body.appendChild(g);
    requestAnimationFrame(() => { g.classList.add('is-visible'); g.setAttribute('aria-hidden', 'false'); });
    let gone = false;
    const go = () => { if (gone) return; gone = true; g.classList.remove('is-visible'); done(); };
    g.addEventListener('click', go);   // a tap skips it
    setTimeout(go, 900);
    setTimeout(() => g.remove(), 1300);
  }

  function show(id, instant) {
    const spec = apps[id];
    const root = rootFor(id);
    if (!mounted[id]) {
      mounted[id] = true;
      try { spec.mount(root); }
      catch (e) {
        toast('La caisse ne s’est pas affichée en entier · rechargez la page', 'danger');
        setTimeout(() => { throw e; });   // la cause part au journal des erreurs, pas sous les yeux du caissier
      }
    } else if (typeof spec.onShow === 'function') {
      try { spec.onShow(); } catch (e) {}
    }
    /* « Rafraîchir » se pose ici, une fois, pour tous les métiers : chaque
     * module a son pied de rail avec son propre préfixe, mais tous ont un
     * #xx-lock, et c'est tout ce dont le bouton a besoin pour se ranger au bon
     * endroit et au bon format (assets/caisse-refresh.js). */
    try { if (window.KiwiCaisseRefresh) window.KiwiCaisseRefresh.mount(root); } catch (e) {}
    /* Kiwi Équipe serves every trade; expose its tenant-bound clocking code in
       every paired specialist caisse, beside the other shared rail actions. */
    try { if (window.KiwiCaisseAttendanceCode) window.KiwiCaisseAttendanceCode.mount(root); } catch (e) {}
    /* « Réimprimer » se pose au même endroit et pour la même raison : le rouleau
     * bourre sur les seize métiers, pas seulement au restaurant. Il connaît le
     * métier ouvert · c'est ce qui lui dit quel journal lire
     * (assets/pos-reprint.js). Absent sur la démo, qui n'encaisse rien. */
    try { if (window.KiwiPosReprint) window.KiwiPosReprint.mount(root, id); } catch (e) {}
    /* The trade's planning/follow-up boards are the SAME tenant document as
       the owner dashboard. The POS keeps its native service-time engine; this
       compact bridge only adds the shared operational context. */
    try { if (window.KiwiPosWorkspaces) window.KiwiPosWorkspaces.mount(root, id); } catch (e) {}
    /* Product-led métiers keep their specialist checkout, and gain an additive
       continuous-scan lane backed by the same catalog/stock/sales truth. */
    try { if (window.KiwiRetailScan && window.KiwiRetailScan.eligible(id)) window.KiwiRetailScan.mount(root, id); } catch (e) {}
    /* Fast operational trades use the same durable automatic print queue as
       the restaurant. Keep printer setup visible inside their native rail. */
    try { if (window.KiwiFoodProductionPrint && KiwiFoodProductionPrint.eligible(id)) KiwiFoodProductionPrint.install(root, id); } catch (e) {}
    /* Visual-only restaurant-level chrome. Run last so the shared refresh,
       reprint and operational-workspace controls are present before the rail
       is classified. Their original nodes and handlers remain untouched. */
    try { if (window.KiwiCaisseDna) window.KiwiCaisseDna.enhance(root, id); } catch (e) {}
    current = id;
    /* Boutique AND maison own a richer multi-day SALES journal and already
       import the tenant feed for returns. The shared day reconciler is for
       specialist modules that use KiwiPosSale as their settled-sale ledger.
       Activating it for a module that never records to it hands the till a
       second, permanently empty day journal beside its real one — two answers
       to "what did this counter take today", one of them always zero. Maison
       was in exactly that position: it reads KiwiPosSale.refMatcher for
       returns, but settles into its own SALES/KiwiDayReport. */
    try { if (id !== 'boutique' && id !== 'maison' && window.KiwiPosSale && window.KiwiPosSale.activate) window.KiwiPosSale.activate(id); } catch (e) {}
    /* Already greeted today: the till is simply there, no fade from nothing. */
    root.classList.add('is-on');
    root.setAttribute('aria-hidden', 'false');
    if (instant) dropVeil();
    else {
      root.classList.add('is-entering');
      setTimeout(() => { root.classList.remove('is-entering'); dropVeil(); }, 340);
    }
    if (window.lucide) try { window.lucide.createIcons(); } catch (e) {}
  }

  function lock() {
    if (current) {
      const root = document.getElementById(`pos-${current}`);
      if (root) {
        root.classList.remove('is-on');
        root.setAttribute('aria-hidden', 'true');
        root.querySelectorAll('.modal-veil.is-open').forEach((v) => v.classList.remove('is-open'));
      }
      document.body.classList.remove(`is-pos-${current}`);
      current = null;
    }
    try { if (window.KiwiPosSale && window.KiwiPosSale.deactivate) window.KiwiPosSale.deactivate(); } catch (e) {}
    dropVeil();
    document.body.classList.remove('is-pos', 'is-unlocked');
    if (typeof window.__kiwiPinReset === 'function') window.__kiwiPinReset();
    toast('Terminal verrouillé');
  }

  /* ---------- PIN-screen legend (tap the foot note for all codes) ---------- */
  function initLegend() {
    // On the hosted app (demos off) never advertise the demo code list · a real
    // merchant only ever pairs their own store. Local keeps the full legend.
    if (window.KiwiEnv && window.KiwiEnv.demosAllowed === false) return;
    const pinScreen = document.getElementById('pin-screen');
    const foot = pinScreen && pinScreen.querySelector('.pin-foot');
    if (!foot) return;
    const panel = document.createElement('div');
    panel.className = 'vx-codes';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Codes de la démo');
    panel.innerHTML = `
      <div class="vx-codes-title">Codes de la démo, un métier par code</div>
      ${Object.entries(REGISTRY)
          .concat([['0001', { label: 'Écran cuisine (station KDS)' }]])
          .sort((a, b) => (a[0] < b[0] ? -1 : 1))
          .map(([pin, e]) => `<div class="vx-code-row"><b>${pin}</b><span>${e.label}</span></div>`).join('')}
      <div class="vx-code-row mut"><b>····</b><span>Tout autre code → caisse restaurant (Café Atlas)</span></div>`;
    pinScreen.appendChild(panel);
    foot.addEventListener('click', () => panel.classList.toggle('is-open'));
  }

  function boot() {
    injectBaseCss();
    initLegend();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Boot a vertical by its id (e.g. 'boutique', 'spa', 'gym') rather than its demo
  // PIN · used by the pairing module to open a paired store's matching register.
  function unlockById(id) {
    for (const pin in REGISTRY) { if (REGISTRY[pin].id === id) return unlock(pin); }
  }

  // Redessiner le métier ouvert avec des données fraîchement arrivées. onShow()
  // est déjà le geste « on revient sur cet écran » ; personne d'autre n'a besoin
  // de savoir quel module est ouvert.
  function repaint() {
    if (!current) return false;
    const spec = apps[current];
    if (!spec || typeof spec.onShow !== 'function') return false;
    try { spec.onShow(); return true; } catch (e) { return false; }
  }

  // Rien en cours dans le métier ouvert ? true / false, ou null quand le métier
  // ne sait pas le dire (pas d'idle() dans sa fiche) : till-auto-update.js
  // n'y recharge alors qu'après un long temps sans geste.
  function idle() {
    if (!current) return null;
    const spec = apps[current];
    if (!spec || typeof spec.idle !== 'function') return null;
    try { return !!spec.idle(); } catch (e) { return false; }
  }

  window.KiwiPosDispatch = {
    has: (pin) => !!REGISTRY[pin],
    idle,
    unlock,
    unlockById,
    lock,
    repaint,
    current: () => current,
    register(spec) {
      if (!spec || !spec.id || typeof spec.mount !== 'function') {
        throw new Error('KiwiPosDispatch.register: spec {id, mount()} requis');
      }
      const had = apps[spec.id];
      apps[spec.id] = spec;
      /* Un métier ne s'exécute qu'une fois par page. Une seconde déclaration =
         deux copies du module sous deux adresses : des fichiers d'avant gardés
         sous les adresses neuves après un déploiement (Santos Rabat, 15 déc.
         2026, caisse vide deux heures). La caisse vide son cache et recharge
         (assets/till-repair.js ; une fois par 10 min, jamais hors ligne). */
      if (had && had !== spec) {
        const reason = 'deux copies de ' + spec.id;
        try { window.dispatchEvent(new CustomEvent('kiwi:till-repair', { detail: { reason, auto: true } })); } catch (_) {}
        window.KiwiPosDispatch.repairWanted = reason;   // till-repair.js pas encore chargé : il la reprendra
      }
    },
    registry: REGISTRY,
  };
})();
