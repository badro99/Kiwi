/* ═════════════════════════════════════════════════════════════════
 * Kiwi · assets/kit/till-z.js · the Z report sheet that follows the close
 * (spec §18.9 "Z report"; stage 4). Loaded only when the till's flag is on;
 * with it off the till keeps its post-close sheet (#zsheet-modal).
 *
 *   KiwiTillZ.open({report, n, delivery, onPrint, onDone, mount})
 *     report   the shipped day report the close just saved (buildDayReport)
 *     n        the Z number
 *     delivery the boutique's second ticket: {sold, due, got} (deliveries sent
 *              today, what they still owe, what couriers brought back)
 *     onPrint  the shipped print (doPrintDayReport); resolves {ok}. Its
 *              argument is true once a copy came out: the next is a DUPLICATA
 *     onDone   the shipped end of the close (finishClose)
 *     blind    only the counted amount, no print (God mode › blindCount)
 *     mount    fills the block under the figures (sales by seller)
 *
 * It draws only what the shipped report knows: sales by method (summing to
 * the total), refunds, cancelled sales, discounts, tips apart from sales, a
 * boutique's returned pieces, credit notes, deposits and deliveries, the
 * cash summary and who closed. A section with nothing in it is not drawn.
 * Voided items and VAT by rate are not in the shipped report and are not
 * drawn (stage 4's open items). The sheet cannot be dismissed: Done ends the
 * close, as the shipped sheet's Continue does.
 * ═════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var K = root.KiwiKit;
  if (!K || !root.customElements || !root.customElements.get('k-sheet')) return;
  var doc = root.document;
  var t = function (k, a) { return String(K.t(k, a)).replace(/[⁦-⁩]/g, ''); };
  var esc = K.esc;
  var F = function () { return root.KiwiFormat || null; };
  var money = function (n) { return K.money(Number(n) || 0, 2); };
  var num = function (n) { var f = F(); return f ? f.num(n) : String(n); };
  var cents = function (n) { return Math.round((Number(n) || 0) * 100); };

  var METHOD = { cash: 'pay.cash', card: 'z.method.card', transfer: 'z.method.transfer', cheque: 'z.method.cheque', credit: 'z.method.account', delivery: 'z.method.account' };
  /* Une plateforme de livraison (assets/delivery.js) a encaissé pour le
     restaurant : elle a sa ligne à son nom (« Glovo : 4 000 MAD »), jamais
     fondue dans la carte ni dans « autre ». Le rapport la range sous l'id du
     canal ; une plateforme ajoutée par le patron s'écrit `pf` + son nom. */
  var PLATFORM = { glovo: 'Glovo', kooul: 'Kooul', yassir: 'Yassir' };
  var platformName = function (m) { return PLATFORM[m] || (/^pf[a-z]+$/.test(m) ? m.charAt(2).toUpperCase() + m.slice(3) : ''); };
  function methodRows(methods) {
    var acc = {}, own = [];
    Object.keys(methods || {}).forEach(function (m) {
      var name = platformName(m);
      if (name) { if (cents(methods[m])) own.push({ label: name, cents: cents(methods[m]) }); return; }
      var key = METHOD[m] || 'z.method.other';
      acc[key] = (acc[key] || 0) + cents(methods[m]);
    });
    return ['pay.cash', 'z.method.card', 'z.method.transfer', 'z.method.cheque', 'z.method.account', 'z.method.other']
      .filter(function (k) { return acc[k]; })
      .map(function (k) { return { label: t(k), cents: acc[k] }; })
      .concat(own.sort(function (a, b) { return b.cents - a.cents; }));
  }

  function row(label, value, cls) {
    return '<li class="k-z__r' + (cls ? ' ' + cls : '') + '"><span>' + esc(label) + '</span><span class="k-num" data-k-part>' + esc(value) + '</span></li>';
  }
  function section(title, rows) {
    if (!rows) return '';
    return '<section class="k-z__s"><h3 class="k-foot k-ink2 k-z__h">' + esc(title) + '</h3><ul class="k-z__l">' + rows + '</ul></section>';
  }
  function counted(n, amount) { return money(amount) + ' (' + num(n) + ')'; }

  /* What a boutique adds to its day: the pieces that came back beside the ones
     that left, credit notes both ways, deposits, and the parcels on the road. A
     shop with none of it sees none of it. */
  function shop(r, dl) {
    var line = function (k, v) { return row(t(k), v); };
    var html = '', back = Number(r.itemsReturned) || 0, av = r.avoirs || {}, ac = r.acomptes || {};
    if (dl && (dl.sold || cents(dl.due) || cents(dl.got))) {
      html += section(t('z.deliveries'), line('z.deliveries_sold', num(dl.sold || 0)) +
        (cents(dl.due) ? line('z.deliveries_due', money(dl.due)) : '') + (cents(dl.got) ? line('z.deliveries_in', money(dl.got)) : ''));
    }
    if (back) html += section(t('z.items'), line('z.items_sold', num(Number(r.items) || 0)) + line('z.items_back', num(back)));
    if (cents(av.issued) || cents(av.used)) {
      html += section(t('z.credit_notes'), (cents(av.issued) ? line('z.credit_issued', counted(av.issuedCount || 0, av.issued)) : '') +
        (cents(av.used) ? line('z.credit_used', counted(av.usedCount || 0, av.used)) : ''));
    }
    if (cents(ac.received) || cents(ac.outstanding)) {
      html += section(t('z.deposits'), (cents(ac.received) ? line('z.deposits_in', money(ac.received)) : '') + (cents(ac.outstanding) ? line('z.deposits_due', money(ac.outstanding)) : ''));
    }
    return html;
  }

  function body(r, dl) {
    var html = '';
    var cut = Number(r.cutoff);
    if (!(cut >= 0 && cut <= 12)) cut = 5;
    var pad = function (h) { return ('0' + h).slice(-2); };
    var f = F();
    var date = f && r.day ? f.date(r.day) : String(r.day || '');
    html += '<p class="k-foot k-ink2 k-z__day">' + esc(t('z.day', { date: date, start: f ? f.time(pad(cut) + ':00') : pad(cut) + ':00', end: f ? f.time(pad((cut + 23) % 24) + ':59') : pad((cut + 23) % 24) + ':59' })) + '</p>';

    /* Un restaurant qui livre (assets/delivery.js) : d'où viennent les ventes,
       puis comment elles sont payées, toutes espèces ensemble. */
    var DZ = r.deliveries ? (function (d) { try { document.dispatchEvent(new CustomEvent('kiwi-delivery-z', { detail: d })); } catch (_) {} return d.out || null; })({ op: 'view', report: r, lang: String(document.documentElement.lang || '').slice(0, 2) }) : null;
    var ms = DZ ? [] : methodRows(r.methods), sg = function (n) { return (n < 0 ? '− ' : '') + money(Math.abs(n)); };
    if (ms.length) {
      var total = ms.reduce(function (s, m) { return s + m.cents; }, 0);
      html += section(t('z.by_method'), ms.map(function (m) { return row(m.label, money(m.cents / 100)); }).join('') +
        '<li class="k-z__r k-z__t"><span>' + esc(t('bill.total')) + '</span><span class="k-num">' + esc(money(total / 100)) + '</span></li>');
    }
    if (DZ) {
      html += DZ.sections.map(function (s) {
        return section(s.title, s.lines.concat([{ l: s.total.l, v: s.total.v, t: true }], s.after).map(function (x) { return row(x.l, x.v == null ? '' : sg(x.v), x.t ? 'k-z__t' : x.sub ? 'k-z__sub k-foot k-ink2' : ''); }).join(''));
      }).join('');
    }
    html += shop(r, dl);
    var ref = r.refunds || {};
    if (ref.count) html += section(t('z.refunds'), row(t('z.refunds_taken_off'), counted(ref.count, ref.amount)));
    if (r.cancels) html += section(t('z.cancelled'), row(t('bill.total'), num(r.cancels)));
    var dis = r.discounts || {};
    if (dis.count || dis.amount) html += section(t('z.discounts'), row(t('bill.total'), counted(dis.count || 0, dis.amount)));
    var c = r.cash || {};
    var tips = cents(r.tips), cashTips = cents(c.tips);
    if (tips) {
      html += section(t('z.tips'), (tips - cashTips ? row(t('z.method.card'), money((tips - cashTips) / 100)) : '') +
        (cashTips ? row(t('pay.cash'), money(cashTips / 100)) : '') +
        '<li class="k-z__r k-z__t"><span>' + esc(t('bill.total')) + '</span><span class="k-num">' + esc(money(tips / 100)) + '</span></li>');
    }
    if (c.expected != null) {
      var sign = function (n, s) { return s + money(Math.abs(Number(n) || 0)); };
      /* The day's cash is the shop's, the drawer's is this service's: what another till, or an earlier service, took is said here. */
      var away = cents((r.methods || {}).cash) - cents(c.sales);
      var lines = row(t('count.opening_float'), money(c.opening)) +
        row(t('count.cash_sales'), sign(c.sales, '+ ')) +
        (c.refunds > 0 ? '<li class="k-z__r k-z__sub k-foot k-ink2"><span>' + esc(t('count.cash_refunds_sub', { amount: money(c.refunds) })) + '</span></li>' : '') +
        (away > 0 ? '<li class="k-z__r k-z__sub k-foot k-ink2"><span>' + esc(t('count.elsewhere_sub', { amount: money(away / 100) })) + '</span></li>' : '') +
        (DZ ? DZ.drawer(c.sales) : []).map(function (x) { return row(x.l, money(x.v), 'k-z__sub k-foot k-ink2'); }).join('') +
        (cashTips ? row(t('count.cash_tips'), sign(c.tips, '+ ')) : '') +
        (c.movesIn ? row(t('count.cash_in'), sign(c.movesIn, '+ ')) : '') +
        (c.movesOut ? row(t('count.cash_out'), sign(c.movesOut, '− ')) : '') +
        '<li class="k-z__r k-z__t"><span>' + esc(t('count.expected')) + '</span><span class="k-num">' + esc(money(c.expected)) + '</span></li>';
      if (c.counted != null) {
        lines += '<li class="k-z__r"><span>' + esc(t('count.counted')) + '</span><span class="k-num">' + esc(money(c.counted)) + '</span></li>';
        var d = Number(c.ecart) || 0;
        lines += '<li class="k-z__r k-z__t"><span>' + esc(t('count.difference')) + '</span><span class="k-num">' + esc(f && f.signedMoney ? f.signedMoney(d, 2) : money(d)) + '</span></li>';
      } else if (r.closedAt) lines += '<li class="k-z__r"><span>' + esc(t('count.counted')) + '</span><span class="k-ink2">' + esc(t('z.not_counted')) + '</span></li>';   /* fermée sans compter : le dire, comme le papier */
      html += section(t('z.cash'), lines);
    }
    if (r.closedBy && r.closedAt) html += '<p class="k-foot k-ink2 k-z__by">' + esc(t('z.closed_by', { name: r.closedBy + '\u200e', time: f ? f.time(r.closedAt) : '' })) + '</p>';
    return html;
  }

  var current = null;
  /* A blind count (God mode › blindCount): the person at the till reads back
     what they counted and nothing else. The report itself is the owner's. */
  function blindBody(r) {
    var f = F(), c = r.cash || {}, card = r.cardReconciliation || {};
    return section(t('z.cash'), row(t('count.counted'), money(c.counted)) + (card.terminal != null ? row(t('count.card_title'), money(card.terminal)) : '')) +
      '<p class="k-body k-ink2 k-z__day">' + esc(t('z.blind_note')) + '</p>' +
      (r.closedBy && r.closedAt ? '<p class="k-foot k-ink2 k-z__by">' + esc(t('z.closed_by', { name: r.closedBy + '\u200e', time: f ? f.time(r.closedAt) : '' })) + '</p>' : '');
  }

  function open(o) {
    o = o || {};
    var r = o.report;
    if (!r) return false;
    if (current) current.remove();
    var sheet = doc.createElement('k-sheet');
    sheet.setAttribute('size', 'count');
    sheet.setAttribute('no-close', '');
    var nStr = String(o.n == null ? '' : o.n);
    if (/^\d+$/.test(nStr)) nStr = ('0000' + nStr).slice(-Math.max(4, nStr.length));
    sheet.setAttribute('heading', o.blind ? t('z.blind_title') : t('z.title', { n: nStr }));
    sheet.innerHTML = '<div class="k-z">' + (o.blind ? blindBody(r) : body(r, o.delivery)) + '</div>' + (typeof o.mount === 'function' ? '<div data-z-more></div>' : '') +
      '<div slot="footer" class="k-z__ft">' +
      (o.blind ? '' : '<k-button variant="secondary" size="L" label="' + esc(t('z.print')) + '" data-z="print"></k-button>') +
      '<k-button variant="primary" size="L" label="' + esc(t('action.done')) + '" data-z="done"></k-button></div>';
    doc.body.appendChild(sheet);
    current = sheet;
    if (typeof o.mount === 'function') o.mount(sheet.querySelector('[data-z-more]'));
    var printed = false;
    sheet.addEventListener('kiwi:action', function (e) {
      var d = e.detail || {};
      if (d.action !== 'k.button.press') return;
      var el = e.target && e.target.closest ? e.target.closest('[data-z]') : null;
      if (!el) return;
      var w = el.getAttribute('data-z');
      if (w === 'print') {
        if (typeof o.onPrint !== 'function') return;
        el.setAttribute('loading', '');
        Promise.resolve(o.onPrint(printed)).then(function (res) { if (res && res.ok) printed = true; el.removeAttribute('loading'); }, function () { el.removeAttribute('loading'); });
      } else if (w === 'done') {
        if (typeof o.onDone === 'function') o.onDone();
      }
    });
    sheet.setAttribute('open', '');
    return true;
  }

  root.KiwiTillZ = { open: open, close: function () { if (current) { current.removeAttribute('open'); current = null; } } };
})(typeof window !== 'undefined' ? window : globalThis);
