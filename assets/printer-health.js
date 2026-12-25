/* Caisse · une imprimante du relais qui ne répond pas se voit AVANT la commande.
 *
 * Browse, 25 nov. 2026 : l'imprimante cuisine (192.168.11.87) ne répondait qu'au
 * premier bon après une longue pause (3 h la veille, toute la nuit ce matin). Le
 * bon de 12:21 a expiré sans sortir et personne ne l'a su avant la réclamation.
 *
 * À l'ouverture de la caisse, puis toutes les 30 min tant qu'elle est à l'écran
 * (toutes les minutes chez Browse, voir AWAKE),
 * chaque imprimante réseau des réglages reçoit un « probe » par le relais : le pont
 * ouvre vraiment la connexion et n'écrit que ESC @, qui n'imprime rien. Une
 * imprimante qui dort peut rater la première connexion, donc un échec est revérifié
 * 30 s plus tard avant d'alerter. L'alerte nomme l'imprimante, reste tant qu'elle
 * ne répond pas (revérifiée toutes les 2 min, et tout de suite avec « Tester à
 * nouveau ») et s'en va seule dès qu'elle répond. Plusieurs caisses du même commerce
 * partagent le même probe (clé par tranche de temps) : une seule ligne en file.
 * Sans pont en ligne, ou sans réponse claire, on ne dit rien : ce n'est pas une
 * preuve contre l'imprimante, et le relais a déjà sa propre alerte de pont.
 *
 * L'appli iPad (25 déc. 2026) parle aux imprimantes en direct : elle frappe
 * elle-même à celles que la caisse utilise (KiwiPrinterLines.knock : la connexion
 * s'ouvre et se referme, rien n'est écrit), toutes les 45 à 60 s de silence, sans
 * serveur ni pont. Celles de Browse rataient cinq fois plus souvent leur premier
 * bon après deux minutes sans rien. Un bon qui vient d'échouer compte aussitôt
 * (kiwi:printer-line), et l'alerte part dès que l'imprimante répond. */
(function () {
  'use strict';
  if (window.KiwiPrinterHealth) return;
  var EVERY_MS = 30 * 60000, RECHECK_MS = 2 * 60000, CONFIRM_MS = 30000, WATCH_MS = 75000, POLL_MS = 2500, SNOOZE_MS = 30 * 60000;
  /* Browse, 25 nov. 2026 : ses imprimantes s'endorment entre deux bons. Le
   * patron demande de ne pas économiser les requêtes pour ce commerce : chaque
   * imprimante y reçoit un probe (qui la réveille) toutes les minutes. Une
   * imprimante muette garde 2 min : chaque essai retient le pont ~16 s, et le
   * serveur la réessaie déjà de son côté (functions/api/print/_keep-awake.js). */
  var AWAKE = { browse: 60000 };
  var DIRECT = { rest: 45000, every: 30000, recheck: 30000, confirm: 10000, tick: 15000 };
  var AWAY_SNOOZE_MS = 4 * 60 * 60000;   // aucune ne répond : l'appareil n'est sans doute pas au commerce
  function direct() {
    try { return !!(window.KiwiPrinterLines && window.KiwiPrinterLines.direct()); } catch (_) { return false; }
  }
  function every() { return direct() ? DIRECT.every : AWAKE[merchant()] || EVERY_MS; }
  function recheck() { return direct() ? DIRECT.recheck : RECHECK_MS; }
  function confirmAfter() { return direct() ? DIRECT.confirm : CONFIRM_MS; }
  var printers = {}, snoozedUntil = 0, manual = false;

  function tr(text) { return window.KiwiCaisseLang && window.KiwiCaisseLang.tr ? window.KiwiCaisseLang.tr(text) : text; }
  function merchant() {
    try { return (window.KiwiKitchenRelay && window.KiwiKitchenRelay.merchant && window.KiwiKitchenRelay.merchant()) || ''; } catch (_) { return ''; }
  }
  function later(ms, fn) { var h = setTimeout(fn, ms); if (h && h.unref) h.unref(); return h; }
  function hidden() { try { return !!document.hidden; } catch (_) { return false; } }

  /* Les imprimantes réseau des réglages : chaque poste nommé, plus l'imprimante par défaut.
     En direct, celles qui servent vraiment : une ancienne, qu'aucun poste n'utilise plus, ne sonne pas. */
  function targets() {
    var P = window.KiwiPrinter, out = [], used = null;
    if (!P) return out;
    if (direct()) { used = {}; window.KiwiPrinterLines.inUse().forEach(function (t) { used[t.ip + ':' + t.port] = 1; }); }
    function add(ip, port, name) {
      ip = String(ip || '').trim();
      if (!/^[0-9a-z]([0-9a-z.-]{0,251}[0-9a-z])?$/i.test(ip)) return;
      port = Number(port) || 9100;
      var key = ip + ':' + port;
      if (used && !used[key]) return;
      var known = out.filter(function (t) { return t.key === key; })[0];
      if (known) { if (!known.name && name) known.name = String(name).slice(0, 40); return; }
      out.push({ key: key, ip: ip, port: port, name: String(name || '').slice(0, 40) });
    }
    try { ((P.getStationConfig() || {}).profiles || []).forEach(function (p) { if (p && p.ip && !p.osPrinter) add(p.ip, p.port, p.name); }); } catch (_) {}
    try { var c = P.getConfig() || {}; if (c.ip && !c.osPrinter) add(c.ip, c.port, ''); } catch (_) {}
    return out;
  }
  function label(t) { return (t.name ? tr('Imprimante') + ' ' + t.name : tr('Imprimante')) + ' (' + t.ip + ')'; }

  function call(m, query, init) {
    var url = '/api/print/jobs?merchant=' + encodeURIComponent(m) + query;
    var request = fetch(url, Object.assign({ credentials: 'same-origin', cache: 'no-store' }, init || {}))
      .then(function (r) { return r.json().catch(function () { return null; }); });
    var deadline = new Promise(function (resolve) { later(10000, function () { resolve(null); }); });
    return Promise.race([request, deadline]).catch(function () { return null; });
  }
  /* 'up' : le pont a écrit sur l'imprimante. 'down' : le pont a essayé et la connexion a échoué.
     'unknown' : pas de pont, pas de réponse, pas de verdict ; on ne dit rien. */
  function probe(t, ref, what) {
    if (direct()) {
      return window.KiwiPrinterLines.knock({ ip: t.ip, port: t.port }, what === 'scheduled' ? DIRECT.rest : 0)
        .then(function (r) { if (r && printers[t.key]) printers[t.key].why = r.reason || ''; return r && r.ok ? 'up' : r && r.silent ? 'down' : 'unknown'; }, function () { return 'unknown'; });
    }
    var m = merchant();
    if (!m) return Promise.resolve('unknown');
    return call(m, '', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: { ip: t.ip, port: t.port }, kind: 'probe', clientRef: ref }),
    }).then(function (dep) {
      if (!dep || !dep.ok || !dep.id) return 'unknown';
      var started = Date.now();
      return new Promise(function (resolve) {
        (function look() {
          call(m, '&id=' + encodeURIComponent(dep.id)).then(function (st) {
            var job = st && st.ok && st.job;
            if (job && job.status === 'done') return resolve('up');
            /* « not-saved » / « not-local » : CE pont ne connaît pas cette imprimante, ce n'est pas elle qui est éteinte. */
            if (job && job.status === 'failed') return resolve(/printer-target-not-(saved|local)/.test(String(job.error || '')) ? 'unknown' : 'down');
            if (job && (job.status === 'expired' || job.status === 'uncertain')) return resolve('unknown');
            if (Date.now() - started > WATCH_MS) return resolve('unknown');
            later(POLL_MS, look);
          });
        })();
      });
    });
  }
  function ref(t, what, slot) {
    return ('probe:' + t.ip + ':' + t.port + ':' + what + ':' + slot).replace(/[^A-Za-z0-9_:.-]/g, '-').slice(0, 80);
  }

  function check(t, what) {
    var st = printers[t.key] || (printers[t.key] = { down: false, checking: false, at: 0 });
    if (st.checking) return Promise.resolve(st.down);
    st.checking = true; st.at = Date.now(); paint();
    var slot = what === 'manual' ? String(Date.now()) : String(Math.floor(Date.now() / (what === 'scheduled' ? every() : what === 'confirm' ? CONFIRM_MS : recheck())));
    return probe(t, ref(t, what, slot), what).then(function (verdict) {
      if (verdict === 'up') { st.checking = false; st.down = false; paint(); return false; }
      if (verdict !== 'down' || st.down || what === 'confirm' || what === 'manual') {
        st.checking = false;
        if (verdict === 'down') st.down = true;
        paint(); return st.down;
      }
      /* Premier échec : une imprimante qui dort rate parfois la première connexion. */
      return new Promise(function (resolve) { later(confirmAfter(), resolve); }).then(function () {
        st.checking = false;
        return check(t, 'confirm');
      });
    });
  }
  function tick() {
    if (hidden()) return;
    targets().forEach(function (t) {
      var st = printers[t.key], age = st ? Date.now() - st.at : Infinity;
      if (st && st.down) { if (age >= recheck()) check(t, 'recheck'); }
      else if (age >= every()) check(t, 'scheduled');
    });
  }

  function paint() {
    var list = targets(), down = list.filter(function (t) { return printers[t.key] && printers[t.key].down; });
    var entry = document.getElementById('caisse-printer-health');
    if (!down.length || Date.now() < snoozedUntil) { if (entry) entry.remove(); if (!down.length) snoozedUntil = 0; return; }
    if (!entry) {
      entry = document.createElement('div');
      entry.id = 'caisse-printer-health'; entry.className = 'toast is-warn'; entry.style.pointerEvents = 'auto';
      entry.setAttribute('role', 'alert');
      var btn = 'font:inherit;font-size:12px;font-weight:650;border-radius:10px;padding:7px 11px;cursor:pointer;min-height:34px;';
      var part = function (tag, attr, cls, css) {
        var n = document.createElement(tag);
        if (attr) n.setAttribute(attr, '');
        if (cls) n.className = cls;
        if (css) n.style.cssText = css;
        if (tag === 'button') n.type = 'button';
        return n;
      };
      var copy = part('div', '', 'toast-copy'), row = part('span', '', 'toast-desc', 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px');
      row.appendChild(part('button', 'data-test', '', btn + 'border:0;background:#0B6E4F;color:#F7F5F0'));
      row.appendChild(part('button', 'data-later', '', btn + 'border:1px solid rgba(10,15,13,.18);background:transparent;color:#0A0F0D'));
      copy.appendChild(part('span', 'data-msg', 'toast-title'));
      copy.appendChild(row);
      entry.appendChild(copy);
      entry.querySelector('[data-test]').addEventListener('click', function () {
        if (manual) return;
        manual = true; paint();
        Promise.all(targets().filter(function (t) { return printers[t.key] && printers[t.key].down; }).map(function (t) { return check(t, 'manual'); }))
          .then(function () { manual = false; paint(); }, function () { manual = false; paint(); });
      });
      entry.querySelector('[data-later]').addEventListener('click', function () { snoozedUntil = Date.now() + (entry.away ? AWAY_SNOOZE_MS : SNOOZE_MS); paint(); });
      (document.getElementById('toast-stack') || document.body).appendChild(entry);
    }
    var names = down.map(label).join(', ');
    /* En direct, toutes muettes à la fois : le Wi-Fi de l'appareil est le premier suspect, pas trois câbles. */
    entry.away = direct() && down.length === list.length;
    var busy = direct() && down.length === 1 && printers[down[0].key].why === 'refused';
    entry.querySelector('[data-msg]').textContent = entry.away && down.length > 1
      ? tr('Aucune imprimante ne répond. Vérifiez que cet appareil est sur le Wi-Fi du commerce, puis que les imprimantes sont allumées.')
      : tr(busy ? '{label} est occupée par un autre appareil. Éteignez-la, attendez 5 secondes, puis rallumez-la.'
        : down.length > 1
        ? '{label} ne répondent pas. Allumez-les et vérifiez leur câble réseau avant la prochaine commande.'
        : '{label} ne répond pas. Allumez-la et vérifiez son câble réseau avant la prochaine commande.').split('{label}').join(names)
        + (entry.away && !busy ? ' ' + tr('Vérifiez aussi que cet appareil est sur le Wi-Fi du commerce.')
          : direct() && !stateOf(window.KiwiPrinter.getConfig()).down ? ' ' + tr('En attendant, ses bons sortent à la caisse.') : '');
    var test = entry.querySelector('[data-test]');
    test.disabled = manual;
    test.textContent = tr(manual ? 'Test en cours…' : 'Tester à nouveau');
    entry.querySelector('[data-later]').textContent = tr('Plus tard');
  }

  function stateOf(t) { return printers[String((t && t.ip) || '') + ':' + (Number(t && t.port) || 9100)] || {}; }
  /* Un bon vient d'échouer deux fois, ou une imprimante muette vient de répondre : on n'attend pas le prochain contrôle. */
  window.addEventListener('kiwi:printer-line', function (event) {
    var d = event.detail || {}, key = d.ip + ':' + (Number(d.port) || 9100);
    if (!direct() || !targets().some(function (t) { return t.key === key; })) return;
    var st = printers[key] || (printers[key] = { down: false, checking: false, at: Date.now() });
    if (st.down === !!d.silent && (!st.down || st.why === d.reason)) return;
    st.down = !!d.silent; st.why = d.reason || ''; paint();
  });
  if (window.KiwiCaisseLang && window.KiwiCaisseLang.subscribe) window.KiwiCaisseLang.subscribe(paint);
  try { document.addEventListener('visibilitychange', function () { if (!hidden()) tick(); }); } catch (_) {}
  var ticker = setInterval(tick, direct() ? DIRECT.tick : 60000); if (ticker && ticker.unref) ticker.unref();
  tick();
  window.KiwiPrinterHealth = { check: check, tick: tick, targets: targets, state: function () { return printers; } };
})();
