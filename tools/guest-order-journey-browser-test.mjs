#!/usr/bin/env node
/* Une commande passée depuis le téléphone d'un client, jouée jusqu'au bout sur de vrais écrans :
 * le téléphone, la caisse, le papier de cuisine, le téléphone du serveur.
 *
 *   node tools/guest-order-journey-browser-test.mjs
 *
 * Les défauts du 24 décembre 2026 :
 *   · à emporter, une commande refusée ou annulée laissait le téléphone sur « Présentez ce numéro »,
 *     une page rechargée perdait le numéro, et la seconde commande d'un même téléphone ne pouvait
 *     plus jamais être remise ;
 *   · annuler une commande déjà en cuisine, à la caisse ou depuis le téléphone du serveur, n'y
 *     sortait aucun bon ANNULÉ, alors que l'écran disait « cuisine prévenue » ;
 *   · acceptée pendant que le réseau traînait, une commande ne sortait jamais en cuisine : l'écho
 *     de la file passait avant la réponse, et le bon se croyait imprimé ailleurs ;
 *   · un plat retiré à la caisse restait sur le téléphone, au prix plein ;
 *   · le « + » d'un plat déjà envoyé, dessiné sur la note à côté du plan de salle, ne faisait rien ;
 *   · « Commande serveur non imprimée » renvoyait à un réglage, et le bouton d'un message de la
 *     caisse ne se touchait pas : le doigt tombait sur le plat derrière. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';
import { openWaiter, waiterOrder, waiterToFloor } from './service-night/devices.mjs';

const shop = await openShop({ type: 'restaurant', name: 'commande-client' });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const last = () => shop.sql('SELECT id, number, status, session_id FROM orders ORDER BY created_ts DESC, number DESC LIMIT 1')[0];
const state = (id) => shop.sql('SELECT status FROM orders WHERE id = ?', id)[0].status;

/* Une seule caisse pour toute la soirée, comme en vrai. */
let one = null;
const openTill = async (t) => {
  if (one) { t.watch(one.page); return one; }
  const d = one = await shop.till(null, 'tablet', { printer: true }); t.watch(d.page);
  await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]' });
  await d.until(() => !document.querySelector('k-cash-count')); await sleep(900); return d;
};
/* La page du client, après son salut. */
const openPhone = async (t, query) => {
  const d = await shop.device(t, 'phone', 'fr');
  // coverage: surface=orderpro locale=fr viewport=phone
  await d.page.goto(`${shop.base}/order?s=${shop.merchant}${query}`, { waitUntil: 'domcontentloaded' });
  await d.until(() => document.querySelector('#screen-menu.is-active [data-add]')); await sleep(3300);
  d.screen = () => d.page.evaluate(() => { const s = document.querySelector('.screen.is-active'); return s ? s.id + ' ' + s.innerText.replace(/\s+/g, ' ') : ''; });
  d.waits = async (re, ms = 12000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await d.screen(); if (re.test(s)) return s; await sleep(150); } assert.fail(`le téléphone montre « ${s.slice(0, 160)} », attendu ${re}`); };
  d.add = async (id) => { await d.page.evaluate((i) => document.querySelector(`[data-add=${i}]`).scrollIntoView({ block: 'center' }), id); await sleep(400); await d.tap(`[data-add=${id}]`); };
  d.order = async (ids) => {
    for (const id of ids) await d.add(id);
    await d.tap('#cart-pill'); await sleep(400); await d.tap('#send-btn');
  };
  return d;
};
/* La réponse à un geste de la caisse revient en retard, l'écho de la file passe devant. */
const slow = (d, ms) => d.page.evaluate((wait) => { const f = window.fetch; window.fetch = function (u, o) { const p = f.apply(this, arguments); return o && o.method === 'POST' && /\/api\/order\/queue/.test(String(u)) ? p.then((r) => new Promise((k) => setTimeout(() => k(r), wait))) : p; }; return () => 0; }, ms).catch(() => {});
const board = async (d) => { await d.hit('^À emporter'); await sleep(400); if (!(await d.see('#kit-online k-button'))) await d.hit('^Commandes à emporter$').catch(() => {}); await sleep(400); };
/* les papiers sortis depuis n, en une ligne chacun */
const papers = async (d, n, count = 1) => { for (let i = 0; i < 60; i++) { const all = await d.papers(); if (all.length >= n + count) return all.slice(n).map((p) => flat(p.text)); await sleep(150); } return (await d.papers()).slice(n).map((p) => flat(p.text)); };

try {
  await shop.S.run('à emporter · numéro, cuisine, page rechargée, puis annulée : la cuisine et le client le savent', async (t) => {
    const till = await openTill(t), phone = await openPhone(t, '&mode=emporter');
    await phone.order(['p_tajine']);
    await phone.waits(/^screen-cashier .*OPD-\d+ .*En attente de la caisse/); const a = last();
    await sleep(1500); await board(till); let n = (await till.papers()).length;
    await till.tap('#kit-online k-button[data-a=accept]');
    const [slip] = await papers(till, n); assert.match(slip, /^CUISINE .*1× Tajine poulet/, 'le bon sort en cuisine');
    await phone.waits(/^screen-preparing .*OPD-/);
    await phone.page.reload({ waitUntil: 'domcontentloaded' });
    assert.match(await phone.waits(/^screen-preparing/), new RegExp('OPD-' + a.number + ' '), 'la page rechargée retrouve le numéro');

    n = (await till.papers()).length;
    await till.tap('#kit-online k-button[data-a=cancel]');
    assert.match(flat(await till.text('.kiwi-ask')), /Annuler la commande OPD-\d+ \?/, 'la caisse demande avant');
    await sleep(500); await till.tap('.kiwi-ask .kiwi-ask-btn.is-danger');
    const [gone] = await papers(till, n); assert.match(gone || '', /^ANNULÉ · CUISINE .*1× Tajine poulet/, 'la cuisine reçoit ANNULÉ');
    await phone.waits(/^screen-thanks Commande annulée/);
    assert.equal(state(a.id), 'rejected');
  });

  await shop.S.run('à emporter · deux commandes d’un même téléphone se remettent toutes les deux, le panier en cours reste', async (t) => {
    const till = await openTill(t), phone = await openPhone(t, '&mode=emporter');
    const move = (id, status) => till.page.evaluate((i, s) => window.KiwiOrderInbox.setStatus(i, s, { quiet: true }), id, status);
    await sleep(600); await phone.order(['b_the']); await phone.waits(/^screen-cashier/); const a = last(); await sleep(1200);
    const n = (await till.papers()).length, keep = await till.page.evaluateHandle(() => window.fetch); await slow(till, 6000);
    const reply = move(a.id, 'accepted');
    assert.match((await papers(till, n))[0] || '', /1× Thé menthe/, 'réponse en retard : le bon sort quand même en cuisine');
    await reply; await till.page.evaluate((f) => { window.fetch = f; }, keep); await sleep(400);
    assert.equal((await till.papers()).length, n + 1, 'une seule fois');
    await move(a.id, 'ready');
    assert.match(await phone.waits(/^screen-ready/), /À récupérer au comptoir/);
    await phone.hit('^Commander autre chose$'); await phone.waits(/^screen-menu/);
    assert.match(await phone.text('#order-pill'), new RegExp('OPD-' + a.number + ' ?Prête'), 'la commande prête reste à un geste');
    await phone.order(['e_harira']); await phone.waits(/^screen-cashier/); const b = last();
    assert.equal(b.session_id, a.session_id, 'même visite');
    await sleep(1200); await move(a.id, 'served'); await move(b.id, 'accepted'); await phone.waits(/^screen-preparing/);
    await phone.hit('^Commander autre chose$'); await phone.waits(/^screen-menu/); await sleep(600); await phone.add('b_the');
    assert.equal(flat(await phone.text('#cart-count')), '1', 'un plat dans le panier');
    await move(b.id, 'ready'); await phone.waits(/^screen-ready/); await move(b.id, 'served');
    assert.deepEqual([state(a.id), state(b.id)], ['served', 'served'], 'les deux sont remises');
    await phone.waits(/^screen-menu/); assert.equal(flat(await phone.text('#cart-count')), '1', 'le panier commencé est encore là');
  });

  await shop.S.run('à table · un plat retiré à la caisse sort aussi du téléphone, un plat de plus part en cuisine, puis l’addition est réglée', async (t) => {
    const till = await openTill(t), phone = await openPhone(t, '&t=4');
    await phone.order(['p_tajine', 'b_the']); await phone.waits(/^screen-success .*En attente de la caisse/); await sleep(1500);
    await till.hit('^Salle'); await sleep(500); await till.hit('.', { sel: '[data-table="4"]' });
    const n = (await till.papers()).length;
    await till.hit('^Accepter · envoyer en cuisine$');
    assert.deepEqual((await papers(till, n, 2)).map((p) => p.split(' ')[0]).sort(), ['BAR', 'CUISINE'], 'un bon par poste');
    await phone.waits(/Acceptée · en préparation/);
    await till.hit('.', { sel: '[aria-label*="Diminuer"][aria-label*="Thé"]' }); await sleep(700);
    if (await till.see('.kiwi-ask')) { await sleep(400); await till.tap('.kiwi-ask .kiwi-ask-btn:last-child'); }
    const s = await phone.waits(/Retiré par l'équipe/); assert.match(s, /1× Tajine poulet .*Retiré par l'équipe 1× Thé menthe Total 72,50 MAD/, 'un plat par ligne, et le total sans le plat retiré');
    /* « + » sur un plat déjà parti, touché devant le plan de salle : une unité de plus, à envoyer */
    const m = (await till.papers()).length; await till.hit('.', { sel: '[aria-label*="Augmenter"][aria-label*="Tajine"]' });
    assert.ok(await till.until(() => (tableOrders['4'] || []).filter((l) => !l.sent && l.name === 'Tajine poulet' && l.qty === 1).length === 1), 'le + du plan de salle ajoute le plat');
    await till.hit('^Envoyer en cuisine$'); assert.match((await papers(till, m))[0] || '', /^CUISINE Table 4 .*1× Tajine poulet/, 'et lui seul part en cuisine');
    await till.hit('^Encaisser 145,00'); await sleep(500); await till.hit('.', { sel: '[data-method=cash]' }); await sleep(400);
    await till.hit('^Exact$'); await till.hit('.', { sel: '[data-w=confirm]' });
    await phone.waits(/^screen-thanks Merci de votre visite/);
    assert.equal(shop.sql("SELECT amount_cents c FROM sales WHERE label LIKE 'Table 4%' ORDER BY ts DESC LIMIT 1")[0].c, 14500, 'la vente vaut ce qui reste, et le plat ajouté');
  });

  await shop.S.run('la commande du serveur sans poste d’impression : un geste sur le message, et le bon sort', async (t) => {
    const till = await openTill(t), n = (await till.papers()).length;
    const waiter = await openWaiter(shop.browser, shop.night, { staffId: shop.night.waiters[0].id, who: 'serveur' }); t.watch(waiter); t.defer(() => waiter.close().catch(() => {}));
    await waiterOrder(waiter, 6, ['p_kefta']);
    assert.ok(await till.until(() => /Commande serveur non imprimée/.test(document.querySelector('#toast-stack')?.textContent || '')), 'la caisse dit que rien n’est sorti');
    await till.tap('#toast-stack .toast-action');
    const [slip] = await papers(till, n); assert.match(slip || '', /^CUISINE Table 6 .*1× Kefta grillée/, 'le bon resté en plan sort ici');

    /* le serveur annule toute la table : la cuisine au papier l'apprend aussi */
    const m = (await till.papers()).length;
    if (!(await waiter.$('#screen-table.is-active [data-action="cancel-table"]'))) { await waiterToFloor(waiter); await sleep(1500); await waiter.evaluate(() => document.querySelector('.table-card[data-table="6"]').click()); }
    await waiter.waitForSelector('#screen-table [data-action="cancel-table"]', { visible: true, timeout: 12000 }); await sleep(400);
    waiter.removeAllListeners('dialog'); waiter.on('dialog', (x) => x.accept().catch(() => {})); await waiter.click('#screen-table [data-action="cancel-table"]');
    const [gone] = await papers(till, m); assert.match(gone || '', /^ANNULÉ · CUISINE Table 6 .*1× Kefta grillée/, 'ANNULÉ sort là où le bon était sorti');
  });
} finally { await shop.stop(); }
shop.S.finish();
