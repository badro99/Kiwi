/* assets/admin/desk-health.js · « Santé », le réseau en un regard (19 déc. 2026).
   Remplace kiwi-health.html. Onze contrôles sur tout le parc : ce qui cloche d'abord, avec les
   boutiques concernées à un appui ; ce qui va bien tient sur une ligne. Trois règles gardées :
   une source qui n'a pas répondu se dit « ne répond pas », jamais 0 ; une source coupée au plafond
   se dit « au moins N » ; aucune écriture. Les chiffres d'argent vivent dans Revenus. */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc, HOUR = 36e5, DAY = 864e5, MIN = 6e4, TOPICS = { sales: 'Ventes', print: 'Impression', apps: 'Applications' };
  function src(name) { var d = D.world().data, s = d && d.sources && d.sources[name]; return s && s.available ? s : null; }
  function num(n) { return Number(n || 0).toLocaleString({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[D.lang()]).replace(/\u202f/g, '\u00a0'); }
  function size(s) { return (s.truncated ? t('au moins') + ' ' : '') + num(s.rows.length); }
  function mad(cents) { return num(Math.round(cents / 100)) + ' MAD'; }
  /* Les boutiques touchées, une fois chacune, la plus touchée d'abord. */
  function shops(rows, weight) {
    var by = {}; rows.forEach(function (r) { if (r.merchant) by[r.merchant] = (by[r.merchant] || 0) + (weight ? weight(r) : 1); });
    return Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).map(function (m) { return { m: m, n: by[m] }; });
  }
  function older(v, min) { var m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v || '')); if (!m) return null; for (var i = 0; i < 3; i++) { var a = Number(m[i + 1]); if (a !== min[i]) return a < min[i]; } return false; }

  /* Un contrôle : level 'bad' (à traiter), 'watch' (à surveiller), 'ok', 'na' (source muette). */
  function checks() {
    var out = [], now = (D.world().data || {}).now || Date.now(), s;
    function add(topic, id, name, level, value, says, who, tab) { out.push({ topic: topic, id: id, name: t(name), level: level, value: value, says: says || '', shops: who || [], tab: tab || 'diagnostics' }); }
    function mute(topic, id, name) { add(topic, id, name, 'na', '', t('Cette source ne répond pas : aucun chiffre plutôt qu’un zéro trompeur.')); }

    if ((s = src('caisseSync'))) {
      var off = s.rows.filter(function (r) { return now - (r.updated_ts || 0) > DAY; }), on = s.rows.filter(function (r) { return now - (r.updated_ts || 0) <= HOUR; }).length;
      var blocked = s.rows.filter(function (r) { return r.sync && r.sync.blocked > 0; }), late = s.rows.filter(function (r) { return r.sync && r.sync.pending > 0 && r.sync.oldestPendingAt && now - r.sync.oldestPendingAt > 30 * MIN; });
      var n = 0, cents = 0; blocked.forEach(function (r) { n += r.sync.blocked; (r.sync.blockedEntries || []).forEach(function (b) { cents += b.amountCents || 0; }); });
      add('sales', 'blocked', 'Ventes bloquées sur une caisse', n ? 'bad' : 'ok', num(n), n ? t('{m} refusés par le serveur. La vente existe encore sur la caisse.', { m: mad(cents) }) : t('Aucune vente refusée.'), shops(blocked, function (r) { return r.sync.blocked; }));
      add('sales', 'late', 'Ventes qui attendent depuis 30 min', late.length ? 'bad' : 'ok', num(late.length), late.length ? t('Ces caisses n’ont pas encore confirmé leurs dernières ventes.') : t('Toutes les ventes sont arrivées.'), shops(late));
      add('apps', 'online', 'Caisses muettes depuis plus de 24 h', off.length ? 'watch' : 'ok', num(off.length), t('{a} sur {b} sont en ligne en ce moment.', { a: num(on), b: size(s) }), shops(off));
    } else { mute('sales', 'blocked', 'Ventes bloquées sur une caisse'); mute('apps', 'online', 'Caisses muettes depuis plus de 24 h'); }
    if ((s = src('zChecks'))) { var z = s.rows.filter(function (r) { return r.status && r.status !== 'matched'; }); add('sales', 'z', 'Clôtures en désaccord, 14 jours', z.length ? 'bad' : 'ok', num(z.length), D.many(s.rows.length, '{t} clôture comparée au serveur.', '{t} clôtures comparées au serveur.', { t: size(s) }), shops(z)); } else mute('sales', 'z', 'Clôtures en désaccord, 14 jours');
    var c = src('conflicts'), g = src('tenantGuard');
    if (c || g) { var both = (c ? c.rows : []).concat(g ? g.rows : []); add('sales', 'conflicts', 'Données en conflit, 14 jours', both.length ? 'bad' : 'ok', num(both.length), both.length ? t('Ventes reçues deux fois avec des montants différents : {a}. Copies d’un autre établissement refusées : {b}.', { a: c ? c.rows.length : '?', b: g ? g.rows.length : '?' }) : t('Aucun conflit.'), shops(both)); } else mute('sales', 'conflicts', 'Données en conflit, 14 jours');

    if ((s = src('tasks'))) { var pr = s.rows.filter(function (x) { return /^print:/.test(String(x.signal_key || '')) && x.status !== 'resolved'; }); add('print', 'watch', 'Alertes du relais d’impression', pr.length ? 'bad' : 'ok', num(pr.length), pr.length ? t('Un relais bloqué ou lent, signalé par la veille.') : t('Aucun relais bloqué ni lent.'), shops(pr), 'tasks'); } else mute('print', 'watch', 'Alertes du relais d’impression');
    if ((s = src('print'))) {
      /* « incertain » : pris par le relais sans accusé, souvent un relais arrêté sur l'imprimante. */
      var bad = s.rows.filter(function (j) { return j.status === 'failed' || j.status === 'expired' || j.status === 'uncertain'; }), rate = s.rows.length ? Math.round(bad.length / s.rows.length * 100) : 0;
      add('print', 'jobs', 'Tickets non sortis, 24 heures', bad.length ? rate >= 10 ? 'bad' : 'watch' : 'ok', num(bad.length), D.many(s.rows.length, 'Sur {t} ticket envoyé aux imprimantes ({p} %).', 'Sur {t} tickets envoyés aux imprimantes ({p} %).', { t: size(s), p: rate }), shops(bad));
    } else mute('print', 'jobs', 'Tickets non sortis, 24 heures');
    if ((s = src('bridges'))) {
      /* L'application Android a sa propre numérotation : 1.0.8 est la première qui se met à jour seule. */
      var old = s.rows.filter(function (b) { return older(b.version, b.platform === 'android' ? [1, 0, 8] : [1, 4, 0]); }), quiet = s.rows.filter(function (b) { return now - (b.last_seen_ts || 0) > DAY; });
      var off2 = s.rows.filter(function (b) { return old.indexOf(b) >= 0 || quiet.indexOf(b) >= 0; });
      add('print', 'bridges', 'Relais d’impression à revoir', off2.length ? 'watch' : 'ok', num(off2.length), old.length || quiet.length ? D.comma([old.length ? D.many(old.length, '{n} à mettre à jour', '{n} à mettre à jour') : '', quiet.length ? D.many(quiet.length, '{n} muet depuis plus de 24 h', '{n} muets depuis plus de 24 h') : '', t('sur {t} relais', { t: size(s) })]) + '.' : t('Tous à jour et en ligne.'), shops(off2));
    } else mute('print', 'bridges', 'Relais d’impression à revoir');

    if ((s = src('errors'))) { var hits = s.rows.reduce(function (a, r) { return a + (Number(r.count) || 0); }, 0); add('apps', 'errors', 'Erreurs dans les applications, 7 jours', s.rows.length ? 'watch' : 'ok', num(s.rows.length) + (s.truncated ? '+' : ''), s.rows.length ? t('Vues {n} fois en tout.', { n: num(hits) }) : t('Aucune erreur signalée.'), shops(s.rows, function (r) { return Number(r.count) || 1; })); } else mute('apps', 'errors', 'Erreurs dans les applications, 7 jours');
    var i = src('integrations'), sh = src('shopify');
    if (i || sh) { var all = (i ? i.rows.filter(function (r) { return !(r.domain === 'device' && r.action === 'heartbeat'); }) : []).concat(sh ? sh.rows : []), ko = all.filter(function (r) { return /fail|error|dead/.test(String(r.status)); }); add('apps', 'links', 'Échanges en attente', ko.length ? 'bad' : all.length ? 'watch' : 'ok', num(all.length), ko.length ? t('Dont {n} en échec, Shopify compris.', { n: ko.length }) : all.length ? t('Rien en échec.') : t('Aucun échange en attente.'), shops(ko.length ? ko : all)); } else mute('apps', 'links', 'Échanges en attente');
    return out;
  }
  /* Ceux qui vendent d'habitude et n'ont rien envoyé depuis deux jours. */
  function quiet() {
    var act = src('activity'); if (!act) return null; var by = {}; act.rows.forEach(function (r) { by[r.merchant] = r; });
    return D.world().clients.filter(function (c) { return !c.demo && c.store_status !== 'suspended'; }).map(function (c) { var a = by[c.merchant]; return { m: c.merchant, city: c.city, days: a ? a.active_days_7d : 0, last: Math.max(a ? a.last_ts : 0, Number(c.last_ts) || 0) }; })
      .filter(function (x) { return x.days && Date.now() - x.last > 2 * DAY; }).sort(function (a, b) { return b.days - a.days || b.last - a.last; });
  }
  var ORDER = { bad: 0, watch: 1, na: 2, ok: 3 };
  function issue(x) {
    return '<article class="dk-issue ' + x.level + '" data-key="h-' + x.id + '"><b class="n">' + (x.level === 'na' ? D.icon('cloud_off') : '<bdi dir="ltr">' + esc(x.value) + '</bdi>') + '</b><div><h3>' + esc(x.name) + '</h3><p>' + esc(x.says) + '</p>'
      + (x.shops.length ? '<p class="who">' + x.shops.slice(0, 6).map(function (s) { return D.shop(s.m, x.tab) + (s.n > 1 ? '<small>' + num(s.n) + '</small>' : ''); }).join('') + (x.shops.length > 6 ? '<span class="dk-quiet">' + esc(t('et {n} autres', { n: x.shops.length - 6 })) + '</span>' : '') + '</p>' : '') + '</div></article>';
  }
  function badge() { var l = D.world().data ? checks().filter(function (x) { return x.level === 'bad'; }).length : 0; D.count('health', l, true); return l; }

  D.page('health', {
    kind: 'flow', filter: 'all', local: true,
    verdict: function () {
      if (!D.world().data) return esc(t('Lecture en cours…')); var l = checks(), bad = l.filter(function (x) { return x.level === 'bad'; }).length, na = l.filter(function (x) { return x.level === 'na'; }).length;
      return esc(bad ? D.many(bad, '{n} point à traiter sur le réseau', '{n} points à traiter sur le réseau') : na ? D.many(na, 'Rien d’urgent, mais {n} source ne répond pas', 'Rien d’urgent, mais {n} sources ne répondent pas') : t('Le réseau va bien'));
    },
    lede: function () { var d = D.world().data; return d && d.now ? esc(t('Lu sur {n} établissements.', { n: D.world().clients.filter(function (c) { return !c.demo; }).length })) : ''; },
    tools: function () { return D.button(t('Relire'), 'again', '', { icon: 'refresh' }) + D.link(t('Le parc, caisse par caisse'), '#fleet', { cls: 'quiet', icon: 'monitor' }); },
    filters: function () { var l = D.world().data ? checks() : [], live = function (k) { return l.filter(function (x) { return x.level !== 'ok' && (!k || x.topic === k); }).length; }; return [{ id: 'all', label: t('Tout'), n: live() }].concat(Object.keys(TOPICS).map(function (k) { return { id: k, label: t(TOPICS[k]), n: live(k) }; })); },
    flow: function (S) {
      if (!D.world().data) return ''; var l = checks().filter(function (x) { return S.filter === 'all' || x.topic === S.filter; }).sort(function (a, b) { return ORDER[a.level] - ORDER[b.level]; }), hot = l.filter(function (x) { return x.level !== 'ok'; }), ok = l.filter(function (x) { return x.level === 'ok'; });
      var still = S.filter === 'all' || S.filter === 'sales' ? quiet() : [], board = S.filter === 'all' || S.filter === 'apps' ? src('board') : { rows: [] };
      return (hot.length ? '<section class="dk-issues">' + hot.map(issue).join('') + '</section>' : '<p class="dk-fine">' + D.icon('check_circle') + esc(t('Aucun point à traiter ici.')) + '</p>')
        + (ok.length ? '<section class="dk-calm"><h3>' + esc(D.many(ok.length, '{n} contrôle sans problème', '{n} contrôles sans problème')) + '</h3><ul>' + ok.map(function (x) { return '<li data-key="k-' + x.id + '">' + D.icon('check') + '<span>' + esc(x.name) + '<small>' + esc(x.says) + '</small></span></li>'; }).join('') + '</ul></section>' : '')
        + '<div class="dk-pair">' + (still === null ? '' : still.length ? '<section><h3>' + esc(t('Ils vendaient, et plus rien depuis deux jours')) + '</h3><ul class="dk-plain">' + still.slice(0, 8).map(function (x) { return '<li data-key="q-' + esc(x.m) + '">' + D.shop(x.m) + '<small>' + esc(D.many(x.days, 'vendait {n} jour sur 7', 'vendait {n} jours sur 7') + ' · ' + t('dernière vente il y a {d}', { d: D.ago(x.last) })) + '</small></li>'; }).join('') + '</ul></section>' : '')
        + (board && board.rows.length ? '<section><h3>' + esc(D.many(board.rows.length, '{n} chantier ouvert sur le produit', '{n} chantiers ouverts sur le produit')) + '</h3><ul class="dk-plain">' + board.rows.slice().sort(function (a, b) { return (Number(b.money_at_risk) > 0) - (Number(a.money_at_risk) > 0); }).slice(0, 8).map(function (r) { return '<li data-key="b-' + esc(r.id) + '"><span dir="auto">' + esc(r.summary) + '</span><small>' + esc('n° ' + r.id) + (Number(r.money_at_risk) > 0 ? ' · <span class="late">' + esc(t('argent en jeu')) + '</span>' : '') + '</small></li>'; }).join('') + '</ul></section>' : '') + '</div>';
    },
    act: { again: function () { return D.refresh(); } }
  });
  /* Les points à traiter d'une seule boutique, pour la demande de support et la relève. */
  D.signals = function (m) { return D.world().data ? checks().filter(function (x) { return (x.level === 'bad' || x.level === 'watch') && x.shops.some(function (s) { return s.m === m; }); }) : []; };
  D.troubles = function () { return D.world().data ? checks().filter(function (x) { return x.level === 'bad'; }) : []; };
  D.watch({ fleet: badge });
})();
