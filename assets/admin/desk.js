/* assets/admin/desk.js · la coque commune des pages de travail de la console (19 déc. 2026).
   Support, Démos, Annuaire, Glovo, Suivis, Accompagnement, Équipe, Santé : avant, quatre fenêtres
   posées par-dessus la console et deux pages à part, chacune avec ses boutons. Maintenant une seule
   forme : une phrase qui dit où on en est, une rangée de filtres, la liste, et en face le sujet.
   Une page se déclare avec KiwiDesk.page(route, {…}) et ne dessine que ce qui lui est propre.
     kind     'split' (liste et sujet) ou 'flow' (une colonne)
     load     async (S) : lit ses données ; absent = la page vit des données de l'espace de travail
     verdict, lede, tools, empty : des chaînes
     filters  (S) → [{id, label, n}] ; items (S) → [{id, group, …}] déjà triés
     row, detail, flow : du HTML échappé ; text (item) : ce que la recherche lit
     act      {nom: function (S, valeur, bouton)} ; submit {nom: function (S, formulaire)}
   La coque garde la sélection dans l'adresse (#support/<id>), les brouillons pendant la session,
   la place dans la liste au téléphone, et passe au sujet suivant quand un sujet est traité.
   L'espace de travail (admin-workspace.js) envoie « kiwi:operator-route » à chaque rendu. */
(function () {
  'use strict';
  var host = document.getElementById('op-desk');
  if (!host) return;
  var morph = window.KiwiConsoleBoard.morph, api = window.KiwiAdminApi, lang = (window.KiwiAdminI18n || {}).lang || 'fr';
  var copy = window.KiwiDeskCopy || {}, pages = {}, states = {}, current = null, W = { route: '', parts: [], clients: [], operators: [], data: null };
  var phone = window.matchMedia ? window.matchMedia('(max-width:720px)') : { matches: false };

  /* ── Les mots ─────────────────────────────────────────────────────────── */
  var missed = {};
  function t(fr, vars) {
    var row = copy[fr], s = lang === 'fr' ? fr : row ? row[lang === 'ar' ? 1 : 0] : (missed[fr] = fr);
    return vars ? s.replace(/\{(\w+)\}/g, function (all, k) { return vars[k] == null ? '' : String(vars[k]); }) : s;
  }
  /* « a, b » : la virgule arabe n'est pas la nôtre. */
  function comma(list) { return list.filter(Boolean).join(lang === 'ar' ? '، ' : ', '); }
  function many(n, one, more, vars) { return t(n > 1 || (n === 0 && lang !== 'fr') ? more : one, Object.assign({ n: n }, vars)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function locale() { return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[lang]; }
  /* L'heure du Maroc, quel que soit l'ordinateur. */
  function zone(ts) { var law = globalThis.KiwiZoneLaw; return law && law.effectiveZone && law.effectiveZone('Africa/Casablanca', Number(ts)) || 'Africa/Casablanca'; }
  function stamp(ts, opts) { return ts ? new Date(Number(ts)).toLocaleString(locale(), Object.assign({ timeZone: zone(ts) }, opts)) : ''; }
  function when(ts) { return stamp(ts, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function hour(ts) { return stamp(ts, { hour: '2-digit', minute: '2-digit' }); }
  function ago(ts) {
    if (!ts) return t('jamais');
    var m = Math.max(0, Math.round((Date.now() - ts) / 60000));
    return m < 1 ? t('à l’instant') : m < 60 ? m + ' ' + t('min') : m < 1440 ? Math.floor(m / 60) + ' ' + t('h') : Math.floor(m / 1440) + ' ' + t('j');
  }
  /* Le jour civil du Maroc, en nombre de jours : pour dire « hier », « demain », « en retard ». */
  function dayNumber(ts) {
    var p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: zone(ts), year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(Number(ts))).forEach(function (x) { p[x.type] = x.value; });
    return Math.round(Date.UTC(+p.year, +p.month - 1, +p.day) / 864e5);
  }

  /* ── De petites pièces de page ────────────────────────────────────────── */
  function attrs(o) { return Object.keys(o || {}).filter(function (k) { return o[k] != null && o[k] !== false; }).map(function (k) { return ' ' + k + (o[k] === true ? '' : '="' + esc(o[k]) + '"'); }).join(''); }
  function icon(name, cls) { return '<i class="dk-ic ' + (cls || '') + '" style="--ic:url(/assets/icons/material/' + name + '.svg)" aria-hidden="true"></i>'; }
  function button(label, act, value, opts) {
    opts = opts || {};
    return '<button type="button" class="op-btn ' + (opts.cls || '') + '" data-dk="' + esc(act) + '" data-value="' + esc(value == null ? '' : value) + '"' + attrs(opts.attrs) + '>' + (opts.icon ? icon(opts.icon) : '') + '<span>' + esc(label) + '</span></button>';
  }
  /* Un geste qu'on ne défait pas se confirme au même endroit : le bouton change de mot, deux fois le même appui. */
  function sure(label, ask, act, value, opts) {
    var key = act + ':' + value, on = state() && state().asking === key;
    opts = Object.assign({}, opts, { cls: (opts && opts.cls || '') + (on ? ' danger' : '') });
    return button(on ? ask : label, on ? act : 'ask', on ? value : key, opts);
  }
  function link(label, href, opts) { opts = opts || {}; return '<a class="op-btn ' + (opts.cls || '') + '" href="' + esc(href) + '"' + attrs(opts.attrs) + '>' + (opts.icon ? icon(opts.icon) : '') + '<span>' + esc(label) + '</span></a>'; }
  function chip(label, kind) { return '<span class="dk-chip ' + (kind || '') + '">' + esc(label) + '</span>'; }
  function client(m) { return W.clients.find(function (c) { return c.merchant === m; }); }
  function name(m) { var c = client(m); return c && (c.business || c.owner_business) || m || ''; }
  function shop(m, tab) { return client(m) ? '<button type="button" class="dk-shop" data-op="merchant" data-value="' + esc(m) + '" data-tab="' + (tab || 'summary') + '"><bdi>' + esc(name(m)) + '</bdi>' + icon('chevron_right', 'go') + '</button>' : '<bdi>' + esc(name(m)) + '</bdi>'; }
  function rows(source, m) { var s = W.data && W.data.sources && W.data.sources[source]; return (s && s.available ? s.rows : []).filter(function (r) { return !m || r.merchant === m; }); }
  function available(source) { var s = W.data && W.data.sources && W.data.sources[source]; return !!(s && s.available); }
  function person(id) { var o = W.operators.find(function (x) { return x.id === id; }); return o ? o.label : id || ''; }
  function fact(label, html) { return '<div><dt>' + esc(label) + '</dt><dd>' + html + '</dd></div>'; }

  /* ── Brouillons : un texte commencé reste là si on change de sujet, de page, ou si on recharge. ── */
  var DRAFTS = 'kiwiDeskDrafts', drafts = {}, turn = {};
  try { drafts = JSON.parse(sessionStorage.getItem(DRAFTS) || '{}') || {}; } catch (_) {}
  function keep() { try { sessionStorage.setItem(DRAFTS, JSON.stringify(drafts)); } catch (_) {} }
  function draft(key, value) {
    if (value === undefined) return drafts[key] || '';
    if (value) drafts[key] = value; else { delete drafts[key]; turn[key] = (turn[key] || 0) + 1; }
    keep();
  }
  function area(key, opts) {
    opts = opts || {};
    return '<textarea class="dk-area" data-key="' + esc(key + '#' + (turn[key] || 0)) + '" data-draft="' + esc(key) + '"' + attrs(opts) + '>' + esc(draft(key)) + '</textarea>';
  }

  /* ── Le mot de la fin, avec un retour en arrière quand il existe. ───────── */
  var toastTimer = 0;
  function tell(text, undo) {
    var old = document.querySelector('.op-toast'); if (old) old.remove();
    var n = document.createElement('div'); n.className = 'op-toast dk-toast show'; n.setAttribute('role', 'status');
    var s = document.createElement('span'); s.textContent = text; n.appendChild(s);
    if (undo) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t('Annuler'); b.onclick = function () { n.remove(); run(undo); }; n.appendChild(b); }
    document.body.appendChild(n); clearTimeout(toastTimer); toastTimer = setTimeout(function () { n.remove(); }, undo ? 8000 : 5000);
  }
  function why(e) {
    var code = e && (e.code || e.message);
    if (e && e.status === 403) return t('Cette action demande votre code personnel d’opérateur.');
    if (code === 'offline') return t('Pas de connexion. Rien n’a été confirmé, réessayez.');
    if (code === 'timeout') return t('Le serveur n’a pas répondu à temps. Relisez avant de réessayer.');
    return t('Action refusée · {e}', { e: code || '?' });
  }
  /* Un bouton pressé se tait jusqu'à la réponse : jamais deux envois. */
  var busy = new Set();
  async function run(fn, el) {
    var name = el && (el.dataset.dk || el.dataset.dkChange || 'submit') + ':' + (el.dataset.value || '');
    if (el) { if (busy.has(name)) return; busy.add(name); el.setAttribute('aria-busy', 'true'); el.disabled = true; }
    try { return await fn(); }
    catch (e) { tell(current && current.page.why && current.page.why(e) || why(e)); }
    finally { busy.delete(name); if (el && el.isConnected) { el.removeAttribute('aria-busy'); el.disabled = false; } paint(); }
  }

  /* ── Les compteurs de la navigation. ────────────────────────────────────── */
  var counts = {};
  function count(route, n, urgent) {
    counts[route] = { n: n || 0, urgent: !!urgent };
    var a = document.querySelector('.op-navigation a[data-op-route="' + route + '"]'); if (!a) return;
    var b = a.querySelector('.op-n'); if (!b) { b = document.createElement('b'); b.className = 'op-n'; a.appendChild(b); }
    b.textContent = n ? (n > 99 ? '99+' : String(n)) : ''; b.hidden = !n; b.classList.toggle('urgent', !!urgent && !!n);
    var more = document.getElementById('op-more');
    if (more) more.classList.toggle('waiting', Array.from(document.querySelectorAll('#op-more-links .op-n')).some(function (x) { return !x.hidden; }));
  }

  /* ── L'état d'une page. ─────────────────────────────────────────────────── */
  function state(route) { route = route || (current && current.route); return route ? states[route] : null; }
  function wanted(S) { var p = W.parts; return p[0] === current.route && p[1] ? p[1] : ''; }
  function visible(S) {
    var page = current.page, list = page.items(S) || [], q = plain(S.q).split(/\s+/).filter(Boolean);
    return q.length ? list.filter(function (x) { var text = plain(page.text ? page.text(x) : ''); return q.every(function (w) { return text.indexOf(w) >= 0; }); }) : list;
  }
  function plain(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function selected(S, list) {
    var found = list.find(function (x) { return String(x.id) === S.sel; });
    return found || (phone.matches ? null : list[0]) || null;
  }
  /* path (S) : ce que la page garde dans l'adresse avant le sujet (la boutique, l'opérateur). */
  function address(id) { var path = current.page.path ? current.page.path(state()) : ''; return '#' + current.route + (path ? '/' + path : '') + (id ? '/' + encodeURIComponent(id) : ''); }
  function open(id) {
    var S = state(); S.asking = '';
    if (phone.matches) { if (!S.sel) S.y = window.scrollY; S.sel = String(id); location.hash = address(id).slice(1); window.scrollTo(0, 0); }
    else { S.sel = String(id); history.replaceState(null, '', location.pathname + location.search + address(id)); }
    paint();
  }
  function back() {
    var S = state(), y = S.y || 0; S.sel = ''; S.asking = '';
    history.replaceState(null, '', location.pathname + location.search + address('')); W.parts = [current.route];
    paint(); window.scrollTo(0, y);
  }
  /* Après une décision : le voisin de dessous, sinon celui de dessus. */
  function neighbour(S, id) { var list = visible(S), i = list.findIndex(function (x) { return String(x.id) === String(id); }), n = list[i + 1] || list[i - 1]; return n ? String(n.id) : ''; }
  async function done(id, after) {
    var S = state(), route = current.route, next = neighbour(S, id);
    S.moving = true;
    try { await after(); if (!current || current.route !== route) return; await read(true); } finally { S.moving = false; }
    if (!visible(S).some(function (x) { return String(x.id) === String(id); })) { S.sel = ''; if (next && !phone.matches) open(next); else if (phone.matches) back(); }
    var title = host.querySelector('.dk-title h3'); if (title && !phone.matches) title.focus({ preventScroll: true });
  }

  /* ── Lecture. ───────────────────────────────────────────────────────────── */
  async function read(quiet) {
    var at = current, S = state(); if (!at || !at.page.load) { paint(); return; }
    var g = S.reading = (S.reading || 0) + 1; if (!quiet) { S.loading = true; paint(); }
    try { await at.page.load(S); if (g !== S.reading) return; S.error = null; S.loaded = Date.now(); }
    catch (e) { if (g !== S.reading) return; S.error = e; }
    finally { if (g === S.reading) S.loading = false; }
    if (current === at) paint();
  }

  /* ── Dessin. ────────────────────────────────────────────────────────────── */
  var parts = {};
  function build(page) {
    host.innerHTML = '<header class="dk-head"></header><div class="dk-bar"><div class="dk-filters" role="group" data-kpg-lens></div><label class="dk-find">' + icon('search') + '<input type="search" autocomplete="off" spellcheck="false"></label></div>'
      + '<p class="dk-note" role="alert" hidden></p>'
      + (page.kind === 'flow' ? '<div class="dk-flow"></div>' : '<div class="dk-split"><div class="dk-list" role="region" tabindex="-1"></div><article class="dk-detail"></article></div>');
    ['head', 'bar', 'filters', 'find', 'note', 'flow', 'split', 'list', 'detail'].forEach(function (k) { parts[k] = host.querySelector('.dk-' + k); });
    var input = parts.find.querySelector('input'), S = state();
    input.value = S.q; input.placeholder = t('Filtrer'); input.setAttribute('aria-label', t('Filtrer la liste'));
    input.oninput = function () { state().q = input.value; paint(); };
    parts.filters.onscroll = edge; parts.filters.setAttribute('aria-label', t('Affichage')); parts.find.hidden = !page.text;
    if (parts.list) parts.list.setAttribute('aria-label', t('Liste'));
    parts.ids = null; parts.shown = null;
  }
  function filters(S) {
    var list = current.page.filters ? current.page.filters(S) : [], ids = list.map(function (f) { return f.id; }).join('|');
    parts.filters.hidden = !list.length; parts.bar.hidden = !list.length && !current.page.text;
    if (parts.ids !== ids) {
      parts.ids = ids;
      parts.filters.innerHTML = list.map(function (f) { return '<button type="button" data-kpg-item data-dk="filter" data-value="' + esc(f.id) + '"><span></span><b></b></button>'; }).join('');
    }
    var before = parts.filters.textContent;
    Array.from(parts.filters.querySelectorAll('[data-kpg-item]')).forEach(function (b, i) {
      var f = list[i], on = f.id === S.filter;
      if (b.firstChild.textContent !== f.label) b.firstChild.textContent = f.label;
      var n = f.n == null || !f.n ? '' : String(f.n); if (b.lastChild.textContent !== n) b.lastChild.textContent = n;
      if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); if (on && b.scrollIntoView && phone.matches) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      b.setAttribute('aria-pressed', String(on));
    });
    /* Un compteur arrivé après coup change la largeur : la lentille se remesure. */
    if (before !== parts.filters.textContent && window.KiwiLens) window.KiwiLens.refresh();
    edge();
  }
  /* Des filtres hors de l'écran se devinent : la rangée s'efface du côté où il en reste. */
  function edge() { var f = parts.filters; f.classList.toggle('more', f.scrollWidth - f.clientWidth - Math.abs(f.scrollLeft) > 12); }
  function listHtml(S, list, sel) {
    if (!list.length) return '<div class="dk-empty">' + (S.q ? '<p>' + esc(t('Rien ne correspond à « {q} ».', { q: S.q })) + '</p>' + button(t('Effacer le filtre'), 'clear-find', '', { cls: 'quiet' }) : !S.loaded && current.page.load ? '<p>' + esc(S.error ? t('Lecture impossible pour le moment.') : t('Lecture en cours…')) + '</p>' : '<p>' + esc(current.page.empty ? current.page.empty(S) : t('Rien dans cette vue.')) + '</p>') + '</div>';
    var group = null;
    return list.map(function (x) {
      var head = x.group && x.group !== group ? '<h3 class="dk-group' + (x.groupTone ? ' ' + x.groupTone : '') + '" data-key="g-' + esc(x.group) + '">' + esc(x.group) + '</h3>' : ''; group = x.group || group;
      var on = sel && x.id === sel.id;
      return head + '<button type="button" class="dk-row' + (on ? ' on' : '') + (x.tone ? ' ' + x.tone : '') + '" data-key="row-' + esc(x.id) + '" data-dk="open" data-value="' + esc(x.id) + '"' + (on ? ' aria-current="true"' : '') + '>' + current.page.row(x, S) + '</button>';
    }).join('');
  }
  function paint() {
    if (!current) return;
    var page = current.page, S = state(), a = document.activeElement, key = a && host.contains(a) && a.getAttribute('data-key'), inside = !!key || a && host.contains(a) && a !== host;
    /* Une adresse qui mène à un sujet rangé ailleurs ouvre le filtre où il se trouve. */
    if (page.where && S.sel && !S.moving) { var place = page.where(S, S.sel); if (place && place !== S.filter) { S.filter = place; if (!page.local) { S.loaded = 0; read(); return; } } }
    var list = page.kind === 'flow' ? [] : visible(S), sel = page.kind === 'flow' ? null : selected(S, list);
    S.shown = sel ? String(sel.id) : '';
    morph(parts.head, '<div><h2 class="dk-verdict">' + page.verdict(S) + '</h2>' + (page.lede && page.lede(S) ? '<p>' + page.lede(S) + '</p>' : '') + '</div><div class="dk-do">' + (page.tools ? page.tools(S) : '') + '</div>');
    filters(S);
    var failed = S.error && S.loaded; parts.note.hidden = !S.error;
    parts.note.textContent = S.error ? (failed ? t('Actualisation impossible. Ce qui est affiché date de {h}.', { h: hour(S.loaded) }) : page.why && page.why(S.error) || why(S.error)) : '';
    if (page.kind === 'flow') morph(parts.flow, page.flow(S));
    else {
      var opened = parts.shown !== S.shown; parts.shown = S.shown;
      host.classList.toggle('dk-opened', !!(phone.matches && sel));
      document.body.classList.toggle('dk-reading', !!(phone.matches && sel));
      morph(parts.list, listHtml(S, list, sel));
      morph(parts.detail, sel ? '<button type="button" class="dk-back" data-dk="back">' + icon('arrow_back') + '<span>' + esc(t('Retour à la liste')) + '</span></button>' + '<div class="dk-sheet" data-key="sheet-' + esc(S.shown) + '">' + page.detail(sel, S) + '</div>' : '<div class="dk-empty"><p>' + esc(list.length ? t('Choisissez une ligne.') : '') + '</p></div>');
      if (opened && sel && page.opened) page.opened(sel, S, parts.detail);
    }
    if (key && document.activeElement !== a) { var again = host.querySelector('[data-key="' + CSS.escape(key) + '"]'); if (again) again.focus({ preventScroll: true }); }
    else if (inside && (!document.activeElement || document.activeElement === document.body)) { var near = host.querySelector('.dk-row.on') || parts.filters.querySelector('.on'); if (near && near.getClientRects().length) near.focus({ preventScroll: true }); }
  }

  /* ── La route change, ou l'espace de travail a relu ses données. ────────── */
  function route(detail) {
    W = detail; if (counters) counters();
    var page = pages[W.route];
    if (!page) { if (current) { current = null; host.hidden = true; host.textContent = ''; delete document.body.dataset.desk; document.body.classList.remove('dk-reading'); host.classList.remove('dk-opened'); } return; }
    document.body.dataset.desk = page.kind; host.hidden = false;
    var S = states[W.route] || (states[W.route] = { q: '', filter: page.filter || '', sel: '', asking: '', loaded: 0 }), fresh = !current || current.route !== W.route;
    if (fresh) { current = { route: W.route, page: page }; document.body.classList.remove('dk-reading'); host.classList.remove('dk-opened'); build(page); }
    var id = wanted(S);
    if (page.enter && (fresh || S.hash !== location.hash)) { var keepId = page.enter(S, W.parts.slice(1)); if (keepId !== undefined) id = keepId; }
    else if (page.enter) id = S.sel; /* simple relecture : l'adresse #followups/shop/x ne se relit pas comme un numéro */
    S.hash = location.hash;
    if (id || fresh || phone.matches) S.sel = id;
    paint();
    if (fresh) read(!!S.loaded);
  }
  window.addEventListener('kiwi:operator-route', function (e) { route(e.detail); });

  /* ── Appuis et clavier. ─────────────────────────────────────────────────── */
  var own = {
    open: function (S, v) { open(v); }, back: function () { back(); },
    filter: function (S, v) { if (S.filter === v) return; S.filter = v; S.sel = ''; S.asking = ''; history.replaceState(null, '', location.pathname + location.search + address('')); W.parts = [current.route]; if (current.page.load && !current.page.local) { S.loaded = 0; current.page.clear && current.page.clear(S); read(); } else paint(); },
    'clear-find': function (S) { S.q = ''; parts.find.querySelector('input').value = ''; paint(); },
    ask: function (S, v) { S.asking = v; paint(); clearTimeout(S.askTimer); S.askTimer = setTimeout(function () { if (S.asking === v) { S.asking = ''; paint(); } }, 6000); },
    reload: function () { return read(); }
  };
  host.addEventListener('click', function (e) {
    var b = e.target.closest('[data-dk]'); if (!b || !current) return;
    var fn = current.page.act && current.page.act[b.dataset.dk] || own[b.dataset.dk]; if (!fn) return;
    if (b.tagName === 'A') { fn(state(), b.dataset.value, b); return; }
    if (own[b.dataset.dk] === fn) return fn(state(), b.dataset.value, b);
    run(function () { return fn(state(), b.dataset.value, b); }, b);
  });
  host.addEventListener('input', function (e) { var k = e.target.dataset && e.target.dataset.draft; if (k) { if (e.target.value) drafts[k] = e.target.value; else delete drafts[k]; keep(); } });
  host.addEventListener('change', function (e) { var n = e.target.dataset && e.target.dataset.dkChange, fn = n && current && current.page.act[n]; if (fn) run(function () { return fn(state(), e.target.value, e.target); }, e.target); });
  host.addEventListener('submit', function (e) { e.preventDefault(); var n = e.target.dataset.dkForm, fn = n && current && current.page.submit && current.page.submit[n]; if (fn) run(function () { return fn(state(), e.target); }, e.target.querySelector('[type=submit]')); });
  document.addEventListener('keydown', function (e) {
    if (!current || current.page.kind !== 'split' || document.querySelector('dialog[open]')) return;
    var field = e.target.closest && e.target.closest('input,textarea,select');
    if (field) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && field.form) { e.preventDefault(); field.form.requestSubmit(); }
      if (e.key === 'Escape' && field.type !== 'search') field.blur();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = String(e.key || '').toLowerCase(), S = state(), list = visible(S), i = list.findIndex(function (x) { return String(x.id) === S.shown; });
    if (k === 'escape' && phone.matches && S.sel) { back(); return; }
    if (k === 'r') { var box = parts.detail.querySelector('textarea'); if (box) { e.preventDefault(); box.focus(); } return; }
    if ((k !== 'j' && k !== 'k') || !list.length) return;
    e.preventDefault(); open(list[i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + (k === 'j' ? 1 : -1)))].id);
    var on = parts.list.querySelector('.dk-row.on'); if (on) { on.focus({ preventScroll: true }); on.scrollIntoView({ block: 'nearest' }); }
  });
  if (phone.addEventListener) phone.addEventListener('change', paint);

  /* Les suivis et les notes viennent de l'espace de travail : on lui demande de relire, et on attend. */
  function refresh() { return new Promise(function (done) { window.dispatchEvent(new CustomEvent('kiwi:operator-refresh', { detail: { done: done } })); }); }

  /* ── Ce que les pages gardent sous la main : compteurs et recherche. ────── */
  var watchers = [], finders = [], counters = function () { watchers.forEach(function (w) { if (w.fleet) w.fleet(); }); };
  function poll() { if (document.hidden || api.signedOut()) return; watchers.forEach(function (w) { if (w.read && Date.now() - (w.at || 0) >= w.every) { w.at = Date.now(); w.read().catch(function () {}); } }); }
  function watch(w) { watchers.push(w); }
  setTimeout(poll, 1200); setInterval(poll, 60000);
  setInterval(function () { if (current && current.page.load && !document.hidden && !document.querySelector('dialog[open]')) read(true); }, 60000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) return; poll(); if (current && state().loaded && Date.now() - state().loaded > 60000) read(true); });
  window.addEventListener('kiwi:operator-search', function (e) { finders.forEach(function (f) { Array.prototype.push.apply(e.detail.items, f() || []); }); });
  var quit = document.getElementById('quit'); if (quit) quit.addEventListener('click', function () { drafts = {}; keep(); });

  window.KiwiDesk = {
    page: function (route, def) { pages[route] = def; }, t: t, many: many, comma: comma, esc: esc, icon: icon, button: button, sure: sure, link: link, chip: chip, fact: fact,
    when: when, hour: hour, ago: ago, stamp: stamp, dayNumber: dayNumber, zone: zone, client: client, name: name, shop: shop, rows: rows, available: available, person: person,
    small: function () { return phone.matches; }, draft: draft, area: area, tell: tell, run: run, count: count, done: done, open: open, read: read, paint: paint, refresh: refresh, state: state, watch: watch, attrs: attrs,
    find: function (f) { finders.push(f); }, api: function (path, opts) { return api.request(path, opts); }, world: function () { return W; }, lang: function () { return lang; },
    untranslated: function () { return Object.keys(missed); }
  };
})();
