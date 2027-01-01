#!/usr/bin/env node
/* Une cuisine, plusieurs marques sur Glovo (Jon's Burgers, 1er janvier 2027) : « after choosing the platform of
 * delivery, we need to choose which brand is it, then have the menu opened and the brand needs to be visible on the
 * ticket ». Tenu ici, sur une vraie caisse, son serveur et son papier :
 *   1 · plateforme, marque, carte ; la marque sur la note, le ticket de cuisine, la vente, l'écran de la cuisine ;
 *   2 · la marque se corrige sans perdre les plats ;
 *   3 · sans marque réglée, rien ne change ; la livraison maison n'en demande jamais ;
 *   4 · le tableau de bord, dessin d'aujourd'hui et nouveau : ajouter, retirer, et la caisse suit ;
 *   5 · toucher la lettre d'une marque met son logo : réglages, caisse, et ticket de cuisine, en points noirs ;
 *   6 · chaque marque a sa carte : ses sections, et celles que personne n'a prises ;
 *   7 · un appareil d'avant les marques qui enregistre ses prix ne les efface pas. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openShop, sleep } from './shop-world.mjs';

const only = new RegExp(process.env.ONLY || '.');
const w = await openShop({ type: 'restaurant', name: 'till-delivery-brands' });
const at = Date.now(), menu = JSON.parse(w.db.prepare('SELECT data FROM menus WHERE merchant = ?').get(w.merchant).data).items.filter((i) => i.price > 0);
const [a, b] = menu, NAMES = ['Jon’s Burgers', 'Blue Tacos', 'Roi de Frite', 'Smashlab'], shots = process.env.SHOTS;
/* Trois logos comme on en reçoit : en couleur sur fond uni, blanc sur transparent, clair sur fond sombre. */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-brands-')), svg = (n, s) => { const f = path.join(dir, n + '.svg'); fs.writeFileSync(f, `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">${s}</svg>`); return f; };
const LOGOS = [['Jon’s Burgers', svg('jon', '<rect width="400" height="400" fill="#fff"/><path d="M80 190a120 100 0 0 1 240 0z" fill="#E8912D"/><rect x="70" y="205" width="260" height="26" rx="13" fill="#2F9E44"/><rect x="74" y="240" width="252" height="34" rx="12" fill="#6B3A1E"/><path d="M80 285h240a30 40 0 0 1-30 40H110a30 40 0 0 1-30-40z" fill="#E8912D"/>')],
  ['Blue Tacos', svg('blue', '<path d="M40 280a160 160 0 0 1 320 0z" fill="#fff"/><circle cx="130" cy="130" r="26" fill="#fff"/><circle cx="200" cy="100" r="26" fill="#fff"/><circle cx="270" cy="130" r="26" fill="#fff"/>')],
  ['Smashlab', svg('smash', '<rect width="400" height="400" fill="#141414"/><text x="200" y="190" font-family="Arial" font-weight="900" font-size="96" fill="#FFD43B" text-anchor="middle">SMASH</text><text x="200" y="285" font-family="Arial" font-weight="900" font-size="96" fill="#fff" text-anchor="middle">LAB</text>')]];
const settings = (brands) => w.doc('delivery', { v: 1, platforms: { glovo: { on: true, at }, yassir: { on: true, at } }, house: { on: true, fee: 15, at }, choices: {}, updatedAt: at,
  ...(brands ? { brands: { at, list: brands } } : {}), prices: Object.fromEntries([[a.id, 95], [b.id, 30]].map(([id, n]) => [id, { by: { glovo: n, yassir: n }, at }])) });
const shot = async (d, n) => { if (shots) { await sleep(500); await d.page.screenshot({ path: `${shots}/${n}.png` }); } };
const open = async (t, o = {}) => {
  const d = await w.till(t, 'tablet', o);
  await d.hit(o.lang === 'ar' ? '^افتح الصندوق$' : o.lang === 'en' ? '^Open (the )?till$' : '^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]', after: 900 });
  return d;
};
const LIV = { fr: '^\\s*Livraison\\s*$', en: '^\\s*Delivery\\s*$', ar: '^\\s*توصيل\\s*$' };
const go = async (d, option, l = 'fr') => { await d.hit(LIV[l], { after: 700 }); await d.tap(`[data-kdl-pick="${option}"]`, { after: 700 }); };
const asked = (d) => d.page.evaluate(() => { const v = document.querySelector('.kdl-pick-card'); return v && v.closest('.is-open') ? [...v.querySelectorAll('[data-kdl-brand]')].map((x) => x.innerText.trim()) : []; });
const dish = (d, id) => d.hit('.', { sel: `.tile[data-item="${id}"]`, after: 600 });
const band = (d) => d.page.evaluate(() => { const e = document.querySelector('.kdl-band'); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; });
const last = () => w.sql('SELECT channel, label, ref FROM sales WHERE merchant = ? ORDER BY ts DESC LIMIT 1', w.merchant)[0];

const run = (n, f) => (only.test(n) ? w.S.run(n, f) : null);   /* ONLY=sky : une partie, pour aller vite */
try {
  settings(NAMES);
  await run('platform, brand, menu: the brand is on the bill, the kitchen ticket and the sale', async (t) => {
    const d = await open(t, { printer: true });
    settings(NAMES); await d.hit(LIV.fr, { after: 700 }); await shot(d, '1-platform'); await d.tap('[data-kdl-pick="glovo"]', { after: 700 });
    assert.deepEqual(await asked(d), NAMES, 'the four names, in their order'); await shot(d, '2-brand');
    await d.tap('[data-kdl-brand="Smashlab"]', { after: 900 });
    assert.deepEqual(await asked(d), [], 'the question has gone'); assert.match(await band(d), /^Glovo Smashlab/);
    await dish(d, a.id); await shot(d, '3-menu');
    t.step('the wrong brand: corrected, the dish stays');
    await d.tap('.kdl-band-brand', { after: 700 }); await d.tap('[data-kdl-brand="Blue Tacos"]', { after: 700 });
    assert.match(await band(d), /^Glovo Blue Tacos/); assert.equal(await d.page.evaluate(() => cart.filter((l) => l.kind !== 'fee').length), 1, 'the dish is still there');
    t.step('sent');
    await d.hit('^Envoyer · Glovo$', { after: 2600 });
    const paper = (await d.papers()).map((x) => x.text); assert.equal(paper.length, 1); assert.match(paper[0], /CUISINE/); assert.match(paper[0], /GLOVO/); assert.match(paper[0], /BLUE TACOS/); if (shots) console.log(paper[0]);
    const sale = last(); assert.equal(sale.channel, 'glovo'); assert.equal(sale.label, `Glovo Blue Tacos #${sale.ref}`);
    const o = w.sql('SELECT customer FROM orders WHERE merchant = ? ORDER BY created_ts DESC LIMIT 1', w.merchant)[0];
    assert.equal(JSON.parse(o.customer).delivery.brand, 'Blue Tacos', 'the other screens read it from the server');
    await shot(d, '4-board'); assert.match(await d.page.evaluate(() => document.body.innerText), /Blue Tacos/, 'on the board too');
    t.step('the next order starts clean'); await go(d, 'yassir'); assert.deepEqual(await asked(d), NAMES);
    await d.hit('^Annuler$', { sel: '.kdl-pick-card button', after: 500 }); assert.equal(await band(d), '', 'cancelled: no order was opened');
    t.step('house delivery asks nothing'); await go(d, 'livraison'); assert.deepEqual(await asked(d), []); assert.match(await band(d), /^Livraison maison/);
    assert.deepEqual(d.errors, []);
  });

  for (const l of ['en', 'ar']) await run('the same in ' + l, async (t) => {
    settings(NAMES); const d = await open(t, { lang: l }); await go(d, 'glovo', l); assert.deepEqual(await asked(d), NAMES); await shot(d, '5-brand-' + l);
    await d.tap('[data-kdl-brand="Roi de Frite"]', { after: 900 }); assert.match(await band(d), /Roi de Frite/); await shot(d, '6-menu-' + l);
  });

  await run('no brand, or one: the till asks nothing', async (t) => {
    settings(null); let d = await open(t); await go(d, 'glovo'); assert.deepEqual(await asked(d), []); assert.match(await band(d), /^Glovo/); await d.page.close();
    settings(['Smashlab']); d = await open(t); await go(d, 'glovo'); assert.deepEqual(await asked(d), []); assert.match(await band(d), /^Glovo Smashlab/, 'one brand goes without saying');
  });

  for (const sky of [false, true]) await run(`the dashboard adds and removes a brand (${sky ? 'new look' : 'today’s look'})`, async (t) => {
    settings(['Smashlab']);
    const d = await w.dashboard(t, 'laptop', { nav: 'menu', ...(sky ? { storage: { kiwiSky: '1' } } : {}) }); await sleep(2500);
    await d.hit('^\\s*Livraison\\s*$', { after: 1500 });
    const press = async (kind) => {
      const at = await d.page.evaluate((k) => {
        const seen = (x) => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden' && !x.closest('[inert]'), mid = (x) => { const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
        const inp = [...document.querySelectorAll('input')].filter((x) => (x.placeholder || x.getAttribute('aria-label') || '').trim() === 'Nom de la marque' && seen(x)).pop(); inp.scrollIntoView({ block: 'center' }); if (k === 'field') return mid(inp);
        const y = mid(inp).y; return [...document.querySelectorAll('button')].filter((x) => seen(x) && x.textContent.trim() === 'Ajouter').map(mid).sort((p, q) => Math.abs(p.y - y) - Math.abs(q.y - y))[0];
      }, kind);
      await sleep(400); const now = await d.page.evaluate(() => 1); if (now) await d.page.mouse.click(at.x, at.y); await sleep(500);
    };
    await press('field'); await press('field'); await d.page.keyboard.type('Blue Tacos'); await press('add'); await sleep(900);
    await shot(d, '7-settings' + (sky ? '-sky' : '')); assert.match(await d.page.evaluate(() => document.body.innerText), /Blue Tacos/);
    await d.hit('^Enregistrer$', { after: 2500 });
    assert.deepEqual(w.docOf('delivery').brands.list.map((x) => x.name), ['Smashlab', 'Blue Tacos']); assert.equal(w.docOf('delivery').prices[a.id].by.glovo, 95, 'the prices stay');
    assert.deepEqual(d.errors, []);
  });

  for (const sky of [false, true]) await run(`a press on the letter puts the logo, on the till and on the ticket (${sky ? 'logo new look' : 'logo today’s look'})`, async (t) => {
    settings(NAMES);
    const d = await w.dashboard(t, 'laptop', { nav: 'menu', ...(sky ? { storage: { kiwiSky: '1' } } : {}) }); await sleep(2500);
    await d.hit('^\\s*Livraison\\s*$', { after: 1500 });
    const put = async (name, file) => {
      const at = await d.page.evaluate((n) => { const e = [...document.querySelectorAll('button')].filter((x) => (x.getAttribute('aria-label') || '') === 'Choisir le logo de ' + n && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden').pop(); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, name);
      await sleep(500); const again = await d.page.evaluate((n) => { const e = [...document.querySelectorAll('button')].filter((x) => (x.getAttribute('aria-label') || '') === 'Choisir le logo de ' + n && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden').pop(), r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, name);
      const [pick] = await Promise.all([d.page.waitForFileChooser({ timeout: 8000 }), d.page.mouse.click(again.x, again.y)]); void at; await pick.accept([file]); await sleep(1200);
    };
    for (const [n, f] of LOGOS) await put(n, f);
    await shot(d, '8-logos' + (sky ? '-sky' : ''));
    await d.hit('^Enregistrer$', { after: 2500 });
    const list = w.docOf('delivery').brands.list; assert.deepEqual(list.map((x) => x.name), NAMES);
    for (const [n] of LOGOS) { const x = list.find((y) => y.name === n); assert.match(x.pic, /^data:image\/(webp|png|jpeg);base64,/); assert.ok(x.ink.w > 20 && x.ink.w <= 264, 'its printed width'); assert.ok(Buffer.from(x.ink.d, 'base64').some((b) => b), 'something is printed'); }
    assert.equal(list.find((x) => x.name === 'Roi de Frite').pic, undefined, 'no logo was chosen for that one'); assert.deepEqual(d.errors, []);
    t.step('the till: logos on the buttons, the letter for the one without'); const k = await open(t, { printer: true }); await go(k, 'glovo');
    assert.deepEqual(await k.page.evaluate(() => [...document.querySelectorAll('.kdl-pick-card [data-kdl-brand]')].map((x) => (x.querySelector('img') ? 'logo' : x.querySelector('.kdl-mono').textContent))), ['logo', 'logo', 'R', 'logo']);
    await shot(k, '9-picker'); await k.tap('[data-kdl-brand="Smashlab"]', { after: 900 }); await dish(k, a.id); await shot(k, '10-band'); await k.hit('^Envoyer · Glovo$', { after: 2600 }); await shot(k, '11-board');
    const raw = await k.page.evaluate(() => window.__printer.sent.map((x) => x.b64)); assert.equal(raw.length, 1); const bytes = Buffer.from(raw[0], 'base64'), ink = list.find((x) => x.name === 'Smashlab').ink, first = Buffer.from(ink.d, 'base64').subarray(0, ink.w * 3);
    const at = bytes.indexOf(Buffer.concat([Buffer.from([0x1b, 0x2a, 33, ink.w & 255, ink.w >> 8]), first])); assert.ok(at > 0, 'the logo is on the kitchen ticket'); assert.ok(at < bytes.indexOf('SMASHLAB'), 'above its name');
    if (shots) fs.writeFileSync(`${shots}/ticket.bin`, bytes); assert.deepEqual(k.errors, []);
  });

  const CATS = JSON.parse(w.db.prepare('SELECT data FROM menus WHERE merchant = ?').get(w.merchant).data), cid = (n) => CATS.cats.find((c) => c.name === n).id, of = (...n) => CATS.items.filter((i) => n.map(cid).includes(i.catId)).map((i) => String(i.id)).sort();
  const shown = (d) => d.page.evaluate(() => { const all = (r) => [...r.querySelectorAll('.tile[data-item]'), ...[...r.querySelectorAll('*')].filter((e) => e.shadowRoot).flatMap((e) => all(e.shadowRoot))]; return all(document).filter((x) => x.getClientRects().length).map((x) => x.dataset.item).sort(); });
  const pills = (d) => d.page.evaluate(() => [...document.querySelectorAll('#cat-pills .cat-pill')].map((x) => x.textContent.replace(/\s+/g, '').replace(/(\d+)$/, ' $1')));
  await run('own menu: each brand opens its sections, and what is shared', async (t) => {
    settings([{ name: 'Blue Tacos', cats: [cid('Plats')] }, { name: 'Smashlab', cats: [cid('Entrées')] }, { name: 'Roi de Frite' }]);
    const d = await open(t), take = async (n) => { await go(d, 'glovo'); await d.tap(`[data-kdl-brand="${n}"]`, { after: 900 }); };
    await take('Blue Tacos'); assert.deepEqual(await shown(d), of('Plats', 'Boissons')); assert.deepEqual(await pills(d), ['Tout 8', 'Plats 4', 'Boissons 4']); await shot(d, '12-own-menu');
    t.step('the brand is corrected on a section the other one does not have'); await d.tap(`#cat-pills [data-cat="${cid('Plats')}"]`, { after: 600 }); await dish(d, a.id);
    await d.tap('.kdl-band-brand', { after: 700 }); await d.tap('[data-kdl-brand="Smashlab"]', { after: 900 });
    assert.deepEqual(await shown(d), of('Entrées', 'Boissons')); assert.deepEqual(await pills(d), ['Tout 6', 'Entrées 2', 'Boissons 4']); assert.equal(await d.page.evaluate(() => cart.filter((l) => l.kind !== 'fee').length), 1, 'the dish already entered stays');
    t.step('a brand that chose nothing has the whole menu'); await d.tap('.kdl-band-brand', { after: 700 }); await d.tap('[data-kdl-brand="Roi de Frite"]', { after: 900 }); assert.equal((await shown(d)).length, 10);
    await d.tap('.kdl-band-brand', { after: 700 }); await d.tap('[data-kdl-brand="Smashlab"]', { after: 900 });
    t.step('sent, then the counter: the whole menu is back'); await d.hit('^Envoyer · Glovo$', { after: 2600 }); await d.hit('^Nouvelle commande$', { after: 1200 });
    assert.equal((await shown(d)).length, 10); assert.deepEqual(await pills(d), ['Tout 10', 'Plats 4', 'Entrées 2', 'Boissons 4']); assert.deepEqual(d.errors, []);
  });
  for (const sky of [false, true]) await run(`own menu in the settings (${sky ? 'own new look' : 'own today’s look'})`, async (t) => {
    settings(['Blue Tacos', 'Smashlab']);
    const d = await w.dashboard(t, 'laptop', { nav: 'menu', ...(sky ? { storage: { kiwiSky: '1' } } : {}) }); await sleep(2500); await d.hit('^\\s*Livraison\\s*$', { after: 1500 });
    const press = async (label, text) => { const find = () => d.page.evaluate(([l, x]) => { const e = [...document.querySelectorAll('button')].filter((b) => (l ? b.getAttribute('aria-label') === l : b.textContent.trim() === x && b.hasAttribute('aria-pressed') && b.closest('.kdl-brand-menu,.pg-own')) && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').pop(); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, [label, text]); await find(); await sleep(500); const at = await find(); assert.ok(at, (label || text) + ' is there'); await d.page.mouse.click(at.x, at.y); await sleep(900); };
    await press('La carte de Blue Tacos'); await press('', 'Plats'); await press('', 'Boissons'); await press('', 'Boissons'); await shot(d, '13-own' + (sky ? '-sky' : ''));
    assert.match(await d.page.evaluate(() => document.body.innerText), /Plats et le commun/);
    t.step('two quick presses both count'); const two = await d.page.evaluate(() => ['Entrées', 'Boissons'].map((x) => { const e = [...document.querySelectorAll('button[aria-pressed]')].filter((b) => b.textContent.trim() === x && b.closest('.kdl-brand-menu,.pg-own') && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').pop(), r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
    for (const again of [0, 1]) { for (const q of two) await d.page.mouse.click(q.x, q.y); await sleep(900); assert.equal(/Plats, Entrées, Boissons/.test(await d.page.evaluate(() => document.body.innerText)), !again, again ? 'both are left' : 'both are taken'); }
    await press('La carte de Smashlab'); await press('', 'Entrées'); await d.hit('^Enregistrer$', { after: 2500 });
    assert.deepEqual(w.docOf('delivery').brands.list, [{ name: 'Blue Tacos', cats: [cid('Plats')] }, { name: 'Smashlab', cats: [cid('Entrées')] }]); assert.deepEqual(d.errors, []);
  });

  await run('a device from before the brands saves its prices: the brands stay', async () => {
    settings(NAMES); const doc = w.docOf('delivery'); delete doc.brands; doc.updatedAt = Date.now();
    const cur = w.sql('SELECT rev FROM store_docs WHERE merchant = ? AND feature = ?', w.merchant, 'delivery')[0];
    const r = await fetch(`${w.base}/api/store?merchant=${w.merchant}&feature=delivery`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `${w.ownerCookie.name}=${w.ownerCookie.value}`, Origin: w.base }, body: JSON.stringify({ merchant: w.merchant, feature: 'delivery', data: doc, rev: cur.rev, baseRev: cur.rev }) });
    assert.equal(r.status, 200, await r.text()); assert.deepEqual(w.docOf('delivery').brands.list, NAMES);
  });
} finally { fs.rmSync(dir, { recursive: true, force: true }); await w.stop(); await w.S.finish(); }
