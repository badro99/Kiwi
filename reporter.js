/* Injected in test copies only: tells the harness how far the page is zoomed. */
(function () {
  var B = 'http://localhost:4101', q = new URLSearchParams(location.search), native = location.protocol === 'capacitor:';
  var last = {}, t0 = Date.now(), ready = false, nonce = q.get('n') || '', plan = q.get('plan') || '';
  function send(o) { try { fetch(B + '/__r', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(o) }).catch(function () {}); } catch (_) {} }
  function desc(e) { return e && e.tagName ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') : ''; }
  function scroller(e) { for (; e && e !== document.body && e !== document.documentElement; e = e.parentElement || (e.getRootNode && e.getRootNode().host)) { var s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (e.scrollHeight > e.clientHeight + 4 || e.scrollWidth > e.clientWidth + 4)) return desc(e); } return 'page'; }
  addEventListener('touchstart', function (ev) { var p = ev.touches[0]; last = { x: Math.round(p.clientX), y: Math.round(p.clientY), el: desc(ev.composedPath()[0]), scroller: scroller(ev.composedPath()[0]), n: (last.n || 0) + 1 }; }, { capture: true, passive: true });
  function inputs(root, out) {
    root.querySelectorAll('*').forEach(function (e) {
      if (e.shadowRoot) inputs(e.shadowRoot, out);
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || /^(checkbox|radio|range|hidden|file)$/.test(e.type)) return;
      var r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (r.width < 20 || r.height < 10 || x < 0 || y < 0 || x > innerWidth || y > innerHeight || e.disabled || e.readOnly) return;
      var top = root.elementFromPoint(x, y); if (top !== e && !e.contains(top)) return;
      out.push({ id: desc(e), font: parseFloat(getComputedStyle(e).fontSize), x: Math.round(x), y: Math.round(y) });
    });
    return out;
  }
  function click(sel) { var e = document.querySelector(sel); if (e) e.click(); return !!e; }
  function poke(e) { ['pointerdown', 'pointerup'].forEach(function (t) { e.dispatchEvent(new PointerEvent(t, { bubbles: true, composed: true })); }); e.click(); }
  function until(test, act, then, n) { if (test() || n > 40) return then(); act(); setTimeout(function () { until(test, act, then, (n || 0) + 1); }, 400); }
  if (q.get('small')) setInterval(function () { document.querySelectorAll('input').forEach(function (e) { e.style.setProperty('font-size', '13px', 'important'); }); }, 300);
  function done(ms) { setTimeout(function () { ready = true; }, ms); }
  function run() {
    if (/dashboard/.test(location.pathname)) {
      until(function () { return !document.querySelector('[data-kiwi-lock]'); }, function () { click('[data-kiwi-skip]'); }, function () {
        if (plan) setTimeout(function () { click('[data-nav="' + plan + '"]'); }, 1500);
        if (plan === 'equipe') setTimeout(function () { var i = [].slice.call(document.querySelectorAll('input[type=search],input[type=text],input:not([type])')).find(function (e) { return e.getBoundingClientRect().width > 80; }); if (i) i.scrollIntoView({ block: 'center' }); }, 3500);
        done(plan ? 5000 : 2500);
      });
    } else if (/caisse/.test(location.pathname)) {
      until(function () { return document.body.classList.contains('is-unlocked'); }, function () {
        var c = document.querySelector('k-sheet k-cash-count'), r = c && c.shadowRoot;
        if (!r) return click('#clockin-btn');
        var k = r.querySelector('[data-kp-key="0"]'); if (k) poke(k);
        [r, document].forEach(function (d) { [].slice.call(d.querySelectorAll('button')).forEach(function (x) { if (/Ouvrir la caisse/.test(x.textContent) && x.id !== 'clockin-btn' && !x.disabled) poke(x); }); });
      }, function () { done(2500); });
    } else { if (native && plan === 'shell') click('[data-entry="owner"]'); done(2500); }
  }
  function boot() {
    if (native && /(\/|index\.html)$/.test(location.pathname) && !nonce) {
      fetch(B + '/__apppage').then(function (r) { return r.json(); }).then(function (j) {
        if (j.page === 'shell') { nonce = j.n; plan = 'shell'; setTimeout(run, 1500); }
        else location.replace(j.page + (j.page.indexOf('?') < 0 ? '?' : '&') + 'n=' + j.n);
      }).catch(function (e) { document.title = 'harness ' + e; });
    } else setTimeout(run, 1500);
  }
  if (document.readyState === 'complete') boot(); else addEventListener('load', boot);
  setInterval(function () {
    var v = window.visualViewport || {}, m = document.querySelector('meta[name=viewport]');
    send({ n: nonce, ready: ready, path: location.pathname, scale: Math.round((v.scale || 0) * 1000) / 1000, vw: Math.round(v.width || 0), iw: innerWidth, sw: document.documentElement.scrollWidth, sx: Math.round(scrollX + (v.offsetLeft || 0)), viewport: m && m.content, touch: last, focus: desc(document.activeElement), inputs: ready ? inputs(document, []).slice(0, 6) : [] });
  }, 250);
})();
