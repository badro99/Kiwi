import {} from './live-link/queue-store.js?v=38';
import {} from './live-link/sale-identity.js?v=4'; import {} from './live-link/recovery-loader.js?v=3';
import { keptLedger } from './live-link/kept-ledger.js?v=7';
/* Kiwi Live Link — le pont ventes ↔ serveur (Cloudflare Pages Functions + D1).
 *
 * ALLUMÉ dès qu'il s'agit d'un vrai commerçant (KiwiEnv.isReal()), comme le
 * stock, le carnet client et la carte. Éteint en démonstration locale, où les
 * ventes fabriquées ne doivent atteindre aucun serveur. `kiwiLive = '0'` refuse
 * explicitement, `'1'` et `?live=1` forcent. Quand c'est allumé :
 *   • the CAISSE POSTs every confirmed sale to  /api/sale
 *   • the SERVEUR POSTs every settled table (card · cash · split) to  /api/sale
 *   • the DASHBOARD polls  /api/feed  and pushes what it gets into KiwiSales, so
 *     a sale rung on a till appears in the owner's real numbers — hero, objectif,
 *     KPI band, revenue chart, transactions feed — on whatever device they are on.
 *
 * This module paints no surface of its own (beyond a toast). It is a pump: sales
 * out on the till, sales in on the dashboard.
 *
 * Getting there without a refresh takes three things, all here:
 *   1. an OFFLINE QUEUE on the till, so a sale survives a WiFi drop and is
 *      retried — idempotently — until D1 confirms it;
 *   2. a LOCAL PING (BroadcastChannel + a localStorage key) so a dashboard open
 *      in the same browser polls the instant a sale is rung, instead of waiting;
 *   3. an adaptive poll, 2.5..60 s on screen, paused hidden, and an immediate
 *      poll on every wake-up (tab focus, bfcache restore, network back, ping).
 *
 * Same-origin fetch carries the passcode-gate cookie, so it works behind the
 * Cloudflare edge gate. Vanilla, no dependencies. The simulated dashboard feed is
 * left untouched, so the demo still works with the flag off.
 */
(function () {
  'use strict';

  var LS = 'kiwiLive';

  // ?live=1 or ?op=1 (operator view) both turn the live feed on.
  function urlFlag() { try { return /[?&](?:live=1|op=1)(?:&|$)/.test(location.search); } catch (_) { return false; } }
  function opMode() { try { return /[?&]op=1(?:&|$)/.test(location.search); } catch (_) { return false; } }

  /* Le même verrou que partout ailleurs : hébergé ⇒ toujours vrai (les démos
     sont une facilité de localhost), en local ⇒ seulement avec une vraie
     session. C'est ce qui empêche une vente de démonstration de partir sous le
     locataire partagé « cafe-atlas ». */
  function realEnv() {
    try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); }
    catch (_) { return false; }
  }

  /* ALLUMÉ par défaut chez un vrai commerçant, comme le stock, les clients et la
   * carte : sans envoi, le journal du comptoir ne quitterait pas le navigateur,
   * et un iPad remplacé ou un stockage effacé emporterait le chiffre d'affaires.
   * Le refus explicite reste possible et prioritaire (`kiwiLive = '0'`). */
  function on() {
    try {
      if (urlFlag()) { localStorage.setItem(LS, '1'); return true; }
      var v = localStorage.getItem(LS);
      if (v === '1') return true;
      if (v === '0') {
        /* Un « 0 » resté dans le stockage ne doit jamais couper en silence les
         * ventes d'un vrai commerçant : ni la caisse ni le serveur n'en disent
         * rien, et le chiffre d'affaires reste dans l'onglet. Chez un vrai
         * commerçant (session réelle, ou caisse appairée à un magasin) le refus
         * est ignoré et effacé ; il ne vaut que pour une démonstration locale. */
        var pv = null;
        try { pv = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); } catch (_) { console.warn("[live-link] on failed"); }
        if (realEnv() || (pv && pv.merchant)) {
          try { localStorage.removeItem(LS); } catch (_) { console.warn("[live-link] on failed"); }
          try {
            if (window.KiwiReportError) window.KiwiReportError(new Error('kiwiLive=0 ignoré chez un vrai commerçant'), 'live:stale_off_flag_ignored');
          } catch (_) { console.warn("[live-link] on failed"); }
          return true;
        }
        return false;
      }
      return realEnv();
    } catch (_) { return urlFlag(); }
  }
  // slugMerchant() twin (functions/auth/_lib.js): "MixMax Test" → "mixmax-test".
  // Lets a real dashboard derive its OWN live-feed tenant from the signed-in
  // identity instead of guessing.
  function slugify(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  /* Pin the active tenant, preserving whatever was pinned before it — ONCE, the
   * first time the value actually changes. Modules that need to find data filed
   * under the previous (account-derived) slug read kiwiLiveMerchantPrev; they
   * load after this one, so by the time they run the live value has already been
   * rewritten and snapshotting it themselves is too late. */
  /* Faux tant que /api/me n'a pas confirmé que ce navigateur a le droit de
     regarder le magasin nommé dans l'adresse. Voir merchant() ci-dessous. */
  var scopeConfirmed = false;
  function pin(v) {
    try {
      var cur = localStorage.getItem('kiwiLiveMerchant');
      if (cur && cur !== v && localStorage.getItem('kiwiLiveMerchantPrev') == null) {
        localStorage.setItem('kiwiLiveMerchantPrev', cur);
      }
      localStorage.setItem('kiwiLiveMerchant', v);
    } catch (_) { console.warn("[live-link] pin failed"); }
  }
  // Which tenant this dashboard is showing. Priority: an explicit ?merchant= (the
  // operator's "Ouvrir dashboard", pinned to localStorage) → the ACTIVE STORE's own
  // slug → the signed-in account's slug (from KiwiMe) → a paired till's store.
  // A REAL dashboard must NEVER fall back to the shared 'cafe-atlas' demo tenant —
  // that made a brand-new store poll another merchant's feed (P1). Unknown-yet real
  // session ⇒ '' (polls nothing until identity resolves); only the local demo keeps
  // 'cafe-atlas'.
  function merchant() {
    try {
      /* Le paramètre d'adresse répond pour CETTE page ; il ne s'ÉPINGLE qu'une
       * fois /api/me d'accord (confirmScope, appelé par identity.js). Épinglé
       * d'office, il faisait basculer kiwiLiveMerchant — donc le locataire sous
       * lequel les ventes remontent — au premier chargement d'une adresse
       * portant le slug d'un autre commerce, et durablement. Même raison
       * qu'assets/merchant-config.js, où c'est écrit en long. */
      var q = new URLSearchParams(location.search).get('merchant');
      if (q) { if (scopeConfirmed) pin(q); return q; }
      // The ACTIVE STORE owns the tenant, not the account. One account can hold
      // several stores (a boutique and a restaurant), and each has its own till,
      // its own feed and its own money — but KiwiMe.business is a single
      // account-level name, so deriving from it pointed every store on the account
      // at ONE feed: a sale rung up on the boutique till surfaced in the
      // restaurant's "Encaissé aujourd'hui". Use the venue's stable identity:
      // server-restored stores carry merchant_config.merchant as their slug,
      // and renaming a store must never move its feed or the shared tenant pin.
      // Falls through on the caisse (no KiwiVenue) and on demo venues.
      var vd = null;
      try {
        var KV = window.KiwiVenue;
        if (KV && KV.isCustom && KV.isCustom() && KV.getCurrentVenueData) vd = KV.getCurrentVenueData();
      } catch (_) { console.warn("[live-link] merchant failed"); }
      if (vd && vd.name) {
        var vs = realEnv() && !opMode()
          ? (vd.slug || (KV.slugOf && KV.slugOf()) || slugify(vd.name))
          : slugify(vd.name);
        if (vs) { pin(vs); return vs; }
      }
      // No store yet (fresh account, identity resolved but onboarding unfinished) —
      // the account name is the best answer, and heals a stale pin a previous
      // SAME-account test left behind (e.g. 'vix'), which F1's account-switch purge
      // can't reach. The caisse has no KiwiMe, so it falls through to the pinned
      // slug its pairing set.
      var me = window.KiwiMe;
      if (me && me.business) {
        var s = slugify(me.business);
        if (s) { pin(s); return s; }
      }
      // A PAIRED till owns its tenant: redeeming a code bound this device to that
      // store, and the caisse has no KiwiMe to derive from. This is the caisse's
      // real answer — and it is account-scoped (kiwiPairedVenue is purged on an
      // account switch), so it can never be another merchant's leftover.
      try {
        if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedMerchant === 'function') {
          var pm = window.KiwiPlatform.pairedMerchant();
          if (pm) return pm;
        }
        var pv = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
        if (pv && pv.merchant) return pv.merchant;
      } catch (_) { console.warn("[live-link] merchant failed"); }
      /* La caisse épingle son magasin une fois (assets/till-tenant.js). Sans
       * ça il ne restait que kiwiLiveMerchant, tout en bas : un global que le
       * tableau de bord déplace, et qui postait les ventes de la boutique sous
       * le café du même compte. Tant que la question n'a pas de réponse, on ne
       * poste rien plutôt que chez le voisin. */
      try {
        if (!window.KiwiVenue) {
          var tsd = JSON.parse(localStorage.getItem('kiwiTillStore') || 'null');
          if (tsd && tsd.slug) return tsd.slug;
          if (tsd && tsd.pending) return '';
        }
      } catch (_) { console.warn("[live-link] merchant failed"); }
      /* The employee portal has neither KiwiMe (owner identity) nor a paired
       * till. Its authenticated login pins the exact store here. This value is
       * only routing metadata: /api/sale independently verifies the signed
       * employee cookie, live Team membership, service role and open shift, so
       * changing localStorage cannot grant access to another merchant. */
      try {
        var employeeMerchant = String(localStorage.getItem('kiwiEmployeeMerchant') || '').trim();
        if (employeeMerchant) return employeeMerchant;
      } catch (_) { console.warn("[live-link] merchant failed"); }
      var real = false;
      try { real = !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { console.warn("[live-link] merchant failed"); }
      // A real session whose identity has NOT resolved yet polls NOTHING. The old
      // fallback to a bare kiwiLiveMerchant pin was a cross-tenant leak: the feed
      // poll starts at boot, before /api/me answers, so a pin left by a PREVIOUS
      // account in this browser made the new merchant ingest the previous
      // merchant's sales into its own KPIs (observed: a foreign 189 MAD sale in a
      // brand-new store). Identity resolves a tick later and the poll self-heals.
      if (real) return '';
      return localStorage.getItem('kiwiLiveMerchant') || 'cafe-atlas';
    } catch (_) { return ''; }
  }

  /* Le toast d'une vente, dans la langue du patron et au centime près : une
   * vente de 12,50 MAD s'annonçait « 13 MAD », en français pour tout le monde. */
  var SALE_COPY = {
    fr: { sale: 'Vente encaissée', refund: 'Remboursement enregistré', live: 'en direct', other: 'Vente',
      methods: { cash: 'Espèces', card: 'Carte', acompte: 'Acompte réservation', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'Partagée', credit: 'Crédit client', delivery: 'Livraison · à recevoir' } },
    en: { sale: 'Sale received', refund: 'Refund recorded', live: 'live', other: 'Sale',
      methods: { cash: 'Cash', card: 'Card', acompte: 'Booking deposit', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'Split', credit: 'Customer credit', delivery: 'Delivery · to collect' } },
    ar: { sale: 'تم تحصيل بيع', refund: 'تم تسجيل استرداد', live: 'مباشر', other: 'بيع',
      methods: { cash: 'نقدا', card: 'بطاقة', acompte: 'عربون الحجز', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'دفع مقسم', credit: 'رصيد الزبون', delivery: 'توصيل · للتحصيل' } }
  };
  function fmtMAD(n) {
    try { if (window.KiwiNumber && window.KiwiNumber.amount) return window.KiwiNumber.amount(n); } catch (_) { console.warn("[live-link] fmtMAD failed"); }
    var c = Math.round(Number(n) * 100) || 0;
    return (c / 100).toFixed(c % 100 ? 2 : 0);
  }

  // Tiny DOM helper — no innerHTML anywhere (safe by construction).
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ─── the instant local channel (same browser, cross-tab) ───
   * A till and a dashboard open in the SAME browser must not wait for a poll. The
   * client book already felt instant because KiwiStore fires a `storage` event on
   * every write; a sale only ever travelled through the timed poll, which is
   * exactly why a new client appeared at once and the sale that created it did
   * not. So ringing a sale now also drops a ping every other tab hears
   * immediately — BroadcastChannel where it exists, a localStorage key everywhere
   * else — and the receiving dashboard polls AT ONCE.
   *
   * The ping carries NO sale data on purpose: the server stays the single source
   * of truth, the ping only says "look now". So a tab can never inject a sale
   * into another tab's totals, and nothing can be double-counted. */
  var PING_KEY = 'kiwiSalePing';
  var chan = null;
  try { if (window.BroadcastChannel) chan = new BroadcastChannel('kiwi-live'); } catch (_) { console.warn("[live-link] el failed"); }
  function requestWake() {
    try { document.dispatchEvent(new CustomEvent('kiwi:request-wake')); } catch (_) { console.warn("[live-link] requestWake failed"); }
  }
  try {
    if (chan) chan.addEventListener('message', requestWake);
    window.addEventListener('storage', function (e) { if (e && e.key === PING_KEY) requestWake(); });
  } catch (_) { console.warn("[live-link] requestWake failed"); }
  function pingLocal() {
    try { localStorage.setItem(PING_KEY, Date.now() + ':' + Math.random().toString(36).slice(2)); } catch (_) { console.warn("[live-link] pingLocal failed"); }
    try { if (chan) chan.postMessage('sale'); } catch (_) { console.warn("[live-link] pingLocal failed"); }
  }
  function canonicalSaleId(merchantId, requested) {
    try { return saleAliases.get(merchantId, requested); }
    catch (_) { return requested; }
  }
  function moneySignal(body, state, status, serverId) {
    if (!body || !body.id) return;
    if (state === 'accepted' && body.kind !== 'refund' && body.merchant) {
      try { localStorage.setItem('kiwi:sale-ack:' + body.merchant, String(Date.now())); } catch (_) { console.warn("[live-link] moneySignal failed"); }
    }
    if (state === 'accepted' && body.kind !== 'refund' && serverId && serverId !== body.id) {
      try { saleAliases.set(body.merchant, body.id, serverId); } catch (_) { console.warn("[live-link] moneySignal failed"); }
    }
    try {
      window.dispatchEvent(new CustomEvent('kiwi:money-sync', { detail: {
        id: String(body.id), kind: body.kind === 'refund' ? 'refund' : 'sale',
        state: String(state || ''), status: Number(status) || 0,
        serverId: String(serverId || body.id),
      } }));
    } catch (_) { console.warn("[live-link] moneySignal failed"); }
  }

  /* ─── caisse → server, with an offline queue ───
   * WiFi in a boutique drops. A sale that failed to reach D1 used to be lost for
   * good ("best-effort; offline queue is a later phase") and the owner's
   * dashboard silently under-counted the day. Every sale now carries a stable id
   * and waits in the IndexedDB outbox until the server confirms it, then retries
   * on reconnect and on every feed poll. Legacy browsers retain the original
   * localStorage fallback. That id is the row's PRIMARY KEY and
   * /api/sale does INSERT OR IGNORE, so retrying after a lost response can never
   * write the same sale twice. */
  /* <<queue-owner>> */
  var saleQueue = window.KiwiSaleQueueStore.create({ merchant: merchant, scheduleRecovery: scheduleRecovery, refundApprovalRefused: refundApprovalRefused, recoverTillProof: recoverTillProof, moneySignal: moneySignal, pingLocal: pingLocal, moneyRequest: moneyRequest, paymentCompletion: paymentCompletion, stableId: stableId, flushQueue: flushQueue, on: on, tenantHold: tenantHold, serverSession: serverSession });
  window.KiwiSaleQueue = saleQueue;
  /* <</queue-owner>> */
  /* <<queue:state:1>> */
  /* <<queue:state:2>> */
  /* <<queue:state:3>> */
  /* <<queue:qRead>> */
  /* <<queue:queueSignal>> */
  /* Never trim this array. The previous `slice(-200)` silently erased the
   * OLDEST takings during a long outage — exactly the sales least likely to
   * exist anywhere else. If storage itself is full, report failure and leave
   * the previous queue intact; the cashier UI turns that into a blocking red
   * support state instead of pretending synchronization is healthy. */
  /* <<queue:qWrite>> */
  function quarantineRows(...args) { return saleQueue.quarantineRows(...args); }
  function quarantineUpdate(...args) { return saleQueue.quarantineUpdate(...args); }
  /* <<queue:blockedDetails>> */
  function queueStatus(...args) { return saleQueue.status(...args); }

  function refreshOutboxStatus(...args) { return saleQueue.refresh(...args); }

  /* Move the old synchronous queue only after Dexie's transaction commits.
     Until then qRead/qWrite remain the fully working fallback, so an IndexedDB
     denial (private mode, storage policy, damaged profile) never loses a sale. */
  /* <<queue:state:4>> */
  function initOutbox(...args) { return saleQueue.migrateLegacy(...args); }
  function uid() {
    try {
      var c = window.crypto || window.msCrypto;
      if (c && c.randomUUID) return 'sale-' + c.randomUUID();
    } catch (_) { console.warn("[live-link] uid failed"); }
    return 'sale-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }
  var saleAliases = window.KiwiSaleIdentity.aliases;
  function stableId(merchantId, entry) {
    var source = String((entry && (entry.id || entry.ref)) || '');
    if (!source) return uid();
    if (!entry.id) return window.KiwiSaleIdentity(merchantId, entry);
    if (source.startsWith('visit-')) return source.slice(0, 64);
    /* FNV-1a: deterministic across reloads, short enough for the 64-char DB
       key, and includes the tenant so two shops may both own ticket #42. */
    /* A till whose ticket counter restarts every business day (nextSeq reads
       only today's journal) would hand tomorrow's ticket 1 the very id of
       today's ticket 1, and /api/sale would then replay (sale lost) or 409
       (sale refused) it. A ref-only entry therefore carries `idDay`, the
       business day stamped ONCE at ring-up (pos-sale.js), and it joins the
       seed. Entries without it (everything already stored or queued) keep the
       old formula, so their ids, and every retry of them, are unchanged. */
    var day = !entry.id && entry.idDay ? String(entry.idDay).replace(/[^0-9]/g, '').slice(0, 8) : '';
    var s = String(merchantId || '') + '|' + source + (day ? '|d' + day : ''), h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'sale-ref-' + (h >>> 0).toString(16) + '-' + source.replace(/[^a-zA-Z0-9_-]/g, '').slice(-32);
  }

  /* `flow-*` is a local split UI correlation token, not a D1 table visit.
     Keep every other session opaque: a genuine server session must still be
     checked by /api/sale and must never be silently invented or discarded. */
  function serverSession(entry) {
    var value = String((entry && entry.session) || '').trim();
    return /^flow-[a-z0-9-]+$/i.test(value) ? '' : value;
  }

  /* <<queue:state:5>> */
  /* <<queue:state:6>> */
  /* <<queue:state:7>> */
  var recoveryTimer = null;
  /* <<queue:state:8>> */
  /* #77 · A restaurant iPad kept its local pairing but lost the httpOnly
     kiwi_till cookie, so every queued sale came back 403 while the status pill
     waited for its own probe loop to notice. The device still carries its
     terminal proof: ask the server to reissue the till cookie the moment a sale
     is refused for it. Success fires `kiwi-paired`, which already re-flushes the
     same receipts; a refused recovery leaves the 60 s auth back-off in charge. */
  var terminalRecoveryAt = 0;
  function recoverTillProof(status, error) {
    if (status !== 401 && status !== 403) return;
    if (error && error !== 'forbidden-merchant' && error !== 'unauthorized' && !/^HTTP 40[13]$/.test(error)) return;
    var cp = window.KiwiCaissePairing;
    if (!cp || typeof cp.recoverFromTerminal !== 'function') return;
    if (terminalRecoveryAt && Date.now() - terminalRecoveryAt < 60000) return;
    terminalRecoveryAt = Date.now();
    try { Promise.resolve(cp.recoverFromTerminal()).catch(function () { console.warn("[live-link] recoverTillProof failed"); }); } catch (_) { console.warn("[live-link] recoverTillProof failed"); }
  }
  function scheduleRecovery() {
    if (recoveryTimer != null) return;
    recoveryTimer = setTimeout(function () { recoveryTimer = null; flushQueue(); }, 3000);
  }
  /* A refund carries a manager approval signed for ten minutes. Once a queued
     refund outlives it, /api/sale/refund answers 403 manager-required forever:
     no pairing repair can make that exact command valid again. Quarantine it
     (visible, never deleted) instead of retrying it every few seconds and
     pausing every real sale behind a 60-second auth back-off. */
  function refundApprovalRefused(body, status, error) {
    return !!(body && body.kind === 'refund' && status === 403 && error === 'manager-required');
  }
  function paymentCompletion(response) {
    if (!response) return Promise.resolve({ complete: false, pending: false, error: 'server-unreachable' });
    if (typeof response.json !== 'function') {
      return Promise.resolve({
        complete: false, pending: false,
        error: response.ok ? 'unverified-response' : ('HTTP ' + (response.status || 0)),
      });
    }
    /* Read the JSON on failures too. `/api/sale` distinguishes a lost till
       proof from a paused employee and an off-shift service account, but the
       client used to flatten every 403 into `HTTP 403`. That made the caisse
       mint and redeem another pairing every minute for errors pairing cannot
       repair. */
    return response.json().then(function (data) {
      if (!response.ok) return {
        complete: false, pending: false,
        error: String((data && data.error) || ('HTTP ' + response.status)).slice(0, 96), detail: /^[a-z0-9-]{1,48}$/.test(String(data && data.detail)) ? data.detail : '',
      };
      // 2xx accepts the receipt, but only the body proves settlement completed.
      return { complete: !!(data && data.ok && !data.settlementPending), pending: !!(data && data.ok && data.settlementPending),
        error: '', id: String((data && data.id) || '') };
    }).catch(function () {
      // An unreadable acknowledgement stays retryable under the original ID.
      return { complete: false, pending: false, error: response.ok ? 'unverified-response' : ('HTTP ' + response.status) };
    });
  }

  /* A live queue flush is not an unload beacon. `keepalive:true` makes some
     tablet browsers reject an otherwise valid POST at the Fetch layer (most
     visibly as the useless "Failed to fetch"), especially once their global
     keepalive budget is occupied. The durable outbox already survives a page
     close, so use a normal credentialed request. If Fetch itself is broken on
     an older WebView, retry the SAME idempotent receipt through XHR. A response
     lost after the first POST is safe: /api/sale deduplicates that stable ID. */
  function xhrMoneyRequest(url, payload, signal) {
    if (typeof XMLHttpRequest === 'undefined') return Promise.reject(new Error('server-unreachable'));
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      var settled = false;
      function cleanup() {
        if (signal && signal.removeEventListener) signal.removeEventListener('abort', abort);
      }
      function finish(fn, value) {
        if (settled) return;
        settled = true;
        cleanup();
        fn(value);
      }
      function abort() {
        try { xhr.abort(); } catch (_) { console.warn("[live-link] abort failed"); }
        finish(reject, Object.assign(new Error('timeout'), { name: 'AbortError' }));
      }
      try {
        xhr.open('POST', url, true);
        xhr.withCredentials = true;
        xhr.timeout = 12000;
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.onload = function () {
          var text = String(xhr.responseText || '');
          finish(resolve, {
            ok: xhr.status >= 200 && xhr.status < 300,
            status: xhr.status,
            json: function () {
              try { return Promise.resolve(JSON.parse(text)); }
              catch (err) { return Promise.reject(err); }
            },
          });
        };
        xhr.onerror = function () { finish(reject, new Error('server-unreachable')); };
        xhr.ontimeout = function () { finish(reject, Object.assign(new Error('timeout'), { name: 'AbortError' })); };
        xhr.onabort = function () { finish(reject, Object.assign(new Error('timeout'), { name: 'AbortError' })); };
        if (signal && signal.addEventListener) signal.addEventListener('abort', abort, { once: true });
        if (signal && signal.aborted) return abort();
        xhr.send(payload);
      } catch (_) { finish(reject, new Error('server-unreachable')); }
    });
  }

  function moneyRequest(body, controller) {
    var url = body && body.kind === 'refund' ? '/api/sale/refund' : '/api/sale';
    /* `sentAt` : l'heure de l'appareil AU MOMENT D'ENVOYER. Une vente hors
       ligne est légitimement ancienne (son `ts`), mais un appareil dont l'heure
       d'envoi s'écarte de celle du serveur a une horloge fausse : le serveur
       note l'écart pour l'opérateur sans refuser la vente (_sale-truth.js). */
    var payload = JSON.stringify(Object.assign({}, body, { sentAt: Date.now() }));
    var signal = controller ? controller.signal : undefined;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: signal,
    }).catch(function (err) {
      if (err && err.name === 'AbortError') throw err;
      return xhrMoneyRequest(url, payload, signal);
    });
  }

  /* <<queue:flushLegacyQueue>> */

  /* <<queue:flushOutbox>> */

  function flushQueue(force) {
    var sent = flushQueueNow(force);
    // Refused operations go to the owner's custody after each send attempt.
    var hand = function () { if (window.KiwiQuarantine) window.KiwiQuarantine.kick(); };
    if (sent && typeof sent.then === 'function') sent.then(hand, hand); else hand();
    return sent;
  }
  function flushQueueNow(...args) { return saleQueue.flush(...args); }

  // The comparison may authorise a retry ONLY after a known rule changed.
  // Missing remotely does not mean a conflicting/malformed receipt is valid.
  function retrySale(...args) { return saleQueue.retry(...args); }
  // Kept for old shells: a user clicking Retry is not new server evidence.
  function retryBlockedSales(...args) { return saleQueue.retryBlocked(...args); }

  /* localStorage full, IndexedDB still open. The write-ahead copy could not be
     written, so nothing is durable SYNCHRONOUSLY and the caller hears the
     truth: not queued. IndexedDB has its own, much larger quota, so the
     command is still handed to it; once it owns the stable id, the next
     postSale() for that id answers queued and the till releases its held
     copy (kiwi:money-enqueued says when, so it need not wait for a tick). */
  /* <<queue:state:9>> */
  /* <<queue:enqueueIndexedDbOnly>> */

  function enqueueMoneyBody(...args) { return saleQueue.enqueueCommand(...args); }

  /* Une caisse réappairée en plein service garde en mémoire le journal du
     commerce d'origine (assets/till-tenant.js). merchant() lit le commerce
     COURANT : sans ce garde, une vente de A partait chez B sous un nouvel
     identifiant. Une ligne qui dit où elle a été encaissée n'est postée que
     là. */
  function tenantHold(m, entries) {
    var locked = false;
    try { locked = !!(window.KiwiTillTenant && window.KiwiTillTenant.mismatch()); } catch (_) { console.warn("[live-link] tenantHold failed"); }
    for (var i = 0; !locked && i < entries.length; i++) {
      var e = entries[i];
      if (e && e.merchant && String(e.merchant) !== m) locked = true;
    }
    return locked ? { ok: false, reason: 'tenant-mismatch' } : null;
  }

  // Check real writes before the counter takes money. Availability flags alone
  // do not prove storage works in private mode or after quota exhaustion.
  async function moneyStorageReady() {
    var key = 'kiwi:money-storage-probe';
    try {
      localStorage.setItem(key, '1');
      if (localStorage.getItem(key) === '1') {
        if (localStorage.removeItem) localStorage.removeItem(key);
        return true;
      }
    } catch (_) { console.warn("[live-link] moneyStorageReady failed"); }
    try {
      var offline = window.KiwiOffline;
      return !!(offline && offline.putMeta && await offline.putMeta(key, { checkedAt: Date.now() }));
    } catch (_) { return false; }
  }

  function postSale(...args) { return saleQueue.enqueue(...args); }

  function postRefund(entry, original, actor, opts) {
    if (!on() || !entry || !original) return;
    var m = merchant();
    if (!m) return;
    var held = tenantHold(m, [entry, original]);
    if (held) return held;
    /* Queue/reconcile the original first. Both commands share one ordered
       outbox, so an offline refund can never outrun a sale that was skipped
       while the till identity was still resolving. */
    var saleResult = postSale(original);
    var originalSaleId = String(original.serverSaleId || (saleResult && saleResult.id) || stableId(m, original));
    if (saleResult && saleResult.id) original.serverSaleId = saleResult.id;
    var amountCents = Math.abs(entry.amountCents != null
      ? Math.round(Number(entry.amountCents))
      : Math.round(Number(entry.amount || 0) * 100));
    if (!Number.isFinite(amountCents) || amountCents <= 0) return;
    actor = actor || entry.refundActor || {};
    if (!actor.approval) {
      return { ok: false, reason: 'manager-approval-required', id: stableId(m, entry) };
    }
    var body = {
      id: stableId(m, entry), merchant: m, kind: 'refund', originalSaleId: originalSaleId,
      amountCents: amountCents, method: entry.method || original.method || 'cash',
      label: entry.label || 'Remboursement', ref: entry.ref || '',
      reason: String(entry.reason || 'refund').slice(0, 80),
      actorId: String(actor.id || '').slice(0, 96), actor: String(actor.name || '').slice(0, 80),
      actorRole: String(actor.role || '').slice(0, 80),
      approval: String(actor.approval || '').slice(0, 1400),
      ts: (entry.time && entry.time.getTime) ? entry.time.getTime() : Date.now(), items: entry.refundItems || undefined,   // les articles rendus (caisse/returns.js)
    };
    return enqueueMoneyBody(body, m, { replaceExisting: !!(opts && opts.replaceExisting) });
  }

  /* ─── dashboard ← server (poll) ───
   * Two things turn this from "reload to see your sale" into live:
   *  • idle reads back off from 2.5 s to 60 s, within the till-presence
   *    freshness window. Hidden tabs stop their read timer; sale outboxes
   *    retain their independent recovery path.
   *  • every wake-up polls AT ONCE: returning to the tab, refocusing the window,
   *    a bfcache restore, the network coming back, or a ping from a till in this
   *    same browser. Whatever happened while we were away lands immediately. */
  var FAST_MS = 2500, SLOW_MS = 60000;
  var operatorSnapshot = null;
  var lastFeedError = '';
  // A hung GET (including its JSON body) must not hold the live pump forever.
  // Race the complete read, even on WebViews where abort alone is unreliable.
  function readFeed(url) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var deadline;
    var read = Promise.resolve().then(function () {
      return fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store',
        credentials: 'include', signal: controller ? controller.signal : undefined });
    }).then(function (r) {
      if (!r || !r.ok) {
        var error = new Error(r && (r.status === 401 || r.status === 403) ? 'auth' : 'http');
        error.status = r && r.status; throw error;
      }
      return r.json();
    });
    var timeout = new Promise(function (_resolve, reject) {
      deadline = setTimeout(function () {
        reject(new Error('timeout'));
        if (controller) controller.abort();
      }, 12000);
    });
    return Promise.race([read, timeout]).then(function (data) {
      clearTimeout(deadline); return data;
    }, function (error) { clearTimeout(deadline); throw error; });
  }
  function publishSnapshot(state) {
    operatorSnapshot = Object.assign({}, state);
    paintSnapshot();
    try { document.dispatchEvent(new CustomEvent('kiwi:operator-snapshot', { detail: Object.assign({}, state) })); } catch (_) { console.warn("[live-link] publishSnapshot failed"); }
  }
  /* A short page is evidence only when it is a valid response for this scope.
     Do not interpret a login page, missing DB response, or stuck cursor as zero. */
  function validateSnapshotPage(data, tenant, since, pageSize) {
    if (!data || data.error || !Array.isArray(data.sales) || data.sales.length > pageSize ||
        !Array.isArray(data.voided)) throw new Error('invalid-feed');
    if (!tenant || data.merchant !== tenant) throw new Error('scope');
    var cursor = since;
    data.sales.forEach(function (s) {
      var amount = s && (s.amountCents != null ? s.amountCents : s.amount);
      if (!s || !Number.isSafeInteger(s.cursor) || s.cursor <= cursor ||
          typeof amount !== 'number' || !Number.isFinite(amount) ||
          (s.amountCents != null && !Number.isSafeInteger(s.amountCents)) ||
          typeof s.ts !== 'number' || !Number.isFinite(s.ts) || s.ts <= 0) throw new Error('invalid-sales');
      cursor = s.cursor;
    });
    if (!Number.isSafeInteger(data.cursor) || data.cursor !== cursor) throw new Error('cursor');
    if (data.voided.some(function (v) { return !v || !Number.isSafeInteger(v.c) || v.c <= 0; })) throw new Error('invalid-feed');
  }
  /* Is a till actually switched on for this store? /api/feed carries the
   * till's own heartbeat (order_desk). Published once per poll for anything
   * that would otherwise claim "connectée" from local pairing memory alone
   * (assets/caisse-link.js). Clock skew comes from the server's `now`. */
  function publishTill(tenant, seen, serverNow) {
    var at = Date.now();
    var skew = (Number(serverNow) || at) - at;
    window.KiwiTillPresence = { merchant: tenant, seen: Number(seen) || 0, at: at, skew: skew,
      fresh: !!seen && (at + skew - seen) < 90 * 1000 };
    try { document.dispatchEvent(new CustomEvent('kiwi:till-presence', { detail: window.KiwiTillPresence })); } catch (_) { console.warn("[live-link] publishTill failed"); }
  }
  function watchFeed(onSales, intervalMs, options) {
    if (!on()) return function () {};
    var oneShot = !!(options && options.oneShot);
    var since = 0, stopped = false, timer = null, busy = false, again = false, backfill = true;
    var drainBackfill = false, idleDelay = intervalMs || FAST_MS, lastPollSignature = null;
    var lastTenant = null, covered = null, coveredKey = null;
    var changeSeen = null;                 // dernier repère de modification lu (journal du flux), par commerce
    /* Registre gardé (kept-ledger.js) : `mark` = d'où cet appareil dit être à
       jour, `mark.n` > 0 une fois le serveur d'accord ; `opened` = où en était le
       journal à la première réponse, le repère à garder pour la prochaine fois. */
    var mark = null, looked = false, opened = null;
    var bound = [];
    var state = { phase: 'loading', merchant: merchant(), pages: 0, rows: 0, cursor: 0,
      startedAt: Date.now(), lastPageAt: 0, completedAt: 0, error: null };
    function report() {
      if (!oneShot) return;
      if (options && options.onState) options.onState(Object.assign({}, state));
      else if (opMode()) publishSnapshot(state);
    }
    if (oneShot) { feedComplete[state.merchant] = false; report(); }
    function delay() {
      var gate = document.querySelector && document.querySelector('[data-kiwi-lock]');
      if (gate && gate.isConnected && gate.style.display !== 'none') return 300000;
      return Math.max(intervalMs || FAST_MS, !oneShot && window.KiwiPoll?.pushed?.() ? SLOW_MS : idleDelay);   // ligne directe ouverte : la vente s'annonce, la minute n'est qu'un filet
    }
    function arm(ms) {
      if (timer) { clearTimeout(timer); timer = null; }
      if (!stopped && (oneShot || !document.hidden)) timer = setTimeout(tick, window.KiwiPoll?.delay(ms == null ? delay() : ms) ?? (ms == null ? delay() : ms));
    }
    /* Le curseur rowid ne repasse jamais sur une vente déjà servie : un pourboire
       posé après coup (dépôt repris avec son pourboire) ne l'atteindrait jamais.
       Le flux expose le journal de ses modifications (`changeFence`, lu avant les
       lignes) : quand il avance, on relit ce journal et l'on remet à jour les
       ventes que ce navigateur a déjà. Les nouvelles viennent par le curseur. */
    function followChanges(tenant, fence) {
      if (!Number.isSafeInteger(fence) || fence < 0) return Promise.resolve();   // serveur sans journal
      if (changeSeen == null) { changeSeen = fence; return Promise.resolve(); }
      if (fence <= changeSeen) return Promise.resolve();
      function page(after) {
        return readFeed('/api/feed?merchant=' + encodeURIComponent(tenant) + '&changes=1&afterChange=' + after + '&limit=500')
          .then(function (d) {
            if (stopped || merchant() !== tenant) return;
            if (!d || d.error || d.merchant !== tenant || !Array.isArray(d.changes)) throw new Error('changes');
            var pos = after, touched = false, moved = [], FIX = /^(cash|card|transfer)$/;   // moved : « Corriger le paiement » (functions/api/sale/method.js)
            d.changes.forEach(function (c) {
              if (c && Number.isSafeInteger(c.seq) && c.seq > pos) pos = c.seq;
              if (!c || c.deleted || c.voided) return; if (c.id && FIX.test(c.method || '')) moved.push({ id: c.id, ref: c.ref, ts: c.ts, method: c.method });
              var cur = Number(c.cursor) || 0;
              if (!cur || !feedSeen[tenant + '#' + cur]) {             // inconnue ici : le curseur la servira
                if (cur && kept && kept.covers(tenant, cur)) { accumulateFeed([c], tenant); touched = true; }   // sauf dans le registre prouvé : la ligne entière, le pont compare
                return;
              }
              feedSales.forEach(function (row) {
                if (!(row && row.tenant === tenant && row.s && Number(row.s.cursor) === cur)) return;
                if (c.tipCents > 0 && !(Number(row.s.tipCents) >= c.tipCents)) { row.s.tipCents = c.tipCents; touched = true; }
                if (FIX.test(c.method || '') && FIX.test(row.s.method || '') && row.s.method !== c.method) { row.s.method = c.method; touched = true; }
              });
            });
            changeSeen = Math.max(Number(changeSeen) || 0, pos);
            if (touched) bridgeToStore(); if (moved.length) try { document.dispatchEvent(new CustomEvent('kiwi-sale-method', { detail: { rows: moved, merchant: tenant, source: 'live-link' } })); } catch (_) {}
            if (!d.complete && pos > after) return page(pos);
          });
      }
      return page(changeSeen).catch(function () { /* au prochain sondage : le repère n'a pas bougé */ });
    }
    function tick() {
      if (stopped || (!oneShot && document.hidden)) return;
      if (busy) { again = true; return; }      // coalesce: one poll in flight at a time
      busy = true; again = false;
      drainBackfill = false;
      /* A God Mode client view is a read-only snapshot, not a till. Never flush
         the operator browser's old outbox under the client tenant. */
      if (!oneShot) flushQueue();              // this merchant device may still owe the server a sale
      /* `since` is a per-tenant cursor. Switching store switches tenant, so a
       * cursor carried over from the previous one would skip the new store's
       * whole history — it starts again from the beginning of its own feed. */
      var tenant = merchant();
      if (tenant !== lastTenant) { lastTenant = tenant; since = 0; backfill = true; changeSeen = mark = opened = null; looked = false; if (kept) kept.drop(); }
      if (kept && kept.replays(tenant)) { mark = null; since = 0; backfill = true; looked = false; }
      if (!tenant) { busy = false; arm(); return; }
      var helper = window.KiwiSalesReconcile;
      var venue = window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue();
      var boundary = helper && helper.coverage(venue);
      var coverageKey = boundary != null ? helper.scope(venue) + ':' + boundary : null;
      var request;
      if (coverageKey) {
        if (!covered || coveredKey !== coverageKey || tenant !== covered.tenant) {
          feedComplete[tenant] = false;
          covered = helper.create(tenant, venue, readFeed, function () { return merchant() === tenant; });
          covered.tenant = tenant; coveredKey = coverageKey;
        }
        request = covered.cycle().then(function (replay) { return { covered: replay }; });
      } else { if (covered) { since = 0; backfill = true; } covered = null; coveredKey = null;
        var ask = function () {
          return readFeed('/api/feed?merchant=' + encodeURIComponent(tenant) + '&since=' + since + (backfill || oneShot ? '&limit=2000' : '') + (oneShot ? '' : '&cf=1')
            + (mark && !mark.n ? '&have=' + mark.fence : '') + (!since && options && options.from ? '&sinceTs=' + options.from() : ''));
        };
        if (kept && !oneShot && !looked) { looked = true; request = kept.recent(tenant).then(function (at) { if (at != null && changeSeen == null) changeSeen = opened = at; return kept.open(tenant, venue); }).then(function (m) { if (m && !since) { mark = m; since = m.cursor; } return ask(); }); }
        else request = ask();
      }
      request
        .then(function (data) {
          if (stopped) return;
          var signature = JSON.stringify(data && data.covered
            ? [tenant, data.covered.result.cursor, data.covered.result.fence, data.covered.result.changeFence]
            : [tenant, data && data.cursor, data && data.changeFence, data && data.voided]);
          idleDelay = signature === lastPollSignature ? Math.min(SLOW_MS, idleDelay * 2) : (intervalMs || FAST_MS);
          lastPollSignature = signature;
          if (data && data.covered) {
            var replay = data.covered, proof = replay.result;
            if (merchant() !== tenant || !snapshotVenue(tenant)) throw new Error('scope');
            var verified = window.KiwiSales.reconcile(venue, proof.rows, proof);
            proof.pending = Math.max(verified.pending, proof.pending);
            replay.commit();
            feedSales = feedSales.filter(function (row) { return row.tenant !== tenant; });
            Object.keys(feedSeen).forEach(function (key) { if (key.indexOf(tenant + '#') === 0) delete feedSeen[key]; });
            accumulateFeed(proof.rows, tenant);
            feedComplete[tenant] = true; since = proof.cursor; backfill = false;
            lastSync = Date.now(); lastFeedError = '';
            state.phase = 'complete'; state.completedAt = Date.now(); state.lastPageAt = lastSync;
            state.cursor = since; state.rows = proof.rows.length; state.pages++;
            state.pending = Math.max(verified.pending, proof.pending); state.coverage = proof.from;
            state.fence = proof.fence; state.changeFence = proof.changeFence; state.error = null;
            report();
            if (!oneShot) { try { document.dispatchEvent(new CustomEvent('kiwi:live-backfill-complete', { detail: { merchant: tenant, proof: proof } })); } catch (_) { console.warn("[live-link] tick failed"); } }
            return;
          }
          // A response started under the previous store cannot advance this
          // store's cursor or be described as a fresh successful read.
          if (merchant() !== tenant || (data && data.merchant && data.merchant !== tenant)) throw new Error('scope');
          if (!data || data.error || !Array.isArray(data.sales)) throw new Error('invalid-feed');
          var pageSize = (Number.isInteger(data.limit) && data.limit >= 50 && data.limit <= 2000) ? data.limit : 50;
          lastFeedError = '';
          if (oneShot) {
            if (tenant !== state.merchant || merchant() !== tenant) throw new Error('scope');
            validateSnapshotPage(data, tenant, since, pageSize);
          }
          lastSync = Date.now();
          if (!oneShot && typeof data.tillSeen === 'number') publishTill(tenant, data.tillSeen, data.now);
          /* Les ventes RETIRÉES des livres, avant celles qui arrivent. Le flux
             ne repasse jamais sur un curseur déjà servi, donc c'est le seul
             chemin par lequel une annulation atteint un navigateur qui avait
             déjà recopié la vente. Appliqué à chaque sondage, quel que soit le
             curseur : idempotent, et un appareil neuf se retrouve d'aplomb au
             premier passage. */
          var restored = false;
          if (Array.isArray(data.voided) && !oneShot) {
            /* Le serveur ne renvoie que les 500 annulations les plus récentes :
               une ancienne qui sort d'une liste pleine n'est pas une restauration. */
            var full = data.voided.length >= 500;
            var floor = full ? data.voided.reduce(function (m, v) { return Math.min(m, Number(v && v.vts) || 0); }, Infinity) : -Infinity;
            restored = voidedEvents.some(function (e) {
              return e && e.id && (!full || (Number(e.voidTs) || 0) > floor)
                && !data.voided.some(function (v) { return v && String(v.i || '') === e.id; });
            });
            applyVoids(data.voided, tenant);
          }
          if (opened == null && Number.isSafeInteger(data.changeFence)) opened = data.changeFence;
          if (mark && !mark.n && !kept.accept(mark, data.kept, function (rows) { accumulateFeed(rows, tenant); bridgeToStore(); })) {
            mark = null; since = 0; drainBackfill = true; return;          // non prouvé : tout relire
          }
          var followed = null;
          if (Array.isArray(data.sales)) {
            if (data.sales.length || !since) since = data.cursor || since;
            /* /api/feed echoes its effective page size. A shorter page proves the complete
               entitled history has arrived, so local reconciliation is safe. */
            if (data.sales.length < pageSize) {
              var firstComplete = !feedComplete[tenant];
              feedComplete[tenant] = true;
              if (firstComplete && !oneShot) {
                try { document.dispatchEvent(new CustomEvent('kiwi:live-backfill-complete', { detail: { merchant: tenant } })); } catch (_) { console.warn("[live-link] tick failed"); }
              }
            }
            if (oneShot) {
              var applied = onSales(data.sales, backfill, tenant, data.voided);
              if (applied && applied.venue) state.venue = applied.venue;
            }
            else { try { onSales(data.sales, backfill, tenant); } catch (_) { console.warn("[live-link] tick failed"); } }
            if (firstComplete && kept && !oneShot) kept.complete(tenant, window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue(), since, opened, mark && mark.at);
            if (!oneShot) followed = followChanges(tenant, data.changeFence);
            /* The feed is paginated at the negotiated page size. A full first page does NOT end
               startup history: every following page is still old ledger data
               and must stay silent. Drain full pages immediately, and unlock
               notifications only after a short (or empty) page proves we have
               reached the live edge. This also handles histories containing an
               exact multiple of the page size, whose final proof is an empty page. */
            drainBackfill = data.sales.length === pageSize;
            if (backfill && !drainBackfill) backfill = false;
            // Une restauration garde son rowid : relire le flux, sans fabriquer de vente.
            if (restored) { if (kept) kept.drop(); mark = null; since = 0; backfill = true; feedComplete[tenant] = false; drainBackfill = true; }
            if (oneShot) {
              state.pages++; state.rows += data.sales.length; state.cursor = since;
              state.lastPageAt = Date.now();
              if (!drainBackfill) {
                state.phase = 'complete'; state.completedAt = Date.now();
                if (!options.onState) {
                  try { document.dispatchEvent(new CustomEvent('kiwi:live-backfill-complete', { detail: { merchant: tenant } })); } catch (_) { console.warn("[live-link] tick failed"); }
                }
              }
              report();
            }
          }
          return followed;
        })
        .catch(function (err) {
          if (stopped) return;
          if (coverageKey) {
            feedComplete[tenant] = false;
            if (err && err.status === 400 && covered) covered.reset();
          }
          idleDelay = Math.min(SLOW_MS, idleDelay * 2);
          lastFeedError = String(err && err.message || 'network-json');
          drainBackfill = false;
          if (!oneShot) return;
          feedComplete[tenant] = false;
          state.phase = state.pages ? 'incomplete' : 'error';
          state.error = /^(auth|http|scope|invalid-feed|invalid-sales|cursor|ledger|timeout)$/.test(err && err.message) ? err.message : 'network-json';
          report();
        })
        .then(function () {
          busy = false;
          if (stopped) return;
          if (again) { again = false; arm(0); }
          else if (drainBackfill) arm(0);
          /* Snapshot mode never turns a failed request into an invisible polling
             loop. One network attempt (plus immediate pagination when needed),
             then the explicit Actualiser button owns the next attempt. */
          else if (oneShot) stop();
          else arm();
        });
    }
    function poke() { idleDelay = FAST_MS; if (stopped || document.hidden) return; if (busy) { again = true; return; } arm(0); }
    function listen(target, type, fn) {
      try { target.addEventListener(type, fn); bound.push([target, type, fn]); } catch (_) { console.warn("[live-link] listen failed"); }
    }
    if (!oneShot) {
      listen(document, 'visibilitychange', function () {
        try { if (document.hidden) { arm(); return; } } catch (_) { console.warn("[live-link] listen failed"); }
        poke();
      });
      /* La socket nomme ce qui a bougé : un plat envoyé ou un pointage ne touche pas aux ventes. */
      listen(document, 'kiwi:request-wake', function (e) {
        var names = e && e.detail && e.detail.features;
        if (!names || /(^|,)(sale|store-credit|quarantine|pressing)/.test(names.join(','))) poke();
      });
      listen(window, 'focus', poke);
      listen(window, 'pageshow', poke);
      listen(window, 'online', function () { flushQueue(); poke(); });
      listen(window, 'storage', function (e) { if (e && e.key === PING_KEY) poke(); });
      if (chan) listen(chan, 'message', poke);
    }

    tick();
    function stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      bound.forEach(function (b) { try { b[0].removeEventListener(b[1], b[2]); } catch (_) { console.warn("[live-link] stop failed"); } });
      bound = [];
    }
    return stop;
  }

  /* ─── announce a sale that just landed ───
   * A sale rung on a till in the next room announces itself on the owner's
   * screen. Backfill never toasts, see `backfill` in watchFeed. */
  function notifySale(s) {
    if (!s || !window.Kiwi || typeof window.Kiwi.toast !== 'function') return;
    var lang = 'fr';
    try { lang = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) { console.warn("[live-link] notifySale failed"); }
    var t = SALE_COPY[lang] || SALE_COPY.fr;
    var mlabel = t.methods[s.method] || (s.method || t.other);
    try {
      var cents = s.amountCents != null ? Number(s.amountCents) : Math.round(Number(s.amount || 0) * 100);
      var desc = mlabel + ' · ' + (s.label || t.live);
      if (cents < 0) {
        window.Kiwi.toast(t.refund + ' · −' + fmtMAD(Math.abs(cents) / 100) + ' MAD', { desc: desc, type: 'info' });
      } else {
        window.Kiwi.toast(t.sale + ' · ' + fmtMAD(cents / 100) + ' MAD', { desc: desc, type: 'success' });
      }
    } catch (_) { console.warn("[live-link] notifySale failed"); }
  }

  /* ─── bridge: real feed sales → the dashboard's sales store ───
   * Every dashboard surface (hero, objectif, deltas, sidebar counts, chart)
   * recomputes from window.KiwiSales, see dateRange.js: a sale that does not land
   * there reaches no surface at all. Dedup reads the store itself, by the feed's
   * rowid cursor kept on each entry, never a separate counter: a cleared or
   * re-keyed store re-ingests, and the total cannot silently fall behind.
   *
   * The real venue id settles AFTER boot (applyScopedVenue, ensureOwnEmptyVenue,
   * each behind a server round-trip). So every feed sale of the session is kept
   * here, and the bridge runs on each poll AND on every KiwiVenue change: the
   * moment the venue becomes the real one, the whole backlog lands in its store.
   *
   * Each entry carries the merchant it was polled from. This list outlives a
   * store switch: replayed blind, the boutique's day poured into the restaurant. */
  var lastSync = 0;     // when the server last answered a poll (0 = never)
  var feedSales = [];   // every sale the feed has returned this session
  var feedSeen = {};    // merchant + '#' + cursor -> 1 (dedup across polls)
  var feedComplete = {}; // tenant -> authoritative replay reached its last page
  /* Le registre déjà sur l'appareil, quand le serveur l'a prouvé : ces ventes-là
     ne repassent pas par feedSales (live-link/kept-ledger.js). */
  var kept = typeof keptLedger === 'undefined' ? null : keptLedger;

  /* ─── une vente sortie des livres s'en va d'ici aussi ───
   * Trois endroits gardent une copie d'une vente sur cet appareil, et les trois
   * doivent la lâcher, sinon elle revient :
   *
   *  1. window.KiwiSales — le magasin que TOUTES les surfaces du tableau de bord
   *     relisent (hero, bande KPI, graphique, journal des ventes, rapport
   *     journalier d'une journée ouverte, Kiwi AI). C'est celui qui change les
   *     chiffres à l'écran.
   *  2. `feedSales`, l'accumulateur du pont. Il rejoue TOUT le lot à chaque
   *     changement de venue ; le nettoyer est ce qui empêche la vente retirée de
   *     se réinstaller à la première résolution d'identité. Sans lui, le point 1
   *     serait défait deux secondes plus tard, et le bogue serait insaisissable.
   *  3. `kiwi:posDay:<métier>`, le journal local de la CAISSE. La caisse ne lit
   *     pas le flux mais elle exécute ce module, et son compteur du jour est ce
   *     que le commerçant a sous les yeux au comptoir. Une vente d'essai faite
   *     pendant l'installation resterait sinon dans « encaissé aujourd'hui »
   *     jusqu'à minuit, sur l'écran même où l'opérateur vient de promettre
   *     qu'elle était retirée. Elle s'y retrouve par sa RÉFÉRENCE de ticket : la
   *     caisse ne connaît pas les curseurs du flux.
   *
   * Le serveur renvoie les deux clés pour cette raison — { c: curseur, r: réf }. */
  /* La liste COMPLÈTE des références sorties des livres, telle que le serveur
     vient de la donner. Publiée (et non « les nouvelles depuis la dernière
     fois ») parce que c'est un ÉTAT, pas un événement : un métier qui la reçoit
     doit pouvoir remettre son journal d'accord avec elle dans les deux sens —
     une vente sortie des livres, mais aussi une vente REMISE dedans, qui se
     signale justement par sa disparition de cette liste. Un delta ne dirait
     jamais la seconde. */
  var voidedRefs = [], voidedIds = [], voidedEvents = [];
  function voided() { return voidedRefs.slice(); }
  function voidedSaleIds() { return voidedIds.slice(); }
  function voidedEventList() { return voidedEvents.slice(); }

  function applyVoids(list, tenant) {
    if (!list) return;
    if (window.KiwiSalesReconcile?.coverage() != null && list.length) window.KiwiSalesReconcile.invalidate(tenant);
    var cursors = [], refs = [], ids = [], events = [];
    list.forEach(function (v) {
      if (!v) return;
      var c = Number(v.c) || 0;
      if (c) { cursors.push(c); if (tenant) delete feedSeen[tenant + '#' + c]; }
      if (v.r) refs.push(String(v.r));
      if (v.i) ids.push(String(v.i));
      events.push({
        cursor: c,
        id: v.i ? String(v.i) : '',
        ref: v.r ? String(v.r) : '',
        voidTs: v.vts != null ? Number(v.vts) : null,
        ts: v.ts != null ? Number(v.ts) : null,
      });
    });
    voidedRefs = refs;
    voidedIds = ids;
    voidedEvents = events;
    /* Annoncé À CHAQUE passage, même quand la liste est vide ou inchangée. Le
       module métier qui écoute est idempotent par construction (il compare son
       journal à cette liste), et c'est ce passage-là qui lui apprend qu'une
       vente est revenue. */
    try {
      document.dispatchEvent(new CustomEvent('kiwi-sales-voided', {
        detail: {
          refs: refs.slice(),
          ids: ids.slice(),
          voidEvents: events.slice(),
          merchant: tenant || '',
          source: 'live-link'
        },
      }));
    } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'document', 'void-event', tenant); }).catch(function () { /* next feed retries */ }); }
    if (!list.length) return;
    if (cursors.length) {
      var kill = {};
      cursors.forEach(function (c) { kill[c] = 1; });
      feedSales = feedSales.filter(function (row) {
        return !(row && row.tenant === tenant && kill[Number(row.s && row.s.cursor) || 0]);
      });
      try {
        if (window.KiwiSales && window.KiwiSales.remove) {
          var vid = null;
          try { vid = (window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue()) || null; } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiVenue', 'getVenue', tenant); }).catch(function () { /* next feed retries */ }); }
          window.KiwiSales.remove(vid, cursors);

        }
      } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiSales', 'remove', tenant); }).catch(function () { /* next feed retries */ }); }
    }
    if (cursors.length && window.KiwiRefunds && window.KiwiRefunds.remove) {
      try { window.KiwiRefunds.remove(vid, cursors); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiRefunds', 'remove', tenant); }); }
    }
    if (refs.length) {
      try { if (window.KiwiPosSale && window.KiwiPosSale.dropRefs) window.KiwiPosSale.dropRefs(refs); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiPosSale', 'dropRefs', tenant); }).catch(function () { /* next feed retries */ }); }
    }
  }
  function accumulateFeed(sales, tenant) {
    (sales || []).forEach(function (s) {
      var cur = Number(s && s.cursor) || 0;
      if (!cur) return;
      var boundary = window.KiwiSalesReconcile?.coverage();
      if (boundary != null && s.ts < boundary) return;
      var k = tenant + '#' + cur;
      if (feedSeen[k]) return;
      feedSeen[k] = 1;
      feedSales.push({ s: s, tenant: tenant });
      moneySignal({ id: s.id || s.saleId, kind: Number(s.amountCents != null ? s.amountCents : Number(s.amount || 0) * 100) < 0 ? 'refund' : 'sale' }, 'accepted', 200);
    });
  }
  function bridgeToStore() {
    if (window.KiwiSalesReconcile?.coverage() != null) return;
    var KV = window.KiwiVenue;
    if (!window.KiwiSales || !window.KiwiSales.add) return;
    /* Real session OR user-created venue. isCustom() alone dropped every sale
       of a hosted merchant sitting on a venue id that had not been flagged
       custom yet — the exact state a store is in for its first minutes, and
       after any venue-resolution hiccup. The sale reached the server, the
       toast fired, and the dashboard stayed at zero. */
    var own = false;
    try { own = !!(KV && KV.isCustom && KV.isCustom()) || !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { own = false; }
    if (!own) return;
    var vid = (KV.getVenue && KV.getVenue()) || null;
    var tenant = merchant();
    if (!tenant) return;                            // identity unresolved → bridge nothing
    if (kept && kept.displaced(tenant, vid)) { feedComplete[tenant] = false; requestWake(); }   // preuve d'un autre registre : tout relire
    var have = {};
    try { (window.KiwiSales.list(vid) || []).forEach(function (e) { if (e && e.cursor) have[e.cursor] = e; }); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiSales', 'list', tenant); }).catch(function () { /* next feed retries */ }); }
    var haveRefund = {};
    try { (window.KiwiRefunds && window.KiwiRefunds.list ? window.KiwiRefunds.list(vid) || [] : []).forEach(function (e) { if (e && e.cursor) haveRefund[e.cursor] = e; }); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiRefunds', 'list', tenant); }).catch(function () { /* next feed retries */ }); }
    /* New sales are stored in one batch after the loop: one write, one redraw
       (KiwiSales.addMany). One add() per sale redrew the dashboard per sale. */
    var fresh = [];
    var annotations = [];                          // same rule for metadata: one write, one redraw
    feedSales.forEach(function (row) {
      if (row.tenant !== tenant) return;             // another store's money — never this one's
      var s = row.s;
      var cur = Number(s.cursor) || 0;
      if (!cur) return;
      var signedCents = s.amountCents != null
        ? Math.round(Number(s.amountCents)) : Math.round(Number(s.amount || 0) * 100);
      if (signedCents < 0 || s.channel === 'refund') {
        if (!window.KiwiRefunds || !window.KiwiRefunds.add) return;
        try {
          window.KiwiRefunds.add(vid, {
            amount: Math.abs(signedCents) / 100, method: s.method || 'cash', cursor: cur, ts: s.ts,
            label: s.label || 'Remboursement', ref: s.orderRef || s.ref || '', saleId: s.id || '', lines: s.lines,
            actor: s.refundBy || '',   // qui a remboursé (sale_audit)
          });
          haveRefund[cur] = 1;
        } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiRefunds', 'add', tenant); }).catch(function () { /* next feed retries */ }); }
        return;
      }
      if (have[cur]) {
        var existing = have[cur];
        var patch = {
          ref: s.orderRef || s.ref || '', receiptRef: s.receiptRef || s.ref || '',
          origin: s.origin || '', server: s.server || '', seller: s.seller || '', clientId: s.clientId || '', channel: s.channel || '',
          saleId: s.id || s.saleId || '', method: s.method || '',
          paymentParts: s.paymentParts || null,
          tipCents: Number(s.tipCents) > 0 ? Math.round(Number(s.tipCents)) : 0,
        };
        /* annotate() rereads and searches the persisted ledger. Calling it for
           every already-current row turns a full replay into quadratic work. */
        var changed = Object.keys(patch).some(function (key) {
          return patch[key] && String(existing[key] || '') !== String(patch[key]);
        });
        if (!changed) return;
        annotations.push({ cursor: cur, meta: patch });
        return;
      }
      var amt = s.amountCents != null
        ? Math.round(Number(s.amountCents)) / 100
        : (Math.round((Number(s.amount || 0) + Number.EPSILON) * 100) / 100);
      if (!(amt >= 0)) return;
      var amtCents = s.amountCents != null
        ? Math.round(Number(s.amountCents))
        : Math.round(amt * 100);
      /* `lines` travels the last leg. Without it the dashboard's store held
         the money and the ticket summary only, so assets/agent-data.js fell back
         to its honest refusal on "quel est mon produit le plus vendu" for every
         merchant whose caisse is not in this same browser. */
      fresh.push({
        amount: amt, amountCents: amtCents, method: s.method || 'cash', cursor: cur, ts: s.ts,
        label: s.label, ref: s.orderRef || s.ref || '', receiptRef: s.receiptRef || s.ref || '', origin: s.origin || '',
        server: s.server || '', channel: s.channel || '', lines: s.lines,
        paymentParts: s.paymentParts || null, tipCents: s.tipCents,
        saleId: s.id || s.saleId || '', grossAmountCents: s.grossAmountCents,
        discountAmountCents: s.discountAmountCents, discountReason: s.discountReason || '', actorId: s.actorId || '',
      });
      if (s.seller) fresh[fresh.length - 1].seller = String(s.seller).slice(0, 80);   // qui a encaissé (sales.seller_name)
      if (s.clientId) fresh[fresh.length - 1].clientId = String(s.clientId).slice(0, 64);   // sa fiche client : la vente dit à qui
      have[cur] = 1;
    });
    if (fresh.length) {
      if (window.KiwiSales.addMany) { try { window.KiwiSales.addMany(vid, fresh); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiSales', 'addMany', tenant); }).catch(function () { /* next feed retries */ }); } }
      else fresh.forEach(function (sale) { try { window.KiwiSales.add(vid, sale); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiSales', 'add', tenant); }).catch(function () { /* next feed retries */ }); } });
    }
    if (annotations.length) {
      if (window.KiwiSales.annotateMany) { try { window.KiwiSales.annotateMany(vid, annotations); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiSales', 'annotateMany', tenant); }).catch(function () { /* next feed retries */ }); } }
      else if (window.KiwiSales.annotate) annotations.forEach(function (a) { try { window.KiwiSales.annotate(vid, a.cursor, a.meta); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiSales', 'annotate', tenant); }).catch(function () { /* next feed retries */ }); } });
    }
    /* Fail closed once the full entitled history is known. Any server-backed
       local row absent from it is foreign (or voided), including rows copied by
       the former shared-placeholder migration. */
    if (feedComplete[tenant] && window.KiwiSales.retainCursors) {
      var before = kept ? kept.cursors(tenant) : { sales: [], refunds: [] };
      var allowed = feedSales.filter(function (row) {
        if (!row || row.tenant !== tenant) return false;
        var cents = row.s && row.s.amountCents != null
          ? Number(row.s.amountCents) : Number(row.s && row.s.amount || 0) * 100;
        return cents >= 0;
      })
        .map(function (row) { return Number(row.s && row.s.cursor) || 0; }).filter(Boolean).concat(before.sales);
      try { window.KiwiSales.retainCursors(vid, allowed); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiSales', 'retainCursors', tenant); }).catch(function () { /* next feed retries */ }); }
      if (window.KiwiRefunds && window.KiwiRefunds.retainCursors) {
        var refundAllowed = feedSales.filter(function (row) {
          if (!row || row.tenant !== tenant) return false;
          var cents = row.s && row.s.amountCents != null
            ? Number(row.s.amountCents) : Number(row.s && row.s.amount || 0) * 100;
          return cents < 0;
        }).map(function (row) { return Number(row.s && row.s.cursor) || 0; }).filter(Boolean).concat(before.refunds);
        try { window.KiwiRefunds.retainCursors(vid, refundAllowed); } catch (_) { import('./live-consumer-errors.js').then(function (m) { m.reportConsumerFailure(window, 'KiwiRefunds', 'retainCursors', tenant); }).catch(function () { /* next feed retries */ }); }
      }
      if (kept) kept.follow(tenant, vid);
    }
  }

  /* The pump. Deliberately DOM-free: it no longer needs a host element to mount a
   * card into, so a layout the module doesn't recognise can never silently stop
   * the dashboard from receiving sales. */
  var pumping = false;
  function snapshotVenue(tenant) {
    var KV = window.KiwiVenue;
    var vid = KV && KV.getVenue && KV.getVenue();
    var data = KV && KV.getCurrentVenueData && KV.getCurrentVenueData();
    return vid && data && (data.slug || slugify(data.name)) === tenant && merchant() === tenant ? vid : null;
  }
  function verifySnapshotLedger(tenant) {
    var vid = snapshotVenue(tenant);
    if (!vid || !window.KiwiSales || !window.KiwiSales.list) throw new Error('ledger');
    var proof = window.KiwiSalesReconcile?.proof(vid);
    if (window.KiwiSalesReconcile?.coverage(vid) != null) {
      if (!proof) throw new Error('ledger');
      return Object.assign({ venue: vid }, window.KiwiSalesReconcile.verify(window.KiwiSales.list(vid),
        window.KiwiRefunds.list(vid), proof.rows, proof));
    }
    var expected = feedSales.filter(function (row) { return row.tenant === tenant; }).map(function (row) { return row.s; });
    function cents(s) { return s.amountCents != null ? Number(s.amountCents) : Math.round(Number(s.amount) * 100); }
    function matches(rows, sign) {
      var want = expected.filter(function (s) { return sign === 1 ? cents(s) >= 0 : cents(s) < 0; });
      if (!Array.isArray(rows) || rows.length !== want.length) return false;
      var byCursor = {};
      rows.forEach(function (s) { byCursor[s.cursor] = s; });
      return want.every(function (s) {
        var saved = byCursor[s.cursor];
        return saved && cents(saved) === cents(s) * sign && Number(saved.ts) === s.ts;
      });
    }
    var refunds = window.KiwiRefunds && window.KiwiRefunds.list ? window.KiwiRefunds.list(vid) : [];
    if (!matches(window.KiwiSales.list(vid), 1) || !matches(refunds, -1)) throw new Error('ledger');
    return { venue: vid };
  }
  function initPump(snapshot) {
    if (!on() || pumping) return;
    pumping = true;
    var snapshotFeed = null, snapshotVoids = [];
    function bridgeSnapshot() {
      if (!snapshotFeed) return;
      var state = Object.assign({}, snapshotFeed);
      if (state.phase === 'complete') {
        try {
          if (!snapshotVenue(state.merchant)) throw new Error('venue');
          if (window.KiwiSalesReconcile?.coverage() == null) applyVoids(snapshotVoids, state.merchant);
          bridgeToStore();
          state.venue = verifySnapshotLedger(state.merchant).venue;
        } catch (err) {
          state.phase = 'incomplete'; state.completedAt = 0;
          state.error = err && err.message === 'venue' ? 'venue' : 'ledger';
        }
      }
      publishSnapshot(state);
      if (state.phase === 'complete') {
        try { document.dispatchEvent(new CustomEvent('kiwi:live-backfill-complete', { detail: { merchant: state.merchant } })); } catch (_) { console.warn("[live-link] bridgeSnapshot failed"); }
      }
    }
    if (!snapshot) flushQueue(); // a merchant device may still owe the server a sale
    watchFeed(function (sales, backfill, tenant, voids) {
      accumulateFeed(sales, tenant);
      if (snapshot) { snapshotVoids = voids; return; }
      /* A full history arrives in 50-row pages. Rebuilding and reconciling the
         complete ledger after every page made mature merchants progressively
         slower. The final short page sets feedComplete before this callback. */
      if (!backfill || feedComplete[tenant]) bridgeToStore();
      if (!backfill && sales.length) { sales.forEach(notifySale); window.dispatchEvent(new CustomEvent('kiwi:sold')); }   // le total de référence se redemande (z-reconciliation.js)
    }, null, { oneShot: !!snapshot, onState: snapshot ? function (state) { snapshotFeed = state; bridgeSnapshot(); } : null });
    // Re-run the bridge whenever the venue settles/changes — the operator scoped
    // venue and the real-merchant "own" venue both resolve AFTER this first poll,
    // so without this the pre-resolution sales would never reach the venue the
    // dashboard reads. Idempotent (cursor-deduped), so extra calls never double-count.
    try {
      if (window.KiwiVenue && window.KiwiVenue.subscribe) {
        var shopAt = merchant(); window.KiwiVenue.subscribe(function () {   // autre magasin : ses ventes se lisent tout de suite
          if (snapshot) bridgeSnapshot();
          else { bridgeToStore(); if (merchant() !== shopAt) { shopAt = merchant(); document.dispatchEvent(new CustomEvent('kiwi:request-wake', { detail: { source: 'shop', features: ['sale'] } })); } }
        });
      }
    } catch (_) { console.warn("[live-link] bridgeSnapshot failed"); }
  }

  /* ─── operator view banner ─── */
  function paintSnapshot() {
    var status = document.getElementById && document.getElementById('kiwi-op-snapshot');
    if (!status || !operatorSnapshot) return;
    var s = operatorSnapshot;
    var errors = { auth: 'Session expirée ou accès refusé', scope: 'Portée du client non confirmée',
      http: 'Serveur indisponible', 'network-json': 'Réseau ou réponse JSON invalide',
      'invalid-feed': 'Réponse du journal invalide', 'invalid-sales': 'Ventes illisibles',
      timeout: 'Le serveur ne répond pas, réessayez', cursor: 'Pagination invalide', ledger: 'Journal local non vérifié', identity: 'Identité non confirmée',
      venue: 'Journal reçu · établissement en attente de résolution' };
    var pending = s.pending ? ' · ' + s.pending + ' envoi(s) local(aux) en attente' : '';
    var message = s.phase === 'complete'
      ? 'Chiffres du serveur à ' + new Date(s.completedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ' · pas en direct' + pending
      : s.phase === 'loading' ? 'Chargement des chiffres du serveur' + (s.rows ? ' · ' + s.rows + ' enregistrement(s) reçu(s)' : '') + ' · chiffres indisponibles'
        : (s.phase === 'incomplete' ? 'Chiffres incomplets' : 'Échec du chargement') + ' · ' + (errors[s.error] || 'Serveur indisponible') + pending + ' · chiffres indisponibles';
    /* Le nom que l'opérateur connaît (« Browse »), pas l'identifiant technique. */
    var shop = merchant();
    try { var d = window.KiwiVenue && window.KiwiVenue.getCurrentVenueData && window.KiwiVenue.getCurrentVenueData(); if (d && d.name && (d.slug || slugify(d.name)) === shop) shop = d.name; } catch (_) {}
    status.textContent = shop + ' · ' + message;
    status.setAttribute('data-state', s.phase);
    status.setAttribute('aria-busy', String(s.phase === 'loading'));
  }
  // When the console opens a client with ?op=1, make it unmistakable that this is
  // the operator looking at THAT client (not the operator's own account), and
  // give a one-click way back. Read-only affordance; no client data is altered.
  function initOperatorBanner(confirmed) {
    if (!confirmed || !opMode() || document.getElementById('kiwi-op-banner')) return;
    var bar = el('div');
    bar.id = 'kiwi-op-banner';
    bar.setAttribute('style', 'position:fixed;top:0;left:0;right:0;z-index:2147482000;display:flex;align-items:center;' +
      'justify-content:center;flex-wrap:wrap;gap:10px;padding:7px 14px;background:linear-gradient(90deg,#053B2C,#0B6E4F);color:#eafff4;' +
      'font:600 12.5px/1.35 -apple-system,BlinkMacSystemFont,"Inter Tight",Inter,sans-serif;letter-spacing:.02em;' +
      'box-shadow:0 2px 14px -5px rgba(0,0,0,.55)');
    var dot = el('span');
    dot.setAttribute('style', 'width:7px;height:7px;border-radius:50%;background:#7DF2B0');
    bar.appendChild(dot);
    bar.appendChild(document.createTextNode('Vue opérateur'));
    var status = el('span');
    status.id = 'kiwi-op-snapshot';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    bar.appendChild(status);
    var back = el('a', null, 'Retour console ›');
    back.setAttribute('href', '/kiwi-admin#merchant/' + encodeURIComponent(merchant()) + '/summary');   // retour au dossier de ce client, pas à l'accueil de la console
    back.setAttribute('style', 'margin-inline-start:14px;color:#7DF2B0;text-decoration:none;font-weight:700');
    bar.appendChild(back);
    var refresh = el('button', null, 'Actualiser');
    refresh.type = 'button';
    refresh.setAttribute('aria-label', 'Actualiser les données du client');
    refresh.setAttribute('style', 'margin-inline-start:4px;padding:5px 9px;border:1px solid rgba(125,242,176,.38);border-radius:999px;' +
      'background:transparent;color:#eafff4;font:700 11px/1 inherit;cursor:pointer');
    refresh.onclick = function () { location.reload(); };
    bar.appendChild(refresh);
    document.body.appendChild(bar);
    paintSnapshot();
    try {
      var pt = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
      function fitBanner() { var h = bar.offsetHeight || 34; document.body.style.paddingTop = (pt + h) + 'px'; document.documentElement.classList.add('kiwi-op-view'); document.documentElement.style.setProperty('--kiwi-op-h', h + 'px'); }   // dashboard-shell.css lowers the sticky top bar and sidebar by --kiwi-op-h
      fitBanner();
      if (window.ResizeObserver) new window.ResizeObserver(fitBanner).observe(bar);
    } catch (_) { console.warn("[live-link] fitBanner failed"); }
  }

  // In operator view, skip the client's PIN lock — the operator is not the staff
  // and should land straight on the dashboard. Uses the app's own skip control so
  // the normal reveal (card entrance, etc.) still runs.
  function opSkipLock(confirmed) {
    if (!confirmed || !opMode()) return;
    var tries = 0;
    (function attempt() {
      var lock = document.querySelector('[data-kiwi-lock]');
      // Done once the lock is gone or already unlocking. The skip button exists in
      // the static HTML before its click handler is wired, so keep clicking until
      // the lock actually reacts rather than clicking once into the void.
      if (!lock || lock.classList.contains('is-unlocking')) return;
      var skip = document.querySelector('[data-kiwi-skip]');
      if (skip) { try { skip.click(); } catch (_) { console.warn("[live-link] attempt failed"); } }
      if (tries++ < 30) setTimeout(attempt, 120);
    })();
  }

  /* ─── le sondage des retraits, côté CAISSE ───
   * La caisse n'a pas de magasin de ventes à remplir, donc initPump() ne tourne
   * pas ici et rien ne lui apprendrait qu'une vente a été sortie des livres. Or
   * c'est l'écran du comptoir : une vente d'essai passée pendant l'installation
   * reste dans « encaissé aujourd'hui » sous les yeux du commerçant, alors que
   * l'opérateur vient de lui dire au téléphone qu'elle était retirée.
   *
   * Lent à dessein — 90 s, plus un passage immédiat au réveil de l'onglet. Ce
   * n'est pas de l'encaissement, c'est une correction d'après-coup : la faire
   * arriver dans la minute suffit, et une caisse en plein service a mieux à
   * faire que de sonder. Ne demande QUE la liste des retraits (voids=1), donc
   * une requête minuscule qui ne rejoue jamais la journée. */
  var VOID_MS = 15000;
  function watchVoids() {
    if (!on()) return;
    var timer = null, busy = false, wait = VOID_MS, signature = null;
    function arm() {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!document.hidden) timer = setTimeout(tick, window.KiwiPoll?.delay(wait) ?? wait);
    }
    function tick() {
      if (document.hidden || busy) return;
      var m = merchant();
      if (!m) { arm(); return; }
      busy = true;
      fetch('/api/feed?voids=1&merchant=' + encodeURIComponent(m), { headers: { Accept: 'application/json' }, signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined })
        .then(function (r) { return (r && r.ok) ? r.json() : null; })
        .then(function (d) {
          if (merchant() !== m) return;
          if (d && Array.isArray(d.voided)) {
            var next = JSON.stringify([m, d.voided]);
            wait = next === signature ? Math.min(120000, wait * 2) : VOID_MS;
            signature = next;
            applyVoids(d.voided, m);
          } else wait = Math.min(120000, wait * 2);
        })
        .catch(function () { wait = Math.min(120000, wait * 2); })
        .then(function () { busy = false; arm(); });
    }
    function poke() {
      if (timer) clearTimeout(timer);
      timer = null; wait = VOID_MS;
      if (!document.hidden) tick();
    }
    try {
      document.addEventListener('visibilitychange', poke);
      document.addEventListener('kiwi:request-wake', function (e) {
        var names = e && e.detail && e.detail.features;
        if (!names || /(^|,)(sale-|store-credit|quarantine|pressing)/.test(names.join(','))) poke();   // `sales`, une vente de plus, n'en annule aucune
      });
      window.addEventListener('focus', poke);
      window.addEventListener('online', poke);
    } catch (_) { console.warn("[live-link] poke failed"); }
    tick();
  }

  function boot() {
    // The feed pump belongs to the DASHBOARD, the only page with a sales store
    // to fill (KiwiSales lives in venues.js, which the tills don't load). A till
    // still runs everything else here: postSale, the offline queue, the ping
    // that wakes the owner's dashboard.
    var tillPage = /\/kiwi-caisse(?:\.html)?\/?$/.test(location.pathname || '');
    if (opMode() && !tillPage) {
      /* Query parameters request a scope; /api/me authorizes it. A confirmed God
         Mode view receives the whole entitled ledger exactly once, then becomes
         a stable snapshot. Owners keep the normal live 2.5 s feed. */
      var identity = window.KiwiIdentity;
      function snapshotUnavailable(reason) {
        publishSnapshot({ phase: 'error', merchant: merchant(), pages: 0, rows: 0, completedAt: 0, error: reason });
      }
      if (identity && identity.ready && typeof identity.ready.then === 'function') {
        identity.ready.then(function (state) {
          var confirmed = !!(state && state.operator === true);
          if (!confirmed) { snapshotUnavailable('identity'); return; }
          /* The banner and PIN bypass do not depend on the sales store. Some
             dashboard bundles publish KiwiSales a beat after DOMContentLoaded;
             coupling all operator UI to its presence made an authenticated view
             look half-authorized. Give that store one short boot window, never a
             recurring data poll. */
          initOperatorBanner(true);
          publishSnapshot({ phase: 'loading', merchant: merchant(), pages: 0, rows: 0, completedAt: 0, error: null });
          opSkipLock(true);
          var tries = 0;
          (function startSnapshot() {
            if (window.KiwiSales) { initPump(true); return; }
            if (tries++ < 20) setTimeout(startSnapshot, 50);
            else snapshotUnavailable('ledger');
          })();
        }, function () { snapshotUnavailable('identity'); });
      }
      else snapshotUnavailable('identity');
    }
    else if (window.KiwiSales) initPump(false);
    // Pas de magasin de ventes ⇒ nous sommes sur une caisse : elle n'a pas
    // besoin du flux, mais elle doit apprendre les retraits (voir watchVoids).
    else watchVoids();
    // Retry the queue whenever the network comes back, on every page (a till is
    // where the sales are, and it is the device most likely to be offline).
    /* Opening IndexedDB and atomically importing the legacy queue is async.
       Flush only after that choice has settled, otherwise the old array and
       the new outbox could race to submit the same sale (the server would
       dedupe it, but the terminal would briefly report two debts). */
    var recoveryStarted = false, lastWake = 0;
    function startRecovery() {
      if (recoveryStarted) return;
      recoveryStarted = true;
      function wake(force) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        var now = Date.now();
        if (!force && now - lastWake < 1000) return;
        lastWake = now;
        initOutbox().then(function () { return flushQueue(force === true); }).catch(function () { scheduleRecovery(); });
      }
      window.addEventListener('online', function () { wake(true); });
      window.addEventListener('focus', function () { wake(false); });
      document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(false); });
      document.addEventListener('kiwi-paired', function () { lastWake = 0; wake(true); });
      document.addEventListener('kiwi-config', function () { wake(false); });
      // WebViews sometimes miss online/focus. Probe pending debt only; failed
      // requests retain their own backoff and never change identity or payload.
      function watchdog() {
        if (queueStatus().pending > 0) wake(false);
        setTimeout(watchdog, 30000);
      }
      setTimeout(watchdog, 30000);
      wake(false);
    }
    if (!opMode()) startRecovery();
    else if (tillPage) {
      // Inspecting a support till is still read-only. Explicitly opening or
      // resuming its service enables the same recovery as a paired till.
      document.addEventListener('kiwi:caisse-service-ready', startRecovery);
      if (window.KiwiTillServiceReady === merchant()) startRecovery();
    }
    /* Operator UI is mounted only in the signed-identity branch above. An URL
       containing `op=1` alone must show neither the banner nor the PIN bypass. */
  }
  function startBoot() {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
  }
  /* Un appareil neuf : les ventes de la semaine avant toute l'histoire (kept-ledger.js › recent). */
  if (kept) kept.connect({ merchant: merchant, read: readFeed, place: function (rows, tenant) { if (merchant() === tenant && !feedComplete[tenant]) { accumulateFeed(rows, tenant); bridgeToStore(); } } });
  if (window.KiwiDashboardBoot?.whenUnlocked) window.KiwiDashboardBoot.whenUnlocked(startBoot);
  else startBoot();
  document.addEventListener('kiwi:clock-skew', function (e) { var v = Number(e && e.detail && e.detail.skewMs); if (Number.isFinite(v) && window.KiwiLive) window.KiwiLive.skewMs = v; }); /* heure de confiance de la caisse (assets/pairing-commit.js) : KiwiLive.now() */
  window.KiwiLive = {
    now: function () { return Date.now() + (window.KiwiLive.skewMs || 0); }, isOn: on, merchant: merchant, moneyStorageReady: moneyStorageReady, postSale: postSale, postRefund: postRefund,
    snapshotStatus: function () { return operatorSnapshot ? Object.assign({}, operatorSnapshot) : null; },
    moneyId: function (entry) { var m = merchant(); return m && entry ? stableId(m, entry) : ''; }, watchFeed: watchFeed,
    flush: flushQueue, retrySale: retrySale, retryBlockedSales: retryBlockedSales,
    pending: function () { return saleQueue.count(); },
    quarantineRows: quarantineRows,
    quarantineHeld: function (id, tenant) { return quarantineUpdate(id, tenant, false); },
    quarantineSettled: function (id, tenant) { return quarantineUpdate(id, tenant, true); },
    queueRecoveryCopies: function (key, ack) { return saleQueue.recoveryCopies(key, ack); }, queueStatus: queueStatus, refreshQueue: refreshOutboxStatus,
    /* Le serveur a confirmé la portée opérateur : le slug de l'adresse peut
       enfin s'épingler. Seul identity.js appelle ceci, après /api/me. */
    confirmScope: function (slug) {
      scopeConfirmed = true;
      var s = String(slug || '').trim();
      if (s) pin(s);
      return true;
    },
    /* Ce que le serveur a sorti des livres, à la dernière réponse. Pour un
       module métier monté APRÈS le premier passage : l'événement lui a échappé,
       l'état, non. */
    voidedRefs: voided,
    voidedSaleIds: voidedSaleIds,
    voidEvents: voidedEventList,
    /* What the assistant prints under an answer: which tenant it is reading,
       when the server last answered, how many rows it has bridged, and how
       many sales this device still owes the server. A number a merchant can
       trace is a number a merchant can argue with. */
    /* Unique identifier formula for sales rows in D1. Deterministic across all
       surfaces (dashboard, caisses, reprints) to guarantee 1 sale = 1 invoice. */
    saleIdFor: function (entry, m) { return stableId(m || merchant(), entry); },
    canonicalSaleId: canonicalSaleId,
    status: function () {
      /* La file relit tout le stockage de l'appareil : seulement pour qui la regarde (l'accueil
         demande l'état à chaque chiffre qu'il dessine, pour savoir si le livre est complet). */
      var queue = null, owed = function () { return queue || (queue = queueStatus()); };
      return {
        on: on(), merchant: merchant(), lastSync: lastSync, feedError: lastFeedError,
        bridged: kept ? kept.count(merchant(), feedSales) : feedSales.length, backfillComplete: !!feedComplete[merchant()],
        get queued() { return owed().total; }, get queue() { return owed(); },
        snapshot: operatorSnapshot ? Object.assign({}, operatorSnapshot) : null,
      };
    },
  };
  window.KiwiLiveLink = window.KiwiLive;
})();

/* Transfer custody without discarding an unresolved money operation. */
(function () {
  'use strict';
  var running = null;
  function clean(value) {
    if (Array.isArray(value)) return value.map(clean);
    if (!value || typeof value !== 'object') return value;
    var out = Object.create(null);
    Object.keys(value).forEach(function (key) {
      if (!key.startsWith('_') && !/approval|password|pin|token|secret|credential|pairing|staffcode/i.test(key)) out[key] = clean(value[key]);
    });
    return out;
  }
  function sync() {
    if (running) return running;
    var live = window.KiwiLive;
    if (!live || !live.quarantineRows) return Promise.resolve();
    running = live.quarantineRows().then(async function (rows) {
      for (var row of rows) {
        var controller = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = controller ? setTimeout(function () { controller.abort(); }, 15000) : null;
        try {
          var body = row._serverHeld ? { action: 'status', merchant: row.merchant, id: row.id }
            : { action: 'upload', merchant: row.merchant, payload: clean(row), reason: row._error };
          var response = await fetch('/api/quarantine', { method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller ? controller.signal : undefined });
          if (!response.ok) continue;
          var data = await response.json();
          if (!data.ok || data.id !== row.id) continue;
          if (['approved', 'declined'].includes(data.status)) await live.quarantineSettled(row.id, row.merchant);
          else if (['pending', 'approving'].includes(data.status)) await live.quarantineHeld(row.id, row.merchant);
        } catch (_) { /* Local custody remains intact until a verified response. */ }
        finally { if (timer != null) clearTimeout(timer); }
      }
    }).catch(function () { console.warn("[live-link] sync failed"); }).finally(function () { running = null; });
    return running;
  }
  // No timers of its own: the till's send cycle (boot, reconnect, every feed
  // poll) calls kick(), which syncs at most every 30 s.
  var lastKick = 0;
  function kick() {
    var now = Date.now();
    if (running || now - lastKick < 30000) return;
    lastKick = now;
    sync();
  }
  window.KiwiQuarantine = { sync: sync, kick: kick };
})();
