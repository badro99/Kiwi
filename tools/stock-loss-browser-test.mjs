#!/usr/bin/env node
/* « Déclarer une perte », du bouton à la base, dans un restaurant et dans une boutique.
 *
 *   node tools/stock-loss-browser-test.mjs
 *
 * Le bouton n'ouvrait plus rien du 22 août au 24 décembre 2026 : la page appelait une fonction que
 * rien ne définissait. Et une perte de boutique n'aurait touché que le registre, jamais la taille :
 * la pièce volée restait en vente. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const ledger = (shop) => shop.sql("SELECT item_id, variant_id, qty_milli / 1000.0 AS q, reason, ref_type, reversal_of, meta FROM inventory_movements WHERE merchant = ? AND reason != 'opening' ORDER BY occurred_ts, rowid", shop.merchant);
const written = async (shop, n) => { for (let i = 0; i < 50 && ledger(shop).length < n; i++) await sleep(200); return ledger(shop); };
async function journal(d) {
  await d.tap('.dash-stock [data-action="stock-tab"]', { nth: 1 });
  await d.tap('.dash-stock [data-action="stock-subview"]', { nth: 1 });
}

const [resto, boutique] = await Promise.all([openShop({ type: 'restaurant', name: 'stock-loss' }), openShop({ type: 'boutique', name: 'stock-loss-boutique' })]);
try {
  await resto.S.run('restaurant · déclarer puis annuler', async (t) => {
    const d = await resto.dashboard(t, 'desktop', { nav: 'stock' }); await journal(d);
    await d.tap('[data-action="stock-open-declare-waste"]');
    await d.type('tom'); await d.page.keyboard.press('Enter'); await sleep(200);
    await d.tap('[data-lf-save]');
    assert.match(await d.text('[data-lf-err="reason"]'), /motif/i, 'sans motif, rien ne part et la fenêtre dit pourquoi');
    /* Toucher la quantité prend le nombre entier : « 1,5 » ne devient pas 11,5. */
    await d.tap('[data-lf-qty]'); await d.type('1,5');
    assert.equal(await d.page.$eval('[data-lf-qty]', (e) => e.value), '1,5');
    assert.match(await d.text('[data-lf-after]'), /18 → 16,5/, 'le stock d’après se lit avant d’enregistrer');
    await d.tap('.st-lf-chip', { text: '^Casse' }); await d.tap('[data-lf-save]');
    const [loss] = await written(resto, 1);
    assert.deepEqual([loss.item_id, loss.q, loss.reason, loss.ref_type], ['i_tomate', -1.5, 'loss', 'waste']);
    assert.match(await d.text('.dash-stock [data-zone="figures"]'), /13,50.*Casse/, 'la valeur perdue et son motif');
    await d.tap('[data-action="stock-cancel-waste"]'); await d.tap('[data-stock-loss-reverse]');
    const back = (await written(resto, 2))[1];
    assert.equal(back.q, 1.5); assert.ok(back.reversal_of, 'le contre-mouvement pointe la perte');
    assert.equal(await d.see('[data-action="stock-cancel-waste"]'), false, 'une perte annulée ne s’annule pas deux fois');
    assert.deepEqual(d.errors, []);
  });

  await boutique.S.run('boutique · la taille perdue quitte la vente, puis revient', async (t) => {
    const sizes = () => boutique.catalogue().variants.filter((v) => v.productId === 'p_lina').map((v) => v.stock).join(' ');
    const reaches = async (want) => { for (let i = 0; i < 60 && sizes() !== want; i++) await sleep(200); return sizes(); };
    const d = await boutique.dashboard(t, 'phone', { nav: 'stock' }); await journal(d);
    await d.tap('[data-action="stock-open-declare-waste"]');
    await d.tap('.st-lf-hit', { text: 'Robe Lina' }); await d.tap('[data-lf-save]');
    assert.match(await d.text('[data-lf-err="size"]'), /taille/i, 'la taille est demandée');
    await d.tap('.st-lf-chip', { text: '^38' }); await d.tap('[data-lf-step="1"]'); await d.tap('.st-lf-chip', { text: '^Vol' }); await d.tap('[data-lf-save]');
    const [loss] = await written(boutique, 1);
    assert.deepEqual([loss.item_id, loss.variant_id, loss.q, loss.ref_type, JSON.parse(loss.meta).wasteReason], ['p_lina', 'v_lina_bleu_38', -2, 'waste', 'vol']);
    assert.equal(await reaches('2 4 4 0'), '2 4 4 0', 'deux pièces en 38 quittent la vente');
    await d.tap('[data-action="stock-cancel-waste"]'); await d.tap('[data-stock-loss-reverse]');
    assert.equal(await reaches('2 6 4 0'), '2 6 4 0', 'annulée, la perte rend les deux pièces à leur taille');
    assert.deepEqual(d.errors, []);
  });
} finally { await Promise.all([resto.stop(), boutique.stop()]); }
process.exitCode = Math.max(await resto.S.finish({ exit: false }), await boutique.S.finish({ exit: false }));
process.exit();
