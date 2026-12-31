#!/usr/bin/env node
/* Les dates limites, de la livraison à l'alerte : écrans réels, serveur réel.
 *
 *   node tools/stock-expiry-browser-test.mjs
 *
 * 28 décembre 2026 : deux kilos de poulet périmés, saisis avec leur date, et « Aucune alerte ». La liste
 * des lots demandait les articles à un registre qui n'en tient pas, et une commande reçue n'avait pas de
 * case pour la date. Ici : le patron reçoit une commande avec une date passée, la page Stock le dit, la
 * caisse aussi, et la caisse reçoit à son tour un lot qui se périme demain. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'stock-expiry' });
const iso = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
const put = async (d, sel, v) => { await d.page.$eval(sel, (e, x) => { e.focus(); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v); await sleep(150); };
const receipts = () => shop.sql("SELECT item_id, meta FROM inventory_movements WHERE merchant = ? AND reason = 'receipt' ORDER BY rowid", shop.merchant).map((r) => ({ item: r.item_id, until: (JSON.parse(r.meta || '{}') || {}).expiresAt || 0 }));
const wait = async (fn, ms = 12000) => { const t0 = Date.now(); while (!fn() && Date.now() - t0 < ms) await sleep(150); return fn(); };

try {
  await shop.S.run('une commande reçue porte sa date limite, et la page Stock la dit', async (t) => {
    const d = await shop.dashboard(t, 'laptop', { nav: 'stock' });
    assert.doesNotMatch(await d.text('.st-line'), /Périmé/, 'rien n’est périmé au départ');
    await d.tap('[data-action="stock-tab"][data-tab="orders"]');
    await d.tap('[data-action="stock-new-order"]');
    await put(d, '[data-or-sup]', 'Ferme Test'); await put(d, '[data-or-date]', iso(1));
    await put(d, '[data-or-row="i_poulet"] [data-or-qty]', '2'); await put(d, '[data-or-row="i_poulet"] [data-or-price]', '40');
    await d.tap('[data-or-save]');
    assert.ok(await d.until(() => /Ferme Test/.test(document.querySelector('[data-stock-po]')?.innerText || '')), 'la commande est écrite');
    await d.tap('[data-action="stock-po-sent"]'); await d.tap('[data-action="stock-po-receive"]');
    await put(d, '[data-po-dlc="0"]', iso(-1));
    if (process.env.SHOT) await d.page.screenshot({ path: process.env.SHOT + '-recevoir.png' });
    await d.tap('[data-po-go]', { after: 900 });
    assert.ok(await wait(() => receipts().some((r) => r.item === 'i_poulet' && r.until > 0)), 'le lot part au serveur avec sa date');
    await d.tap('[data-action="stock-tab"][data-tab="overview"]');
    assert.ok(await d.until(() => [...document.querySelectorAll('.st-line')].some((e) => /Poulet fermier/.test(e.innerText) && /Périmé/i.test(e.innerText))), 'la page Stock nomme le lot périmé : ' + await d.text('.st-line'));
    assert.doesNotMatch(await d.text('[data-zone="content"]'), /Aucune alerte/, 'et ne dit plus « Aucune alerte » juste en dessous');
    if (process.env.SHOT) await d.page.screenshot({ path: process.env.SHOT + '-stock.png' });
    assert.deepEqual(d.errors, []);
  });

  await shop.S.run('la caisse montre le même lot, et reçoit une date elle aussi', async (t) => {
    /* « Stock en photos » est un interrupteur du commerce ; la page d'avant reste celle des autres. */
    const row = shop.db.prepare('SELECT features FROM merchant_config WHERE merchant = ?').get(shop.merchant);
    shop.db.prepare('UPDATE merchant_config SET features = ? WHERE merchant = ?').run(JSON.stringify({ ...JSON.parse(row.features || '{}'), stockPictures: true }), shop.merchant);
    const d = await shop.till(t, 'tablet');
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]', after: 900 });
    const says = () => d.until(() => /Dates limites/.test(document.body.innerText) && /Poulet fermier[\s\S]{0,80}(Périmé|2 kg)/.test(document.body.innerText.slice(document.body.innerText.indexOf('Dates limites'))));
    await d.page.evaluate(() => window.__openStockClassic());
    assert.ok(await says(), 'la page Stock d’avant dit le lot à jeter');
    await d.page.evaluate(() => { window.closeStock(); });
    await d.until(() => typeof window.openStock === 'function'); await sleep(400);
    await d.page.evaluate(() => window.openStock());
    assert.ok(await d.until(() => !!document.querySelector('.skp.is-open')), 'le stock en photos s’ouvre');
    assert.ok(await says(), 'le stock en photos aussi');
    if (process.env.SHOT) await d.page.screenshot({ path: process.env.SHOT + '-caisse.png' });
    await d.tap('[data-skp="go-receive"]'); await d.tap('[data-skp="recv-free"]');
    await put(d, '[data-skp-q="free|i_lait"]', '3');
    await d.tap('[data-skp="free-next"]');
    await put(d, '[data-skp-dlc="0"]', iso(1));
    if (process.env.SHOT) await d.page.screenshot({ path: process.env.SHOT + '-caisse-recevoir.png' });
    await d.tap('[data-skp="to-prices"]'); await d.tap('[data-skp="price-same"]'); await d.tap('[data-skp="recv-ok"]', { after: 1200 });
    assert.ok(await wait(() => receipts().some((r) => r.item === 'i_lait' && r.until > Date.now())), 'le lait est au stock avec sa date');
    assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); }
process.exit(await shop.S.finish({ exit: false }));
