/* Le serveur note, sans rien refuser, un enregistrement qui fait disparaître des lignes ou des
 * champs qu'il tenait sans marque de suppression (functions/api/_save-loss.js, 20 déc. 2026).
 * Ni contenu, ni nom, ni montant dans la trace ; aucune fausse alerte sur une vraie suppression. */
import { SHOP, shop, score } from './store-page-harness.mjs';

const { ok, done } = score('save-loss-log-test');
const T = 1766000000000, range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const recipes = (ids, removed = {}) => ({ items: Object.fromEntries(ids.map((i) => ['plat-' + i, { name: 'Secret ' + i, lines: [{ ingredientId: 'i' + i, qty: 2 }], note: 'n', updatedAt: T }])), removed });
const expense = (i, over = {}) => ({ id: 'xp-' + i, date: '2026-12-01', amountCents: 12345, category: 'meat', method: 'cash', supplier: 'Secret', note: 'x', source: 'manual', createdAt: T, updatedAt: T, ...over });
const order = (i, over = {}) => ({ id: 'ord-' + i, client: 'Secret', status: 0, createdAt: T + i, updatedAt: T + i, ...over });

/* Enregistre `after` par-dessus `before`, comme le patron le ferait ; rend la réponse, le document et la trace. */
async function save(feature, before, after, times = 1) {
  const s = await shop('pharmacy');
  s.put(feature, before);
  let res;
  for (let i = 0; i < times; i++) {
    if (i) s.put(feature, before);
    res = await s.call('/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ feature, merchant: SHOP, baseRev: 38, data: after }) });
  }
  return { status: res.status, doc: s.doc(feature), rows: s.db.prepare('SELECT * FROM client_errors').all() };
}
const cases = [];
const says = (name, feature, before, after, want) => cases.push((async () => {
  const r = await save(feature, before, after);
  ok(r.status === 200, name + ' : enregistré quand même (' + r.status + ')');
  ok(r.rows.length === (want ? 1 : 0) && (!want || r.rows[0].stack.includes(want)), name + ' : ' + (r.rows[0] ? r.rows[0].stack : 'aucune trace'));
})());

says('3 fiches techniques sur 20', 'recipes', recipes(range(20, (i) => i)), recipes([0, 1, 2]), 'lignes 17/20');
says('une fiche effacée pour de bon', 'recipes', recipes([1, 2, 3]), recipes([1, 2], { 'plat-3': T + 5 }), '');
says('une dépense disparue', 'expenses', { list: [expense(1), expense(2)] }, { list: [expense(1)] }, 'lignes 1/2');
says('une dépense supprimée', 'expenses', { list: [expense(1), expense(2)] }, { list: [expense(1), expense(2, { deleted: true, updatedAt: T + 5 })] }, '');
says('un champ rempli qui disparaît', 'expenses', { list: [expense(1, { receiptKey: 'k' })] }, { list: [expense(1)] }, 'champs 1');
says('un champ vidé par une vraie modification', 'expenses', { list: [expense(1)] }, { list: [expense(1, { note: '', updatedAt: T + 5 })] }, '');
says('ordonnances disparues', 'workspaces', { trade: 'pharmacy', records: { prescriptions: range(3, (i) => order(i)) } }, { trade: 'pharmacy', records: { prescriptions: [order(0)] } }, 'lignes 2/3');
says('une ordonnance supprimée', 'workspaces', { trade: 'pharmacy', records: { prescriptions: range(3, (i) => order(i)) } }, { trade: 'pharmacy', records: { prescriptions: [order(0), order(1), order(2, { deletedAt: T + 9, updatedAt: T + 9 })] } }, '');
says('tableau de pharmacie limité à 500', 'workspaces', { trade: 'pharmacy', records: { prescriptions: range(500, (i) => order(i)) } }, { trade: 'pharmacy', records: { prescriptions: range(500, (i) => order(i + 4)) } }, '');
const cost = (over) => ({ items: { a: { name: 'A', cost: 3, at: T } }, ingredients: [], recipes: {}, targets: {}, charges: [{ id: 'c1', label: 'Loyer', amount: 9 }, { id: 'c2', label: 'Net', amount: 3 }], removed: { items: {}, recipes: {} }, ...over });
says('une charge fixe retirée des coûts', 'costs', cost(), cost({ charges: [{ id: 'c1', label: 'Loyer', amount: 9 }] }), '');
says('un coût disparu', 'costs', cost({ items: { a: { name: 'A', cost: 3, at: T }, b: { name: 'B', cost: 4, at: T } } }), cost(), 'lignes 1/2');
says('un coût effacé', 'costs', cost({ items: { a: { name: 'A', cost: 3, at: T }, b: { name: 'B', cost: 4, at: T } } }), cost({ removed: { items: { b: T + 1 }, recipes: {} } }), '');
const supplier = (i) => ({ id: 'f' + i, name: 'Secret ' + i });
says('un fournisseur retiré (document sans marque)', 'suppliers', { list: range(12, supplier) }, { list: range(11, supplier) }, '');
says('presque tous les fournisseurs disparus d’un coup', 'suppliers', { list: range(30, supplier) }, { list: range(2, supplier) }, 'lignes 28/30');

cases.push((async () => { // Une seule ligne par document et par semaine, et rien de privé dedans.
  const r = await save('recipes', recipes(range(20, (i) => i)), recipes([0, 1, 2]), 3), row = r.rows[0];
  ok(r.rows.length === 1 && row.count === 3 && row.stack.split('\n').length === 3, 'trois fois : une ligne, comptée trois fois');
  ok(row.merchant === SHOP && /recipes/.test(row.message) && /rev 38>39/.test(row.stack), 'la trace dit le document, la boutique et les révisions');
  ok(!/Secret|plat-|12345/.test(JSON.stringify(row)), 'aucun contenu, nom ni identifiant dans la trace');
  ok(Object.keys(r.doc.items).length === 3, 'l’enregistrement passe tel quel');
})());
await Promise.all(cases);
done();
