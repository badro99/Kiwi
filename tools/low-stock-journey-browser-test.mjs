#!/usr/bin/env node
/* « Fixez un seuil par article. En dessous, Kiwi vous alerte, et de nouveau si l'article tombe à zéro. »
 *
 *   node tools/low-stock-journey-browser-test.mjs
 *
 * Joué le 25 décembre 2026 dans une vraie boutique d'essai, le 28 dans un vrai restaurant. Avant : la cloche du tableau de bord
 * ne parlait jamais du stock, un téléphone neuf annonçait « aucune alerte », et changer un seuil pendant une vente
 * remettait en rayon la pièce vendue. Les règles sont dans low-stock-alert-test.mjs et stock-form-untouched-test.mjs ;
 * ici, les vrais gestes : le patron au bureau, la vendeuse à la caisse, un téléphone jamais ouvert. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const quiet = (d) => d.errors.filter((e) => !/WebSocket/.test(e));
const badge = (d) => d.page.evaluate(() => [...document.querySelectorAll('[data-notif-feed-badge]')].filter((e) => e.getClientRects().length).map((e) => e.textContent).join() || '');
/* La ligne du stock est non lue, et la pastille se voit. D'autres lignes (un ticket non imprimé) peuvent compter avec elle. */
const warned = async (d) => { const on = await d.until(() => { const l = window.KiwiNotifFeed?._state().last; return !!l && l.items.some((i) => i.kind === 'stock-low' && i.at > l.seenAt); }, null, 20000); await sleep(150); return !!on && Number(await badge(d)) >= 1; };
const quietBell = async (d) => { for (let i = 0; i < 100 && await badge(d); i++) await sleep(200); return badge(d); };
const BELL = '.topbar button.icon-btn[aria-label^="Notifications"], button[data-mobile-notifications]';
/* Le patron ouvre la cloche, lit la ligne du stock, referme : elle est lue. */
const readBell = async (d) => {
  await d.page.mouse.move(5, 600); await d.until(() => !document.querySelector('.kiwi-toast'), null, 15000);   // le message d'une vente passe devant la cloche, et reste tant que la souris est dessus
  await d.tap(BELL); await d.until(() => !!document.querySelector('[data-notif-kind="stock-low"]')); await sleep(600);
  const said = flat(await d.text('[data-notif-kind="stock-low"]'));
  await d.page.keyboard.press('Escape'); await d.until(() => !document.querySelector('[data-notif-kind="stock-low"]')); await sleep(500); return said;
};
const editItem = async (d, id) => { await d.hit('^Articles & stock$'); await d.tap(`[data-action="stock-edit-item"][data-item-id="${id}"]`); await d.until(() => !!document.querySelector('[data-stock-add-confirm]')); await sleep(400); };
const field = (d, k) => d.page.$eval(`[data-stock-add-${k}]`, (e) => e.value);

const shop = await openShop({ type: 'boutique', name: 'stock-bas-boutique' });
try {
  const code = (id) => shop.catalogue().variants.find((v) => v.id === id).barcodes[0].code;
  const [scarf] = shop.catalogue().variants.filter((v) => v.productId === 'p_foulard').map((v) => v.id);
  const shelf = (pid) => shop.catalogue().variants.filter((v) => v.productId === pid && !v.archived).reduce((n, v) => n + v.stock, 0);
  const server = async (fn, want) => { for (let i = 0; i < 200 && JSON.stringify(fn()) !== JSON.stringify(want); i++) await sleep(200); assert.deepEqual(fn(), want); };
  let till, desk;
  /* Sans socket ici : le bureau relit le catalogue comme au retour sur la page, puis la cloche fait sa lecture, celle qu'elle refait chaque minute. */
  const arrives = async (pid, n) => { assert.ok(await desk.until(([p, want]) => { if (!window.__relit || Date.now() - window.__relit > 1500) { window.__relit = Date.now(); window.KiwiCloudDoc.pullAll(); } return window.KiwiBoutiqueCatalog.productStock(p) === want; }, [pid, n], 45000), 'la vente arrive au bureau'); await desk.page.evaluate(() => window.KiwiNotifFeed.tick()); };
  const sell = async (...ids) => {
    for (const id of ids) { for (const c of code(id)) await till.page.keyboard.press(c, { delay: 1 }); await till.page.keyboard.press('Enter'); await sleep(500); }
    await till.hit('^Encaisser'); await till.hit('.', { sel: '[data-bq-m=especes]' }); await sleep(700); await till.hit('.', { sel: '#bq-cash-ok' }); await sleep(900);
  };

  await shop.S.run('boutique : un seuil fixé pendant une vente garde la vente, et la cloche prévient', async (t) => {
    till = await shop.till(null, 'tablet'); t.watch(till.page);
    await till.hit('^Ouvrir la caisse$'); await till.keys('300'); await till.hit('.', { sel: '[data-w=commit]' }); await till.until(() => !document.querySelector('k-cash-count')); await sleep(700);
    desk = await shop.dashboard(null, 'desktop', { nav: 'stock' }); t.watch(desk.page);
    assert.equal(await badge(desk), '', 'rien n’est bas à l’ouverture');

    t.step('le patron ouvre la fiche du foulard, la vendeuse en vend un');
    await editItem(desk, 'p_foulard'); assert.equal(await field(desk, 'current'), '18');
    await sell(scarf);
    await arrives('p_foulard', 17);
    assert.equal(await field(desk, 'current'), '18', 'la fiche montre encore l’ancien stock');

    t.step('il fixe l’alerte à 17 et enregistre');
    await desk.write('[data-stock-add-reorder]', '17'); await desk.tap('[data-stock-add-confirm]');
    await server(() => { const p = shop.catalogue().products.find((x) => x.id === 'p_foulard'); return [p.reorderLevel, shelf('p_foulard')]; }, [17, 17]);

    t.step('la cloche le dit, puis se tait une fois lue');
    assert.ok(await warned(desk));
    assert.match(await readBell(desk), /1 article en stock bas .*Foulard soie \(17 pièces\)\./);
    assert.equal(await quietBell(desk), '');
  });

  await shop.S.run('boutique : le dernier sac vendu prévient de nouveau, sur la caisse et sur un téléphone jamais ouvert', async (t) => {
    t.watch(till.page); t.watch(desk.page);
    t.step('trois sacs : un vendu, il en reste deux');
    await sell('v_sac_noir_TU'); await arrives('p_sac', 2); assert.ok(await warned(desk));
    assert.match(await readBell(desk), /2 articles en stock bas .*Sac cabas cuir \(2 pièces\)/); assert.equal(await quietBell(desk), '');

    t.step('les deux derniers partent');
    await sell('v_sac_camel_TU', 'v_sac_camel_TU'); await arrives('p_sac', 0); assert.ok(await warned(desk), 'à zéro, on prévient de nouveau');
    assert.match(await readBell(desk), /2 articles en stock bas .*Sac cabas cuir \(épuisé\), Foulard soie \(17 pièces\)\./);
    const rail = () => till.page.evaluate(() => [...document.querySelectorAll('k-rail')].map((r) => (r.shadowRoot || r).querySelector('[data-id="inventaire"]')?.textContent || '').join(' ').replace(/\s+/g, ' ').trim());
    for (let i = 0; i < 100 && !/2/.test(await rail()); i++) await sleep(200);
    assert.match(await rail(), /Inventaire.*2|2.*Inventaire/, 'la caisse compte les mêmes articles');

    t.step('un téléphone neuf, sans passer par la page Stock');
    const phone = await shop.dashboard(null, 'phone', { nav: 'accueil' }); t.watch(phone.page);
    assert.ok(await warned(phone));
    const card = flat(await phone.page.$eval('[data-stock-card]', (e) => e.innerText)); assert.match(card, /2 articles/); assert.match(card, /Sac cabas cuir/); assert.match(card, /Foulard soie ?Stock bas · seuil 17/);
    assert.match(await readBell(phone), /Sac cabas cuir \(épuisé\)/);
    assert.deepEqual([till, desk, phone].flatMap(quiet), []);
  });
} finally { await shop.stop(); }

const resto = await openShop({ type: 'restaurant', name: 'stock-bas-restaurant' });
try {
  const left = (d, id) => d.page.evaluate((i) => window.KiwiInventory.balance(i), id);
  const saved = async (re) => { for (let i = 0; i < 150 && !re.test(JSON.stringify(resto.docOf('stock') || {})); i++) await sleep(200); assert.match(JSON.stringify(resto.docOf('stock') || {}), re); };
  await resto.S.run('restaurant : le seuil des tomates, fixé au bureau, prévient sur un téléphone neuf', async (t) => {
    const desk = await resto.dashboard(null, 'desktop', { nav: 'stock' }); t.watch(desk.page);
    await editItem(desk, 'i_tomate'); assert.equal(await field(desk, 'current'), '18');

    t.step('3,2 kg partent pendant que la fiche est ouverte');
    await desk.page.evaluate(() => window.KiwiInventory.add({ itemId: 'i_tomate', itemName: 'Tomates', qty: -3.2, unit: 'kg', reason: 'waste', sourceType: 'waste', sourceId: 'essai' }));
    await desk.write('[data-stock-add-reorder]', '20'); await desk.tap('[data-stock-add-confirm]'); await sleep(600);
    assert.equal(await left(desk, 'i_tomate'), 14.8, 'enregistrer un seuil ne remet rien en réserve');
    await desk.page.evaluate(() => window.KiwiNotifFeed.tick()); assert.ok(await warned(desk)); await saved(/"reorderLevel":20/);

    t.step('un téléphone jamais ouvert : l’accueil et la cloche');
    const phone = await resto.dashboard(null, 'phone', { nav: 'accueil' }); t.watch(phone.page);
    assert.ok(await warned(phone));
    await phone.until(() => /Tomates/.test(document.querySelector('[data-stock-card]')?.innerText || ''), null, 20000);
    assert.match(flat(await phone.page.$eval('[data-stock-card]', (e) => e.innerText)), /Tomates .*20.*14,8 kg/);
    assert.match(await readBell(phone), /en stock bas .*Tomates \(14,8 kg\)/);
    assert.deepEqual([desk, phone].flatMap(quiet), []);
  });
  await resto.S.run('restaurant : un article créé à 0, 10 reçus, seul son seuil change : 10 au bureau et sur un téléphone neuf', async (t) => {
    const desk = await resto.dashboard(null, 'desktop', { nav: 'stock' }); t.watch(desk.page);
    await desk.hit('^Articles & stock$'); await desk.tap('[data-action="stock-add-item"]'); await desk.until(() => !!document.querySelector('[data-stock-add-confirm]')); await sleep(400);
    await desk.write('[data-stock-add-name]', 'Beurre'); await desk.write('[data-stock-add-current]', '0'); await desk.tap('[data-stock-add-confirm]'); await sleep(600);
    const id = await desk.page.evaluate(() => document.querySelector('[data-action="stock-edit-item"][data-item-id^="usr-"]').dataset.itemId);

    t.step('le fournisseur livre 10, puis le patron fixe l’alerte à 4');
    await desk.page.evaluate((i) => window.KiwiInventory.add({ itemId: i, itemName: 'Beurre', qty: 10, reason: 'receipt', sourceType: 'receipt', sourceId: 'essai' }), id);
    await editItem(desk, id); assert.equal(await field(desk, 'current'), '10');
    await desk.write('[data-stock-add-reorder]', '4'); await desk.tap('[data-stock-add-confirm]'); await sleep(900);
    assert.equal(await left(desk, id), 10, 'rien n’est ajouté'); await saved(/"reorderLevel":4\b/);
    await editItem(desk, id); assert.equal(await field(desk, 'current'), '10'); assert.equal(await field(desk, 'reorder'), '4'); await desk.page.keyboard.press('Escape');

    t.step('le patron ouvre la page Stock sur son téléphone');
    const phone = await resto.dashboard(null, 'phone', { nav: 'stock' }); t.watch(phone.page);
    const card = () => phone.page.$$eval(`[data-item-id="${id}"]`, (all) => all.filter((e) => e.getClientRects().length).map((e) => e.innerText).join(' '));
    await phone.hit('^Articles & stock$'); assert.ok(await phone.until((i) => window.KiwiInventory.synced() && window.KiwiInventory.balance(i) === 10, id, 30000)); await sleep(3000);
    assert.match(flat(await card()), /^Beurre .*\b10 unités? En stock/); assert.equal(await left(phone, id), 10);
    assert.deepEqual(resto.sql('SELECT reason, qty_milli FROM inventory_movements WHERE item_id = ?', id).map((r) => [r.reason, r.qty_milli]), [['receipt', 10000]], 'le serveur n’a que la livraison');
    assert.deepEqual([desk, phone].flatMap(quiet), []);
  });
} finally { await resto.stop(); }

const ends = [await shop.S.finish({ exit: false }), await resto.S.finish({ exit: false })];
process.exit(Math.max(...ends));
