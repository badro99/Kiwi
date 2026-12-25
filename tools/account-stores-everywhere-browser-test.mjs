#!/usr/bin/env node
/* account-stores-everywhere-browser-test · the counter tablet that knew one shop.
 * Real Chromium, real dashboard, invented owner (no request leaves the machine).
 * Browse, 24 Dec 2026: the switcher showed « Browse » and « Ajouter un
 * établissement », never Sweet Browse. Held here: the second shop is listed, a
 * tap opens it, and a second read of the account does not list it twice.
 *   node tools/account-stores-everywhere-browser-test.mjs   (KIWI_STORES_SHOT=<file.png> keeps a picture)
 * The rule itself: account-stores-everywhere-test.mjs. */
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { harness, realPage, sleep } from './surface-matrix-lib.mjs';

const h = await harness('account-stores-everywhere');
const S = h.S;
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };
const OWNER = String(randomInt(1000, 10000));
const FIRST = { id: 'vfirst', slug: 'matrix-one', name: 'Matrix One', fullDisplay: 'Matrix One', location: '', type: 'restaurant', subtype: 'restaurant', profileInfo: null, siblings: '', status: 'En service', ice: '·', txCount: 0, staffCount: 0, custom: true, hours: '', methods: '', goal: 0 };

await S.run('a device that knows one shop lists and opens the second', async (t) => {
  const stores = [{ merchant: 'matrix-one', name: 'Matrix One', type: 'restaurant', city: '', pending: false }, { merchant: 'matrix-two', name: 'Matrix Two', type: 'restaurant', city: 'Casablanca', pending: false }];
  const config = (req) => { const two = new URL(req.url()).searchParams.get('merchant') === 'matrix-two'; return { status: 200, body: { name: two ? 'Matrix Two' : 'Matrix One', type: 'restaurant', plan: 'ultra', planExplicit: true, features: {}, pins: [{ name: 'TEST KIWI', role: 'owner' }] } }; };
  const { ctx, page } = await realPage(h, 'fr', 'desktop', {
    'GET /api/me': { authenticated: true, onboarded: true, name: 'TEST KIWI', business: 'Matrix One', email: 'owner@example.test', type: 'restaurant', stores },
    'GET /api/config': config,
    'POST /api/pin/verify': (req) => ({ status: JSON.parse(req.postData()).pin === OWNER ? 200 : 401, body: { ok: true, staff: { id: 'st_owner', name: 'TEST KIWI', role: 'owner' }, merchant: 'matrix-one' } }),
    'GET /api/store': { body: { rev: 0, data: null } },
  }, { kiwiCustomVenues: JSON.stringify([FIRST]), kiwiVenue: 'vfirst', kiwiOnboarded: '1', kiwiAccountKey: 'owner@example.test', kiwiLiveMerchant: 'matrix-one' });
  t.defer(() => ctx.close()); t.watch(page);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  // coverage: surface=dashboard locale=fr viewport=desktop
  await page.goto(h.base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 30000 });
  await sleep(600);
  await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
  for (const d of OWNER) { await page.keyboard.press(d); await sleep(60); }
  await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none' || l.hidden; }, { timeout: 15000 });
  await sleep(2600);
  const name = () => page.$eval('[data-loc-name]', (e) => e.textContent.trim());
  const rows = () => page.$$eval('[data-venue-dropdown] .venue-row-name', (els) => els.map((e) => e.textContent.trim()));
  check(/^Matrix One/.test(await name()), 'the dashboard stays on the shop it was on');
  t.step('open the switcher');
  await page.click('.loc-switch');
  await page.waitForSelector('[data-venue-dropdown].open', { timeout: 5000 });
  const listed = await rows();
  check(listed.join('|') === 'Matrix One|Matrix Two', `the switcher lists both shops (${listed.join(', ')})`);
  if (process.env.KIWI_STORES_SHOT) { await sleep(400); await page.screenshot({ path: process.env.KIWI_STORES_SHOT, clip: { x: 0, y: 0, width: 620, height: 620 } }); }
  t.step('tap the second shop');
  await page.click('[data-venue-dropdown] [data-venue="v-matrix-two"]');
  await page.waitForFunction(() => /^Matrix Two/.test(document.querySelector('[data-loc-name]').textContent.trim()), { timeout: 10000 });
  check(true, 'one tap opens the second shop');
  t.step('read the account again');
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('kiwi-paired')));
  await sleep(1500);
  const again = await rows(), disk = await page.evaluate(() => JSON.parse(localStorage.getItem('kiwiCustomVenues')).map((v) => v.id + ':' + v.slug));
  check(again.length === 2 && disk.join('|') === 'vfirst:matrix-one|v-matrix-two:matrix-two', `never twice, and kept on the device (${disk.join(', ')})`);
  check(/^Matrix Two/.test(await name()), 'and the second shop stays open');
  check(!errors.length, 'no page error' + (errors.length ? ' · ' + errors.join(' | ') : ''));
});

await h.close();
await S.finish();
