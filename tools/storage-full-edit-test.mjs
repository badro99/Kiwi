/* Stockage du navigateur plein : venue-store.js avalait l'échec, relisait l'ancienne copie et
 * l'envoyait au serveur comme si c'était la saisie, sous « Enregistré » (20 déc. 2026). La saisie
 * reste maintenant dans la page, c'est elle qui part, et la page dit que l'appareil ne l'a pas. */
import fs from 'node:fs';
import vm from 'node:vm';
import { SHOP, settle, shop, page, score } from './store-page-harness.mjs';

const { ok, done } = score('storage-full-edit-test');
const KEY = 'kiwi:suppliers:v1:v1', TEXT = /stockage/i;
const row = (id, name = id) => ({ id, name });
const names = (doc) => ((doc && doc.list) || []).map((r) => r.id + '=' + r.name).sort().join();

/* Un onglet du tableau de bord ouvert, fiche fournisseurs lue ; `disk.full` refuse la copie du document, `disk.all` tout ce qui grossit. */
async function open(server, store = new Map(), disk = { full: false }, offline = false) {
  const p = page(server, { files: [], locked: false, store,
    full: (k, v, m) => (disk.full && k === KEY && v.length > (m.get(k) || '').length) || (disk.mark && k.startsWith('kiwiDocDirty:')) || (disk.all && v.length > (m.get(k) || '').length) });
  p.offline(offline);
  p.disk = disk;
  p.box = p.window.KiwiStore.define('suppliers', { cloud: true, blank: () => ({ v: 1, list: [] }) });
  p.box.get(); await settle(80);
  p.add = (r) => p.box.update((d) => { d.list = d.list.filter((x) => x.id !== r.id).concat([r]); });
  p.warning = () => p.nodes.find((n) => TEXT.test(n.textContent || ''));
  p.leave = () => !!p.fire('beforeunload').prevented;
  return p;
}
const start = async (disk) => {
  const s = await shop(), store = new Map();
  s.put('suppliers', { v: 1, list: [row('a')] }, 5);
  return { s, store, p: await open(s, store, disk) };
};
const jobs = [], run = (fn) => jobs.push(fn());

run(async () => { // En ligne : la saisie part, jamais l'ancienne copie.
  const { s, store, p } = await start();
  p.disk.full = true; p.add(row('b'));
  ok(names(p.box.get()) === 'a=a,b=b', 'la saisie reste à l’écran');
  ok(p.warning() && p.warning().getAttribute('role') === 'alert', 'la page dit que l’appareil ne l’a pas');
  ok(p.attrs.has('data-kiwi-unkept') && p.leave(), 'pas de « Enregistré », et quitter la page prévient');
  await settle(1100);
  ok(names(s.doc('suppliers')) === 'a=a,b=b', 'le serveur reçoit la saisie : ' + names(s.doc('suppliers')));
  ok(s.posts('suppliers').every((r) => names(r.body.data) === 'a=a,b=b'), 'jamais l’ancienne copie');
  ok(!p.warning() && !p.leave(), 'reçue par Kiwi, l’alerte s’efface');
  const sent = s.posts('suppliers').length, again = await open(s, store, { full: true });
  await settle(900);
  ok(names(again.box.get()) === 'a=a,b=b', 'rouverte, la page montre la saisie : ' + names(again.box.get()));
  ok(s.posts('suppliers').length === sent && names(s.doc('suppliers')) === 'a=a,b=b', 'et n’envoie rien');
});

run(async () => { // Hors ligne, puis la place revient : la saisie est rangée, et part plus tard.
  const { s, store, p } = await start();
  p.offline(true); p.disk.full = true; p.add(row('b')); p.add(row('c')); await settle(900);
  ok(p.warning() && names(p.box.get()) === 'a=a,b=b,c=c', 'hors ligne, deux saisies gardées et annoncées');
  p.disk.full = false; p.fire('kiwi:storage-relieved'); await settle();
  ok(names(JSON.parse(store.get(KEY))) === 'a=a,b=b,c=c' && !p.warning(), 'la place revient : rangées, alerte effacée');
  const later = await open(s, store); await settle(900);
  ok(names(later.box.get()) === 'a=a,b=b,c=c' && names(s.doc('suppliers')) === 'a=a,b=b,c=c', 'rouverte en ligne, elles partent');
});

run(async () => { // La place revient pour la copie, pas pour sa marque : rangée sans elle, elle passerait pour envoyée.
  const { s, store, p } = await start();
  p.offline(true); p.disk.full = p.disk.mark = true; p.add(row('b')); await settle(900);
  p.disk.full = false; p.fire('kiwi:storage-relieved'); await settle();
  ok(p.warning() && p.leave() && names(JSON.parse(store.get(KEY))) === 'a=a', 'elle reste annoncée, le disque ne change pas');
  p.disk.mark = false; p.fire('kiwi:storage-relieved'); await settle();
  await open(s, store); await settle(900);
  ok(!p.warning() && names(s.doc('suppliers')) === 'a=a,b=b', 'puis elle est rangée avec sa marque, et part : ' + names(s.doc('suppliers')));
});

run(async () => { // Page fermée avant l'envoi : ce qui reste sur le disque est l'ancienne copie, elle ne part pas.
  const { s, store, p } = await start();
  p.offline(true); p.disk.full = true; p.add(row('b')); await settle(50);
  s.put('suppliers', { v: 1, list: [row('a', 'corrigé')] }, 6);
  await open(s, store, { full: true }); await settle(900);
  ok(s.posts('suppliers').length === 0 && names(s.doc('suppliers')) === 'a=corrigé', 'l’ancienne copie n’est jamais envoyée');
});

run(async () => { // Une copie du serveur qui ne tient pas : montrée, et pas crue « à jour » au prochain chargement.
  const { s, store, p } = await start();
  p.disk.full = true;
  s.put('suppliers', { v: 1, list: [row('a'), row('b')] }, 6);
  await p.box.cloud().pull(false); await settle();
  ok(!p.warning() && !p.leave(), 'rien à dire au patron : il n’a rien saisi');
  const again = await open(s, store, { full: true }); await settle(900);
  ok(names(again.box.get()) === 'a=a,b=b' && s.posts('suppliers').length === 0, 'rouverte : la copie du serveur, rien n’est renvoyé (' + names(again.box.get()) + ')');
});

run(async () => { // Plus un octet, même pour la marque « modifié » : la coupure finie, la saisie part quand même.
  const { s, p } = await start();
  p.offline(true); p.disk.all = true; p.add(row('b')); await settle(900);
  p.offline(false); p.fire('online'); await settle(300);
  ok(names(s.doc('suppliers')) === 'a=a,b=b' && !p.warning(), 'disque plein et coupure : la saisie part au retour du réseau');
});

run(async () => { // Un document sans copie serveur (magasin de démonstration) : annoncé aussi.
  const { p } = await start();
  const local = p.window.KiwiStore.define('notes-locales', { blank: () => ({ list: [] }) });
  local.get(); p.disk.all = true; local.set({ list: [row('x')] });
  ok(names(local.get()) === 'x=x' && p.warning() && !/Kiwi/.test(p.warning().textContent), 'sans serveur : la saisie reste, et l’alerte ne promet pas d’envoi');
});

{ // Le vrai toast du tableau de bord.
  const source = fs.readFileSync(new URL('../assets/interactive.js', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('  function toast(title'), source.indexOf('  /* Visible state on the button itself.'));
  const shown = (refused, type) => {
    let frames = 0;
    const box = { window: {}, performance: { now: () => 0 }, requestAnimationFrame: () => { frames++; }, document: { documentElement: { hasAttribute: () => refused } } };
    vm.runInNewContext(body + ';toast("Enregistré", { type: ' + JSON.stringify(type) + ' });', box);
    return frames;
  };
  ok(shown(false, 'success') === 1 && shown(true, 'danger') === 1, 'les toasts passent en temps normal, et une erreur toujours');
  ok(shown(true, 'success') === 0, 'le toast « Enregistré » se tait quand l’écriture vient d’être refusée');
}
await Promise.all(jobs);
done();
