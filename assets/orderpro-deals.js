/* Kiwi · OrderPro guest promotions: what the guest sees before ordering.
 *
 * Loaded by assets/orderpro-menu.js (configure) only when the published menu
 * carries a promotion, a « X achetés, Y offerts » offer or a combo, after
 * assets/promo-rules.js and assets/menu-promos.js. The guest page's own files
 * stay as they are (tools/orderpro-split-test.mjs holds them byte for byte):
 * this file decorates what they render.
 *   · a dish card: the badge on the photo, the old price struck;
 *   · a « Promotions » strip above the feed while something is running;
 *   · the cart: struck row prices, the free unit named under its dish, a nudge
 *     when one more unit completes an offer, « Vous économisez » and the total.
 * The server prices the order (functions/api/order/_guest-pricing.js, same
 * rule); what is drawn here is the preview the guest reads before sending.
 * Spec: docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md */
(function (root) {
  'use strict';
  var doc = root.document;
  var P = function () { return root.KiwiMenuPromos; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var lang = function () { var l = String(doc.documentElement.getAttribute('lang') || 'fr').slice(0, 2); return l === 'en' || l === 'ar' ? l : 'fr'; };

  var T = {
    fr: { strip: 'Promotions', saves: 'Vous économisez {p}', free: 'Offert', off: '−{o} %', nudgeFree: 'Ajoutez un {n}e {d}, il est offert', nudgeOff: 'Ajoutez un {n}e {d}, il est à −{o} %', add: 'Ajouter', until: 'jusqu’à {h}' },
    en: { strip: 'Deals', saves: 'You save {p}', free: 'Free', off: '−{o}%', nudgeFree: 'Add one more {d}, it’s free', nudgeOff: 'Add one more {d}, it’s −{o}%', add: 'Add', until: 'until {h}' },
    ar: { strip: 'العروض', saves: 'ربحتي {p}', free: 'مجاناً', off: '−{o}٪', nudgeFree: 'زيد {d} آخر، وهو مجاناً', nudgeOff: 'زيد {d} آخر، بتخفيض {o}٪', add: 'زيد', until: 'حتى {h}' },
  };
  var tr = function (k, p) {
    var s = (T[lang()] || T.fr)[k];
    Object.keys(p || {}).forEach(function (x) { s = s.split('{' + x + '}').join(p[x]); });
    return s;
  };

  var menu = null, byId = {};
  /* The page's own money format (orderpro-page.js › fmtAmount): whole
     dirhams plain, centimes after a comma (a point in English). */
  function currency() {
    var g = doc.getElementById('cart-grand');
    var m = g && /\s(\S+)\s*$/.exec(g.textContent || '');
    return m ? m[1] : 'MAD';
  }
  function money(v) {
    var c = Math.round((Number(v) || 0) * 100), a = Math.abs(c), frac = a % 100;
    return (c < 0 ? '-' : '') + Math.floor(a / 100) + (frac ? (lang() === 'en' ? '.' : ',') + String(frac).padStart(2, '0') : '') + ' ' + currency();
  }
  function parseMoney(text) {
    var m = /-?[\d\s  ]+(?:[.,]\d{1,2})?/.exec(String(text || ''));
    return m ? Number(m[0].replace(/[\s  ]/g, '').replace(',', '.')) || 0 : 0;
  }
  var ctx = function () { return { promos: menu.promos || [], deals: menu.deals || [], menu: menu, now: Date.now(), locale: lang() }; };
  var displayName = function (it) {
    var I = root.KiwiMenuI18n;
    try { return I && I.t ? I.t(it.name, lang()) || it.name : it.name; } catch (_) { return it.name; }
  };
  /* What the guest sees for a dish, or null. A combo outside its hours is not shown as one. */
  function viewOf(it) {
    if (!it) return null;
    if (it.combo && !P().comboLive(it, Date.now())) return null;
    var v = P().cardDeal(it, ctx());
    if (v && it.combo && !(v.before > v.price)) v.before = 0;
    if (v && v.dealBadge) v.badge = v.dealBadge; /* offer + reduction: the pastille names the offer, the struck price the reduction */
    return v;
  }

  /* ── cards and the strip ── */
  var busy = false;
  function decorateCards() {
    var list = doc.getElementById('menu-list');
    if (!list) return;
    list.querySelectorAll('[data-card]').forEach(function (card) {
      var it = byId[card.getAttribute('data-card')];
      var v = viewOf(it);
      var sig = v ? [v.kind, v.price, v.before, v.badge].join('|') : '';
      if (card.getAttribute('data-deal') === sig) return;
      card.setAttribute('data-deal', sig);
      card.classList.toggle('has-deal', !!v);
      var media = card.querySelector('.dish-media');
      var old = media && media.querySelector('.dish-deal-badge');
      if (old) old.remove();
      var price = card.querySelector('.dish-price');
      if (!v) return;
      if (media && v.badge) media.insertAdjacentHTML('beforeend', '<span class="dish-deal-badge">' + esc(v.badge) + '</span>');
      if (price) {
        price.innerHTML = '<span class="dish-now">' + esc(money(v.price)) + '</span>' + (v.before > v.price ? ' <s class="dish-was">' + esc(money(v.before)) + '</s>' : '');
      }
    });
  }
  function strip() {
    var list = doc.getElementById('menu-list');
    if (!list) return;
    var host = doc.querySelector('[data-deals-strip]');
    var all = (menu.items || []).concat(menu.formulaItems || []).filter(function (it) { return it && it.avail !== false && !it.formulaOnly; });
    var rank = { combo: 0, deal: 1, promo: 2 };
    var shown = all.map(function (it) { return { it: it, v: viewOf(it) }; }).filter(function (x) { return x.v && doc.querySelector('#menu-list [data-card="' + (root.CSS && CSS.escape ? CSS.escape(x.it.id) : x.it.id) + '"]'); })
      .sort(function (a, b) { return rank[a.v.kind] - rank[b.v.kind]; }).slice(0, 8);
    var html = shown.length ? '<div class="deals-strip-head">' + esc(tr('strip')) + '</div><div class="deals-strip-row">' + shown.map(function (x) {
      var it = x.it, v = x.v;
      var media = it.photo ? '<img src="' + esc(it.photo) + '" alt="" loading="lazy">' : '<span class="deals-tile-initial">' + esc(displayName(it).charAt(0).toUpperCase()) + '</span>';
      return '<button type="button" class="deals-tile" data-deal-open="' + esc(it.id) + '"><span class="deals-tile-media">' + media + '<span class="dish-deal-badge">' + esc(v.badge) + '</span></span>' +
        '<span class="deals-tile-name">' + esc(displayName(it)) + '</span><span class="deals-tile-price"><span class="dish-now">' + esc(money(v.price)) + '</span>' + (v.before > v.price ? ' <s class="dish-was">' + esc(money(v.before)) + '</s>' : '') + '</span>' +
        (v.until ? '<span class="deals-tile-until">' + esc(tr('until', { h: v.until })) + '</span>' : '') + '</button>';
    }).join('') + '</div>' : '';
    if (!html) { if (host) host.remove(); return; }
    /* First row of the feed (it is the scroll container), across every column. */
    if (!host) {
      host = doc.createElement('section');
      host.className = 'deals-strip';
      host.setAttribute('data-deals-strip', '');
    }
    if (list.firstElementChild !== host) list.insertBefore(host, list.firstChild);
    if (host.getAttribute('data-sig') !== html) { host.setAttribute('data-sig', html); host.innerHTML = html; }
  }

  /* ── the cart ── */
  function cartRows() {
    var out = [];
    doc.querySelectorAll('#cart-items li.cart-row').forEach(function (li) {
      var inc = li.querySelector('[data-inc]');
      if (!inc) return;
      var key = decodeURIComponent(inc.getAttribute('data-inc'));
      var id = key.split('|')[0];
      var qty = Number((li.querySelector('.qty span') || {}).textContent) || 0;
      var priceEl = li.querySelector('.row-price');
      var total = priceEl ? Number(priceEl.getAttribute('data-was-total')) || parseMoney(priceEl.textContent) : 0;
      if (priceEl && !priceEl.hasAttribute('data-was-total')) priceEl.setAttribute('data-was-total', String(total));
      if (!qty || !byId[id]) return;
      out.push({ li: li, key: key, id: id, qty: qty, unit: Math.round(total / qty * 100) / 100, priceEl: priceEl });
    });
    return out;
  }
  /* Idempotent: a node is replaced only when what it says changed, so a tap
     on the nudge is never lost to a redraw under the finger. */
  function setHTML(el, html) { if (el && el.innerHTML !== html) el.innerHTML = html; }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function decorateCart() {
    var items = doc.getElementById('cart-items');
    if (!items) return;
    var rows = cartRows();
    var now = Date.now();
    var promos = P().forCodes(menu.promos || []);
    var lines = rows.map(function (r) {
      var it = byId[r.id];
      var line = { itemId: r.id, catId: it.catId || '', qty: r.qty, unitPrice: r.unit, lineId: r.key, name: displayName(it) };
      if (it.formula) line.kind = 'formula';
      var hit = promos.length ? P().resolve(promos, { itemId: r.id, catId: it.catId, kind: line.kind }, r.unit, now) : null;
      if (hit) { line.unitPrice = hit.price; line.promo = hit.promo; }
      setHTML(r.priceEl, hit ? '<s class="dish-was">' + esc(money(r.unit * r.qty)) + '</s> ' + esc(money(hit.price * r.qty)) : esc(money(r.unit * r.qty)));
      return line;
    });
    var run = P().applyDeals(lines, menu.deals || [], now, lang());
    var saved = P().savings(run.lines);
    var grand = run.lines.reduce(function (s, l) { return s + Math.round(l.unitPrice * 100) * l.qty; }, 0) / 100;
    /* What goes in the list besides the page's own rows: [after-key, html]. */
    var extra = [];
    run.lines.forEach(function (l) {
      if (!(l.promo && l.promo.deal)) return;
      var row = rows.find(function (r) { return r.key === l.dealOf; });
      if (!row) return;
      var label = l.unitPrice === 0 ? tr('free') : tr('off', { o: Math.round((1 - l.unitPrice / l.promo.before) * 100) });
      extra.push([row.key, '<li class="cart-deal-row" data-deal-of="' + esc(row.key) + '"><span class="cart-deal-label">' + esc(label + ' · ' + l.promo.badge) +
        '</span><span class="cart-deal-qty">' + esc(l.qty + ' × ' + row.li.querySelector('.label').textContent) + '</span><span class="cart-deal-price">−' + esc(money((l.promo.before - l.unitPrice) * l.qty)) + '</span></li>']);
    });
    /* One more unit completes an offer: say it once, with a one-tap add. */
    var nudge = P().forCodes(menu.deals || []).filter(function (d) { return P().dealStatus(d, now) === 'active' && d.get === 1; }).map(function (d) {
      var covered = rows.filter(function (r) { var it = byId[r.id]; return !it.formula && (d.all || d.items.indexOf(r.id) >= 0 || d.cats.indexOf(it.catId) >= 0); });
      var units = covered.reduce(function (s, r) { return s + r.qty; }, 0);
      var n = d.buy + d.get;
      if (!covered.length || units % n !== n - 1) return null;
      var row = covered.slice().sort(function (a, b) { return a.unit - b.unit; })[0];
      var name = displayName(byId[row.id]);
      var text = d.off === 100 ? tr('nudgeFree', { n: n, d: name }) : tr('nudgeOff', { n: n, d: name, o: d.off });
      return '<li class="cart-nudge"><span>' + esc(text) + '</span><button type="button" data-deal-add="' + esc(encodeURIComponent(row.key)) + '">' + esc(tr('add')) + '</button></li>';
    }).filter(Boolean)[0];
    if (nudge) extra.push(['', nudge]);
    var sig = JSON.stringify(extra);
    var present = items.querySelectorAll('.cart-deal-row, .cart-nudge');
    if (items.getAttribute('data-deal-sig') !== sig || present.length !== extra.length) {
      present.forEach(function (n) { n.remove(); });
      extra.forEach(function (x) {
        var row = x[0] && rows.find(function (r) { return r.key === x[0]; });
        if (row) row.li.insertAdjacentHTML('afterend', x[1]); else items.insertAdjacentHTML('beforeend', x[1]);
      });
      items.setAttribute('data-deal-sig', sig);
    }
    var totals = doc.querySelector('.cart-totals');
    var oldSave = doc.querySelector('[data-cart-savings]');
    if (saved > 0 && totals) {
      var html = '<span class="cart-savings-label">' + esc(tr('saves', { p: money(saved) })) + '</span>';
      if (oldSave) setHTML(oldSave, html);
      else totals.insertAdjacentHTML('beforebegin', '<div class="cart-savings" data-cart-savings>' + html + '</div>');
    } else if (oldSave) oldSave.remove();
    if (rows.length) {
      setText(doc.getElementById('cart-grand'), money(grand));
      doc.getElementById('cart-grand').setAttribute('data-total', grand);
      setText(doc.getElementById('cart-total'), money(grand));
    }
  }

  /* ── wiring: watch what the page renders, decorate, never loop ── */
  /* What this file writes is dropped from the observer's queue before it can
     call us back: a decoration never schedules another one. */
  function guard(fn) {
    if (busy) return;
    busy = true;
    try { fn(); } catch (e) { if (root.console) console.warn('orderpro-deals', e); }
    finally { if (root.__kiwiDealsObserver) root.__kiwiDealsObserver.takeRecords(); busy = false; }
  }
  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    (root.requestAnimationFrame || setTimeout)(function () { queued = false; guard(function () { decorateCards(); strip(); decorateCart(); }); });
  }
  function init(published) {
    if (!published || !P()) return;
    menu = published;
    byId = {};
    (menu.items || []).concat(menu.formulaItems || []).forEach(function (it) { if (it && it.id) byId[it.id] = it; });
    if (!doc.getElementById('orderpro-deals-css')) {
      var l = doc.createElement('link');
      l.id = 'orderpro-deals-css'; l.rel = 'stylesheet'; l.href = 'assets/orderpro-deals.css?v=1';
      (doc.head || doc.documentElement).appendChild(l);
    }
    if (!root.__kiwiDealsObserver) {
      root.__kiwiDealsObserver = new MutationObserver(function () { if (!busy) schedule(); });
      root.__kiwiDealsObserver.observe(doc.body, { childList: true, subtree: true, characterData: true });
      doc.addEventListener('click', function (e) {
        var add = e.target.closest && e.target.closest('[data-deal-add]');
        if (add) {
          var inc = doc.querySelector('#cart-items [data-inc="' + add.getAttribute('data-deal-add') + '"]');
          if (inc) inc.click();
          return;
        }
        var open = e.target.closest && e.target.closest('[data-deal-open]');
        if (open) {
          var card = doc.querySelector('#menu-list [data-card="' + open.getAttribute('data-deal-open') + '"]');
          if (card) { card.scrollIntoView({ block: 'center', behavior: 'smooth' }); card.click(); }
        }
      });
    }
    schedule();
  }
  doc.addEventListener('kiwi:menu-deals', function (e) { init(e.detail); });
})(typeof window !== 'undefined' ? window : globalThis);
