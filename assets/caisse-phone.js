/* Kiwi · assets/caisse-phone.js · the till held in one hand (Design 2027).
 *
 * What a phone needs and a tablet does not (phone audit, 2026-11-30,
 * restaurant and boutique on a 390 x 844 iPhone): the paid moment (1), the
 * bill folding back (2), the tables as cards (3), the browser's native feel
 * (4: press response, sheets pulled down, the bill bar flicked, no sticky
 * hover) and the typed field kept above the keyboard. The first two:
 *
 *  1. The paid moment. After « Valider » the sale vanished under four toasts
 *     (restaurant) or without a word (boutique): nothing said it was done.
 *     The native app already draws a check, the amount and « Encaissé » on
 *     kiwi:sale-paid (app/src/native-feel.js §5); the browser on a phone now
 *     draws the same one. In the app this stays silent, the app draws it.
 *     The change to hand back is drawn here for every screen size and for the
 *     app too, and stays until the next touch (changeMoment, below).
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
  function paidBox() {
    var box = doc.querySelector('.kiwi-paid');
    if (!box) {
      box = doc.createElement('div');
      box.className = 'kiwi-paid';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      box.innerHTML = '<span class="kiwi-paid-check" aria-hidden="true"><i></i></span><b class="kiwi-paid-amount"></b><span class="kiwi-paid-label"></span>';
      doc.body.appendChild(box);
    }
    return box;
  }
  function mad(n) {
    var F = window.KiwiFormat;
    try { return F && F.money ? F.money(n, 2) : new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' MAD'; }
    catch (_) { return n.toFixed(2) + ' MAD'; }
  }
  function enter(box) {
    box.classList.remove('is-in', 'is-out');
    void box.offsetWidth;
    box.classList.add('is-in');
  }
  function leave() {
    clearTimeout(paidTimer);
    held = 0;
    var box = doc.querySelector('.kiwi-paid.is-in');
    if (box) { box.classList.remove('is-in'); box.classList.add('is-out'); }
  }
  function paidMoment(total) {
    var box = paidBox();
    box.querySelector('.kiwi-paid-amount').textContent = mad(total);
    box.querySelector('.kiwi-paid-label').textContent = paidLabel();
    var oldChange = box.querySelector('.kiwi-paid-change'); if (oldChange) oldChange.remove();
    enter(box);
    clearTimeout(paidTimer);
    paidTimer = setTimeout(leave, 1100);
  }

  /* 1 bis · The change to hand back. It was a toast that left after 3.5 s on
     a tablet, and nothing at all in the boutique: gone while the cashier was
     still counting the coins (24 Dec 2026). It is the big number now, on
     every screen size and in the app, and it stays until the next touch or
     key (a scan is a key). It never takes that tap: the next order starts
     under it. */
  var held = 0, sold = { total: 0, at: 0 };
  function changeWord() {
    var lang = String(doc.documentElement.lang || 'fr');
    return lang.indexOf('ar') === 0 ? 'الباقي للزبون' : lang.indexOf('en') === 0 ? 'Change due' : 'Monnaie à rendre';
  }
  function changeMoment(change, total) {
    var box = paidBox(), line = box.querySelector('.kiwi-paid-change');
    if (!line) { line = doc.createElement('span'); line.className = 'kiwi-paid-change'; box.appendChild(line); }
    line.innerHTML = '<span></span> <b dir="ltr"></b>';
    line.firstChild.textContent = changeWord();
    line.lastChild.textContent = mad(change);
    box.querySelector('.kiwi-paid-amount').textContent = total > 0 ? mad(total) : '';
    box.querySelector('.kiwi-paid-label').textContent = paidLabel();
    box.classList.add('has-change');
    if (!box.classList.contains('is-in')) enter(box);
    clearTimeout(paidTimer);
    held = Date.now();
    paidTimer = setTimeout(leave, 90000);
  }
  /* The tap that validated the payment, or its double, does not close it. */
  function nextGesture() { if (held && Date.now() - held > 700) leave(); }
  doc.addEventListener('pointerdown', nextGesture, true);
  doc.addEventListener('keydown', nextGesture, true);
  window.addEventListener('kiwi:sale-change', function (event) {
    var change = Number(event && event.detail && event.detail.change);
    if (change > 0 && doc.body) changeMoment(change, Date.now() - sold.at < 15000 ? sold.total : 0);
  });
  /* Maison and grocery say the total and the change together. */
  window.addEventListener('kiwi:client-paid', function (event) {
    var d = (event && event.detail) || {};
    if (Number(d.change) > 0.004 && doc.body) changeMoment(Number(d.change), Number(d.total) || 0);
  });

  /* 2 · The bill sheet folds back. */
  function foldSheet() {
    if (phone() && doc.body && doc.body.classList.contains('ticket-open')) doc.body.classList.remove('ticket-open');
  }

  window.addEventListener('kiwi:sale-paid', function (event) {
    var detail = (event && event.detail) || {};
    var total = Number(detail.total);
    sold = { total: total > 0 ? total : 0, at: Date.now() };
    if (held && !inApp()) leave();
    held = 0;
    var last = doc.querySelector('.kiwi-paid.has-change'); if (last) last.classList.remove('has-change');
    if (!phone()) return;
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

  /* The cash keypad comes into view. Choosing a method opens its part
     (change chips and keys for Espèces) under the methods; with Safari's
     bars on, 7 8 9 and 0 waited under Valider (audit 2026-12-01). The
     payment scrolls to its foot once the part is drawn. */
  doc.addEventListener('click', function (event) {
    if (!phone() || !event.composedPath) return;
    var path = event.composedPath(), pay = null, method = false;
    for (var i = 0; i < path.length && !pay; i++) {
      var n = path[i];
      if (n && n.classList && n.classList.contains('mt')) method = true;
      if (n && n.tagName === 'K-PAY') pay = n;
    }
    if (!pay || !method) return;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (pay.scrollHeight <= pay.clientHeight + 4) return;
        /* …but never past « Reçu » : sideways (390 high) the foot pushed the
           amount, the methods and the change chips off the top (audit 5). */
        var disp = pay.shadowRoot && pay.shadowRoot.querySelector('.cash .disp');
        var top = pay.scrollHeight;
        /* The header sticks (k-pay .hd), so « Reçu » stops under it. */
        var hd = pay.shadowRoot && pay.shadowRoot.querySelector('.hd');
        var cap = hd && getComputedStyle(hd).position === 'sticky' ? hd.offsetHeight : 0;
        if (disp) top = Math.min(top, pay.scrollTop + disp.getBoundingClientRect().top - pay.getBoundingClientRect().top - 8 - cap);
        if (top > pay.scrollTop) pay.scrollTo({ top: top, behavior: 'smooth' });
      });
    });
  }, true);

  /* 4 · Native feel in the browser (owner 2026-11-30: « make sure it feels
     phone native »). The app layer (app/src/native-feel.js) only runs in
     the iOS/Android app; a phone's browser got neither of these:
       · touch-down response: a control answers the instant a finger lands
         (scale .97, .985 on large ones) and springs back, through the Web
         Animations API on `scale`, so no element's own transform is touched;
       · a dialog pulled down by its top closes, as a native sheet does. It
         goes through a tap on the backdrop, the till's own dismiss path, so
         a dialog that refuses that (data-veil-owner) springs back instead. */
  if (!inApp()) {
    var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var EASE = 'cubic-bezier(.2,.8,.2,1)';
    var PRESSABLE = 'button,[role="button"],[role="tab"],[data-action],a[href],summary,label[for]';
    /* `pressed`, never `held`: a second `var held` here was the SAME variable
       as the change card's (§1 bis), so the first mouse move after a payment
       forgot the card was up and no tap closed it any more (25 Dec 2026). */
    var pressed = null, px = 0, py = 0;
    var pressOut = function () {
      if (!pressed) return;
      var h = pressed; pressed = null;
      var from = h.s;
      try { var now = parseFloat(getComputedStyle(h.el).scale); if (now > 0) from = now; } catch (_) {}
      h.anim.cancel();
      if (from < 1) h.el.animate([{ scale: String(from) }, { scale: '1' }], { duration: reduce && reduce.matches ? 120 : 220, easing: EASE });
    };
    doc.addEventListener('pointerdown', function (event) {
      if (!phone() || event.pointerType === 'mouse') return;
      var el = event.target && event.target.closest ? event.target.closest(PRESSABLE) : null;
      if (!el || typeof el.animate !== 'function' || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
      var r = el.getBoundingClientRect(), area = r.width * r.height;
      if (!area || area > window.innerWidth * window.innerHeight * 0.4) return;
      var s = r.height > 96 || r.width > window.innerWidth * 0.7 ? 0.985 : 0.97;
      px = event.clientX; py = event.clientY;
      pressed = { el: el, s: s, anim: el.animate([{ scale: '1' }, { scale: String(s) }], { duration: 90, easing: EASE, fill: 'forwards' }) };
    }, { passive: true, capture: true });
    doc.addEventListener('pointermove', function (event) {
      if (pressed && Math.abs(event.clientX - px) + Math.abs(event.clientY - py) > 10) pressOut();
    }, { passive: true, capture: true });
    ['pointerup', 'pointercancel', 'dragstart'].forEach(function (type) { doc.addEventListener(type, pressOut, { passive: true, capture: true }); });

    var drag = null;
    doc.addEventListener('touchstart', function (event) {
      if (!phone() || event.touches.length !== 1) return;
      var t = event.target, modal = t && t.closest ? t.closest('.modal-veil.is-open .modal') : null;
      if (!modal || modal.scrollTop > 0 || t.closest('input, textarea, select, [contenteditable="true"], .k-kp, [data-k-pad]')) return;
      drag = { modal: modal, veil: modal.closest('.modal-veil'), y: event.touches[0].clientY, x: event.touches[0].clientX, t: Date.now(), dy: 0, live: false };
    }, { passive: true });
    doc.addEventListener('touchmove', function (event) {
      if (!drag) return;
      var dy = event.touches[0].clientY - drag.y, dx = event.touches[0].clientX - drag.x;
      if (!drag.live) {
        if (Math.abs(dx) > Math.abs(dy) || dy < 8 || drag.modal.scrollTop > 0) { if (dy < -8 || Math.abs(dx) > 8) drag = null; return; }
        drag.live = true;
        drag.modal.classList.add('kq-dragging');
      }
      drag.dy = Math.max(0, dy);
      drag.modal.style.transform = 'translateY(' + drag.dy + 'px)';
      if (event.cancelable) event.preventDefault();
    }, { passive: false });
    doc.addEventListener('touchend', function () {
      if (!drag) return;
      var d = drag; drag = null;
      if (!d.live) return;
      var m = d.modal, fast = d.dy > 40 && d.dy / Math.max(1, Date.now() - d.t) > 0.5;
      m.classList.remove('kq-dragging');
      m.classList.add('kq-settle');
      var settle = function () { m.style.transform = ''; setTimeout(function () { m.classList.remove('kq-settle'); }, 340); };
      if (d.dy > Math.min(140, m.offsetHeight * 0.3) || fast) {
        m.style.transform = 'translateY(' + m.offsetHeight + 'px)';
        setTimeout(function () {
          try { d.veil.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (_) {}
          setTimeout(function () { if (d.veil.classList.contains('is-open')) settle(); else { m.style.transform = ''; m.classList.remove('kq-settle'); } }, 60);
        }, 200);
      } else settle();
    }, { passive: true });

    /* The bill's bar follows a flick like a native sheet: up opens the bill
       (restaurant #rp-peek, boutique and Maison .vx-peek), down closes it.
       It goes through the bar's own tap, so nothing else changes. */
    var flick = null;
    doc.addEventListener('touchstart', function (event) {
      var bar = event.target && event.target.closest ? event.target.closest('#rp-peek, .vx-peek') : null;
      flick = phone() && bar && event.touches.length === 1 ? { bar: bar, y: event.touches[0].clientY, x: event.touches[0].clientX } : null;
    }, { passive: true });
    doc.addEventListener('touchend', function (event) {
      if (!flick) return;
      var f = flick; flick = null;
      var t = event.changedTouches && event.changedTouches[0];
      if (!t) return;
      var dy = t.clientY - f.y, dx = t.clientX - f.x;
      if (Math.abs(dy) < 40 || Math.abs(dx) > Math.abs(dy)) return;
      var root = f.bar.closest('.vx-root');
      var open = root ? root.classList.contains('vx-ticket-open') : doc.body.classList.contains('ticket-open');
      if ((dy < 0 && !open) || (dy > 0 && open)) f.bar.click();
    }, { passive: true });

    /* « Encaisser · 130 MAD » on a takeaway card reopened the order on the
       menu with the bill folded away, two more taps before paying (audit 16,
       1 December). On a phone the tap now lands on the open bill. */
    doc.addEventListener('click', function (event) {
      if (!phone() || !event.target.closest || !event.target.closest('.vrap-act-pay')) return;
      var act = doc.getElementById('rp-active');
      if (act && !act.hidden && doc.body.dataset.mode === 'vrap' && !doc.querySelector('.modal-veil.is-open')) doc.body.classList.add('ticket-open');
    });

    /* Sticky hover: iOS keeps :hover on whatever was tapped last, so a
       button stays lit after the finger has gone. On a touch-only phone the
       :hover selectors leave every stylesheet, injected ones included (the
       app does the same, app/src/native-feel.js §2). */
    var touchOnly = !!(window.matchMedia && window.matchMedia('(hover: none)').matches);
    if (touchOnly && phone()) {
      var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
      var split = function (text) {
        var out = [], depth = 0, start = 0;
        for (var i = 0; i < text.length; i++) {
          var c = text.charAt(i);
          if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
          else if (c === ',' && depth === 0) { out.push(text.slice(start, i)); start = i + 1; }
        }
        out.push(text.slice(start));
        return out;
      };
      var strip = function (list) {
        var rules;
        try { rules = list.cssRules; } catch (_) { return; }
        if (!rules) return;
        for (var i = rules.length - 1; i >= 0; i--) {
          var rule = rules[i];
          if (rule.media && /hover\s*:\s*hover|pointer\s*:\s*fine/.test(rule.media.mediaText || '')) continue;
          if (typeof rule.selectorText === 'string' && rule.selectorText.indexOf(':hover') >= 0) {
            var keep = split(rule.selectorText.replace(/:not\(\s*:hover\s*\)/g, '')).filter(function (sel) { return sel.indexOf(':hover') < 0 && sel.trim(); });
            try { if (!keep.length) { list.deleteRule(i); continue; } rule.selectorText = keep.join(','); } catch (_) {}
          }
          if (rule.cssRules && rule.cssRules.length) strip(rule);
        }
      };
      var stripAll = function () {
        for (var i = 0; i < doc.styleSheets.length; i++) {
          var sheet = doc.styleSheets[i];
          if (seen) { if (seen.has(sheet)) continue; seen.add(sheet); }
          strip(sheet);
        }
      };
      var queued = false, count = -1;
      var queue = function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; stripAll(); }); };
      new MutationObserver(function () { if (doc.styleSheets.length !== count) { count = doc.styleSheets.length; queue(); } })
        .observe(doc.documentElement, { childList: true, subtree: true });
      doc.addEventListener('load', function (event) {
        var n = event.target;
        if (n && n.nodeName === 'LINK' && seen && n.sheet) seen.delete(n.sheet);
        queue();
      }, true);
      if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', stripAll); else stripAll();
      window.addEventListener('load', stripAll);
    }
  }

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
  function findTable(view, id) { return [].find.call(view.querySelectorAll(TBL), function (t) { return t.dataset.table === id && !(t.closest && t.closest('.kq-tables')); }); }
  /* A table with a bill sent to the kitchen opens that bill beside the plan
     (openTable), and on a phone the bar is away in Salle: the tap showed
     nothing (audit of 1 December). Its bill opens as the sheet. openTable
     redraws the tile it opens (refreshTableNode, outerHTML): read the
     selection on the new one. The old one never carries it, so a sent table
     tapped while another was open showed nothing (4 Dec). */
  function sentBillSheet(view, id) {
    var real = findTable(view, id);
    if (!real || doc.body.dataset.mode !== 'salle' || doc.querySelector('.modal-veil.is-open')) return;
    var act = doc.getElementById('rp-active');
    if (act && !act.hidden && (real.matches('.is-selected') || real.querySelector('.is-selected'))) doc.body.classList.add('ticket-open');
  }
  /* A store's own drawn plan (.plan-real, from the dashboard's designer) is
     not a .plan-canvas: it paints no cards and stays on the phone, and a tap
     on a sent table there showed nothing either, its bill shut under a hidden
     bar (r22, 6 Dec). The tap on the plan opens the sheet the same way, once
     the till's own click has opened the table. */
  doc.addEventListener('click', function (e) {
    if (!phone()) return;
    var t = e.target && e.target.closest ? e.target.closest(TBL) : null;
    var view = t && t.closest('.view-salle');
    if (!view || t.closest('.kq-tables') || !t.closest('.plan-real')) return;
    var id = t.dataset.table;
    setTimeout(function () { sentBillSheet(view, id); }, 0);
  }, true);   /* capture: the plan's own handler stops the click */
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
        var real = findTable(view, card.getAttribute('data-for'));
        if (real) real.click();
        sentBillSheet(view, card.getAttribute('data-for'));
      });
    }
    var sig = tableSig(view);
    if (sig === lastSig && box.childNodes.length) return;
    lastSig = sig;
    var groups = [], seen = {};
    /* A store's own drawn plan (.plan-real, caisse-floor.js renderRealGrid)
       gave a phone no cards: the room, 880 px wide, shrank into the screen
       (owner, 6 Dec 2026, « fix »). Its zones become groups of cards too, each
       under the zone's name; the plan stays the source and a tap clicks its
       table. The demo canvases are hidden on a real store and not read. */
    [].forEach.call(view.querySelectorAll('.plan-real .cplan-zone, .plan-real .plan-real-zone'), function (zone) {
      var cells = [].filter.call(zone.querySelectorAll(TBL), function (t) { return !seen[t.dataset.table]; });
      if (!cells.length) return;
      cells.forEach(function (t) { seen[t.dataset.table] = 1; });
      var h = zone.querySelector('.plan-real-zone-h');
      groups.push({ title: h && h.firstChild ? String(h.firstChild.textContent || '').replace(/\s+/g, ' ').trim() : '', cells: cells });
    });
    if (!view.classList.contains('has-real-plan')) [].forEach.call(view.querySelectorAll('.plan-canvas'), function (canvas) {
      var layers = canvas.querySelectorAll('[data-zone]');
      var parts = layers.length ? [].slice.call(layers) : [canvas];
      parts.forEach(function (layer) {
        var cells = [].filter.call(layer.querySelectorAll(TBL), function (t) { return !seen[t.dataset.table]; });
        if (!cells.length) return;
        cells.forEach(function (t) { seen[t.dataset.table] = 1; });
        groups.push({ title: layer === canvas ? '' : zoneTitle(layer), cells: cells });
      });
    });
    var next = doc.createElement('div');
    groups.forEach(function (g) {
      if (g.title) {
        var h = doc.createElement('h3');
        h.className = 'kq-tables-h';
        h.textContent = g.title;
        next.appendChild(h);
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
        card.setAttribute('aria-label', aria ? tr(aria) : tr('Table') + ' ' + t.dataset.table);   // l'étiquette de la table du plan, déjà dans la langue de la caisse : tr la laisse telle quelle
        var num = doc.createElement('span'); num.className = 'kq-table-num'; num.textContent = t.dataset.table;
        var stx = doc.createElement('span'); stx.className = 'kq-table-st'; stx.textContent = tr(st[1]);
        var meta = doc.createElement('span'); meta.className = 'kq-table-meta';
        meta.textContent = (covers ? covers + ' ' + tr(covers === '1' ? 'couvert' : 'couverts') : '') + (server && server.textContent.trim() ? ' · ' + server.textContent.trim() : '');
        card.append(num, stx, meta);
        if (t.querySelector('.urgent-dot, .cplan-order')) card.classList.add('has-call');
        grid.appendChild(card);
      });
      next.appendChild(grid);
    });
    morphCards(box, next);
  }
  /* Repaint in place (r22 serveur rework, 6 Dec 2026). Any change on the
     plan (a status, the minutes of a seated table) rebuilt every card: a
     thumb pressing a card during that repaint pressed a node that was gone,
     and the tap was lost (CLAUDE.md, « rendering under a poller »). Same
     groups, same tables in the same order: every card keeps its node and
     only its attributes and text move. A new table or zone rebuilds. */
  function morphCards(box, next) {
    var a = box.children, b = next.children;
    var same = a.length === b.length && [].every.call(b, function (n, i) {
      var o = a[i];
      if (o.tagName !== n.tagName || o.className !== n.className) return false;
      if (n.tagName === 'H3') return true;
      return o.children.length === n.children.length && [].every.call(n.children, function (c, j) {
        return o.children[j].getAttribute('data-for') === c.getAttribute('data-for');
      });
    });
    if (!same) { box.textContent = ''; while (next.firstChild) box.appendChild(next.firstChild); return; }
    [].forEach.call(b, function (n, i) {
      var o = a[i];
      if (n.tagName === 'H3') { if (o.textContent !== n.textContent) o.textContent = n.textContent; return; }
      [].forEach.call(n.children, function (c, j) {
        var card = o.children[j];
        /* Every attribute of the fresh card (class, label, data-*), already translated by the render. */
        [].forEach.call(c.attributes, function (at) { if (card.getAttribute(at.name) !== at.value) card.setAttribute(at.name, at.value); });
        if (card.innerHTML !== c.innerHTML) card.innerHTML = c.innerHTML;
      });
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

/* The printer sheet (assets/printer/pairing-ui.js, #kpr-ov) under the
   keyboard (owner's screenshot, 2026-12-02). Its openSetup is held
   byte-identical by tools/printer-split-test.mjs, so the help lives here,
   delegated from the document:
   - a field taken on a phone sat right on the keyboard with its section's
     « Enregistrer » hidden under it: the sheet scrolls until the field and
     the section's last button both clear it, never pushing the field under
     the sticky header;
   - an iPhone set to French offers a decimal pad with a comma only, so an
     IP address came out as « 192,168,1,50 »: the comma becomes a dot. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.document) return;
  var doc = window.document;
  var IP = { 'kpr-ip': 1, 'kpr-prof-ip': 1 };
  doc.addEventListener('focusin', function (e) {
    var f = e.target, card = f && f.closest ? f.closest('#kpr-card') : null;
    if (!card || !f.matches('input,select,textarea')) return;
    setTimeout(function () {
      if (doc.activeElement !== f) return;
      var sec = f.closest('.kpr-bt,.kpr-profile-card,details') || f;
      var acts = sec.querySelectorAll('.kpr-btn');
      var last = acts.length ? acts[acts.length - 1] : f;
      var box = card.getBoundingClientRect(), head = card.querySelector('.kpr-head');
      var top = head ? head.getBoundingClientRect().bottom : box.top;
      var vv = window.visualViewport, bottom = Math.min(box.bottom, vv ? vv.offsetTop + vv.height : box.bottom);
      var need = last.getBoundingClientRect().bottom + 16 - bottom;
      var room = f.getBoundingClientRect().top - top - 12;
      if (need > 0 && room > 0) card.scrollTop += Math.min(need, room);
    }, 320);
  });
  doc.addEventListener('input', function (e) {
    var f = e.target;
    if (!f || !IP[f.id] || f.value.indexOf(',') < 0) return;
    var at = f.selectionStart;
    f.value = f.value.replace(/,/g, '.');
    try { f.setSelectionRange(at, at); } catch (_) {}
  });
})();

/* A double tap on a payment's confirm went through to the next screen: the
   pay sheet closed under the first tap, and the second opened the takeaway
   order behind it, where three more taps added dishes to another customer's
   bill (launch audit, 2026-12-02, iPhone, 180 and 350 ms apart). For 700 ms
   after a confirm, an invisible shield takes every touch. The sale itself
   was always recorded once. */
(function () {
  var doc = document, shield = null, timer = 0;
  function raise() {
    if (!shield) {
      shield = doc.createElement('div');
      shield.setAttribute('aria-hidden', 'true');
      shield.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:transparent;touch-action:none';
      ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'dblclick'].forEach(function (ev) {
        shield.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); }, true);
      });
    }
    if (!shield.parentNode) doc.body.appendChild(shield);
    clearTimeout(timer);
    timer = setTimeout(function () { if (shield && shield.parentNode) shield.parentNode.removeChild(shield); }, 700);
  }
  doc.addEventListener('click', function (event) {
    if (!event.composedPath) return;
    var path = event.composedPath(), confirm = false;
    for (var i = 0; i < path.length; i++) {
      var n = path[i];
      if (n && n.getAttribute && n.getAttribute('data-w') === 'confirm') confirm = true;
      if (n && n.tagName === 'K-PAY') { if (confirm) raise(); return; }
    }
  }, true);
})();

/* A toast on the phone sits at the top, over the screen's title and its menu
   button, for up to four seconds (« Ticket non imprimé » after every sale on a
   till with no printer). It never took the touch, but it hid what the next
   touch was for. The first touch anywhere after a toast has been read for
   half a second now sends it away, like an iOS banner (final phone audit,
   2026-12-02). */
(function () {
  var mq = window.matchMedia ? window.matchMedia('(max-width: 767.98px)') : null;
  document.addEventListener('pointerdown', function () {
    if (!mq || !mq.matches) return;
    var stack = document.getElementById('toast-stack'); if (!stack) return;
    var now = Date.now();
    Array.prototype.forEach.call(stack.querySelectorAll('.toast:not(.fade)'), function (t) {
      if (!t.__kiwiSeen) { t.__kiwiSeen = now; return; }
      if (now - t.__kiwiSeen < 500) return;
      t.classList.add('fade');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 280);
    });
  }, true);
  /* A toast's age counts from when it appeared, not from the first touch. */
  if (window.MutationObserver) {
    var watch = function () {
      var stack = document.getElementById('toast-stack'); if (!stack) return false;
      new MutationObserver(function (list) { list.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) n.__kiwiSeen = Date.now(); }); }); }).observe(stack, { childList: true });
      return true;
    };
    if (!watch()) document.addEventListener('DOMContentLoaded', watch, { once: true });
  }
})();
