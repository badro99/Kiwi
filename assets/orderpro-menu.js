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

  /* ── combos ──────────────────────────────────────────────────────────── */
  /* A combo for two asks for two dishes, and a chosen dish asks its own steps
     (« Prépare ton Plat »). Same rule as the till and the server
     (functions/api/_rules-combos.js). */
  /* GENERATED SHARED KiwiCombos BEGIN */
  /* Copy of functions/api/_rules-combos.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiCombos = (function () {
    /* Les combos (Pasta Corner, 29 déc. 2026). « Solo », « Duo », « Friends » : un
     * plat, une boisson, un dessert par personne, un seul prix. Deux choses
     * manquaient à la fenêtre des formules :
     *
     * · un plat choisi dans le combo peut avoir SES questions : « Prépare ton Plat »
     *   demande les pâtes, la sauce, les extras. Le combo les pose, une fois par
     *   plat choisi ;
     * · un combo pour deux demande deux plats, et deux fois le même est permis
     *   (deux Coca, deux « Prépare ton Plat » avec deux sauces). Le nombre d'une
     *   étape est son `min` = `max`, écrit au bureau ; rien ne part tant qu'il
     *   n'est pas atteint.
     *
     * Tout reste à plat, sous le même `formulaUid`, comme une formule ordinaire :
     *   · un plat du combo : `formulaSlotId` = l'étape, dans l'ordre des unités ;
     *   · un choix de ce plat : `formulaSlotId` = « étape.unité.étape du plat »
     *     (subKey), posé juste derrière son plat.
     * La cuisine, le reçu, le stock et l'addition lisent donc ces lignes sans rien
     * apprendre de nouveau.
     *
     * Prix : le prix du combo est le prix payé, rien de plus (29 déc. 2026). Une
     * sauce à +15 y est comprise. Seule exception, demandée par Pasta Corner : ses
     * extras (poulet, crevettes, parmesan) gardent leur prix et s'ajoutent. Un extra
     * est ce que le client peut laisser, ou ce que la carte appelle « Extras ».
     * Une formule ordinaire, sans promotion, garde ses suppléments.
     *
     * Une formule sans plat à étapes garde sa fenêtre d'avant (isComposed).
     *
     * Une règle, quatre lecteurs : la caisse, l'app serveur, OrderPro, et le serveur
     * qui vérifie la commande (order/_guest-pricing.js).
     *
     * `ctx` vient de l'écran : `find(id)` rend un article vendable (ou rien),
     * `slots(plat)` ses étapes au prix d'ici, `groups(plat)` ses options
     * `[{ id, name, kind: 'one'|'many', required, max, price, choices: [{ id, name, price, emoji }] }]`,
     * `store` le magasin. */
    const key = (v) => String(v == null ? '' : v);
    const list = (v) => (Array.isArray(v) ? v : []);
    const whole = (v) => Math.max(0, Math.round(Number(v) || 0));
    const cents = (v) => Math.round((Number(v) || 0) * 100);

    const COMBO_PEOPLE_MAX = 10;
    const slotMin = (slot) => whole(slot && slot.min);
    const slotMax = (slot) => Math.max(1, slotMin(slot), whole(slot && slot.max));
    const formulaSlots = (item) => list(item && item.formula && item.formula.slots).filter((s) => s && s.id && list(s.choices).length);

    /* L'étape d'un plat choisi dans un combo : 40 caractères au plus, la place que
     * lui garde chaque lecteur. */
    const subKey = (slotId, unit, subId) => (key(slotId) + '.' + unit + '.' + key(subId)).slice(0, 40);

    /* La fenêtre « combo » sert un combo, ou une formule dont un choix a lui-même
     * des étapes. Toute autre formule garde la sienne. */
    function isComposed(item, find) {
      const slots = formulaSlots(item);
      if (!slots.length) return false;
      if (item.combo === true) return true;
      return slots.some((s) => s.choices.some((c) => formulaSlots(find(key(c && c.itemId))).length > 0));
    }

    /* Les magasins dont les extras restent payants dans un combo. */
    const PAID_EXTRAS = ['pasta-corner'];
    const EXTRA_NAME = /^\s*(extra|suppl[eé]ment)s?(\s|$)/i;

    /* Cette question (étape ou option) est-elle comprise dans le prix du combo ? */
    const comboCovers = (item, store, label, optional) => !!(item && item.combo === true)
      && !(PAID_EXTRAS.indexOf(key(store).trim().toLowerCase()) >= 0 && (optional || EXTRA_NAME.test(key(label))));

    /* Les étapes et les options d'un plat, au prix qu'elles ont dans `item`. */
    const slotsOf = (ctx, dish, item) => (typeof ctx.slots === 'function' ? list(ctx.slots(dish)) : formulaSlots(dish)).filter((s) => s && s.id && list(s.choices).length)
      .map((s) => (comboCovers(item, ctx.store, s.label, slotMin(s) === 0) ? Object.assign({}, s, { choices: s.choices.map((c) => Object.assign({}, c, { extra: 0 })) }) : s));
    const groupsOf = (ctx, dish, item) => (typeof ctx.groups === 'function' ? list(ctx.groups(dish)) : []).filter((g) => g && g.id && list(g.choices).length)
      .map((g) => (comboCovers(item, ctx.store, g.name, !g.required) ? Object.assign({}, g, { price: 0, choices: g.choices.map((c) => Object.assign({}, c, { price: 0 })) }) : g));

    const subChoices = (ctx, sub) => list(sub.choices).flatMap((c) => {
      const it = c && ctx.find(key(c.itemId));
      return it ? [{ id: key(c.itemId), name: key(it.name), extra: Math.max(0, Number(c.extra) || 0), emoji: '', item: it }] : [];
    });

    /* Un plat qu'on ne peut pas finir (sa seule sauce est épuisée) ne se propose pas. */
    const finishable = (ctx, dish) => slotsOf(ctx, dish, null).every((s) => subChoices(ctx, s).length >= slotMin(s));
    const slotChoices = (ctx, slot) => subChoices(ctx, slot).filter((c) => finishable(ctx, c.item));

    /* Un combo ne se propose que s'il peut se finir : un choix à chaque étape
     * obligatoire. Un seul dessert suffit pour deux, il se prend deux fois. */
    const comboReady = (item, ctx) => formulaSlots(item).length > 0
      && slotsOf(ctx, item, item).every((s) => slotMin(s) === 0 || slotChoices(ctx, s).length > 0);

    /* Le brouillon. Vide, sauf une étape à un seul choix, déjà prise ; ou celui
     * d'une ligne rouverte (`saved` : { parts, opts, optsOf(part) }), moins ce que
     * la carte ne propose plus. */
    function comboStart(item, ctx, saved) {
      const state = { units: {}, own: {} };
      const parts = list(saved && saved.parts);
      const optsOf = (part) => list(saved && typeof saved.optsOf === 'function' ? saved.optsOf(part) : part && part.opts);
      const keepOpts = (dish, picks) => {
        const out = {};
        groupsOf(ctx, dish, item).forEach((g) => {
          const ids = list(picks).filter((p) => p && key(p.g) === key(g.id)).map((p) => key(p.c)).filter((id) => g.choices.some((c) => key(c.id) === id));
          if (ids.length) out[key(g.id)] = [...new Set(ids)];
        });
        return out;
      };
      slotsOf(ctx, item, item).forEach((slot) => {
        const sid = key(slot.id), offered = slotChoices(ctx, slot), max = slotMax(slot);
        if (!saved) {
          state.units[sid] = offered.length === 1 ? Array.from({ length: slotMin(slot) }, () => ({ id: offered[0].id, sub: {}, opts: {} })) : [];
          return;
        }
        state.units[sid] = parts.filter((p) => p && key(p.formulaSlotId) === sid).map((part, i) => {
          const hit = offered.find((c) => c.id === key(part.id));
          if (!hit) return null;
          const sub = {};
          slotsOf(ctx, hit.item, item).forEach((s) => {
            const allowed = subChoices(ctx, s);
            const ids = parts.filter((p) => p && key(p.formulaSlotId) === subKey(sid, i + 1, s.id)).map((p) => key(p.id)).filter((id) => allowed.some((c) => c.id === id));
            if (ids.length) sub[key(s.id)] = [...new Set(ids)].slice(0, slotMax(s));
          });
          return { id: hit.id, sub, opts: keepOpts(hit.item, optsOf(part)) };
        }).filter(Boolean).slice(0, max);
      });
      state.own = keepOpts(item, saved && saved.opts);
      return state;
    }

    const optionBlock = (g, picked, more) => {
      const many = g.kind === 'many';
      const ids = list(picked);
      return Object.assign({ kind: 'opt', label: key(g.name), min: g.required ? 1 : 0, max: many ? (whole(g.max) || g.choices.length) : 1, have: ids.length, repeat: false,
        price: Math.max(0, Number(g.price) || 0), group: key(g.id),
        choices: g.choices.map((c) => ({ id: key(c.id), name: key(c.name), extra: Math.max(0, Number(c.price) || 0), emoji: key(c.emoji), count: ids.indexOf(key(c.id)) >= 0 ? 1 : 0 })) }, more);
    };

    /* Les questions, dans l'ordre où l'écran les pose : une étape, puis les
     * questions de chaque plat pris à cette étape, puis l'étape suivante. */
    function comboBlocks(item, ctx, state) {
      const out = [];
      slotsOf(ctx, item, item).forEach((slot) => {
        const sid = key(slot.id), units = list(state.units[sid]), max = slotMax(slot), choices = slotChoices(ctx, slot);
        out.push({ key: sid, kind: 'slot', slot: sid, label: key(slot.label), min: slotMin(slot), max, have: units.length, repeat: max > 1, price: 0,
          choices: choices.map((c) => ({ id: c.id, name: c.name, extra: c.extra, emoji: '', item: c.item, count: units.filter((u) => u.id === c.id).length })) });
        units.forEach((unit, i) => {
          const hit = choices.find((c) => c.id === unit.id);
          if (!hit) return;
          const where = { slot: sid, n: i + 1, of: max, dish: hit.name, dishId: hit.id };
          const asked = slotsOf(ctx, hit.item, item).map((s) => {
            const ids = list(unit.sub[key(s.id)]);
            return Object.assign({ key: subKey(sid, i + 1, s.id), kind: 'sub', sub: key(s.id), label: key(s.label), min: slotMin(s), max: slotMax(s), have: ids.length, repeat: false, price: 0,
              choices: subChoices(ctx, s).map((c) => ({ id: c.id, name: c.name, extra: c.extra, emoji: '', item: c.item, count: ids.indexOf(c.id) >= 0 ? 1 : 0 })) }, where);
          }).concat(groupsOf(ctx, hit.item, item).map((g) => optionBlock(g, unit.opts[key(g.id)], Object.assign({ key: sid + '.' + (i + 1) + '.o:' + key(g.id) }, where))));
          asked.forEach((b, k) => { b.first = k === 0; out.push(b); });
        });
      });
      groupsOf(ctx, item, item).forEach((g) => out.push(optionBlock(g, state.own[key(g.id)], { key: 'own.o:' + key(g.id), own: true })));
      return out;
    }

    const pickedOf = (state, b) => {
      if (b.own) return { bag: state.own, id: b.group };
      const unit = list(state.units[b.slot])[b.n - 1];
      return unit ? (b.kind === 'sub' ? { bag: unit.sub, id: b.sub } : { bag: unit.opts, id: b.group }) : null;
    };

    /* Un toucher. Une étape à plusieurs AJOUTE une unité (comboLess la retire) ; un
     * choix unique remplace, et se retire en le retouchant. Rend vrai si quelque
     * chose a changé. */
    function comboTap(item, ctx, state, blockKey, choiceId) {
      const b = comboBlocks(item, ctx, state).find((x) => x.key === key(blockKey));
      const id = key(choiceId);
      if (!b || !b.choices.some((c) => c.id === id)) return false;
      if (b.kind === 'slot') {
        const units = list(state.units[b.slot]);
        if (b.repeat) {
          if (units.length >= b.max) return false;
          state.units[b.slot] = units.concat({ id, sub: {}, opts: {} });
        } else state.units[b.slot] = units.some((u) => u.id === id) ? [] : [{ id, sub: {}, opts: {} }];
        return true;
      }
      const at = pickedOf(state, b);
      if (!at) return false;
      const ids = list(at.bag[at.id]);
      if (ids.indexOf(id) >= 0) at.bag[at.id] = ids.filter((x) => x !== id);
      else if (b.max === 1) at.bag[at.id] = [id];
      else if (ids.length < b.max) at.bag[at.id] = ids.concat(id);
      else return false;
      return true;
    }

    /* Une unité de moins : la dernière prise de ce choix, ou l'unité `n`. */
    function comboLess(state, slotId, choiceId, n) {
      const units = list(state.units[key(slotId)]);
      let at = n ? n - 1 : -1;
      if (!n) units.forEach((u, i) => { if (u.id === key(choiceId)) at = i; });
      if (at < 0 || at >= units.length) return false;
      state.units[key(slotId)] = units.filter((_, i) => i !== at);
      return true;
    }

    /* Ce qui manque encore, dans l'ordre. Vide : le combo peut partir. */
    const comboMissing = (blocks) => list(blocks).filter((b) => b.have < b.min)
      .map((b) => ({ key: b.key, kind: b.kind, label: b.label, left: b.min - b.have, min: b.min, have: b.have, dish: b.dish || '', n: b.n || 0, of: b.of || 1 }));

    /* Les options du combo lui-même, sur sa ligne. */
    const comboOwnPicks = (item, ctx, state) => optionPicks(groupsOf(ctx, item, item), state.own);

    /* Les options prises : le prix du groupe compte une fois, sur le premier choix. */
    function optionPicks(groups, picked) {
      return list(groups).flatMap((g) => list(g.choices).filter((c) => list(picked && picked[key(g.id)]).indexOf(key(c.id)) >= 0)
        .map((c, i) => ({ g: key(g.id), gn: key(g.name), c: key(c.id), cn: key(c.name), e: key(c.emoji), p: (cents(c.price) + (i ? 0 : cents(g.price))) / 100 })));
    }
    const sumPicks = (picks) => picks.reduce((s, p) => s + cents(p.p), 0);

    /* Le combo choisi, en lignes : chaque plat, puis ses choix juste derrière lui.
     * `extra` est le supplément de cette ligne, déjà compté dans `comboExtra`. */
    function comboParts(item, ctx, state, uid) {
      const out = [];
      slotsOf(ctx, item, item).forEach((slot) => {
        const sid = key(slot.id), choices = slotChoices(ctx, slot), max = slotMax(slot);
        list(state.units[sid]).forEach((unit, i) => {
          const hit = choices.find((c) => c.id === unit.id);
          if (!hit) return;
          const n = i + 1, subs = slotsOf(ctx, hit.item, item), picks = optionPicks(groupsOf(ctx, hit.item, item), unit.opts);
          /* « Plat 1 », « Plat 2 » : la cuisine sait à quel plat va chaque sauce. */
          const label = key(slot.label) + (max > 1 && subs.length ? ' ' + n : '');
          out.push({ id: hit.id, name: hit.name, item: hit.item, slotLabel: label, formulaSlotId: sid, lineId: (key(uid) + '-' + sid + '-' + n).slice(0, 60),
            extra: (cents(hit.extra) + sumPicks(picks)) / 100, picks, n, nested: false });
          subs.forEach((s) => subChoices(ctx, s).filter((c) => list(unit.sub[key(s.id)]).indexOf(c.id) >= 0).forEach((c, k) => out.push({
            id: c.id, name: c.name, item: c.item, slotLabel: (max > 1 ? label + ' · ' : '') + key(s.label), formulaSlotId: subKey(sid, n, s.id),
            lineId: (key(uid) + '.' + subKey(sid, n, s.id) + '.' + (k + 1)).slice(0, 60), extra: c.extra, picks: [], n, nested: true })));
        });
      });
      return out;
    }

    /* Tout ce qui s'ajoute au prix du combo (rien, sauf les extras gardés payants), ou
     * au prix d'une formule : suppléments des étapes, des plats, options. */
    const comboExtra = (item, ctx, state) => (comboParts(item, ctx, state, '').reduce((s, p) => s + cents(p.extra), 0)
      + sumPicks(comboOwnPicks(item, ctx, state))) / 100;

    /* Pour combien de personnes : le nombre écrit au bureau, sinon (combo d'avant)
     * la plus grande étape. */
    const comboPeople = (item) => Math.min(COMBO_PEOPLE_MAX, Math.max(1, whole(item && item.comboPeople)
      || formulaSlots(item).reduce((n, s) => Math.max(n, slotMin(s)), 1)));
    return { COMBO_PEOPLE_MAX, slotMin, slotMax, formulaSlots, subKey, isComposed, comboCovers, comboReady, comboStart, comboBlocks, comboTap, comboLess, comboMissing, comboOwnPicks, optionPicks, comboParts, comboExtra, comboPeople };
  })();
  /* GENERATED SHARED KiwiCombos END */

  /* On the page a combo is one question of its dish sheet: `option` builds it
     from the published carte, its answer is the rule's draft written as JSON
     under the key « combo » of the line's options. Nothing chosen, no answer. */
  var store = '';   // whose carte this is, given by configure
  var combo = (function () {
    function option(it, all, opts) {
      var find = function (id) { return all.find(function (x) { return x && String(x.id) === String(id) && !x.archived && x.avail !== false; }) || null; };
      if (!KiwiCombos.isComposed(it, find)) return null;
      var dishes = {}, groups = [];
      var keep = function (id) { var d = find(id); if (d && !dishes[d.id]) { dishes[d.id] = d; return d; } return null; };
      KiwiCombos.formulaSlots(it).forEach(function (s) {
        s.choices.forEach(function (c) {
          var d = keep(c && c.itemId);
          if (d) KiwiCombos.formulaSlots(d).forEach(function (sub) { sub.choices.forEach(function (x) { keep(x && x.itemId); }); });
        });
      });
      (opts || []).forEach(function (g) {
        if (!g || !g.id || g.pack === true || g.packOf) return;
        if (!Object.keys(dishes).some(function (id) { return (dishes[id].opts || []).indexOf(g.id) >= 0; })) return;
        var choices = (g.choices || []).filter(function (c) { return c && c.id && c.name && (!c.itemId || find(c.itemId)); });
        if (choices.length) groups.push(Object.assign({}, g, { choices: choices }));
      });
      var opt = { key: 'combo', formulaSlotId: 'combo', combo: true, type: 'single', required: true, min: 1, max: 1, price: 0, default: '', label: '', choices: [], item: it, dishes: dishes, groups: groups };
      return KiwiCombos.comboReady(it, ctxOf(opt)) ? opt : false;
    }
    /* The combo's own options stay ordinary questions of the sheet. */
    function ctxOf(opt) {
      return {
        store: store,
        find: function (id) { return opt.dishes[id] || null; },
        groups: function (dish) {
          return dish === opt.item ? [] : (dish.opts || []).map(function (id) { return opt.groups.find(function (g) { return g.id === id; }); }).filter(Boolean);
        }
      };
    }
    /* Those questions, at the price they have in this combo. */
    function own(opt, asked) {
      return asked.map(function (g) {
        return !KiwiCombos.comboCovers(opt.item, store, g.label, !g.required) ? g
          : Object.assign({}, g, { price: 0, choices: g.choices.map(function (c) { return Object.assign({}, c, { delta: 0 }); }) });
      });
    }
    function raw(value) { try { return (value && JSON.parse(value)) || {}; } catch (_) { return {}; } }
    /* A saved answer, minus what the carte no longer offers. */
    function read(opt, value) {
      var units = raw(value).units || {}, parts = [];
      Object.keys(units).forEach(function (sid) {
        (units[sid] || []).forEach(function (u, i) {
          var picked = [];
          Object.keys(u.opts || {}).forEach(function (g) { u.opts[g].forEach(function (c) { picked.push({ g: g, c: c }); }); });
          parts.push({ id: u.id, formulaSlotId: sid, opts: picked });
          Object.keys(u.sub || {}).forEach(function (s) { u.sub[s].forEach(function (id) { parts.push({ id: id, formulaSlotId: KiwiCombos.subKey(sid, i + 1, s) }); }); });
        });
      });
      return KiwiCombos.comboStart(opt.item, ctxOf(opt), { parts: parts });
    }
    function count(units) {
      var n = 0;
      Object.keys(units || {}).forEach(function (sid) {
        (units[sid] || []).forEach(function (u) {
          n += 1;
          [u.sub, u.opts].forEach(function (bag) { Object.keys(bag || {}).forEach(function (k) { n += bag[k].length; }); });
        });
      });
      return n;
    }
    function write(state) { return count(state.units) ? JSON.stringify({ units: state.units }) : ''; }
    function blocks(opt, value) { return KiwiCombos.comboBlocks(opt.item, ctxOf(opt), read(opt, value)); }
    function parts(opt, value, uid) { return KiwiCombos.comboParts(opt.item, ctxOf(opt), read(opt, value), uid || ''); }
    return {
      option: option, own: own, blocks: blocks, parts: parts,
      keep: function (opt, value) { return write(read(opt, value)); },
      missing: function (opt, value) { return KiwiCombos.comboMissing(blocks(opt, value)); },
      extra: function (opt, value) { return KiwiCombos.comboExtra(opt.item, ctxOf(opt), read(opt, value)); },
      lost: function (opt, value) { return count(raw(value).units) !== count(read(opt, value).units); },
      /* « + bloc choix » adds, « - étape choix » takes one away. */
      tap: function (opt, value, act) {
        var state = read(opt, value), at = JSON.parse(act);
        if (at[0] === '-') KiwiCombos.comboLess(state, at[1], at[2]); else KiwiCombos.comboTap(opt.item, ctxOf(opt), state, at[1], at[2]);
        return write(state);
      },
      /* The questions, in the sheet's own option groups. `ui`: t, esc, money, choice, group, icon. */
      html: function (opt, value, ui) {
        return blocks(opt, value).map(function (b) {
          var label = b.kind === 'opt' ? ui.group(b.group) : b.label, full = b.repeat && b.have >= b.max;
          var pics = b.choices.some(function (c) { return c.item && c.item.photo; });
          var need = b.max > 1 ? b.have + ' / ' + (b.min === b.max ? b.max : b.min + '–' + b.max) : (b.min ? ui.t('opt_required') + ' · ' : '') + ui.t('opt_choose_one');
          return '<div class="option-group' + (pics ? ' has-choice-images' : '') + (b.kind === 'slot' ? '' : ' is-pack-step') + '" data-opt="' + ui.esc('combo:' + b.key) + '" role="group" aria-label="' + ui.esc(label) + '" tabindex="-1">' +
            '<div class="option-group-label"><span>' + (b.first ? '<b class="combo-dish">' + (b.of > 1 ? b.n + ' · ' : '') + ui.esc(ui.choice(b.dishId, b.dish)) + '</b>' : '') + ui.esc(label) +
            (b.price ? ' <span class="delta">+' + ui.money(b.price) + '</span>' : '') + '</span><span class="opt-type"><bdi>' + ui.esc(need) + '</bdi></span></div><div class="option-chips">' +
            b.choices.map(function (c) {
              var name = ui.choice(c.id, c.name, b.group), at = function (sign) { return ' data-opt="combo" data-type="single" data-choice="' + ui.esc(JSON.stringify([sign, b.key, c.id])) + '"'; };
              var media = !pics ? '' : '<span class="option-choice-media">' + (c.item && c.item.photo ? '<img src="' + ui.esc(c.item.photo) + '" alt="" loading="lazy" decoding="async" />' : '<span class="option-choice-fallback" aria-hidden="true">' + ui.esc(name.slice(0, 1).toUpperCase()) + '</span>') + '</span>';
              var chip = '<button class="option-chip' + (c.count ? ' is-active' : '') + '" type="button" aria-pressed="' + (c.count ? 'true' : 'false') + '"' + (full && !c.count ? ' aria-disabled="true"' : '') + at('+') + '>' + media +
                '<span class="' + (pics ? 'option-choice-copy' : '') + '"><span class="' + (pics ? 'option-choice-name' : '') + '">' + (c.emoji ? ui.esc(c.emoji) + ' ' : '') + ui.esc(name) + (b.repeat && c.count ? ' <b>×' + c.count + '</b>' : '') + '</span>' +
                (c.extra ? '<span class="delta">+' + ui.money(c.extra) + '</span>' : '') + '</span>' + (pics ? '<span class="option-choice-check" aria-hidden="true">' + ui.icon('check') + '</span>' : '') + '</button>';
              return b.repeat && c.count ? '<span class="combo-many">' + chip + '<button class="option-chip combo-less" type="button"' + at('-') + ' aria-label="' + ui.esc('− ' + name) + '">−</button></span>' : chip;
            }).join('') + '</div></div>';
        }).join('');
      }
    };
  })();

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
  function configure(res, slug) {
    store = String(slug || '');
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
    packs: KiwiPacks, combo: combo
  };
})(typeof window !== 'undefined' ? window : globalThis);
