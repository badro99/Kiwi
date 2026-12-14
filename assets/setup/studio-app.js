/* Kiwi · l'installation d'un nouveau compte (assets/setup/studio-app.js)
 * Décembre 2026. Prend le relais de l'assistant classique (assets/onboarding.js
 * › open() appelle KiwiSetupStudio.mount) pour un VRAI compte qui vient de
 * s'inscrire : écran par écran, à gauche les questions, à droite l'espace du
 * commerce qui se construit avec les réponses (équipe, modules, caisses).
 *
 * Il ne crée rien lui-même. Tout passe par le « kit » de l'assistant classique
 * (KiwiOnboarding.kit) : son état, son brouillon, sa validation et son finish(),
 * qui crée le commerce, envoie les codes au serveur et remplit Équipe
 * (assets/onboarding-data.js › submit, assets/team/invitations.js ›
 * importMembers). Mêmes règles, mêmes tests, une autre façon de les poser.
 *
 * Les codes de caisse ne sont jamais écrits ailleurs que dans l'état du kit, qui
 * les envoie au serveur à la création. Le brouillon n'en garde aucun.
 * Démo, opérateur, ou ?setup=classic : l'assistant classique, inchangé.
 * Chargé à la demande par assets/setup/studio.js, qui garde la porte d'entrée. */
(function () {
  'use strict';

  var D = window.KiwiSetupStudioData;
  if (!D) return;
  var icon = function (n, s) { var I = window.KiwiGateIcons; return I ? I.icon(n, s || 20) : ''; };
  var Trades = function () { return window.KiwiTrades || null; };
  var lang = function () { var l = ''; try { l = localStorage.getItem('kiwiLang') || ''; } catch (_) {} l = l || document.documentElement.getAttribute('lang') || 'fr'; l = l.slice(0, 2); return D.T[l] ? l : 'fr'; };
  var tx = function () { return D.T[lang()]; };
  /* Le texte d'une clé, échappé, dans la langue de l'écran (FR/EN/AR, studio-data.js). */
  var t = function (key, vars) { return esc(vars ? fill(tx()[key], vars) : tx()[key]); };
  var pick = function (o) { return o ? (o[lang()] || o.fr || '') : ''; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fill = function (s, v) { return String(s || '').replace(/\{(\w+)\}/g, function (_, k) { return v[k] == null ? '' : v[k]; }); };

  var STEPS = ['biz', 'work', 'team', 'data', 'goals', 'recap'];

  var SETUP_KEY = 'kiwiSetupDraft:v1';
  var kit = null, S = null, root = null, at = 0, phase = 'steps', showCodes = false, shownRow = {}, result = null, imported = {};
  var files = { catalog: null, catalogInfo: null, history: [], historyInfo: [] };

  function family() {
    var t = Trades() && Trades().get(S.typeId);
    var g = t && t.group;
    return g === 'food' || g === 'retail' || g === 'care' || g === 'stay' ? g : 'retail';
  }
  function tradeLabel(id) { var T = Trades(); return T && T.label ? T.label(id) : (id || ''); }
  function tradeIcon(id, size) {
    var map = { restaurant: 'restaurant', cafe: 'local_cafe', fastfood: 'lunch_dining', bakery: 'bakery_dining', pizzeria: 'local_pizza', traiteur: 'soup_kitchen', foodtruck: 'local_shipping', boutique: 'checkroom', epicerie: 'local_grocery_store', pharmacie: 'local_pharmacy', librairie: 'menu_book', fleuriste: 'local_florist', maison: 'chair', pressing: 'local_laundry_service', spa: 'spa', coiffure: 'content_cut', sport: 'fitness_center', hotel: 'hotel' };
    return icon(map[id] || 'storefront', size);
  }
  function setup() { if (!S.setup || typeof S.setup !== 'object') S.setup = {}; return S.setup; }
  function answer(q) {
    var s = setup();
    if (s[q.key] == null) s[q.key] = Array.isArray(q.def) ? q.def.slice() : q.def;
    return s[q.key];
  }
  function questions() { return (D.ASK[family()] || []).concat(D.ASK_ALL); }
  function jobs() { return D.JOBS[family()] || D.JOBS.retail; }
  function firstName() { return String(S.ownerName || '').trim().split(/\s+/)[0] || ''; }

  /* ── L'équipe ───────────────────────────────────────────────────────── */
  function ensureOwner() {
    if (!Array.isArray(S.pins) || !S.pins.length) S.pins = [{ role: 'owner', name: '', code: '' }];
    S.pins[0].role = 'owner';
    S.pins[0].title = D.T.fr.ownerTitle;
    S.pins[0].name = String(S.ownerName || '').trim();
    S.pins.forEach(function (p, i) { if (i && !p.title) { var j = jobs().find(function (x) { return x.role === (p.role === 'manager' ? 'manager' : 'staff'); }) || jobs()[0]; p.title = j.id; } });
  }
  function codes() { return S.pins.map(function (p) { return p.code; }).filter(function (c) { return /^\d{4}$/.test(c); }); }
  function teamProblem() {
    var T = tx();
    if (!/^\d{4}$/.test(S.pins[0].code || '')) return T.codeRequired;
    var seen = {};
    for (var i = 0; i < S.pins.length; i++) {
      var p = S.pins[i];
      if (i && p.code && !String(p.name || '').trim()) return T.needMemberName;
      if (!p.code) continue;
      if (!/^\d{4}$/.test(p.code)) return T.codeFour;
      if (D.RESERVED.indexOf(p.code) >= 0) return fill(T.codeReserved, { c: p.code });
      if (seen[p.code]) return T.codeSame;
      seen[p.code] = 1;
    }
    return '';
  }
  function people() { return S.pins.filter(function (p, i) { return i === 0 || String(p.name || '').trim(); }); }

  /* ── Validation par écran ───────────────────────────────────────────── */
  /* Les étapes facultatives restées vides : le bouton dit « Passer ». */
  function untouched(step) {
    var s = setup();
    if (step === 'data') return !files.catalog && !files.history.length && !s.before && !s.importHelp;
    if (step === 'goals') return !(S.goals || []).length && !String(S.dailyGoal || '').trim();
    return false;
  }
  /* Le bouton suit ce qu'on voit : un seul code lisible, et il propose de masquer. */
  function anyShown() { return showCodes || Object.keys(shownRow).some(function (k) { return shownRow[k] && S.pins[+k]; }); }
  function problem(step) {
    var T = tx();
    if (step === 'biz') {
      if (!String(S.ownerName || '').trim()) return { msg: T.needName, field: 'ownerName' };
      if (!String(S.bizName || '').trim()) return { msg: T.needBiz, field: 'bizName' };
      if (!(Trades() && Trades().get(S.typeId))) return { msg: T.needTrade };
    }
    if (step === 'team') { var m = teamProblem(); if (m) return { msg: m }; }
    if (step === 'goals' && kit.dailyGoal() === null) return { msg: T.goalBad, field: 'dailyGoal' };
    return null;
  }

  /* ── Rendu ──────────────────────────────────────────────────────────── */
  function rail() {
    var T = tx();
    return '<ol class="ks-rail" aria-label="' + esc(fill(T.stepOf, { n: at + 1, m: STEPS.length })) + '">' + STEPS.map(function (s, i) {
      return '<li class="' + (i < at ? 'done' : i === at ? 'now' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '><button type="button" data-ks-jump="' + i + '"' + (i > at ? ' disabled' : '') + '><i>' + (i < at ? icon('check', 14) : (i + 1)) + '</i><span>' + esc(T.steps[i]) + '</span></button></li>';
    }).join('') + '</ol>';
  }
  function head(eyebrow, title, sub) {
    return '<p class="ks-eyebrow">' + esc(eyebrow) + '</p><h1 class="ks-h">' + title + '</h1>' + (sub ? '<p class="ks-sub">' + esc(sub) + '</p>' : '');
  }
  function stepper(key, val, min, max, labelId) {
    return '<div class="ks-stepper" role="group" aria-labelledby="' + labelId + '"><button type="button" data-ks-dec="' + key + '" aria-label="-"' + (val <= min ? ' disabled' : '') + '>' + icon('remove', 18) + '</button>'
      + '<input type="text" inputmode="numeric" data-ks-num="' + key + '" data-min="' + min + '" data-max="' + max + '" value="' + esc(val) + '" aria-labelledby="' + labelId + '"/>'
      + '<button type="button" data-ks-inc="' + key + '" aria-label="+"' + (val >= max ? ' disabled' : '') + '>' + icon('add', 18) + '</button></div>';
  }

  function viewBiz() {
    var T = tx(), name = firstName(), biz = String(S.bizName || '').trim();
    var list = Trades() ? Trades().all() : [];
    /* Le métier choisi à l'inscription arrive déjà coché : une seule tuile, et
       « Changer » rouvre la grille entière. */
    var shut = !tradesOpen && S.typeId && list.some(function (t) { return t.id === S.typeId; });
    if (shut) list = list.filter(function (t) { return t.id === S.typeId; });
    var grid = list.map(function (t) {
      return '<button type="button" class="ks-trade" data-ks-trade="' + esc(t.id) + '" aria-pressed="' + (S.typeId === t.id) + '"><span class="ks-ti">' + tradeIcon(t.id, 20) + '</span><span>' + esc(tradeLabel(t.id)) + '</span></button>';
    }).join('') + (shut ? '<button type="button" class="ks-trade more" data-ks-trade-all><span class="ks-ti">' + icon('swap_horiz', 20) + '</span><span>' + esc(T.changeTrade) + '</span></button>' : '');
    return head(name ? fill(T.hello, { name: name }) : T.helloAnon, biz ? fill(T.s1, { biz: '<em>' + esc(biz) + '</em>' }) : esc(T.s1Anon), T.s1Sub)
      + '<div class="ks-grid2">'
      + '<label class="ks-field">' + esc(T.firstName) + '<input data-ks-f="ownerName" value="' + esc(S.ownerName) + '" maxlength="40" autocomplete="given-name"/></label>'
      + '<label class="ks-field">' + esc(T.bizName) + '<input data-ks-f="bizName" value="' + esc(S.bizName) + '" maxlength="60" autocomplete="organization"/></label>'
      + '</div>'
      + '<div class="ks-field"><span id="ks-trade-l">' + esc(T.trade) + '</span><div class="ks-trades" role="group" aria-labelledby="ks-trade-l">' + grid + '</div></div>'
      + '<div class="ks-grid2">'
      + '<label class="ks-field">' + esc(T.city) + '<input data-ks-f="city" value="' + esc(S.city) + '" maxlength="60" autocomplete="address-level2"/></label>'
      + '<div class="ks-field"><span id="ks-places-l">' + esc(T.places) + '</span>' + stepper('venueCount', Number(S.venueCount) || 1, 1, 60, 'ks-places-l') + '<small>' + esc(T.placesHint) + '</small></div>'
      + '</div>';
  }

  function viewWork() {
    var T = tx(), biz = String(S.bizName || '').trim() || tradeLabel(S.typeId);
    var html = head(T.steps[1], fill(T.s2, { biz: '<em>' + esc(biz) + '</em>' }), T.s2Sub) + '<div class="ks-asks">';
    questions().forEach(function (q, qi) {
      var v = answer(q), id = 'ks-q-' + qi;
      html += '<div class="ks-ask"><div class="ks-ask-h"><span class="ks-ask-i">' + icon(q.icon, 20) + '</span><div><b id="' + id + '">' + esc(pick(q.label)) + '</b>' + (q.hint ? '<small>' + esc(pick(q.hint)) + '</small>' : '') + '</div></div>';
      if (q.kind === 'count') html += stepper('setup.' + q.key, Number(v) || 0, q.min, q.max, id);
      else {
        html += '<div class="ks-seg" role="group" aria-labelledby="' + id + '">' + q.options.map(function (o) {
          var on = q.kind === 'multi' ? (v || []).indexOf(o[0]) >= 0 : v === o[0];
          return '<button type="button" data-ks-opt="' + q.key + '" data-v="' + o[0] + '" data-multi="' + (q.kind === 'multi' ? 1 : 0) + '" aria-pressed="' + on + '">' + (q.kind === 'multi' ? '<i>' + icon('check', 14) + '</i>' : '') + esc(pick(o[1])) + '</button>';
        }).join('') + '</div>';
      }
      html += '</div>';
    });
    return html + '</div>';
  }

  function viewTeam() {
    ensureOwner();
    var T = tx();
    var opts = function (sel) { return jobs().map(function (j) { return '<option value="' + esc(j.id) + '"' + (j.id === sel ? ' selected' : '') + '>' + esc(pick(j.label)) + '</option>'; }).join(''); };
    var rows = S.pins.map(function (p, i) {
      var owner = i === 0;
      var job = owner ? null : jobs().find(function (j) { return j.id === p.title; });
      var role = owner ? 'owner' : (job ? job.role : (p.role === 'manager' ? 'manager' : 'staff'));
      var initials = (String(p.name || (owner ? S.ownerName : '')).trim().split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2) || '+').toUpperCase();
      return '<div class="ks-member' + (owner ? ' owner' : '') + '" data-ks-row="' + i + '">'
        + '<span class="ks-ava" aria-hidden="true">' + esc(initials) + '</span>'
        + '<div class="ks-mem-main">'
        + (owner ? '<div class="ks-mem-name"><b>' + esc(S.ownerName || T.you) + '</b><span class="ks-tag">' + esc(T.ownerTitle) + '</span></div>'
                 : '<div class="ks-mem-inputs"><input data-ks-pin-name="' + i + '" value="' + esc(p.name) + '" maxlength="20" placeholder="' + esc(T.name) + '" aria-label="' + esc(T.name + ' ' + i) + '"/>'
                   + '<select data-ks-pin-job="' + i + '" aria-label="' + esc(T.job + ' ' + i) + '">' + opts(p.title) + '</select></div>')
        + '<small>' + esc(pick(D.ROLE_SEES[role])) + '</small></div>'
        + '<div class="ks-code"><input data-ks-pin-code="' + i + '" class="' + (showCodes || shownRow[i] ? '' : 'masked') + '" value="' + esc(p.code) + '" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="····" aria-label="' + esc(T.code + (owner ? '' : ' ' + i)) + '"/>'
        + '<button type="button" data-ks-eye="' + i + '" aria-pressed="' + !!(showCodes || shownRow[i]) + '" title="' + esc(showCodes || shownRow[i] ? T.hideCode : T.showCode) + '" aria-label="' + esc(showCodes || shownRow[i] ? T.hideCode : T.showCode) + '">' + icon(showCodes || shownRow[i] ? 'visibility_off' : 'visibility', 18) + '</button>'
        + '<button type="button" data-ks-gen="' + i + '" title="' + esc(T.newCode) + '" aria-label="' + esc(T.newCode) + '">' + icon('refresh', 18) + '</button></div>'
        + (owner ? '<span class="ks-rm-gap"></span>' : '<button type="button" class="ks-rm" data-ks-rm="' + i + '" aria-label="' + esc(T.remove) + '">' + icon('close', 18) + '</button>')
        + '</div>';
    }).join('');
    var n = people().length;
    return head(T.steps[2], esc(T.s3), T.s3Sub)
      + '<div class="ks-team-bar"><span>' + esc(fill(n > 1 ? T.membersP : T.members, { n: n })) + '</span><button type="button" class="ks-link" data-ks-codes>' + icon(anyShown() ? 'visibility_off' : 'visibility', 16) + esc(anyShown() ? T.hideCodes : T.showCodes) + '</button></div>'
      + '<div class="ks-team">' + rows + '</div>'
      + '<button type="button" class="ks-add" data-ks-add>' + icon('person_add', 18) + esc(T.addMember) + '</button>'
      + '<p class="ks-note">' + icon('key', 16) + esc(T.codeHint) + '</p>';
  }

  function fileCard(kind) {
    var T = tx();
    var many = kind === 'history';
    var info = many ? files.historyInfo : (files.catalogInfo ? [files.catalogInfo] : []);
    var title = kind === 'catalog' ? (family() === 'food' ? T.dropCatalogMenu : T.dropCatalog) : T.dropHistory;
    var sub = kind === 'catalog' ? T.dropCatalogSub : T.dropHistorySub;
    var list = info.map(function (f) {
      var meta = f.error ? (f.error === 'size' ? '> 25 MB' : T.unreadable) : f.kind === 'sheet' ? T.excelLater : f.rows != null ? fill(T.rows, { n: f.rows.toLocaleString(lang() === 'en' ? 'en-GB' : 'fr-FR') }) : T.reading;
      return '<li class="' + (f.error ? 'bad' : 'ok') + '"><span class="ks-f-i">' + icon(f.error ? 'close' : 'description', 18) + '</span><div><b>' + esc(f.name) + '</b><small>' + esc(meta) + '</small>'
        + (f.columns && f.columns.length ? '<span class="ks-cols">' + f.columns.map(function (c) { return '<i>' + esc(c) + '</i>'; }).join('') + '</span>' : '')
        + peek(f) + '</div></li>';
    }).join('');
    return '<div class="ks-drop' + (info.length ? ' has' : '') + '" data-ks-drop="' + kind + '">'
      + '<div class="ks-drop-h"><span class="ks-ask-i">' + icon(kind === 'catalog' ? (family() === 'food' ? 'menu_book' : 'category') : 'receipt_long', 20) + '</span><div><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></div></div>'
      + (list ? '<ul class="ks-files">' + list + '</ul>' : '')
      + '<div class="ks-drop-act"><button type="button" class="ks-btn ghost" data-ks-pick="' + kind + '">' + icon('upload', 18) + esc(info.length && !many ? T.replace : many ? T.chooseMany : T.choose) + '</button><span>' + esc(T.drop) + '</span></div>'
      + '<input type="file" hidden data-ks-file="' + kind + '"' + (many ? ' multiple' : '') + ' accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt"/></div>';
  }
  function viewData() {
    var T = tx(), s = setup();
    var before = s.before || '';
    var chips = D.BEFORE.map(function (b) { return '<button type="button" class="ks-choice" data-ks-before="' + b[0] + '" aria-pressed="' + (before === b[0]) + '"><span class="ks-ask-i">' + icon(b[1], 20) + '</span>' + esc(pick(b[2])) + '</button>'; }).join('');
    var html = head(T.steps[3], esc(T.s4), T.s4Sub) + '<div class="ks-field"><span id="ks-before-l">' + esc(T.before) + '</span><div class="ks-choices" role="group" aria-labelledby="ks-before-l">' + chips + '</div></div>';
    if (before === 'caisse') html += '<label class="ks-field">' + esc(T.whichTill) + '<input data-ks-s="tillName" value="' + esc(s.tillName || '') + '" maxlength="60" placeholder="' + esc(T.whichTillPh) + '"/></label>';
    if (before && before !== 'none') {
      html += '<div class="ks-drops">' + fileCard('catalog') + (before === 'caisse' || before === 'excel' ? fileCard('history') : '') + '</div>'
        + '<p class="ks-note">' + icon('verified_user', 16) + esc(T.reviewNote) + '</p>'
        + '<label class="ks-check"><input type="checkbox" data-ks-help' + (s.importHelp ? ' checked' : '') + '/><span><b>' + esc(T.help) + '</b><small>' + esc(T.helpSub) + '</small></span></label>';
    }
    return html;
  }

  function viewGoals() {
    var T = tx(), goals = Array.isArray(S.goals) ? S.goals : [], s = setup();
    return head(T.steps[4], esc(T.s5), T.s5Sub)
      + '<div class="ks-goals">' + D.GOALS.map(function (g) { return '<button type="button" class="ks-choice" data-ks-goal="' + g[0] + '" aria-pressed="' + (goals.indexOf(g[0]) >= 0) + '"><span class="ks-ask-i">' + icon(g[1], 20) + '</span>' + esc(pick(g[2])) + '</button>'; }).join('') + '</div>'
      + '<div class="ks-grid2"><label class="ks-field">' + esc(T.dailyGoal) + '<span class="ks-money"><input data-ks-f="dailyGoal" inputmode="decimal" value="' + esc(S.dailyGoal || '') + '" placeholder="' + esc(T.dailyGoalPh) + '"/><i>MAD</i></span></label></div>'
      + '<div class="ks-field"><span id="ks-heard-l">' + esc(T.heard) + '</span><div class="ks-seg wrap" role="group" aria-labelledby="ks-heard-l">' + D.HEARD.map(function (h) { return '<button type="button" data-ks-heard="' + h[0] + '" aria-pressed="' + (s.heard === h[0]) + '">' + esc(pick(h[1])) + '</button>'; }).join('') + '</div></div>';
  }

  function recapRows() {
    var T = tx(), s = setup();
    var work = questions().map(function (q) {
      var v = answer(q);
      if (q.kind === 'count') return [pick(q.label), String(v)];
      var labels = q.options.filter(function (o) { return q.kind === 'multi' ? (v || []).indexOf(o[0]) >= 0 : v === o[0]; }).map(function (o) { return pick(o[1]); });
      return labels.length ? [pick(q.label), labels.join(', ')] : '';
    }).filter(Boolean);
    var team = people().map(function (p, i) { return [i ? p.name : (S.ownerName || T.you), i ? (pick((jobs().find(function (j) { return j.id === p.title; }) || {}).label) || p.title) : T.ownerTitle]; });
    var data = [];
    if (files.catalog) data.push(files.catalog.name);
    files.history.forEach(function (f) { data.push(f.name); });
    if (s.importHelp) data.push(T.help);
    var goals = (S.goals || []).map(function (id) { var g = D.GOALS.find(function (x) { return x[0] === id; }); return g ? pick(g[2]) : ''; }).filter(Boolean);
    return [
      [T.rBiz, 0, [S.bizName + ' · ' + tradeLabel(S.typeId) + (S.city ? ' · ' + S.city : ''), fill((Number(S.venueCount) || 1) > 1 ? T.venuesN : T.venueN, { n: Number(S.venueCount) || 1 })]],
      [T.rWork, 1, work],
      [T.rTeam, 2, team],
      [T.rData, 3, data.length ? data : [T.none]],
      [T.rGoals, 4, goals.length ? goals : [T.none]],
    ];
  }
  function viewRecap() {
    var T = tx(), name = firstName();
    return head(T.steps[5], esc(name ? fill(T.s6, { name: name }) : T.s6Anon), T.s6Sub)
      + '<div class="ks-recap">' + recapRows().map(function (r) {
        return '<section><header><b>' + esc(r[0]) + '</b><button type="button" class="ks-link" data-ks-jump="' + r[1] + '">' + icon('edit', 16) + esc(T.edit) + '</button></header><ul>' + r[2].map(function (x) { return Array.isArray(x) ? '<li class="kv"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></li>' : '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>';
      }).join('') + '</div>';
  }

  /* L'espace, à droite : ce que Kiwi va ouvrir, d'après les réponses. */
  /* La salle en miniature : une case par table, elle grandit avec le compteur. */
  function plan(n) {
    n = Math.max(0, Math.min(Number(n) || 0, 200));
    if (!n) return '';
    var shown = Math.min(n, 24), cells = '';
    for (var i = 0; i < shown; i++) cells += '<i' + (i % 5 === 2 ? ' class="r"' : '') + '></i>';
    return '<span class="ks-plan" aria-hidden="true">' + cells + (n > shown ? '<em>+' + (n - shown) + '</em>' : '') + '</span>';
  }
  function modules() {
    var s = setup(), fam = family(), L = function (fr, en, ar) { return pick({ fr: fr, en: en, ar: ar }); };
    var out = [];
    var A = function (k) { var q = questions().find(function (x) { return x.key === k; }); return q ? answer(q) : s[k]; };
    if (fam === 'food') {
      out.push(['table_restaurant', L('Plan de salle', 'Floor plan', 'مخطط القاعة'), A('tables') + ' ' + L('tables', 'tables', 'طاولة'), plan(A('tables'))]);
      var k = A('kitchen');
      if (k !== 'non') out.push(['soup_kitchen', k === 'oui' ? L('Écran cuisine', 'Kitchen screen', 'شاشة المطبخ') : L('Bons cuisine', 'Kitchen tickets', 'وصولات المطبخ'), k === 'oui' ? L('Commandes envoyées en direct à l’écran', 'Orders sent live to the screen', 'الطلبات تصل مباشرة إلى الشاشة') : L('Imprimés en cuisine à chaque commande', 'Printed in the kitchen for each order', 'تُطبع في المطبخ مع كل طلب')]);
      if ((A('service') || []).indexOf('livraison') >= 0) out.push(['two_wheeler', L('Livraison', 'Delivery', 'التوصيل'), L('Commandes en ligne et livreurs', 'Online orders and riders', 'طلبات عبر الإنترنت وموصّلون')]);
      out.push(['menu_book', L('Carte', 'Menu', 'القائمة'), files.catalog ? fileLine() : L('À importer ou créer', 'To import or create', 'للاستيراد أو الإنشاء')]);
    } else if (fam === 'retail') {
      out.push(['category', L('Catalogue', 'Catalogue', 'الكتالوج'), files.catalog ? fileLine() : L('À importer ou créer', 'To import or create', 'للاستيراد أو الإنشاء')]);
      if (A('variants') === 'oui') out.push(['layers', L('Tailles et couleurs', 'Sizes and colours', 'المقاسات والألوان'), L('Grille par article', 'Grid per item', 'شبكة لكل صنف')]);
      if (A('barcodes') !== 'non') out.push(['barcode_scanner', L('Codes-barres', 'Barcodes', 'الباركود'), A('barcodes') === 'etiquettes' ? L('Étiquettes à imprimer', 'Labels to print', 'ملصقات للطباعة') : L('Scan à la caisse', 'Scan at the till', 'المسح في الصندوق')]);
      if (A('credit') === 'oui') out.push(['receipt_long', L('Carnet de crédit', 'Credit book', 'كناش الكريدي'), L('Dettes clients suivies', 'Customer debts tracked', 'تتبع ديون الزبائن')]);
    } else if (fam === 'care') {
      out.push(['calendar_month', L('Agenda', 'Calendar', 'الأجندة'), A('stations') + ' ' + L('postes', 'stations', 'كراسي')]);
      if (A('products') === 'oui') out.push(['shopping_bag', L('Produits en vente', 'Retail products', 'منتجات للبيع'), L('Stock suivi', 'Stock tracked', 'تتبع المخزون')]);
    } else if (fam === 'stay') {
      out.push(['bed', L('Planning des chambres', 'Room board', 'لوحة الغرف'), A('rooms') + ' ' + L('chambres', 'rooms', 'غرفة')]);
      if (A('restaurant') === 'oui') out.push(['restaurant', L('Restaurant', 'Restaurant', 'المطعم'), L('Additions sur la chambre', 'Bills to the room', 'الفواتير على الغرفة')]);
    }
    out.push(['point_of_sale', L('Caisses', 'Tills', 'الصناديق'), '× ' + A('tills')]);
    if (files.history.length) out.push(['history', L('Historique importé', 'Imported history', 'التاريخ المستورد'), files.history.length + ' ' + L('fichiers', 'files', 'ملفات')]);
    return out;
  }
  function viewSpace() {
    var T = tx(), biz = String(S.bizName || '').trim() || T.yourBiz;
    var team = people().slice(0, 8).map(function (p, i) {
      var nm = i ? String(p.name || '').trim() : (S.ownerName || T.you);
      var job = i ? (jobs().find(function (j) { return j.id === p.title; }) || {}).label : { fr: T.ownerTitle, en: T.ownerTitle, ar: T.ownerTitle };
      var ini = nm.split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase();
      return '<li><span class="ks-ava sm">' + esc(ini) + '</span><span><b>' + esc(nm) + '</b><small>' + esc(pick(job)) + '</small></span><i class="' + (/^\d{4}$/.test(p.code || '') ? 'on' : '') + '">' + icon('key', 14) + '</i></li>';
    }).join('');
    var more = people().length > 8 ? '<li class="more">+' + (people().length - 8) + '</li>' : '';
    return '<div class="ks-space-card">'
      + '<div class="ks-space-top"><span class="ks-space-icon">' + tradeIcon(S.typeId, 24) + '</span><div><b>' + esc(biz) + '</b><small>' + esc([tradeLabel(S.typeId), S.city].filter(Boolean).join(' · ')) + '</small></div></div>'
      + '<div class="ks-space-sec"><p>' + esc(T.rTeam) + '</p><ul class="ks-space-team">' + team + more + '</ul></div>'
      + '<div class="ks-space-sec"><p>' + esc(T.rWork) + '</p><ul class="ks-mods">' + modules().map(function (m) { return '<li><span>' + icon(m[0], 18) + '</span><div><b>' + esc(m[1]) + '</b><small>' + esc(m[2]) + '</small></div>' + (m[3] || '') + '</li>'; }).join('') + '</ul></div>'
      + '</div>';
  }

  /* Les premières lignes du fichier telles que lues, et ce qui sera à revoir. */
  function peek(f) {
    if (!f.sample || !f.sample.length) return '';
    var rows = f.sample.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('');
    return '<table class="ks-peek">' + rows + '</table>'
      + (f.incomplete ? '<small class="ks-peek-warn">' + t(f.incomplete > 1 ? 'toReviewP' : 'toReview', { n: f.incomplete }) + '</small>' : '<small class="ks-peek-ok">' + t('allComplete') + '</small>');
  }

  var VIEWS = { biz: viewBiz, work: viewWork, team: viewTeam, data: viewData, goals: viewGoals, recap: viewRecap };

  var shownStep = '', tradesOpen = false, codeSync = null;
  function render(focusSel) {
    if (!root) return;
    var T = tx();
    var main = root.querySelector('[data-ks-main]');
    var aside = root.querySelector('[data-ks-space]');
    if (phase === 'steps') {
      var step = STEPS[at];
      /* L'entrée ne joue qu'à l'ouverture d'une étape : un clic ou une frappe
         redessine sans faire clignoter l'écran (voir repaint-flash). */
      var enter = step !== shownStep ? ' enter' : ''; shownStep = step;
      main.innerHTML = rail() + '<div class="ks-body' + enter + '" data-step="' + step + '">' + VIEWS[step]() + '</div>'
        + '<p class="ks-err" role="alert" data-ks-err></p>'
        + '<div class="ks-foot">' + (at ? '<button type="button" class="ks-btn ghost" data-ks-back>' + icon('arrow_back', 18) + t('back') + '</button>' : '<span></span>')
        + '<button type="button" class="ks-btn primary" data-ks-next>' + t(at === STEPS.length - 1 ? 'create' : untouched(step) ? 'skip' : 'next') + icon('arrow_forward', 18) + '</button></div>';
    }
    paintSpace(aside);
    if (focusSel) { var f = root.querySelector(focusSel); if (f) { try { f.focus({ preventScroll: true }); var v = f.value; f.value = ''; f.value = v; } catch (_) {} } }
  }
  function softRender() {
    var a = root && root.querySelector('[data-ks-space]'); if (a) paintSpace(a);
    /* Une frappe dans une étape facultative change « Passer » en « Continuer ». */
    var nx = phase === 'steps' && at < STEPS.length - 1 && root.querySelector('[data-ks-next]');
    if (nx) nx.innerHTML = t(untouched(STEPS[at]) ? 'skip' : 'next') + icon('arrow_forward', 18);
  }
  /* L'espace à droite : seule une ligne qui vient d'apparaître (une personne,
     un écran) glisse en place ; le reste se met à jour sans bouger. */
  var spaceKeys = null;
  function fileLine() { var n = catalogCount(), T = tx(); return n ? fill(n > 1 ? T.itemsN : T.item1, { n: n }) + ' · ' + files.catalog.name : files.catalog.name; }
  function spaceKey(li) {
    if (li.closest('.ks-mods')) { var b = li.querySelector('b'); return 'm:' + (b ? b.textContent : ''); }
    return 't:' + Array.prototype.indexOf.call(li.parentNode.children, li);
  }
  /* Sur téléphone l'espace de droite disparaît : une pastille en haut garde la
     preuve que chaque réponse compte (commerce, équipe, outils). */
  function pulse() {
    var T = tx(), n = people().length, m = modules().length;
    var biz = String(S.bizName || '').trim() || tradeLabel(S.typeId) || T.rBiz;
    return '<span class="ks-pulse-i">' + tradeIcon(S.typeId, 16) + '</span><b>' + esc(biz) + '</b>'
      + '<span>' + esc(fill(n > 1 ? T.membersP : T.members, { n: n })) + '</span><span>' + esc(fill(m > 1 ? T.toolsP : T.tools, { n: m })) + '</span><span class="ks-pulse-c">' + icon('expand_more', 16) + '</span>';
  }
  function paintSpace(aside) {
    var strip = root && root.querySelector('[data-ks-pulse]');
    if (strip) strip.innerHTML = phase === 'steps' ? pulse() : '';
    aside.innerHTML = viewSpace();
    var seen = {};
    aside.querySelectorAll('.ks-space-team li, .ks-mods li').forEach(function (li) {
      var k = spaceKey(li), sig = li.textContent; seen[k] = sig;
      if (spaceKeys && !(k in spaceKeys)) li.classList.add('new');
      /* Une réponse a changé cette ligne (tables, cuisine, fichier) : elle s'allume une fois. L'équipe ne s'allume pas à chaque lettre. */
      else if (spaceKeys && spaceKeys[k] !== sig && li.closest('.ks-mods')) li.classList.add('changed');
    });
    spaceKeys = seen;
  }

  function keepSetup() { if (isPreview()) return; try { localStorage.setItem(SETUP_KEY, JSON.stringify(S.setup || {})); } catch (_) {} }
  function go(n) {
    at = Math.max(0, Math.min(STEPS.length - 1, n)); shownRow = {};
    try { kit.save(); } catch (_) {}
    keepSetup();
    render();
    var main = root.querySelector('.ks-scroll'); if (main) main.scrollTop = 0;
    var h = root.querySelector('.ks-h'); if (h) { h.setAttribute('tabindex', '-1'); try { h.focus({ preventScroll: true }); } catch (_) {} }
  }
  function flash(p) {
    var el = root.querySelector('[data-ks-err]');
    if (el) el.textContent = p.msg;
    if (p.field) { var f = root.querySelector('[data-ks-f="' + p.field + '"]'); if (f) { f.setAttribute('aria-invalid', 'true'); f.focus(); } }
  }

  /* ── Création ───────────────────────────────────────────────────────── */
  function finalize() {
    ensureOwner();
    S.pins = S.pins.filter(function (p, i) { return i === 0 || String(p.name || '').trim(); });
    S.pins.forEach(function (p, i) { if (i) { var j = jobs().find(function (x) { return x.id === p.title; }); p.role = j ? j.role : 'staff'; } });
    S.teamSize = S.pins.length;
    S.teamGiven = true;
    var s = setup();
    questions().forEach(function (q) { answer(q); });
    s.files = { catalog: files.catalog ? files.catalog.name : '', history: files.history.length };
    s.family = family();
  }
  function sendProfile() {
    var s = setup();
    var body = { trade: S.typeId, city: String(S.city || '').slice(0, 60), venueCount: Number(S.venueCount) || 1, teamSize: S.pins.length,
      roles: S.pins.slice(1).map(function (p) { return p.title; }), goals: S.goals || [], dailyGoal: kit.dailyGoal() || 0,
      answers: {}, before: s.before || '', tillName: s.tillName || '', importHelp: !!s.importHelp, heard: s.heard || '', files: s.files, lang: lang() };
    questions().forEach(function (q) { body.answers[q.key] = answer(q); });
    return fetch('/api/account/signup-profile', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.ok; }, function () { return false; });
  }
  function progressView(doneCount) {
    var T = tx();
    return '<div class="ks-progress"><div class="ks-orbit" aria-hidden="true"><span>' + tradeIcon(S.typeId, 34) + '</span></div><h1 class="ks-h center">' + esc(T.creating) + '</h1><ul class="ks-steps-live">'
      + T.progress.map(function (p, i) { return '<li class="' + (i < doneCount ? 'done' : i === doneCount ? 'now' : '') + '"><i>' + (i < doneCount ? icon('check', 14) : '') + '</i>' + esc(p) + '</li>'; }).join('') + '</ul></div>';
  }
  async function create() {
    var p; for (var i = 0; i < STEPS.length; i++) { p = problem(STEPS[i]); if (p) { at = i; render(); flash(p); return; } }
    finalize();
    try { kit.save(); } catch (_) {}
    phase = 'progress';
    var main = root.querySelector('[data-ks-main]');
    var tick = 0;
    main.innerHTML = progressView(0);
    var timer = setInterval(function () { if (tick < 3) { tick++; main.innerHTML = progressView(tick); } }, 520);
    var out = null;
    /* Le poste de chacun (Serveur, Barista…). assets/onboarding-data.js et
       assets/team/ sont scellés par leurs preuves de découpe : l'import
       d'Équipe (window.KiwiTeam.importMembers) ne connaît que nom, rôle et
       code, et donne « Équipier » à tous. Pendant la création, on fait l'appel
       en deux fois : d'abord l'équipe, dont on règle aussitôt le poste en
       mémoire, puis le propriétaire, dont le poste par défaut est déjà
       « Propriétaire ». Ce dernier ajout déclenche l'enregistrement normal
       d'Équipe, qui garde donc tous les postes, et les envoie au serveur. */
    /* L'essai (?setup=preview) : la même animation et le même écran final, sans
       rien créer ni envoyer. Les codes comptent comme pris, l'écran le dit. */
    if (isPreview()) {
      try { out = await kit.finish(); } catch (_) { out = { vid: 'preview' }; }
      clearInterval(timer);
      result = { vid: 'preview', preview: true, codesSaved: codes().length ? true : null, profileSaved: true };
      main.innerHTML = progressView(4);
      setTimeout(function () { main.innerHTML = progressView(5); setTimeout(showDone, 450); }, 420);
      return;
    }
    var team = window.KiwiTeam, importMembers = team && team.importMembers, t0 = Date.now();
    var titleOf = function (name, code) {
      var m = S.pins.find(function (x) { return String(x.name || '').trim() === String(name || '').trim() && (x.code || '') === (code || ''); });
      return m && m.title ? String(m.title).slice(0, 30) : '';
    };
    var retitle = function () {
      var byVenue = (window.__kiwiTeamV2 && window.__kiwiTeamV2.byVenue) || {};
      Object.keys(byVenue).forEach(function (k) {
        (byVenue[k] || []).forEach(function (m) {
          if (!m || !(m.createdAt >= t0) || m.role === 'owner') return;
          var t = titleOf(((m.firstName || '') + ' ' + (m.lastName || '')).trim(), m.pinCode);
          if (t) m.function = t;
        });
      });
    };
    /* Les codes ne sont actifs que si le serveur les a pris (merchant-config.js ›
       syncPins, appelé par l'enregistrement d'Équipe) : on garde sa réponse pour
       que l'écran final dise la vérité, et de quoi réessayer. */
    var conf = window.KiwiConfig, syncPins = conf && conf.syncPins;
    if (syncPins) conf.syncPins = function (pins, o) { var q = Object.assign({}, o || {}, { quiet: true }), r = syncPins.call(this, pins, q); codeSync = { pins: pins, opts: q, done: Promise.resolve(r) }; return r; };
    if (importMembers) team.importMembers = function (venue, people) {
      var all = people || [], crew = all.filter(function (p) { return p && p.role !== 'owner'; }), boss = all.filter(function (p) { return p && p.role === 'owner'; });
      var added = crew.length ? importMembers.call(this, venue, crew) : 0;
      retitle();
      return added + (boss.length ? importMembers.call(this, venue, boss) : 0);
    };
    try { out = await kit.finish(); } catch (e) { out = { error: (e && e.message) || '' }; }
    finally { if (importMembers) team.importMembers = importMembers; if (syncPins) conf.syncPins = syncPins; }
    clearInterval(timer);
    if (out && out.vid) {
      /* Les réponses restent avec le commerce créé, sur cet appareil ; le
         compte en garde la copie (api/account/signup-profile). */
      try { localStorage.setItem('kiwiSetup:' + out.vid, JSON.stringify(S.setup || {})); localStorage.removeItem(SETUP_KEY); } catch (_) {}
    }
    if (!out || !out.vid) {
      phase = 'steps'; at = STEPS.length - 1; render();
      flash({ msg: (out && out.error) || tx().failed });
      return;
    }
    result = out;
    /* true : le serveur a pris les codes ; false : refusés (merchant-config.js a
       dit pourquoi) ; null : rien d'envoyé d'ici, on ne promet rien. */
    result.codesSaved = codeSync ? await Promise.race([codeSync.done.then(function (ok) { return ok === true; }, function () { return false; }), new Promise(function (r) { setTimeout(function () { r(null); }, 8000); })]) : null;
    main.innerHTML = progressView(4);
    result.profileSaved = await Promise.race([sendProfile(), new Promise(function (r) { setTimeout(function () { r(false); }, 3000); })]);
    main.innerHTML = progressView(5);
    setTimeout(showDone, 450);
  }
  /* Ce qui a vraiment été fait, une ligne par résultat (icône Material, texte traduit). */
  function doneLines(T, s) {
    var codesN = codes().length;
    var line = function (glyph, text, cls, action) { return '<li class="' + (cls || '') + '"><span>' + icon(glyph, 18) + '</span><p>' + esc(text) + '</p>' + (action || '') + '</li>'; };
    return line('storefront', fill(isPreview() ? T.pvVenue : T.dVenue, { biz: S.bizName }))
      /* Équipe et codes sont dans les tuiles ; la liste ne garde que ce qui demande un geste. */
      + (result.teamImportFailed ? line('close', T.dTeamFail, 'warn') : '')
      + (!codesN ? '' : result.codesSaved === false ? line('warning', fill(codesN > 1 ? T.dCodesFailP : T.dCodesFail, { n: codesN }), 'warn', codeSync ? '<button type="button" class="ks-btn ghost sm" data-ks-retry-codes>' + icon('refresh', 16) + t('retryCodes') + '</button>' : '')
        : result.codesSaved ? '' : line('key', fill(codesN > 1 ? T.dCodesLocalP : T.dCodesLocal, { n: codesN })))
      + line('tune', fill(isPreview() ? T.pvWork : T.dWork, { trade: tradeLabel(S.typeId) }))
      + (files.catalog ? line('upload', catalogCount() ? fill(catalogCount() > 1 ? T.dImportN : T.dImport1, { n: catalogCount() }) : T.dImport, '', importBtn('catalog', T)) : '')
      + (files.history.length ? line('history', fill(files.history.length > 1 ? T.dHistoryN : T.dHistory1, { n: files.history.length }), '', importBtn('history', T)) : '')
      + (s.importHelp ? line('campaign', T.dHelp) : '');
  }
  /* Le cœur du résultat, en grand : qui est dans Équipe, les codes, la salle. */
  function doneStats(T) {
    var people = result.teamImportFailed ? 1 : S.pins.length, codesN = codes().length, s = setup();
    var third = family() === 'food' && Number(s.tables) > 0 ? [Number(s.tables), T.statTables] : [modules().length, T.toolsP.replace('{n}', '').trim()];
    var tile = function (num, label, cls) { return '<div class="ks-stat' + (cls ? ' ' + cls : '') + '"><b>' + (cls === 'warn' ? icon('warning', 22) : '') + esc(String(num)) + '</b><span>' + esc(label) + '</span></div>'; };
    return '<div class="ks-stats">' + tile(people, isPreview() ? T.pvPeople : T.statPeople)
      + tile(codesN, isPreview() ? T.pvCodes : result.codesSaved === false ? T.statCodesOff : T.statCodes, result.codesSaved === false ? 'warn' : '')
      + tile(third[0], third[1]) + '</div>';
  }
  /* Combien de lignes d'articles le fichier porte (lu à l'import, sans rien écrire). */
  function catalogCount() { return files.catalogInfo && files.catalogInfo.rows > 0 ? files.catalogInfo.rows : 0; }
  function importBtn(kind, T) {
    if (isPreview()) return '';
    var done = imported[kind];
    return '<button type="button" class="ks-btn ' + (done ? 'done' : 'ghost') + ' sm" data-ks-import="' + kind + '"' + (done ? ' disabled' : '') + '>' + icon(done ? 'check' : kind === 'history' ? 'history' : 'upload', 16) + esc(done ? T.imported : kind === 'history' ? T.importHistory : T.importCatalog) + '</button>';
  }
  /* Renvoie au serveur exactement la liste refusée ; l'écran suit sa réponse. */
  function retryCodes(btn) {
    var conf = window.KiwiConfig;
    if (!codeSync || !conf || !conf.syncPins) return;
    btn.disabled = true;
    Promise.resolve(conf.syncPins(codeSync.pins, codeSync.opts)).then(function (ok) { result.codesSaved = ok === true; }, function () { result.codesSaved = false; })
      .then(function () { showDone(); });
  }
  function showDone() {
    phase = 'done';
    var T = tx(), name = firstName(), s = setup();
    var lines = doneLines(T, s);
    /* Une chose restée en route (codes refusés, équipe non remplie) : l'écran
       ne fête pas, il dit « presque » et montre quoi faire. */
    var partial = result.codesSaved === false || !!result.teamImportFailed;
    var crew = S.pins.length > 1 && !result.teamImportFailed && !isPreview();
    root.querySelector('[data-ks-main]').innerHTML = '<div class="ks-done' + (partial ? ' partial' : '') + '"><div class="ks-done-mark" aria-hidden="true">' + icon(partial ? 'warning' : 'check', 34) + '</div>'
      + '<h1 class="ks-h">' + (partial ? (name ? t('almostTitle', { name: name }) : t('almostTitleAnon')) : (S.bizName ? (name ? t('doneTitleBiz', { name: name, biz: S.bizName }) : t('doneTitleBizAnon', { biz: S.bizName })) : name ? t('doneTitle', { name: name }) : t('doneTitleAnon'))) + '</h1><p class="ks-sub">' + t(isPreview() ? 'previewDone' : partial ? 'almostSub' : 'doneSub') + '</p>'
      + doneStats(T) + '<ul class="ks-results">' + lines + '</ul>'
      + '<div class="ks-foot end">' + (crew ? '<button type="button" class="ks-btn ghost" data-ks-see-team>' + icon('group', 18) + t('seeTeam') + '</button>' : '')
      + (isPreview() ? '<button type="button" class="ks-btn ghost" data-ks-again>' + icon('refresh', 18) + t('previewAgain') + '</button>'
        + '<button type="button" class="ks-btn primary" data-ks-enter>' + t('previewLeave') + icon('arrow_forward', 18) + '</button>'
        : '<button type="button" class="ks-btn primary" data-ks-enter>' + t('enter') + icon('arrow_forward', 18) + '</button>') + '</div></div>';
    softRender();
    var b = root.querySelector('[data-ks-enter]'); if (b) b.focus();
  }
  function enter(then) {
    if (isPreview()) { if (opts0.leave) opts0.leave(); return; }
    var el = root; root = null;
    if (el) { el.classList.add('out'); setTimeout(function () { el.remove(); }, 320); }
    document.documentElement.style.overflow = '';
    try { kit.enter(); } catch (_) {}   // ferme aussi l'assistant classique masqué
    try { kit.done(); } catch (_) {}
    if (onClose) { var f = onClose; onClose = null; f(); }
    if (then) setTimeout(then, 360);
  }
  /* Vérifier soi-même : Équipe s'ouvre avec les noms, postes et codes créés. */
  function seeTeam() {
    var h = window.Kiwi && window.Kiwi.handlers;
    enter(function () { try { if (h && h['nav-equipe']) h['nav-equipe'](); } catch (_) {} });
  }

  /* ── Événements ─────────────────────────────────────────────────────── */
  function onClick(e) {
    var t = e.target.closest('button, [data-ks-drop]');
    if (!t || !root.contains(t)) return;
    var d = t.dataset;
    if (d.ksNext != null) { var p = problem(STEPS[at]); if (p) { flash(p); return; } if (at === STEPS.length - 1) create(); else go(at + 1); return; }
    if (d.ksBack != null) { go(at - 1); return; }
    if (d.ksAgain != null) { location.reload(); return; }
    if (d.ksJump != null) { go(+d.ksJump); return; }
    if (d.ksRetryCodes != null) { retryCodes(t); return; }
    /* Téléphone : la pastille ouvre l'espace en entier, par-dessus les questions. */
    if (d.ksPulse != null || d.ksSheetClose != null) { var open = d.ksSheetClose != null ? false : !root.classList.contains('peek'); root.classList.toggle('peek', open); var pill = root.querySelector('[data-ks-pulse]'); if (pill) pill.setAttribute('aria-expanded', String(open)); return; }
    if (d.ksTradeAll != null) { tradesOpen = true; render('[data-ks-trade="' + S.typeId + '"]'); return; }
    if (d.ksTrade) { S.typeId = d.ksTrade; render(); return; }
    if (d.ksDec || d.ksInc) { bump(d.ksDec || d.ksInc, d.ksDec ? -1 : 1); return; }
    if (d.ksOpt) {
      var s = setup(), q = questions().find(function (x) { return x.key === d.ksOpt; });
      if (q && q.kind === 'multi') { var list = (answer(q) || []).slice(); var i = list.indexOf(d.v); if (i >= 0) list.splice(i, 1); else list.push(d.v); s[q.key] = list; }
      else s[d.ksOpt] = d.v;
      render(); return;
    }
    if (d.ksAdd != null) {
      ensureOwner();
      var job = jobs().find(function (j) { return j.role === 'staff'; }) || jobs()[0];
      S.pins.push({ role: job.role, title: job.id, name: '', code: D.makeCode(codes()) });
      shownRow[S.pins.length - 1] = true;   /* lisible pendant la saisie ; masqué en quittant l'étape */
      render('[data-ks-pin-name="' + (S.pins.length - 1) + '"]'); return;
    }
    if (d.ksRm) { S.pins.splice(+d.ksRm, 1); shownRow = {}; render(); return; }
    if (d.ksGen) { S.pins[+d.ksGen].code = D.makeCode(codes()); shownRow[+d.ksGen] = true; render(); return; }
    /* Un seul code à vérifier : les autres restent masqués. */
    if (d.ksEye != null) {
      var row = +d.ksEye, seen = showCodes || shownRow[row];
      if (showCodes) { showCodes = false; S.pins.forEach(function (_, j) { shownRow[j] = j !== row; }); } else shownRow[row] = !seen;
      render('[data-ks-eye="' + row + '"]'); return;
    }
    if (d.ksCodes != null) { showCodes = !anyShown(); shownRow = {}; render(); return; }
    if (d.ksBefore) { setup().before = d.ksBefore; render(); return; }
    if (d.ksGoal) { var g = Array.isArray(S.goals) ? S.goals.slice() : []; var gi = g.indexOf(d.ksGoal); if (gi >= 0) g.splice(gi, 1); else g.push(d.ksGoal); S.goals = g; render(); return; }
    if (d.ksHeard) { setup().heard = setup().heard === d.ksHeard ? '' : d.ksHeard; render(); return; }
    if (d.ksPick) { var inp = root.querySelector('[data-ks-file="' + d.ksPick + '"]'); if (inp) inp.click(); return; }
    if (d.ksImport) { runImport(d.ksImport); return; }
    if (d.ksEnter != null) { enter(); return; }
    if (d.ksSeeTeam != null) { seeTeam(); return; }
  }
  function bump(key, dir) {
    var input = root.querySelector('[data-ks-num="' + key + '"]');
    var min = +input.dataset.min, max = +input.dataset.max;
    var v = Math.max(min, Math.min(max, (parseInt(input.value, 10) || 0) + dir));
    setNum(key, v); render();
  }
  function setNum(key, v) {
    if (key.indexOf('setup.') === 0) setup()[key.slice(6)] = v; else S[key] = v;
  }
  function onInput(e) {
    var el = e.target, d = el.dataset;
    el.removeAttribute('aria-invalid');
    var err = root.querySelector('[data-ks-err]'); if (err) err.textContent = '';
    if (d.ksF) { S[d.ksF] = el.value; if (d.ksF === 'ownerName') ensureOwner(); softRender(); return; }
    if (d.ksS) { setup()[d.ksS] = el.value; return; }
    if (d.ksNum) { var v = parseInt(el.value.replace(/\D/g, ''), 10); if (!isNaN(v)) setNum(d.ksNum, Math.max(+d.min, Math.min(+d.max, v))); softRender(); return; }
    if (d.ksPinName) { S.pins[+d.ksPinName].name = el.value; softRender(); var row = el.closest('.ks-member'); var ava = row && row.querySelector('.ks-ava'); if (ava) ava.textContent = (el.value.trim().split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2) || '+').toUpperCase(); return; }
    if (d.ksPinCode) { el.value = el.value.replace(/\D/g, '').slice(0, 4); S.pins[+d.ksPinCode].code = el.value; softRender(); return; }
  }
  function onChange(e) {
    var el = e.target, d = el.dataset;
    if (d.ksPinJob) { var i = +d.ksPinJob; S.pins[i].title = el.value; var j = jobs().find(function (x) { return x.id === el.value; }); S.pins[i].role = j ? j.role : 'staff'; render(); return; }
    if (d.ksHelp != null) { setup().importHelp = el.checked; softRender(); return; }
    if (d.ksFile) { take(d.ksFile, el.files ? Array.prototype.slice.call(el.files) : []); el.value = ''; }
  }
  function take(kind, list) {
    var I = window.KiwiSetupImport;
    if (!list.length || !I) return;
    if (kind === 'catalog') {
      files.catalog = list[0]; files.catalogInfo = { name: list[0].name, rows: null, columns: [], kind: I.isSheet(list[0].name) ? 'sheet' : 'text' };
      render();
      I.inspect(list[0]).then(function (info) { if (files.catalog === list[0]) { files.catalogInfo = info; render(); } });
    } else {
      list.forEach(function (f) {
        files.history.push(f);
        var slot = { name: f.name, rows: null, columns: [], kind: I.isSheet(f.name) ? 'sheet' : 'text' };
        files.historyInfo.push(slot);
        I.inspect(f).then(function (info) { Object.assign(slot, info); render(); });
      });
      render();
    }
  }
  function runImport(kind) {
    var I = window.KiwiSetupImport;
    if (!I) return;
    /* La revue d'import s'ouvre au-dessus de l'installation (Kiwi.modal). */
    var done = function () { imported[kind] = true; if (phase === 'done') showDone(); };
    if (kind === 'catalog') I.openCatalog(family() === 'food' ? 'menu' : 'boutique', files.catalog, done).catch(function () {});
    else I.openHistory(files.history.slice()).then(function () { imported.history = true; showDone(); }, function () {});
  }
  function onDrag(e) {
    var z = e.target.closest && e.target.closest('[data-ks-drop]');
    if (!z) return;
    e.preventDefault();
    if (e.type === 'dragover') z.classList.add('over');
    else if (e.type === 'dragleave') z.classList.remove('over');
    else if (e.type === 'drop') { z.classList.remove('over'); take(z.getAttribute('data-ks-drop'), e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : []); }
  }
  function onKey(e) {
    if (e.key !== 'Enter' || phase !== 'steps') return;
    var el = e.target;
    if (el.tagName === 'INPUT' && el.type !== 'checkbox') { e.preventDefault(); var b = root.querySelector('[data-ks-next]'); if (b) b.click(); }
  }

  function build() {
    root = document.createElement('div');
    root.className = 'ks-root';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', tx().brand);
    root.innerHTML = '<div class="ks-shell"><section class="ks-scroll"><header class="ks-top"><img class="ks-logo light" src="/images/kiwi-logo-ink.svg" alt="Kiwi"/><img class="ks-logo dark" src="/images/kiwi-logo.svg" alt=""/><span class="ks-trial" data-ks-trial>' + icon('visibility', 16) + '<b>' + esc(tx().previewBadge) + '</b><span>' + esc(tx().previewBadgeMore) + '</span></span><button type="button" class="ks-pulse" data-ks-pulse aria-expanded="false"></button></header><div class="ks-main" data-ks-main></div></section>'
      + '<aside class="ks-space" aria-label="' + esc(tx().rBiz) + '"><div class="ks-space-glow" aria-hidden="true"></div><button type="button" class="ks-sheet-x" data-ks-sheet-close aria-label="' + esc(tx().close) + '">' + icon('close', 20) + '</button><div data-ks-space></div></aside></div>';
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    root.addEventListener('keydown', onKey);
    ['dragover', 'dragleave', 'drop'].forEach(function (ev) { root.addEventListener(ev, onDrag); });
    document.body.appendChild(root);
    root.classList.add('in');
  }

  /* Appelé par assets/setup/studio.js une fois les fichiers chargés. */
  var onClose = null, opts0 = {};
  function isPreview() { return !!(kit && kit.preview); }
  function start(k, opts, shell, closed) {
    kit = k; S = k.state; onClose = closed || null; opts0 = opts || {};
    if (!isPreview() && !S.typeId && window.KiwiMe && window.KiwiMe.trade) S.typeId = window.KiwiMe.trade;
    /* L'assistant classique prépare trois lignes vides (gérant, deux employés).
       Ici l'équipe part du propriétaire seul : chaque personne ajoutée arrive
       avec un code. Une ligne déjà nommée ou codée (brouillon) reste. */
    if (Array.isArray(S.pins)) S.pins = S.pins.filter(function (p, i) { return i === 0 || String(p.name || '').trim() || /^\d{4}$/.test(p.code || ''); });
    /* Les réponses du métier ne passent pas par le brouillon de l'assistant
       (scellé) : elles ont leur copie sur l'appareil, reprise au rechargement. */
    if (!isPreview() && (!S.setup || !Object.keys(S.setup).length)) { try { var kept = JSON.parse(localStorage.getItem(SETUP_KEY) || 'null'); if (kept && typeof kept === 'object') S.setup = kept; } catch (_) {} }
    ensureOwner();
    phase = 'steps'; result = null; imported = {}; shownStep = ''; spaceKeys = null; tradesOpen = !S.typeId; showCodes = false; shownRow = {};
    at = opts && typeof opts.startStep === 'number' ? Math.max(0, Math.min(STEPS.length - 1, opts.startStep - 2)) : 0;
    if (shell && shell.parentNode) shell.remove();
    if (!root) build();
    root.classList.toggle('preview', isPreview());
    document.documentElement.style.overflow = 'hidden';
    render();
  }

  window.KiwiSetupStudioApp = { start: start };
})();
