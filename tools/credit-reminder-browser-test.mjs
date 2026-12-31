#!/usr/bin/env node
/* « Le rappel WhatsApp est préparé dans la langue du client. »
 *
 *   node tools/credit-reminder-browser-test.mjs
 *
 * Avant le 31 décembre 2026 : la caisse des vraies épiceries n'avait aucun rappel, l'ancienne l'écrivait dans la
 * langue de la caisse, et la langue choisie pour un relevé s'oubliait en fermant. Joué ici : une dette au
 * supermarché, le rappel en arabe, la même langue au carnet du patron, puis le choix du patron relu à la caisse. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';
import { scannerBurst } from './scanner-burst.mjs';

const ean = (b) => { let s = 0; for (let i = 0; i < 12; i++) s += +b[i] * (i % 2 ? 3 : 1); return b + ((10 - (s % 10)) % 10); };
const OIL = ean('611100000001'), PIC = process.env.PICS;
const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'rappel-carnet' });
const quiet = (d) => d.errors.filter((e) => !/WebSocket/.test(e));
const said = (d) => d.page.$eval('.krb-remind textarea', (e) => e.value.replace(/[\u00a0\u202f]/g, ' '));
const accountPage = async (d) => { await d.hit('^Plus$'); await sleep(500); await d.hit('Crédit clients'); await d.until(() => !!document.querySelector('.krb-card'), null, 15000); await d.tap('.krb-card'); assert.ok(await d.until(() => !!document.querySelector('[data-krb-remind]'), null, 8000), 'le rappel est sur la page du client'); await sleep(700); };
try {
  await shop.S.run('supermarché : le rappel part dans la langue du client, et la langue reste sur sa fiche', async (t) => {
    const d = await shop.till(t, 'tablet');
    await d.hit('^Ouvrir la caisse$'); await d.keys('200'); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(1200);
    await d.page.evaluate((code) => { const C = window.KiwiBoutiqueCatalog; C.batch(() => { const c = C.addCategory('Épicerie'), p = C.addProduct({ kind: 'tu', name: 'Huile de table 1 L', categoryId: c.id, priceMAD: 21.5, cost: 18 }), v = C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock: 12 }).variant; C.attachBarcode(v.id, code); }); }, OIL);
    await sleep(1800);

    t.step('Hassan prend une bouteille sur son compte');
    await scannerBurst(d.page, OIL); await sleep(400);
    await d.tap('[data-bq-tk-act=client]'); await sleep(400); await d.hit('.', { sel: '#bq-cl-new' }); await sleep(300); await d.page.click('#bq-cl-name'); await d.type('Hassan Idrissi'); await d.page.click('#bq-cl-tel'); await d.type('0612345678');
    await d.hit('.', { sel: '#bq-cl-create' }); await sleep(700); await d.hit('Encaisser'); await sleep(400); await d.hit('Compte client', { sel: '[data-bq-m="compte"]' }); await sleep(400);
    await d.hit('.', { sel: '[data-acct-ok]' }); await d.hit('^Sans date$', { wait: 6000 }); await sleep(1500);

    t.step('le rappel, en arabe');
    await accountPage(d); await d.tap('[data-krb-remind]'); await sleep(300);
    assert.match(await said(d), /^Bonjour Hassan Idrissi, [^]*il reste 21,50 MAD sur le carnet/);
    if (PIC) await d.page.screenshot({ path: PIC + '/rm-till.png' });
    await d.tap('[data-krb-lang=ar]'); await sleep(900);
    const ar = await said(d); assert.match(ar, /^السلام عليكم Hassan Idrissi[^]*21,50 MAD/); assert.doesNotMatch(ar, /Bonjour|carnet/);
    if (PIC) await d.page.screenshot({ path: PIC + '/rm-till-ar.png' });
    await d.page.evaluate(() => { window.open = (u) => { window.__wa = u; return null; }; }); await d.tap('[data-krb-remind-go]');
    const url = await d.page.evaluate(() => window.__wa); assert.match(url, /^https:\/\/wa\.me\/212612345678\?text=/); assert.equal(decodeURIComponent(url.split('?text=')[1]).replace(/[\u00a0\u202f]/g, ' '), ar);
    const lang = () => (shop.sql("SELECT lang FROM credit_accounts WHERE source = 'client'")[0] || {}).lang;
    for (let i = 0; i < 40 && lang() !== 'ar'; i++) await sleep(150); assert.equal(lang(), 'ar', 'sa fiche la garde');

    t.step('le patron la voit, et la change');
    const desk = await shop.dashboard(t, 'desktop', { nav: 'credit' }); await desk.hit('Tous les débiteurs'); await sleep(500);
    const on = () => desk.page.evaluate(() => [...document.querySelectorAll('.cb-langs [aria-pressed=true]')].map((e) => e.dataset.arg.split('|')[1]));
    await desk.hit('Hassan Idrissi'); await desk.until(() => !!document.querySelector('.cb-langs')); await sleep(500);
    if (PIC) await desk.page.screenshot({ path: PIC + '/rm-desk.png' });
    assert.deepEqual(await on(), ['ar'], 'la langue choisie à la caisse');
    await desk.tap('.cb-langs [lang=ar]'); await sleep(200); assert.deepEqual(await on(), ['darija']);
    for (let i = 0; i < 40 && lang() !== 'darija'; i++) await sleep(150); assert.equal(lang(), 'darija');

    t.step('la caisse suit');
    await d.hit('.', { sel: '.krb-back' }); await d.tap('.krb-card'); await d.until(() => !!document.querySelector('[data-krb-remind]')); await sleep(1200); await d.tap('[data-krb-remind]'); await sleep(300);
    assert.match(await said(d), /فالكريدي/);
    await d.tap('[data-krb-lang=en]'); assert.match(await said(d), /^Hello Hassan Idrissi/); for (let i = 0; i < 40 && lang() !== 'en'; i++) await sleep(150); assert.equal(lang(), 'en');
    assert.deepEqual([d, desk].flatMap(quiet), []);
  });
} finally { process.exit(await shop.S.finish({ exit: false })); }
