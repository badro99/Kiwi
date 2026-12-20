/* Un navigateur en retard, qui n'a rien saisi, ne réimpose plus son ancienne valeur. La fusion par
 * défaut de cloud-doc.js donnait toujours raison à « cet appareil » : sur une même ligne, la copie
 * d'avant-hier repartait par-dessus celle que le patron venait d'enregistrer ailleurs, et une saisie
 * sur une AUTRE ligne suffisait à la renvoyer (20 déc. 2026). Ce que l'appareil a vraiment modifié
 * gagne toujours, et aucune ligne ne disparaît. */
import { settle, shop, page, score } from './store-page-harness.mjs';

const { ok, done } = score('stale-copy-merge-test');
const row = (id, name = id) => ({ id, name });
const names = (doc) => ((doc && doc.list) || []).map((r) => r.id + '=' + r.name).sort().join();
const jobs = [], run = (fn) => jobs.push(fn());
const KEY = 'kiwi:suppliers:v1:v1';

async function open(s, store = new Map()) {
  const p = page(s, { files: [], locked: false, store });
  p.box = p.window.KiwiStore.define('suppliers', { cloud: true, blank: () => ({ v: 1, list: [] }) });
  p.box.get(); await settle(80);
  p.put = (r) => p.box.update((d) => { d.list = d.list.filter((x) => x.id !== r.id).concat([r]); });
  return p;
}
const two = { v: 1, list: [row('a', 'ancien'), row('b')] }, fixed = { v: 1, list: [row('a', 'corrigé'), row('b')] };

run(async () => { // Rouvert après une correction faite ailleurs.
  const s = await shop(), store = new Map(); s.put('suppliers', two, 5);
  await open(s, store); s.put('suppliers', fixed, 6);
  const p = await open(s, store); await settle(1000);
  ok(names(p.box.get()) === 'a=corrigé,b=b', 'la correction s’affiche : ' + names(p.box.get()));
  ok(!s.posts('suppliers').length && names(s.doc('suppliers')) === 'a=corrigé,b=b', 'rien n’est renvoyé : ' + names(s.doc('suppliers')));
});
run(async () => { // Resté ouvert : il modifie b, a été corrigée ailleurs entre-temps.
  const s = await shop(); s.put('suppliers', two, 5);
  const p = await open(s); s.put('suppliers', fixed, 6);
  p.put(row('b', 'modifié ici')); await settle(1600);
  ok(names(s.doc('suppliers')) === 'a=corrigé,b=modifié ici', 'chacun garde sa correction : ' + names(s.doc('suppliers')));
});
run(async () => { // La même ligne modifiée des deux côtés, puis une deuxième saisie.
  const s = await shop(); s.put('suppliers', two, 5);
  const p = await open(s); s.put('suppliers', fixed, 6);
  p.put(row('a', 'mien')); await settle(1600);
  ok(names(s.doc('suppliers')) === 'a=mien,b=b', 'ce que cet appareil vient de modifier gagne, comme avant : ' + names(s.doc('suppliers')));
  s.put('suppliers', { v: 1, list: [row('a', 'encore corrigé'), row('b')] }, s.rev('suppliers') + 1);
  p.put(row('b', 'b2')); await settle(1600);
  ok(names(s.doc('suppliers')) === 'a=encore corrigé,b=b2', 'une saisie déjà reçue n’est plus « la mienne » : ' + names(s.doc('suppliers')));
});
run(async () => { // Hors ligne : la saisie part, la ligne ajoutée ailleurs reste.
  const s = await shop(); s.put('suppliers', two, 5);
  const p = await open(s); p.offline(true); p.put(row('c')); await settle(900);
  s.put('suppliers', { v: 1, list: [...fixed.list, row('d')] }, 6);
  p.offline(false); p.fire('online'); await settle(1600);
  ok(names(s.doc('suppliers')) === 'a=corrigé,b=b,c=c,d=d', 'rien ne se perd : ' + names(s.doc('suppliers')));
});
run(async () => { // Hors ligne, puis la page rouverte avant l'envoi : la base attendait avec la saisie.
  const s = await shop(), store = new Map(); s.put('suppliers', two, 5);
  const p = await open(s, store); p.offline(true); p.put(row('b', 'hors ligne')); await settle(900);
  const based = () => [...store.keys()].some((k) => k.startsWith('kiwiDocBase:'));
  ok(based(), 'la base est rangée avec la saisie en attente');
  s.put('suppliers', fixed, 6);
  await open(s, store); await settle(1600);
  ok(names(s.doc('suppliers')) === 'a=corrigé,b=hors ligne', 'la correction faite ailleurs reste : ' + names(s.doc('suppliers')));
  ok(!based(), 'et la base part avec la marque');
});
run(async () => { // La même ligne, deux champs différents.
  const s = await shop(), r1 = (qty, note, x) => ({ id: 'r1', name: 'n', qty, note, ...x }); s.put('suppliers', { v: 1, list: [r1(10, '')] }, 5);
  const p = await open(s); s.put('suppliers', { v: 1, list: [r1(50, '', { lot: 'L1' })] }, 6);
  p.put(r1(10, 'urgent')); await settle(1600);
  const got = s.doc('suppliers').list[0];
  ok(got.qty === 50 && got.note === 'urgent' && got.lot === 'L1', 'chaque champ garde sa correction : ' + JSON.stringify(got));
});
run(async () => { // L'équipe porte des codes : sa base ne se range jamais.
  const s = await shop(), store = new Map(), p = page(s, { files: [], locked: false, store }); s.put('team', { members: [{ id: 'm', name: 'M' }] }, 2);
  let doc = { members: [] };
  const h = p.window.KiwiCloudDoc.attach({ feature: 'team', read: () => doc, write: (d) => { doc = d; } }); h.bind(); await settle(200);
  p.offline(true); doc = { members: [{ id: 'm', name: 'M2' }] }; h.push(0); await settle(300);
  ok([...store.keys()].some((k) => k.startsWith('kiwiDocDirty:v1:team')) && ![...store.keys()].some((k) => k.startsWith('kiwiDocBase:')), 'pas de deuxième copie de l’équipe sur l’appareil');
});
run(async () => { // Une ligne que seul cet appareil porte n'est jamais jetée.
  const s = await shop(), store = new Map([[KEY, JSON.stringify({ v: 1, list: [row('z')] })]]); s.put('suppliers', two, 5);
  await open(s, store); await settle(1000);
  ok(names(s.doc('suppliers')) === 'a=ancien,b=b,z=z', 'ligne locale gardée : ' + names(s.doc('suppliers')));
});
run(async () => { // Une ligne changée sans marque (navigateur qui refuse tout) reste une saisie.
  const s = await shop(); s.put('suppliers', two, 5);
  const p = await open(s); s.put('suppliers', fixed, 6);
  const d = JSON.parse(p.store.get(KEY)); d.list[1].name = 'sans marque'; p.store.set(KEY, JSON.stringify(d));
  p.show(); p.window.KiwiCloudDoc.pullAll(); await settle(900);
  ok(names(s.doc('suppliers')) === 'a=corrigé,b=sans marque', 'elle part aussi : ' + names(s.doc('suppliers')));
});
run(async () => { // Le stock : la quantité de départ n'a pas de date, l'ancienne gagnait.
  const doc = (q, extra = {}) => ({ schemaVersion: 2, items: [], subcategories: [{ id: 'lait', name: 'Lait', categoryId: 'x', unit: 'L', updatedAt: 1 }], sups: [], cats: [], categories: [], itemOv: {}, supOv: {}, catOv: {}, stockOv: { lait: q }, delItems: [], delSups: [], delCats: [], ...extra });
  const s = await shop(); s.put('stock', doc(10), 5);
  const store = new Map([['kiwiPairedVenue', JSON.stringify({ merchant: 'banc-atlas', venueId: 'v1', name: 'Banc Atlas' })]]);
  const open = () => page(s, { files: ['caisse-stock-sync.js'], till: true, dashboard: false, locked: false, store });
  open(); await settle(200); s.put('stock', doc(50), 6);
  open(); await settle(1000);
  ok(s.requests.length > 1 && s.doc('stock').stockOv.lait === 50, 'la caisse en retard ne remet pas 10 : ' + s.doc('stock').stockOv.lait);
  const kept = JSON.parse(store.get('kiwi:stockOverlay:banc-atlas')).stockOv.lait;
  ok(kept === 50, 'et elle affiche 50 : ' + kept);
});
await Promise.all(jobs);
done();
