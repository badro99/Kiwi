#!/usr/bin/env node
/* OrderPro · l'addition partagée tient quand la caisse décide pendant qu'on la
 * partage (r22, orderpro#B1, assets/orderpro/payment.js).
 *
 * orderpro-money-properties-test prouve les centimes d'un partage sur un faux
 * DOM. Ce qu'il ne pouvait pas voir : le statut des commandes revient tout seul
 * (LIVE, toutes les 4 s) pendant que la tablée a la feuille ouverte. Ici, la
 * vraie page OrderPro.html dans Chromium, et derrière elle les vraies routes sur
 * SQLite (carte, session, commande, statut) ; la caisse refuse par la vraie
 * file du commerçant.
 *  1 · deux commandes envoyées (tajine + harira, puis un thé) ;
 *  2 · addition ouverte, pourboire 10 %, partage « Par article » à deux :
 *      la personne 1 prend le tajine et la harira, la personne 2 le thé ; au clavier, le
 *      choix de la personne 2 garde le focus sur son onglet ;
 *  3 · la caisse refuse la première commande. Au retour du statut, feuille
 *      toujours ouverte : le tajine refusé sort du partage, le thé reste à la
 *      personne 2 (et ne glisse pas vers la personne 1 comme le faisait
 *      l'ancien index de ligne), les montants suivent (0 MAD et 22 MAD, le
 *      titre 22 MAD), le pourboire reste à 10 %, et le focus n'a pas bougé ;
 *  4 · « Confirmer le partage » annonce les parts recalculées.
 * Témoin : sans refus, un statut qui avance (« acceptée ») ne touche à rien. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { orderProRoutes, openGuest, tap, settled, sendCart } from './orderpro-routes-lib.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const carte = {
  cats: [{ id: 'plats', name: 'Plats' }, { id: 'boissons', name: 'Boissons' }],
  items: [
    { id: 'tajine', catId: 'plats', name: 'Tajine kefta', price: 70, avail: true },
    { id: 'harira', catId: 'plats', name: 'Harira', price: 25, avail: true },
    { id: 'the', catId: 'boissons', name: 'Thé à la menthe', price: 20, avail: true },
  ],
};
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const S = suite('orderpro-split-refresh', { browser });
let checks = 0;
const check = (yes, msg, detail) => { assert.ok(yes, msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); checks++; console.log('  ✓ ' + msg); };

/* What the table sees of its split, read off the screen. */
const splitView = (page) => page.evaluate(() => ({
  open: document.getElementById('split-sheet').classList.contains('is-open'),
  subtitle: document.getElementById('split-subtitle').textContent.replace(/\s+/g, ' ').trim(),
  people: [...document.querySelectorAll('#split-people-tabs [data-split-person]')].map((b) => b.querySelector('.val').textContent.replace(/\s+/g, ' ').trim()),
  pool: [...document.querySelectorAll('#split-items-pool [data-split-item]')].map((el) => ({
    name: el.querySelector('.name').textContent.trim(),
    owner: el.classList.contains('is-mine') ? 'selected' : (el.getAttribute('data-owner') || ''),
  })),
  focus: document.activeElement && document.activeElement.getAttribute('data-split-person'),
  tip: (document.querySelector('.tip-chip.is-active') || {}).textContent,
  billTotal: document.getElementById('bill-total-value').textContent.replace(/\s+/g, ' ').trim(),
}));
/* Tap a dish in the pool for the selected person, and wait until it is theirs. */
async function take(page, name) {
  const find = (n) => [...document.querySelectorAll('#split-items-pool [data-split-item]')].find((el) => el.querySelector('.name').textContent.trim() === n);
  const mine = () => page.waitForFunction((src, n) => { const el = new Function('return ' + src)()(n); return el && el.classList.contains('is-mine'); }, { timeout: 1500 }, find.toString(), name).then(() => true, () => false);
  /* A sheet still settling can swallow a tap: tap again only if it did not land. */
  for (let i = 0; i < 3; i++) {
    /* La liste se repeint sous le doigt : on attend la ligne au lieu de prendre ce qui est là (« handle.tap is not a function »). */
    const handle = await page.waitForFunction((src, n) => new Function('return ' + src)()(n), { timeout: 5000 }, find.toString(), name);
    await handle.tap();
    if (await mine()) return;
  }
  throw new Error('the pool never gave ' + name + ' to the selected person');
}

async function seatAndOrder(tr, api, merchant, table) {
  // coverage: surface=orderpro locale=fr viewport=phone
  const page = await openGuest({ browser, tr, base: api.base, merchant, table, ready: '[data-card="tajine"]' });
  tr.step('first order: tajine + harira');
  await tap(page, '[data-add="tajine"]');
  await tap(page, '[data-add="harira"]');
  await sendCart(page);
  await page.waitForSelector('#restart-btn', { visible: true, timeout: 8000 });
  await tap(page, '#restart-btn');
  await page.waitForSelector('#screen-menu.is-active [data-add="the"]', { visible: true, timeout: 8000 });
  await new Promise((r) => setTimeout(r, 900)); /* the menu screen slides back in */
  tr.step('second order: a tea');
  await tap(page, '[data-add="the"]');
  await page.waitForFunction(() => /20 MAD/.test(document.getElementById('cart-pill').textContent), { timeout: 5000 });
  await sendCart(page);
  await page.waitForSelector('#restart-btn', { visible: true, timeout: 8000 });
  await tap(page, '#restart-btn');
  await page.waitForSelector('#screen-menu.is-active [data-service="ask-bill"]', { visible: true, timeout: 8000 });
  const { orders } = await api.queue();
  check(orders.length === 2 && orders.every((o) => o.status === 'pending'), 'both orders reached the till, pending', orders.map((o) => o.status));
  return { page, orders };
}

/* The confirmed split, as the guest reads it to the waiter: in the open bill, above « Demander l'addition ». */
const told = (page) => page.evaluate(() => {
  const note = document.getElementById('bill-split'), ask = document.getElementById('bill-confirm-btn').getBoundingClientRect();
  if (!document.getElementById('bill-sheet').classList.contains('is-open')) return '(bill closed)';
  if (note.hidden || !note.offsetHeight) return '(nothing written)';
  return note.innerText.trim().replace(/[\u00a0\u202f]/g, ' ').replace(/\s*\n\s*/g, ' / ') + (ask.top >= 0 && ask.bottom <= innerHeight ? '' : ' (the button is off screen)');
});

async function openSplitByArticle(tr, page) {
  tr.step('open the bill, tip 10 %, split by article between two');
  await new Promise((r) => setTimeout(r, 900)); /* the menu screen slides back in */
  await tap(page, '[data-service="ask-bill"]');
  await page.waitForSelector('#bill-sheet.is-open .tip-chip[data-tip="10"]', { visible: true, timeout: 5000 });
  await settled(page, '#bill-sheet .bill-sheet-panel');
  await tap(page, '.tip-chip[data-tip="10"]');
  await tap(page, '#open-split-btn');
  await page.waitForSelector('#split-sheet.is-open [data-split-mode="article"]', { visible: true, timeout: 5000 });
  await settled(page, '#split-sheet .split-sheet-panel');
  await tap(page, '[data-split-mode="article"]');
  await tap(page, '[data-article-count="2"]');
}

try {
  await S.run('phone FR · the till refuses an order while the table splits by article', async (tr) => {
    const api = await orderProRoutes({ root, merchant: 'split-refresh-test', carte }); tr.defer(() => api.close());
    const { page, orders } = await seatAndOrder(tr, api, 'split-refresh-test', 7);
    await openSplitByArticle(tr, page);
    await take(page, 'Tajine kefta');
    await take(page, 'Harira');
    tr.step('person 2, chosen from the keyboard, takes the tea');
    await page.focus('[data-split-person="1"]');
    await page.keyboard.press('Enter');
    let v = await splitView(page);
    check(v.focus === '1', 'choosing person 2 from the keyboard keeps the focus on their tab', v.focus);
    await take(page, 'Thé à la menthe');
    await page.focus('[data-split-person="1"]');
    v = await splitView(page);
    check(JSON.stringify(v.people) === '["104,50 MAD","22 MAD"]' && v.tip === '10%', 'before: person 1 owes the tajine and the harira (104,50 MAD with tip), person 2 the tea (22 MAD)', v);

    tr.step('the till refuses the first order');
    const first = orders.find((o) => (o.lines || o.items || []).some((l) => l.id === 'tajine'));
    const refused = await api.decide(first.id, 'rejected');
    check(refused.ok && refused.status === 'rejected', 'the till refuses it through the real queue', refused);
    await page.waitForFunction(() => !/Tajine/.test(document.getElementById('bill-items').textContent), { timeout: 12000 });
    await new Promise((r) => setTimeout(r, 300));
    v = await splitView(page);
    check(v.open, 'the split sheet stays open under the table', v.open);
    check(JSON.stringify(v.pool) === JSON.stringify([{ name: 'Thé à la menthe', owner: 'selected' }]),
      'the refused dishes leave the split; the tea is still person 2’s, it did not slide to person 1', v.pool);
    check(JSON.stringify(v.people) === '["0 MAD","22 MAD"]', 'the shares follow: person 1 owes nothing, person 2 22 MAD', v.people);
    check(/22 MAD/.test(v.subtitle) && v.billTotal === '22 MAD', 'the split title and the bill total say 22 MAD', { subtitle: v.subtitle, bill: v.billTotal });
    check(v.tip === '10%', 'the 10 % tip is still chosen');
    check(v.focus === '1', 'the focus is still on person 2’s tab', v.focus);

    tr.step('confirm the split');
    await tap(page, '#split-confirm-btn');
    await page.waitForFunction(() => !document.getElementById('split-sheet').classList.contains('is-open'), { timeout: 5000 });
    check(await told(page) === 'À annoncer au serveur / Conv. 2 · 22 MAD', 'the confirmed split is written in the bill: person 2 owes 22 MAD, nobody is told « 0 MAD »', await told(page));
    check(page.errors.length === 0, 'no page error', page.errors);
  });

  /* 25 décembre 2026 : « 2× Thé » ne se partageait pas entre deux personnes, huit parts égales
     s'écrivaient huit fois, et le résultat passait dans un message de trois secondes, l'addition refermée. */
  await S.run('phone FR · two teas sent together go to two people; the shares stay written in the bill until it changes', async (tr) => {
    const api = await orderProRoutes({ root, merchant: 'split-plates-test', carte }); tr.defer(() => api.close());
    // coverage: surface=orderpro locale=fr viewport=phone
    const page = await openGuest({ browser, tr, base: api.base, merchant: 'split-plates-test', table: 9, ready: '[data-card="tajine"]' });
    const teas = async () => { await tap(page, '[data-add="the"]'); await tap(page, '[data-add="the"]'); await sendCart(page);
      await page.waitForSelector('#restart-btn', { visible: true, timeout: 8000 }); await tap(page, '#restart-btn');
      await page.waitForSelector('#screen-menu.is-active [data-service="ask-bill"]', { visible: true, timeout: 8000 }); await new Promise((r) => setTimeout(r, 900)); };
    const openBill = async () => { await tap(page, '[data-service="ask-bill"]'); await page.waitForSelector('#bill-sheet.is-open #open-split-btn', { visible: true, timeout: 5000 }); await settled(page, '#bill-sheet .bill-sheet-panel'); };
    const openSplit = async () => { await tap(page, '#open-split-btn'); await page.waitForSelector('#split-sheet.is-open', { visible: true, timeout: 5000 }); await settled(page, '#split-sheet .split-sheet-panel'); };
    const confirm = async () => { await tap(page, '#split-confirm-btn'); await page.waitForFunction(() => !document.getElementById('split-sheet').classList.contains('is-open'), { timeout: 5000 }); await settled(page, '#bill-sheet .bill-sheet-panel'); };
    await teas();

    tr.step('by dish, between two');
    await openBill(); await openSplit();
    await tap(page, '[data-split-mode="article"]'); await tap(page, '[data-article-count="2"]');
    let v = await splitView(page);
    check(v.pool.length === 2 && v.pool.every((x) => x.name === 'Thé à la menthe'), 'two teas are two plates to hand out', v.pool);
    await tap(page, '[data-split-item="0"]'); await tap(page, '[data-split-person="1"]'); await tap(page, '[data-split-item="1"]');
    v = await splitView(page);
    check(JSON.stringify(v.people) === '["20 MAD","20 MAD"]', 'one tea each', v.people);
    await confirm();
    check(await told(page) === 'À annoncer au serveur / Conv. 1 · 20 MAD / Conv. 2 · 20 MAD', 'both shares stay in the bill, the button that asks for it in view', await told(page));

    tr.step('in seven equal shares');
    await openSplit(); await tap(page, '[data-split-mode="egal"]'); await tap(page, '[data-egal-count="7"]');
    const rows = await page.evaluate(() => document.getElementById('split-egal-per').innerText.trim().replace(/[\u00a0\u202f]/g, ' ').split('\n'));
    check(JSON.stringify(rows) === '["3 × 5,72 MAD","4 × 5,71 MAD"]', 'seven shares of 40 MAD read as two amounts, to the centime', rows);
    await confirm();
    await page.evaluate(() => document.querySelector('#bill-sheet [data-close-bill]').click()); await new Promise((r) => setTimeout(r, 600));
    await openBill();
    check((await told(page)).startsWith('À annoncer au serveur / 3 × 5,72 MAD / 4 × 5,71 MAD'), 'the waiter arrives, the bill is opened again: still written', await told(page));

    tr.step('two more teas');
    await page.evaluate(() => document.querySelector('#bill-sheet [data-close-bill]').click()); await new Promise((r) => setTimeout(r, 600));
    await teas(); await openBill();
    check(await told(page) === '(nothing written)', 'the bill has changed: the old shares are not announced any more', await told(page));
    check(page.errors.length === 0, 'no page error', page.errors);
  });

  await S.run('phone FR · control: an accepted order changes nothing in the split', async (tr) => {
    const api = await orderProRoutes({ root, merchant: 'split-accept-test', carte }); tr.defer(() => api.close());
    const { page, orders } = await seatAndOrder(tr, api, 'split-accept-test', 8);
    await openSplitByArticle(tr, page);
    await take(page, 'Tajine kefta');
    await take(page, 'Harira');
    await page.focus('[data-split-person="1"]');
    await page.keyboard.press('Enter');
    await take(page, 'Thé à la menthe');
    await page.focus('[data-split-person="1"]');
    const before = await splitView(page);
    const accepted = await api.decide(orders[0].id, 'accepted');
    check(accepted.ok, 'the till accepts an order through the real queue', accepted);
    await page.waitForFunction(() => /Acceptée|Accept|En préparation|cuisine/i.test(document.getElementById('bill-orders').textContent), { timeout: 12000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    const after = await splitView(page);
    check(JSON.stringify(after) === JSON.stringify(before), 'pool, owners, shares, tip and focus are exactly as before', { before, after });
    check(page.errors.length === 0, 'no page error', page.errors);
  });
} finally {
  await browser.close().catch(() => {});
}
console.log(`✓ orderpro-split-refresh · ${checks} checks`);
process.exit(await S.finish({ exit: false }));
