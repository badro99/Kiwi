#!/usr/bin/env node
/* Une remise qui arrive pendant que « Diviser » est ouvert (Jon's Burgers, 27 décembre 2026, filmé à la caisse).
 *
 *   node tools/split-discount-lands-browser-test.mjs
 *
 * Un gérant en poste ne tape pas de code : la remise attend la réponse du serveur. Le panneau se fermait aussitôt,
 * sans rien dire ; le caissier ouvrait « Diviser », la remise arrivait, le partage gardait l'ancien total et
 * « Encaisser la part 1 » plantait à chaque toucher (« null is not an object, splitState.flow.parts »).
 * Rejoué avec de vrais touchers, la vraie pile, et la réponse du serveur retenue le temps qu'il faut. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'split-discount-lands' });
shop.doc('discountpolicy', { percentages: [20, 100], presets: [{ name: 'Friends', pct: 20 }, { name: 'Jihad', pct: 100 }] });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f\u2066-\u2069]+/g, ' ').trim();
const DISHES = ['p_kefta', 'b_the', 'e_harira'];   // 68 + 15 + 25 = 108, 86,40 après 20 %

let one = null;
const openTill = async (t) => {
  if (one) { t.watch(one.page); return one; }
  const d = one = await shop.till(null, 'tablet', { printer: true }); t.watch(d.page);
  await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]' });
  await d.until(() => !document.querySelector('k-cash-count')); await sleep(900);
  /* la réponse du serveur à une demande de remise attend __answer() */
  await d.page.evaluate(() => {
    const real = window.fetch; let go = null;
    window.__asked = 0; window.__answer = () => { const g = go; go = null; if (g) g(); };
    window.fetch = function (u, o) {
      if (!/\/api\/pin\/verify/.test(String((u && u.url) || u)) || !/discount/.test(String(o && o.body))) return real.apply(this, arguments);
      window.__asked++; const args = arguments;
      return new Promise((r) => { go = r; }).then(() => real.apply(window, args));
    };
  });
  return d;
};
const order = async (d) => {
  await d.hit('^À emporter'); await sleep(400); if (!(await d.see('#vrap-new-order'))) { await d.hit('^Commandes à emporter$'); await sleep(400); }
  await d.tap('#vrap-new-order'); for (const id of DISHES) await d.hit('.', { sel: `[data-item=${id}]` });
};
const pane = (d, tag) => d.page.evaluate((x) => { const e = document.querySelector(x); return e && !e.hidden && e.getBoundingClientRect().width ? e.shadowRoot.querySelector('div').innerText : ''; }, tag).then(flat);
const discount = async (d, name = 'Friends') => { const n = await d.page.evaluate(() => window.__asked); await d.hit('^Remise'); await d.hit('^' + name); await d.hit('^Appliquer'); assert.ok(await d.until((k) => window.__asked > k, n), 'le serveur est interrogé, sans pavé'); };
/* le panneau de la remise attend encore : on en sort par sa flèche (avant le correctif il s'était déjà fermé) */
const leave = async (d) => { if (await pane(d, 'k-discount')) await d.tap('k-discount >>> [data-w=leave]'); };
const give = async (d, rows) => { for (const [i, share] of rows) await d.tap(`k-split >>> .it:nth-child(${i + 1}) button`, { text: `^${share}$`, after: 120 }); };
const share = async (d, n) => { await d.tap('k-split >>> [data-share="' + (n - 1) + '"]'); await d.hit('^Encaisser la part ' + n); };
const cash = async (d) => { await d.hit('.', { sel: '[data-method=cash]' }); await d.hit('^Exact$'); await d.hit('.', { sel: '[data-w=confirm]' }); await sleep(1700); };
const sales = () => shop.sql('SELECT amount_cents c FROM sales ORDER BY ts').map((r) => r.c);
const settles = async (want, why) => { for (let i = 0; i < 60 && JSON.stringify(sales()) !== JSON.stringify(want); i++) await sleep(150); assert.deepEqual(sales(), want, why); };
const clean = (d) => assert.deepEqual(d.errors.splice(0), [], 'aucune erreur sur la caisse');

try {
  await shop.S.run('la remise attend le serveur : le panneau reste, son bouton tourne, puis l’addition baisse', async (t) => {
    const d = await openTill(t); await order(d); await discount(d);
    assert.match(await pane(d, 'k-discount'), /Remise/, 'le panneau ne disparaît plus sans un mot');
    assert.equal(await d.page.evaluate(() => document.querySelector('k-discount').shadowRoot.querySelector('[data-w=apply]').getAttribute('aria-busy')), 'true');
    await d.page.evaluate(() => window.__answer());
    assert.ok(await d.until(() => document.querySelector('k-discount').hidden && currentTotal() === 86.4), 'acceptée, elle est sur l’addition'); clean(d);
  });

  await shop.S.run('arrivée pendant le partage par article : les plats restent donnés, chaque part suit, tout s’encaisse', async (t) => {
    const d = await openTill(t); await d.page.evaluate(() => { currentOrder().setDiscount(null); renderCart(); });
    await discount(d); await leave(d);
    await d.hit('^Diviser'); await d.hit('^Par article$'); await give(d, [[0, 2], [1, 1], [2, 2]]);
    assert.match(await pane(d, 'k-split'), /108,00 MAD .*Part 1 · 15,00 MAD Part 2 · 93,00 MAD/);
    await d.page.evaluate(() => window.__answer());
    assert.ok(await d.until(() => /86,40/.test(document.querySelector('k-split').shadowRoot.querySelector('.ti').innerText)), 'le partage prend le nouveau total');
    assert.match(await pane(d, 'k-split'), /86,40 MAD .*Part 1 · 12,00 MAD Part 2 · 74,40 MAD/, 'les plats restent à leur part');
    await share(d, 1); assert.match(await pane(d, 'k-pay'), /12,00/); clean(d); await cash(d);
    await share(d, 2); await cash(d); await settles([1200, 7440], '12,00 + 74,40 = 86,40'); clean(d);
  });

  await shop.S.run('arrivée sur un partage déjà enregistré : aucune part ne garde l’ancien prix', async (t) => {
    const d = await openTill(t); await order(d); await discount(d); await leave(d);
    await d.hit('^Diviser'); await d.hit('^Enregistrer le partage'); assert.match(await pane(d, 'k-split'), /Part 1 · 54,00 MAD/);
    await d.page.evaluate(() => window.__answer());
    assert.ok(await d.until(() => /43,20/.test(document.querySelector('k-split').shadowRoot.querySelector('.sh').innerText)));
    await share(d, 1); await cash(d); await share(d, 2); await cash(d); await settles([1200, 7440, 4320, 4320], 'deux parts de 43,20'); clean(d);
  });

  await shop.S.run('à une table aussi : la remise arrive pendant le partage, les deux parts suivent', async (t) => {
    const d = await openTill(t), n = sales().length;
    await d.hit('^Salle'); await sleep(500); await d.hit('.', { sel: '[data-table="4"]' }); await sleep(400);
    if (await d.see('#new-table-modal.is-open')) await d.hit('^Ouvrir');
    for (const id of DISHES) await d.hit('.', { sel: `[data-item=${id}]` });
    await d.hit('^Envoyer en cuisine'); await sleep(900); if (!(await d.page.evaluate(() => selectedId))) await d.hit('.', { sel: '[data-table="4"]' });
    await discount(d); await leave(d);
    await d.hit('^Diviser'); await d.hit('^Par article$'); await give(d, [[0, 2], [1, 1], [2, 2]]);
    await d.page.evaluate(() => window.__answer());
    assert.ok(await d.until(() => /86,40/.test(document.querySelector('k-split').shadowRoot.querySelector('.ti').innerText)), 'le partage de la table prend le nouveau total');
    await share(d, 1); await cash(d); await share(d, 2); await cash(d);
    for (let i = 0; i < 60 && sales().length < n + 2; i++) await sleep(150);
    assert.deepEqual(sales().slice(n).sort((x, y) => x - y), [1200, 7440]); clean(d);
  });

  await shop.S.run('tout est offert pendant le partage : il se ferme, l’addition le dit', async (t) => {
    const d = await openTill(t); await order(d); await discount(d, 'Jihad'); await leave(d);
    await d.hit('^Diviser'); await d.page.evaluate(() => window.__answer());
    assert.ok(await d.until(() => document.querySelector('k-split').hidden && currentTotal() === 0)); clean(d);
  });
} finally { await shop.stop(); }
shop.S.finish();
