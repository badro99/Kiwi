  /* GENERATED SHARED KiwiLoyaltyRules BEGIN */
  /* Copy of functions/api/_rules-loyalty.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiLoyaltyRules = (function () {
    // Loyalty earning, word matching, historical reversals and explicit reward policies.
    const loyaltyOn = (cfg) => !!(cfg && cfg.model && !cfg.auto);
    const pointsFor = (amount, cfg) => Math.max(0,
      Math.floor(amount * Math.max(0, Number(cfg && cfg.amount && cfg.amount.perMad) || 1) + 1e-6));
    const foldName = (v) => String(v || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const plainName = (v) => String(v || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const wordMatcher = (raw) => { const want = foldName(raw), exact = plainName(raw), strict = want.length < 4 && exact !== want; return { want, exact, strict, matches: (name) => !!want && (' ' + (strict ? plainName(name) : foldName(name)) + ' ').includes(' ' + (strict ? exact : want) + ' '), same: (other) => { const o = wordMatcher(other); return o.want === want && o.strict === strict && (!strict || o.exact === exact); } }; }; // the one word rule (earning + assets/loyalty-product-links.js): a short word typed with an accent ("Thé") is accent-sensitive, folded it would stamp every "The Burger"; .same = two spellings matching the same names
    const qualifyingQty = (cfg, items) => { // linked products by id (renames keep earning), new ones by word
      const raw = cfg && cfg.product && cfg.product.item, word = wordMatcher(raw), want = word.want, ids = (Array.isArray(cfg && cfg.product && cfg.product.ids) ? cfg.product.ids : []).map(String); if (!want && !ids.length) return 0;
      return (Array.isArray(items) ? items : []).reduce((n, item) => {
        const key = String(item && (item.id || item.itemId || item.pid) || ''), qty = Math.max(0, Number(item && item.qty) || 0), unit = String(item && item.unit || ''), weighed = /^(weigh|kg|kilos?|kilograms?|g|gr|grams?|l|litres?|liters?|cl|ml)$/i.test(unit) || (qty % 1 !== 0 && !/^(unit|units|piece|pieces|pièce|pièces|pc|pcs|pce|u)$/i.test(unit)); // a fractional quantity is a weighed line unless the unit says pieces
        return (key && ids.indexOf(key) >= 0) || word.matches(item && item.name) ? n + (weighed ? Number(qty > 0) : Math.floor(qty)) : n;
      }, 0);
    }
    const stampsFor = (cfg, items) => {
      if (!loyaltyOn(cfg)) return 0;
      if (cfg.model === 'visit') return 1;
      if (cfg.model !== 'product') return 0;
      return qualifyingQty(cfg, items);
    }
    const refundFor = (sale, amount, cfg, items, client) => {
      const paid = Number(sale && sale.paid || 0), earned = Number(sale && sale.earned || 0);
      const refunded = Number(sale && sale.refunded || 0), clawed = Number(sale && sale.clawed || 0);
      const take = Math.max(0, Math.min(amount, Math.round((paid - refunded) * 100) / 100));
      const claw = paid > 0 && earned > 0
        ? Math.max(0, Math.min(Math.round(earned * (refunded + take) / paid) - clawed, earned - clawed)) : 0;
      const stampsLeft = Math.max(0, Number(sale && sale.stamped || 0) - Number(sale && sale.unstamped || 0));
      const lines = Array.isArray(items) ? items : [];
      const whole = paid > 0 && take >= Math.round((paid - refunded) * 100) / 100 - 0.004;
      const unstamp = cfg.model === 'product' && lines.length
        ? Math.min(stampsLeft, qualifyingQty(cfg, lines)) : (whole ? stampsLeft : 0);
      return { take, claw, unstamp,
        pointsTake: Math.min(claw, Math.max(0, Number(client.points) || 0)),
        stampsTake: Math.min(unstamp, Math.max(0, Number(client.stamps) || 0)) };
    }
    const rewardDiscount = (reward, clientId, base, units) => {
      if (!reward || reward.clientId !== clientId) return 0;
      const amount = Math.max(0, +base || 0), value = Math.max(0, +reward.value || 0), due = reward.kind === 'free' ? units.filter((u) => u > 0) : []; // an article already given is not the gift
      if (reward.kind !== 'percent') return reward.kind === 'amount' ? Math.min(amount, Math.round(value * 100) / 100) : due.length ? Math.min.apply(null, due) : 0; // « 50 MAD »; a gift without a figure takes nothing off
      return Math.min(amount, Math.round(amount * Math.min(100, value) + 1e-9) / 100); // wave Q: nearest centime, every trade
    }
    return { loyaltyOn, pointsFor, foldName, plainName, wordMatcher, qualifyingQty, stampsFor, refundFor, rewardDiscount };
  })();
  /* GENERATED SHARED KiwiLoyaltyRules END */
  // record a purchase / visit against a client and accrue fidelity.
  //   opts.amount  → MAD spent (amount model)
  //   opts.visit   → count a visit toward a stamp card (visit / product model)
  // returns { client, rewardReady:bool } — rewardReady when a stamp card fills.
  var capLines = function (items, book) { var V = outboxRead.vault, cfg = config(book), hit = function (it) { try { return !!(cfg && cfg.model === 'product' && KiwiLoyaltyRules.qualifyingQty(cfg, [it]) > 0); } catch (_) { return false; } }, list = Array.isArray(items) ? items : []; return V && V.capLines ? V.capLines(items, hit) : list.length <= 100 ? { rows: list, dropped: 0 } : { rows: list.filter(hit).concat(list.filter(function (it) { return !hit(it); })).slice(0, 100), dropped: list.length - 100 }; };   // sans le coffre : même règle (les lignes à tampon d'abord) et la perte comptée, jamais « 0 ligne perdue »
  function recordPurchase(id, opts, book) {
    book = book || bookId();
    opts = opts || {};
    var d = readBook(book);
    var rec = d.list.filter(function (c) { return c.id === id; })[0];
    if (!rec) return null;
    var cfg = config(book);
    var amount = money(opts.amount);
    var saleRef = String(opts.saleRef || '');
    var eventKey = String(opts.eventRef || opts.saleId || saleRef).replace(/[^A-Za-z0-9:._-]/g, '').slice(0, 96);
    var ref = eventKey ? ('purchase:' + id + ':' + eventKey) : '';
    /* A browser callback can be replayed after a slow payment close: refuse the duplicate before changing local totals
     * (the API does the same once the event reaches D1). The number names a sale within a few hours only: a restaurant's
     * start again every morning, and a regular served as « 10 » two days running lost the second visit (25 Dec 2026). */
    var at = +opts.createdAt || 0, same = function (row) { return !!(row && row.ref === saleRef && !(at && row.ts && Math.abs(row.ts - at) > 6 * 3600000)); };
    if ((ref && purchaseRead(book).some(function (event) { return event.ref === ref; })) || (saleRef && Array.isArray(rec.history) && rec.history.some(same))) {
      return { client: rec, rewardReady: false, replayed: true };
    }
    rec.visits = (rec.visits || 0) + 1;
    rec.lastSeen = now();
    if (!rec.firstSeen) rec.firstSeen = now();
    if (amount > 0) rec.spend = (Math.round((rec.spend || 0) * 100) + Math.round(amount * 100)) / 100; // integer centimes
    if (!Array.isArray(rec.history)) rec.history = [];
    const detail = {
      ref: saleRef, ts: +opts.createdAt || now(), amount,
      method: String(opts.method || '').slice(0, 32),
      items: capLines(opts.items, book).rows.map(function (item) {
        var key = String(item && (item.id || item.itemId || item.pid) || ''); var row = { name: String(item && item.name || '').slice(0, 120), qty: clientQuantity(item && item.qty), total: money(item && item.total) }; if (key) row.id = key.slice(0, 80); if (item && item.unit) row.unit = String(item.unit).slice(0, 24); return row;
      }),
    };
    rec.history = [detail].concat(rec.history);
    var rewardReady = false;
    var delta = { points: 0, stamps: 0, visits: 1, spend: amount };
    if (!loyaltyOn(book)) {
      // Pas de programme choisi : le passage compte, la fidélité non.
    } else if (cfg.model === 'amount') {
      delta.points = KiwiLoyaltyRules.pointsFor(amount, cfg);
      rec.points = (rec.points || 0) + delta.points;
      var thr = (cfg.amount && cfg.amount.threshold) || 100;
      rewardReady = thr > 0 && rec.points >= thr;
    } else {
      // visit → one stamp per visit; product → one per qualifying item bought.
      var target = (cfg.model === 'product' ? (cfg.product && cfg.product.target) : (cfg.visit && cfg.visit.target)) || 10;
      delta.stamps = KiwiLoyaltyRules.stampsFor(cfg, opts.items);
      rec.stamps = (rec.stamps || 0) + delta.stamps;
      var gs = giftRules && giftRules.giftsOf(cfg, rec, redemptionRead(book)); rewardReady = gs ? gs.pending.length > 0 : rec.stamps >= target; // carte à paliers : un cadeau attend
    }
    rec.updated = now();
    writeBook(d, book);
    /* The sale already has a durable UUID.  Reuse it as the purchase-event key
     * so a checkout callback replay, a page refresh, or an offline retry cannot
     * add the same visit/spend twice.  Older callers without a sale key retain
     * the historical random fallback. */
    ref = ref || ('purchase:' + id + ':' + rec.updated + ':' + Math.abs(hash(String(Math.random()))).toString(36));
    var event = { kind: 'purchase', ref: ref, clientId: id, amount: amount, points: delta.points,
      stamps: delta.stamps, visits: delta.visits, spend: delta.spend, created: rec.updated,
      method: detail.method, items: detail.items, saleRef: detail.ref, itemsDropped: capLines(opts.items, book).dropped };
    purchaseAdd(book, event);
    purchasePush(book, event);
    return { client: rec, rewardReady: rewardReady };
  }

  /* Un retour contre avoir reprend la dépense et les points de CE ticket : sans
   * cela, l'achat comptait, puis l'avoir dépensé comptait une seconde fois. Même
   * registre que les achats (clé « refund: »), même file hors ligne : le serveur
   * plafonne à ce que le ticket a réellement rapporté. La projection locale
   * utilise ce même historique, complété des événements encore hors ligne. */
  function recordRefund(id, opts, book) {
    book = book || bookId();
    opts = opts || {};
    var d = readBook(book);
    var rec = d.list.filter(function (c) { return c.id === id; })[0];
    if (!rec) return null;
    var amount = money(opts.amount);
    var saleRef = String(opts.saleRef || '').slice(0, 80);
    var key = String(opts.eventRef || '').replace(/[^A-Za-z0-9:._-]/g, '').slice(0, 96);
    if (!(amount > 0) || !saleRef || !key) return null;
    var ref = 'refund:' + id + ':' + key;
    if (purchaseRead(book).some(function (event) { return event.ref === ref; })) return { client: rec, replayed: true };
    var cfg = config(book);
    var sale = Object.assign({ paid: 0, earned: 0, stamped: 0, refunded: 0, clawed: 0, unstamped: 0 },
      rec.loyaltySales && Object.hasOwn(rec.loyaltySales, saleRef) ? rec.loyaltySales[saleRef] : null);
    purchaseRead(book).forEach(function (event) {
      if (event.clientId !== id || event.saleRef !== saleRef) return;
      var refund = event.kind === 'refund';
      sale[refund ? 'refunded' : 'paid'] += refund ? -event.amount : event.amount;
      sale[refund ? 'clawed' : 'earned'] += refund ? -event.points : event.points;
      sale[refund ? 'unstamped' : 'stamped'] += refund ? -event.stamps : event.stamps;
    });
    var fullReturn = sale.paid > 0 && Math.round(amount * 100) >= Math.round(sale.paid * 100) - Math.round(sale.refunded * 100);
    var reversal = KiwiLoyaltyRules.refundFor(sale, amount, cfg, fullReturn ? [] : opts.items, rec);
    var take = reversal.take, claw = reversal.pointsTake, unstamp = reversal.stampsTake;
    rec.spend = Math.max(0, money((rec.spend || 0) - take));
    rec.points = Math.max(0, Number(rec.points || 0) - claw);
    rec.stamps = Math.max(0, Number(rec.stamps || 0) - unstamp);
    rec.updated = now();
    writeBook(d, book);
    /* `amount` est ce que la caisse demande (le serveur plafonne) ; `spend` et
       `points` ne sont que l'estimation locale, rejouée tant que le serveur n'a
       pas répondu. Un retour estimé à 0 ici part quand même, sinon il ne serait
       jamais acquitté. */
    var event = { kind: 'refund', ref: ref, clientId: id, amount: -amount, points: -claw, stamps: -unstamp, visits: 0,
      spend: -take, created: rec.updated, method: 'retour', saleRef: saleRef,
      items: capLines(opts.items, book).rows.map(function (item) {
        var key = String(item && (item.id || item.itemId || item.pid) || ''); var row = { name: String(item && item.name || '').slice(0, 120), qty: clientQuantity(item && item.qty), total: money(item && item.total) }; if (key) row.id = key.slice(0, 80); if (item && item.unit) row.unit = String(item.unit).slice(0, 24); return row;
      }), itemsDropped: capLines(opts.items, book).dropped };
    purchaseAdd(book, event);
    purchasePush(book, event);
    return { client: rec, spend: -take, points: -claw, stamps: -unstamp };
  }

  // burn a filled stamp card (staff hands over the reward).
  function redeem(id, book, reservation) {
    book = book || bookId();
    var d = readBook(book);
    var rec = d.list.filter(function (c) { return c.id === id; })[0];
    if (!rec) return null;
    if (!loyaltyOn(book)) return rec;       // aucun programme : rien à remettre
    /* UNE VENTE, UNE RÉCOMPENSE · le récit est dans assets/pos-sale.js › rewardRead */
    var ref = (reservation && reservation.ref) || redemptionRef(id), seen = rec.rewardRefs || [];
    if (seen.indexOf(ref) !== -1 || redemptionRead(book).some(function (e) { return e.ref === ref; })) return rec;
    var cfg = config(book);
    /* La vente a déjà donné cette remise et la carte ici n'a plus de quoi (une autre caisse, une autre note) : rien à retirer, mais le serveur l'apprend. Il tranche, garde la trace d'un refus, et la caisse le dit. */
    var short = function () { if (reservation && !reservation.accepted) redemptionAdd(book, { ref: ref, clientId: id, points: 0, stamps: 0, created: now() }); return rec; };
    var pointsDelta = 0, stampsDelta = 0, gs = giftRules && giftRules.giftsOf(cfg, rec, redemptionRead(book)), step = gs && gs.steps.filter(function (s) { return s.at === (giftRules.giftAt(ref) || gs.cycle); })[0];
    if (gs) { if (!(reservation && reservation.accepted) && !(step && step.pending > 0)) return short(); rec.giftRefs = (rec.giftRefs || []).concat([ref]); } else if (cfg.model === 'amount') { // carte à paliers : rien ne brûle, le ref est le cadeau
      var thr = (cfg.amount && cfg.amount.threshold) || 100;
      if ((rec.points || 0) < thr) return short();
      pointsDelta = thr;
      rec.points -= pointsDelta;
    } else {
      var target = (cfg.model === 'product' ? (cfg.product && cfg.product.target) : (cfg.visit && cfg.visit.target)) || 10;
      if ((rec.stamps || 0) < target) return short();
      stampsDelta = target;
      rec.stamps -= stampsDelta;
    }
    rec.updated = now();
    writeBook(d, book);
    var event = { ref: ref, clientId: id, points: pointsDelta, stamps: stampsDelta, created: rec.updated };
    if (!reservation || !reservation.accepted) {
      redemptionAdd(book, event);
      if (!reservation) redemptionPush(book, event);
    }
    return rec;
  }

  function remove(id, book) {
    book = book || bookId();
    var d = readBook(book);
    d.list = d.list.filter(function (c) { return c.id !== id; });
    writeBook(d, book);
    deleteRemote(id, book);
  }

  /* ── segmentation: one rule for every screen (functions/api/_rules-segments.js) ── */
  /* GENERATED SHARED KiwiSegmentRules BEGIN */
  /* Copy of functions/api/_rules-segments.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiSegmentRules = (function () {
    // Client segments, one rule for the till, the client book, the WhatsApp follow-ups and the dashboard: dormant after three times the trade's visit rhythm (the Fidélisation page's « inactive »), VIP = the owner's flag or the top 10 % of spenders with two visits or more, new = first seen within 30 days and at most two visits. tradeFor picks the venue's trade (subtype, type, then the till's vertical); rulesFor remembers the rules while the trade and every repeat client's spend stay the same, the exact inputs of vipFloor.
    const RHYTHM = { restaurant: 21, cafe: 7, fastfood: 10, bakery: 3, pizzeria: 14, traiteur: 90, foodtruck: 14, boutique: 90, epicerie: 7, pharmacie: 30, librairie: 60, fleuriste: 45, maison: 120, pressing: 21, spa: 45, coiffure: 35, sport: 7, hotel: 180, autre: 30 };
    const segmentRules = (trade, clients) => { const rhythmDays = RHYTHM[String(trade || '').toLowerCase()] || 30, spends = (clients || []).filter((c) => c && (Number(c.visits) || 0) >= 2 && (Number(c.spend) || 0) > 0).map((c) => Number(c.spend)).sort((a, b) => b - a); return { rhythmDays, dormantDays: Math.min(730, rhythmDays * 3), newDays: 30, vipFloor: spends.length ? spends[Math.ceil(spends.length * 0.1) - 1] : Infinity }; };
    const segmentOf = (c, now, rules) => { const day = 86400000, last = Number(c && c.lastSeen) || 0, first = Number(c && c.firstSeen) || 0, visits = Number(c && c.visits) || 0; if (!c) return 'reg'; if (last && now - last > rules.dormantDays * day) return 'win'; if (c.vip === true || (visits >= 2 && (Number(c.spend) || 0) >= rules.vipFloor)) return 'vip'; return first && now - first <= rules.newDays * day && visits <= 2 ? 'new' : 'reg'; };
    const tradeFor = (type, subtype, fallback) => { const t = String(subtype || type || fallback || '').toLowerCase(); return RHYTHM[t] ? t : String(fallback || '').toLowerCase(); };
    let last = { key: null, rules: null };
    const rulesFor = (trade, clients) => { const key = String(trade || '') + '|' + (clients || []).map((c) => (c && (Number(c.visits) || 0) >= 2 ? Number(c.spend) || 0 : '')).join(','); if (last.key !== key) last = { key, rules: segmentRules(trade, clients) }; return last.rules; };
    return { RHYTHM, segmentRules, segmentOf, tradeFor, rulesFor };
  })();
  /* GENERATED SHARED KiwiSegmentRules END */
  var segTurn = null; clientsStore.subscribe(function () { segTurn = null; });   // les seuils d'un même passage : relire le carnet entier pour chaque cliente prenait 13 s pour 1 000 clientes
  function segment(c, book) { book = book || bookId(); if (!segTurn || segTurn.book !== book) { var m = venueMeta(), turn = segTurn = { book: book, rules: KiwiSegmentRules.rulesFor(KiwiSegmentRules.tradeFor(m.type, m.subtype, activePosId()), list(book)) }; Promise.resolve().then(function () { if (segTurn === turn) segTurn = null; }); } return KiwiSegmentRules.segmentOf(c, now(), segTurn.rules); }
  function segmentCounts(book) { var out = { reg: 0, vip: 0, new: 0, win: 0, total: 0 }; list(book).forEach(function (c) { out[segment(c, book)]++; out.total++; }); return out; }
  function progress(c, cfg) {   // toward this client's next reward, 0..1, for the stamp/points bar
    if (!cfg && !loyaltyOn()) return 0;
    cfg = cfg || config();
    if (cfg.auto && !loyaltyOn()) return 0;
    if (cfg.model === 'amount') {
      var thr = (cfg.amount && cfg.amount.threshold) || 100;
      return thr > 0 ? Math.min(1, (c.points || 0) / thr) : 0;
    }
    var gs = giftRules && giftRules.giftsOf(cfg, c, redemptionRead(bookId())), target = (cfg.model === 'product' ? (cfg.product && cfg.product.target) : (cfg.visit && cfg.visit.target)) || 10;
    return gs ? (gs.pending.length ? 1 : gs.next ? Math.min(1, gs.pos / gs.next.at) : 0) : target > 0 ? Math.min(1, (c.stamps || 0) / target) : 0;
  }

