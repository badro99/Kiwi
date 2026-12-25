#!/usr/bin/env node
/* Caisse boutique · l'avoir d'une cliente ne s'offre jamais sur le ticket d'une autre (r22, returns#B2).
 * tools/return-client-guards-test.mjs lisait ces liens dans le texte du code (une expression
 * régulière sur clAvoirTotal et sur le filtre de l'encaissement). Ici, la vraie démo, peau 2027 :
 * Salma Bennis (c2) a l'avoir AV-2031 de 350 MAD.
 *  1. ticket d'une autre cliente : aucun avoir sur le ticket, l'encaissement ne propose que
 *     « Code d’avoir », jamais AV-2031 ;
 *  2. ticket de Salma : « Avoir 350 MAD » sur le ticket, et l'encaissement propose AV-2031 à son nom ;
 *  3. changer de cliente sur le même ticket retire son avoir.
 * Témoins de mutation : la même vérification tourne sur une copie où le filtre par cliente est
 * retiré (sales.js, puis checkout.js) et doit y échouer, sinon le banc ne prouve rien. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { harness, demoPage, sleep } from './surface-matrix-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const h = await harness('avoir-customer-link');

/* Optional mutations, served in place of the real file for one run. */
async function till(t, mutate = null) {
  const routes = {};
  const { ctx, page } = await demoPage(h, 'fr', 'tablet', { 'kiwiSkin2027:till': '1' }, routes);
  t.defer(() => ctx.close());
  t.watch(page);
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  if (mutate) {
    const src = fs.readFileSync(path.join(ROOT, mutate.file), 'utf8');
    assert.ok(src.includes(mutate.from), 'mutation anchor present in ' + mutate.file);
    const body = src.replace(mutate.from, mutate.to);
    page.on('request', () => {});
    await page.setRequestInterception(true);
    page.removeAllListeners('request');
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.pathname === '/' + mutate.file) return r.respond({ status: 200, contentType: 'text/javascript', body });
      if (u.pathname.startsWith('/api/')) return r.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
      return u.origin === new URL(h.base).origin || r.url().startsWith('data:') ? r.continue() : r.abort();
    });
  }
  // coverage: surface=caisse-boutique locale=fr viewport=tablet
  await page.goto(h.base + '/kiwi-caisse.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
  await sleep(500);
  await page.evaluate(() => window.KiwiPosDispatch.unlockById('boutique'));
  await page.waitForSelector('#pos-boutique.is-on', { visible: true, timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.kiwi-greet.is-visible'), { timeout: 8000 });
  await sleep(600);
  await page.click('[data-bq-item]:not(.is-out)');
  await page.waitForSelector('#bq-sheet-add', { visible: true, timeout: 5000 });
  await page.click('#bq-sheet-add');
  await page.waitForSelector('#bq-sheet-veil.is-open', { hidden: true, timeout: 5000 });
  return page;
}
async function customer(page, id) {
  await page.evaluate(() => document.querySelector('#bq-tk-client').click());
  await page.waitForSelector(`#bq-client-veil.is-open [data-bq-cl="${id}"]`, { visible: true, timeout: 5000 });
  await page.evaluate((id) => document.querySelector(`[data-bq-cl="${id}"]`).click(), id);
  await page.waitForSelector('#bq-client-veil.is-open', { hidden: true, timeout: 5000 });
  await sleep(300);
}
const chip = (page) => page.evaluate(() => { const c = document.querySelector('#bq-ticket [data-bq-tk-av]'); return c ? c.textContent.trim() : ''; });
async function payOffer(page) {
  await page.evaluate(() => [...document.querySelectorAll('#bq-ticket button, #bq-ticket k-button')].find((x) => /^Encaisser/.test(x.textContent.trim()) && x.getBoundingClientRect().width).click());
  await page.waitForSelector('#bq-pay-veil.is-open [data-bq-m="avoir"]', { timeout: 5000 });
  const text = await page.$eval('#bq-pay-veil [data-bq-m="avoir"]', (b) => b.textContent.replace(/\s+/g, ' ').trim());
  await page.evaluate(() => document.querySelector('#bq-paym [data-bq-close]').click());
  await page.waitForSelector('#bq-pay-veil.is-open', { hidden: true, timeout: 5000 });
  return text;
}
/* The pair of outcomes this suite holds, on whatever code the page runs. */
async function outcomes(page) {
  await customer(page, 'c1');
  const other = { chip: await chip(page), offer: await payOffer(page) };
  await customer(page, 'c2');
  const hers = { chip: await chip(page), offer: await payOffer(page) };
  await customer(page, 'c1');
  const back = { chip: await chip(page), offer: await payOffer(page) };
  return { other, hers, back };
}
const crossFree = (o) => !/AV-2031/.test(o.other.offer) && o.other.chip === '' && !/AV-2031/.test(o.back.offer) && o.back.chip === '';

await h.S.run('l’avoir de Salma n’est ni affiché ni proposé sur le ticket d’une autre cliente', async (t) => {
  const page = await till(t);
  const o = await outcomes(page);
  assert.equal(o.other.chip, '', 'another customer’s ticket shows no credit note');
  assert.match(o.other.offer, /Scanner ou saisir le code/, 'her payment offers only the code entry: ' + o.other.offer);
  assert.doesNotMatch(o.other.offer, /AV-2031|Salma/, 'never Salma’s credit note');
  assert.equal(o.hers.chip, 'Avoir 350 MAD', 'Salma’s ticket shows her credit note');
  assert.match(o.hers.offer, /AV-2031 · 350 MAD, Salma Bennis/, 'and her payment offers it, in her name');
  assert.equal(o.back.chip, '', 'switching back to the other customer removes it');
  assert.doesNotMatch(o.back.offer, /AV-2031/);
  assert.deepEqual(page.errors, []);
});

await h.S.run('témoins : sans le filtre par cliente, le banc rougit', async (t) => {
  const ticket = await till(t, { file: 'assets/pos-boutique/sales.js', from: 'const mine = activeAvoirs().filter((a) => a.holderId === c.id);', to: 'const mine = activeAvoirs();' });
  assert.equal(crossFree(await outcomes(ticket)), false, 'ticket filter removed: another customer sees Salma’s credit note');
  const pay = await till(t, { file: 'assets/pos-boutique/checkout.js', from: 'activeAvoirs().filter((a) => a.holderId === opts.customerId) : [];', to: 'activeAvoirs() : [];' });
  assert.equal(crossFree(await outcomes(pay)), false, 'payment filter removed: another customer is offered Salma’s credit note');
});

await h.close();
await h.S.finish();
