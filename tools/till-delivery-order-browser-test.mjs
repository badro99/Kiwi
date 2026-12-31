#!/usr/bin/env node
/* Une commande Glovo, tapée à la caisse du restaurant comme un caissier la tape.
 *
 * Vu le 25 décembre 2026 : sur une commande Glovo, le grand bouton disait « Encaisser
 * 125,00 MAD » alors que Glovo la paie, « Diviser » et « Remise » étaient offerts (on
 * pouvait la partager et en encaisser une part), et la page s'appelait « À emporter ·
 * vente au comptoir ». La caisse d'avant ne montrait que « Envoyer · Glovo ». Et une
 * plateforme allumée sans aucun prix grisait toute la carte sans dire où les mettre.
 *
 * Tenu ici, sur une vraie caisse et son serveur :
 *   1 · Glovo : son nom partout, un seul geste, la vente en base au nom de Glovo ;
 *   2 · un menu sans prix Glovo : la caisse dit où les régler ;
 *   3 · la livraison maison garde l'encaissement normal, frais compris ;
 *   4 · l'arabe de bout en bout. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const w = await openShop({ type: 'restaurant', name: 'till-delivery-order' });
const at = Date.now(), menu = JSON.parse(w.db.prepare('SELECT data FROM menus WHERE merchant = ?').get(w.merchant).data).items.filter((i) => i.price > 0);
const [a, b] = menu;
const settings = (prices) => w.doc('delivery', { v: 1, platforms: { glovo: { on: true, at }, yassir: { on: true, at } }, house: { on: true, fee: 15, at }, choices: {}, updatedAt: at,
  prices: Object.fromEntries(prices.map(([id, n]) => [id, { by: { glovo: n }, at }])) });
settings([[a.id, 95], [b.id, 30]]);

const pane = (d) => d.page.evaluate(() => {
  const say = (e) => (e ? (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim() : '');
  const bill = [...document.querySelectorAll('*')].filter((e) => e.shadowRoot && e.shadowRoot.querySelector('#pri')).pop();
  const r = bill && bill.shadowRoot;
  return { page: say(document.querySelector('.main-head[data-mode-section="vrap"] .main-title')), bill: say(r && r.querySelector('h1,h2,.k-title')),
    main: say(r && r.querySelector('#pri')), others: r ? [...r.querySelectorAll('.sec2 button')].map(say) : [] };
});
const open = async (t, o = {}) => {
  const d = await w.till(t, 'tablet', o);
  await d.hit(o.lang === 'ar' ? '^افتح الصندوق$' : '^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]', after: 900 });
  return d;
};
const go = async (d, option, words = '^\\s*Livraison\\s*$') => { await d.hit(words, { after: 700 }); await d.tap(`[data-kdl-pick="${option}"]`, { after: 900 }); };
const dish = (d, id) => d.hit('.', { sel: `.tile[data-item="${id}"]`, after: 600 });
const last = () => w.sql('SELECT channel, method, amount, ref FROM sales WHERE merchant = ? ORDER BY ts DESC LIMIT 1', w.merchant)[0];

try {
  await w.S.run('Glovo: its name, one gesture, a sale in its name', async (t) => {
    const d = await open(t, { printer: true });
    t.step('Livraison › Glovo, two dishes at the Glovo price');
    await go(d, 'glovo');
    assert.deepEqual((({ main, others }) => ({ main, others }))(await pane(d)), { main: 'Envoyer · Glovo', others: [] }, 'before the first dish too');
    await dish(d, a.id); await dish(d, b.id);
    assert.deepEqual(await pane(d), { page: 'Livraison· Glovo', bill: 'Glovo', main: 'Envoyer · Glovo', others: [] });
    t.step('Envoyer · Glovo');
    await d.hit('^Envoyer · Glovo$', { after: 0 });
    const said = await d.until(() => { const l = [...document.querySelectorAll('.toast,.kiwi-toast')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()); return l.some((x) => /Glovo/.test(x)) && l; });
    await sleep(2500);
    const sale = last();
    assert.deepEqual([sale.channel, sale.method, Number(sale.amount)], ['glovo', 'platform', 125]);
    assert.deepEqual(said, [`Glovo · commande #${sale.ref} envoyée en cuisine`], 'one message, with the number');
    assert.equal((await pane(d)).page, 'À emporter· vente au comptoir', 'back on the board');
    const out = await d.papers();
    assert.equal(out.length, 1, 'a platform order prints the kitchen ticket and nothing else'); assert.match(out[0].text, /CUISINE/);
    assert.deepEqual(d.errors, []);
  });

  await w.S.run('a platform with no price yet says where to set them', async (t) => {
    const d = await open(t);
    await go(d, 'yassir');
    assert.match(await d.text('.kdl-none'), /^Aucun plat n’a encore de prix Yassir\. Ils se règlent dans le tableau de bord : Menu › Livraison\.$/);
    t.step('Glovo has prices: no such line');
    await go(d, 'glovo');
    assert.equal(await d.text('.kdl-none'), '');
  });

  await w.S.run('house delivery is paid like any order, its fee included', async (t) => {
    const d = await open(t);
    await go(d, 'livraison'); await dish(d, a.id);
    const p = await pane(d);
    assert.equal(p.page, 'Livraison maison'); assert.equal(p.bill, 'Livraison maison');
    assert.ok(p.main.startsWith('Encaisser ' + (a.price + 15).toFixed(2).replace('.', ',')), p.main);
    assert.deepEqual(p.others, ['Diviser', 'Remise', 'Envoyer en cuisine']);
  });

  await w.S.run('house delivery sent before it is paid leaves with its bill', async (t) => {
    const d = await open(t, { printer: true });
    const flat = async () => (await d.papers()).map((x) => x.text.replace(/\s+/g, ' ')), bills = (l) => l.filter((x) => /N.EST PAS UN RE/.test(x)), due = (n) => new RegExp(n.toFixed(2).replace('.', ','));
    const wait = async (n) => { for (let i = 0; i < 40 && bills(await flat()).length < n; i++) await sleep(200); await sleep(900); return flat(); };
    t.step('sent, not paid: the kitchen ticket and the bill, its fee included');
    await go(d, 'livraison'); await dish(d, a.id); await d.hit('^Envoyer en cuisine$', { after: 400 });
    let out = await wait(1);
    assert.equal(out.length, 2, 'the kitchen ticket and one bill'); assert.match(out.find((x) => /CUISINE/.test(x)), /LIVRAISON MAISON/);
    const bill = bills(out)[0];
    assert.match(bill, /Livraison maison #\d+/); assert.match(bill, /Frais de livraison/); assert.match(bill, due(a.price + 15));
    t.step('a dish added later: the bill comes out again with the new total');
    await d.page.evaluate(() => { const o = kdsOrders.filter((x) => x.delivery).pop(); openVrapOrder(o.num); }); await sleep(900);
    await dish(d, b.id); await d.hit('^Envoyer', { after: 400 });
    out = await wait(2); assert.equal(bills(out).length, 2); assert.match(bills(out)[1], due(a.price + b.price + 15));
    t.step('paid when the rider is back: one receipt');
    const before = out.length;
    await d.page.evaluate(() => { const o = kdsOrders.filter((x) => x.delivery).pop(); openVrapOrder(o.num); }); await sleep(900);
    await d.hit('^Encaisser', { after: 900 }); await d.hit('^Espèces'); await d.hit('^Exact$'); await d.hit('.', { sel: '[data-w=confirm]', after: 2500 });
    out = (await flat()).slice(before).filter((x) => x.trim());
    assert.equal(out.length, 1, 'the receipt, and no third bill'); assert.equal(bills(out).length, 0); assert.match(out[0], /N° \d+/);
    assert.deepEqual(d.errors, []);
  });

  await w.S.run('the same in Arabic', async (t) => {
    const d = await open(t, { lang: 'ar' });
    await go(d, 'glovo', '^\\s*توصيل\\s*$'); await dish(d, a.id);
    assert.deepEqual(await pane(d), { page: 'توصيل· Glovo', bill: 'Glovo', main: 'إرسال · Glovo', others: [] });
    await go(d, 'livraison', '^\\s*توصيل\\s*$');
    assert.equal((await pane(d)).page, 'توصيل المطعم');
  });
} finally { await w.stop(); await w.S.finish(); }
