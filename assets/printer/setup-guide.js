/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · the printer guide · assets/printer/setup-guide.js
 * ---------------------------------------------------------------------------
 * The printer window (assets/printer/pairing-ui.js) lists every way to print at
 * once. This guide stands in front of it and asks one thing at a time:
 *
 *   how is the printer plugged in? → find it → print a test → « did it come out? »
 *
 * Nothing is saved before the merchant has seen paper. Once a printer is set,
 * the window opens on that printer instead of on settings. Everything the old
 * window offers stays below, folded under « Réglages avancés », with its own code.
 *
 * Loaded with the window by assets/printer-bridge.js, which calls
 * the function given to core.guide once the window is open. If this file
 * cannot load, the window opens as before.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function (core) {
  'use strict';
  if (!core) return;
  var UA = navigator.userAgent || '';
  var OS = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) ? 'ios'
    : /Android/.test(UA) ? 'android' : /CrOS/.test(UA) ? 'chromeos'
    : /Windows NT 6\./.test(UA) ? 'oldwin' : /Windows/.test(UA) ? 'win'
    : /Macintosh/.test(UA) ? 'mac' : 'linux';
  var DESKTOP = OS === 'win' || OS === 'mac' || OS === 'oldwin' || OS === 'linux';
  var FILES = { win: '/downloads/Kiwi-Imprimante.exe', oldwin: '/downloads/Kiwi-Imprimante-Windows-7.exe', mac: '/downloads/Kiwi-Imprimante-Mac.zip' };
  /* Chrome says « Windows NT 10.0 » even on Windows 7, whose last Chrome is 109. The file
   * for Windows 7 is 32-bit and runs on every Windows: whoever may need it gets it. */
  if (OS === 'win' && +(/Chrome\/(\d+)/.exec(UA) || [0, 999])[1] <= 109) OS = 'oldwin';
  try {
    if (OS === 'win' && navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      navigator.userAgentData.getHighEntropyValues(['bitness', 'platformVersion']).then(function (v) {
        if (/^0\./.test(v.platformVersion || '')) OS = 'oldwin'; // 0.1 Windows 7, 0.2 and 0.3 Windows 8
        else if (v.bitness === '32') FILES.win = FILES.oldwin;
      }, function () {});
    }
  } catch (_) {}

  /* French keeps its « » and ? on the same line as the word they belong to. */
  function tr(s) {
    var own = core.guideWords()[s], l = own && core.lang();
    return (own && l !== 'fr' ? own[l === 'ar' ? 1 : 0] : core.say(s)).replace(/« /g, '«\u00a0').replace(/ ([»?!:])/g, '\u00a0$1');
  }
  // ── small DOM helper: text is always text, never markup ─────────────────────
  function h(tag, props) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'text') el.textContent = tr(v);
      else if (k === 'raw') el.appendChild(document.createElement('bdi')).textContent = v;
      else if (k === 'on') el.addEventListener('click', v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) el.appendChild(arguments[i]);
    return el;
  }
  function icon(name) { return h('span', { 'class': 'kpg-ic', 'aria-hidden': 'true' }, h('i', { 'data-icon': name })); }
  function button(text, on, kind) {
    return h('button', { type: 'button', 'class': 'kpg-b' + (kind ? ' ' + kind : ''), text: text, on: on, 'data-activation': 'write' });
  }

  function css() {
    if (document.getElementById('kpg-style')) return;
    var st = document.createElement('style'); st.id = 'kpg-style';
    var vars = function (bg, card, soft, ink, ink2, line, accent, on, tint, warn, warnBg) {
      return '--g-bg:var(--k-bg,' + bg + ');--g-card:var(--k-surface-1,' + card + ');--g-soft:var(--k-surface-2,' + soft + ');--g-ink:var(--k-ink-1,' + ink + ');--g-ink2:var(--k-ink-2,' + ink2 +
        ');--g-line:var(--k-line,' + line + ');--g-accent:var(--k-accent-ink,' + accent + ');--g-fill:var(--k-accent,' + accent + ');--g-on:var(--k-on-accent,' + on + ');--g-tint:var(--k-accent-tint,' + tint +
        ');--g-warn:var(--k-warning,' + warn + ');--g-warnbg:var(--k-warning-tint,' + warnBg + ');';
    };
    st.textContent =
      '#kpr-card.kpg{' + vars('#F7F5F0', '#FFFDFA', '#EFECE5', '#0A0F0D', '#454B47', '#E2DDD2', '#0B6E4F', '#FFFDFA', '#E2EFE8', '#8A5300', '#FBEBCB') + '--g-edge:transparent;background:var(--g-bg);color:var(--g-ink);}' +
      ':is(html[data-caisse-theme="dark"],html[data-theme="dark"]) #kpr-card.kpg{' + vars('#121816', '#1A211F', '#232B28', '#EEF1EC', '#B9C2BC', '#2C3532', '#7DF2B0', '#06231A', '#16302A', '#F0C070', '#33280F') + '--g-edge:var(--g-line);background:var(--g-bg);}' +
      '#kpr-card.kpg .kpr-head{background:var(--g-bg);border-bottom:0;padding-bottom:8px;margin-bottom:8px;}#kpr-card.kpg .kpr-head>.kpr-ic{display:none;}' +
      '#kpr-card.kpg h2{font-size:1.375rem;line-height:1.25;font-weight:600;margin:6px 0 2px;color:var(--g-ink);}' +
      '.kpg-v{display:grid;gap:12px;margin:0 0 20px;}.kpg-v:focus{outline:none;}' +
      '.kpg-v h3{margin:0;font-size:1.125rem;line-height:1.35;font-weight:600;color:var(--g-ink);}' +
      '.kpg-v p,.kpg-v li{margin:0;font-size:1rem;line-height:1.45;color:var(--g-ink2);}' +
      '.kpg-ic{flex:none;display:inline-grid;place-items:center;width:48px;height:48px;border-radius:14px;background:var(--g-tint);color:var(--g-accent);}.kpg-ic svg{width:26px;height:26px;}.kpg-ic:not(:has(svg)){display:none;}' +
      '.kpg-c{display:flex;align-items:center;gap:14px;width:100%;min-height:80px;padding:14px 16px;border:0;border-radius:18px;background:var(--g-card);box-shadow:inset 0 0 0 1px var(--g-edge);color:var(--g-ink);font:inherit;text-align:start;}' +
      'button.kpg-c{cursor:pointer;}button.kpg-c:active{background:var(--g-soft);}' +
      '.kpg-c>span:nth-child(2),.kpg-c>div{flex:1;min-width:0;display:grid;gap:2px;}.kpg-c b{font-size:1.0625rem;font-weight:600;overflow-wrap:anywhere;}.kpg-c small{font-size:.9375rem;line-height:1.4;color:var(--g-ink2);}' +
      '.kpg-c[aria-checked="true"]{box-shadow:inset 0 0 0 2px var(--g-accent);}' +
      '.kpg-c .kpg-dot{flex:none;width:24px;height:24px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--g-line);}.kpg-c[aria-checked="true"] .kpg-dot{box-shadow:inset 0 0 0 7px var(--g-accent);}' +
      '.kpg-c small.ok{color:var(--g-accent);}.kpg-c small.warn{color:var(--g-warn);}' +
      '.kpg-tag{justify-self:start;padding:2px 10px;border-radius:999px;background:var(--g-tint);color:var(--g-accent);font-size:.875rem;font-weight:600;}' +
      '.kpg-b{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;padding:12px 20px;border:0;border-radius:999px;background:var(--g-soft);color:var(--g-ink);font:inherit;font-size:1rem;font-weight:600;text-align:center;text-decoration:none;cursor:pointer;box-sizing:border-box;}' +
      '.kpg-b.kpg-go{min-height:56px;background:var(--g-fill);color:var(--g-on);}.kpg-b.kpg-link{width:auto;justify-self:center;min-height:44px;background:none;color:var(--g-accent);}' +
      '.kpg-b.kpg-sm{width:auto;min-height:44px;flex:none;background:var(--g-tint);color:var(--g-accent);}.kpg-v>div:empty{display:none;}' +
      '.kpg-b:active{transform:scale(.985);}.kpg-b:disabled{opacity:.55;cursor:default;transform:none;}' +
      '#kpr-card.kpg :is(.kpg-b,.kpg-c,.kpg-adv>summary,.kpg-seg button):focus-visible{outline:2px solid var(--g-accent);outline-offset:3px;}' +
      '.kpg-two{display:flex;gap:10px;}.kpg-two .kpg-b{flex:1;}' +
      '.kpg-note{padding:14px 16px;border-radius:16px;background:var(--g-warnbg);}.kpg-v .kpg-note p,.kpg-note{color:var(--g-warn);}' +
      '.kpg-steps{display:grid;gap:12px;margin:0;padding:0;list-style:none;counter-reset:s;}' +
      '.kpg-steps>li{counter-increment:s;position:relative;display:grid;grid-template-columns:minmax(0,1fr);gap:4px;padding:16px;padding-inline-start:60px;border-radius:18px;background:var(--g-card);box-shadow:inset 0 0 0 1px var(--g-edge);}' +
      '.kpg-steps>li::before{content:counter(s);position:absolute;top:16px;inset-inline-start:16px;width:32px;height:32px;border-radius:50%;background:var(--g-tint);color:var(--g-accent);font-weight:600;display:grid;place-items:center;}' +
      '.kpg-steps b{color:var(--g-ink);font-weight:600;font-size:1.0625rem;line-height:32px;}.kpg-steps .kpg-b{margin-top:8px;}' +
      '.kpg-win{margin-top:8px;padding:14px;border-radius:12px;background:var(--k-inverse,#1C2320);color:#F7F5F0;display:grid;gap:8px;font-size:.875rem;line-height:1.4;}' +
      '.kpg-win u{justify-self:start;text-underline-offset:3px;}.kpg-win span{justify-self:end;padding:4px 12px;border:1px solid currentColor;}' +
      '.kpg-win u,.kpg-win span{outline:2px solid #7DF2B0;outline-offset:3px;border-radius:2px;}' +
      '.kpg-wait{display:flex;align-items:center;gap:10px;justify-content:center;min-height:44px;}.kpg-wait::before{content:"";width:18px;height:18px;border-radius:50%;border:2px solid var(--g-line);border-top-color:var(--g-accent);animation:kpg-turn 1s linear infinite;}' +
      '@keyframes kpg-turn{to{transform:rotate(360deg);}}@media (prefers-reduced-motion:reduce){.kpg-wait::before{animation-duration:4s;}}' +
      '.kpg-seg{display:flex;gap:4px;padding:4px;border-radius:999px;background:var(--g-soft);}.kpg-seg button{flex:1;min-height:44px;border:0;border-radius:999px;background:none;color:var(--g-ink2);font:inherit;font-size:.9375rem;font-weight:600;cursor:pointer;}' +
      '.kpg-seg button[aria-checked="true"]{background:var(--g-card);color:var(--g-ink);}' +
      '.kpg-in{width:100%;box-sizing:border-box;min-height:52px;padding:12px 16px;border:1px solid var(--g-line);border-radius:14px;background:var(--g-card);color:var(--g-ink);font:inherit;font-size:1.0625rem;}.kpg-in:focus{outline:2px solid var(--g-accent);outline-offset:1px;}' +
      '.kpg-tips{margin:0;padding-inline-start:20px;display:grid;gap:8px;}' +
      '#kpr-card .kpg-adv{border-top:1px solid var(--g-line);padding-top:4px;}.kpg-adv>summary{cursor:pointer;list-style:none;min-height:48px;display:flex;align-items:center;justify-content:space-between;color:var(--g-ink2);font-size:1rem;font-weight:600;}' +
      '.kpg-adv>summary::-webkit-details-marker{display:none;}.kpg-adv>summary::after{content:"";width:8px;height:8px;margin-inline-end:6px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);}.kpg-adv[open]>summary::after{transform:rotate(225deg);}';
    document.head.appendChild(st);
  }

  // ── what the computer says about its printers ───────────────────────────────
  /* An older bridge only sends names: recognise the PDF and fax « printers » here. */
  var NOT_PAPER = /pdf|xps|onenote|fax|anydesk|teamviewer/i;
  function readPrinters() {
    var to = core.withTimeout(null, 9000);
    return fetch(core.bridgeBase() + '/kiwi/printers', { headers: core.bridgeHeaders(), signal: to.signal, cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        to.done();
        if (!j || !Array.isArray(j.printers)) return null;
        var list = Array.isArray(j.details) ? j.details : j.printers.map(function (n) { return { name: n, 'virtual': NOT_PAPER.test(n) }; });
        list = list.map(function (p) { return Object.assign({ isDefault: p.name === j['default'] }, p); });
        var score = function (p) { return (p['virtual'] ? -100 : 0) + (p.receipt ? 10 : 0) + (/^usb|^dot4/i.test(p.port || '') ? 4 : 0) + (p.isDefault ? 2 : 0) - (p.offline ? 1 : 0); };
        return list.sort(function (a, b) { return score(b) - score(a); });
      })
      .catch(function () { to.done(); return null; });
  }
  /* The same route as every ticket, plus `check`: the app answers with what the
     computer did of it (out, waiting, no paper…). An older bridge ignores it. */
  function printOnComputer(name, bytes) {
    return core.saveBridgeTarget({ osPrinter: name }).then(function (s) {
      if (!s || !s.ok) return { ok: false, reason: s && s.error };
      var to = core.withTimeout(null, 20000);
      return fetch(core.bridgeBase() + '/kiwi/print', {
        method: 'POST', headers: core.bridgeHeaders({ 'Content-Type': 'application/json' }), signal: to.signal,
        body: JSON.stringify({ printerName: name, dataB64: window.KiwiEscPos.toB64(bytes), check: true }),
      }).then(function (r) { return r.json(); }).then(function (j) { to.done(); return { ok: !!j.ok, state: j.state, reason: j.error }; },
        function () { to.done(); return { ok: false, reason: 'bridge-unreachable' }; });
    });
  }
  function deliver(t, bytes) {
    if (t.kind === 'os') return printOnComputer(t.name, bytes);
    if (t.kind === 'ip') return core.printBytesToTarget(bytes, { type: 'ip', ip: t.ip, port: t.port || 9100 });
    return core.printBytesToTarget(bytes, { type: t.kind });
  }
  /* The printer tickets go to today, in the order printBytes() tries them. */
  function current() {
    var c = core.getConfig();
    if (core.nativeSocket() && c.ip) return { kind: 'ip', ip: c.ip, port: c.port, name: c.ip };
    if (core.btConnected()) return { kind: 'bt', name: core.bt.name };
    if (core.usbConnected()) return { kind: 'usb', name: core.usb.name };
    if (c.osPrinter) return { kind: 'os', name: c.osPrinter };
    if (c.ip) return { kind: 'ip', ip: c.ip, port: c.port, name: c.ip };
    return null;
  }
  function keep(t, paper) {
    var api = window.KiwiPrinter, device = core.usb.device;
    /* The browser gives a granted USB printer back at every load, and it would
       take the tickets again: choosing another one has to let it go. */
    if (t.kind !== 'usb' && device) { api.disconnectUsb(); if (device.forget) setTimeout(function () { device.forget().catch(function () {}); }, 500); }
    if (t.kind !== 'bt' && core.btConnected()) api.disconnectBluetooth();
    if (t.kind === 'os') return core.setConfig({ osPrinter: t.name, ip: '', paper: paper });
    if (t.kind === 'ip') return core.setConfig({ ip: t.ip, port: String(t.port || 9100), osPrinter: '', paper: paper });
    return core.setConfig({ paper: paper });
  }
  /* Chrome asks before a site may talk to this computer. Unknown name or an
     older browser: no opinion. */
  function localAccess() {
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve('');
    var ask = function (name) { return navigator.permissions.query({ name: name }).then(function (p) { return p.state; }); };
    return Promise.resolve().then(function () { return ask('loopback-network'); })
      .catch(function () { return ask('local-network-access'); }).catch(function () { return ''; });
  }

  function mount(context) {
    var card = document.getElementById('kpr-card');
    if (!card || card.classList.contains('kpg')) return;
    css();
    card.classList.add('kpg');
    context = context || {};
    var fromPrint = !!(context.onBrowserPrint || context.onSavePdf);
    var title = card.querySelector('h2'), sub = card.querySelector('.kpr-sub');
    if (!fromPrint && title) title.textContent = tr('Imprimante');
    if (sub) { if (fromPrint) sub.textContent = tr('Imprimez tout de suite, ou branchez une imprimante pour que les tickets sortent seuls.'); else sub.remove(); }

    var view = h('section', { 'class': 'kpg-v', tabindex: '-1', 'aria-live': 'polite' });
    var advanced = h('details', { 'class': 'kpg-adv' }, h('summary', { text: 'Réglages avancés' }));
    Array.prototype.slice.call(card.children).forEach(function (el) {
      if (el.matches('.kpr-bt:not(#kpr-unprinted)')) advanced.appendChild(el);
    });
    card.appendChild(view);
    card.appendChild(advanced);

    var turn = 0, timer = null, paper = String(core.getConfig().paper || '80') === '58' ? '58' : '80';
    /* Every screen gets a number: an answer that arrives for an older one is dropped. */
    function show() {
      turn++; clearTimeout(timer);
      var had = view.contains(document.activeElement);
      view.textContent = '';
      for (var i = 0; i < arguments.length; i++) if (arguments[i]) view.appendChild(arguments[i]);
      if (had) view.focus({ preventScroll: true });
      if (card.scrollTop) card.scrollTop = 0;
      return turn;
    }
    function live(mine) { return mine === turn && card.isConnected; }
    function later(mine, ms, fn) { timer = setTimeout(function () { if (live(mine)) fn(); }, ms); }
    function back(to) { return button('Retour', to || choose, 'kpg-link'); }

    function openAdvanced(id) {
      advanced.open = true;
      var el = card.querySelector(id);
      if (el) { if (el.tagName === 'DETAILS') el.open = true; el.scrollIntoView({ block: 'start' }); }
    }

    // ── a printer is set ──────────────────────────────────────────────────────
    function home(t, fresh) {
      var READY = fresh ? 'Prête. Les tickets sortent maintenant tout seuls.' : 'Prête';
      var state = h('small', { text: fresh || t.kind === 'bt' || t.kind === 'usb' ? READY : 'Vérification…', 'class': fresh ? 'ok' : '' });
      var note = h('p', { role: 'status' });
      var fix = h('div');
      var test = button('Imprimer un ticket test', function () { run(t, test, function () { home(t); }); }, 'kpg-go');
      var drawer = button('Ouvrir le tiroir-caisse', function () {
        drawer.disabled = true;
        deliver(t, window.KiwiEscPos.builder().init().drawer().bytes()).then(function (r) {
          drawer.disabled = false;
          note.textContent = tr(r.ok ? 'Tiroir toujours fermé ? Branchez son câble derrière l’imprimante et tournez sa clé à la verticale.' : 'L’imprimante ne répond pas. Vérifiez qu’elle est allumée.');
        }, function () { drawer.disabled = false; });
      });
      var mine = show(
        h('div', { 'class': 'kpg-c' }, icon('print'), h('div', {}, h('b', { raw: t.name || '' }), state)),
        fix, test, drawer, note, button('Changer d’imprimante', choose, 'kpg-link'));
      function tell(text, good) { state.textContent = tr(text); state.className = good ? 'ok' : 'warn'; }
      if (t.kind === 'bt' || t.kind === 'usb') { state.className = 'ok'; return; }
      if (t.kind === 'ip') { if (!fresh) state.textContent = tr('Wi-Fi ou câble réseau'); return; }
      (function check() {
        core.ping().then(function (p) {
          if (!live(mine)) return null;
          if (p) return readPrinters().then(function (list) {
            if (!live(mine)) return;
            fix.textContent = '';
            var me = (list || []).filter(function (x) { return x.name === t.name; })[0];
            if (!list) tell(READY, true);
            else if (!me) tell('Cet ordinateur ne trouve plus cette imprimante. Rebranchez-la ou changez d’imprimante.');
            else if (me.offline) tell('Éteinte ou débranchée');
            else tell(READY, true);
            /* The bridge people started by hand before « Kiwi Imprimante » existed. */
            if (!p.desktop && (OS === 'win' || OS === 'oldwin' || OS === 'mac')) fix.appendChild(h('div', { 'class': 'kpg-c' }, h('div', {}, h('b', { text: 'Nouvelle version disponible' }), h('small', { text: 'Plus rapide, et elle se met à jour toute seule.' })), button('Installer', function () { install(function () { home(t); }, true); }, 'kpg-sm')));
            later(mine, 5000, check);
          });
          return core.relayProbe().then(function (r) {
            if (!live(mine)) return;
            if (r && r.online) { tell('Prête, par l’ordinateur du comptoir', true); return; }
            tell('Kiwi Imprimante ne tourne pas sur cet ordinateur.');
            if (DESKTOP && !fix.firstChild) fix.appendChild(button('Réparer', function () { install(function () { home(t); }); }));
            later(mine, 4000, check);
          });
        });
      })();
    }

    // ── 1 · the one question ──────────────────────────────────────────────────
    function choice(ic, name, hint, on) {
      return h('button', { type: 'button', 'class': 'kpg-c', on: on }, icon(ic), h('span', {}, h('b', { text: name }), h('small', { text: hint })));
    }
    function choose() {
      var t = current();
      show(
        h('h3', { text: 'Comment l’imprimante est-elle branchée ?' }),
        choice('usb', 'Câble USB', 'Le câble va de l’imprimante à cet appareil', usb),
        choice('wifi', 'Wi-Fi ou câble réseau', 'L’imprimante est reliée à la box', network),
        navigator.bluetooth ? choice('bluetooth', 'Bluetooth', 'Petite imprimante portable, sans câble', bluetooth) : null,
        t ? back(function () { home(t); }) : null);
    }

    // ── 2 · USB ───────────────────────────────────────────────────────────────
    function usb() {
      if (!DESKTOP) { if (core.usbSupported()) direct(); else tablet(); return; }
      var mine = show(h('p', { 'class': 'kpg-wait', text: 'Recherche de l’imprimante…' }));
      core.ping().then(function (p) {
        if (!live(mine)) return;
        if (p) pick(); else if (OS === 'linux' && core.usbSupported()) direct(); else install(pick);
      });
    }
    /* The browser holds the cable itself: Android, ChromeOS, Linux. */
    function direct() {
      var note = h('p', { role: 'status' });
      var go = button('Choisir l’imprimante', function () {
        go.disabled = true;
        core.connectUsb().then(function (r) { ready({ kind: 'usb', name: r.name }); }, function (e) {
          go.disabled = false;
          note.textContent = tr(/NotFound|cancel|selected/i.test(String(e && (e.name + e.message))) ? 'Aucune imprimante choisie. Vérifiez qu’elle est allumée, puis réessayez.' : 'L’imprimante n’a pas pu être ouverte. Débranchez son câble, rebranchez-le, puis réessayez.');
        });
      }, 'kpg-go');
      show(h('h3', { text: 'Branchez et allumez l’imprimante' }), h('p', { text: 'Une petite fenêtre s’ouvre : touchez votre imprimante, puis « Connecter ».' }), go, note, back());
    }
    function bluetooth() {
      var note = h('p', { role: 'status' });
      var go = button('Chercher l’imprimante', function () {
        go.disabled = true;
        core.connectBluetooth().then(function (r) { ready({ kind: 'bt', name: (r && r.name) || core.bt.name }); }, function (e) {
          go.disabled = false;
          note.textContent = tr(/NotFound|cancel|User|chooser/i.test(String(e && (e.name + e.message))) ? 'Aucune imprimante choisie. Vérifiez qu’elle est allumée, puis réessayez.' : 'La connexion n’a pas abouti. Éteignez l’imprimante, rallumez-la, puis réessayez.');
        });
      }, 'kpg-go');
      show(h('h3', { text: 'Allumez l’imprimante et posez-la près de vous' }), h('p', { text: 'Une petite fenêtre s’ouvre : touchez votre imprimante, puis « Associer ».' }), go, note, back());
    }

    /* The small app. The screen moves on by itself as soon as it answers. */
    function install(then, upgrade) {
      if (OS === 'linux') {
        show(h('h3', { text: 'Installez le programme d’impression' }),
          h('p', { text: 'Cet ordinateur a besoin d’une version particulière. La page de téléchargement vous donne la bonne.' }),
          h('a', { 'class': 'kpg-b kpg-go', href: core.BRIDGE_DOWNLOAD, target: '_blank', rel: 'noopener', text: 'Ouvrir la page de téléchargement' }),
          h('p', { 'class': 'kpg-wait', text: 'En attente de l’installation…' }), back());
      } else {
        var file = h('a', { 'class': 'kpg-b kpg-go', href: FILES[OS], download: true, text: 'Télécharger Kiwi Imprimante' });
        /* Windows 7 knows nothing of the SmartScreen screen: one plain question. Its last Chrome keeps downloads at the bottom. */
        var second = /Windows NT 6\.[01]/.test(UA)
          ? h('li', {}, h('b', { text: 'Ouvrez le fichier téléchargé' }),
            h('p', { text: 'Il est en bas du navigateur. Si Windows demande, cliquez ici :' }),
            h('div', { 'class': 'kpg-win', 'aria-hidden': 'true' }, h('b', { text: 'Voulez-vous exécuter ce fichier ?', style: 'color:inherit;line-height:1.3' }), h('span', { text: 'Exécuter' })))
          : OS === 'win' || OS === 'oldwin'
          ? h('li', {}, h('b', { text: 'Ouvrez le fichier téléchargé' }),
            h('p', { text: 'Il est en haut à droite du navigateur. Si Windows affiche cet écran, cliquez aux deux endroits entourés :' }),
            h('div', { 'class': 'kpg-win', 'aria-hidden': 'true' }, h('b', { text: 'Windows a protégé votre ordinateur', style: 'color:inherit;line-height:1.3' }), h('u', { text: 'Informations complémentaires' }), h('span', { text: 'Exécuter quand même' })))
          : h('li', {}, h('b', { text: 'Ouvrez le fichier téléchargé' }),
            h('p', { text: 'Ouvrez-le, puis ouvrez Kiwi Imprimante. Si le Mac refuse : Réglages Système, Confidentialité et sécurité, puis « Ouvrir quand même ».' }));
        show(h('h3', { text: upgrade ? 'La nouvelle version remplace l’ancienne' : 'Une petite installation, une seule fois' }),
          h('ol', { 'class': 'kpg-steps' },
            h('li', {}, h('b', { text: 'Téléchargez' }), file), second,
            h('li', {}, h('b', { text: 'Revenez ici' }), h('p', { 'class': 'kpg-wait', style: 'justify-content:flex-start', text: 'Cet écran avance tout seul…' }))),
          back());
      }
      var mine = turn, warned = false;
      (function wait() {
        core.ping().then(function (p) {
          if (!live(mine)) return;
          if (p && (!upgrade || p.desktop)) { then(); return; }
          if (!p) localAccess().then(function (state) {
            if (!live(mine)) return;
            if (state === 'denied' && !warned) {
              warned = true;
              view.insertBefore(h('div', { 'class': 'kpg-note', role: 'alert' }, h('p', { text: 'Le navigateur empêche Kiwi de parler à l’imprimante. Cliquez sur l’icône à gauche de l’adresse du site, puis autorisez « Réseau local » ou « Applis sur l’appareil ».' })), view.firstChild);
            }
          });
          later(mine, 2000, wait);
        });
      })();
    }

    function radio(items, chosen, onPick, cls, make) {
      var group = h('div', { role: 'radiogroup', 'class': cls });
      items.forEach(function (it) {
        var b = make(it); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(it === chosen));
        b.addEventListener('click', function () {
          group.querySelectorAll('[role="radio"]').forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
          onPick(it);
        });
        group.appendChild(b);
      });
      return group;
    }
    function paperChoice() {
      var box = radio(['80', '58'], paper, function (v) { paper = v; }, 'kpg-seg', function (v) {
        return h('button', { type: 'button', text: v === '80' ? 'Papier large (80 mm)' : 'Papier étroit (58 mm)' });
      });
      box.setAttribute('aria-label', tr('Largeur papier'));
      return box;
    }

    // ── 3 · which printer ─────────────────────────────────────────────────────
    function pick() {
      var mine = show(h('p', { 'class': 'kpg-wait', text: 'Recherche de l’imprimante…' }));
      readPrinters().then(function (list) {
        if (!live(mine)) return;
        if (!list) { install(pick); return; }
        var real = list.filter(function (p) { return !p['virtual']; });
        if (real.length) { choosePrinter(real); return; }
        mine = show(h('h3', { text: 'Cet ordinateur ne voit pas encore l’imprimante' }),
          h('ol', { 'class': 'kpg-tips' },
            h('li', { text: 'Allumez-la et branchez son câble USB.' }),
            h('li', { text: 'Installez son pilote : il est sur le CD de la boîte ou sur le site de la marque.' })),
          drivers(), h('p', { 'class': 'kpg-wait', text: 'Cet écran avance tout seul…' }), back());
        (function again() { later(mine, 3000, function () { readPrinters().then(function (l) {
          if (!live(mine)) return;
          if (l && l.some(function (p) { return !p['virtual']; })) pick(); else again();
        }); }); })();
      });
    }
    function drivers() {
      var link = h('a', { 'class': 'kpg-b', target: '_blank', rel: 'noopener noreferrer', text: 'Ouvrir la page du pilote', hidden: true });
      var sel = h('select', { 'class': 'kpg-in', 'aria-label': tr('Marque de l’imprimante') }, h('option', { value: '', text: 'Marque de l’imprimante' }));
      core.MODELS.forEach(function (m) { if (m.driver) sel.appendChild(h('option', { value: m.driver, raw: m.label })); });
      sel.addEventListener('change', function () { link.hidden = !sel.value; link.setAttribute('href', sel.value); });
      return h('div', { style: 'display:grid;gap:10px' }, sel, link);
    }
    function choosePrinter(list) {
      var saved = core.getConfig().osPrinter;
      var chosen = list.filter(function (p) { return p.name === saved; })[0] || list[0];
      var shown = list.slice(0, 4);
      if (shown.indexOf(chosen) < 0) shown[3] = chosen;
      var row = function (p) {
        var where = p.offline ? 'Éteinte ou débranchée' : /^usb|^dot4/i.test(p.port || '') ? 'Câble USB' : /^(ip_|\d+\.|wsd|socket|ipp|dnssd|lpd)/i.test(p.port || '') ? 'Wi-Fi ou câble réseau' : '';
        return h('button', { type: 'button', 'class': 'kpg-c' }, h('span', { 'class': 'kpg-dot', 'aria-hidden': 'true' }),
          h('span', {}, h('b', { raw: p.name }), where ? h('small', { text: where, 'class': p.offline ? 'warn' : '' }) : null, p === list[0] && p.receipt && list.length > 1 ? h('span', { 'class': 'kpg-tag', text: 'Recommandée' }) : null));
      };
      var rows = function (items) { return radio(items, chosen, function (p) { chosen = p; }, 'kpg-list', row); };
      var box = rows(shown); box.style.cssText = 'display:grid;gap:10px'; box.setAttribute('aria-label', tr('Imprimante'));
      var more = list.length > shown.length ? button('Afficher les autres imprimantes', function () {
        var all = rows(list); all.style.cssText = box.style.cssText; box.replaceWith(all); more.remove();
      }, 'kpg-link') : null;
      var test = button('Imprimer un ticket test', function () { run({ kind: 'os', name: chosen.name }, test, pick); }, 'kpg-go');
      show(h('h3', { text: list.length > 1 ? 'Laquelle imprime les tickets ?' : 'Imprimante trouvée' }), box, more, paperChoice(), test, back());
    }
    /* USB or Bluetooth held by the browser: already chosen, only the paper is left. */
    function ready(t) {
      var test = button('Imprimer un ticket test', function () { run(t, test, function () { ready(t); }); }, 'kpg-go');
      show(h('h3', { text: 'Imprimante trouvée' }), h('div', { 'class': 'kpg-c' }, icon('print'), h('div', {}, h('b', { raw: t.name || '' }))), paperChoice(), test, back());
    }

    // ── 2 · network ───────────────────────────────────────────────────────────
    function network() {
      var socket = core.nativeSocket();
      if (socket) { scan(socket); return; }
      var mine = show(h('p', { 'class': 'kpg-wait', text: 'Recherche de l’imprimante…' }));
      core.ping().then(function (p) {
        if (!live(mine)) return null;
        if (p) { scan(null); return null; }
        if (DESKTOP) { install(function () { scan(null); }); return null; }
        return core.relayProbe(true).then(function (r) { if (live(mine)) { if (r && r.online) address([]); else tablet(); } });
      });
    }
    function scan(socket) {
      if (!core.printQueueIdle()) {
        var held = show(h('p', { 'class': 'kpg-wait', text: 'Une impression est en cours. La recherche démarre juste après.' }), back());
        later(held, 1500, function () { scan(socket); }); return;
      }
      var mine = show(h('p', { 'class': 'kpg-wait', text: 'Recherche sur le réseau. Cela prend quelques secondes…' }), back());
      var to = core.withTimeout(null, 30000);
      (socket
        ? socket.scan({ port: 9100, timeoutMs: 600 }).then(function (r) { return (r && r.hosts || []).map(function (x) { return x.host; }); })
        : fetch(core.bridgeBase() + '/kiwi/scan', { headers: core.bridgeHeaders(), signal: to.signal }).then(function (r) { return r.json(); }).then(function (j) { return (j.printers || []).map(function (x) { return x.ip; }); })
      ).then(function (ips) { to.done(); if (live(mine)) address(ips); }, function () { to.done(); if (live(mine)) address([]); });
    }
    function address(ips) {
      var chosen = ips[0] || '';
      var box = ips.length ? radio(ips, chosen, function (ip) { chosen = ip; input.value = ip; }, 'kpg-list', function (ip) {
        return h('button', { type: 'button', 'class': 'kpg-c' }, h('span', { 'class': 'kpg-dot', 'aria-hidden': 'true' }), h('span', {}, h('b', { raw: ip }), h('small', { text: 'Imprimante du réseau' })));
      }) : null;
      if (box) { box.style.cssText = 'display:grid;gap:10px'; box.setAttribute('aria-label', tr('Imprimante')); }
      var input = h('input', { 'class': 'kpg-in', inputmode: 'decimal', dir: 'ltr', placeholder: '192.168.1.50', autocomplete: 'off', 'aria-label': tr('Adresse de l’imprimante'), value: ips.length ? chosen : core.getConfig().ip || '' });
      var note = h('p', { role: 'status' });
      var test = button('Imprimer un ticket test', function () {
        var ip = input.value.trim();
        if (!/^(?:\d{1,3}\.){3}\d{1,3}$|^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)+$/i.test(ip) || (/^[\d.]+$/.test(ip) && ip.split('.').some(function (n) { return n > 255; }))) { note.textContent = tr('L’adresse ressemble à 192.168.1.50'); input.focus(); return; }
        run({ kind: 'ip', ip: ip, port: 9100, name: ip }, test, function () { address(ips); });
      }, 'kpg-go');
      var typed = h('details', {}, h('summary', { text: 'Écrire l’adresse moi-même', style: 'min-height:44px;cursor:pointer;color:var(--g-accent);font-weight:600;line-height:44px' }), input);
      show(h('h3', { text: ips.length > 1 ? 'Laquelle imprime les tickets ?' : ips.length ? 'Imprimante trouvée' : 'Quelle est l’adresse de l’imprimante ?' }),
        ips.length ? box : h('p', { text: 'Elle est écrite sur le ticket que l’imprimante sort quand on l’allume en gardant appuyé le bouton du papier (FEED).' }),
        ips.length ? typed : input, note, paperChoice(), test,
        DESKTOP || core.nativeSocket() ? button('Chercher à nouveau', function () { scan(core.nativeSocket()); }, 'kpg-link') : null, back());
    }
    /* A tablet has no USB port for this, and its browser cannot reach the network
       printer either: the counter computer prints for it. */
    function tablet() {
      show(h('h3', { text: 'L’ordinateur du comptoir imprime pour la tablette' }),
        h('ol', { 'class': 'kpg-steps' },
          h('li', {}, h('b', { text: 'Sur l’ordinateur' }), h('p', { text: 'Installez Kiwi Imprimante depuis kiwi-os.com/printer.' })),
          h('li', {}, h('b', { text: 'Ici' }), h('p', { text: 'Demandez un code, puis tapez-le sur l’ordinateur.' }), button('Associer l’ordinateur', function () {
            openAdvanced('#kpr-relay');
            var b = card.querySelector('#kpr-relay-pair'); if (b) b.click();
          }, 'kpg-go'))),
        h('p', { text: 'Imprimante Wi-Fi ? L’app Kiwi Pro imprime sans ordinateur.' }), back());
    }

    // ── 4 · the test, and the only question that matters ──────────────────────
    var WHY = {
      'paper-out': 'L’imprimante n’a plus de papier.',
      offline: 'L’imprimante est éteinte ou débranchée.',
      blocked: 'L’ordinateur a mis cette imprimante en pause.',
      waiting: 'Le ticket attend encore dans l’ordinateur. L’imprimante est peut-être éteinte.',
      'bridge-unreachable': 'Kiwi Imprimante ne répond plus sur cet ordinateur.',
      'relay-offline': 'L’ordinateur du comptoir est éteint ou hors ligne.',
      'local-network-denied': 'Kiwi n’a pas le droit d’utiliser le réseau. Ouvrez Réglages, Kiwi Pro, Réseau local.',
    };
    /* When the computer knows the reason, only the cure for that one. */
    var CURE = {
      'paper-out': ['Ouvrez le capot de l’imprimante.', 'Posez un rouleau et laissez dépasser un peu de papier.', 'Refermez le capot jusqu’au clic.'],
      offline: ['Vérifiez le bouton marche et le câble électrique.', 'Débranchez le câble USB, puis rebranchez-le.'],
      blocked: ['Dans Windows, ouvrez Paramètres, Imprimantes, puis la file d’attente de cette imprimante.', 'Annulez les tickets qui attendent, ou choisissez « Reprendre ».'],
      'bridge-unreachable': ['Ouvrez Kiwi Imprimante sur cet ordinateur, puis réessayez.', 'Toujours rien ? Redémarrez l’ordinateur : elle repart toute seule.'],
    };
    CURE.waiting = CURE.offline;
    function run(t, btn, again) {
      var mine = turn, was = Object.assign({}, core.getConfig()), first = !current();
      btn.disabled = true; btn.textContent = tr('Impression…');
      deliver(t, window.KiwiEscPos.testSlip({ paper: paper, ip: String(t.ip || t.name || '').slice(0, 28) })).then(function (r) { return r; }, function () { return { ok: false }; }).then(function (r) {
        /* The first printer of a till is kept as soon as its test is out: on 1 January
           2027 a shop closed this window before « Oui », and two sales printed nothing.
           « Non » takes it back. Replacing a working printer still waits for « Oui ». */
        var shut = !card.isConnected, out = r.ok && !WHY[r.state];
        var kept = first && out && (shut || live(mine)) && keep(t, paper);
        if (!live(mine)) return;
        var why = r.ok ? WHY[r.state] : WHY[r.reason] || (t.kind === 'ip' ? 'L’imprimante ne répond pas à cette adresse.' : 'Le ticket n’est pas parti.');
        if (why) failed(t, again, why, CURE[r.ok ? r.state : r.reason]); else asked(t, again, kept ? function () { core.setConfig({ osPrinter: was.osPrinter || '', ip: was.ip || '', port: was.port || '9100', paper: was.paper || paper }); } : null);
      });
    }
    function list(tag, lines) {
      var el = h(tag, { 'class': 'kpg-tips' });
      lines.forEach(function (x) { el.appendChild(h('li', { text: x })); });
      return el;
    }
    function asked(t, again, undo) {
      var yes = button('Oui', function () {
        if (!keep(t, paper)) return;   // the window already says why it could not be stored
        home(t, true);
      }, 'kpg-go');
      show(h('div', { 'class': 'kpg-c' }, icon('receipt_long'), h('div', {}, h('b', { text: 'Le ticket est-il sorti ?' }), h('small', { text: 'Regardez l’imprimante.' }))),
        h('div', { 'class': 'kpg-two' }, button('Non', function () { if (undo) undo(); failed(t, again); }), yes));
      yes.focus({ preventScroll: true });
    }
    function failed(t, again, why, cure) {
      show(h('h3', { text: why || 'Regardons ensemble' }),
        cure ? list('ol', cure) : h('ul', { 'class': 'kpg-tips' },
          h('li', { text: 'L’imprimante est allumée et aucun voyant rouge ne clignote.' }),
          h('li', { text: 'Le papier sort blanc ? Retournez le rouleau : un seul côté s’imprime.' }),
          h('li', { text: t.kind === 'ip' ? 'L’imprimante et cet appareil sont sur la même box.' : t.kind === 'bt' ? 'Aucun autre téléphone n’est connecté à l’imprimante.' : 'Rien ne bouge ? Débranchez le câble, rebranchez-le.' }),
          h('li', { text: 'Des signes illisibles ? Ce n’est pas une imprimante de tickets : choisissez-en une autre.' })),
        button('Réessayer', again, 'kpg-go'), button('Choisir une autre imprimante', choose));
    }

    var now = current();
    if (now) home(now); else choose();
    /* A USB printer granted earlier comes back a moment after the window opens. */
    core.reconnectUsb().then(function (r) { if (r && r.ok && !now && turn === 1 && card.isConnected) home(current()); }, function () {});
  }

  core.guide(mount);
})(window.KiwiPrinter && window.KiwiPrinter.__core);
