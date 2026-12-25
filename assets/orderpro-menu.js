/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · assets/orderpro-menu.js · what the QR page (kiwi-order.html) gave a
 * guest and OrderPro.html did not (spec §21.1, stage 3c: one guest-ordering
 * app). Loaded synchronously before OrderPro's own script. What only some
 * stores need is fetched by configure(), from the URLs in OrderPro's
 * <template id="orderpro-lazy">: hours.js when the store publishes opening
 * hours, menu-i18n.js and order-ui-langs.js when it publishes a language
 * beyond FR, AR and EN. A store with neither loads none of the three
 * (about 28 KB gzip, §19's guest budget).
 *
 *   KiwiOrderMenu.strings(I18N)     adds this file's keys to fr/en/ar (the
 *                                   page's own keys win) and one dictionary
 *                                   per order-ui-langs language, over EN
 *   KiwiOrderMenu.configure(res)    the languages this store publishes
 *                                   (/api/menu: menuLangs, menu), its hours
 *                                   and zone; a promise of the language list,
 *                                   once what the store needs has loaded
 *   KiwiOrderMenu.need(name)        loads one helper from the template (hours,
 *                                   menu-i18n, ui-langs, demo, guest); a promise
 *   KiwiOrderMenu.langs(), pick(saved), asLang(l), rtl(l), picker(current)
 *   KiwiOrderMenu.tr(entity, lang)  { name, desc } in that language, the
 *                                   merchant's text when stale or missing
 *   KiwiOrderMenu.closed(), renderClosed(t, lang)
 *                                   the opening-hours banner (#kh-closed)
 *   KiwiOrderMenu.setOrdering(on, t), ordering(), blocked()
 *                                   a menu to browse when Order Pro is off
 *   KiwiOrderMenu.infoButton(item, name, t), nutritionDetail(item, t)
 *                                   the tile's "i" (none without facts), the sheet's facts
 *
 * Nothing here decides an order: the server refuses one outside the hours
 * (functions/api/order) and without Order Pro (403 orderpro-off). These
 * only tell the guest before they try.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var doc = root.document;
  var M = function () { return root.KiwiMenuI18n || null; };

  var STR = {
    fr: {
      closed_now: 'Fermé en ce moment',
      closed_why: "Nous n'acceptons pas de commande en dehors des heures d'ouverture.",
      lang_choose: 'Langue',
      ordering_off_note: "Carte à consulter : la commande depuis le téléphone n'est pas activée ici. Commandez au comptoir.",
      dish_about: 'Description',
      pack_kicker: 'Pack',
      nutrition_title: 'Valeurs nutritionnelles',
      nutrition_indicative: 'Valeurs indicatives par portion, hors options',
      nutrition_allergens: 'Allergènes',
      nutrition_none: 'Aucun allergène déclaré',
      nutrient_energy: 'Énergie', nutrient_protein: 'Protéines', nutrient_carbs: 'Glucides',
      nutrient_fat: 'Lipides', nutrient_sugars: 'Sucres', nutrient_salt: 'Sel',
      allergen_gluten: 'Gluten', allergen_crustaces: 'Crustacés', allergen_oeufs: 'Œufs', allergen_poissons: 'Poissons',
      allergen_arachides: 'Arachides', allergen_soja: 'Soja', allergen_lait: 'Lait', allergen_fruits_a_coque: 'Fruits à coque',
      allergen_celeri: 'Céleri', allergen_moutarde: 'Moutarde', allergen_sesame: 'Sésame', allergen_sulfites: 'Sulfites',
      allergen_lupin: 'Lupin', allergen_mollusques: 'Mollusques'
    },
    en: {
      closed_now: 'Closed right now',
      closed_why: "We don't take orders outside opening hours.",
      lang_choose: 'Language',
      ordering_off_note: "Menu for browsing: ordering from your phone isn't enabled here. Please order at the counter.",
      dish_about: 'Description',
      pack_kicker: 'Pack',
      nutrition_title: 'Nutrition facts',
      nutrition_indicative: 'Indicative values per portion, excluding options',
      nutrition_allergens: 'Allergens',
      nutrition_none: 'No declared allergens',
      nutrient_energy: 'Energy', nutrient_protein: 'Protein', nutrient_carbs: 'Carbohydrate',
      nutrient_fat: 'Fat', nutrient_sugars: 'Sugars', nutrient_salt: 'Salt',
      allergen_gluten: 'Gluten', allergen_crustaces: 'Crustaceans', allergen_oeufs: 'Eggs', allergen_poissons: 'Fish',
      allergen_arachides: 'Peanuts', allergen_soja: 'Soy', allergen_lait: 'Milk', allergen_fruits_a_coque: 'Nuts',
      allergen_celeri: 'Celery', allergen_moutarde: 'Mustard', allergen_sesame: 'Sesame', allergen_sulfites: 'Sulphites',
      allergen_lupin: 'Lupin', allergen_mollusques: 'Molluscs'
    },
    ar: {
      closed_now: 'مغلق حاليًا',
      closed_why: 'لا نقبل الطلبات خارج ساعات العمل.',
      lang_choose: 'اللغة',
      ordering_off_note: 'القائمة للاطلاع فقط: الطلب بالتلفون ماشي مفعل هنا. طلب من الكونطوار.',
      dish_about: 'الوصف',
      pack_kicker: 'باك',
      nutrition_title: 'القيم الغذائية',
      nutrition_indicative: 'قيم تقريبية لكل حصة، بدون الخيارات',
      nutrition_allergens: 'مسببات الحساسية',
      nutrition_none: 'لا توجد مسببات حساسية مصرح بها',
      nutrient_energy: 'الطاقة', nutrient_protein: 'البروتين', nutrient_carbs: 'الكربوهيدرات',
      nutrient_fat: 'الدهون', nutrient_sugars: 'السكريات', nutrient_salt: 'الملح',
      allergen_gluten: 'الغلوتين', allergen_crustaces: 'القشريات', allergen_oeufs: 'البيض', allergen_poissons: 'السمك',
      allergen_arachides: 'الفول السوداني', allergen_soja: 'الصويا', allergen_lait: 'الحليب', allergen_fruits_a_coque: 'المكسرات',
      allergen_celeri: 'الكرفس', allergen_moutarde: 'الخردل', allergen_sesame: 'السمسم', allergen_sulfites: 'الكبريتيت',
      allergen_lupin: 'الترمس', allergen_mollusques: 'الرخويات'
    }
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var I18N_REF = null;
  function strings(I18N) {
    I18N_REF = I18N;
    /* In place: other files (orderpro-guest.js) add their own lines to these
       same dictionaries. The page's own keys win. */
    Object.keys(STR).forEach(function (l) {
      var d = I18N[l] || (I18N[l] = {});
      Object.keys(STR[l]).forEach(function (k) { if (!(k in d)) d[k] = STR[l][k]; });
    });
    var extra = root.KiwiOrderUiLangs || {};
    Object.keys(extra).forEach(function (l) {
      if (!I18N[l]) I18N[l] = Object.assign({}, I18N.en, extra[l]);
    });
    return I18N;
  }

  /* ── languages ───────────────────────────────────────────────────────── */
  var CORE = ['fr', 'ar', 'en'];
  var list = CORE.slice();
  function asLang(l) { var m = M(); return m ? m.asLang(l) : (CORE.indexOf(l) >= 0 ? l : ''); }
  function rtl(l) { var m = M(); return m ? !!m.rtl(l) : l === 'ar'; }
  function pick(saved) {
    var s = asLang(saved || '');
    if (s && list.indexOf(s) >= 0) return s;
    var m = M();
    var nav = root.navigator ? (root.navigator.languages || [root.navigator.language]) : [];
    var a = m ? m.autoPick(list, nav) : '';
    /* Without menu-i18n.js (a store with the three only): the browser's
       first language the store has, by its primary subtag. */
    if (!a) {
      for (var i = 0; i < nav.length && !a; i++) {
        var p = String(nav[i] || '').toLowerCase().split('-')[0];
        if (list.indexOf(p) >= 0) a = p;
      }
    }
    return a && list.indexOf(a) >= 0 ? a : (list.indexOf('fr') >= 0 ? 'fr' : list[0]);
  }
  /* The floating picker keeps OrderPro's short labels; each button names its
     language in full for a screen reader. */
  var SHORT = { ar: 'د', he: 'ע', 'zh-Hans': '简', 'zh-Hant': '繁', ja: '日', ko: '한', hi: 'हि', el: 'ΕΛ', ru: 'РУ', uk: 'УК' };
  function picker(current) {
    var m = M();
    var names = (m && m.NAMES) || { fr: 'Français', ar: 'الدارجة', en: 'English' };
    var host = doc.getElementById('lang-picker');
    if (!host) return;
    /* Shown in the reading order of the shipped picker (د · EN · FR) when the
       store keeps the three; the rest follow in the store's order. */
    var order = list.slice().sort(function (a, b) {
      var ia = ['ar', 'en', 'fr'].indexOf(a), ib = ['ar', 'en', 'fr'].indexOf(b);
      return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
    });
    /* The 2027 skin (kiwiSkin2027:ordering) folds them under a globe (§13). */
    var globe = doc.documentElement.getAttribute('data-skin-2027') === 'ordering';
    host.innerHTML = (globe ? '<button class="lang-globe" type="button" aria-expanded="false" aria-label="' +
      esc((STR[current] || STR.en).lang_choose) + '"><i data-icon="language"></i></button>' : '') + order.map(function (l) {
      var label = SHORT[l] || String(l).split('-')[0].toUpperCase();
      /* Le nom dit la langue en entier ET contient ce que la touche montre
         (« English, EN ») : qui pilote à la voix dit « EN » (WCAG 2.5.3). Un
         seul signe (د, 日) ne se prononce pas, il n'est pas répété. */
      var spoken = (names[l] || l) + (label.length > 1 && label !== (names[l] || l) ? ', ' + label : '');
      return '<button class="lang-btn' + (l === current ? ' is-active' : '') + '" type="button" data-lang="' + esc(l) +
        '" lang="' + esc(l) + '" aria-label="' + esc(spoken) + '" aria-pressed="' + (l === current) + '">' + esc(label) + '</button>';
    }).join('');
    host.classList.toggle('is-many', order.length > 3 && !globe);
    host.classList.toggle('is-globe', globe);
    if (globe) host.onclick = function (e) {
      var open = !!e.target.closest('.lang-globe') && !host.classList.contains('is-open');
      host.classList.toggle('is-open', open);
      host.firstChild.setAttribute('aria-expanded', String(open));
    };
    /* The header keeps the picker's width free, so a long name or five
       languages never put the store's name under the keys. */
    try { doc.documentElement.style.setProperty('--lang-picker-w', host.offsetWidth + 'px'); } catch (_) {}
  }
  function tr(e, l) {
    var m = M();
    if (!m || !e) return null;
    return { name: m.name(e, l), desc: m.desc(e, l) };
  }

  /* ── packs ───────────────────────────────────────────────────────────── */
  /* « Brunch it » on La Béné: the dish sheet asks the dish's options, then its
     packs, and the steps of a pack only once it is ticked. Same rule as the
     server that prices the order (functions/api/_rules-packs.js). */
  /* GENERATED SHARED KiwiPacks BEGIN */
  /* Copy of functions/api/_rules-packs.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiPacks = (function () {
    /* Les packs (Browse, 21 déc. 2026). « Brunch it » à +50 DH sur La Béné,
     * Dolce Vita, El Croissant : le client coche le pack, puis choisit une
     * boisson chaude, une boisson froide et un yaourt, chacun un vrai article de
     * la carte. Sans le pack, ces trois questions n'existent pas.
     *
     * Ce n'est ni une option (qui change le plat) ni une formule (un menu vendu
     * seul) : c'est un menu qu'on ajoute à un plat. Il se range pourtant dans la
     * bibliothèque des options (`menu.opts`), pour que tout ce qui lit déjà les
     * options le lise sans rien changer : le prix une fois par plat
     * (`group.price`), le poste du choix qui est un article (la boisson part au
     * bar), son stock et son coût (`opt:<id du choix>`), ses traductions.
     *
     * · le pack : `{ pack: true, price, steps: [ids], choices: [un seul choix] }`.
     *   Son unique choix est la case « je prends le pack » ;
     * · une étape : un groupe ordinaire `{ packOf: <id du pack>, choices }`, un
     *   seul choix, obligatoire. Aucun plat ne la porte directement ;
     * · un plat porte ses packs dans `item.packs`, pas dans `item.opts` : une
     *   caisse d'avant les packs ne les voit donc pas du tout, au lieu de vendre
     *   « Brunch it » sans demander les boissons.
     *
     * Une règle, quatre lecteurs : la caisse, l'app serveur, OrderPro et le
     * serveur qui vérifie la commande (order/_guest-pricing.js). */
    const key = (v) => String(v == null ? '' : v);
    const list = (v) => (Array.isArray(v) ? v : []);

    const PACK_STEPS_MAX = 6;
    const isPack = (group) => !!(group && group.pack === true);
    const isPackStep = (group) => !!(group && group.pack !== true && group.packOf);

    /* Les étapes d'un pack, dans son ordre. Une étape supprimée ou qui appartient
     * à un autre pack ne compte pas. */
    function packStepsOf(pack, library) {
      if (!isPack(pack)) return [];
      const lib = list(library);
      const seen = new Set();
      const out = [];
      list(pack.steps).slice(0, PACK_STEPS_MAX).forEach((id) => {
        const step = lib.find((g) => g && key(g.id) === key(id));
        if (!isPackStep(step) || key(step.packOf) !== key(pack.id) || seen.has(key(step.id))) return;
        seen.add(key(step.id));
        out.push(step);
      });
      return out;
    }

    /* Un pack ne se propose que s'il peut se finir : un choix pour le prendre, et
     * au moins un choix disponible à chacune de ses étapes. Une étape vidée par un
     * article épuisé retire le pack, au lieu d'ouvrir une question sans réponse. */
    function packReady(pack, library, usable) {
      if (!isPack(pack) || !list(pack.choices).some((c) => c && c.id)) return false;
      const ok = typeof usable === 'function' ? usable : (c) => !!c;
      const steps = packStepsOf(pack, library);
      /* Toutes ses étapes : une étape absente (vidée, puis écartée par l'écran) ne
       * doit pas laisser passer un pack à deux questions au lieu de trois. */
      const declared = new Set(list(pack.steps).slice(0, PACK_STEPS_MAX).map(key).filter(Boolean)).size;
      return steps.length > 0 && steps.length === declared && steps.every((s) => list(s.choices).some((c) => c && c.id && ok(c)));
    }

    /* Les questions d'un plat, dans l'ordre : ses options, puis ses packs, et
     * juste après un pack pris, les étapes de ce pack. `taken(pack)` dit si la
     * case du pack est cochée. Une étape n'est jamais demandée hors de son pack. */
    function dishGroups(item, library, taken, usable) {
      const lib = list(library);
      const find = (id) => lib.find((g) => g && key(g.id) === key(id));
      const out = [];
      const seen = new Set();
      const add = (g) => {
        if (!g || seen.has(key(g.id))) return false;
        seen.add(key(g.id));
        out.push(g);
        return true;
      };
      list(item && item.opts).forEach((id) => {
        const g = find(id);
        if (g && !isPack(g) && !isPackStep(g)) add(g);
      });
      list(item && item.packs).forEach((id) => {
        const pack = find(id);
        if (!packReady(pack, lib, usable) || !add(pack)) return;
        if (typeof taken === 'function' && taken(pack)) packStepsOf(pack, lib).forEach(add);
      });
      return out;
    }

    /* Ce qu'un pack écrit sur le bon et sur le reçu : son nom seul (« Brunch it »),
     * pas « Brunch it : Brunch it ». Les étapes gardent « Groupe : Choix ». */
    const packLabel = (group, choice) => (isPack(group) ? key(group.name) : key(group && group.name) + ': ' + key(choice && choice.name));
    return { PACK_STEPS_MAX, isPack, isPackStep, packStepsOf, packReady, dishGroups, packLabel };
  })();
  /* GENERATED SHARED KiwiPacks END */

  /* ── opening hours ───────────────────────────────────────────────────── */
  /* Null until the merchant set hours in the dashboard. Then nothing is
     blocked: refusing a guest over a form nobody filled would cost the
     merchant a customer. */
  var hours = null, zone = '';
  var pending = {};
  /* The promotion files are listed here, not in the page's template: OrderPro
     holds its script tags at ten (tools/orderpro-split-test.mjs). Their stamps
     move with tools/bump-stamp.js (tools/stamps.js scans this file). */
  var LAZY = { 'promo-rules': 'assets/promo-rules.js?v=26', 'menu-promos': 'assets/menu-promos.js?v=31', deals: 'assets/orderpro-deals.js?v=3' };
  function need(name) {
    if (pending[name]) return pending[name];
    var tpl = doc.getElementById('orderpro-lazy');
    var tag = tpl && tpl.content && tpl.content.querySelector('script[data-lazy="' + name + '"]');
    var src = tag ? tag.getAttribute('src') : (LAZY[name] || '');
    pending[name] = !src ? Promise.resolve(false) : new Promise(function (resolve) {
      var s = doc.createElement('script');
      s.src = src;
      s.onload = function () { resolve(true); };
      s.onerror = function () { resolve(false); };
      (doc.head || doc.documentElement).appendChild(s);
      /* A helper that never answers costs the guest a language or a banner,
         never the menu. */
      setTimeout(function () { resolve(false); }, 8000);
    });
    return pending[name];
  }
  function configure(res) {
    var menu = res && res.menu;
    hours = (menu && menu.hours) || null;
    zone = res && typeof res.zone === 'string' ? res.zone : '';
    var extraLangs = !!(res && res.menuLangs === true && menu && Array.isArray(menu.langs) &&
      menu.langs.some(function (l) { return CORE.indexOf(String(l)) < 0; }));
    var jobs = [];
    if (hours) jobs.push(need('hours'));
    if (extraLangs) jobs.push(need('menu-i18n'), need('ui-langs'));
    /* Promotions, « X achetés, Y offerts » and combos (assets/orderpro-deals.js):
       loaded only when the carte runs one, after the rules they read. The page
       never waits on them: the menu shows, the prices follow. */
    var deals = !!(menu && ((Array.isArray(menu.promos) && menu.promos.length) || (Array.isArray(menu.deals) && menu.deals.length) ||
      (Array.isArray(menu.items) && menu.items.some(function (it) { return it && it.combo; }))));
    if (deals || pending.deals) {   // une offre retirée pendant que la page est ouverte quitte aussi le panier
      need('promo-rules').then(function () { return need('menu-promos'); }).then(function () { return need('deals'); }).then(function (ok) {
        if (ok) doc.dispatchEvent(new CustomEvent('kiwi:menu-deals', { detail: menu }));
      });
    }
    return Promise.all(jobs).then(function () {
      if (extraLangs && I18N_REF) strings(I18N_REF);
      var m = M();
      if (m && menu) { try { m.index(menu); } catch (_) {} }
      list = m && extraLangs ? m.langs(menu) : CORE.slice();
      if (!list.length) list = CORE.slice();
      return list.slice();
    });
  }
  function status() {
    var H = root.KiwiHours;
    if (!hours || !H) return null;
    try { return H.statusOf(hours, Date.now(), zone); } catch (_) { return null; }
  }
  function closed() { var s = status(); return !!(s && s.configured && !s.open); }
  function hoursText(lang) {
    var H = root.KiwiHours;
    if (!hours || !H) return '';
    var L = lang === 'ar' ? 'ar' : lang === 'fr' ? 'fr' : 'en';
    try { return H.summaryOf(hours, Date.now(), L, zone).text || ''; } catch (_) { return ''; }
  }
  /* It says why and when it reopens: a dry "unavailable" sends the guest next
     door, "we reopen tomorrow at 12:00" brings them back. */
  function renderClosed(t, lang) {
    var el = doc.getElementById('kh-closed');
    var why = doc.getElementById('kh-closed-cart'), send = doc.getElementById('send-btn'), pay = doc.getElementById('cart-note');
    if (pay) pay.hidden = closed();
    if (!closed()) { if (el) el.remove(); if (why) why.remove(); return false; }
    if (!el) {
      el = doc.createElement('div');
      el.id = 'kh-closed';
      el.className = 'kh-closed';
      el.setAttribute('role', 'status');
      var host = doc.getElementById('app') || doc.body;
      host.insertBefore(el, host.firstChild);
    }
    /* The floating language picker sits over the banner's end. */
    var p = doc.getElementById('lang-picker');
    el.style.paddingInlineEnd = (p && p.offsetWidth ? p.offsetWidth + 28 : 16) + 'px';
    var text = hoursText(lang);
    el.innerHTML = '<span class="kh-dot" aria-hidden="true"></span><span><b>' + esc(t('closed_now')) + '</b>' +
      (text ? ' · ' + esc(text) : '') + '</span>';
    /* The same words above the grey « Envoyer »: the open sheet covers the banner. */
    if (!why && send) {
      why = doc.createElement('p'); why.id = 'kh-closed-cart'; why.className = 'cart-note';
      send.parentNode.insertBefore(why, send);
    }
    if (why) why.innerHTML = '<b>' + esc(t('closed_now')) + '</b>' + (text ? ' · ' + esc(text) : '') + '<br>' + esc(t('closed_why'));
    return true;
  }

  /* A dish that sells out leaves the basket by itself, and the basket says which one
     until the order is sent: the toast is over when the guest looks back at their phone.
     names: what just left · [] redraws (another language) · null forgets. */
  var lost = [];
  function basketLost(t, names) {
    lost = names ? lost.concat(names.filter(function (n) { return n && lost.indexOf(n) < 0; })) : [];
    var el = doc.getElementById('cart-lost'), list = doc.getElementById('cart-items');
    if (!lost.length) { if (el) el.remove(); return ''; }
    if (!el && list) {
      el = doc.createElement('p'); el.id = 'cart-lost'; el.className = 'cart-note is-lost'; el.setAttribute('role', 'status');
      list.parentNode.insertBefore(el, list.nextSibling);
    }
    var text = t('order_gone').replace('{n}', lost.join(', '));
    if (el) el.textContent = text;
    return text;
  }

  /* ── a menu to browse ────────────────────────────────────────────────── */
  /* Order Pro is a paid option. Without it the server refuses every order;
     a printed table QR still has to show the menu, so the page shows it and
     hides every way to order. */
  var ordering = true;
  function setOrdering(on, t) {
    ordering = !!on;
    if (doc.body) doc.body.classList.toggle('ordering-off', !ordering);
    var oo = doc.getElementById('oo-banner');
    if (oo) {
      oo.hidden = ordering;
      if (!ordering) { oo.setAttribute('data-i18n', 'ordering_off_note'); oo.textContent = t('ordering_off_note'); }
    }
  }

  /* ── nutrition (only what the merchant marked complete) ──────────────── */
  /* The tile has no room for a text: an "i" beside the "+" opens the dish's
     sheet, with the description the merchant wrote and the nutrition facts
     they published. Neither of them, no "i". */
  function infoButton(item, name, t) {
    var about = !!(item && String(item.desc || '').trim());
    if (!about && !(item && item.nutrition)) return '';
    return '<button type="button" class="dish-info" data-info="' + esc(item.id) + '" aria-label="' +
      esc(t(about ? 'dish_about' : 'nutrition_title') + ' · ' + name) + '"><i data-icon="info"></i></button>';
  }
  function nutritionDetail(item, t) {
    var n = item && item.nutrition;
    if (!n) return '';
    var cells = [
      ['nutrient_energy', 'kcal', 'kcal'], ['nutrient_protein', 'protein', 'g'],
      ['nutrient_carbs', 'carbs', 'g'], ['nutrient_fat', 'fat', 'g'],
      ['nutrient_sugars', 'sugars', 'g'], ['nutrient_salt', 'salt', 'g']
    ].map(function (c) {
      return '<div class="custom-nutrition-cell"><span>' + esc(t(c[0])) + '</span><bdi dir="ltr">' + esc(n[c[1]]) + ' ' + c[2] + '</bdi></div>';
    }).join('');
    var allergens = Array.isArray(item.allergens) ? item.allergens : [];
    var chips = allergens.length ? allergens.map(function (k) {
      return '<span class="custom-allergen-chip">' + (k === 'gluten' ? '<i class="custom-allergen-icon" aria-hidden="true"></i>' : '') + esc(t('allergen_' + k)) + '</span>';
    }).join('') : '<span class="custom-allergen-chip">' + esc(t('nutrition_none')) + '</span>';
    var source = '<p lang="fr" dir="ltr">' + esc(STR.fr.nutrition_allergens + ' : ' + (allergens.length ? allergens.map(function (k) { return STR.fr['allergen_' + k] || k; }).join(' · ') : STR.fr.nutrition_none)) + '</p>';
    return '<section class="custom-nutrition" aria-label="' + esc(t('nutrition_title')) + '"><div class="custom-nutrition-title">' + esc(t('nutrition_title')) +
      '</div><div class="custom-nutrition-grid">' + cells + '</div><div class="custom-allergens"><div class="custom-allergens-label">' + esc(t('nutrition_allergens')) +
      '</div><div class="custom-allergen-list">' + chips + '</div>' + source + '</div><p class="custom-nutrition-note">' + esc(t('nutrition_indicative')) + '</p></section>';
  }

  root.KiwiOrderMenu = {
    strings: strings, configure: configure, need: need,
    langs: function () { return list.slice(); }, pick: pick, asLang: asLang, rtl: rtl, picker: picker, tr: tr,
    closed: closed, hoursText: hoursText, renderClosed: renderClosed, basketLost: basketLost,
    setOrdering: setOrdering, ordering: function () { return ordering; },
    blocked: function () { return !ordering || closed(); },
    infoButton: infoButton, nutritionDetail: nutritionDetail,
    packs: KiwiPacks
  };
})(typeof window !== 'undefined' ? window : globalThis);
