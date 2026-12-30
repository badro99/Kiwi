(function () {
  'use strict';
  const RECEIVABLE_METHODS = Object.freeze(['credit', 'crédit', 'compte', 'delivery', 'livraison', 'avoir', 'unpaid']);
  function tenderBucket(method) {
    const m = String(method || '').trim().toLowerCase();
    if (['cash', 'especes', 'espèces'].includes(m)) return 'cash';
    if (['card', 'carte', 'visa', 'mc', 'mastercard'].includes(m)) return 'card';
    if (m === 'tap') return 'tap';
    if (['qr', 'wallet'].includes(m)) return 'qr';
    if (m === 'link') return 'link';
    if (['virement', 'transfer', 'bank_transfer'].includes(m)) return 'transfer';
    if (['chèque', 'cheque', 'check'].includes(m)) return 'cheque';
    if (['split', 'partage', 'partagé'].includes(m)) return 'split';
    if (RECEIVABLE_METHODS.includes(m)) return null;
    return 'other';
  }
  /* ── Chiffre d'affaires « à la vente » ─────────────────────────────────
     Réglage du magasin (merchant_config.features.revenueAtSale, lu par KiwiVenue.revenueAtSale, posé par
     l'opérateur ; La Maison en Vogue, 20 nov. 2026, pour compter comme
     caisse.ma). Sans lui, une vente vaut l'argent reçu, comme toujours. Avec
     lui, elle vaut son ticket : espèces, carte, avoir utilisé et vendu sur
     compte client ; le règlement plus tard d'un compte client (« Règlement
     acompte ») n'est pas une deuxième vente ; un retour en avoir est une vente
     négative (functions/api/store-credits.js). Le tiroir, le Z et les
     encaissements restent de l'argent reçu (assets/day-report.js). */
  const atSale = () => { try { return !!(window.KiwiVenue && window.KiwiVenue.revenueAtSale && window.KiwiVenue.revenueAtSale()); } catch (_) { return false; } };
  /* « Livraison reçue » est l'argent du livreur pour un ticket déjà compté à la
     vente (audit du 26 nov. : la livraison comptait deux fois). */
  const isSettlement = (e) => /^(Règlement acompte|Livraison re[çc]ue|Carte cadeau CC-)/.test(String((e && e.label) || ''));
  /* La part du livreur d'un ticket livré : deliveryDue la suit jusqu'au paiement. */
  const courierPart = (e) => (Array.isArray(e && e.paymentParts) ? e.paymentParts : []).reduce((n, p) =>
    n + (p && /^(delivery|livraison)$/i.test(String(p.method || '')) && +p.amountCents > 0 ? +p.amountCents / 100 : 0), 0);
  /* L'argent du livreur pour un ticket livré déjà compté : de l'argent, pas une commande de plus. */
  const isCollection = (e) => /^Livraison re[çc]ue/.test(String((e && e.label) || '')) && !/^(delivery|livraison)$/i.test(String((e && e.method) || '').trim());
  function saleValue(e) {
    const amount = Math.max(0, +e.amount || 0);
    if (!atSale()) return amount;
    if (isSettlement(e)) return 0;
    const parts = Array.isArray(e.paymentParts) ? e.paymentParts : [];
    const ticket = parts.reduce((sum, p) => sum + (p && Number.isSafeInteger(+p.amountCents) && +p.amountCents > 0 ? +p.amountCents : 0), 0);
    return Math.max(amount, ticket / 100);
  }
  function tenderAmounts(entry) {
    const amount = Math.max(0, +entry.amount || 0);
    const parts = Array.isArray(entry.paymentParts) ? entry.paymentParts.filter(part =>
      part && tenderBucket(part.method) && Number.isSafeInteger(+part.amountCents) && +part.amountCents > 0) : [];
    if (!parts.length) return [{ key: tenderBucket(entry.method), amount }];
    const received = parts.reduce((sum, part) => sum + +part.amountCents, 0);
    // À la vente, le montant est le ticket (avoir, compte compris) : chaque moyen garde ce qu'il a réellement reçu.
    if (atSale() && amount * 100 > received) return parts.map(part => ({ key: tenderBucket(part.method), amount: +part.amountCents / 100 }));
    // Dashboard revenue excludes consigned liability; preserve that measure
    // while attributing its received part to the actual tender(s).
    return parts.map(part => ({ key: tenderBucket(part.method), amount: amount * +part.amountCents / received }));
  }
  /* Les lignes du portefeuille de chèques (« Chèque impayé » chqbounce-, son
     retour chqback-, functions/api/_cheque-debt.js) : ni une vente, ni un
     ticket, ni un remboursement. À l'argent reçu, elles bougent le chiffre et
     l'encaissé (rejet puis encaissement = la vente une fois) ; à la vente, la
     vente a déjà tout compté. Même règle que functions/api/sales-summary.js. */
  const isChequeAdjust = (e) => /^chq(?:bounce|back)-/.test(String((e && (e.saleId || e.id)) || ''));
  function applyChequeAdjust(acc, method, signed) {
    if (atSale() || !signed) return;
    acc.revenue += signed;
    const tender = tenderBucket(method);
    if (tender) acc.collected += signed;
    if (tender === 'cash') acc.cash += signed;
    if (tender === 'card' || tender === 'tap') acc.card += signed;
  }
  function statsFromSales(sales, refundEntries, from, to, adjust) {
    let revenue = 0, gross = 0, refunds = 0, collected = 0, receivable = 0, count = 0, card = 0, cash = 0;
    const adj = [];
    (adjust || []).forEach((e) => adj.push(e));
    sales.forEach((e) => {
      const ts = +e.ts || 0;
      if (ts < from || ts >= to) return;
      if (isChequeAdjust(e)) { adj.push({ method: e.method, signed: Math.abs(+e.amount || 0) }); return; }
      if (atSale() && isSettlement(e)) return;
      const amt = saleValue(e);
      revenue += amt; gross += amt; if (!isCollection(e)) count++;
      const tender = tenderBucket(e.method);
      /* La part livreur reste hors du ticket : deliveryDue la suit jusqu'au paiement du livreur. */
      if (atSale()) { const paid = tenderAmounts(e).reduce((n, part) => n + (part.key ? part.amount : 0), 0); collected += paid; receivable += Math.max(0, amt - paid - courierPart(e)); }
      else if (tender) collected += amt;
      else if (RECEIVABLE_METHODS.includes(String(e.method || '').trim().toLowerCase())) receivable += amt;
      tenderAmounts(e).forEach(part => {
        if (part.key === 'cash') cash += part.amount;
        if (part.key === 'card' || part.key === 'tap') card += part.amount;
      });
    });
    refundEntries.forEach((e) => {
      const ts = +e.ts || 0;
      if (ts < from || ts >= to) return;
      if (isChequeAdjust(e)) { adj.push({ method: e.method, signed: -Math.abs(+e.amount || 0) }); return; }
      const amt = Math.abs(+e.amount || 0);
      // À la vente, un retour en avoir baisse le chiffre ; « Taux retour » le lit déjà au registre des avoirs.
      revenue -= Math.abs(+e.amount || 0); if (!(atSale() && tenderBucket(e.method) === null)) refunds += amt;
      const tender = tenderBucket(e.method);
      if (tender) collected -= amt;
      else if (!atSale() && RECEIVABLE_METHODS.includes(String(e.method || '').trim().toLowerCase())) receivable -= amt;
      if (tender === 'cash') cash -= amt;
      if (tender === 'card' || tender === 'tap') card -= amt;
    });
    const acc = { revenue, collected, cash, card };
    adj.forEach((a) => applyChequeAdjust(acc, a.method, a.signed));
    ({ revenue, collected, cash, card } = acc);
    return { revenue, gross, refunds, collected, receivable, count, basket: count ? revenue / count : 0, card, cash };
  }
  // A summary bucket must be wholly inside or outside the requested window.
  function windowDays(days, from, to) {
    return days.filter(day => {
      if (day.to <= from || day.from >= to) return false;
      if (day.from < from || day.to > to) throw new RangeError('Summary day straddles window');
      return true;
    });
  }
  function statsFromSummary(days, splits, from, to) {
    const selected = windowDays(days, from, to);
    // Bucket entries reuse the raw primitive for method and refund semantics.
    const sales = [], refunds = [], adjust = [];
    let count = 0;
    selected.forEach(day => {
      count += day.count;
      Object.entries(day.methods).forEach(([method, value]) => sales.push({ ts: day.from, method, amount: value.cents / 100 }));
      Object.entries(day.refunds).forEach(([method, cents]) => refunds.push({ ts: day.from, method, amount: cents / 100 }));
      Object.entries(day.chequeAdjust || {}).forEach(([method, cents]) => adjust.push({ method, signed: Number(cents) / 100 || 0 }));
    });
    const result = statsFromSales(sales, refunds, from, to, adjust);
    result.count = count;
    result.basket = count ? result.revenue / count : 0;
    // Whole-sale attribution excludes split rows, which need proportional parts.
    const whole = selected.flatMap(day => Object.entries(day.whole).map(([method, cents]) => ({ ts: day.from, method, amount: cents / 100 })));
    const splitRows = splits.filter(row => selected.some(day => row.ts >= day.from && row.ts < day.to))
      .map(row => ({ ts: row.ts, method: row.method, amount: row.cents / 100, paymentParts: row.parts }));
    const tenders = statsFromSales(whole.concat(splitRows), refunds, from, to, adjust);
    result.card = tenders.card;
    result.cash = tenders.cash;
    /* Encaissé et créances suivent les parts d'un ticket divisé, comme le registre local (audit du 26 nov.). */
    result.collected = tenders.collected;
    result.receivable = tenders.receivable;
    return result;
  }
  // Supply the store clock explicitly; no DOM or global merchant state is read.
  function hoursFromSales(sales, from, to, hourOf) {
    const hours = {};
    sales.forEach(entry => {
      const ts = +entry.ts || 0, amount = Math.max(0, +entry.amount || 0);
      if (ts < from || ts >= to || !amount || isChequeAdjust(entry)) return;
      const hour = hourOf(ts);
      hours[hour] = (hours[hour] || 0) + amount;
    });
    return hours;
  }
  function hoursFromSummary(days, from, to) {
    const hours = {};
    windowDays(days, from, to).forEach(day => Object.entries(day.hours).forEach(([hour, cents]) => {
      hours[hour] = (hours[hour] || 0) + cents / 100;
    }));
    return hours;
  }
  window.KiwiSalesMath = Object.freeze({ tenderBucket, tenderAmounts, RECEIVABLE_METHODS, atSale, isSettlement, saleValue, isChequeAdjust,
    statsFromSales, statsFromSummary, hoursFromSales, hoursFromSummary });
})();

/* Optional historical read model. Only a trimming marker opts a ledger in. */
(function () {
  'use strict';
  const tenants = new Map(), listeners = new Set();
  const generations = new Map();
  const PREFIX = 'kiwiSalesSummary:v1:', LIMIT = 800, MAX_BYTES = 180000;
  const merchant = () => window.KiwiLive?.merchant?.() || '';
  const clock = () => window.KiwiDayReport;
  function coverageStart(venueId) {
    // No marker means all local rows remain authoritative, including refunds
    // before the first sale. Feed completion alone must not change this path.
    try {
      const scope = window.KiwiSales?.scope ? window.KiwiSales.scope(venueId) : (venueId || merchant());
      if (!scope) return null;
      const raw = localStorage.getItem('kiwiSalesCoverage:' + scope);
      const n = Number(raw);
      return raw !== null && Number.isFinite(n) && n > 0 ? n : null;
    } catch (_) { return null; }
  }
  function state(m) {
    if (!tenants.has(m)) {
      let saved = [];
      try { saved = JSON.parse(localStorage.getItem(PREFIX + m) || '[]'); } catch (_) {}
      const days = new Map();
      if (Array.isArray(saved)) saved.slice(-LIMIT).forEach(row => {
        if (row && row.day && Number.isFinite(row.day.from) && row.day.to > row.day.from && Array.isArray(row.splits)) days.set(row.day.from, row);
      });
      tenants.set(m, { days, pending: new Set(), retry: new Map() });
    }
    return tenants.get(m);
  }
  function persist(m, s, stable) {
    const rows = [...s.days.values()].filter(r => r.day.to <= stable).sort((a, b) => a.day.from - b.day.from).slice(-LIMIT);
    let encoded = JSON.stringify(rows);
    while (encoded.length > MAX_BYTES / 2 && rows.length) { rows.shift(); encoded = JSON.stringify(rows); }
    try { localStorage.setItem(PREFIX + m, encoded); } catch (_) {}
    // Bound memory too, without touching any other tenant's storage.
    while (s.days.size > LIMIT) s.days.delete(s.days.keys().next().value);
  }
  async function load(m, s, bounds, stable) {
    const generation = generations.get(m);
    bounds.forEach(b => s.pending.add(b.from));
    let timer, halves = null;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    try {
      const data = await Promise.race([
        Promise.resolve().then(() => fetch('/api/sales-summary?merchant=' + encodeURIComponent(m) + '&from=' + bounds[0].from + '&to=' + bounds[bounds.length - 1].to,
          { headers: { Accept: 'application/json' }, credentials: 'include', cache: 'no-store', signal: controller?.signal }))
          .then(r => { if (!r?.ok) throw new Error('http'); return r.json(); }),
        new Promise((_, reject) => { timer = setTimeout(() => { controller?.abort(); reject(new Error('timeout')); }, 12000); })
      ]);
      if (data.merchant !== m || !Array.isArray(data.days) || !Array.isArray(data.splits)) throw new Error('scope');
      if (generation !== generations.get(m)) return;
      const dayOf = b => data.days.find(d => d.from === b.from && d.to === b.to);
      // Aucun jour ne coupe à la même heure : le réglage du commerce n'est pas encore arrivé ici, chercher jour par jour n'y changerait rien.
      if (!bounds.some(dayOf)) throw new Error('clock');
      for (const b of bounds) {
        const day = dayOf(b);
        if (!day || !day.methods || !day.whole || !day.refunds || !day.hours) throw new Error('shape');
      }
      bounds.forEach(b => s.days.set(b.from, { day: dayOf(b),
        splits: data.splits.filter(r => r.ts >= b.from && r.ts < b.to), at: Date.now() }));
      persist(m, s, stable);
      if (merchant() === m) listeners.forEach(fn => { try { fn(); } catch (_) {} });
    } catch (error) {
      // Un seul jour illisible ne prive pas les autres : la plage se coupe en deux jusqu'à lui.
      if (error?.message === 'shape' && bounds.length > 1) halves = [bounds.slice(0, bounds.length >> 1), bounds.slice(bounds.length >> 1)];
      else bounds.forEach(b => s.retry.set(b.from, Date.now() + 30000));
    } finally {
      clearTimeout(timer);
      bounds.forEach(b => s.pending.delete(b.from));
    }
    if (halves) halves.forEach(half => load(m, s, half, stable));
  }
  /* L'accueil demande ses jours un par un (la courbe, l'objectif, la comparaison) : trente
     requêtes, puis trente réponses qui redessinaient chacune toute la page. Les jours manquants
     d'un même passage attendent sa fin et partent ensemble, une requête par plage continue. */
  function want(m, s, b, stable) {
    s.pending.add(b.from);
    if (s.wanted) { s.wanted.push(b); return; }
    s.wanted = [b];
    Promise.resolve().then(() => {
      const list = s.wanted.sort((a, c) => a.from - c.from);
      s.wanted = null;
      let run = [];
      list.forEach(day => {
        if (run.length && (run[run.length - 1].to !== day.from || run.length === 400)) { load(m, s, run, stable); run = []; }
        run.push(day);
      });
      load(m, s, run, stable);
    });
  }
  function get(from, to) {
    const m = merchant(), R = clock();
    if (!m || !R || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
    const s = state(m), bounds = [];
    let b = R.dayBounds(R.businessDay(from, m), m);
    const stable = R.dayBounds(R.businessDay(R.dayBounds(R.today(m), m).from - 1, m), m).from;
    for (let i = 0; b.from < to && i < 4000; i++) {
      bounds.push(b);
      const next = R.dayBounds(R.businessDay(b.to, m), m);
      if (next.from <= b.from) return null;
      b = next;
    }
    if (!bounds.length || bounds[bounds.length - 1].to < to) return null;
    let missing = false;
    bounds.forEach(b => {
      const row = s.days.get(b.from);
      // Today's and yesterday's buckets are never persisted and refresh each minute.
      const fresh = row && (b.to <= stable || Date.now() - row.at < 60000);
      if (fresh) return;
      missing = true;
      if (!s.pending.has(b.from) && !(s.retry.get(b.from) > Date.now())) want(m, s, b, stable);
    });
    if (missing) return null;
    return { days: bounds.map(b => s.days.get(b.from).day), splits: bounds.flatMap(b => s.days.get(b.from).splits) };
  }
  /* Until this store's ledger replay ends, the server's count (3 ms for a year
     of Santos) is the headline; the replay downloaded every ticket first (2.4 MB,
     4 s+ at Santos's size) before any total moved. A device still owing the
     server sales, or a window cutting a business day, keeps the local count. */
  function early(m, from, to) {
    const live = window.KiwiLive?.status?.();
    if (!live || !live.on || live.merchant !== m || live.backfillComplete !== false || live.queued > 0) return null;
    if (!Number.isFinite(from)) return null;
    // « So far » (to now, or open-ended) ends with today's whole bucket: no sale is dated later.
    let end = to;
    const now = Date.now(), R = clock();
    /* « Aujourd'hui » se calcule Date.now() + 1 au rendu (closedBounds) : lu
       quelques millisecondes plus tard, il passait pour une fenêtre coupée et
       le serveur n'était jamais consulté (vue opérateur Santos, 19 nov.). Une
       fin à moins de 5 s de maintenant est « jusqu'à maintenant ». */
    if (to > now - 5000) { if (!R) return null; end = R.dayBounds(R.businessDay(now, m), m).to; }
    if (!Number.isFinite(end) || end <= from) return null;
    const summary = get(from, end);
    if (!summary) return null;
    try { return window.KiwiSalesMath.statsFromSummary(summary.days, summary.splits, from, end); } catch (_) { return null; }
  }
  /* La bande de chiffres pose dix fois la même question aux mêmes ventes : la réponse est gardée avec la liste.
     Un registre est figé (venues/helpers.js, cachedLedger) : une vente ajoutée, corrigée ou annulée en donne un
     autre, et la réponse part avec l'ancien. Une liste qui peut encore changer est toujours recomptée. À la seconde
     près : « jusqu'à maintenant » se redemande dix fois en quelques millisecondes. */
  const answers = new WeakMap();
  function counted(sales, refunds, from, to) {
    const M = window.KiwiSalesMath, fixed = (list) => Array.isArray(list) && Object.isFrozen(list);
    if (!fixed(sales) || !fixed(refunds)) return M.statsFromSales(sales, refunds, from, to);
    const key = [Math.round(from / 1000), Math.round(to / 1000), !!(M.atSale && M.atSale())].join('|');
    let kept = answers.get(sales);
    if (!kept || kept.refunds !== refunds) answers.set(sales, kept = { refunds, got: new Map() });
    if (!kept.got.has(key)) {
      if (kept.got.size > 11) kept.got.delete(kept.got.keys().next().value);
      kept.got.set(key, M.statsFromSales(sales, refunds, from, to));
    }
    return { ...kept.got.get(key) };
  }
  /* Cette fenêtre commence avant la première journée du commerce : elle ne se compare à rien. Trente jours contre les
     seize premiers d'un commerce de six semaines disaient « 102 % de plus ». */
  const firsts = new WeakMap();
  function unborn(sales, from) {
    if (!Array.isArray(sales) || !sales.length || !Number.isFinite(from)) return false;
    let first = firsts.get(sales);
    if (first === undefined) { first = sales.reduce((m, e) => (+e.ts > 0 && +e.ts < m ? +e.ts : m), Infinity); if (Object.isFrozen(sales)) firsts.set(sales, first); }
    const R = clock(), m = merchant();
    return first > from && first < Infinity && !!R && R.dayBounds(R.businessDay(from + 1, m), m).to <= first;
  }
  function stats(sales, refunds, from, to, venueId) {
    const M = window.KiwiSalesMath, boundary = coverageStart(venueId);
    if (boundary === null) { const served = early(merchant(), from, to); if (served) return served; }
    if (boundary === null || from >= boundary) { const own = counted(sales, refunds, from, to); if (boundary === null && unborn(sales, from)) own.unborn = true; return own; }
    const end = Math.min(to, boundary), summary = get(from, end);
    const fallback = () => Object.assign(counted(sales, refunds, from, to), { partial: true });
    if (!summary || window.KiwiSalesReconcile?.proof(venueId)?.pending > 0) return fallback();
    try {
      const old = M.statsFromSummary(summary.days, summary.splits, from, end);
      const recent = counted(sales, refunds, Math.max(from, boundary), to);
      Object.keys(old).forEach(k => { if (k !== 'basket') recent[k] += old[k]; });
      recent.basket = recent.count ? recent.revenue / recent.count : 0;
      return recent;
    } catch (_) { return fallback(); } // Partial-day windows cannot use daily totals.
  }
  /* Le code vient d'être accepté : les trente jours de l'accueil partent pendant le bonjour, et
     la page s'ouvre sur ses chiffres au lieu de les demander une fois affichée. */
  if (window.addEventListener) window.addEventListener('kiwi:shop-open', () => {
    const m = merchant(), R = clock();
    if (m && R) try { get(R.dayBounds(R.businessDay(Date.now() - 30 * 86400000, m), m).from, R.dayBounds(R.today(m), m).to); } catch (_) {}
  });
  /* Vrai quand le serveur compte déjà cette fenêtre (voir early) : la vue
     opérateur peut alors montrer ses chiffres pendant la relecture du journal. */
  const serves = (from, to) => !!early(merchant(), from, to);
  window.KiwiSalesSummary = Object.freeze({ coverageStart, get, stats, serves,
    invalidate(m) {
      generations.set(m, (generations.get(m) || 0) + 1);
      tenants.delete(m);
      try { localStorage.removeItem(PREFIX + m); } catch (_) {}
      if (merchant() === m) listeners.forEach(fn => { try { fn(); } catch (_) {} });
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } });
})();

/* Complete raw windows for detail readers. No writes to the durable ledger. */
(function () {
  'use strict';
  const cache = new Map(), pending = new Map(), MAX_SPAN = 400 * 86400000 + 7200000;
  const merchant = () => window.KiwiLive?.merchant?.() || '';
  const copy = rows => JSON.parse(JSON.stringify(rows));
  const generations = new Map();
  async function read(url) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer;
    try {
      return await Promise.race([
        Promise.resolve().then(() => fetch(url, { headers: { Accept: 'application/json' },
          credentials: 'include', cache: 'no-store', signal: controller?.signal }))
          .then(r => { if (!r?.ok) throw new Error('http'); return r.json(); }),
        new Promise((_, reject) => { timer = setTimeout(() => { controller?.abort(); reject(new Error('timeout')); }, 12000); })
      ]);
    } finally { clearTimeout(timer); }
  }
  async function collect(m, from, to) {
    const sales = [], cursors = new Set(), tokens = new Set();
    let after = '', lastTs = from, lastCursor = 0;
    for (let page = 0; page < 20; page++) {
      const data = await read('/api/feed?window=1&merchant=' + encodeURIComponent(m) + '&from=' + from + '&to=' + to + '&limit=500'
        + (after ? '&after=' + encodeURIComponent(after) : ''));
      if (merchant() !== m || data?.merchant !== m || data.from !== from || data.to !== to ||
          !Array.isArray(data.sales) || data.sales.length > 500 || typeof data.complete !== 'boolean' ||
          (data.complete ? data.next !== null : typeof data.next !== 'string' || !data.next || !data.sales.length)) throw new Error('shape');
      for (const row of data.sales) {
        if (!row || !Number.isFinite(row.ts) || row.ts < from || row.ts >= to ||
            !Number.isSafeInteger(row.cursor) || row.cursor <= 0 || cursors.has(row.cursor) ||
            row.ts < lastTs || (row.ts === lastTs && row.cursor <= lastCursor) ||
            !Number.isFinite(row.amountCents ?? row.amount)) throw new Error('row');
        cursors.add(row.cursor); lastTs = row.ts; lastCursor = row.cursor; sales.push(row);
      }
      if (data.complete) return sales;
      if (tokens.has(data.next)) throw new Error('cursor');
      tokens.add(data.next); after = data.next;
    }
    return null; // Never present a prefix as a complete window.
  }
  function fetchRaw(from, to) {
    try {
      const m = merchant();
      if (!m || !Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from <= 0 || to <= from || to - from > MAX_SPAN) return Promise.resolve(null);
      const key = JSON.stringify([m, from, to]), hit = cache.get(key);
      if (hit && Date.now() - hit.at < 60000) return Promise.resolve(copy(hit.rows));
      if (pending.has(key)) return pending.get(key).then(rows => rows === null ? null : copy(rows));
      const generation = generations.get(m);
      const task = collect(m, from, to).then(rows => {
        if (generation !== generations.get(m)) return null;
        if (rows !== null && merchant() === m) {
          cache.delete(key); cache.set(key, { rows, at: Date.now() });
          while (cache.size > 4) cache.delete(cache.keys().next().value);
          return rows;
        }
        return null;
      }).catch(() => null).finally(() => pending.delete(key));
      pending.set(key, task);
      return task.then(rows => rows === null ? null : copy(rows));
    } catch (_) { return Promise.resolve(null); }
  }
  window.KiwiSalesWindow = Object.freeze({ fetchRaw, invalidate(m) {
    generations.set(m, (generations.get(m) || 0) + 1);
    for (const key of cache.keys()) if (JSON.parse(key)[0] === m) cache.delete(key);
  } });
})();

/* Coverage-gated reconciliation. A failed replay never publishes its prefix. */
(function () {
  'use strict';
  const proofs = new Map();
  const cents = row => row.amountCents != null ? row.amountCents : Math.round(row.amount * 100);
  const id = row => String(row.saleId || row.id || '');
  function scope(venue) { return window.KiwiSales?.scope?.(venue) || ''; }
  function coverage(venue) {
    const key = scope(venue);
    if (!key) return null;
    try {
      const raw = localStorage.getItem('kiwiSalesCoverage:' + key), n = Number(raw);
      return raw !== null && Number.isSafeInteger(n) && n > 0 ? n : null;
    } catch (_) { return null; }
  }
  function invalidate(merchant) {
    // A tombstone has no timestamp; a revision may move the original day.
    // Invalidate only this merchant, including in-flight historical reads.
    window.KiwiSalesSummary?.invalidate?.(merchant);
    window.KiwiSalesWindow?.invalidate?.(merchant);
    window.KiwiSalesHistory?.invalidate?.(merchant);
  }
  function inside(row, proof) {
    return Number.isSafeInteger(row?.cursor) && row.cursor > 0 && row.cursor <= proof.fence &&
      row.ts >= proof.from && row.ts < proof.to;
  }
  function pending(row, debt) {
    return !row?.cursor || row.pending || row.syncPending || debt.has(id(row));
  }
  function retain(rows, cursors, proof) {
    const keep = new Set(cursors.map(Number)), debt = new Set(proof.pendingIds || []);
    return rows.filter(row => pending(row, debt) || !inside(row, proof) || keep.has(Number(row.cursor)));
  }
  function reconcile(rows, raw, proof, sign, make) {
    const debt = new Set(proof.pendingIds || []);
    const wanted = raw.filter(row => sign === 1 ? cents(row) >= 0 : cents(row) < 0);
    const ids = new Set(raw.map(id)), cursors = new Set(raw.map(row => row.cursor));
    // The proved interval may remove stale server rows, never manual/upload debt.
    const kept = rows.filter(row => pending(row, debt) ||
      (!inside(row, proof) && !ids.has(id(row)) && !cursors.has(row.cursor) &&
       !(row.ts >= proof.from && (proof.removed || []).some(r => r.cursor === row.cursor && id(r) === id(row)))));
    for (const row of wanted) {
      if (row.ts < proof.from || debt.has(id(row))) continue;
      kept.push(make(Object.assign({}, row, { amount: Math.abs(cents(row)) / 100,
        saleId: id(row), ref: row.orderRef || row.ref || '', receiptRef: row.receiptRef || row.ref || '' })));
    }
    return kept;
  }
  function verify(sales, refunds, raw, proof) {
    const debt = new Set(proof.pendingIds || []);
    let count = 0;
    function matches(rows, sign) {
      count += rows.filter(row => pending(row, debt)).length;
      const actual = rows.filter(row => !pending(row, debt) && inside(row, proof));
      const expected = raw.filter(row => inside(row, proof) && (sign === 1 ? cents(row) >= 0 : cents(row) < 0) && !debt.has(id(row)));
      const saved = new Map(actual.map(row => [row.cursor, row]));
      return saved.size === actual.length && actual.length === expected.length && expected.every(row => {
        const entry = saved.get(row.cursor);
        return entry && id(entry) === id(row) && entry.ts === row.ts && cents(entry) === cents(row) * sign;
      });
    }
    if (!matches(sales, 1) || !matches(refunds, -1)) throw new Error('ledger');
    return { pending: count };
  }
  function create(merchant, venue, read, active, options) {
    const readOnly = !!options?.readOnly;
    const from = readOnly ? options.from : coverage(venue), ledgerScope = scope(venue);
    if (from === null || !ledgerScope) throw new Error('coverage');
    const checkpointKey = 'kiwiSalesChangeCheckpoint:' + ledgerScope;
    let committed = null;
    function check() {
      if (!active() || (window.KiwiVenue?.getVenue && window.KiwiVenue.getVenue() !== venue) ||
          scope(venue) !== ledgerScope || (!readOnly && coverage(venue) !== from)) throw new Error('scope');
    }
    function sale(row) {
      if (!row || !id(row) || !Number.isSafeInteger(row.cursor) || row.cursor <= 0 ||
          !Number.isSafeInteger(row.ts) || row.ts <= 0 || !Number.isSafeInteger(cents(row))) throw new Error('invalid-sales');
    }
    async function cycle() {
      check();
      const next = committed ? Object.assign({}, committed, { rows: new Map(committed.rows), removed: [] }) :
        { from, to: readOnly && options.to ? options.to : Date.now() + 7200000, fence: null, changeFence: null, cursor: 0, rows: new Map(), removed: [], checkpoint: null };
      let pages = 0, changed = false;
      const base = '/api/feed?merchant=' + encodeURIComponent(merchant);
      async function page(query) {
        if (++pages > 200) throw new Error('cursor');
        const data = await read(base + query); check();
        if (!data || data.error || data.merchant !== merchant) throw new Error('scope');
        return data;
      }
      function upsert(row) {
        sale(row);
        for (const [key, old] of next.rows) if (old.cursor === row.cursor || id(old) === id(row)) next.rows.delete(key);
        if (row.ts >= from && !row.voided) next.rows.set(id(row), row);
      }
      function completion(data) {
        if (typeof data.complete !== 'boolean' || (data.complete ? data.next !== null : typeof data.next !== 'string' || !data.next)) throw new Error('cursor');
      }
      async function changes(position) {
        let token = String(position), seen = new Set(), seq = /^\d+$/.test(String(position)) ? Number(position) : -1;
        do {
          const data = await page('&changes=1&afterChange=' + encodeURIComponent(token) + '&limit=500');
          completion(data);
          if (!Array.isArray(data.changes) || data.changes.length > 500 || typeof data.checkpoint !== 'string' || !data.checkpoint ||
              (!data.complete && (data.next !== data.checkpoint || data.next === token))) throw new Error('cursor');
          for (const row of data.changes) {
            if (!Number.isSafeInteger(row.seq) || row.seq <= seq) throw new Error('cursor');
            seq = row.seq; changed = true;
            next.removed.push(row);
            if (row.deleted === true) {
              if (!id(row) || !Number.isSafeInteger(row.cursor) || row.cursor <= 0) throw new Error('invalid-sales');
              for (const [key, old] of next.rows) if (id(old) === id(row) && old.cursor === row.cursor) next.rows.delete(key);
            } else {
              if (typeof row.voided !== 'boolean') throw new Error('invalid-sales');
              upsert(row);
            }
          }
          next.checkpoint = data.checkpoint;
          if (data.complete) break;
          if (seen.has(data.next)) throw new Error('cursor');
          seen.add(data.next); token = data.next;
        } while (true);
      }
      if (!committed) {
        let after = '', lastTs = from, lastCursor = 0, seen = new Set(), cursors = new Set(), identities = new Set();
        do {
          const data = await page('&window=1&from=' + from + '&to=' + next.to + '&limit=500' + (after ? '&after=' + encodeURIComponent(after) : '')
            + (readOnly && options.fence != null && !after ? '&fence=' + options.fence + '&changeFence=' + options.changeFence : ''));
          completion(data);
          if (data.from !== from || data.to !== next.to || !Array.isArray(data.sales) || data.sales.length > 500 ||
              !Number.isSafeInteger(data.fence) || data.fence < 0 || !Number.isSafeInteger(data.changeFence) || data.changeFence < 0) throw new Error('invalid-feed');
          if (next.fence === null) { next.fence = data.fence; next.changeFence = data.changeFence; next.cursor = data.fence; }
          if (next.fence !== data.fence || next.changeFence !== data.changeFence) throw new Error('cursor');
          for (const row of data.sales) {
            sale(row);
            if (row.ts < from || row.ts >= next.to || row.cursor > next.fence || cursors.has(row.cursor) || identities.has(id(row)) ||
                row.ts < lastTs || (row.ts === lastTs && row.cursor <= lastCursor)) throw new Error('cursor');
            cursors.add(row.cursor); identities.add(id(row)); lastTs = row.ts; lastCursor = row.cursor; upsert(row);
          }
          if (data.complete) break;
          if (!data.sales.length || seen.has(data.next)) throw new Error('cursor');
          seen.add(data.next); after = data.next;
        } while (true);
        // Replay the offline checkpoint too, so archived corrections invalidate caches.
        let saved = null;
        if (!readOnly) { try { saved = localStorage.getItem(checkpointKey); } catch (_) {} }
        await changes(saved || next.changeFence);
      }
      // Inserts after F, including backdated inserts during bootstrap.
      do {
        const data = await page('&since=' + next.cursor + '&limit=500');
        if (!Array.isArray(data.sales) || !Array.isArray(data.voided) || !Number.isSafeInteger(data.cursor)) throw new Error('invalid-feed');
        const limit = Number.isInteger(data.limit) && data.limit >= 50 && data.limit <= 500 ? data.limit : 50;
        if (data.sales.length > limit) throw new Error('invalid-feed');
        let cursor = next.cursor;
        for (const row of data.sales) { sale(row); if (row.cursor <= cursor) throw new Error('cursor'); cursor = row.cursor; upsert(row); }
        if (data.cursor !== cursor) throw new Error('cursor');
        next.cursor = cursor;
        if (data.sales.length < limit) break;
      } while (true);
      // Also closes mutations between the bootstrap change drain and rowid catch-up.
      await changes(next.checkpoint);
      check();
      const offline = window.KiwiOffline;
      // Do not reconcile away rows when the device cannot inspect its upload debt.
      if (!offline?.list) throw new Error('pending-proof');
      const debt = await window.KiwiSaleQueueStore.peek(merchant); check();
      if (!Array.isArray(debt)) throw new Error('pending-proof');
      next.pendingIds = debt.map(row => String(row.saleId || row.id || row.payload?.id || ''));
      if (next.pendingIds.some(key => !key)) throw new Error('pending-proof');
      const result = Object.assign({}, next, { rows: [...next.rows.values()], scope: ledgerScope,
        pending: next.pendingIds.length, changed, bootstrap: !committed });
      return { result, commit() {
        check(); if (readOnly) throw new Error('read-only-proof'); committed = next;
        proofs.set(ledgerScope, result);
        if (changed || result.bootstrap) invalidate(merchant);
        // Caller persists only after ledger effects and verification have succeeded.
        localStorage.setItem(checkpointKey, next.checkpoint);
      } };
    }
    return { cycle, reset() { committed = null; proofs.delete(ledgerScope); invalidate(merchant);
      try { localStorage.removeItem(checkpointKey); } catch (_) {} } };
  }
  window.KiwiSalesReconcile = Object.freeze({ scope, coverage, invalidate, inside, retain, reconcile, verify, create,
    proof(venue) { return proofs.get(scope(venue)); } });
})();

/* Opt-in retention. Only the final synchronous task can write coverage. */
(function () {
  'use strict';
  const DAY = 86400000, running = new Set(), reasons = new Map();
  const identity = row => String(row.saleId || row.id || row.serverId || '');
  const cents = row => Math.round(Number(row.amountCents ?? Number(row.amount) * 100));
  const known = new Set(('ts amount amountCents method label ref receiptRef origin server channel saleId id serverId cursor lines paymentParts tipCents grossAmountCents discountAmountCents discountReason actorId clientId kind pending syncPending manual synced status settlementKind balanceDue dueCents pendingCents outstandingCents creditAmountCents creditBalance balance receivedAmount total parts methods acompte partial paid settled').split(' '));
  function trimEnabled() {
    try { return localStorage.getItem('kiwiSalesTrim') === '1'; } catch (_) { return false; }
  }
  function settled(row) {
    if (!row || !identity(row) || !Number.isSafeInteger(row.cursor) || row.cursor <= 0 ||
        row.pending || row.syncPending || row.manual || row.synced === false || row.partial || row.acompte ||
        row.paid === false || row.settled === false || Object.keys(row).some(key => !known.has(key))) return false;
    if (row.lines != null && (!Array.isArray(row.lines) || row.lines.some(line => line?.consigned || line?.kind === 'consignment'))) return false;
    for (const key of ['total', 'receivedAmount', 'tipCents', 'grossAmountCents', 'discountAmountCents']) {
      if (row[key] != null && (!Number.isFinite(Number(row[key])) || Number(row[key]) < 0)) return false;
    }
    if (row.kind && !['sale', 'vente', 'refund'].includes(row.kind)) return false;
    if (row.status && !['paid', 'settled', 'complete', 'completed', 'synced'].includes(row.status)) return false;
    if (row.settlementKind && !['paid', 'settled', 'sale'].includes(row.settlementKind)) return false;
    for (const key of ['balanceDue', 'dueCents', 'pendingCents', 'outstandingCents', 'creditAmountCents', 'creditBalance', 'balance']) {
      if (row[key] != null && (!Number.isFinite(Number(row[key])) || Number(row[key]) !== 0)) return false;
    }
    if (row.total != null && row.receivedAmount != null && Number(row.receivedAmount) < Number(row.total)) return false;
    const method = value => {
      const key = window.KiwiSalesMath.tenderBucket(value);
      return key !== null && key !== 'other' && key !== 'split';
    };
    const parts = row.parts || row.paymentParts;
    if (parts != null) {
      if (!Array.isArray(parts) || !parts.length || parts.some(p => !method(p?.method || p?.m) ||
          !Number.isSafeInteger(Number(p.amountCents ?? Number(p.amount) * 100)) || Number(p.amountCents ?? Number(p.amount) * 100) <= 0)) return false;
      if (parts.reduce((n, p) => n + Number(p.amountCents ?? Number(p.amount) * 100), 0) < Math.abs(cents(row))) return false;
    } else if (!method(row.method)) return false;
    return !row.methods || row.methods.split(' + ').every(method);
  }
  async function read(url) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timeout;
    try {
      return await Promise.race([
        Promise.resolve().then(() => fetch(url, { headers: { Accept: 'application/json' }, credentials: 'include',
          cache: 'no-store', signal: controller?.signal })).then(r => { if (!r?.ok) throw Error('http'); return r.json(); }),
        new Promise((_, reject) => { timeout = setTimeout(() => { controller?.abort(); reject(Error('timeout')); }, 12000); })
      ]);
    } finally { clearTimeout(timeout); }
  }
  function ledger(key) {
    const rows = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(rows) || rows.some(r => !r || !Number.isSafeInteger(r.ts) || r.ts <= 0 || !Number.isSafeInteger(cents(r)))) throw Error('ledger-unreadable');
    return rows;
  }
  function shifts(merchant, cut) {
    for (const key of ['kiwi-caisse-shift:' + merchant, 'kiwi-caisse-shift', 'kiwi:bqShift']) {
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      const shift = JSON.parse(raw);
      if (shift === null) continue;
      const start = typeof shift.openedAt === 'number' ? shift.openedAt : Date.parse(shift.openedAt);
      if (!Number.isFinite(start) || start <= 0) throw Error('shift-unreadable');
      if (start < cut) throw Error('old-open-shift');
    }
  }
  async function run(venue) {
    const H = window.KiwiSalesReconcile, R = window.KiwiDayReport, scope = H?.scope(venue);
    if (!scope || !window.KiwiSalesHistory.trimEnabled(scope) || running.has(scope)) return false;
    running.add(scope);
    const skip = reason => { if (reasons.get(scope) !== reason) console.info('[Kiwi sales trim] ' + scope + ': ' + reason); reasons.set(scope, reason); return false; };
    try {
      const merchant = window.KiwiLive?.merchant?.();
      if (!merchant || !window.KiwiEnv?.isReal?.() || /kiwi-caisse|kiwi-serveur/.test(location.pathname || '')) return skip('not-dashboard');
      const atKey = 'kiwiSalesTrimAt:' + scope, pendingKey = 'kiwiSalesTrimPending:' + scope;
      const last = Number(localStorage.getItem(atKey)), resume = localStorage.getItem(pendingKey);
      if (last > 0 && Date.now() - last < DAY && (!resume || localStorage.getItem('kiwiSalesCoverage:' + scope) !== resume)) return skip('24h');
      localStorage.setItem(atKey, String(Date.now()));
      if (!R?.today || !R.shiftDay || !R.dayBounds) return skip('clock-unavailable');
      const cut = R.dayBounds(R.shiftDay(R.today(merchant), -120, merchant), merchant).from;
      const markerKey = 'kiwiSalesCoverage:' + scope, previous = localStorage.getItem(markerKey);
      if (previous !== null && (!Number.isSafeInteger(Number(previous)) || Number(previous) > cut)) return skip('coverage-ahead');
      const salesKey = 'kiwiSales:' + scope, refundKey = 'kiwiRefunds:' + scope;
      const initial = ledger(salesKey).concat(ledger(refundKey));
      if (!initial.some(r => r.ts < cut)) {
        if (resume && previous === resume) localStorage.removeItem(pendingKey);
        return skip('nothing-old');
      }
      const first = R.dayBounds(R.businessDay(Math.min(...initial.map(r => r.ts)), merchant), merchant).from;
      shifts(merchant, cut);
      const active = () => H.scope(venue) === scope && window.KiwiVenue?.getVenue?.() === venue && window.KiwiLive?.merchant?.() === merchant;
      // A fresh proof includes deletion candidates; no marker or ledger writes.
      const images = new Map(); let proof = null;
      const upper = Date.now() + 7200000;
      for (let start = first; start < upper;) {
        let end = start;
        for (let i = 0; i < 399 && end < upper; i++) end = Math.min(upper, R.dayBounds(R.businessDay(end, merchant), merchant).to);
        if (end <= start) throw Error('clock-unavailable');
        const part = (await H.create(merchant, venue, read, active, { readOnly: true, from: start, to: end,
          fence: proof?.fence, changeFence: proof?.changeFence }).cycle()).result;
        if (proof && (part.fence !== proof.fence || part.changeFence !== proof.changeFence)) throw Error('bootstrap-fences');
        for (const row of part.rows.concat(part.removed)) {
          if (row.deleted || row.voided) images.delete(identity(row)); else images.set(identity(row), row);
        }
        proof = part; start = end;
      }
      if (!active()) return skip('scope-changed');
      proof.rows = [...images.values()];
      if (!Number.isSafeInteger(proof.fence) || !Number.isSafeInteger(proof.changeFence)) return skip('bootstrap-incomplete');
      const summary = { days: [], splits: [] };
      for (let start = first; start < cut;) {
        let end = start;
        for (let i = 0; i < 399 && end < cut; i++) end = Math.min(cut, R.dayBounds(R.businessDay(end, merchant), merchant).to);
        if (end <= start) throw Error('clock-unavailable');
        const page = await read('/api/sales-summary?merchant=' + encodeURIComponent(merchant) + '&from=' + start + '&to=' + end);
        if (page?.merchant !== merchant || !Array.isArray(page.days) || !Array.isArray(page.splits)) throw Error('summary-unavailable');
        summary.days.push(...page.days); summary.splits.push(...page.splits); start = end;
      }
      const debt = await window.KiwiSaleQueueStore.peek(merchant);
      if (!Array.isArray(debt) || debt.length) return skip('upload-debt');
      if (!active()) return skip('scope-changed');
      // No await below: fresh read, validation, marker, batched writes, readback.
      if (window.KiwiLive.status?.().backfillComplete === false) return skip('bootstrap-busy');
      shifts(merchant, cut);
      const sales = ledger(salesKey), refunds = ledger(refundKey);
      const rows = sales.concat(refunds);
      if (rows.some(r => r.ts < first)) return skip('ledger-changed-before-proof');
      const server = new Map(proof.rows.map(r => [identity(r), r]));
      const reports = JSON.parse(localStorage.getItem('kiwi:dayreports:v1:' + merchant) || '{"days":{}}');
      if (!reports || !reports.days || typeof reports.days !== 'object') return skip('reports-unreadable');
      for (const row of rows.filter(r => r.ts < cut)) {
        if (!identity(row) || !row.cursor || row.pending || row.syncPending || row.manual || row.synced === false) return skip('unconfirmed-old-row');
        const saved = server.get(identity(row));
        const signed = refunds.includes(row) ? -Math.abs(cents(row)) : cents(row);
        if (!saved || saved.cursor !== row.cursor || saved.ts !== row.ts || cents(saved) !== signed) return skip('server-mismatch');
      }
      for (let day = first; day < cut;) {
        const bounds = R.dayBounds(R.businessDay(day, merchant), merchant), bucket = summary.days.find(d => d.from === day && d.to === bounds.to);
        if (!bucket || !Number.isSafeInteger(bucket.tipCents) || !bucket.channels || typeof bucket.channels !== 'object' || Array.isArray(bucket.channels)) return skip('summary-tips-channels');
        const local = window.KiwiSalesMath.statsFromSales(sales, refunds, day, bounds.to);
        const remote = window.KiwiSalesMath.statsFromSummary([bucket], summary.splits, day, bounds.to);
        if (Math.round(local.gross * 100) !== bucket.cents || local.count !== remote.count || Math.round(local.gross * 100) !== Math.round(remote.gross * 100) ||
            Math.round(local.refunds * 100) !== Math.round(remote.refunds * 100) || refunds.filter(r => r.ts >= day && r.ts < bounds.to && !window.KiwiSalesMath.isChequeAdjust(r)).length !== bucket.refundCount) return skip('summary-mismatch:' + bucket.day);
        const channelRows = Object.values(bucket.channels);
        if (channelRows.some(c => !Number.isSafeInteger(c.count) || c.count < 0 || !Number.isSafeInteger(c.cents) || c.cents < 0) ||
            channelRows.reduce((n, c) => n + c.count, 0) !== bucket.count || channelRows.reduce((n, c) => n + c.cents, 0) !== bucket.cents) return skip('summary-channels-mismatch:' + bucket.day);
        const tips = sales.filter(r => r.ts >= day && r.ts < bounds.to).reduce((n, r) => n + (Number(r.tipCents) || 0), 0);
        if (tips !== bucket.tipCents) return skip('summary-tips-mismatch:' + bucket.day);
        day = bounds.to;
      }
      const removable = row => row.ts < cut && settled(row) && reports.days[R.businessDay(row.ts, merchant)]?.closed === true;
      const keptSales = sales.filter(r => !removable(r)), keptRefunds = refunds.filter(r => !removable(r));
      if (keptSales.length === sales.length && keptRefunds.length === refunds.length) {
        if (resume && previous === resume) localStorage.removeItem(pendingKey);
        return skip('all-old-rows-protected');
      }
      const currentCoverage = localStorage.getItem(markerKey);
      if (currentCoverage !== null && (!Number.isSafeInteger(Number(currentCoverage)) || Number(currentCoverage) > cut)) return skip('coverage-ahead');
      localStorage.setItem(pendingKey, String(cut));
      localStorage.setItem(markerKey, String(cut));
      if (localStorage.getItem(markerKey) !== String(cut)) throw Error('marker-readback');
      window.KiwiSales.trimWrite(venue, keptSales, keptRefunds, scope);
      if (JSON.stringify(ledger(salesKey)) !== JSON.stringify(keptSales) || JSON.stringify(ledger(refundKey)) !== JSON.stringify(keptRefunds)) throw Error('ledger-readback');
      localStorage.removeItem(pendingKey);
      localStorage.setItem(atKey, String(Date.now()));
      H.invalidate(merchant);
      return true;
    } catch (error) { return skip(String(error?.message || 'unavailable')); }
    finally { running.delete(scope); }
  }
  function schedule() {
    const venue = window.KiwiVenue?.getVenue?.(), scope = window.KiwiSalesReconcile?.scope(venue);
    if (!scope || !window.KiwiSalesHistory.trimEnabled(scope)) return;
    const work = () => run(venue);
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(work, { timeout: 15000 });
    else setTimeout(work, 2000);
  }
  window.KiwiSalesHistory = Object.freeze({ trimEnabled, run, settled, schedule });
  if (typeof document !== 'undefined') document.addEventListener('kiwi:live-backfill-complete', schedule);
})();

/* Historical detail readers: keep unknown channels honest, using raw windows. */
(function () {
  'use strict';
  const cache = new Map();
  function channels(rows, refunds, ids, from, to, trades, trade) {
    const cut = window.KiwiSalesReconcile.coverage();
    if (cut == null || from >= cut) return window.KiwiChannelSales.breakdown(rows, ids, from, to, trades, trade, refunds);
    const merchant = window.KiwiLive.merchant(), end = Math.min(cut, to), key = JSON.stringify([merchant, from, end]);
    let hit = cache.get(key);
    if (!hit || (hit.failed && Date.now() - hit.at > 30000)) {
      hit = { rows: null, at: Date.now() }; cache.set(key, hit);
      window.KiwiSalesWindow.fetchRaw(from, end).then(raw => {
        if (cache.get(key) !== hit) return;
        hit.rows = raw; hit.failed = raw === null;
        try { document.dispatchEvent(new CustomEvent('kiwi:history-ready')); } catch (_) {}
      });
      while (cache.size > 4) cache.delete(cache.keys().next().value);
    }
    if (!hit.rows) return { partial: true, amounts: {}, total: 0, classified: 0, unknown: 0 };
    const oldSales = hit.rows.filter(r => Number(r.amountCents ?? r.amount * 100) >= 0).map(r => ({ ...r,
      amount: Number(r.amountCents ?? r.amount * 100) / 100, saleId: r.id }));
    const oldRefunds = hit.rows.filter(r => Number(r.amountCents ?? r.amount * 100) < 0).map(r => ({
      ts: r.ts, amount: Math.abs(Number(r.amountCents ?? r.amount * 100)) / 100, method: r.method, saleId: r.id }));
    return window.KiwiChannelSales.breakdown(oldSales.concat(rows.filter(r => r.ts >= cut)), ids, from, to, trades, trade,
      oldRefunds.concat(refunds.filter(r => r.ts >= cut)));
  }
  function oldTips(from, to, closed) {
    const cut = window.KiwiSalesReconcile.coverage();
    if (cut == null || from >= cut) return { sum: 0, days: 0 };
    const end = Math.min(to, cut), summary = window.KiwiSalesSummary.get(from, end);
    if (!summary || summary.days.some(d => d.from < from || d.to > end || !Number.isSafeInteger(d.tipCents))) return { partial: true };
    const days = summary.days.filter(d => !closed.has(d.day) && d.tipCents > 0);
    return { sum: days.reduce((n, d) => n + d.tipCents, 0) / 100, days: days.length };
  }
  window.KiwiSalesHistory = Object.freeze({ ...window.KiwiSalesHistory, channels, oldTips,
    /* Vue opérateur : le serveur compte-t-il déjà cette fenêtre ? (KiwiSalesSummary.serves) */
    serves: (from, to) => !!window.KiwiSalesSummary?.serves?.(from, to),
    invalidate(merchant) { for (const key of cache.keys()) if (JSON.parse(key)[0] === merchant) cache.delete(key); } });
})();

/* ledger-state:begin · a small, persistent local-durability notice beside the home KPIs. */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  function t() {
    var lang = document.documentElement.lang;
    return lang === 'ar' ? 'البيانات المحلية غير محفوظة' : lang === 'en' ? 'Local data not saved' : 'Données locales non enregistrées';
  }
  function paint() {
    var sales = window.KiwiSales, venue = window.KiwiVenue;
    if (!sales || !sales.freshness || !venue) return;
    var state = sales.freshness(venue.getVenue()), host = document.querySelector('.kpi-band-head');
    if (!host) return;
    var el = document.getElementById('ledger-local-unsaved');
    if (state.saved || state.pending) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('small'); el.id = 'ledger-local-unsaved'; el.setAttribute('role', 'status'); host.appendChild(el); }
    el.textContent = t();
  }
  function bind() {
    [window.KiwiSales, window.KiwiVenue].forEach(function (src) { if (src && typeof src.subscribe === 'function') src.subscribe(paint); });
    window.addEventListener('kiwi:langchange', paint);
    paint();
  }
  // venues.js loads after this file: bind once every deferred script has run.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
/* ledger-state:end */
