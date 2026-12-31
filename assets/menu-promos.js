/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · MENU PROMOTIONS — window.KiwiMenuPromos (and globalThis on the server)
 * ---------------------------------------------------------------------------
 * The restaurant and café counterpart of assets/promos.js (boutique). A
 * promotion is a RULE the owner sets once on the menu (« Happy hour : −20 %
 * sur les boissons, 17 h–19 h, du lundi au jeudi ») and that prices itself,
 * on every device, without anyone at the counter remembering it. A discount
 * (« remise ») stays what it was: a gesture on one bill, approved by a
 * manager.
 *
 * ONE FILE, THREE RUNTIMES. The till (kiwi-caisse.html), the waiter app
 * (kiwi-serveur.html) and the server's canonical pricer (priceOrder in
 * functions/api/order/_lib.js) all load this file, so a drink costs the same
 * on the tablet, on the till and on the ticket the server writes. It is a
 * classic script with no import/export: the browser loads it with <script>,
 * the Worker and node import it for its side effect and read
 * globalThis.KiwiMenuPromos.
 *
 * The server is the authority. A tablet shows the price this file computes
 * locally, but the order it sends is repriced by priceOrder at the moment it
 * arrives; a device cannot invent a discount.
 *
 * ── The rules ────────────────────────────────────────────────────────────
 *   · Scope: whole menu, some categories, or some items. Composed menus
 *     (formules) and their components are never discounted: a formula has
 *     its own price.
 *   · Kind: percent off, amount off (MAD), or a fixed price. Never below
 *     zero, never above the regular price.
 *   · Window: optional first/last business day, weekdays, and daily hours.
 *     All in Casablanca time, on the 05:00 business day the till uses: a
 *     22:00–01:00 window on Friday still counts as Friday at 00:30.
 *   · Two promotions on one item never add up. The LOWEST price wins; on a
 *     tie, the older one, so the price does not jump when an equivalent
 *     promotion is created.
 *   · Prices keep their centimes (the restaurant till is centime-exact).
 *
 * The price is frozen on the line when the item is ordered, like a paper
 * ticket: a tea ordered at 18:55 keeps its happy-hour price when the bill is
 * paid at 19:10.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var rules = root.KiwiPromoRules;
  var TZ = 'Africa/Casablanca';
  var BUSINESS_DAY_START_MIN = 5 * 60;      /* the till's 05:00 boundary */
  var KINDS = ['percent', 'amount', 'fixed'];
  var MAX_PROMOS = 40, MAX_CATS = 60, MAX_ITEMS = 400;

  var str = function (v, max) { return String(v == null ? '' : v).trim().slice(0, max); };
  var money = rules.money;
  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  var businessMoment = rules.businessMoment;

  /* Bounded and typed, the same on every writer. Unknown categories and items
     are dropped; a promotion that targets nothing is dropped. */
  function sanitize(list, menu) {
    var catIds = null, itemIds = null;
    if (menu && typeof menu === 'object') {
      catIds = new Set((menu.cats || []).map(function (c) { return c && String(c.id); }).filter(Boolean));
      itemIds = new Set((menu.items || []).map(function (i) { return i && String(i.id); }).filter(Boolean));
    }
    var seen = new Set();
    return (Array.isArray(list) ? list : []).map(function (p) {
      if (!p || typeof p !== 'object') return null;
      var id = str(p.id, 40);
      var name = str(p.name, 60);
      if (!id || !name || seen.has(id)) return null;

      var common = rules.normalize(p, 'menu');
      var kind = common.kind, value = common.value;
      if (!(value > 0) && kind !== 'fixed') return null;
      var all = p.all === true;
      var cats = (Array.isArray(p.cats) ? p.cats.slice(0, MAX_CATS) : []).map(function (x) { return str(x, 40); })
        .filter(function (x) { return x && (!catIds || catIds.has(x)); });
      var items = (Array.isArray(p.items) ? p.items.slice(0, MAX_ITEMS) : []).map(function (x) { return str(x, 40); })
        .filter(function (x) { return x && (!itemIds || itemIds.has(x)); });
      if (!all && !cats.length && !items.length) return null;
      seen.add(id);
      var days = common.days, start = common.start, end = common.end;
      var out = {
        id: id, name: name, kind: kind, value: value,
        all: all, cats: all ? [] : cats, items: all ? [] : items,
        from: DAY.test(p.from || '') ? p.from : '',
        to: DAY.test(p.to || '') ? p.to : '',
        days: days.length === 7 ? [] : days,
        start: start, end: end,
        paused: p.paused === true,
        createdAt: Math.max(0, Math.round(Number(p.createdAt) || 0)),
      };
      if (normCode(p.code)) out.code = normCode(p.code);
      return out;
    }).filter(Boolean).slice(0, MAX_PROMOS);
  }

  /* What sanitize() would silently reduce for size alone: promotions beyond the
     limit and target lists cut short. A writer (the menu POST, an import) asks
     here first and refuses with these names, so a merchant learns which
     advertised rule would be omitted instead of finding it gone later. */
  function audit(list) {
    var omitted = [], rows = Array.isArray(list) ? list : [];
    rows.forEach(function (p, index) {
      if (!p || typeof p !== 'object') return;
      var ref = { id: str(p.id, 40), name: str(p.name, 60) };
      if (index >= MAX_PROMOS) { omitted.push({ id: ref.id, name: ref.name, reason: 'promo-limit', limit: MAX_PROMOS }); return; }
      if (Array.isArray(p.cats) && p.cats.length > MAX_CATS) omitted.push({ id: ref.id, name: ref.name, reason: 'cats-limit', limit: MAX_CATS });
      if (Array.isArray(p.items) && p.items.length > MAX_ITEMS) omitted.push({ id: ref.id, name: ref.name, reason: 'items-limit', limit: MAX_ITEMS });
    });
    return { ok: !omitted.length, omitted: omitted };
  }

  /* « Code promo », comme une boutique en ligne : une promotion qui porte un
     code ne s'applique JAMAIS toute seule. Elle attend qu'on tape son code à la
     caisse, pour CETTE note. La carte publique ne la montre pas
     (functions/api/menu.js) ; GET /api/menu?merchant=…&code=… la rend une fois
     le code vérifié par le serveur. */
  function normCode(v) { return String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24); }
  function forCodes(list, codes) {
    var on = (Array.isArray(codes) ? codes : []).map(normCode);
    return (Array.isArray(list) ? list : []).filter(function (p) { return p && (!p.code || on.indexOf(p.code) >= 0); });
  }
  function byCode(list, code, now) {
    var c = normCode(code);
    var hit = c && (Array.isArray(list) ? list : []).find(function (p) { return p && p.code === c; });
    return hit && ['paused', 'ended'].indexOf(status(hit, now)) < 0 ? hit : null;
  }

  /* Is the promotion running at `now`? */
  function isActive(p, now) { return rules.status(p, now, 'menu') === 'active'; }
  function status(p, now) { return rules.status(p, now, 'menu'); }

  function tillLocale() { try { return root.localStorage.getItem('kiwiCaisseLang') || 'fr'; } catch (_) { return 'fr'; } }
  function badge(p) {
    if (!p) return '';
    const locale = tillLocale(), n = locale === 'fr' ? String(p.value).replace('.', ',') : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(p.value);
    if (p.kind === 'percent') return '−' + n + ' %';
    return (p.kind === 'amount' ? '−' : '') + n + (locale === 'ar' ? ' د.م.' : ' MAD');
  }

  /* GENERATED SHARED KiwiPromotionPricing BEGIN */
  /* Copy of functions/api/_rules-promotion-pricing.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiPromotionPricing = (function () {
    const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
    const toMin = (s) => { var m = HHMM.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; }
    const money = (v) => { var n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0; }
    const down = (n) => { return Math.max(0, Math.floor(n * 100 + 1e-6) / 100); }
    const normalize = (p, surface) => {
        var kind = ['percent', 'amount', 'fixed'].indexOf(p.kind) >= 0 ? p.kind : 'percent';
        var value = money(p.value);
        if (kind === 'percent') value = Math.min(100, value); /* kept to the centime (12.5 % stays 12.5 %), like every amount */
        var days = (Array.isArray(p.days) ? p.days : []).map(Number).filter(function (d, i, a) {
          return Number.isInteger(d) && d >= 0 && d <= 6 && a.indexOf(d) === i;
        }).sort(function (a, b) { return a - b; });
        var start = HHMM.test(p.start || '') ? p.start : '';
        var end = HHMM.test(p.end || '') ? p.end : '';
        if (!start || !end || start === end) { start = ''; end = ''; }
        return { kind: kind, value: value, days: days.length === 7 ? [] : days, start: start, end: end };
      }
    const inWindow = (p, b) => {
        var s = toMin(p.start), e = toMin(p.end), timed = s != null && e != null;
        var owner = timed && s >= e && b.min < e && Number.isInteger(b.calWeekday) ? (b.calWeekday + 6) % 7 : b.weekday; /* an overnight window belongs to the weekday it started on */
        if (p.days && p.days.length && p.days.indexOf(owner) < 0) return false;
        return !timed || (s < e ? b.min >= s && b.min < e : b.min >= s || b.min < e);
      }
    const price = (p, unit, surface) => {
        var base = money(unit);
        var out = base;
        if (p.kind === 'percent') out = Math.round(Math.round(base * 100) * (100 - p.value) / 100 + 1e-9) / 100;
        else if (p.kind === 'amount') out = base - p.value;
        else out = p.value;
        return Math.min(base, money(out));
      }
    const statusAt = (p, at, moment) => {
      if (!p) return 'ended';
      if (p.paused) return 'paused';
      if (p.to && at > p.to) return 'ended';
      if (p.from && at < p.from) return 'scheduled';
      if (!p.days?.length && !(p.start && p.end)) return 'active';
      return inWindow(p, moment) ? 'active' : 'waiting';
    }
    const lineDeal = (line, fullPrice, live) => {
      const stamp = (line && line.promo && Number.isFinite(+line.promo.price))
        ? { ...line.promo, price: down(line.promo.price) } : null;
      let best = { price: down(+fullPrice || 0), promo: null };
      if (stamp && stamp.price < best.price) best = { price: stamp.price, promo: stamp };
      if (!stamp && live && live.price < best.price) best = { price: live.price,
        promo: { price: live.price, badge: live.badge, name: live.promo.name, id: live.promo.id } };
      return best;
    }
    const lineUnit = (base, remise) => { return down(+(base * (100 - remise) / 100) || 0); }
    const appliesMenu = (p, line) => {
      if (!line || line.kind === 'formula' || line.kind === 'formula-part') return false;
      if (p.all) return true;
      if (line.itemId && p.items.indexOf(String(line.itemId)) >= 0) return true;
      return !!line.catId && p.cats.indexOf(String(line.catId)) >= 0;
    }
    const resolveMenu = (promos, line, unit, moment, locale = 'fr') => {
      const base = money(unit);
      if (!(base > 0) || !Array.isArray(promos) || !promos.length) return null;
      let best = null;
      for (const p of promos) {
        if (!appliesMenu(p, line) || statusAt(p, moment.date, moment) !== 'active') continue;
        const value = price(p, base);
        if (value >= base) continue;
        best = choosePromotion(best, { price: value, promo: p }, true);
      }
      if (!best) return null;
      const p = best.promo;
      const fr = String(locale).startsWith('fr'), n = fr ? String(p.value).replace('.', ',') : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(p.value);
      const badge = p.kind === 'percent' ? '−' + n + ' %' : (p.kind === 'amount' ? '−' : '') + n + (fr || !String(locale).startsWith('ar') ? ' MAD' : ' د.م.');
      return { price: best.price, promo: { id: p.id, name: p.name, badge, before: base } };
    }
    const stockOf = (item) => {
        if (!item || !item.sizes) return 0;
        return Object.keys(item.sizes).reduce(function (s, k) { return s + (+item.sizes[k] || 0); }, 0);
      }
    const toTs = (v) => {
        if (!v) return 0;
        if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
        var t = new Date(v).getTime();
        return Number.isFinite(t) ? t : 0;
      }
    const matches = (p, item, stock) => {
        if (!p || !item) return false;
        var sc = p.scope || {}; if (Array.isArray(sc.exclude) && sc.exclude.indexOf(item.id) >= 0) return false; /* « sauf ces articles » : ils gardent leur prix */
        if (sc.type === 'tout') return true;
        if (sc.type === 'rayon') return (sc.ids || []).indexOf(item.rayon) >= 0 || (!!item.rayonUp && (sc.ids || []).indexOf(item.rayonUp) >= 0) || (!!item.uncat && (sc.ids || []).indexOf('_uncat') >= 0);
        if (sc.type === 'produits') return (sc.ids || []).indexOf(item.id) >= 0;
        if (sc.type === 'avant') {
          var bef = toTs(sc.before);
          var itAt = toTs(item.createdAt);
          return !!bef && !!itAt && itAt < bef;
        }
        if (sc.type === 'stock') {
          var n = (stock == null) ? stockOf(item) : stock;
          /* Un article épuisé ne porte pas d'affiche « fin de série » : la pastille
             promettrait un prix sur une étagère vide. */
          return n > 0 && n <= (sc.max || 0);
        }
        return false;
      }
    const choosePromotion = (best, candidate, zeroAge = false) => {
      const age = p => zeroAge ? (p.createdAt || 0) : p.createdAt;
      return !best || candidate.price < best.price || (candidate.price === best.price && age(candidate.promo) < age(best.promo)) ? candidate : best;
    }
    return { toMin, money, down, normalize, inWindow, price, statusAt, lineDeal, lineUnit, appliesMenu, resolveMenu, stockOf, toTs, matches, choosePromotion };
  })();
  /* GENERATED SHARED KiwiPromotionPricing END */
  function resolve(promos, line, unit, now, codes) {
    return KiwiPromotionPricing.resolveMenu(forCodes(promos, codes), line, unit, businessMoment(now), tillLocale());
  }

  /* ── DEALS · « X achetés, Y offerts » and combos (2 Dec 2026) ─────────────
   * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md.
   * A deal lives in menu.deals[], never in menu.promos[]: sanitize() above
   * turns an unknown kind into a percent discount, so an older till reading a
   * deal there would discount the wrong thing. A deal is priced over ONE order
   * (one cart, one ticket, one round): in each group of buy + get eligible
   * units, the cheapest get units cost off % less. A unit carries one
   * promotion only, and the deal applies to a group only when the group costs
   * less than with each unit's own promotion: the customer gets the better of
   * the two. Deal units leave as their own lines, stamped like a promotion
   * ({ id, name, badge, before, deal: true }), so receipts, reports and the
   * kitchen read them like any discounted line. */
  var MAX_DEALS = 20;
  var clampInt = function (v, lo, hi, d) { var n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  var cents = function (v) { return Math.round((Number(v) || 0) * 100); };

  function sanitizeDeals(list, menu) {
    var catIds = null, itemIds = null;
    if (menu && typeof menu === 'object') {
      catIds = new Set((menu.cats || []).map(function (c) { return c && String(c.id); }).filter(Boolean));
      itemIds = new Set((menu.items || []).map(function (i) { return i && String(i.id); }).filter(Boolean));
    }
    var seen = new Set();
    return (Array.isArray(list) ? list : []).map(function (d) {
      if (!d || typeof d !== 'object') return null;
      var id = str(d.id, 40), name = str(d.name, 60);
      if (!id || !name || seen.has(id)) return null;
      var common = rules.normalize({ kind: 'percent', value: 1, days: d.days, start: d.start, end: d.end }, 'menu');
      var all = d.all === true;
      var cats = (Array.isArray(d.cats) ? d.cats.slice(0, MAX_CATS) : []).map(function (x) { return str(x, 40); })
        .filter(function (x) { return x && (!catIds || catIds.has(x)); });
      var items = (Array.isArray(d.items) ? d.items.slice(0, MAX_ITEMS) : []).map(function (x) { return str(x, 40); })
        .filter(function (x) { return x && (!itemIds || itemIds.has(x)); });
      if (!all && !cats.length && !items.length) return null;
      seen.add(id);
      var out = {
        id: id, name: name,
        buy: clampInt(d.buy, 1, 9, 1), get: clampInt(d.get, 1, 9, 1), off: clampInt(d.off, 1, 100, 100),
        all: all, cats: all ? [] : cats, items: all ? [] : items,
        from: DAY.test(d.from || '') ? d.from : '',
        to: DAY.test(d.to || '') ? d.to : '',
        days: common.days.length === 7 ? [] : common.days,
        start: common.start, end: common.end,
        paused: d.paused === true,
        createdAt: Math.max(0, Math.round(Number(d.createdAt) || 0)),
      };
      if (normCode(d.code)) out.code = normCode(d.code);
      return out;
    }).filter(Boolean).slice(0, MAX_DEALS);
  }

  function dealStatus(d, now) { return rules.status(d, now, 'menu'); }

  function dealBadge(d, locale) {
    if (!d) return '';
    var lang = String(locale || tillLocale()).slice(0, 2);
    var n = d.buy + d.get;
    if (d.get === 1 && d.off === 100) return lang === 'en' ? n + ' for ' + d.buy : lang === 'ar' ? n + ' بثمن ' + d.buy : n + ' pour ' + d.buy;
    if (d.buy === 1 && d.get === 1) return lang === 'en' ? '2nd at −' + d.off + '%' : lang === 'ar' ? 'الثاني بـ −' + d.off + '%' : '2e à −' + d.off + ' %';
    return lang === 'en' ? 'Buy ' + n + ', ' + d.get + ' at −' + d.off + '%' : lang === 'ar' ? 'اشري ' + n + '، ' + d.get + ' بـ −' + d.off + '%' : n + ' achetés, ' + d.get + ' à −' + d.off + ' %';
  }

  function dealCovers(d, line) {
    if (!line || line.kind === 'formula' || line.kind === 'formula-part') return false;
    if (d.all) return true;
    if (line.itemId && d.items.indexOf(String(line.itemId)) >= 0) return true;
    return !!line.catId && d.cats.indexOf(String(line.catId)) >= 0;
  }

  /* Lines marked `frozen` were already sent to the kitchen (an earlier round at
     the table): they never change and come back as they are, but their units
     still count. A paid unit still waiting for its partner completes a group
     with the new round; the cheapest of the group stays the free one, so when
     that unit is already paid in full, the new unit carries its discount. */
  function applyDeals(lines, deals, now, locale, codes) {
    var src = (Array.isArray(lines) ? lines : []).filter(Boolean).map(function (l) { return Object.assign({}, l); });
    /* from scratch: a deal line goes back to its source (or stands alone at its regular price) */
    var base = [], frozen = [];
    src.forEach(function (l) {
      if (l.frozen) { frozen.push({ at: base.length, line: l }); return; }
      if (!(l.promo && l.promo.deal)) { base.push(l); return; }
      var home = base.concat(src).find(function (s) { return s !== l && !s.frozen && !(s.promo && s.promo.deal) && (s.lineId || s.itemId) === l.dealOf; });
      if (home) { home.qty = (Number(home.qty) || 0) + (Number(l.qty) || 0); return; }
      var alone = Object.assign({}, l, { unitPrice: money(l.promo.before) });
      delete alone.promo; delete alone.dealOf;
      base.push(alone);
    });
    var live = forCodes(Array.isArray(deals) ? deals : [], codes).filter(function (d) { return d && dealStatus(d, now) === 'active'; })
      .sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    var units = [];
    base.forEach(function (l, li) {
      var q = Number(l.qty);
      if (!live.length || !Number.isInteger(q) || q < 1 || q > 200) return;
      var regular = l.promo && Number.isFinite(+l.promo.before) ? money(l.promo.before) : money(l.unitPrice);
      for (var i = 0; i < q; i++) units.push({ li: li, regular: regular, own: money(l.unitPrice), state: null });
    });
    /* units already at the table: paid ones can still complete a group */
    var held = [];
    frozen.forEach(function (f, fi) {
      var l = f.line, q = Number(l.qty);
      if (!Number.isInteger(q) || q < 1 || q > 200) return;
      var regular = l.promo && Number.isFinite(+l.promo.before) ? money(l.promo.before) : money(l.unitPrice);
      for (var i = 0; i < q; i++) held.push({ fi: fi, line: l, regular: regular, own: money(l.unitPrice), dealId: l.promo && l.promo.deal ? String(l.promo.id) : '', used: false });
    });
    var saved = 0;
    live.forEach(function (d) {
      var size = d.buy + d.get;
      var mineHeld = held.filter(function (h) { return !h.used && dealCovers(d, h.line); });
      var given = mineHeld.filter(function (h) { return h.dealId === String(d.id); });
      var waiting = mineHeld.filter(function (h) { return !h.dealId; }).sort(function (a, b) { return b.regular - a.regular || a.fi - b.fi; });
      /* groups completed in earlier rounds took their paid units; at most size-1 still wait */
      waiting = waiting.slice(Math.min(waiting.length, Math.floor(given.length / d.get) * d.buy));
      waiting = waiting.slice(0, Math.max(0, Math.min(waiting.length, size - 1)));
      given.forEach(function (h) { h.used = true; });
      var pool = units.filter(function (u) { return !u.state && dealCovers(d, base[u.li]); })
        .concat(waiting.map(function (h) { return { held: h, regular: h.regular, own: h.own }; }))
        .sort(function (a, b) { return b.regular - a.regular || (a.held ? 0 : 1) - (b.held ? 0 : 1) || (a.li || 0) - (b.li || 0); });
      for (var g = 0; g + size <= pool.length; g += size) {
        var chunk = pool.slice(g, g + size);
        var fresh = chunk.filter(function (u) { return !u.held; });
        if (!fresh.length) continue;
        var withDeal = 0, without = 0, frozenPaid = 0;
        chunk.forEach(function (u, k) {
          var target = k < d.buy ? cents(u.regular) : Math.round(cents(u.regular) * (100 - d.off) / 100);
          without += cents(u.own);
          withDeal += target;
          if (u.held) frozenPaid += cents(u.own);
        });
        if (withDeal >= without) continue;
        chunk.forEach(function (u, k) {
          if (u.held) { u.held.used = true; return; }
          if (k < d.buy) { u.state = { price: u.regular, promo: null }; return; }
          u.state = { price: Math.round(cents(u.regular) * (100 - d.off) / 100) / 100, promo: true };
        });
        /* what the new units owe so the group costs what the offer says */
        var owe = Math.max(0, withDeal - frozenPaid);
        var due = fresh.reduce(function (t, u) { return t + cents(u.state.price); }, 0);
        var extra = Math.max(0, due - owe);
        fresh.slice().sort(function (a, b) { return a.state.price - b.state.price; }).forEach(function (u) {
          var cut = Math.min(extra, cents(u.state.price));
          if (cut) { u.state.price = (cents(u.state.price) - cut) / 100; u.state.promo = true; extra -= cut; }
        });
        fresh.forEach(function (u) {
          if (!u.state.promo) { u.state.promo = null; return; }
          u.state.promo = { id: d.id, name: d.name, badge: dealBadge(d, locale), before: u.regular, deal: true };
          saved += cents(u.regular) - cents(u.state.price);
        });
      }
    });
    var out = [];
    var still = function (li) { frozen.forEach(function (f) { if (f.at === li) out.push(f.line); }); };
    if (!saved) { base.forEach(function (l, li) { still(li); out.push(l); }); still(base.length); return { lines: out, saved: 0 }; }
    base.forEach(function (l, li) {
      still(li);
      var mine = units.filter(function (u) { return u.li === li; });
      if (!mine.length) { out.push(l); return; }
      var keep = mine.filter(function (u) { return !u.state; }).length;
      var paid = mine.filter(function (u) { return u.state && !u.state.promo; });
      var dealt = mine.filter(function (u) { return u.state && u.state.promo; });
      var plainSame = !l.promo;
      if (keep || (plainSame && paid.length)) out.push(Object.assign({}, l, { qty: keep + (plainSame ? paid.length : 0) }));
      if (!plainSame && paid.length) {
        var full = Object.assign({}, l, { qty: paid.length, unitPrice: paid[0].regular });
        delete full.promo;
        out.push(full);
      }
      var groups = {};
      dealt.forEach(function (u) {
        var k = u.state.promo.id + '@' + u.state.price;
        if (!groups[k]) {
          groups[k] = Object.assign({}, l, { qty: 0, unitPrice: u.state.price, promo: u.state.promo, dealOf: l.lineId || l.itemId });
          if (groups[k].lineId) groups[k].lineId = l.lineId + '~' + u.state.promo.id + (Object.keys(groups).length > 1 ? Object.keys(groups).length - 1 : '');
          out.push(groups[k]);
        }
        groups[k].qty++;
      });
    });
    still(base.length);
    return { lines: out, saved: saved / 100 };
  }

  /* What the customer saves on these lines, every stamp counted (discounts and deals). */
  function savings(lines) {
    var s = 0;
    (Array.isArray(lines) ? lines : []).forEach(function (l) {
      if (l && l.promo && Number.isFinite(+l.promo.before)) s += Math.max(0, cents(l.promo.before) - cents(l.unitPrice)) * (Number(l.qty) || 0);
    });
    return Math.round(s) / 100;
  }

  /* A combo is a menu item with a formula and combo: true. Its struck price is
     computed, never typed: each required step at its cheapest choice. */
  function comboCompareAt(item, menu) {
    if (!item || !item.formula || !Array.isArray(item.formula.slots)) return 0;
    var byId = {};
    ((menu && menu.items) || []).forEach(function (i) { if (i && i.id) byId[i.id] = i; });
    var sum = 0;
    for (var s = 0; s < item.formula.slots.length; s++) {
      var slot = item.formula.slots[s];
      var min = Math.max(0, Math.round(Number(slot && slot.min) || 0));
      if (!min) continue;
      var cheapest = null;
      (slot.choices || []).forEach(function (c) {
        var it = c && byId[c.itemId];
        var p = it ? money(it.price) : null;
        if (p != null && p > 0 && (cheapest == null || p < cheapest)) cheapest = p;
      });
      if (cheapest == null) return 0;
      sum += cents(cheapest) * min;
    }
    sum = sum / 100;
    return sum > money(item.price) ? sum : 0;
  }

  function comboWindow(item) {
    return { from: item.comboFrom || '', to: item.comboTo || '', days: item.comboDays || [], start: item.comboStart || '', end: item.comboEnd || '' };
  }
  function comboLive(item, now) {
    if (!item) return false;
    var w = comboWindow(item);
    if (!w.from && !w.to && !(w.days && w.days.length) && !(w.start && w.end)) return true;
    return rules.status(w, now, 'menu') === 'active';
  }

  /* For a tile or a guest card: what the customer sees before ordering. */
  function cardDeal(item, ctx) {
    if (!item) return null;
    ctx = ctx || {};
    var now = ctx.now || Date.now(), locale = ctx.locale || tillLocale();
    if (item.combo && item.formula) {
      return { kind: 'combo', price: money(item.price), before: comboCompareAt(item, ctx.menu), badge: str(item.comboBadge, 18) || 'Combo', until: item.comboEnd || '' };
    }
    var line = { itemId: item.id, catId: item.catId || item.cat };
    var hit = KiwiPromotionPricing.resolveMenu(forCodes(ctx.promos || [], ctx.codes), line, money(item.price), businessMoment(now), locale);
    var d = forCodes(ctx.deals || [], ctx.codes).filter(function (x) { return dealCovers(x, line) && dealStatus(x, now) === 'active'; })
      .sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); })[0];
    if (hit) {
      var src = (ctx.promos || []).find(function (p) { return p.id === hit.promo.id; }) || {};
      return { kind: 'promo', price: hit.price, before: hit.promo.before, badge: hit.promo.badge, until: src.end || '', dealBadge: d ? dealBadge(d, locale) : '' };
    }
    if (d) return { kind: 'deal', price: money(item.price), before: money(item.price), badge: dealBadge(d, locale), until: d.end || '' };
    return null;
  }

  /* Same identity on both sides of a stack: two units at two different
     prices are two lines, never one. */
  var stackKey = function (stamp) { return stamp && stamp.id ? stamp.id + '@' + stamp.before : ''; };

  var api = {
    TZ: TZ, KINDS: KINDS.slice(), clock: rules.clock,
    sanitize: sanitize, audit: audit, isActive: isActive, status: status, resolve: resolve,
    badge: badge, businessMoment: businessMoment, stackKey: stackKey,
    normCode: normCode, forCodes: forCodes, byCode: byCode,
    sanitizeDeals: sanitizeDeals, dealStatus: dealStatus, dealBadge: dealBadge, applyDeals: applyDeals, dealCovers: dealCovers, savings: savings,
    comboCompareAt: comboCompareAt, comboLive: comboLive, cardDeal: cardDeal, MAX_DEALS: MAX_DEALS,
  };
  root.KiwiMenuPromos = api;
})(typeof window !== 'undefined' ? window : globalThis);
