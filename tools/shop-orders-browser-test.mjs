#!/usr/bin/env node
/* Kiwi · shop-orders-browser-test · une boutique commande par taille, reçoit, et son stock monte.
 *
 * « Nouvelle commande » ne faisait que copier un texte (6,6 robes, « aucun fournisseur »), et ce que la
 * boutique recevait depuis le tableau de bord n'entrait pas dans son stock (28 déc. 2026). De vrais appuis :
 *   · une ligne par taille, en pièces entières ; le fournisseur du grand livre n'est pas créé deux fois ;
 *   · la commande reste dans l'onglet ; reçue, chaque taille monte de ce qui est arrivé, au serveur aussi ;
 *   · le prix reçu devient le coût, la somme entre dans « Ce que je dois », une fois ;
 *   · une alerte ouvre la même fenêtre, l'article déjà choisi ; un grand rayon s'ouvre sans tout dessiner.
 *   node tools/shop-orders-browser-test.mjs          (SHOT=préfixe pour les images) */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'boutique', plan: 'plus', name: 'shop-orders' });
const wait = async (fn, ms = 12000) => { const t0 = Date.now(); while (!fn() && Date.now() - t0 < ms) await sleep(150); return fn(); };
const put = (d, sel, value) => d.page.$eval(sel, (x, v) => { x.focus(); x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); }, value);
const pic = async (d, n) => { if (process.env.SHOT) await d.page.screenshot({ path: `${process.env.SHOT}-${n}.png` }); };
const orders = () => (shop.docOf('procurement')?.orders || []);
const got = () => shop.sql("SELECT variant_id AS v, qty_milli AS q, ref_id AS ref FROM inventory_movements WHERE merchant = ? AND reason = 'receipt' ORDER BY variant_id", shop.merchant);
const debts = () => shop.sql("SELECT party_id AS who, amount_cents AS c FROM money_ledger WHERE merchant = ? AND party_type = 'supplier'", shop.merchant);
const stock = (d, pid) => d.page.evaluate((id) => Object.fromEntries(window.KiwiBoutiqueCatalog.listVariants(id).map((v) => [v.size, v.stock])), pid);
let ids = null;
try {
  await shop.S.run('commander deux tailles, recevoir, et le stock monte', async (t) => {
    const d = await shop.dashboard(t, 'laptop', { nav: 'stock' });
    ids = await d.page.evaluate(async (merchant) => {
      const C = window.KiwiBoutiqueCatalog, out = {};
      C.batch(() => {
        const c = C.addCategory('Robes'), p = C.addProduct({ name: 'Robe Test', categoryId: c.id, priceMAD: 250, cost: 100 }); out.robe = p.id;
        [['M', 0], ['L', 3]].forEach(([size, n]) => { out[size] = C.ensureVariant({ productId: p.id, colorId: 'noir', colorLabel: 'Noir', size, stock: n }).variant.id; });
      });
      const r = await fetch('/api/suppliers', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant, action: 'create', supplier: { name: 'Atelier Test', phone: '0600000000' } }) });
      out.sup = ((await r.json()).supplier || {}).id; return out;
    }, shop.merchant);
    assert.ok(ids.sup, 'le fournisseur est au grand livre');
    await sleep(1200);
    await d.tap('[data-action="stock-tab"][data-tab="orders"]');
    await d.tap('[data-action="stock-new-order"]', { after: 900 });
    const M = `[data-or-row="${ids.robe}|${ids.M}"]`, Lg = `[data-or-row="${ids.robe}|${ids.L}"]`;
    assert.match(await d.text(M), /Robe Test · M · Noir[\s\S]*Épuisé/, 'une ligne par taille, la vide est dite épuisée');
    await d.tap(M + ' [data-or-step="1"]'); await d.tap(M + ' [data-or-step="1"]');
    await put(d, Lg + ' [data-or-qty]', '1');
    await put(d, '[data-or-sup]', 'atelier test');
    assert.equal(await d.page.$eval('[data-or-tel]', (x) => x.hidden), true, 'son numéro est déjà connu, on ne le redemande pas');
    await pic(d, 'commande');
    await d.tap('[data-or-save]');
    assert.ok(await wait(() => orders().length === 1), 'la commande arrive au serveur');
    const o = orders()[0];
    assert.deepEqual(o.lines.map((l) => [l.itemId, l.variantId, l.qty]).sort(), [[ids.robe, ids.M, 2], [ids.robe, ids.L, 1]].sort());
    assert.equal(o.supplierId, ids.sup, 'la fiche du grand livre, pas une deuxième du même nom');
    assert.ok(await d.until(() => /Robe Test M Noir 2 pièces/.test((document.querySelector('[data-stock-po]')?.innerText || '').replace(/\s+/g, ' '))), 'elle reste dans l’onglet Commandes');
    await d.tap('[data-action="stock-po-sent"]'); await d.tap('[data-action="stock-po-receive"]', { after: 700 });
    assert.equal(await d.page.$('[data-po-dlc]'), null, 'une robe n’a pas de date limite');
    await put(d, '[data-po-qty="0"]', '1,5'); await d.tap('[data-po-go]', { after: 500 });
    assert.ok(await d.page.$('[data-po-go]:not([disabled])'), 'une robe et demie ne se reçoit pas, la fenêtre reste');
    await put(d, '[data-po-qty="0"]', '2'); await put(d, '[data-po-price="0"]', '110'); await put(d, '[data-po-price="1"]', '110');
    await pic(d, 'recevoir');
    await d.tap('[data-po-go]', { after: 900 });
    assert.deepEqual(await stock(d, ids.robe), { M: 2, L: 4 }, 'chaque taille monte de ce qui est arrivé');
    assert.equal(await d.page.evaluate((id) => window.KiwiBoutiqueCatalog.getProduct(id).product.cost, ids.robe), 110, 'le prix reçu devient le coût');
    assert.ok(await wait(() => got().length === 2), 'les deux mouvements au serveur · ' + JSON.stringify(got()));
    assert.deepEqual(got().map((r) => [r.v, r.q / 1000]).sort(), [[ids.M, 2], [ids.L, 1]].sort(), 'une fois chacun, par taille');
    assert.ok(await wait(() => debts().length === 1), 'la somme est due');
    assert.deepEqual({ ...debts()[0] }, { who: ids.sup, c: 33000 });
    assert.ok(await wait(() => orders()[0].status === 'received'), 'la commande est close');
    assert.ok(await d.until(() => /Atelier Test[\s\S]*330/.test(document.querySelector('.st-table')?.innerText || '')), 'l’historique dit le nom du fournisseur et ce qui est arrivé, 330 · ' + await d.text('.st-table'));
    await pic(d, 'onglet');
    assert.deepEqual(d.errors, []);
  });
  await shop.S.run('une alerte ouvre la même fenêtre, et un grand rayon reste léger', async (t) => {
    const d = await shop.dashboard(t, 'phone', { nav: 'stock' });
    await d.page.evaluate(() => { const C = window.KiwiBoutiqueCatalog; C.batch(() => { const c = C.addCategory('Foulards'); for (let i = 0; i < 1500; i++) { const p = C.addProduct({ kind: 'tu', name: 'Foulard ' + String(i).padStart(4, '0'), categoryId: c.id, priceMAD: 90, cost: 40 }); C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock: 20 }); } }); });
    await sleep(1500);
    await d.page.evaluate((id) => window.Kiwi.handlers['stock-reorder']({ dataset: { itemId: id } }), ids.robe); await sleep(900);
    const first = await d.page.$$eval('[data-or-row]', (a) => a.slice(0, 2).map((x) => x.innerText.replace(/\s+/g, ' ')));
    assert.ok(first.every((x) => /Robe Test/.test(x)), 'l’article de l’alerte est en tête · ' + JSON.stringify(first));
    assert.ok((await d.page.$$('[data-or-row]')).length <= 90, 'quinze cents foulards ne sont pas tous dessinés');
    await pic(d, 'telephone');
    await put(d, '[data-or-search]', 'foulard 1499');
    assert.deepEqual(await d.page.$$eval('[data-or-row]', (a) => a.map((x) => x.querySelector('b').textContent.trim())), ['Foulard 1499'], 'la recherche porte sur tout le rayon');
    await d.tap('[data-or-row] [data-or-step="1"]'); await put(d, '[data-or-search]', '');
    assert.ok(await d.page.$$eval('[data-or-row]', (a) => a.some((x) => /Foulard 1499/.test(x.innerText) && x.querySelector('[data-or-qty]').value === '1')), 'ce qui est choisi reste à l’écran');
    assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); }
process.exit(await shop.S.finish({ exit: false }));
