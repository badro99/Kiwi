#!/usr/bin/env node
/* tools/print-lost-slip-journey-test.mjs · un bon qui n'est jamais sorti se voit, un tiroir en retard ne s'ouvre pas.
 *
 * La caisse déposait tout sous le genre « other » : l'alerte « Bon de cuisine non imprimé », qui ne
 * retient que le genre « kitchen », n'a donc jamais sonné (Browse, Pasta Corner, tout décembre 2026),
 * et l'ouverture du tiroir vivait dix minutes comme un ticket : l'imprimante rallumée, il s'ouvrait seul.
 * Le serveur, lui, conseillait de « redémarrer l'app Kiwi Print Bridge » à des commerces qui n'ont pas de
 * pont : l'iPad n'avait simplement pas joint son imprimante.
 *
 * Les vrais fichiers de la caisse contre la vraie route /api/print/jobs (schema.sql, node:sqlite), en temps simulé. */
import assert from 'node:assert/strict';
import { bootNativeTill, makeClock, makeServer, Printer } from './native-till-lib.mjs';

import { runHeartbeat } from '../functions/api/print/_heartbeat.js';

const realNow = Date.now;
async function shop({ native, caisse = {}, cuisine = {}, bridge = false }) {
  const clock = makeClock(), S = await makeServer(clock);
  const make = (ip, o) => new Printer(clock, { ip, ...o });
  const printers = { caisse: make('192.168.11.199', caisse), cuisine: make('192.168.11.100', cuisine) };
  const t = bootNativeTill({ clock, printers, stations: { cuisson: 'cuisine' }, native, server: S.answer });
  const tablet = bridge ? await S.pairBridge(printers) : null;
  return { ...t, ...printers, ...S, tablet };
}
const cases = [];
const test = (name, fn) => cases.push({ name, fn });

test('caisse au relais, imprimante de cuisine éteinte : le bon jamais sorti est annoncé et se réimprime', async () => {
  const t = await shop({ native: false, bridge: true, cuisine: { dead: true } });
  await t.clock.run(2000);
  t.order('cuisson', 1);
  await t.clock.run(5000);
  assert.equal(t.db.prepare("SELECT kind FROM print_jobs WHERE json_extract(target, '$.ip') = '192.168.11.100'").get().kind, 'kitchen', 'le serveur sait que c’est un bon de cuisine');
  await t.clock.run(16 * 60000);
  const said = t.events.filter((e) => e.type === 'kiwi:kitchen-print-unprinted' && e.detail.count > 0);
  assert.ok(said.length > 0, 'l’alerte de la caisse reçoit le bon jamais sorti');
  assert.match(said.at(-1).detail.labels, /Table 1/, 'avec sa table');
  assert.ok(t.toasts.some((x) => /Bon de cuisine non imprimé/.test(x.title)), 'et la caisse sonne : ' + JSON.stringify(t.toasts.map((x) => x.title)));
  t.cuisine.dead = false;
  const asked = t.Q.reprintUnprinted(said.at(-1).detail.ids);
  await t.clock.run(20000);   // au repos la tablette passe toutes les 5 s, et l'imprimante se réveille
  const r = await asked;
  assert.equal(t.cuisine.paper.length, 1, '« Réimprimer » le sort en cuisine, une fois : ' + JSON.stringify(r));
});

test('imprimante rallumée après deux minutes : le reçu sort, le tiroir ne s’ouvre pas tout seul', async () => {
  const t = await shop({ native: false, bridge: true, caisse: { dead: true } });
  await t.clock.run(2000);
  const E = t.ctx.KiwiEscPos;
  t.P.printBytes(E.builder().init().drawer().bytes(), 'caisse');
  t.P.printReceipt({ shop: 'Test', lines: [{ qty: 1, name: 'Café', total: 12 }], total: 12 });
  await t.clock.run(2 * 60000);
  t.caisse.dead = false;
  await t.clock.run(60000);
  const kicks = t.caisse.paper.filter((p) => p.text.includes('\x1bp')), slips = t.caisse.paper.filter((p) => p.text.includes('Caf'));
  assert.equal(slips.length, 1, 'le reçu en attente sort');
  assert.equal(kicks.length, 0, 'l’ouverture du tiroir, elle, est trop vieille');
  await t.clock.run(12 * 60000);
  const asked = t.ctx.fetch('/api/print/jobs?merchant=shop');
  await t.clock.run(1000);
  const list = (await (await asked).json()).jobs;
  assert.deepEqual(list.map((j) => j.kind), [], 'et personne ne propose de « réimprimer » un tiroir');
});

test('un tiroir demandé pendant que tout va bien s’ouvre tout de suite', async () => {
  const t = await shop({ native: false, bridge: true });
  await t.clock.run(2000);
  t.P.printBytes(t.ctx.KiwiEscPos.builder().init().drawer().bytes(), 'caisse');
  await t.clock.run(6000);
  assert.equal(t.caisse.paper.length, 1);
  assert.equal(t.caisse.paper[0].kind, 'drawer');
});

test('iPad sans pont, imprimante de cuisine éteinte : l’alerte de l’équipe nomme l’imprimante, pas un pont', async () => {
  const t = await shop({ native: true, cuisine: { dead: true } });
  await t.clock.run(2000);
  t.order('cuisson', 2);
  await t.clock.run(20000);
  await t.settled();
  const tasks = t.tasks();
  assert.equal(tasks.length, 1);
  assert.match(tasks[0].title, /^Imprimante injoignable/);
  assert.match(tasks[0].detail, /Cuisine/, 'le poste est nommé');
  assert.match(tasks[0].detail, /192\.168\.11\.100/);
  assert.doesNotMatch(tasks[0].title + tasks[0].detail, /Print Bridge|pont/i, 'personne n’est envoyé redémarrer un pont qui n’existe pas : ' + tasks[0].detail);
});

test('caisse au relais dont la tablette est éteinte : l’alerte parle toujours du pont', async () => {
  const t = await shop({ native: false, bridge: true });
  await t.clock.run(2000);
  t.tablet.on = false;
  await t.clock.run(60000);
  t.order('cuisson', 3);
  await t.clock.run(5000);
  await t.settled();
  const tasks = t.tasks();
  assert.equal(tasks.length, 1);
  assert.match(tasks[0].title, /^Pont d’impression hors ligne/);
  assert.match(tasks[0].detail, /192\.168\.11\.100/, 'avec l’imprimante visée');
  assert.equal(t.caisse.paper.length + t.cuisine.paper.length, 0);
  assert.doesNotMatch(t.said(), /(imprimé|sorti) à la caisse/, 'et rien n’est annoncé « imprimé » : ' + t.said());
});

test('pont vivant, imprimante éteinte : l’équipe lit « imprimante », pas « aucun pont ne les prend »', async () => {
  const t = await shop({ native: false, bridge: true, cuisine: { dead: true } });
  await t.clock.run(2000);
  t.order('cuisson', 4);
  await t.clock.run(90000);
  const r = await runHeartbeat(t.env, t.clock.now());
  assert.deepEqual(r.raised.map((x) => x.kind), ['printer']);
  const [task] = t.tasks();
  assert.match(task.title, /^Imprimante injoignable/);
  assert.match(task.detail, /192\.168\.11\.100/);
  assert.doesNotMatch(task.detail, /aucun pont/i);
});

test('tablette du pont sur un autre Wi-Fi que l’imprimante : la caisse et l’équipe lisent la vraie cause', async () => {
  const t = await shop({ native: false, bridge: true, cuisine: { dead: true, javaError: 'failed to connect to /192.168.11.100 (port 9100) from /192.168.100.200 (port 40076) after 5000ms' } });
  await t.clock.run(2000);
  t.order('cuisson', 5);
  await t.clock.run(90000);
  await runHeartbeat(t.env, t.clock.now());
  assert.match(t.tasks()[0].detail, /autre réseau/, t.tasks()[0].detail);
  assert.match(t.relayBanner(), /autre Wi-Fi/, 'bannière de la caisse : ' + t.relayBanner());
});

const only = process.argv[2] || '';
let failed = 0;
for (const c of cases) {
  if (only && !c.name.includes(only)) continue;
  try { await c.fn(); console.log('  ✓ ' + c.name); }
  catch (e) { failed++; console.log('  ✗ ' + c.name + '\n      ' + String(e && e.message || e).split('\n')[0]); if (process.env.DEBUG) console.log(e.stack); }
}
Date.now = realNow;
if (failed) { console.log(`✗ print-lost-slip-journey: ${failed} of ${cases.length} failed`); process.exit(1); }
console.log(`✓ print-lost-slip-journey: ${cases.length} parcours (bon perdu annoncé, tiroir jamais en retard, alerte qui nomme la vraie cause)`);
process.exit(0);
