/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · assets/kit/till.js · the till's components (spec §10.23 to §10.27,
 * §10.30 to §10.32, §10.34, §10.35, §18.3, §18.9).
 *
 *   <k-keypad>        the cash keypad as an element (controls/keypad.js)
 *   <k-menu-grid>     .sections of tiles, one root for every tile
 *   <k-bill>          .bill: lines, the expanded line, the footer, one primary
 *   <k-options>       .item: required and optional groups, note, quantity
 *   <k-pay>           .pay: key figure, tip row, method list, cash and card
 *   <k-cash-count>    .count: denominations, keypad column, summary, Display
 *   <k-split>         .bill: equally (stepper) or by item (share chips)
 *   <k-discount>      .bill + .policy: percent or amount, reason, preview
 *   <k-bill-bar>      the phone till's capsule
 *   <k-code-display>  the attendance code and the printer code
 *
 * Every component draws and reports; none records a sale, sends to the
 * kitchen or calls a server. The haptics that belong to a record (Paid,
 * Commit) are played by the caller through the component's method on the
 * frame the record exists (§15.3): pay.paid(), count.committed().
 * Money is computed in cents and formatted by KiwiFormat.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var K = root.KiwiKit;
  if (!K || !K.controls.keypad) return;
  var esc = K.esc, t = K.t, th = K.th, numHtml = K.numHtml, icon = K.icon, C = K.controls;
  var doc = root.document;

  function money(n) { return K.money(n, 2); }
  function cents(n) { return Math.round((Number(n) || 0) * 100); }
  function fromCents(c) { return Math.round(c) / 100; }
  function F() { return root.KiwiFormat || null; }
  function pctText(p) { var f = F(); return f ? f.share(p / 100) : p + '%'; }
  function M() { return root.KiwiMotion || null; }
  function fade(el) {
    var m = M();
    if (el && m && m.animate) m.animate(el, { opacity: 1 }, { from: { opacity: 0 }, dur: 'dur2' });
  }

  /* §10.30: equal shares rounded down to the cent, leftover cents one each
     to the first shares; weighted shares by largest remainder, ties to the
     earlier share. One rule with the shipped split engine (rating 22). */
  /* GENERATED SHARED KiwiSplitAlloc BEGIN */
  /* Copy of functions/api/_rules-split-alloc.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiSplitAlloc = (function () {
    /* Split allocation in centimes: one rule for the till's split engine
     * (assets/caisse/split-tender.js) and the Design 2027 split pane
     * (assets/kit/till.js). Before 5 Dec 2026 each carried its own copy and they
     * disagreed on zero and negative weights (rating 22: till#B1, tables#B0). */

    /* An integer total in centimes into n shares: rounded down, the leftover
       centimes one each to the first shares. */
    function splitEqualCents(totalCents, n) {
      const count = Math.max(1, Math.floor(Number(n) || 0));
      const total = Math.round(Number(totalCents) || 0);
      const base = Math.floor(total / count);
      const left = total - base * count;
      const out = [];
      for (let i = 0; i < count; i++) out.push(base + (i < left ? 1 : 0));
      return out;
    }

    /* An integer total in centimes pro rata to weights. Negative or unreadable
       weights count as 0; when every weight is 0 the total splits equally.
       Leftover centimes go by largest remainder, ties to the earlier share, so the
       shares always sum to the total. */
    function splitWeightedCents(totalCents, weights) {
      const list = Array.isArray(weights) ? weights : [];
      if (!list.length) return [];
      const total = Math.round(Number(totalCents) || 0);
      const clean = list.map((w) => Math.max(0, Number(w) || 0));
      const sum = clean.reduce((s, w) => s + w, 0);
      if (!(sum > 0)) return splitEqualCents(total, clean.length);
      const raw = clean.map((w) => total * w / sum);
      const out = raw.map(Math.floor);
      let left = total - out.reduce((s, c) => s + c, 0);
      raw.map((r, i) => ({ i, f: r - Math.floor(r) }))
        .sort((a, b) => b.f - a.f || a.i - b.i)
        .forEach((x) => { if (left > 0) { out[x.i] += 1; left--; } });
      return out;
    }
    return { splitEqualCents, splitWeightedCents };
  })();
  /* GENERATED SHARED KiwiSplitAlloc END */
  var shareMoney = KiwiSplitAlloc.splitEqualCents, shareWeighted = KiwiSplitAlloc.splitWeightedCents;
  /* The next two round amounts above what is due (§10.25 quick chips). */
  function roundUps(due, max) {
    var seen = {}, out = [];
    [10, 50, 100, 200].forEach(function (step) {
      var v = Math.ceil(due / step) * step;
      if (v > due + 0.004 && !seen[v]) { seen[v] = 1; out.push(v); }
    });
    return out.sort(function (a, b) { return a - b; }).slice(0, max || 2);
  }

  /* ── <k-keypad form short next disabled label> ─────────────────────────── */
  var KKeypad = K.make({
    setup: function () {
      var self = this;
      C.keypad.bind(this.shadowRoot, function (id, key, g) { self.emit('key', null, { key: key, gestureId: g }); });
    },
    render: function () {
      this.shadowRoot.innerHTML = C.keypad.render({ form: this.str('form', 'caps'), short: this.flag('short'), next: this.flag('next'), disabled: this.flag('disabled'), label: this.str('label') });
    }
  });
  K.define('k-keypad', KKeypad, { attrs: ['form', 'short', 'next', 'disabled', 'label'], css: ':host{display:block}' + C.keypad.css });

  /* ── <k-menu-grid> .sections [{id, title, items:[{id, name, price,
     options, soldOut, qty}]}] ─────────────────────────────────────────────── */
  /* A tile's name says what it shows, in the same order: the dish, its price
     (or Sold out in its place), the count once it is on the bill, then that it
     has options. A voice user says what they read; a reader hears the count. */
  function tileLabel(it, qty) {
    var parts = [it.name, it.soldOut ? (it.outLabel || t('menu.sold_out')) : money(it.price)];
    if (it.badge && !it.soldOut) parts.splice(1, 0, it.badge);
    if (qty) parts.push(t('menu.on_bill', { n: qty }));
    if (it.options) parts.push(t('menu.has_options'));
    return parts.join(t('menu.label_sep') + ' ');
  }
  /* A lazy photo still waiting in a hidden page makes the browser recompute the
     whole page on every frame, as soon as any dot pulses somewhere (70 dishes
     behind every shop's till, 2026-12-20). A hidden grid gives its waiting
     photos back; they return the moment it has a width again. */
  function holdPics(host, R) {
    if (!root.ResizeObserver || !host) return;
    function sync() {
      var held = host.__seen === false;
      R.querySelectorAll(held ? 'img[loading="lazy"][src]' : 'img[data-held]').forEach(function (im) {
        if (held) { if (!im.complete) { im.setAttribute('data-held', im.getAttribute('src')); im.removeAttribute('src'); } return; }
        im.setAttribute('src', im.getAttribute('data-held')); im.removeAttribute('data-held');
      });
    }
    if (!host.__pics) {
      host.__pics = new root.ResizeObserver(function (en) { host.__seen = en[en.length - 1].contentRect.width > 0; sync(); });
      host.__pics.observe(host);
      if (R === host && root.MutationObserver) new root.MutationObserver(sync).observe(host, { childList: true });
    } else sync();
  }
  /* The shipped grid stays in the page, hidden, behind this one and behind every shop's till. */
  function holdShipped() { doc.querySelectorAll('[data-hold-pics]').forEach(function (el) { holdPics(el, el); }); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', holdShipped); else holdShipped();
  var KMenuGrid = K.make({
    setup: function () {
      var self = this, R = this.shadowRoot, lp = 0, lpEl = null, fired = false;
      /* A long press (500 ms) is a shortcut to the options sheet, never the
         only way to it (§10.24). */
      R.addEventListener('pointerdown', function (e) {
        var el = e.target.closest && e.target.closest('[data-item]');
        if (!el || el.getAttribute('aria-disabled') === 'true') return;
        fired = false; lpEl = el; clearTimeout(lp);
        lp = setTimeout(function () { fired = true; self.emit('options', el.getAttribute('data-item'), { gestureId: K.gid('menu-lp'), long: true }); }, 500);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { R.addEventListener(ev, function () { clearTimeout(lp); }); });
      R.addEventListener('pointermove', function (e) { if (lpEl && e.buttons) { /* a scroll cancels the hold */ } });
      R.addEventListener('scroll', function () { clearTimeout(lp); }, true);
      /* An owner photo that cannot load (offline) falls back to the library one, or goes. */
      R.addEventListener('error', function (e) { var im = e.target; if (im && im.dataset && im.dataset.full) { im.src = im.dataset.full; im.removeAttribute('data-full'); return; } if (im && im.classList && im.classList.contains('own')) { im.classList.remove('own'); if (im.dataset.lib) im.src = im.dataset.lib; else im.remove(); } }, true);
      K.tap(R, '[data-item]', function (el, e, g) {
        if (fired) { fired = false; return; }
        var id = el.getAttribute('data-item');
        if (el.hasAttribute('data-opts')) { self.emit('options', id, { gestureId: g }); return; }
        K.haptic('Adjust', g, { trigger: 'tap' });
        self.emit('add', id, { gestureId: g });
      });
    },
    render: function () {
      var secs = this.sections || [], byId = this.__byId = {};
      secs.forEach(function (s) { (s.items || []).forEach(function (it) { byId[it.id] = it; }); });
      this.shadowRoot.innerHTML = secs.map(function (s) {
        return '<section class="sec" data-sec="' + esc(s.id) + '" aria-labelledby="h-' + esc(s.id) + '">' +
          '<h3 class="k-heading hd" id="h-' + esc(s.id) + '">' + esc(s.title) + '</h3><div class="grid">' +
          (s.items || []).map(function (it) {
            var price = money(it.price), name = tileLabel(it, it.qty);
            return '<button type="button" class="tile' + (it.soldOut ? ' out' : '') + '" data-item="' + esc(it.id) + '"' + (it.options ? ' data-opts' : '') +
              (it.soldOut ? ' aria-disabled="true"' : '') + ' aria-label="' + esc(name) + '">' +
              /* The spaces between the parts are what a reader joins them
                 with: without them a speech user's "Harira" did not match
                 "Harira25,00 MAD" (Label in Name, WCAG 2.5.3, 2026-10-25). */
              /* The dish's photo, centred above its name; decorative, the
                 name says what it is (owner, 26 Oct 2026). */
              (it.img ? '<img class="ph' + (it.imgOwn ? ' own" data-lib="' + esc(it.imgLib || '') : '') + (it.imgFull ? '" data-full="' + esc(it.imgFull) : '') + '" src="' + esc(it.img) + '" alt="" width="64" height="64" loading="lazy" decoding="async" draggable="false">' : '') +
              '<span class="nm k-body-s" dir="auto">' + esc(it.name) + '</span> ' +
              /* A promotion from the dashboard (.badge, .was): the pastille in
                 the corner, the price before struck beside the new one. */
              '<span class="pr k-callout k-num">' + (it.badge && !it.soldOut ? '<span class="dl k-foot-s" aria-hidden="true">' + esc(it.badge) + '</span>' : '') + (it.was && !it.soldOut ? '<s class="was">' + esc(money(it.was)) + '</s> ' : '') + esc(it.soldOut ? (it.outLabel || t('menu.sold_out')) : price) + '</span> ' +
              /* The count takes the options mark's corner once the dish is on
                 the bill: the name keeps its whole width (owner, 2026-10-24). */
              (it.qty ? '<span class="q k-foot-s k-num" aria-hidden="true">' + esc(it.qty) + '</span>' : it.options ? icon('tune', 20, 'op') : '') + '</button>';
          }).join('') + '</div></section>';
      }).join('');
      holdPics(this, this.shadowRoot);
    },
    /* The qty badge, without redrawing 200 tiles. */
    setQty: function (id, n) {
      var el = this.$('[data-item="' + (root.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (!el) return;
      var q = el.querySelector('.q'), it = this.__byId && this.__byId[id];
      if (it) el.setAttribute('aria-label', tileLabel(it, n));
      if (!n) { if (q) q.remove(); return; }
      if (!q) { q = doc.createElement('span'); q.className = 'q k-foot-s k-num'; q.setAttribute('aria-hidden', 'true'); el.appendChild(q); }
      q.textContent = n;
      var m = M();
      if (m && m.animate) m.animate(q, { transform: 'scale(1)' }, { from: { transform: 'scale(0.6)' }, dur: 'dur4', curve: 'spring' });
    }
  });
  K.define('k-menu-grid', KMenuGrid, {
    props: ['sections'],
    css: ':host{display:block}' +
      '.hd{position:sticky;top:var(--k-menu-sticky,0);margin:0;padding-block:12px 8px;background-color:var(--k-bg);z-index:1}' +
      '.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:16px;padding-block-end:16px}' +
      '.sec{content-visibility:auto;contain-intrinsic-size:auto 400px}' +
      '.tile{position:relative;display:flex;flex-direction:column;justify-content:space-between;gap:8px;min-height:112px;padding:16px;border-radius:var(--k-r-3);' +
      'background-color:var(--k-surface-1);color:var(--k-ink-1);text-align:start;transition:transform var(--k-dur-4) var(--k-spring)}' +
      '.tile:active:not([aria-disabled="true"]){transform:scale(.97);transition-duration:var(--k-dur-1);transition-timing-function:var(--k-glide)}' +
      /* The qty badge sits in the bottom corner, beside the price, so the name
         has the tile's whole width: in the top corner it ran into the name
         (owner, 2026-10-24). */
      '.nm{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-weight:var(--k-fw-body-strong)}' +
      /* A French dish name in the Arabic till cut with its ellipsis on the
         wrong side (« …au » for « Briouates au… »): each name takes its own
         direction, still aligned to the till's side (2026-12-01). */
      ':host(:dir(rtl)) .nm{text-align:right;padding-right:1em;margin-right:-1em}' +
      '.ph{display:block;width:64px;height:64px;align-self:center;object-fit:contain;pointer-events:none;-webkit-user-drag:none}.ph.own{object-fit:cover;border-radius:12px}.out .ph{opacity:.45}' +
      /* A phone on its side has room for one row of tiles, not one row of
         photos: below 500 tall the tile keeps its name and price only. */
      '@media (max-height:500px){.ph{display:none}}' +
      /* A phone in the hand (below 768): the photo beside the name, so a 390
         screen shows six or seven rows of dishes instead of one and a half
         (phone audit, 2026-11-30). */
      '@media (max-width:767.98px){.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}' +
      '.tile{display:grid;grid-template-columns:44px minmax(0,1fr);grid-template-areas:"ph nm" "ph pr";column-gap:10px;row-gap:2px;align-items:center;min-height:68px;padding:10px 12px}' +
      '.tile:not(:has(.ph)){grid-template-columns:minmax(0,1fr);grid-template-areas:"nm" "pr"}' +
      '.ph{grid-area:ph;width:44px;height:44px}.nm{grid-area:nm}.pr{grid-area:pr}.q{bottom:8px;inset-inline-end:8px}.op{bottom:10px;inset-inline-end:10px}}' +
      /* Both (a small phone on its side): the photo is hidden, so its column
         goes too; kept, it cut « marocaine » in two beside an empty strip. */
      '@media (max-width:767.98px) and (max-height:500px){.tile:has(.ph){grid-template-columns:minmax(0,1fr);grid-template-areas:"nm" "pr"}}' +
      /* Upright, the price column is 93 wide: the badge in its corner cut « 45,00 MAD » to « 45,00 MA »
         (audit 2026-12-01). With a photo it sits on the photo's corner, as an app icon's count does. */
      '@media (max-width:767.98px) and (min-height:501px){.tile{column-gap:8px;padding-inline:10px}.nm{-webkit-hyphens:auto;hyphens:auto}.tile:has(.ph) .q{top:4px;bottom:auto;inset-inline:4px auto;min-width:24px;height:24px;border-radius:12px;box-shadow:0 0 0 2px var(--k-surface-1)}.tile:has(.ph):has(.q) .pr{padding-inline-end:0}}' +
      '.pr{color:var(--k-ink-2)}.tile:has(.q) .pr{padding-inline-end:36px}.op{position:absolute;inset-inline-end:16px;bottom:16px;color:var(--k-ink-2)}' +
      '.q{position:absolute;inset-inline-end:12px;bottom:12px;min-width:28px;height:28px;padding-inline:6px;border-radius:14px;display:flex;align-items:center;justify-content:center;' +
      'background-color:var(--k-accent);color:var(--k-on-accent)}' +
      '.out .nm,.out .pr{color:var(--k-ink-3)}' +
      '.dl{position:absolute;top:8px;inset-inline-end:8px;max-width:calc(100% - 16px);padding:2px 8px;border-radius:999px;background-color:var(--k-accent);color:var(--k-on-accent);font-weight:var(--k-fw-body-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.tile:has(.dl) .pr{color:var(--k-accent-ink)}.was{color:var(--k-ink-3);font-weight:400}' +
      /* A phone's tile has no corner to spare: the pastille leads the price row. */
      '@media (max-width:767.98px){.dl{position:static;display:inline-block;vertical-align:1px;margin-inline-end:6px;padding:0 6px;max-width:none}}' +
      '@media (prefers-reduced-motion:reduce){.tile,.tile:active{transition:none;transform:none}}'
  });

  /* ── <k-bill state> .bill ──────────────────────────────────────────────────
     bill: { title, meta, lines:[{id, qty, name, mods:[], price, sent, sentAt,
             sentQty, waiting, editOptions}], accept, discount:{label, amount}, service:{label, amount},
             total, sendOnPay, paying, plain, client:{label, on}, reward }
     client: the host's « Client & fidélité » for this note (label, and on once
     a customer is attached: name and card progress). reward: the ready
     reward's label. Both sit above the total so the card is asked for while
     the order is taken, not only at the payment (owner, 2026-11-27). They
     emit k.bill.client / k.bill.reward, like the payment's rows; client.act
     adds k.bill.client-scan or k.bill.client-card beside the row.
     split: {label, amount} the shares of a split already paid (total is the rest).
     plain: a counter sale with no kitchen (the business-type tills, §18.3):
     one list without sent groups, no split, discount, print or overflow. */
  var KBill = K.make({
    setup: function () {
      var self = this, R = this.shadowRoot;
      this.__sel = null;
      K.tap(R, '[data-line]', function (el, e, g) {
        if (e.target.closest && e.target.closest('.ex, .qs')) return;
        var id = el.getAttribute('data-line');
        self.__sel = self.__sel === id ? null : id;
        self.render();
        self.emit('line-select', id, { gestureId: g, open: self.__sel === id });
      });
      K.tap(R, '[data-client]', function (el, e, g) { if (!self.bill || !self.bill.paying) self.emit('client', null, { gestureId: g }); });
      K.tap(R, '[data-reward]', function (el, e, g) { if (!self.bill || !self.bill.paying) self.emit('reward', null, { gestureId: g }); });
      K.tap(R, '[data-client-act]', function (el, e, g) { if (!self.bill || !self.bill.paying) self.emit('client-' + el.getAttribute('data-client-act'), null, { gestureId: g, anchor: el }); });
      C.stepper.bind(R, function (id, dir, g) {
        var line = self.line(id);
        if (!line || dir === 0) return;
        var min = line.sent ? (line.sentQty || line.qty) : 0;
        if (dir < 0 && line.qty <= min) { self.emit(line.sent ? 'void' : 'remove', id, { gestureId: g }); return; }
        self.emit('step', id, { dir: dir, gestureId: g });
      });
      C.button.bind(R, function (el, g) {
        var w = el.getAttribute('data-w');
        if (!w) return;
        /* « Envoyer » turns into « Encaisser » in the same place once the order leaves: a double tap's second touch opened the payment. A tap on the main button within half a second of a send, now asking for something else, is ignored (the classic till's rule, 22d2d677a). */
        var now = Date.now(), last = self.__priTap; if (el.id === 'pri') { self.__priTap = { w: w, at: now }; if (last && last.w === 'send' && w !== 'send' && now - last.at < 500) return; }
        var id = el.closest('[data-line]') ? el.closest('[data-line]').getAttribute('data-line') : null;
        self.emit(w, id, { gestureId: g, anchor: el });
      });
    },
    line: function (id) { var b = this.bill || {}; return (b.lines || []).filter(function (l) { return l.id === id; })[0] || null; },
    render: function () {
      var b = this.bill || {}, st = this.str('state'), self = this;
      var lines = b.lines || [];
      /* .waiting: ordered from a phone and not accepted yet. Its own group, first,
         and never under « Envoyé » (a new cashier thought the kitchen had it). */
      var asked = lines.filter(function (l) { return l.waiting; });
      var unsent = lines.filter(function (l) { return !l.sent && !l.waiting; });
      var sent = lines.filter(function (l) { return l.sent && !l.waiting; });
      var paying = !!b.paying;
      var head = '<header class="hd"><div class="ht"><h2 class="k-title ti">' + esc(b.title || '') + '</h2>' +
        (b.meta ? '<p class="k-foot k-ink2 mt">' + esc(b.meta) + '</p>' : '') + '</div>' +
        (b.plain ? '' : C.button.render({ variant: 'icon', icon: 'print', label: t('bill.print'), id: 'pr', attrs: ' data-w="print"' }) +
        /* The overflow (k.bill.overflow) shows only when the page says it has
           something to put in it (b.more): a ⋯ that opened nothing was a dead
           button on every till (owner, 2026-10-23). */
        (b.more ? C.button.render({ variant: 'icon', icon: 'more_horiz', label: t('action.more'), id: 'mo', attrs: ' data-w="overflow" aria-haspopup="true"' }) : '')) + '</header>';
      var body;
      if (st === 'loading') body = '<div class="sk"><span class="k-skel"></span><span class="k-skel"></span><span class="k-skel"></span></div>';
      else if (!lines.length) {
        /* No bill open (the floor, the takeaway orders): what to tap there. */
        var none = b.emptyKey === 'bill.empty.table' || b.emptyKey === 'bill.empty.order';
        body = '<div class="em"><p class="k-heading">' + (none ? th('bill.empty.none') : th('bill.empty.title')) + '</p><p class="k-foot k-ink2">' +
          (b.emptyKey === 'bill.empty.table' ? th('bill.empty.table') : b.emptyKey === 'bill.empty.order' ? th('bill.empty.order')
            : b.emptyKey === 'bill.empty.item' ? th('bill.empty.item') : th('bill.empty.body')) + '</p></div>';
      }
      else {
        var row = function (l) {
          var open = self.__sel === l.id && !paying;
          var ex = '';
          if (open) {
            ex = '<div class="ex"><div class="acts">' +
              (b.plain || !l.editOptions ? '' : C.button.render({ label: t('bill.edit_options'), size: 'S', id: 'eo-' + l.id, attrs: ' data-w="edit-options"' })) +
              /* « Offert » (27 nov. 2026) : la page donne le mot et l'état
                 (.offer {on, label, tag, was}) ; l'article reste une ligne de
                 vente à 0, le stock et le journal suivent côté page. */
              (b.plain || !l.offer ? '' : C.button.render({ label: l.offer.label || '', size: 'S', id: 'of-' + l.id, attrs: ' data-w="offer" aria-pressed="' + (l.offer.on ? 'true' : 'false') + '"' })) +
              /* « À suivre » (.hold {on, label}, mots de la page) : le plat reste sur la note et part au prochain « Envoyer la suite » (2 déc. 2026, la caisse classique le portait). */
              (b.plain || !l.hold ? '' : C.button.render({ label: l.hold.label || '', icon: 'schedule', size: 'S', id: 'hd-' + l.id, attrs: ' data-w="hold" aria-pressed="' + (l.hold.on ? 'true' : 'false') + '"' })) +
              /* Le commentaire d'un plat (.comment {label}, mots de la page) : imprimé sous ce plat sur le bon (29 nov. 2026). */
              (b.plain || !l.comment ? '' : C.button.render({ label: l.comment.label || '', icon: 'chat', size: 'S', id: 'nt-' + l.id, attrs: ' data-w="line-note"' })) +
              /* Service par plats: the page gives .course {n, choices:[{n, label}]}
                 on a line not yet sent; a tap emits k.bill.course (anchor data-n). */
              (b.plain || !l.course ? '' : (l.course.choices || []).map(function (c) {
                return C.button.render({ label: c.label, size: 'S', id: 'cr-' + l.id + '-' + c.n, attrs: ' data-w="course" data-n="' + esc(c.n) + '" aria-pressed="' + (c.n === l.course.n ? 'true' : 'false') + '"' });
              }).join('')) +
              C.button.render({ label: t(l.sent ? 'bill.void' : 'bill.remove'), variant: 'tonal-danger', size: 'S', id: 'rm-' + l.id, attrs: ' data-w="' + (l.sent ? 'void' : 'remove') + '"' }) +
              '</div></div>';
          }
          return '<li class="ln' + (open ? ' on' : '') + '" data-line="' + esc(l.id) + '"' + (paying ? ' aria-disabled="true"' : '') + ' tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '">' +
            /* − qty + on the line itself, so a second Shakshuka is one tap
               (owner, 22 Nov 2026). Same Adjust path as the stepper: below
               the sent quantity a minus voids, below 1 it removes. */
            '<div class="r">' + (paying ? '<span class="qt k-callout k-num">' + esc(l.qty) + '×</span>'
              : '<span class="qs" data-st="' + esc(l.id) + '" role="group" aria-label="' + esc(l.name) + '">' +
                '<button type="button" class="qb" data-st-dir="-1" aria-label="' + esc(t('stepper.decrease', { label: l.name })) + '">' + icon('remove', 20) + '</button>' +
                '<span class="qt qn k-callout k-num">' + esc(l.qty) + '</span>' +
                '<button type="button" class="qb" data-st-dir="1" aria-label="' + esc(t('stepper.increase', { label: l.name })) + '">' + icon('add', 20) + '</button></span>') +
            '<span class="nm"><span class="k-body">' + esc(l.name) + '</span>' +
            (l.mods || []).map(function (m) { return '<span class="k-foot k-ink2 md">' + esc(m) + '</span>'; }).join('') + '</span>' +
            (l.offer && l.offer.on
              ? '<span class="k-body k-num pr of" data-k-part><s>' + numHtml(money(l.offer.was || 0)) + '</s> ' + esc(l.offer.tag || '') + '</span>'
              /* A promotion (.was, .tag): the price before struck, then the
                 price, or « Offert » for a unit the offer gives. */
              : '<span class="k-body k-num pr' + (l.was ? ' dp' : '') + '" data-k-part>' + (l.was ? '<s>' + numHtml(money(l.was)) + '</s> ' : '') + (l.tag && !cents(l.price) ? esc(l.tag) : numHtml(money(l.price))) + '</span>') + '</div>' + ex + '</li>';
        };
        /* Service par plats (b.courses from the page: [{n, label, state, uids, fire}]):
           the lines grouped by course, each with its state, and the next
           waiting course's « Réclamer » (k.bill.course-fire, anchor data-n). */
        var byCourse = !b.plain && Array.isArray(b.courses) && b.courses.length ? b.courses.map(function (c) {
          var mine = lines.filter(function (l) { return !l.waiting && (c.uids || []).indexOf(l.id) >= 0; });
          return mine.length ? '<p class="k-foot gh' + (c.state && c.fire ? ' ns' : '') + '">' + esc(c.label) + (c.state ? ' · ' + esc(c.state) : '') + '</p><ul class="ls">' + mine.map(row).join('') + '</ul>' +
            (c.fire ? '<div class="gh">' + C.button.render({ label: c.fire, icon: 'send', size: 'S', id: 'cf-' + c.n, attrs: ' data-w="course-fire" data-n="' + esc(c.n) + '"', disabled: paying }) + '</div>' : '') : '';
        }).join('') : '';
        var part1 = function (cls, head, list) { return list.length ? '<p class="k-foot gh ' + cls + '">' + head + '</p><ul class="ls">' + list.map(row).join('') + '</ul>' : ''; };
        var timed = function (list, key, plainKey) { var at = list.length && list[0].sentAt; return at ? th(key, { time: at }) : th(plainKey, { n: list.length }); };   /* no time known: the count, never « à » nothing */
        body = b.plain ? '<ul class="ls">' + lines.map(row).join('') + '</ul>' : part1('ns', timed(asked, 'bill.to_accept', 'online.to_accept'), asked) +
          (byCourse || part1('ns', th('bill.not_sent', { n: unsent.length }), unsent) + part1('k-ink2', timed(sent, 'bill.sent_at', 'online.in_kitchen'), sent));
      }
      /* The host's order comment for the kitchen (allergies, special requests),
         Jon's Burgers 26 Nov 2026: .comment {label, text, add, edit}, words
         from the host. It prints on the kitchen ticket and shows on the KDS. */
      var cmt = b.comment;
      if (cmt && lines.length && !b.plain && st !== 'loading') {
        body += '<div class="cm">' + (cmt.text ? '<p class="k-foot k-ink2 cml">' + esc(cmt.label || '') + '</p><p class="k-body cmt">' + esc(cmt.text) + '</p>' : '') +
          C.button.render({ label: cmt.text ? (cmt.edit || '') : (cmt.add || ''), size: 'S', id: 'cm', attrs: ' data-w="comment"', disabled: paying }) + '</div>';
      }
      /* « Souvent avec » (b.pair from the page: {leadHtml, whyHtml, price, addAria, dismissAria};
         leadHtml/whyHtml arrive escaped by the page, names included). + adds it, × stops suggesting it. */
      var pr = b.pair;
      if (pr && lines.length && !b.plain && !paying && st !== 'loading') {
        body += '<div class="pa" data-pair><p class="k-body pat">' + pr.leadHtml + '</p><p class="k-foot k-ink2 paw">' + pr.whyHtml + '</p><div class="pab">' +
          C.button.render({ label: '+ ' + (pr.price || ''), size: 'S', id: 'pa-add', ariaLabel: pr.addAria || '', attrs: ' data-w="pair-add"' }) +
          C.button.render({ variant: 'icon', icon: 'close', id: 'pa-x', ariaLabel: pr.dismissAria || '', attrs: ' data-w="pair-x"' }) + '</div></div>';
      }
      var part = function (p) { return p && cents(p.amount) ? '<div class="pt k-body" data-k-part><span class="k-ink2">' + esc(p.label) + '</span><span class="k-num">' + numHtml(K.fmt() ? K.fmt().signedMoney(p.amount, 2) : p.amount) + '</span></div>' : ''; };
      /* sendCount: what « Envoyer » really sends when the page holds courses back. */
      var nSend = b.sendCount != null ? b.sendCount : unsent.length;
      /* b.accept: the host's words for « Accepter · envoyer en cuisine » while a
         guest's order waits. It takes the main place and « Encaisser » steps aside. */
      var sendFirst = !b.plain && (b.accept || (nSend && !b.sendOnPay));
      var primary = sendFirst
        ? C.button.render({ variant: 'primary', size: 'L', full: true, label: b.accept || t('bill.send', { n: nSend }), id: 'pri', attrs: ' data-w="send"', disabled: paying })
        : C.button.render({ variant: 'primary', size: 'L', full: true, label: b.payLabel || t('bill.take_payment', { amount: money(b.total || 0) }), id: 'pri', attrs: ' data-w="pay"', disabled: !lines.length || paying });
      /* client.act: the loyalty card's own gesture beside the row, 'scan' (read
         the customer's card with the camera) or 'card' (give the attached
         customer their card on their phone). A sibling, never nested. */
      var act = b.client && (b.client.act === 'scan' || b.client.act === 'card') ? b.client.act : '';
      /* « Youssef Amrani · 340 pts »: the name gives way, the card's count never does. */
      var clText = function (c) {
        var parts = String(c.label).split(' · '), tail = c.on && parts.length > 1 ? parts.pop() : '';
        return '<span class="cn">' + esc(parts.join(' · ')) + '</span>' + (tail ? '<span class="k-num cp">' + esc(tail) + '</span>' : '');
      };
      var cl = b.client && b.client.label ? '<div class="clw"><button type="button" class="cl k-body' + (b.client.on ? ' on' : '') + '" data-client' + (paying ? ' disabled' : '') + '>' +
        icon(b.client.on ? 'person' : 'person_add', 20, 'ci') + clText(b.client) + icon('chevron_right', 20, 'k-ink2') + '</button>' +
        (act ? '<button type="button" class="ca" data-client-act="' + act + '" aria-label="' + esc(b.client.actLabel || '') + '" title="' + esc(b.client.actLabel || '') + '"' + (paying ? ' disabled' : '') + '>' +
          icon(act === 'card' ? 'account_balance_wallet' : 'qr_code_scanner', 24) + '</button>' : '') + '</div>' : '';
      var rw = b.reward ? '<button type="button" class="cl rw k-body" data-reward' + (paying ? ' disabled' : '') + '>' +
        icon('redeem', 20, 'ci') + '<span class="cn">' + esc(b.reward) + '</span>' + icon('chevron_right', 20, 'k-ink2') + '</button>' : '';
      var foot = '<footer class="ft">' + cl + rw + part(b.promos) + part(b.discount) + part(b.service) + part(b.split) +
        '<div class="tot"><span class="k-body k-ink2">' + th('bill.total') + '</span><span class="k-title k-num" data-k-total>' + numHtml(money(b.total || 0)) + '</span></div>' +
        /* payLabel: someone else pays this bill (« Envoyer · Glovo »): nothing to split, discount or take here. */
        (b.plain || (b.payLabel && !b.sendLabel) ? '' : '<div class="sec2">' + (b.payLabel ? '' : C.button.render({ label: t('bill.split'), id: 'sp', attrs: ' data-w="split"', disabled: !lines.length || paying }) +
        C.button.render({ label: t('bill.discount'), id: 'dc', attrs: ' data-w="discount"', disabled: !lines.length || paying })) +
        /* « Envoyer » holds the main place while a dish waits: « Encaisser » stays beside it. It vanished from a table
           until everything was sent (a client's voice note, 25 Dec 2026); paying sends what is left, then asks for the money. */
        (sendFirst && (b.accept || !b.payLabel) ? C.button.render({ label: t('bill.take_payment', { amount: money(b.total || 0) }), id: 'py', attrs: ' data-w="pay"', disabled: !lines.length || paying }) : '') +
        // The host's own send-to-kitchen, when the bill is paid later (takeaway, next course).
        (b.sendLabel && !sendFirst ? C.button.render({ label: b.sendLabel, icon: 'send', id: 'sk', attrs: ' data-w="send"', disabled: paying }) : '') +
        (b.addLabel ? C.button.render({ label: b.addLabel, icon: 'add', id: 'ai', attrs: ' data-w="add-items"', disabled: paying }) : '') + '</div>') +
        primary + '</footer>';
      var warn = st === 'error' ? '<p class="wn k-foot" role="status">' + icon('warning', 16) + th('bill.unsaved') + '</p>' : '';
      var prevLabel = this.__primary;
      this.shadowRoot.innerHTML = '<div class="bill' + (paying ? ' paying' : '') + '">' + head + warn + '<div class="bd">' + body + '</div>' + foot + '</div>';
      var splitKey = this.shadowRoot.querySelector('[data-w=split]'); if (splitKey) splitKey.insertAdjacentHTML('beforeend', '<kbd class="keyhint" aria-hidden="true">F4</kbd>');
      this.__primary = sendFirst ? 'send' : 'pay';
      if (prevLabel && prevLabel !== this.__primary) fade(this.$('#pri .k-btn__l'));
    }
  });
  K.define('k-bill', KBill, {
    attrs: ['state'], props: ['bill'],
    css: C.button.css + C.stepper.css + ':host{display:block;height:100%;container-type:inline-size}' +
      '.keyhint{display:none}:host-context(html.kiwi-hw-keys) .keyhint{display:inline-flex;align-items:center;margin-inline-start:auto;font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:inherit;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:6px;padding:3px 6px;opacity:.65;pointer-events:none}[data-w=split] .keyhint{margin-inline-start:10px}[data-w=confirm] .keyhint{position:absolute;inset-inline-end:18px;top:50%;transform:translateY(-50%);margin:0;font-size:13px;padding:2px 7px}[data-w=split]{position:relative}@media print,(max-width:599px){:host-context(html.kiwi-hw-keys) .keyhint{display:none}}' +
      '.bill{display:flex;flex-direction:column;height:100%;background-color:var(--k-surface-1)}' +
      '.hd{display:flex;align-items:flex-start;gap:8px;padding:24px 24px 8px}.ht{flex:1;min-width:0}.ti,.mt{margin:0}' +
      '.bd{flex:1;overflow-y:auto;padding-inline:24px;padding-block-end:24px;-webkit-mask-image:linear-gradient(to bottom,var(--k-ink-1) calc(100% - 24px),transparent);mask-image:linear-gradient(to bottom,var(--k-ink-1) calc(100% - 24px),transparent)}' +
      /* What scrolls under the foot fades out over 24 (the kitchen ticket's
         fade, kds.js) instead of being sliced at the foot's line; the 24 of
         padding keeps the last line clear once scrolled to the end (2026-11-30). */
      '.gh{margin:16px 0 4px;font-weight:var(--k-fw-footnote-strong)}.gh.ns{color:var(--k-accent-ink)}' +
      '.ls{list-style:none;margin:0;padding:0}' +
      '.pa{margin:12px 0 0;padding:12px;border-radius:var(--k-r-2);border:1px solid var(--k-line);display:grid;grid-template-columns:1fr auto;gap:2px 12px;align-items:center}.pat,.paw{margin:0;grid-column:1}.pat b{font-weight:var(--k-fw-callout-strong)}.pab{grid-column:2;grid-row:1/3;display:flex;gap:8px}' +
      '.cm{margin:12px 0 16px;display:flex;flex-direction:column;align-items:flex-start;gap:4px}.cml,.cmt{margin:0}.cmt{font-weight:var(--k-fw-callout-strong);white-space:pre-wrap;overflow-wrap:anywhere}' +
      '.ln{min-height:56px;padding-block:8px;display:flex;flex-direction:column;justify-content:center;box-shadow:inset 0 -1px 0 var(--k-line);border-radius:var(--k-r-1)}' +
      '.ln.on{background-color:var(--k-select)}' +
      '.ln:focus-visible{box-shadow:inset 0 0 0 var(--k-focus-w) var(--k-focus)}' +
      '.r{display:flex;align-items:flex-start;gap:8px}.qt{width:32px;flex:none;font-weight:var(--k-fw-callout-strong)}' +
      '.nm{flex:1;min-width:0;display:flex;flex-direction:column;overflow-wrap:anywhere}.pr{flex:none}.pr.of,.pr.dp{color:var(--k-accent-ink);white-space:nowrap}.pr.of s,.pr.dp s{color:var(--k-ink-3)}' +
      '.ex{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:12px 0 4px}.acts{display:flex;gap:8px;flex-wrap:wrap}' +
      '.qs{display:inline-flex;align-items:center;gap:2px;flex:none;margin-block:-6px}' +
      '.qs .qn{width:auto;min-width:26px;text-align:center}' +
      '.qb{position:relative;width:32px;height:32px;border:0;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;' +
        'background-color:var(--k-surface-2);color:var(--k-ink-1);cursor:pointer;font:inherit;transition:background-color var(--k-dur-2) var(--k-glide)}' +
      '.qb::after{content:"";position:absolute;inset:-6px}.qb:active{background-color:var(--k-surface-3);transition-duration:var(--k-dur-1)}' +
      '.qb:focus-visible{outline:var(--k-focus-w) solid var(--k-focus);outline-offset:1px}' +
      '.paying .ln{color:var(--k-ink-3)}' +
      '.em{padding-block:48px;text-align:center}.em p{margin:4px 0}' +
      '.sk{display:flex;flex-direction:column;gap:12px;padding-block:16px}.sk span{height:40px;border-radius:var(--k-r-1)}' +
      '.wn{display:flex;align-items:center;gap:6px;margin:0 24px 8px;padding:8px 12px;border-radius:var(--k-r-1);background-color:var(--k-warning-tint);color:var(--k-ink-1)}' +
      '.ft{display:flex;flex-direction:column;gap:12px;padding:16px 24px calc(16px + var(--kiwi-safe-bottom, env(safe-area-inset-bottom,0px)));box-shadow:inset 0 1px 0 var(--k-line);background-color:var(--k-surface-1)}' +
      '.pt,.tot{display:flex;justify-content:space-between;align-items:baseline;gap:12px}' +
      '.sec2{display:grid;grid-template-columns:1fr 1fr;gap:8px}.sec2 .k-btn{width:100%}.sec2>:nth-child(n+3){grid-column:1/-1}' +
      /* « Client & fidélité » on the note: a quiet row; the attached card's
         icon in accent, the ready reward on the accent tint. */
      '.cl{display:flex;align-items:center;gap:12px;min-height:48px;padding:0 12px;color:inherit;font:inherit;text-align:start;flex:1;min-width:0}.cl,.ca{border:0;border-radius:var(--k-r-2);background:var(--k-surface-2)}' +
      '.ci{color:var(--k-ink-2)}.on .ci,.rw .ci,.ca{color:var(--k-accent-ink)}.on .cn,.cp{font-weight:600}.rw{background:var(--k-accent-tint)}' +
      '.cn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.clw{display:flex;gap:8px}.ca{padding:0 12px}' +
      /* Upright phone: the − and + were 32px dots under a thumb; 40px, same line height. */
      '@media (max-width:767.98px) and (min-height:501px){.qb{width:40px;height:40px}.qb::after{inset:-2px}.qs{margin-block:-10px}}' +
      /* A phone on its side has ~390px of height for the whole sheet: the
         roomy header and stacked footer left one bill line visible. There the
         header tightens, split / discount sit in the pay button's row, and the
         Total row goes: the sheet's own bar and the pay button both carry it. */
      '@media (orientation:landscape) and (max-width:1024px) and (max-height:600px) and (max-device-width:500px),(orientation:landscape) and (max-width:1024px) and (max-height:600px) and (max-device-height:500px){' +
        '.hd{padding:12px 24px 4px;align-items:center}.ti{font-size:var(--k-fs-heading,20px);line-height:1.2}' +
        '.gh{margin-block-start:8px}' +
        '.ft{display:grid;grid-template-columns:minmax(0,1fr);align-items:center;column-gap:12px;row-gap:4px;padding-block:8px calc(8px + var(--kiwi-safe-bottom, env(safe-area-inset-bottom,0px)))}' +
        '.ft>.pt,.ft>.cl,.clw{grid-column:1/-1}' +
        '.ft>.tot{display:none}' +
        /* Split / discount beside the pay button only where the bill is wide;
           as the upright-phone-wide column of caisse-phone.css (2026-11-30)
           that squeezed the button into a circle, so a narrow bill stacks. */
        '@container (min-width:600px){.ft{grid-template-columns:auto minmax(0,1fr)}.ft>.k-btnw{grid-column:2}.ft:not(:has(>.sec2))>.k-btnw{grid-column:1/-1}}' +
        /* In that narrow column on a small phone (667 × 375) the split /
           discount / send buttons took two rows and left room for one line:
           they become one row that scrolls sideways, like a chip row, and the
           title and its count share a line. */
        '@container (max-width:599px){' +
          '.ht{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:8px}' +
          '.sec2{display:flex;gap:8px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none;margin-inline:-24px;padding-inline:24px;scroll-padding-inline:24px}' +
          '.sec2::-webkit-scrollbar{display:none}.sec2>*{flex:none}.sec2 .k-btn{width:auto}' +
          /* « Envoyer en c » read as a cut button: the row fades where it scrolls on (audit 2026-12-01). */
          '.sec2{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 40px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 40px),transparent)}' +
          ':host-context([dir="rtl"]) .sec2{-webkit-mask-image:linear-gradient(to left,#000 calc(100% - 40px),transparent);mask-image:linear-gradient(to left,#000 calc(100% - 40px),transparent)}' +
        '}' +
      '}'
  });

  /* ── <k-options> .item {name, price, groups:[{id, label, required, max,
     options:[{id, label, price, soldOut}]}]} ─────────────────────────────── */
  var KOptions = K.make({
    setup: function () {
      var self = this, R = this.shadowRoot;
      this.__pick = {}; this.__qty = 1;
      R.addEventListener('change', function (e) {
        var inp = e.target;
        if (!inp || !inp.name) return;
        var g = inp.name.slice(2), cur = self.__pick[g] || [];
        if (inp.type === 'radio') cur = [inp.value];
        else cur = inp.checked ? cur.concat(inp.value) : cur.filter(function (v) { return v !== inp.value; });
        self.__pick[g] = cur;
        if (inp.type === 'radio') K.haptic('Choose', K.gid('opt'), { trigger: 'tap' });
        self.paintFoot();
      });
      C.stepper.bind(R, function (id, dir) { if (dir) { self.__qty = Math.max(1, self.__qty + dir); self.render(); } });
      C.button.bind(R, function (el, g) {
        if (el.getAttribute('data-w') !== 'add') return;
        var note = self.$('textarea');
        self.emit('add', null, { choices: self.__pick, qty: self.__qty, note: note ? note.value : '', gestureId: g });
      }, '[data-w]');
    },
    missing: function () {
      var it = this.item || {}, pick = this.__pick;
      return (it.groups || []).filter(function (g) { return g.required && !(pick[g.id] && pick[g.id].length); })[0] || null;
    },
    total: function () {
      var it = this.item || {}, pick = this.__pick, c = cents(it.price);
      (it.groups || []).forEach(function (g) { (g.options || []).forEach(function (o) { if ((pick[g.id] || []).indexOf(o.id) >= 0) c += cents(o.price); }); });
      return fromCents(c * this.__qty);
    },
    paintFoot: function () {
      var ft = this.$('.ft');
      if (!ft) return;
      var miss = this.missing();
      ft.innerHTML = C.button.render({ variant: 'primary', size: 'L', full: true, id: 'add', attrs: ' data-w="add"', label: t('options.add', { amount: money(this.total()) }),
        disabled: !!miss, reason: miss ? t('options.missing', { group: miss.label }) : '' });
    },
    render: function () {
      var it = this.item || {}, pick = this.__pick;
      var groups = (it.groups || []).map(function (g) {
        var type = g.required && (g.max || 1) === 1 ? 'radio' : 'checkbox';
        return '<fieldset class="gp"><legend class="k-foot gl">' + esc(g.label) + ' · ' + th(g.required ? 'options.required' : 'options.optional', { n: g.max || 1 }) + '</legend>' +
          (g.options || []).map(function (o) {
            var on = (pick[g.id] || []).indexOf(o.id) >= 0;
            return '<label class="op' + (o.soldOut ? ' out' : '') + '"><input type="' + type + '" name="g-' + esc(g.id) + '" value="' + esc(o.id) + '"' + (on ? ' checked' : '') + (o.soldOut ? ' disabled' : '') + '>' +
              '<span class="k-body ol">' + esc(o.label) + '</span><span class="k-body k-num k-ink2">' + numHtml(o.soldOut ? t('menu.sold_out') : (o.price ? '+' + money(o.price) : '')) + '</span></label>';
          }).join('') + '</fieldset>';
      }).join('');
      this.shadowRoot.innerHTML = '<div class="o"><h2 class="k-heading ti">' + esc(it.name || '') + ' · <span class="k-num">' + numHtml(money(it.price || 0)) + '</span></h2>' + groups +
        '<label class="nt"><span class="k-foot k-ink2">' + th('options.note') + '</span><textarea class="k-body" rows="2"></textarea></label>' +
        C.stepper.render({ id: 'qty', value: this.__qty, min: 1, max: 99, label: it.name || '' }) + '<div class="ft"></div></div>';
      this.paintFoot();
    }
  });
  K.define('k-options', KOptions, {
    props: ['item'],
    css: C.button.css + C.stepper.css + ':host{display:block}.o{display:flex;flex-direction:column;gap:16px}.ti{margin:0}' +
      '.gp{border:0;margin:0;padding:0}.gl{font-weight:var(--k-fw-footnote-strong);padding:0;margin-block-end:4px}' +
      '.op{display:flex;align-items:center;gap:12px;min-height:52px;box-shadow:inset 0 -1px 0 var(--k-line)}.ol{flex:1}' +
      '.op input{width:22px;height:22px;accent-color:var(--k-accent);margin:0}.out .ol{color:var(--k-ink-3)}' +
      '.nt{display:flex;flex-direction:column;gap:4px}textarea{border:0;border-radius:var(--k-r-1);background-color:var(--k-surface-2);color:var(--k-ink-1);padding:10px 12px;resize:vertical}'
  });

  /* ── <k-pay form state> .pay {bill, due, method, tipPct, received, noTip, offer} ──
     noTip: no tip row, for a till whose sale record carries no tip.
     offer: a fourth method, « Offert » (a manager's code, 0 MAD, the stock still
     counted), for a till that records it (pos-autre.js, pos-sale.js).
     form: 'caps' (iPad pane) | 'flush' (phone sheet).
     order {label, meta, lines, cuts, total}: what is being paid. The compact form goes
     by steps (owner, 26 Dec 2026): the methods, with the order in the right column;
     cash puts the keypad in its place, any other method keeps it over the confirm.
     Words come from the host; lines are the bill's own (name, qty, mods, price,
     was, offer, tag); cuts are its discount, promotion and service rows. */
  function orderCard(o) {
    if (!o || !o.lines || !o.lines.length) return '';
    var row = function (l) {
      var gift = l.offer && l.offer.on, was = gift ? l.offer.was : l.was;
      return '<li class="ol"><span class="k-callout k-num oq">' + esc(l.qty) + '×</span><span class="on"><span class="k-body">' + esc(l.name) + '</span>' +
        (l.mods || []).map(function (m) { return '<span class="k-foot k-ink2">' + esc(m) + '</span>'; }).join('') + '</span>' +
        '<span class="k-body k-num op">' + (was ? '<s class="k-ink2">' + numHtml(money(was)) + '</s> ' : '') + (gift ? esc(l.offer.tag || '') : l.tag && !cents(l.price) ? esc(l.tag) : numHtml(money(l.price))) + '</span></li>';
    };
    var cut = function (c) { return c && cents(c.amount) ? '<div class="ot k-body"><span class="k-ink2">' + esc(c.label) + '</span><span class="k-num">' + numHtml(K.fmt() ? K.fmt().signedMoney(c.amount, 2) : c.amount) + '</span></div>' : ''; };
    return '<section class="ord" aria-label="' + esc(o.label || '') + '"><header class="oh"><h3 class="k-heading">' + esc(o.label || '') + '</h3>' + (o.meta ? '<span class="k-foot k-ink2">' + esc(o.meta) + '</span>' : '') + '</header>' +
      '<ul class="os" tabindex="0">' + o.lines.map(row).join('') + '</ul>' +
      '<footer class="of">' + (o.cuts || []).map(cut).join('') + '<div class="ot"><span class="k-body k-ink2">' + th('bill.total') + '</span><span class="k-heading k-num">' + numHtml(money(o.total || 0)) + '</span></div></footer></section>';
  }
  var TIPS = [0, 5, 10, 15];
  var KPay = K.make({
    setup: function () {
      var self = this, R = this.shadowRoot;
      this.__recv = ''; this.__tipText = ''; this.__tipEntry = false;
      K.tap(R, '[data-method]', function (el, e, g) {
        var m = el.getAttribute('data-method');
        if (self.p().method === m) return;               /* the row already chosen fires nothing */
        K.haptic('Choose', g, { trigger: 'tap' });
        self.p().method = m;
        self.render();
        self.emit('method', m, { gestureId: g });
      });
      K.tap(R, '[data-tip]', function (el, e, g) { self.openTip(el, g); });
      K.tap(R, '[data-client]', function (el, e, g) { self.emit('client', null, { gestureId: g }); });
      K.tap(R, '[data-reward]', function (el, e, g) { self.emit('reward', null, { gestureId: g }); });
      C.chip.bind(R, function (v, g) { self.__recv = String(v); self.render(); self.emit('quick', v, { gestureId: g }); });
      C.keypad.bind(R, function (id, key, g) {
        var tip = self.__tipEntry;
        var res = C.keypad.input(tip ? self.__tipText : self.__recv, key, { decimals: tip ? 1 : 2, maxInt: tip ? 3 : 7 });
        if (tip && res.ok && C.keypad.value(res.text) > 100) res.ok = false;
        if (!res.ok) { var d = self.$('.disp'); if (d && key !== 'del') { d.classList.remove('k-shake'); void d.offsetWidth; d.classList.add('k-shake'); } return; }
        if (tip) self.__tipText = res.text; else self.__recv = res.text;
        self.paint();
      });
      C.button.bind(R, function (el, g) {
        var w = el.getAttribute('data-w');
        if (w === 'confirm') {
          self.__gat = K.now(); self.__gid = g;
          self.emit('confirm', self.p().method, { amount: self.p().due, tip: self.tip(), received: self.p().method === 'cash' ? self.recv() : null, gestureId: g });
        } else if (w === 'leave') {                     /* the header's Back: out of the payment (§18.3) */
          self.__tipEntry = false;
          self.emit('leave', null, { gestureId: g });
        } else if (w === 'back') {
          if (self.__tipEntry) { self.__tipEntry = false; self.render(); return; }
          self.p().method = null; self.render(); self.emit('back', null, { gestureId: g });
        } else if (w === 'tip-done') {
          self.__tipEntry = false; self.p().tipPct = Math.min(100, C.keypad.value(self.__tipText)); self.render();
          self.emit('tip', null, { pct: self.p().tipPct, gestureId: g });
        }
      }, '[data-w]');
    },
    p: function () { return this.__pay || (this.__pay = {}); },
    tip: function () { var p = this.p(); if (p.noTip) return 0; return fromCents(Math.round(cents(p.due) * (p.tipPct || 0) / 100)); },
    owed: function () { return fromCents(cents(this.p().due) + cents(this.tip())); },
    /* Cash received starts at the exact amount owed, as the shipped cash modal
       does (#cash-received = total): the cashier confirms at once, and types
       or picks a note only when the customer hands over more. */
    recv: function () { return this.__recv === '' ? this.owed() : C.keypad.value(this.__recv); },
    openTip: function (row, g) {
      var self = this, p = this.p();
      var pop = this.__pop;
      if (!pop) {
        pop = this.__pop = doc.createElement('k-popover');
        pop.appendChild(doc.createElement('k-list'));
        doc.body.appendChild(pop);
        pop.addEventListener('kiwi:action', function (e) {
          var d = e.detail || {};
          if (d.action !== 'k.list.select') return;
          e.stopPropagation();
          pop.removeAttribute('open');
          if (d.id === 'other') { self.__tipEntry = true; self.__tipText = ''; self.render(); return; }
          self.p().tipPct = Number(d.id);
          self.render();
          self.emit('tip', null, { pct: self.p().tipPct, gestureId: d.value && d.value.gestureId });
        });
      }
      pop.setAttribute('heading', t('pay.tip'));
      var cur = p.tipPct || 0;
      pop.querySelector('k-list').rows = TIPS.map(function (pct) {
        return { id: String(pct), radio: true, selected: cur === pct, title: pct ? t('pay.tip.pct', { pct: pctText(pct), amount: money(fromCents(Math.round(cents(p.due) * pct / 100))) }) : t('pay.tip.none') };
      }).concat([{ id: 'other', title: t('pay.tip.other'), trailing: 'chevron' }]);
      pop.anchor = row;
      pop.setAttribute('open', '');
      this.emit('tip-open', null, { gestureId: g });
    },
    /* The paid moment: the frame the local record exists (§10.26). */
    paid: function () {
      K.haptic('Paid', this.__gid || K.gid('paid'), { trigger: 'local-record' });
      this.setAttribute('state', 'paid');
    },
    notRecorded: function () {
      this.setAttribute('state', 'not-recorded');
      K.haptic('Failed', this.__gid || K.gid('pay'), { trigger: 'response', gestureAt: this.__gat || K.now() });
    },
    paint: function () {
      var p = this.p(), d = this.$('.disp'), ch = this.$('.chg'), ft = this.$('.pri');
      if (this.__tipEntry) {
        if (d) d.innerHTML = '<span class="k-foot k-ink2">' + th('pay.tip.other_title') + '</span><span class="k-heading k-num">' + esc(this.__tipText || '0') + ' %</span>';
        return;
      }
      var recv = this.recv(), owed = this.owed();
      if (d) d.innerHTML = '<span class="k-heading k-num">' + th('pay.received', { amount: money(recv) }) + '</span>';
      /* The word and its figure apart: at the two ends of their line in the compact form. */
      if (ch) ch.innerHTML = recv >= owed ? t('pay.change', { amount: '\u0001' }).replace(/[\u2066-\u2069]/g, '').split('\u0001').map(function (w) { return w.trim() ? '<span>' + esc(w.trim()) + '</span>' : ''; }).join(' <span class="cv">' + numHtml(money(fromCents(cents(recv) - cents(owed)))) + '</span> ').trim() : '';
      /* Change to hand back reads in the accent ink, the one figure the cashier acts on (UI pass, 2026-12-06). */
      if (ch) ch.classList.toggle('due', recv > owed);
      if (ft) ft.innerHTML = C.button.render({ variant: 'primary', size: 'L', full: true, id: 'cf', attrs: ' data-w="confirm"', label: t('pay.cash.confirm'),
        disabled: recv < owed, reason: recv < owed ? t('pay.cash.short', { amount: money(owed) }) : '', error: this.str('state') === 'not-recorded' ? t('pay.not_recorded') : '' });
      if (ft) { var cb = ft.querySelector('[data-w=confirm]'); if (cb) cb.insertAdjacentHTML('beforeend', '<kbd class="keyhint" aria-hidden="true">↵</kbd>'); }
    },
    render: function () {
      var p = this.p(), st = this.str('state'), form = this.str('form', 'caps');
      /* §18.3 height forms (layout.js paymentForm): regular is one stack in the
         bill pane; compact puts the summary over the menu pane and the keys in
         the bill pane; compact-short does the same on 56-tall keys. */
      var lay = this.str('layout', 'regular'), cmp = lay === 'compact' || lay === 'compact-short';
      var tip = this.tip(), owed = this.owed();
      var tipVal = p.tipPct ? t('pay.tip.pct', { pct: pctText(p.tipPct), amount: money(tip) }) : t('pay.tip.none');
      var methods = ['cash', 'card', 'other'].concat(p.offer ? ['offer'] : []).map(function (m) {
        var on = p.method === m;
        return '<button type="button" class="mt k-body" role="radio" aria-checked="' + on + '" tabindex="' + (on || (!p.method && m === 'cash') ? 0 : -1) + '" data-method="' + m + '">' +
          icon(m === 'cash' ? 'payments' : m === 'card' ? 'credit_card' : m === 'offer' ? 'redeem' : 'account_balance_wallet', 24) + '<span>' + th('pay.' + m) + '</span>' + (m === 'cash' || m === 'card' ? '<kbd class="keyhint" aria-hidden="true">' + (m === 'cash' ? 'F2' : 'F3') + '</kbd>' : '') + '</button>';
      }).join('');
      var lower = '';
      if (this.__tipEntry || p.method === 'cash') {
        var chips = this.__tipEntry ? '<div class="chips" aria-hidden="true"></div>' : C.chip.group({ label: t('pay.received', { amount: '' }), options: [{ value: String(owed), label: t('pay.exact'), ariaLabel: t('pay.exact_a11y', { amount: money(owed) }) }]
          .concat(roundUps(owed, lay === 'compact' ? 3 : 2).map(function (v) { return { value: String(v), label: money(v) }; })), value: this.__recv === '' ? String(owed) : this.__recv });
        /* Compact: keys of 56 at the foot, over Valider, and the change above
           them, so the last thing read is the money to hand back. */
        var pad = C.keypad.render({ form: form, short: cmp, label: t('pay.cash') }), chg = '<p class="k-heading k-num chg" aria-live="polite"></p>';
        lower = '<div class="cash"><div class="disp" aria-live="polite"></div>' + chips + (cmp ? chg + pad : pad + chg) +
          (this.__tipEntry ? C.button.render({ variant: 'primary', size: 'L', full: true, id: 'td', attrs: ' data-w="tip-done"', label: t('action.done') }) : '<div class="pri"></div>') + '</div>';
      } else if (p.method) {
        /* Beside the menu the methods stay in view, so no Back here: another method is one tap away. */
        lower = (cmp ? orderCard(p.order) : '') + '<div class="card"><p class="k-body">' + (p.method === 'offer' ? th('pay.offer.body') : th(p.method === 'other' ? 'pay.other.body' : 'pay.card.body', { amount: money(owed) })) + '</p>' +
          C.button.render({ variant: 'primary', size: 'L', full: true, id: 'cf', attrs: ' data-w="confirm"', label: t(p.method === 'card' ? 'pay.card.confirm' : p.method === 'offer' ? 'pay.offer.confirm' : p.method === 'other' ? 'pay.other.confirm' : 'pay.cash.confirm'),
            error: st === 'not-recorded' ? t('pay.not_recorded') : '' }) +
          (cmp ? '' : C.button.render({ label: t('action.back'), full: true, id: 'bk', attrs: ' data-w="back"' })) + '</div>';
      } else if (cmp) {
        /* Compact, no method yet: the keys column said nothing at all, half the
           screen blank (owner, 2026-10-24). It says what comes next. */
        var ord = orderCard(p.order);
        lower = ord + '<div class="pick' + (ord ? ' hint' : '') + '">' + (ord ? '' : icon('payments', 32)) + '<p class="k-callout k-ink2">' + th('pay.pick') + '</p></div>';
      }
      var summary =
        '<div class="hd">' + C.button.render({ variant: 'icon', icon: 'chevron_left', label: t('action.back'), id: 'lv', attrs: ' data-w="leave"', disabled: st === 'paid' }) +
        '<h2 class="k-heading ti">' + th('pay.title', { bill: p.bill || '' }) + '</h2></div>' +
        '<div class="kf"><span class="k-foot k-ink2">' + th('pay.amount_due') + '</span>' +
        '<span class="k-title k-num" data-key-figure>' + numHtml(money(owed)) + '</span>' +
        '<span class="k-foot k-ink2 brk">' + (tip ? '<span data-k-part>' + th('pay.tip_breakdown', { bill: money(p.due), tip: money(tip) }) + '</span>' : '') + '</span></div>' +
        (p.client ? '<button type="button" class="row k-body" data-client><span>' + esc(p.client) + '</span>' + icon('chevron_right', 20, 'k-mir k-ink2') + '</button>' : '') +
        (p.reward ? '<button type="button" class="row k-body" data-reward><span>' + esc(p.reward) + '</span>' + icon('chevron_right', 20, 'k-mir k-ink2') + '</button>' : '') +
        (p.noTip ? '' : '<button type="button" class="row k-body" data-tip aria-haspopup="dialog"><span>' + th('pay.tip') + '</span><span class="k-ink2 tv">' + esc(tipVal) + '</span>' + icon('chevron_right', 20, 'k-mir k-ink2') + '</button>') +
        (this.__tipEntry ? '' : '<div class="ms" role="radiogroup" aria-label="' + esc(t('pay.title', { bill: p.bill || '' })) + '">' + methods + '</div>');
      /* The paid moment's line (§10.26): .pay.note, set by the host from the
         till's own save — sync.saved_here, or sync.screen_only in warning ink. */
      var paid = st === 'paid' ? '<p class="k-title paid" role="status">' + icon('task_alt', 32) + th('pay.paid') + '</p>' +
        (p.note ? '<p class="k-foot nt' + (p.noteTone === 'warning' ? ' wn' : ' k-ink2') + '">' + (p.noteTone === 'warning' ? icon('warning', 16) : '') + esc(p.note) + '</p>' : '') : '';
      /* Compact: the two columns are one group named by pay.title, read
         summary first (§18.3). */
      this.shadowRoot.innerHTML = cmp
        ? '<div class="pay cmp' + (st === 'paid' ? ' done' : '') + '" role="group" aria-label="' + esc(t('pay.title', { bill: p.bill || '' })) + '">' +
          '<div class="main"><div class="sum">' + summary + paid + '</div></div><div class="keys">' + lower + '</div></div>'
        : '<div class="pay' + (st === 'paid' ? ' done' : '') + '">' + summary + lower + paid + '</div>';
      this.paint();
      [['[data-w=confirm]','↵']].forEach(function (x) { var b = this.shadowRoot.querySelector(x[0]); if (b && !b.querySelector('.keyhint')) b.insertAdjacentHTML('beforeend', '<kbd class="keyhint" aria-hidden="true">' + x[1] + '</kbd>'); }, this);
    }
  });
  K.define('k-pay', KPay, {
    attrs: ['form', 'state', 'layout'], props: ['pay'],
    css: C.button.css + C.chip.css + C.keypad.css + ':host{display:block}' +
      '.keyhint{display:none}:host-context(html.kiwi-hw-keys) .keyhint{display:inline-flex;align-items:center;margin-inline-start:auto;font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:inherit;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:6px;padding:3px 6px;opacity:.65;pointer-events:none}[data-w=split] .keyhint{margin-inline-start:10px}[data-w=confirm] .keyhint{position:absolute;inset-inline-end:18px;top:50%;transform:translateY(-50%);margin:0;font-size:13px;padding:2px 7px}.mt,[data-w=confirm],[data-w=leave]{position:relative}@media print,(max-width:599px){:host-context(html.kiwi-hw-keys) .keyhint{display:none}}' +
      '.pay{display:flex;flex-direction:column;gap:12px;min-height:100%}.ti{margin:0}.hd{display:flex;align-items:center;gap:4px;margin-inline-start:-12px}' +
      /* the primary pinned to the column's foot, as the bill's is (§18.3) */
      '.cash{flex:1}.pri{margin-block-start:auto}' +
      /* When the column scrolls (the bill as a sheet: a phone, an iPad held
         upright), the confirm stays in view at its foot instead of waiting
         below the keypad (2026-10-25). Where it all fits, nothing moves. */
      /* Sticky cannot leave its parent: inside .cash it stayed under the
         methods until the cash block itself was scrolled up. Here .cash only
         groups, so the column is the parent and the confirm rests at its foot
         from the first frame. */
      '.pay:not(.cmp) .cash{display:contents}' +
      /* A phone upright: tip, three methods, the change chips, four rows of keys and Valider ran 126 past an
         844 screen, so 7 8 9 and 0 waited under Valider (audit 2026-12-01). Rows of 52 there; the keys are 56 (keypad.js). */
      '@media (max-width:767.98px) and (min-height:501px){.pay:not(.cmp) :is(.mt,.row){min-height:52px}.pay:not(.cmp){gap:8px}.pay:not(.cmp) .brk:empty{display:none}}' +
      /* Its ground runs down over the pane's own bottom padding (kit.css
         --k-pane-pad-end), so no key shows through under the hint line. */
      '.pay:not(.cmp) .pri:not(:empty){position:sticky;bottom:calc(-1 * var(--k-pane-pad-end,0px));z-index:1;margin-block:-12px calc(-1 * var(--k-pane-pad-end,0px));padding-block:12px var(--k-pane-pad-end,0px);background-color:var(--k-bg)}' +
      /* Its top edge was a hard cut: a method card scrolled under it read as
         broken, its border sliced flat (2026-11-30). The ground now fades in
         over 20 above the button, and the 8 more before it keep the last
         key clear of the fade at the end of the scroll. */
      '.pay:not(.cmp) .pri:not(:empty){margin-block-start:8px}' +
      '.pay:not(.cmp) .pri:not(:empty)::before{content:"";position:absolute;inset-inline:0;bottom:100%;height:20px;pointer-events:none;background:linear-gradient(to bottom,transparent,var(--k-bg))}' +
      /* The header (back, title) stays put when the payment scrolls: on a
         phone, choosing Espèces scrolls the keypad into view and took the
         only way back off the top with it (QA, 2026-12-02). */
      '.pay:not(.cmp) .hd{position:sticky;top:0;z-index:2;background-color:var(--k-bg);box-shadow:0 -32px 0 0 var(--k-bg),0 8px 8px -8px var(--k-bg)}' +
      /* and what scrolls into view (a focused key, a chip) stops above it:
         the button, its hint line and the pane's 24 below (2026-10-25) */
      ':host(:not([layout])){scroll-padding-block-end:calc(96px + var(--k-pane-pad-end,0px))}' +
      /* On an iPad the card fills its room; on a wider screen the same 640 looked
         lost. Everything grows with the screen instead (owner, 26 Dec 2026): --z
         for the type, the rows and the figures, --zk for the keys, which stay smaller. */
      ':host([layout]){container-type:size}.cmp{--z:1;--zk:1;--col:min(var(--k-pay-keys,432px),400px);display:grid;grid-template-columns:minmax(0,1fr) var(--col);gap:0;height:100%;min-height:0}' +
      '@container (min-width:1200px) and (min-height:700px){.cmp{--z:1.1;--zk:1.06;--col:420px}}@container (min-width:1300px) and (min-height:770px){.cmp{--z:1.25;--zk:1.14;--col:480px}}@container (min-width:1700px) and (min-height:880px){.cmp{--z:1.45;--zk:1.28;--col:580px}}' +
      '.cmp>*{' + [['title', 1.75], ['heading', 1.25], ['body', 1.0625], ['callout', 0.9375], ['footnote', 0.8125]].map(function (v) { return '--k-fs-' + v[0] + ':calc(' + v[1] + 'rem*var(--type-scale,1)*var(--z));'; }).join('') + '}' +
      '.cmp .row,.cmp .mt{min-height:calc(64px*var(--z));padding-inline:calc(16px*var(--z));gap:calc(12px*var(--z))}.cmp .row svg,.cmp .mt svg{width:calc(24px*var(--z));height:calc(24px*var(--z))}.cmp .row svg{width:calc(20px*var(--z));height:calc(20px*var(--z))}' +
      '.cmp .k-kp__k{height:calc(56px*var(--zk))}.cmp .k-chip{min-height:calc(44px*var(--zk))}.cmp .pri .k-btn,.cmp .card .k-btn{min-height:calc(56px*var(--zk))}' +
      /* The step's own card, in the middle of the room beside the column. */
      '.cmp .main{min-width:0;min-height:0;overflow-y:auto;display:grid;align-items:safe center;justify-items:center;padding:24px;box-sizing:border-box}' +
      '.cmp .sum{box-sizing:border-box;width:100%;max-width:calc(640px*var(--z));padding:calc(16px*var(--z)) calc(24px*var(--z)) calc(24px*var(--z));display:flex;flex-direction:column;gap:12px;background-color:var(--k-surface-1);border-radius:var(--k-r-3)}' +
      '.ord{flex:1;display:flex;flex-direction:column;min-height:0}.oh{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding-block-end:8px}.oh h3{margin:0}' +
      '.os{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none}.os:focus-visible{outline:none;box-shadow:inset 0 0 0 var(--k-focus-w) var(--k-focus)}' +
      '.ol{display:flex;align-items:baseline;gap:12px;padding-block:calc(12px*var(--z,1))}.ol+.ol{border-block-start:1px solid var(--k-line)}.oq{min-width:calc(28px*var(--z,1));color:var(--k-ink-2)}.on{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}.op{white-space:nowrap}' +
      '.of{padding-block:12px 16px;border-block-start:1px solid var(--k-line);display:flex;flex-direction:column;gap:6px}.ot{display:flex;align-items:baseline;justify-content:space-between;gap:12px}' +
      '.cmp .sum .row,.cmp .sum .mt{background-color:var(--k-bg)}' +
      '.cmp .keys{display:flex;flex-direction:column;min-height:0;padding:24px 24px 52px;background-color:var(--k-surface-1);border-inline-start:1px solid var(--k-line)}' +
      '.cmp .card:first-child{flex:1}.cmp .pick.hint{flex:none;min-height:56px;padding:0}.cmp .pick.hint p{max-width:none}.cmp .k-kp{margin-block-start:auto}.cmp .pri{margin-block-start:0}' +
      '.cmp .chg{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:calc(64px*var(--z));box-sizing:border-box;padding-inline:16px;border-radius:var(--k-r-2);background-color:var(--k-bg);color:var(--k-ink-2)}.cmp .chg:empty{visibility:hidden}' +
      '.cmp .chg.due{color:var(--k-accent-ink);background-color:color-mix(in srgb,var(--k-accent) 12%,var(--k-surface-1));}.cmp .chg.due .cv{font-size:calc(28px*var(--z));letter-spacing:-.02em}' +
      '.cmp .k-chip{flex:1 1 auto;padding-inline:10px;white-space:nowrap}:host([layout="compact"]) .cmp .k-chips:has(>:nth-child(4)){display:grid;grid-template-columns:1fr 1fr}:host([layout="compact-short"]) .cmp .chg{min-height:26px;padding:0;background:none}:host([layout="compact-short"]) .cmp .cash{gap:8px}:host([layout="compact-short"]) .cmp .chg.due .cv{font-size:inherit}' +
      '.pick{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding-inline:24px}.pick p{margin:0;max-width:240px}.pick svg{color:var(--k-ink-3)}' +
      '.kf{display:flex;flex-direction:column}.brk{min-height:18px}' +
      '.row,.mt{display:flex;align-items:center;gap:12px;min-height:64px;padding-inline:16px;border-radius:var(--k-r-2);background-color:var(--k-surface-1);color:var(--k-ink-1);text-align:start}' +
      '.row span:first-child{flex:1}.ms{display:flex;flex-direction:column;gap:8px}' +
      '.mt[aria-checked="true"]{background-color:var(--k-select);box-shadow:inset 0 0 0 var(--k-select-edge-w) var(--k-accent)}' +
      '.cash,.card{display:flex;flex-direction:column;gap:12px}.disp{display:flex;flex-direction:column;min-height:32px}.chips{min-height:44px}.chg{margin:0;min-height:26px}.chg.due{color:var(--k-accent-ink)}' +
      '.done .ms,.done .cash,.done .card{visibility:hidden}' +
      /* One column (phone, upright iPad): the hidden keypad kept its room, so
         « Payé » and the change to hand back sat below it, off the screen
         under the home indicator, for the 4 s they show (final phone audit,
         2026-12-02, a split share paid 50 for 38,34). They follow the amount. */
      '.done:not(.cmp) .ms,.done:not(.cmp) .cash,.done:not(.cmp) .card{display:none}.paid{display:flex;align-items:center;gap:8px;color:var(--k-accent-ink);margin:0}' +
      '.nt{display:flex;align-items:center;gap:6px;margin:0;max-width:272px}.nt.wn{color:var(--k-warning);font-weight:var(--k-fw-footnote-strong)}'
  });

  /* ── <k-cash-count mode tolerance start optional> .count {opening, cashSales, refundsCash,
     cashTips, cashDeliveries, cashIn, cashOut, handoverGap, lastFloat, meta, day} .cardKiwi ─────────────
     start="total" (the boutique's close, 2026-12-24): the drawer's total is
     typed first, as an opening does; note by note stays one tap away.
     start="notes" (the restaurant's close): the notes first, the typed total
     one tap away. Without it « enter-total » is left to the host.
     optional: the count and the card total may both be left out, and the
     button says so (« Continuer sans compter »): a close never waits.
     count.day: a link to the day in detail, emitted as k.cash-count.day.
     A line the shop does not have (no tips, no deliveries) is not drawn.
     handoverGap: the signed gaps of the shift's handovers, carried into the
     expected cash like the movement sheet, the close and the Z do. 
     cardKiwi, when the host sets it on a close: after the cash, a second step
     asks the card total printed on the terminal's Z, beside Kiwi's own (owner,
     2026-10-14). Outside tolerance a reason is offered (GAP_REASONS), never
     required: a gap must not stop a close (owner, 2026-11-22); the next
     opening and the owner's briefing report it. */
  var GAP_REASONS = [['counting', 'count.reason.counting'], ['change', 'count.reason.change'], ['unrecorded', 'count.reason.unrecorded'], ['other', 'reason.other']];
  var NOTES = [200, 100, 50, 20], COINS = [10, 5, 2, 1, 0.5, 0.2, 0.1];
  var KCashCount = K.make({
    setup: function () {
      var self = this, R = this.shadowRoot;
      this.__n = {}; this.__sel = null; this.__any = false; this.__reason = null; this.__stage = 'cash'; this.__card = '';
      /* An opening types its total on the keypad (owner, 2026-10-16): counting
         the drawer note by note is the second way in, not the first. */
      this.__amt = ''; this.__detail = null; this.__calm = true;
      /* On a phone the keypad stays at the sheet's foot: « Suivant » walked the
         highlight under it from the fourth row on (audit 10). Scroll just enough. */
      function reveal() {
        var on = R.querySelector('.dr.on'), kp = R.querySelector('.kp');
        if (!on || !kp || getComputedStyle(kp).position !== 'sticky') return;
        var over = on.getBoundingClientRect().bottom - kp.getBoundingClientRect().top + 8;
        if (over > 0) scrolls(function (n) { n.scrollTop += over; });
      }
      /* The sheet (or page) that scrolls around the count. */
      function scrolls(fn) {
        for (var n = self; n; n = n.parentNode && n.parentNode.host ? n.parentNode.host : (n.assignedSlot || n.parentNode)) {
          if (n.nodeType === 1 && n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY)) { fn(n); return; }
        }
      }
      /* Another view starts at its title: on a phone it opened scrolled halfway down. */
      function turn() { self.render(); scrolls(function (n) { n.scrollTop = 0; }); }
      K.tap(R, '[data-denom]', function (el) {
        self.__sel = el.getAttribute('data-denom');
        self.__typed = false;
        self.render();
        var b = self.$('[data-denom="' + self.__sel + '"]'); if (b) b.focus();
      });
      C.keypad.bind(R, function (id, key) {
        if (self.__stage === 'card') {
          var rc = C.keypad.input(self.__card, key, { decimals: 2, maxInt: 7 });
          if (!rc.ok && key !== 'del') return;
          self.__card = rc.text; self.render(); return;
        }
        if (self.totalMode()) {
          var ra = C.keypad.input(self.__amt, key, { decimals: 2, maxInt: 7 });
          if (!ra.ok && key !== 'del') return;
          self.__amt = ra.text;
          self.__total = ra.text === '' ? null : C.keypad.value(ra.text);
          self.__any = ra.text !== '';
          self.settle(); self.render(); return;
        }
        var all = NOTES.concat(COINS).map(String);
        if (self.__sel == null) self.__sel = all[0];
        if (key === 'next') { var i = all.indexOf(self.__sel); self.__sel = all[Math.min(all.length - 1, i + 1)]; self.__typed = false; self.render(); reveal(); return; }
        var cur = self.__typed ? String(self.__n[self.__sel] || '') : '';
        var res = C.keypad.input(cur, key, { decimals: 0, maxInt: 4 });
        if (!res.ok && key !== 'del') return;
        self.__typed = true;
        self.__total = null;                 /* a row typed after "Last float" counts the rows */
        self.__n[self.__sel] = res.text ? parseInt(res.text, 10) : 0;
        self.__any = true;
        self.render();
      }, { keys: true });
      C.chip.bind(R, function (v, g, mode, el) {
        if (el && el.closest && el.closest('[data-reasons]')) { self.__reason = v; self.render(); return; }
        if (v === 'same') { self.__total = self.c().lastFloat; self.__amt = String(self.__total); self.__any = true; self.render(); }
      });
      C.button.bind(R, function (el, g) {
        if (el.getAttribute('data-w') === 'commit') {
          var closing = self.str('mode', 'close') !== 'open';
          if (closing && self.__stage === 'cash' && self.cardKiwi != null) { self.__stage = 'card'; turn(); return; }
          self.__gid = g;
          self.emit(closing ? 'close' : 'open', null, { counts: self.__n, counted: self.__any || !self.lax() ? self.counted() : null, difference: self.blind() ? null : self.diff(),
            reason: self.outside() ? self.__reason : null, cardTotal: self.__stage === 'card' && !self.unchecked() ? C.keypad.value(self.__card) : null, gestureId: g });
        } else if (el.getAttribute('data-w') === 'card-back') { self.__stage = 'cash'; turn();
        } else if (el.getAttribute('data-w') === 'enter-total') {
          /* On an opening the kit holds both ways itself; on a close the host
             still opens its shipped total box. */
          if (self.typesTotal()) {
            /* What was counted comes back as the typed figure, editable. */
            var c = self.counted();
            self.__amt = self.__any && c ? String(c) : '';
            self.__total = self.__amt === '' ? null : c;
            self.__detail = false; turn(); return;
          }
          self.emit('enter-total', null, { gestureId: g });
        } else if (el.getAttribute('data-w') === 'by-denom') { self.__detail = true; turn();
        } else if (el.getAttribute('data-w') === 'day') { self.emit('day', null, { counted: self.__any ? self.counted() : null, gestureId: g }); }
      }, '[data-w]');
    },
    c: function () { return this.__count || (this.__count = {}); },
    /* An opening, and a close that asked for it, type one amount on the
       keypad first: no rows. */
    typesTotal: function () { return this.str('mode', 'close') === 'open' || this.str('start', '') !== ''; },
    totalMode: function () { return this.typesTotal() && !(this.__detail == null ? this.str('start', '') === 'notes' : this.__detail); },
    lax: function () { return this.str('mode', 'close') !== 'open' && this.hasAttribute('optional'); },
    /* A blind close (God mode › blindCount): the person counts and types what
       they found. What Kiwi expects, the difference and its reasons are never
       written here, not even in the page (assets/caisse/blind-count.js). */
    blind: function () { return this.str('mode', 'close') !== 'open' && this.hasAttribute('blind'); },
    /* A card total nobody typed while Kiwi took cards: not checked, never « 0 ». */
    unchecked: function () { return this.lax() && this.__card === '' && cents(this.cardKiwi) !== 0; },
    /* The reasons wait for the last key: a figure half typed is always far
       from the expected one, and the chips jumped in and out at each digit. */
    settle: function () {
      var self = this;
      this.__calm = false; clearTimeout(this.__st);
      this.__st = setTimeout(function () { self.__calm = true; if (self.isConnected && self.__stage === 'cash' && self.totalMode()) self.render(); }, 700);
    },
    counted: function () {
      if (this.__total != null) return this.__total;
      var n = this.__n, c = 0;
      Object.keys(n).forEach(function (d) { c += Math.round(Number(d) * 100) * (n[d] || 0); });
      return fromCents(c);
    },
    expected: function () {
      var s = this.c();
      return fromCents(cents(s.opening) + cents(s.cashSales) + cents(s.cashTips) + cents(s.cashDeliveries) + cents(s.cashIn) - cents(s.cashOut) + cents(s.handoverGap));
    },
    diff: function () { return fromCents(cents(this.counted()) - cents(this.expected())); },
    tol: function () { return Number(this.str('tolerance', '20')) || 20; },
    /* A close whose difference is beyond the tolerance is offered a reason. */
    outside: function () { return this.str('mode', 'close') !== 'open' && !this.blind() && this.__any && Math.abs(this.diff()) > this.tol(); },
    /* One Paid on the frame the close is committed; Commit for the opening
       float's local write (§15.3). */
    committed: function () {
      var open = this.str('mode', 'close') === 'open';
      K.haptic(open ? 'Commit' : 'Paid', this.__gid || K.gid('count'), { trigger: 'local-record' });
    },
    /* What should be in the drawer, line by line. */
    drawer: function (always) {
      var s = this.c();
      var part = function (key, v, sign) {   /* no sign: always said (float, sales); an in, an out or a tip of 0 says nothing and hid the coins */
        return sign && !cents(v) ? '' : '<div class="sl" data-k-part><span class="k-body k-ink2">' + th(key) + '</span><span class="k-body k-num">' + numHtml((sign || '') + money(v)) + '</span></div>';
      };
      return part('count.opening_float', s.opening || 0) + (cents(s.cashSales) ? part('count.cash_sales', s.cashSales, '+ ') : part('count.cash_sales', 0)) +
        (s.refundsCash ? '<p class="k-foot k-ink2 sub">' + th('count.cash_refunds_sub', { amount: money(s.refundsCash) }) + '</p>' : '') +
        part('count.cash_tips', s.cashTips, '+ ') + part('count.delivery_cash', s.cashDeliveries, '+ ') +
        part('count.cash_in', s.cashIn, '+ ') + part('count.cash_out', s.cashOut, '− ') +
        (cents(s.handoverGap) ? part('count.handover_gap', Math.abs(s.handoverGap), s.handoverGap < 0 ? '− ' : '+ ') : '') +
        '<div class="sl ex"' + (this.__any || always ? '' : ' style="visibility:hidden"') + '><span class="k-body">' + th('count.expected') + '</span><span class="k-heading k-num" data-k-total>' + numHtml(money(this.expected())) + '</span></div>';
    },
    gapTone: function () { var a = Math.abs(this.diff()), tol = this.tol(); return !this.__any || this.blind() || a <= tol ? 'neutral' : (a > 5 * tol ? 'danger' : 'warning'); },
    reasons: function () {
      return this.outside() ? '<div class="rs" data-reasons><p class="k-callout rq">' + th('count.reason') + '</p>' +
        C.chip.group({ options: GAP_REASONS.map(function (r) { return { value: r[0], label: t(r[1]) }; }), value: this.__reason, label: t('count.reason') }) + '</div>' : '';
    },
    dayLink: function () { return this.c().day && !this.blind() ? C.button.render({ variant: 'plain', label: t('count.day_detail'), id: 'dy', attrs: ' data-w="day"' }) : ''; },
    /* « Clôturer » only where it closes: with the card step still to come, the
       button continues. */
    commitBtn: function (ready, why) {
      var on = this.cardKiwi != null && this.__stage === 'cash', lax = this.lax() && !ready;
      return C.button.render({ variant: lax ? 'secondary' : 'primary', size: 'L', full: true, id: 'cm', attrs: ' data-w="commit"',
        label: t(lax ? (this.__stage === 'card' ? 'count.close_unchecked' : on ? 'count.skip' : 'count.close_uncounted') : on ? 'count.continue' : 'count.close'),
        disabled: !ready && !lax, reason: !ready && !lax ? why : '' });
    },
    render: function () {
      var self = this, s = this.c(), open = this.str('mode', 'close') === 'open', f = F();
      if (this.__stage === 'card') { this.renderCard(); return; }
      if (this.totalMode()) { if (open) this.renderTotal(); else this.renderTotalClose(); return; }
      var row = function (d) {
        var n = self.__n[d] || 0, sub = fromCents(Math.round(d * 100) * n), lab = money(d);
        var on = String(d) === self.__sel;
        return '<li class="dr' + (on ? ' on' : '') + '"><span class="k-body dl">' + th('count.denom', { value: lab }) + '</span>' +
          '<button type="button" class="cnt k-body k-num' + (n ? '' : ' z') + '" data-denom="' + d + '" aria-pressed="' + on + '" aria-label="' + esc(t('count.row_a11y', { denomination: lab, n: n, subtotal: money(sub) })) + '">' + n + '</button>' +
          '<span class="k-body k-num sb">' + numHtml(f ? f.num(sub, 2) : sub) + '</span></li>';
      };
      var fig, figLabel, tone = 'neutral';
      if (open) { fig = money(this.counted()); figLabel = t('count.opening_float'); }
      else if (this.blind()) { fig = money(this.counted()); figLabel = t('count.cash_counted'); }
      else if (!this.__any) { fig = money(this.expected()); figLabel = t('count.expected'); }
      else {
        var d = this.diff();
        fig = f ? f.signedMoney(d, 2) : String(d); figLabel = t('count.difference');
        tone = this.gapTone();
      }
      var summary = open ? '' : this.blind() ? '<p class="k-callout k-ink2" data-blind-hint>' + th('count.blind_hint') + '</p>' : this.drawer(false) +
        /* Counted is read against Expected, never added into it: no data-k-part. */
        (this.__any ? '<div class="sl"><span class="k-body k-ink2">' + th('count.counted') + '</span><span class="k-body k-num">' + numHtml(money(this.counted())) + '</span></div>' : '');
      var reasons = this.reasons();
      this.shadowRoot.innerHTML = '<div class="cc"><div class="col">' +
        '<h2 class="k-heading ti">' + th('count.title') + '</h2>' +
        '<div class="fig" data-tone="' + tone + '"><span class="k-foot k-ink2">' + esc(figLabel) + '</span><span class="k-display k-num" data-key-figure>' + numHtml(fig) + '</span></div>' +
        (open && s.lastFloat ? C.chip.group({ options: [{ value: 'same', label: t('count.same_as_last', { amount: money(s.lastFloat) }), ariaLabel: t('count.same_as_last_a11y', { amount: money(s.lastFloat) }) }], mode: 'multi' }) : '') +
        /* The other way in stands at the head of the list: it was after the eleven rows, out of sight. */
        '<div data-k-group><div class="hr"><p class="k-foot k-ink2 sh">' + th('count.notes') + '</p>' + C.button.render({ variant: 'plain', label: t(open ? 'count.back_to_total' : 'count.enter_total'), id: 'et', attrs: ' data-w="enter-total"' }) + '</div><ul class="dl">' + NOTES.map(row).join('') + '</ul>' +
        '<p class="k-foot k-ink2 sh">' + th('count.coins') + '</p><ul class="dl">' + COINS.map(row).join('') + '</ul></div>' +
        '<div class="sum">' + summary + '</div></div>' +
        this.side(C.keypad.render({ next: true, label: t('count.title') }) +
        /* An opening may start on an empty drawer (owner, 2026-11-27): 0 MAD is a float. */
        (open ? C.button.render({ variant: 'primary', size: 'L', full: true, id: 'cm', attrs: ' data-w="commit"', label: t('count.open') }) : this.commitBtn(this.__any, t('count.close_hint'))), reasons, open ? '' : this.dayLink()) +
        '</div>';
    },
    /* The keypad's column: the keys, the button, then what may be needed next
       (why there is a gap, the other way to count, the day in detail). It all
       comes UNDER the button: the first digit used to open the reasons above
       the notes and push every row 190px down, under the finger. */
    side: function (keys, reasons, links) {
      return '<div class="sd"><div class="kp">' + keys + '</div>' + reasons + (links ? '<div class="alt">' + links + '</div>' : '') + '</div>';
    },
    /* The opening float, typed (owner, 2026-10-16). The drawer's amount is one
       figure on the keypad; the last float is a chip; counting note by note is
       the second way in, one tap away and unchanged. */
    renderTotal: function () {
      /* « Ouvrir la caisse » is ready at once: an empty drawer opens at 0 MAD (owner, 2026-11-27). */
      var s = this.c(), canOpen = true;
      this.shadowRoot.innerHTML = '<div class="cc cc--t"><div class="col">' +
        '<h2 class="k-heading ti">' + th('count.open_title') + '</h2>' +
        '<div class="fig"><span class="k-foot k-ink2">' + th('count.opening_float') + '</span>' +
        '<span class="k-display k-num" data-key-figure>' + numHtml(money(this.counted())) + '</span></div>' +
        '<p class="k-body k-ink2 hint">' + th('count.float_hint') + '</p>' +
        (s.lastFloat ? C.chip.group({ options: [{ value: 'same', label: t('count.same_as_last', { amount: money(s.lastFloat) }), ariaLabel: t('count.same_as_last_a11y', { amount: money(s.lastFloat) }) }], mode: 'multi' }) : '') +
        '<div class="alt">' + C.button.render({ variant: 'plain', label: t('count.by_denomination'), id: 'bd', attrs: ' data-w="by-denom"' }) + '</div>' +
        '</div><div class="kp">' + C.keypad.render({ label: t('count.opening_float') }) +
        C.button.render({ variant: 'primary', size: 'L', full: true, id: 'cm', attrs: ' data-w="commit"',
          label: t('count.open'), disabled: !canOpen, reason: !canOpen ? t('count.open_hint') : '' }) +
        '</div></div>';
    },
    /* The close that types its total: the amount leads, the gap under it, and
       the drawer's lines say where the expected figure comes from. */
    renderTotalClose: function () {
      var s = this.c(), f = F(), d = this.diff(), blind = this.blind(), lines = blind ? '' : this.drawer(true), hint = blind ? 'count.blind_hint' : this.lax() ? 'count.total_hint' : '';
      /* The column keeps the room of the reasons: the window is centred, and growing moved the keypad. */
      var room = 390 + 28 * (lines.match(/data-k-part/g) || []).length;
      this.shadowRoot.innerHTML = '<div class="cc cc--t"><div class="col" style="--room:' + room + 'px">' +
        '<h2 class="k-heading ti">' + th('count.title') + '</h2>' + (s.meta ? '<p class="k-callout k-ink2 me">' + esc(s.meta) + '</p>' : '') +
        '<div class="fig"><span class="k-foot k-ink2">' + th('count.cash_counted') + '</span>' +
        '<span class="k-display k-num' + (this.__any ? '' : ' k-ink3') + '" data-key-figure>' + numHtml(money(this.counted())) + '</span></div>' +
        '<p class="k-body gp" data-tone="' + this.gapTone() + '" aria-live="polite">' + (this.__any || hint ? '<span class="k-ink2">' + th(this.__any && !blind ? 'count.difference' : hint) + '</span>' : '') +
        (this.__any && !blind ? ' <span class="k-num" data-gap>' + numHtml(f ? f.signedMoney(d, 2) : String(d)) + '</span>' : '') + '</p>' +
        (this.__calm ? this.reasons() : '') +
        '<div class="sum sum--t">' + lines + '</div></div>' +
        this.side(C.keypad.render({ label: t('count.cash_counted') }) + this.commitBtn(this.__any, t('count.close_hint')), '',
          C.button.render({ variant: 'plain', label: t('count.by_denomination'), id: 'bd', attrs: ' data-w="by-denom"' }) + this.dayLink()) + '</div>';
    },
    /* The card step: the terminal's Z total typed beside Kiwi's own. */
    renderCard: function () {
      var f = F(), typed = C.keypad.value(this.__card), kiwi = Number(this.cardKiwi) || 0, typedIt = this.__card !== '', blind = this.blind(), has = typedIt || (!blind && !cents(kiwi));   /* no card sale in Kiwi: 0 is already the answer, « Clôturer » is ready */
      var cd = fromCents(cents(typed) - cents(kiwi));
      this.shadowRoot.innerHTML = '<div class="cc"><div class="col">' +
        '<div class="hd">' + C.button.render({ variant: 'icon', icon: 'chevron_left', label: t('action.back'), id: 'cb', attrs: ' data-w="card-back"' }) +
        '<h2 class="k-heading ti">' + th('count.card_title') + '</h2></div>' +
        '<div class="fig"><span class="k-display k-num' + (typedIt ? '' : ' k-ink3') + '" data-key-figure>' + numHtml(money(typed)) + '</span></div>' +   /* the title is the figure's label: it was printed twice */
        /* The gap keeps its line before the first key; until then it holds the
           hint, unless the disabled button already says it (audit 6). */
        '<p class="k-body gp" aria-live="polite">' + (typedIt && !blind ? '<span class="k-ink2">' + th('count.difference') + '</span> <span class="k-num">' + numHtml(f ? f.signedMoney(cd, 2) : String(cd)) + '</span>'
          : this.lax() ? '<span class="k-ink2">' + th('count.card_hint') + '</span>' : '') + '</p>' +
        (blind ? '' : '<p class="k-body cw">' + th('count.card_kiwi', { amount: money(kiwi) }) + '</p>') + '</div>' +
        '<div class="kp">' + C.keypad.render({ label: t('count.card_title') }) + this.commitBtn(has, t('count.card_hint')) + '</div></div>';
    }
  });
  K.define('k-cash-count', KCashCount, {
    attrs: ['mode', 'tolerance', 'start', 'optional', 'blind'], props: ['count', 'cardKiwi'],
    css: C.button.css + C.chip.css + C.keypad.css + ':host{display:block}' +
      '.cc{display:grid;grid-template-columns:minmax(0,360px) 288px;gap:24px}' +
      '@media (max-width:719px){.cc{grid-template-columns:minmax(0,1fr)}}' +
      /* A small phone on its side (667 × 375, 2026-11-30): stacked, the
         keypad and its button ran 200px under the screen. Side by side the
         whole count fits its 375. */
      '@media (max-width:719px) and (orientation:landscape) and (max-height:500px){.cc{grid-template-columns:minmax(0,1fr) 248px;gap:16px}}' +
      '.ti{margin:0 0 8px}.fig{display:flex;flex-direction:column;margin-block-end:12px}' +
      '.hd{display:flex;align-items:center;gap:4px;margin-inline-start:-12px}.hd .ti{margin:0}.rs{margin-block-end:12px}.rq{margin:0 0 8px}' +
      '.fig[data-tone="warning"] .k-display{color:var(--k-warning)}.fig[data-tone="danger"] .k-display{color:var(--k-danger)}' +
      '.sh{margin:12px 0 4px;font-weight:var(--k-fw-footnote-strong)}.dl{list-style:none;margin:0;padding:0}' +
      '.dr{display:flex;align-items:center;gap:8px;min-height:56px;padding-inline:16px;box-shadow:inset 0 -1px 0 var(--k-line)}' +
      '.dr .dl{flex:1;min-width:0}.cnt{width:72px;min-height:44px;border-radius:var(--k-r-1);background-color:var(--k-surface-2);font-weight:var(--k-fw-body-strong);text-align:center}' +
      /* An uncounted row reads as empty, not as a typed bold 0 (owner, 2026-10-24). */
      '.cnt.z{color:var(--k-ink-3);font-weight:var(--k-fw-body)}' +
      '.dr.on .cnt{background-color:var(--k-select);box-shadow:inset 0 0 0 var(--k-select-edge-w) var(--k-accent)}' +
      '.sb{width:96px;text-align:end}' +
      /* The sheet's own bottom padding left a band under the stuck totals where
         the count rows kept scrolling past (« 0,20 MAD » under « Sorties
         d'espèces », iPad, 2026-12-02): the surface carries on 48px below. */
      '.sum{position:sticky;bottom:0;padding-block:12px;background-color:var(--k-surface-1);box-shadow:inset 0 1px 0 var(--k-line),0 48px 0 0 var(--k-surface-1)}' +
      '.sl{display:flex;justify-content:space-between;gap:12px;min-height:28px;align-items:baseline}.sub{margin:0 0 4px}' +
      '.kp{display:flex;flex-direction:column;gap:16px;align-self:start;position:sticky;top:0}' +
      /* A phone held upright (audit 10, 2026-12-01): the keypad and « Clôturer » came after
         1 400 px of rows, and the sticky summary hung mid-sheet with rows scrolling
         under it. The keypad stays at the foot, over the sheet's 24 px end padding;
         the summary ends the list. */
      '@media (max-width:719px) and (min-height:501px){.sum{position:static}.kp{top:auto;bottom:-24px;z-index:1;align-self:stretch;margin-block-end:-24px;padding-block:12px 24px;background-color:var(--k-surface-1);box-shadow:0 -1px 0 var(--k-line)}' +
      /* The disabled button's reason sits in that padding: in the flow, it lifted the keys 22px and dropped them at the first digit. */
      '.kp .k-btn__why{position:absolute;inset-inline:0;bottom:3px}}' +
      /* The typed opening: no rows, so the column breathes and the keypad leads. */
      '.cc--t{align-items:start}.cc--t .fig{margin-block-end:8px}.hint{margin:0 0 16px;max-width:30ch}' +
      '.alt{margin-block-start:16px;margin-inline-start:-4px}.cc--t .alt{margin-block-start:24px}' +
      /* The keypad's column of a count: sticky as one block, links centred under the button. */
      '.sd{display:flex;flex-direction:column;gap:12px;align-self:start;position:sticky;top:0}.sd>.rs,.sd>.alt{margin:0}.sd>.kp{position:static;align-self:stretch}.hr{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-block:-4px -8px}.hr .sh{margin:0}.sd>.alt>.k-btnw{align-items:center}' +
      /* More rows under the totals: they fade out instead of stopping dead on a line. */
      '.sum:not(.sum--t)::before{content:"";position:absolute;inset-inline:0;bottom:100%;height:20px;pointer-events:none;background:linear-gradient(to bottom,transparent,var(--k-surface-1))}[data-k-group]{padding-block-end:20px}' +
      '@media (min-width:720px){.cc--t>.col[style]{min-height:var(--room)}}' +
      /* Upright phone: the rows, the totals, then the reasons and the links; the keypad stays at the foot. */
      '@media (max-width:719px) and (min-height:501px){.sd{display:contents}.sd>.rs{order:1}.sd>.alt{order:2}.sd>.alt>.k-btnw{align-items:flex-start}.sd>.kp{order:3;position:sticky}.sum:not(.sum--t)::before{display:none}}' +
      /* The typed close: the gap keeps its line before the first key, so nothing moves under the thumb. */
      '.me{margin:-4px 0 12px}.gp{margin:0 0 12px;min-height:26px;max-width:32ch}.gp[data-tone="warning"] .k-num{color:var(--k-warning)}.gp[data-tone="danger"] .k-num{color:var(--k-danger)}' +
      '.k-display.k-ink3{color:var(--k-ink-3)}.sum--t{position:static;padding-block:12px 0}.cw{margin:0}' +
      /* The wrapper is a column flex box: without this the plain button
         stretches and its label reads as centred. */
      '.alt .k-btnw{align-items:flex-start}'
  });

  /* ── <k-split> .bill {total, lines:[{id, name, amount, detail?}]} .paidShares ── detail: what comes with the line (a plate's pasta and sauce) */
  var KSplit = K.make({
    setup: function () {
      var self = this, R = this.shadowRoot;
      this.fresh(2, true);
      R.addEventListener('kiwi:action', function (e) {
        var d = e.detail || {};
        if (d.action !== 'k.segmented.select') return;
        e.stopPropagation();
        self.__mode = d.value && d.value.value || d.id; self.render();
      });
      C.stepper.bind(R, function (id, dir) { if (!dir) return; self.__n = Math.max(2, Math.min(20, self.__n + dir)); self.__pick = 0; self.render(); });
      C.chip.bind(R, function (v, g, mode, el) {
        var line = el.closest('[data-l]').getAttribute('data-l');
        if (v === '+') { self.__n = Math.min(20, self.__n + 1); v = String(self.__n); }
        self.__assign[line] = Number(v);
        self.render();
      });
      K.tap(R, '[data-share]', function (el, e, g) { var i = Number(el.getAttribute('data-share')); if (i !== self.__pick) { K.haptic('Choose', g, { trigger: 'tap' }); self.__pick = i; self.render(); } });
      /* Par montant (owner's client, 27 Nov 2026): the keypad types the picked
         share; typing on the last row (the rest) makes it a typed share and a
         new rest row follows; erasing an empty typed share removes it. */
      if (C.keypad) C.keypad.bind(R, function (id, key) {
        if (self.__mode !== 'amount' || self.locked()) return;
        var a = self.__amts, i = self.__pick;
        if (i >= a.length) { if (key === 'del') return; i = a.length; a.push(''); self.__pick = i; }
        if (key === 'del' && a[i] === '' && a.length > 1) { a.splice(i, 1); self.__pick = Math.max(0, i - 1); self.render(); return; }
        var res = C.keypad.input(a[i], key, { decimals: 2, maxInt: 7 });
        if (!res.ok && key !== 'del') return;
        a[i] = res.text; self.render();
      });
      C.button.bind(R, function (el, g) {
        if (el.getAttribute('data-w') === 'leave') { self.emit('leave', null, { gestureId: g }); return; }   /* the header's Back (§10.30) */
        /* Save the split without taking a share, or drop a saved one nothing was paid on (Browse, 26 Nov 2026). */
        if (el.getAttribute('data-w') === 'save' || el.getAttribute('data-w') === 'cancel') { self.emit(el.getAttribute('data-w'), null, { gestureId: g }); return; }
        if (el.getAttribute('data-w') !== 'pay') return;
        var sh = self.shares();
        self.emit('pay-share', String(self.__pick + 1), { n: self.__pick + 1, amount: fromCents(sh[self.__pick] || 0), mode: self.__mode, gestureId: g });
      }, '[data-w]');
    },
    /* What the host needs to build the shares the same way: the mode, the
       count and, by item, which share each line went to. */
    plan: function () {
      if (this.__mode === 'amount') return { mode: 'amount', n: this.__amts.length + 1, amounts: this.__amts.slice() };
      return { mode: this.__mode, n: this.__n, assign: Object.assign({}, this.__assign) };
    },
    /* Par montant: the typed shares in cents, then the rest of the bill. */
    amountRest: function () {
      var typed = this.__amts.reduce(function (s, x) { return s + cents(x === '' ? 0 : C.keypad.value(x)); }, 0);
      return cents((this.bill || {}).total) - typed;
    },
    shares: function () {
      var b = this.bill || {}, total = cents(b.total);
      /* A split already set up (saved, or a share paid): its parts, as they are. */
      if (this.locked()) return this.parts.map(function (p) { return cents(p.amount); });
      if (this.__mode === 'equal') return shareMoney(total, this.__n);
      if (this.__mode === 'amount') return this.__amts.map(function (x) { return x === '' ? 0 : cents(C.keypad.value(x)); }).concat(Math.max(0, this.amountRest()));
      var self = this, sums = [];
      for (var i = 0; i < this.__n; i++) sums.push(0);
      (b.lines || []).forEach(function (l) { var s = self.__assign[l.id]; if (s) sums[s - 1] += cents(l.amount); });
      var gross = sums.reduce(function (a, c) { return a + c; }, 0);
      /* A discount comes off pro rata to the shares' sums (§10.30). */
      return gross > total ? shareWeighted(total, sums) : sums;
    },
    /* A new bill starts a new split: the sheet is built once and reused, so
       the head count and the items given out stay from the last bill
       unless they are put back here (the host calls it, assets/caisse/till-frame.js). */
    locked: function () { return Array.isArray(this.parts) && this.parts.length > 0; },
    fresh: function (n, quiet) {
      this.__mode = 'equal'; this.__n = Math.max(2, Math.min(20, Number(n) || 2)); this.__assign = {}; this.__pick = 0; this.__amts = [''];
      if (!quiet) this.render();
    },
    render: function () {
      var b = this.bill || {}, self = this, paid = this.paidShares || [], lock = this.locked();
      if (lock) paid = this.parts.map(function (p, i) { return p.paid ? i + 1 : 0; }).filter(Boolean);
      var sh = this.shares();
      var unassigned = (b.lines || []).filter(function (l) { return !self.__assign[l.id]; }).length;
      /* The picked share is one still to pay with something in it: the last
         share paid first left the button on it, an empty share by item did nothing. */
      var amt = !lock && this.__mode === 'amount', rest = amt ? this.amountRest() : 0;
      var open = function (i) { return paid.indexOf(i + 1) < 0 && (sh[i] > 0 || amt); };
      if (!open(this.__pick)) { for (var j = 0; j < sh.length; j++) if (open(j)) { this.__pick = j; break; } }
      var shares = '<ul class="sh" role="radiogroup" aria-label="' + esc(t('split.title', { amount: money(b.total || 0) })) + '">' + sh.map(function (c, i) {
        var done = paid.indexOf(i + 1) >= 0, on = i === self.__pick && open(i);
        return '<li role="none"><button type="button" class="srow k-body" role="radio" aria-checked="' + on + '" data-share="' + i + '"' + (done || !c ? ' aria-disabled="true"' : '') + '>' +
          '<span class="sl"><span>' + th('split.share_n', { n: i + 1 }) + ' · <span class="k-num">' + (amt && i < self.__amts.length && self.__amts[i] === '' ? esc(t('split.type_amount')) : numHtml(money(fromCents(c)))) + '</span></span>' +
          (amt && i === sh.length - 1 ? '<span class="k-foot k-ink2 sd">' + esc(t('split.the_rest')) + '</span>' : '') +
            (lock && self.parts[i].label ? '<span class="k-foot k-ink2 sd">' + esc(self.parts[i].label) + '</span>' : '') + '</span>' + (done ? icon('task_alt', 20, 'k-accent-ink') : '') + '</button></li>';
      }).join('') + '</ul>';
      var mid = amt ? '<p class="k-foot k-ink2">' + esc(t('split.amount_hint')) + '</p>'
        : this.__mode === 'equal'
        ? C.stepper.render({ id: 'n', value: this.__n, min: 2, max: 20, label: t('split.shares') })
        : '<ul class="items">' + (b.lines || []).map(function (l) {
          var opts = []; for (var i = 1; i <= self.__n; i++) opts.push({ value: String(i), label: String(i) });
          opts.push({ value: '+', label: '+', ariaLabel: t('split.shares') });
          return '<li class="it" data-l="' + esc(l.id) + '"><span class="k-body nm">' + esc(l.name) + (l.detail ? '<span class="k-foot k-ink2">' + esc(l.detail) + '</span>' : '') + '</span><span class="k-body k-num k-ink2">' + numHtml(money(l.amount)) + '</span>' +
            C.chip.group({ options: opts, value: self.__assign[l.id] ? String(self.__assign[l.id]) : null, label: l.name }) + '</li>';
        }).join('') + '</ul>' + (unassigned ? '<p class="k-foot k-ink2">' + th('split.unassigned', { n: unassigned }) + '</p>' : '');
      var amtBad = amt && (this.__amts.some(function (x) { return x === '' || !(C.keypad.value(x) > 0); }) || rest <= 0);
      var blocked = (!lock && this.__mode === 'item' && unassigned > 0) || amtBad;
      /* Above the rows: typing on the rest adds a row, and a keypad under the
         list moved under the finger mid-number (« 40 » became « 48 »). */
      var after = amt ? (rest <= 0 ? '<p class="k-foot amt-err" role="alert">' + esc(t('split.amount_over')) + '</p>' : '') +
        '<div class="kp">' + C.keypad.render({ label: t('split.by_amount') }) + '</div>' : '';
      this.shadowRoot.innerHTML = '<div class="sp"><div class="hd">' + C.button.render({ variant: 'icon', icon: 'chevron_left', label: t('action.back'), id: 'lv', attrs: ' data-w="leave"' }) + '<h2 class="k-heading ti">' + th('split.title', { amount: money(b.total || 0) }) + '</h2></div>' +
        (lock ? '' : '<k-segmented id="mode" value="' + this.__mode + '" label="' + esc(t('split.title', { amount: '' })) + '"></k-segmented>' + mid) + after + shares +
        (paid.length ? '<p class="k-foot k-ink2">' + th('split.progress', { paid: paid.length, total: sh.length }) + '</p>' : '') +
        C.button.render({ variant: 'primary', size: 'L', full: true, id: 'ps', attrs: ' data-w="pay"', label: t('split.pay_share', { n: this.__pick + 1 }), disabled: blocked || !open(this.__pick) }) +
        /* Set the shares up now, take them later; a saved split nothing was paid on can be undone. */
        (!lock ? C.button.render({ size: 'L', full: true, id: 'sv', attrs: ' data-w="save"', label: t('split.save'), disabled: blocked })
          : !paid.length ? C.button.render({ variant: 'tonal-danger', size: 'L', full: true, id: 'cx', attrs: ' data-w="cancel"', label: t('split.cancel') }) : '') + '</div>';
      var seg = this.$('#mode');
      if (seg) seg.options = [{ value: 'equal', label: t('split.equally') }, { value: 'item', label: t('split.by_item') }, { value: 'amount', label: t('split.by_amount') }];
    }
  });
  K.define('k-split', KSplit, {
    props: ['bill', 'paidShares', 'parts'],
    css: C.button.css + C.chip.css + C.stepper.css + (C.keypad ? C.keypad.css : '') + '.kp{max-width:360px}.amt-err{margin:0;color:var(--k-danger)}' + ':host{display:block}.hd{display:flex;align-items:center;gap:4px;margin-inline-start:-12px}.sp{display:flex;flex-direction:column;gap:16px}.ti{margin:0}' +
      '.sh,.items{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}' +
      '.sl{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding-block:8px}.sd{overflow-wrap:anywhere}' +
      '.srow{display:flex;justify-content:space-between;align-items:center;width:100%;min-height:52px;padding-inline:16px;border-radius:var(--k-r-2);background-color:var(--k-surface-1);text-align:start}' +
      '.srow[aria-checked="true"]{background-color:var(--k-select);box-shadow:inset 0 0 0 var(--k-select-edge-w) var(--k-accent)}.srow[aria-disabled="true"]{color:var(--k-ink-3)}' +
      '.it{display:grid;grid-template-columns:1fr auto;gap:4px 12px;padding-block:8px;box-shadow:inset 0 -1px 0 var(--k-line)}.it .nm{display:flex;flex-direction:column;gap:2px;min-width:0}.it .k-chips{grid-column:1/-1}'
  });

  /* ── <k-discount> .bill {total} .policy {configured, percentages} .waiting (the server is asked: Apply turns) ── */
  var REASONS = [['commercial', 'discount.reason.commercial'], ['loyal-customer', 'discount.reason.loyal'], ['kitchen-error', 'discount.reason.kitchen'], ['other', 'reason.other']];
  var KDiscount = K.make({
    setup: function () {
      var self = this, R = this.shadowRoot;
      this.fresh(null, true);
      R.addEventListener('kiwi:action', function (e) {
        var d = e.detail || {};
        if (d.action !== 'k.segmented.select') return;
        e.stopPropagation();
        self.__mode = d.value && d.value.value || d.id; self.__text = ''; self.render();
      });
      C.chip.bind(R, function (v, g, mode, el) {
        if (el.closest('[data-presets]')) {
          /* A named discount: its rate, and its name as the reason. */
          var pr = self.presetList()[Number(v)];
          if (pr) { self.__mode = 'percent'; self.__text = String(pr.pct); self.__reason = 'preset'; self.__preset = Number(v); }
        } else if (el.closest('[data-reasons]')) self.__reason = v; else self.__text = v;
        self.render();
      });
      C.keypad.bind(R, function (id, key) {
        var res = C.keypad.input(self.__text, key, { decimals: self.__mode === 'percent' ? 1 : 2, maxInt: self.__mode === 'percent' ? 3 : 7 });
        if (!res.ok && key !== 'del') return;
        self.__text = res.text; self.render();
      });
      C.button.bind(R, function (el, g) {
        if (el.getAttribute('data-w') === 'leave') { self.emit('leave', null, { gestureId: g }); return; }   /* the header's Back (§10.31) */
        if (el.getAttribute('data-w') === 'remove') { self.emit('remove', null, { gestureId: g }); return; }
        if (el.getAttribute('data-w') !== 'apply') return;
        /* The Apply tap fires nothing; the approval's answer does (§10.31). */
        var named = self.__reason === 'preset' ? self.presetList()[self.__preset] : null;
        self.emit('apply', null, { mode: self.__mode, value: C.keypad.value(self.__text), reason: self.__reason, presetName: named ? named.name : '', amount: self.amount(), gestureId: g });
      }, '[data-w]');
    },
    /* Opening on a note: the discount already on it, as the shipped window
       shows it (assets/caisse/discounts.js openRemiseModal), or a blank sheet.
       The sheet is reused, so nothing typed for another note survives. */
    fresh: function (cur, quiet) {
      this.__mode = cur && cur.mode === 'amount' ? 'amount' : 'percent';
      this.__text = cur && cur.value ? String(cur.value) : '';
      this.__reason = (cur && cur.reason) || null;
      this.__has = !!cur;
      this.__preset = -1; this.__waiting = false;
      if (!quiet) this.render();
    },
    /* The owner's named discounts (.policy.presets [{name, pct}]): when there
       are any, the sheet offers exactly these, nothing typed (Jon's Burgers,
       26 Nov 2026). */
    presetList: function () { var p = this.policy || {}; return Array.isArray(p.presets) ? p.presets : []; },
    pols: function () { var p = this.policy || {}; return (p.percentages && p.percentages.length) ? p.percentages : [5, 10, 15, 20]; },
    amount: function () {
      var total = cents((this.bill || {}).total), v = C.keypad.value(this.__text);
      return fromCents(this.__mode === 'percent' ? Math.round(total * v / 100) : cents(v));
    },
    render: function () {
      var b = this.bill || {}, p = this.policy || {}, v = C.keypad.value(this.__text), amt = this.amount();
      var err = '';
      if (amt > (b.total || 0)) err = t('discount.too_large');
      else if (this.__mode === 'percent' && p.configured && v && this.pols().indexOf(v) < 0) err = t('discount.not_allowed');
      var presets = this.presetList();
      if (presets.length) {
        var on = this.__reason === 'preset' ? String(this.__preset) : '';
        var pick = presets[this.__preset];
        var okNamed = !!(this.__reason === 'preset' && pick && amt <= (b.total || 0));
        this.shadowRoot.innerHTML = '<div class="dc"><div class="hd">' + C.button.render({ variant: 'icon', icon: 'chevron_left', label: t('action.back'), id: 'lv', attrs: ' data-w="leave"' }) + '<h2 class="k-heading ti">' + th('discount.title') + '</h2></div>' +
          '<div data-presets>' + C.chip.group({ options: presets.map(function (x, i) { return { value: String(i), label: x.name + ' · ' + pctText(x.pct) }; }), value: on, label: t('discount.title') }) + '</div>' +
          (okNamed ? '<p class="k-callout pv">' + th('discount.preview', { pct: pctText(pick.pct), amount: money(amt), total: money(fromCents(cents(b.total) - cents(amt))) }) + '</p>' : '') +
          '<p class="k-foot k-ink2">' + th('discount.manager') + '</p>' +
          C.button.render({ variant: 'primary', size: 'L', full: true, id: 'ap', attrs: ' data-w="apply"', label: t('discount.apply', { amount: money(amt) }), disabled: !okNamed, loading: !!this.waiting, spinning: !!this.waiting }) +
          (this.__has ? C.button.render({ variant: 'secondary', size: 'L', full: true, id: 'rm', attrs: ' data-w="remove"', label: t('discount.remove') }) : '') + '</div>';
        return;
      }
      var ready = v > 0 && this.__reason && !err;
      var pctChips = this.__mode === 'percent' ? C.chip.group({ options: this.pols().map(function (x) { return { value: String(x), label: pctText(x) }; }), value: this.__text, label: t('discount.percent') }) : '';
      var newTotal = fromCents(cents(b.total) - cents(amt));
      this.shadowRoot.innerHTML = '<div class="dc"><div class="hd">' + C.button.render({ variant: 'icon', icon: 'chevron_left', label: t('action.back'), id: 'lv', attrs: ' data-w="leave"' }) + '<h2 class="k-heading ti">' + th('discount.title') + '</h2></div>' +
        '<k-segmented id="mode" value="' + this.__mode + '" label="' + esc(t('discount.title')) + '"></k-segmented>' + pctChips +
        '<p class="k-heading k-num disp">' + numHtml(this.__mode === 'percent' ? (this.__text || '0') + ' %' : money(v)) + '</p>' +
        C.keypad.render({ label: t('discount.title') }) +
        '<div data-reasons>' + C.chip.group({ options: REASONS.map(function (r) { return { value: r[0], label: t(r[1]) }; }), value: this.__reason, label: t('reason.choose') }) + '</div>' +
        (v ? '<p class="k-callout pv">' + th('discount.preview', { pct: pctText(b.total ? Math.round(amt / b.total * 1000) / 10 : 0), amount: money(amt), total: money(newTotal) }) + '</p>' : '') +
        (err ? '<p class="k-foot er" role="status">' + esc(err) + '</p>' : '') +
        '<p class="k-foot k-ink2">' + th('discount.manager') + '</p>' +
        C.button.render({ variant: 'primary', size: 'L', full: true, id: 'ap', attrs: ' data-w="apply"', label: t('discount.apply', { amount: money(amt) }), disabled: !ready, loading: !!this.waiting, spinning: !!this.waiting }) +
        (this.__has ? C.button.render({ variant: 'secondary', size: 'L', full: true, id: 'rm', attrs: ' data-w="remove"', label: t('discount.remove') }) : '') + '</div>';
      this.$('#mode').options = [{ value: 'percent', label: t('discount.percent') }, { value: 'amount', label: t('discount.amount') }];
    }
  });
  K.define('k-discount', KDiscount, {
    props: ['bill', 'policy', 'waiting'],
    css: C.button.css + C.chip.css + C.keypad.css + ':host{display:block}.hd{display:flex;align-items:center;gap:4px;margin-inline-start:-12px}.dc{display:flex;flex-direction:column;gap:12px}.ti,.disp,.pv{margin:0}.er{margin:0;color:var(--k-danger)}' +
      /* Presets as an even grid: six percentages wrapped to five and a lone « 100 % »,
         four reasons to three and a lone « Autre » (UI pass, 2026-12-06). */
      '.dc>.k-chips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}[data-reasons] .k-chips{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}' +
      /* A phone: Appliquer rests at the sheet's foot as the payment's confirm does, over what scrolls (audit 2026-12-01). */
      /* Pinned at every width: on an iPad in landscape the panel ran to 844 on an 820 screen and
         Appliquer sat out of sight once a percentage was picked (launch audit, 2026-12-02). */
      '@media all{.dc>.k-btnw:has(#ap){position:sticky;bottom:calc(-1 * var(--k-pane-pad-end,0px));z-index:1;margin-block-end:calc(-1 * var(--k-pane-pad-end,0px));padding-block:12px var(--k-pane-pad-end,0px);background-color:var(--k-bg)}' +
      '.dc>.k-btnw:has(#ap)::before{content:"";position:absolute;inset-inline:0;bottom:100%;height:20px;pointer-events:none;background:linear-gradient(to bottom,transparent,var(--k-bg))}}'
  });

  /* ── <k-bill-bar count total disabled> ─────────────────────────────────── */
  var KBillBar = K.make({
    setup: function () {
      var self = this;
      K.tap(this.shadowRoot, '.bar', function (el, e, g) { self.emit('open', null, { gestureId: g }); });
    },
    render: function () {
      var n = this.int('count', 0), total = this.str('total');
      if (!n) { this.shadowRoot.innerHTML = ''; this.setAttribute('hidden', ''); return; }
      this.removeAttribute('hidden');
      var prev = this.$('.amt');
      var amount = money(Number(total) || 0);
      if (prev) {
        var badge = this.$('.n'); if (badge) badge.setAttribute('data-n', n);
        if (prev.textContent !== amount) { prev.textContent = amount; fade(prev); }
        var b = this.$('.bar');
        b.setAttribute('aria-label', t('bill.view_a11y', { n: n, amount: amount }));
        if (this.flag('disabled')) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
        return;
      }
      this.shadowRoot.innerHTML = '<button type="button" class="bar k-body-s" aria-label="' + esc(t('bill.view_a11y', { n: n, amount: amount })) + '"' + (this.flag('disabled') ? ' aria-disabled="true"' : '') + '>' +
        /* The count on the icon is drawn from data-n: it is already in the
           name, which follows what the bar reads, "View bill 230 MAD"
           (WCAG 2.5.3, 2026-10-25). */
        '<span class="ic">' + icon('receipt_long', 20) + '<span class="n k-foot-s k-num" data-n="' + n + '"></span></span>' +
        '<span class="lb">' + th('bill.view') + '</span> <span class="amt k-num">' + esc(amount) + '</span></button>';
    }
  });
  K.define('k-bill-bar', KBillBar, {
    attrs: ['count', 'total', 'disabled'],
    css: ':host{display:block}:host([hidden]){display:none}' +
      '.bar{display:flex;align-items:center;gap:16px;width:100%;min-height:56px;padding-inline:20px;border-radius:999px;background-color:var(--k-accent);color:var(--k-on-accent);' +
      'font-weight:var(--k-fw-body-strong);transition:transform var(--k-dur-4) var(--k-spring)}' +
      '.bar:active:not([aria-disabled="true"]){transform:scale(.97);background-color:var(--k-accent-pressed);transition-duration:var(--k-dur-1);transition-timing-function:var(--k-glide)}' +
      '.bar[aria-disabled="true"]{opacity:.5}' +
      '.ic{position:relative;display:inline-flex;width:28px}.n::after{content:attr(data-n)}.n{position:absolute;top:-8px;inset-inline-end:-6px;min-width:18px;height:18px;border-radius:9px;padding-inline:4px;' +
      'display:flex;align-items:center;justify-content:center;background-color:var(--k-on-accent);color:var(--k-accent)}' +
      '.lb{flex:1;text-align:start}'
  });

  /* ── <k-code-display kind state code time venue> ───────────────────────────
     kind: attendance | printer. state: loading | shown | expired | failed |
     refresh-failed | not-ready | unpaired | subscription | suspended. */
  function group3(code) { code = String(code || ''); return code.length === 6 ? code.slice(0, 3) + ' ' + code.slice(3) : code; }
  var KCodeDisplay = K.make({
    setup: function () {
      var self = this;
      C.button.bind(this.shadowRoot, function (el, g) { self.emit(el.getAttribute('data-w'), null, { gestureId: g }); }, '[data-w]');
    },
    attr: function (name, before, after) {
      if (name === 'code' && before && after && this.str('state') === 'shown') { this.render(); fade(this.$('.code')); K.say(this.$('#say'), this.str('kind') === 'attendance' ? t('attendance.changed') : ''); return; }
      this.render();
    },
    render: function () {
      var kind = this.str('kind', 'attendance'), st = this.str('state', 'loading'), att = kind === 'attendance';
      var code = this.str('code'), time = this.str('time'), venue = this.str('venue');
      var title = t(att ? 'attendance.show' : 'printer.code.title');
      var codeHtml = '', note = '', btn = null;
      if (st === 'loading') {
        codeHtml = '<span class="code sk" aria-hidden="true">' + [0, 1, 2, 3, 4, 5].map(function (i) { return '<span class="k-skel d' + (i === 3 ? ' gap' : '') + '"></span>'; }).join('') + '</span>';
        btn = { label: t(att ? 'attendance.replace' : 'printer.code.new'), w: 'replace', disabled: true };
      } else if (st === 'shown' || st === 'refresh-failed' || st === 'expired') {
        var expired = st === 'expired';
        codeHtml = '<span class="code k-title k-num' + (expired ? ' old' : '') + '"' + (expired ? ' aria-hidden="true"' : '') + '>' + esc(group3(code)) + '</span>';
        if (expired) note = '<p class="k-foot k-ink2">' + th('printer.code.expired') + '</p>';
        else if (st === 'refresh-failed') note = '<p class="k-foot k-ink2 ln">' + icon('info', 16) + th('attendance.refresh_failed', { time: time }) + '</p>';
        else note = '<p class="k-foot k-ink2">' + esc(att ? t('attendance.changes_at', { time: time }) : t('printer.code.body', { time: time })) + '</p>';
        btn = { label: t(att ? 'attendance.replace' : 'printer.code.new'), w: 'replace' };
      } else if (st === 'failed') {
        note = '<p class="k-foot er">' + th(att ? 'attendance.failed' : 'printer.code.failed') + '</p>';
        btn = { label: t('action.try_again'), w: 'retry' };
      } else if (st === 'unpaired') {
        note = '<p class="k-foot er">' + th(att ? 'attendance.unpaired' : 'printer.code.unpaired', { venue: venue }) + '</p>';
        btn = { label: t('pin.pair_till'), w: 'pair' };
      } else {
        var key = { 'not-ready': 'printer.code.not_ready', subscription: 'access.subscription', suspended: 'access.suspended' }[st] || 'access.unavailable';
        note = '<p class="k-foot er">' + th(key) + '</p>';
      }
      var body = att && (st === 'shown' || st === 'refresh-failed') ? '<p class="k-foot k-ink2">' + th('attendance.body') + '</p>' : '';
      this.shadowRoot.innerHTML = '<div class="cd"><h2 class="k-heading ti">' + esc(title) + '</h2>' + body + codeHtml + note +
        '<p class="k-vh" aria-live="polite" id="say">' + '</p>' +
        (btn ? C.button.render({ size: 'L', full: true, label: btn.label, id: 'b', attrs: ' data-w="' + btn.w + '"', disabled: btn.disabled }) : '') + '</div>';
      if (st === 'loading') K.say(this.$('#say'), t(att ? 'attendance.creating' : 'printer.code.creating'));
    }
  });
  K.define('k-code-display', KCodeDisplay, {
    attrs: ['kind', 'state', 'code', 'time', 'venue'],
    css: C.button.css + ':host{display:block}.cd{display:flex;flex-direction:column;gap:12px}.ti,.cd p{margin:0}' +
      '.code{letter-spacing:.04em}.code.old{color:var(--k-ink-3)}.sk{display:flex;gap:6px}.sk .d{width:22px;height:32px;border-radius:6px}.sk .gap{margin-inline-start:10px}' +
      '.ln{display:flex;align-items:center;gap:6px}.er{color:var(--k-danger)}'
  });

  K.till = { shareMoney: shareMoney, shareWeighted: shareWeighted, roundUps: roundUps, cents: cents };
})(typeof window !== 'undefined' ? window : globalThis);
