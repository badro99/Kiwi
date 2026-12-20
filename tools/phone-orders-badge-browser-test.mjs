/* The « Commandes » badge of the phone bar says what the sidebar says, all day.
 *
 * It was copied when the store changed, sometimes before the count was known:
 * the demo showed 182 on a day of 96 orders (20 Dec 2026). Real shops followed
 * their sales already. The demo dashboard is opened on a phone, then the sidebar
 * count moves. */
import assert from 'node:assert/strict';
import { serve, launch, cells, openCell, ROOT } from './css-screens.mjs';

const browser = await launch(), server = await serve(ROOT);
let checks = 0;
const same = (a, b, why) => { assert.deepEqual(a, b, why); checks++; };
try {
  const { page } = await openCell(browser, server.base, cells(/^dash-home-light-phone$/)[0]);
  const read = () => page.evaluate(() => {
    const badge = document.querySelector('[data-kw-badge]');
    return { badge: badge.textContent, shown: !badge.hidden && badge.getBoundingClientRect().width > 0, menu: document.querySelector('.sidebar a[data-nav="transactions"] .count').textContent.trim() };
  });
  const move = (text) => page.evaluate((t) => new Promise((done) => {
    document.querySelector('.sidebar a[data-nav="transactions"] .count').textContent = t;
    setTimeout(done, 0);
  }), text);
  const start = await read();
  same([start.badge, start.shown], [start.menu, true], 'after startup the badge shows the sidebar count');
  await move('7001');
  same(await read(), { badge: '7001', shown: true, menu: '7001' }, 'a new order moves the badge at once');
  await move('');
  same((await read()).shown, false, 'no count, no badge');
  await move('3');
  same(await read(), { badge: '3', shown: true, menu: '3' }, 'and it comes back');
  same(page.__errors, [], 'no page error');
} finally { await browser.close(); server.close(); }
console.log(`phone-orders-badge: ${checks} controls passed`);
