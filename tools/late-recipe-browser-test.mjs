#!/usr/bin/env node
/* Une recette écrite au bureau pendant le service, un plat vendu avant qu'elle atteigne la caisse.
 *
 *   node tools/late-recipe-browser-test.mjs
 *
 * Joué le 31 décembre 2026 dans un restaurant d'essai : le tajine partait, le poulet restait en réserve, et rien ne
 * le disait. La règle est dans late-recipe-test.mjs ; ici, la vraie caisse, le vrai tableau de bord, le vrai serveur. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'recette-tardive' });
const quiet = (d) => d.errors.filter((e) => !/WebSocket/.test(e));
const left = (d, id) => d.page.evaluate((i) => window.KiwiInventory.balance(i), id);
const pull = (d) => d.page.evaluate(() => window.KiwiCloudDoc.pullAll());
const outs = () => shop.sql("SELECT item_id, qty_milli FROM inventory_movements WHERE reason = 'sale' AND item_id = 'i_poulet'");
try {
  await shop.S.run('le plat vendu avant l’arrivée de sa recette sort ses ingrédients dès qu’elle est là', async (t) => {
    const till = await shop.till(t, 'tablet');
    await till.hit('^Ouvrir la caisse$'); await till.keys('500'); await till.hit('.', { sel: '[data-w=commit]', after: 900 });
    const desk = await shop.dashboard(t, 'desktop', { nav: 'stock' });
    const dish = await desk.page.evaluate(() => { const i = window.KiwiMenuStore.items().find((x) => /^Tajine poulet/.test(x.name)); return { id: i.id, name: i.name }; });
    const before = await left(till, 'i_poulet');

    t.step('le bureau écrit la recette : 250 g de poulet');
    await desk.page.evaluate((d) => window.KiwiRestaurantRecipes.save(d.id, { itemName: d.name, portions: 1, ingredients: [{ id: 'l1', stockId: 'i_poulet', name: 'Poulet fermier', qty: 0.25, unit: 'kg' }] }), dish);
    const there = async () => JSON.stringify(shop.docOf('costs') || {}).includes(dish.id);
    for (let i = 0; i < 100 && !await there(); i++) await sleep(200); assert.ok(await there(), 'la recette est au serveur');
    assert.equal(await till.page.evaluate((id) => !!window.KiwiCost.doc().recipes?.[id], dish.id), false, 'la caisse ne la connaît pas encore');

    t.step('deux tajines vendus à ce moment-là');
    await till.hit('^Tajine poulet'); await till.hit('^Tajine poulet');
    await till.hit('^Encaisser'); await till.hit('^Espèces'); await till.hit('^200,00 MAD$'); await till.hit('^Valider en espèces'); await sleep(1200);
    assert.equal(await left(till, 'i_poulet'), before);

    t.step('la recette arrive à la caisse');
    await pull(till);
    assert.ok(await till.until(([w]) => Math.abs(window.KiwiInventory.balance('i_poulet') - w) < 1e-6, [before - 0.5], 15000), `poulet : ${before} puis ${await left(till, 'i_poulet')}`);
    for (let i = 0; i < 100 && !outs().length; i++) await sleep(200);
    assert.deepEqual(outs().map((r) => r.qty_milli), [-500], 'une seule sortie au serveur');

    t.step('relue et rouverte, la caisse ne sort rien de plus');
    await pull(till); await sleep(1500); assert.equal(outs().length, 1); assert.ok(Math.abs(await left(till, 'i_poulet') - (before - 0.5)) < 1e-6);
    assert.deepEqual([till, desk].flatMap(quiet), []);
  });
} finally { process.exit(await shop.S.finish({ exit: false })); }
