#!/usr/bin/env node
/* L'inventaire physique compté AU CLAVIER peut être transmis.
 *
 * Vu le 24 décembre 2026 sur la caisse boutique : deux articles comptés en
 * tapant leur quantité, les deux cochés en vert, et le pied de la fenêtre
 * disait encore « 0 / 2 comptés · 0 % », le bouton « Vérifier et transmettre »
 * gris. Les touches − et + redessinent la fenêtre, pas la frappe : il fallait
 * la fermer et la rouvrir.
 *
 * Tenu ici, sur la vraie caisse, avec de vraies touches : l'avancement, les
 * filtres et le bouton suivent chaque chiffre ; le curseur ne quitte pas la
 * case ; une case vidée n'est plus comptée ; une vente ailleurs (le catalogue
 * bouge) n'efface rien ; et l'envoi montre bien les quantités tapées. */
import assert from 'node:assert/strict';
import { harness, openTill, sleep } from './surface-matrix-lib.mjs';

const h = await harness('count-typing');
const see = (page) => page.evaluate(() => {
  const box = document.getElementById('sk-modal-box'), q = (s) => box.querySelector(s);
  return {
    foot: q('.kcnt-prog-l b').textContent.trim(), pct: q('.kcnt-prog-l span').textContent.trim(), bar: q('.kcnt-bar i').style.width,
    left: q('[data-cnt-filter="uncounted"] small').textContent.trim(), done: q('[data-cnt-filter="counted"] small').textContent.trim(),
    send: !q('#pos-cnt-review-btn').disabled, cursor: (document.activeElement.dataset || {}).cntInput || '',
  };
});

try {
  await h.S.run('counts typed on the keyboard drive the progress and the send button', async (t) => {
    const { page } = await openTill(h, t, 'caisse-boutique', 'fr', 'tablet');
    await page.waitForFunction(() => window.KiwiPosInventoryCount && window.KiwiBoutiqueCatalog, { timeout: 20000 });
    await page.evaluate(() => window.KiwiPosInventoryCount.open());
    await page.waitForSelector('#sk-modal-box [data-cnt-input]', { visible: true, timeout: 15000 });
    await sleep(400);
    const total = await page.$$eval('#sk-modal-box [data-cnt-input]', (l) => l.length);
    assert.ok(total >= 2, 'the demo shop has articles to count');
    const field = async (i) => (await page.$$('#sk-modal-box [data-cnt-input]'))[i];
    const start = await see(page);
    assert.equal(start.send, false, 'nothing counted: nothing to send');

    t.step('one quantity typed');
    await (await field(0)).click(); await page.keyboard.type('12');
    const key = await (await field(0)).evaluate((e) => e.dataset.cntInput);
    const all = Number(start.left);
    const pct = (n) => Math.round((n / all) * 100) + ' %';
    assert.deepEqual(await see(page), { foot: `1 / ${all} comptés`, pct: pct(1), bar: Math.round(100 / all) + '%', left: String(all - 1), done: '1', send: true, cursor: key });

    t.step('a second one, while the catalogue changes underneath (a sale on the other till)');
    await (await field(1)).click(); await page.keyboard.type('3');
    await page.evaluate(() => { const C = window.KiwiBoutiqueCatalog, p = C.listProducts()[0]; C.updateProduct(p.id, { priceMAD: (Number(p.priceMAD) || 100) + 1 }); });
    await sleep(500); await page.keyboard.type('5');
    assert.deepEqual(await page.$$eval('#sk-modal-box [data-cnt-input]', (l) => l.slice(0, 2).map((e) => e.value)), ['12', '35']);
    assert.equal((await see(page)).foot, `2 / ${all} comptés`);

    t.step('a quantity erased is no longer counted');
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    const erased = await see(page);
    assert.equal(erased.foot, `1 / ${all} comptés`); assert.equal(erased.done, '1'); assert.equal(erased.send, true);
    await page.keyboard.type('35');

    t.step('the button leads to the summary, with the typed quantities');
    await page.click('#pos-cnt-review-btn');
    await page.waitForSelector('#pos-cnt-submit-btn', { visible: true, timeout: 5000 });
    assert.deepEqual(await page.$$eval('#sk-modal-box .kcnt-rv .kcnt-qty', (l) => l.map((e) => parseFloat(e.textContent))), [12, 35]);
  });
} finally { await h.close(); await h.S.finish(); }
