#!/usr/bin/env node
// Someone types a name in a search field, at the speed of a hand. The new dashboard draws today's page again while they
// type: the field was taken out of the page after the first letter (Menu kept « t » of « tajine »), jumped from the tools
// into the head of the list, or slid because the page above it became shorter; and a page that finished arriving took the
// cursor for its title. What is typed lands whole, the cursor
// stays, the field does not move, and the page takes its own height back once nothing is looked for.
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'sky-typing' });

await shop.S.run('letters land whole and the field stays', async (t) => {
  const { page, errors } = await shop.dashboard(t, 'desktop', { lang: 'fr', storage: { kiwiSky: '1' } });
  await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyTrip, { timeout: 25000 });
  const open = async (id) => {
    await page.evaluate((x) => document.querySelector(`.sidebar nav :is([data-nav="${x}"],[data-action="${x}"],[data-action="nav-${x}"])`).click(), id);
    await page.waitForFunction((x) => { const e = document.querySelector(`.sk-own.is[data-own="${x}"]`); return window.KiwiSkyTrip.page === x && e && e.innerText.length > 80; }, { timeout: 20000 }, id); await sleep(900);
  };
  const field = (id) => page.evaluateHandle((x) => [...document.querySelectorAll(`.sk-own.is[data-own="${x}"] input`)].find((e) => e.checkVisibility() && /text|search/.test(e.type)), id);
  const state = (id) => page.evaluate((x) => { const f = document.activeElement, r = f.getBoundingClientRect(), own = document.querySelector(`.sk-own.is[data-own="${x}"]`); return { at: [r.left, r.top, r.width].map(Math.round).join(), v: f.value, mine: own.contains(f) && f.matches('input'), caret: f.selectionStart }; }, id);
  const settled = (id) => page.waitForFunction((x) => { const f = [...document.querySelectorAll(`.sk-own.is[data-own="${x}"] input`)].find((e) => e.checkVisibility() && /text|search/.test(e.type)); const y = f && Math.round(f.getBoundingClientRect().top), was = window.__y; window.__y = y; return y !== undefined && y === was; }, { timeout: 8000, polling: 250 }, id);
  /* one letter each 110 ms, longer than the page waits before it draws itself again */
  async function types(id, word, found) {
    const f = await field(id); await f.evaluate((e) => e.scrollIntoView({ block: 'center' })); await settled(id); await f.click(); await sleep(150); const from = await state(id); assert.equal(from.mine, true, id + ': the field has the cursor');
    for (const [i, c] of [...word].entries()) { await page.keyboard.type(c); await sleep(110); const s = await state(id); assert.equal(s.mine, true, `${id}: the cursor left after « ${word.slice(0, i + 1)} »`); assert.equal(s.v, word.slice(0, i + 1), id + ': a letter was lost'); assert.equal(s.caret, i + 1, id + ': the cursor moved in the word'); assert.equal(s.at, from.at, `${id}: the field moved after « ${word.slice(0, i + 1)} »`); }
    await page.waitForFunction(found[0], { timeout: 8000 }, ...found.slice(1)); assert.equal((await state(id)).at, from.at, id + ': the field moved once the list was found');
  }
  const clear = async (id) => { for (let n = (await state(id)).v.length; n; n--) await page.keyboard.press('Backspace'); await page.waitForFunction((x) => !document.querySelector(`.sk-own.is[data-own="${x}"] .lv`).style.minHeight, { timeout: 8000 }, id); };
  const cards = (n) => [(x) => document.querySelectorAll('.sk-own.is[data-own="menu"] .pg-dishes article').length === x, n];

  t.step('Menu: the dishes found are the same cards, in the same place'); await open('menu'); await types('menu', 'tajine', cards(1));
  assert.equal(await page.evaluate(() => { const b = document.querySelector('.sk-own.is[data-own="menu"] .lv-main'); return !!b && b.contains(document.activeElement); }), true, 'the field left the tools'); await clear('menu'); await page.waitForFunction(() => document.querySelectorAll('.sk-own.is[data-own="menu"] .pg-dishes article').length > 5, { timeout: 8000 });
  t.step('Menu: nothing found is said without moving anything'); await types('menu', 'zzz', [() => /Aucun article ne correspond/.test(document.querySelector('.sk-own.is[data-own="menu"]').innerText)]); await clear('menu');

  t.step('Équipe: who is on duty stays said while a name is looked for'); await open('equipe'); const faces = () => page.evaluate(() => document.querySelectorAll('.sk-own.is[data-own="equipe"] .pg-faces button').length), on = await faces(); assert.ok(on > 0, 'someone is on duty');
  await types('equipe', 'zzz', [() => !document.querySelector('.sk-own.is[data-own="equipe"] .pg-team')]); assert.equal(await faces(), on); await clear('equipe');

  t.step('Clients: a name at the speed of a hand'); await open('clients-directory');
  await page.evaluate(() => { const L = Array.from({ length: 300 }, (_, i) => ({ id: 'x' + i, name: `Cliente ${String(i).padStart(4, '0')}`, phone: '06' + (10000000 + i), email: '', city: 'Casablanca', visits: 1 + i % 40, spend: 40 + i, points: 0, stamps: 0, lastSeen: Date.now() - (i % 200) * 864e5, firstSeen: Date.now() - 3e10, history: [] })); Object.assign(window.KiwiClients, { list: () => L, count: () => L.length, hasBook: () => true, get: (id) => L.find((c) => c.id === id) }); });
  await open('stock'); await open('clients-directory'); await page.waitForFunction(() => document.querySelectorAll('.sk-own.is[data-own="clients-directory"] .lv-tr0').length > 20, { timeout: 15000 }); const round = () => page.evaluate(() => document.querySelectorAll('.sk-own.is[data-own="clients-directory"] .pg-pack>*').length), many = await round(); assert.ok(many > 2, 'the circles are there');
  await types('clients-directory', 'Cliente 0003', [() => document.querySelectorAll('.sk-own.is[data-own="clients-directory"] .lv-tr0').length === 1]); assert.equal(await round(), many, 'the circles are those of everybody'); await clear('clients-directory');

  t.step('a hand faster than the page: the title does not take the cursor from who types already');
  for (const id of ['transactions', 'equipe', 'menu', 'clients-directory']) {
    await page.evaluate((x) => document.querySelector(`.sidebar nav :is([data-nav="${x}"],[data-action="${x}"],[data-action="nav-${x}"])`).click(), id);
    const f = await page.waitForFunction((x) => { const e = document.querySelector(`.sk-own.is[data-own="${x}"]`); return e && [...e.querySelectorAll('input')].find((i) => i.checkVisibility({ visibilityProperty: true }) && /text|search/.test(i.type)); }, { timeout: 15000, polling: 20 }, id);
    await f.focus(); for (const c of 'abcdefgh') { await page.keyboard.type(c); await sleep(110); } await sleep(700); const s = await state(id); assert.equal(s.mine, true, id + ': the cursor was taken away'); assert.equal(s.v, 'abcdefgh', id + ': letters were lost'); for (let n = 8; n; n--) await page.keyboard.press('Backspace');
  }
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector('.sidebar nav [data-nav="reservations"],.sidebar nav [data-action="reservations"],.sidebar nav [data-action="nav-reservations"]').click(); }); await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'sk-h1', { timeout: 15000 });

  t.step('a window: a nought waits to be replaced'); await open('menu'); await page.evaluate(() => [...document.querySelectorAll('.sk-own.is[data-own="menu"] .lv-top button')].find((b) => /Nouvel article/.test(b.textContent)).click());
  const price = await page.waitForFunction(() => [...document.querySelectorAll('.pp input')].find((e) => e.checkVisibility() && e.value === '0'), { timeout: 10000 }); await sleep(800); await price.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(500); await price.click(); await page.keyboard.type('27', { delay: 110 }); assert.equal(await price.evaluate((e) => e.value), '27');
  assert.deepEqual(errors, []);
});
await shop.S.finish();
