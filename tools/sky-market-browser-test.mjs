#!/usr/bin/env node
// The supermarket under the living sky, in an invented real shop: what the counter does all day must be found, and said truly,
// on the screens drawn for it. Goods by the kilo, aisles with their sub-categories, a delivery scanned in, several articles
// put away at once, what is short, what came back, and money given back taken off « Vendus » as it is on the home.
import assert from 'node:assert/strict';
import { openShop } from './shop-world.mjs';
import { sleep } from './surface-matrix-lib.mjs';

const ean = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - (s % 10)) % 10); };
/* name, aisle, sub-category, price, cost, stock, by the piece or by the kilo */
const GOODS = [['Eau 1.5 L', 'Boissons', 'Eaux', 6, 4.5, 48, 'piece'], ['Soda 1 L', 'Boissons', 'Sodas', 9, 7, 2, 'piece'], ['Huile 1 L', 'Épicerie', 'Huiles', 21, 18, 0, 'piece'], ['Olives vertes', 'Épicerie', 'Conserves', 34, 22, 6, 'kg'], ['Lait 1 L', 'Laitages', '', 8, 6.4, 60, 'piece']].map((g, i) => [...g, ean('61112345000' + i)]);

let code = 1; const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'sky-market' });
try {
  await shop.S.run('a supermarket day, on the drawn screens', async (t) => {
    const now = Date.now(), sale = shop.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel, received_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    const sell = (id, cents, lines, at, more = {}) => sale.run(id, shop.merchant, Math.round(cents / 100), cents, 'cash', more.label || 'Comptoir', more.ref || id, at, JSON.stringify(lines), more.channel || 'counter', at + 500);
    sell('T1', 4520, [{ n: 'Olives vertes', q: .8, u: 'kg', t: 27.2, c: 'Épicerie' }, { n: 'Soda 1 L', q: 2, t: 18, c: 'Boissons' }], now - 9e5); sell('T2', 2400, [{ n: 'Lait 1 L', q: 3, t: 24, c: 'Laitages' }], now - 6e5);
    sell('R1', -800, [{ n: 'Lait 1 L', q: 1, t: 8, c: 'Laitages' }], now - 3e5, { label: 'Remboursement · Lait 1 L', channel: 'refund' });

    const d = await shop.dashboard(t, 'desktop', { storage: { kiwiSky: '1' } }), page = d.page; await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 }); await sleep(1500);
    await page.evaluate(() => { const real = window.fetch; window.fetch = (u, o) => (String((u && u.url) || u).includes('product-lookup') ? Promise.resolve(new Response(JSON.stringify({ ok: true, found: false }), { headers: { 'Content-Type': 'application/json' } })) : real(u, o)); });
    const go = async (nav) => { await page.evaluate((n) => { document.querySelector('.sidebar nav [data-nav="accueil"]').click(); return n; }, nav); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 12000 }); await sleep(500); await page.evaluate((n) => document.querySelector(`.sidebar nav [data-nav="${n}"]`).click(), nav); await page.waitForFunction((n) => { const o = document.querySelector('.sk-own.is[data-own]'); return document.documentElement.dataset.sky === 'page' && o && o.dataset.own === n && o.innerText.length > 40; }, { timeout: 15000 }, nav); await sleep(900); };
    const text = (q = '.sk-own.is[data-own]') => page.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText.replace(/[\u00a0\u202f]/g, ' ').replace(/\s*\n\s*/g, '\n') : ''; }, q);
    const press = (label, within = '.sk-own.is[data-own]') => page.evaluate((label, within) => { const L = [...document.querySelectorAll(within)].pop(), b = L && [...L.querySelectorAll('button,[role=button],[role=checkbox]')].find((x) => x.checkVisibility() && (x.innerText.replace(/\s+/g, ' ').trim() === label || (x.getAttribute('aria-label') || '') === label || x.innerText.replace(/\s+/g, ' ').trim().startsWith(label))); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; }, label, within);
    const until = (what, fn, ...a) => page.waitForFunction(fn, { timeout: 12000 }, ...a).catch(() => assert.fail(what));

    t.step('goods'); await go('inventory');
    await page.evaluate(async (G) => {
      const C = window.KiwiBoutiqueCatalog, cats = {}; C.batch(() => { C.listProducts({}).forEach((p) => C.deleteProduct(p.id)); C.listCategories().forEach((c) => C.deleteCategory(c.id)); });
      C.batch(() => { for (const [name, a, sub, price, cost, stock, by, code] of G) { const top = cats[a] || (cats[a] = C.addCategory(a)); let c = top; if (sub) { c = C.addCategory(sub, top.color); C.setCategoryParent(c.id, top.id); } const x = C.addProduct({ kind: 'tu', name, categoryId: c.id, priceMAD: price, cost, ...(by === 'kg' ? { soldBy: 'kg' } : {}) }), v = C.ensureVariant({ productId: x.id, colorId: 'unique', size: 'TU', stock }); C.attachBarcode(v.variant.id, code); } });
    }, GOODS); await go('inventory');

    t.step('aisles, then what is under one of them'); const all = await text(); for (const g of GOODS) assert.ok(all.includes(g[0]), g[0] + ' is listed');
    assert.match(all, /Boissons › Eaux/, 'an article says its aisle and its sub-category'); assert.match(all, /6 kg/, 'what is weighed is held in kilos');
    assert.ok(await press('Boissons')); await until('the aisle did not open', () => { const o = document.querySelector('.sk-own.is'); return !/Olives vertes/.test(o.innerText) && /Soda 1 L/.test(o.innerText); }); assert.ok(await press('Sodas'), 'the aisle shows its sub-categories'); await until('the sub-category did not filter', () => !/Eau 1\.5 L/.test(document.querySelector('.sk-own.is').innerText)); await press('Tous');

    t.step('the same articles as cards'); await until('the whole list did not come back', () => /Olives vertes/.test(document.querySelector('.sk-own.is').innerText)); assert.ok(await press('Grille')); await until('no card came', () => document.querySelectorAll('.sk-own.is .lv-tile h4').length > 3); assert.match(await page.evaluate(() => [...document.querySelectorAll('.sk-own.is .lv-tile')].find((x) => /Olives/.test(x.innerText)).innerText.replace(/\s+/g, ' ')), /^34 ?MAD \/ kg Olives vertes/, 'a price by the kilo says so beside its figure'); assert.ok(await press('Liste')); await until('the list did not come back', () => !document.querySelector('.sk-own.is .lv-tile'));

    t.step('what is short'); await until('the list did not come back', () => /Olives vertes/.test(document.querySelector('.sk-own.is').innerText)); assert.ok(await press('À réassortir')); await until('the figure did not filter the list', () => !/Lait 1 L/.test(document.querySelector('.sk-own.is .lv').innerText)); const low = await text(); assert.ok(/Soda 1 L/.test(low) && /Huile 1 L/.test(low)); assert.match(low, /Revoir tous les articles/);
    assert.equal(await page.evaluate(() => document.querySelectorAll('.sk-own.is .rp-figs button[aria-pressed=true]').length), 1, 'the figure that filters is lit'); await press('À réassortir'); await until('a second press did not show everything', () => /Lait 1 L/.test(document.querySelector('.sk-own.is .lv').innerText));

    t.step('several at once'); await page.evaluate(() => document.querySelector('.sk-own.is [data-rest]').click()); await until('the menu did not open', () => document.querySelector('.pp.mn')); await sleep(400); assert.ok(await press('Sélectionner', '.pp.mn')); await until('nothing to select with', () => document.querySelector('.sk-own.is .pg-pick.low') && document.querySelector('.sk-own.is [role=checkbox]')); await sleep(500);
    for (const n of ['Eau 1.5 L', 'Lait 1 L']) { await page.evaluate((n) => [...document.querySelectorAll('.sk-own.is [role=checkbox]')].find((r) => r.innerText.includes(n)).click(), n); await sleep(450); }
    assert.match(await text('.pg-pick.low'), /^2 produits/); assert.equal(await page.evaluate(() => document.querySelectorAll('.sk-own.is [role=checkbox][aria-checked=true]').length), 2); assert.ok(await press('Rayon ou fournisseur', '.pg-pick.low')); await until('the window did not open', () => /Ranger la sélection/.test((document.querySelector('.pp') || {}).innerText || '')); await sleep(700); await page.keyboard.press('Escape'); await until('the window stayed', () => !document.querySelector('.pp')); await press('Terminer'); await until('the selection stayed', () => !document.querySelector('.pg-pick.low'));

    t.step('a delivery scanned in'); await sleep(400); assert.ok(await press('Réception')); await until('the scanner did not open', () => document.querySelector('.pp.fm input')); await sleep(900);
    for (let i = 0; i < 2; i++) { await page.keyboard.type(GOODS[1][7], { delay: 5 }); await page.keyboard.press('Enter'); await sleep(700); }
    assert.match(await text('.pp.fm'), /Soda 1 L/, 'the scanned article is written'); assert.ok(await press('Ajouter au stock', '.pp.fm')); await until('the stock did not move', () => { const C = window.KiwiBoutiqueCatalog, p = C.listProducts({}).find((x) => x.name === 'Soda 1 L'); return C.getProduct(p.id).variants.reduce((s, v) => s + (+v.stock || 0), 0) === 4; });
    for (let i = 0; i < 3 && await page.$('.pp'); i++) { await page.keyboard.press('Escape'); await sleep(500); }

    t.step('sold, money given back taken off'); await go('sold'); const sold = await text(); assert.match(sold, /61,20/, '45,20 + 24 − 8 is what is in the till'); assert.match(sold, /8 MAD/, 'what was given back is named'); assert.match(sold, /0,8 kg/, 'what is weighed is said by its weight'); assert.doesNotMatch(sold, /0[.,]8×|ne sont pas déduits/);
    assert.equal(await page.evaluate(() => { const H = window.KiwiDateRange.home().hero; return Math.round(H.amount * 100); }), 6120, 'the home says the same money');

    t.step('returns, over the period one chooses'); await go('returns'); await until('the returns never came', () => !/Lecture de/.test(document.querySelector('.sk-own.is').innerText)); assert.ok(await press('30 jours')); await until('the period did not move', () => window.KiwiDateRange.getDateRange() === 'trenteJours' && [...document.querySelectorAll('.sk-own.is [data-rt]')].some((b) => b.dataset.rt === 'trenteJours' && b.getAttribute('aria-pressed') === 'true')); assert.doesNotMatch(await text(), /serveur|Cache local/, 'no word of the machine room'); await press('Aujourd’hui'); await sleep(500);

    t.step('a supplier’s bill: its amount first, and two dates that say which one they are');
    assert.equal(await page.evaluate(async (merchant) => { const post = (u, b) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant, ...b }) }).then((r) => r.json()); const s = (await post('/api/suppliers', { action: 'create', id: 'sup-sky-market-01', supplier: { name: 'Centrale' } })).supplier; return s && (await post('/api/suppliers/entry', { supplierId: s.id, type: 'bill', amountCents: 67500, method: 'other', idemKey: 'sky-market-1' })).ok; }, shop.merchant), true, 'the supplier and what is owed');
    await go('fournisseurs'); await until('the supplier never came', () => /Centrale/.test(document.querySelector('.sk-own.is').innerText)); await page.evaluate(() => [...document.querySelectorAll('.sk-own.is .lv-row[data-i]')].find((r) => /Centrale/.test(r.innerText)).click());
    await until('the account did not open', () => /Relevé/.test(document.querySelector('.sk-own.is').innerText)); const acct = await text(); assert.match(acct, /Acheté en tout/, 'goods that came without an order'); assert.doesNotMatch(acct, /0 bons|Panier moyen/, 'no average of no order');
    await page.evaluate(() => document.querySelector('.sk-own.is [data-rest]').click()); await until('the menu did not open', () => document.querySelector('.pp.mn')); await sleep(400); assert.ok(await press('Ajouter une facture', '.pp.mn')); await until('the bill did not open', () => document.querySelector('.pp.fm .fm-n input')); await sleep(700);
    const bill = await text('.pp.fm'); assert.match(bill, /À payer le/); assert.match(bill, /Date de la facture/); await until('one cannot write the amount at once', () => document.activeElement === document.querySelector('.pp.fm .fm-n input'));
    await page.keyboard.type('1250', { delay: 20 }); assert.ok(await press('Ajouter', '.pp.fm')); await until('the bill was not added', () => /1\s?925/.test(document.querySelector('.sk-own.is .rp-big').innerText)); for (let i = 0; i < 3 && await page.$('.pp'); i++) { await page.keyboard.press('Escape'); await sleep(500); }
    await go('stock'); await sleep(900); assert.ok(await press('Fournisseurs')); await until('one came back to the last supplier read, not to all of them', () => { const o = document.querySelector('.sk-own.is'); return /Vous devez à vos fournisseurs/.test(o.innerText) && !/Relevé/.test(o.innerText); });

    t.step('a wrapped article shows its own packaging, found by its barcode, in the list and as a card'); await go('inventory');
    const OURS = '3017620429484', wrapped = await page.evaluate((code) => { const C = window.KiwiBoutiqueCatalog; let id; C.batch(() => { const x = C.addProduct({ kind: 'tu', name: 'Article 48', categoryId: C.listCategories()[0].id, priceMAD: 39, cost: 30 }), v = C.ensureVariant({ productId: x.id, colorId: 'unique', size: 'TU', stock: 12 }); C.attachBarcode(v.variant.id, code); id = x.id; }); return id; }, OURS); assert.ok(wrapped); await go('inventory');
    const packed = (sel) => until('its packaging is not shown ' + sel, (sel, code) => { const r = [...document.querySelectorAll('.sk-own.is ' + sel)].find((x) => /Article 48/.test(x.innerText)), i = r && r.querySelector('img'); return !!i && i.src.includes('/assets/market-icons/' + code) && i.complete && i.naturalWidth > 0; }, sel, OURS);
    await packed('.lv-tr0'); assert.ok(await press('Grille')); await packed('.lv-tile'); await press('Liste'); await sleep(500);
    t.step('an icon that cannot arrive never leaves a broken picture'); const cdp = await page.createCDPSession(); await cdp.send('Network.enable'); await cdp.send('Network.setBlockedURLs', { urls: ['*market-icons/*.webp*'] });
    await page.evaluate(() => { const C = window.KiwiBoutiqueCatalog; C.batch(() => { [['Lait 49', '5449000000996'], ['Zyx 50', '3046920028370']].forEach(([name, code]) => { const x = C.addProduct({ kind: 'tu', name, categoryId: C.listCategories()[0].id, priceMAD: 9, cost: 7 }); C.attachBarcode(C.ensureVariant({ productId: x.id, colorId: 'unique', size: 'TU', stock: 12 }).variant.id, code); }); }); }); await go('inventory'); await sleep(1500);
    for (const look of ['Liste', 'Grille']) { await press(look); await sleep(1300); const P = await page.evaluate(() => { const R = [...document.querySelectorAll('.sk-own.is .lv-tr0,.sk-own.is .lv-tile')]; return { two: R.filter((r) => /Lait 49|Zyx 50/.test(r.innerText)).length, broken: R.filter((r) => [...r.querySelectorAll('img')].some((i) => i.complete && !i.naturalWidth && getComputedStyle(i).visibility !== 'hidden')).map((r) => r.innerText.slice(0, 40)) }; }); assert.deepEqual(P.broken, [], look); assert.ok(P.two === 2, look + ': both articles are on screen, ' + P.two); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/lost-' + look + '.png' }); }
    await press('Liste'); await cdp.send('Network.setBlockedURLs', { urls: [] }); await cdp.detach();

    t.step('an empty shop shows how to begin'); await page.evaluate(() => { const C = window.KiwiBoutiqueCatalog; C.batch(() => { C.listProducts({ includeArchived: true }).forEach((p) => C.deleteProduct(p.id)); C.listCategories().forEach((c) => C.deleteCategory(c.id)); }); });
    await go('inventory'); assert.equal(await page.evaluate(() => document.querySelectorAll('.sk-own.is [data-rest],.sk-own.is .rp-big').length), 0, 'nothing to select, nothing to count'); assert.ok(await page.evaluate(() => [...document.querySelectorAll('.sk-own.is .lv-nil button')].some((b) => /Réception/.test(b.innerText))));
    await go('categories'); assert.ok(await press('Nouvelle catégorie'), 'a first aisle can be made'); await until('its window did not open', () => /Ajouter une catégorie/.test((document.querySelector('.pp') || {}).innerText || ''));
    assert.deepEqual(d.errors, []);
  });
} finally { code = await shop.S.finish({ exit: false }); await shop.stop(); }
process.exit(code);
