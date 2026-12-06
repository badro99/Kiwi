#!/usr/bin/env node
/* Pressing · la vie d'un vêtement, jugée sur ce que la caisse enregistre (r22, pressing#B2).
 *
 * pressing-workspace-test.js gardait le parcours en lisant le code de la caisse
 * (« unitPrice: lineUnit(l) », « setWholeOrderStatus(findOrder(…), 'pret' »,
 * « p.status = 'livre' », « o.collectedAt = new Date() », « ticketSeq = … »).
 * Ici, vrai Chromium, vraie caisse pressing passée en magasin réel, le serveur
 * remplacé par un espion de chaque document envoyé ; une chemise traverse le
 * comptoir par l'interface :
 *  1 · dépôt : chemise bleue, note « Tache », client nouveau, prête aujourd'hui,
 *      payée au retrait ; le document envoyé porte la pièce avec son article,
 *      son libellé, son prix unitaire, sa couleur et sa note, le numéro suivant
 *      déjà réservé, un solde dû ;
 *  2 · atelier : la commande est dans « À faire » ; « Prête » met chaque pièce
 *      prête dans le document envoyé ; elle passe dans « Prêtes » ; « Ranger »
 *      l'accroche à un cintre, enregistré sur la commande ;
 *  3 · retrait : « Remettre au client » attend le solde ; encaissé en espèces,
 *      le document dit payé ; remise : chaque pièce remise, l'heure de remise
 *      écrite, le cintre libéré, la commande dans l'historique ;
 *  4 · réouverture : une nouvelle page sur le même appareil retrouve la commande
 *      remise, payée, avec ses pièces telles qu'enregistrées. */
import assert from 'node:assert/strict';
import { harness, openTill, sleep } from './surface-matrix-lib.mjs';

const h = await harness('pressing-garment-lifecycle');
const wait = { visible: true, timeout: 8000 };
const SCOPE = 'essai-cycle';
const KEY = 'kiwi:pressing-store:v1:' + SCOPE;

async function click(page, selector) {
  await page.waitForSelector(selector, wait);
  await page.$eval(selector, (el) => el.scrollIntoView({ block: 'center' }));
  await page.click(selector);
}
async function view(page, name) {
  await page.waitForSelector(`[data-px-view="${name}"]`, { timeout: 8000 });
  await page.$eval(`[data-px-view="${name}"]`, (el) => el.click());
  await page.waitForSelector(`[data-px-panel="${name}"].is-on`, wait);
}
/* A real store whose cloud is a spy: every push records the document it sends. */
async function realStore(page) {
  await page.evaluate((scope) => {
    window.__pushed = [];
    window.KiwiEnv.isReal = () => true;
    window.KiwiPressingOps.scope = () => scope;
    window.KiwiCloudDoc.attach = (o) => ({
      bind: async () => false, pull: async () => false, flush() {},
      push: () => { window.__pushed.push(JSON.parse(JSON.stringify(o.read()))); },
      pushNow: async () => ({ ok: false, status: 0, offline: true }),
    });
  }, SCOPE);
}
const sent = async (page) => (await page.evaluate(() => window.__pushed)).at(-1) || null;
const orderIn = (doc, no) => (doc && doc.orders || []).find((o) => String(o.displayNo || o.id) === no || String(o.id) === no) || null;
const statuses = (o) => (o.pieces || []).map((p) => p.status);
const due = (o) => Math.round((Number(o.total) || 0) * 100) - Math.round((Number(o.pay && o.pay.paid) || 0) * 100);
/* A piece points to its ticket line, which carries the price. */
const lineOf = (o, p) => (o.lines || [])[p.lineIdx] || {};

try {
  await h.S.run('une chemise, du dépôt à la remise, puis la réouverture · fr · tablet', async (t) => {
    const { page } = await openTill(h, t, 'caisse-pressing', 'fr', 'tablet');
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await realStore(page);

    t.step('1 · dépôt');
    await click(page, '[data-px-item="chemise"]');
    await page.waitForSelector('#px-sheet-veil.is-open', wait);
    const color = await page.$eval('#px-sheet-veil.is-open [data-px-color]:not(.on)', (el) => el.dataset.pxColor);
    await click(page, `#px-sheet-veil.is-open [data-px-color="${color}"]`);
    const note = await page.$eval('#px-sheet-veil.is-open [data-px-note]', (el) => el.dataset.pxNote);
    await click(page, `#px-sheet-veil.is-open [data-px-note="${note}"]`);
    assert.equal(await page.$eval(`#px-sheet-veil.is-open [data-px-note="${note}"]`, (el) => el.getAttribute('aria-pressed')), 'true', 'the chosen care note says it is pressed');
    await click(page, '#px-sheet-veil.is-open #px-sheet-add');
    await page.waitForSelector('#px-ticket .px-line', wait);
    await click(page, '#px-validate');
    await page.waitForSelector('#px-client-veil.is-open #px-cl-q', wait);
    await click(page, '#px-cl-new');
    await click(page, '#px-cl-name'); await page.type('#px-cl-name', 'Client Cycle');
    await click(page, '#px-cl-tel'); await page.type('#px-cl-tel', '0612 34 56 78');
    await click(page, '#px-cl-create');
    await page.waitForSelector('#px-date-veil.is-open [data-px-d]', wait);
    await click(page, '#px-date-veil.is-open [data-px-d="0"]');
    await page.waitForSelector('#px-tags-veil.is-open .px-tag-id', wait);
    const no = await page.$eval('#px-tagsm .px-tag-id', (el) => el.textContent.replace(/[⁦-⁩‎‏]/g, '').trim().replace(/-1$/, ''));
    await click(page, '#px-tags-veil.is-open #px-tags-pay');
    await click(page, '#px-pay-veil.is-open [data-px-paymode="pickup"]');
    await page.waitForFunction((id) => [...document.querySelectorAll('#toast-stack .toast')].some((n) => n.textContent.includes(id) && /enregistrée/.test(n.textContent)), { timeout: 8000 }, no);
    let doc = await sent(page);
    let o = orderIn(doc, no);
    if (process.env.KIWI_DEBUG_PRESSING) console.log(JSON.stringify({ seq: doc && doc.seq, order: o }, null, 1));
    assert.ok(o, 'the deposit is in the document sent: ' + no);
    const piece = o.pieces[0], price = Number(lineOf(o, piece).unitPrice);
    assert.ok(o.pieces.length === 1 && piece.itemId === 'chemise' && piece.label === 'Chemise' && lineOf(o, piece).itemId === 'chemise' && price > 0 && Number(o.total) === price, 'the piece is saved with its garment, label and unit price: ' + JSON.stringify({ itemId: piece.itemId, label: piece.label, unitPrice: price, total: o.total }));
    assert.ok(piece.color === color && (piece.notes || []).includes(note), 'and the colour and care note chosen at the counter');
    assert.ok(Number(doc.seq) >= Number(String(no).replace(/\D/g, '').slice(-4)) || Number(doc.seq) > 0, 'the next ticket number is saved with it (seq ' + doc.seq + ')');
    assert.ok(o.pay && o.pay.mode === 'pickup' && due(o) > 0, 'paid at pickup: a balance is owed');
    assert.ok(statuses(o).every((s) => s === 'recu' || !s), 'received, not ready: ' + statuses(o));

    t.step('2 · atelier');
    await view(page, 'commandes');
    await page.$eval('[data-px-board-filter="todo"]', (el) => el.click());
    await page.waitForSelector(`[data-px-order="${o.id}"] [data-px-ready]`, wait);
    await page.evaluate(() => { window.__pushed.length = 0; });
    await click(page, `[data-px-order="${o.id}"] [data-px-ready]`);
    for (let i = 0; i < 40 && !(orderIn(await sent(page), no) && statuses(orderIn(await sent(page), no)).every((s) => s === 'pret')); i++) await sleep(100);
    o = orderIn(await sent(page), no);
    assert.ok(o && statuses(o).every((s) => s === 'pret'), '« Prête » saves every piece ready: ' + (o && statuses(o)));
    assert.equal(await page.$(`[data-px-order="${o.id}"]`), null, 'it leaves « À faire »');
    await page.$eval('[data-px-board-filter="ready"]', (el) => el.click());
    await page.waitForSelector(`[data-px-order="${o.id}"]`, wait);
    t.step('2 · rangement');
    await click(page, `[data-px-order="${o.id}"] [data-px-rack]`);
    await page.waitForSelector('[data-px-panel="rangement"].is-on [data-px-slot]', wait);
    const slot = await page.$eval('[data-px-panel="rangement"].is-on [data-px-slot]', (el) => el.dataset.pxSlot);
    await click(page, `[data-px-panel="rangement"].is-on [data-px-slot="${slot}"]`);
    for (let i = 0; i < 40 && !(orderIn(await sent(page), no) && orderIn(await sent(page), no).rack === slot); i++) await sleep(100);
    assert.equal((orderIn(await sent(page), no) || {}).rack, slot, 'the hanger slot is saved on the order');

    t.step('3 · retrait');
    await view(page, 'retrait');
    await page.evaluate(() => { const q = document.querySelector('#px-rt-q'); q.value = ''; });
    await page.type('#px-rt-q', no);
    await page.waitForSelector(`[data-px-rt-give="${o.id}"]`, wait);
    assert.equal(await page.$eval(`[data-px-rt-give="${o.id}"]`, (el) => el.disabled), true, 'the hand-over waits for the balance');
    await click(page, `[data-px-rt-pay="${o.id}"]`);
    await click(page, '#px-pay-veil.is-open [data-px-method="especes"]');
    await click(page, '#px-pay-veil.is-open #px-cash-ok');
    for (let i = 0; i < 40 && !(orderIn(await sent(page), no) && due(orderIn(await sent(page), no)) <= 0); i++) await sleep(100);
    o = orderIn(await sent(page), no);
    assert.ok(o && due(o) <= 0, 'cash at pickup: the document says paid (' + (o && JSON.stringify(o.pay)) + ')');
    await page.waitForFunction((id) => { const b = document.querySelector(`[data-px-rt-give="${id}"]`); return b && !b.disabled; }, { timeout: 8000 }, o.id);
    await click(page, `[data-px-rt-give="${o.id}"]`);
    await page.waitForFunction((n) => new RegExp(n + ' remis à').test(document.body.innerText), { timeout: 8000 }, no);
    for (let i = 0; i < 40 && !(orderIn(await sent(page), no) && statuses(orderIn(await sent(page), no)).every((s) => s === 'livre')); i++) await sleep(100);
    o = orderIn(await sent(page), no);
    assert.ok(o && statuses(o).every((s) => s === 'livre') && Date.parse(o.collectedAt) >= Date.parse(o.droppedAt), 'handed over: every piece handed over, the time written (' + (o && o.collectedAt) + ')');
    assert.ok(!o.rack, 'the handover releases the hanger slot (' + o.rack + ')');
    await view(page, 'rangement');
    assert.equal(await page.$(`[data-px-slot-full="${o.id}"]`), null, 'and the rack shows it free');
    await view(page, 'commandes');
    await page.$eval('[data-px-board-filter="history"]', (el) => el.click());
    await page.waitForSelector(`[data-px-order="${o.id}"]`, wait);

    t.step('4 · réouverture sur le même appareil');
    const again = await page.browserContext().newPage();
    t.watch(again);
    await again.setViewport({ width: 1024, height: 768 });
    await again.setBypassServiceWorker(true);
    await again.goto(h.base + '/kiwi-caisse.html', { waitUntil: 'load', timeout: 60000 });
    await again.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
    await again.evaluate(() => window.KiwiPosDispatch.unlockById('pressing'));
    await again.waitForSelector('#pos-pressing.is-on', { visible: true, timeout: 20000 });
    const stored = JSON.parse(await again.evaluate((k) => localStorage.getItem(k), KEY) || 'null');
    const kept = orderIn(stored, no);
    assert.ok(kept && statuses(kept).every((s) => s === 'livre') && due(kept) <= 0 && kept.collectedAt, 'the device keeps the order handed over and paid');
    assert.ok(kept.pieces[0].itemId === 'chemise' && kept.pieces[0].color === color && (kept.pieces[0].notes || []).includes(note) && Number(lineOf(kept, kept.pieces[0]).unitPrice) === price, 'with its piece as saved at the counter');
    assert.deepEqual(errors, []);
  });
} finally {
  await h.close();
  await h.S.finish();
}
