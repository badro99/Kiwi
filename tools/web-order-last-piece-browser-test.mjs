#!/usr/bin/env node
/* La dernière pièce d'une commande en ligne confirmée ne se vend plus au comptoir sans le dire.
 *
 *   node tools/web-order-last-piece-browser-test.mjs
 *
 * 28 décembre 2026, joué sur une vraie caisse : une robe commandée sur le site et confirmée restait en
 * vente au magasin jusqu'au règlement du livreur, plusieurs jours. La dernière pouvait partir deux fois.
 * Ici : la commande arrive, la caisse la confirme dans Livraisons, puis on essaie de vendre la même taille. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'boutique', name: 'web-last-piece' });
const { db, merchant } = shop;
const lina = shop.catalogue().variants.filter((v) => v.productId === 'p_lina');
const last = lina.find((v) => v.stock > 0), other = lina.find((v) => v.stock > 0 && v.id !== last.id);
const row = db.prepare('SELECT features FROM merchant_config WHERE merchant = ?').get(merchant);
db.prepare('UPDATE merchant_config SET features = ? WHERE merchant = ?').run(JSON.stringify({ ...JSON.parse(row.features || '{}'), commerce: true }), merchant);
const price = Math.round(shop.catalogue().products.find((p) => p.id === 'p_lina').priceMAD * 100), total = price * last.stock + 2000;
db.prepare(`INSERT INTO web_orders (id, merchant, number, client_ref, status, customer, lines, subtotal_cents, delivery_cents, total_cents, created_ts) VALUES (?,?,?,?,'pending',?,?,?,2000,?,?)`)
  .run('wo-test-1', merchant, 'W-7K3Q9', 'ref-1', JSON.stringify({ name: 'TEST KIWI', phone: '+212600000000', city: 'Rabat', address: '1 rue de test' }),
    JSON.stringify([{ variantId: last.id, productId: 'p_lina', title: 'Robe Lina', size: last.size, colorId: last.colorId || '', quantity: last.stock, unitCents: price }]), price * last.stock, total, Date.now());

try {
  await shop.S.run('boutique · la commande en ligne garde sa pièce', async (t) => {
    const d = await shop.till(t, 'tablet');
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' }); await sleep(700);
    const lines = () => d.page.evaluate(() => document.querySelectorAll('#bq-tk-lines [data-bq-minus]').length);
    await d.hit('^Plus$'); await d.hit('^Livraisons');
    await d.hit('^Confirmer la livraison$');
    assert.ok(await d.until(() => /Commande confirmée/.test(document.body.innerText)), 'la commande est confirmée au comptoir');
    assert.equal(shop.catalogue().variants.find((v) => v.id === last.id).stock, last.stock, 'le compte du stock n’a pas bougé : il sortira au règlement');
    await d.hit('^Vente');
    const sell = async (size) => { await d.hit('^Robe Lina'); await d.hit(`^${size} `); await d.hit('^Ajouter au ticket'); await sleep(400); };
    await sell(last.size);
    assert.ok(await d.until(() => /réservée pour une livraison/.test(document.body.innerText)), 'la caisse dit que la pièce est réservée');
    assert.match(await d.page.evaluate(() => document.body.innerText), /W-7K3Q9/, 'et pour quelle commande');
    assert.equal(await lines(), 0, 'rien n’est ajouté au premier appui');
    await d.page.screenshot({ path: process.env.SHOT || '/dev/null', type: 'png' }).catch(() => {});
    await d.hit('^Vendre quand même'); await sleep(400);
    assert.equal(await lines(), 1, 'un second appui vend quand même : le vendeur décide');
    await sell(other.size);
    assert.equal(await lines(), 2, 'une autre taille se vend du premier coup');
    /* une pièce que Kiwi compte à zéro et que personne n'a commandée : la douchette la vend du premier coup */
    await d.page.evaluate(() => { const C = window.KiwiBoutiqueCatalog, p = C.addProduct({ name: 'Foulard Zéro', categoryId: C.listCategories()[0].id, priceMAD: 90, cost: 30 }); C.attachBarcode(C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock: 0 }).variant.id, '6111000000994'); });
    await sleep(600); await d.page.keyboard.type('6111000000994', { delay: 4 }); await d.page.keyboard.press('Enter');
    assert.ok(await d.until(() => document.querySelectorAll('#bq-tk-lines [data-bq-minus]').length === 3), 'le scan d’une pièce comptée à zéro, promise à personne, l’ajoute au ticket');
    assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); }
process.exit(await shop.S.finish({ exit: false }));
