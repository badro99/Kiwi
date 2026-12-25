/* Caisse · le routage des imprimantes par poste a une copie au serveur.
 *
 * Browse, 25 nov. 2026 : le routage par poste (quelle imprimante pour la
 * cuisine, le bar, les reçus) n'existait que dans le localStorage de la
 * caisse (assets/printer-bridge.js › kiwiStationPrinters:<commerce>). Perdu
 * sur l'appareil, il était perdu tout court, et la caisse cessait d'envoyer
 * ses tickets sans que personne ne le voie.
 *
 * Chaque enregistrement (setStationConfig annonce « kiwi:station-printers-config »)
 * part aussi au document « printstations » du commerce (functions/api/store.js,
 * qui refuse déjà qu'un document vide en écrase un plein et garde l'historique).
 * Au démarrage, une caisse dont la clé de routage a DISPARU reprend la copie du
 * serveur. Une caisse où quelqu'un a vidé le routage exprès garde son choix : la
 * clé existe alors, vide. La première fois, une caisse qui a un routage et dont
 * le serveur n'a rien le dépose, pour que la copie existe tout de suite.
 *
 * Rating 22 (print#B0, print#B1) : une lecture ou une écriture qui pend s'arrête
 * à 12 s. Un routage enregistré reste « non confirmé » (kiwiStationBackupPending:
 * <commerce>, en mémoire si la tablette refuse) jusqu'à ce que le serveur l'ait,
 * repart seul (30 s, 2 min, 5 min puis 15 min) et la caisse le dit une fois. Et
 * une caisse qui change de commerce pendant la lecture ne restaure jamais le
 * routage de l'ancien commerce dans le nouveau.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined' || window.KiwiStationBackup) return;
  var FEATURE = 'printstations', PREFIX = 'kiwiStationPrinters:';
  var restoring = false;
  var DEADLINE = 12000, RETRY_MS = [30000, 120000, 300000, 900000], PENDING = 'kiwiStationBackupPending:';
  var FAILED = { failed: true }, mem = {}, unsaved = false, tries = 0, retryTimer = null, warned = false, lastError = '';

  function ls(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  /* Le routage pas encore confirmé par le serveur : sur la tablette, sinon en mémoire. */
  function pendingFor(m) {
    if (!m) return null;
    if (mem[m]) return mem[m];
    try { var v = JSON.parse(ls(PENDING + m) || 'null'); return v && v.profiles ? v : null; } catch (_) { return null; }
  }
  function keep(m, cfg) {
    var json = JSON.stringify(cfg);
    try { localStorage.setItem(PENDING + m, json); delete mem[m]; unsaved = false; }
    catch (_) { mem[m] = cfg; unsaved = true; }
  }
  function confirmed(m, cfg) {
    var now = pendingFor(m);
    if (!now || JSON.stringify(now) !== JSON.stringify(cfg)) return;   // un routage plus récent attend encore
    delete mem[m]; unsaved = false;
    try { localStorage.removeItem(PENDING + m); } catch (_) {}
  }
  /* fetch avec une échéance : une requête qui pend ne bloque ni le démarrage ni la file. */
  function call(url, init) {
    return new Promise(function (resolve, reject) {
      var ctl = typeof AbortController === 'function' ? new AbortController() : null, t = null, done = false;
      var opts = {}; Object.keys(init || {}).forEach(function (k) { opts[k] = init[k]; });
      if (ctl) opts.signal = ctl.signal;
      if (typeof setTimeout === 'function') t = setTimeout(function () { if (done) return; done = true; try { if (ctl) ctl.abort(); } catch (_) {} reject(new Error('deadline')); }, DEADLINE);
      var end = function () { done = true; if (t != null && typeof clearTimeout === 'function') clearTimeout(t); };
      fetch(url, opts).then(function (r) { if (done) return; end(); resolve(r); }, function (e) { if (done) return; end(); reject(e); });
    });
  }
  function tr(s) { try { var L = window.KiwiCaisseLang; return L && L.tr ? L.tr(s) : s; } catch (_) { return s; } }
  /* La même clé que printer-bridge.js › currentMerchantKey. */
  function merchant() {
    var m = '';
    try {
      var R = window.KiwiKitchenRelay;
      if (R && typeof R.merchant === 'function') m = R.merchant() || '';
      if (!m) { var pv = JSON.parse(ls('kiwiPairedVenue') || 'null'); if (pv && (pv.merchant || pv.venueId)) m = pv.merchant || pv.venueId; }
      if (!m && ls('kiwiPaired') === '1') m = ls('kiwiLiveMerchant') || '';
    } catch (_) {}
    return m && m !== 'unpaired' ? String(m) : '';
  }
  /* Comme le serveur (functions/api/print/_station-doc.js) : une imprimante réseau
     restaurée est une adresse privée ou un nom local, jamais une adresse publique. */
  function localHost(v) {
    var s = String(v || '').trim().toLowerCase(), m = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.exec(s);
    if (m) {
      var o = [+m[1], +m[2], +m[3], +m[4]];
      if (o.some(function (n) { return n > 255; })) return false;
      return o[0] === 10 || (o[0] === 172 && o[1] >= 16 && o[1] <= 31) || (o[0] === 192 && o[1] === 168) || (o[0] === 169 && o[1] === 254);
    }
    if (!/^([a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?\.)+(local|lan|home|internal)$/.test(s)) return false;
    return s.split('.').every(function (label) { return !/^(\d+|0x[0-9a-f]*)$/.test(label); });
  }
  function clean(cfg) {
    var c = cfg && typeof cfg === 'object' ? cfg : {};
    var profiles = (Array.isArray(c.profiles) ? c.profiles.slice(0, 40) : []).filter(function (p) {
      return p && typeof p === 'object' && /^[A-Za-z0-9_-]{1,60}$/.test(String(p.id || '')) && ['ip', 'os', 'usb', 'bt'].indexOf(p.type) >= 0 && (p.type !== 'ip' || localHost(p.ip));
    });
    var ids = profiles.map(function (p) { return String(p.id); }), raw = c.bindings && typeof c.bindings === 'object' && !Array.isArray(c.bindings) ? c.bindings : {}, bindings = {};
    Object.keys(raw).forEach(function (k) { if (ids.indexOf(String(raw[k])) >= 0) bindings[k] = String(raw[k]); });
    return { profiles: profiles, bindings: bindings };
  }
  function full(cfg) { return !!(cfg && cfg.profiles && cfg.profiles.length); }
  function toast(msg) {
    var stack = document.getElementById('toast-stack');
    if (!stack) return;
    var el = document.createElement('div');
    el.className = 'toast is-info';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(function () { try { el.remove(); } catch (_) {} }, 6000);
  }

  /* Rend le document, null quand le serveur n'en a pas, FAILED quand la lecture a échoué. */
  function read(m) {
    return call('/api/store?feature=' + FEATURE + '&merchant=' + encodeURIComponent(m), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : (r.status === 404 ? null : FAILED); }).catch(function () { return FAILED; });
  }
  function write(m, cfg, baseRev) {
    return call('/api/store', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ feature: FEATURE, merchant: m, baseRev: Number(baseRev) || 0, data: clean(cfg) }),
    }).then(function (r) { return r.json().catch(function () { return null; }); }).catch(function (e) { return { error: e && e.message === 'deadline' ? 'deadline' : 'network' }; });
  }
  function landed(res) { return !!(res && !res.error && (res.ok === true || typeof res.rev === 'number')); }
  /* Une écriture à partir de la dernière révision ; une course perdue se relit une fois.
     Le routage reste « non confirmé » tant que le serveur ne l'a pas. */
  function upload(m, cfg) {
    if (!m || typeof fetch !== 'function') return Promise.resolve(null);
    keep(m, cfg);
    return read(m).then(function (doc) {
      if (doc === FAILED) return { error: 'read' };
      return write(m, cfg, doc && doc.rev).then(function (res) {
        if (res && res.error === 'stale') return read(m).then(function (again) { return again === FAILED ? { error: 'read' } : write(m, cfg, again && again.rev); });
        return res;
      });
    }).then(function (res) {
      if (landed(res)) { confirmed(m, cfg); tries = 0; lastError = ''; warned = false; return res; }
      lastError = (res && res.error) || 'refused';
      later();
      if (!warned) { warned = true; toast(tr('Copie du routage des imprimantes non confirmée, nouvel essai automatique')); }
      return res;
    });
  }
  function later() {
    if (retryTimer != null || typeof setTimeout !== 'function') return;
    var wait = RETRY_MS[Math.min(tries, RETRY_MS.length - 1)];
    tries++;
    retryTimer = setTimeout(function () { retryTimer = null; flush(); }, wait);
  }
  /* Renvoie le routage non confirmé du commerce courant. */
  function flush() {
    var m = merchant(), cfg = pendingFor(m);
    if (!cfg) return Promise.resolve(null);
    return upload(m, cfg);
  }
  function status() {
    var m = merchant();
    return { pending: !!pendingFor(m), unsaved: unsaved, tries: tries, lastError: lastError };
  }

  function onSaved(ev) {
    if (restoring) return;
    var m = merchant();
    if (!m) return;
    var cfg = clean(ev && ev.detail);
    if (!full(cfg)) return;   // un routage vidé reste local : la copie du serveur reste là pour le retrouver
    upload(m, cfg);
  }

  var foundFor = '';   // deux lectures peuvent se croiser (chargement, appairage) : une seule retrouve, une seule le dit
  function lost(m) { return ls(PREFIX + m) == null && ls('kiwiStationPrinters') == null; }
  function boot() {
    var m = merchant(), P = window.KiwiPrinter;
    if (!m || !P || typeof P.getStationConfig !== 'function' || typeof fetch !== 'function') return;
    var missing = lost(m);
    read(m).then(function (doc) {
      if (merchant() !== m) return;   // la caisse a changé de commerce pendant la lecture : rien de l'ancien
      if (doc === FAILED) { flush(); return; }
      var saved = doc && doc.data ? clean(doc.data) : null;
      if (missing && foundFor === m && !lost(m)) return;
      if (missing && full(saved) && typeof P.setStationConfig === 'function') {
        foundFor = m;
        restoring = true;
        try { P.setStationConfig(saved); } finally { restoring = false; }
        toast(tr('Imprimantes de la boutique retrouvées'));
        return;
      }
      if (pendingFor(m)) { flush(); return; }
      var local = clean(P.getStationConfig());
      if (!full(saved) && full(local)) upload(m, local);
    });
  }

  window.addEventListener('kiwi:station-printers-config', onSaved);
  window.KiwiStationBackup = { boot: boot, upload: upload, flush: flush, status: status };
  /* Une caisse neuve ou rappairée n'attend pas : sa première vente doit déjà sortir sur papier. */
  try { document.addEventListener('kiwi-paired', function () { setTimeout(boot, 0); }); } catch (_) {}
  setTimeout(boot, merchant() && lost(merchant()) ? 0 : 1500);
})();
