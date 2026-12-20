/* Kiwi · la porte (assets/gate/gate.js)
 * Connexion, et les trois premières étapes d'un nouveau compte : le commerce,
 * la personne, l'accès. Pendant la saisie, la scène de droite compose le ticket
 * du commerce (nom, métier, ville, gérant) et montre les modules que Kiwi ouvrira
 * pour ce métier. Une fois le compte créé, les réponses partent dans le brouillon
 * de l'installation (/api/account/onboarding-draft) : l'assistant du tableau de
 * bord s'ouvre déjà rempli, on ne redemande rien.
 *
 * Aucun innerHTML de saisie : le texte tapé passe par textContent. Les mots de
 * passe ne quittent ce script que dans la requête de connexion ou d'inscription. */
(function () {
  'use strict';
  var data = {};
  try { data = JSON.parse(document.getElementById('kg-data').textContent || '{}'); } catch (_) { data = {}; }
  var lang = data.lang || 'fr';
  var T = data.t || {};
  var MSG = T.errors || {};
  var PV = T.pv || {};
  var CHIPS = T.chips || {};
  var IC = window.KiwiGateIcons || { icon: function () { return ''; } };
  var TR = window.KiwiTrades || null;
  var $ = function (id) { return document.getElementById(id); };
  var body = document.body;

  /* ── Icônes : chaque span[data-kg-icon] reçoit son tracé Material ───────── */
  function paintIcons(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('[data-kg-icon]'), function (el) {
      if (el.firstChild) return;
      el.innerHTML = IC.icon(el.getAttribute('data-kg-icon'), +el.getAttribute('data-size') || 20);
      el.style.display = 'inline-flex';
    });
  }
  paintIcons();

  /* ── Onglets ──────────────────────────────────────────────────────────── */
  var tabs = document.querySelector('.tabs');
  var tLogin = $('tab-login'), tSignup = $('tab-signup');
  var fLogin = $('form-login'), fSignup = $('form-signup');
  var scene = $('kg-scene');
  function setMode(m) {
    var login = m === 'login';
    hideAllPw();
    tabs.setAttribute('data-mode', m);
    body.setAttribute('data-mode', m);
    if (scene) scene.setAttribute('data-mode', m);
    fLogin.classList.toggle('hidden', !login);
    fSignup.classList.toggle('hidden', login);
    tLogin.setAttribute('aria-selected', login ? 'true' : 'false');
    tSignup.setAttribute('aria-selected', login ? 'false' : 'true');
    render();
  }

  /* ── Œil des mots de passe ───────────────────────────────────────────── */
  var pwToggles = Array.prototype.slice.call(document.querySelectorAll('.pw-toggle'));
  function showPw(btn, on) {
    var input = $(btn.getAttribute('aria-controls'));
    if (!input) return;
    var a = input.selectionStart, b = input.selectionEnd;
    input.type = on ? 'text' : 'password';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? T.hidePassword : T.showPassword);
    var slot = btn.querySelector('[data-kg-icon]');
    if (slot) { slot.setAttribute('data-kg-icon', on ? 'visibility_off' : 'visibility'); slot.innerHTML = ''; paintIcons(btn); }
    if (document.activeElement === input && a != null) { try { input.setSelectionRange(a, b); } catch (_) {} }
  }
  function hideAllPw() { pwToggles.forEach(function (btn) { showPw(btn, false); }); }
  pwToggles.forEach(function (btn) {
    btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    btn.addEventListener('click', function () { showPw(btn, btn.getAttribute('aria-pressed') !== 'true'); });
  });
  tLogin.addEventListener('click', function () { setMode('login'); });
  tSignup.addEventListener('click', function () { setMode('signup'); });

  var requested = new URLSearchParams(location.search);
  function fail(code) { return MSG[code] || MSG.fallback; }
  function val(id) { var el = $(id); return el ? el.value : ''; }

  /* ── Requêtes ─────────────────────────────────────────────────────────── */
  function busy(btn, on) { btn.disabled = !!on; if (on) btn.setAttribute('data-busy', '1'); else btn.removeAttribute('data-busy'); }
  function post(u, payload, errEl, btn, done) {
    errEl.textContent = '';
    busy(btn, true);
    fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(payload) })
      .then(function (r) {
        if (r.ok) { done(); return; }
        return r.json().then(function (j) {
          if (j && (j.error === 'totp-required' || j.error === 'bad-code')) { var z = $('li-2fa'); if (z) { z.style.display = ''; $('li-code').focus(); } }
          errEl.textContent = (j && j.reason && MSG[j.reason]) || fail(j && j.error);
          busy(btn, false);
          if (u === '/auth/signup' && j) backToFieldOf(j.error);
        }, function () { errEl.textContent = fail(); busy(btn, false); });
      })
      .catch(function () { errEl.textContent = MSG.network; busy(btn, false); });
  }

  /* Connexion. Un lien de vue (assets/view-link.js, « #/finance?r=trenteJours »)
   * reçu avant la connexion survit : seule cette forme stricte est gardée. */
  fLogin.addEventListener('submit', function (e) {
    e.preventDefault();
    hideAllPw();
    var view = /^[/]dashboard/.test(location.pathname) && new RegExp('^#/[a-z][a-z0-9-]{1,30}([?]r=[a-zA-Z]{2,20})?$').test(location.hash) ? location.hash : '';
    post('/auth/login', { email: val('li-email'), password: val('li-pass'), code: val('li-code') },
      $('li-err'), fLogin.querySelector('.go'), function () { location.assign(((data.next && data.next.login) || '/dashboard?lang=' + lang) + view); });
  });

  /* ── Inscription en trois étapes ─────────────────────────────────────── */
  var step = 1;
  var steps = Array.prototype.slice.call(fSignup.querySelectorAll('.kg-step'));
  var back = $('su-back');
  var goSignup = fSignup.querySelector('.go');
  var goLabel = goSignup.querySelector('.go-label');
  var suErr = $('su-err');
  function showStep(n, focus) {
    step = n;
    fSignup.setAttribute('data-step', String(n));
    steps.forEach(function (s) { s.hidden = +s.getAttribute('data-step') !== n; });
    back.hidden = n === 1;
    goLabel.textContent = n === 3 ? T.create : T.next;
    var lbl = $('su-step-label'); if (lbl) lbl.textContent = String(T.stepOf || '').replace('{n}', n);
    suErr.textContent = '';
    if (focus !== false) {
      var first = steps[n - 1] && steps[n - 1].querySelector('input:not([type=hidden])');
      /* Pas de vol de focus : si la personne a déjà cliqué dans l'étape
         (un autre champ, l'œil du mot de passe), on la laisse où elle est. */
      var box = steps[n - 1];
      if (first && !first.value) setTimeout(function () { if (box && box.contains(document.activeElement)) return; try { first.focus({ preventScroll: true }); } catch (_) {} }, 60);
    }
    render();
  }
  back.addEventListener('click', function () { if (step > 1) showStep(step - 1); });

  function invalid(id, code) {
    var el = $(id);
    suErr.textContent = fail(code);
    if (el) { el.setAttribute('aria-invalid', 'true'); try { el.focus(); } catch (_) {} }
    return false;
  }
  fSignup.addEventListener('input', function (e) { if (e.target && e.target.removeAttribute) e.target.removeAttribute('aria-invalid'); suErr.textContent = ''; });
  function checkStep(n) {
    if (n === 1) {
      if (!val('su-biz').trim()) return invalid('su-biz', 'business');
      if (!val('su-trade')) { suErr.textContent = T.tradeHint; var b = document.querySelector('.kg-trade'); if (b) b.focus(); return false; }
    }
    if (n === 2) {
      if (!val('su-name').trim()) return invalid('su-name', 'name');
      if (window.KiwiPhone ? !window.KiwiPhone.valid(val('su-phone')) : val('su-phone').replace(/\D/g, '').length < 9) return invalid('su-phone', 'phone');
    }
    if (n === 3) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('su-email').trim())) return invalid('su-email', 'email');
      if (val('su-pass').length < 10) return invalid('su-pass', 'short');
    }
    return true;
  }
  /* Le serveur a refusé un champ : on revient à l'étape qui le porte. */
  function backToFieldOf(code) {
    var at = { business: 1, taken: 1, name: 2, phone: 2, email: 3, exists: 3, weak: 3, short: 3 }[code];
    if (at && at !== step) { var msg = suErr.textContent; showStep(at); suErr.textContent = msg; }
  }

  fSignup.addEventListener('submit', function (e) {
    e.preventDefault();
    hideAllPw();
    if (!checkStep(step)) return;
    if (step < 3) { showStep(step + 1); return; }
    var trade = val('su-trade');
    var city = val('su-city').trim().slice(0, 60);
    var payload = {
      plan: requested.get('plan'), period: requested.get('period'),
      name: val('su-name'), business: val('su-biz'), email: val('su-email'),
      phone: val('su-phone'), password: val('su-pass'), trade: trade, city: city,
    };
    goLabel.textContent = T.creating;
    post('/auth/signup', payload, suErr, goSignup, function () {
      goLabel.textContent = T.created;
      seedDraft(trade, city).then(function () {
        location.assign((data.next && data.next.signup) || '/dashboard?onboarding=1&lang=' + lang);
      });
    });
    if (!goSignup.disabled) goLabel.textContent = T.create;
  });

  /* L'installation du tableau de bord lit ce brouillon (assets/onboarding.js
   * open() › draft.restore) : le prénom, le commerce, le métier et la ville y
   * sont déjà. Jamais bloquant : au pire l'assistant reprend les champs du compte. */
  function seedDraft(trade, city) {
    var first = String(val('su-name') || '').trim().split(/\s+/)[0] || '';
    var timeout = new Promise(function (res) { setTimeout(res, 2500); });
    var work = fetch('/api/account/onboarding-draft', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.account) return;
        return fetch('/api/account/onboarding-draft', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-Kiwi-Draft-Account': j.account },
          body: JSON.stringify({ revision: Date.now(), step: 0, ownerName: first.slice(0, 24), bizName: val('su-biz').trim().slice(0, 40), typeId: trade, city: city, venueCount: 1, goals: [], pins: [] }),
        });
      })
      .catch(function () {});
    return Promise.race([work, timeout]);
  }

  /* ── Grille des métiers ───────────────────────────────────────────────── */
  var TRADE_ICON = {
    restaurant: 'restaurant', cafe: 'local_cafe', fastfood: 'lunch_dining', bakery: 'bakery_dining', pizzeria: 'local_pizza',
    traiteur: 'soup_kitchen', foodtruck: 'local_shipping', boutique: 'checkroom', epicerie: 'local_grocery_store',
    pharmacie: 'local_pharmacy', librairie: 'menu_book', fleuriste: 'local_florist', maison: 'chair', pressing: 'local_laundry_service',
    autre: 'storefront', spa: 'spa', coiffure: 'content_cut', sport: 'fitness_center', hotel: 'hotel',
  };
  function tradeIcon(id, size) {
    var name = TRADE_ICON[id] || 'storefront';
    if (IC.has && IC.has(name)) return IC.icon(name, size);
    var t = TR && TR.get && TR.get(id);
    if (t && t.icon) return String(t.icon).replace('<svg', '<svg width="' + size + '" height="' + size + '" class="kg-i"');
    return IC.icon('storefront', size);
  }
  function tradeLabel(id) { return TR && TR.label ? TR.label(id) : id; }
  function family(id) {
    var t = TR && TR.get && TR.get(id);
    var g = t && t.group;
    return g === 'food' || g === 'retail' || g === 'care' || g === 'stay' ? g : (id ? 'retail' : 'none');
  }
  var tradesEl = $('su-trades');
  var tradeInput = $('su-trade');
  function pick(id) {
    tradeInput.value = id;
    Array.prototype.forEach.call(tradesEl.querySelectorAll('[data-trade]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-trade') === id ? 'true' : 'false');
    });
    suErr.textContent = '';
    var icon = $('pv-icon');
    if (icon) { icon.classList.remove('pop'); void icon.offsetWidth; icon.classList.add('pop'); setTimeout(function () { icon.classList.remove('pop'); }, 420); }
    render();
  }
  function buildTrades() {
    if (!tradesEl) return;
    var list = TR && TR.all ? TR.all() : [];
    var primary = list.filter(function (t) { return t.primary; }).slice(0, 5);
    var rest = list.filter(function (t) { return primary.indexOf(t) < 0; });
    tradesEl.textContent = '';
    primary.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'kg-trade'; b.setAttribute('data-trade', t.id); b.setAttribute('aria-pressed', 'false');
      var i = document.createElement('span'); i.className = 'kg-ti'; i.innerHTML = tradeIcon(t.id, 20);
      var l = document.createElement('span'); l.textContent = tradeLabel(t.id);
      b.appendChild(i); b.appendChild(l);
      b.addEventListener('click', function () { pick(t.id); });
      tradesEl.appendChild(b);
    });
    var more = document.createElement('button');
    more.type = 'button'; more.className = 'kg-trade more'; more.setAttribute('aria-expanded', 'false');
    more.textContent = T.moreTrades;
    tradesEl.appendChild(more);
    var drawer = document.createElement('div');
    drawer.className = 'kg-trades-more'; drawer.hidden = true;
    rest.forEach(function (t) {
      var c = document.createElement('button');
      c.type = 'button'; c.className = 'kg-chip'; c.setAttribute('data-trade', t.id); c.setAttribute('aria-pressed', 'false');
      c.innerHTML = tradeIcon(t.id, 18);
      c.appendChild(document.createTextNode(tradeLabel(t.id)));
      c.addEventListener('click', function () { pick(t.id); });
      drawer.appendChild(c);
    });
    tradesEl.appendChild(drawer);
    more.addEventListener('click', function () {
      var open = drawer.hidden;
      drawer.hidden = !open;
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
      more.textContent = open ? T.lessTrades : T.moreTrades;
    });
  }
  buildTrades();

  /* ── La scène : le ticket du commerce ─────────────────────────────────── */
  var CHIP_ICONS = {
    food: ['table_restaurant', 'soup_kitchen', 'menu_book'],
    retail: ['category', 'barcode_scanner', 'inventory_2'],
    care: ['calendar_month', 'content_cut', 'favorite'],
    stay: ['bed', 'room_service', 'cleaning_services'],
    none: ['monitoring', 'group', 'inventory_2'],
  };
  var lastChips = '';
  function row(rows, k, v, mono) {
    var r = document.createElement('div'); r.className = 'kg-row';
    var a = document.createElement('span'); a.textContent = k;
    var b = document.createElement('b'); b.textContent = v; if (mono) b.className = 'mono';
    r.appendChild(a); r.appendChild(b); rows.appendChild(r);
  }
  function today() {
    try { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()); }
    catch (_) { return ''; }
  }
  var rendered = '';
  function render() {
    if (!scene) return;
    var signup = !fSignup.classList.contains('hidden');
    var trade = val('su-trade');
    var fam = signup ? family(trade) : 'none';
    var biz = signup ? val('su-biz').trim() : '';
    var city = signup ? val('su-city').trim() : '';
    var owner = signup ? val('su-name').trim() : '';
    var key = [signup, trade, biz, city, owner].join('|');
    if (key === rendered) return;
    rendered = key;
    scene.setAttribute('data-family', fam);
    $('pv-name').textContent = signup ? (biz || PV.yourBiz) : PV.brand;
    $('pv-sub').textContent = signup ? (city || PV.city) : PV.waiting;
    $('pv-live').textContent = PV.live;
    /* Téléphone : les puces sont cachées, la première dit sous le nom ce que Kiwi ouvre pour ce métier. */
    $('pv-cap').textContent = signup && trade ? ((CHIPS[fam] || [])[0] || '') : '';
    $('pv-icon').innerHTML = signup && trade ? tradeIcon(trade, 24) : IC.icon('point_of_sale', 24);
    var rows = $('pv-rows'); rows.textContent = '';
    if (signup) {
      row(rows, PV.opening, today());
      row(rows, PV.manager, owner || '·');
      row(rows, PV.till, PV.one);
      if (trade) row(rows, PV.trade, tradeLabel(trade));
    } else {
      row(rows, PV.today, today());
      row(rows, PV.sales, '0,00 MAD', true);
      row(rows, PV.till, PV.one);
    }
    $('pv-state').textContent = signup ? PV.ready : PV.welcome;
    $('pv-big').textContent = signup ? PV.zero : '·';
    var chipKey = fam + lang;
    if (chipKey !== lastChips) {
      lastChips = chipKey;
      var ul = $('pv-chips'); ul.textContent = '';
      (CHIPS[fam] || CHIPS.none || []).forEach(function (label, i) {
        var li = document.createElement('li');
        var ci = document.createElement('span'); ci.className = 'kg-ci'; ci.innerHTML = IC.icon((CHIP_ICONS[fam] || CHIP_ICONS.none)[i], 18);
        var t = document.createElement('span'); t.textContent = label;
        li.appendChild(ci); li.appendChild(t); ul.appendChild(li);
      });
    }
  }
  ['su-biz', 'su-city', 'su-name'].forEach(function (id) { var el = $(id); if (el) el.addEventListener('input', render); });

  /* ── Force du mot de passe ───────────────────────────────────────────── */
  var suPass = $('su-pass');
  var suHint = fSignup.querySelector('.kg-meter + .hint');
  var meter = fSignup.querySelector('.kg-meter');
  var STR = T.strength || {};
  if (suPass && suHint) {
    suPass.addEventListener('input', function () {
      var v = suPass.value || '';
      if (!v) { suHint.textContent = T.passwordHint; if (meter) meter.removeAttribute('data-level'); return; }
      if (v.length < 10) { suHint.textContent = MSG.short + ' · ' + STR.weak; if (meter) meter.setAttribute('data-level', '1'); return; }
      var variety = 0;
      if (/[a-z]/.test(v)) variety++;
      if (/[A-Z]/.test(v)) variety++;
      if (/[0-9]/.test(v)) variety++;
      if (/[^a-zA-Z0-9]|\s/.test(v)) variety++;
      var strong = v.length >= 16 || (v.length >= 12 && variety >= 2) || (v.length >= 10 && variety >= 3);
      suHint.textContent = STR.label + ' : ' + (strong ? STR.strong : STR.medium);
      if (meter) meter.setAttribute('data-level', strong ? '3' : '2');
    });
  }

  /* ── Entrée opérateur : appui long (~1,4 s) sur le logo ─────────────── */
  var mark = $('brand-mark');
  var opForm = $('op-form');
  if (mark && opForm) {
    var hold = null;
    var reveal = function () { opForm.hidden = false; var i = opForm.querySelector('input'); if (i) i.focus(); };
    var cancel = function () { if (hold) { clearTimeout(hold); hold = null; } };
    var start = function () { cancel(); hold = setTimeout(reveal, 1400); };
    mark.addEventListener('mousedown', start);
    mark.addEventListener('touchstart', start, { passive: true });
    ['mouseup', 'mouseleave', 'touchend', 'touchcancel'].forEach(function (ev) { mark.addEventListener(ev, cancel); });
  }

  /* ── L'offre choisie sur le site ─────────────────────────────────────── */
  var trial = data.trial || {};
  var offerPlan = requested.get('plan');
  var rate = (trial.prices || [])[['basic', 'plus', 'pro'].indexOf(offerPlan)];
  var yearly = requested.get('period') === 'annual';
  var siteTrade = ['restaurant', 'boutique', 'epicerie', 'maison', 'hotel', 'pressing'].indexOf(requested.get('trade')) >= 0 ? requested.get('trade') : '';
  var offer = $('trial-choice');
  if (rate && offer) {
    var strong = document.createElement('b');
    strong.textContent = trial.names[offerPlan];
    var amount = document.createElement('bdi'); amount.dir = 'ltr';
    amount.textContent = String(yearly ? rate.total : rate.monthly);
    var edit = document.createElement('a');
    edit.textContent = trial.edit;
    edit.href = trial.pricing + '?period=' + (yearly ? 'annual' : 'monthly') + (siteTrade ? '&trade=' + siteTrade : '') + '#' + offerPlan;
    offer.append(trial.choice + ' · ', strong, ' · ', amount, ' ' + trial.tax + ' ' + (yearly ? trial.annual : trial.per) + ' ', edit);
    offer.hidden = false;
  }
  var callLink = document.querySelector('#wa-help a');
  if (callLink && siteTrade) callLink.href += '&trade=' + siteTrade;
  /* Un métier repris du site peut vivre derrière « Autre activité » : on l'ouvre. */
  function recall(id) {
    pick(id);
    var drawer = tradesEl.querySelector('.kg-trades-more');
    if (drawer && drawer.hidden && drawer.querySelector('[data-trade="' + id + '"]')) tradesEl.querySelector('.more').click();
  }
  if (siteTrade) recall(siteTrade);

  /* Changer de langue garde l'offre, l'onglet et ce qui est déjà tapé. Le mot de
   * passe n'est jamais gardé, et la copie s'efface dès qu'elle est relue. */
  var KEEP = ['su-biz', 'su-trade', 'su-city', 'su-name', 'su-phone', 'su-email'];
  var DRAFT = 'kiwiGateDraft';
  Array.prototype.forEach.call(document.querySelectorAll('.auth-langs a'), function (a) {
    a.addEventListener('click', function () {
      var to = new URL(a.href);
      ['plan', 'period', 'trade'].forEach(function (k) { if (requested.get(k)) to.searchParams.set(k, requested.get(k)); });
      to.searchParams.set('mode', tabs.getAttribute('data-mode'));
      a.href = to.pathname + to.search + location.hash;
      var kept = { step: step };
      KEEP.forEach(function (id) { kept[id] = val(id); });
      try { sessionStorage.setItem(DRAFT, JSON.stringify(kept)); } catch (_) {}
    });
  });

  /* Un lien de tarif (?plan=pro) ouvre directement l'inscription. */
  if (['basic', 'plus', 'pro', 'ultra', 'ultimate'].indexOf(requested.get('plan')) >= 0) setMode('signup');
  else setMode('login');
  if (requested.get('mode') === 'signup' || requested.get('mode') === 'login') setMode(requested.get('mode'));
  showStep(1, false);
  try {
    var kept = JSON.parse(sessionStorage.getItem(DRAFT) || 'null');
    sessionStorage.removeItem(DRAFT);
    if (kept) {
      KEEP.forEach(function (id) { if (kept[id] && id !== 'su-trade') $(id).value = kept[id]; });
      if (kept['su-trade']) recall(kept['su-trade']);
      showStep(Math.min(3, Math.max(1, +kept.step || 1)), false);
    }
  } catch (_) {}
})();
