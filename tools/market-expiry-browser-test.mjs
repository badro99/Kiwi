#!/usr/bin/env node
/* Kiwi · market-expiry-browser-test · la date limite d'un supermarché, de la livraison au rayon.
 *
 * Le site le promet à l'épicerie (« Dates limites par lot, et les périmés repérés ») et rien ne permettait
 * d'écrire une date, ni à la caisse ni au tableau de bord (31 déc. 2026). Ici, de vrais appuis :
 *   · à la Réception, l'article scanné prend sa date ; validée, elle part au serveur avec le lot ;
 *   · la caisse le dit sur la ligne de l'article et le range sous « Dates limites » ;
 *   · le tableau de bord le montre dans Stock, avec ce qui reste ; une fois le stock vendu, il se tait.
 *   node tools/market-expiry-browser-test.mjs          (SHOT=préfixe pour les images) */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';
import { scannerBurst } from './scanner-burst.mjs';

const ean = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - (s % 10)) % 10); };
const YOG = ean('611100000301'), OIL = ean('611100000302');
const iso = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'market-expiry' });
const wait = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(250); } return false; };
const lots = () => shop.db.prepare("SELECT item_id AS item, qty_milli AS qty, meta FROM inventory_movements WHERE merchant = ? AND reason = 'receipt'").all(shop.merchant)
  .map((r) => ({ item: r.item, qty: +r.qty / 1000, until: +(JSON.parse(r.meta || '{}').expiresAt || 0) })).filter((r) => r.until);
const pic = async (d, n) => { if (process.env.SHOT) await d.page.screenshot({ path: `${process.env.SHOT}-${n}.png` }); };
let ids = null;
try {
  await shop.S.run('un lot reçu garde sa date, le tableau de bord le dit', async (t) => {
    const d = await shop.dashboard(t, 'laptop', { nav: 'inventory' }); await sleep(800);
    ids = await d.page.evaluate((yog, oil) => {
      const C = window.KiwiBoutiqueCatalog, out = {};
      C.batch(() => { const c = C.addCategory('Frais'); [['Yaourt Test', yog, 4], ['Huile Test', oil, 10]].forEach(([name, code, stock]) => {
        const p = C.addProduct({ kind: 'tu', name, categoryId: c.id, priceMAD: 3, cost: 2 }), v = C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock }).variant; C.attachBarcode(v.id, code); out[name] = p.id; }); });
      return out;
    }, YOG, OIL);
    await sleep(1500);
    await d.hit('^Réception', { after: 700 });
    await scannerBurst(d.page, YOG); await sleep(400); await d.tap('[data-mks-add="6"]');
    await d.tap('[data-mks-dlc]');
    await d.page.$eval('[data-mks-until]', (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); }, iso(2));
    assert.match(await d.text('[data-mks-dlc]'), /À vendre avant le/, 'la ligne dit la date choisie');
    await pic(d, 'recevoir');
    await scannerBurst(d.page, OIL); await sleep(400);   // le champ de date a encore le curseur : le code scanné ne doit pas l'écrire
    assert.equal(await d.page.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('kiwi:marketStock:v1:'))[1]).in.find((l) => l.dlc)?.dlc), iso(2), 'scanner l’article suivant ne change pas la date');
    await d.hit('.', { sel: '[data-mks-go]', after: 900 });
    assert.ok(await wait(() => lots().some((l) => l.item === ids['Yaourt Test'] && l.qty === 7 && l.until > Date.now() && l.until < Date.now() + 4 * 864e5)), 'les sept yaourts arrivent au serveur avec leur date · ' + JSON.stringify(lots()));
    assert.equal(lots().length, 1, 'l’huile, sans date, n’en invente pas');
    await d.page.keyboard.press('Escape'); await sleep(300);
    await d.page.evaluate(() => window.Kiwi.handlers['nav-stock']());
    assert.ok(await d.until(() => /Yaourt Test[\s\S]{0,60}7 pi/.test((document.querySelector('[data-zone="content"]') || {}).innerText || '')), 'Stock dit le lot et ce qu’il en reste · ' + await d.text('[data-zone="content"]'));
    await pic(d, 'stock');
    assert.deepEqual(d.errors, []);
  });
  await shop.S.run('la caisse le dit aussi, et se tait quand le lot est vendu', async (t) => {
    const d = await shop.till(t, 'tablet');
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]', after: 900 });
    await d.hit('^Inventaire$', { after: 900 });
    assert.ok(await d.until(() => !!document.querySelector('[data-f="mk-dlc"]')), 'la pastille « Dates limites » est là');
    await d.tap('[data-f="mk-dlc"]', { after: 600 });
    const rows = await d.page.$$eval('.mki-row', (a) => a.map((x) => x.innerText.replace(/\s+/g, ' ')));
    assert.equal(rows.length, 1, 'un seul article sous cette pastille · ' + JSON.stringify(rows));
    assert.match(rows[0], /Yaourt Test.*À vendre avant le .*\(7\)/);
    await pic(d, 'caisse');
    await d.page.evaluate((id) => { const C = window.KiwiBoutiqueCatalog, v = C.listVariants(id)[0]; C.adjustStock(v.id, -11, 'vente'); }, ids['Yaourt Test']);
    assert.ok(await d.until(() => !document.querySelector('.mki-row')), 'plus rien en rayon, plus rien à dire');
    assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); }
process.exit(await shop.S.finish({ exit: false }));
