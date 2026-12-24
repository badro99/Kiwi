#!/usr/bin/env node
/* Ce que le code cache ne se voit pas, et le bouton qu'il montre fait son travail.
 *
 *   node tools/hidden-stays-hidden-browser-test.mjs
 *
 * `hidden` perd contre n'importe quelle règle CSS qui pose un `display`. Le défaut a été trouvé et
 * réparé un écran à la fois au moins huit fois ; le 24 décembre 2026 il restait neuf blocs visibles sur
 * la caisse, dont « Libérer la table » sur une table libre, et le même sur le téléphone du serveur.
 * Une règle par application ferme la famille ; cette épreuve la garde sur la caisse, le téléphone et la
 * cuisine, puis libère pour de vrai une table payée. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';
import { openWaiter, tillOrder, tillPayTable, tillTapTable, toFloor, waiterSync } from './service-night/devices.mjs';

const w = await openShop({ type: 'restaurant', name: 'hidden-stays-hidden' });
/* Composants compris : un élément qui porte `hidden` et qu'on voit quand même. */
const leaks = (page) => page.evaluate(() => {
  const out = [], walk = (root) => { for (const e of root.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot); if (e.hidden === true && getComputedStyle(e).display !== 'none') out.push(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '.' + String(e.className.baseVal ?? e.className))); } };
  walk(document); return out;
});
const free = (page) => page.evaluate(() => { const b = document.getElementById('nt-free'); return !!(b && b.offsetWidth); });
const status = (page, id) => page.evaluate((x) => (tables[x] || {}).status || 'absente', id);

try {
  await w.S.run('caisse · rien de caché ne se voit, et « Libérer la table » libère une table réglée', async (t) => {
    const d = await w.till(t, 'tablet'), page = d.page;
    assert.deepEqual(await leaks(page), [], 'à l’ouverture');
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' }); await sleep(700);
    await toFloor(page); await tillTapTable(page, '1'); await sleep(400);
    assert.deepEqual(await leaks(page), [], 'sur une table libre');
    assert.equal(await free(page), false, 'une table libre n’a rien à libérer');
    await page.keyboard.press('Escape'); await sleep(300);
    await tillOrder(page, '1', ['p_tajine']);
    assert.deepEqual(await leaks(page), [], 'pendant le service');
    await tillPayTable(page, '1', 'cash'); await sleep(900);
    await toFloor(page); await tillTapTable(page, '1'); await sleep(400);
    assert.equal(await free(page), true, 'une table réglée se libère d’ici');
    await d.tap('#nt-free');
    assert.ok(await d.until((x) => (tables[x] || {}).status === 'khawya', '1', 6000), 'la table est libre : ' + await status(page, '1'));
    assert.deepEqual(d.errors, []);
  });

  await w.S.run('serveur · le même bouton, sur le téléphone', async (t) => {
    const d = await w.till(t, 'tablet'); await d.hit('^Ouvrir la caisse$').catch(() => {}); await d.keys('500').catch(() => {}); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]', wait: 2500 }).catch(() => {});
    await tillOrder(d.page, '2', ['e_harira']); await tillPayTable(d.page, '2', 'cash'); await sleep(900);
    const page = await openWaiter(w.browser, w.night, { staffId: 'w_salma', who: 'Salma' }); t.watch(page);
    const tap = async (id) => { await page.waitForSelector(`.table-card[data-table="${id}"]`, { timeout: 15000 }); await page.$eval(`.table-card[data-table="${id}"]`, (e) => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); e.click(); }); await sleep(900); };
    assert.deepEqual(await leaks(page), [], 'à l’ouverture');
    await tap('3');
    assert.equal(await free(page), false, 'une table libre n’a rien à libérer');
    assert.deepEqual(await leaks(page), [], 'sur une table libre');
    await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelector('#nt-cancel, [data-close-modal]')?.click()); await sleep(400);
    for (let i = 0; i < 20 && await status(page, '2') === 'khawya'; i++) { await waiterSync(page); await sleep(500); }
    await tap('2');
    assert.equal(await free(page), true, 'la table réglée se libère du téléphone');
    await page.$eval('#nt-free', (e) => e.click());
    for (let i = 0; i < 20 && await status(page, '2') !== 'khawya'; i++) await sleep(300);
    assert.equal(await status(page, '2'), 'khawya', 'la table est libre');
  });

  await w.S.run('cuisine · rien de caché ne se voit', async (t) => {
    const d = await w.device(t, 'tablet', 'fr', [w.ownerCookie]);
    // coverage: surface=cuisine locale=fr viewport=desktop
    await d.page.goto(w.base + '/kiwi-cuisine.html', { waitUntil: 'domcontentloaded' }); await sleep(2500);
    assert.deepEqual(await leaks(d.page), []);
  });
} finally { await w.stop(); }
await w.S.finish({ exit: false });
process.exit(process.exitCode || 0);
