/* Kiwi · private restaurant recipes, stock usage and cost bridge. */
(function () {
  'use strict';
  if (!window.KiwiStore || window.KiwiRestaurantRecipes) return;

  const clean = (v) => String(v == null ? '' : v).trim();
  const units = () => window.KiwiRestaurantUnits;
  const norm = (v) => clean(v).toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const number = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
  const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
  /* Two decimals is money. A pinch of salt against a 25 kg sack is not. */
  const fine = (n) => Math.round((Number(n) || 0) * 1e6) / 1e6;
  const venue = (id) => id || window.KiwiVenue?.getCurrentVenueData?.()?.id || window.KiwiVenue?.getVenue?.() || null;
  /* Fusion de deux appareils : une fiche effacée (pierre tombale `removed[id]`
   * sur l'horloge `updatedAt`) ne revient pas quand un appareil en retard la
   * renvoie ; à égalité d'horloge l'effacement gagne, et entre deux fiches du
   * même instant le contenu départage, donc l'ordre de fusion ne change rien. */
  const stable = (v) => {
    if (!v || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  };
  function mergeRecipeDocs(mine, theirs) {
    const a = (mine && mine.items) || {}, b = (theirs && theirs.items) || {};
    const gone = {};
    [mine && mine.removed, theirs && theirs.removed].forEach((m) => {
      Object.keys(m || {}).forEach((id) => { const t = +m[id]; if (Number.isFinite(t) && t > 0 && !(gone[id] >= t)) gone[id] = t; });
    });
    const horizon = Date.now() - 400 * 864e5;
    Object.keys(gone).forEach((id) => { if (gone[id] < horizon) delete gone[id]; });
    const items = {};
    new Set([...Object.keys(b), ...Object.keys(a)]).forEach((id) => {
      const x = a[id], y = b[id];
      let w = x || y;
      if (x && y) {
        const ax = +x.updatedAt || 0, ay = +y.updatedAt || 0;
        w = ax !== ay ? (ax > ay ? x : y) : (stable(x) >= stable(y) ? x : y);
      }
      if (gone[id] != null && gone[id] >= (+w.updatedAt || 0)) return;
      items[id] = w;
    });
    return Object.assign({}, theirs || {}, mine || {}, { items, removed: gone });
  }
  const store = window.KiwiStore.define('recipes', {
    blank: () => ({ items: {}, removed: {} }), cloud: true, merge: mergeRecipeDocs,
    isEmpty: (d) => !d || !d.items || (!Object.keys(d.items).length && !Object.keys(d.removed || {}).length),
  });

  /* Coût simple : le propriétaire écrit lui-même le prix de la portion de
   * l'ingrédient (`price`, en MAD, pour la recette entière). Une telle ligne
   * n'appartient à aucun article : jamais liée au stock, jamais décomptée par
   * la caisse, son prix est son coût. Vide = pas de prix saisi (jamais 0). */
  const manualPrice = (v) => {
    if (v == null || String(v).trim() === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? fine(n) : null;
  };
  const isManual = (line) => !!line && line.price != null;
  /* Le coût total écrit par le patron pour UNE portion vendue (`totalCost`, MAD) :
   * il est le coût du plat, ingrédients remplis ou non. Vide ou 0 : absent, les
   * ingrédients décident. Jamais sur une préparation. */
  const typedTotal = (v) => { const n = manualPrice(v); return n > 0 ? n : null; };
  /* PRÉPARATIONS. Une recette qui ne se vend pas (« Poulet épicé ») : elle rend
   * une quantité dans une unité (`portions` 7, `yieldUnit` kg) et entre dans les
   * plats comme une ligne `recipeId`. Le document `costs` la reçoit en ligne
   * { sub, qty } dans l'unité rendue : cost.js la chiffre, inventory-consumption
   * sort ses matières premières du stock à la vente du plat. */
  const isPrepId = (id) => /^prep:/.test(clean(id));
  function newPrepId() { return 'prep:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function normalizeIngredient(value) {
    if (typeof value === 'string') return { stockId: '', name: clean(value), qty: 0, unit: '' };
    const v = value || {};
    const price = manualPrice(v.price);
    const recipeId = price == null ? clean(v.recipeId) : '';
    const out = {
      stockId: price == null && !recipeId ? clean(v.stockId || v.invId) : '',
      name: clean(v.name),
      qty: number(v.qty),
      unit: units()?.normalize?.(v.unit, '') || clean(v.unit),
    };
    if (price != null) out.price = price;
    if (recipeId) out.recipeId = recipeId;
    return out;
  }
  /* Plafonds d'une fiche. À l'enregistrement, dépasser est REFUSÉ (jamais
   * coupé en silence : les lignes en trop disparaissaient sans un mot, comme
   * pour la fidélité, décision du 4 nov.). normalizeRecipe ne coupe plus rien
   * non plus : une fiche déjà trop longue (appareil ancien, import) se lit
   * entière, et c'est save() qui la refuse tant qu'elle dépasse. */
  const MAX_INGREDIENTS = 80;
  const MAX_STEPS = 40;
  /* Une étape de la méthode : son texte reste dans `steps` (une chaîne, comme
   * avant : un appareil plus ancien la lit toujours), le temps, le feu et la
   * température vont à la même place dans `stepInfo`. Un appareil ancien qui
   * réenregistre perd ces repères, jamais le texte. */
  const HEATS = ['low', 'mid', 'high', 'oven', 'fry', 'grill', 'steam', 'cold'];
  const stepText = (s) => clean(s && typeof s === 'object' ? s.text : s);
  function normalizeStepInfo(v) {
    const o = {}, m = number(v && v.min), t = v && v.temp !== '' && v.temp != null ? Number(v.temp) : NaN;
    if (m > 0) o.min = Math.min(1440, Math.round(m * 10) / 10);
    if (v && HEATS.includes(clean(v.heat))) o.heat = clean(v.heat);
    if (Number.isFinite(t) && t >= -40 && t <= 400) o.temp = Math.round(t);
    return Object.keys(o).length ? o : null;
  }
  function normalizeSteps(value) {
    const info = Array.isArray(value.stepInfo) ? value.stepInfo : [];
    const pairs = (Array.isArray(value.steps) ? value.steps : [])
      .map((s, i) => [stepText(s), normalizeStepInfo(s && typeof s === 'object' ? s : info[i])])
      .filter((p) => p[0]);
    return { steps: pairs.map((p) => p[0]), ...(pairs.some((p) => p[1]) ? { stepInfo: pairs.map((p) => p[1] || {}) } : {}) };
  }
  function tooLong(value) {
    const ing = (Array.isArray(value?.ingredients) ? value.ingredients : []).map(normalizeIngredient).filter((x) => x.name || x.stockId).length;
    const steps = (Array.isArray(value?.steps) ? value.steps : []).map(stepText).filter(Boolean).length;
    return ing > MAX_INGREDIENTS || steps > MAX_STEPS;
  }
  function normalizeRecipe(value, itemId) {
    if (!value) return null;
    const prep = value.kind === 'prep' || isPrepId(value.itemId || itemId);
    const total = prep ? null : typedTotal(value.totalCost);
    return {
      itemId: clean(value.itemId || itemId),
      ...(prep ? { kind: 'prep', yieldUnit: units()?.normalize?.(value.yieldUnit, '') || clean(value.yieldUnit) || 'kg' } : {}),
      itemName: clean(value.itemName),
      portions: prep ? (number(value.portions || value.yield) || 1) : Math.max(1, number(value.portions || value.yield) || 1),
      prepMinutes: number(value.prepMinutes),
      ...(total != null ? { totalCost: total } : {}),
      ingredients: (Array.isArray(value.ingredients) ? value.ingredients : []).map(normalizeIngredient).filter((x) => x.name || x.stockId),
      ...normalizeSteps(value),
      note: clean(value.note || value.notes).slice(0, 4000),
      updatedAt: number(value.updatedAt) || Date.now(),
    };
  }
  function all(id) {
    return Object.entries(store.get(venue(id)).items || {}).map(([itemId, value]) => normalizeRecipe(value, itemId)).filter(Boolean);
  }
  function get(itemId, itemName, id) {
    const map = store.get(venue(id)).items || {};
    if (itemId && map[itemId]) return normalizeRecipe(map[itemId], itemId);
    const name = norm(itemName);
    const hit = name ? Object.entries(map).find(([key, r]) => !isPrepId(key) && r?.kind !== 'prep' && norm(r.itemName) === name) : null;
    return hit ? normalizeRecipe(hit[1], hit[0]) : null;
  }
  // Private to one panel render. Match get() on raw keys and names before normalization.
  function panelBook(id) {
    const map = store.get(venue(id)).items || {};
    const byId = new Map(), byName = new Map(), list = [];
    for (const [key, raw] of Object.entries(map)) {
      const row = normalizeRecipe(raw, key);
      if (!row) continue;
      list.push(row);
      byId.set(key, row);
      const name = norm(raw.itemName);
      if (name && !isPrepId(key) && raw.kind !== 'prep' && !byName.has(name)) byName.set(name, row);
    }
    return {
      all: list,
      get(itemId, itemName) {
        if (itemId && map[itemId]) return byId.get(String(itemId)) || normalizeRecipe(map[itemId], itemId);
        return byName.get(norm(itemName)) || null;
      },
    };
  }
  function preps(id) { return all(id).filter((r) => r.kind === 'prep'); }
  /* UNE LECTURE. Chiffrer un plat demande le stock et les ventes de la semaine de TOUTES les fiches,
   * et le demandait à chaque ingrédient : 100 plats de 8 ingrédients relisaient les ventes 80 000 fois.
   * Le temps d'une lecture (`reading(f)`, synchrone, qui n'écrit rien), chacun n'est lu qu'une fois ;
   * rien n'est gardé après elle. */
  let held = null;
  function reading(f) {
    if (held) return f();
    held = new Map();
    try { return f(); } finally { held = null; }
  }
  function once(key, f) {
    if (!held) return f();
    if (!held.has(key)) held.set(key, f());
    return held.get(key);
  }
  function inventory(id) { return once('stock:' + venue(id), () => stockRows(id)); }
  function stockRows(id) {
    try {
      const bridge = window.KiwiRestaurantStock;
      const rows = bridge?.rows ? bridge.rows(venue(id)) : (typeof bridge?.items === 'function' ? bridge.items(venue(id)) : (Array.isArray(bridge?.items) ? bridge.items : null));
      const stableRows = window.KiwiStockIdentity?.ensureRows?.(rows) || (Array.isArray(rows) ? rows : []);
      return stableRows.map((row) => ({ ...row, unit: units()?.normalize?.(row.unit) || row.unit }));
    } catch (_) { return []; }
  }
  function stockForRows(ingredient, rows) {
    if (isManual(ingredient)) return null;   // prix saisi : aucun article, même homonyme
    return window.KiwiStockIdentity?.resolve?.(ingredient, rows)
      || rows.find((x) => ingredient.stockId && String(x.id) === ingredient.stockId)
      || rows.find((x) => norm(x.name) === norm(ingredient.name)) || null;
  }
  function stockFor(ingredient, id) { return ingredient && clean(ingredient.recipeId) ? null : stockForRows(ingredient, inventory(id)); }
  /* LES CONVERSIONS D'UNITÉ. La table partagée (restaurant-units.js) ne passe
   * que de masse à masse et de volume à volume : « 2 œufs (unité) » face à un
   * article tenu à la douzaine, ou « 120 g » face à un article compté à la
   * pièce, ne se convertissaient jamais et la fiche restait incomplète sans un
   * mot. Deux faits suffisent, rien d'autre n'est deviné : une douzaine vaut
   * 12 pièces, et l'article peut dire ce que contient UNE unité de stock
   * (`packSize` + `packMeasure`, le champ « Contenu d'une unité » du
   * formulaire d'article, stock/sourcing.js ; à défaut le poids d'une pièce de
   * la fiche nutrition, `gramsPerUnit`). */
  const PIECES = { 'unité': 1, douzaine: 12 };
  function measureOf(unit) {
    const u = units()?.info?.(unit);
    if (!u) return null;
    if (u.family === 'mass' || u.family === 'volume') return [u.family, u.factor];
    return PIECES[u.id] ? ['count', PIECES[u.id]] : null;
  }
  function packOf(stock) {
    const pack = Number(stock && stock.packSize);
    if (pack > 0) return [['mass', 'volume', 'count'].includes(stock.packMeasure) ? stock.packMeasure : 'mass', pack];
    const grams = Number(stock && stock.gramsPerUnit);
    return grams > 0 ? ['mass', grams] : null;
  }
  function convertFor(qty, from, to, stock) {
    const U = units();
    const direct = U?.convert ? U.convert(qty, from, to) : (from === to ? number(qty) : null);
    if (direct != null) return direct;
    const n = Number(qty), a = measureOf(from), target = U?.info?.(to);
    if (!Number.isFinite(n) || n < 0 || !a || !target) return null;
    const sides = [measureOf(to)];
    if (target.family !== 'mass' && target.family !== 'volume') sides.push(packOf(stock));
    const b = sides.find((x) => x && x[0] === a[0] && x[1] > 0);
    return b ? n * a[1] / b[1] : null;
  }
  function unitCostFor(cost, stockUnit, lineUnit, stock) {
    const one = convertFor(1, lineUnit, stockUnit, stock), n = Number(cost);
    return one == null || !Number.isFinite(n) ? null : n * one;
  }
  /* La recette sort-elle cet article, directement ou par une préparation ? */
  function usesStock(recipe, stockId, id, seen) {
    const done = seen || new Set();
    return (recipe?.ingredients || []).some((line) => {
      if (line.recipeId) {
        if (done.has(line.recipeId)) return false;
        done.add(line.recipeId);
        const prep = get(line.recipeId, '', id);
        return !!prep && prep.kind === 'prep' && usesStock(prep, stockId, id, done);
      }
      const s = stockFor(line, id);
      return !!s && String(s.id) === String(stockId);
    });
  }
  /* Coût d'une préparation par unité rendue (MAD/kg). null dès qu'une ligne
   * manque, comme un plat ; `seen` arrête un cycle (A contient B contient A). */
  function prepUnitCost(prep, id, seen) {
    if (!prep || !prep.ingredients.length || seen.has(prep.itemId)) return null;
    const next = new Set(seen).add(prep.itemId);
    let sum = 0;
    for (const line of prep.ingredients) {
      const info = ingredientInfo(line, id, next);
      if (!info.manual && !(number(line.qty) > 0)) return null;
      if (info.lineCost == null) return null;
      sum += info.lineCost;
    }
    return number(prep.portions) > 0 ? fine(sum / number(prep.portions)) : null;
  }
  function prepLineInfo(ingredient, id, seen) {
    const prep = get(ingredient.recipeId, '', id);
    const live = prep && prep.kind === 'prep' ? prep : null;
    const cost = live ? prepUnitCost(live, id, seen || new Set()) : null;
    const stockUnit = live ? live.yieldUnit : '';
    const recipeUnit = units()?.normalize?.(ingredient.unit || stockUnit, '') || clean(ingredient.unit || stockUnit);
    const quantityInStockUnit = !live ? null : convertFor(number(ingredient.qty), recipeUnit, stockUnit, null);
    return { stock: null, prep: live, cost, stockUnit, recipeUnit, quantityInStockUnit, lineCost: cost == null || quantityInStockUnit == null ? null : fine(cost * quantityInStockUnit) };
  }
  function ingredientInfo(ingredient, id, seen) {
    if (isManual(ingredient)) {
      const u = units()?.normalize?.(ingredient.unit, '') || clean(ingredient.unit);
      return { stock: null, cost: null, stockUnit: '', recipeUnit: u, quantityInStockUnit: null, lineCost: fine(ingredient.price), manual: true };
    }
    if (ingredient && clean(ingredient.recipeId)) return prepLineInfo(ingredient, id, seen);
    const stock = stockFor(ingredient, id);
    const cost = stock && stock.costPerUnit != null && String(stock.costPerUnit).trim() !== '' && Number.isFinite(Number(stock.costPerUnit)) ? number(stock.costPerUnit) : null;
    const stockUnit = units()?.normalize?.(stock?.unit, '') || clean(stock?.unit);
    const recipeUnit = units()?.normalize?.(ingredient.unit || stockUnit, '') || clean(ingredient.unit || stockUnit);
    const quantityInStockUnit = convertFor(number(ingredient.qty), recipeUnit, stockUnit, stock);
    /* Kept at fine precision: the dish cost is rounded once, after the sum,
     * like the Coût simple sheet. Ten pinches at 0.4 centime are 4 centimes. */
    return { stock, cost, stockUnit, recipeUnit, quantityInStockUnit, lineCost: cost == null || quantityInStockUnit == null ? null : fine(cost * quantityInStockUnit) };
  }
  /* « 7 jours » = les 7 journées commerciales (aujourd'hui et les six d'avant, bascule 05:00 dans
   * le fuseau du magasin), comme partout ailleurs : pas 7 x 24 h glissantes sur l'horloge de l'appareil.
   * Sans le rapport du jour (page qui ne le charge pas), la fenêtre glissante d'avant. */
  function windowStart(id, days) {
    const n = Math.max(1, days || 7);
    try {
      const R = window.KiwiDayReport, slug = venue(id);
      if (R?.businessDay && R.dayBounds && R.shiftDay) {
        const from = R.dayBounds(R.shiftDay(R.businessDay(Date.now(), slug), -(n - 1), slug), slug)?.from;
        if (Number.isFinite(from)) return from;
      }
    } catch (_) {}
    return Date.now() - n * 864e5;
  }
  /* Ce qui est parti, par article et, pour une ligne sans identifiant, par nom. */
  function soldLines(id, days) {
    const since = windowStart(id, days), byId = new Map(), byName = new Map();
    try {
      const seen = new Set();
      const sales = window.KiwiSales?.list?.(venue(id)) || [];
      const refunds = window.KiwiRefunds?.list?.(venue(id)) || [];
      const back = new Set(refunds);
      [...sales, ...refunds].forEach((sale) => {
        if ((+sale.ts || 0) < since || sale.voided || sale.void_ts || sale.voidTs) return;
        const refund = back.has(sale) || sale.kind === 'refund' || sale.channel === 'refund' || Number(sale.amountCents ?? sale.amount) < 0;
        const key = String(sale.saleId || sale.id || sale.cursor || '');
        if (key && seen.has((refund ? 'r:' : 's:') + key)) return;
        if (key) seen.add((refund ? 'r:' : 's:') + key);
        (sale.lines || []).forEach((line) => {
          const lineId = line.itemId || line.id, n = Number(line.qty);
          if (!Number.isFinite(n)) return;
          const into = lineId ? byId : byName, k = lineId ? String(lineId) : norm(line.name);
          into.set(k, (into.get(k) || 0) + (refund ? -Math.abs(n) : n));
        });
      });
    } catch (_) {}
    return { byId, byName };
  }
  function salesFor(itemId, itemName, id, days) {
    const L = once('sold:' + venue(id) + ':' + days, () => soldLines(id, days));
    return Math.max(0, (L.byId.get(String(itemId)) || 0) + (L.byName.get(norm(itemName)) || 0));
  }
  // The list needs cost and status only. Keep full metrics for the editor and ingredient rows.
  function panelMetrics(item, recipe, id) {
    if (recipe.totalCost > 0 && !recipe.ingredients.length) {
      return { theoreticalCost: round(typedTotal(recipe.totalCost)), costComplete: true, actualCost: null };
    }
    return metrics(item, recipe, id);
  }
  function metrics(item, recipe, id) { return reading(() => costing(item, recipe, id)); }
  function costing(item, recipe, id) {
    const r = normalizeRecipe(recipe, item?.id) || { portions: 1, ingredients: [] };
    const infos = r.ingredients.map((line) => ({ line, ...ingredientInfo(line, id) }));
    const known = infos.filter((x) => x.lineCost != null);
    const total = known.reduce((sum, x) => sum + x.lineCost, 0);
    const typed = r.totalCost > 0;
    const theoreticalCost = round(typed ? r.totalCost : total / Math.max(1, r.portions));
    const costComplete = typed || !!infos.length && known.length === infos.length && infos.every((x) => x.manual || number(x.line.qty) > 0);
    const sold = salesFor(item?.id, item?.name || r.itemName, id, 7);
    /* One ingredient can feed several dishes. Attribute its physical usage to
     * this recipe by this recipe's theoretical share, never the whole sack. */
    const tracked = infos.map((x) => {
      if (x.manual) return null;   // hors stock : rien d'observé, le coût reste celui de la fiche
      if (!x.stock || !(number(x.stock.usageThisWeek) > 0)) return null;
      const totalTheoretical = theoreticalUsage(x.stock.id, id, 7);
      if (!(totalTheoretical > 0)) return null;
      const ratio = number(x.stock.usageThisWeek) / totalTheoretical;
      if (x.quantityInStockUnit == null) return null;
      return (x.quantityInStockUnit / Math.max(1, r.portions)) * ratio * number(x.stock.costPerUnit);
    });
    const actualCost = !typed && infos.length && sold > 0 && tracked.every((x) => x != null)
      ? round(tracked.reduce((sum, value) => sum + value, 0)) : null;
    const variancePct = actualCost != null && theoreticalCost > 0 ? round(((actualCost - theoreticalCost) / theoreticalCost) * 100) : null;
    const price = number(item?.price);
    const basisCost = actualCost == null ? theoreticalCost : actualCost;
    return {
      ingredients: infos, theoreticalCost, actualCost, variancePct, costComplete, sold,
      profit: price > 0 && costComplete ? round(price - basisCost) : null,
      theoreticalProfit: price > 0 && costComplete ? round(price - theoreticalCost) : null,
    };
  }
  /* Le prix ramené à l'unité de la ligne de recette — 12 MAD/kg devient
   * 0,012 MAD/g. Sorti de mirrorCost() parce que heal() doit pouvoir prédire
   * exactement ce que mirrorCost() écrirait : un ingrédient dont les unités ne
   * se convertissent pas rend null des deux côtés, et le rattrapage doit alors
   * s'abstenir plutôt que de réécrire le même null à chaque notification. */
  function lineCosting(line, info) {
    const lineUnit = units()?.normalize?.(line.unit || info.stockUnit, '') || line.unit || info.stockUnit || '';
    const useCost = info.cost == null ? null : unitCostFor(info.cost, info.stockUnit, lineUnit, info.stock);
    return { lineUnit, useCost };
  }
  /* L'identifiant de coût d'une ligne liée au stock. Une ligne dans l'unité de
   * l'article garde `stock:<id>` ; une autre unité a son entrée à elle
   * (`stock:<id>@g`). Une seule entrée servait toutes les recettes, chiffrée
   * dans l'unité de la DERNIÈRE fiche enregistrée : le poulet en grammes d'un
   * plat et en kilos d'un autre se trompaient l'un l'autre d'un facteur mille,
   * et un prix qui suit l'article se serait réécrit sans fin entre les deux. */
  function ingKey(stockId, lineUnit, stockUnit) {
    return 'stock:' + stockId + (lineUnit && stockUnit && lineUnit !== stockUnit ? '@' + lineUnit : '');
  }
  /* Ce que le document de coûts doit porter pour une fiche : ses ingrédients
   * chiffrés et sa ligne de recette. Une seule source pour l'enregistrement
   * (mirrorCost) et le rattrapage (heal), qui compare avant d'écrire. */
  function mirrorOf(itemId, r, vid) {
    const ingredients = [], lines = [];
    let complete = !!r.ingredients.length;
    r.ingredients.forEach((line, index) => {
      const info = ingredientInfo(line, vid);
      if (info.manual) {
        /* Prix saisi : un ingrédient propre à la recette, sans article. Une
           ligne « 1 × son prix », sans `stock` : la caisse n'en sort rien. */
        const mid = `recipe:${itemId}:${index}`;
        ingredients.push({ id: mid, name: line.name, unit: '', useCost: info.lineCost, stockId: '', manual: true });
        lines.push({ ing: mid, qty: 1, stock: '', stockQty: null, stockUnit: '' });
        return;
      }
      if (line.recipeId) {
        /* Une préparation : la quantité dans SON unité rendue. Sans préparation,
           sans coût ou sans conversion, le plat reste incomplet. */
        if (!(line.qty > 0) || info.cost == null || info.quantityInStockUnit == null) complete = false;
        lines.push({ sub: line.recipeId, qty: info.quantityInStockUnit == null ? 0 : fine(info.quantityInStockUnit) });
        return;
      }
      /* An ingredient named without an explicit article still resolves to one
       * by name. Carry that article's id, or the stock movement it should
       * produce would land on an identifier no ledger knows. */
      const stockId = line.stockId || clean(info.stock?.id);
      const { lineUnit, useCost } = lineCosting(line, info);
      const ingId = stockId ? ingKey(stockId, lineUnit, info.stockUnit) : `recipe:${itemId}:${index}`;
      ingredients.push({ id: ingId, name: line.name || info.stock?.name || '', unit: lineUnit, useCost, stockId });
      /* Une unité qui ne se convertit pas rend la fiche incomplète au même titre
       * qu'un prix manquant : sa quantité en unité de stock est inconnue. */
      if (!(line.qty > 0) || info.cost == null || info.quantityInStockUnit == null) complete = false;
      /* The till holds no unit table. Bake the article-unit quantity here so a
       * 350 g line never leaves the books 350 kg lighter. */
      lines.push({
        ing: ingId, qty: number(line.qty), stock: stockId,
        stockQty: info.quantityInStockUnit == null ? null : fine(info.quantityInStockUnit),
        stockUnit: info.stockUnit || '',
      });
    });
    /* Coût total sans ingrédients : une seule ligne « 1 × ce coût » par portion,
       hors stock. Une caisse pas encore mise à jour le chiffre déjà. Avec des
       ingrédients, les lignes restent (le stock sort) et `total` dit le coût. */
    if (r.totalCost > 0 && !lines.length) {
      const tid = `recipe:${itemId}:total`;
      ingredients.push({ id: tid, name: r.itemName, unit: '', useCost: r.totalCost, stockId: '', manual: true });
      lines.push({ ing: tid, qty: r.portions, stock: '', stockQty: null, stockUnit: '' });
      complete = true;
    }
    /* Le nom du plat voyage avec la recette : une part d'addition partagée
       arrive à la caisse sans identifiant, et c'est le seul crochet qui reste
       pour retrouver quoi décompter du stock. */
    return { ingredients, record: { status: complete ? 'complete' : 'incomplete', name: r.itemName, yield: r.portions, lines, notes: r.note, ...(r.totalCost > 0 ? { total: r.totalCost } : {}), ...(r.kind === 'prep' ? { kind: 'prep', yieldUnit: r.yieldUnit } : {}) } };
  }
  function applyMirror(d, itemId, m) {
    d.ingredients = Array.isArray(d.ingredients) ? d.ingredients : [];
    d.recipes = d.recipes || {};
    const now = Date.now();
    m.ingredients.forEach((ing) => {
      const pos = d.ingredients.findIndex((x) => x && String(x.id) === ing.id);
      const row = { ...ing, at: now };
      if (pos >= 0) d.ingredients[pos] = row; else d.ingredients.push(row);
    });
    const gone = d.removed && d.removed.recipes && +d.removed.recipes[itemId];
    const was = d.recipes[itemId], at = Math.max(now, gone ? gone + 1 : 0);
    d.recipes[itemId] = { ...m.record, at, since: (was && (+was.since || +was.at)) || at };   // `since` : la caisse sort les plats vendus depuis (inventory-consumption.js, catchUp)
    if (gone) delete d.removed.recipes[itemId];
    return d;
  }
  function mirrorCost(itemId, recipe, id) {
    const costStore = window.KiwiCost?.store;
    if (!costStore?.update) return;
    const r = normalizeRecipe(recipe, itemId);
    const vid = venue(id);
    const m = mirrorOf(itemId, r, vid);
    costStore.update((d) => applyMirror(d, itemId, m), vid);
  }
  /* Une préparation change (ou disparaît) : chaque recette qui l'utilise, et
   * celles qui utilisent celles-là, sont recopiées pour que leur état
   * « complet » suive. `done` arrête un cycle. */
  function mirrorDependents(prepId, id, done) {
    const seen = done || new Set([String(prepId)]);
    all(id).forEach((recipe) => {
      if (seen.has(recipe.itemId) || !recipe.ingredients.some((l) => l.recipeId === prepId)) return;
      seen.add(recipe.itemId);
      mirrorCost(recipe.itemId, recipe, id);
      publishNutrition(recipe.itemId, recipe, id);
      if (recipe.kind === 'prep') mirrorDependents(recipe.itemId, id, seen);
    });
  }
  /* Pour la nutrition, une ligne préparation se déplie en ses matières, à sa
   * part du rendement (150 g d'un lot de 7 kg = 0,15 ÷ 7 de chaque matière). */
  function flattenPreps(recipe, id, seen) {
    const out = [];
    (recipe?.ingredients || []).forEach((line) => {
      const prep = line.recipeId ? get(line.recipeId, '', id) : null;
      if (!prep || prep.kind !== 'prep' || seen.has(prep.itemId) || !(number(prep.portions) > 0)) { out.push(line); return; }
      const from = line.unit || prep.yieldUnit;
      const inYield = convertFor(number(line.qty), from, prep.yieldUnit, null);
      if (inYield == null) { out.push(line); return; }
      const f = inYield / number(prep.portions);
      flattenPreps(prep, id, new Set(seen).add(prep.itemId)).forEach((l) => out.push({ ...l, qty: fine(number(l.qty) * f) }));
    });
    return out;
  }
  function nutritionResult(recipe, id) {
    const engine = window.KiwiMenuNutrition;
    if (!engine?.compute) return null;
    const r = normalizeRecipe(recipe, recipe?.itemId);
    return engine.compute(r ? { ...r, ingredients: flattenPreps(r, id, new Set([r.itemId])) } : r, inventory(id));
  }
  function publishNutrition(itemId, recipe, id) {
    if (isPrepId(itemId) || recipe?.kind === 'prep') return null;  // une préparation n'est pas sur la carte
    const result = nutritionResult(recipe, id);
    const menu = window.KiwiMenuStore;
    if (!result || !menu?.updateItem) return result;
    const patch = result.complete ? {
      nutrition: { ...result.nutrition, perPortion: true },
      allergens: result.allergens,
      nutritionComplete: true,
    } : {
      nutrition: null,
      allergens: [],
      nutritionComplete: false,
    };
    const current = menu.data?.(venue(id))?.items?.find((item) => String(item.id) === String(itemId));
    const unchanged = current && current.nutritionComplete === patch.nutritionComplete
      && JSON.stringify(current.nutrition || null) === JSON.stringify(patch.nutrition || null)
      && JSON.stringify(current.allergens || []) === JSON.stringify(patch.allergens || []);
    if (!unchanged) menu.updateItem(itemId, patch);
    return result;
  }
  function recompute(itemId, id) {
    const recipe = get(itemId, '', id);
    if (!recipe) return null;
    return publishNutrition(itemId, recipe, id);
  }
  function recomputeForStock(stockId, id) {
    const target = inventory(id).find((row) => String(row.id) === String(stockId));
    let count = 0;
    all(id).forEach((recipe) => {
      const direct = recipe.ingredients.some((line) => !line.recipeId && (String(line.stockId || '') === String(stockId)
        || (!line.stockId && target && norm(line.name) === norm(target.name))));
      if (!direct && !usesStock(recipe, stockId, id)) return;
      if (recipe.kind === 'prep') return;
      publishNutrition(recipe.itemId, recipe, id);
      count += 1;
    });
    /* Le prix de l'article a pu changer : chaque fiche qui le sort suit. */
    try { heal(id); } catch (_) {}
    return count;
  }
  function recomputeAll(id) {
    let count = 0;
    all(id).forEach((recipe) => { publishNutrition(recipe.itemId, recipe, id); count += 1; });
    return count;
  }
  function save(itemId, value, id) {
    if (!itemId) return;
    if (tooLong(value)) return false;   // refusé, rien n'est écrit ni coupé
    const tomb = +(store.get(venue(id)).removed || {})[itemId] || 0;
    const normalized = normalizeRecipe({ ...value, itemId, updatedAt: Math.max(Date.now(), tomb + 1) }, itemId);
    const bound = window.KiwiStockIdentity?.bindRecipe?.(normalized, inventory(id)) || normalized;
    /* Le rattachement par nom ne touche jamais une ligne à prix saisi. */
    const next = { ...bound, ingredients: (bound.ingredients || []).map((l) => (isManual(l) ? { ...l, stockId: '' } : l)) };
    const result = store.update((d) => {
      d.items = d.items || {};
      d.items[itemId] = next;
      return d;
    }, venue(id));
    mirrorCost(itemId, next, id);
    if (next.kind === 'prep') mirrorDependents(itemId, id);
    publishNutrition(itemId, next, id);
    return result;
  }
  function remove(itemId, id) {
    const vid = venue(id);
    const result = store.update((d) => {
      d.items = d.items || {};
      const prev = d.items[itemId];
      delete d.items[itemId];
      d.removed = d.removed || {};
      d.removed[itemId] = Math.max(Date.now(), (+prev?.updatedAt || 0) + 1, (+d.removed[itemId] || 0) + 1);
      return d;
    }, vid);
    if (window.KiwiCost?.removeRecipe) window.KiwiCost.removeRecipe(itemId, vid);
    else window.KiwiCost?.store?.update?.((d) => { d.recipes = d.recipes || {}; delete d.recipes[itemId]; return d; }, vid);
    if (isPrepId(itemId)) { mirrorDependents(itemId, vid); return result; }
    window.KiwiMenuStore?.updateItem?.(itemId, { nutrition: null, allergens: [], nutritionComplete: false });
    return result;
  }
  /* ── LE RATTRAPAGE DES PRIX ────────────────────────────────────────────────
   * mirrorCost() ne tournait qu'à l'enregistrement d'une fiche. Deux défauts en
   * sortaient. Un document de coûts amputé de ses prix (un appareil vidé, une
   * copie serveur arrivée incomplète) restait muet : chaque plat sortait à coût
   * matière nul. Et un prix d'achat CHANGÉ (article modifié, réception avec
   * « mettre à jour le coût ») n'arrivait jamais au coût du plat : la copie
   * gardait le prix du jour où la fiche avait été enregistrée.
   * heal() recroise donc les deux sources, la recette et l'article, et réécrit
   * la copie dès qu'elle s'en écarte : le document de coûts SUIT le prix de
   * l'article, et le coût gelé sur les nouvelles lignes de vente le suit aussi.
   * Les ventes passées gardent leur coût gelé : rien ici ne touche l'historique.
   * Trois garde-fous. Rien ne s'écrit sans écart, donc pas de va-et-vient
   * entre deux appareils. Une fiche dont un article n'est pas (encore) dans
   * l'inventaire chargé n'est pas touchée : l'absence peut n'être qu'un
   * chargement en cours. Et le rattrapage n'efface jamais un prix connu par un
   * null, ni ne ressuscite une fiche effacée ailleurs. */
  const sameNum = (a, b) => (a == null || b == null) ? a == b
    : Math.abs(Number(a) - Number(b)) <= 1e-9 * Math.max(1, Math.abs(Number(a)), Math.abs(Number(b)));
  const numOrNull = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  function drift(m, d, itemId) {
    const have = new Map((Array.isArray(d.ingredients) ? d.ingredients : []).filter((x) => x && x.id).map((x) => [String(x.id), x]));
    if (m.ingredients.some((ing) => ing.useCost != null && (!have.has(ing.id) || !sameNum(numOrNull(have.get(ing.id).useCost), ing.useCost)))) return true;
    const rec = d.recipes && d.recipes[itemId];
    if (!rec || rec.status !== m.record.status || !sameNum(numOrNull(rec.yield), m.record.yield) || !sameNum(numOrNull(rec.total), numOrNull(m.record.total))) return true;
    const a = Array.isArray(rec.lines) ? rec.lines : [], b = m.record.lines;
    return a.length !== b.length || b.some((x, i) => {
      const y = a[i] || {};
      return String(y.ing || '') !== String(x.ing || '') || String(y.sub || '') !== String(x.sub || '')
        || String(y.stock || '') !== String(x.stock || '') || !sameNum(numOrNull(y.qty), numOrNull(x.qty))
        || !sameNum(numOrNull(y.stockQty), numOrNull(x.stockQty));
    });
  }
  function erases(m, d) {
    const have = new Map((Array.isArray(d.ingredients) ? d.ingredients : []).filter((x) => x && x.id).map((x) => [String(x.id), x]));
    return m.ingredients.some((ing) => ing.useCost == null && have.has(ing.id) && numOrNull(have.get(ing.id).useCost) != null);
  }
  function heal(id) {
    const costStore = window.KiwiCost?.store;
    if (!costStore?.get || !costStore.update) return 0;
    const vid = venue(id);
    if (!vid) return 0;
    const rows = inventory(vid);
    if (!rows.length) return 0;     // inventaire pas encore chargé : rien à recroiser
    const d = costStore.get(vid) || {};
    const gone = (d.removed && d.removed.recipes) || {};
    const todo = [];
    all(vid).forEach((recipe) => {
      if (!recipe.ingredients.length && !(recipe.totalCost > 0)) return;
      if (+gone[recipe.itemId] >= (+recipe.updatedAt || 0)) return;   // effacée ailleurs depuis
      if (recipe.ingredients.some((l) => !isManual(l) && !l.recipeId && l.stockId && !stockForRows(l, rows))) return;
      const m = mirrorOf(recipe.itemId, normalizeRecipe(recipe, recipe.itemId), vid);
      if (erases(m, d) || !drift(m, d, recipe.itemId)) return;
      todo.push([recipe.itemId, m]);
    });
    if (!todo.length) return 0;
    costStore.update((doc) => { todo.forEach(([itemId, m]) => applyMirror(doc, itemId, m)); return doc; }, vid);
    return todo.length;
  }
  /* ── CE QUI EMPÊCHE UNE FICHE D'ÊTRE COMPLÈTE ─────────────────────────────
   * Une fiche incomplète ne se chiffre pas, et rien ne le disait au patron.
   * Pour chaque fiche (plat de la carte ou préparation), la liste de ce qui
   * manque, ligne par ligne : `price` (l'article n'a pas de prix), `unit`
   * (l'unité de la recette ne se convertit pas vers celle de l'article),
   * `qty`, `unlinked` (aucun article), `prep` / `prep-cost` (préparation
   * absente ou elle-même incomplète). */
  function issuesOf(recipe, vid) {
    const out = [];
    recipe.ingredients.forEach((line) => {
      if (isManual(line)) return;
      const info = ingredientInfo(line, vid);
      const name = line.name || info.stock?.name || info.prep?.itemName || '';
      if (line.recipeId) {
        if (!info.prep) out.push({ name, why: 'prep' });
        else if (info.cost == null) out.push({ name, why: 'prep-cost' });
        else if (!(number(line.qty) > 0)) out.push({ name, why: 'qty' });
        else if (info.quantityInStockUnit == null) out.push({ name, why: 'unit', recipeUnit: info.recipeUnit, stockUnit: info.stockUnit });
        return;
      }
      if (!info.stock) { out.push({ name, why: 'unlinked' }); return; }
      const base = { name, stockId: String(info.stock.id), stockName: clean(info.stock.name) };
      if (info.cost == null) out.push({ ...base, why: 'price' });
      if (!(number(line.qty) > 0)) out.push({ ...base, why: 'qty' });
      else if (info.quantityInStockUnit == null) out.push({ ...base, why: 'unit', recipeUnit: info.recipeUnit, stockUnit: info.stockUnit });
    });
    return out;
  }
  function diagnose(id) {
    const vid = venue(id);
    let live = null;
    try {
      const menu = window.KiwiMenuStore?.items?.(vid);
      if (Array.isArray(menu) && menu.length) live = new Map(menu.filter((x) => x && x.id).map((x) => [String(x.id), x]));
    } catch (_) { live = null; }
    return all(vid)
      .filter((r) => r.ingredients.length && !(r.totalCost > 0) && (r.kind === 'prep' || !live || live.has(String(r.itemId))))
      .map((r) => ({ itemId: r.itemId, itemName: r.itemName || clean(live?.get(String(r.itemId))?.name), kind: r.kind === 'prep' ? 'prep' : 'dish', issues: issuesOf(r, vid) }))
      .filter((x) => x.issues.length);
  }
  let healPending = false;
  function healSoon(id) {
    if (healPending) return;
    /* Un banc d'essai peut monter ce module dans un bac à sable sans minuterie ;
       l'appel de fin de fichier faisait alors échouer le CHARGEMENT entier, et
       deux suites tombaient sur un module absent plutôt que sur un défaut réel.
       Aucun navigateur n'est dans ce cas : sans minuterie, on ne planifie rien. */
    if (typeof setTimeout !== 'function') return;
    healPending = true;
    /* Les trois documents arrivent du serveur chacun à son tour ; on laisse la
     * volée se poser avant de recroiser, et mirrorCost() re-notifie. */
    setTimeout(() => { healPending = false; try { heal(id); } catch (_) {} }, 0);
  }

  /* Ajoute à `out` les articles qu'une recette sort, `factor` fois sa ligne ;
   * une ligne préparation descend dans ses matières, à sa part du rendement. */
  function expandUsage(recipe, factor, rows, vid, out, seen) {
    recipe.ingredients.forEach((line) => {
      if (line.recipeId) {
        const prep = get(line.recipeId, '', vid);
        if (!prep || prep.kind !== 'prep' || seen.has(prep.itemId) || !(number(prep.portions) > 0)) return;
        const inYield = convertFor(number(line.qty), line.unit || prep.yieldUnit, prep.yieldUnit, null);
        if (inYield == null) return;
        expandUsage(prep, factor * inYield / number(prep.portions), rows, vid, out, new Set(seen).add(prep.itemId));
        return;
      }
      const stock = stockForRows(line, rows);
      if (!stock?.id) return;
      const from = line.unit || stock.unit;
      const converted = convertFor(number(line.qty), from, stock.unit, stock);
      if (converted == null) return;
      const stockId = String(stock.id);
      out[stockId] = (out[stockId] || 0) + factor * converted;
    });
  }
  function theoreticalUsageMap(id, days, sourceRows) { return reading(() => usageMap(id, days, sourceRows)); }
  function usageMap(id, days, sourceRows) {
    const vid = venue(id);
    const rows = Array.isArray(sourceRows) ? sourceRows : inventory(vid);
    const out = Object.create(null);
    all(vid).forEach((recipe) => {
      const sold = salesFor(recipe.itemId, recipe.itemName, vid, days || 7);
      if (!(sold > 0)) return;
      expandUsage(recipe, sold / Math.max(1, recipe.portions), rows, vid, out, new Set([recipe.itemId]));
    });
    Object.keys(out).forEach((stockId) => { out[stockId] = round(out[stockId]); });
    return out;
  }
  function theoreticalUsage(stockId, id, days) {
    if (!stockId) return 0;
    return once('usage:' + venue(id) + ':' + days, () => theoreticalUsageMap(id, days))[String(stockId)] || 0;
  }
  /* Ce qu'UNE portion d'une fiche sort de chaque article, en unité de stock,
   * préparations dépliées : l'effet d'une hausse de prix sur le plat. */
  function usagePerPortion(recipe, id) {
    const vid = venue(id), r = normalizeRecipe(recipe, recipe?.itemId), out = Object.create(null);
    if (!r) return out;
    expandUsage(r, 1 / Math.max(1, number(r.portions) || 1), inventory(vid), vid, out, new Set([r.itemId]));
    return out;
  }

  window.KiwiRestaurantRecipes = {
    all, get, panelBook, preps, newPrepId, save, tooLong, remove, inventory, stockFor, usesStock, ingredientInfo, metrics, panelMetrics, reading, nutrition: nutritionResult,
    recompute, recomputeForStock, recomputeAll, theoreticalUsage, theoreticalUsageMap, heal, diagnose, usagePerPortion, convert: convertFor,
    subscribe: (fn) => store.subscribe(fn), _store: store,
  };

  /* Les trois pièces du rattrapage — recettes, coûts, inventaire — hydratent
   * chacune à son rythme depuis le serveur. On repasse à chaque arrivée : sans
   * écart, heal() ne touche à rien. */
  store.subscribe(healSoon);
  window.KiwiStore.subscribe?.('costs', healSoon);
  window.KiwiStore.subscribe?.('stock', healSoon);
  /* Un prix changé sur l'article (fiche, réception « mettre à jour le coût »,
   * import) part par kiwi-stock-changed avant toute synchro : la copie du coût
   * et le coût des plats suivent tout de suite. */
  try { window.addEventListener?.('kiwi-stock-changed', () => healSoon()); } catch (_) {}
  let nutritionPending = false;
  function recomputeSoon() {
    if (nutritionPending || typeof setTimeout !== 'function') return;
    nutritionPending = true;
    setTimeout(() => { nutritionPending = false; try { recomputeAll(); } catch (_) {} }, 0);
  }
  store.subscribe(recomputeSoon);
  window.KiwiStore.subscribe?.('stock', recomputeSoon);
  healSoon();
  recomputeSoon();
})();
