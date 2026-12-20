/* Une copie reçue sous le verrou n'est jamais la copie complète (20 déc. 2026).
 *
 * Tableau de bord verrouillé, /api/store rend une vue : fiches techniques vides, ordonnances et
 * charges retirées. La page prenait cette vue pour « la révision 38 » et ne relisait rien après le
 * code : 3 fiches à l'écran au lieu de 20, et la première modification renvoyait les 3 à la
 * révision 38, acceptées (200), 17 perdues. Vrais modules, vraie route, base en mémoire. */
import fs from 'node:fs';
import { SHOP, settle, shop, page, score } from './store-page-harness.mjs';

const { ok, done } = score('partial-copy-test');
const T = Date.now() - 1e6;
const recipe = (id, totalCost = 5) => ({ itemId: id, itemName: id, portions: 1, prepMinutes: 0, totalCost, ingredients: [], steps: [], note: '', updatedAt: T });
const recipes = (n) => ({ items: Object.fromEntries(Array.from({ length: n }, (_, i) => ['r' + i, recipe('r' + i)])), removed: {} });
const count = (doc) => Object.keys((doc && doc.items) || {}).length;
const RECIPES = 'kiwi:recipes:v1:v1', MARK = 'kiwiDocRev:v1:recipes:' + SHOP + '@v1', FILES = ['cost.js', 'restaurant-recipes.js'];
const saved = (n, mark) => new Map([[RECIPES, JSON.stringify(recipes(n))], ...(mark ? [[MARK, mark]] : [])]);
const open = async (s, opts) => { s.lock(true); const p = page(s, { files: FILES, ...opts }); p.window.KiwiRestaurantRecipes.all(); await settle(); return p; };
const jobs = [], run = (fn) => jobs.push(fn());   // chaque cas a sa base et sa page : ils tournent ensemble
const unlock = async (s, p) => { s.lock(false); p.unlock(); await settle(); };

for (const [label, mark] of [['jamais synchronisé', ''], ['signet « 38 » posé par l’ancienne version', '38|' + T]]) run(async () => {
  const s = await shop(); s.put('recipes', recipes(20));
  const p = await open(s, { store: saved(3, mark) });
  ok(p.window.KiwiRestaurantRecipes.all().length === 3 && s.posts('recipes').length === 0, label + ' : verrouillé, rien ne part');
  await unlock(s, p);
  ok(p.window.KiwiRestaurantRecipes.all().length === 20, label + ' : après le code, la liste entière s’affiche (' + p.window.KiwiRestaurantRecipes.all().length + '/20)');
  p.window.KiwiRestaurantRecipes.save('r1', recipe('r1', 9)); await settle(1100);
  ok(count(s.doc('recipes')) === 20 && s.doc('recipes').items.r1.totalCost === 9, label + ' : modifier une fiche garde les 19 autres (' + count(s.doc('recipes')) + ' restent)');
});
run(async () => { // Une modification faite avant que la relecture n'arrive (réseau coupé au moment du code).
  const s = await shop(); s.put('recipes', recipes(20));
  const p = await open(s, { store: saved(3) });
  p.offline(true); await unlock(s, p); p.offline(false);
  p.window.KiwiRestaurantRecipes.save('r1', recipe('r1', 9)); await settle(1600);
  ok(count(s.doc('recipes')) === 20 && s.doc('recipes').items.r1.totalCost === 9, 'relecture manquée : la saisie part, rien n’est effacé (' + count(s.doc('recipes')) + '/20)');
  p.window.KiwiRestaurantRecipes.remove('r2'); await settle(1100);
  ok(count(s.doc('recipes')) === 19 && s.doc('recipes').removed.r2 > 0, 'une vraie suppression s’enregistre toujours');
});
run(async () => { // La réponse demandée sous le verrou arrive après le code.
  const s = await shop(); s.put('recipes', recipes(20)); s.lock(true);
  const p = page(s, { files: FILES, store: saved(3) }); const real = p.window.fetch;
  let release; const held = new Promise((r) => { release = r; });
  p.window.fetch = async (u, i) => { const r = await real(u, i); await held; return r; };
  p.window.KiwiRestaurantRecipes.all(); await settle(15);
  s.lock(false); p.unlock(); release(); await settle(200);
  ok(p.window.KiwiRestaurantRecipes.all().length === 20, 'réponse partie avant le code, arrivée après : relue en entier');
});
run(async () => { // Une session sans droit : sa copie reste partielle, rien n'est promis ni perdu.
  const s = await shop(); s.put('recipes', recipes(20));
  const p = await open(s, { store: saved(3) }); p.unlock(); await settle();
  p.window.KiwiRestaurantRecipes.save('r1', recipe('r1', 9)); await settle(1100);
  ok(count(s.doc('recipes')) === 20 && s.posts('recipes').every((r) => r.status === 403), 'session toujours verrouillée au serveur : refusé, rien n’est effacé');
});
run(async () => { // Ordonnances et dossiers d'assurance (document `workspaces`).
  const s = await shop('pharmacie'), row = (id) => ({ id, title: id, updatedAt: T });
  s.put('workspaces', { trade: 'pharmacie', records: { prescriptions: [row('o1'), row('o2')], insurers: [row('a1')], stock: [row('s1')] } });
  s.lock(true);
  const p = page(s, { files: ['trade-workspaces.js'], type: 'pharmacie' }), W = p.window.KiwiTradeWorkspaces;
  const c = p.window.KiwiCloudDoc.attach({ feature: 'workspaces', read: W.read, write: W.write, merge: W.merge, localKey: () => 'kiwi:workspaces:v1:v1' });
  await c.bind(); await settle();
  ok(!JSON.stringify([...p.store.values()]).includes('"o1"'), 'verrouillé : aucune ordonnance n’est descendue');
  await unlock(s, p);
  const d = W.read(); d.records.stock = [{ ...row('s1'), title: 'compté', updatedAt: T + 5 }]; W.write(d); c.push(0); await settle(700);
  const r = s.doc('workspaces').records;
  ok(r.prescriptions.length === 2 && r.insurers.length === 1 && r.stock[0].title === 'compté', `pharmacie : ${r.prescriptions.length}/2 ordonnances, ${r.insurers.length}/1 dossier, saisie gardée`);
});
for (const dashboard of [true, false]) run(async () => { // `costs`, sur un navigateur qui sert aussi de caisse.
  const s = await shop(), where = dashboard ? 'tableau de bord' : 'caisse ouverte à côté';
  s.put('costs', { items: { i1: { cost: 4, name: 'Café', at: T } }, ingredients: [], recipes: {}, charges: [{ id: 'c1', label: 'Loyer', amount: 900 }], targets: { margin: 70 }, seq: 1, removed: { items: {}, recipes: {} } });
  s.lock(true);
  const p = page(s, { files: ['cost.js'], till: true, dashboard, cookie: s.owner + '; ' + s.till });
  p.window.KiwiCost.store.get(); await settle();
  s.lock(false); if (dashboard) p.unlock(); await settle();
  p.window.KiwiCost.store.update((d) => { d.items.i1 = { cost: 6, name: 'Café', at: T + 5 }; return d; }); await settle(1600);
  const d = s.doc('costs');
  ok(d.charges.length === 1 && d.targets.margin === 70 && d.items.i1.cost === 6, `${where} : charges ${d.charges.length}/1, objectif ${d.targets.margin}, coût saisi ${d.items.i1.cost}`);
});
run(async () => { // Charges fixes (document `charges`).
  const s = await shop();
  s.put('charges', { lines: [{ id: 'l1', label: 'Loyer', cat: 'rent', freq: 'month', versions: [{ from: '2026-01', amount: 900 }], until: null, updatedAt: T }], social: { rate: null }, commissions: { methods: {}, channels: {}, fees: {} } });
  s.lock(true);
  const p = page(s, { files: ['charges-engine.js', 'charges.js'] }), K = p.window.KiwiCharges;
  K.doc(); await settle(); await unlock(s, p);
  ok(K.doc().lines.length === 1, 'charges : la ligne du serveur s’affiche après le code');
});
run(async () => { // Relances clients (`retention`) : l'enregistrement part tel quel, sans fusion. La page ouverte sous le verrou a lu du vide.
  const s = await shop(), send = { id: 'rt-1', clientId: 'k1', name: 'Samira', offerKey: 'o', cost: 0, sentAt: T };
  s.put('retention', { settings: { enabled: false, backEveryDays: 41 }, offers: { regular: { type: 'percent', value: 18 } }, sends: [send] });
  s.lock(true);
  const p = page(s, { files: ['customer-retention.js'] }), R = p.window.KiwiRetention;
  const next = R.readDoc(); await R.store.cloud().pull(true); await settle(); await unlock(s, p);
  next.settings.enabled = true; next.sends = next.sends.concat([{ ...send, id: 'rt-2' }]);
  const res = await R.writeDoc(next), d = s.doc('retention');
  ok(res.ok && d.sends.length === 2 && d.offers.regular.value === 18 && d.settings.backEveryDays === 41 && d.settings.enabled, `relances : ${d.sends.length}/2 envois, offre ${d.offers.regular.value}/18 %, rythme ${d.settings.backEveryDays}/41 jours, saisie gardée`);
});
/* La caisse seule garde son fonctionnement : sa vue se complète au serveur, sans relecture ni refus. */
run(async () => {
  const s = await shop();
  s.put('costs', { items: { i1: { cost: 4, name: 'Café', at: T } }, ingredients: [], recipes: {}, charges: [{ id: 'c1', label: 'Loyer', amount: 900 }], targets: {}, seq: 1, removed: { items: {}, recipes: {} } });
  const p = page(s, { files: ['cost.js'], till: true, dashboard: false });
  p.window.KiwiCost.store.get(); await settle();
  p.window.KiwiCost.store.update((d) => { d.items.i2 = { cost: 3, name: 'Thé', at: T + 5 }; return d; }); await settle(1100);
  ok(s.doc('costs').charges.length === 1 && s.doc('costs').items.i2.cost === 3 && s.posts('costs').length === 1, 'caisse : une seule écriture, charges gardées');
  ok(!JSON.stringify([...p.store.values()]).includes('Loyer'), 'caisse : les charges ne descendent toujours pas');
});
run(async () => { // Rien à dire au serveur quand la copie entière est la même, à une case vide près.
  const s = await shop(), doc = { items: { p1: { name: 'Tajine', lines: [{ ing: 'poulet', qty: 200, unit: 'g' }] } } };
  s.put('recipes', doc); s.lock(true);
  const p = page(s, { files: ['restaurant-recipes.js'], store: new Map([['kiwi:recipes:v1:v1', JSON.stringify(doc)]]) });
  p.window.KiwiStore.get('recipes', 'v1'); await settle(80); await unlock(s, p); await settle(500);
  ok(s.posts('recipes').length === 0, 'fiches identiques après le code : aucune écriture (' + s.posts('recipes').length + ')');
});
run(async () => { // La liste du navigateur suit celle du serveur : un document caché de plus doit y entrer.
  const { CLOSED_DOCS, PARTIAL_DOCS } = await import('../functions/api/_access.js');
  const source = fs.readFileSync(new URL('../assets/cloud-doc.js', import.meta.url), 'utf8');
  const views = Object.keys(new Function('return ' + (source.match(/var PARTIAL_VIEWS = (\{.*\});/) || [0, '{}'])[1])());
  ok(views.sort().join() === [...CLOSED_DOCS, ...PARTIAL_DOCS].filter((f) => f !== 'reservations' && f !== 'team').sort().join(), 'cloud-doc connaît chaque document à vue réduite (' + views + ')');
});
await Promise.all(jobs);
done();
