#!/usr/bin/env node
/* Une commande « À emporter » garde ses plats, sa remise et son client jusqu'à ce qu'elle soit payée. Joué sur un vrai écran.
 *
 *   node tools/takeaway-typed-order-browser-test.mjs
 *
 * Les défauts du 25 décembre 2026, tous sans un mot à l'écran :
 *   · un coup d'œil à la salle, ou un rechargement, ôtait la remise accordée et la cliente (87,75 redevenait 97,50) ;
 *   · envoyée en cuisine sans être payée puis rouverte, la commande avait perdu sa remise ;
 *   · le passage de la personne suivante allait à la cliente de la commande d'avant ;
 *   · ouvrir une table, ou une autre commande du tableau, effaçait la commande tapée tout entière ;
 *   · la cliente attachée à une table disparaissait dès qu'on regardait ailleurs.
 * Et du 28 : payée, puis sa vente annulée, elle restait « Commencer » en cuisine et « Payée » à l'historique. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'commande-tapee' });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const papers = async (d, n, count = 1) => { for (let i = 0; i < 60; i++) { const all = await d.papers(); if (all.length >= n + count) return all.slice(n).map((p) => flat(p.text)); await sleep(150); } return (await d.papers()).slice(n).map((p) => flat(p.text)); };
const settles = async (read, want, why) => { let got; for (let i = 0; i < 60; i++) { got = await read(); if (got === want) return; await sleep(150); } assert.equal(got, want, why); };
const NAME = 'Salma TEST KIWI';

let one = null;
const openTill = async (t) => {
  if (one) { t.watch(one.page); return one; }
  const d = one = await shop.till(null, 'tablet', { printer: true }); t.watch(d.page);
  await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]' });
  await d.until(() => !document.querySelector('k-cash-count')); await sleep(900); return d;
};
const reload = async (d) => { await d.page.reload({ waitUntil: 'domcontentloaded' }); await d.code(); await d.ready(); await sleep(900); };
const rail = async (d, id) => { await d.hit('.', { sel: `[data-id=${id}]` }); await sleep(700); };
const dish = (d, id) => d.hit('.', { sel: `.tile[data-item="${id}"]` });
/* ce que la caisse a sous les yeux : les plats, le net, la personne nommée au-dessus du total */
const note = (d) => d.page.evaluate(() => [cart.map((l) => l.qty + ' ' + l.name).join(', '), currentTotal(), (document.querySelector('#rp-client-label') || {}).textContent || ''].join(' · '));
const WHOLE = `1 Tajine poulet, 1 Harira · 87.75 · ${NAME}`;
const cards = (d) => d.page.evaluate(() => [...document.querySelectorAll('.vrap-order')].filter((e) => e.offsetParent).map((e) => e.innerText));
const visits = (d) => d.page.evaluate((n) => ((KiwiClients.list().find((c) => c.name === n) || {}).visits) || 0, NAME);
const cash = async (d) => { await d.hit('.', { sel: '[data-method=cash]', wait: 1500 }); await sleep(400); await d.hit('^Exact$'); await d.hit('.', { sel: '[data-w=confirm]' }); await sleep(900); };
const client = async (d) => {
  await d.hit('^Client & fidélité'); await d.page.waitForSelector('#cl-search', { visible: true }); await d.page.focus('#cl-search'); await d.page.keyboard.type(NAME); await sleep(500);
  if (await d.see('[data-cl-pick]')) await d.hit('.', { sel: '[data-cl-pick]' });
  else { await d.hit('.', { sel: '#cl-confirm' }); await sleep(400); await d.page.focus('#cl-new-phone'); await d.page.keyboard.type('06 12 34 56 78'); await d.hit('.', { sel: '#cl-confirm' }); }
  await sleep(700);
};

try {
  await shop.S.run('un coup d’œil à la salle, un rechargement, une table servie entre-temps : la commande tapée revient entière', async (t) => {
    const d = await openTill(t); await rail(d, 'takeaway'); if (await d.see('#vrap-new-order')) await d.tap('#vrap-new-order');
    await dish(d, 'p_tajine'); await dish(d, 'e_harira'); await client(d);
    await d.hit('^Remise$', { sel: '#dc' }); await d.hit('^10 %$'); await d.hit('^Geste commercial$'); await d.hit('^Appliquer'); await sleep(500);
    assert.equal(await note(d), WHOLE, 'la commande telle qu’on l’a tapée');

    await rail(d, 'floor'); await rail(d, 'takeaway'); assert.equal(await note(d), WHOLE, 'après un coup d’œil à la salle');
    await reload(d); await rail(d, 'takeaway'); assert.equal(await note(d), WHOLE, 'après un rechargement');

    await rail(d, 'floor'); await d.hit('.', { sel: '[data-table="4"]' }); await sleep(600); await d.hit('.', { sel: '#nt-confirm' }); await sleep(700);
    const n = (await d.papers()).length; await dish(d, 'p_kefta'); await d.hit('^Envoyer en cuisine');
    const slip = (await papers(d, n)).join(' '); assert.match(slip, /1× Kefta grillée/); assert.doesNotMatch(slip, /Tajine|Harira/, 'la table ne reçoit pas les plats du comptoir');
    await sleep(900); await rail(d, 'takeaway'); assert.equal(await note(d), WHOLE, 'après une table servie');
  });

  await shop.S.run('« Nouvelle commande » la laisse au tableau ; la personne suivante paie la sienne, sans la cliente ni la remise', async (t) => {
    const d = await openTill(t); await d.hit('.', { sel: '#vrap-back-board' }); await sleep(500);
    await d.tap('#vrap-new-order'); await sleep(400); assert.match(await note(d), /^ · 0 · /, 'une note neuve est vide'); assert.doesNotMatch(await note(d), /Salma/);
    await dish(d, 'e_harira'); await d.hit('.', { sel: '#pri' }); await cash(d);
    assert.deepEqual(shop.sql('SELECT amount_cents c FROM sales ORDER BY ts DESC LIMIT 1').map((r) => r.c), [2500]); assert.equal(await visits(d), 0, 'le passage n’est pas pour Salma');
    const wait = (await cards(d)).map(flat); assert.equal(wait.length, 1, 'elle seule attend : ' + wait.join(' | '));
    assert.match(wait[0], new RegExp(`^Commande en cours · ${NAME} Pas encore envoyé Remise −9,75 MAD 1× Tajine poulet · 1× Harira 87,75 MAD Continuer$`));
  });

  await shop.S.run('reprise, envoyée sans être payée, encaissée depuis sa carte : 87,75 et le passage de Salma', async (t) => {
    const d = await openTill(t); await d.hit('^Continuer$'); await sleep(500); assert.equal(await note(d), WHOLE, 'touchée, elle reprend');
    let n = (await d.papers()).length; await d.hit('^Envoyer en cuisine'); assert.match((await papers(d, n)).join(' '), /À EMPORTER .*1× Tajine poulet 1× Harira/); await sleep(700);
    const [sent] = (await cards(d)).map(flat); assert.match(sent, new RegExp(`^\\d+ · ${NAME} .*Non payé Remise −9,75 MAD .*87,75 MAD Annuler Encaisser · 87,75 MAD$`), sent);
    n = (await d.papers()).length; await d.tap('.vrap-act-pay'); await cash(d);
    assert.match((await papers(d, n)).join(' '), /Sous-total 97,50 MAD Remise - 9,75 MAD TOTAL 87,75/);
    const [sale] = shop.sql('SELECT amount_cents a, gross_amount_cents g, discount_amount_cents r FROM sales ORDER BY ts DESC LIMIT 1'); assert.deepEqual([sale.a, sale.g, sale.r], [8775, 9750, 975]);
    await settles(() => visits(d), 1, 'le passage est pour Salma'); assert.deepEqual(await cards(d), [], 'plus rien n’attend');
  });

  await shop.S.run('la cliente d’une table y reste jusqu’au paiement, et la table suivante n’en a pas', async (t) => {
    const d = await openTill(t); await rail(d, 'floor'); await d.hit('.', { sel: '[data-table="4"]' }); await sleep(600); await client(d);
    assert.equal(await note(d), ` · 68 · ${NAME}`);
    await rail(d, 'takeaway'); assert.doesNotMatch(await note(d), /Salma/, 'elle n’est pas au comptoir');
    await rail(d, 'floor'); await reload(d); await rail(d, 'floor'); await d.hit('.', { sel: '[data-table="4"]' }); await sleep(600);
    assert.equal(await note(d), ` · 68 · ${NAME}`, 'après un regard ailleurs et un rechargement');
    await d.hit('.', { sel: '#pri' }); await cash(d); await settles(() => visits(d), 2, 'le passage est pour elle');
    assert.equal(await d.page.evaluate(() => JSON.stringify(tables['4'].client || null)), 'null', 'la table suivante commence sans elle');
  });

  await shop.S.run('payée, puis sa vente annulée : la cuisine la perd, un bon ANNULÉ sort, l’historique ne la dit plus payée', async (t) => {
    const d = await openTill(t), k = await shop.device(t, 'tablet', 'fr', [shop.ownerCookie], { kiwiLiveMerchant: shop.merchant, kiwiPaired: '1', kiwiCuisineLang: 'fr' });
    // coverage: surface=kitchen locale=fr viewport=tablet
    await k.page.goto(shop.base + '/kiwi-cuisine.html', { waitUntil: 'domcontentloaded' });
    const cooks = () => k.page.evaluate(() => Number((/Nouvelles\s+(\d+)/.exec(document.body.innerText) || [])[1] || 0));   // les bons à commencer, repliés compris
    const wake = (feature) => k.page.evaluate((f) => document.dispatchEvent(new CustomEvent('kiwi:request-wake', { detail: { features: [f] } })), feature);   // ce que dit la ligne directe, absente ici
    await rail(d, 'takeaway'); if (await d.see('#vrap-new-order')) await d.tap('#vrap-new-order'); await dish(d, 'p_pastilla'); await d.hit('.', { sel: '#pri' });
    await k.page.waitForFunction(() => /En ligne/.test(document.body.innerText)); await wake('order'); await sleep(900); const had = await cooks();
    let n = (await d.papers()).length; await cash(d); assert.match((await papers(d, n, 2)).join(' '), /1× Pastilla/, 'le bon part en cuisine');
    await settles(async () => { await wake('order'); return cooks(); }, had + 1, 'la cuisine a le plat'); const [o] = shop.sql('SELECT id, number FROM orders ORDER BY created_ts DESC LIMIT 1');
    const history = () => d.page.evaluate(() => [...document.querySelectorAll('.vrap-hrow')].map((e) => e.innerText).filter((x) => /Pastilla/.test(x)).length); assert.equal(await history(), 1, 'l’historique la dit payée');

    n = (await d.papers()).length; await d.hit('^Plus$'); await sleep(700); await d.hit('^Annuler une vente$'); await sleep(1200);
    await d.hit(`^À emporter #${o.number}\\b`, { sel: '.kx-rp-row' }); await sleep(900); await d.hit('^Annuler la vente$'); await sleep(900); await d.hit('^Annuler définitivement$');
    await settles(async () => { await wake('sale-void'); return cooks(); }, had, 'le plat quitte l’écran de la cuisine');
    const slips = await papers(d, n); await sleep(2500); const all = (await d.papers()).slice(n).map((p) => flat(p.text));
    assert.equal(all.length, 1, 'un seul papier : ' + all.join(' | ')); assert.match(slips[0], /ANNULÉ .*1× Pastilla/);
    assert.equal(await history(), 0, 'elle quitte l’historique'); assert.equal(shop.sql('SELECT status s FROM orders WHERE id = ?', o.id)[0].s, 'rejected');
    assert.deepEqual([d.errors, k.errors], [[], []], 'aucune erreur de page');
  });
} finally { await shop.stop(); }
shop.S.finish();
