#!/usr/bin/env node
/* La feuille de paiement du serveur encaisse la note qu'elle montre, jamais une autre.
 *
 *   node tools/serveur-pay-sheet-bill-browser-test.mjs
 *
 * Trouvé le 22 déc. 2026 par le contrôle de nuit : la feuille carte montrait
 * 14,00 MAD, la caisse soldait la table et une nouvelle tablée s'installait
 * pendant que le client payait ; le téléphone relisait la salle, et « Fermer »
 * enregistrait la note de la NOUVELLE tablée, 50,00 MAD, comme payée par carte.
 * Le montant et la visite étaient lus à la fermeture, pas à l'ouverture.
 * Ici, vraies routes et vrais gestes (tools/serveur-live-harness.mjs), la salle
 * relue pendant que la feuille est ouverte :
 *   · carte, espèces, part d'un partage : rien n'est enregistré sur la nouvelle
 *     visite, et le téléphone dit pourquoi (la carte a pu être débitée) ;
 *   · même visite, un plat ajouté entre-temps : pas encaissée au nouveau total ;
 *   · l'app rouverte ne remet pas « occupée » une table réglée (l'avis « installé » rejoué) ;
 *   · une note qui n'a pas bougé se règle comme avant, relecture comprise.
 * Restaurant inventé, aucun code saisi. */
import assert from 'node:assert/strict';
import { harness, chromium } from './serveur-live-harness.mjs';
import { suite } from './browser-trace.mjs';
import { onRequestPost as sale } from '../functions/api/sale.js';
import { onRequestPost as serviceEvents } from '../functions/api/service/events.js';

if (!chromium()) { console.log('○ skip: Chromium/puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const h = await harness();
const S = suite('serveur-pay-sheet-bill', { browser: h.browser });

const visitOf = (table) => (h.db.openSessions().find((s) => s.table_no === table) || {}).id;
const salesOn = (session) => h.db.sales().filter((s) => s.session_id === session);
const status = (session) => h.sql.prepare('SELECT status FROM table_sessions WHERE id = ?').get(session).status;
/* Les avis restent quelques secondes : on les note à leur arrivée, une machine lente les lit après coup. */
const watchToasts = (page) => page.evaluate(() => { window.__said = []; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => window.__said.push(n.textContent)))).observe(document.getElementById('toast-stack'), { childList: true }); });
const said = (page, re) => page.waitForFunction((src) => window.__said.some((x) => new RegExp(src).test(x)), { timeout: 10000 }, re.source).then(() => true, () => false);
const order = (id, table, session, itemId, name, qty, unit) => h.sql.prepare("INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, created_ts, updated_ts, session_id) VALUES (?, ?, 900, 'table', ?, ?, ?, 'accepted', ?, ?, ?)")
  .run(id, h.merchant, table, qty * unit, JSON.stringify([{ id: itemId, name, qty, unitPrice: unit }]), Date.now(), Date.now(), session);

async function tillPays(table, session, cents) {
  const request = new Request('https://kiwi-os.com/api/sale', {
    method: 'POST', headers: { Cookie: h.tillCookie, 'Content-Type': 'application/json', Origin: 'https://kiwi-os.com' },
    body: JSON.stringify({ id: 'till-' + session, merchant: h.merchant, table, session, amount: cents / 100, amountCents: cents, method: 'cash', ts: Date.now(), ref: 'T' + table, label: 'T' + table, lines: [{ name: 'Reste', qty: 1, total: cents / 100 }] }),
  });
  const res = await sale({ request, env: h.env, waitUntil() {} });
  assert.equal(res.status, 200, 'la caisse encaisse : ' + await res.text());
}
/* Comme la caisse : la table annoncée occupée sur le plan, puis la visite et sa commande. */
async function newParty(id, table) {
  const request = new Request('https://kiwi-os.com/api/service/events', {
    method: 'POST', headers: { Cookie: h.tillCookie, 'Content-Type': 'application/json', Origin: 'https://kiwi-os.com' },
    body: JSON.stringify({ merchant: h.merchant, event: { type: 'table-seated', table, covers: 2 } }),
  });
  const res = await serviceEvents({ request, env: h.env, waitUntil() {} });
  assert.equal(res.status, 200, 'la caisse annonce la table occupée : ' + await res.text());
  await h.sleep(5);   // la table s'installe, puis sa première commande ouvre la visite
  const now = Date.now();
  h.sql.prepare("INSERT INTO table_sessions (id, merchant, mode, table_no, status, opened_ts, seen_ts) VALUES (?, ?, 'table', ?, 'open', ?, ?)").run(id, h.merchant, table, now, now);
  order(id + '-o1', table, id, 'it_omelette', 'Omelette', 2, 25);
}
/* Un msemen à 14,00 lancé par le serveur ; rend la visite, relue par le téléphone. */
async function seated(page, table) {
  await h.tap(page, `.table-card[data-table="${table}"]`);
  await h.tap(page, '#nt-confirm');
  await h.tap(page, '[data-action="take-order"]');
  await h.tap(page, '.menu-item[data-menu-id="it_msemen"]');
  await h.tap(page, '#menu-cart-bar.is-visible');
  await h.tap(page, '[data-action="lancer"]');
  await h.until(() => visitOf(table) && h.db.tickets(table).some((x) => x.session_id === visitOf(table)), `la commande de la table ${table} part`, 15000);
  await rereads(page, table, visitOf(table), 1400);
  return visitOf(table);
}
/* Le téléphone relit la salle jusqu'à voir cette visite à ce montant. */
async function rereads(page, table, visit, cents) {
  await page.evaluate(() => pollServiceSync());
  await page.waitForFunction((t, v, c) => serviceTableSessions.get(t) === v && Math.round(getTableTotal(t) * 100) === c && !dirtyOrders.has(t), { timeout: 20000 }, table, visit, cents);
}
async function openSheet(page, table, method) {
  if (await page.evaluate(() => document.getElementById('screen-table')?.classList.contains('is-active'))) await h.tap(page, '#td-back');
  await h.tap(page, `.table-card[data-table="${table}"]`);
  await h.tap(page, '[data-action="pay"]');
  await h.tap(page, `#pay-choice-modal [data-pay="${method}"]`);
}
const cardDone = async (page) => { await h.tap(page, '#card-confirm'); await h.tap(page, '#card-foot.is-visible [data-modal-action="close"]'); };
const swap = async (page, table, visit, next) => { await tillPays(table, visit, 1400); await newParty(next, table); await rereads(page, table, next, 5000); };

try {
  await S.run('carte · une nouvelle tablée pendant que la feuille est ouverte', async (t) => {
    const page = await h.openWaiter(t); await watchToasts(page);
    const visit = await seated(page, '4');
    await openSheet(page, '4', 'card');
    check(/14/.test(await page.$eval('#card-amount', (e) => e.textContent)), 'la feuille montre 14,00');
    await swap(page, '4', visit, 'tsx-seen-card');
    await cardDone(page);
    check(await said(page, /la note a changé\. La carte a pu être débitée/), 'le téléphone dit que la note a changé et que la carte a pu être débitée');
    await h.sleep(500);
    check(salesOn('tsx-seen-card').length === 0 && status('tsx-seen-card') === 'open', 'rien n’est encaissé sur la nouvelle tablée, sa note reste due');
    check(salesOn(visit).length === 1, 'l’ancienne garde la seule vente de la caisse');
    await openSheet(page, '4', 'card');
    await cardDone(page);
    await h.until(() => status('tsx-seen-card') === 'closed', 'la nouvelle note se règle', 15000);
    await page.waitForFunction(() => tables['4'] && tables['4'].status === 'khawya', { timeout: 10000 });
    check(salesOn('tsx-seen-card').length === 1 && salesOn('tsx-seen-card')[0].amount_cents === 5000, 'rouverte, la feuille encaisse la nouvelle note à 50,00');
    check(page.errors.length === 0, 'aucune erreur de script ' + page.errors.join(' | '));
  });

  await S.run('espèces · une nouvelle tablée pendant que la feuille est ouverte', async (t) => {
    const page = await h.openWaiter(t); await watchToasts(page);
    const visit = await seated(page, '5');
    await openSheet(page, '5', 'cash');
    await page.waitForSelector('#cash-modal.is-open', { visible: true, timeout: 10000 });
    await swap(page, '5', visit, 'tsx-seen-cash');
    await h.tap(page, '#cash-confirm');
    check(await said(page, /la note a changé, vérifiez le total/), 'le téléphone dit que la note a changé');
    await h.sleep(500);
    check(salesOn('tsx-seen-cash').length === 0 && status('tsx-seen-cash') === 'open', 'rien n’est encaissé sur la nouvelle tablée');
    check(await page.evaluate(() => !document.getElementById('cash-modal').classList.contains('is-open')), 'la feuille à l’ancien montant se ferme');
    check(page.errors.length === 0, 'aucune erreur de script ' + page.errors.join(' | '));
  });

  await S.run('partage · une nouvelle tablée pendant que la première part est ouverte', async (t) => {
    const page = await h.openWaiter(t); await watchToasts(page);
    const visit = await seated(page, '6');
    await openSheet(page, '6', 'split');
    await h.tap(page, '.split-chip[data-parts="2"]');
    await h.tap(page, '#split-launch');
    await h.tap(page, '.split-part-btn[data-pay-part="0"][data-pay-method="cash"]');
    await page.waitForSelector('#cash-modal.is-open', { visible: true, timeout: 10000 });
    await swap(page, '6', visit, 'tsx-seen-split');
    await h.tap(page, '#cash-confirm');
    check(await said(page, /la note a changé, vérifiez le total/), 'le téléphone dit que la note a changé');
    await h.sleep(500);
    check(salesOn('tsx-seen-split').length === 0 && status('tsx-seen-split') === 'open', 'aucune part de l’ancienne note sur la nouvelle tablée');
    check(page.errors.length === 0, 'aucune erreur de script ' + page.errors.join(' | '));
  });

  await S.run('partage · une nouvelle tablée avant l’ouverture de la première part', async (t) => {
    const page = await h.openWaiter(t); await watchToasts(page);
    /* La tablée du premier scénario, installée par la caisse, a payé : l'app rouverte ne rejoue pas son « installé ». */
    check(await page.evaluate(() => tables['4'].status) === 'khawya', 'app rouverte : la table réglée reste libre');
    const visit = await seated(page, '4');
    await openSheet(page, '4', 'split');
    await h.tap(page, '.split-chip[data-parts="2"]');
    await h.tap(page, '#split-launch');
    await swap(page, '4', visit, 'tsx-seen-early');
    await h.tap(page, '.split-part-btn[data-pay-part="0"][data-pay-method="carte"]');
    await cardDone(page);
    check(await said(page, /la note a changé\. La carte a pu être débitée/), 'le téléphone dit que la note a changé et que la carte a pu être débitée');
    await h.sleep(500);
    check(salesOn('tsx-seen-early').length === 0 && status('tsx-seen-early') === 'open', 'aucune part de l’ancienne note sur la nouvelle tablée');
    await rereads(page, '4', 'tsx-seen-early', 5000);
    check(await page.evaluate(() => !splitState.flow && !tableSplits.has('4')), 'l’ancien partage est oublié, la nouvelle note est à 50,00');
    check(page.errors.length === 0, 'aucune erreur de script ' + page.errors.join(' | '));
  });

  await S.run('même visite · un plat ajouté pendant que la feuille carte est ouverte, puis une relecture sans changement', async (t) => {
    // La table 5 porte encore la tablée du scénario espèces : 50,00 dus.
    const page = await h.openWaiter(t); await watchToasts(page);
    await rereads(page, '5', 'tsx-seen-cash', 5000);
    await openSheet(page, '5', 'card');
    order('tsx-seen-cash-o2', '5', 'tsx-seen-cash', 'it_msemen', 'Msemen miel', 1, 14);
    await rereads(page, '5', 'tsx-seen-cash', 6400);
    await cardDone(page);
    check(await said(page, /la note a changé\. La carte a pu être débitée/), 'le téléphone dit que la note a changé');
    await h.sleep(500);
    check(salesOn('tsx-seen-cash').length === 0, 'les 64,00 ne sont pas dits payés par une carte passée à 50,00');
    await openSheet(page, '5', 'card');
    await rereads(page, '5', 'tsx-seen-cash', 6400);
    await cardDone(page);
    await h.until(() => status('tsx-seen-cash') === 'closed', 'la note inchangée se règle', 15000);
    check(salesOn('tsx-seen-cash').length === 1 && salesOn('tsx-seen-cash')[0].amount_cents === 6400, 'une note relue sans changement se règle : 64,00');
    check(page.errors.length === 0, 'aucune erreur de script ' + page.errors.join(' | '));
  });
} finally {
  await h.close();
}
console.log(`\nserveur-pay-sheet-bill-browser-test: ${checks} checks passed`);
process.exit(await S.finish({ exit: false }));
