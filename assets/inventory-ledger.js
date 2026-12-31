/* Kiwi Inventory Ledger — append-only stock truth shared by dashboard/caisse.
 * Quantities are movements, never overwritten snapshots. Local-first writes are
 * queued and replayed idempotently to /api/inventory/movements. */
(function () {
  'use strict';
  /* GENERATED SHARED KiwiRecipeUnits BEGIN */
  /* Copy of functions/api/_rules-recipe-units.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiRecipeUnits = (function () {
    const UNITS = [
      { id: 'mg', label: 'Milligramme (mg)', family: 'mass', factor: 0.001 },
      { id: 'g', label: 'Gramme (g)', family: 'mass', factor: 1 },
      { id: 'kg', label: 'Kilogramme (kg)', family: 'mass', factor: 1000 },
      { id: 'ml', label: 'Millilitre (ml)', family: 'volume', factor: 1 },
      { id: 'cl', label: 'Centilitre (cl)', family: 'volume', factor: 10 },
      { id: 'L', label: 'Litre (L)', family: 'volume', factor: 1000 },
      { id: 'unité', label: 'Unité', family: 'count', factor: 1 },
      { id: 'douzaine', label: 'Douzaine', family: 'package', factor: 1 },
      { id: 'lot', label: 'Lot', family: 'package', factor: 1 },
      { id: 'paquet', label: 'Paquet', family: 'package', factor: 1 },
      { id: 'sachet', label: 'Sachet', family: 'package', factor: 1 },
      { id: 'sac', label: 'Sac', family: 'package', factor: 1 },
      { id: 'boîte', label: 'Boîte', family: 'package', factor: 1 },
      { id: 'carton', label: 'Carton', family: 'package', factor: 1 },
      { id: 'barquette', label: 'Barquette', family: 'package', factor: 1 },
      { id: 'bouteille', label: 'Bouteille', family: 'package', factor: 1 },
      { id: 'canette', label: 'Canette', family: 'package', factor: 1 },
      { id: 'bocal', label: 'Bocal', family: 'package', factor: 1 },
      { id: 'pot', label: 'Pot', family: 'package', factor: 1 },
      { id: 'bidon', label: 'Bidon', family: 'package', factor: 1 },
      { id: 'seau', label: 'Seau', family: 'package', factor: 1 },
      { id: 'fût', label: 'Fût', family: 'package', factor: 1 },
      { id: 'bac', label: 'Bac', family: 'package', factor: 1 },
      { id: 'botte', label: 'Botte', family: 'package', factor: 1 },
      { id: 'caisse', label: 'Caisse', family: 'package', factor: 1 },
      { id: 'plateau', label: 'Plateau', family: 'package', factor: 1 },
      { id: 'rouleau', label: 'Rouleau', family: 'package', factor: 1 },
    ];
    const key = (value) => String(value == null ? '' : value).trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
    const aliases = {
      mg: 'mg', milligramme: 'mg', milligrammes: 'mg',
      g: 'g', gr: 'g', gramme: 'g', grammes: 'g',
      kg: 'kg', kilo: 'kg', kilos: 'kg', kilogramme: 'kg', kilogrammes: 'kg',
      ml: 'ml', millilitre: 'ml', millilitres: 'ml',
      cl: 'cl', centilitre: 'cl', centilitres: 'cl',
      l: 'L', litre: 'L', litres: 'L',
      unite: 'unité', unites: 'unité', unit: 'unité', units: 'unité', piece: 'unité', pieces: 'unité',
      douzaine: 'douzaine', douzaines: 'douzaine', dozen: 'douzaine',
      lot: 'lot', lots: 'lot', paquet: 'paquet', paquets: 'paquet', pack: 'paquet', packs: 'paquet',
      sachet: 'sachet', sachets: 'sachet', sac: 'sac', sacs: 'sac',
      boite: 'boîte', boites: 'boîte', box: 'boîte', boxes: 'boîte', carton: 'carton', cartons: 'carton',
      barquette: 'barquette', barquettes: 'barquette', bouteille: 'bouteille', bouteilles: 'bouteille',
      canette: 'canette', canettes: 'canette', bocal: 'bocal', bocaux: 'bocal', pot: 'pot', pots: 'pot',
      bidon: 'bidon', bidons: 'bidon', seau: 'seau', seaux: 'seau', fut: 'fût', futs: 'fût',
      bac: 'bac', bacs: 'bac', botte: 'botte', bottes: 'botte', caisse: 'caisse', caisses: 'caisse',
      plateau: 'plateau', plateaux: 'plateau', rouleau: 'rouleau', rouleaux: 'rouleau',
    };
    const byId = new Map(UNITS.map((unit) => [unit.id, unit]));
    function normalize(value, fallback = 'unité') { return aliases[key(value)] || (fallback === '' ? '' : (aliases[key(fallback)] || 'unité')); }
    function info(value) { return byId.get(normalize(value, '')) || null; }
    function convert(qty, from, to) {
      const a = info(from), b = info(to), n = Number(qty);
      if (!Number.isFinite(n) || n < 0 || !a || !b) return null;
      if (a.id === b.id) return n;
      if (!['mass', 'volume'].includes(a.family) || a.family !== b.family) return null;
      return n * a.factor / b.factor;
    }
    function unitCost(cost, pricedBy, wantedUnit) {
      const one = convert(1, wantedUnit, pricedBy), n = Number(cost);
      return one == null || !Number.isFinite(n) ? null : n * one;
    }
    // Movement wire format: authoritative integer milli-units, including signed exits.
    function movementMilli(raw) {
      const qty = Number(raw && (raw.qty ?? raw.quantity));
      return raw && raw.qtyMilli != null ? Math.round(Number(raw.qtyMilli))
        : Math.round((Number.isFinite(qty) ? qty : 0) * 1000);
    }
    function recipeQuantity(line, quantity, yieldQuantity) {
      const number = v => Number.isFinite(+v) ? +v : 0;
      const per = line.stockQty != null ? number(line.stockQty) : number(line.qty);
      return per * quantity / (number(yieldQuantity) > 0 ? number(yieldQuantity) : 1);
    }
    return { UNITS, normalize, info, convert, unitCost, movementMilli, recipeQuantity };
  })();
  /* GENERATED SHARED KiwiRecipeUnits END */


  var PREFIX = 'kiwi:inventoryLedger:v1:';
  var subs = new Set();
  var syncing = false;
  /* Les motifs qu'une caisse écrit sans autorisation : la même liste que
   * AUTOMATIC_REASONS dans functions/api/inventory/movements.js. */
  var AUTOMATIC = { 'sale': 1, 'sale-reversal': 1 };
  /* LA LIGNE D'UNE BOUTIQUE SUIT SON CATALOGUE.
   * Elle raconte un stock que le catalogue a déjà bougé (maison-stock-
   * movements.js). La caisse n'a donc pas de code à donner : le serveur vérifie
   * que ce mouvement est bien dans le catalogue reçu (functions/api/
   * _stock-author.js). Or le catalogue part 900 ms après le geste. Jusque-là la
   * ligne attend dans la file sans retenir les ventes derrière elle. `asked` :
   * celles pour qui un responsable tape son code, c'est son nom qu'elles
   * porteront (hold / release). */
  var DIRTY = 'kiwiCatalogDirty:v1:';   // posé par boutique-catalog-parts.js tant que le serveur n'a pas dit oui
  var UNDONE = 'Annulation · autorisation refusée';
  var EARLY_MAX = 6;
  var asked = new Set();
  var early = new Map();   // id → { n: réponses « pas encore », at: prochain essai }
  var soonTimer = 0, soonN = 0;
  function tells(r) {
    var m = r && r.meta && r.meta.module;
    return !!r && !AUTOMATIC[r.reason] && String(r.id).indexOf('mz-') === 0 && (m === 'boutique' || m === 'maison');
  }
  /* Quatre essais rapprochés après un geste, puis le tour régulier. */
  function soon() {
    if (soonTimer || soonN >= 4) return;
    soonN++;
    soonTimer = setTimeout(function () { soonTimer = 0; sync(); }, 2500 * soonN) || 1;
  }
  function waiting(d, m) {
    var out = new Set(asked);
    if (!d.queued.some(function (id) { return String(id).indexOf('mz-') === 0; })) return out;
    var now = Date.now(), unsent = false;
    var rows = new Map(d.rows.map(function (r) { return [r.id, r]; }));
    /* Au tableau de bord, la session du patron suffit : rien à attendre. */
    try { unsent = !window.KiwiDashboardBoot && !!localStorage.getItem(DIRTY + m); } catch (_) {}
    d.queued.forEach(function (id) {
      var e = early.get(id);
      if ((e && e.at > now) || (unsent && tells(rows.get(id)))) out.add(id);
    });
    if (out.size > asked.size) soon();
    return out;
  }
  /* « Pas encore dans le catalogue reçu » : on réessaie, de plus en plus loin. */
  function postpone(ids) {
    var out = new Set();
    (ids || []).forEach(function (id) {
      var n = ((early.get(id) || {}).n || 0) + 1;
      if (n > EARLY_MAX) { early.delete(id); return; }
      early.set(id, { n: n, at: Date.now() + Math.min(120000, 2000 * Math.pow(3, n - 1)) });
      out.add(id);
    });
    if (out.size) soon();
    return out;
  }
  function hold(ids) { (ids || []).forEach(function (id) { asked.add(id); }); }
  /* `why` : le responsable n'a pas dit oui et la marchandise est revenue à sa
   * place. La ligne et son contre-mouvement s'annulent : ils restent ici. */
  function release(ids, why) {
    ids = ids || []; ids.forEach(function (id) { asked.delete(id); });
    if (!why || !ids.length || !real() || !merchant()) return;
    var d = read(); setAside(d, ids, why); write(d);
  }
  /* Les lignes que l'ancienne règle avait mises de côté (« un code, sinon rien »)
   * repartent une fois. Pas celles d'un geste refusé puis défait. */
  function retell(d) {
    if (d.retold) return;
    d.retold = 1;
    var back = d.rows.filter(function (r) { return r.blocked && tells(r) && (r.refused || 'reason-forbidden') === 'reason-forbidden'; });
    back.filter(function (r) { return r.note === UNDONE; }).forEach(function (u) {
      var at = back.indexOf(u), of = -1;
      for (var i = 0; i < at; i++) if (back[i].variantId === u.variantId && back[i].qty === -u.qty) of = i;
      back.splice(at, 1); if (of >= 0) back.splice(of, 1);
    });
    back.forEach(function (r) { r.blocked = 0; r.refused = ''; if (d.queued.indexOf(r.id) < 0) d.queued.push(r.id); });
  }
  var cachedKey = '';
  var cachedRaw = null;
  var cachedDoc = null;
  var cachedSnapshotDoc = null;
  var cachedSnapshot = null;
  var health = { lastStatus: 0, lastError: '', lastAttemptAt: 0, lastAcknowledgedAt: 0, storageError: false, corrupt: '', corruptUnsaved: false };

  function real() {
    try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) || !!window.KiwiPlatform?.isPaired?.() || !!paired(); }
    catch (_) { return !!paired(); }
  }
  function paired() { try { return window.KiwiPlatform?.pairedVenue?.() || JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); } catch (_) { return null; } }
  /* QUEL MAGASIN ÉCRIT CE MOUVEMENT DE STOCK ?
   * L'appairage (`kiwiPairedVenue`) est l'identité du COMPTE derrière ce
   * comptoir, pas de l'établissement qu'on regarde. Un commerçant qui tient un
   * pressing, un restaurant et une boutique le voyait donc empiler trois stocks
   * dans un seul registre : une réception de tissu au pressing atterrissait sur
   * la même clé que le réassort du café.
   * `KiwiCloudDoc.currentSlug()` est la chaîne canonique (cloud-doc.js) :
   * établissement à l'écran d'abord, appairage ensuite, flux Live en dernier.
   * On la suit ; l'appairage ne reste qu'un filet quand cloud-doc n'a pas
   * encore répondu (ou n'est pas chargé sur cette page). */
  function merchant() {
    try {
      if (window.KiwiCloudDoc && window.KiwiCloudDoc.currentSlug) {
        var cur = window.KiwiCloudDoc.currentSlug(); if (cur) return String(cur).slice(0, 64);
      }
    } catch (_) {}
    try {
      if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedMerchant === 'function') {
        var pm = window.KiwiPlatform.pairedMerchant();
        if (pm) return pm;
      }
    } catch (_) {}
    var p = paired();
    if (p && p.merchant) return String(p.merchant).slice(0, 64);
    try {
      if (window.KiwiLive && window.KiwiLive.merchant) {
        var m = window.KiwiLive.merchant(); if (m) return String(m).slice(0, 64);
      }
    } catch (_) {}
    return '';
  }
  function terminalId() {
    try { return String(localStorage.getItem('kiwi:caisse:terminal-id:v1') || '').trim().slice(0, 80); }
    catch (_) { return ''; }
  }
  function key() { return PREFIX + merchant(); }
  function blank() {
    return { cursor: 0, base: {}, rows: [], queued: [], unitId: '', locationId: '', economatLocationId: '', opened: [], synced: 0 };
  }
  function retainScope(d, scope) {
    if (!scope || typeof scope !== 'object') return d;
    d.unitId = String(scope.unitId || '').slice(0, 80);
    d.locationId = String(scope.locationId || '').slice(0, 80);
    d.economatLocationId = String(scope.economatLocationId || '').slice(0, 80);
    return d;
  }
  function unitId() { return String(read().unitId || '').slice(0, 80); }
  function locationId() {
    var d = read();
    return String(d.locationId || d.economatLocationId || 'principal').slice(0, 80);
  }
  function effectiveLocation(d, value) {
    var id = String(value || 'principal').slice(0, 80);
    return id === 'principal' && d.economatLocationId ? d.economatLocationId : id;
  }
  /* UNE PASSE : le stock de tout un rayon, lu d'affilée. Le registre n'est chargé
   * et comparé qu'une fois (jusqu'à 1,5 Mo de texte chez un commerce qui tourne,
   * relu cinq fois par article sinon), et les soldes initiaux qui manquent
   * partent ensemble à la fin. Un par un, chaque écriture était annoncée,
   * l'annonce relançait le rendu et le rendu écrivait le suivant, l'un DANS
   * l'autre : 200 articles sur un appareil neuf, 8 s d'écran figé (30 déc. 2026).
   * Un autre onglet a pu écrire pendant la passe : `flush` relit, garde ses
   * lignes et n'ajoute que les soldes qui n'y sont pas. */
  var depth = 0, pin = null, known = null, staged = [], flushing = false;
  function pass(fn) {
    depth++;
    try { return fn(); }
    finally { if (!--depth) { pin = null; known = null; shelf = null; flush(); } }
  }
  function flush() {
    if (!staged.length) return;
    var rows = staged; staged = [];
    /* L'annonce de cette écriture relance un rendu, donc une passe. Stockage plein, elle retrouverait les mêmes soldes et tournerait en rond : la prochaine passe les reprendra. */
    if (flushing) { cachedKey = ''; cachedRaw = null; cachedDoc = null; cachedSnapshotDoc = null; cachedSnapshot = null; return; }
    var d = read(), ids = new Set(d.rows.map(function (r) { return r.id; }).concat(d.opened));
    rows.forEach(function (m) { if (!ids.has(m.id)) { d.rows.push(m); d.queued.push(m.id); } });
    flushing = true;
    try { write(d); } finally { flushing = false; }
    setTimeout(sync, 0);
  }
  function read() {
    if (pin) return pin;
    var d = load(); if (depth) pin = d;
    return d;
  }
  function load() {
    if (!real() || !merchant()) return blank();
    try {
      var k = key();
      var raw = localStorage.getItem(k) || 'null';
      if (cachedDoc && cachedKey === k && cachedRaw === raw) return cachedDoc;
      /* UN REGISTRE ILLISIBLE N'EST JAMAIS ÉCRASÉ EN SILENCE. Avant, il
       * devenait un registre vide et le prochain mouvement réécrivait la clé :
       * les sorties jamais reçues par le serveur disparaissaient. La copie brute
       * part en quarantaine (une clé par contenu) ; si elle ne peut pas y aller,
       * write() refuse de toucher à l'original et l'état le dit. */
      var d = null, bad = false;
      try { d = JSON.parse(raw); } catch (_) { bad = true; }
      if (raw !== 'null' && (!d || typeof d !== 'object' || Array.isArray(d))) bad = true;
      if (bad) {
        var qk = k + ':corrupt:' + hash(raw);
        try { if (localStorage.getItem(qk) == null) localStorage.setItem(qk, raw); health.corrupt = qk; health.corruptUnsaved = false; }
        catch (_) { health.corrupt = qk; health.corruptUnsaved = true; }
        d = null;
      }
      if (!d || typeof d !== 'object') d = blank();
      d.base = d.base && typeof d.base === 'object' ? d.base : {};
      d.rows = Array.isArray(d.rows) ? d.rows : [];
      d.queued = Array.isArray(d.queued) ? d.queued : [];
      d.cursor = Math.max(0, +d.cursor || 0);
      d.unitId = String(d.unitId || '').slice(0, 80);
      d.locationId = String(d.locationId || '').slice(0, 80);
      d.economatLocationId = String(d.economatLocationId || '').slice(0, 80);
      d.opened = Array.isArray(d.opened) ? d.opened : [];
      d.synced = d.synced ? 1 : 0;
      cachedKey = k; cachedRaw = raw; cachedDoc = d;
      cachedSnapshotDoc = null; cachedSnapshot = null;
      return d;
    } catch (_) { return blank(); }
  }
  function balanceKey(r, d) {
    return [r.itemId || '', r.variantId || '', effectiveLocation(d, r.locationId)].join('|');
  }
  /* Au-delà de `max` lignes, les plus anciennes lignes ACQUITTÉES se fondent
   * dans le solde de base. Une ligne que le serveur n'a pas encore reçue (curseur
   * nul : en file, ou mise de côté) n'est jamais fondue ni jetée : c'était le cas
   * avant, et un registre de plus de 6 000 lignes perdait en silence des sorties
   * que D1 n'avait jamais vues. */
  function compact(d, max, keep) {
    max = max || 6000; keep = keep || 4000;
    if (d.rows.length <= max) return d;
    if (!Array.isArray(d.opened)) d.opened = [];
    var tail = new Set(d.rows.slice(-keep).map(function (r) { return r.id; }));
    var out = [];
    var live = Date.now() - 30 * 86400000;
    d.rows.forEach(function (r) {
      /* Un lot daté d'un commerce se garde tant que sa date compte : trois jours de ventes d'une épicerie
       * suffisaient à fondre la livraison de yaourts, et sa date avec. */
      if (tail.has(r.id) || !(+r.cursor > 0) || (r.meta && r.meta.module && +r.meta.expiresAt > live)) { out.push(r); return; }
      /* Un solde initial fondu doit rester connu par son id : sans cela,
       * ensureOpening le réécrivait au prochain rendu (stock compté deux fois,
       * puis 409 au serveur qui l'avait déjà sous un autre horodatage). */
      if (r.reason === 'opening' && d.opened.indexOf(r.id) < 0) d.opened.push(r.id);
      var k = balanceKey(r, d);
      d.base[k] = Math.round(((+d.base[k] || 0) + (+r.qty || 0)) * 1000) / 1000;
    });
    d.rows = out;
    /* Les soldes initiaux restent tous connus : un par article, variante et
     * emplacement, la liste suit la taille du catalogue. La couper à 20 000
     * laissait ensureOpening réécrire un solde déjà fondu (stock compté deux
     * fois). On retire seulement les doublons. */
    if (d.opened.length > 20000) d.opened = Array.from(new Set(d.opened));
    return d;
  }
  /* UN STOCKAGE PLEIN NE DOIT PAS AVALER LES MOUVEMENTS EN SILENCE.
   * Si l'écriture échoue (quota du navigateur), on refond l'historique acquitté
   * à 1 000 lignes — la file, elle, reste entière — et on réessaie. Si cela
   * échoue encore, l'état le dit (`status().storageError`) et le battement de la
   * caisse le remonte à la console : avant, la vente ne laissait aucune trace. */
  function write(d, batch) {
    pin = null; known = null;
    var k = key(); var next = d; var raw;
    if (health.corruptUnsaved && health.corrupt && health.corrupt.indexOf(k + ':corrupt:') === 0) {
      health.storageError = true;
      if (!batch) subs.forEach(function (fn) { try { fn(); } catch (_) {} });
      return;
    }
    try {
      next = compact(d); raw = JSON.stringify(next);
      try { localStorage.setItem(k, raw); }
      catch (error) {
        // Consumption retries through add() after a batch failure, so quota
        // compaction and subsequent costs follow the original per-row path.
        if (batch) throw error;
        next = compact(next, 1000, 1000); raw = JSON.stringify(next); localStorage.setItem(k, raw);
      }
      cachedKey = k; cachedRaw = raw; cachedDoc = next;
      cachedSnapshotDoc = null; cachedSnapshot = null;
      health.storageError = false;
    } catch (_) {
      health.storageError = true;
      cachedKey = ''; cachedRaw = null; cachedDoc = null;
      cachedSnapshotDoc = null; cachedSnapshot = null;
    }
    if (!batch || !health.storageError) subs.forEach(function (fn) { try { fn(); } catch (_) {} });
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  function uuid() {
    try { if (crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (_) {}
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  function clean(raw) {
    raw = raw || {};
    var qty = KiwiRecipeUnits.movementMilli(raw) / 1000;
    return {
      id: String(raw.id || ('inv-' + uuid())).slice(0, 80),
      itemId: String(raw.itemId || '').slice(0, 80),
      variantId: String(raw.variantId || '').slice(0, 80),
      locationId: String(raw.locationId || 'principal').slice(0, 80),
      qty: qty, reason: String(raw.reason || 'manual').slice(0, 32),
      /* Un coût unitaire est un taux, pas un montant : arrondi au centime, un
       * ingrédient tenu au gramme (0,008 MAD) devient 0,01 — 25 % d'écart sur
       * tout le coût matière. Les montants, eux, s'arrondissent en aval. */
      unitCost: raw.unitCost == null || !Number.isFinite(+raw.unitCost) ? null : Math.max(0, Math.round(+raw.unitCost * 10000) / 10000),
      currency: String(raw.currency || 'MAD').slice(0, 3),
      refType: String(raw.refType || 'manual').slice(0, 32),
      refId: String(raw.refId || '').slice(0, 100),
      note: String(raw.note || '').slice(0, 500), actor: String(raw.actor || '').slice(0, 100),
      occurredTs: Math.max(1, Math.round(+raw.occurredTs || Date.now())),
      reversalOf: String(raw.reversalOf || '').slice(0, 80),
      meta: raw.meta && typeof raw.meta === 'object' ? raw.meta : null,
      cursor: Math.max(0, +raw.cursor || 0),
      blocked: raw.blocked ? 1 : 0,
      refused: raw.refused ? String(raw.refused).slice(0, 40) : '',
    };
  }
  function add(raw) {
    if (!real() || !merchant()) return null;
    raw = Object.assign({}, raw || {});
    if (!raw.locationId) raw.locationId = locationId();
    var m = clean(raw);
    if (!m.itemId || !m.qty) return null;
    pin = null;
    var d = read();
    if (d.rows.some(function (r) { return r.id === m.id; })) return m;
    d.rows.push(m); d.queued.push(m.id); write(d);
    if (tells(m)) soonN = 0;
    setTimeout(sync, 0);
    return m;
  }
  // Preserve append order (including compaction boundaries), but publish once.
  // null signals a failed write so consumption can retry through legacy add().
  function addMany(rows) {
    if (!real() || !merchant() || (!Array.isArray(rows) && typeof rows !== 'function')) return null;
    var d = read();
    var ids = new Set(d.rows.map(function (r) { return r.id; }));
    var results = []; var changed = false;
    function append(raw) {
      raw = Object.assign({}, raw || {});
      if (!raw.locationId) raw.locationId = d.locationId || d.economatLocationId || 'principal';
      var m = clean(raw);
      if (!m.itemId || !m.qty) { results.push(null); return null; }
      results.push(m);
      if (ids.has(m.id)) return m;
      ids.add(m.id); d.rows.push(m); d.queued.push(m.id); changed = true;
      // Match the old per-add folding and base rounding exactly.
      var before = d.rows;
      compact(d);
      if (before !== d.rows) append.compactionVersion++;
      cachedSnapshotDoc = null; cachedSnapshot = null;
      return m;
    }
    append.has = function (id) { return ids.has(id); };
    append.compactionVersion = 0;
    // A producer can allocate costs against the staged ledger, including the
    // exact legacy compaction boundary, without publishing intermediate stock.
    if (typeof rows === 'function') rows(append);
    else rows.forEach(append);
    if (changed) {
      if (results.some(tells)) soonN = 0;
      write(d, true);
      setTimeout(sync, 0);
      if (health.storageError) return null;
    }
    return results;
  }
  /* A transfer pair is authored atomically by the server. This hook mirrors
   * only acknowledged rows into the local ledger and never queues them for a
   * second POST, so the browser cannot split the pair or mint authority. */
  function acknowledge(rows) {
    if (!real() || !merchant() || !Array.isArray(rows)) return 0;
    var d = read(); var byId = new Map(d.rows.map(function (r) { return [r.id, r]; })); var added = 0;
    rows.forEach(function (raw) {
      var m = clean(raw);
      if (!m.id || !m.itemId || !m.qty) return;
      if (!byId.has(m.id)) { d.rows.push(m); byId.set(m.id, m); added++; }
      else if (m.cursor) {
        /* Le serveur l'a acceptée (une sortie autorisée par code responsable,
         * maison-stock-movements.js pushApproved) : le refus que la file a pu
         * recevoir en l'envoyant sans code, juste avant, ne vaut plus. */
        var had = byId.get(m.id); had.cursor = m.cursor; had.blocked = 0; had.refused = ''; if (m.actor) had.actor = m.actor;
      }
      d.queued = d.queued.filter(function (id) { return id !== m.id; });
      /* Le curseur de lecture n'avance pas ici : il ne bouge qu'avec pull().
       * Le numéro d'une ligne qu'on vient d'écrire peut dépasser des lignes
       * d'autres caisses pas encore lues ; y sauter les perdait pour toujours. */
    });
    if (added || rows.length) write(d);
    return added;
  }
  function ensureOpening(itemId, qty, opts) {
    opts = opts || {};
    qty = Math.round((+qty || 0) * 1000) / 1000;
    if (!itemId || !qty) return null;
    var targetLocation = opts.locationId || locationId();
    var seed = [merchant(), itemId, opts.variantId || '', targetLocation].join('|');
    var openId = 'inv-open-' + hash(seed);
    if (depth ? knows(openId) : read().opened.indexOf(openId) >= 0) return null;
    return (depth ? stage : add)({
      id: openId, itemId: itemId, variantId: opts.variantId,
      locationId: targetLocation, qty: qty, reason: 'opening', unitCost: opts.unitCost,
      refType: 'opening', refId: itemId, note: opts.note || 'Solde initial migré',
      occurredTs: opts.occurredTs,
    });
  }
  function knows(id) {
    if (!known) { var d = read(); known = new Set(d.opened); d.rows.forEach(function (r) { known.add(r.id); }); }
    return known.has(id);
  }
  /* Dans une passe : la ligne compte tout de suite dans le solde, elle s'écrit à la fin. */
  function stage(raw) {
    if (!real() || !merchant()) return null;
    var m = clean(raw); if (!m.itemId || !m.qty) return null;
    var d = read(); d.rows.push(m); d.queued.push(m.id); known.add(m.id); staged.push(m);
    if (cachedSnapshotDoc === d && cachedSnapshot) {
      var k = balanceKey(m, d), p = k.split('|'), idx = balanceIndexes.get(cachedSnapshot);
      var qty = cachedSnapshot[k] = Math.round(((+cachedSnapshot[k] || 0) + m.qty) * 1000) / 1000;
      if (idx) {
        var L = idx.get(p[0]); if (!L) idx.set(p[0], L = []);
        var had = L.find(function (x) { return x.variant === p[1] && x.location === p[2]; });
        if (had) had.qty = qty; else L.push({ variant: p[1], location: p[2], qty: qty });
      }
    }
    return m;
  }
  function snapshotFor(d) {
    if (cachedSnapshotDoc === d && cachedSnapshot) return cachedSnapshot;
    var out = {};
    Object.keys(d.base).forEach(function (key) {
      var parts = key.split('|');
      var mapped = [parts[0] || '', parts[1] || '', effectiveLocation(d, parts[2])].join('|');
      out[mapped] = Math.round(((+out[mapped] || 0) + (+d.base[key] || 0)) * 1000) / 1000;
    });
    d.rows.forEach(function (r) {
      var k = balanceKey(r, d); out[k] = Math.round(((+out[k] || 0) + (+r.qty || 0)) * 1000) / 1000;
    });
    cachedSnapshotDoc = d; cachedSnapshot = out;
    return out;
  }
  function snapshot() { return Object.assign({}, snapshotFor(read())); }
  // The snapshot changes on staged appends too, before the document identity changes.
  // Keep the original key order within each item so floating point sums are identical.
  var balanceIndexes = new WeakMap();
  function balance(itemId, opts) {
    opts = opts || {}; var d = read(); var snap = snapshotFor(d); var total = 0;
    var requestedLocation = opts.locationId == null ? null : effectiveLocation(d, opts.locationId);
    var byItem = balanceIndexes.get(snap);
    if (!byItem) {
      byItem = new Map();
      Object.keys(snap).forEach(function (k) {
        var p = k.split('|');
        if (!byItem.has(p[0])) byItem.set(p[0], []);
        byItem.get(p[0]).push({ variant: p[1], location: p[2], qty: +snap[k] || 0 });
      });
      balanceIndexes.set(snap, byItem);
    }
    var entries = byItem.get(String(itemId));
    if (entries) entries.forEach(function (entry) {
      if (opts.variantId != null && entry.variant !== String(opts.variantId)) return;
      if (requestedLocation != null && entry.location !== requestedLocation) return;
      total += entry.qty;
    });
    return Math.round(total * 1000) / 1000;
  }
  /* Le temps d'une passe, les lignes sont rangées par article : mille articles ne relisent pas mille fois tout le registre. */
  var shelf = null;
  function rowsOf(d, itemId) {
    if (!depth || !itemId) return d.rows;
    if (!shelf || shelf.rows !== d.rows || shelf.n !== d.rows.length) {
      shelf = { rows: d.rows, n: d.rows.length, by: new Map() };
      d.rows.forEach(function (r) { var l = shelf.by.get(r.itemId); if (l) l.push(r); else shelf.by.set(r.itemId, [r]); });
    }
    return shelf.by.get(itemId) || [];
  }
  function history(itemId, opts) {
    var d = read(); opts = opts || {};
    var requestedLocation = opts.locationId == null ? null : effectiveLocation(d, opts.locationId);
    return rowsOf(d, itemId).filter(function (r) {
      if (itemId && r.itemId !== itemId) return false;
      return requestedLocation == null || effectiveLocation(d, r.locationId) === requestedLocation;
    }).map(function (r) {
      if (requestedLocation == null) return r;
      return Object.assign({}, r, { locationId: effectiveLocation(d, r.locationId) });
    })
      .sort(function (a, b) { return b.occurredTs - a.occurredTs; });
  }
  /* Read-only bounded range for exports.  Keeping this filtering in the ledger
   * avoids reports reaching into its private localStorage shape (and therefore
   * accidentally mixing tenants). */
  function between(from, to) {
    from = Math.max(0, +from || 0); to = Math.max(from, +to || Date.now());
    return read().rows.filter(function (r) {
      return (+r.occurredTs || 0) >= from && (+r.occurredTs || 0) < to;
    }).sort(function (a, b) { return a.occurredTs - b.occurredTs; });
  }
  /* Le serveur ne connaît que ses motifs (REASONS, movements.js). « waste »,
   * écrit par l'ancienne déclaration de perte, n'en est pas un : chaque lot qui
   * le portait était refusé (400) et la file de l'appareil restait bloquée
   * derrière lui. On l'envoie sous son nom serveur. */
  var WIRE_REASON = { waste: 'loss', casse: 'loss', perte: 'loss', perime: 'expiry' };
  /* fetch n'a aucun délai par lui-même, et `syncing` n'est rendu qu'à la fin
   * du tour : une seule requête restée sans réponse (wifi qui change, tablette
   * qui sort de veille) arrêtait la synchro du stock jusqu'au rechargement de
   * la page. Chaque requête a donc le sien ; abandonnée, elle fait échouer le
   * tour, et le suivant repart du même curseur. */
  var NET_MS = 30000;
  function timed(url, opts) {
    if (typeof AbortController === 'function') {
      var ctl = new AbortController();
      opts.signal = ctl.signal;
      setTimeout(function () { ctl.abort(); }, NET_MS);
    }
    return fetch(url, opts);
  }
  /* Qui tient la caisse, prouvé par son code : la même preuve que ses ventes. */
  function sellerProof() {
    try { return String((JSON.parse(sessionStorage.getItem('kiwiTillStaff') || 'null') || {}).sellerProof || ''); } catch (_) { return ''; }
  }
  function post(m, movements) {
    var body = { merchant: m, movements: movements, terminalId: terminalId() };
    var proof = movements.some(tells) ? sellerProof() : '';
    if (proof) body.seller = { proof: proof };
    return timed('/api/inventory/movements', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin', body: JSON.stringify(body),
    });
  }
  async function refusal(res) {
    try { var b = await res.json(); return b && typeof b === 'object' ? b : {}; } catch (_) { return {}; }
  }
  function settle(d, body) {
    retainScope(d, body.scope);
    var cursors = new Map((body.accepted || []).map(function (x) { return [x.id, +x.cursor || 0]; }));
    var signed = new Map((body.accepted || []).filter(function (x) { return x.actor || x.unproven || x.late; }).map(function (x) { return [x.id, x]; }));
    d.rows.forEach(function (r) {
      if (cursors.has(r.id)) r.cursor = cursors.get(r.id);
      var s = signed.get(r.id); if (!s) return;
      if (s.actor) r.actor = String(s.actor).slice(0, 100);   // le nom que le serveur garde
      if ((s.unproven || s.late) && r.meta) r.meta = Object.assign({}, r.meta, s.unproven ? { unproven: 1 } : {}, s.late ? { late: 1 } : {});
    });
    d.queued = d.queued.filter(function (id) { return !cursors.has(id); });
    cursors.forEach(function (_, id) { early.delete(id); });
    if (cursors.size) health.lastAcknowledgedAt = Date.now();
  }
  /* Une ligne mise de côté reste au stock local et à l'historique ; elle sort
   * seulement de la file, avec la raison du refus. Une ligne déjà acceptée
   * (curseur serveur) le reste : le refus d'un renvoi sans code ne la défait pas. */
  function setAside(d, ids, why) {
    var out = new Set(ids);
    d.rows.forEach(function (r) { if (out.has(r.id) && !(+r.cursor > 0)) { r.blocked = 1; r.refused = String(why || 'refused').slice(0, 40); } });
    d.queued = d.queued.filter(function (id) { return !out.has(id); });
    /* La caisse peut proposer le code responsable tout de suite (approveRefused). */
    try {
      var detail = { ids: ids.slice(), why: String(why || 'refused') };
      setTimeout(function () { try { window.dispatchEvent(new CustomEvent('kiwi-inventory-refused', { detail: detail })); } catch (_) {} }, 0);
    } catch (_) {}
  }
  /* 400 (ligne invalide), 409 (même id, autre contenu) et 422 désignent une
   * LIGNE, pas une panne : renvoyer le même lot ne passera jamais. */
  var ROW_REFUSAL = { 400: 1, 409: 1, 422: 1 };
  async function push(d, m, round) {
    round = round || 0;
    var wait = waiting(d, m);
    var ids = (wait.size ? d.queued.filter(function (id) { return !wait.has(id); }) : d.queued).slice(0, 200);
    if (!ids.length) return d;
    var set = new Set(ids);
    var movements = d.rows.filter(function (r) { return set.has(r.id); });
    if (!movements.length) { d.queued = d.queued.filter(function (id) { return !set.has(id); }); return d; }
    movements.forEach(function (r) { if (WIRE_REASON[r.reason]) r.reason = WIRE_REASON[r.reason]; });
    var res = await post(m, movements);
    health.lastStatus = res.status;
    /* UN REFUS N'EST PAS UNE PANNE RÉSEAU.
     * Le serveur refuse un motif discrétionnaire écrit depuis une caisse
     * (movements.js : seul le propriétaire, un opérateur nommé ou un code
     * responsable vérifié peut en poster). Relancer la même écriture toutes les
     * vingt secondes ne la fera jamais passer : la file resterait bloquée, et
     * avec elle les VENTES légitimes derrière. On sort donc ces lignes de la
     * file en les marquant — le stock local et l'historique les gardent, elles
     * portent simplement « à autoriser » au lieu de tourner en boucle.
     * Le serveur refuse le LOT ENTIER dès qu'une seule ligne est
     * discrétionnaire. On ne sort donc que celles-là : une vente ou un retour
     * du même lot n'a rien à se faire autoriser, et la bloquer avec elles la
     * gardait pour toujours sur la tablette — la sortie n'arrivait jamais au
     * tableau de bord. Elle repart aussitôt, sans la ligne refusée. */
    if (res.status === 403) {
      var refused = await refusal(res);
      if (refused.error === 'reason-forbidden') {
        /* Le serveur nomme les lignes qui attendent un code, et parmi elles
         * (`later`) celles dont le mouvement n'est pas encore arrivé. */
        var notYet = postpone((refused.later || []).filter(function (id) { return set.has(id); }));
        var mustAsk = new Set(refused.ids || []);
        var held = movements.filter(function (r) { return !notYet.has(r.id) && (mustAsk.size ? mustAsk.has(r.id) : !AUTOMATIC[r.reason]); });
        if (held.length || !notYet.size) setAside(d, (held.length ? held : movements).map(function (r) { return r.id; }), 'reason-forbidden');
        return round < 4 ? push(d, m, round + 1) : d;
      }
      health.lastError = String(refused.error || 'http-403').slice(0, 96);
      throw new Error('inventory-push-403');
    }
    /* UNE LIGNE REFUSÉE NE BLOQUE PLUS LA FILE.
     * Avant, un lot refusé pour une seule ligne (un motif inconnu, un id déjà
     * écrit par un autre appareil avec un autre contenu) repartait tel quel
     * toutes les vingt secondes, pour toujours, et chaque vente derrière lui
     * restait sur la tablette sans qu'aucune erreur ne s'affiche. Un 409 qui
     * nomme ses ids les met de côté ; sinon on renvoie le lot ligne par ligne,
     * et seule la ligne refusée seule est mise de côté. */
    if (ROW_REFUSAL[res.status]) {
      var why = await refusal(res);
      health.lastError = String(why.error || ('http-' + res.status)).slice(0, 96);
      var named = res.status === 409 && Array.isArray(why.ids)
        ? why.ids.filter(function (id) { return set.has(id); }) : [];
      if (named.length) { setAside(d, named, why.error || 'id-conflict'); return round < 4 ? push(d, m, round + 1) : d; }
      if (movements.length === 1) { setAside(d, [movements[0].id], why.error || ('http-' + res.status)); return d; }
      for (var i = 0; i < movements.length; i++) {
        var one = await post(m, [movements[i]]);
        if (one.ok) { settle(d, await one.json()); continue; }
        var alone = await refusal(one);
        if (one.status === 403 && postpone(alone.later).size) continue;
        if (ROW_REFUSAL[one.status] || (one.status === 403 && alone.error === 'reason-forbidden')) {
          setAside(d, [movements[i].id], alone.error || ('http-' + one.status));
          continue;
        }
        health.lastStatus = one.status;
        throw new Error('inventory-push-' + one.status);
      }
      return d;
    }
    if (!res.ok) { health.lastError = 'http-' + res.status; throw new Error('inventory-push-' + res.status); }
    settle(d, await res.json());
    health.lastError = '';
    return d;
  }
  /* `since` pagine dans le tour ; seul `cursor`, que le serveur garde un peu
   * derrière l'horloge, est conservé d'un tour à l'autre. */
  async function pull(d, m) {
    var since = d.cursor;
    do {
      var res = await timed('/api/inventory/movements?merchant=' + encodeURIComponent(m) + '&since=' + encodeURIComponent(since) + '&terminalId=' + encodeURIComponent(terminalId()), { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('inventory-pull-' + res.status);
      var body = await res.json(); retainScope(d, body.scope);
      var byId = new Map(d.rows.map(function (r) { return [r.id, r]; }));
      (body.movements || []).forEach(function (raw) {
        var r = clean(raw); r.cursor = +raw.cursor || 0;
        var mine = byId.get(r.id);
        if (!mine) { d.rows.push(r); byId.set(r.id, r); }
        else if (r.cursor && (mine.blocked || !(+mine.cursor > 0))) {
          /* Le serveur a déjà cette ligne (un autre appareil l'a écrite, ou
           * l'accusé s'est perdu) : sa version fait foi. La copie locale, mise
           * de côté sur un 409 ou encore en file, ne doit pas la masquer. */
          var at = d.rows.indexOf(mine);
          d.rows[at] = r; byId.set(r.id, r);
          d.queued = d.queued.filter(function (id) { return id !== r.id; });
        }
        else if (r.cursor) mine.cursor = r.cursor;
      });
      d.cursor = Math.max(d.cursor, +body.cursor || 0);
      var next = Math.max(d.cursor, +body.next || 0);
      if (!(next > since) || !(body.more || +body.next > 0)) break;
      since = next;
    } while (true);
    return d;
  }
  async function sync() {
    var online = typeof navigator === 'undefined' || navigator.onLine !== false;
    var m = merchant(); if (syncing || !real() || !m || !online) return false;
    syncing = true; health.lastAttemptAt = Date.now();
    try {
      var d = read(); retell(d); d = await push(d, m); d = await pull(d, m);
      /* Le réseau a pris du temps : le commerce affiché peut avoir changé, ou un
       * autre onglet avoir écrit. write() vise la clé du commerce ACTUEL : y
       * poser ce registre mettait le stock de la boutique A chez la B. On
       * abandonne ce tour ; les envois sont déjà acquittés et le prochain relit. */
      if (merchant() !== m || read() !== d) return false;
      d.synced = 1; write(d); return true;
    }
    catch (e) {
      if (!health.lastError) health.lastError = String((e && e.message) || 'sync-failed').slice(0, 96);
      return false;
    }
    finally { syncing = false; }
  }
  function reverse(movement, reason, note, opts) {
    if (!movement || !movement.id || !movement.qty) return null;
    opts = opts || {};
    return add({
      // Même contre-mouvement au double clic ou au rejeu.
      id: opts.id || ('inv-reverse-' + hash(merchant() + '|' + movement.id)),
      itemId: movement.itemId, variantId: movement.variantId, locationId: movement.locationId,
      qty: -movement.qty, reason: reason || 'manual', unitCost: movement.unitCost,
      refType: movement.refType, refId: movement.refId, note: note || 'Contre-mouvement',
      reversalOf: movement.id,
    });
  }

  /* Ce que la caisse dit d'elle-même au battement : combien de mouvements
   * attendent, combien le serveur a refusés, et le dernier refus. Sans cela, une
   * file bloquée ne se voyait nulle part (Pasta Corner, octobre 2026 : trois
   * semaines de ventes sans une sortie de stock, et aucune erreur). */
  function status() {
    var d = read(); var q = new Set(d.queued); var oldest = 0;
    var refused = d.rows.filter(function (r) { return r.blocked; });
    d.rows.forEach(function (r) { if (q.has(r.id) && (!oldest || +r.occurredTs < oldest)) oldest = +r.occurredTs || 0; });
    return {
      pending: d.queued.length, refused: refused.length, oldestPendingAt: oldest,
      refusedEntries: refused.slice(-20).map(function (r) {
        return { id: r.id, itemId: r.itemId, qty: r.qty, reason: r.reason, why: r.refused || 'reason-forbidden', ts: r.occurredTs };
      }),
      lastStatus: health.lastStatus, lastError: health.lastError,
      lastAttemptAt: health.lastAttemptAt, lastAcknowledgedAt: health.lastAcknowledgedAt,
      storageError: health.storageError,
      corrupt: health.corrupt, corruptUnsaved: health.corruptUnsaved,
    };
  }
  /* LES LIGNES REFUSÉES, ET LEUR AUTORISATION.
   * Le code responsable n'est jamais comparé ici : la caisse ouvre son pavé
   * (requireManager, { kind:'inventory', movementIds }), /api/pin/verify
   * vérifie le code et rend une capacité signée qui couvre CES ids, et
   * approveRefused l'envoie avec elles. Une ligne acceptée sort de la liste. */
  function refused() {
    return read().rows.filter(function (r) { return r.blocked; }).map(function (r) {
      return { id: r.id, itemId: r.itemId, qty: r.qty, reason: r.reason, why: r.refused || 'reason-forbidden', ts: r.occurredTs };
    });
  }
  async function approveRefused(approval, ids) {
    var m = merchant(); if (!real() || !m) return { ok: false, reason: 'registre' };
    if (!approval) return { ok: false, reason: 'non-autorise' };
    var want = ids && ids.length ? new Set(ids) : null;
    var rows = read().rows.filter(function (r) { return r.blocked && (!want || want.has(r.id)); });
    if (!rows.length) return { ok: true, accepted: 0 };
    var payload = rows.map(function (r) { var x = Object.assign({}, r); delete x.blocked; delete x.refused; delete x.cursor; return x; });
    try {
      var res = await timed('/api/inventory/movements', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ merchant: m, movements: payload, approval: String(approval), terminalId: terminalId() }),
      });
      var body = await refusal(res);
      if (!res.ok) return { ok: false, reason: String(body.error || ('http-' + res.status)).slice(0, 60) };
      /* Commerce changé pendant l'envoi : le serveur a tout, le prochain tour de m le relira. */
      if (merchant() !== m) return { ok: true, accepted: (body.accepted || []).length };
      var d = read(); var cursors = new Map((body.accepted || []).map(function (x) { return [x.id, +x.cursor || 0]; }));
      d.rows.forEach(function (r) { if (cursors.has(r.id)) { r.cursor = cursors.get(r.id) || 1; r.blocked = 0; r.refused = ''; } });
      write(d);
      return { ok: true, accepted: cursors.size };
    } catch (_) { return { ok: false, reason: 'reseau' }; }
  }
  /* Le tour régulier. assets/live-stock.js l'espace tant que la ligne directe
   * annonce les mouvements, et le ramène à 20 s dès qu'elle tombe. */
  var beat = null, beatMs = 0;
  function pace(ms) {
    if (ms === beatMs) return;
    if (beat) clearInterval(beat);
    beatMs = ms; beat = setInterval(sync, ms);
  }
  function startBackgroundSync() {
    window.addEventListener('online', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('storage', function (e) { if (e.key && e.key.indexOf(PREFIX) === 0) subs.forEach(function (fn) { try { fn(); } catch (_) {} }); });
    pace(20000);
    setTimeout(sync, 1200);
  }
  if (window.KiwiDashboardBoot?.whenUnlocked) window.KiwiDashboardBoot.whenUnlocked(startBackgroundSync);
  else startBackgroundSync();

  /* Stockage du navigateur plein ailleurs (Pasta Corner, 9 déc. 2026 : la file
   * d'impression ne s'écrivait plus, ce registre en tenait 37 %). write() ne
   * refond l'historique à 1 000 lignes que si SA propre écriture échoue, ce qui
   * n'arrivait jamais : les petites écritures passaient encore, les grandes des
   * autres non. assets/printer/storage-relief.js appelle donc ceci quand le
   * stockage est plein. Même règle que write() : seules les lignes acquittées
   * par le serveur se fondent dans le solde, la file reste entière. */
  function relieveStorage() {
    try {
      var d = read(), before = d.rows.length;
      if (before <= 1000) return 0;
      write(compact(d, 1000, 1000));
      return Math.max(0, before - read().rows.length);
    } catch (_) { return 0; }
  }

  /* « count:4a7d…c91f2b » se dit « C91F2B » : les six derniers signes, les mêmes à la
   * caisse de l'employé et dans la liste du propriétaire. */
  function shortRef(id) { return String(id == null ? '' : id).split(':').pop().replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase(); }

  window.KiwiInventory = {
    shortRef: shortRef, isReal: real, merchant: merchant, terminalId: terminalId, unitId: unitId, locationId: locationId,
    pass: pass, add: add, addMany: addMany, acknowledge: acknowledge, reverse: reverse, hold: hold, release: release,
    ensureOpening: ensureOpening, balance: balance, snapshot: snapshot, history: history, between: between,
    sync: sync, pace: pace, pending: function () { return read().queued.length; }, status: status,
    synced: function () { return !!read().synced; }, refused: refused, approveRefused: approveRefused,
    subscribe: function (fn) { subs.add(fn); return function () { subs.delete(fn); }; },
    relieveStorage: relieveStorage, sellerProof: sellerProof,
  };
}());
