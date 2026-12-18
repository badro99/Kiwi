/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · LIQUID LENS — the brand's signature selection motion.
 *
 * One bright pill — "la lentille" — lives under every segmented control and
 * physically TRAVELS to the option you pick: it first stretches to span the
 * old and the new choice, then settles on the target with a spring. The same
 * physics as the phone capsule bar and the serveur app, generalised so every
 * tab row on the dashboard and the website moves with one voice.
 *
 * Usage — additive and zero-risk by design:
 *   · Known groups (GROUPS below) are auto-attached on load and whenever one
 *     mounts later (drawer tabs, re-renders). Existing click handlers stay
 *     untouched: the lens just WATCHES active-state changes (class /
 *     aria-selected) and follows.
 *   · Opt-in for new markup: container `data-lens-demo` + items
 *     `data-lens-item` with `.on` toggling.
 *   · The lens carries the active fill; the active item's own background is
 *     made transparent per group (see the injected CSS) so nothing doubles.
 *
 * Brand spec (see brand.html · 07 MOTION):
 *   spring  cubic-bezier(0.34, 1.45, 0.5, 1) · 310 ms
 *   stretch phase ~115 ms, then settle
 *
 * Design 2027 (§20.5): this file is becoming an ADAPTER. On a page that loads
 * assets/kit/lens.js first (the six shells: dashboard, caisse, admin,
 * comptable, brand, tickets), the lens itself, its two-phase move on
 * --k-spring over --k-dur-4 and its reduced-motion fade, is the kit's, and
 * this file only says which rows are tracks (GROUPS) and how each is skinned.
 * On a page that does not (the public guides, a test fixture), nothing
 * changes: the original lens below runs exactly as before. Stage 7 deletes
 * this file once every page loads the kit.
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var SPRING = 'cubic-bezier(0.34, 1.45, 0.5, 1)';

  function isActive(el) { return el.classList.contains('is-active'); }
  var GROUPS = [
    /* dashboard date range — brand gradient lens */
    { sel: '.dr-pills', item: '.dr-pill', skin: 'brand',
      active: function (el) { return el.classList.contains('on'); } },
    /* partner-track tab rows (reservations, spa services, KDS) — surface chip lens */
    { sel: '.resv-tabs', item: '.resv-tab', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    { sel: '.kds-pills', item: '.kds-pill', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    /* Vexel-covered internal pages — same spring, no competing active fill. */
    { sel: '.pds-modes', item: '.pds-mode', skin: 'surface',
      active: function (el) { return el.classList.contains('active'); } },
    { sel: '.pds-zone-tabs', item: '.pds-zone:not(.pds-zone-add)', skin: 'surface',
      active: function (el) { return el.classList.contains('active'); } },
    { sel: '.sc-pills', item: '.sc-pill', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    { sel: '.kw-menu-tabs', item: '.kw-menu-tab', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    { sel: '.kx-tabs', item: '.kx-tab', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    /* restaurant Menu & modifiers tab rows (+ category / hours pill rows) */
    { sel: '.mi-pill-row', item: '.mi-pill', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    /* landing page audience switch — paper-glass lens on the dark section */
    { sel: '.audience-tabs', item: '.audience-tab', skin: 'paper',
      active: function (el) { return el.getAttribute('aria-selected') === 'true'; } },
    /* Équipe · member editor, contract type */
    { sel: '.kt-ed-seg', item: '.kt-ed-segi', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    /* Menu · option group editor, kind and requirement */
    { sel: '.rmw-og-seg', item: '.rmw-og-segi', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    /* Menu · Livraison, the three price lists (dishes, combos, options) */
    { sel: '.kdl-seg', item: '.kdl-seg-b', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    /* Stock · new stock movement, in or out */
    { sel: '.mz-mv-seg', item: '.mz-mv-segi', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    /* Planning on a phone · one pill per day of the week */
    { sel: '.kt-pd-days', item: '.kt-pd-pill', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    /* Public booking page · language switch and the fourteen-day date row */
    { sel: '.bk-lang', item: 'button', skin: 'surface',
      active: function (el) { return el.classList.contains('on'); } },
    { sel: '.bk-date-row', item: '.bk-date', skin: 'brand',
      active: function (el) { return el.classList.contains('on'); } },
    /* Design 2027 tills: single-choice rows, painted with the kit's selection
     * (skin "select"). Scoped to the waiter app's skin so the same class names
     * on the caisse, the hotel or the dashboard are never picked up. */
    { sel: 'html[data-skin-2027="team"] .scope-toggle', item: '.scope-btn', skin: 'select', active: isActive },
    { sel: 'html[data-skin-2027="team"] .filter-chips', item: '.filter-chip', skin: 'select', active: isActive },
    { sel: 'html[data-skin-2027="team"] .cat-pills', item: '.cat-pill', skin: 'select', active: isActive },
    { sel: 'html[data-skin-2027="team"] .split-tabs', item: '.split-tab', skin: 'select', active: isActive },
    { sel: 'html[data-skin-2027="team"] .profil-language-options', item: '.profil-language-option', skin: 'select', active: isActive },
    /* The counter tills' category rows (restaurant, boutique, maison). They are
     * redrawn by innerHTML on every tap; attach() puts the lens back. */
    { sel: 'html[data-k-till][data-skin-2027] :is(#cat-pills, #subcat-pills)', item: '.cat-pill', skin: 'select', active: isActive },
    { sel: 'html[data-skin-2027="till"] #pos-boutique #bq-cats', item: '.bq-cat', skin: 'select',
      active: function (el) { return el.classList.contains('on'); } },
    { sel: 'html[data-skin-2027="till"] #pos-maison #mz-cats', item: '.mz-cat', skin: 'select',
      active: function (el) { return el.classList.contains('on'); } },
    { sel: 'html[data-skin-2027="till"] #pos-maison .mz-filter-axis', item: '.mz-axis-btn', skin: 'select',
      active: function (el) { return el.classList.contains('on'); } },
    /* OrderPro, the guest's menu (2027 ordering skin). */
    { sel: 'html[data-skin-2027="ordering"] :is(.menu-tabs, .menu-subtabs)', item: ':scope > .menu-tab', skin: 'select', active: isActive },
    /* Design 2027 dashboard pages (kiwi-page-template, Dec 2026): one opt-in
     * row for every tab, filter or date-range track. A page adds
     * data-kpg-lens on the track and data-kpg-item on each option; nobody
     * edits this file to add another. */
    { sel: '[data-kpg-lens]', item: '[data-kpg-item]', skin: 'page',
      active: function (el) { return el.classList.contains('on') || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true'; } },
    /* brand page demo + any future opt-in markup */
    { sel: '[data-lens-demo]', item: '[data-lens-item]', skin: 'brand',
      active: function (el) { return el.classList.contains('on'); } },
  ];

  var CSS = '' +
    '[data-kw-lens]{position:relative;}' +
    '[data-kw-lens]>:not(.kw-lens){position:relative;z-index:1;}' +
    '.kw-lens{position:absolute;left:0;top:0;width:0;height:0;border-radius:999px;' +
      'opacity:0;pointer-events:none;z-index:0;' +
      'transition:transform .31s ' + SPRING + ',width .31s ' + SPRING + ',' +
        'top .15s ease,height .15s ease;}' +
    '.kw-lens--brand{background:linear-gradient(135deg,var(--atlas) 0%,var(--riad) 100%);' +
      'box-shadow:0 4px 14px -4px rgba(11,110,79,0.45),inset 0 1px 0 rgba(255,255,255,0.16);}' +
    '.kw-lens--select{background:var(--k-select);' +
      'box-shadow:inset 0 0 0 var(--k-select-edge-w,1px) var(--k-line-strong);}' +
    '.kw-lens--surface{background:var(--surface);' +
      'box-shadow:0 1px 2px rgba(0,0,0,0.05),inset 0 1px 0 rgba(255,255,255,0.35);}' +
    'html[data-theme="dark"] .kw-lens--surface{background:var(--ink-soft,#1c2420);' +
      'box-shadow:0 1px 2px rgba(0,0,0,0.3),inset 0 1px 0 rgba(255,255,255,0.07);}' +
    '.kw-lens--page{background:color-mix(in srgb, var(--atlas) 10%, var(--surface));' +
      'box-shadow:inset 0 0 0 1px color-mix(in srgb, var(--atlas) 24%, transparent);}' +
    'html[data-theme="dark"] .kw-lens--page,body[data-vexel-mode="dark"] .kw-lens--page{' +
      'background:color-mix(in srgb, var(--atlas) 26%, var(--surface));' +
      'box-shadow:inset 0 0 0 1px color-mix(in srgb, var(--mint) 24%, transparent);}' +
    '.kw-lens--paper{background:rgba(247,245,240,0.13);' +
      '-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);' +
      'box-shadow:inset 0 1px 0 rgba(255,255,255,0.35),inset 0 0 0 1px rgba(255,255,255,0.07);}' +
    /* tab rows whose chips are rounded-rect, not full pills */
    '.resv-tabs .kw-lens,.kds-pills .kw-lens,.pds-modes .kw-lens,' +
      '.pds-zone-tabs .kw-lens,.sc-pills .kw-lens,.kw-menu-tabs .kw-lens,' +
      '.kx-tabs .kw-lens,.kt-ed-seg .kw-lens,.rmw-og-seg .kw-lens,.mz-mv-seg .kw-lens{border-radius:9px;}' +
    '.kt-pd-days .kw-lens{border-radius:10px;}' +
    '.bk-date-row .kw-lens{border-radius:14px;}' +
    /* the lens carries the active fill — the item itself goes transparent */
    '.dr-pills[data-kw-lens] .dr-pill.on{background:transparent;box-shadow:none;}' +
    '.resv-tabs[data-kw-lens] .resv-tab.on{background:transparent;box-shadow:none;}' +
    '.kds-pills[data-kw-lens] .kds-pill.on{background:transparent;box-shadow:none;}' +
    '.pds-modes[data-kw-lens] .pds-mode.active{background:transparent;box-shadow:none;}' +
    '.pds-zone-tabs[data-kw-lens] .pds-zone.active{background:transparent;box-shadow:none;}' +
    '.sc-pills[data-kw-lens] .sc-pill.on{background:transparent;box-shadow:none;}' +
    '.kw-menu-tabs[data-kw-lens] .kw-menu-tab.on{background:transparent;box-shadow:none;}' +
    '.kx-tabs[data-kw-lens] .kx-tab.on{background:transparent;box-shadow:none;}' +
    '.mi-pill-row[data-kw-lens] .mi-pill.on{background:transparent;box-shadow:none;}' +
    '.kt-ed-seg[data-kw-lens] .kt-ed-segi.on span{background:transparent;box-shadow:none;}' +
    '.rmw-og-seg[data-kw-lens] .rmw-og-segi.on span{background:transparent;box-shadow:none;}' +
    '.mz-mv-seg[data-kw-lens] .mz-mv-segi.on span{background:transparent;box-shadow:none;}' +
    '.kdl-seg[data-kw-lens] .kdl-seg-b.on{background:transparent;box-shadow:none;}' +
    '.kt-pd-days[data-kw-lens] .kt-pd-pill.on{background:transparent;box-shadow:none;}' +
    '.bk-lang[data-kw-lens] button.on{background:transparent;box-shadow:none;}' +
    '.bk-date-row[data-kw-lens] .bk-date.on{background:transparent;border-color:transparent;}' +
    /* the lens replaces the landing tabs\' old static ::after indicator */
    '.audience-tabs[data-kw-lens]::after{display:none !important;}' +
    '@media (prefers-reduced-motion:reduce){.kw-lens{transition:none;}}';

  var attached = [];

  function injectCss() {
    if (document.getElementById('kw-lens-css')) return;
    var st = document.createElement('style');
    st.id = 'kw-lens-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* The kit's lens, when the page loaded it before this file (deferred
     scripts run in document order). */
  var KIT = !!(window.KiwiLens && typeof window.KiwiLens.attach === 'function' && typeof window.KiwiLens.scanner === 'function');

  /* A page's row of tabs or filters scrolls on a phone: the selected one is
   * always brought into view. Never scrollIntoView, which moves the page too. */
  function keepInView(container, cfg) {
    var show = function () {
      if (container.scrollWidth <= container.clientWidth + 1) return;
      var act = Array.prototype.filter.call(container.querySelectorAll(cfg.item), cfg.active)[0];
      if (!act) return;
      var c = container.getBoundingClientRect(), a = act.getBoundingClientRect();
      if (a.left < c.left) container.scrollLeft -= c.left - a.left + 24;
      else if (a.right > c.right) container.scrollLeft += a.right - c.right + 24;
    };
    requestAnimationFrame(show);
    new MutationObserver(show).observe(container, { childList: true, attributes: true, subtree: true, attributeFilter: ['class', 'aria-selected', 'aria-pressed'] });
  }

  function attach(container, cfg) {
    if (container.__kwLens) return;
    if (cfg.skin === 'page') keepInView(container, cfg);
    if (KIT) {
      container.__kwLens = { place: function () {} };
      container.setAttribute('data-kw-lens', cfg.skin);
      /* A column track (the Menu page's section rail on a wide screen)
       stretches along its own axis. */
      var axis = 'x';
      try { if (/^column/.test(getComputedStyle(container).flexDirection)) axis = 'y'; } catch (_) {}
      var rec = window.KiwiLens.attach(container, { item: cfg.item, active: cfg.active, axis: axis, className: 'kw-lens kw-lens--' + cfg.skin });
      /* A row redrawn by innerHTML drops the lens with its old children: put it
       * back first, then glide it to the new selection. */
      if (rec && rec.lens) {
        new MutationObserver(function () {
          if (rec.lens.parentNode === container) return;
          container.insertBefore(rec.lens, container.firstChild);
          var idx = function () {
            var list = container.querySelectorAll(cfg.item);
            for (var i = 0; i < list.length; i++) { if (cfg.active(list[i])) return i; }
            return -1;
          };
          window.KiwiLens.move(container, idx());
          /* The new row can still shift a pixel or two once it is laid out
           * (seen in Arabic): settle on the final box after the glide. */
          setTimeout(function () {
            var calm = false;
            try { calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
            window.KiwiLens.move(container, idx(), { phase: calm ? 'instant' : 'settle' });
          }, 450);
        }).observe(container, { childList: true });
      }
      return;
    }
    var lens = document.createElement('span');
    lens.className = 'kw-lens kw-lens--' + cfg.skin;
    lens.setAttribute('aria-hidden', 'true');
    container.insertBefore(lens, container.firstChild);
    container.setAttribute('data-kw-lens', cfg.skin);

    var st = { l: null, w: null };
    function place(instant) {
      var list = container.querySelectorAll(cfg.item);
      var act = null;
      for (var i = 0; i < list.length; i++) {
        if (cfg.active(list[i])) { act = list[i]; break; }
      }
      if (container.offsetWidth === 0) return;
      if (!act) {
        /* Nothing in this row is the selection (a period chosen elsewhere, a
         * filter cleared). The lens used to stay on the item selected before,
         * so the row gave one answer and the page another. It steps aside and
         * forgets where it was: the next selection lands in place instead of
         * stretching out of a stale one. */
        lens.style.opacity = '0';
        st.l = st.w = null;
        return;
      }
      /* offsetLeft/Top are relative to the (positioned) container — immune to
       * page scroll AND to the row's own horizontal scroll, RTL included. */
      var l = act.offsetLeft, t = act.offsetTop, w = act.offsetWidth, h = act.offsetHeight;
      lens.style.top = t + 'px';
      lens.style.height = h + 'px';
      var set = function (x, width) {
        lens.style.transform = 'translateX(' + x + 'px)';
        lens.style.width = width + 'px';
      };
      lens.style.opacity = '1';
      if (instant || st.l === null) {
        lens.style.transition = 'none'; set(l, w);
        void lens.offsetWidth; lens.style.transition = '';
      } else if (l !== st.l || w !== st.w) {
        var spanL = Math.min(st.l, l);
        var spanW = Math.max(st.l + st.w, l + w) - spanL;
        set(spanL, spanW);                       /* phase 1 · stretch across */
        setTimeout(function () { set(l, w); }, 115); /* phase 2 · settle */
      }
      st.l = l; st.w = w;
    }

    container.__kwLens = { place: place };
    attached.push(container);

    /* Follow active-state changes made by ANY existing handler. */
    new MutationObserver(function () { place(false); })
      .observe(container, { attributes: true, subtree: true, attributeFilter: ['class', 'aria-selected'] });
    /* Reposition silently when the row itself resizes or first becomes visible. */
    if (window.ResizeObserver) {
      new ResizeObserver(function () { place(true); }).observe(container);
    }
    requestAnimationFrame(function () { place(true); });
  }

  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    GROUPS.forEach(function (cfg) {
      if (root.matches && root.matches(cfg.sel)) attach(root, cfg);
      root.querySelectorAll(cfg.sel).forEach(function (el) { attach(el, cfg); });
    });
  }

  function placeAll(instant) {
    attached.forEach(function (c) {
      if (document.contains(c)) c.__kwLens.place(instant);
    });
  }

  function init() {
    injectCss();
    if (KIT) window.KiwiLens.scanner(scan);
    else scan(document);
    /* Late-mounted groups (drawer tab rows, re-rendered sections). */
    /* Every batch that lands before the frame is kept. Dropping the batches
     * that arrived while a frame was already queued lost whole re-renders:
     * the Menu page's section and tab rows, painted by an innerHTML swap
     * among other mutations, were never lensed. */
    var queued = false, added = [];
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        m.addedNodes.forEach(function (n) { if (n.nodeType === 1) added.push(n); });
      });
      if (queued || !added.length) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        var batch = added; added = [];
        batch.forEach(function (n) { if (n.isConnected) scan(n); });
      });
    }).observe(document.body, { childList: true, subtree: true });
    /* The 2027 groups are scoped by attributes the tills set on <html> while
     * they boot (data-k-till, data-skin-2027): scan again when one arrives. */
    new MutationObserver(function () { scan(document); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-k-till', 'data-skin-2027'] });
    window.addEventListener('resize', function () { placeAll(true); });
    window.addEventListener('kiwi:langchange', function () {
      requestAnimationFrame(function () { placeAll(true); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  if (!KIT) window.KiwiLens = { rescan: function () { scan(document); }, refresh: function () { placeAll(true); } };
})();
