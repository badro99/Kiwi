#!/usr/bin/env node
/* tools/print-ipad-printers-test.mjs · l'iPad ne laisse plus dormir ses imprimantes.
 *
 * Browse, 28 nov. au 21 déc. 2026 : 23 premiers essais ratés sur 2 089, presque tous après
 * plus de deux minutes de silence. L'appli iPad écrit en direct aux imprimantes, et le code
 * en concluait « rien à réveiller ». Une imprimante endormie qui ne répondait pas en 4 s
 * envoyait le bon de CUISINE à l'imprimante du COMPTOIR, compté comme imprimé, et le serveur
 * sonnait « Pont d'impression hors ligne » dans un commerce qui n'a pas de pont.
 *
 * Les vrais fichiers, en temps simulé (tools/native-till-lib.mjs). */
import assert from 'node:assert/strict';
import { bootNativeTill, makeClock, Printer } from './native-till-lib.mjs';

const only = process.argv[2] || '';
const cases = [];
const test = (name, fn) => cases.push({ name, fn });
const CAISSE = '192.168.11.199', CUISINE = '192.168.11.100', BAR = '192.168.11.87', OLD = '192.168.11.50';
function shop(opts = {}) {
  const clock = makeClock();
  const make = (ip, o) => new Printer(clock, { ip, ...o });
  const printers = { caisse: make(CAISSE, opts.caisse), cuisine: make(CUISINE, opts.cuisine), bar: make(BAR, opts.bar) };
  const old = make(OLD, {});
  const t = bootNativeTill({ clock, printers, stations: { cuisson: 'cuisine', bar: 'bar' }, unbound: { ancienne: old }, server: opts.server });
  return { ...t, ...printers, old };
}
const s = (ms) => (ms / 1000).toFixed(1) + ' s';
const AT_THE_TILL = /(ticket imprimé|bon sorti) à la caisse/i;   // les deux façons de le dire

test('la commande commence : toutes ses imprimantes sont réveillées, sans passer par le serveur', async () => {
  const t = shop({ cuisine: { wakes: 6000 }, bar: { wakes: 6000 } });
  await t.clock.run(1000);
  t.begin();
  await t.clock.run(15000);
  assert.ok(t.cuisine.awake() && t.bar.awake() && t.caisse.awake(), 'cuisine, bar et caisse sont réveillées pendant que le serveur tape la commande');
  assert.equal(t.old.knocks.length, 0, 'une imprimante que plus aucun poste n’utilise n’est pas dérangée');
  assert.equal(t.relayTickets().length, 0);
  t.order('cuisson', 1);
  await t.clock.run(2000);
  assert.equal(t.cuisine.paper.length, 1, 'le bon sort en cuisine');
  assert.ok(t.cuisine.paper[0].out - t.cuisine.paper[0].at < 100, 'et tout de suite');
});

test('sans prévenir (commande du téléphone) : une imprimante lente à se réveiller reçoit SON bon, pas le comptoir', async () => {
  const t = shop({ cuisine: { wakes: 6000 } });
  await t.clock.run(1000);
  const at = t.clock.now();
  t.order('cuisson', 2);
  await t.clock.run(20000);
  assert.equal(t.cuisine.paper.length, 1, `le bon sort en cuisine (cuisine ${t.cuisine.paper.length}, comptoir ${t.caisse.paper.length})`);
  assert.equal(t.caisse.paper.length, 0, 'rien ne sort au comptoir');
  assert.ok(t.cuisine.paper[0].out - at < 11000, 'en moins de 11 s : ' + s(t.cuisine.paper[0].out - at));
  assert.equal(t.relayTickets().length, 0, 'aucune fausse alerte « pont hors ligne » au serveur');
});

test('caisse ouverte et calme une demi-heure : aucune imprimante ne s’endort', async () => {
  const t = shop({ cuisine: { wakes: 6000 }, bar: { wakes: 3000 } });
  await t.clock.run(30 * 60000);
  assert.ok(t.cuisine.awake() && t.bar.awake() && t.caisse.awake(), 'les trois répondent encore');
  assert.equal(t.old.knocks.length, 0, 'l’imprimante oubliée dans les réglages est laissée tranquille');
  assert.ok(t.cuisine.knocks.length <= 62, 'sans harceler : ' + t.cuisine.knocks.length + ' contacts en 30 min');
  const at = t.clock.now();
  t.order('cuisson', 3);
  await t.clock.run(3000);
  assert.ok(t.cuisine.paper.length === 1 && t.cuisine.paper[0].out - at < 200, 'le bon d’après sort en moins de 0,2 s');
  assert.equal(t.calls.filter((c) => /api\/print/.test(c.url) && c.method === 'POST').length, 0, 'et rien de tout cela ne passe par le serveur');
});

test('imprimante éteinte : le premier bon part au comptoir, les suivants n’attendent pas derrière elle', async () => {
  const t = shop({ cuisine: { dead: true } });
  await t.clock.run(1000);
  let at = t.clock.now();
  t.order('cuisson', 4);
  await t.clock.run(20000);
  assert.equal(t.caisse.paper.length, 1, 'le bon sort au comptoir');
  assert.ok(t.caisse.paper[0].out - at < 13000, 'en moins de 13 s : ' + s(t.caisse.paper[0].out - at));
  at = t.clock.now();
  t.order('cuisson', 5);
  await t.clock.run(20000);
  assert.equal(t.caisse.paper.length, 2);
  assert.ok(t.caisse.paper[1].out - at < 6000, 'le suivant va plus vite, elle est connue muette : ' + s(t.caisse.paper[1].out - at));
});

test('imprimante éteinte : elle est nommée à l’écran, et le message part dès qu’elle répond', async () => {
  const t = shop({ cuisine: { dead: true } });
  await t.clock.run(3 * 60000);
  assert.match(t.alert(), /Cuisine/, 'l’alerte nomme l’imprimante de cuisine avant toute commande');
  assert.match(t.alert(), new RegExp(CUISINE.replace(/\./g, '\\.')), 'avec son adresse');
  assert.doesNotMatch(t.alert(), /Bar|199/, 'et elle seule');
  t.cuisine.dead = false;
  await t.clock.run(60000);
  assert.equal(t.alert(), '', 'le message s’en va seul en moins d’une minute');
});

test('l’état envoyé au serveur compte les bons sortis, ceux sauvés au second essai et les imprimantes muettes', async () => {
  const t = shop({ cuisine: { wakes: 6000 } });
  await t.clock.run(1000);
  t.order('cuisson', 1);
  await t.clock.run(20000);
  assert.equal(JSON.stringify(t.P.ping.lines()), JSON.stringify({ sent: 1, rescued: 1, silent: 0, down: [] }), 'le bon a attendu le réveil de l’imprimante');
  t.bar.dead = true;
  t.order('bar', 2);
  await t.clock.run(20000);
  assert.equal(JSON.stringify(t.P.ping.lines()), JSON.stringify({ sent: 2, rescued: 1, silent: 1, down: [BAR + ':9100'] }), 'l’imprimante muette est nommée');
});

test('un contact ne gêne jamais un bon : pas deux connexions à la fois sur la même imprimante', async () => {
  const t = shop({ cuisine: { wakes: 3000 } });
  await t.clock.run(1000);
  t.begin();
  await t.clock.run(500);
  t.order('cuisson', 6);
  await t.clock.run(12000);
  assert.equal(t.cuisine.paper.length, 1, 'le bon sort en cuisine');
  assert.equal(t.cuisine.refused, 0, 'sans qu’une connexion en refuse une autre');
  assert.equal(t.caisse.paper.length, 0);
});

test('imprimante occupée par un autre appareil : le bon insiste un instant au lieu de changer d’imprimante', async () => {
  const t = shop({});
  await t.clock.run(1000);
  t.cuisine.lastTraffic = t.clock.now(); t.cuisine.busyUntil = t.clock.now() + 900;
  t.order('cuisson', 7);
  await t.clock.run(8000);
  assert.equal(t.cuisine.paper.length, 1, `le bon sort en cuisine (comptoir ${t.caisse.paper.length})`);
  assert.equal(t.caisse.paper.length, 0);
});

test('refus immédiat, imprimante occupée 3,5 s par un autre appareil : le bon attend son tour, sans alerte', async () => {
  const t = shop({ cuisine: { refusesAtOnce: true } });
  await t.clock.run(5000);
  t.cuisine.lastTraffic = t.clock.now(); t.cuisine.busyUntil = t.clock.now() + 3500;
  t.order('cuisson', 1);
  await t.clock.run(9000);
  assert.equal(t.cuisine.paper.length, 1, 'le bon sort en cuisine');
  assert.equal(t.caisse.paper.length, 0, 'rien au comptoir');
  assert.equal(t.alert(), '', 'et aucune alerte');
});

test('cuisine et comptoir éteints : la caisse ne dit « ticket imprimé à la caisse » que le jour où il sort', async () => {
  const t = shop({ cuisine: { dead: true }, caisse: { dead: true } });
  await t.clock.run(1000);
  t.order('cuisson', 1);
  await t.clock.run(60000);
  assert.equal(t.caisse.paper.length, 0);
  assert.doesNotMatch(t.said(), AT_THE_TILL, 'rien n’est sorti : ' + t.said());
  t.caisse.dead = false;
  await t.clock.run(120000);
  assert.equal(t.caisse.paper.length, 1, 'le comptoir se rallume : le bon sort, une seule fois');
  assert.match(t.said(), AT_THE_TILL, 'et là, la caisse le dit : ' + t.said());
  assert.match(t.said(), /CUISSON/, 'avec le nom du poste');
});

test('cuisine éteinte, et la connexion coupe en plein bon au comptoir : pas de second papier, il a pu sortir', async () => {
  const t = shop({ cuisine: { dead: true }, caisse: { cutOnce: true } });
  await t.clock.run(1000);
  t.order('cuisson', 2);
  await t.clock.run(60000);
  assert.equal(t.caisse.paper.length, 0, 'aucun second papier');
  assert.equal(t.Q.status().uncertain, 1, 'la caisse demande de vérifier');
  assert.doesNotMatch(t.said(), AT_THE_TILL, 'et ne promet rien : ' + t.said());
});

test('imprimante gardée par un autre appareil : le bon sort au comptoir, et la caisse dit « occupée »', async () => {
  const t = shop({ cuisine: { refusesAtOnce: true, sleepsAfter: Infinity } });
  await t.clock.run(30000);
  t.cuisine.lastTraffic = t.clock.now(); t.cuisine.busyUntil = Infinity;
  t.order('cuisson', 1);
  await t.clock.run(12000);
  assert.equal(t.caisse.paper.length, 1, 'le bon sort au comptoir');
  assert.match(t.alert(), /Cuisine/, 'l’imprimante est nommée');
  assert.match(t.alert(), /occupée par un autre appareil/, t.alert());
  t.cuisine.busyUntil = 0;
  await t.clock.run(40000);
  assert.equal(t.alert(), '', 'libérée : l’alerte part seule');
});

test('l’imprimante des reçus occupée par un autre appareil n’est jamais remplacée par une autre', async () => {
  const t = shop({ caisse: { refusesAtOnce: true, sleepsAfter: Infinity } });
  await t.clock.run(30000);
  t.old.lastTraffic = t.clock.now();
  t.caisse.lastTraffic = t.clock.now(); t.caisse.busyUntil = t.clock.now() + 60000;
  for (let i = 0; i < 3; i++) { t.P.printReceipt({ shop: 'Test', lines: [{ qty: 1, name: 'Café', total: 12 }], total: 12 }); t.old.lastTraffic = t.clock.now(); await t.clock.run(12000); }
  assert.equal(JSON.parse(t.store.get('kiwiPrinterCfg')).ip, CAISSE, 'elle répond « occupée » : elle est bien à cette adresse');
  assert.equal(t.old.paper.length, 0, 'rien ne sort ailleurs');
});

test('un simple contact refusé ne fait pas passer l’imprimante pour éteinte', async () => {
  const t = shop({ cuisine: { refusesAtOnce: true, sleepsAfter: Infinity } });
  await t.clock.run(5000);
  t.order('cuisson', 1);
  await t.clock.run(5000);
  t.cuisine.busyUntil = t.clock.now() + 100000;
  await t.clock.run(95000);
  assert.equal(t.alert(), '');
});

test('connexion coupée en plein bon : jamais renvoyé tout seul, il a pu sortir', async () => {
  const t = shop({ cuisine: { cutOnce: true } });
  await t.clock.run(1000);
  t.order('cuisson', 8);
  await t.clock.run(60000);
  assert.equal(t.cuisine.paper.length + t.caisse.paper.length + t.bar.paper.length, 0, 'aucun second papier');
  assert.equal(t.relayTickets().length, 0);
});

test('un bon « incertain » attend une réponse : la file ne tourne pas à vide derrière lui', async () => {
  const t = shop({ cuisine: { cutOnce: true } });
  await t.clock.run(1000);
  t.order('cuisson', 9);
  await t.clock.run(5000);
  const before = t.clock.steps;
  await t.clock.run(60000);
  assert.ok(t.clock.steps - before < 200, (t.clock.steps - before) + ' réveils en une minute');
  t.order('cuisson', 10);
  await t.clock.run(3000);
  assert.equal(t.cuisine.paper.length, 1, 'et le bon suivant sort quand même');
});

test('encaisser : le tiroir et le reçu partent ensemble vers la même imprimante, l’un après l’autre', async () => {
  const t = shop({});
  await t.clock.run(1000);
  t.caisse.lastTraffic = t.clock.now();
  const at = t.clock.now();
  t.P.printBytes(t.ctx.KiwiEscPos.builder().init().drawer().bytes(), 'caisse');
  t.P.printReceipt({ shop: 'Test', lines: [{ qty: 1, name: 'Café', total: 12 }], total: 12 });
  await t.clock.run(15000);
  assert.equal(t.caisse.refused, 0, 'jamais deux connexions à la fois sur la même imprimante');
  assert.equal(t.caisse.paper.length, 2, 'le tiroir et le reçu sont passés');
  assert.ok(t.caisse.paper[1].out - at < 1000, 'en moins d’une seconde : ' + s(t.caisse.paper[1].out - at));
  assert.equal(t.relayTickets().length, 0, 'sans fausse alerte au serveur');
});

test('toutes éteintes, puis le bar seul se rallume : l’imprimante des reçus reste celle des reçus', async () => {
  const t = shop({ caisse: { dead: true }, cuisine: { dead: true }, bar: { sleepsAfter: 9e9 } });
  t.bar.lastTraffic = t.clock.now();
  await t.clock.run(1000);
  t.order('cuisson', 20);
  await t.clock.run(3 * 60000);
  assert.equal(JSON.parse(t.store.get('kiwiPrinterCfg')).ip, CAISSE, 'la recherche automatique ne prend pas l’imprimante d’un poste');
});

test('l’imprimante des reçus a changé d’adresse : la recherche automatique la retrouve encore', async () => {
  const t = shop({ caisse: { dead: true }, bar: { sleepsAfter: 9e9 }, moved: { sleepsAfter: 9e9 } });
  t.bar.lastTraffic = t.clock.now(); t.old.lastTraffic = t.clock.now(); t.old.sleepsAfter = 9e9;
  await t.clock.run(1000);
  for (let n = 0; n < 4; n++) { t.P.printReceipt({ shop: 'Test', lines: [], total: 1 }); await t.clock.run(20000); }
  t.ctx.dispatchEvent(new t.ctx.CustomEvent('kiwi:kitchen-print-status', {}));
  await t.clock.run(20000);
  assert.equal(JSON.parse(t.store.get('kiwiPrinterCfg')).ip, OLD, 'la seule imprimante qui n’est celle d’aucun poste');
});

test('appli en arrière-plan : silence ; au retour, les imprimantes sont contactées tout de suite', async () => {
  const t = shop({ cuisine: { wakes: 5000 } });
  await t.clock.run(5 * 60000);
  t.hide(true);
  const before = t.cuisine.knocks.length;
  await t.clock.run(20 * 60000);
  assert.ok(t.cuisine.knocks.length - before <= 1, 'rien ne part pendant que l’appli est cachée');
  t.hide(false);
  await t.clock.run(8000);
  assert.ok(t.cuisine.awake(), 'huit secondes après le retour, la cuisine est réveillée');
});

let failed = 0;
for (const c of cases) {
  if (only && !c.name.includes(only)) continue;
  try { await c.fn(); console.log('  ✓ ' + c.name); }
  catch (e) { failed++; console.log('  ✗ ' + c.name + '\n      ' + String(e && e.message || e).split('\n')[0]); if (process.env.DEBUG) console.log(e.stack); }
}
if (failed) { console.log(`✗ print-ipad-printers: ${failed} of ${cases.length} failed`); process.exit(1); }
console.log(`✓ print-ipad-printers: ${cases.length} situations (réveil, patience, imprimante éteinte nommée, un seul papier)`);
process.exit(0);
