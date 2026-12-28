#!/usr/bin/env node
/* La passation change vraiment la personne à la caisse (Jon's Burgers, 28 décembre 2026).
 *
 *   node tools/handover-identity-browser-test.mjs
 *
 * « On a changé la caisse entre moi et le chef, et après je l'ai retrouvée au nom du chef, sans qu'on tape de code. »
 * La passation demandait bien le code de l'arrivant, mais ne changeait que le nom à l'écran : les ventes restaient au
 * sortant (26 et 27 décembre : toute la soirée), et son nom revenait au premier rafraîchissement.
 * Rejoué avec de vrais touchers, deux vrais codes, et la base relue. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'handover-identity' });
const seller = () => shop.sql('SELECT seller_id s, seller_name n FROM sales ORDER BY ts DESC LIMIT 1')[0];
const count = () => shop.sql('SELECT count(*) n FROM sales')[0].n;
const events = () => shop.sql("SELECT event_type e, actor_id a, counterparty_actor_id c FROM cash_session_events WHERE event_type <> 'movement' ORDER BY occurred_ts");
const sell = async (d) => {
  const n = count(); await d.hit('^À emporter'); await sleep(400); if (await d.see('#vrap-new-order')) await d.tap('#vrap-new-order');
  await d.hit('.', { sel: '[data-item=b_the]' }); await d.hit('^Encaisser'); await d.hit('.', { sel: '[data-method=cash]' }); await d.hit('^Exact$'); await d.hit('.', { sel: '[data-w=confirm]' });
  for (let i = 0; i < 60 && count() === n; i++) await sleep(150); assert.equal(count(), n + 1, 'la vente est au serveur'); await sleep(1500);
};
/* le pavé d'accord (pas le verrou de la caisse) */
const PAD = 'k-sheet[data-till-pin] k-pin-pad';
const padUp = (d) => d.until((s) => !!document.querySelector(s), PAD);
const code = async (d, digits) => { assert.ok(await padUp(d), 'le pavé s’ouvre'); await sleep(500); for (const c of digits) await d.tap(`${PAD} >>> [data-key="${c}"]`, { after: 90 }); };
const shown = (d) => d.page.evaluate(() => [currentCashier.name, window.KiwiStaff && window.KiwiStaff.name]);

try {
  await shop.S.run('le gérant passe la caisse à Sara : ses ventes, son nom, et rien ne revient en arrière', async (t) => {
    const d = await shop.till(t, 'tablet', { who: 'manager', printer: true });
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(900);
    await sell(d); assert.match(seller().n, /^Karim/); const karim = seller().s;

    t.step('la passation, comptée deux fois, confirmée par le code de Sara');
    await d.hit('^Plus$'); await d.hit('Passation|Fin de poste|Fin de service', { after: 700 });
    await d.write('#ho-count', '515'); await d.tap('#ho-count-next');
    await d.tap('[data-ho-cashier]', { text: 'Sara Test' }); await d.write('#ho-verify', '515'); await d.tap('#ho-verify-confirm');
    await code(d, shop.codes.cashier);
    assert.ok(await d.until(() => !document.querySelector('#ho-step-done').hidden), 'la passation est enregistrée');
    assert.deepEqual(await shown(d), ['Sara Test', 'Sara Test']);
    await d.tap('#ho-done-close'); await sleep(500);

    t.step('un rafraîchissement de la caisse ne rend pas la place au gérant');
    await d.page.evaluate(() => { document.dispatchEvent(new CustomEvent('kiwi-paired')); document.dispatchEvent(new CustomEvent('kiwi-config')); }); await sleep(600);
    assert.deepEqual(await shown(d), ['Sara Test', 'Sara Test']);
    await sell(d); assert.match(seller().n, /^Sara/, 'la vente est à Sara'); assert.notEqual(seller().s, karim);

    t.step('le droit du gérant ne reste pas derrière lui : la remise demande un code');
    await d.hit('^À emporter'); await sleep(400); if (await d.see('#vrap-new-order')) await d.tap('#vrap-new-order');
    await d.hit('.', { sel: '[data-item=p_kefta]' }); await d.hit('^Remise'); await d.hit('^20', { sel: '[data-chip],button' }); await d.hit('^Autre$|^Geste commercial$', { sel: '[data-chip],button' }); await d.hit('^Appliquer');
    assert.ok(await padUp(d), 'le pavé du responsable s’ouvre'); assert.equal(await d.page.evaluate(() => vrapDiscount), null);

    const log = events(); assert.deepEqual(log.map((e) => e.e), ['open', 'handover']); assert.notEqual(log[1].a, log[1].c, 'du sortant vers l’arrivante');
    assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); }
shop.S.finish();
