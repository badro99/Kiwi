/* Kiwi · caisse restaurant · promotions « X achetés, Y offerts », combos and
 * reductions on the till (window.KiwiCaisseDeals).
 * Created on the dashboard only (Menu › Promotions); the till applies them,
 * never edits them. Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md
 *
 *   use(menu)              the published carte (catalogue.js, on each load)
 *   settle(cart, tables[, {local}])   from scratch on every change of the order model
 *                          (catalogue.js › createCurrentOrder): the lines not
 *                          yet sent to the kitchen are folded back, then the
 *                          running offers are applied (assets/menu-promos.js ›
 *                          applyDeals, the rule OrderPro and the server use).
 *                          A sent line is frozen: the kitchen has it, but its
 *                          units still count toward the next round's offer.
 *   instead(lines, line)   the unit a « − » on a sent dish cancels: same dish,
 *                          choices and note, the one that keeps the offer right
 *   cancelled(lines)       once it left: a dish given free whose paid one is
 *                          gone is charged again
 *   less(lines, line, step)  both, around a « − » the server has not heard of yet
 *   card(id)               {was, badge} for a menu tile
 *   line(l)                {was, tag, badge} for a bill line
 *   saved(lines)           what the bill's promotions take off
 *   receipt(sale)          the receipt's lines at their full price, the
 *                          promotions named under the subtotal, so the paper
 *                          says « Vous avez économisé ».
 * A free unit stays a sale line at 0 with its stamp, like a promotion, so
 * the sale record, the stock and the reports read it without change.
 * The waiter app (kiwi-serveur.html) loads this file too: settle(..., {local:
 * true}) prices only its own draft lines, before they leave for the till. */
(function (root) {
  'use strict';
  var P = function () { return root.KiwiMenuPromos; };
  var menu = null, byId = {}, deals = [];
  var money = function (v) { return Math.round((Number(v) || 0) * 100) / 100; };
  var lang = function () { try { var l = String(root.localStorage.getItem('kiwiCaisseLang') || 'fr').slice(0, 2); return l === 'en' || l === 'ar' ? l : 'fr'; } catch (_) { return 'fr'; } };
  var WORDS = { fr: { promos: 'Promotions', free: 'Offert' }, en: { promos: 'Deals', free: 'Free' }, ar: { promos: 'العروض', free: 'مجاناً' } };
  var word = function (k, l) { return (WORDS[l || lang()] || WORDS.fr)[k]; };
  /* The paper speaks the receipt's language (Réglages › Reçu), which may not be the till's. */
  var paperLang = function () {
    try { var c = root.KiwiReceipt && root.KiwiReceipt.config && root.KiwiReceipt.config(); var l = c && c.print && String(c.print.lang || '').slice(0, 2); if (l === 'fr' || l === 'en' || l === 'ar') return l; } catch (_) {}
    return lang();
  };

  function use(doc) {
    if (!P() || !doc || typeof doc !== 'object') return;
    menu = doc;
    byId = {};
    (doc.items || []).concat(Array.isArray(doc.formulaItems) ? doc.formulaItems : []).forEach(function (it) { if (it && it.id) byId[String(it.id)] = it; });
    try { deals = P().forCodes(P().sanitizeDeals(doc.deals, doc)); } catch (_) { deals = []; }
  }

  /* ── the bill ── */
  /* local: the waiter app, where only its own draft (sourceLocal) is its to price; a row back from the till is canonical. */
  var mine = function (l, local) { return !!(l && l.uid && !l.sent && !l.canonicalUid && !(+l.sentQty > 0) && !(local && l.sourceLocal !== true)); };
  var dish = function (l) { return !!(l && l.uid) && !l.kind && !(+l.offered > 0) && !!byId[String(l.id)] && !byId[String(l.id)].formula; };
  var open = function (l, local) { return mine(l, local) && dish(l); };
  var counted = function (l, local) { return dish(l) && !mine(l, local) && !l.voided && !l.cancelled && !(+l.qty <= 0); };
  function restore(l) {
    if (l.promo && l.promo.deal) { l.price = money(l.promo.before); delete l.promo; }
    if (l.dealFull) { l.price = l.dealFull.price; if (l.dealFull.promo) l.promo = l.dealFull.promo; delete l.dealFull; }
    delete l.dealOf;
  }
  function settleLines(arr, local) {
    if (!Array.isArray(arr) || !arr.length) return;
    /* 1 · fold: every line this file split goes back to its dish. */
    for (var i = arr.length - 1; i >= 0; i--) {
      var l = arr[i];
      if (!l || !l.dealOf || !mine(l, local)) continue;
      if (l.dealOf === l.uid) { restore(l); continue; }
      var src = null;
      for (var j = 0; j < arr.length; j++) { var s = arr[j]; if (s && s !== l && s.uid === l.dealOf && mine(s, local) && !s.dealOf) { src = s; break; } }
      if (src) { src.qty = (Number(src.qty) || 0) + (Number(l.qty) || 0); arr.splice(i, 1); }
      else restore(l);
    }
    if (!deals.length) return;
    /* 2 · apply, on what the kitchen has not received. */
    var opens = arr.filter(function (l) { return open(l, local); });
    if (!opens.length) return;
    var toEngine = function (l, frozen) {
      var it = byId[String(l.id)];
      var e = { itemId: String(l.id), catId: String(it.catId || ''), qty: Number(l.qty) || 0, unitPrice: Number(l.price) || 0, lineId: l.uid };
      if (l.promo && Number.isFinite(+l.promo.before)) e.promo = l.promo;
      if (frozen) { e.frozen = true; if (l.dealOf) e.dealOf = l.dealOf; }
      return e;
    };
    /* Earlier rounds at the table (sent to the kitchen, or the till's own rows on
       the waiter app) never change, but their units count: a beer sent at 20:00
       and one ordered at 20:30 make the « 2 pour 1 ». */
    var engine = opens.map(function (l) { return toEngine(l, false); })
      .concat(arr.filter(function (l) { return counted(l, local); }).map(function (l) { return toEngine(l, true); }));
    var run = P().applyDeals(engine, deals, Date.now());
    if (!run.saved) return;
    opens.forEach(function (L) {
      var outs = run.lines.filter(function (o) { return !o.frozen && (o.dealOf || o.lineId) === L.uid; });
      var keep = outs.filter(function (o) { return !o.dealOf && (L.promo ? !!o.promo : true); })[0];
      var derived = [];
      if (L.promo) outs.forEach(function (o) { if (!o.dealOf && !o.promo) derived.push({ full: true, o: o }); });
      outs.forEach(function (o) { if (o.dealOf) derived.push({ full: false, o: o }); });
      if (!derived.length) return;
      var base = Object.assign({}, L);
      delete base.dealOf; delete base.dealFull; delete base.offered;
      var shape = function (target, d) {
        if (d.full) { target.price = money(d.o.unitPrice); delete target.promo; }
        else { target.price = money(d.o.unitPrice); target.promo = d.o.promo; }
        target.qty = d.o.qty;
      };
      var at = arr.indexOf(L);
      if (keep) L.qty = keep.qty;
      /* Every unit went to an offer: the dish's own line carries the first
         part, and remembers what it was so the fold gives it back whole. */
      else { var first = derived.shift(); shape(L, first); L.dealFull = { price: base.price, promo: base.promo }; L.dealOf = L.uid; }
      derived.forEach(function (d, k) {
        var n = Object.assign({}, base);
        n.uid = L.uid + '~' + (d.full ? 'p' : d.o.promo.id) + (k ? k : '');
        n.dealOf = L.uid;
        if (!d.full) n.promo = undefined;
        shape(n, d);
        if (n.promo === undefined) delete n.promo;
        arr.splice(++at, 0, n);
      });
    });
  }
  function settle(cart, tables, opts) {
    if (!menu || !P()) return;
    var local = !!(opts && opts.local);
    try { settleLines(cart, local); } catch (e) { if (root.console) console.warn('caisse-deals', e); }
    if (tables && typeof tables === 'object') Object.keys(tables).forEach(function (id) {
      try { settleLines(tables[id], local); } catch (e) { if (root.console) console.warn('caisse-deals', e); }
    });
  }

  /* ── a cancellation ──
     « 2 pour 1 », then the paid one leaves: the bill kept the free one, alone, at 0.
     The right number of gifts is the engine's: `get` for each full group of buy + get.
     Only sent lines: settle() prices the others again on the same change. */
  var gift = function (l, d) { return !!(l.promo && l.promo.deal && (!d || String(l.promo.id) === String(d.id))); };
  var units = function (list) { return list.reduce(function (n, l) { return n + (Number(l.qty) || 0); }, 0); };
  var due = function (n, d) { return Math.floor(n / (d.buy + d.get)) * d.get; };
  function under(lines, d) {
    return lines.filter(function (l) {
      return counted(l, false) && !l.voidPending && (gift(l, d)
        || (!gift(l) && P().dealCovers(d, { itemId: String(l.id), catId: String(byId[String(l.id)].catId || '') })));
    });
  }
  function unitToCancel(lines, line) {
    var key = function (l) { return [l.id, l.optSig || '', l.options || '', String(l.note || '').trim()].join('|'); };
    var twins = lines.filter(function (l) { return counted(l, false) && !l.voidPending && key(l) === key(line); });
    var free = twins.filter(function (l) { return gift(l); })[0], full = twins.filter(function (l) { return !gift(l); })[0];
    var d = free && full && deals.filter(function (x) { return gift(free, x); })[0];
    if (!d) return line;
    var busy = twins.filter(function (l) { return l.voidBusy; })[0];   /* a double tap must not take both */
    if (busy) return busy;
    var on = under(lines, d), tooMany = units(on.filter(function (l) { return gift(l, d); })) > due(units(on) - 1, d);
    return tooMany === gift(line) ? line : tooMany ? free : full;
  }
  /* A new list: the till hands out its bill read-only (catalogue.js › createCurrentOrder). */
  function chargeAlone(lines) {
    var out = lines.slice();
    deals.forEach(function (d) {
      var on = under(out, d), given = on.filter(function (l) { return gift(l, d); }), over = units(given) - due(units(on), d);
      given.sort(function (a, b) { return (+b.promo.before || 0) - (+a.promo.before || 0); }).forEach(function (l) {
        if (over < 1 || +l.qty > over) return;
        over -= +l.qty;
        /* the server still says 0: giftAwareLine (caisse/discounts.js) keeps ours */
        var paid = Object.assign({}, l, { price: money(l.promo.before), repriced: [l.repriced ? l.repriced[0] : money(l.price), money(l.promo.before)] });
        delete paid.promo; delete paid.dealFull; delete paid.dealOf;
        out[out.indexOf(l)] = paid;
      });
    });
    return out;
  }
  /* An offer never stands in the way of a cancellation. */
  function instead(lines, line) {
    if (!line || !Array.isArray(lines) || !P() || !P().dealCovers || !counted(line, false)) return line;
    try { return unitToCancel(lines, line); } catch (e) { if (root.console) console.warn('caisse-deals', e); return line; }
  }
  function cancelled(lines) {
    if (!Array.isArray(lines) || !P() || !P().dealCovers) return lines;
    try { return chargeAlone(lines); } catch (e) { if (root.console) console.warn('caisse-deals', e); return lines; }
  }

  /* « − » before the kitchen has it, on a dish the server already priced (an order from a
     customer's phone): the same two rules around the till's own step. */
  function less(lines, line, step) { return cancelled(step(lines, instead(lines, line))); }

  /* ── what the till draws ── */
  function card(id) {
    var it = menu && byId[String(id)];
    if (!it || !P()) return null;
    if (it.combo && !P().comboLive(it, Date.now())) return null;
    var v = P().cardDeal(it, { promos: P().forCodes(menu.promos || []), deals: deals, menu: menu, now: Date.now() });
    if (!v) return null;
    /* An offer and a reduction on one dish: the pastille names the offer, the struck price shows the reduction. */
    return { badge: v.dealBadge || v.badge, price: v.price, was: v.before > v.price ? v.before : 0 };
  }
  function line(l) {
    var p = l && l.promo;
    if (!p || !Number.isFinite(+p.before) || !(+p.before > +l.price)) return null;
    var qty = Number(l.qty) || 0;
    return { was: money(p.before * qty), tag: +l.price > 0 ? '' : word('free'), badge: String(p.badge || '') };
  }
  /* The waiter app's tile price: its pastille, the price before struck, the price. */
  function tileHTML(id) {
    var c = card(id);
    if (!c) return '';
    var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (x) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]; }); };
    var mad = function (v) { return String(money(v)).replace('.', ',') + ' MAD'; };
    return '<b class="kd-badge" style="display:inline-block;padding:1px 7px;margin-inline-end:4px;border-radius:999px;background:var(--atlas,#0B6E4F);color:#fff;font-size:11px;font-weight:600">' + esc(c.badge) + '</b>' +
      (c.was ? '<s style="opacity:.6;font-weight:400;margin-inline-end:4px">' + esc(mad(c.was)) + '</s>' : '') + esc(mad(c.price));
  }
  /* A running offer covers this dish: the waiter app then keeps a new round on a line of its own. */
  function covers(id) {
    var it = menu && byId[String(id)];
    if (!it || !P()) return false;
    var line = { itemId: String(id), catId: String(it.catId || '') }, now = Date.now();
    return deals.some(function (d) { return P().dealStatus(d, now) === 'active' && P().dealCovers(d, line); });
  }
  function saved(lines) { try { return P() ? P().savings((lines || []).map(function (l) { return { qty: l.qty, unitPrice: l.price, promo: l.promo }; })) : 0; } catch (_) { return 0; } }
  /* The 2027 bill: the promotions named above the total. */
  function bill(b, lines) {
    var s = saved(lines);
    if (b && s > 0) b.promos = { label: word('promos'), amount: -s };
    return b;
  }

  /* ── the receipt ── */
  function receipt(sale) {
    if (!sale || !Array.isArray(sale.lines) || sale.kind === 'refund' || sale.promo) return sale;
    /* La remise accordée se lit sur le papier. Avant, les lignes faisaient 160 et le total 144, sans un mot. On n'imprime
       que ce qui manque entre les lignes et le total : un plat offert est déjà écrit à 0, il ne compte pas deux fois. */
    if (sale.discount) {
      var cents = sale.lines.reduce(function (s, l) { return s + Math.round((Number(l && l.total) || 0) * 100); }, 0);
      sale.discount = Math.max(0, Math.min(Math.round(sale.discount * 100), cents - Math.round(sale.total * 100))) / 100;
    }
    var off = 0, pl = paperLang();
    sale.lines = sale.lines.map(function (l) {
      var full = l && l.promo && Number(l.promo.full);
      var total = l ? Number(l.total) || 0 : 0;
      if (!(full > total)) return l;
      off += Math.round(full * 100) - Math.round(total * 100);
      return Object.assign({}, l, { total: full, name: total > 0 ? l.name : l.name + ' · ' + word('free', pl) });
    });
    if (off > 0) {
      sale.promo = { amount: off / 100, label: word('promos', pl) };
      sale.subtotal = sale.lines.reduce(function (s, l) { return s + Math.round((Number(l && l.total) || 0) * 100); }, 0) / 100;
    }
    return sale;
  }

  root.KiwiCaisseDeals = { use: use, settle: settle, instead: instead, cancelled: cancelled, less: less, card: card, covers: covers, tileHTML: tileHTML, line: line, saved: saved, bill: bill, receipt: receipt };
  /* The till catalogue and the waiter app reach it through the promotions they
     already read (KiwiMenuPromos.deals), not through a global of their own.
     menu-promos.js is a deferred script: attach now if it ran, else once the
     deferred scripts have run (DOMContentLoaded comes after them). */
  function attach() { if (root.KiwiMenuPromos) root.KiwiMenuPromos.deals = root.KiwiCaisseDeals; }
  attach();
  if (!root.KiwiMenuPromos) {
    try { root.document.addEventListener('DOMContentLoaded', attach); } catch (_) {}
    try { root.addEventListener('load', attach); } catch (_) {}
  }
})(typeof window !== 'undefined' ? window : globalThis);
