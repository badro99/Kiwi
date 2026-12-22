/* Kiwi · importer toutes les recettes depuis Excel, le moteur (22 déc. 2026)
 * ---------------------------------------------------------------------------
 * Jon's Burgers a ses recettes dans un classeur Excel ; la page Recettes les
 * prenait une par une. Ce module lit des lignes de cellules et rend un plan,
 * sans rien écrire et sans rien deviner en silence :
 *
 *   readRecipes(sheets)      → { ok, recipes, issues } · ce que dit le fichier
 *   matchRecipes(read, shop) → ce que chaque nom désigne chez le commerçant
 *   build(plan, options)     → les fiches à donner à KiwiRestaurantRecipes.save
 *
 * Trois présentations sont lues :
 *   · une ligne par ingrédient, le plat dans une colonne (répété, ou écrit une
 *     seule fois en tête : cellules fusionnées) ;
 *   · un bloc par recette : le nom du plat seul sur sa ligne, puis la liste ;
 *   · une feuille par recette : le nom de la feuille est le plat.
 * Pur : ni DOM, ni réseau, ni stockage (tools/recipe-import-test.mjs). */

export const MAX_INGREDIENTS = 80;

export const key = (v) => String(v == null ? '' : v).trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/* « Tomates cerises » = « Tomate cerise ». Les mots courts gardent leur s (« riz », « jus »). */
const loose = (v) => key(v).split(' ').map((w) => (w.length > 3 ? w.replace(/[sx]$/, '') : w)).join(' ');

const COLS = {
  dish: ['plat', 'plats', 'produit', 'produits', 'recette', 'recettes', 'nom du plat', 'nom du produit', 'nom de la recette', 'article', 'menu', 'dish', 'product', 'product name', 'recipe', 'recipe name', 'menu item', 'item', 'الطبق', 'طبق', 'المنتج', 'الوصفة'],
  yield: ['rendement', 'portions', 'portion', 'nb portions', 'nombre de portions', 'parts', 'yield', 'servings', 'serves', 'الحصص', 'عدد الحصص'],
  yieldUnit: ['unite rendement', 'unite du rendement', 'unite de rendement', 'yield unit', 'وحدة الكمية المحضرة'],
  ingredient: ['ingredient', 'ingredients', 'nom ingredient', 'nom de l ingredient', 'matiere premiere', 'matieres premieres', 'matiere', 'composant', 'ingredient name', 'raw material', 'component', 'المكون', 'المكونات', 'مكون'],
  qty: ['quantite', 'quantites', 'qte', 'qty', 'quantity', 'amount', 'grammage', 'poids', 'weight', 'dosage', 'الكمية', 'كمية'],
  unit: ['unite', 'unites', 'unite de mesure', 'unit', 'units', 'uom', 'mesure', 'الوحدة', 'وحدة'],
  cost: ['cout unitaire', 'prix unitaire', 'prix d achat', 'prix achat', 'cout', 'unit cost', 'unit price', 'cost', 'purchase price', 'ثمن الوحدة', 'سعر الوحدة'],
  minutes: ['temps', 'temps de preparation', 'minutes', 'preparation min', 'prep time', 'prep minutes', 'مدة التحضير'],
  steps: ['etapes', 'methode', 'instructions', 'steps', 'method', 'المراحل', 'طريقة التحضير'],
};
const HEAD_UNIT = { g: 'g', gr: 'g', grammes: 'g', gramme: 'g', kg: 'kg', ml: 'ml', cl: 'cl', l: 'L', litre: 'L', litres: 'L' };

/* L'en-tête → { colonne: indice }. « Quantité (g) » dit aussi l'unité. */
export function mapHeader(row) {
  const cells = (row || []).map((c) => (typeof c === 'number' ? '' : key(c)));
  const idx = {}, used = new Set();
  let headUnit = '';
  const take = (test) => Object.keys(COLS).forEach((k) => {
    if (idx[k] != null) return;
    const i = cells.findIndex((c, j) => c && !used.has(j) && COLS[k].some((n) => test(c, n)));
    if (i >= 0) { idx[k] = i; used.add(i); }
  });
  take((c, n) => c === n);
  /* « Coût (MAD) », « Quantité nette » : un nom connu suivi d'une précision. */
  ['yieldUnit', 'ingredient', 'cost', 'qty', 'unit', 'yield', 'dish', 'minutes', 'steps'].forEach((k) => {
    if (idx[k] != null) return;
    const i = cells.findIndex((c, j) => c && !used.has(j) && c.length < 40 && COLS[k].some((n) => n.length > 2 && c.startsWith(n + ' ')));
    if (i >= 0) { idx[k] = i; used.add(i); }
  });
  if (idx.qty != null) headUnit = HEAD_UNIT[cells[idx.qty].split(' ').pop()] || '';
  return { idx, headUnit, ok: idx.ingredient != null && (idx.qty != null || idx.dish != null) };
}

/* « 0,15 », « 1 234,5 », « 1/2 », « 150 g » → { n, unit }. n est NaN quand rien ne se lit. */
export function quantity(raw) {
  if (typeof raw === 'number') return { n: raw, unit: '' };
  let t = String(raw == null ? '' : raw).trim()
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - (c <= '\u0669' ? 0x660 : 0x6f0))).replace(/\u066b/g, '.');
  if (!t) return { n: NaN, unit: '' };
  t = t.replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4').trim();
  const m = t.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)\s*(\D*)$/);
  if (m && +m[3]) return { n: (+m[1] || 0) + +m[2] / +m[3], unit: m[4].trim() };
  const q = t.match(/^(\d[\d\s\u00a0\u202f.,]*)\s*([^\d]*)$/);
  if (!q) return { n: NaN, unit: '' };
  let d = q[1].replace(/[\s\u00a0\u202f]/g, '').replace(/[.,]$/, '');
  if (/,\d+$/.test(d) && d.includes('.')) d = d.replace(/\./g, '').replace(',', '.');
  else if (/\.\d+$/.test(d) && d.includes(',')) d = d.replace(/,/g, '');
  else d = d.replace(',', '.');
  return { n: /^\d+(\.\d+)?$/.test(d) ? Number(d) : NaN, unit: q[2].trim() };
}

const text = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const SAMPLE = /^(exemple|example|مثال)\s*[:：]/i;

function readSheet(sheet, out) {
  const rows = (sheet.rows || []).map((r) => Array.from(r || []));
  let head = null, start = -1, title = '';
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const h = mapHeader(rows[i]);
    if (h.ok) { head = h; start = i; break; }
    const filled = rows[i].map(text).filter(Boolean);
    if (filled.length === 1) title = filled[0];
  }
  if (!head) return false;
  const { idx } = head;
  const cell = (r, k) => (idx[k] == null ? '' : r[idx[k]]);
  let current = null;
  const open = (name, line) => {
    const id = key(name);
    current = out.byKey.get(id);
    if (!current) {
      current = { name: text(name).slice(0, 120), line, sheet: sheet.name || '', yield: null, yieldUnit: '', minutes: 0, steps: [], ingredients: [] };
      out.byKey.set(id, current);
      out.recipes.push(current);
    }
  };
  const issue = (line, why, name) => out.issues.push({ sheet: sheet.name || '', line, why, name: name || '' });
  if (idx.dish == null) { const name = title || (/^(sheet|feuil|feuille|recettes?|recipes?)\s*\d*$/i.test(sheet.name || '') ? '' : sheet.name); if (name) open(name, start + 1); }
  for (let i = start + 1; i < rows.length; i++) {
    const r = rows[i], line = i + 1, filled = r.map(text).filter(Boolean);
    if (!filled.length) continue;
    if (mapHeader(r).ok) continue;                               // l'en-tête répété au-dessus de chaque bloc
    const dish = text(cell(r, 'dish')), name = text(cell(r, 'ingredient'));
    if (/^(sous )?total\b/.test(key(name || dish || filled[0]))) continue;
    if (idx.dish == null && filled.length === 1) { open(filled[0], line); continue; }   // le titre du bloc suivant
    if (dish) open(dish, line);
    if (!current) { if (name) issue(line, 'noDish', name); continue; }
    const y = quantity(cell(r, 'yield'));
    if (current.yield == null && y.n > 0) { current.yield = y.n; if (y.unit && !/^(pers|part|portion|pax|serv)/.test(key(y.unit))) current.yieldUnit = y.unit; }
    if (!current.yieldUnit) current.yieldUnit = text(cell(r, 'yieldUnit'));
    const min = quantity(cell(r, 'minutes'));
    if (!current.minutes && min.n > 0) current.minutes = min.n;
    const step = String(cell(r, 'steps') == null ? '' : cell(r, 'steps')).split(/\r?\n/).map(text).filter(Boolean);
    if (step.length) current.steps.push(...step);
    if (!name) continue;                                          // un plat encore sans ingrédient
    const q = quantity(cell(r, 'qty')), c = quantity(cell(r, 'cost'));
    if (!(q.n > 0)) issue(line, 'noQty', name);
    current.ingredients.push({ name: name.slice(0, 120), qty: q.n > 0 ? q.n : 0, unit: text(cell(r, 'unit')) || q.unit || head.headUnit, cost: c.n >= 0 ? c.n : null, line });
  }
  return true;
}

/* sheets : [{ name, rows }]. Une feuille sans colonne « ingrédient » (page de
   garde, liste de prix) est laissée de côté ; aucune : 'noCols'. */
export function readRecipes(sheets) {
  const out = { recipes: [], byKey: new Map(), issues: [] };
  let read = 0;
  (sheets || []).forEach((s) => { if (readSheet(s, out)) read++; });
  if (!read) return { ok: false, error: 'noCols', recipes: [], issues: [] };
  const mine = out.recipes.filter((r) => !SAMPLE.test(r.name));
  const recipes = mine.filter((r) => r.ingredients.length);
  if (!recipes.length) return { ok: false, error: 'empty', recipes: [], issues: out.issues };
  return { ok: true, recipes, blank: mine.length - recipes.length, issues: out.issues };
}

function finder(list) {
  const exact = new Map(), near = new Map();
  const put = (m, k, x) => { if (k) m.set(k, (m.get(k) || []).concat(x)); };
  (list || []).forEach((x) => { put(exact, key(x.name), x); put(near, loose(x.name), x); });
  return (name) => exact.get(key(name)) || near.get(loose(name)) || [];
}
/* Les plus proches d'abord : autant de mots en commun que possible. */
export function suggest(name, list, n = 5) {
  const words = new Set(loose(name).split(' ').filter((w) => w.length > 1));
  return (list || []).map((x) => {
    const w = loose(x.name).split(' ').filter((v) => v.length > 1);
    return { x, s: w.filter((v) => words.has(v)).length / Math.max(1, Math.max(w.length, words.size)) };
  }).filter((o) => o.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map((o) => o.x);
}

/* shop : { items: [{id,name,cat}], stock: [{id,name,unit}], preps: [{itemId,itemName,yieldUnit}], filled(id) }
   Un nom trouvé une seule fois est relié ; zéro ou deux fois, c'est le
   commerçant qui choisit à l'écran. Une recette du fichier qui sert
   d'ingrédient à une autre, et n'est pas un plat, est une préparation. */
export function matchRecipes(read, shop) {
  const items = finder(shop.items), stock = finder(shop.stock);
  const preps = finder((shop.preps || []).map((p) => ({ ...p, name: p.itemName })));
  const used = new Set(read.recipes.flatMap((r) => r.ingredients.map((i) => loose(i.name))));
  const recipes = read.recipes.map((r, at) => {
    const dish = items(r.name), prep = preps(r.name);
    const isPrep = !dish.length && (prep.length > 0 || used.has(loose(r.name)) || !!r.yieldUnit);
    return { ...r, at, kind: isPrep ? 'prep' : 'dish', target: isPrep ? (prep[0] ? prep[0].itemId : 'new') : dish.length === 1 ? String(dish[0].id) : '',
      twins: dish.length > 1 ? dish.map((d) => String(d.id)) : [], tooLong: r.ingredients.length > MAX_INGREDIENTS };
  });
  const filePreps = finder(recipes.filter((r) => r.kind === 'prep').map((r) => ({ name: r.name, at: r.at })));
  const missing = new Map();
  recipes.forEach((r) => {
    r.ingredients = r.ingredients.map((i) => {
      const own = filePreps(i.name).find((p) => p.at !== r.at), saved = preps(i.name)[0], hit = stock(i.name);
      if (own) return { ...i, prepAt: own.at };
      if (hit.length) return { ...i, stockId: String(hit[0].id) };
      if (saved && saved.itemId !== r.target) return { ...i, recipeId: saved.itemId };
      const k = loose(i.name), m = missing.get(k) || { key: k, name: i.name, unit: '', cost: null, uses: 0 };
      m.uses++; m.unit ||= i.unit; if (m.cost == null) m.cost = i.cost;
      missing.set(k, m);
      return { ...i, missing: k };
    });
  });
  return { recipes, missing: [...missing.values()], blank: read.blank || 0, issues: read.issues };
}

/* Ce qui sera enregistré. targets : { [at]: id | '' }, le choix à l'écran.
   stockIds : { [clé manquante]: id } une fois les articles créés ou choisis.
   get(id) : la fiche déjà enregistrée ; sans `replace`, elle est gardée. */
export function build(plan, { targets = {}, stockIds = {}, replace = false, get = () => null, newPrepId, unit = (u) => u }) {
  const target = (r) => (targets[r.at] != null ? targets[r.at] : r.target);
  const has = (o) => !!o && ((o.ingredients || []).length > 0 || o.totalCost > 0);
  const ids = new Map(), taken = new Set(), kept = [], skipped = [];
  plan.recipes.forEach((r) => {
    let id = target(r);
    if (!id || r.tooLong || taken.has(id)) { skipped.push(r); return; }
    if (id === 'new') id = newPrepId();
    taken.add(id);
    ids.set(r.at, id);
    if (has(get(id)) && !replace) kept.push(r.at);
  });
  const writes = plan.recipes.filter((r) => ids.has(r.at) && !kept.includes(r.at)).map((r) => {
    const id = ids.get(r.at), old = get(id) || {}, prep = r.kind === 'prep';
    const { totalCost, ...rest } = old;                           // les ingrédients importés font le coût
    return { id, prep, value: { ...rest, itemName: r.name, portions: r.yield > 0 ? r.yield : (old.portions || 1),
      ...(prep ? { kind: 'prep', yieldUnit: unit(r.yieldUnit) || old.yieldUnit || 'kg' } : {}),
      ...(r.minutes ? { prepMinutes: r.minutes } : {}), ...(r.steps.length ? { steps: r.steps.slice(0, 40), stepInfo: [] } : {}),
      ingredients: r.ingredients.map((i) => {
        const recipeId = i.prepAt != null ? ids.get(i.prepAt) || '' : i.recipeId || '';
        const line = { name: i.name, qty: i.qty, unit: unit(i.unit) || i.unit };
        if (recipeId) return { ...line, recipeId };
        return { ...line, stockId: i.stockId || (i.missing && stockIds[i.missing]) || '' };
      }) } };
  });
  writes.sort((a, b) => (b.prep ? 1 : 0) - (a.prep ? 1 : 0));     // les préparations avant les plats qui les citent
  return { writes, kept: kept.map((at) => plan.recipes[at]), skipped };
}

/* Le modèle : deux exemples (ignorés à l'import), puis les plats de la carte qui
   n'ont pas encore de recette, prêts à remplir. */
export const HEADERS = {
  fr: ['Plat', 'Rendement', 'Unité rendement', 'Ingrédient', 'Quantité', 'Unité', 'Coût unitaire'],
  en: ['Dish', 'Yield', 'Yield unit', 'Ingredient', 'Quantity', 'Unit', 'Unit cost'],
  ar: ['الطبق', 'الحصص', 'وحدة الكمية المحضرة', 'المكون', 'الكمية', 'الوحدة', 'ثمن الوحدة'],
};
const EXAMPLE = {
  fr: ['Exemple : Cheeseburger', 'Pain burger', 'Steak haché', 'Cheddar', 'Sauce burger', 'Exemple : Sauce burger', 'Mayonnaise', 'Ketchup', 'Cornichons', 'unité'],
  en: ['Example: Cheeseburger', 'Burger bun', 'Beef patty', 'Cheddar', 'Burger sauce', 'Example: Burger sauce', 'Mayonnaise', 'Ketchup', 'Pickles', 'unit'],
  ar: ['مثال: تشيزبرغر', 'خبز البرغر', 'لحم مفروم', 'شيدر', 'صلصة البرغر', 'مثال: صلصة البرغر', 'مايونيز', 'كيتشب', 'مخلل', 'unité'],
};
export function templateRows(lang, dishes) {
  const H = HEADERS[lang] || HEADERS.fr, E = EXAMPLE[lang] || EXAMPLE.fr;
  return [H,
    [E[0], 1, '', E[1], 1, E[9], ''], [E[0], '', '', E[2], 150, 'g', ''], [E[0], '', '', E[3], 2, E[9], ''], [E[0], '', '', E[4], 30, 'g', ''],
    [E[5], 2, 'kg', E[6], 1.2, 'kg', ''], [E[5], '', '', E[7], 0.6, 'kg', ''], [E[5], '', '', E[8], 200, 'g', ''],
    ...(dishes || []).map((name) => [name, 1, '', '', '', '', ''])];
}
