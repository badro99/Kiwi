#!/usr/bin/env node
/* tools/print-role-journey-test.mjs · le rôle « cette caisse imprime les commandes » va à un appareil qui PEUT imprimer.
 *
 * Browse, décembre 2026 : l'iPad du comptoir imprime la cuisine. Verrouillé plus de 90 s, il perd son bail ;
 * l'ancienne caisse Android, dont le pont d'impression est mort, le prend et le renouvelle toutes les 15 s.
 * L'iPad revient, le serveur lui répond « une autre caisse imprime déjà » : les commandes des serveurs et des
 * clients n'ont plus aucune imprimante, sans un mot, jusqu'à ce que quelqu'un le remarque.
 *
 * Deux vraies caisses (assets/), les vraies routes /api/store et /api/print, en temps simulé. Seule la relève des
 * commandes est tenue par le banc : comme assets/orderpro-inbox.js, toutes les 6 s, chaque caisse éveillée propose
 * les commandes à sa file avec \`remote: true\`. */
import assert from 'node:assert/strict';
import { bootNativeTill, makeClock, makeServer, Printer } from './native-till-lib.mjs';

const realNow = Date.now;
const MIN = 60000;
async function browse({ bridge = true } = {}) {
  const clock = makeClock(), S = await makeServer(clock);
  const printers = { caisse: new Printer(clock, { ip: '192.168.11.199' }), cuisine: new Printer(clock, { ip: '192.168.11.100' }) };
  const orders = [];
  const till = (o) => {
    const t = bootNativeTill({ clock, printers, stations: { cuisson: 'cuisine' }, server: S.answer, ...o });
    t.ctx.setInterval(() => orders.forEach((x) => t.Q.enqueue([{ ...t.slip('cuisson', x.n), createdAt: x.at }], { remote: true, createdAt: x.at })), 6000);
    return t;
  };
  const tablet = bridge ? await S.pairBridge(printers) : null;
  return { clock, S, printers, till, tablet, order: (n) => orders.push({ n, at: clock.now() }), slips: (n) => printers.cuisine.paper.filter((p) => p.text.includes('Table ' + n)).length };
}
/* L'état trouvé chez Browse : les deux appareils ont été choisis un jour, et le pont Android ne répond plus. */
async function bothChosen(o = {}) {
  const b = await browse(o);
  const android = b.till({ native: false, id: 'web_android' });
  await b.clock.run(2000);
  android.Q.setHub(true);
  await b.clock.run(20000);
  assert.equal(b.S.hub().deviceId, 'web_android', 'le banc : la caisse Android tient d’abord le rôle');
  if (b.tablet) b.tablet.on = !!o.bridgeStays;
  android.sleep();
  await b.clock.run(3 * MIN);
  const ipad = b.till({ native: true, id: 'kid_ipad' });
  await b.clock.run(2000);
  ipad.Q.setHub(true);
  await b.clock.run(20000);
  assert.equal(b.S.hub().deviceId, 'kid_ipad', 'le banc : puis l’iPad');
  android.wake();
  await b.clock.run(MIN);
  assert.equal(b.S.hub().deviceId, 'kid_ipad', 'le banc : tant que l’iPad veille, il garde le rôle');
  return { ...b, android, ipad };
}
const cases = [];
const test = (name, fn) => cases.push({ name, fn });

test('l’iPad dort cinq minutes : la caisse au pont mort ne prend pas le rôle, et la commande sort dès son réveil', async () => {
  const b = await bothChosen();
  b.ipad.sleep();
  await b.clock.run(3 * MIN);
  b.order(7);
  await b.clock.run(2 * MIN);
  assert.equal(b.S.hub().deviceId, 'kid_ipad', 'le rôle reste à l’iPad');
  assert.ok(b.android.toasts.some((t) => /Commande serveur non imprimée/.test(t.title) && /veille/.test(t.desc)),
    'et la caisse restée allumée prévient l’équipe : ' + JSON.stringify(b.android.toasts.map((t) => [t.title, t.desc])));
  b.ipad.wake();
  await b.clock.run(15000);
  assert.equal(b.slips(7), 1, 'la commande sort en cuisine, une fois');
  b.order(8);
  await b.clock.run(10000);
  assert.equal(b.slips(8), 1, 'et les suivantes aussi');
});

test('le rôle est déjà parti chez la caisse au pont mort : l’iPad le reprend tout seul', async () => {
  const b = await bothChosen({ bridgeStays: true });
  b.ipad.sleep();
  await b.clock.run(4 * MIN);
  assert.equal(b.S.hub().deviceId, 'web_android', 'pont vivant : la caisse Android prend la relève');
  b.tablet.on = false;
  await b.clock.run(MIN);
  b.ipad.wake();
  await b.clock.run(20000);
  b.order(9);
  await b.clock.run(2 * MIN);
  assert.equal(b.S.hub().deviceId, 'kid_ipad', 'son pont est mort : l’iPad reprend le rôle');
  assert.equal(b.slips(9), 1, 'et la commande sort');
});

test('une appli iPad d’avant cette version, qui ne dit pas comment elle imprime, le reprend aussi', async () => {
  const b = await bothChosen({ bridgeStays: true });
  const ask = b.S.ask;
  b.ipad.ctx.KiwiPrinterLines = undefined;
  b.ipad.sleep();
  await b.clock.run(4 * MIN);
  b.tablet.on = false;
  await b.clock.run(MIN);
  b.ipad.wake();
  await b.clock.run(2 * MIN);
  assert.equal(b.S.hub().deviceId, 'kid_ipad');
  assert.ok(ask);
});

test('pont vivant : la caisse Android prend la relève, imprime, et rien ne sort deux fois au retour de l’iPad', async () => {
  const b = await bothChosen({ bridgeStays: true });
  b.ipad.sleep();
  await b.clock.run(4 * MIN);
  b.order(10);
  await b.clock.run(20000);
  assert.equal(b.slips(10), 1, 'la commande sort pendant que l’iPad dort');
  b.ipad.wake();
  await b.clock.run(3 * MIN);
  assert.equal(b.slips(10), 1, 'une seule fois');
  assert.equal(b.S.hub().deviceId, 'web_android', 'la caisse qui imprime garde le rôle');
});

test('un ordinateur avec son propre pont, jamais relié au serveur, prend le rôle libre et imprime', async () => {
  const b = await bothChosen();
  b.ipad.sleep();
  b.android.sleep();
  await b.clock.run(4 * MIN);
  const pc = b.till({ native: false, id: 'web_pc', localBridge: { up: true } });
  await b.clock.run(2000);
  pc.Q.setHub(true);
  await b.clock.run(20000);
  assert.equal(b.S.hub().deviceId, 'web_pc');
  b.order(11);
  await b.clock.run(20000);
  assert.equal(b.slips(11), 1);
});

test('activer à la main une caisse qui ne peut pas imprimer : refusé, avec la vraie raison', async () => {
  const b = await bothChosen();
  const other = b.till({ native: false, id: 'web_tablette2' });
  b.ipad.sleep();
  await b.clock.run(4 * MIN);
  other.toasts.length = 0;
  other.Q.setHub(true);
  await b.clock.run(8000);
  assert.equal(b.S.hub().deviceId, 'kid_ipad');
  assert.equal(other.Q.isHub(), false);
  assert.ok(other.toasts.some((t) => /ne peut pas imprimer/.test(t.title) && /pont/.test(t.desc)), JSON.stringify(other.toasts.map((t) => [t.title, t.desc])));
});

test('un commerce à une seule caisse, pont en panne : elle garde le rôle, comme avant', async () => {
  const b = await browse();
  const solo = b.till({ native: false, id: 'web_solo' });
  await b.clock.run(2000);
  solo.Q.setHub(true);
  await b.clock.run(20000);
  b.tablet.on = false;
  await b.clock.run(5 * MIN);
  assert.equal(b.S.hub().deviceId, 'web_solo');
  assert.equal(solo.Q.isHub(), true);
  b.order(12);
  await b.clock.run(30000);
  b.tablet.on = true;
  await b.clock.run(2 * MIN);
  assert.equal(b.slips(12), 1, 'le pont revenu, le bon en file sort une fois');
});

const only = process.argv[2] || '';
let failed = 0;
for (const c of cases) {
  if (only && !c.name.includes(only)) continue;
  try { await c.fn(); console.log('  ✓ ' + c.name); }
  catch (e) { failed++; console.log('  ✗ ' + c.name + '\n      ' + String(e && e.message || e).split('\n')[0]); if (process.env.DEBUG) console.log(e.stack); }
}
Date.now = realNow;
if (failed) { console.log(`✗ print-role-journey: ${failed} of ${cases.length} failed`); process.exit(1); }
console.log(`✓ print-role-journey: ${cases.length} parcours (le rôle d'imprimer va à un appareil qui peut imprimer)`);
process.exit(0);
