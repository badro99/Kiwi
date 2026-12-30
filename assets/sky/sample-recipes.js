/* Kiwi · the sample café knows what goes into its dishes.
 *
 * Fifteen recipes made of the café's own stock (assets/venues/data.js), put there once through the recipes' own door
 * (KiwiRestaurantRecipes.save): from then on they are ordinary recipes, to open, change or remove. The last line of each is
 * bought outside the stock and carries its price: what the dish costs stays, to the centime, what the tickets, the reports and
 * the margins of the demo already say (KiwiDemoClock.card). Never in a real shop. */
(() => {
  'use strict';
  const root = document.documentElement, KEY = 'kiwiSkySampleRecipes', SHOP = 'cafeAtlas'; if (!root.classList.contains('kiwi-local-demo')) return;
  /* French name of the dish : minutes, [article of the stock, quantity, unit]…, what is bought outside the stock in fr, en, ar */
  const R = {
    'Tajine kefta œuf': [25, [['01', 180, 'g'], ['33', 2, 'unité'], ['08', 200, 'g'], ['09', 80, 'g'], ['20', 20, 'ml'], ['38', 1, 'unité']], ['Épices et coriandre', 'Spices and coriander', 'توابل وقزبر']],
    'Tajine poulet citron': [55, [['02', 450, 'g'], ['16', 80, 'g'], ['09', 150, 'g'], ['20', 30, 'ml'], ['28', .1, 'g'], ['38', 1, 'unité']], ['Olives et citron confit', 'Olives and preserved lemon', 'زيتون وحامض مصير']],
    'Couscous végétarien': [45, [['22', 150, 'g'], ['11', 150, 'g'], ['12', 150, 'g'], ['10', 120, 'g'], ['09', 100, 'g'], ['20', 30, 'ml'], ['32', 20, 'g'], ['27', 3, 'g']], ['Pois chiches et raisins secs', 'Chickpeas and raisins', 'حمص وزبيب']],
    'Brochettes de poulet': [20, [['02', 400, 'g'], ['20', 20, 'ml'], ['26', 4, 'g'], ['25', 3, 'g'], ['16', 50, 'g'], ['38', 1, 'unité']], ['Garniture', 'Side salad', 'مرافقات']],
    'Pastilla aux fruits de mer': [50, [['07', 160, 'g'], ['06', 100, 'g'], ['37', .3, 'paquet'], ['32', 30, 'g'], ['13', .3, 'botte'], ['16', 50, 'g']], ['Vermicelles et épices', 'Vermicelli and spices', 'شعرية وتوابل']],
    'Pastilla au poulet': [50, [['02', 350, 'g'], ['37', .3, 'paquet'], ['33', 2, 'unité'], ['32', 30, 'g'], ['24', 20, 'g'], ['09', 100, 'g']], ['Amandes et cannelle', 'Almonds and cinnamon', 'لوز وقرفة']],
    'Salade marocaine': [10, [['08', 250, 'g'], ['09', 80, 'g'], ['20', 25, 'ml'], ['16', 30, 'g'], ['14', .3, 'botte']], ['Concombre et poivron', 'Cucumber and pepper', 'خيار وفلفل']],
    'Zaalouk': [30, [['08', 150, 'g'], ['20', 20, 'ml'], ['13', .15, 'botte'], ['25', 1, 'g']], ['Aubergines et ail', 'Aubergine and garlic', 'باذنجان وثوم']],
    'Harira': [40, [['08', 150, 'g'], ['09', 50, 'g'], ['23', 20, 'g'], ['13', .15, 'botte'], ['33', .5, 'unité']], ['Lentilles et pois chiches', 'Lentils and chickpeas', 'عدس وحمص']],
    'Msemen beurre & miel': [8, [['18', 60, 'g'], ['23', 50, 'g'], ['32', 10, 'g']], ['Miel', 'Honey', 'عسل']],
    'Baghrir': [8, [['18', 70, 'g'], ['23', 30, 'g'], ['32', 12, 'g']], ['Miel et levure', 'Honey and yeast', 'عسل وخميرة']],
    'Crème brûlée': [15, [['33', 2, 'unité'], ['29', 100, 'ml'], ['24', 40, 'g']], ['Crème et vanille', 'Cream and vanilla', 'قشدة وفانيليا']],
    'Thé à la menthe': [5, [['36', 3, 'g'], ['15', .2, 'botte'], ['24', 30, 'g']], ['Fleur d’oranger', 'Orange blossom', 'ماء زهر']],
    'Orange pressée': [3, [], ['Oranges', 'Oranges', 'برتقال']],
    'Café noir': [2, [['24', 10, 'g']], ['Café en grains', 'Coffee beans', 'بن']],
  };
  /* the goods of the sample stock are written in French only: here is how they are called in the two other languages */
  const G = 'Viande hachée bœuf|Minced beef|لحم بقري مفروم;Poulet entier|Whole chicken|دجاج كامل;Agneau épaule|Lamb shoulder|كتف الغنم;Merguez|Merguez|مرقاز;Thon en conserve|Tinned tuna|طون معلب;Poisson frais (sole)|Fresh fish (sole)|سمك طري (صول);Crevettes|Prawns|قمرون;Tomates fraîches|Fresh tomatoes|طماطم طرية;Oignons|Onions|بصل;Pommes de terre|Potatoes|بطاطس;Courgettes|Courgettes|كوسة;Carottes|Carrots|جزر;Coriandre fraîche|Fresh coriander|قزبر طري;Persil|Parsley|معدنوس;Menthe fraîche|Fresh mint|نعناع طري;Citrons|Lemons|حامض;Avocats|Avocados|أفوكادو;Semoule fine|Fine semolina|سميد رقيق;Riz long|Long-grain rice|أرز طويل;Huile d\'olive extra vierge|Extra virgin olive oil|زيت زيتون بكر;Huile de tournesol|Sunflower oil|زيت عباد الشمس;Couscous fin|Fine couscous|كسكس رقيق;Farine blé tendre|Wheat flour|دقيق القمح;Sucre blanc|White sugar|سكر أبيض;Cumin moulu|Ground cumin|كمون مطحون;Paprika doux|Sweet paprika|تحميرة حلوة;Ras el hanout|Ras el hanout|راس الحانوت;Safran|Saffron|زعفران;Lait entier|Whole milk|حليب كامل;Yaourt nature|Plain yoghurt|ياغورت طبيعي;Fromage frais|Fresh cheese|جبن طري;Beurre|Butter|زبدة;Œufs|Eggs|بيض;Coca-Cola 33cl|Coca-Cola 33cl|كوكاكولا 33cl;Eau minérale 50cl|Mineral water 50cl|ماء معدني 50cl;Thé vert en vrac|Loose green tea|شاي أخضر;Pâte à pastilla|Pastilla sheets|ورقة البسطيلة;Pain rond traditionnel|Traditional round bread|خبز تقليدي;Serviettes papier|Paper napkins|مناديل ورقية;Sacs poubelle 100L|Bin bags 100L|أكياس القمامة 100L'.split(';').map((x) => x.split('|'));
  const said = [...G, ...Object.values(R).map((r) => r[2])], to = (n) => Object.fromEntries(said.flatMap((x) => [0, 1, 2].filter((k) => k !== n).map((k) => [x[k], x[n]]))); if (window.KiwiSkyWords) window.KiwiSkyWords.more({ fr: to(0), en: to(1), ar: to(2) });
  const lang = () => ({ en: 1, ar: 2 })[root.lang] || 0;
  function put() {
    const B = window.KiwiRestaurantRecipes, M = window.KiwiMenuStore, D = window.KiwiDemoClock, V = window.KiwiVenue; if (!B || !M || !D || !D.card || !V || V.getVenue() !== SHOP || window.KiwiEnv.isReal()) return;
    const S = B.inventory(SHOP), items = M.items(SHOP); if (!S.length || !items.length) return; try { if (localStorage.getItem(KEY)) return; localStorage.setItem(KEY, '1'); } catch (_) { return; } if (B.all(SHOP).length) return;
    D.card(SHOP).forEach((x) => {
      const r = R[x.all[0]], it = items.find((i) => x.all.includes(i.name)); if (!r || !it || !x.cost) return;
      const L = r[1].map(([id, qty, unit]) => ({ stockId: 'inv' + id, name: (S.find((s) => s.id === 'inv' + id) || {}).name, qty, unit })).filter((l) => l.name), known = L.reduce((n, l) => n + (B.ingredientInfo(l, SHOP).lineCost || 0), 0), rest = Math.round((x.cost - known) * 1e4) / 1e4;
      if (rest > 0) B.save(it.id, { itemName: it.name, portions: 1, prepMinutes: r[0], ingredients: [...L, { name: r[2][lang()], qty: 1, unit: '', price: rest }], steps: [] }, SHOP);
    });
  }
  /* the storeroom of the sample uses what these recipes take (sample-week.js) */
  window.addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'recipes') e.detail.take(R); });
  put(); document.addEventListener('kiwi:dashboard-owners-ready', put, { once: true }); window.addEventListener('kiwi:venuechange', put);
})();
