/* assets/admin/desk-team.js · « Équipe » et « Accompagnement » (19 déc. 2026).
   Équipe : qui s'occupe de quoi (suivis, demandes, dernières interventions) ; les codes d'accès
   restent dans le détail de chaque personne. Accompagnement : les six gestes d'une mise en route,
   une ligne par boutique ; toucher une colonne réunit les boutiques à qui il manque ce geste.
   Une case ouvre le suivi de l'étape (data-op="step", admin-workspace.js) : même donnée, même trace. */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc, DAY = 864e5;
  function alive(x) { return x.status !== 'resolved' && !(x.status === 'snoozed' && x.snoozed_until > Date.now()); }

  /* ── Équipe ─────────────────────────────────────────────────────────────── */
  function work(o) {
    var tasks = D.rows('tasks').filter(function (x) { return alive(x) && (o.id === 'none' ? !x.assignee : x.assignee === o.id); }).sort(function (a, b) { return (a.due_ts || Infinity) - (b.due_ts || Infinity); });
    var tickets = D.rows('support').filter(function (x) { return x.status === 'open' && (o.id === 'none' ? !x.assignee : x.assignee === o.label); });
    var acts = D.rows('events').concat(D.rows('notes').map(function (n) { return { id: n.id, actor: n.actor, ts: n.ts, detail: n.body, action: 'note', merchant: n.merchant }; })).filter(function (e) { return e.actor === o.label; }).sort(function (a, b) { return b.ts - a.ts; });
    return { tasks: tasks, late: tasks.filter(function (x) { return x.due_ts && x.due_ts < Date.now(); }).length, tickets: tickets, acts: acts };
  }
  function said(e) { if (e.action === 'created') return t('Suivi créé : {x}', { x: e.detail }); if (e.action === 'note') return t('Note : {x}', { x: e.detail }); try { var d = JSON.parse(e.detail); return d.outcome ? t('Suivi conclu : {x}', { x: d.outcome }) : t('Suivi mis à jour'); } catch (_) { return t('Suivi mis à jour'); } }
  /* La relève : ce que la personne suivante doit savoir, en texte simple. Les demandes closes et les suivis à l'heure n'y sont pas. */
  function handover() {
    var now = Date.now(), who = function (v) { return v || t('sans responsable'); }, open = D.rows('support').filter(function (x) { return x.status === 'open'; }), tasks = D.rows('tasks').filter(alive);
    var ticket = function (x) { return D.name(x.merchant) + ' : ' + x.summary + ' (' + D.comma([x.reference, who(x.assignee), D.ago(x.created_ts)]) + ')'; }, task = function (x) { return D.name(x.merchant) + ' : ' + x.title + ' (' + D.comma([who(D.person(x.assignee)), x.due_ts && D.when(x.due_ts)]) + ')'; };
    var urgent = open.filter(function (x) { return x.priority === 'urgent'; }), late = tasks.filter(function (x) { return x.due_ts && x.due_ts < now; }).sort(function (a, b) { return a.due_ts - b.due_ts; });
    var blocks = [[t('Demandes urgentes'), urgent.map(ticket)], [t('Suivis en retard'), late.map(task)],
      [t('À attribuer'), open.filter(function (x) { return !x.assignee && urgent.indexOf(x) < 0; }).map(ticket).concat(tasks.filter(function (x) { return !x.assignee && late.indexOf(x) < 0; }).map(task))],
      [t('Sur le réseau'), (D.troubles ? D.troubles() : []).map(function (x) { return x.name + ' : ' + x.value + (x.shops.length ? ' (' + D.comma(x.shops.slice(0, 5).map(function (s) { return D.name(s.m); })) + ')' : ''); })]].filter(function (b) { return b[1].length; });
    return t('Relève Kiwi, {d}', { d: D.stamp(now, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) }) + '\n\n' + (blocks.length ? blocks.map(function (b) { return b[0] + ' (' + b[1].length + ')\n' + b[1].map(function (l) { return '- ' + l; }).join('\n'); }).join('\n\n') : t('Rien d’urgent, rien en retard, tout a un responsable.'));
  }
  D.page('operators', {
    kind: 'split', filter: 'all', local: true,
    verdict: function () {
      if (!D.world().data) return esc(t('Lecture en cours…')); var free = work({ id: 'none' }), l = D.rows('tasks').filter(function (x) { return alive(x) && x.due_ts && x.due_ts < Date.now(); }).length;
      return esc(D.comma([l && D.many(l, '{n} suivi en retard', '{n} suivis en retard'), free.tasks.length && D.many(free.tasks.length, '{n} suivi à attribuer', '{n} suivis à attribuer'), free.tickets.length && D.many(free.tickets.length, '{n} demande à attribuer', '{n} demandes à attribuer')]) || t('Tout a un responsable, rien n’est en retard'));
    },
    tools: function (S) { return S.adding ? '' : D.button(t('Préparer la relève'), 'relay', '', { icon: 'swap_horiz' }) + D.button(t('Ajouter une personne'), 'adding', '', { icon: 'person_add' }); },
    items: function (S) { var list = D.world().operators.slice(), free = { id: 'none', label: t('Sans responsable') }, w = work(free); if (w.tasks.length || w.tickets.length) list.unshift(free); else list.push(free); if (S.relay) list.unshift({ id: 'relay', label: t('La relève') }); return S.adding ? [{ id: 'new', label: t('Nouvelle personne') }].concat(list) : list; },
    empty: function () { return t('Aucun opérateur.'); },
    row: function (o) {
      if (o.id === 'new') return '<span class="dk-top"><b>' + esc(o.label) + '</b></span><span class="dk-line">' + esc(t('À compléter')) + '</span>';
      if (o.id === 'relay') return '<span class="dk-top"><b>' + esc(o.label) + '</b></span><span class="dk-line">' + esc(t('Le point à transmettre')) + '</span>';
      var w = work(o); return '<span class="dk-top"><b><bdi>' + esc(o.label) + '</bdi></b><time>' + esc(w.acts[0] ? D.ago(w.acts[0].ts) : '') + '</time></span><span class="dk-line">' + esc(D.many(w.tasks.length, '{n} suivi', '{n} suivis') + ' · ' + D.many(w.tickets.length, '{n} demande', '{n} demandes')) + '</span>' + (w.late ? '<span class="dk-sub">' + D.chip(t('{n} en retard', { n: w.late }), 'bad') + '</span>' : '');
    },
    detail: function (o, S) {
      if (o.id === 'new') return '<header class="dk-title"><div><h3 tabindex="-1">' + esc(t('Ajouter une personne')) + '</h3><p>' + esc(t('Ce code ouvre les données de tous les commerçants. Donnez-le en main propre.')) + '</p></div></header><form class="dk-form" data-dk-form="add" data-key="op-new" autocomplete="off"><div class="dk-body"><div class="dk-two"><label class="op-field">' + esc(t('Nom')) + '<input name="label" required maxlength="40"></label><label class="op-field">' + esc(t('Code personnel, 10 caractères au moins')) + '<input name="code" type="password" required minlength="10" autocomplete="new-password" dir="ltr"></label></div><p class="dk-error" role="alert">' + esc(S.reason || '') + '</p></div><div class="dk-foot">' + D.button(t('Annuler'), 'cancel', '', { cls: 'quiet' }) + '<button class="op-btn primary" type="submit">' + esc(t('Créer l’accès')) + '</button></div></form>';
      if (o.id === 'relay') return '<header class="dk-title"><div><h3 tabindex="-1">' + esc(t('La relève')) + '</h3><p>' + esc(t('Le point du moment, à coller où vous voulez. Rien n’est envoyé d’ici.')) + '</p></div></header><div class="dk-body"><pre class="dk-relay" dir="auto" tabindex="0">' + esc(S.relay) + '</pre></div><div class="dk-foot">' + D.button(t('Fermer'), 'unrelay', '', { cls: 'quiet' }) + D.button(t('Copier le texte'), 'copy', '', { cls: 'primary', icon: 'content_copy' }) + '</div>';
      var w = work(o), none = o.id === 'none';
      return '<header class="dk-title"><div><h3 tabindex="-1"><bdi>' + esc(o.label) + '</bdi></h3><p>' + esc(none ? t('Ce que personne n’a encore pris.') : t('Accès créé le {d}', { d: D.stamp(o.created_ts, { day: 'numeric', month: 'long', year: 'numeric' }) })) + '</p></div>' + (w.tasks.length ? D.link(none ? t('Répartir les suivis') : t('Reprendre ses dossiers'), '#followups/owner/' + encodeURIComponent(o.id), { icon: 'edit_note', cls: 'primary' }) : '') + '</header><div class="dk-body">'
        + '<section><h4>' + esc(t('Suivis')) + '</h4>' + (w.tasks.length ? '<ul class="dk-plain">' + w.tasks.slice(0, 6).map(function (x) { var l = x.due_ts && x.due_ts < Date.now(); return '<li data-key="t-' + esc(x.id) + '"><a href="#followups/' + encodeURIComponent(x.id) + '"><b dir="auto">' + esc(x.title) + '</b><small><bdi>' + esc(D.name(x.merchant)) + '</bdi>' + (x.due_ts ? ' · <span' + (l ? ' class="late"' : '') + '>' + esc(D.when(x.due_ts)) + '</span>' : '') + '</small></a></li>'; }).join('') + '</ul>' + (w.tasks.length > 6 ? '<p class="dk-quiet">' + esc(t('et {n} autres', { n: w.tasks.length - 6 })) + '</p>' : '') : '<p class="dk-quiet">' + esc(t('Aucun suivi en cours.')) + '</p>') + '</section>'
        + '<section><h4>' + esc(t('Demandes au support')) + '</h4>' + (w.tickets.length ? '<ul class="dk-plain">' + w.tickets.slice(0, 6).map(function (x) { return '<li data-key="s-' + esc(x.id) + '"><a href="#support/' + encodeURIComponent(x.id) + '"><b dir="auto">' + esc(x.summary) + '</b><small><bdi>' + esc(D.name(x.merchant)) + '</bdi> · ' + esc(x.reference) + '</small></a></li>'; }).join('') + '</ul>' : '<p class="dk-quiet">' + esc(t('Aucune demande ouverte.')) + '</p>') + '</section>'
        + (none ? '' : '<section><h4>' + esc(t('Dernières interventions')) + '</h4>' + (w.acts.length ? '<div class="dk-journal">' + w.acts.slice(0, 8).map(function (e) { return '<article data-key="a-' + esc(e.id) + '"><p dir="auto">' + esc(said(e)) + '</p><small>' + D.shop(e.merchant) + ' · ' + esc(D.when(e.ts)) + '</small></article>'; }).join('') + '</div>' : '<p class="dk-quiet">' + esc(t('Aucune intervention récente.')) + '</p>') + '</section>'
          + '<details class="dk-fold" data-key="access"><summary>' + D.icon('key') + esc(t('Accès à la console')) + '</summary><p>' + esc(t('Son code n’est jamais affiché. Pour le changer, retirez l’accès puis recréez-le.')) + '</p>' + D.sure(t('Retirer l’accès de {p}', { p: o.label }), t('{p} ne pourra plus entrer. Retirer ?', { p: o.label }), 'remove', o.id, { cls: 'quiet' }) + '</details>') + '</div>';
    },
    why: function (e) { return e.status === 409 ? t('C’est le dernier accès : gardez-en au moins un.') : ''; },
    act: {
      adding: function (S) { S.adding = true; S.reason = ''; D.paint(); D.open('new'); }, cancel: function (S) { S.adding = false; S.sel = ''; },
      relay: function (S) { S.relay = handover(); D.paint(); D.open('relay'); }, unrelay: function (S) { S.relay = ''; S.sel = ''; },
      copy: async function (S) { try { await navigator.clipboard.writeText(S.relay); D.tell(t('Relève copiée.')); } catch (_) { var p = document.querySelector('.dk-relay'); getSelection().selectAllChildren(p); p.focus(); D.tell(t('La copie est refusée par le navigateur : le texte est sélectionné.')); } },
      remove: async function (S, v) { S.asking = ''; await D.api('/operators', { method: 'DELETE', body: JSON.stringify({ id: v }) }); S.sel = ''; await D.refresh(); D.tell(t('Accès retiré.')); }
    },
    submit: {
      add: async function (S, f) {
        var label = f.elements.label.value.trim(), code = f.elements.code.value.trim(); if (code.length < 10) { S.reason = t('Le code doit faire au moins 10 caractères.'); return; }
        try { await D.api('/operators', { method: 'POST', body: JSON.stringify({ label: label, code: code }) }); } catch (e) { S.reason = e.status === 403 ? t('Cette action demande votre code personnel d’opérateur.') : e.code === 'code-too-long' ? t('Ce code est trop long.') : t('Rien n’a été enregistré. Réessayez.'); return; }
        S.reason = ''; S.adding = false; S.sel = ''; await D.refresh(); D.tell(t('{p} peut entrer avec son code.', { p: label }));
      }
    }
  });

  /* ── Accompagnement ─────────────────────────────────────────────────────── */
  var COLUMNS = [['contact', 'Contact'], ['catalog', 'Catalogue'], ['access', 'Accès'], ['hardware', 'Matériel'], ['workflow', 'Parcours'], ['handover', 'Formation']];
  function path(c) {
    var steps = D.world().steps(c.type), tasks = D.rows('tasks', c.merchant);
    var cells = COLUMNS.map(function (k) { var key = 'onboarding:' + k[0], x = tasks.find(function (y) { return y.signal_key === key; }); return { key: key, step: steps.find(function (s) { return s.key === key; }) || {}, task: x, state: !x ? 'todo' : x.status === 'resolved' ? 'done' : 'doing' }; });
    var done = cells.filter(function (x) { return x.state === 'done'; }).length, begun = cells.some(function (x) { return x.task; });
    return { c: c, cells: cells, done: done, next: cells.find(function (x) { return x.state !== 'done'; }), kind: done === 6 ? 'done' : begun || c.created_ts && Date.now() - c.created_ts < 30 * DAY || !c.last_ts ? 'now' : 'old' };
  }
  function all() { return D.world().clients.filter(function (c) { return !c.demo && c.store_status !== 'suspended'; }).map(path); }
  var MARK = { done: 'check_circle', doing: 'pending_actions', todo: 'radio_button_unchecked' }, WORD = { done: 'confirmé', doing: 'en cours', todo: 'à faire' };
  D.page('onboarding', {
    kind: 'flow', filter: 'now', local: true,
    verdict: function () { var n = all().filter(function (x) { return x.kind === 'now'; }).length; return esc(n ? D.many(n, '{n} établissement à accompagner', '{n} établissements à accompagner') : t('Aucune mise en route en cours')); },
    lede: function (S) {
      var col = COLUMNS.find(function (k) { return k[0] === S.col; }); if (!col) return esc(D.small() ? t('Six gestes par boutique. Touchez-en un pour l’ouvrir.') : t('Six gestes par boutique. Touchez une colonne pour préparer le même geste partout.'));
      return esc(t('Celles à qui il manque : {x}.', { x: t(col[1]).toLowerCase() }));
    },
    tools: function (S) { return S.col ? D.button(t('Revoir les six gestes'), 'col', '', { cls: 'quiet', icon: 'close' }) : ''; },
    filters: function () { var l = all(), c = function (k) { return l.filter(function (x) { return x.kind === k; }).length; }; return [{ id: 'now', label: t('En cours'), n: c('now') }, { id: 'old', label: t('Vendent déjà'), n: c('old') }, { id: 'done', label: t('Terminés'), n: c('done') }]; },
    text: function () { return ''; },
    flow: function (S) {
      var q = String(S.q || '').toLowerCase(), list = all().filter(function (x) { return x.kind === S.filter && (!q || (D.name(x.c.merchant) + ' ' + x.c.city).toLowerCase().indexOf(q) >= 0) && (!S.col || x.cells[COLUMNS.findIndex(function (k) { return k[0] === S.col; })].state !== 'done'); });
      list.sort(function (a, b) { return b.done - a.done || (b.c.created_ts || 0) - (a.c.created_ts || 0); });
      if (!list.length) return '<div class="dk-empty"><p>' + esc(S.col ? t('Ce geste est fait partout.') : S.filter === 'done' ? t('Aucune mise en route terminée pour l’instant.') : t('Rien dans cette vue.')) + '</p></div>';
      return '<div class="op-table-wrap" tabindex="0" role="region" aria-label="' + esc(t('Les six gestes de chaque boutique')) + '"><table class="dk-matrix' + (S.col ? ' c-' + esc(S.col) : '') + '"><thead><tr><th>' + esc(t('Établissement')) + '</th>' + COLUMNS.map(function (k) { return '<th class="' + k[0] + '"><button type="button" data-dk="col" data-value="' + k[0] + '" aria-pressed="' + (S.col === k[0]) + '">' + esc(t(k[1])) + '</button></th>'; }).join('') + '<th>' + esc(t('Prochaine étape')) + '</th></tr></thead><tbody>'
        + list.map(function (x) {
          return '<tr data-key="on-' + esc(x.c.merchant) + '"><th scope="row">' + D.shop(x.c.merchant, 'onboarding') + '<small>' + (x.c.city ? '<bdi>' + esc(x.c.city) + '</bdi> · ' : '') + esc(t('{n} sur 6', { n: x.done })) + '</small></th>' + x.cells.map(function (k, i) { return '<td class="' + COLUMNS[i][0] + ' ' + k.state + '"><button type="button" data-op="step" data-value="' + esc(x.c.merchant) + '" data-step="' + esc(k.key) + '" title="' + esc(k.step.title || '') + '" aria-label="' + esc(D.name(x.c.merchant) + ', ' + t(COLUMNS[i][1]) + ' : ' + t(WORD[k.state])) + '">' + D.icon(MARK[k.state]) + '<small>' + esc(t(COLUMNS[i][1])) + '</small></button></td>'; }).join('')
            + '<td class="next">' + (x.next ? '<button type="button" class="dk-next" data-op="step" data-value="' + esc(x.c.merchant) + '" data-step="' + esc(x.next.key) + '"><b>' + esc(x.next.step.title || '') + '</b><small>' + esc(x.next.step.detail || '') + '</small></button>' : esc(t('Tout est confirmé'))) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    },
    act: { col: function (S, v) { S.col = S.col === v ? '' : v; } }
  });
})();
