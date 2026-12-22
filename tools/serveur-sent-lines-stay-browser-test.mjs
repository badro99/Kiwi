#!/usr/bin/env node
/* Une commande partie en cuisine reste sur l'écran du serveur, même quand la
 * relecture de la file tarde.
 *
 *   node tools/serveur-sent-lines-stay-browser-test.mjs
 *
 * 22 déc. 2026, vu par le contrôle complet sur une machine lente. L'addition
 * d'une table se rebâtit depuis la file des commandes ; les lignes de ce
 * téléphone n'y restaient que « pas encore envoyées ». Entre l'accord du
 * serveur à « Lancer » et la relecture suivante, une lecture des tables seule
 * (ou une relecture partie avant l'envoi) vidait donc la table : « Aucun
 * article, appuyez sur Prendre la commande », plus de bouton « Encaisser », et
 * l'envie de tout ressaisir, donc deux fois les plats en cuisine.
 * Ici, vraies routes et vrais gestes (tools/serveur-live-harness.mjs) ; `quiet`
 * retient la relecture de la file. Restaurant inventé, aucun code saisi. */
import assert from 'node:assert/strict';
import { harness, chromium } from './serveur-live-harness.mjs';
import { suite } from './browser-trace.mjs';

if (!chromium()) { console.log('○ skip: Chromium/puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const h = await harness();
const S = suite('serveur-sent-lines-stay', { browser: h.browser });
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

const QUEUE = 'GET /api/order/queue', EVENTS = 'GET /api/service/events';
const bill = (page, table) => page.evaluate((t) => ({ total: Math.round(getTableTotal(t) * 100),
  lines: (tableOrders[t] || []).map((l) => `${l.name} ${l.qty}/${l.sentQty || 0}`),
  canon: [...serviceCanonicalOrders.values()].filter((o) => String(o.table) === t).length }), table);
const units = (table) => h.db.tickets(table).reduce((n, o) => n + JSON.parse(o.lines).reduce((s, l) => s + l.qty, 0), 0);

async function seat(page, table) {
  await h.tap(page, `.table-card[data-table="${table}"]`);
  await h.tap(page, '#nt-confirm');
  await h.tap(page, '[data-action="take-order"]');
}
async function launch(page) {
  await h.tap(page, '#menu-cart-bar.is-visible');
  await h.tap(page, '[data-action="lancer"]');
}
/* Une lecture des tables répond ; la file, elle, est retenue. */
async function eventsRead(page) {
  const reads = () => h.calls.filter((c) => c.method === 'GET' && c.path === EVENTS.slice(4)).length;
  const before = reads();
  await page.evaluate(() => pollServiceSync());
  await h.until(() => reads() > before, 'la lecture des tables répond', 10000);
  await h.sleep(400);
}
const queueRead = (page, table, canon) => page.waitForFunction((t, n) => { pollServiceSync();
  return [...serviceCanonicalOrders.values()].filter((o) => String(o.table) === t).length === n; }, { timeout: 15000, polling: 500 }, table, canon);

try {
  await S.run('la file tarde après « Lancer » : la table garde ses plats et « Encaisser »', async (t) => {
    const page = await h.openWaiter(t);
    await seat(page, '4');
    for (let i = 0; i < 2; i++) await h.tap(page, '.menu-item[data-menu-id="it_msemen"]');
    t.step('la relecture de la file est retenue, la commande part');
    t.defer(() => h.release(QUEUE));
    await h.quiet(QUEUE);
    await launch(page);
    await h.until(() => h.db.tickets('4').length === 1, 'la commande part en cuisine', 10000);
    await h.sleep(400);
    await eventsRead(page);
    const held = await bill(page, '4');
    check(held.canon === 0, 'la file n’a pas encore été relue');
    check(held.total === 2800 && held.lines.join() === 'Msemen miel 2/2', `la table garde les deux plats envoyés, 28,00 (${JSON.stringify(held)})`);

    t.step('le serveur rouvre la table');
    if (await page.evaluate(() => document.getElementById('screen-table')?.classList.contains('is-active'))) await h.tap(page, '#td-back');
    await h.tap(page, '.table-card[data-table="4"]');
    await page.waitForSelector('[data-action="pay"]', { visible: true, timeout: 5000 });
    check(true, '« Encaisser » est là');

    t.step('la file répond');
    h.release(QUEUE);
    await queueRead(page, '4', 1);
    await h.sleep(300);
    const read = await bill(page, '4');
    check(read.total === 2800 && read.lines.length === 1, `relue, la commande n’est pas comptée deux fois (${JSON.stringify(read)})`);
    check(units('4') === 2, 'la cuisine a reçu deux plats, une fois');
    check(page.errors.length === 0, 'aucune erreur de script' + (page.errors.length ? ' : ' + page.errors.join(' | ') : ''));
  });

  await S.run('un plat de plus avant la relecture : ni perdu, ni compté deux fois, ni renvoyé', async (t) => {
    const page = await h.openWaiter(t, { firstTable: '5' });
    await seat(page, '5');
    await h.tap(page, '.menu-item[data-menu-id="it_msemen"]');
    t.defer(() => h.release(QUEUE));
    await h.quiet(QUEUE);
    await launch(page);
    await h.until(() => h.db.tickets('5').length === 1, 'la commande part en cuisine', 10000);
    await h.sleep(400);

    t.step('le client en veut un second, tapé avant la relecture');
    if (await page.evaluate(() => document.getElementById('screen-table')?.classList.contains('is-active'))) await h.tap(page, '#td-back');
    await h.tap(page, '.table-card[data-table="5"]');
    await h.tap(page, '[data-action="take-order"]');
    await h.tap(page, '.menu-item[data-menu-id="it_msemen"]');
    await eventsRead(page);
    const held = await bill(page, '5');
    check(held.total === 2800, `deux plats, 28,00 : un envoyé, un à lancer (${JSON.stringify(held)})`);

    t.step('la file répond avant le second « Lancer »');
    h.release(QUEUE);
    await queueRead(page, '5', 1);
    await h.sleep(300);
    const read = await bill(page, '5');
    check(read.total === 2800, `toujours 28,00 : le plat envoyé n’est pas compté deux fois (${JSON.stringify(read)})`);
    await launch(page);
    await h.until(() => h.db.tickets('5').length === 2, 'le second plat part', 10000);
    await queueRead(page, '5', 2);
    await h.sleep(300);
    const done = await bill(page, '5');
    check(units('5') === 2, `la cuisine a deux plats en tout (${units('5')})`);
    check(done.total === 2800 && !done.lines.some((l) => { const [q, s] = l.split(' ').at(-1).split('/'); return q !== s; }), `l’addition finit à 28,00, plus rien à lancer (${JSON.stringify(done)})`);
    check(page.errors.length === 0, 'aucune erreur de script' + (page.errors.length ? ' : ' + page.errors.join(' | ') : ''));
  });
} finally {
  await h.close();
}
console.log(`\nserveur-sent-lines-stay-browser-test: ${checks} checks passed`);
// Un scénario rouge (S.run) doit sortir en rouge : sinon le gate le compte vert.
process.exit(await S.finish({ exit: false }));
