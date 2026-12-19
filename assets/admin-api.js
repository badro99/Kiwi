/* Kiwi operator console · the one client owner of /api/admin.
 *
 * Every console screen (kiwi-admin.html and its overlays, the follow-ups page,
 * the health page) reaches the privileged routes through this module, never
 * with its own fetch. The routes keep their server-side rules (named operator
 * code, audit log, version checks in functions/api/admin/*); this owner gives
 * the client side one place for them:
 *   - only /api/admin routes, same-origin cookies, JSON in and out;
 *   - one error shape: message = the server's error code (or "http-<status>"),
 *     plus status, code and body, so every screen can name what went wrong;
 *   - every successful write (any method but GET) is announced to onWrite()
 *     listeners, so a screen holding a cached list knows it is stale.
 * tools/admin-api-owner-test.mjs fails if a console file calls fetch itself. */
(function () {
  'use strict';
  var writes = [];
  /* The console asks for the operator code at every entry (functions/auth/_console-pass.js).
     The right code gives this tab a pass, sent with every request. Opening the page from the
     address bar, a bookmark or another site drops it; a refresh or a link inside Kiwi keeps it. */
  var PASS = 'kiwiConsolePass';
  (function () {
    try {
      var given = /[#&]pass=([^&]+)/.exec(location.hash);
      if (given) { sessionStorage.setItem(PASS, given[1]); history.replaceState(null, '', location.pathname + location.search); return; }
      var entry = performance.getEntriesByType('navigation')[0];
      if (entry && entry.type === 'navigate' && document.referrer.indexOf(location.origin + '/') !== 0) sessionStorage.removeItem(PASS);
    } catch (_) {}
  })();
  function pass() { try { return sessionStorage.getItem(PASS) || ''; } catch (_) { return ''; } }
  /* 403 "forbidden", 423 "locked" (an owner session waiting for its own code),
     the 401 login page: all mean « the code first », not a broken service. operator-access.js asks. */
  var out = false;
  function signedOut(status, code) {
    if (!(status === 401 || (status === 403 && code === 'forbidden') || (status === 423 && code === 'locked'))) return;
    out = true;
    window.dispatchEvent(new Event('kiwi:operator-signed-out'));
  }
  function route(path) {
    var p = String(path || '');
    if (p.indexOf('/api/admin') !== 0) p = '/api/admin' + (p.charAt(0) === '/' || p.charAt(0) === '?' || !p ? '' : '/') + p;
    if (!/^\/api\/admin(?:[/?]|$)/.test(p) || p.indexOf('..') !== -1) throw new Error('admin-route');
    return p;
  }
  async function request(path, opts) {
    var url = route(path);
    var o = Object.assign({ credentials: 'same-origin' }, opts || {});
    o.headers = Object.assign({ 'Content-Type': 'application/json', 'X-Kiwi-Console': pass() }, (opts && opts.headers) || {});
    var method = String(o.method || 'GET').toUpperCase();
    var r, body;
    try {
      r = await (await import('./request-deadline.mjs')).deadlineFetch(url, o, 12000);
      try { body = await r.json(); } catch (_) { if (_.code === 'request-timeout') throw _; throw Object.assign(new Error('bad-response'), { code: 'bad-response' }); }
    } catch (failure) {
      if (r && r.status === 401) { signedOut(401); throw Object.assign(new Error('operator-signed-out'), { status: 401, code: 'operator-signed-out', body: undefined }); }
      var kind = failure && (failure.code === 'timeout' || failure.code === 'request-timeout') ? 'timeout' : failure && failure.code === 'bad-response' ? 'bad-response' : 'offline';
      throw Object.assign(new Error(kind), { status: 0, code: kind, body: undefined, uncertainCommit: method !== 'GET' && method !== 'HEAD' });
    }
    if (!r.ok) {
      var code = body && typeof body.error === 'string' ? body.error : '';
      var e = new Error(code || 'http-' + r.status);
      e.status = r.status; e.code = code || undefined; e.body = body || undefined;
      signedOut(r.status, code);
      throw e;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('bad-response'), { status: 0, code: 'bad-response', body: undefined, uncertainCommit: method !== 'GET' && method !== 'HEAD' });
    out = false;
    if (method !== 'GET' && method !== 'HEAD') {
      writes.slice().forEach(function (fn) { try { fn({ path: url, method: method }); } catch (_) {} });
    }
    return body;
  }
  function onWrite(fn) {
    if (typeof fn !== 'function') return function () {};
    writes.push(fn);
    return function () { writes = writes.filter(function (x) { return x !== fn; }); };
  }
  window.KiwiAdminApi = Object.freeze({ request: request, onWrite: onWrite, route: route, signedOut: function () { return out; },
    leave: function () { try { sessionStorage.removeItem(PASS); } catch (_) {} } });
})();
