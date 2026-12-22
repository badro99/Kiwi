/* assets/admin/desk-introductions.js · « Introductions » (22 déc. 2026).
   Les campagnes (une vidéo ou une image, déposées par Claude dans assets/media/nouveautes/,
   listées dans functions/api/_news-campaigns.js). On en choisit une, on coche les
   établissements, on envoie : le patron de chacun la voit une fois à sa prochaine ouverture
   du tableau de bord, puis la retrouve dans la cloche. Jamais d'envoi à tous d'office :
   rien n’est coché au départ, et aucun bouton ne coche toute la liste.
   « Aperçu » joue la fenêtre exactement comme le patron la verra, sans rien écrire.
   Lit et écrit /api/admin/introductions. */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc;
  var MODULE = { expenses: 'Dépenses' };
  var POPUP = '/assets/whats-new.js?v=5';

  function plain(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function words(c) { return c[D.lang()] || c.fr; }
  function camp(S, id) { return (S.campaigns || []).find(function (c) { return c.id === id; }); }
  function line(s, id) { return (s.seen && s.seen[id]) || { sent: 0, shows: 0, shown: 0, done: false }; }
  function waiting(e) { return e.sent > 0 && e.sent > e.shown; }
  function counts(S, id) {
    var sent = 0, seen = 0, wait = 0;
    (S.stores || []).forEach(function (s) { var e = line(s, id); if (e.sent || e.shown) sent++; if (e.shown) seen++; if (waiting(e)) wait++; });
    return { sent: sent, seen: seen, wait: wait };
  }
  function picked(S, id) { S.pick = S.pick || {}; return S.pick[id] || (S.pick[id] = {}); }
  function chosen(S, id) { var p = picked(S, id); return Object.keys(p).filter(function (m) { return p[m]; }); }
  function nameOf(s) { return s.name || D.name(s.merchant) || s.merchant; }
  /* Les démos ne reçoivent rien : ce sont des vitrines, pas des patrons. */
  function shops(S) { return (S.stores || []).filter(function (s) { var c = D.client(s.merchant); return !(c && c.demo); }); }

  function status(s, c) {
    var e = line(s, c.id), out = [];
    if (c.needs && (s.off || []).indexOf(c.needs) >= 0) out.push(D.chip(t('{m} coupé : elle ne s’ouvrira pas', { m: t(MODULE[c.needs] || c.needs) }), 'warn'));
    if (waiting(e)) out.push(D.chip(e.shown ? t('Renvoyée le {d} · pas encore revue', { d: D.when(e.sent) }) : t('Envoyée le {d} · pas encore vue', { d: D.when(e.sent) }), 'good'));
    else if (e.shown) out.push(D.chip(t('Vue le {d}', { d: D.when(e.shown) }) + (e.done ? ' · ' + t('jusqu’au bout') : '')));
    return out.join(' ');
  }
  function storeRow(S, s, c) {
    var e = line(s, c.id), on = !!picked(S, c.id)[s.merchant];
    return '<li class="in-store" data-key="st-' + esc(s.merchant) + '-' + (S.round || 0) + '"><label class="dk-check"><input type="checkbox" value="' + esc(s.merchant) + '" data-dk-change="pick"' + (on ? ' checked' : '') + '><span><bdi>' + esc(nameOf(s)) + '</bdi><small dir="ltr">' + esc(s.merchant) + '</small></span></label>'
      + '<span class="in-state">' + status(s, c) + (waiting(e) ? D.button(t('Retirer'), 'withdraw', s.merchant, { cls: 'quiet' }) : '') + '</span></li>';
  }
  function storeList(S, c) {
    var q = plain(S.find).split(/\s+/).filter(Boolean), p = picked(S, c.id);
    var list = shops(S).filter(function (s) { if (p[s.merchant] || !q.length) return true; var x = plain(nameOf(s) + ' ' + s.merchant); return q.every(function (w) { return x.indexOf(w) >= 0; }); });
    list.sort(function (a, b) { return nameOf(a).localeCompare(nameOf(b), 'fr'); });
    var before = list.filter(function (s) { var e = line(s, c.id); return e.sent || e.shown; }), rest = list.filter(function (s) { return before.indexOf(s) < 0; });
    var group = function (title, l) { return l.length ? '<h4 class="in-group">' + esc(title) + ' <span class="dk-quiet">' + l.length + '</span></h4><ul class="in-stores">' + l.map(function (s) { return storeRow(S, s, c); }).join('') + '</ul>' : ''; };
    return (before.length || rest.length) ? group(t('Déjà envoyée'), before) + group(before.length ? t('Les autres établissements') : t('Établissements'), rest)
      : '<p class="dk-quiet">' + esc(q.length ? t('Aucun établissement ne correspond.') : t('Aucun établissement.')) + '</p>';
  }
  function sendBar(S, c) {
    var n = chosen(S, c.id).length;
    if (!n) return '<div class="dk-foot"><span class="dk-quiet in-hint">' + esc(t('Cochez les établissements qui doivent la recevoir.')) + '</span></div>';
    return '<div class="dk-foot"><span class="dk-quiet in-hint">' + esc(D.many(n, '{n} établissement coché', '{n} établissements cochés')) + '</span>'
      + D.button(t('Décocher'), 'unpick', c.id, { cls: 'quiet' })
      + D.sure(D.many(n, 'Envoyer à {n} établissement', 'Envoyer à {n} établissements'), t('Confirmer l’envoi'), 'send', c.id, { cls: 'primary', icon: 'send' }) + '</div>';
  }
  async function post(id, merchants, action) { return D.api('/introductions', { method: 'POST', body: JSON.stringify({ id: id, merchants: merchants, action: action }) }); }
  function popup() {
    if (window.KiwiWhatsNew) return Promise.resolve(window.KiwiWhatsNew);
    return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = POPUP; s.onload = function () { window.KiwiWhatsNew ? ok(window.KiwiWhatsNew) : no(new Error('popup')); }; s.onerror = function () { no(new Error('popup')); }; document.head.appendChild(s); });
  }

  var style = document.createElement('style');
  style.textContent = '.in-stores{display:grid;gap:2px;margin:0;padding:0;list-style:none}.in-store{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 12px;padding:2px 10px;border-radius:10px}.in-store:hover{background:var(--wash)}.in-store .dk-check span{display:grid;line-height:1.3}.in-store small{color:var(--muted);font-size:12px}.in-state{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.in-state .op-btn{min-height:32px;padding:0 10px;font-size:13px}.in-group{margin:6px 0 6px!important}.in-find{display:block;margin-bottom:12px}.in-find input{width:100%;min-height:40px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:inherit;font:inherit}.in-look{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.in-hint{margin-inline-end:auto;align-self:center}';
  document.head.appendChild(style);

  D.page('introductions', {
    kind: 'split', local: true,
    load: async function (S) { var j = await D.api('/introductions', { cache: 'no-store' }); S.campaigns = j.campaigns || []; S.stores = j.stores || []; },
    why: function (e) { return { 'no-merchants': t('Cochez au moins un établissement.'), 'too-many': t('Deux cents établissements au plus par envoi.'), 'merchant-not-found': t('Un établissement coché n’existe plus. Relisez la liste.'), popup: t('L’aperçu n’a pas pu se charger.') }[e.code || e.message] || ''; },
    verdict: function (S) {
      if (!S.campaigns) return esc(t('Lecture en cours…'));
      var wait = S.campaigns.reduce(function (n, c) { return n + counts(S, c.id).wait; }, 0);
      return esc(!S.campaigns.length ? t('Aucune campagne pour l’instant') : wait ? D.many(wait, '{n} envoi attend son patron', '{n} envois attendent leur patron') : D.many(S.campaigns.length, '{n} campagne prête', '{n} campagnes prêtes'));
    },
    lede: function () { return esc(t('Choisissez une campagne, cochez les établissements, puis Envoyer. Chaque patron la voit une fois, en ouvrant son tableau de bord.')); },
    items: function (S) { return (S.campaigns || []).map(function (c) { return Object.assign({}, c); }); },
    text: function (c) { return [c.fr.t, c.en.t, c.ar.t, c.id].join(' '); },
    empty: function () { return t('Les campagnes sont déposées par Claude. Aucune pour l’instant.'); },
    row: function (c, S) {
      var n = counts(S, c.id);
      return '<span class="dk-top"><b>' + esc(words(c).t) + '</b><time>' + esc(c.kind === 'image' ? t('Image') : t('Vidéo')) + '</time></span><span class="dk-line">'
        + esc(n.sent ? D.comma([D.many(n.sent, 'Envoyée à {n} établissement', 'Envoyée à {n} établissements'), n.seen ? D.many(n.seen, 'vue par {n}', 'vue par {n}') : t('pas encore vue')]) : t('Jamais envoyée')) + '</span>';
    },
    detail: function (c, S) {
      var w = words(c);
      return '<header class="dk-title"><div><h3 tabindex="-1">' + esc(w.t) + '</h3><p>' + esc(w.d) + '</p></div></header><div class="dk-body">'
        + '<section><h4>' + esc(t('Aperçu')) + '</h4><div class="in-look">' + ['fr', 'en', 'ar'].map(function (l) { return D.button(l.toUpperCase(), 'look', c.id + ':' + l, { cls: 'quiet', icon: c.kind === 'image' ? 'image' : 'play_arrow' }); }).join('')
        + '<label class="dk-check"><input type="checkbox" data-dk-change="tall" data-key="tall"' + (S.tall ? ' checked' : '') + '>' + esc(t('Format téléphone')) + '</label></div>'
        + '<p class="dk-quiet" style="margin-top:8px">' + esc(t('Exactement ce que verra le patron. L’aperçu n’envoie rien.')) + '</p></section>'
        + '<section><h4>' + esc(t('Envoyer à')) + '</h4><label class="in-find"><input type="search" data-key="in-find" data-in-find autocomplete="off" spellcheck="false" placeholder="' + esc(t('Chercher un établissement')) + '" aria-label="' + esc(t('Chercher un établissement')) + '" value="' + esc(S.find || '') + '"></label>'
        + storeList(S, c) + '</section></div>' + sendBar(S, c);
    },
    act: {
      pick: function (S, v, el) { var p = picked(S, S.shown); if (el.checked) p[v] = true; else delete p[v]; S.asking = ''; },
      unpick: function (S, id) { S.pick[id] = {}; S.round = (S.round || 0) + 1; S.asking = ''; },
      tall: function (S, v, el) { S.tall = !!el.checked; },
      look: async function (S, v) { var p = String(v).split(':'), c = camp(S, p[0]); if (!c) return; var W = await popup(); W.open(c, { preview: true, lang: p[1], tall: !!S.tall }); },
      send: async function (S, id) {
        var list = chosen(S, id); S.asking = ''; if (!list.length) return;
        await post(id, list, 'send'); S.pick[id] = {}; S.round = (S.round || 0) + 1; await D.read(true);
        D.tell(D.many(list.length, 'Envoyée à {n} établissement. Son patron la verra une fois.', 'Envoyée à {n} établissements. Chaque patron la verra une fois.'), function () { return post(id, list, 'withdraw').then(function () { return D.read(true); }); });
      },
      withdraw: async function (S, m) {
        var id = S.shown; await post(id, [m], 'withdraw'); await D.read(true);
        D.tell(t('Envoi retiré.'), function () { return post(id, [m], 'send').then(function () { return D.read(true); }); });
      }
    }
  });
  /* La recherche d'établissement vit dans la fiche : elle redessine la liste, le champ garde la main. */
  var host = document.getElementById('op-desk');
  if (host) host.addEventListener('input', function (e) { if (!e.target.hasAttribute || !e.target.hasAttribute('data-in-find')) return; var S = D.state('introductions'); if (S) { S.find = e.target.value; D.paint(); } });
})();
