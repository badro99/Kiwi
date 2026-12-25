#!/usr/bin/env node
/* « À emporter » au comptoir, joué sur de vrais écrans : une commande partie sans être payée, un plat ajouté après,
 * une commande de téléphone corrigée avant d'être acceptée, l'encaissement depuis la carte.
 *
 *   node tools/takeaway-board-browser-test.mjs
 *
 * Les défauts du 24 et du 25 décembre 2026 :
 *   · un plat ajouté à une commande déjà partie n'arrivait jamais en cuisine, et la carte montrait l'ancien total ;
 *   · un plat retiré d'une commande de téléphone avant de l'accepter restait en cuisine et sur le téléphone ;
 *   · la même correction, faite pendant qu'une autre caisse acceptait la commande, retirait le plat après coup ;
 *   · envoyée en cuisine, la commande restait ouverte sur une note vide : un plat venu d'un autre poste y tombait seul,
 *     et changer d'onglet enregistrait cette note-là à la place de la vraie ;
 *   · « Encaisser » sur une carte ouvrait la commande, et il fallait le toucher une seconde fois ;
 *   · une commande en ligne ne s'ouvrait pas en touchant sa carte. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'carte-emporter' });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const orders = () => shop.sql('SELECT id, number, status, total, lines, paid_ts FROM orders ORDER BY created_ts').map((o) => ({ ...o, lines: JSON.parse(o.lines).map((l) => l.qty + ' ' + l.name).join(', ') }));
const last = () => orders().at(-1);
const papers = async (d, n, count = 1) => { for (let i = 0; i < 60; i++) { const all = await d.papers(); if (all.length >= n + count) return all.slice(n).map((p) => flat(p.text)); await sleep(150); } return (await d.papers()).slice(n).map((p) => flat(p.text)); };
/* attendre la base plutôt que de deviner une durée */
const settles = async (read, want, why) => { let got; for (let i = 0; i < 60; i++) { got = read(); if (got === want) return; await sleep(150); } assert.equal(got, want, why); };

let one = null;
const openTill = async (t) => {
  if (one) { t.watch(one.page); return one; }
  const d = one = await shop.till(null, 'tablet', { printer: true }); t.watch(d.page);
  await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]' });
  await d.until(() => !document.querySelector('k-cash-count')); await sleep(900); return d;
};
const board = async (d) => { await d.hit('^À emporter'); await sleep(400); if (!(await d.see('#vrap-new-order'))) { await d.hit('^Commandes à emporter$'); await sleep(400); } };
const bill = (d) => d.page.evaluate(() => cart.map((l) => l.qty + ' ' + l.name).join(', '));
const said = (d) => d.page.evaluate(() => document.querySelector('#toast-stack')?.textContent || '');
/* le paiement doit déjà être ouvert : « Espèces » est là, sans autre geste */
const cash = async (d) => { await d.hit('.', { sel: '[data-method=cash]', wait: 1500 }); await sleep(400); await d.hit('^Exact$'); await d.hit('.', { sel: '[data-w=confirm]' }); await sleep(900); };
/* la page du client, et sa commande */
let phone = null;
const phoneOrder = async (t, ids) => {
  phone = phone || await shop.device(null, 'phone', 'fr'); t.watch(phone.page); const before = orders().length;
  // coverage: surface=orderpro locale=fr viewport=phone
  await phone.page.goto(`${shop.base}/order?s=${shop.merchant}&mode=emporter`, { waitUntil: 'domcontentloaded' }); await sleep(2500);
  await phone.hit('^Commander autre chose$', { wait: 1500 }).catch(() => {});
  await phone.until(() => document.querySelector('#screen-menu.is-active [data-add]')); await sleep(1500);
  for (const id of ids) { await phone.page.evaluate((i) => document.querySelector(`[data-add=${i}]`).scrollIntoView({ block: 'center' }), id); await sleep(400); await phone.tap(`[data-add=${id}]`); }
  await phone.tap('#cart-pill'); await sleep(400); await phone.tap('#send-btn');
  await settles(() => orders().length, before + 1, 'la commande du téléphone arrive'); return last();
};

try {
  await shop.S.run('partie sans être payée, puis un plat de plus : la cuisine le reçoit, la carte encaisse en un geste', async (t) => {
    const till = await openTill(t); await board(till); let n = (await till.papers()).length;
    await till.tap('#vrap-new-order');
    for (const i of ['p_kefta', 'b_the']) await till.hit('.', { sel: `[data-item=${i}]` });
    await till.hit('^Envoyer en cuisine');
    assert.deepEqual((await papers(till, n, 2)).map((p) => p.split(' ')[0]).sort(), ['BAR', 'CUISINE'], 'un bon par poste');
    await settles(() => last().total, 83, 'le serveur connaît la commande');

    await board(till); assert.match(flat(await till.text('.vrap-order')), /Non payé .*1× Kefta grillée · 1× Thé menthe .*Encaisser · 83 MAD/);
    await till.tap('.vrap-order .vrap-order-items'); assert.equal(await bill(till), '1 Kefta grillée, 1 Thé menthe', 'toucher la carte ouvre la commande');
    n = (await till.papers()).length; await till.hit('.', { sel: '[data-item=e_harira]' }); await board(till);
    assert.match(flat(await till.text('.vrap-order')), /\+ 1× Harira · Pas encore envoyé/, 'la carte dit ce que la cuisine n’a pas');
    await till.tap('.vrap-act-send');
    const more = await papers(till, n); assert.equal(more.length, 1, 'un seul bon'); assert.match(more[0], /EN PLUS .*1× Harira/); assert.doesNotMatch(more[0], /Kefta/, 'le plat déjà parti ne ressort pas');
    await settles(() => last().total, 108, 'le serveur compte le plat ajouté'); assert.equal(last().lines, '1 Kefta grillée, 1 Thé menthe, 1 Harira');

    n = (await till.papers()).length; await till.tap('.vrap-act-pay');
    await cash(till);
    assert.match((await papers(till, n)).join(' '), /1× Harira .*TOTAL 108/, 'le ticket compte les trois plats');
    const sale = shop.sql("SELECT amount_cents c, method m FROM sales WHERE label LIKE '%emporter%' ORDER BY ts DESC LIMIT 1")[0];
    assert.deepEqual([sale.c, sale.m], [10800, 'cash']);
  });

  await shop.S.run('une commande de téléphone corrigée avant de partir : la cuisine, le prix et le téléphone suivent', async (t) => {
    const till = await openTill(t), o = await phoneOrder(t, ['p_kefta', 'b_the']); await board(till);
    assert.ok(await till.until(() => document.querySelector('#kit-online .k-oc')), 'elle arrive au comptoir');
    await till.tap('#kit-online .k-oc .k-oc__ln'); assert.equal(await bill(till), '1 Kefta grillée, 1 Thé menthe', 'toucher la carte ouvre la commande');
    await till.hit('.', { sel: '[aria-label*="Diminuer"][aria-label*="Thé"]' }); await sleep(500); assert.equal(await bill(till), '1 Kefta grillée');
    const n = (await till.papers()).length; await till.hit('^Envoyer en cuisine');
    const slips = await papers(till, n); await sleep(1200); assert.equal((await till.papers()).length, n + 1, 'un seul bon'); assert.match(slips[0], /^CUISINE .*1× Kefta grillée/);
    await settles(() => last().total, 68, 'le prix suit'); assert.deepEqual([last().id, last().status, last().lines], [o.id, 'accepted', '1 Kefta grillée']);
    await board(till); const p = (await till.papers()).length; await till.hit('^Encaisser 68', { sel: 'k-button, button' });
    await cash(till);
    assert.match((await papers(till, p)).join(' '), /TOTAL 68/); await settles(() => !!last().paid_ts, true, 'payée au serveur aussi');
    await board(till); await till.hit('^Marquer prêt', { sel: 'k-button, button' }); await settles(() => last().status, 'ready', 'prête');
    assert.ok(await phone.until(() => /À récupérer au comptoir/.test(document.querySelector('.screen.is-active')?.innerText || '')), 'le téléphone dit qu’elle est prête');
    await till.hit('^Remettre', { sel: 'k-button, button' }); await settles(() => last().status, 'served', 'remise');
    assert.ok(await till.until(() => !document.querySelector('#kit-online .k-oc')), 'plus rien à suivre au comptoir');
  });

  await shop.S.run('acceptée ailleurs pendant la correction : le plat reste, la caisse le dit, et sa note le reprend', async (t) => {
    const till = await openTill(t), o = await phoneOrder(t, ['p_kefta', 'b_the']); await board(till);
    await till.until((id) => document.querySelector(`#kit-online .k-oc[data-order="${id}"]`), o.id);
    await till.tap(`#kit-online .k-oc[data-order="${o.id}"] .k-oc__ln`);
    await till.hit('.', { sel: '[aria-label*="Diminuer"][aria-label*="Thé"]' }); await sleep(500);
    /* cette caisse n'entend plus la file ; une autre accepte la commande telle que le client l'a envoyée */
    await till.page.evaluate(() => { const f = window.fetch, held = new Promise((go) => { window.__hears = () => { window.fetch = f; go(); }; });
      window.fetch = function (u, x) { return (!x || !x.method || x.method === 'GET') && /\/api\/order\/queue/.test(String((u && u.url) || u)) ? held.then(() => f.apply(window, arguments)) : f.apply(window, arguments); }; });
    await sleep(700);
    const other = await fetch(shop.base + '/api/order/queue', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: shop.base, Cookie: `${shop.ownerCookie.name}=${shop.ownerCookie.value}` }, body: JSON.stringify({ merchant: shop.merchant, id: o.id, status: 'accepted' }) });
    assert.equal(other.status, 200); assert.equal(last().status, 'accepted');
    await till.hit('^Envoyer en cuisine');
    assert.ok(await till.until(() => /déjà en cuisine · un plat retiré ici y est encore/.test(document.querySelector('#toast-stack')?.textContent || '')), 'la caisse le dit : ' + (await said(till)).slice(0, 200));
    assert.equal(last().lines, '1 Kefta grillée, 1 Thé menthe', 'le plat que la cuisine prépare n’est pas retiré');
    const held = () => till.page.evaluate(() => [vrapEditingNum, cart.length, vrapView]);
    await board(till); assert.deepEqual(await held(), [null, 0, 'board'], 'envoyée, la commande est refermée'); await till.page.evaluate(() => window.__hears());
    assert.ok(await till.until((id) => /Encaisser 83/.test(document.querySelector(`#kit-online .k-oc[data-order="${id}"]`)?.innerHTML || ''), o.id)); await sleep(600);
    assert.deepEqual(await held(), [null, 0, 'board'], 'le plat revenu ne tombe pas sur une note vide, il va à sa commande');
    await till.tap(`#kit-online .k-oc[data-order="${o.id}"] .k-oc__ln`); await till.until(() => cart.length === 2);   // ouverte à l'instant du relevé, elle suit aussi
    assert.equal(await bill(till), '1 Kefta grillée, 1 Thé menthe', 'la note reprend ce que la cuisine prépare');
  });
} finally { await shop.stop(); }
shop.S.finish();
