/* assets/admin/desk-demos.js · « Démos », la tournée des appels (19 déc. 2026).
   Remplace assets/admin-demo-requests.js. Les demandes du site (POST /api/demo-request) se rangent
   par créneau souhaité, à l'heure du Maroc : ce qui est passé, aujourd'hui, demain, la semaine.
   Après un appel, la page demande comment il s'est passé ; elle ne déduit rien toute seule. */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc;
  var STATUS = { 'new': 'À rappeler', contacted: 'Contactée', scheduled: 'Démo planifiée', done: 'Démo faite', lost: 'Sans suite', spam: 'Indésirable' };
  var DAYS = { today: 'aujourd’hui', tomorrow: 'demain', week: 'cette semaine', later: 'plus tard' }, PARTS = { morning: 'le matin', afternoon: 'l’après-midi', evening: 'en fin de journée' };
  var ENDS = { morning: 12, afternoon: 18, evening: 21 }, TONGUES = { fr: 'français', en: 'anglais', ar: 'arabe', de: 'allemand', es: 'espagnol', it: 'italien', nl: 'néerlandais' };
  var FAMILIES = { restaurant: 'Restauration', boutique: 'Commerce', spa: 'Beauté et bien-être', hotel: 'Hôtel ou riad', cafe: 'Café', pizzeria: 'Pizzeria', boulangerie: 'Boulangerie', epicerie: 'Épicerie', pressing: 'Pressing', maison: 'Maison et déco' };

  /* « Demain » est relatif à l'envoi : lu trois jours plus tard, il désigne un autre jour. Même règle
     que slotDate() dans functions/api/_demo-requests.js. Rend un numéro de jour, ou null. */
  function slotDay(r) {
    if (!Number(r.created_ts) || ['today', 'tomorrow', 'week'].indexOf(r.slot_day) < 0) return null;
    var d = D.dayNumber(r.created_ts); if (r.slot_day === 'today') return d; if (r.slot_day === 'tomorrow') return d + 1;
    var week = new Date(d * 864e5).getUTCDay(); return d + (7 - week) % 7;
  }
  function dayLabel(n) { return new Date(n * 864e5 + 432e5).toLocaleDateString({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[D.lang()], { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }); }
  function slot(r) {
    var d = DAYS[r.slot_day] || '', n = slotDay(r), p = PARTS[r.slot_part] || '';
    return D.comma([d && t(d), n == null ? '' : r.slot_day === 'week' ? t('jusqu’au {d}', { d: dayLabel(n) }) : dayLabel(n), p && t(p)]) || t('à convenir');
  }
  /* Le même créneau dit pour aujourd'hui : « demain » écrit hier se lit « Aujourd'hui, ce matin ». */
  function said(r) {
    var n = slotDay(r), today = D.dayNumber(Date.now()), part = r.slot_part, day, loc = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[D.lang()];
    if (n == null) return { head: D.comma([r.slot_day === 'later' ? t('Plus tard') : t('À convenir'), PARTS[part] && t(PARTS[part])]), date: '' };
    var full = function (o) { var s = new Date(n * 864e5 + 432e5).toLocaleDateString(loc, Object.assign({ timeZone: 'UTC' }, o)); return s.charAt(0).toUpperCase() + s.slice(1); };
    day = r.slot_day === 'week' ? n < today ? t('La semaine dernière') : t('Cette semaine') : n === today ? t('Aujourd’hui') : n === today + 1 ? t('Demain') : n === today - 1 ? t('Hier') : full({ weekday: 'long' });
    return { head: D.comma([day, part === 'morning' ? t(n === today ? 'ce matin' : 'le matin') : part === 'afternoon' ? t(n === today ? 'cet après-midi' : 'l’après-midi') : PARTS[part] && t(PARTS[part])]), date: r.slot_day === 'week' ? t('jusqu’au {d}', { d: dayLabel(n) }) : full({ weekday: 'long', day: 'numeric', month: 'long' }) };
  }
  /* Où en est ce créneau maintenant : 0 passé, 1 aujourd'hui, 2 demain, 3 cette semaine, 4 à convenir. */
  function turn(r) {
    var n = slotDay(r); if (n == null) return 4;
    var now = Date.now(), today = D.dayNumber(now), hour = Number(D.stamp(now, { hour: '2-digit', hour12: false }).replace(/\D/g, '').slice(0, 2));
    if (n < today || n === today && ENDS[r.slot_part] && hour >= ENDS[r.slot_part]) return 0;
    if (r.slot_day === 'week') return 3; return n === today ? 1 : n === today + 1 ? 2 : 3;
  }
  /* 06 12 34 56 78 → 212612345678 ; +212… et 00212… gardent leur indicatif. */
  function intl(phone) { var p = String(phone || ''); if (p.charAt(0) === '+') return p.slice(1); if (p.slice(0, 2) === '00') return p.slice(2); if (p.charAt(0) === '0') return '212' + p.slice(1); return p; }
  function waLink(r) {
    var hello = r.lang === 'ar' ? 'السلام عليكم ' + r.first_name + '، معك فريق Kiwi بخصوص طلب العرض ' + r.reference + '.' : r.lang === 'en' ? 'Hello ' + r.first_name + ', this is the Kiwi team about your demo request ' + r.reference + '.' : 'Bonjour ' + r.first_name + ', ici l’équipe Kiwi, au sujet de votre demande de démo ' + r.reference + '.';
    return 'https://wa.me/' + encodeURIComponent(intl(r.phone)) + '?text=' + encodeURIComponent(hello);
  }
  function spaced(phone) { return /^0\d{9}$/.test(phone) ? phone.replace(/(\d\d)(?=\d)/g, '$1 ') : phone; }
  function trade(r) { return FAMILIES[r.trade] ? t(FAMILIES[r.trade]) : r.trade ? r.trade.charAt(0).toUpperCase() + r.trade.slice(1) : ''; }
  function byStatus(S, s) { return (S.requests || []).filter(function (r) { return r.status === s; }); }

  async function move(S, r, status) {
    var was = r.status;
    await D.done(r.id, function () { return D.api('/demo-requests', { method: 'PATCH', body: JSON.stringify({ id: r.id, status: status }) }); });
    S.called = ''; D.tell(r.business + ' · ' + t(STATUS[status]), function () { return D.api('/demo-requests', { method: 'PATCH', body: JSON.stringify({ id: r.id, status: was }) }).then(function () { return D.read(true); }); });
  }
  function current(S) { return (S.requests || []).find(function (r) { return r.id === S.shown; }); }

  D.page('demos', {
    kind: 'split', filter: 'new', local: true,
    load: async function (S) { var j = await D.api('/demo-requests?status=all'); S.requests = j.requests || []; S.counts = j.counts || {}; keep(S.requests, S.counts); },
    verdict: function (S) {
      if (!S.requests) return esc(t('Lecture en cours…'));
      var list = byStatus(S, 'new'), by = [0, 0, 0, 0, 0]; list.forEach(function (r) { by[turn(r)]++; });
      if (!list.length) return esc(t('Tous les commerçants ont été rappelés'));
      if (by[0]) return esc(D.many(by[0], '{n} commerçant attend votre appel depuis trop longtemps', '{n} commerçants attendent votre appel depuis trop longtemps'));
      if (by[1]) return esc(D.many(by[1], '{n} appel à passer aujourd’hui', '{n} appels à passer aujourd’hui'));
      return esc(D.many(list.length, '{n} commerçant attend votre appel', '{n} commerçants attendent votre appel'));
    },
    lede: function (S) { var n = byStatus(S, 'scheduled').length; return n ? esc(D.many(n, '{n} démo planifiée ensuite.', '{n} démos planifiées ensuite.')) : ''; },
    filters: function (S) { var c = S.counts || {}; return Object.keys(STATUS).map(function (s) { return { id: s, label: t({ contacted: 'Contactées', scheduled: 'Planifiées', done: 'Faites', spam: 'Indésirables' }[s] || STATUS[s]), n: c[s] }; }).concat({ id: 'all', label: t('Toutes') }); },
    items: function (S) {
      var kept = S.later || {}, live = S.filter === 'new';
      return (S.requests || []).filter(function (r) { return S.filter === 'all' || r.status === S.filter; }).map(function (r) {
        var n = turn(r); return Object.assign({ turn: n, later: kept[r.id] || 0, tone: live && n === 0 ? 'late' : '', group: live ? [t('Créneau passé'), t('Aujourd’hui'), t('Demain'), t('Cette semaine'), t('À convenir')][n] : '', groupTone: n === 0 ? 'bad' : '' }, r);
      }).sort(function (a, b) { return live ? a.turn - b.turn || a.later - b.later || (ENDS[a.slot_part] || 24) - (ENDS[b.slot_part] || 24) || a.created_ts - b.created_ts : b.updated_ts - a.updated_ts; });
    },
    where: function (S, id) { var x = (S.requests || []).find(function (r) { return r.id === id; }); return x && S.filter !== 'all' && x.status !== S.filter ? x.status : ''; },
    text: function (r) { return [r.business, r.first_name, r.phone, intl(r.phone), r.email, r.reference, trade(r), r.note].join(' '); },
    empty: function (S) { return S.filter === 'new' ? t('Aucun appel en attente.') : t('Rien dans cette vue.'); },
    row: function (r, S) { return '<span class="dk-top"><b><bdi>' + esc(r.business) + '</bdi></b><time>' + esc(D.ago(r.created_ts)) + '</time></span><span class="dk-line"><bdi>' + esc(r.first_name) + '</bdi> · ' + esc(said(r).head) + '</span>' + (S.filter === 'all' ? '<span class="dk-sub">' + esc(t(STATUS[r.status] || r.status)) + '</span>' : r.note ? '<span class="dk-sub one" dir="auto">' + esc(r.note) + '</span>' : ''); },
    detail: function (r, S) {
      var called = S.called === r.id, late = r.status === 'new' && turn(r) === 0;
      var told = { failed: t('L’e-mail d’alerte a échoué : cette console est la seule trace.'), unconfigured: t('Aucun e-mail d’alerte configuré : cette console est la seule trace.') }[r.notified] || '';
      var set = function (s, label, opts) { return D.button(label, 'move', s, opts); };
      return '<header class="dk-title"><div><h3 tabindex="-1"><bdi>' + esc(r.first_name) + '</bdi> · <bdi>' + esc(r.business) + '</bdi></h3><p>' + esc([trade(r), t(STATUS[r.status] || r.status) + (r.handled_by ? ' · ' + r.handled_by : '')].filter(Boolean).join(' · ')) + '</p></div></header>'
        + '<div class="dk-body dk-call"><p class="dk-when' + (late ? ' late' : '') + '">' + D.icon('calendar_clock') + '<span>' + esc(said(r).head) + (said(r).date ? '<small>' + esc(said(r).date) + '</small>' : '') + (late ? '<small>' + esc(t('Le créneau est passé, rappelez dès que possible.')) + '</small>' : '') + '</span></p>'
        + (r.note ? '<blockquote dir="auto">' + esc(r.note) + '</blockquote>' : '<p class="dk-quiet">' + esc(t('Pas de message laissé.')) + '</p>')
        + '<div class="dk-reach">' + D.link(t('Appeler {p}', { p: r.first_name }), 'tel:' + r.phone, { cls: 'primary', icon: 'call', attrs: { 'data-dk': 'called', 'data-value': r.id } }) + D.link('WhatsApp', waLink(r), { icon: 'chat', attrs: { target: '_blank', rel: 'noopener', 'data-dk': 'called', 'data-value': r.id } }) + (r.email ? D.link(t('E-mail'), 'mailto:' + r.email, { icon: 'send' }) : '') + '</div>'
        + '<p class="dk-quiet"><bdi dir="ltr">' + esc(spaced(r.phone)) + '</bdi>' + (r.email ? ' · <bdi dir="ltr">' + esc(r.email) + '</bdi>' : '') + ' · ' + esc(t('parle {l}', { l: t(TONGUES[r.lang] || r.lang || 'français') })) + '</p>'
        + '<section class="dk-after' + (called ? ' on' : '') + '" data-key="after-' + esc(r.id) + '"><h4>' + esc(called ? t('Comment s’est passé l’appel ?') : t('Où en est cette demande ?')) + '</h4><div>'
        + (r.status !== 'scheduled' ? set('scheduled', t('Démo planifiée'), { icon: 'event_available', cls: called ? 'primary' : '' }) : set('done', t('Démo faite'), { icon: 'check', cls: 'primary' }))
        + (called && r.status !== 'contacted' ? set('contacted', t('Contactée, à suivre'), { icon: 'chat' }) : '') + (r.status === 'new' ? D.button(called ? t('Pas de réponse') : t('Garder pour plus tard'), 'later', r.id, { icon: 'schedule' }) : set('new', t('Remettre à rappeler'), { icon: 'undo' }))
        + '<details class="dk-more" data-key="more-' + esc(r.id) + '"><summary>' + esc(t('Autres résultats')) + '</summary><div>' + (!called && r.status !== 'contacted' ? set('contacted', t('Contactée, à suivre')) : '')
        + (r.status !== 'done' && r.status !== 'scheduled' ? set('done', t('Démo faite')) : '') + (r.status !== 'lost' ? set('lost', t('Sans suite')) : '') + (r.status !== 'spam' ? set('spam', t('Indésirable')) : '') + '</div></details>'
        + '</div></section>'
        + '<p class="dk-quiet"><bdi>' + esc(r.reference) + '</bdi> · ' + esc(t('envoyée le {d}', { d: D.when(r.created_ts) })) + (r.page ? ' · <bdi dir="ltr">' + esc(r.page) + '</bdi>' : '') + (told ? '<br><span class="late">' + esc(told) + '</span>' : '') + '</p></div>';
    },
    act: {
      called: function (S, v) { S.called = v; D.paint(); },
      move: function (S, v) { var r = current(S); return r && move(S, r, v); },
      later: function (S, v) { var list = D.state('demos'), r = current(S); S.later = S.later || {}; S.later[v] = Date.now(); S.called = ''; list.sel = ''; D.tell(t('{b} reste dans la liste, plus bas.', { b: r.business })); }
    }
  });

  /* ── Compteur et recherche. ─────────────────────────────────────────────── */
  var near = [];
  function keep(list, counts) { near = list || near; D.count('demos', counts && counts.new || 0, near.some(function (r) { return r.status === 'new' && turn(r) === 0; })); }
  D.watch({ every: 300000, read: async function () { var j = await D.api('/demo-requests?status=new'); near = j.requests || []; keep(near, j.counts); } });
  D.find(function () { return near.map(function (r) { return { group: t('Démos'), label: r.business, sub: r.first_name + ' · ' + t(STATUS[r.status] || r.status), more: [r.phone, intl(r.phone), r.email, r.reference].join(' '), run: function () { location.hash = 'demos/' + encodeURIComponent(r.id); } }; }); });
  window.KiwiDeskDemos = { intl: intl, waLink: waLink, slot: slot, turn: turn };
})();
