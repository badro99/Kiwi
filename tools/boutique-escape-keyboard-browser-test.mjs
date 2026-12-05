#!/usr/bin/env node
/* Caisse boutique · Échap et le retour du focus sur téléphone et tablette, clavier ouvert (r22, boutiquetill#A1).
 * boutique-escape-browser-test couvre le bureau. Sur un téléphone ou une tablette dont le clavier
 * virtuel mange la moitié de l'écran, la vendeuse tape un montant partiel dans l'encaissement
 * (« Montant… ») : Échap fermait tout l'encaissement (la part tapée perdue) et le focus tombait sur
 * le corps de la page, loin d'« Encaisser ». Vraie démo, peau 2027, vraies touches, fenêtre réduite
 * à la hauteur laissée par le clavier.
 *  1. fiche article ouverte depuis une carte : Échap la ferme, la carte garde le focus ;
 *  2. encaissement, montant en cours de saisie : Échap n'annule que la saisie (l'encaissement reste,
 *     « Tout » revient, « Montant… » a le focus) ; un second Échap ferme l'encaissement et rend le
 *     focus à « Encaisser ».
 * BOUTIQUE_SRC / CHECKOUT_SRC : anciens assets/pos-boutique.js et assets/pos-boutique/checkout.js copiés
 * à leur place le temps de la preuve rouge (le serveur du banc lit le disque). */
import assert from 'node:assert/strict';
import { harness, demoPage, sleep } from './surface-matrix-lib.mjs';

const h = await harness('boutique-escape-keyboard');
/* The height left once the on-screen keyboard is up. */
const KEYBOARD = { phone: { width: 390, height: 430, isMobile: true, hasTouch: true }, tablet: { width: 1024, height: 420, isMobile: true, hasTouch: true } };

async function till(t, viewport) {
  const { ctx, page } = await demoPage(h, 'fr', viewport, { 'kiwiSkin2027:till': '1' });
  t.defer(() => ctx.close());
  t.watch(page);
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.setViewport(KEYBOARD[viewport]);
  // coverage: surface=caisse-boutique locale=fr viewport=phone
  // coverage: surface=caisse-boutique locale=fr viewport=tablet
  await page.goto(h.base + '/kiwi-caisse.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
  await sleep(500);
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
  await page.waitForSelector('#pos-boutique.is-on', { visible: true, timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.kiwi-greet.is-visible'), { timeout: 8000 });
  await page.waitForSelector('#pos-boutique k-button[data-bq-tk-act]', { timeout: 15000 });   // the 2027 kit drives the till
  await sleep(600);
  return page;
}
/* What holds the focus, through shadow roots. */
const focused = (page) => page.evaluate(() => {
  let a = document.activeElement;
  while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
  if (!a || a === document.body) return 'body';
  if (a.id) return '#' + a.id;
  if (a.dataset.bqShare) return 'share:' + a.dataset.bqShare;
  if (a.dataset.bqItem) return 'card';
  return a.tagName;
});
const isOpen = (page, sel) => page.$eval(sel, (v) => v.classList.contains('is-open'));

for (const viewport of ['phone', 'tablet']) {
  await h.S.run(`fiche article · Échap la ferme, la carte garde le focus · ${viewport} clavier ouvert`, async (t) => {
    const page = await till(t, viewport);
    const card = await page.$('[data-bq-item]:not(.is-out)');
    await card.focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#bq-sheet-veil.is-open', { timeout: 5000 });
    await page.keyboard.press('Escape');
    await sleep(400);
    assert.equal(await isOpen(page, '#bq-sheet-veil'), false, 'Escape closes the product sheet');
    assert.equal(await focused(page), 'card', 'focus is back on the card');
    assert.deepEqual(page.errors, []);
  });

  await h.S.run(`encaissement · Échap annule le montant tapé, puis ferme et rend le focus à Encaisser · ${viewport} clavier ouvert`, async (t) => {
    const page = await till(t, viewport);
    t.step('one article on the ticket');
    await page.click('[data-bq-item]:not(.is-out)');
    await page.waitForSelector('#bq-sheet-add', { visible: true, timeout: 5000 });
    await page.click('#bq-sheet-add');
    await page.waitForSelector('#bq-sheet-veil.is-open', { hidden: true, timeout: 5000 });
    t.step('Encaisser, from the keyboard');
    const opener = await page.evaluate(() => {
      const b = [...document.querySelectorAll('#bq-ticket button, #bq-ticket k-button')].find((x) => /^Encaisser/.test(x.textContent.trim()) && x.getBoundingClientRect().width);
      b.focus(); b.click();
      let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
      return a && a.id ? '#' + a.id : a && a.tagName;
    });
    await page.waitForSelector('#bq-pay-veil.is-open [data-bq-share="x"]', { visible: true, timeout: 5000 });

    t.step('a partial amount, the keyboard up');
    await page.click('#bq-paym [data-bq-share="x"]');
    await page.waitForSelector('#bq-split-in:not([hidden])', { visible: true, timeout: 3000 });
    assert.equal(await focused(page), '#bq-split-in', 'the amount field takes the cursor');
    const field = await page.$eval('#bq-split-in', (i) => { const r = i.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight }; });
    assert.ok(field.bottom <= field.vh && field.top >= 0, 'the field is visible above the keyboard: ' + JSON.stringify(field));
    await page.keyboard.type('100');

    t.step('Escape inside the field');
    await page.keyboard.press('Escape');
    await sleep(400);
    assert.equal(await isOpen(page, '#bq-pay-veil'), true, 'the payment stays open: Escape cancels the typed amount only (old code closed the whole payment)');
    assert.equal(await page.$eval('#bq-split-in', (i) => i.hidden || !i.getBoundingClientRect().width), true, 'the amount field is put away');
    assert.equal(await page.$eval('#bq-paym [data-bq-share="1"]', (b) => b.classList.contains('is-on')), true, '« Tout » is back');
    assert.equal(await focused(page), 'share:x', 'focus on « Montant… », where the cashier left');

    t.step('Escape again');
    await page.keyboard.press('Escape');
    await sleep(400);
    assert.equal(await isOpen(page, '#bq-pay-veil'), false, 'the second Escape closes the payment');
    assert.equal(await focused(page), opener, 'focus is back on Encaisser (' + opener + '), not on the page body');
    assert.deepEqual(page.errors, []);
  });
}

await h.close();
await h.S.finish();
