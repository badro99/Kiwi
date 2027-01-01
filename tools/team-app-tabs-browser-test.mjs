#!/usr/bin/env node
/* App équipe · qui voit les tables et le menu (Jon's Burgers, 1 janv. 2027 : « only notifications and profile »).
 * La vraie page et les vraies routes (serveur-live-harness.mjs). Un cuisinier n'a que Notifications et Profil, et les
 * garde après chaque relecture du serveur (le bouton Menu revenait) ; un serveur garde tout ; avec « direction
 * seulement », un caissier de la Direction garde tout, un serveur ou un caissier hors direction non, serveur compris. */
import assert from 'node:assert/strict';
import { harness, chromium } from './serveur-live-harness.mjs';
import { suite } from './browser-trace.mjs';
import { employeeWorksFloor, floorLeadersOnly, leadsTheShop } from '../functions/auth/_floor.js';

assert.ok(floorLeadersOnly({}, 'jon-s-burgers-blue-tacos') && !floorLeadersOnly({}, 'browse'), 'on for Jon\'s Burgers, off elsewhere');
assert.ok(floorLeadersOnly({ floorLeaders: true }, 'browse') && !floorLeadersOnly({ floorLeaders: false }, 'jon-s-burgers-blue-tacos'), 'the switch decides first');
assert.deepEqual([['Caissier', 'Management'], ['Propriétaire', 'Direction'], ['Gérant', ''], ['Cuisinier', 'Cuisine'], ['Serveur', 'Salle'], ['', '']].map((x) => leadsTheShop(...x)), [true, true, true, false, false, false]);
assert.ok(!employeeWorksFloor('Cuisinier', 'Cuisine') && employeeWorksFloor('Caissier', 'Management'));

if (!chromium()) { console.log('○ skip: Chromium/puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const h = await harness({});
const S = suite('team-app-tabs', { browser: h.browser });
const SHOT = process.env.SHOT;
const as = (fn, department, features = {}) => {
  h.sql.prepare("UPDATE store_docs SET data=?, rev=rev+1 WHERE merchant=? AND feature='team'").run(JSON.stringify({ members: [{ id: 'w1', firstName: 'Salma', lastName: 'Test', function: fn, department }] }), h.merchant);
  h.sql.prepare('UPDATE merchant_config SET features=? WHERE merchant=?').run(JSON.stringify({ orderpro: true, ...features }), h.merchant);
};
const tabs = (page) => page.evaluate(() => [...document.querySelectorAll('.bt-btn')].filter((b) => b.getClientRects().length).map((b) => b.dataset.tab).join());
const open = (page) => page.evaluate(() => [...document.querySelectorAll('.tab')].filter((b) => b.getClientRects().length).map((b) => b.dataset.tab).join());
/* Deux relectures du serveur : c'est la première qui ramenait le bouton Menu. */
const again = async (page) => { for (let i = 0; i < 2; i++) { await page.evaluate(() => window.KiwiEmployeeLive.refresh()); await h.sleep(250); } };
const ALL = 'tables,menu,notifications,profil', TWO = 'notifications,profil';
for (const [who, fn, dept, features, want] of [
  ['a cook', 'Cuisinier', 'Cuisine', {}, TWO], ['a waiter', 'Serveur', 'Salle', {}, ALL], ['a cashier', 'Caissier', 'Caisse', {}, ALL],
  ['leaders only, a cashier of the Management', 'Caissier', 'Management', { floorLeaders: true }, ALL],
  ['leaders only, a cashier of the till', 'Caissier', 'Caisse', { floorLeaders: true }, TWO],
  ['leaders only, a cook', 'Cuisinier', 'Cuisine', { floorLeaders: true }, TWO],
]) {
  await S.run(who, async (t) => {
    as(fn, dept, features);
    const page = await h.openWaiter(t, { firstTable: want === ALL ? '4' : null });
    await again(page);
    assert.equal(await tabs(page), want, who);
    assert.equal(await open(page), want === ALL ? 'tables' : 'profil');
    const floor = await page.evaluate(() => (window.KiwiEmployeeLive.data().floor.tables || []).length);
    if (features.floorLeaders) assert.equal(floor > 0, want === ALL, 'the server keeps the floor to itself');
    if (SHOT) await page.screenshot({ path: `${SHOT}-${who.replace(/\W+/g, '-')}.png` });
    await page.close();
  });
}
await S.run('moved out of the Management while the app is open', async (t) => {
  as('Caissier', 'Management', { floorLeaders: true });
  const page = await h.openWaiter(t); assert.equal(await tabs(page), ALL);
  as('Caissier', 'Caisse', { floorLeaders: true });
  await page.waitForFunction(() => document.querySelector('.bt-btn[data-tab="tables"]').hidden, { timeout: 15000 });
  assert.deepEqual([await tabs(page), await open(page)], [TWO, 'profil']);
  await page.close();
});
await h.close();
process.exit(await S.finish({ exit: false }));
