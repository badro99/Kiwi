#!/usr/bin/env node
/* packs-dashboard-test · les packs sur la carte du tableau de bord (Browse, 21 déc. 2026).
 *
 * « Brunch it » à +50 MAD : un pack se crée une fois, sous « Options et
 * modificateurs », puis s'active plat par plat. Tout tourne ici sur le vrai
 * code : le store de la carte (assets/menu-catalog/*, runtime réel), l'éditeur
 * de packs (assets/restaurant-menu/packs.js, sa vraie fonction d'écriture), le
 * noyau de la page (assets/restaurant-menu-workspace.js, son vrai rendu), la
 * règle partagée (functions/api/_rules-packs.js) et le filtre de publication
 * (functions/api/menu.js).
 *   node tools/packs-dashboard-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { sanitizeMenu } from '../functions/api/menu.js';
import { dishGroups, packStepsOf, packReady } from '../functions/api/_rules-packs.js';

const require = createRequire(import.meta.url);
const menuCatalogSource = require('./menu-catalog-test-source.cjs');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
let checks = 0;
const eq = (got, want, label) => { assert.deepEqual(plain(got), want, label); checks++; };
const ok = (v, label) => { assert.ok(v, label); checks++; };

/* ── le store réel de la carte, sur un KiwiStore de poche qui prévient ses abonnés ── */
const VID = 'v-browse';
const mem = Object.create(null), subs = [], posts = [];   // subs: the store's own subscribers, called with the venue id
const noop = () => {};
const KiwiStore = {
  currentVenue: () => VID,
  subscribe: noop,
  define(feature, opts) {
    const key = (vid) => feature + ':' + (vid || VID);
    const api = {
      feature,
      get: (vid) => mem[key(vid)] || (mem[key(vid)] = opts.blank()),
      set: (data, vid) => { mem[key(vid)] = data; subs.forEach((fn) => fn(vid || VID)); return data; },
      update: (fn, vid) => { const d = api.get(vid); const n = fn(d); return api.set(n === undefined ? d : n, vid); },
      subscribe: (fn) => subs.push(fn), loadExample: noop, clear: noop,
      isEmpty: (vid) => opts.isEmpty(api.get(vid)), hasData: (vid) => !opts.isEmpty(api.get(vid)), cloud: () => null,
    };
    return api;
  },
};
const venue = { id: VID, name: 'Browse', slug: 'browse', type: 'restaurant', subtype: 'cafe' };
const win = {
  KiwiStore, KiwiEnv: { isReal: () => true }, KiwiI18n: { getLang: () => 'fr' },
  KiwiConfig: { features: {}, type: 'restaurant', loaded: true, storeSlug: () => 'browse' },
  KiwiVenue: { isCustom: () => true, getCurrentVenueData: () => venue, getVenueData: () => venue, getVenue: () => VID, subscribe: noop },
  Kiwi: { handlers: {}, appPage: noop },
  addEventListener(evt, fn) { if (evt === 'load') (win.__load ||= []).push(fn); },
};
const serverMenu = { cats: [], items: [], stations: [], opts: [] };
const fetchStub = (url, init) => {
  const method = (init && init.method) || 'GET';
  if (method === 'POST' && String(url).startsWith('/api/menu')) posts.push(JSON.parse(init.body));
  if (method === 'GET' && String(url).startsWith('/api/menu')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ merchant: 'browse', menu: serverMenu, published: true, updatedTs: 10 }) });
  return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, updatedTs: 11 + posts.length }) });
};
const dom = () => ({ id: '', textContent: '', innerHTML: '', style: {}, classList: { add: noop, remove: noop, contains: () => false }, appendChild: noop, setAttribute: noop, addEventListener: noop, remove: noop, querySelector: () => null, querySelectorAll: () => [] });
const document = { readyState: 'loading', documentElement: { lang: 'fr', dir: 'ltr', getAttribute: () => 'fr' }, head: { appendChild: noop }, body: dom(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: dom, addEventListener: noop, dispatchEvent: noop };
const lsMap = new Map();
const ctx = { window: win, document, fetch: fetchStub, console: { warn: noop, log: noop, error: noop }, localStorage: { getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null), setItem: (k, v) => lsMap.set(k, String(v)), removeItem: (k) => lsMap.delete(k) },
  setTimeout, clearTimeout, setInterval: () => 0, clearInterval: noop, Promise, Date, Math, JSON, String, Number, Object, Array, RegExp, Intl };
win.window = win; win.document = document; win.fetch = fetchStub; win.setTimeout = setTimeout;
vm.createContext(ctx);
vm.runInContext(menuCatalogSource.runtimeSource(), ctx, { filename: 'menu-catalog.js' });
(win.__load || []).forEach((fn) => fn());
const S = win.KiwiMenuStore;
const data = () => S.data(VID);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);   // la première lecture du serveur : rien ne se publie avant

/* La carte de Browse : deux sections, trois plats de brunch, les boissons et un yaourt. */
const cat = (name) => { S.addCategory(name); return data().cats.at(-1).id; };
const brunch = cat('Brunch'), boissons = cat('Boissons');
const dish = (name, price, catId) => { S.addItem({ name, price, catId }); return data().items.at(-1).id; };
const bene = dish('La Béné', 85, brunch), dolce = dish('Dolce Vita', 90, brunch), croissant = dish('El Croissant', 60, brunch);
const capp = dish('Cappuccino', 22, boissons), the = dish('Thé', 15, boissons), jus = dish('Jus d’orange', 20, boissons), coca = dish('Coca', 18, boissons), yaourt = dish('Yaourt nature', 18, brunch);
S.addOptGroup('Cuisson des œufs');
const oeufs = data().opts.at(-1).id;
S.addOptChoice(oeufs, 'Brouillés', 0); S.addOptChoice(oeufs, 'Au plat', 0);
S.updateOptGroup(oeufs, { required: true });
S.setItemOpts(bene, [oeufs]);

/* ── l'éditeur de packs, sa vraie écriture ── */
win.KiwiMenuWorkspaceParts = {};
vm.runInContext(read('assets/restaurant-menu/packs.js'), ctx, { filename: 'packs.js' });
const part = win.KiwiMenuWorkspaceParts.packs({
  esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  S: () => S, D: () => data(), t: (s) => s, cash: (n) => `${n} MAD`, lang: () => 'fr', ui: (k) => k,
  K: () => ({ card: (title, side, body, attrs) => `<section class="kpg-card" ${attrs || ''}><h2>${title}</h2>${side}${body}</section>`, empty: (i, title, body) => `<div class="kx-empty">${title}<p>${body}</p></div>`, badge: (tone, l) => `<span class="kpg-badge ${tone}">${l}</span>` }),
  sb: (a, i, l, arg) => `<button data-action="${a}" data-arg="${arg || ''}">${l}</button>`, ib: (a, i, l, arg) => `<button data-action="${a}" data-arg="${arg}" aria-label="${l}"></button>`,
  itSvg: () => '', modal: noop, confirm: (title, run) => run(), render: noop, recipeStyle: noop, itemStyle: noop, groupStyle: noop,
});
const pick = (...ids) => ids.map((itemId) => ({ id: '', itemId, name: data().items.find((i) => i.id === itemId).name }));
const pid = part.save(null, 'Brunch it', 50, [
  { id: '', name: 'Boisson chaude', choices: pick(capp, the) },
  { id: '', name: 'Boisson froide', choices: pick(jus, coca) },
  { id: '', name: 'Yaourt', choices: pick(yaourt) },
]);
const g = (id) => data().opts.find((x) => x.id === id);
const pack = () => g(pid), steps = () => packStepsOf(pack(), data().opts);
eq([pack().pack, pack().kind, pack().required, pack().price, pack().choices.map((c) => [c.name, c.price])], [true, 'one', false, 50, [['Brunch it', 0]]], 'the pack: one box named like it, its price once');
eq(steps().map((s) => [s.name, s.packOf, s.kind, s.required, s.min]), [['Boisson chaude', pid, 'one', true, 1], ['Boisson froide', pid, 'one', true, 1], ['Yaourt', pid, 'one', true, 1]], 'three steps, in order, one required choice each');
eq(steps().map((s) => s.choices.map((c) => [c.name, c.itemId, c.price])), [[['Cappuccino', capp, 0], ['Thé', the, 0]], [['Jus d’orange', jus, 0], ['Coca', coca, 0]], [['Yaourt nature', yaourt, 0]]], 'each choice is a menu item, at no extra price');
ok(data().opts.every((x) => /^og_\d+$/.test(x.id)) && new Set(data().opts.map((x) => x.id)).size === data().opts.length, 'ids come from the store counter, never invented');
ok(packReady(pack(), data().opts), 'the shared rule sees a pack it can offer');

/* ── un pack s'active plat par plat, comme une option ── */
S.updateItem(bene, { packs: [pid] });
S.updateItem(dolce, { packs: [pid, 'og_999', oeufs] });
const item = (id) => data().items.find((i) => i.id === id);
eq([item(bene).packs, item(dolce).packs, 'packs' in item(croissant)], [[pid], [pid], false], 'item.packs keeps real packs only');
eq([item(bene).opts, item(dolce).opts], [[oeufs], []], 'a pack never lands in item.opts');
S.setItemOpts(dolce, [pid, steps()[0].id, oeufs]);
eq(item(dolce).opts, [oeufs], 'setItemOpts refuses a pack and its steps');
S.updateItem(bene, { name: 'La Béné', price: 85 });
eq(item(bene).packs, [pid], 'saving the dish without packs keeps its packs');
const taken = dishGroups(item(bene), data().opts, () => true).map((x) => x.name);
eq(taken, ['Cuisson des œufs', 'Brunch it', 'Boisson chaude', 'Boisson froide', 'Yaourt'], 'the till reads: options, then the pack, then its steps');
eq(dishGroups(item(bene), data().opts, () => false).map((x) => x.name), ['Cuisson des œufs', 'Brunch it'], 'untaken, the steps are never asked');
S.updateItem(croissant, { packs: [pid] }); S.updateItem(croissant, { packs: [] });
ok(!('packs' in item(croissant)), 'switching the last pack off leaves no empty list');
S.duplicateItem(bene);
eq(data().items.at(-1).packs, [pid], 'a duplicated dish keeps its packs');
S.deleteItem(data().items.at(-1).id);

/* ── ce qui se publie ── */
const published = sanitizeMenu(plain(data()));
const pub = (id) => published.items.find((i) => i.id === id);
eq([pub(bene).packs, pub(dolce).packs], [[pid], [pid]], 'the server keeps item.packs');
eq(packStepsOf(published.opts.find((x) => x.id === pid), published.opts).map((s) => s.choices.length), [2, 2, 1], 'the server keeps the pack and its steps');
S.publish(VID);
await sleep(300);
const sent = posts.at(-1);
ok(sent && sent.data.items.find((i) => i.id === bene).packs[0] === pid && sent.data.opts.some((x) => x.id === pid && x.pack === true), 'the dashboard publishes the packs with the carte');

/* ── la carte de la page : la ligne du pack, le plat, l'interrupteur ── */
const card = part.card();
ok(card.includes(`data-rmw-pack="${pid}"`) && card.includes('Brunch it') && card.includes('+50 MAD'), 'the Packs card lists the pack and its price');
ok(card.includes('3 étapes · Boisson chaude, Boisson froide, Yaourt') && card.includes('Sur 2 plats'), 'the line names the steps and counts the dishes');
ok(/data-action="rmw-pack-add"/.test(card), 'a « Nouveau pack » button');
eq(part.cardMeta(item(bene)), 'Pack Brunch it', 'the dish card says it carries a pack');
const section = part.itemSection(item(bene));
ok(section.includes(`data-pack="${pid}" checked`) && !part.itemSection(item(croissant)).includes(`data-pack="${pid}" checked`), 'the dish editor: one switch per pack, on where it is on');
const box = (on, formula) => {
  const inputs = [{ dataset: { pack: pid }, checked: on }];
  const sec = { querySelectorAll: (s) => (s === '[data-pack]:checked' ? inputs.filter((i) => i.checked) : []) };
  return { querySelector: (s) => (s === '[data-pack-sec]' ? sec : s === '[data-is-formula]' ? { checked: formula } : null) };
};
eq([part.itemPatch(box(true, false)), part.itemPatch(box(false, false)), part.itemPatch(box(true, true)), part.itemPatch({ querySelector: () => null })], [{ packs: [pid] }, { packs: [] }, { packs: [] }, {}], 'saving the dish writes its switches, a formula never carries a pack');
const empty = win.KiwiMenuWorkspaceParts.packs({ ...{ esc: (s) => s, S: () => S, D: () => ({ items: [], opts: [] }), t: (s) => s, cash: String, lang: () => 'fr', ui: (k) => k, K: () => ({ card: (t, s, b) => b, empty: (i, t, b) => `<p>${t}</p><p>${b}</p>`, badge: String }), sb: () => '', ib: () => '' } });
eq(empty.card(), '', 'no pack yet: no Packs card, so a menu without packs looks exactly as before');
ok(/rmw-pack-add/.test(String(part.addButton())), '« Nouveau pack » sits in the options card instead');
const H = {}; part.handlers(H);
eq(Object.keys(H).sort(), ['rmw-pack-add', 'rmw-pack-delete', 'rmw-pack-edit'], 'the card buttons are handled');

/* ── renommer, réordonner, retirer une étape ── */
const [hot, cold, yog] = steps();
part.save(pack(), 'Brunch du dimanche', 55, [
  { id: cold.id, name: 'Boisson fraîche', choices: [...cold.choices.filter((c) => c.itemId === coca).map((c) => ({ id: c.id, itemId: c.itemId, name: c.name })), ...pick(jus)] },
  { id: hot.id, name: 'Boisson chaude', choices: hot.choices.map((c) => ({ id: c.id, itemId: c.itemId, name: c.name })) },
]);
eq([pack().name, pack().price, pack().choices.map((c) => c.name)], ['Brunch du dimanche', 55, ['Brunch du dimanche']], 'renaming the pack renames its single box');
eq(steps().map((s) => s.name), ['Boisson fraîche', 'Boisson chaude'], 'steps follow the editor order and names');
eq(steps()[0].choices.map((c) => c.itemId), [coca, jus], 'choices follow the editor order');
ok(!g(yog.id) && !data().opts.some((x) => x.packOf === pid && !pack().steps.includes(x.id)), 'a removed step is deleted, not left behind');
eq(item(bene).packs, [pid], 'the dishes keep the pack');

/* ── les listes d'options ignorent les packs ── */
S.addOptGroup('Sauce'); const sauce = data().opts.at(-1).id;
const order = () => plain(data().opts.map((x) => x.id));   // a host array: deepStrictEqual compares prototypes
const before = order();
S.moveOptGroup(sauce, -1);
const opt = (ids) => ids.filter((id) => !g(id).pack && !g(id).packOf);
eq(opt(order()), [sauce, oeufs], 'moving an option up skips the packs between them');
S.moveOptGroup(sauce, 1);
eq(opt(order()), opt(before), 'and back');

/* Le noyau de la page, rendu pour de vrai : la carte des options n'a ni pack ni étape,
   la carte Packs vient juste dessous, et l'onglet Traductions range le pack à part. */
const root = { hidden: false, innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
const page = {
  window: null, document: { readyState: 'complete', body: { classList: { add: noop, remove: noop, toggle: noop, contains: () => true } }, head: { appendChild: noop }, documentElement: { lang: 'fr' },
    querySelector: (s) => (s === '[data-menu-root]' ? root : null), querySelectorAll: () => [], createElement: dom, addEventListener: noop, getElementById: () => null },
  console, setTimeout: () => 0, clearTimeout: noop, requestAnimationFrame: noop, innerWidth: 1400, innerHeight: 900, Date, Math, Intl, Number, String, Array, Object, JSON, Set, Map, RegExp, Promise, Error,
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, sessionStorage: { getItem: () => null, setItem: noop }, navigator: { language: 'fr' }, CSS: { escape: String },
};
const pwin = {
  Kiwi: { handlers: {}, pageShell: noop, setActivePage: noop, toast: noop, pageHead: () => '', pageMore: () => '' },
  KiwiVenue: { getCurrentVenueData: () => venue, getVenueType: () => 'restaurant', subscribe: noop },
  KiwiMenuStore: { ...S, data: () => data(), subscribe: noop, kitchenId: () => '' },
  KiwiSales: { list: () => [] }, KiwiConfig: { features: {} }, addEventListener: noop,
  KiwiMenuI18n: { t: (s) => s, langs: () => ['fr', 'en'], LANGS: ['fr', 'en'], EXTRA: [], NAMES: { fr: 'Français', en: 'English' }, summary: () => ({ fr: { ok: 0, manual: 0 }, en: { ok: 0, manual: 0 } }), status: () => 'missing', rtl: () => false, get: () => null, entry: () => null },
};
pwin.window = pwin; pwin.document = page.document; page.window = pwin;
vm.createContext(page);
vm.runInContext(read('assets/catalog-workspace.js'), page);
for (const f of ['strings', 'recipes', 'styles', 'fiche', 'packs']) vm.runInContext(read(`assets/restaurant-menu/${f}.js`), page, { filename: f + '.js' });
const core = read('assets/restaurant-menu-workspace.js').replace('  let booted=false', '  window.__packsProof={menuPanel,openSectionReorder:null,i18nRows:(d)=>{const rows=[];pk()?.i18nRows(d,{rows,row:(k,id,s,e,m)=>m+":"+e.name,section:(t)=>rows.push("§"+t)});return rows;},D};\n  let booted=false');
vm.runInContext(core, page, { filename: 'restaurant-menu-workspace.js' });
const proof = pwin.__packsProof;
const html = proof.menuPanel();
const optionsCard = html.slice(0, html.indexOf('data-rmw-packs'));
ok(html.includes(`data-rmw-pack="${pid}"`) && html.indexOf('data-rmw-packs') > html.indexOf(`data-rmw-group="${oeufs}"`), 'the Packs card sits under the options card');
ok(!optionsCard.includes(`data-rmw-group="${pid}"`) && !steps().some((s) => optionsCard.includes(`data-rmw-group="${s.id}"`)), 'the options card never lists a pack nor a step');
ok(html.includes('Pack Brunch du dimanche'), 'the dish row names its pack');
eq(proof.D().opts.map((x) => x.id), [oeufs, sauce].filter((id) => order().includes(id)).sort((a, b) => order().indexOf(a) - order().indexOf(b)), 'every option list of the page reads options only');
eq(proof.D(1).opts.length, data().opts.length, 'D(1) is the whole library');
eq(proof.i18nRows(data()), ['§Packs', 'Pack:Brunch du dimanche', '↳:Boisson fraîche', '↳:Boisson chaude'], 'translations: the pack, then its steps');
ok(pwin.Kiwi.handlers['rmw-pack-add'] && pwin.Kiwi.handlers['rmw-pack-edit'] && pwin.Kiwi.handlers['rmw-pack-delete'], 'the page wires the pack buttons');

/* Le menu hors restaurant : sa fenêtre « Options » et sa fiche d'article ne listent pas les packs. */
for (const f of ['assets/menu-catalog/modifiers.js', 'assets/menu-catalog/item-editor.js']) ok(/optsOf\((?:store\.get\(\)|d)\)\.filter\(\(g\) => g && g\.pack !== true && !g\.packOf\)/.test(read(f)), f + ' filters packs out of its option list');

/* ── supprimer le pack : ses étapes partent, les plats le perdent ── */
const stepIds = pack().steps.slice();
part.remove(pack());
ok(!g(pid) && stepIds.every((id) => !g(id)), 'deleting the pack deletes its steps');
ok(data().items.every((i) => !('packs' in i)), 'and takes it off every dish');
eq(item(bene).opts, [oeufs], 'the options stay');

console.log(`✓ packs-dashboard-test · ${checks} checks`);
