/* Kiwi · assets/caisse-phone.js · the till held in one hand (Design 2027).
 *
 * Two behaviours a phone needs and a tablet does not (phone audit,
 * 2026-11-30, restaurant and boutique on a 390 x 844 iPhone):
 *
 *  1. The paid moment. After « Valider » the sale vanished under four toasts
 *     (restaurant) or without a word (boutique): nothing said it was done.
 *     The native app already draws a check, the amount and « Encaissé » on
 *     kiwi:sale-paid (app/src/native-feel.js §5); the browser on a phone now
 *     draws the same one. In the app this stays silent, the app draws it.
 *
 *  2. The bill sheet folds back. On a phone the bill is a sheet over the
 *     menu. Once the sale is paid, or the order it showed has closed (sent
 *     to the kitchen from a table, another mode chosen), it stayed open and
 *     empty over the floor plan, with nothing to close it but its own bar.
 *
 * Reads only: the phone line (the tab capsule's, assets/kit/till-frame.js),
 * body.ticket-open, body[data-mode], #rp-active[hidden], kiwi:sale-paid. It
 * records nothing, prints nothing and calls no server. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.document) return;
  var doc = window.document;
  var Q = '(max-width: 767.98px), (orientation: landscape) and (max-width: 1024px) and (max-height: 600px) and (max-device-width: 500px), (orientation: landscape) and (max-width: 1024px) and (max-height: 600px) and (max-device-height: 500px)';
  var mq = null;
  try { mq = window.matchMedia ? window.matchMedia(Q) : null; } catch (_) { mq = null; }
  function phone() { return !!(mq && mq.matches); }
  function inApp() {
    try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (_) { return false; }
  }

  /* 1 · The paid moment (same box and classes as the app's). */
  var paidTimer = null;
  function paidLabel() {
    var lang = String(doc.documentElement.lang || 'fr');
    return lang.indexOf('ar') === 0 ? 'تم الدفع' : lang.indexOf('en') === 0 ? 'Paid' : 'Encaissé';
  }
  function paidMoment(total) {
    var box = doc.querySelector('.kiwi-paid');
    if (!box) {
      box = doc.createElement('div');
      box.className = 'kiwi-paid';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      box.innerHTML = '<span class="kiwi-paid-check" aria-hidden="true"><i></i></span><b class="kiwi-paid-amount"></b><span class="kiwi-paid-label"></span>';
      doc.body.appendChild(box);
    }
    var amount;
    try { amount = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(total); }
    catch (_) { amount = total.toFixed(2); }
    box.querySelector('.kiwi-paid-amount').textContent = amount + ' MAD';
    box.querySelector('.kiwi-paid-label').textContent = paidLabel();
    box.classList.remove('is-in', 'is-out');
    void box.offsetWidth;
    box.classList.add('is-in');
    clearTimeout(paidTimer);
    paidTimer = setTimeout(function () { box.classList.remove('is-in'); box.classList.add('is-out'); }, 1100);
  }

  /* 2 · The bill sheet folds back. */
  function foldSheet() {
    if (phone() && doc.body && doc.body.classList.contains('ticket-open')) doc.body.classList.remove('ticket-open');
  }

  window.addEventListener('kiwi:sale-paid', function (event) {
    if (!phone()) return;
    var detail = (event && event.detail) || {};
    var total = Number(detail.total);
    if (total > 0 && doc.body && !inApp()) paidMoment(total);
    setTimeout(foldSheet, 250);
  });

  function watch() {
    if (!doc.body || typeof MutationObserver === 'undefined') return;
    var mode = doc.body.getAttribute('data-mode');
    new MutationObserver(function () {
      var now = doc.body.getAttribute('data-mode');
      if (now !== mode) { mode = now; foldSheet(); }
    }).observe(doc.body, { attributes: true, attributeFilter: ['data-mode'] });
    var active = doc.getElementById('rp-active');
    if (active) {
      new MutationObserver(function () { if (active.hidden) foldSheet(); })
        .observe(active, { attributes: true, attributeFilter: ['hidden'] });
    }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', watch); else watch();

  /* The field being typed in stays above the keyboard. Android resizes the
     page once the keyboard is up, after the focus; bring the field back
     into view then (caisse-phone.css hides the bars meanwhile). */
  doc.addEventListener('focusin', function (event) {
    var el = event.target;
    if (!phone() || !el || !el.matches || !el.matches('input, textarea') || el.closest('.rightpanel, .modal')) return;
    setTimeout(function () {
      if (doc.activeElement === el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 350);
  });

  /* 3 · The tables as cards (owner, 2026-11-30: « plan de salle might have
     to retire on the phone »). A 640-wide room in a 390-wide screen meant
     panning to find a table, with numbers and status lights too small to
     read in a rush. On a phone the room gives way to a grid of cards, every
     floor and zone in one scroll. The plan stays the source: each card reads
     its table's number, status and covers from the plan the till painted
     (.cplan-tbl / .tbl-cell, caisse-app.js TBL_SEL), and a tap clicks that
     very table, so opening a table, the server sections and every guard run
     exactly as on the plan. Tablets keep the plan. */
  var STATUS = {
    'khawya': ['free', 'Libre'], 'a-commander': ['order', 'À commander'], 'ka-yaklo': ['busy', 'En cours'],
    'bgha-ykhlass': ['bill', 'Addition'], 'khlass': ['done', 'Réglée']
  };
  var TBL = '.cplan-tbl[data-table], .tbl-cell[data-table]';
  function tr(s) { try { return window.KiwiCaisseLang ? window.KiwiCaisseLang.tr(s) : s; } catch (_) { return s; } }
  function zoneTitle(layer) {
    /* The room's own caption (« Café Atlas · salle »), a child of the room
       box beside the drawn plan, never a fixture label inside it. */
    var room = layer.closest('.plan-room, .plan-zone-terrasse');
    var cap = room && [].find.call(room.children, function (c) {
      return !c.matches('[data-zone], .cplan-room') && !c.querySelector('[data-zone], [data-table]') && /\S/.test(c.textContent || '');
    });
    var text = ((cap && cap.textContent) || '').replace(/\s+/g, ' ').trim();
    if (!text) { text = layer.getAttribute('data-zone') || ''; text = text.charAt(0).toUpperCase() + text.slice(1); }
    return text;
  }
  function tableSig(view) {
    return [].map.call(view.querySelectorAll(TBL), function (t) {
      var stEl = t.hasAttribute('data-status') ? t : t.querySelector('[data-status]');
      var st = stEl ? stEl.getAttribute('data-status') : '';
      return t.dataset.table + ':' + st + ':' + (t.getAttribute('aria-label') || '') + ':' + (t.textContent || '').replace(/\s+/g, '');
    }).join('|');
  }
  var lastSig = '';
  function paintTables() {
    var view = doc.querySelector('.view-salle');
    if (!view) return;
    var box = view.querySelector(':scope > .kq-tables');
    if (!box) {
      box = doc.createElement('div');
      box.className = 'kq-tables';
      view.insertBefore(box, view.firstChild);
      box.addEventListener('click', function (e) {
        var card = e.target.closest && e.target.closest('.kq-table');
        if (!card) return;
        var id = card.getAttribute('data-for');
        var real = [].find.call(view.querySelectorAll(TBL), function (t) { return t.dataset.table === id; });
        if (real) real.click();
      });
    }
    var sig = tableSig(view);
    if (sig === lastSig && box.childNodes.length) return;
    lastSig = sig;
    var groups = [], seen = {};
    [].forEach.call(view.querySelectorAll('.plan-canvas'), function (canvas) {
      var layers = canvas.querySelectorAll('[data-zone]');
      var parts = layers.length ? [].slice.call(layers) : [canvas];
      parts.forEach(function (layer) {
        var cells = [].filter.call(layer.querySelectorAll(TBL), function (t) { return !seen[t.dataset.table]; });
        if (!cells.length) return;
        cells.forEach(function (t) { seen[t.dataset.table] = 1; });
        groups.push({ title: layer === canvas ? '' : zoneTitle(layer), cells: cells });
      });
    });
    box.textContent = '';
    groups.forEach(function (g) {
      if (g.title) {
        var h = doc.createElement('h3');
        h.className = 'kq-tables-h';
        h.textContent = g.title;
        box.appendChild(h);
      }
      var grid = doc.createElement('div');
      grid.className = 'kq-tables-grid';
      g.cells.forEach(function (t) {
        var stEl = t.hasAttribute('data-status') ? t : t.querySelector('[data-status]');
        var st = STATUS[(stEl && stEl.getAttribute('data-status')) || 'khawya'] || STATUS.khawya;
        var aria = t.getAttribute('aria-label') || '';
        var covers = (aria.match(/(\d+)\s*\S*$/) || (t.textContent || '').match(/(\d+)\s*p\b/) || [])[1] || '';
        var server = t.querySelector('.tbl-server, [class*="server"]');
        var card = doc.createElement('button');
        card.type = 'button';
        card.className = 'kq-table is-' + st[0];
        card.setAttribute('data-for', t.dataset.table);
        card.setAttribute('aria-label', aria || (tr('Table') + ' ' + t.dataset.table));
        var num = doc.createElement('span'); num.className = 'kq-table-num'; num.textContent = t.dataset.table;
        var stx = doc.createElement('span'); stx.className = 'kq-table-st'; stx.textContent = tr(st[1]);
        var meta = doc.createElement('span'); meta.className = 'kq-table-meta';
        meta.textContent = (covers ? covers + 'p' : '') + (server && server.textContent.trim() ? ' · ' + server.textContent.trim() : '');
        card.append(num, stx, meta);
        if (t.querySelector('.urgent-dot, .cplan-order')) card.classList.add('has-call');
        grid.appendChild(card);
      });
      box.appendChild(grid);
    });
  }
  var paintQueued = false;
  function queuePaint() {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(function () { paintQueued = false; if (phone()) paintTables(); });
  }
  function watchTables() {
    var view = doc.querySelector('.view-salle');
    if (!view || typeof MutationObserver === 'undefined') return;
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var n = muts[i].target;
        if (!(n.closest && n.closest('.kq-tables'))) { queuePaint(); return; }
      }
    }).observe(view, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-status', 'aria-label', 'class'] });
    if (mq && mq.addEventListener) mq.addEventListener('change', queuePaint);
    queuePaint();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', watchTables); else watchTables();
})();
