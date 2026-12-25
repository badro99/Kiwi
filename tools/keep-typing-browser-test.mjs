#!/usr/bin/env node
/* Le curseur survit au repeint de la page (assets/keep-typing.js).
 *
 * Vu le 24 décembre 2026 : l'Inventaire du tableau de bord se redessine à chaque
 * vente qui arrive, et le curseur sortait de la recherche ; les lettres suivantes
 * étaient perdues. Avec la ligne directe, cela arrivait à chaque vente.
 *
 * Tenu ici, avec de vraies touches dans Chromium :
 *   1 · sur une page nue, toutes les façons de se redessiner, et celles où il ne
 *       faut RIEN faire (Entrée, toucher ailleurs, champ vidé, mot de passe) ;
 *   2 · le vrai tableau de bord, la vraie page Inventaire, un vrai changement du
 *       catalogue pendant la frappe. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { harness, dashboardWalker, root, sleep } from './surface-matrix-lib.mjs';

const h = await harness('keep-typing');
const FILE = path.join(root, 'assets/keep-typing.js');

/* Où est le curseur, et qu'y a-t-il dans le champ ? */
const state = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a && /^(INPUT|TEXTAREA)$/.test(a.tagName) ? { in: a.dataset.f || a.id || a.name, text: a.value } : { in: '', text: '' };
});

try {
  await h.S.run('a bare page: every way of redrawing, and every case to leave alone', async (t) => {
    const ctx = await h.browser.createBrowserContext(); t.defer(() => ctx.close());
    const page = await ctx.newPage(); t.watch(page);
    await page.setContent('<!doctype html><button id="out">outside</button><div class="container"></div>');
    await page.evaluate(() => {
      const box = document.querySelector('.container');
      window.saved = { q: '', note: 'bonjour', qty: '', pass: '' };
      window.draw = (extra = '') => { box.innerHTML = `<div class="page"><h1>Page</h1>
        <input type="search" data-f="q" value="${window.saved.q}"><textarea data-f="note">${window.saved.note}</textarea>
        <input type="number" data-f="qty" value="${window.saved.qty}"><input type="password" data-f="pass" value="${window.saved.pass}">
        <input data-row value="${window.saved.r0 || ''}"><input data-row value="${window.saved.r1 || ''}"><button data-f="go">Go</button>${extra}</div>`; };
      box.addEventListener('input', (e) => { const k = e.target.dataset.f; if (k) window.saved[k] = k === 'q' ? e.target.value.trim() : e.target.value;
        else window.saved['r' + [...document.querySelectorAll('[data-row]')].indexOf(e.target)] = e.target.value; });
      window.draw();
    });
    await page.addScriptTag({ path: FILE });
    const click = (f) => page.click(`[data-f="${f}"]`);

    t.step('a page that redraws itself gives the cursor back, in the middle of a word too');
    await click('q'); await page.keyboard.type('chemse');
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
    await page.evaluate(() => window.draw()); await page.keyboard.type('i');
    assert.deepEqual(await state(page), { in: 'q', text: 'chemise' });

    t.step('the space a search does not store comes back');
    await page.keyboard.press('End'); await page.keyboard.type(' ');
    await page.evaluate(() => window.draw()); await page.keyboard.type('lin');
    assert.deepEqual(await state(page), { in: 'q', text: 'chemise lin' });

    t.step('several redraws in a row, and one in two steps');
    await page.evaluate(() => { window.draw(); window.draw(); }); await page.keyboard.type('s');
    await page.evaluate(() => { document.querySelector('.container').innerHTML = '<p>chargement</p>'; setTimeout(() => window.draw(), 300); });
    await sleep(500); await page.keyboard.type('!');
    assert.deepEqual(await state(page), { in: 'q', text: 'chemise lins!' });

    t.step('a text area, a number, and the second of two identical fields');
    await click('note'); await page.keyboard.press('End'); await page.keyboard.type(' a');
    await page.evaluate(() => window.draw()); await page.keyboard.press('Enter'); await page.keyboard.type('b');
    await page.evaluate(() => window.draw()); await page.keyboard.type('c');
    assert.deepEqual(await state(page), { in: 'note', text: 'bonjour a\nbc' });
    await click('qty'); await page.keyboard.type('12'); await page.evaluate(() => window.draw()); await page.keyboard.type('5');
    assert.deepEqual(await state(page), { in: 'qty', text: '125' });
    await page.evaluate(() => document.querySelectorAll('[data-row]')[1].focus()); await page.keyboard.type('se');
    await page.evaluate(() => window.draw()); await page.keyboard.type('c');
    assert.deepEqual(await page.$$eval('[data-row]', (l) => l.map((e) => e.value + (e === document.activeElement ? '|' : ''))), ['', 'sec|']);

    t.step('a field the page has emptied stays empty: a scanned code never comes back');
    await click('q'); await page.$eval('[data-f="q"]', (e) => e.select()); await page.keyboard.type('6111');
    await page.evaluate(() => { window.saved.q = ''; window.draw(); });
    assert.deepEqual(await state(page), { in: 'q', text: '' });

    t.step('Enter, Escape, Tab and a click elsewhere are gestures: the cursor is left alone');
    for (const key of ['Enter', 'Escape']) {
      await page.click('[data-row]'); await page.keyboard.type('x'); await page.keyboard.press(key);
      await page.evaluate(() => window.draw());
      assert.equal((await state(page)).in, '', key + ' then a redraw: nothing is focused by force');
    }
    await click('q'); await page.click('#out'); await page.evaluate(() => window.draw());
    assert.equal((await state(page)).in, '', 'a click outside then a redraw');
    await click('q'); await page.click('[data-f="go"]'); await page.evaluate(() => window.draw());
    assert.equal((await state(page)).in, '', 'a click on another control of the page then a redraw');

    t.step('Escape empties a search box and the cursor stays in it: still protected');
    await click('q'); await page.keyboard.type('abc'); await page.keyboard.press('Escape');
    await page.evaluate(() => window.draw()); await page.keyboard.type('new');
    assert.deepEqual(await state(page), { in: 'q', text: 'new' });

    t.step('a page that redraws because of the keystroke itself decides alone where the cursor goes');
    await page.evaluate(() => { window.once = (e) => { if (e.target.dataset.f === 'q') window.draw(); }; document.addEventListener('input', window.once); });
    await click('q'); await page.keyboard.press('End'); await page.keyboard.type('1');
    assert.equal((await state(page)).in, '', 'redrawn by its own input handler, and not focused by force');
    await page.evaluate(() => document.removeEventListener('input', window.once));

    t.step('typing again after Enter is protected again');
    await click('q'); await page.keyboard.press('Enter'); await page.keyboard.type('re');
    await page.evaluate(() => window.draw()); await page.keyboard.type('st');
    assert.ok((await state(page)).text.endsWith('rest'), 'typed after Enter');

    t.step('whoever takes the cursor on purpose keeps it');
    await click('q');
    await page.evaluate(() => { window.draw(); document.querySelector('[data-f="note"]').focus(); });
    await sleep(50);
    assert.equal((await state(page)).in, 'note', 'the page moved the cursor itself');

    t.step('a page that is gone for good: no other field is grabbed, now or later');
    await click('q');
    await page.evaluate(() => { document.querySelector('.container').innerHTML = '<input data-f="other">'; });
    await sleep(100); assert.equal((await state(page)).in, '', 'another page, another field');
    await sleep(1600); await page.evaluate(() => window.draw());
    assert.equal((await state(page)).in, '', 'the old page coming back much later does not take the cursor');

    t.step('never a password');
    await click('pass'); await page.keyboard.type('a'); await page.evaluate(() => window.draw());
    assert.equal((await state(page)).in, '', 'a password field is not followed');
  });

  await h.S.run('the real dashboard: a stock change while the owner types in Inventory', async (t) => {
    const { page } = await dashboardWalker(h).open(t, 'dashboard-transactions', 'fr', 'laptop');
    t.watch(page);
    const press = async (selector) => { await page.waitForSelector(selector, { timeout: 8000 }); await page.evaluate((s) => document.querySelector(s).click(), selector); };
    t.step('the demo boutique, its Inventory, and the first letters of a search');
    await press('[data-action="venue-toggle"]');
    await press('[data-action="venue-pick"][data-venue="maisonMansour"]');
    await press('[data-nav="inventory"]');
    const box = '.dash-genpage [data-bqx-search]';
    await page.waitForSelector(box, { visible: true, timeout: 20000 });
    await sleep(800);
    await page.click(box); await page.keyboard.type('che');
    t.step('the catalogue changes, as when a sale arrives: the page redraws');
    const redrawn = await page.evaluate((s) => {
      const old = document.querySelector(s), C = window.KiwiBoutiqueCatalog, p = C.listProducts()[0];
      C.updateProduct(p.id, { priceMAD: (Number(p.priceMAD) || 100) + 1 });
      return !old.isConnected;
    }, box);
    assert.equal(redrawn, true, 'the page really was redrawn, with a new search box');
    await page.keyboard.type('mise');
    assert.deepEqual(await page.$eval(box, (e) => ({ text: e.value, focused: document.activeElement === e })), { text: 'chemise', focused: true });
  });
} finally { await h.close(); await h.S.finish(); }
