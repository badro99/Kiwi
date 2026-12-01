/* ═══════════════════════════════════════════════════════════
 * Kiwi · caisse restaurant › Attente › la file partagée
 * ---------------------------------------------------------------------------
 * La file des groupes arrivés sans réservation vivait dans un tableau en
 * mémoire (caisse-app.js, `waitlist`) : un rechargement la perdait, la
 * deuxième caisse ne la voyait pas. Elle vit maintenant aussi dans le
 * document `waitlist` du magasin (functions/api/store.js › FEATURES), comme
 * les autres listes de la caisse, par KiwiCloudDoc :
 *
 *   · chaque groupe reçoit un identifiant stable (`uid`) ; le numéro local
 *     (`id`) reste celui des boutons de la carte ;
 *   · un groupe retiré ou installé laisse une trace datée (`gone`) : deux
 *     caisses qui fusionnent ne le font pas revenir ;
 *   · la file d'une autre journée (5 h, comme la caisse) tombe d'elle-même ;
 *   · le document est rangé par magasin : une caisse réappairée à un autre
 *     commerce ne voit jamais la file du précédent ;
 *   · en démonstration (KiwiEnv), rien ne part : le miroir ne s'allume pas.
 *
 * Le geste reste celui de la file (caisse-floor/new-table-waitlist.js), qui
 * annonce chaque ajout, retrait ou installation par un évènement
 * (`kiwi-waitlist-change`, `kiwi-party-seated`). Ce module ne dessine rien.
 * tools/till-waitlist-sync-test.mjs
 * ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.KiwiTillWaitlist) return;

  var FEATURE = 'waitlist', GONE_TTL = 36 * 3600e3, POLL = 20e3, MAX = 60;
  var PREFS = { terrasse: 1, interieur: 1, etage: 1, 'peu-importe': 1 };

  /* La journée de la caisse commence à 5 h (CLAUDE.md, « two clocks »). */
  function dayStart(now) {
    var d = new Date(now); if (d.getHours() < 5) d.setDate(d.getDate() - 1);
    d.setHours(5, 0, 0, 0); return d.getTime();
  }
  function uid() { return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function party(p) {
    if (!p || typeof p !== 'object' || !p.uid) return null;
    var size = Math.round(+p.size || 0);
    var out = {
      uid: String(p.uid).slice(0, 40),
      name: String(p.name || '').slice(0, 60),
      size: size >= 1 && size <= 99 ? size : 1,
      pref: PREFS[p.pref] ? p.pref : 'peu-importe',
      addedAt: +p.addedAt > 0 ? +p.addedAt : Date.now(),
    };
    /* Le numéro laissé pour « Prévenir » (wa.me) : chiffres, espaces et +, borné. */
    var phone = String(p.phone || '').replace(/[^\d+ ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (/\d{6}/.test(phone.replace(/\D/g, ''))) out.phone = phone;
    return out;
  }
  /* Le document tel qu'on le garde : parties encore là, traces récentes,
     rien d'une autre journée. Pur, pour le test. */
  function normalize(d, now) {
    now = now || Date.now();
    var from = dayStart(now), gone = {};
    var raw = d && typeof d === 'object' && d.gone && typeof d.gone === 'object' ? d.gone : {};
    Object.keys(raw).forEach(function (k) { var at = +raw[k]; if (at > 0 && now - at < GONE_TTL) gone[String(k).slice(0, 40)] = at; });
    var seen = {}, parties = [];
    (d && Array.isArray(d.parties) ? d.parties : []).forEach(function (p) {
      p = party(p);
      if (!p || seen[p.uid] || gone[p.uid] || p.addedAt < from) return;
      seen[p.uid] = 1; parties.push(p);
    });
    parties.sort(function (a, b) { return a.addedAt - b.addedAt; });
    return { v: 1, parties: parties.slice(0, MAX), gone: gone };
  }
  /* Deux caisses ont chacune ajouté et retiré : on garde tout ce qui a été
     ajouté d'un côté ou de l'autre, moins tout ce qui a été retiré. */
  function merge(mine, theirs) {
    var a = normalize(mine), b = normalize(theirs), gone = {};
    [a.gone, b.gone].forEach(function (g) { Object.keys(g).forEach(function (k) { gone[k] = Math.max(gone[k] || 0, g[k]); }); });
    return normalize({ parties: b.parties.concat(a.parties), gone: gone });
  }
  function empty(d) { return !d || (!(d.parties || []).length && !Object.keys(d.gone || {}).length); }
  var sig = function (list) { return list.map(function (p) { return p.uid + ':' + p.size + ':' + p.pref + ':' + p.name + ':' + (p.phone || ''); }).join('|'); };

  /* La file de la caisse : déclarée par caisse-app.js (let), donc lue à
     l'exécution et jamais avant qu'elle existe. */
  function local() {
    try { return { list: waitlist, render: renderWaitlist }; } catch (_) { return null; }
  }
  function nextId(list) {
    var top = 0;
    list.forEach(function (e) { top = Math.max(top, +e.id || 0); });
    try { top = Math.max(top, +wlSeq || 0); wlSeq = top + 1; } catch (_) { top += 1; return top; }
    return wlSeq;
  }

  var doc = normalize(null), slug = '', handle = null;
  var key = function (s) { return 'kiwiTillWaitlist:' + s; };
  function store() { try { if (slug) localStorage.setItem(key(slug), JSON.stringify(doc)); } catch (_) {} }

  /* Ce que la caisse vient de faire → le document. */
  function fromLocal() {
    var L = local(); if (!L || !slug) return;
    var now = Date.now(), had = {};
    L.list.forEach(function (e) { if (e && !e.uid) e.uid = uid(); });
    var mine = L.list.map(party).filter(Boolean);
    mine.forEach(function (p) { had[p.uid] = 1; });
    var gone = Object.assign({}, doc.gone);
    doc.parties.forEach(function (p) { if (!had[p.uid]) gone[p.uid] = now; });
    var next = normalize({ parties: mine, gone: gone }, now);
    if (sig(next.parties) === sig(doc.parties) && Object.keys(next.gone).length === Object.keys(doc.gone).length) return;
    doc = next; store();
    if (handle && handle.push) handle.push(0);
  }

  /* Le document (relu, fusionné, ou d'un autre magasin) → l'écran. */
  function toLocal() {
    var L = local(); if (!L) return;
    var byUid = {};
    L.list.forEach(function (e) { if (e && e.uid) byUid[e.uid] = e; });
    var next = doc.parties.map(function (p) {
      var e = byUid[p.uid];
      if (e) { e.name = p.name; e.size = p.size; e.pref = p.pref; e.addedAt = p.addedAt; e.phone = p.phone || ''; return e; }
      return { id: 0, uid: p.uid, name: p.name, size: p.size, pref: p.pref, addedAt: p.addedAt, phone: p.phone || '' };
    });
    next.forEach(function (e) { if (!e.id) e.id = nextId(next); });
    if (sig(next.map(party)) === sig(L.list.map(party).filter(Boolean)) && next.length === L.list.length) return;
    L.list.length = 0;
    Array.prototype.push.apply(L.list, next);
    try { L.render(); } catch (_) {}
  }

  function attach() {
    var C = window.KiwiCloudDoc;
    if (!local() || !C || !C.attach || !C.currentSlug) return false;
    slug = C.currentSlug() || '';
    if (!slug) return false;
    try { doc = normalize(JSON.parse(localStorage.getItem(key(slug)) || 'null')); } catch (_) { doc = normalize(null); }
    /* Un groupe ajouté avant que ce module ne tourne garde sa place. */
    var L = local();
    if (L.list.length) fromLocal(); else toLocal();
    handle = C.attach({
      feature: FEATURE,
      slug: function () { return C.currentSlug(); },
      localKey: function () { var s = C.currentSlug(); return s ? key(s) : ''; },
      read: function () { return doc; },
      write: function (d) { doc = normalize(d); slug = C.currentSlug() || slug; store(); toLocal(); },
      merge: merge,
      isEmpty: empty,
    });
    try { handle && handle.bind && handle.bind(); } catch (_) {}
    return true;
  }

  /* Une caisse réappairée à un autre commerce : sa file, jamais celle d'avant. */
  function rebind() {
    var C = window.KiwiCloudDoc, s = C && C.currentSlug ? C.currentSlug() : '';
    if (!handle) { attach(); return; }
    if (!s || s === slug) return;
    slug = s;
    try { doc = normalize(JSON.parse(localStorage.getItem(key(slug)) || 'null')); } catch (_) { doc = normalize(null); }
    toLocal();
    try { handle.bind(); } catch (_) {}
  }

  function boot() {
    document.addEventListener('kiwi-waitlist-change', fromLocal);
    document.addEventListener('kiwi-party-seated', function () { setTimeout(fromLocal, 0); });
    document.addEventListener('kiwi-paired', rebind);
    /* L'autre caisse a pu installer un groupe : on relit tant que l'hôte
       regarde la file, jamais en arrière-plan. */
    setInterval(function () {
      var m = ''; try { m = mode; } catch (_) {}
      if (handle && handle.pull && m === 'waitlist' && document.visibilityState === 'visible') handle.pull(false);
    }, POLL);
    var left = 40;
    (function again() { if (attach()) return; if (--left > 0) setTimeout(again, 250); })();
  }
  window.KiwiTillWaitlist = { _normalize: normalize, _merge: merge, status: function () { return handle && handle.status ? handle.status() : null; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
