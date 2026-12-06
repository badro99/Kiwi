#!/usr/bin/env node
/* Un téléphone qui sort de veille montre la table telle qu'elle est.
 *
 *   node tools/serveur-woken-phone-browser-test.mjs
 *
 * Rework serveur, 6 déc. 2026 (« l'app serveur est encore très peu fiable »).
 * Le serveur laisse une table ouverte à l'écran et pose son iPhone (la page
 * passe en arrière-plan, comme iOS le fait). Pendant ce temps :
 *   A · la caisse encaisse la table. Au réveil le téléphone savait la table
 *       libre, mais l'écran montrait toujours l'addition et « Encaisser » :
 *       la porte d'un second paiement. Il revient maintenant à la salle avec
 *       « fermée sur un autre appareil, rien à encaisser ici ».
 *   B · un collègue ajoute un café. L'addition en mémoire suivait, l'écran
 *       non (seul un minuteur d'une minute le repeignait).
 * Correctif : assets/serveur/open-table-follow.mjs, appelé après chaque
 * lecture de la file. Vrais gestes, vraie caisse, vraies routes sur
 * node:sqlite (tools/serveur-live-harness.mjs), restaurant inventé. */
import assert from 'node:assert/strict';
import { harness, chromium } from './serveur-live-harness.mjs';
import { suite } from './browser-trace.mjs';

if (!chromium()) { console.log('○ skip: Chromium/puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const h = await harness();
const S = suite('serveur-woken-phone', { browser: h.browser });
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('#toast-stack .toast')].map((x) => x.textContent.trim()).join(' | '));
const onScreen = (page, id) => page.evaluate((s) => !!document.getElementById(s)?.classList.contains('is-active'), id);
/* La veille, comme la page la vit sur iOS : document.hidden, visibilityState « hidden » et
   l'événement visibilitychange ; au réveil, l'inverse. (Deux contextes du banc ne se cachent
   pas l'un l'autre, et le gel CDP laisse la page cachée : on dit à la page ce qu'iOS lui dit.) */
async function sleepPhone(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
const asleep = (page) => page.evaluate(() => document.hidden);
async function wake(page) {
  await page.evaluate(() => {
    delete document.hidden; delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
/* La table, ses couverts, la commande, « Lancer » : la cuisine a le bon et le téléphone l'a relu. */
async function sends(page, table, dishes, { open = true } = {}) {
  await h.tap(page, `.table-card[data-table="${table}"]`);
  if (open) await h.tap(page, '#nt-confirm');
  const before = h.db.tickets(table).length;
  await h.tap(page, '[data-action="take-order"]');
  for (const d of dishes) await h.tap(page, `.menu-item[data-menu-id="${d}"]`);
  await h.tap(page, '#menu-cart-bar.is-visible');
  await h.tap(page, '[data-action="lancer"]');
  await h.until(() => h.db.tickets(table).length === before + 1, `la commande de la table ${table} part en cuisine`, 10000);
  await page.waitForFunction(() => document.getElementById('screen-main')?.classList.contains('is-active'), { timeout: 10000 });
  await page.evaluate(() => pollServiceSync());
  await page.waitForFunction((t) => !dirtyOrders.has(t) && serviceTableSessions.get(t), { timeout: 10000 }, table);
}
/* Le téléphone garde la table ouverte à l'écran, le temps de deux lectures de la file. */
async function keepsOpen(page, table) {
  await h.tap(page, `.table-card[data-table="${table}"]`);
  await page.waitForFunction(() => document.getElementById('screen-table')?.classList.contains('is-active'), { timeout: 10000 });
  for (let i = 0; i < 2; i++) { await page.evaluate(() => pollServiceSync()); await h.sleep(900); }
}

try {
  await S.run('A · la caisse encaisse la table pendant que le téléphone dort', async (t) => {
    const page = await h.openWaiter(t);
    await sends(page, '4', ['it_the', 'it_cafe']);
    await keepsOpen(page, '4');
    check(await page.evaluate(() => !!document.querySelector('.screen.is-active #td-footer [data-action="pay"]')), 'avant la veille : la table 4 ouverte, « Encaisser » à l’écran');

    t.step('le téléphone se met en veille ; la caisse encaisse la table 4');
    await sleepPhone(page);
    const till = await h.openTill(t);
    check(await asleep(page), 'le téléphone est en arrière-plan pendant que la caisse travaille');
    await till.waitForFunction(() => (tableOrders['4'] || []).length === 2, { timeout: 15000 });
    const paid = await till.evaluate(async () => { try { selectedId = '4'; mode = 'tables'; await finalizeTender('cash', 24, 0); return 'ok'; } catch (e) { return String(e && e.message || e); } });
    await h.until(() => h.db.sales().some((s) => s.amount_cents === 2400), 'la vente de la caisse', 10000);
    check(h.db.openSessions().every((s) => s.table_no !== '4'), `la caisse a soldé la table 4 (${paid})`);

    t.step('le téléphone se réveille');
    await wake(page);
    await page.evaluate(() => pollServiceSync());
    await page.waitForFunction(() => document.getElementById('screen-main')?.classList.contains('is-active'), { timeout: 12000 }).catch(() => {});
    const said = await toasts(page);
    const state = await page.evaluate(() => JSON.stringify({ active: activeTableId, status: tables['4'] && tables['4'].status, visit: serviceTableSessions.get('4') || null, lines: (tableOrders['4'] || []).length, modal: !!document.querySelector('.modal-veil.is-open') }));
    check(await onScreen(page, 'screen-main'), 'réveillé, il revient à la salle sans un toucher' + (await onScreen(page, 'screen-main') ? '' : ' · ' + said + ' · ' + state));
    check(!(await page.evaluate(() => !!document.querySelector('.screen.is-active #td-footer [data-action="pay"]'))), 'plus de « Encaisser » à l’écran pour une table réglée');
    check(/fermée sur un autre appareil, rien à encaisser ici/.test(said), 'et il le dit : « fermée sur un autre appareil, rien à encaisser ici » · ' + said);
    check(h.db.sales().filter((s) => s.amount_cents === 2400).length === 1, 'une seule vente de 24,00');
    check(page.errors.length === 0, 'aucune erreur de script' + (page.errors.length ? ' : ' + page.errors.join(' | ') : ''));
  });

  await S.run('B · un collègue ajoute un café pendant que le téléphone dort', async (t) => {
    const page = await h.openWaiter(t);
    const mate = await h.openWaiter(t);
    await sends(page, '5', ['it_omelette', 'it_omelette']);
    await keepsOpen(page, '5');
    const shown = () => page.evaluate(() => document.getElementById('td-body')?.textContent.replace(/\s+/g, ' ') || '');
    check(/Total 50 MAD/.test(await shown()), 'avant la veille : l’addition de 50 MAD à l’écran · ' + (await shown()).slice(0, 200));

    t.step('le téléphone se met en veille ; le collègue ajoute un café sur la table 5');
    await sleepPhone(page);
    check(await asleep(page), 'le téléphone est en arrière-plan pendant que le collègue commande');
    await mate.evaluate(() => pollServiceSync());
    await mate.waitForFunction(() => serviceTableSessions.get('5'), { timeout: 10000 });
    await sends(mate, '5', ['it_cafe'], { open: false });

    t.step('le téléphone se réveille, l’écran de table toujours ouvert');
    await wake(page);
    await page.evaluate(() => pollServiceSync());
    await page.waitForFunction(() => /Total\s*62 MAD/.test(document.getElementById('td-body')?.textContent.replace(/\s+/g, ' ') || ''), { timeout: 12000 }).catch(() => {});
    const now = await shown();
    check(await onScreen(page, 'screen-table'), 'il reste sur la table 5 (elle est toujours ouverte)');
    check(/Café noir/.test(now) && /Total 62 MAD/.test(now), 'l’écran montre le café du collègue et 62 MAD sans un toucher · ' + now.slice(0, 160));
    check(page.errors.length + mate.errors.length === 0, 'aucune erreur de script' + (page.errors.length + mate.errors.length ? ' : ' + [...page.errors, ...mate.errors].join(' | ') : ''));
  });
} finally {
  await h.close();
}
console.log(`\nserveur-woken-phone-browser-test: ${checks} checks passed`);
// Un scénario rouge (S.run) doit sortir en rouge : sinon le gate le compte vert.
process.exit(await S.finish({ exit: false }));
