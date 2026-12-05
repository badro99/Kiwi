/* Kiwi · day-report-archive · chaque Z gardé entier côté serveur (scorecard 91).
 *
 * Le classeur des rapports (assets/day-report.js) est UN document borné : à
 * chaque écriture, juste AVANT de l'élaguer (pruneToBudget), il annonce
 * `kiwi-day-report-write` avec le classeur complet. Ce fichier envoie alors à
 * /api/day-reports (functions/api/day-reports.js) chaque journée qui a changé
 * depuis le dernier envoi réussi, une ligne par journée, sans limite de durée.
 *
 *   - La première écriture d'un appareil envoie tout ce qu'il garde : c'est le
 *     rattrapage des copies locales (le serveur reprend aussi son document).
 *   - Une journée déjà compactée sur l'appareil (detailTrimmed) ne part pas :
 *     l'archive a la version complète, le serveur refuserait de la remplacer.
 *   - Hors ligne ou en erreur, rien n'est perdu : la liste des journées à
 *     envoyer est gardée par magasin et repart au retour du réseau.
 *   - Sans la migration (503 not-migrated), on s'arrête jusqu'au prochain
 *     chargement : la caisse garde le document seul, comme avant.
 *   - Jamais sur la démo (KiwiDayReport.isReal).
 *
 *   KiwiDayReportArchive.get(slug, day)   → Promise<rapport | null>
 *   KiwiDayReportArchive.index(slug)      → Promise<[{ day, closedCount, updatedTs, size }] | null>
 *   KiwiDayReportArchive.flush(slug)      → Promise (envoie ce qui attend)
 *   KiwiDayReportArchive.cached(slug, day) → rapport déjà relu, ou null (synchrone)
 *   KiwiDayReportArchive.want(slug, day, done) → relit la journée une fois, done(rapport) à l'arrivée
 */
(function () {
  'use strict';
  var SENT = 'kiwi:dayreports-archive:v1:';
  var BATCH = 10;
  /* Rating 22 (sync#A2, dayreport#A0-B2) : la file des Z suit la discipline de la file des ventes.
     - Chaque appel a une échéance (DEADLINE) : un serveur qui ne répond jamais ne garde plus
       busy[slug] ni une relecture « en cours » pour toujours.
     - Un envoi raté repart tout seul (RETRY_MS, de plus en plus espacé), pas seulement à la
       prochaine écriture ou au retour du réseau : tous les Z finissent par partir.
     - Une journée ne quitte la file qu'à l'accusé du serveur ; une file que la tablette ne peut
       pas écrire (stockage plein) reste en mémoire (mem) et le dit (status().unsaved).
     - Une journée refusée garde son motif (status().refused) et la caisse le dit une fois. */
  var DEADLINE = 20000, RETRY_MS = [30000, 120000, 300000, 900000];
  var off = false, busy = {}, mem = {}, unsaved = {}, tries = {}, timers = {}, told = {};

  function lget(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } }
  /* Empreinte d'une journée : longueur + FNV-1a du JSON. */
  function sig(report) {
    var s = JSON.stringify(report || null), h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return s.length + ':' + h.toString(36);
  }
  function real() { try { var R = window.KiwiDayReport; return !!(R && typeof R.isReal === 'function' && R.isReal()); } catch (_) { return false; } }
  function state(slug) {
    if (mem[slug]) return JSON.parse(JSON.stringify(mem[slug]));
    var s = lget(SENT + slug);
    return s && typeof s === 'object' ? { sent: s.sent || {}, wait: s.wait || {}, refused: s.refused || {} } : { sent: {}, wait: {}, refused: {} };
  }
  /* Écrit l'état ; s'il ne tient pas sur la tablette, il reste en mémoire pour cette session. */
  function keep(slug, st) {
    if (lset(SENT + slug, st)) { delete mem[slug]; delete unsaved[slug]; }
    else { mem[slug] = JSON.parse(JSON.stringify(st)); unsaved[slug] = true; }
    announce(slug, st);
  }
  function status(slug) {
    var st = state(slug);
    return { waiting: Object.keys(st.wait).sort(), unsaved: !!unsaved[slug], busy: !!busy[slug],
      refused: Object.keys(st.refused).sort().map(function (d) { return { day: d, why: st.refused[d] }; }) };
  }
  function tr(s) { try { return window.KiwiCaisseLang && window.KiwiCaisseLang.tr ? window.KiwiCaisseLang.tr(s) : s; } catch (_) { return s; } }
  function say(msg) {
    try {
      if (typeof window.toast === 'function') window.toast(msg);
      else if (window.Kiwi && typeof window.Kiwi.toast === 'function') window.Kiwi.toast(msg);
    } catch (_) {}
  }
  function announce(slug, st) {
    try { window.dispatchEvent(new CustomEvent('kiwi-day-report-archive', { detail: { slug: slug, status: status(slug) } })); } catch (_) {}
    if (unsaved[slug] && !told['u|' + slug]) { told['u|' + slug] = true; say(tr('Rapports Z en attente : la tablette est pleine, ils partiront tant que la caisse reste ouverte')); }
    Object.keys(st.refused || {}).forEach(function (d) {
      if (told['r|' + slug + '|' + d]) return;
      told['r|' + slug + '|' + d] = true;
      say(tr('Rapport Z refusé par l\u2019archive, il reste sur cette caisse') + ' · ' + d + ' (' + st.refused[d] + ')');
    });
  }
  function call(url, init) {
    if (typeof AbortController === 'undefined' || typeof setTimeout !== 'function') return fetch(url, init);
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, DEADLINE);
    return fetch(url, Object.assign({}, init, { signal: ctl.signal })).then(
      function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }
  function later(slug) {
    if (off || timers[slug] || typeof setTimeout !== 'function') return;
    var n = tries[slug] = (tries[slug] || 0) + 1;
    timers[slug] = setTimeout(function () { delete timers[slug]; flush(slug); }, RETRY_MS[Math.min(n, RETRY_MS.length) - 1]);
  }

  /* Le classeur complet, avant élagage : on retient ce qui a changé. */
  function noted(doc, slug) {
    if (off || !slug || !doc || !doc.days || !real()) return;
    var st = state(slug), any = false;
    Object.keys(doc.days).forEach(function (day) {
      var r = doc.days[day];
      if (!r || r.detailTrimmed) return;
      var s = sig(r);
      if (st.sent[day] === s) { delete st.wait[day]; return; }
      st.wait[day] = r; delete st.refused[day]; any = true;
    });
    if (any) { keep(slug, st); flush(slug); }
  }

  function flush(slug) {
    if (off || !slug || busy[slug] || typeof fetch !== 'function') return Promise.resolve();
    var st = state(slug), keys = Object.keys(st.wait).sort().slice(0, BATCH);
    if (!keys.length) return Promise.resolve();
    var days = {};
    keys.forEach(function (k) { days[k] = st.wait[k]; });
    busy[slug] = true;
    return call('/api/day-reports', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: slug, days: days }) })
      .then(function (r) {
        if (r.status === 503) { return r.json().catch(function () { return {}; }).then(function (j) { if (j && j.error === 'not-migrated') off = true; return null; }); }
        return r.ok ? r.json() : null;
      })
      .then(function (j) {
        if (!j || !j.ok) return 'failed';
        var now = state(slug);
        /* Rangée ou gardée (le serveur a mieux) : ne repart plus. Refusée pour de bon : ne repart
           plus non plus, mais le motif reste, et la caisse le dit. */
        var mark = function (day) {
          if (!days[day]) return;
          var s = sig(days[day]);
          now.sent[day] = s;
          if (now.wait[day] && sig(now.wait[day]) === s) delete now.wait[day];
        };
        [].concat(j.saved || [], j.kept || []).forEach(function (day) { mark(day); delete now.refused[day]; });
        (j.refused || []).forEach(function (x) { if (!x || !days[x.day]) return; mark(x.day); now.refused[x.day] = String(x.why || 'refused'); });
        keep(slug, now);
        tries[slug] = 0;
        return Object.keys(now.wait).length > 0 ? 'more' : 'done';
      })
      .catch(function () { return 'failed'; })
      .then(function (r) {
        busy[slug] = false;
        if (r === 'more') return flush(slug);
        if (r === 'failed') later(slug);
      });
  }

  function read(qs) {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    return call('/api/day-reports?' + qs, { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  function get(slug, day) {
    return read('merchant=' + encodeURIComponent(slug) + '&day=' + encodeURIComponent(day)).then(function (j) { return j && j.ok ? j.report : null; });
  }
  function index(slug) {
    return read('merchant=' + encodeURIComponent(slug)).then(function (j) { return j && j.ok ? j.days : null; });
  }

  /* Relire une journée que le classeur n'a plus en entier (élaguée, compactée, ou d'avant cet appareil) :
   * une demande par journée, gardée en mémoire ; un échec ou une absence se redemande après 5 minutes.
   * cached() est synchrone pour le Rapport journalier, want() prévient quand la journée arrive. */
  var memo = {}, RETRY = 5 * 60 * 1000;
  function cached(slug, day) { var v = memo[slug + '|' + day]; return v && v.report ? v.report : null; }
  function want(slug, day, done) {
    if (!slug || !/^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) || !real()) return false;
    var k = slug + '|' + day, v = memo[k];
    if (v && (v.report || v.pending || Date.now() - v.at < RETRY)) return false;
    memo[k] = { pending: true, at: Date.now() };
    get(slug, day).then(function (r) {
      memo[k] = r && typeof r === 'object' ? { report: r, at: Date.now() } : { at: Date.now() };
      if (r && typeof done === 'function') { try { done(r); } catch (_) {} }
    });
    return true;
  }
  /* La journée complète si l'archive l'a déjà, sinon la copie locale telle quelle et une relecture qui appelle onArrive. */
  function fill(slug, day, snap, onArrive) {
    var full = cached(slug, day);
    if (full) return full;
    want(slug, day, onArrive);
    return snap;
  }

  try {
    window.addEventListener('kiwi-day-report-write', function (e) { var d = e && e.detail; if (d) noted(d.doc, d.slug); });
    window.addEventListener('online', function () {
      try { var R = window.KiwiDayReport, slug = R && typeof R.storeSlug === 'function' ? R.storeSlug() : ''; if (slug) flush(slug); } catch (_) {}
    });
    window.KiwiDayReportArchive = { get: get, index: index, flush: flush, noted: noted, sig: sig, cached: cached, want: want, fill: fill, status: status };
    /* Le Rapport journalier du tableau de bord la trouve par KiwiDayReport.archive (day-report.js est chargé avant). */
    if (window.KiwiDayReport) window.KiwiDayReport.archive = window.KiwiDayReportArchive;
    /* Au chargement, ce qui attendait d'une session précédente repart, sans attendre une écriture. */
    if (typeof setTimeout === 'function') setTimeout(function () {
      try { var R = window.KiwiDayReport, slug = R && typeof R.storeSlug === 'function' ? R.storeSlug() : ''; if (slug && real()) flush(slug); } catch (_) {}
    }, 5000);
  } catch (_) {}
})();
