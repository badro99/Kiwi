/* Kiwi · importer toutes les recettes depuis Excel, l'écran (22 déc. 2026)
 * Chargé au clic par la page Recettes (assets/restaurant-menu-workspace.js).
 * Le fichier est lu dans le navigateur (assets/sheet-file.mjs) et n'est envoyé
 * nulle part ; rien n'est écrit avant « Enregistrer ». Les écritures passent par
 * les portes habituelles : KiwiRestaurantRecipes.save pour les fiches, la liste
 * de stock (KiwiRestaurantStock.addMissing) pour les ingrédients absents. */
import { readRecipes, matchRecipes, suggest, build, templateRows, key } from './engine.mjs?v=1';

const STR = {
  fr: {
    title: 'Importer les recettes', lead: 'Un fichier Excel ou CSV avec une ligne par ingrédient : le plat, l’ingrédient, la quantité, l’unité. Une feuille ou un bloc par recette marche aussi.',
    pick: 'Choisir le fichier', drop: 'ou déposez-le ici', tpl: 'Télécharger le modèle', tplSub: 'Il contient déjà les plats de votre carte sans recette.', tplFile: 'modele-recettes', sheetName: 'Recettes', reading: 'Lecture du fichier…',
    noCols: 'Aucune colonne « Ingrédient » trouvée. Prenez le modèle, ou renommez vos colonnes : Plat, Ingrédient, Quantité, Unité.', empty: 'Ce fichier ne contient aucun ingrédient.',
    other: 'Autre fichier', recipes: (n) => (n > 1 ? n + ' recettes lues' : n + ' recette lue'), linked: (n) => (n > 1 ? n + ' reliées à la carte' : n + ' reliée à la carte'), preps: (n) => (n > 1 ? n + ' préparations' : n + ' préparation'),
    choose: 'Plats à relier', chooseSub: 'Ces noms ne se retrouvent pas tels quels sur votre carte. Choisissez le plat, ou laissez de côté.', skip: 'Ne pas importer', onMenu: 'Sur la carte', asPrep: 'C’est une préparation', stock: 'Tout le stock', close: 'Les plus proches', all: 'Toute la carte',
    ready: 'Recettes prêtes', ing: (n) => (n > 1 ? n + ' ingrédients' : n + ' ingrédient'), prep: 'Préparation', has: 'Recette déjà remplie', long: 'Plus de 80 ingrédients',
    missing: 'Ingrédients absents du stock', missingSub: 'Créés à zéro, sans prix si le fichier n’en donne pas. Reliez ceux qui existent sous un autre nom.', create: 'Créer dans le stock', leave: 'Laisser sans lien', used: (n) => (n > 1 ? 'dans ' + n + ' recettes' : 'dans 1 recette'),
    replace: (n) => (n > 1 ? 'Remplacer les ' + n + ' recettes déjà remplies' : 'Remplacer la recette déjà remplie'), replaceSub: 'Sinon elles restent comme elles sont.',
    issues: 'À compléter', line: 'ligne', noQty: 'quantité illisible', noDish: 'aucun plat au-dessus', units: (n) => (n > 1 ? n + ' unités à vérifier' : n + ' unité à vérifier'), unitsSub: 'Kiwi ne sait pas les convertir vers l’unité du stock. Le coût reste à compléter.', more: (n) => 'et ' + n + ' de plus',
    go: (n) => (n > 1 ? 'Enregistrer ' + n + ' recettes' : n ? 'Enregistrer 1 recette' : 'Rien à enregistrer'), done: (n) => (n > 1 ? n + ' recettes enregistrées' : '1 recette enregistrée'),
    doneSub: (c) => (c > 1 ? c + ' ingrédients créés sans prix. Ajoutez leur prix dans le stock pour avoir le coût des plats.' : c ? '1 ingrédient créé sans prix. Ajoutez son prix dans le stock pour avoir le coût des plats.' : 'Le coût de chaque plat est à jour.'), failed: 'L’import n’a pas abouti. Vérifiez la connexion et recommencez.',
  },
  en: {
    title: 'Import recipes', lead: 'An Excel or CSV file with one row per ingredient: the dish, the ingredient, the quantity, the unit. One sheet or one block per recipe works too.',
    pick: 'Choose the file', drop: 'or drop it here', tpl: 'Download the template', tplSub: 'It already lists the dishes on your menu that have no recipe.', tplFile: 'recipe-template', sheetName: 'Recipes', reading: 'Reading the file…',
    noCols: 'No « Ingredient » column found. Use the template, or rename your columns: Dish, Ingredient, Quantity, Unit.', empty: 'This file has no ingredients.',
    other: 'Another file', recipes: (n) => (n === 1 ? '1 recipe read' : n + ' recipes read'), linked: (n) => n + ' matched to the menu', preps: (n) => (n === 1 ? '1 prep' : n + ' preps'),
    choose: 'Dishes to match', chooseSub: 'These names are not on your menu as written. Choose the dish, or leave it out.', skip: 'Do not import', onMenu: 'On the menu', asPrep: 'It is a prep', stock: 'All stock', close: 'Closest', all: 'Whole menu',
    ready: 'Recipes ready', ing: (n) => (n === 1 ? '1 ingredient' : n + ' ingredients'), prep: 'Prep', has: 'Already has a recipe', long: 'More than 80 ingredients',
    missing: 'Ingredients not in stock', missingSub: 'Created at zero, with no price if the file gives none. Link the ones you already have under another name.', create: 'Create in stock', leave: 'Leave unlinked', used: (n) => (n === 1 ? 'in 1 recipe' : 'in ' + n + ' recipes'),
    replace: (n) => (n === 1 ? 'Replace the recipe already filled in' : 'Replace the ' + n + ' recipes already filled in'), replaceSub: 'Otherwise they stay as they are.',
    issues: 'To complete', line: 'row', noQty: 'quantity not readable', noDish: 'no dish above it', units: (n) => (n === 1 ? '1 unit to check' : n + ' units to check'), unitsSub: 'Kiwi cannot convert them to the stock unit. The cost stays incomplete.', more: (n) => 'and ' + n + ' more',
    go: (n) => (n === 1 ? 'Save 1 recipe' : n ? 'Save ' + n + ' recipes' : 'Nothing to save'), done: (n) => (n === 1 ? '1 recipe saved' : n + ' recipes saved'),
    doneSub: (c) => (c === 1 ? '1 ingredient created without a price. Add it on the Stock page to get the dish costs.' : c ? c + ' ingredients created without a price. Add them on the Stock page to get the dish costs.' : 'The cost of each dish is up to date.'), failed: 'The import did not go through. Check the connection and try again.',
  },
  ar: {
    title: 'استيراد الوصفات', lead: 'ملف Excel أو CSV فيه سطر لكل مكوّن: الطبق، المكوّن، الكمية، الوحدة. ورقة أو جدول لكل وصفة مقبول أيضاً.',
    pick: 'اختر الملف', drop: 'أو ضعه هنا', tpl: 'تنزيل النموذج', tplSub: 'فيه أطباق قائمتك التي ليست لها وصفة.', tplFile: 'modele-recettes', sheetName: 'الوصفات', reading: 'جارٍ قراءة الملف…',
    noCols: 'لا يوجد عمود «المكون». استعمل النموذج أو سمِّ الأعمدة: الطبق، المكون، الكمية، الوحدة.', empty: 'لا توجد مكوّنات في هذا الملف.',
    other: 'ملف آخر', recipes: (n) => 'وصفات مقروءة: ' + n, linked: (n) => 'مرتبطة بالقائمة: ' + n, preps: (n) => 'تحضيرات: ' + n,
    choose: 'أطباق للربط', chooseSub: 'هذه الأسماء غير موجودة كما هي في قائمتك. اختر الطبق أو اتركه جانباً.', skip: 'لا تستورد', onMenu: 'في القائمة', asPrep: 'هذا تحضير', stock: 'المخزون كله', close: 'الأقرب', all: 'القائمة كلها',
    ready: 'وصفات جاهزة', ing: (n) => 'المكونات: ' + n, prep: 'تحضير', has: 'له وصفة من قبل', long: 'أكثر من 80 مكوّناً',
    missing: 'مكوّنات غير موجودة في المخزون', missingSub: 'تُضاف بكمية صفر، وبلا ثمن إن لم يذكره الملف. اربط ما هو موجود عندك باسم آخر.', create: 'إضافة إلى المخزون', leave: 'بلا ربط', used: (n) => 'في الوصفات: ' + n,
    replace: (n) => 'استبدال الوصفات المملوءة من قبل: ' + n, replaceSub: 'وإلا تبقى كما هي.',
    issues: 'للإكمال', line: 'السطر', noQty: 'كمية غير مقروءة', noDish: 'لا يوجد طبق فوقه', units: (n) => 'وحدات للمراجعة: ' + n, unitsSub: 'لا يمكن تحويلها إلى وحدة المخزون. تبقى التكلفة ناقصة.', more: (n) => 'و' + n + ' أخرى',
    go: (n) => (n ? 'حفظ الوصفات: ' + n : 'لا شيء للحفظ'), done: (n) => 'تم حفظ الوصفات: ' + n,
    doneSub: (c) => (c ? 'مكوّنات بلا ثمن: ' + c + '. أضف ثمنها في المخزون لحساب تكلفة الأطباق.' : 'تكلفة كل طبق محدّثة.'), failed: 'لم يكتمل الاستيراد. تحقق من الاتصال وأعد المحاولة.',
  },
};
const CSS = `
.rxi{display:grid;gap:22px}
.rxi p{margin:0}
.rxi-lead,.rxi small{color:var(--n-600);font-size:13.5px;line-height:1.5}
.rxi-drop{display:grid;justify-items:center;gap:10px;padding:34px 20px;border:1.5px dashed var(--n-300);border-radius:18px;text-align:center}
.rxi-drop.on{border-color:var(--atlas);background:color-mix(in srgb,var(--atlas) 7%,transparent)}
.rxi-tpl{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.rxi-tpl span{flex:1 1 220px}
.rxi-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.rxi-facts{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14.5px;font-weight:600;color:var(--ink)}
.rxi-sec{display:grid;gap:12px}
.rxi-sec h4{margin:0;font-size:15px;font-weight:600;color:var(--ink)}
.rxi-list{border:1px solid var(--n-200);border-radius:16px;overflow:hidden}
.rxi-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,250px);align-items:center;gap:14px;padding:12px 16px;min-height:58px;box-sizing:border-box}
.rxi-row+.rxi-row{border-top:1px solid var(--n-200)}
.rxi-row b{display:block;font-size:14.5px;font-weight:600;color:var(--ink);overflow-wrap:anywhere}
.rxi-row>span:last-child{text-align:end;font-size:13.5px;color:var(--n-600);overflow-wrap:anywhere}
.rxi select{width:100%;min-height:44px;padding:0 12px;border:1px solid var(--n-300);border-radius:12px;background:var(--surface,var(--paper));color:var(--ink);font:500 16px var(--sans)}
.rxi-check{display:flex;align-items:flex-start;gap:12px;padding:14px 16px;border:1px solid var(--n-200);border-radius:16px;cursor:pointer}
.rxi-check input{width:22px;height:22px;margin:0;flex:none;accent-color:var(--atlas)}
.rxi-check b{display:block;font-size:14.5px;font-weight:600;color:var(--ink)}
.rxi-err{color:var(--danger,#b3261e);font-size:14px;line-height:1.5}
.rxi .kb:not(.atlas){border:1px solid var(--n-300);border-radius:12px}
.rxi-modal .kiwi-modal-foot{position:sticky;bottom:0;z-index:2;background:var(--paper)}
@media(max-width:620px){.rxi-row{grid-template-columns:minmax(0,1fr)}.rxi-row>span:last-child{text-align:start}}
`;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Toutes les feuilles d'un classeur ; un CSV n'en a qu'une. */
async function sheetsOf(file, lib) {
  const first = await lib.readSheetFile(file);
  if (!first.ok) return first;
  const X = globalThis.KiwiXlsx, bytes = new Uint8Array(await file.arrayBuffer());
  if (!X || bytes[0] !== 0x50 || bytes[1] !== 0x4B) return { ok: true, sheets: [{ name: '', rows: first.rows }] };
  const book = await X.read(bytes, { sheet: 0, rows: 20001 }), all = book.sheets || [], sheets = [{ name: String((all[0] && all[0].name) || all[0] || ''), rows: book.rows }];
  for (let i = 1; i < Math.min(all.length, 300); i++) sheets.push({ name: String((all[i] && all[i].name) || all[i] || ''), rows: (await X.read(bytes, { sheet: i, rows: 20001 })).rows });
  return { ok: true, sheets };
}

/* ctx : { venue, items: [{id,name,price}], lang, done() } */
export function open(ctx) {
  const K = window.Kiwi, api = window.KiwiRestaurantRecipes, lang = STR[ctx.lang] ? ctx.lang : 'fr', S = STR[lang];
  if (!K?.modal || !api) return null;
  if (!document.getElementById('rxi-css')) { const s = document.createElement('style'); s.id = 'rxi-css'; s.textContent = CSS; document.head.appendChild(s); }
  const items = ctx.items.map((x) => ({ id: String(x.id), name: String(x.name || '') })), stock = api.inventory(ctx.venue), preps = api.preps(ctx.venue);
  const has = (id) => { const r = id && id !== 'new' ? api.get(id, '', ctx.venue) : null; return !!r && (r.ingredients.length > 0 || r.totalCost > 0); };
  const unit = (u) => window.KiwiRestaurantUnits?.normalize?.(u, '') || '';
  const lib = import('../sheet-file.mjs?v=2');
  const m = K.modal({ title: S.title, width: 780, body: '<div class="rxi" data-rxi></div>', foot: `<button type="button" class="kb atlas" data-rxi-go disabled>${esc(S.go(0))}</button>` });
  m.el.classList.add('rxi-modal');
  const box = m.el.querySelector('[data-rxi]'), go = m.el.querySelector('[data-rxi-go]');
  let plan = null, error = '', busy = false, targets = {}, links = {}, replace = false;

  const newPrepId = () => api.newPrepId();
  const planned = (stockIds) => build(plan, { targets, stockIds: stockIds || links, replace, get: (id) => api.get(id, '', ctx.venue), newPrepId, unit });
  const count = () => { const n = plan ? planned().writes.length : 0; go.disabled = busy || !n; go.textContent = S.go(n); };
  const targetOf = (r) => (targets[r.at] != null ? targets[r.at] : r.target);
  const options = (list, chosen) => list.map((x) => `<option value="${esc(x.id)}"${chosen === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  const near = (name, list, chosen) => { const s = suggest(name, list); return (s.length ? `<optgroup label="${esc(S.close)}">${options(s, chosen)}</optgroup>` : ''); };

  function start() {
    return `<p class="rxi-lead">${esc(S.lead)}</p>
      <div class="rxi-drop" data-rxi-drop><button type="button" class="kb atlas" data-rxi-pick${busy ? ' disabled' : ''}>${esc(busy ? S.reading : S.pick)}</button><small>${esc(S.drop)}</small></div>
      ${error ? `<p class="rxi-err" role="alert">${esc(error)}</p>` : ''}
      <div class="rxi-tpl"><span><small>${esc(S.tplSub)}</small></span><button type="button" class="kb" data-rxi-tpl>${esc(S.tpl)}</button></div>`;
  }
  function review() {
    const rows = plan.recipes, dishName = (id) => items.find((x) => x.id === id)?.name || '';
    const ask = rows.filter((r) => r.kind === 'dish' && !r.target), ready = rows.filter((r) => !ask.includes(r));
    const filled = rows.filter((r) => has(targetOf(r))).length;
    const units = rows.flatMap((r) => r.ingredients.filter((i) => i.stockId && i.qty > 0 && api.ingredientInfo({ stockId: i.stockId, name: i.name, qty: i.qty, unit: unit(i.unit) || i.unit }, ctx.venue).quantityInStockUnit == null).map((i) => `${i.name} (${i.unit || '?'}), ${r.name}`));
    const todo = plan.issues.map((i) => `${i.sheet ? i.sheet + ', ' : ''}${S.line} ${i.line} · ${i.name} · ${S[i.why]}`);
    const cut = (list) => list.slice(0, 6).map((x) => `<br>${esc(x)}`).join('') + (list.length > 6 ? `<br>${esc(S.more(list.length - 6))}` : '');
    const n = rows.filter((r) => r.kind === 'prep').length;
    return `<div class="rxi-top"><div class="rxi-facts"><span>${esc(S.recipes(rows.length))}</span><span>${esc(S.linked(rows.filter((r) => r.kind === 'dish' && r.target).length))}</span>${n ? `<span>${esc(S.preps(n))}</span>` : ''}</div><button type="button" class="kb" data-rxi-pick>${esc(S.other)}</button></div>
      ${ask.length ? `<div class="rxi-sec"><div><h4>${esc(S.choose)}</h4><small>${esc(S.chooseSub)}</small></div><div class="rxi-list">${ask.map((r) => { const v = targetOf(r); return `<div class="rxi-row"><span><b>${esc(r.name)}</b><small>${esc(r.tooLong ? S.long : S.ing(r.ingredients.length))}</small></span><select data-rxi-dish="${r.at}" aria-label="${esc(r.name)}"><option value="">${esc(S.skip)}</option>${near(r.name, items, v)}<option value="new"${v === 'new' ? ' selected' : ''}>${esc(S.asPrep)}</option><optgroup label="${esc(S.all)}">${options(items, '')}</optgroup></select></div>`; }).join('')}</div></div>` : ''}
      ${ready.length ? `<div class="rxi-sec"><h4>${esc(S.ready)}</h4><div class="rxi-list">${ready.map((r) => `<div class="rxi-row"><span><b>${esc(r.name)}</b><small>${esc(r.tooLong ? S.long : S.ing(r.ingredients.length))}</small></span><span>${esc(has(targetOf(r)) ? S.has : r.kind === 'prep' ? S.prep : key(dishName(r.target)) === key(r.name) ? S.onMenu : dishName(r.target))}</span></div>`).join('')}</div></div>` : ''}
      ${filled ? `<label class="rxi-check"><input type="checkbox" data-rxi-replace${replace ? ' checked' : ''}><span><b>${esc(S.replace(filled))}</b><small>${esc(S.replaceSub)}</small></span></label>` : ''}
      ${plan.missing.length ? `<div class="rxi-sec"><div><h4>${esc(S.missing)}</h4><small>${esc(S.missingSub)}</small></div><div class="rxi-list">${plan.missing.map((x, i) => { const v = links[x.key]; return `<div class="rxi-row"><span><b>${esc(x.name)}</b><small>${esc(S.used(x.uses))}</small></span><select data-rxi-stock="${i}" aria-label="${esc(x.name)}"><option value="">${esc(S.create)}</option>${near(x.name, stock, v)}<option value="-"${v === '-' ? ' selected' : ''}>${esc(S.leave)}</option>${stock.length ? `<optgroup label="${esc(S.stock)}">${options(stock, '')}</optgroup>` : ''}</select></div>`; }).join('')}</div></div>` : ''}
      ${todo.length ? `<p class="rxi-lead"><b>${esc(S.issues)}</b>${cut(todo)}</p>` : ''}
      ${units.length ? `<p class="rxi-lead"><b>${esc(S.units(units.length))}</b> · ${esc(S.unitsSub)}${cut(units)}</p>` : ''}`;
  }
  function paint() {
    box.innerHTML = (plan ? review() : start()) + '<input type="file" hidden data-rxi-file>';
    lib.then((L) => { const f = box.querySelector('[data-rxi-file]'); if (f) f.accept = L.ACCEPT; });
    /* Un choix fait dans « Toute la carte » reste affiché quand la liste se redessine. */
    box.querySelectorAll('[data-rxi-dish]').forEach((s) => { s.value = targets[s.dataset.rxiDish] || ''; });
    box.querySelectorAll('[data-rxi-stock]').forEach((s) => { s.value = links[plan.missing[+s.dataset.rxiStock].key] || ''; });
    count();
  }
  async function take(file) {
    if (!file || busy) return;
    busy = true; error = ''; plan = null; targets = {}; links = {}; replace = false; paint();
    try {
      const L = await lib, got = await sheetsOf(file, L);
      if (!got.ok) error = L.errorText(got.error, lang);
      else { const read = readRecipes(got.sheets); if (read.ok) plan = matchRecipes(read, { items, stock, preps }); else error = S[read.error]; }
    } catch (_) { error = S.failed; }
    busy = false; paint();
  }
  async function template() {
    const L = await lib, blank = items.filter((x) => !has(x.id)).map((x) => x.name);
    const bytes = await L.sheetBytes(templateRows(lang, blank), S.sheetName);
    if (!bytes) { K.toast?.(S.failed, { type: 'error' }); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = S.tplFile + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function save() {
    if (busy || !plan) return;
    busy = true; count();
    try {
      /* Seuls les ingrédients des recettes vraiment enregistrées sont créés. */
      const wanted = new Set(planned().writes.flatMap((w) => w.value.ingredients.filter((i) => !i.stockId && !i.recipeId).map((i) => key(i.name))));
      const fresh = plan.missing.filter((x) => !links[x.key] && plan.recipes.some((r) => r.ingredients.some((i) => i.missing === x.key && wanted.has(key(i.name)))));
      const ids = { ...links };
      Object.keys(ids).forEach((k) => { if (ids[k] === '-') delete ids[k]; });
      if (fresh.length) {
        await window.KiwiRestaurantStock.addMissing(fresh.map((x) => ({ name: x.name, unit: unit(x.unit), cost: x.cost })));
        const now = new Map(api.inventory(ctx.venue).map((x) => [key(x.name), String(x.id)]));
        fresh.forEach((x) => { const id = now.get(key(x.name)); if (id) ids[x.key] = id; });
      }
      const out = planned(ids).writes;
      out.forEach((w) => api.save(w.id, w.value, ctx.venue));
      m.close();
      K.toast?.(S.done(out.length), { type: 'success', desc: S.doneSub(fresh.filter((x) => x.cost == null).length) });
      ctx.done?.();
    } catch (_) { busy = false; count(); K.toast?.(S.failed, { type: 'error' }); }
  }
  m.el.addEventListener('click', (e) => {
    if (e.target.closest('[data-rxi-pick]')) box.querySelector('[data-rxi-file]').click();
    else if (e.target.closest('[data-rxi-tpl]')) template().catch(() => K.toast?.(S.failed, { type: 'error' }));
    else if (e.target.closest('[data-rxi-go]')) save();
  });
  m.el.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-rxi-file]')) { take(el.files && el.files[0]); return; }
    if (el.matches('[data-rxi-dish]')) targets[el.dataset.rxiDish] = el.value;
    else if (el.matches('[data-rxi-stock]')) { const k = plan.missing[+el.dataset.rxiStock].key; if (el.value) links[k] = el.value; else delete links[k]; }
    else if (el.matches('[data-rxi-replace]')) replace = el.checked;
    count();
  });
  const drag = (on) => (e) => { const d = e.target.closest?.('[data-rxi-drop]'); if (!d) return; e.preventDefault(); d.classList.toggle('on', on); if (e.type === 'drop') take(e.dataTransfer?.files?.[0]); };
  ['dragenter', 'dragover'].forEach((t) => m.el.addEventListener(t, drag(true)));
  ['dragleave', 'drop'].forEach((t) => m.el.addEventListener(t, drag(false)));
  paint();
  return m;
}
