#!/usr/bin/env node
/* Une réponse perdue n'est pas un refus : le téléphone serveur, /api/sale et « Lancer ».
 *
 *   node tools/serveur-lost-answer-browser-test.mjs
 *
 * Rework serveur, 6 déc. 2026 (« l'app serveur est encore très peu fiable »).
 * Le serveur encaisse, la vente arrive au serveur et s'écrit, la réponse se
 * perd en route (un 5xx du bord, la connexion coupée). Le téléphone disait
 * « paiement non enregistré, réessayez » : un serveur qui le croit repasse la
 * carte du client au terminal. Maintenant (assets/serveur/sale-post.mjs) le
 * téléphone rejoue lui-même la même vente une fois (identifiant stable, le
 * serveur ne l'écrit jamais deux fois) ; seul un second silence dit « non
 * confirmé, ne repassez pas la carte ». Vrais gestes, vraie route /api/sale
 * sur node:sqlite (tools/serveur-live-harness.mjs), restaurant inventé.
 * La route est vraie : elle écrit la vente, puis la réponse est jetée.
 *
 * « Lancer » (assets/serveur-app.js › svSendOrderBatch) : le lot arrive en
 * cuisine, sa réponse se perd. Le téléphone disait « envoi impossible » (5xx)
 * ou « commande NON envoyée, réessayez » (connexion coupée) alors que le bon
 * était déjà imprimé, et le lot, gardé avec sa référence, repart de toute façon
 * seul au sondage suivant (svDrainPendingBatches). Il dit maintenant « réponse
 * perdue · commande gardée, elle repartira seule sans doublon », et la cuisine
 * a la tournée une fois, sans second toucher. */
import assert from 'node:assert/strict';
import { harness, chromium } from './serveur-live-harness.mjs';
import { suite } from './browser-trace.mjs';
import { onRequestPost as saleRoute } from '../functions/api/sale.js';
import { onRequestPost as queueRoute } from '../functions/api/order/queue.js';

if (!chromium()) { console.log('○ skip: Chromium/puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
/* Combien de réponses de /api/sale se perdent encore (la vente, elle, est écrite). */
let lose = 0, loseQueue = 0;
const handlers = {
  'POST /api/order/queue': async (ctx) => {
    const res = await queueRoute(ctx);
    if (loseQueue > 0) { loseQueue--; throw new Error('answer lost on the way back'); }
    return res;
  },
  'POST /api/sale': async (ctx) => {
    const res = await saleRoute(ctx);
    if (lose > 0) { lose--; throw new Error('answer lost on the way back'); }
    return res;
  },
};
const h = await harness({ handlers });
const S = suite('serveur-lost-answer', { browser: h.browser });
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('#toast-stack .toast')].map((x) => x.textContent.trim()).join(' | '));
const salePosts = () => h.calls.filter((c) => c.who === 'serveur' && c.method === 'POST' && c.path === '/api/sale').length;
const salesOf = (table) => h.sql.prepare('SELECT s.id, s.amount_cents FROM sales s JOIN table_sessions v ON v.id = s.session_id WHERE v.table_no = ? AND s.void_ts IS NULL').all(table);
const onFloor = (page) => page.waitForFunction(() => document.getElementById('screen-main')?.classList.contains('is-active'), { timeout: 10000 });

/* La table, deux couverts, la commande, « Lancer » : la cuisine a le bon, le téléphone a relu. */
async function sends(page, table, itemId, times) {
  await h.tap(page, `.table-card[data-table="${table}"]`);
  await h.tap(page, '#nt-confirm');
  await h.tap(page, '[data-action="take-order"]');
  for (let i = 0; i < times; i++) await h.tap(page, `.menu-item[data-menu-id="${itemId}"]`);
  await h.tap(page, '#menu-cart-bar.is-visible');
  await h.tap(page, '[data-action="lancer"]');
  await h.until(() => h.db.tickets(table).length === 1, `la commande de la table ${table} part en cuisine`, 10000);
  await onFloor(page);
  await page.evaluate(() => pollServiceSync());
  await page.waitForFunction((t) => !dirtyOrders.has(t) && serviceTableSessions.get(t)
    && (tableOrders[t] || []).every((l) => Math.max(0, Number(l.qty) || 0) <= Math.max(0, Number(l.sentQty) || 0)), { timeout: 10000 }, table);
}

try {
  await S.run('addition en espèces, la réponse de la vente se perd une fois', async (t) => {
    const page = await h.openWaiter(t);
    await sends(page, '4', 'it_omelette', 1);
    const before = salePosts();
    lose = 1;
    t.step('« Encaisser », « Espèces », « Confirmer » : la vente s’écrit, sa réponse se perd');
    await h.tap(page, '.table-card[data-table="4"]');
    await h.tap(page, '#td-footer [data-action="pay"]');
    await h.tap(page, '#pay-choice-modal [data-pay="cash"]');
    await h.tap(page, '#cash-confirm');
    const done = await page.waitForSelector('#cash-step-success:not([hidden])', { visible: true, timeout: 12000 }).catch(() => null);
    const said = await toasts(page);
    check(!!done, 'le téléphone confirme l’encaissement (la relance a trouvé la vente)' + (done ? '' : ' · ' + said));
    check(!/non enregistr/.test(said), 'jamais « paiement non enregistré » pour une vente écrite' + (said ? ' · ' + said : ''));
    check(salePosts() - before === 2, `la même vente est rejouée une fois (${salePosts() - before} envois)`);
    const sales = salesOf('4');
    check(sales.length === 1 && sales[0].amount_cents === 2500, `une seule vente de 25,00 dans les livres (${JSON.stringify(sales)})`);
    check(await page.evaluate(() => tables['4'] && tables['4'].status === 'khawya'), 'la table 4 se libère sur le téléphone');
    check(h.db.openSessions().every((s) => s.table_no !== '4'), 'la visite de la table 4 est close au serveur');
    check(page.errors.length === 0, 'aucune erreur de script' + (page.errors.length ? ' : ' + page.errors.join(' | ') : ''));
  });

  await S.run('addition par carte, les deux réponses se perdent', async (t) => {
    const page = await h.openWaiter(t);
    await sends(page, '5', 'it_msemen', 2);
    lose = 2;
    t.step('« Encaisser », « Carte », « Paiement reçu » : la vente s’écrit, ni sa réponse ni celle de la relance ne reviennent');
    await h.tap(page, '.table-card[data-table="5"]');
    await h.tap(page, '#td-footer [data-action="pay"]');
    await h.tap(page, '#pay-choice-modal [data-pay="card"]');
    await h.tap(page, '#card-confirm');
    await h.tap(page, '#card-foot.is-visible [data-modal-action="close"]');
    await page.waitForFunction(() => [...document.querySelectorAll('#toast-stack .toast')].some((x) => /non confirmé/.test(x.textContent)), { timeout: 12000 }).catch(() => {});
    const said = await toasts(page);
    check(/non confirmé, ne repassez pas la carte/.test(said), 'le serveur lit « non confirmé, ne repassez pas la carte »' + ' · ' + said);
    check(!/non enregistr/.test(said), 'et jamais « non enregistré »');
    check(salesOf('5').length === 1, `une seule vente écrite malgré deux envois (${salesOf('5').length})`);

    t.step('il réessaie comme le message le dit : la même vente, rien de plus');
    await page.evaluate(() => document.querySelectorAll('.modal-veil.is-open [data-modal-action="close"]').forEach((b) => b.click()));
    if (await page.evaluate(() => document.getElementById('screen-table')?.classList.contains('is-active'))) await h.tap(page, '#td-back');
    /* La vente est écrite : une ou deux relectures plus tard la table est libre. Lu trop tôt, « pas encore libre » faisait
       chercher un « Encaisser » qui disparaissait sous le doigt (machine chargée, 22 déc. 2026). */
    const free = await page.waitForFunction(() => { pollServiceSync(); return tables['5'] && tables['5'].status === 'khawya'; }, { timeout: 15000, polling: 700 }).then(() => true, () => false);
    if (!free) {
      await h.tap(page, '.table-card[data-table="5"]');
      await h.tap(page, '#td-footer [data-action="pay"]');
      await h.tap(page, '#pay-choice-modal [data-pay="card"]');
      await h.tap(page, '#card-confirm');
      await h.tap(page, '#card-foot.is-visible [data-modal-action="close"]');
      await h.sleep(2500);
    }
    check(salesOf('5').length === 1 && salesOf('5')[0].amount_cents === 2800, `toujours une seule vente de 28,00 (${JSON.stringify(salesOf('5'))})`);
    check(page.errors.length === 0, 'aucune erreur de script' + (page.errors.length ? ' : ' + page.errors.join(' | ') : ''));
  });

  await S.run('part d’un partage en espèces, la réponse se perd une fois', async (t) => {
    const page = await h.openWaiter(t);
    await sends(page, '6', 'it_msemen', 2);
    t.step('« Encaisser », « Partager » en deux, la part 1 en espèces : sa réponse se perd');
    await h.tap(page, '.table-card[data-table="6"]');
    await h.tap(page, '[data-action="pay"]');
    await h.tap(page, '[data-pay="split"]');
    await h.tap(page, '.split-chip[data-parts="2"]');
    await h.tap(page, '#split-launch');
    const before = salePosts();
    lose = 1;
    await h.tap(page, '.split-part-btn[data-pay-part="0"][data-pay-method="cash"]');
    await page.waitForSelector('#cash-modal.is-open', { visible: true, timeout: 5000 });
    await h.tap(page, '#cash-confirm');
    const done = await page.waitForSelector('#cash-step-success:not([hidden])', { visible: true, timeout: 12000 }).catch(() => null);
    const said = await toasts(page);
    check(!!done, 'la part 1 est confirmée' + (done ? '' : ' · ' + said));
    check(!/non enregistr/.test(said), 'jamais « part non enregistrée » pour une part écrite' + (said ? ' · ' + said : ''));
    check(salePosts() - before === 2, `la même part est rejouée une fois (${salePosts() - before} envois)`);
    const sales = salesOf('6');
    check(sales.length === 1 && sales[0].amount_cents === 1400, `une seule part de 14,00 dans les livres (${JSON.stringify(sales)})`);
    check(await page.evaluate(() => !!(splitState.flow && splitState.flow.parts[0].paid && !splitState.flow.parts[1].paid)), 'la feuille marque la part 1 payée, la part 2 reste due');
    check(page.errors.length === 0, 'aucune erreur de script' + (page.errors.length ? ' : ' + page.errors.join(' | ') : ''));
  });

  await S.run('« Lancer » : la tournée arrive en cuisine, la réponse se perd', async (t) => {
    const page = await h.openWaiter(t);
    await h.tap(page, '.table-card[data-table="4"]');
    if (await page.waitForSelector('#nt-confirm', { visible: true, timeout: 2500 }).catch(() => null)) await h.tap(page, '#nt-confirm');
    await page.waitForFunction(() => document.getElementById('screen-table')?.classList.contains('is-active'), { timeout: 10000 });
    await h.tap(page, '[data-action="take-order"]');
    for (const d of ['it_the', 'it_cafe']) await h.tap(page, `.menu-item[data-menu-id="${d}"]`);
    await h.tap(page, '#menu-cart-bar.is-visible');
    await page.waitForFunction(() => document.getElementById('screen-table')?.classList.contains('is-active'), { timeout: 10000 });
    const before = h.db.tickets('4').length;
    loseQueue = 1;
    t.step('« Lancer » : le bon est écrit, la réponse ne revient pas');
    await h.tap(page, '[data-action="lancer"]');
    await page.waitForFunction(() => [...document.querySelectorAll('#toast-stack .toast')].some((x) => /Table 4 ·/.test(x.textContent)), { timeout: 15000 }).catch(() => {});
    const said = await toasts(page);
    check(h.db.tickets('4').length === before + 1, 'la cuisine a reçu le bon');
    check(/réponse perdue · commande gardée, elle repartira seule sans doublon/.test(said), 'le serveur lit « réponse perdue · commande gardée, elle repartira seule sans doublon » · ' + said);
    check(!/envoi impossible|NON envoyée/.test(said), 'jamais « envoi impossible » ni « NON envoyée » pour un bon parti');

    t.step('sans un toucher : le sondage suivant renvoie le même lot, la cuisine ne l’a qu’une fois');
    for (let i = 0; i < 3; i++) { await page.evaluate(() => pollServiceSync()); await h.sleep(1500); }
    await page.waitForFunction(() => (tableOrders['4'] || []).every((l) => Number(l.sentQty || 0) >= Number(l.qty || 0)) && !dirtyOrders.has('4'), { timeout: 15000 }).catch(() => {});
    const lines = {}; h.db.tickets('4').slice(before).forEach((x) => JSON.parse(x.lines).forEach((l) => { lines[l.id] = (lines[l.id] || 0) + Number(l.qty); }));
    check(JSON.stringify(lines) === JSON.stringify({ it_the: 1, it_cafe: 1 }), 'la cuisine a la tournée une seule fois · ' + JSON.stringify(lines));
    check(await page.evaluate(() => (tableOrders['4'] || []).length === 2 && tableOrders['4'].every((l) => Number(l.sentQty || 0) >= Number(l.qty || 0))), 'le téléphone marque la tournée partie');
    check(page.errors.length === 0, 'aucune erreur de script' + (page.errors.length ? ' : ' + page.errors.join(' | ') : ''));
  });
} finally {
  await h.close();
}
console.log(`\nserveur-lost-answer-browser-test: ${checks} checks passed`);
// Un scénario rouge (S.run) doit sortir en rouge : sinon le gate le compte vert.
process.exit(await S.finish({ exit: false }));
