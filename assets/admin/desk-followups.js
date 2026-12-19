/* assets/admin/desk-followups.js · « Suivis et notes », la mémoire de chaque commerce (19 déc. 2026).
   Remplace kiwi-admin-followups.html : une file par échéance, et en face le suivi, la dernière note
   et le journal signé de la boutique. Le serveur fait foi : un suivi changé ailleurs est refusé
   (version-conflict), le résultat déjà écrit reste, et on relit avant de confirmer à nouveau. */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc, notes = {};
  var STATUS = { open: 'À faire', in_progress: 'En cours', snoozed: 'Reporté', resolved: 'Résolu' };
  function asleep(x) { return x.status === 'snoozed' && x.snoozed_until > Date.now(); }
  function alive(x) { return x.status !== 'resolved' && !asleep(x); }
  function late(x) { return alive(x) && x.due_ts && x.due_ts < Date.now(); }
  function me() { var d = D.world().data; return d && d.actor && d.actor.id; }
  function source(S, name, m) { var full = m && S.full && S.full[m]; return full ? ((full.sources[name] || {}).rows || []).filter(function (r) { return r.merchant === m; }) : D.rows(name, m); }
  function ready(S, m) { var full = S.full && S.full[m]; return full ? !!((full.sources.tasks || {}).available && (full.sources.notes || {}).available) : D.available('tasks') && D.available('notes'); }
  function input(ts) { if (!ts) return ''; var d = new Date(Number(ts)); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
  function at(v) { return v ? new Date(v).getTime() : null; }
  function morning(days) { var d = new Date(); d.setDate(d.getDate() + days); d.setHours(9, 0, 0, 0); return d.getTime(); }

  async function full(S, m, force) {
    if (!m || !force && S.full && S.full[m] && Date.now() - S.full[m].at < 60000) return; var j = await D.api('/workspace?merchant=' + encodeURIComponent(m));
    S.full = S.full || {}; S.full[m] = { at: Date.now(), sources: j.sources || {} };
  }
  function timeline(S, m, skip) {
    var labels = STATUS;
    return source(S, 'notes', m).map(function (n) { return { id: 'n' + n.id, body: n.body, actor: n.actor, ts: n.ts, note: true }; }).concat(source(S, 'events', m).map(function (e) {
      var body = e.detail; try { var d = JSON.parse(e.detail); body = d.outcome || t('État : {s}', { s: t(labels[d.after.status] || d.after.status) }); } catch (_) {}
      return { id: 'e' + e.id, body: body, actor: e.actor, ts: e.ts, kind: e.action === 'created' ? t('Suivi créé') : t('Suivi mis à jour') };
    })).filter(function (x) { return x.id !== skip; }).sort(function (a, b) { return b.ts - a.ts; });
  }
  function journal(S, m, skip) {
    var list = timeline(S, m, skip); return list.length ? '<div class="dk-journal">' + list.map(function (x) { return '<article class="' + (x.note ? 'note' : '') + '" data-key="' + esc(x.id) + '"><p dir="auto">' + (x.note ? D.icon('sticky_note_2') : '') + esc(x.body) + '</p><small>' + (x.kind ? esc(x.kind) + ' · ' : '') + '<bdi>' + esc(x.actor) + '</bdi> · ' + esc(D.when(x.ts)) + '</small></article>'; }).join('') + '</div>' : '<p class="dk-quiet">' + esc(t('Pas encore d’échange noté pour cette boutique.')) + '</p>';
  }
  function notebox(S, m) {
    return '<form class="dk-compose note" data-dk-form="note" data-key="note-' + esc(m) + '"><input type="hidden" name="merchant" value="' + esc(m) + '"><div class="dk-write">' + D.area('note:' + m, { name: 'body', rows: 2, maxlength: 4000, dir: 'auto', 'aria-label': t('Nouvelle note'), placeholder: t('Échange, décision, engagement… Jamais de code ni de mot de passe.') }) + '<button class="op-btn" type="submit"' + (ready(S, m) ? '' : ' disabled') + '>' + D.icon('lock') + '<span>' + esc(t('Garder la note')) + '</span></button></div></form>';
  }
  function editor(x, S) {
    var key = 'fu:' + x.id + ':outcome', people = D.world().operators, changed = S.conflict === x.id;
    var pick = function (name, label, html, cls) { return '<label class="op-field ' + (cls || '') + '">' + esc(label) + html + '</label>'; };
    return '<form class="dk-task" data-dk-form="task" data-key="fu-' + esc(x.id + '-' + x.version) + '"><div class="dk-two">'
      + pick('status', t('État'), '<select name="status">' + Object.keys(STATUS).map(function (s) { return '<option value="' + s + '"' + (s === x.status ? ' selected' : '') + '>' + esc(t(STATUS[s])) + '</option>'; }).join('') + '</select>')
      + pick('assignee', t('Responsable'), '<select name="assignee"><option value="">' + esc(t('Personne')) + '</option>' + (x.assignee && !people.some(function (o) { return o.id === x.assignee; }) ? '<option value="' + esc(x.assignee) + '" selected>' + esc(x.assignee) + '</option>' : '') + people.map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === x.assignee ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select>')
      + pick('due', t('Échéance'), '<input type="datetime-local" name="due" value="' + input(x.due_ts) + '">', 'when-live') + pick('snooze', t('Reprendre le'), '<input type="datetime-local" name="snooze" value="' + input(x.snoozed_until) + '">', 'when-snoozed')
      + '<label class="op-field wide' + (D.draft(key) ? '' : ' when-done') + '">' + esc(t('Résultat, demandé pour résoudre')) + D.area(key, { name: 'outcome', rows: 2, maxlength: 2000, dir: 'auto', placeholder: x.outcome || t('Ce qui a été fait, ou décidé') }) + '</label></div>'
      + '<p class="dk-error" role="alert">' + esc(changed ? t('Ce suivi a changé ailleurs. Relisez-le avant de confirmer : votre résultat est gardé.') : S.refused === x.id ? S.reason : '') + '</p>'
      + '<div class="dk-foot"><div class="dk-quick" role="group" aria-label="' + esc(t('Choisir vite une date')) + '">' + [[1, t('Demain 9 h')], [3, t('Dans 3 jours')], [7, t('Dans une semaine')]].map(function (d) { return '<button type="button" data-dk="date" data-value="' + d[0] + '">' + esc(d[1]) + '</button>'; }).join('') + '</div>'
      + (changed ? D.button(t('Relire la version du serveur'), 'again', x.id, { icon: 'refresh' }) : '') + '<button class="op-btn primary" type="submit"' + (changed || !ready(S, x.merchant) ? ' disabled' : '') + '>' + esc(t('Enregistrer')) + '</button></div></form>';
  }
  function find(S, id) { return D.rows('tasks').find(function (x) { return x.id === id; }); }

  D.page('followups', {
    kind: 'split', filter: 'todo', local: true,
    path: function (S) { return S.who ? 'owner/' + encodeURIComponent(S.who) : ''; },
    enter: function (S, p) { var who = p[0] === 'owner' ? p[1] || '' : ''; if (who && S.who !== who) S.filter = 'todo'; S.who = who; if (p[0] === 'shop') { S.filter = 'notes'; S.q = ''; return 'shop:' + p[1]; } return who ? p[2] || '' : undefined; },
    where: function (S, id) { var x = find(S, id); return !x || S.filter === 'notes' && id.indexOf('shop:') === 0 ? '' : x.status === 'resolved' ? 'done' : asleep(x) ? 'later' : S.filter === 'done' || S.filter === 'later' || S.filter === 'notes' ? 'todo' : ''; },
    verdict: function (S) {
      if (S.who) return esc(t('Les dossiers de {p}', { p: S.who === 'none' ? t('personne') : D.person(S.who) })); if (!D.available('tasks')) return esc(D.world().data ? t('Les suivis ne répondent pas') : t('Lecture en cours…'));
      var list = D.rows('tasks').filter(alive), l = list.filter(late).length, today = D.dayNumber(Date.now()), due = list.filter(function (x) { return x.due_ts && !late(x) && D.dayNumber(x.due_ts) === today; }).length;
      return esc(l ? D.comma([D.many(l, '{n} suivi en retard', '{n} suivis en retard'), due && D.many(due, '{n} pour aujourd’hui', '{n} pour aujourd’hui')]) : due ? D.many(due, '{n} suivi à faire aujourd’hui', '{n} suivis à faire aujourd’hui') : list.length ? D.many(list.length, '{n} suivi en cours, rien en retard', '{n} suivis en cours, rien en retard') : t('Aucun suivi en cours'));
    },
    lede: function (S) { return S.who || D.available('tasks') || !D.world().data ? '' : '<span class="late">' + esc(t('Rien n’est déduit de cette panne, et rien ne peut être enregistré en attendant.')) + '</span>'; },
    tools: function (S) { return S.who ? D.link(t('Tous les suivis'), '#followups', { cls: 'quiet', icon: 'arrow_back' }) : ''; },
    filters: function (S) {
      var all = D.rows('tasks').filter(function (x) { return !S.who || (S.who === 'none' ? !x.assignee : x.assignee === S.who); }), live = all.filter(alive), mine = me();
      return [{ id: 'todo', label: t('À faire'), n: live.length }].concat(S.who ? [] : [{ id: 'mine', label: t('Les miens'), n: live.filter(function (x) { return mine && x.assignee === mine; }).length }, { id: 'free', label: t('Sans responsable'), n: live.filter(function (x) { return !x.assignee; }).length }], [{ id: 'later', label: t('Reportés'), n: all.filter(asleep).length }, { id: 'done', label: t('Résolus') }], S.who ? [] : [{ id: 'notes', label: t('Notes') }]);
    },
    items: function (S) {
      if (S.filter === 'notes') {
        var last = {}; D.rows('notes').forEach(function (n) { if (!last[n.merchant] || last[n.merchant].ts < n.ts) last[n.merchant] = n; });
        return D.world().clients.filter(function (c) { return !c.demo; }).map(function (c) { var n = last[c.merchant]; return { id: 'shop:' + c.merchant, merchant: c.merchant, note: n, ts: n ? n.ts : 0, group: n ? t('Dernières notes') : t('Sans note récente') }; }).sort(function (a, b) { return b.ts - a.ts || D.name(a.merchant).localeCompare(D.name(b.merchant)); });
      }
      var mine = me(), today = D.dayNumber(Date.now());
      return D.rows('tasks').filter(function (x) {
        if (S.who && (S.who === 'none' ? x.assignee : x.assignee !== S.who)) return false;
        return S.filter === 'done' ? x.status === 'resolved' : S.filter === 'later' ? asleep(x) : alive(x) && (S.filter === 'mine' ? mine && x.assignee === mine : S.filter === 'free' ? !x.assignee : true);
      }).map(function (x) {
        var d = x.due_ts ? D.dayNumber(x.due_ts) - today : null, rank = late(x) ? 0 : d === null ? 4 : d <= 0 ? 1 : d <= 7 ? 2 : 3, live = S.filter !== 'done' && S.filter !== 'later';
        return Object.assign({ rank: live ? rank : 0, tone: live && rank === 0 ? 'late' : '', group: live ? [t('En retard'), t('Aujourd’hui'), t('Cette semaine'), t('Plus tard'), t('Sans échéance')][rank] : '', groupTone: rank === 0 ? 'bad' : '' }, x);
      }).sort(function (a, b) { return S.filter === 'done' ? b.updated_ts - a.updated_ts : S.filter === 'later' ? a.snoozed_until - b.snoozed_until : a.rank - b.rank || (a.due_ts || 0) - (b.due_ts || 0) || a.priority - b.priority || b.updated_ts - a.updated_ts; });
    },
    text: function (x) { return [D.name(x.merchant), x.merchant, x.title, x.detail, D.person(x.assignee), x.note && x.note.body].join(' '); },
    empty: function (S) { return S.filter === 'todo' ? t('Aucun suivi en cours. Le bouton « Nouveau suivi » en crée un.') : t('Rien dans cette vue.'); },
    row: function (x, S) {
      if (S.filter === 'notes') return '<span class="dk-top"><b><bdi>' + esc(D.name(x.merchant)) + '</bdi></b><time>' + esc(x.ts ? D.ago(x.ts) : '') + '</time></span>' + (x.note ? '<span class="dk-line" dir="auto">' + esc(x.note.body) + '</span>' : '');
      return '<span class="dk-top"><b dir="auto">' + esc(x.title) + '</b><time>' + esc(S.filter === 'later' ? D.stamp(x.snoozed_until, { day: 'numeric', month: 'short' }) : x.status === 'resolved' ? D.stamp(x.updated_ts, { day: 'numeric', month: 'short' }) : x.due_ts ? D.stamp(x.due_ts, { day: 'numeric', month: 'short' }) : '') + '</time></span><span class="dk-line"><bdi>' + esc(D.name(x.merchant)) + '</bdi></span><span class="dk-sub">' + esc(x.assignee ? D.person(x.assignee) : t('Sans responsable')) + (x.status === 'in_progress' ? ' ' + D.chip(t('En cours'), 'good') : '') + (x.priority === 1 ? ' ' + D.chip(t('bloquant'), 'bad') : '') + '</span>';
    },
    opened: function (x, S) { var m = x.merchant; S.refused = ''; if (S.conflict && S.conflict !== x.id) S.conflict = ''; full(S, m).then(D.paint, function () {}); },
    detail: function (x, S) {
      var m = x.merchant;
      if (S.filter === 'notes') return '<header class="dk-title"><div><h3 tabindex="-1">' + D.shop(m) + '</h3><p>' + esc((D.client(m) || {}).city || '') + '</p></div>' + '<button type="button" class="op-btn" data-op="new" data-value="' + esc(m) + '">' + D.icon('add') + '<span>' + esc(t('Créer un suivi')) + '</span></button></header><div class="dk-body">' + journal(S, m) + '</div>' + notebox(S, m);
      var last = source(S, 'notes', m).slice().sort(function (a, b) { return b.ts - a.ts; })[0];
      return '<header class="dk-title"><div><h3 tabindex="-1" dir="auto">' + esc(x.title) + '</h3><p>' + D.shop(m, 'tasks') + (x.created_by ? ' · ' + esc(t('créé par {p}', { p: D.person(x.created_by) })) : '') + '</p></div></header><div class="dk-body">' + (x.detail ? '<p class="dk-detailtext" dir="auto">' + esc(x.detail) + '</p>' : '')
        + (last ? '<aside class="dk-last" data-key="last-note"><p dir="auto">' + D.icon('sticky_note_2') + esc(last.body) + '</p><small>' + esc(t('Dernière note')) + ' · <bdi>' + esc(last.actor) + '</bdi> · ' + esc(D.when(last.ts)) + '</small></aside>' : '') + editor(x, S) + '<section><h4>' + esc(t('Journal de la boutique')) + '</h4>' + journal(S, m, last ? 'n' + last.id : '') + '</section></div>' + notebox(S, m);
    },
    act: {
      date: function (S, v, b) { var f = b.form, name = f.elements.status.value === 'snoozed' ? 'snooze' : 'due'; f.elements[name].value = input(morning(Number(v))); },
      again: async function (S, v) { var x = find(S, v); await Promise.all([D.refresh(), full(S, x.merchant, true)]); S.conflict = ''; if (!find(S, v)) D.tell(t('Ce suivi n’existe plus.')); }
    },
    submit: {
      task: async function (S, f) {
        var x = find(S, S.shown); if (!x) return; var e = f.elements, status = e.status.value, outcome = e.outcome.value.trim() || x.outcome || '', snooze = at(e.snooze.value);
        S.refused = ''; var stop = function (reason, field) { S.refused = x.id; S.reason = reason; D.paint(); field.focus(); };
        if (status === 'resolved' && outcome.length < 3) return stop(t('Écrivez le résultat avant de résoudre.'), e.outcome); if (status === 'snoozed' && !(snooze > Date.now())) return stop(t('Choisissez une date à venir pour reprendre ce suivi.'), e.snooze);
        try { await D.done(x.id, async function () { await D.api('/tasks', { method: 'PATCH', body: JSON.stringify({ id: x.id, merchant: x.merchant, version: x.version, status: status, outcome: outcome, assignee: e.assignee.value, due_ts: at(e.due.value), snoozed_until: status === 'snoozed' ? snooze : null }) }); D.draft('fu:' + x.id + ':outcome', ''); await Promise.all([D.refresh(), full(S, x.merchant, true).catch(function () {})]); }); }
        catch (err) { if (err.code === 'version-conflict') { S.conflict = x.id; return; } if (err.code === 'outcome-required') return stop(t('Écrivez le résultat avant de résoudre.'), e.outcome); S.refused = x.id; S.reason = err.status === 403 ? t('Cette action demande votre code personnel d’opérateur.') : t('Rien n’a été enregistré. Réessayez.'); return; }
        D.tell(t('Suivi enregistré.'));
      },
      note: async function (S, f) {
        var m = f.elements.merchant.value, body = f.elements.body.value.trim(); if (!body) { f.elements.body.focus(); return; }
        /* Une réponse perdue ne fait pas deux notes : le même texte garde le même numéro jusqu'à la confirmation. */
        var k = m + '\u0001' + body, id = notes[k] || (notes[k] = crypto.randomUUID());
        await D.api('/notes', { method: 'POST', body: JSON.stringify({ id: id, merchant: m, body: body }) }); delete notes[k]; D.draft('note:' + m, '');
        await Promise.all([D.refresh(), full(S, m, true).catch(function () {})]); D.tell(t('Note gardée.'));
      }
    }
  });
  document.addEventListener('change', function (e) { if (e.target.name === 'status' && e.target.closest && e.target.closest('.dk-task')) { e.target.form.dataset.status = e.target.value; if (e.target.value === 'resolved') e.target.form.elements.outcome.focus(); } });
  D.watch({ fleet: function () { if (!D.available('tasks')) return; var n = D.rows('tasks').filter(late).length; D.count('followups', n, n > 0); } });
  D.find(function () { return D.rows('tasks').filter(function (x) { return x.status !== 'resolved'; }).map(function (x) { return { group: t('Suivis'), label: x.title, sub: D.name(x.merchant), more: x.merchant + ' ' + D.person(x.assignee), run: function () { location.hash = 'followups/' + encodeURIComponent(x.id); } }; }); });
})();
