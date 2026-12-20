/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · VENUE STORE — window.KiwiStore
 * ---------------------------------------------------------------------------
 * One reusable per-venue persistence engine. Every operational feature that a
 * store owner configures (menu, floor plan, stock, services, promotions,
 * returns, clients, reservations…) gets its own namespaced, per-venue,
 * cross-tab-synced localStorage record through this — the SAME shape the
 * boutique catalogue proved (assets/boutique-catalog.js), generalised so we
 * stop hand-copying persistence logic per feature.
 *
 * Key format:  kiwi:<feature>:v1:<venueId>
 *   e.g.  kiwi:menu:v1:v1a2b3c   ·   kiwi:floorplan:v1:cafeAtlas
 *
 * A newly created (custom) store starts EMPTY: define()'s blank() shape.
 * A demo store can be pre-seeded via opts.seedFor(venueId). The dashboard and
 * the caisse both resolve the SAME venueId → the SAME key → one brain: a sale
 * rung up on the caisse and an edit made on the dashboard hit one record and
 * both surfaces re-render (same-tab via subscribe(), cross-tab via `storage`).
 *
 * ── ONE BROWSER, THOUGH ────────────────────────────────────────────────────
 * "Both surfaces" meant both surfaces OF THE SAME BROWSER. Every record here
 * was localStorage and nothing else, so a merchant who opened the dashboard on
 * a second device — or in a private window, or after clearing the cache — found
 * their carte, their roster and their loyalty programme gone. `opts.cloud` gives
 * a feature a server copy through assets/cloud-doc.js, which carries the three
 * rules the boutique inventory proved: never lose data on a network failure,
 * never overwrite the other device, never push before hydrating.
 *
 * The server key is deliberately NOT this venueId. venues.js mints it from the
 * clock on creation ('v' + Date.now()) and from the slug on adoption
 * ('v-' + slug), so two browsers of the same merchant never agree on it — a
 * server copy filed under it would be read back by nobody. cloud-doc.js keys on
 * slugMerchant(store name) instead, which the caisse, the dashboard and the
 * server all compute identically, and translates between the two. Local storage
 * is untouched: every existing read site still finds its record where it was.
 *
 * Load me AFTER cloud-doc.js and BEFORE any module that calls KiwiStore.define().
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const PREFIX = 'kiwi:';
  const VER = 'v1';
  /* God Mode shows every client under the same transient id, 'scoped'. One
   * key per feature for all of them meant two operator tabs on two different
   * clients shared a single local record: on 2026-09-26 an edit in Amira
   * Café's tab landed in that record, Pasta Corner's tab published it as its
   * own, and Pasta Corner's menu, costs, recipes and reservations were
   * replaced by Amira's. The scoped record is therefore filed under the
   * client's server slug. An unknown slug gets its own inert bucket. */
  function scopedSlug() {
    try {
      const KV = window.KiwiVenue;
      const d = KV && KV.getVenueData && KV.getVenueData('scoped');
      return d && d.id === 'scoped' && d.slug ? String(d.slug).trim() : '';
    } catch (e) { return ''; }
  }
  const storageId = (venueId) => venueId === 'scoped' ? 'scoped@' + (scopedSlug() || '-') : venueId;
  const keyFor = (feature, venueId) => PREFIX + feature + ':' + VER + ':' + storageId(venueId);
  const KEY_RE = /^kiwi:([^:]+):v1:(.+)$/;

  const subs = Object.create(null); // feature -> Set<fn(venueId)>

  function rawGet(feature, venueId) {
    const key = keyFor(feature, venueId);
    try { const r = held[key] ? held[key].text : localStorage.getItem(key); return r ? JSON.parse(r) : null; }
    catch (e) { return null; }
  }

  /* ── THE WRITE THAT DID NOT FIT ─────────────────────────────────────────────
   * setItem throws when the browser's storage is full. The error used to be
   * swallowed: the page re-read the OLD record, the mirror published it as if it
   * were the edit, and the screen said « Enregistré » (2026-12-20). A record
   * that does not fit now stays here, in memory, and reads go through it: the
   * page shows the edit, and the edit is what leaves for the server. `edit` =
   * someone typed it and neither this device nor the server has it yet, which is
   * the only case the merchant is told about. */
  const held = Object.create(null);     // storage key -> { text, edit, cloud, feature, vid }
  const owners = Object.create(null);   // feature -> its define() handle's mirror
  function put(key, text) {
    const write = () => { localStorage.setItem(key, text); return true; }, guard = window.KiwiCloudDoc && window.KiwiCloudDoc._storage;
    try { return guard && guard.strict ? guard.strict(write) : write(); } catch (e) { return false; }
  }
  function rawSet(feature, venueId, obj, edit) {
    const key = keyFor(feature, venueId), was = held[key];
    let text;
    try { text = JSON.stringify(obj); } catch (e) { return false; }
    if (text === undefined) text = 'null';
    if (put(key, text)) { delete held[key]; if (was) warn(); return true; }
    held[key] = { text, edit: !!edit || !!(was && was.edit), cloud: !!owners[feature], feature, vid: venueId };
    if (edit) { hushSaved(); warn(); }
    /* storage-relief.js makes room. Not cloud-doc.js's revision marks: without its
     * mark, an old copy passes for news and is merged back over the server's. */
    try { window.dispatchEvent(new CustomEvent('kiwi:storage-full', { detail: { key: key.slice(0, 80) } })); } catch (e) {}
    return false;
  }
  /* Room was made (assets/printer/storage-relief.js): put away what fits. A
   * record whose store is not the one on screen waits: its « modified » mark is
   * the mirror's, and the mirror only speaks for the active store. */
  window.addEventListener('kiwi:storage-relieved', () => {
    Object.keys(held).forEach((key) => {
      const h = held[key], o = owners[h.feature];
      if (o && (!o.speaksFor(h.vid) || !o.keepMark())) return;   // its « modified » mark first: without it the record would pass for sent
      if (!put(key, h.text)) { if (o) o.keepMark(true); return; }
      delete held[key];
      if (o) o.stored();
    });
    warn();
  });
  const LOST = {
    fr: ['Stockage de cet appareil plein : la modification n’y est pas enregistrée.', ' Gardez cette page ouverte pendant son envoi à Kiwi.', ' Elle disparaîtra si vous fermez cette page.'],
    en: ['This device’s storage is full: the change is not saved on it.', ' Keep this page open while it is sent to Kiwi.', ' It will be lost if you close this page.'],
    ar: ['ذاكرة هذا الجهاز ممتلئة: لم يُحفظ التعديل عليه.', ' أبقِ هذه الصفحة مفتوحة إلى أن يصل إلى Kiwi.', ' سيضيع إن أغلقت هذه الصفحة.'],
  };
  /* One entry per edit that neither this device nor the server has: true when a mirror is
   * sending it. cloud-doc.js holds the records of the modules that store their own. */
  const unsent = () => Object.keys(held).filter((key) => held[key].edit).map((key) => held[key].cloud)
    .concat(window.KiwiCloudDoc && window.KiwiCloudDoc._storage ? window.KiwiCloudDoc._storage.unsent() : []);
  window.addEventListener('kiwi:copy-held', (e) => { if (e.detail && e.detail.typed) hushSaved(); warn(); });
  let banner = null;
  function warn() {
    try {
      const waiting = unsent();
      if (!waiting.length || !document.body) { if (banner) banner.remove(); banner = null; return; }
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'kiwi-unkept';
        banner.setAttribute('role', 'alert');
        banner.style.cssText = 'position:fixed;z-index:2147483000;inset-inline:16px;bottom:calc(84px + env(safe-area-inset-bottom,0px));margin-inline:auto;max-width:520px;padding:14px 18px;border-radius:14px;background:var(--ink,#0A0F0D);color:var(--paper,#F7F5F0);font:500 14px/1.45 "Inter Tight","IBM Plex Sans Arabic",sans-serif;text-align:start;box-shadow:0 12px 32px rgba(10,15,13,.28);pointer-events:none';
        document.body.appendChild(banner);
      }
      const t = LOST[String(document.documentElement.lang || '').slice(0, 2)] || LOST.fr;
      banner.textContent = t[0] + (waiting.every(Boolean) ? t[1] : t[2]);
    } catch (e) {}
  }
  /* The screen that just wrote says « Enregistré » in the same breath: the toast
   * (assets/interactive.js) stays quiet while this mark is up. Each till has its
   * own toast function, but they all add to the one #toast-stack: a success added
   * there meanwhile is taken out before it paints. Errors and notices stay. */
  const DONE = /enregistr|sauvegard|ajout|modifi|supprim|créé|à jour|\b(saved|added|updated|deleted|created)\b|تم |حُفظ/i;
  const NOT_DONE = /\b(non|pas|not|impossible|échec|erreur|refus|failed|error)|لم |تعذ/i;
  let hushTimer = 0, quiet = null;
  function hushSaved() {
    try {
      const root = document.documentElement, stack = document.getElementById('toast-stack');
      root.setAttribute('data-kiwi-unkept', '');
      if (stack && !quiet) {
        quiet = new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => {
          const text = String(n.textContent || ''), kind = String(n.className || '');
          if (/is-success/.test(kind) || (!/is-/.test(kind) && DONE.test(text) && !NOT_DONE.test(text))) n.remove();
        })));
        quiet.observe(stack, { childList: true });
      }
      clearTimeout(hushTimer);
      hushTimer = setTimeout(() => { root.removeAttribute('data-kiwi-unkept'); if (quiet) quiet.disconnect(); quiet = null; }, 1500);
    } catch (e) {}
  }
  window.addEventListener('beforeunload', (e) => {
    if (!unsent().length) return;
    e.preventDefault(); e.returnValue = '';
  });
  function notify(feature, venueId) {
    const set = subs[feature];
    if (!set) return;
    set.forEach((fn) => { try { fn(venueId); } catch (e) {} });
  }
  function subscribe(feature, fn) {
    (subs[feature] || (subs[feature] = new Set())).add(fn);
    return () => { try { subs[feature].delete(fn); } catch (e) {} };
  }

  // Cross-tab: a write in another tab (e.g. the caisse) → notify this tab's
  // subscribers for that feature so the open page re-renders live.
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key.indexOf(PREFIX) !== 0) return;
    const m = e.key.match(KEY_RE);
    if (!m) return;
    if (held[e.key] && !held[e.key].edit) delete held[e.key];   // the other tab's copy fitted, and is newer than ours
    /* Another tab's God Mode client is not this tab's store: never hand its
     * change to our subscribers, who would publish it under our slug. */
    if (m[2] === 'scoped' || m[2].indexOf('scoped@') === 0) {
      if (m[2] !== storageId('scoped') || m[2] === 'scoped@-') return;
      return notify(m[1], 'scoped');
    }
    notify(m[1], m[2]);
  });

  /* La caisse ne charge pas venues.js — délibérément : le moteur de venues pèse
   * cent mille jetons pour un terminal qui n'en sert qu'une. Sans lui,
   * currentVenue() rendait null : TOUT magasin par venue y lisait un document
   * vide sous `kiwi:<feature>:v1:null` et abandonnait ses écritures. Les
   * recettes saisies au tableau de bord n'existaient donc pas à la caisse, et
   * une vente sortait l'argent sans sortir la marchandise.
   * L'appairage porte déjà l'identité du magasin ; on la prend, le slug
   * commerçant d'abord — le seul identifiant que deux appareils du même
   * commerçant calculent pareil, et celui sous lequel cloud-doc.js range la
   * copie serveur, si bien que le document rejoint celui du tableau de bord dès
   * le premier bind. assets/vertical-state.js portait déjà ce contournement
   * pour son seul enregistrement ; il vaut pour tous. */
  function pairedId() {
    try {
      if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedMerchant === 'function') {
        const pm = window.KiwiPlatform.pairedMerchant();
        if (pm) return pm;
      }
      const P = window.KiwiCaissePairing;
      const p = (window.KiwiPlatform && window.KiwiPlatform.pairedVenue && window.KiwiPlatform.pairedVenue())
        || (P && P.pairedVenue && P.pairedVenue())
        || JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
      const id = p && (p.merchant || p.venueId || p.id);
      return id ? String(id) : null;
    } catch (e) { return null; }
  }

  // The active store id — the one identifier that lines dashboard ↔ caisse up.
  function currentVenue() {
    const KV = window.KiwiVenue;
    if (!KV) return pairedId();
    const d = KV.getCurrentVenueData && KV.getCurrentVenueData();
    return (d && d.id) || (KV.getVenue && KV.getVenue()) || null;
  }

  function shallowEmpty(d) {
    if (!d || typeof d !== 'object') return true;
    return Object.keys(d).every((k) => {
      const v = d[k];
      if (v == null) return true;
      if (Array.isArray(v)) return v.length === 0;
      if (typeof v === 'object') return Object.keys(v).length === 0;
      return false; // a scalar (e.g. a seq counter) doesn't count as "content"… handled by isEmpty override
    });
  }

  /* Define a per-venue store for one feature and get a small bound handle.
   *   opts.blank()        → the empty shape for a brand-new store (required-ish; defaults to {})
   *   opts.seedFor(vid)   → demo seed for a specific venue, or null → blank (optional)
   *   opts.example(vid)   → a starter template loaded on demand ("Charger un exemple") (optional)
   *   opts.isEmpty(data)  → bool override for the empty check (optional)
   *   opts.cloud          → true (or a feature name) to mirror this record to the
   *                         server, so it survives this browser. The name must be
   *                         listed in FEATURES (functions/api/store.js) — an
   *                         unknown one is refused there and the record simply
   *                         stays local, which is the fail-soft we want.
   *   opts.merge(a, b)    → conflict resolution when two devices both wrote (a =
   *                         ours, b = the server's). Defaults to a union that
   *                         favours this device but drops nothing (optional).
   * Every handle method resolves the venue from the argument, else the active one. */
  function define(feature, opts) {
    opts = opts || {};
    const blank = opts.blank || (() => ({}));
    const resolve = (vid) => vid || currentVenue();
    const empty = (d) => (opts.isEmpty ? !!opts.isEmpty(d) : shallowEmpty(d));

    /* ── the server copy ────────────────────────────────────────────────────
     * `active` is the venue this handle last touched. It is NOT always
     * currentVenue(): clients-store.js addresses its records by an explicit book
     * id, and on the caisse there is no venue engine at all. Tracking what was
     * actually read or written is the only thing true on every surface. */
    const cloudName = opts.cloud === true ? feature : (typeof opts.cloud === 'string' ? opts.cloud : '');
    const carried = Object.create(null);   // slugs whose orphan sweep already ran
    const bound = Object.create(null);     // venue ids already handed to the mirror
    let doc = null;
    let active = null;
    if (cloudName) owners[feature] = { speaksFor: (vid) => vid === (active || currentVenue()), stored: () => { if (doc) doc.stored(); }, keepMark: (undo) => !doc || doc.keepMark(undo) };

    function cloudDoc() {
      if (!cloudName || doc || !window.KiwiCloudDoc) return doc;
      doc = window.KiwiCloudDoc.attach({
        feature: cloudName,
        slug: () => window.KiwiCloudDoc.slugFor(active || currentVenue()),
        // rawGet, not read(): read() materialises a seed, and the mirror must be
        // able to see a genuinely absent record as absent.
        read: () => rawGet(feature, active || currentVenue()) || blank(),
        write: (d) => {
          const vid = active || currentVenue();
          if (!vid) return;
          rawSet(feature, vid, d);
          notify(feature, vid);          // the open page re-renders with the server's copy
        },
        durable: () => !held[keyFor(feature, active || currentVenue())],
        onHeldSent: () => { const h = held[keyFor(feature, active || currentVenue())]; if (h) { h.edit = false; warn(); } },
        merge: opts.merge, serverWins: !!opts.serverWins, // un réglage : sans saisie locale en attente, la copie serveur fait foi
        isEmpty: (d) => empty(d),
        // Le serveur a refusé la copie (document hors bornes) : la fonctionnalité
        // doit pouvoir le dire au commerçant plutôt que de le laisser croire que
        // son réglage a suivi sur ses autres appareils.
        onRefused: opts.onRefused,
        onPullError: opts.onPullError,
        /* Sous quel nom CE navigateur range la copie que read()/write() touchent.
         * Le dashboard dit `v-amira-boutique`, la caisse dit `amira-boutique` : un
         * même magasin, deux enregistrements locaux. Le miroir a besoin de le
         * savoir pour ne pas leur donner un signet de révision commun — sinon
         * l'un des deux se croit à jour en portant la version de l'autre (voir
         * LE SIGNET DE RÉVISION dans cloud-doc.js). */
        localKey: () => active || currentVenue() || '',
      });
      return doc;
    }

    /* First contact with a store in this page: recover anything left orphaned
     * under an older venue id for the SAME store, then read the server copy. */
    function cloudBind(vid) {
      if (!cloudName || !window.KiwiCloudDoc) return;
      // read() runs on every render (a client list, a menu repaint), so this is
      // a hot path. Once a store is bound there is nothing left to decide.
      if (bound[vid]) return;
      const slug = window.KiwiCloudDoc.slugFor(vid);
      if (!slug) return;                                   // demo / not a real store
      if (!carried[slug]) {
        carried[slug] = 1;
        window.KiwiCloudDoc.carryForward(feature, vid, slug, (raw) => {
          try { return !empty(JSON.parse(raw || 'null')); } catch (e) { return false; }
        });
      }
      const c = cloudDoc();
      if (!c) return;                      // cloud-doc.js absent → stays local
      bound[vid] = 1;
      c.bind();
    }

    function read(vid) {
      vid = resolve(vid);
      if (!vid) return blank();
      active = vid;
      // Asynchronous on purpose: read() hands back what this browser has right
      // now, and the page re-renders through notify() when the copy lands.
      if (cloudName && !bound[vid]) setTimeout(() => cloudBind(vid), 0);
      let d = rawGet(feature, vid);
      if (d == null) {
        d = (opts.seedFor && opts.seedFor(vid)) || blank();
        rawSet(feature, vid, d); // materialise so the record is stable on first read
      }
      return d;
    }
    function write(vid, data) {
      vid = resolve(vid);
      if (!vid) return data;
      active = vid;
      rawSet(feature, vid, data, true); // the local write stays synchronous: no
      notify(feature, vid);            // surface ever waits on the network
      if (cloudName) { cloudBind(vid); const c = cloudDoc(); if (c) c.push(); }
      return data;
    }

    return {
      feature,
      venue: resolve,
      key: (vid) => keyFor(feature, resolve(vid)),
      get: (vid) => read(vid),
      set: (data, vid) => write(vid, data),
      // fn receives the (mutable) data; return a value to replace it, or mutate in place.
      update(fn, vid) {
        vid = resolve(vid);
        const d = read(vid);
        const n = fn(d);
        return write(vid, n === undefined ? d : n);
      },
      subscribe: (fn) => subscribe(feature, fn),
      loadExample(vid) {
        vid = resolve(vid);
        const ex = opts.example && opts.example(vid);
        if (ex) write(vid, ex);
        return ex || null;
      },
      clear(vid) { return write(vid, blank()); },
      isEmpty(vid) { return empty(read(vid)); },
      hasData(vid) { return !empty(read(vid)); },
      /* The server copy, for a surface that needs to act on it directly:
       * .cloud().pull() to re-read now, .cloud().flush() to send a pending
       * change immediately. Null when this feature has no `opts.cloud`. */
      cloud: () => cloudDoc(),
    };
  }

  window.KiwiStore = {
    key: keyFor,
    get: rawGet,
    set: (f, v, o) => { rawSet(f, v, o, true); notify(f, v); },
    subscribe,
    currentVenue,
    define,
    /* The store's server identity — the slug, never the venueId. Exposed so a
     * surface outside this engine (team.js) resolves it exactly the same way. */
    slugFor: (vid) => (window.KiwiCloudDoc ? window.KiwiCloudDoc.slugFor(vid || currentVenue()) : ''),
  };
})();
