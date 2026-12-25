#!/usr/bin/env node
/* Le téléphone serveur rechargé, ou gelé en pleine requête, garde la même vérité.
 *
 *   node tools/serveur-phone-lifecycle-browser-test.mjs
 *
 * Rework serveur, étape 4 (6 déc. 2026). Les juges de r22 (serveur#A2, #B2)
 * demandaient la preuve du cycle de vie d'un vrai téléphone, pas d'un harnais
 * qui extrait des fonctions : iOS recharge un onglet qu'il a recyclé, et gèle
 * une page en arrière-plan alors qu'une requête est partie. Vrais gestes, vraie
 * caisse 2027, vraies routes sur node:sqlite (tools/serveur-live-harness.mjs),
 * restaurant inventé.
 *   C · une part de partage écrite au serveur, ses deux réponses perdues, puis
 *       le téléphone rechargé : la part reste payée une fois, le reste se règle,
 *       les livres ont exactement l'addition.
 *   D · une fusion de tables écrite au serveur, sa réponse perdue, puis le
 *       téléphone rechargé : une seule visite, chaque plat une fois, l'addition
 *       se règle une fois.
 *   D2 · un déplacement de table écrit au serveur, ses deux réponses perdues : le
 *       téléphone dit « vérifiez la salle », jamais « impossible », et le sondage
 *       suivant montre la table vide et le plat à sa nouvelle place.
 *   E · « Lancer » parti, le téléphone gelé avant la réponse ; la caisse ajoute
 *       un plat à la même table : au dégel, chaque plat une fois partout.
 *   F · un encaissement parti, le téléphone gelé avant que la vente arrive ; la
 *       caisse solde la table : au dégel, une seule vente, et le téléphone le dit.
 *   G · la vente du téléphone écrite, sa réponse gelée avec lui ; la caisse, qui n'a
 *       pas relu, encaisse la même table : le serveur refuse (409 sale-conflict,
 *       visit-already-paid, functions/api/_visit-cover.js), les livres gardent une
 *       vente, la caisse garde la sienne bloquée et visible sans la rejouer (étape 6,
 *       « do what's best » du propriétaire) ; son panneau de synchronisation dit
 *       pourquoi : table 6 déjà payée sur le téléphone, et son battement de 5 s
 *       (reconcileJournalSales) ne la rejoue plus (étape 7). */
import assert from 'node:assert/strict';
import { harness, chromium } from './serveur-live-harness.mjs';
import { suite } from './browser-trace.mjs';
import { onRequestPost as saleRoute } from '../functions/api/sale.js';
import { onRequestPost as queueRoute } from '../functions/api/order/queue.js';

if (!chromium()) { console.log('○ skip: Chromium/puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

/* Les pannes visent le téléphone seul : { route, when(body), lose } perd la réponse
   après l'écriture ; { route, when(body), gate } retient la requête avant le serveur
   (réseau lent) ; { …, after: true, gate } l'écrit puis retient sa réponse. */
const rules = [];
const fault = (rule) => { rules.push(rule); return rule; };
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
let h;
const route = (key, real) => async (ctx) => {
  const fromPhone = (ctx.request.headers.get('Cookie') || '') === h.waiterCookie;
  const body = await ctx.request.clone().text();
  const rule = fromPhone && rules.find((r) => r.route === key && (r.lose > 0 || r.gate) && (!r.when || r.when(body)));
  if (rule && rule.gate && !rule.after) { rule.hit = (rule.hit || 0) + 1; await rule.gate.p; }
  const res = await real(ctx);
  if (rule && rule.gate && rule.after) { rule.hit = (rule.hit || 0) + 1; await rule.gate.p; }
  if (rule && rule.lose > 0) { rule.lose--; rule.hit = (rule.hit || 0) + 1; throw new Error('answer lost on the way back'); }
  return res;
};
h = await harness({ handlers: {
  'POST /api/sale': route('POST /api/sale', saleRoute),
  'POST /api/order/queue': route('POST /api/order/queue', queueRoute),
} });
const S = suite('serveur-phone-lifecycle', { browser: h.browser });
/* KIWI_ONLY=D2 : un seul scénario, pour travailler dessus (le banc complet les passe tous). */
/* Chaque scénario part sans panne : une porte ouverte d'un scénario précédent
   attraperait sinon la requête que le suivant veut retenir. */
const run = (name, fn) => (!process.env.KIWI_ONLY || name.startsWith(process.env.KIWI_ONLY + ' ')) ? S.run(name, (t) => { rules.length = 0; return fn(t); }) : null;
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('#toast-stack .toast')].map((x) => x.textContent.trim()).join(' | '));
const onScreen = (page, id) => page.evaluate((s) => !!document.getElementById(s)?.classList.contains('is-active'), id);
const onFloor = (page) => page.waitForFunction(() => document.getElementById('screen-main')?.classList.contains('is-active'), { timeout: 10000 });
const visitOf = (table) => h.sql.prepare("SELECT id FROM table_sessions WHERE merchant=? AND table_no=? ORDER BY rowid DESC LIMIT 1").get(h.merchant, table)?.id;
const salesOfVisit = (visit) => h.sql.prepare('SELECT id, amount_cents, method FROM sales WHERE merchant=? AND session_id=? AND void_ts IS NULL ORDER BY rowid').all(h.merchant, visit);
const dishes = (table, visit) => { const n = {}; h.db.tickets(table).filter((o) => !visit || o.session_id === visit).forEach((o) => JSON.parse(o.lines).forEach((l) => { n[l.id] = (n[l.id] || 0) + Number(l.qty); })); return n; };
const errorsOf = (...pages) => pages.flatMap((p) => p.errors);
const noErrors = (...pages) => check(errorsOf(...pages).length === 0, 'aucune erreur de script' + (errorsOf(...pages).length ? ' : ' + errorsOf(...pages).join(' | ') : ''));

/* La table, ses couverts, la commande, « Lancer » : la cuisine a le bon et le téléphone l'a relu. */
async function sends(page, table, items, { open = true } = {}) {
  await h.tap(page, `.table-card[data-table="${table}"]`);
  if (open) await h.tap(page, '#nt-confirm');
  const before = h.db.tickets(table).length;
  await h.tap(page, '[data-action="take-order"]');
  for (const d of items) await h.tap(page, `.menu-item[data-menu-id="${d}"]`);
  await h.tap(page, '#menu-cart-bar.is-visible');
  await h.tap(page, '[data-action="lancer"]');
  await h.until(() => h.db.tickets(table).length === before + 1, `la commande de la table ${table} part en cuisine`, 10000);
  await onFloor(page);
  await page.evaluate(() => pollServiceSync());
  await page.waitForFunction((t) => !dirtyOrders.has(t) && serviceTableSessions.get(t)
    && (tableOrders[t] || []).every((l) => Math.max(0, Number(l.qty) || 0) <= Math.max(0, Number(l.sentQty) || 0)), { timeout: 10000 }, table);
}
/* iOS recycle l'onglet : la page repart de zéro avec son stockage. */
async function reload(page) {
  await page.reload({ waitUntil: 'load' });
  await onFloor(page).catch(() => {});
  await page.waitForSelector('.table-card[data-table="4"]', { visible: true, timeout: 20000 });
  await page.evaluate(() => pollServiceSync());
  await h.sleep(900);
}
/* La veille d'iOS : la page cachée, puis suspendue : plus aucun script ne tourne, une réponse
   arrivée attend le réveil. Le débogueur suspend le script de la page comme iOS : le gel CDP
   (Page.setWebLifecycleState) laissait la page cachée pour Chrome après la reprise, sans plus
   aucune image (requestAnimationFrame ne revenait jamais), ce qu'un vrai réveil ne fait pas. */
async function freeze(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  page.cdp = page.cdp || await page.createCDPSession();
  await page.cdp.send('Debugger.enable');
  await page.cdp.send('Debugger.pause');
}
async function thaw(page) {
  await page.cdp.send('Debugger.resume');
  await page.cdp.send('Debugger.disable');
  await page.evaluate(() => {
    delete document.hidden; delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
/* La caisse 2027 (comme shared-table-two-devices) : ouvrir la table, ajouter, envoyer ; encaisser en espèces. */
async function tillSees(till, table, fn, label) {
  await h.until(() => till.evaluate((id, src) => { try { return !!(0, eval)(src)(id); } catch (_) { return false; } }, table, fn.toString()), label, 15000);
}
/* La caisse du banc s'ouvre sur « À emporter » : le caissier passe par la salle, par le rail 2027. */
async function tillFloor(till) {
  if (await till.evaluate(() => mode === 'salle')) return;
  await till.waitForSelector('k-rail >>> [data-id="floor"]', { visible: true, timeout: 10000 });
  await till.click('k-rail >>> [data-id="floor"]');
  await till.waitForFunction(() => mode === 'salle', { timeout: 10000 });
}
async function tillAdds(till, table, itemId) {
  await tillFloor(till);
  await till.evaluate((id) => openTable(id), table);
  await till.waitForSelector('k-bill >>> [data-w="add-items"]', { visible: true, timeout: 10000 });
  await till.click('k-bill >>> [data-w="add-items"]');
  await till.waitForFunction(() => mode === 'order', { timeout: 10000 });
  await till.waitForSelector(`k-menu-grid >>> [data-item="${itemId}"]`, { visible: true, timeout: 10000 });
  await till.click(`k-menu-grid >>> [data-item="${itemId}"]`);
  await h.sleep(200);
  await till.click('k-bill >>> [data-w="send"]');
  await till.waitForFunction(() => mode === 'salle', { timeout: 10000 });
}
async function tillPaysCash(till, table) {
  await tillFloor(till);
  await till.evaluate((id) => openTable(id), table);
  await till.waitForSelector('k-bill >>> [data-w="pay"]', { visible: true, timeout: 10000 });
  await till.click('k-bill >>> [data-w="pay"]');
  await till.waitForSelector('k-pay >>> [data-method="cash"]', { visible: true, timeout: 10000 });
  await till.click('k-pay >>> [data-method="cash"]');
  await till.waitForSelector('k-pay >>> [data-chip]', { visible: true, timeout: 10000 });
  await till.click('k-pay >>> [data-chip]');
  await till.click('k-pay >>> [data-w="confirm"]');
}

try {
  await run('C · part de partage écrite, réponses perdues, téléphone rechargé', async (t) => {
    const page = await h.openWaiter(t);
    await sends(page, '6', ['it_msemen', 'it_msemen']);
    const visit = visitOf('6');
    t.step('« Encaisser », « Partager » en deux, part 1 en espèces : écrite, ses deux réponses perdues');
    await h.tap(page, '.table-card[data-table="6"]');
    await h.tap(page, '[data-action="pay"]');
    await h.tap(page, '[data-pay="split"]');
    await h.tap(page, '.split-chip[data-parts="2"]');
    await h.tap(page, '#split-launch');
    fault({ route: 'POST /api/sale', lose: 2 });
    await h.tap(page, '.split-part-btn[data-pay-part="0"][data-pay-method="cash"]');
    await page.waitForSelector('#cash-modal.is-open', { visible: true, timeout: 5000 });
    await h.tap(page, '#cash-confirm');
    await page.waitForFunction(() => [...document.querySelectorAll('#toast-stack .toast')].some((x) => /non confirmée/.test(x.textContent)), { timeout: 15000 }).catch(() => {});
    check(/part 1 non confirmée/.test(await toasts(page)), 'le téléphone dit « part 1 non confirmée » · ' + await toasts(page));
    check(salesOfVisit(visit).length === 1, 'la part est pourtant écrite au serveur, une fois');

    t.step('iOS recharge l’onglet');
    await reload(page);
    t.step('le serveur rouvre la table et l’encaissement');
    await h.tap(page, '.table-card[data-table="6"]');
    const banner = await page.waitForSelector('#td-footer [data-action="resume-split"]', { visible: true, timeout: 6000 }).then(() => true).catch(() => false);
    check(banner, 'la table montre « Partage en cours » et « Continuer le partage », pas un nouvel encaissement · '
      + await page.evaluate(() => document.getElementById('td-footer')?.textContent.replace(/\s+/g, ' ').trim()));
    await h.tap(page, '#td-footer [data-action="resume-split"]');
    const resumed = await page.waitForSelector('#split-modal.is-open .split-part-btn[data-pay-part="1"]', { visible: true, timeout: 6000 }).then(() => true).catch(() => false);
    const state = await page.evaluate(() => JSON.stringify({ split: splitState.flow && splitState.flow.parts.map((p) => [p.amountCents, !!p.paid]), modal: [...document.querySelectorAll('.modal-veil.is-open')].map((m) => m.id) }));
    check(resumed, 'le partage reprend tel qu’il était (deux parts) · ' + state);
    for (const i of [0, 1]) {
      const due = await page.evaluate((k) => !!document.querySelector(`#split-modal.is-open .split-part-btn[data-pay-part="${k}"][data-pay-method="cash"]`), i);
      if (!due) continue;
      await h.tap(page, `.split-part-btn[data-pay-part="${i}"][data-pay-method="cash"]`);
      await page.waitForSelector('#cash-modal.is-open', { visible: true, timeout: 5000 });
      await h.tap(page, '#cash-confirm');
      await page.waitForSelector('#cash-step-success:not([hidden])', { visible: true, timeout: 12000 }).catch(() => {});
      await page.evaluate(() => document.querySelectorAll('#cash-modal.is-open [data-modal-action="close"]').forEach((b) => b.click()));
      await h.sleep(400);
    }
    await h.until(() => h.db.openSessions().every((s) => s.table_no !== '6'), 'la visite de la table 6 se ferme', 12000).catch(() => {});
    const sales = salesOfVisit(visit);
    check(sales.length === 2 && sales.reduce((a, s) => a + s.amount_cents, 0) === 2800, `deux parts, 28,00 en tout, la part 1 jamais deux fois (${JSON.stringify(sales.map((s) => s.amount_cents))})`);
    check(h.db.openSessions().every((s) => s.table_no !== '6'), 'la visite de la table 6 est close au serveur');
    noErrors(page);
  });

  await run('D · fusion écrite au serveur, réponse perdue, téléphone rechargé', async (t) => {
    const page = await h.openWaiter(t);
    await sends(page, '4', ['it_omelette']);
    await sends(page, '5', ['it_the', 'it_cafe']);
    const before = { 4: dishes('4'), 5: dishes('5') };
    const merges = () => h.calls.filter((c) => c.who === 'serveur' && c.path === '/api/order/queue' && /mergeTables/.test(c.sent || '')).length;
    t.step('fusionner la 5 dans la 4 : la fusion s’écrit, sa réponse se perd');
    fault({ route: 'POST /api/order/queue', when: (body) => body.includes('mergeTables'), lose: 1 });
    await h.tap(page, '.table-card[data-table="5"]');
    await page.waitForFunction(() => document.getElementById('screen-table')?.classList.contains('is-active'), { timeout: 10000 });
    await h.tap(page, '[data-action="merge-table"]');
    await h.tap(page, '#merge-table-modal [data-mrg-target="4"]');
    await h.tap(page, '#mrg-confirm');
    await h.until(() => merges() >= 1, 'la fusion part', 10000);
    await page.waitForFunction(() => [...document.querySelectorAll('#toast-stack .toast')].some((x) => /fusionnée|Fusion impossible|Réponse perdue/.test(x.textContent)), { timeout: 12000 }).catch(() => {});
    const said = await toasts(page);
    const sentMerges = merges();
    const ops = new Set(h.calls.filter((c) => c.who === 'serveur' && /mergeTables/.test(c.sent || '')).map((c) => JSON.parse(c.sent).mergeTables.operationId));
    check(sentMerges === 2 && ops.size === 1, `la même fusion est rejouée une fois, avec son identifiant (${sentMerges} envois, ${ops.size} opération)`);
    check(/Table 5 fusionnée dans Table 4/.test(said), 'et le téléphone la confirme · ' + said);
    check(h.db.openSessions().filter((s) => s.table_no === '4' || s.table_no === '5').length === 1, 'au serveur, une seule visite reste ouverte : la fusion est faite');
    check(!/Fusion impossible/.test(said), 'le téléphone ne dit pas « Fusion impossible » pour une fusion faite · ' + said);

    t.step('le sondage suivant, sans un toucher');
    await page.evaluate(() => pollServiceSync());
    await h.sleep(1200);
    const view = await page.evaluate(() => JSON.stringify({ t5: tables['5'] && tables['5'].status, t4: (tableOrders['4'] || []).map((l) => l.id + 'x' + l.qty), s5: serviceTableSessions.get('5') || null }));
    check(await page.evaluate(() => tables['5'] && tables['5'].status === 'khawya' && !(tableOrders['5'] || []).length), 'la table 5 est libre sur le téléphone · ' + view);

    t.step('iOS recharge l’onglet');
    await reload(page);
    const lines = await page.evaluate(() => { const n = {}; (tableOrders['4'] || []).forEach((l) => { n[l.id] = (n[l.id] || 0) + Number(l.qty); }); return n; });
    check(JSON.stringify(lines) === JSON.stringify({ it_omelette: 1, it_the: 1, it_cafe: 1 }), 'la table 4 porte chaque plat une fois · ' + JSON.stringify(lines));
    check(await page.evaluate(() => tables['5'] && tables['5'].status === 'khawya'), 'la table 5 reste libre après le rechargement');
    check(merges() === sentMerges, 'aucune fusion de plus après le rechargement');

    t.step('le serveur encaisse la table 4 en espèces');
    const visit = visitOf('4');
    await h.tap(page, '.table-card[data-table="4"]');
    await h.tap(page, '#td-footer [data-action="pay"]');
    await h.tap(page, '#pay-choice-modal [data-pay="cash"]');
    await h.tap(page, '#cash-confirm');
    await page.waitForSelector('#cash-step-success:not([hidden])', { visible: true, timeout: 12000 }).catch(() => {});
    await h.until(() => h.db.openSessions().every((s) => s.table_no !== '4'), 'la visite se ferme', 12000).catch(() => {});
    const all = h.sql.prepare('SELECT amount_cents FROM sales WHERE merchant=? AND void_ts IS NULL AND session_id IN (SELECT id FROM table_sessions WHERE merchant=? AND table_no IN (\'4\',\'5\'))').all(h.merchant, h.merchant);
    check(all.length === 1 && all[0].amount_cents === 4900, `une seule vente de 49,00 pour les deux tables (${JSON.stringify(all)})`);
    check(h.db.openSessions().every((s) => s.table_no !== '4' && s.table_no !== '5'), 'aucune visite ne reste ouverte');
    void before;
    noErrors(page);
  });

  await run('D2 · déplacement écrit au serveur, ses deux réponses perdues', async (t) => {
    const page = await h.openWaiter(t);
    await sends(page, '4', ['it_msemen']);
    const moveCalls = () => h.calls.filter((c) => c.who === 'serveur' && /transferTable/.test(c.sent || ''));
    const moveOps = () => [...new Set(moveCalls().map((c) => { try { return JSON.parse(c.sent).transferTable.operationId; } catch (_) { return '?'; } }))];
    t.step('déplacer la 4 vers la 6 : le déplacement s’écrit, ni sa réponse ni celle de la relance ne reviennent');
    fault({ route: 'POST /api/order/queue', when: (body) => body.includes('transferTable'), lose: 2 });
    await h.tap(page, '.table-card[data-table="4"]');
    await page.waitForFunction(() => document.getElementById('screen-table')?.classList.contains('is-active'), { timeout: 10000 });
    await h.tap(page, '[data-action="transfer-table"]');
    await h.tap(page, '#transfer-table-modal [data-trf-to="6"]');
    await h.tap(page, '#trf-confirm');
    await page.waitForFunction(() => [...document.querySelectorAll('#toast-stack .toast')].some((x) => /Réponse perdue|impossible|déplacée/i.test(x.textContent)), { timeout: 15000 }).catch(() => {});
    const said = await toasts(page);
    /* Deux envois (l'écriture et sa relance), parfois un troisième : le sondage qui
       suit voit le déplacement fait et le confirme sous la même opération. */
    check(moveCalls().length >= 2 && moveCalls().length <= 3 && moveOps().length === 1 && moveOps()[0] !== '?', `un seul déplacement, rejoué sous la même opération (${moveCalls().length} envois, ${moveOps().length} opération)`);
    check(/Réponse perdue · vérifiez la salle avant de recommencer/.test(said) && !/impossible/i.test(said), 'le téléphone dit « réponse perdue, vérifiez la salle », jamais « impossible » · ' + said);
    check(h.db.openSessions().some((s) => s.table_no === '6') && h.db.openSessions().every((s) => s.table_no !== '4'), 'au serveur, la visite est passée à la 6, une fois');
    await page.evaluate(() => { document.querySelectorAll('.modal-veil.is-open').forEach((m) => m.classList.remove('is-open')); });
    await page.evaluate(() => pollServiceSync());
    await page.waitForFunction(() => tables['4'] && tables['4'].status === 'khawya' && (tableOrders['6'] || []).some((l) => l.id === 'it_msemen'), { timeout: 12000 }).catch(() => {});
    const view = await page.evaluate(() => JSON.stringify({ t4: tables['4'] && tables['4'].status, t6: tables['6'] && tables['6'].status, o6: (tableOrders['6'] || []).map((l) => l.id), o4: (tableOrders['4'] || []).map((l) => l.id) }));
    check(await page.evaluate(() => tables['4'].status === 'khawya' && !(tableOrders['4'] || []).length && (tableOrders['6'] || []).filter((l) => l.id === 'it_msemen').length === 1), 'le sondage suivant montre la 4 libre et le msemen à la 6 · ' + view);
    t.step('la table 6 s’encaisse une fois');
    const visit = visitOf('6');
    if (await onScreen(page, 'screen-table')) await h.tap(page, '#td-back');
    await h.tap(page, '.table-card[data-table="6"]');
    await h.tap(page, '#td-footer [data-action="pay"]');
    await h.tap(page, '#pay-choice-modal [data-pay="cash"]');
    await h.tap(page, '#cash-confirm');
    await page.waitForSelector('#cash-step-success:not([hidden])', { visible: true, timeout: 12000 }).catch(() => {});
    await h.until(() => h.db.openSessions().every((s) => s.table_no !== '6'), 'la visite se ferme', 12000).catch(() => {});
    check(JSON.stringify(salesOfVisit(visit).map((s) => s.amount_cents)) === '[1400]', 'une vente de 14,00 · ' + JSON.stringify(salesOfVisit(visit)));
    noErrors(page);
  });

  await run('E · « Lancer » en vol, téléphone gelé, la caisse ajoute un plat à la même table', async (t) => {
    const page = await h.openWaiter(t);
    const till = await h.openTill(t);
    await sends(page, '5', ['it_the']);
    const visit = visitOf('5');
    t.step('le téléphone ajoute une omelette et lance ; la requête part, le téléphone se met en veille avant la réponse');
    const slow = fault({ route: 'POST /api/order/queue', when: (body) => body.includes('it_omelette'), gate: gate() });
    await h.tap(page, '.table-card[data-table="5"]');
    await page.waitForFunction(() => document.getElementById('screen-table')?.classList.contains('is-active'), { timeout: 10000 });
    await h.tap(page, '[data-action="take-order"]');
    await h.tap(page, '.menu-item[data-menu-id="it_omelette"]');
    await h.tap(page, '#menu-cart-bar.is-visible');
    await h.tap(page, '[data-action="lancer"]');
    await h.until(() => slow.hit === 1, 'le lot du téléphone est en route', 10000);
    await freeze(page);

    t.step('la caisse voit la table 5 et ajoute un msemen');
    await tillSees(till, '5', (id) => tables[id] && tables[id].status !== 'khawya' && (tableOrders[id] || []).length >= 1, 'la caisse voit la table 5');
    await tillAdds(till, '5', 'it_msemen');
    await h.until(() => (dishes('5', visit).it_msemen || 0) === 1, 'le msemen de la caisse arrive au serveur', 10000);

    t.step('le lot du téléphone arrive au serveur, puis le téléphone se réveille');
    slow.gate.open();
    await h.until(() => (dishes('5', visit).it_omelette || 0) >= 1, 'l’omelette arrive au serveur', 10000).catch(() => {});
    await h.sleep(300);
    await thaw(page);
    for (let i = 0; i < 3; i++) { await page.evaluate(() => pollServiceSync()); await h.sleep(1200); }
    await page.waitForFunction(() => !dirtyOrders.has('5') && (tableOrders['5'] || []).length === 3, { timeout: 12000 }).catch(() => {});
    const server = dishes('5', visit);
    check(JSON.stringify(server) === JSON.stringify({ it_the: 1, it_msemen: 1, it_omelette: 1 }), 'au serveur, chaque plat une fois · ' + JSON.stringify(server));
    const phone = await page.evaluate(() => { const n = {}; (tableOrders['5'] || []).forEach((l) => { n[l.id] = (n[l.id] || 0) + Number(l.qty); }); return n; });
    check(JSON.stringify(Object.keys(phone).sort()) === JSON.stringify(['it_msemen', 'it_omelette', 'it_the']) && Object.values(phone).every((q) => q === 1), 'le téléphone montre les trois plats, chacun une fois · ' + JSON.stringify(phone));
    check(await page.evaluate(() => Math.round(getTableTotal('5') * 100)) === 5100, 'le téléphone affiche 51,00');
    await tillSees(till, '5', (id) => Math.round((tableOrders[id] || []).reduce((s, l) => s + l.price * l.qty, 0) * 100) === 5100, 'la caisse affiche 51,00').catch(() => {});
    check(await till.evaluate(() => Math.round((tableOrders['5'] || []).reduce((s, l) => s + l.price * l.qty, 0) * 100)) === 5100, 'la caisse affiche 51,00 aussi');
    t.step('le téléphone encaisse : 51,00, une fois');
    await page.evaluate(() => document.querySelectorAll('.modal-veil.is-open').forEach((m) => m.classList.remove('is-open')));
    if (await onScreen(page, 'screen-table')) await h.tap(page, '#td-back');
    await h.tap(page, '.table-card[data-table="5"]');
    await h.tap(page, '#td-footer [data-action="pay"]');
    await h.tap(page, '#pay-choice-modal [data-pay="cash"]');
    await h.tap(page, '#cash-confirm');
    await page.waitForSelector('#cash-step-success:not([hidden])', { visible: true, timeout: 12000 }).catch(() => {});
    await h.until(() => h.db.openSessions().every((s) => s.table_no !== '5'), 'la visite se ferme', 12000).catch(() => {});
    check(JSON.stringify(salesOfVisit(visit).map((s) => s.amount_cents)) === '[5100]', 'une vente de 51,00 · ' + JSON.stringify(salesOfVisit(visit)));
    noErrors(page, till);
  });

  await run('F · encaissement en vol, téléphone gelé, la caisse solde la table', async (t) => {
    const page = await h.openWaiter(t);
    const till = await h.openTill(t);
    await sends(page, '4', ['it_omelette']);
    const visit = visitOf('4');
    await tillSees(till, '4', (id) => (tableOrders[id] || []).length === 1, 'la caisse voit la table 4');
    t.step('« Encaisser », « Espèces », « Confirmer » : la vente part, le téléphone se met en veille avant qu’elle arrive');
    const slow = fault({ route: 'POST /api/sale', gate: gate() });
    await h.tap(page, '.table-card[data-table="4"]');
    await h.tap(page, '#td-footer [data-action="pay"]');
    await h.tap(page, '#pay-choice-modal [data-pay="cash"]');
    await h.tap(page, '#cash-confirm');
    await h.until(() => slow.hit === 1, 'la vente du téléphone est en route', 10000);
    await freeze(page);
    t.step('la caisse encaisse la table 4');
    await tillPaysCash(till, '4');
    await h.until(() => salesOfVisit(visit).length === 1, 'la vente de la caisse', 10000);
    t.step('la vente du téléphone arrive enfin, le téléphone se réveille');
    slow.gate.open();
    await h.sleep(800);
    await thaw(page);
    await page.waitForFunction(() => [...document.querySelectorAll('#toast-stack .toast')].some((x) => /déjà réglée|non confirm|non enregistr/.test(x.textContent))
      || !document.querySelector('#cash-step-success[hidden]'), { timeout: 15000 }).catch(() => {});
    const said = await toasts(page);
    check(JSON.stringify(salesOfVisit(visit).map((s) => s.amount_cents)) === '[2500]', 'une seule vente de 25,00 · ' + JSON.stringify(salesOfVisit(visit)));
    check(/déjà réglée, rien à encaisser/.test(said), 'le téléphone dit « déjà réglée, rien à encaisser » · ' + said);
    check(await page.evaluate(() => document.getElementById('cash-step-success')?.hidden !== false), 'et n’affiche pas de succès pour une vente qu’il n’a pas faite');
    await page.evaluate(() => document.querySelectorAll('.modal-veil.is-open').forEach((m) => m.classList.remove('is-open')));
    await page.evaluate(() => pollServiceSync());
    await page.waitForFunction(() => tables['4'] && tables['4'].status === 'khawya', { timeout: 12000 }).catch(() => {});
    check(await page.evaluate(() => tables['4'].status === 'khawya'), 'la table 4 est libre sur le téléphone');
    noErrors(page, till);
  });

  await run('G · vente du téléphone écrite, réponse gelée ; la caisse, sans relire, encaisse la même table', async (t) => {
    const page = await h.openWaiter(t);
    const till = await h.openTill(t);
    await sends(page, '6', ['it_omelette']);
    const visit = visitOf('6');
    await tillSees(till, '6', (id) => (tableOrders[id] || []).length === 1, 'la caisse voit la table 6');
    t.step('la caisse ne relit plus (réseau lent) ; le téléphone encaisse, la vente est écrite, sa réponse gelée avec lui');
    const reads = ['GET /api/order/queue', 'GET /api/service/events', 'GET /api/feed'];
    reads.forEach((key) => h.hold(key));
    const frozen = fault({ route: 'POST /api/sale', gate: gate(), after: true });
    await h.tap(page, '.table-card[data-table="6"]');
    await h.tap(page, '#td-footer [data-action="pay"]');
    await h.tap(page, '#pay-choice-modal [data-pay="cash"]');
    await h.tap(page, '#cash-confirm');
    await h.until(() => frozen.hit === 1, 'la vente du téléphone est écrite', 10000);
    await freeze(page);
    check(JSON.stringify(salesOfVisit(visit).map((s) => s.amount_cents)) === '[2500]', 'la vente du téléphone est dans les livres · ' + JSON.stringify(salesOfVisit(visit)));
    t.step('le caissier, qui voit encore la table 6 ouverte, l’encaisse en espèces');
    check(await till.evaluate(() => (tableOrders['6'] || []).length === 1), 'la caisse montre encore la table 6 à encaisser');
    await tillPaysCash(till, '6');
    await h.until(() => h.calls.some((c) => c.who === 'caisse' && c.method === 'POST' && c.path === '/api/sale' && c.status === 409), 'la caisse envoie sa vente et le serveur répond', 15000);
    const tillSale = h.calls.find((c) => c.who === 'caisse' && c.method === 'POST' && c.path === '/api/sale' && c.status === 409);
    const answer = (() => { try { return JSON.parse(tillSale.body); } catch (_) { return {}; } })();
    check(answer.error === 'sale-conflict' && answer.detail === 'visit-already-paid', 'le serveur refuse : déjà payée (' + (answer.error || '') + ' ' + (answer.detail || '') + ')');
    check(JSON.stringify(salesOfVisit(visit).map((s) => s.amount_cents)) === '[2500]', 'les livres gardent une seule vente de 25,00 · ' + JSON.stringify(salesOfVisit(visit)));
    check(h.sql.prepare('SELECT COUNT(*) AS n FROM sale_sync_conflicts WHERE merchant = ?').get(h.merchant).n >= 1, 'le refus est consigné pour le patron');
    await till.waitForFunction(() => { const q = window.KiwiLive && window.KiwiLive.queueStatus && window.KiwiLive.queueStatus(); return !!(q && q.blocked > 0); }, { timeout: 15000 }).catch(() => {});
    check(await till.evaluate(() => { const q = window.KiwiLive.queueStatus(); return q.blocked > 0; }), 'la caisse garde sa vente refusée, bloquée et visible (« vente refusée »), sans la rejouer');
    const sent = h.calls.filter((c) => c.who === 'caisse' && c.method === 'POST' && c.path === '/api/sale').length;
    /* Deux battements de la caisse (5 s, saveProvisional → reconcileJournalSales) :
       c'est lui qui rejouait la vente refusée, toutes les cinq secondes. */
    await h.sleep(11000);
    check(h.calls.filter((c) => c.who === 'caisse' && c.method === 'POST' && c.path === '/api/sale').length === sent, 'et ne la renvoie pas en boucle, même après deux battements de la caisse');
    t.step('le caissier ouvre « 1 vente refusée » : la caisse dit pourquoi, en mots de caissier');
    await till.waitForSelector('k-rail >>> [data-r="sync"]', { visible: true, timeout: 10000 });
    await till.click('k-rail >>> [data-r="sync"]');
    await till.waitForSelector('k-popover [data-refused]', { timeout: 10000 }).catch(() => {});
    const pop = await till.evaluate(() => [...document.querySelectorAll('k-popover p')].map((x) => x.textContent.trim()));
    check(pop.some((x) => /^Table 6 · 25,00\sMAD\s: déjà payée sur le téléphone du serveur\. Ce second encaissement n'est pas enregistré\./.test(x)), 'la caisse dit : table 6 déjà payée sur le téléphone · ' + pop.join(' | '));
    check(!pop.some((x) => /sale-conflict|visit-already-paid/.test(x)), 'sans code technique');
    t.step('les relectures reprennent, le téléphone se réveille');
    reads.forEach((key) => h.release(key));
    frozen.gate.open();
    await thaw(page);
    for (let i = 0; i < 2; i++) { await page.evaluate(() => pollServiceSync()); await h.sleep(900); }
    check(JSON.stringify(salesOfVisit(visit).map((s) => s.amount_cents)) === '[2500]', 'toujours une seule vente après le réveil');
    noErrors(page, till);
  });

} finally {
  rules.length = 0;
  await h.close();
}
console.log(`\nserveur-phone-lifecycle-browser-test: ${checks} checks passed`);
// Un scénario rouge (S.run) doit sortir en rouge : sinon le gate le compte vert.
process.exit(await S.finish({ exit: false }));
