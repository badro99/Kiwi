#!/usr/bin/env node
/* Le tableau de bord d'un restaurant qui livre beaucoup (Jon's Burgers, 28 décembre 2026 : « it is slow also in my laptop »).
 *
 *   node tools/dashboard-delivery-reads-browser-test.mjs
 *
 * Chaque vente payée par une plateforme demande son jour de versement, et chaque demande relisait et redécodait tous
 * les réglages de livraison : 43 668 lectures et six secondes figées pour passer à « 30 jours » avec 2 550 ventes.
 * On compte les lectures, pas les secondes : le compte est le même sur toute machine. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const w = await openShop({ type: 'restaurant', name: 'dashboard-delivery-reads' }), now = Date.now(), DAY = 864e5;
const add = w.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel, received_ts) VALUES (?, ?, 50, 5000, ?, ?, ?, ?, ?, ?, ?)');
for (let i = 0; i < 900; i++) {
  const glovo = i % 3 === 0, ts = now - Math.floor(i / 40) * DAY - (i % 40) * 6e5 - 6e5;
  add.run('s' + i, w.merchant, glovo ? 'platform' : 'cash', (glovo ? 'Glovo #' : 'Sur place #') + i, 'R' + i, ts, JSON.stringify([{ n: 'Tacos', q: 1, t: 50, c: 'Tacos', bn: 'Tacos', i: 'it_1', u: '50' }]), glovo ? 'glovo' : 'surplace', ts);
}
w.doc('delivery', { v: 1, platforms: { glovo: { on: true, at: now - 60 * DAY, payH: [{ at: now - 60 * DAY, days: [1, 15] }] } }, house: { on: false, at: now }, updatedAt: now, choices: {},
  prices: Object.fromEntries(Array.from({ length: 80 }, (_, i) => ['it_' + i, { by: { glovo: 55 }, at: now }])) });

try {
  await w.S.run('changer de période ne relit pas les réglages de livraison pour chaque vente', async (t) => {
    const d = await w.dashboard(t, 'laptop');
    await d.until(() => window.KiwiDeliveryPay && window.KiwiDeliveryPay.payoutOf('glovo', Date.now()), null, 20000); await sleep(1500);
    await d.page.evaluate(() => { window.__reads = 0; const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { if (/^kiwi:delivery:/.test(k)) window.__reads++; return get.apply(this, arguments); }; });
    for (const period of ['^30 ?j', '^7 ?j']) {
      await d.page.evaluate(() => { window.__reads = 0; }); await d.hit(period); await sleep(2500);
      const n = await d.page.evaluate(() => window.__reads); assert.ok(n <= 200, `« ${period} » : ${n} lectures des réglages, 200 au plus`);
    }
    t.step('et les réponses restent justes');
    const days = await d.page.evaluate(() => { const D = window.KiwiDelivery, at = Date.now(), day = (ts) => new Date(ts).getDate(); return [day(D.pay.payoutOf('glovo', at)), D.isChannel('glovo'), D.isChannel('surplace')]; });
    assert.ok([1, 15].includes(days[0]), 'le versement tombe le 1er ou le 15'); assert.deepEqual(days.slice(1), [true, false]);
    assert.deepEqual(d.errors, []);
  });
} finally { await w.stop(); }
w.S.finish();
