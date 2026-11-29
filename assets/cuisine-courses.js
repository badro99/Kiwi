/* Service par plats sur l'écran cuisine distant (kiwi-cuisine.html),
 * God mode › courseMenu, « Course menu », éteint par défaut.
 *
 * La caisse (ou le téléphone du serveur) garde les plats des services suivants
 * et les annonce sur le bon : `following` porte `crs` (1 entrées, 2 plats,
 * 3 desserts). Sans `crs`, rien ici ne s'applique et l'annonce « À suivre »
 * d'avant reste telle quelle.
 *
 * Le chef ne tient pas l'addition : « Lancer les plats » est une DEMANDE
 * (POST /api/order/queue { fireCourse: { id, crs } }). L'appareil qui garde les
 * plats fait la réclame au sondage suivant.
 *
 * window.KiwiCuisineCourses(env) rend les fonctions, liées à l'état de la
 * page : env = { S, lang(), paint(), notice(msg), merchant() }. */
(function () {
  'use strict';
  var WORDS = {
    fr: { c1: 'Entrées', c2: 'Plats', c3: 'Desserts', waiting: 'En attente · {c}',
      f1: 'Lancer les entrées', f2: 'Lancer les plats', f3: 'Lancer les desserts',
      requested: 'Demandé', recall: 'Réclame · {c}', err: 'Le lancement n’est pas parti. Réessayez.' },
    en: { c1: 'Starters', c2: 'Mains', c3: 'Desserts', waiting: 'Waiting · {c}',
      f1: 'Fire starters', f2: 'Fire mains', f3: 'Fire desserts',
      requested: 'Requested', recall: 'Recall · {c}', err: 'The request did not go through. Try again.' },
    ar: { c1: 'المقبلات', c2: 'الأطباق الرئيسية', c3: 'الحلويات', waiting: 'بانتظار · {c}',
      f1: 'أطلق المقبلات', f2: 'أطلق الأطباق الرئيسية', f3: 'أطلق الحلويات',
      requested: 'تم الطلب', recall: 'استدعاء · {c}', err: 'لم يُرسل الطلب. أعد المحاولة.' },
  };

  function no(v) { var n = Math.round(Number(v)); return n >= 1 && n <= 3 ? n : 0; }
  function has(o) {
    return !!o && Array.isArray(o.following) && o.following.some(function (f) { return f && f.name && no(f.crs); });
  }
  /* Le service d'une réclame : le plus haut de ses lignes. */
  function ofLines(o) {
    return ((o && o.lines) || []).reduce(function (m, l) { return Math.max(m, (l && no(l.crs)) || 0); }, 0);
  }

  window.KiwiCuisineCourses = function (env) {
    var w = function (k) { var d = WORDS[env.lang()] || WORDS.fr; return d[k] != null ? d[k] : WORDS.fr[k]; };
    var named = function (k, c) { return w(k).replace('{c}', w('c' + c)); };

    function waiting(o) {
      if (!o || o.mode !== 'table' || !has(o)) return [];
      var S = env.S, all = S.orders || {};
      var later = Object.keys(all).map(function (k) { return all[k]; }).filter(function (x) {
        return x && x.id !== o.id && x.mode === 'table' && String(x.table) === String(o.table)
          && (!o.session || !x.session || x.session === o.session)
          && Number(x.created_ts || 0) >= Number(o.created_ts || 0);
      });
      /* Un service s'éteint ici dès qu'un bon plus récent de la table l'a
         réclamé, ou l'annonce à son tour (la réclame des plats annonce encore
         les desserts) : l'écran déjà chargé ne relit pas l'ancien bon. */
      var gone = function (c) {
        return later.some(function (x) {
          var suite = (x.lines || []).some(function (l) { return l && l.course === 'suite'; });
          if (suite && ofLines(x) >= c) return true;
          return Array.isArray(x.following) && x.following.some(function (f) { return f && no(f.crs) === c; });
        });
      };
      var req = (S.fireReq && S.fireReq[o.id]) || {};
      var by = {};
      o.following.forEach(function (f) { var c = f && f.name ? no(f.crs) : 0; if (c) (by[c] || (by[c] = [])).push(f); });
      return Object.keys(by).map(Number).sort(function (a, b) { return a - b; })
        .filter(function (c) { return !gone(c); }).map(function (c) {
          var requested = !!req[c] || by[c].some(function (f) { return !!f.fire; });
          return {
            crs: c, requested: requested, label: named('waiting', c),
            items: by[c].map(function (f) { return String(Number(f.qty) || 1) + '× ' + f.name; }).join(', '),
            fire: requested ? w('requested') : w('f' + c),
          };
        });
    }

    function fire(orderId, crs) {
      var c = no(crs), m = env.merchant();
      if (!orderId || !c || !m) return;
      var S = env.S, req = S.fireReq || (S.fireReq = {}), mine = req[orderId] || (req[orderId] = {});
      if (mine[c]) return;
      mine[c] = true;
      env.paint();
      var revert = function () { delete mine[c]; env.notice(w('err')); env.paint(); };
      fetch('/api/order/queue', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ merchant: m, fireCourse: { id: orderId, crs: c } }),
      }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (!j || !j.ok) revert(); })
        .catch(revert);
    }

    /* La puce d'une réclame (« Réclame · Plats »), '' pour une suite d'avant. */
    function recallChip(o) { var c = ofLines(o); return c ? named('recall', c) : ''; }

    /* Les blocs grisés de card(), un par service en attente, même au passe :
       c'est là que le chef voit que la table a fini ses entrées. */
    function html(o, esc) {
      return waiting(o).map(function (x) {
        return '<div class="tk-course"><span class="tk-course-h">' + esc(x.label) + '</span>' + esc(x.items)
          + '<button type="button" class="tk-course-fire" data-fire-id="' + esc(o.id) + '" data-fire-course="' + x.crs + '"'
          + (x.requested ? ' disabled' : '') + '>' + esc(x.fire) + '</button></div>';
      }).join('');
    }

    return { has: has, waiting: waiting, fire: fire, recallChip: recallChip, html: html };
  };
})();
