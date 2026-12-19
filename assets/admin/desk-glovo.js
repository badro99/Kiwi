/* assets/admin/desk-glovo.js · « Glovo », le dernier trajet (19 déc. 2026).
   Remplace assets/admin-glovo.js : relier chaque adresse Glovo à son commerçant
   (/api/admin/glovo-stores), régler le délai, la pause, les livreurs, et lire les dix dernières
   commandes étape par étape. Un identifiant déjà relié à un autre commerçant est refusé (409). */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc;
  function nameOf(S, s) { if (s.name) return s.name; var m = (S.merchants || []).find(function (x) { return x.merchant === s.merchant; }); return m && m.name || D.name(s.merchant); }
  function current(S) { return (S.stores || []).find(function (s) { return s.store_id === S.shown; }); }
  function call(method, body) { return D.api('/glovo-stores', { method: method, body: JSON.stringify(body) }); }
  /* Ce qui a échoué en dernier : l'API de Glovo, la carte, ou une commande refusée. */
  function troubles(s) {
    var out = []; if (s.api_err) out.push([t('Glovo a refusé notre dernier appel'), s.api_err, s.api_err_ts]); if (BROKEN.test(s.menu_status || '')) out.push([t('La carte n’est pas passée chez Glovo'), s.menu_status, s.menu_ts]);
    if (BROKEN.test(s.bulk_status || '')) out.push([t('Les prix et disponibilités ne sont pas passés'), s.bulk_status, s.bulk_ts]); if (s.last_err) out.push([t('Une commande a été refusée'), s.last_err, 0]); return out;
  }
  var BROKEN = /FAIL|ERROR|PARTIAL|INVALID|NOT_PROCESSED|LIMIT|TIMEOUT/i;
  function shut(s) { var until = s.closing_until && Date.parse(s.closing_until); return until > Date.now() ? until : 0; }
  function step(ts, cut) { return '<td class="' + (ts ? 'done' : cut ? 'cut' : '') + '">' + (ts ? '<i></i><span>' + esc(D.hour(ts)) + '</span>' : '<i></i>') + '</td>'; }
  function journeys(S, s) {
    var list = (S.recent || []).filter(function (o) { return o.store_id === s.store_id; }).slice(0, 10); if (!list.length) return '<p class="dk-quiet">' + esc(t('Aucune commande reçue pour l’instant.')) + '</p>';
    return '<div class="op-table-wrap" tabindex="0" role="region" aria-label="' + esc(t('Dernières commandes')) + '"><table class="dk-route"><thead><tr><th>' + esc(t('Commande')) + '</th><th>' + esc(t('Reçue')) + '</th><th>' + esc(t('Récupérée')) + '</th><th>' + esc(t('Partie')) + '</th><th>' + esc(t('Livrée')) + '</th></tr></thead><tbody>' + list.map(function (o) {
      var off = !!o.cancelled_ts; return '<tr' + (off ? ' class="off"' : '') + ' data-key="o-' + esc(o.order_id) + '"><th scope="row"><bdi>' + esc(o.order_code || o.order_id) + '</bdi><small>' + esc(off ? t('annulée') + ' · ' + D.hour(o.cancelled_ts) : D.stamp(o.created_ts, { day: 'numeric', month: 'short' })) + '</small>' + (o.last_call_err ? '<small class="late"><bdi>' + esc(o.last_call_err) + '</bdi></small>' : '') + '</th>' + step(o.created_ts) + step(o.picked_up_ts, off) + step(o.out_ts, off) + step(o.delivered_ts, off) + '</tr>';
    }).join('') + '</tbody></table></div>';
  }
  function linkForm(S) {
    return '<header class="dk-title"><div><h3 tabindex="-1">' + esc(t('Relier un magasin')) + '</h3><p>' + esc(t('Les commandes de cette adresse Glovo arriveront à la caisse choisie.')) + '</p></div></header><form class="dk-form" data-dk-form="add" data-key="glovo-add"><div class="dk-body"><div class="dk-two"><label class="op-field wide">' + esc(t('Commerçant')) + '<select name="merchant" required><option value="">' + esc(t('Choisir un établissement')) + '</option>' + (S.merchants || []).map(function (m) { return '<option value="' + esc(m.merchant) + '">' + esc(m.name || m.merchant) + '</option>'; }).join('') + '</select></label>'
      + '<label class="op-field">' + esc(t('Identifiant Glovo du magasin')) + '<input name="storeId" required maxlength="64" autocomplete="off" spellcheck="false" dir="ltr"></label><label class="op-field">' + esc(t('Préparation, en minutes')) + '<input name="prep" type="number" min="1" max="120" value="15"></label></div>'
      + '<details class="dk-fold" data-key="hooks"><summary>' + D.icon('link') + esc(t('Adresses à donner à Glovo')) + '</summary><ul class="dk-plain">' + ['dispatched', 'picked_up', 'cancelled'].map(function (h) { var u = location.origin + '/api/channel/glovo/' + h; return '<li><code dir="ltr">' + esc(u) + '</code>' + D.button(t('Copier'), 'copy', u, { cls: 'quiet', icon: 'content_copy' }) + '</li>'; }).join('') + '</ul></details></div><div class="dk-foot">' + D.button(t('Annuler'), 'cancel', '', { cls: 'quiet' }) + '<button class="op-btn primary" type="submit">' + esc(t('Relier le magasin')) + '</button></div></form>';
  }

  D.page('glovo', {
    kind: 'split', filter: 'all', local: true,
    load: async function (S) { var j = await D.api('/glovo-stores', { cache: 'no-store' }); S.stores = j.stores || []; S.recent = j.recent || []; S.merchants = j.merchants || []; S.configured = j.configured !== false; keep(S); },
    why: function (e) {
      var b = e.body || {}; return { 'store-taken': t('Cet identifiant est déjà relié à {m}. Retirez-le d’abord.', { m: D.name(b.merchant) }), 'bad-store-id': t('Identifiant Glovo non valable : lettres, chiffres, point, tiret et deux-points seulement.'), 'merchant-not-found': t('Choisissez un établissement.'), 'bad-merchant': t('Choisissez un établissement.'), 'not-migrated': t('Il manque une mise à jour de la base pour Glovo.') }[e.code] || '';
    },
    verdict: function (S) {
      if (!S.stores) return esc(t('Lecture en cours…')); var on = S.stores.filter(function (s) { return s.status !== 'paused'; }).length, off = S.stores.length - on, bad = S.stores.filter(function (s) { return troubles(s).length; }).length;
      return esc(!S.stores.length ? t('Aucun magasin relié à Glovo') : bad ? D.many(bad, '{n} magasin Glovo à vérifier', '{n} magasins Glovo à vérifier') : D.comma([D.many(on, '{n} magasin reçoit les commandes Glovo', '{n} magasins reçoivent les commandes Glovo'), off && t('{n} en pause', { n: off })]));
    },
    lede: function (S) { return S.configured === false ? '<span class="late">' + esc(t('Le jeton Glovo n’est pas encore configuré : les commandes ne passeront pas.')) + '</span>' : ''; },
    tools: function (S) { return S.adding ? '' : D.button(t('Relier un magasin'), 'adding', '', { icon: 'add' }); },
    filters: function (S) { var l = S.stores || []; return l.length < 4 ? [] : [{ id: 'all', label: t('Tous'), n: l.length }, { id: 'bad', label: t('À vérifier'), n: l.filter(function (s) { return troubles(s).length; }).length }, { id: 'paused', label: t('En pause'), n: l.filter(function (s) { return s.status === 'paused'; }).length }]; },
    items: function (S) {
      var list = (S.stores || []).map(function (s) { return Object.assign({ id: s.store_id, bad: troubles(s).length }, s, { tone: troubles(s).length ? 'bad' : '' }); }).filter(function (s) { return S.filter === 'bad' ? s.bad : S.filter === 'paused' ? s.status === 'paused' : true; });
      list.sort(function (a, b) { return !!b.bad - !!a.bad || (a.status === 'paused') - (b.status === 'paused') || (b.last_ts || 0) - (a.last_ts || 0); });
      return S.adding ? [{ id: 'new' }].concat(list) : list;
    },
    text: function (s) { return [s.name, s.merchant, D.name(s.merchant), s.store_id].join(' '); },
    empty: function () { return t('Aucun magasin relié à Glovo.'); },
    row: function (s, S) {
      if (s.id === 'new') return '<span class="dk-top"><b>' + esc(t('Nouveau magasin')) + '</b></span><span class="dk-line">' + esc(t('À compléter')) + '</span>';
      var bad = troubles(s); return '<span class="dk-top"><b><bdi>' + esc(nameOf(S, s)) + '</bdi></b><time>' + esc(s.last_ts ? D.ago(s.last_ts) : '') + '</time></span><span class="dk-line">' + (bad.length ? esc(bad[0][0]) : s.status === 'paused' ? esc(t('En pause')) : shut(s) ? esc(t('Fermé jusqu’à {h}', { h: D.when(shut(s)) })) : s.last_ts ? esc(t('Dernière commande le {d}', { d: D.when(s.last_ts) })) : esc(t('Aucune commande reçue'))) + '</span><span class="dk-sub"><bdi dir="ltr">' + esc(s.store_id) + '</bdi></span>';
    },
    detail: function (s, S) {
      if (s.id === 'new') return linkForm(S);
      var bad = troubles(s), paused = s.status === 'paused', known = s.marketplace !== undefined, own = Number(s.marketplace) === 1, sent = s.menu_day === new Date().toISOString().slice(0, 10) ? Number(s.menu_count) || 0 : 0;
      return '<header class="dk-title"><div><h3 tabindex="-1">' + (D.client(s.merchant) ? D.shop(s.merchant) : '<bdi>' + esc(nameOf(S, s)) + '</bdi>') + '</h3><p><bdi dir="ltr">' + esc(s.store_id) + '</bdi> · ' + esc(paused ? t('En pause') : shut(s) ? t('Fermé jusqu’à {h}', { h: D.when(shut(s)) }) : t('Reçoit les commandes')) + '</p></div>' + (paused ? D.button(t('Reprendre'), 'state', 'active', { cls: 'primary', icon: 'play_arrow' }) : D.button(t('Mettre en pause'), 'state', 'paused', { icon: 'pause' })) + '</header><div class="dk-body">'
        + bad.map(function (b, i) { return '<p class="dk-alert' + (i ? ' plain' : '') + '">' + D.icon('error') + '<span>' + esc(b[0]) + '<small><bdi dir="ltr">' + esc(b[1]) + '</bdi>' + (b[2] ? ' · ' + esc(D.when(b[2])) : '') + '</small></span></p>'; }).join('')
        + '<section><h4>' + esc(t('Dernières commandes')) + '</h4>' + journeys(S, s) + '</section><section><h4>' + esc(t('Réglages')) + '</h4><form class="dk-inline" data-dk-form="prep" data-key="prep-' + esc(s.store_id + s.prep_minutes) + '"><label class="op-field">' + esc(t('Préparation, en minutes')) + '<input name="prep" type="number" min="1" max="120" value="' + esc(s.prep_minutes) + '"></label><button class="op-btn" type="submit">' + esc(t('Enregistrer')) + '</button></form>'
        + (known ? '<dl class="dk-facts">' + D.fact(t('Livraison'), esc(own ? t('Livreurs du magasin') : t('Coursiers Glovo'))) + D.fact(t('Carte chez Glovo'), s.menu_status ? '<bdi dir="ltr">' + esc(s.menu_status) + '</bdi> · ' + esc(D.when(s.menu_ts)) : esc(t('jamais envoyée'))) + D.fact(t('Envois de carte aujourd’hui'), sent + ' / 5') + D.fact(t('Prix et disponibilités'), s.bulk_status ? '<bdi dir="ltr">' + esc(s.bulk_status) + '</bdi> · ' + esc(D.when(s.bulk_ts)) : esc(t('jamais envoyés'))) + '</dl>' : '<p class="dk-quiet">' + esc(t('Il manque une mise à jour de la base pour Glovo.')) + '</p>')
        + '<div class="dk-tune">' + (known ? D.button(own ? t('Passer aux coursiers Glovo') : t('Passer aux livreurs du magasin'), 'market', own ? '' : '1', { cls: 'quiet', icon: 'two_wheeler' }) : '') + D.sure(t('Retirer ce magasin'), t('Ses commandes n’arriveront plus. Retirer ?'), 'remove', s.store_id, { cls: 'quiet', icon: 'delete' }) + '</div></section></div>';
    },
    act: {
      adding: function (S) { S.adding = true; D.paint(); D.open('new'); }, cancel: function (S) { S.adding = false; S.sel = ''; },
      copy: async function (S, v) { await navigator.clipboard.writeText(v); D.tell(t('Adresse copiée.')); },
      state: async function (S, v) { var s = current(S); if (!s) return; await call('PATCH', { storeId: s.store_id, status: v }); await D.read(true); D.tell(nameOf(S, s) + ' · ' + (v === 'paused' ? t('en pause') : t('reçoit à nouveau les commandes')), function () { return call('PATCH', { storeId: s.store_id, status: v === 'paused' ? 'active' : 'paused' }).then(function () { return D.read(true); }); }); },
      market: async function (S, v) { var s = current(S); if (!s) return; await call('PATCH', { storeId: s.store_id, marketplace: !!v }); await D.read(true); D.tell(t('Réglage enregistré.')); },
      remove: async function (S, v) { S.asking = ''; await D.done(v, function () { return call('DELETE', { storeId: v }); }); D.tell(t('Magasin retiré.')); }
    },
    submit: {
      add: async function (S, f) { var id = f.elements.storeId.value.trim(); await call('POST', { merchant: f.elements.merchant.value, storeId: id, prepMinutes: Number(f.elements.prep.value) || 15 }); S.adding = false; await D.read(true); D.open(id); D.tell(t('Magasin relié.')); },
      prep: async function (S, f) { var s = current(S); if (!s) return; await call('PATCH', { storeId: s.store_id, prepMinutes: Number(f.elements.prep.value) || s.prep_minutes }); await D.read(true); D.tell(t('Réglage enregistré.')); }
    }
  });
  var near = [];
  function keep(S) { near = S.stores; D.count('glovo', near.filter(function (s) { return troubles(s).length; }).length, true); }
  D.watch({ every: 900000, read: async function () { keep(await D.api('/glovo-stores')); } });
  D.find(function () { return near.map(function (s) { return { group: 'Glovo', label: s.name || D.name(s.merchant), sub: s.store_id, more: s.merchant, run: function () { location.hash = 'glovo/' + encodeURIComponent(s.store_id); } }; }); });
})();
