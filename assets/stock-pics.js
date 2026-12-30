/* Kiwi · stock-pics · les photos des articles de stock et le bon de commande.
 *
 * Propriétaire, 15 décembre 2026 : commander et recevoir la marchandise en
 * touchant des photos, comme un enfant de cinq ans. 200 photos détourées
 * (assets/stock-photos/<clé>.webp, 256 px, tools/stock-photos/) couvrent ce
 * qu'un restaurant commande : légumes, herbes, fruits, crèmerie, pain, viandes,
 * poissons, épicerie, épices, sauces (par couleur), boissons, emballages,
 * entretien.
 *
 * Une photo se choisit par le NOM de l'article, sans rien saisir :
 *   - le nom est réduit (accents, œ, pluriel simple, petits mots retirés) ;
 *   - une clé gagne quand l'une de ses expressions apparaît telle quelle,
 *     mots dans l'ordre (« a+b » : les deux mots, n'importe où) ; un mot
 *     générique (« ~pâte ») ne gagne que si rien de précis ne répond ; puis
 *     la plus longue expression gagne, puis la plus tôt.
 *   « Oranges à jus » reste une orange, « Jus d'orange » une brique de jus.
 * Le patron peut imposer une autre photo (itemOv[id].photoKey, tableau de
 * bord › Stock › article) ; « none » coupe la photo.
 *
 * Aussi ici : le bon de commande d'un fournisseur, en texte (WhatsApp) et en
 * PDF (jsPDF vendu dans assets/vendor/month-report/, rien ne quitte l'appareil),
 * avec le logo, l'adresse et le téléphone du commerce (KiwiReceipt.business).
 *
 * Chargé à la demande : par assets/caisse/stock-pictures.js sur la caisse et
 * par la page Stock du tableau de bord. Aucune donnée, aucun réseau au
 * chargement. */
(function () {
  'use strict';
  if (window.KiwiStockPics) return;

  var V = 1;
  var BASE = '/assets/stock-photos/';

  /* famille → [fr, en, ar] */
  var FAMILIES = {
    legumes: ['Légumes', 'Vegetables', 'خضر'],
    herbes: ['Herbes', 'Herbs', 'أعشاب'],
    fruits: ['Fruits', 'Fruits', 'فواكه'],
    cremerie: ['Crèmerie', 'Dairy & eggs', 'ألبان وبيض'],
    boulangerie: ['Pain', 'Bread', 'خبز'],
    viandes: ['Viandes', 'Meat', 'لحوم'],
    poissons: ['Poissons', 'Fish', 'أسماك'],
    epicerie: ['Épicerie', 'Grocery', 'بقالة'],
    epices: ['Épices', 'Spices', 'توابل'],
    sauces: ['Sauces', 'Sauces', 'صلصات'],
    boissons: ['Boissons', 'Drinks', 'مشروبات'],
    emballages: ['Emballages', 'Packaging', 'تغليف'],
    entretien: ['Entretien', 'Cleaning', 'تنظيف'],
    autres: ['Autres', 'Other', 'أخرى'],
  };
  var ORDER = ['legumes', 'herbes', 'fruits', 'cremerie', 'boulangerie', 'viandes', 'poissons', 'epicerie', 'epices', 'sauces', 'boissons', 'emballages', 'entretien', 'autres'];

  /* clé → famille et expressions (« | »). Une expression en arabe se cherche
   * telle quelle dans le nom. */
  var W = {
    legumes: {
      tomate: 'tomate|tomate fraiche|طماطم|ماطيشة',
      oignon: 'oignon|oignon jaune|oignon blanc|بصل|بصلة',
      oignon_rouge: 'oignon rouge|oignon violet',
      ail: 'ail|gousse ail|ثوم|تومة',
      pomme_de_terre: 'pomme de terre|patate|frite fraiche|بطاطس|بطاطا',
      carotte: 'carotte|جزر|خيزو',
      courgette: 'courgette|كوسة|قرعة',
      aubergine: 'aubergine|باذنجان|دنجال',
      poivron_vert: '~poivron|poivron vert|فلفل',
      poivron_rouge: 'poivron rouge',
      poivron_jaune: 'poivron jaune',
      piment: 'piment|piment vert|piment fort|فلفل حار|سودانية',
      concombre: 'concombre|خيار',
      laitue: 'laitue|salade verte|~salade|خس|شلاضة',
      chou: 'chou|chou vert|ملفوف|كرنب',
      chou_fleur: 'chou fleur|قرنبيط|شيفلور',
      brocoli: 'brocoli|بروكلي',
      epinards: 'epinard|سبانخ|بقولة',
      haricots_verts: 'haricot vert|لوبيا خضراء',
      petits_pois: 'petit poi|pois frai|جلبانة|بازلاء',
      navet: 'navet|لفت',
      betterave: 'betterave|شمندر|باربا',
      celeri: 'celeri|celeri branche|كرفس|كرافس',
      poireau: 'poireau|كراث|بوراو',
      champignons: 'champignon|فطر|شمبينيون',
      patate_douce: 'patate douce|بطاطا حلوة|بطاطا حلوة',
      potiron: 'potiron|citrouille|courge|قرع|كابويا',
      fenouil: 'fenouil|بسباس',
      artichaut: 'artichaut|خرشف|قوق',
      mais: 'mai|epi de mai|ذرة',
      gingembre: 'gingembre|زنجبيل|سكينجبير',
      echalote: 'echalote',
      radis: 'radi|فجل',
      avocat: 'avocat|افوكا|أفوكادو',
      olives_vertes: '~olive|olive verte|زيتون|زيتون أخضر',
      olives_noires: 'olive noire|زيتون أسود|زيتون كحل',
      iceberg: 'iceberg|laitue iceberg',
      roquette: 'roquette|جرجير',
      tomates_cerises: 'tomate cerise|cherry',
      chou_rouge: 'chou rouge',
      asperges: 'asperge',
      gombo: 'gombo|okra|ملوخية|بامية',
    },
    herbes: {
      coriandre: 'coriandre|قزبر|كزبرة',
      persil: 'persil|معدنوس|بقدونس',
      menthe: 'menthe|نعناع|نعناع',
      basilic: 'basilic|حبق',
      thym: 'thym|زعتر',
      romarin: 'romarin|ازير|إكليل',
      aneth: 'aneth|شبت',
      ciboulette: 'ciboulette',
    },
    fruits: {
      citron: 'citron|citron jaune|ليمون|حامض',
      citron_vert: 'citron vert|lime|ليمون أخضر',
      orange: 'orange|orange a jus|برتقال|ليمون الصقلي|لتشين',
      mandarine: 'mandarine|clementine|يوسفي|مندرين',
      pomme_rouge: 'pomme|pomme rouge|تفاح|تفاحة',
      pomme_verte: 'pomme verte',
      poire: 'poire|إجاص|بوعويد',
      banane: 'banane|موز|بنان',
      fraise: 'fraise|فراولة|فريز',
      raisin: 'raisin|عنب',
      pasteque: 'pasteque|دلاح|بطيخ',
      melon: 'melon|بطيخ أصفر|سويهلة',
      ananas: 'anana|أناناس',
      mangue: 'mangue|مانجو|منجة',
      kiwi: 'kiwi|كيوي',
      grenade: 'grenade|رمان',
      peche: 'peche|خوخ',
      abricot: 'abricot|مشماش',
      prune: 'prune|برقوق',
      cerise: 'cerise|حب الملوك|كرز',
      figue: 'figue|كرموس|تين',
      dattes: 'datte|تمر',
      framboise: 'framboise|توت',
      myrtille: 'myrtille|fruit rouge|berrie',
      pamplemousse: 'pamplemousse|ليمون هندي|كريب فروت',
    },
    cremerie: {
      lait_pack: 'pack lait|pack de lait|lait pack|lait+pack|lait+x6|lait+6x1',
      lait: 'lait|lait entier|lait demi ecreme|حليب|حليب',
      creme: 'creme|creme fraiche|creme liquide|creme cuisine|creme fleurette|كريمة',
      beurre: 'beurre|زبدة',
      smen: 'smen|beurre rance|سمن',
      lait_concentre: 'lait concentre|lait concentre sucre|حليب مركز',
      fromage_rape: 'fromage rape|rape|gruyere rape',
      mozzarella: 'mozzarella|mozarella',
      cheddar: 'cheddar|tranche fromage|fromage tranche|fromage burger',
      feta: 'feta',
      fromage_frais: 'fromage frai|fromage blanc|fromage tartiner|kiri|cream cheese|جبن',
      parmesan: 'parmesan|parmigiano',
      emmental: 'emmental|gruyere|edam|gouda|~fromage|جبنة',
      yaourt: 'yaourt|yogourt|danone|ياغورت|رايبي',
      lben: 'lben|leben|lait fermente|لبن',
      oeufs_plateau: 'plateau oeuf|plateau de 30|oeuf plateau|oeuf x30',
      oeufs: 'oeuf|douzaine oeuf|بيض|بيضة',
      mascarpone: 'mascarpone',
      chantilly: 'chantilly|creme fouettee|bombe chantilly',
      ricotta: 'ricotta',
      levure: 'levure|خميرة',
    },
    boulangerie: {
      baguette: 'baguette|كوميرة',
      pain_rond: 'pain rond|khobz|~pain|خبز',
      pain_chocolat: 'pain chocolat|pain au chocolat',
      msemen: 'msemen|meloui|baghrir|مسمن|ملوي',
      buns: 'bun|pain burger|pain hamburger',
      pain_mie: 'pain de mie|pain mie|toast',
      tortillas: 'tortilla|wrap|galette',
      pita: 'pita|pain libanai|pain arabe|بطبوط',
      croissant: 'croissant|viennoiserie|كرواسون',
    },
    viandes: {
      boeuf_hache: 'viande hachee|hache|boeuf hache|كفتة بقري|لحم مفروم',
      steak: 'steak|~boeuf|entrecote|faux filet|viande boeuf|veau|لحم|لحم بقري',
      agneau_cotelettes: 'cotelette|cote agneau|ريشات',
      gigot: 'agneau|gigot|epaule agneau|mouton|لحم غنمي|غنمي',
      poulet_entier: 'poulet|poulet entier|poulet fermier|دجاج|دجاجة|بلدي',
      blanc_poulet: 'blanc poulet|blanc de poulet|filet poulet|escalope poulet|صدر دجاج',
      cuisse_poulet: 'cuisse poulet|cuisse de poulet|pilon|فخذ دجاج',
      ailes_poulet: 'aile poulet|aile de poulet|wing|أجنحة',
      escalope_dinde: 'dinde|escalope dinde|ديك رومي|بيبي',
      merguez: 'merguez|مرقاز',
      saucisses: 'saucisse|نقانق|صوصيص',
      kefta: 'kefta|kefta assaisonnee|كفتة|برولات',
      charcuterie: 'charcuterie|cachir|jambon|mortadelle|كاشير',
      bacon_dinde: 'bacon|lardon',
      steak_hache: 'steak hache|burger patty|steak burger|galette boeuf',
      foie: 'foie|كبدة',
    },
    poissons: {
      saumon: 'saumon|سلمون',
      crevettes: 'crevette|gambas|قمرون|جمبري',
      calamars: 'calamar|encornet|seiche|كلمار|سيبيا',
      sardines: 'sardine|سردين',
      poisson_blanc: '~poisson|filet poisson|merlan|colin|cabillaud|سمك|حوت',
      dorade: 'dorade|daurade|loup|~bar|bar frai|دوراد',
      thon_frais: 'thon frai|steak thon',
      moules: 'moule|بوزروك',
      poulpe: 'poulpe|اخطبوط|بولبو',
    },
    epicerie: {
      farine: 'farine|farine ble|دقيق|طحين|فارينة',
      semoule: 'semoule|semoule fine|سميدة|سميد',
      riz: 'riz|أرز|روز',
      spaghetti: 'spaghetti|~pate|linguine|معكرونة',
      vermicelle: 'vermicelle|cheveux ange|chaaria|شعرية',
      pate_pizza: 'pate pizza|pate a pizza|paton|pate a pain|عجين',
      pate_feuilletee: 'pate feuilletee|pate brisee|pate sablee|feuille brick|pastilla|ورقة البسطيلة',
      chocolat: '~chocolat|chocolat noir|tablette chocolat|bar chocolat|شوكولاتة',
      beurre_cacahuete: 'beurre cacahuete|beurre de cacahuete|peanut butter',
      lait_coco: 'lait coco|lait de coco|creme coco|coco|حليب جوز الهند',
      amandes: 'amande|لوز',
      noix: 'noix|noix cajou|noix muscade|كركاع|جوز',
      raisins_secs: 'raisin sec|زبيب',
      citron_confit: 'citron confit|حامض مصير|ليمون مصير',
      penne: 'penne|macaroni|fusilli',
      couscous: 'couscou|كسكس|كسكسو',
      lentilles: 'lentille|عدس',
      pois_chiches: 'pois chiche|حمص',
      haricots_blancs: 'haricot blanc|haricot sec|لوبيا',
      sucre: 'sucre|sucre semoule|sucre poudre|سكر|سانيدة',
      sucre_morceaux: 'sucre morceau|sucre en morceau|sucre pain|قالب سكر|مقرط',
      sel: 'sel|ملح',
      huile: 'huile|huile table|huile tournesol|huile friture|زيت|زيت المائدة',
      huile_olive: 'huile olive|زيت الزيتون|زيت العود',
      vinaigre: 'vinaigre|خل',
      eau_rose: 'eau rose|eau de rose|eau fleur oranger|eau de fleur|ماء الورد|ماء الزهر',
      thon_conserve: '~thon|thon conserve|thon huile|thon tomate|boite thon|تون',
      tomates_conserve: 'tomate concassee|tomate pelee|tomate conserve|pulpe tomate',
      concentre_tomate: 'concentre tomate|concentre|double concentre|معجون طماطم|ماطيشة مصبرة',
      mais_conserve: 'mai conserve|mai doux',
      miel: 'miel|عسل',
      confiture: 'confiture|مربى|كونفيتور',
      pate_chocolat: 'pate tartiner|nutella|pate chocolat',
    },
    epices: {
      poivre: 'poivre|poivre noir|فلفل أسود|الإبزار|ابزار',
      cumin: 'cumin|كمون',
      paprika: 'paprika|piment doux|tahmira|فلفلة حلوة|تحميرة',
      ras_el_hanout: 'ras el hanout|ras hanout|رأس الحانوت',
      gingembre_moulu: 'gingembre moulu|gingembre poudre|gingembre en poudre|سكينجبير مطحون|زنجبيل مطحون',
      sesame: 'sesame|graine sesame|jeljlane|سمسم|جنجلان',
      curcuma: 'curcuma|قرقم|خرقوم',
      safran: 'safran|colorant|colorant alimentaire|safran colorant|زعفران|صفرة',
      cannelle: 'cannelle|قرفة',
    },
    sauces: {
      ketchup: 'ketchup|كاتشب',
      mayonnaise: 'mayonnaise|mayo|مايونيز',
      moutarde: 'moutarde|خردل',
      harissa: 'harissa|هريسة',
      barbecue: 'barbecue|bbq|sauce barbecue',
      algerienne: 'algerienne|sauce algerienne',
      sauce_blanche: 'sauce blanche|sauce yaourt|tzatziki',
      samourai: 'samourai|samurai',
      sweet_chili: 'sweet chili|sauce piquante|chili',
      soja: 'soja|soy|sauce soja',
      cocktail: 'cocktail|sauce cocktail|sauce rose',
      sauce_fromage: 'sauce fromagere|sauce fromage|cheddar sauce',
      pesto: 'pesto',
      sauce_pizza: 'sauce pizza|sauce tomate|coulis tomate',
      sauce_burger: 'sauce burger|sauce big|sauce andalouse|andalouse',
      caesar: 'caesar|cesar|sauce cesar',
      vinaigrette: 'vinaigrette',
      sirop_chocolat: 'sirop chocolat|nappage chocolat|sauce chocolat|topping chocolat',
      caramel: 'caramel|sirop caramel|nappage caramel',
      sirop_menthe: 'sirop menthe',
      sirop_vanille: 'sirop vanille|sirop noisette|~sirop|vanille',
      grenadine: 'grenadine|sirop fraise',
      balsamique: 'balsamique|creme balsamique',
      tahini: 'tahini|tahina|طحينة',
    },
    boissons: {
      eau_pack: '~eau|pack eau|eau+pack|eau minerale|eau plate|ماء|سيدي علي|سيدي حرازم',
      eau_gazeuse: 'eau gazeuse|oulmes|perrier|غازية',
      canette_cola: 'cola|coca|soda|canette|pepsi|كوكا',
      canette_orange: 'fanta|soda orange|canette orange|orangina',
      jus_orange: 'jus orange|~jus|عصير',
      jus_pomme: 'jus pomme|عصير التفاح',
      jus_citron: 'jus citron|citronnade|limonade',
      cafe_grains: 'cafe|cafe grain|cafe en grain|قهوة',
      cafe_moulu: 'cafe moulu|cafe poudre|capsule',
      the_vert: 'the|the vert|gunpowder|أتاي|شاي',
    },
    emballages: {
      gobelets: 'gobelet|verre carton|cup|كأس',
      pailles: 'paille',
      boite_burger: 'boite burger|boite repas|boite carton|clamshell',
      boite_pizza: 'boite pizza|carton pizza',
      barquette_alu: 'barquette alu|barquette aluminium|aluminium plat',
      barquette_plastique: 'barquette|barquette livraison|barquette plastique|boite plastique',
      rouleau_caisse: 'rouleau caisse|rouleau papier caisse|papier caisse|papier thermique|bobine|rouleau thermique',
      sac_kraft: '~sac|sac kraft|sac emporter|sac papier|ميكة|خنشة',
      serviettes: 'serviette|serviette papier|كلينكس',
      film: 'film|film alimentaire|cellophane',
      papier_alu: 'papier alu|papier aluminium|aluminium|alu',
      gants: 'gant|gant jetable',
    },
    entretien: {
      liquide_vaisselle: 'liquide vaisselle|vaisselle|produit vaisselle|savon|صابون',
      javel: 'javel|eau de javel|desinfectant|جافيل',
      sacs_poubelle: 'sac poubelle|poubelle|ميكة الزبل',
      essuie_tout: 'essuie tout|sopalin|papier menage|rouleau essuie',
      eponge: 'eponge|grattoir|جفاف',
      butane: 'butane|gaz|bouteille gaz|بوطة|غاز',
      charbon: 'charbon|charbon bois|فحم|فاخر',
    },
  };

  var STOP = { de: 1, d: 1, du: 1, des: 1, la: 1, le: 1, les: 1, l: 1, a: 1, au: 1, aux: 1, en: 1, et: 1, pour: 1, x: 1, kg: 1, g: 1, l: 1, ml: 1, cl: 1, litre: 1, litres: 1, un: 1, une: 1 };
  function fold(s) {
    var out = String(s == null ? '' : s).toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
    try { out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (_) {}
    return out;
  }
  function tokens(s) {
    return fold(s).replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim().split(/\s+/).filter(function (w) { return w && !STOP[w] && !/^\d+$/.test(w); })
      .map(function (w) { return w.length > 3 && /[sx]$/.test(w) && /^[a-z]+$/.test(w) ? w.slice(0, -1) : w; });
  }

  var FAMILY = {}; var ENTRIES = [];
  Object.keys(W).forEach(function (fam) {
    Object.keys(W[fam]).forEach(function (key) {
      FAMILY[key] = fam;
      W[fam][key].split('|').forEach(function (phrase) {
        phrase = phrase.trim(); if (!phrase) return;
        var weak = phrase.charAt(0) === '~' ? 0 : 1; if (!weak) phrase = phrase.slice(1);
        if (/[\u0600-\u06ff]/.test(phrase)) ENTRIES.push({ key: key, ar: phrase, n: 1, w: weak });
        else if (phrase.indexOf('+') > 0) { var a = phrase.split('+').map(function (x) { return tokens(x)[0]; }).filter(Boolean); if (a.length) ENTRIES.push({ key: key, all: a, n: a.length + 5, w: weak }); }
        else { var t = tokens(phrase); if (t.length) ENTRIES.push({ key: key, t: t, n: t.length, w: weak }); }
      });
    });
  });

  var memo = Object.create(null);
  /* Clé de photo pour un nom d'article, ou '' quand rien ne lui ressemble. */
  function match(name) {
    var raw = String(name || ''); if (!raw.trim()) return '';
    if (raw in memo) return memo[raw];
    var t = tokens(raw), best = null;
    ENTRIES.forEach(function (e) {
      var pos = -1;
      if (e.ar) { if (raw.indexOf(e.ar) >= 0) pos = raw.indexOf(e.ar) / 100; }
      else if (e.all) { if (e.all.every(function (w) { return t.indexOf(w) >= 0; })) pos = t.indexOf(e.all[0]); }
      else {
        for (var i = 0; i + e.t.length <= t.length; i++) {
          var ok = true; for (var j = 0; j < e.t.length; j++) if (t[i + j] !== e.t[j]) { ok = false; break; }
          if (ok) { pos = i; break; }
        }
      }
      if (pos < 0) return;
      if (!best || e.w > best.w || (e.w === best.w && (e.n > best.n || (e.n === best.n && pos < best.pos)))) best = { key: e.key, n: e.n, pos: pos, w: e.w };
    });
    return (memo[raw] = best ? best.key : '');
  }
  function src(key) { return key && FAMILY[key] ? BASE + key + '.webp?v=' + V : ''; }
  function family(key) { return FAMILY[key] || ''; }
  /* La catégorie que le patron a donnée à l'article, rapprochée d'une famille. */
  var CAT = { legume: 'legumes', legumes: 'legumes', fruit: 'fruits', fruits: 'fruits', herbe: 'herbes', herbes: 'herbes', viande: 'viandes', viandes: 'viandes', boucherie: 'viandes', volaille: 'viandes', poisson: 'poissons', poissons: 'poissons', 'produits-de-la-mer': 'poissons', marée: 'poissons',
    laitier: 'cremerie', laitiers: 'cremerie', cremerie: 'cremerie', 'produits-laitiers': 'cremerie', boulangerie: 'boulangerie', pain: 'boulangerie', epicerie: 'epicerie', 'epicerie-seche': 'epicerie', conserves: 'epicerie', epice: 'epices', epices: 'epices',
    sauce: 'sauces', sauces: 'sauces', condiments: 'sauces', boisson: 'boissons', boissons: 'boissons', emballage: 'emballages', emballages: 'emballages', consommables: 'emballages', entretien: 'entretien', hygiene: 'entretien', nettoyage: 'entretien' };
  function familyOf(item) {
    var key = photoKey(item); if (key) return FAMILY[key];
    var c = fold(item && (item.cat || item.category || item.categoryId) || '').replace(/\s+/g, '-');
    return CAT[c] || 'autres';
  }
  /* La photo d'un article : le choix du patron d'abord, sinon son nom. */
  function photoKey(item) {
    if (!item) return '';
    var forced = String(item.photoKey || '');
    if (forced === 'none') return '';
    if (forced && FAMILY[forced]) return forced;
    return match(item.name);
  }
  function familyLabel(fam, lang) { var row = FAMILIES[fam] || FAMILIES.autres; return lang === 'en' ? row[1] : lang === 'ar' ? row[2] : row[0]; }
  function keys() { return Object.keys(FAMILY); }

  /* ---------- le bon de commande ---------- */
  function business() {
    var b = {}; try { b = (window.KiwiReceipt && window.KiwiReceipt.business && window.KiwiReceipt.business()) || {}; } catch (_) {}
    var look = {}; try { look = ((window.KiwiReceipt && window.KiwiReceipt.config && window.KiwiReceipt.config()) || {}).look || {}; } catch (_) {}
    var legal = b.legal || {};
    return { name: String(look.header || b.tradeName || b.name || '').trim(), logo: look.logoOn === false ? '' : String(look.logo || b.logo || ''),
      address: String(legal.address || '').trim(), city: String(legal.city || '').trim(), phone: String(legal.phone || '').trim(), email: String(legal.email || '').trim(), ice: String(legal.ice || '').trim() };
  }
  function qtyText(q) { var n = Math.round((+q || 0) * 1000) / 1000; return String(n).replace('.', ','); }
  function dateText(ts) { try { return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ts || Date.now())); } catch (_) { return ''; } }
  /* order : { number, createdAt, expectedDate, note, lines:[{name, qty, unit, packText}] }, supplier : { name } */
  function orderText(order, supplier, biz) {
    biz = biz || business();
    var lines = (order.lines || []).map(function (l) { return '• ' + (l.name || '') + ' : ' + qtyText(l.qty) + ' ' + (l.packText || l.unit || ''); });
    return [
      'Bonjour' + (supplier && supplier.name ? ' ' + supplier.name : '') + ',',
      '',
      'Bon de commande ' + (order.number || '') + (biz.name ? ' · ' + biz.name : ''),
      dateText(order.createdAt),
      '',
    ].concat(lines).concat([
      '',
      order.expectedDate ? 'Livraison souhaitée : ' + order.expectedDate : '',
      order.note ? 'Note : ' + order.note : '',
      [biz.name, biz.address, biz.city].filter(Boolean).join(', '),
      biz.phone ? 'Tél. ' + biz.phone : '',
      '',
      'Merci.',
    ]).filter(function (x, i, a) { return x !== '' || (a[i - 1] !== '' && i > 0); }).join('\n').trim();
  }

  var VENDOR = '/assets/vendor/month-report/', libs = null;
  function script(name) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = VENDOR + name; s.onload = ok; s.onerror = function () { ko(new Error('pdf-library-unavailable')); }; document.head.appendChild(s); }); }
  function deps() {
    if (!libs) libs = (async function () {
      if (!(window.jspdf && window.jspdf.jsPDF)) await script('jspdf.umd.min.js');
      var fonts = {};
      for (var name of ['InterTight-Regular', 'InterTight-Semibold']) {
        var r = await fetch(VENDOR + name + '.ttf', { credentials: 'same-origin' }); if (!r.ok) throw new Error('pdf-font-unavailable');
        var bytes = new Uint8Array(await r.arrayBuffer()), text = '';
        for (var i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        fonts[name] = btoa(text);
      }
      return fonts;
    })().catch(function (e) { libs = null; throw e; });
    return libs;
  }
  /* Une image (webp, png, data URI) redessinée en PNG pour jsPDF. */
  function toPng(url, size) {
    return new Promise(function (ok) {
      if (!url) { ok(''); return; }
      var img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          var s = size || 128, w = img.naturalWidth || s, h = img.naturalHeight || s, k = Math.min(1, s / Math.max(w, h));
          var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok({ data: c.toDataURL('image/png'), w: c.width, h: c.height });
        } catch (_) { ok(''); }
      };
      img.onerror = function () { ok(''); };
      img.src = url;
    });
  }
  async function pdf(order, supplier, biz) {
    biz = biz || business();
    var fonts = await deps();
    var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true });
    doc.addFileToVFS('InterTight-Regular.ttf', fonts['InterTight-Regular']); doc.addFont('InterTight-Regular.ttf', 'InterTight', 'normal');
    doc.addFileToVFS('InterTight-Semibold.ttf', fonts['InterTight-Semibold']); doc.addFont('InterTight-Semibold.ttf', 'InterTight', 'bold');
    var ink = [10, 15, 13], atlas = [11, 110, 79], muted = [93, 98, 96], paper = [247, 245, 240], rule = [215, 219, 214];
    doc.setProperties({ title: 'Bon de commande ' + (order.number || ''), creator: 'Kiwi', author: biz.name || '' });
    var y = 18, left = 16, right = 194;
    function bg() { doc.setFillColor.apply(doc, paper); doc.rect(0, 0, 210, 297, 'F'); }
    bg();
    var logo = await toPng(biz.logo, 240);
    var tx = left;
    if (logo) { var lh = 18, lw = Math.min(40, lh * logo.w / logo.h); try { doc.addImage(logo.data, 'PNG', left, y - 4, lw, lh); tx = left + lw + 6; } catch (_) {} }
    doc.setFont('InterTight', 'bold'); doc.setFontSize(15); doc.setTextColor.apply(doc, ink); doc.text(biz.name || 'Commerce', tx, y + 2);
    doc.setFont('InterTight', 'normal'); doc.setFontSize(9.5); doc.setTextColor.apply(doc, muted);
    var info = [[biz.address, biz.city].filter(Boolean).join(', '), [biz.phone ? 'Tél. ' + biz.phone : '', biz.email].filter(Boolean).join(' · '), biz.ice ? 'ICE ' + biz.ice : ''].filter(Boolean);
    info.forEach(function (line, i) { doc.text(line, tx, y + 8 + i * 4.6); });
    doc.setFont('InterTight', 'bold'); doc.setFontSize(9); doc.setTextColor.apply(doc, atlas); doc.text('BON DE COMMANDE', right, y + 2, { align: 'right' });
    doc.setFontSize(13); doc.setTextColor.apply(doc, ink); doc.text(String(order.number || ''), right, y + 8.5, { align: 'right' });
    doc.setFont('InterTight', 'normal'); doc.setFontSize(9.5); doc.setTextColor.apply(doc, muted); doc.text(dateText(order.createdAt), right, y + 14, { align: 'right' });
    y += Math.max(26, 12 + info.length * 4.6);
    doc.setDrawColor.apply(doc, rule); doc.line(left, y, right, y); y += 8;
    doc.setFont('InterTight', 'normal'); doc.setFontSize(9); doc.setTextColor.apply(doc, muted); doc.text('Fournisseur', left, y);
    if (order.expectedDate) doc.text('Livraison souhaitée', 120, y);
    y += 5.5; doc.setFont('InterTight', 'bold'); doc.setFontSize(12); doc.setTextColor.apply(doc, ink); doc.text(String((supplier && supplier.name) || ''), left, y);
    if (order.expectedDate) doc.text(String(order.expectedDate), 120, y);
    if (supplier && supplier.phone) { y += 5; doc.setFont('InterTight', 'normal'); doc.setFontSize(9.5); doc.setTextColor.apply(doc, muted); doc.text(String(supplier.phone), left, y); }
    y += 10;
    /* le tableau : photo · article · quantité */
    var rowH = 15;
    doc.setFillColor.apply(doc, atlas); doc.rect(left, y, right - left, 8, 'F');
    doc.setFont('InterTight', 'bold'); doc.setFontSize(9); doc.setTextColor.apply(doc, paper);
    doc.text('Article', left + 20, y + 5.4); doc.text('Quantité', right - 4, y + 5.4, { align: 'right' });
    y += 8;
    var lines = order.lines || [];
    var pics = await Promise.all(lines.map(function (l) { return toPng(src(l.photo || ''), 96); }));
    for (var i = 0; i < lines.length; i++) {
      if (y + rowH > 270) { doc.addPage(); bg(); y = 20; }
      var l = lines[i];
      if (i % 2) { doc.setFillColor(239, 241, 235); doc.rect(left, y, right - left, rowH, 'F'); }
      if (pics[i]) { try { doc.addImage(pics[i].data, 'PNG', left + 3, y + 1.5, 12, 12); } catch (_) {} }
      doc.setFont('InterTight', 'bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, ink);
      doc.text(doc.splitTextToSize(String(l.name || ''), 110)[0] || '', left + 20, y + 9.2);
      doc.text(qtyText(l.qty) + ' ' + String(l.packText || l.unit || ''), right - 4, y + 9.2, { align: 'right' });
      doc.setDrawColor.apply(doc, rule); doc.line(left, y + rowH, right, y + rowH);
      y += rowH;
    }
    y += 8;
    if (order.note) { doc.setFont('InterTight', 'normal'); doc.setFontSize(10); doc.setTextColor.apply(doc, ink); doc.splitTextToSize('Note : ' + order.note, right - left).forEach(function (t) { doc.text(t, left, y); y += 5; }); }
    var pages = doc.getNumberOfPages();
    for (var p = 1; p <= pages; p++) {
      doc.setPage(p); doc.setFont('InterTight', 'normal'); doc.setFontSize(8); doc.setTextColor.apply(doc, muted);
      doc.text((biz.name || '') + ' · ' + (order.number || '') + ' · envoyé avec Kiwi', left, 287);
      if (pages > 1) doc.text(p + ' / ' + pages, right, 287, { align: 'right' });
    }
    return doc.output('blob');
  }
  function fileName(order, biz) {
    var n = String((biz && biz.name) || 'commerce').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'commerce';
    return 'Bon-de-commande-' + (order.number || 'Kiwi') + '-' + n + '.pdf';
  }
  /* Partage le PDF (feuille de partage : WhatsApp, e-mail…) ; sinon le télécharge. */
  async function sharePdf(order, supplier) {
    var biz = business(), blob = await pdf(order, supplier, biz), name = fileName(order, biz);
    try {
      var file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return 'shared'; }
    } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    return 'downloaded';
  }
  function waDigits(phone) {
    try { if (window.KiwiPhone && window.KiwiPhone.whatsapp) { var n = window.KiwiPhone.whatsapp(phone); if (n) return n; } } catch (_) {}
    var d = String(phone || '').replace(/[^\d+]/g, '');
    if (/^0[567]\d{8}$/.test(d)) return '212' + d.slice(1);
    if (/^\+[1-9]\d{6,14}$/.test(d)) return d.slice(1);
    if (/^00[1-9]\d{6,14}$/.test(d)) return d.slice(2);
    if (/^212[567]\d{8}$/.test(d)) return d;
    return '';
  }
  /* Ouvre la conversation du fournisseur avec le bon déjà écrit. */
  function whatsapp(phone, text) {
    var n = waDigits(phone); if (!n) return false;
    var url = 'https://wa.me/' + n + '?text=' + encodeURIComponent(text || '');
    /* Jamais location.href : sur la caisse, ce serait quitter la caisse. Avec 'noopener',
       window.open rend toujours null : on coupe l'opener à la main, et si la fenêtre est
       bloquée, un lien _blank ouvre WhatsApp (l'app sur iPad et téléphone). */
    try {
      var w = window.open(url, '_blank');
      if (w) { try { w.opener = null; } catch (_) {} return true; }
      var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      document.body.appendChild(a); a.click(); a.remove();
      return true;
    } catch (_) { return false; }
  }

  window.KiwiStockPics = Object.freeze({
    match: match, src: src, family: family, familyOf: familyOf, photoKey: photoKey, familyLabel: familyLabel,
    families: function () { return ORDER.slice(); }, keys: keys, fold: fold,
    business: business, orderText: orderText, pdf: pdf, sharePdf: sharePdf, whatsapp: whatsapp, waDigits: waDigits,
  });
  /* Le tableau de bord (Stock › Commandes) reçoit le kit par cet événement plutôt que de lire le global. */
  try { document.dispatchEvent(new CustomEvent('kiwi-stock-pics', { detail: window.KiwiStockPics })); } catch (_) {}
})();
