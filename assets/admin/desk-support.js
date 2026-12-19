/* assets/admin/desk-support.js · « Support » et « Articles d'aide » (19 déc. 2026).
   Remplace la fenêtre assets/admin-support.js et la pastille admin-support-escalation.js : mêmes
   routes (/api/admin/support, /api/admin/support-articles), mêmes gestes, la conversation d'abord.
   Le tri automatique est une estimation : il tient sur une ligne qu'on déplie. Une réponse et une
   note interne ont chacune leur brouillon. Les textes des clients ne sont jamais traduits. */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc, CONFIDENT = 0.6, root = document.title;
  var LEVELS = { 'can-wait': 'Peut attendre', today: 'Aujourd’hui', now: 'Maintenant' };
  var CATS = { caisse: 'Caisse et matériel', impression: 'Impression', paiement: 'Paiement et argent', compte: 'Compte et accès', menu_stock: 'Menu et stock', autre: 'Autre' };
  var STATUS = { open: 'Ouverte', 'waiting-client': 'En attente du client', resolved: 'Résolue', closed: 'Fermée' };
  var WAYS = { email: 'E-mail', whatsapp: 'WhatsApp', app: 'Application' };
  var library = null;

  function percent(n) { return Math.round(Number(n) * 100) + ' %'; }
  function isUrgent(x) { return x.priority === 'urgent' || !!(x.triage && x.triage.verdict === 'urgent'); }
  function spoken(x) { return (x.messages || []).filter(function (m) { return m.kind === 'client' || m.kind === 'reply'; }); }
  function waitingForUs(x) { var said = spoken(x), last = said[said.length - 1]; return !last || last.kind === 'client'; }
  function open(x) { return x.status === 'open' || x.status === 'waiting-client'; }

  /* ── Tri automatique : une phrase, le reste derrière. ───────────────────── */
  function guess(value, label) { return value >= CONFIDENT ? esc(t(label)) + ' · ' + percent(value) : esc(t('à vérifier (piste : {x}, {p})', { x: t(label), p: percent(value) })); }
  function alertLine(g) {
    if (g.verdict !== 'urgent') return g.verdict === 'watch' ? t('Aucune alerte : probabilité sous le seuil d’alerte (50 %).') : '';
    if (!g.alert) return t('Aucune alerte enregistrée pour cette demande.');
    return { sent: t('E-mail d’alerte transmis au service d’envoi (la réception n’est pas vérifiée).'),
      unconfigured: t('Aucune alerte envoyée : SUPPORT_ALERT_EMAIL ou MAIL_WEBHOOK n’est pas configuré. Cette demande n’est signalée que dans cette console.'),
      failed: t('L’envoi de l’alerte par e-mail a échoué. Cette demande n’est signalée que dans cette console.'),
      unconfirmed: t('Envoi de l’alerte non confirmé.') }[g.alert.state] || '';
  }
  function triage(x) {
    var g = x.triage, retry = D.button(t('Relancer le tri'), 'retriage', x.id, { cls: 'quiet', icon: 'refresh' });
    if (!g) return open(x) ? '<details class="dk-fold" data-key="tri-' + esc(x.id) + '"><summary>' + D.icon('auto_awesome') + esc(t('Non triée')) + '</summary><p>' + esc(t('Aucun tri enregistré : modèle indisponible, quota atteint, ou demande antérieure au tri. Lisez le message.')) + '</p>' + retry + '</details>' : '';
    var blocked = Math.max(g.blocked, g.urgency.now), line = g.verdict === 'urgent' ? t('Vente sans doute bloquée') : g.verdict === 'watch' ? t('Vente peut-être bloquée') : t('Vente sans doute possible');
    var said = alertLine(g);
    return '<details class="dk-fold' + (g.verdict === 'urgent' ? ' bad' : '') + '" data-key="tri-' + esc(x.id) + '"><summary>' + D.icon('auto_awesome') + esc(line) + ' <small>' + esc(t('estimation automatique')) + (g.verdict === 'normal' ? '' : ' · ' + percent(blocked)) + '</small></summary><dl class="dk-facts">'
      + D.fact(t('Ne peut pas vendre'), percent(g.blocked)) + D.fact(t('Urgence'), guess(g.urgency.top, LEVELS[g.urgency.level] || g.urgency.level)) + D.fact(t('Sujet'), guess(g.category.top, CATS[g.category.id] || g.category.id)) + '</dl>'
      + (said ? '<p>' + esc(said) + '</p>' : '') + '<p class="dk-quiet">' + esc(g.model || '') + ' · ' + esc(g.images ? t('capture analysée') : t('texte seul')) + ' · ' + esc(D.when(g.ts)) + '</p>'
      + (g.alert && ['failed', 'unconfigured', 'unconfirmed'].indexOf(g.alert.state) >= 0 ? retry : '') + '</details>';
  }
  var KNOWN = { app: 'Écran', version: 'Version', online: 'En ligne', printer: 'Imprimante', pending: 'Ventes en attente', lang: 'Langue', userAgent: 'Appareil', device: 'Appareil', page: 'Page', screen: 'Taille d’écran' };
  function diagnostics(x) {
    var d = x.diagnostics || {}, keys = Object.keys(d); if (!keys.length) return '';
    var plain = keys.filter(function (k) { return d[k] !== null && typeof d[k] !== 'object'; }), deep = keys.filter(function (k) { return plain.indexOf(k) < 0 && d[k]; });
    return '<details class="dk-fold" data-key="diag-' + esc(x.id) + '"><summary>' + D.icon('monitoring') + esc(t('Ce que la caisse a joint')) + '</summary><dl class="dk-facts">' + plain.map(function (k) { return D.fact(KNOWN[k] ? t(KNOWN[k]) : k, '<bdi>' + esc(d[k] === true ? t('oui') : d[k] === false ? t('non') : d[k]) + '</bdi>'); }).join('') + '</dl>'
      + (deep.length ? '<pre dir="ltr">' + esc(JSON.stringify(deep.reduce(function (o, k) { o[k] = d[k]; return o; }, {}), null, 2)) + '</pre>' : '') + '</details>';
  }

  /* ── Le fil. ────────────────────────────────────────────────────────────── */
  function thread(x) {
    var list = x.messages || [], last = -1;
    var first = list.findIndex(function (m) { return m.kind === 'client'; });
    list.forEach(function (m, i) { if (m.kind === 'reply') last = i; });
    return '<div class="dk-thread">' + list.map(function (m, i) {
      var after = i === last && i < list.length - 1 && list.slice(i + 1).some(function (n) { return n.kind === 'client'; }) ? '<p class="dk-since" data-key="since">' + esc(t('Dernière réponse de Kiwi')) + '</p>' : '';
      var who = '<small><bdi>' + esc(m.kind === 'client' && m.author === 'client' ? D.name(x.merchant) : m.author) + '</bdi> · ' + esc(D.when(m.ts)) + '</small>';
      if (m.kind === 'client' || m.kind === 'reply') return '<article class="dk-say ' + m.kind + '" data-key="m-' + esc(m.id) + '"><p dir="auto">' + esc(m.body) + '</p>' + who + (i === first ? files(x) : '') + (m.kind === 'reply' && m.delivery && m.delivery !== 'sent' ? '<small class="late">' + esc(t('Enregistrée ici, à envoyer soi-même')) + '</small>' : '') + '</article>' + after;
      if (m.kind === 'note') return '<article class="dk-say note" data-key="m-' + esc(m.id) + '"><p dir="auto">' + D.icon('lock') + esc(m.body) + '</p>' + who + '</article>' + after;
      return '<p class="dk-event" data-key="m-' + esc(m.id) + '">' + esc(m.body) + ' · <bdi>' + esc(m.author) + '</bdi> · ' + esc(D.when(m.ts)) + '</p>' + after;
    }).join('') + '</div>';
  }
  function files(x) {
    var list = x.attachments || []; if (!list.length) return '';
    return '<div class="dk-files">' + list.map(function (a) { return D.link(a.name, '/api/support/attachment/' + encodeURIComponent(a.id), { icon: /^image\//.test(a.mime || '') ? 'image' : 'attach_file', attrs: { target: '_blank', rel: 'noopener' } }); }).join('') + '</div>';
  }

  /* ── Répondre. ──────────────────────────────────────────────────────────── */
  function composer(x, S) {
    var mode = S.mode === 'note' ? 'note' : 'reply', key = 'sup:' + x.id + ':' + mode, way = { email: t('Envoyer par e-mail'), whatsapp: t('Envoyer par WhatsApp') }[x.channel] || t('Envoyer');
    return '<form class="dk-compose ' + mode + '" data-dk-form="send" data-key="compose-' + esc(x.id) + '"><div class="dk-modes" role="group" aria-label="' + esc(t('Type de message')) + '">'
      + [['reply', t('Répondre au client')], ['note', t('Note interne')]].map(function (m) { return '<button type="button" data-dk="mode" data-value="' + m[0] + '" aria-pressed="' + (mode === m[0]) + '">' + (m[0] === 'note' ? D.icon('lock') : '') + esc(m[1]) + '</button>'; }).join('')
      + (mode === 'reply' ? '<button type="button" class="dk-insert" data-dk="shelf" aria-expanded="' + !!S.shelf + '">' + D.icon('menu_book') + esc(t('Insérer un article')) + '</button>' : '') + '</div>'
      + (S.shelf && mode === 'reply' ? shelf(x, S) : '')
      + '<div class="dk-write">' + D.area(key, { name: 'body', rows: 3, maxlength: 4000, dir: 'auto', 'aria-label': mode === 'note' ? t('Note interne') : t('Répondre au client'), placeholder: mode === 'note' ? t('Visible par l’équipe seulement') : t('Votre réponse') })
      + '<button class="op-btn primary" type="submit">' + D.icon(mode === 'note' ? 'lock' : 'send') + '<span>' + esc(mode === 'note' ? t('Garder la note') : way) + '</span></button></div></form>';
  }
  function shelf(x, S) {
    var tongue = tongueOf(x), q = String(S.shelfQ || '').toLowerCase(), list = (library || []).filter(function (a) { return a.status === 'published' && (!q || (a['title_' + tongue] + ' ' + a.title_fr + ' ' + a['body_' + tongue]).toLowerCase().indexOf(q) >= 0); });
    return '<div class="dk-shelf" data-key="shelf"><input type="search" data-dk-shelf value="' + esc(S.shelfQ || '') + '" placeholder="' + esc(t('Chercher un article publié')) + '" aria-label="' + esc(t('Chercher un article publié')) + '">'
      + (list.length ? list.slice(0, 6).map(function (a) { return '<button type="button" data-dk="insert" data-value="' + esc(a.id) + '" data-key="art-' + esc(a.id) + '"><bdi>' + esc(a['title_' + tongue] || a.title_fr) + '</bdi>' + (a.stale ? D.chip(t('à revoir'), 'warn') : '') + '</button>'; }).join('') : '<p class="dk-quiet">' + esc(library ? t('Aucun article publié ne correspond.') : t('Lecture en cours…')) + '</p>') + '</div>';
  }
  function tongueOf(x) { var l = x.diagnostics && String(x.diagnostics.lang || '').slice(0, 2); return ['fr', 'en', 'ar'].indexOf(l) >= 0 ? l : 'fr'; }

  /* ── Les gestes. ────────────────────────────────────────────────────────── */
  function current(S) { return (S.tickets || []).find(function (x) { return x.id === S.shown; }); }
  function patch(id, action, body) { return D.api('/support', { method: 'PATCH', body: JSON.stringify(Object.assign({ id: id, action: action }, body)) }).then(function (j) { window.dispatchEvent(new Event('kiwi:support-changed')); return j; }); }
  async function setStatus(S, x, status) {
    if (x.status === status) return;
    var was = x.status;
    await D.done(x.id, function () { return patch(x.id, 'status', { status: status }); });
    D.tell(x.reference + ' · ' + t(STATUS[status]), function () { return patch(x.id, 'status', { status: was }).then(function () { return D.read(true); }); });
  }
  async function send(S, form) {
    var x = current(S); if (!x) return;
    var mode = S.mode === 'note' ? 'note' : 'reply', key = 'sup:' + x.id + ':' + mode, body = form.elements.body.value.trim(); if (!body) { form.elements.body.focus(); return; }
    /* WhatsApp : la fenêtre s'ouvre au moment de l'appui, sinon le navigateur la bloque après la réponse du serveur. */
    var tab = mode === 'reply' && x.channel === 'whatsapp' ? window.open('', '_blank') : null, j;
    try { j = await patch(x.id, mode, { body: body }); } catch (e) { if (tab) tab.close(); throw e; }
    D.draft(key, ''); S.shelf = false;
    if (j.whatsapp) {
      var url = 'https://wa.me/' + encodeURIComponent(String(j.whatsapp.contact).replace(/\D/g, '')) + '?text=' + encodeURIComponent(j.whatsapp.text);
      if (tab) { try { tab.opener = null; } catch (_) {} tab.location.href = url; } else window.open(url, '_blank', 'noopener');
    } else if (tab) tab.close();
    if (mode === 'reply') await D.done(x.id, function () { return Promise.resolve(); }); else await D.read(true);
    D.tell(mode === 'note' ? t('Note gardée, le client ne la voit pas.') : j.whatsapp ? t('Réponse enregistrée. Il reste à l’envoyer dans WhatsApp.') : j.delivery && j.delivery.ok ? t('Réponse envoyée.') : t('Réponse enregistrée, mais pas envoyée : à transmettre soi-même.'));
  }

  function follow(x) {
    var task = D.rows('tasks', x.merchant).find(function (k) { return k.signal_key === 'support:' + x.id && k.status !== 'resolved'; });
    return D.button(task ? t('Ouvrir le suivi') : t('Créer un suivi'), 'follow', x.id, { cls: 'quiet', icon: 'edit_note' });
  }
  /* Ce que Santé voit déjà cloché dans cette boutique : souvent la cause de la demande. */
  function seen(x) {
    var list = D.signals ? D.signals(x.merchant) : []; if (!list.length || !open(x)) return '';
    return '<button type="button" class="dk-seen" data-op="merchant" data-value="' + esc(x.merchant) + '" data-tab="' + esc(list[0].tab) + '">' + D.icon('monitoring') + '<span>' + esc(t('Vu par Kiwi dans cette boutique')) + '<small>' + esc(list.map(function (s) { return s.name; }).join(' · ')) + '</small></span>' + D.icon('chevron_right', 'go') + '</button>';
  }
  function owner(x) {
    var names = D.world().operators.map(function (o) { return o.label; }); if (x.assignee && names.indexOf(x.assignee) < 0) names.unshift(x.assignee);
    return '<label class="dk-pick"><span>' + esc(t('Responsable')) + '</span><select data-dk-change="assign" data-key="own-' + esc(x.id + x.assignee) + '"><option value="">' + esc(t('Personne')) + '</option>' + names.map(function (n) { return '<option' + (n === x.assignee ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>';
  }

  D.page('support', {
    kind: 'split', filter: 'open',
    load: async function (S) {
      var j = await D.api('/support' + (S.filter === 'all' ? '' : '?status=' + encodeURIComponent(S.filter)) + (S.shop ? (S.filter === 'all' ? '?' : '&') + 'merchant=' + encodeURIComponent(S.shop) : ''), { cache: 'no-store' });
      var was = S.tickets && S.shown && S.tickets.find(function (x) { return x.id === S.shown; });
      S.tickets = j.tickets || [];
      var now = was && S.tickets.find(function (x) { return x.id === was.id; });
      if (now && (now.messages || []).filter(function (m) { return m.kind === 'client'; }).length > (was.messages || []).filter(function (m) { return m.kind === 'client'; }).length) D.tell(t('Nouveau message dans {r}.', { r: now.reference }));
    },
    clear: function (S) { S.tickets = null; },
    path: function (S) { return S.shop ? 'shop/' + encodeURIComponent(S.shop) : ''; },
    enter: function (S, p) {
      var m = p[0] === 'shop' ? p[1] || '' : ''; if ((S.shop || '') === m) return m ? p[2] || '' : undefined;
      S.shop = m; S.filter = m ? 'all' : 'open'; S.tickets = null; S.loaded = 0; D.read(); return m ? p[2] || '' : p[0] || '';
    },
    verdict: function (S) {
      if (S.shop) return esc(t('Les demandes de {m}', { m: D.name(S.shop) }));
      var list = D.available('support') ? D.rows('support').filter(function (r) { return r.status === 'open'; }) : S.filter === 'open' && S.tickets; if (!list) return esc(t('Lecture en cours…'));
      var n = list.length, u = list.filter(isUrgent).length;
      return esc(!n ? t('Toutes les demandes sont traitées') : D.comma([D.many(n, '{n} demande ouverte', '{n} demandes ouvertes'), u && D.many(u, 'dont {n} urgente', 'dont {n} urgentes')]));
    },
    lede: function () { return silent ? '<span class="late">' + esc(D.many(silent, '{n} urgente dont l’e-mail d’alerte n’est pas parti.', '{n} urgentes dont l’e-mail d’alerte n’est pas parti.')) + '</span>' : ''; },
    tools: function (S) { return (S.shop ? D.link(t('Toutes les boutiques'), '#support', { cls: 'quiet' }) : '') + D.link(t('Articles d’aide'), '#articles', { icon: 'menu_book' }); },
    filters: function () {
      var r = D.rows('support'), c = function (s) { return r.filter(function (x) { return x.status === s; }).length; };
      return [{ id: 'open', label: t('Ouvertes'), n: c('open') }, { id: 'waiting-client', label: t('En attente du client'), n: c('waiting-client') }, { id: 'resolved', label: t('Résolues') }, { id: 'closed', label: t('Fermées') }, { id: 'all', label: t('Toutes') }];
    },
    items: function (S) {
      var list = (S.tickets || []).map(function (x) {
        var rank = !open(x) ? 3 : isUrgent(x) ? 0 : waitingForUs(x) ? 1 : 2;
        return Object.assign({ rank: rank, tone: rank === 0 ? 'bad' : '', group: S.filter === 'resolved' || S.filter === 'closed' ? '' : [t('Urgentes'), t('À répondre'), t('Réponse donnée'), t('Terminées')][rank], groupTone: rank === 0 ? 'bad' : '' }, x);
      });
      return list.sort(function (a, b) { return a.rank - b.rank || (a.rank < 2 ? a.created_ts - b.created_ts : b.updated_ts - a.updated_ts); });
    },
    where: function (S, id) { var x = !S.shop && D.rows('support').find(function (r) { return r.id === id; }); return x && S.filter !== 'all' && !(S.tickets || []).some(function (y) { return y.id === id; }) ? x.status : ''; },
    text: function (x) { return [x.reference, D.name(x.merchant), x.merchant, x.summary, x.contact, x.assignee].join(' '); },
    row: function (x) {
      return '<span class="dk-top"><b><bdi>' + esc(D.name(x.merchant)) + '</bdi></b><time>' + esc(D.ago(x.created_ts)) + '</time></span><span class="dk-line" dir="auto">' + esc(x.summary) + '</span><span class="dk-sub">' + esc(x.assignee || t('Sans responsable')) + ' · ' + esc(t(WAYS[x.channel] || x.channel)) + (x.triage && x.triage.verdict === 'watch' ? ' ' + D.chip(t('à vérifier'), 'warn') : '') + (!x.triage && x.status === 'open' ? ' ' + D.chip(t('Non triée')) : '') + '</span>';
    },
    empty: function (S) { return S.filter === 'open' ? t('Toutes les demandes ouvertes ont été traitées.') : t('Rien dans cette vue.'); },
    detail: function (x, S) {
      return '<header class="dk-title"><div><h3 tabindex="-1">' + D.shop(x.merchant) + '</h3><p><bdi>' + esc(x.reference) + '</bdi> · ' + esc(t(CATS[x.category] || x.category)) + ' · ' + esc(D.when(x.created_ts)) + '</p></div>'
        + (open(x) ? D.button(t('Marquer résolue'), 'status', 'resolved', { icon: 'check' }) : D.button(t('Rouvrir'), 'status', 'open', { icon: 'undo' })) + '</header>'
        + (D.small() ? '<details class="dk-fold dk-set" data-key="set-' + esc(x.id) + '"><summary>' + D.icon('tune') + '<span><bdi>' + esc(x.assignee || t('Sans responsable')) + '</bdi> · ' + esc(t(STATUS[x.status])) + '</span>' + (x.triage && x.triage.verdict === 'urgent' ? '<small>' + esc(t('Vente sans doute bloquée')) + '</small>' : '') + '</summary>' : '')
        + '<div class="dk-tune">' + owner(x) + '<label class="dk-pick"><span>' + esc(t('État')) + '</span><select data-dk-change="status" data-key="st-' + esc(x.id + x.status) + '">' + Object.keys(STATUS).map(function (s) { return '<option value="' + s + '"' + (s === x.status ? ' selected' : '') + '>' + esc(t(STATUS[s])) + '</option>'; }).join('') + '</select></label>' + follow(x) + '</div>' + (D.small() ? triage(x) + diagnostics(x) + '</details>' : '') + '<div class="dk-body">' + seen(x)
        + (D.small() ? '' : triage(x) + diagnostics(x)) + thread(x) + '</div>' + composer(x, S);
    },
    opened: function (x, S, el) { var b = el.querySelector('.dk-body'); if (b) b.scrollTop = b.scrollHeight; },
    act: {
      status: function (S, v) { var x = current(S); return x && setStatus(S, x, v); },
      assign: async function (S, v) { var x = current(S); if (!x) return; await patch(x.id, 'assign', { assignee: v }); await D.read(true); D.tell(v ? t('{r} confiée à {p}.', { r: x.reference, p: v }) : t('{r} n’a plus de responsable.', { r: x.reference })); },
      retriage: async function (S, v) { await patch(v, 'retriage'); await D.read(true); D.tell(t('Tri relancé, le résultat est dans le fil.')); },
      mode: function (S, v) { S.mode = v; D.paint(); var box = document.querySelector('#op-desk .dk-compose textarea'); if (box) box.focus(); },
      shelf: async function (S) { S.shelf = !S.shelf; if (S.shelf && !library) { D.paint(); library = (await D.api('/support-articles')).articles || []; } },
      insert: function (S, v) {
        var x = current(S), a = (library || []).find(function (y) { return y.id === v; }), box = document.querySelector('#op-desk .dk-compose textarea'); if (!x || !a || !box) return;
        var tongue = tongueOf(x), text = [a['title_' + tongue] || a.title_fr, a['body_' + tongue] || a.body_fr].filter(Boolean).join('\n\n');
        box.value = (box.value.trim() ? box.value.trim() + '\n\n' : '') + text; box.dispatchEvent(new Event('input', { bubbles: true })); S.shelf = false; box.focus();
      },
      follow: function (S, v) {
        var x = current(S), task = D.rows('tasks', x.merchant).find(function (k) { return k.signal_key === 'support:' + v && k.status !== 'resolved'; });
        window.dispatchEvent(new CustomEvent('kiwi:operator-task', { detail: task || { merchant: x.merchant, title: (x.reference + ' · ' + x.summary).slice(0, 160), detail: (spoken(x)[0] || {}).body || x.summary, priority: isUrgent(x) ? 1 : 2, signal_key: 'support:' + v, source_ts: x.updated_ts } }));
      }
    },
    submit: { send: send }
  });
  document.addEventListener('input', function (e) { if (!e.target.matches || !e.target.matches('[data-dk-shelf]')) return; D.state('support').shelfQ = e.target.value; D.paint(); });

  /* Un dossier demande son support : la page, réduite à cette boutique. */
  window.addEventListener('kiwi:open-support', function (e) { var m = String(e.detail && e.detail.merchant || ''); location.hash = m ? 'support/shop/' + encodeURIComponent(m) : 'support'; });

  /* ── Le compteur, et les urgences dont l'alerte n'est pas partie. ───────── */
  var silent = 0;
  function tally() { if (!D.available('support')) return; var list = D.rows('support').filter(function (r) { return r.status === 'open'; }); D.count('support', list.length, !!silent || list.some(isUrgent)); }
  async function escalation() {
    var j = await D.api('/support?escalation=1'), e = j && j.escalation; silent = e && Number(e.unalerted) || 0;
    document.title = (silent ? '(' + silent + ') ' : '') + root; tally(); D.paint();
  }
  D.watch({ fleet: tally, read: escalation, every: 60000 });
  window.addEventListener('kiwi:support-changed', function () { escalation().catch(function () {}); });
  D.find(function () { return D.rows('support').map(function (r) { return { group: t('Support'), label: r.reference + ' · ' + r.summary, sub: D.name(r.merchant), more: r.merchant, run: function () { location.hash = 'support/' + encodeURIComponent(r.id); } }; }); });

  /* ── Articles d'aide. ───────────────────────────────────────────────────── */
  var WORDS = { draft: 'Brouillon', review: 'En révision', published: 'Publié' }, TONGUES = [['fr', 'Français'], ['en', 'English'], ['ar', 'العربية']];
  var BLANK = { id: 'new', slug: '', category: 'autre', store_types: ['all'], feature_key: '', status: 'draft', revision: 0, title_fr: '', title_en: '', title_ar: '', body_fr: '', body_en: '', body_ar: '' };
  /* Un article commencé reste écrit si on ouvre autre chose ; la clé change à chaque version enregistrée. */
  function draftKey(a, name) { return 'art:' + a.id + ':' + (a.revision || 0) + ':' + name; }
  function kept(a, name) { return D.draft(draftKey(a, name)) || a[name] || ''; }
  function field(a, label, name, value) { return '<label class="op-field">' + esc(label) + '<input name="' + name + '" data-draft="' + esc(draftKey(a, name)) + '" value="' + esc(D.draft(draftKey(a, name)) || value) + '"></label>'; }
  function forget(a) { ['slug', 'category', 'store_types', 'feature_key'].concat(TONGUES.reduce(function (o, l) { return o.concat('title_' + l[0], 'body_' + l[0]); }, [])).forEach(function (k) { D.draft(draftKey(a, k), ''); }); }
  function slug(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90); }
  function payload(S) {
    var p = {}, f = document.querySelector('#op-desk [data-dk-form="article"]'); Array.from(f.elements).forEach(function (x) { if (x.name && x.name !== 'revision') p[x.name] = x.value; });
    p.store_types = String(p.store_types || 'all').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean); p.id = S.shown === 'new' ? '' : S.shown; p.slug = p.slug || slug(p.title_fr); return p;
  }
  async function write(S, action, extra) {
    var p = Object.assign(payload(S), extra);
    if (S.shown === 'new') { var j = await D.api('/support-articles', { method: 'POST', body: JSON.stringify(p) }); forget(BLANK); S.fresh = false; await D.read(true); if (j.id) D.open(j.id); D.tell(t('Brouillon enregistré.')); return; }
    await D.api('/support-articles', { method: 'PATCH', body: JSON.stringify(Object.assign(p, { action: action })) }); library = null; S.versions = {}; forget((S.articles || []).find(function (a) { return a.id === S.shown; }) || BLANK);
    await D.read(true); D.tell(action === 'publish' ? t('Article publié dans les trois langues.') : action === 'review' ? t('Article envoyé en révision.') : action === 'rollback' ? t('Ancienne version reprise en brouillon.') : t('Brouillon enregistré.'));
  }
  D.page('articles', {
    kind: 'split', filter: 'all', local: true, nav: 'support',
    load: async function (S) { S.articles = (await D.api('/support-articles')).articles || []; library = S.articles; if (S.shown && S.shown !== 'new') await versions(S, S.shown); },
    why: function (e) { return e.code === 'three-languages-required' ? t('Il faut un titre et un texte en français, en anglais et en arabe avant de publier.') : e.code === 'slug-required' ? t('Donnez un titre à l’article.') : ''; },
    verdict: function (S) { var n = (S.articles || []).filter(function (a) { return a.status === 'published'; }).length; return esc(S.articles ? D.many(n, '{n} article d’aide publié', '{n} articles d’aide publiés') : t('Articles d’aide')); },
    lede: function (S) { var n = (S.articles || []).filter(function (a) { return a.stale; }).length; return n ? esc(D.many(n, '{n} à revoir : la fonction a changé depuis.', '{n} à revoir : la fonction a changé depuis.')) : ''; },
    tools: function () { return D.link(t('Demandes'), '#support', { cls: 'quiet', icon: 'arrow_back' }) + D.button(t('Nouvel article'), 'new', '', { icon: 'add' }); },
    filters: function (S) { var a = S.articles || [], c = function (f) { return a.filter(f).length; }; return [{ id: 'all', label: t('Tous'), n: a.length }, { id: 'published', label: t('Publiés'), n: c(function (x) { return x.status === 'published'; }) }, { id: 'work', label: t('En cours'), n: c(function (x) { return x.status !== 'published'; }) }, { id: 'stale', label: t('À revoir'), n: c(function (x) { return x.stale; }) }]; },
    items: function (S) { var list = (S.articles || []).filter(function (a) { return S.filter === 'all' || (S.filter === 'stale' ? a.stale : S.filter === 'work' ? a.status !== 'published' : a.status === 'published'); }); return S.fresh ? [BLANK].concat(list) : list; },
    text: function (a) { return [a.title_fr, a.title_en, a.title_ar, a.slug, a.category].join(' '); },
    empty: function () { return t('Aucun article dans cette vue.'); },
    row: function (a) { return '<span class="dk-top"><b><bdi>' + esc(a.id === 'new' ? t('Nouvel article') : a.title_fr || a.slug) + '</bdi></b></span><span class="dk-sub">' + esc(t(WORDS[a.status] || a.status)) + ' · ' + esc((a.store_types || []).indexOf('all') >= 0 ? t('tous les commerces') : (a.store_types || []).join(', ')) + (a.stale ? ' ' + D.chip(t('à revoir'), 'warn') : '') + '</span>'; },
    opened: function (a, S) { if (a.id !== 'new' && !(S.versions || {})[a.id]) versions(S, a.id).then(D.paint); },
    detail: function (a, S) {
      var lang = S.tongue || 'fr', old = (S.versions || {})[a.id] || [];
      return '<header class="dk-title"><div><h3 tabindex="-1"><bdi>' + esc(a.id === 'new' ? t('Nouvel article') : a.title_fr || a.slug) + '</bdi></h3><p>' + esc(t(WORDS[a.status] || a.status)) + (a.revision ? ' · ' + esc(t('révision {n}', { n: a.revision })) : '') + (a.stale ? ' · <span class="late">' + esc(t('la fonction a changé depuis')) + '</span>' : '') + '</p></div></header>'
        + '<form class="dk-form" data-dk-form="article" data-key="art-form-' + esc(a.id + '-' + a.revision + '-' + a.status) + '"><div class="dk-body"><div class="dk-modes" role="group" aria-label="' + esc(t('Langue')) + '">' + TONGUES.map(function (l) { var full = a['title_' + l[0]] && a['body_' + l[0]]; return '<button type="button" data-dk="tongue" data-value="' + l[0] + '" aria-pressed="' + (lang === l[0]) + '" lang="' + l[0] + '">' + D.icon(full ? 'check_circle' : 'radio_button_unchecked') + l[1] + '</button>'; }).join('') + '</div>'
        + TONGUES.map(function (l) { return '<div class="dk-tongue" lang="' + l[0] + '" dir="' + (l[0] === 'ar' ? 'rtl' : 'ltr') + '"' + (lang === l[0] ? '' : ' hidden') + '><label class="op-field">' + esc(t('Titre')) + '<input name="title_' + l[0] + '" data-draft="' + esc(draftKey(a, 'title_' + l[0])) + '" value="' + esc(kept(a, 'title_' + l[0])) + '"></label><label class="op-field">' + esc(t('Étapes, prérequis, dépannage, résultat attendu')) + '<textarea name="body_' + l[0] + '" data-draft="' + esc(draftKey(a, 'body_' + l[0])) + '" rows="12">' + esc(kept(a, 'body_' + l[0])) + '</textarea></label></div>'; }).join('')
        + '<details class="dk-fold" data-key="art-set"' + (a.id === 'new' ? ' open' : '') + '><summary>' + D.icon('tune') + esc(t('Adresse, catégorie, commerces concernés')) + '</summary><div class="dk-two">' + field(a, t('Adresse de l’article'), 'slug', a.slug) + field(a, t('Catégorie'), 'category', a.category || 'autre') + field(a, t('Commerces, séparés par des virgules'), 'store_types', (a.store_types || ['all']).join(', ')) + field(a, t('Fonction liée'), 'feature_key', a.feature_key || '') + '</div></details>'
        + (old.length ? '<details class="dk-fold" data-key="art-old"><summary>' + D.icon('history') + esc(t('Versions précédentes')) + '</summary><ul class="dk-plain">' + old.map(function (v) { return '<li><span>' + esc(t('révision {n}', { n: v.revision })) + ' · <bdi>' + esc(v.actor) + '</bdi> · ' + esc(D.when(v.ts)) + '</span>' + D.sure(t('Reprendre'), t('Reprendre en brouillon ?'), 'rollback', v.revision, { cls: 'quiet' }) + '</li>'; }).join('') + '</ul></details>' : '')
        + '</div><div class="dk-foot"><button class="op-btn" type="submit">' + esc(t('Enregistrer le brouillon')) + '</button>' + (a.id === 'new' ? '' : D.button(t('Envoyer en révision'), 'review', '') + D.sure(t('Publier les trois langues'), t('Publier maintenant ?'), 'publish', a.id, { cls: 'primary' })) + '</div></form>';
    },
    act: {
      'new': function (S) { S.fresh = true; S.filter = 'all'; D.paint(); D.open('new'); }, tongue: function (S, v) { S.tongue = v; },
      review: function (S) { return write(S, 'review'); }, publish: function (S) { S.asking = ''; return write(S, 'publish'); }, rollback: function (S, v) { S.asking = ''; return write(S, 'rollback', { revision: Number(v) }); }
    },
    submit: { article: function (S) { return write(S, 'save'); } }
  });
  async function versions(S, id) { S.versions = S.versions || {}; try { S.versions[id] = (await D.api('/support-articles?id=' + encodeURIComponent(id))).versions || []; } catch (_) { S.versions[id] = []; } }
})();
