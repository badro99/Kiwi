#!/usr/bin/env node
/* Importer les recettes depuis Excel, à l'écran (Jon's Burgers, 22 déc. 2026).
 * Un vrai .xlsx passe par la page Recettes : une sauce maison devient une
 * préparation, un nom inconnu se choisit à la main, les ingrédients absents
 * entrent au stock sans prix inventé, et le coût du plat se calcule. */
import assert from 'node:assert/strict';
import { harness, dashboardWalker } from './surface-matrix-lib.mjs';

const h = await harness('recipe-import');
const nav = dashboardWalker(h);
try {
  await h.S.run('recipes · an Excel file becomes recipes, preps and stock', async (t) => {
    // coverage: surface=dashboard-menu locale=fr viewport=desktop
    const { page } = await nav.open(t, 'dashboard-menu', 'fr', 'desktop');
    const click = (sel) => page.waitForSelector(sel, { visible: true, timeout: 15000 }).then(() => page.evaluate((s) => document.querySelector(s).click(), sel));
    await page.evaluate(() => {
      const s = window.KiwiMenuStore; s.addCategory('Burgers test'); s.addCategory('Boisson test');
      const c = s.categories(), b = c.find((x) => x.name === 'Burgers test').id, d = c.find((x) => x.name === 'Boisson test').id;
      ['Smash test', 'Blue Tacos test'].forEach((name) => s.addItem({ catId: b, name, price: 50 })); s.addItem({ catId: d, name: 'Cola test', price: 12 });
    });
    t.step('open the import from the recipes tab');
    await click('[data-action="rmw-tab"][data-tab="recipes"]');
    await click('[data-action="rmw-recipe-import"]');
    await page.waitForSelector('.rxi [data-rxi-file]', { timeout: 15000 });
    assert.equal(await page.$eval('[data-rxi-go]', (b) => b.disabled), true, 'nothing to save before a file');
    t.step('read the workbook');
    await page.evaluate(async () => {
      const { sheetBytes } = await import('/assets/sheet-file.mjs?v=2');
      const rows = [['Product', 'Ingredient', 'Quantity', 'Unit', 'Unit cost'], ['Smash test', 'Pain zz', 1, 'unité', 2], ['', 'Sauce zz', 30, 'g'],
        ['Tacos test XL', 'Tortilla zz', 1, 'unité'], ['Sauce zz', 'Mayo zz', 1, 'kg', 30]];
      const input = document.querySelector('[data-rxi-file]'), dt = new DataTransfer();
      dt.items.add(new File([await sheetBytes(rows, 'Recipes')], 'recipes.xlsx')); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForSelector('[data-rxi-dish]', { timeout: 15000 });
    const seen = await page.evaluate(() => ({ go: document.querySelector('[data-rxi-go]').textContent, missing: document.querySelectorAll('[data-rxi-stock]').length,
      first: [...document.querySelector('[data-rxi-dish]').options].map((o) => o.textContent)[1], wide: document.querySelector('.rxi').scrollWidth <= document.querySelector('.rxi').clientWidth,
      foot: (() => { const f = document.querySelector('[data-rxi-go]').getBoundingClientRect(); return f.bottom <= innerHeight && f.top > 0; })() }));
    assert.equal(seen.go, 'Enregistrer 2 recettes'); assert.equal(seen.missing, 3); assert.equal(seen.first, 'Blue Tacos test', 'the closest dish first');
    assert.ok(seen.wide && seen.foot, 'fits, and the save button stays in view');
    t.step('match the unknown dish, save');
    await page.evaluate(() => { const s = document.querySelector('[data-rxi-dish]'); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true })); });
    assert.equal(await page.$eval('[data-rxi-go]', (b) => b.textContent), 'Enregistrer 3 recettes');
    if (process.env.KIWI_SHOT) await page.screenshot({ path: process.env.KIWI_SHOT + '-review.png' });
    await click('[data-rxi-go]');
    await page.waitForFunction(() => !document.querySelector('.rxi'), { timeout: 15000 });
    const saved = await page.evaluate(() => {
      const R = window.KiwiRestaurantRecipes, items = window.KiwiMenuStore.items(), of = (n) => items.find((x) => x.name === n), smash = of('Smash test'), m = R.metrics(smash, R.get(smash.id));
      return { preps: R.preps().filter((p) => p.itemName === 'Sauce zz').length, cost: [m.costComplete, m.theoreticalCost], tacos: R.get(of('Blue Tacos test').id).ingredients.length,
        tortilla: R.inventory().filter((x) => x.name === 'Tortilla zz').map((x) => [x.unit, x.costPerUnit, x.currentStock]) };
    });
    assert.equal(saved.preps, 1); assert.deepEqual(saved.cost, [true, 2.9], '2 + 0,030 × 30'); assert.equal(saved.tacos, 1);
    assert.deepEqual(saved.tortilla, [['unité', null, 0]], 'no price in the file: none invented');

  });
} finally {
  await h.close();
  await h.S.finish();
}
