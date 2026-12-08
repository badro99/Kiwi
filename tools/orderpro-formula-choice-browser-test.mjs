#!/usr/bin/env node
/* OrderPro · une formule dont un choix montre sa photo, jusqu'à la commande
 * acceptée (r22, orderpro#B2).
 *
 * Avant, orderpro-formula-choice-images-test lisait le code : six regex sur la
 * source (l'opt-in, la classe de la grille, l'image paresseuse, le CSS). Ici, la
 * vraie page OrderPro.html dans Chromium, téléphone, français, Design 2027, et
 * derrière elle les VRAIES routes sur SQLite : GET /api/menu (la carte publiée,
 * passée par sanitizeMenu et publicMenu), POST /api/order/session, POST
 * /api/order, puis la file du commerçant (GET /api/order/queue, session
 * propriétaire) pour lire ce qui a été accepté.
 *  1 · l'étape « Pâtes » s'affiche en cartes photo : le rigatoni (photo +
 *      opt-in) porte SA photo, paresseuse et décodée à part, chargée ; la penne
 *      (photo, opt-in refusé) n'en montre aucune, seulement son initiale ;
 *  2 · l'étape « Sauce » (photo sans opt-in, carte publiée avant l'option)
 *      reste en texte ;
 *  3 · deux colonnes sur un téléphone, une seule sous 350 px ;
 *  4 · le client choisit rigatoni et pesto, le prix suit (60 + 8), la formule
 *      part en cuisine ;
 *  5 · la commande acceptée par le serveur porte la formule et, sous elle, les
 *      deux composants choisis à leur créneau, au prix recalculé côté serveur.
 * Rouge si une photo sort sans opt-in, si les choix ne partent pas avec la
 * commande, ou si le serveur ne les retient pas. */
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

/* ── Un restaurant OrderPro et sa carte publiée : une formule, ses pièces. ── */
const MERCHANT = 'formula-photo-test';
const carte = {
  cats: [{ id: 'pates', name: 'Pâtes' }],
  items: [
    { id: 'formule', catId: 'pates', name: 'Prépare tes pâtes', price: 60, avail: true,
      formula: { slots: [
        { id: 'pasta', label: 'Pâtes', min: 1, max: 1, choices: [{ itemId: 'rigatoni' }, { itemId: 'penne' }] },
        { id: 'sauce', label: 'Sauce', min: 0, max: 1, choices: [{ itemId: 'pesto', extra: 8 }, { itemId: 'arrabbiata', extra: 6 }] },
      ] } },
    { id: 'rigatoni', catId: 'pates', name: 'Rigatoni', price: 30, avail: true, formulaOnly: true, photo: '/api/media/rigatoni.png', showPhotoInFormulas: true },
    { id: 'penne', catId: 'pates', name: 'Penne', price: 30, avail: true, formulaOnly: true, photo: '/api/media/penne.png', showPhotoInFormulas: false },
    { id: 'pesto', catId: 'pates', name: 'Pesto', price: 8, avail: true, formulaOnly: true, photo: '/api/media/pesto.png' },
    { id: 'arrabbiata', catId: 'pates', name: 'Arrabbiata', price: 6, avail: true, formulaOnly: true },
  ],
};
const api = await orderProRoutes({ root, merchant: MERCHANT, carte });
const { base, orders, photosServed } = api;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const S = suite('orderpro-formula-choice', { browser });
let checks = 0;
const check = (yes, msg, detail) => { assert.ok(yes, msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); checks++; console.log('  ✓ ' + msg); };
try {
  await S.run('phone FR · photo choices in a formula, chosen, sent, accepted', async (tr) => {
    // coverage: surface=orderpro locale=fr viewport=phone
    const page = await openGuest({ browser, tr, base, merchant: MERCHANT, table: 12, ready: '[data-card="formule"]' });
    const errors = page.errors;
    check(!(await page.$('[data-card="rigatoni"]')), 'formula-only pieces stay off the carte, only the formula is listed');

    tr.step('open the formula');
    await tap(page, '[data-add="formule"]');
    await page.waitForSelector('#custom-sheet.is-open .option-group', { visible: true, timeout: 5000 });
    await settled(page, '#custom-sheet .custom-scroll');
    const groups = await page.$$eval('#custom-options .option-group', (els) => els.map((g) => ({
      key: g.dataset.opt, visual: g.classList.contains('has-choice-images'),
      chips: [...g.querySelectorAll('.option-chip')].map((c) => {
        const img = c.querySelector('.option-choice-media img');
        return { id: c.dataset.choice, img: img ? { src: new URL(img.src).pathname, loading: img.loading, decoding: img.decoding } : null,
          fallback: (c.querySelector('.option-choice-fallback') || {}).textContent || '' };
      }),
    })));
    const pasta = groups.find((g) => /pasta$/.test(g.key)), sauce = groups.find((g) => /sauce$/.test(g.key));
    check(pasta && pasta.visual, 'the « Pâtes » stage, which holds an opted-in photo, is laid out as photo cards', groups);
    const rig = pasta.chips.find((c) => c.id === 'rigatoni'), pen = pasta.chips.find((c) => c.id === 'penne');
    check(rig.img && rig.img.src === '/api/media/rigatoni.png' && rig.img.loading === 'lazy' && rig.img.decoding === 'async',
      'the rigatoni card shows its own photo, lazy and decoded off the main thread', rig);
    check(!pen.img && pen.fallback === 'P', 'the penne, whose owner kept its photo out of formulas, shows its initial and no photo', pen);
    check(sauce && !sauce.visual && sauce.chips.every((c) => !c.img && !c.fallback), 'the « Sauce » stage, published before the option existed, stays text only', sauce);
    await page.waitForFunction(() => { const i = document.querySelector('.option-choice-media img'); i && i.scrollIntoView({ block: 'center' }); return i && i.complete && i.naturalWidth > 0; }, { timeout: 5000 });
    check(photosServed.includes('/api/media/rigatoni.png') && !photosServed.some((p) => /penne|pesto/.test(p)),
      'only the opted-in photo is ever fetched', photosServed);
    const columns = () => page.$eval('#custom-options .option-group.has-choice-images .option-chips', (e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
    check(await columns() === 2, 'photo choices sit two by two on a phone');
    await page.setViewport({ width: 340, height: 844, isMobile: true, hasTouch: true });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.option-group.has-choice-images .option-chips')).gridTemplateColumns.split(' ').length === 1, { timeout: 3000 }).catch(() => {});
    check(await columns() === 1, 'and one per row on a very narrow phone');
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });

    tr.step('choose rigatoni and pesto, add the formula');
    await tap(page, `.option-group[data-opt="${pasta.key}"] .option-chip[data-choice="rigatoni"]`);
    await tap(page, `.option-group[data-opt="${sauce.key}"] .option-chip[data-choice="pesto"]`);
    const chosen = await page.$$eval('#custom-options .option-chip.is-active', (els) => els.map((e) => e.dataset.choice).sort());
    check(JSON.stringify(chosen) === '["pesto","rigatoni"]', 'both taps are held, one choice per stage', chosen);
    check(/68 MAD/.test(await page.$eval('#custom-price-value', (e) => e.textContent)), 'the price follows the paid sauce: 60 + 8 = 68 MAD');
    await tap(page, '#custom-add-btn');
    await page.waitForFunction(() => !document.querySelector('#custom-sheet.is-open'), { timeout: 5000 });

    tr.step('send the order');
    await sendCart(page);

    const sent = orders[orders.length - 1] || { lines: [] };
    const parent = sent.lines.find((l) => l.id === 'formule');
    const parts = sent.lines.filter((l) => l.kind === 'formula-part').map((l) => ({ id: l.id, slot: l.formulaSlotId, uid: l.formulaUid === (parent && parent.formulaUid) }));
    check(orders.length === 1 && parent && parent.kind === 'formula', 'one order goes to the real route, the formula as its own line', sent.lines);
    check(JSON.stringify(parts) === JSON.stringify([{ id: 'rigatoni', slot: 'pasta', uid: true }, { id: 'pesto', slot: 'sauce', uid: true }]),
      'under it, the two chosen pieces at their stage, bound to that formula', parts);

    const { orders: accepted = [] } = await api.queue();
    const order = accepted[0] || {};
    const lines = (order.lines || order.items || []).map((l) => ({ id: l.id, kind: l.kind || '', slot: l.formulaSlotId || '', price: Number(l.price) }));
    check(accepted.length === 1, 'the merchant’s queue holds the order: the server accepted it', accepted.map((o) => o.status));
    check(lines.some((l) => l.id === 'formule' && l.kind === 'formula')
      && lines.some((l) => l.id === 'rigatoni' && l.kind === 'formula-part' && l.slot === 'pasta')
      && lines.some((l) => l.id === 'pesto' && l.kind === 'formula-part' && l.slot === 'sauce')
      && !lines.some((l) => l.id === 'penne'), 'the accepted order keeps the formula and exactly the rigatoni and pesto chosen', lines);
    check(Number(order.total) === 68, 'priced by the server from the published carte: 68 MAD', order.total);
    check(errors.length === 0, 'no page error', errors);
  });
} finally {
  await browser.close().catch(() => {});
  await api.close();
}
console.log(`✓ orderpro-formula-choice · ${checks} checks`);
process.exit(await S.finish({ exit: false }));
