#!/usr/bin/env node
/* Pressing · le comptoir jugé sur ce qu'il fait (r22, gate#B1).
 *
 * pressing-workspace-test.js gardait ces promesses en lisant l'orthographe du
 * code de la caisse (« catalogQuery: '' », « HIDDEN_SERVICE_IDS », « KP.printReceipt
 * (duplicate) », « window.open('', '_blank') » avant « markNotified », « Bonjour
 * ${first} », « KiwiCaisseTheme.toggle() »…). Ici, vrai Chromium, vraie caisse
 * pressing en 2027, l'imprimante et la fenêtre WhatsApp remplacées par des
 * espions ; on passe par l'interface :
 *  1 · catalogue : une seule grille pour toutes les familles ; « jupe » dans la
 *      recherche ne laisse que les jupes, vider la recherche rend tout ;
 *  2 · dépôt : le nettoyage à sec n'est pas proposé, pas de prise de photo ;
 *  3 · impression : ticket client, puis duplicata « DUPLICATA · ATELIER » aux
 *      mêmes lignes, puis une étiquette par pièce (n° de commande, client, sans
 *      code-barres) ; l'imprimante injoignable arrête la suite et le dit ;
 *  4 · retrait : sans rien chercher, la file des commandes prêtes est là ;
 *  5 · WhatsApp : le brouillon est en français même écran en arabe ; une fenêtre
 *      refusée ne marque rien ; ouverte, la commande n'est « prévenue » qu'au
 *      « Marquer prévenu » ;
 *  6 · thème : le bouton bascule la caisse en sombre et le dit (aria-pressed),
 *      le plein écran à côté.
 * Rouge sur quatre mutations : nettoyage à sec rendu, duplicata non envoyé,
 * « prévenu » posé à l'ouverture du brouillon, brouillon dans la langue de
 * l'écran. */
import assert from 'node:assert/strict';
import { harness, openTill, sleep } from './surface-matrix-lib.mjs';

const h = await harness('pressing-counter');
const wait = { visible: true, timeout: 8000 };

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
const cards = (page) => page.$$eval('[data-px-panel] .px-grid-all [data-px-item]', (els) => els.filter((el) => el.offsetParent).map((el) => el.dataset.pxItem));
/* The till's own document on this device (kiwi:pressing-store:v1:<scope>). */
const stored = (page) => page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('kiwi:pressing-store:v1:'));
  return k ? JSON.parse(localStorage.getItem(k)) : null;
});
const orderIn = (doc, no) => (doc && doc.orders || []).find((o) => String(o.displayNo || o.id) === no || String(o.id) === no) || null;
/* Toasts fade after 2.5 s: the page keeps every one it showed. */
const toasts = (page) => page.evaluate(() => window.__toasts.slice());
const toasted = (page, re) => page.waitForFunction((src) => window.__toasts.some((x) => new RegExp(src).test(x)), { timeout: 8000 }, re.source);

try {
  await h.S.run('le comptoir pressing · fr · tablet', async (t) => {
    const { page } = await openTill(h, t, 'caisse-pressing', 'fr', 'tablet');
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    /* A real store (its orders kept on the device), the cloud held quiet. */
    await page.evaluate(() => {
      window.KiwiEnv.isReal = () => true;
      window.KiwiPressingOps.scope = () => 'essai-comptoir';
      window.KiwiStaff = { id: 'st-nadia', name: 'Nadia' };   /* the cashier signed in */
      window.KiwiCloudDoc.attach = (o) => ({ bind: async () => false, pull: async () => false, flush() {}, push() {}, pushNow: async () => ({ ok: false, status: 0, offline: true }) });
      window.__toasts = [];
      new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.textContent.trim()); })))
        .observe(document.querySelector('#toast-stack'), { childList: true });
      window.__printed = [];
      window.__paired = false;
      window.KiwiPrinter.isConnected = () => window.__paired;
      window.KiwiPrinter.browserPrintHTML = (html, paper, title) => { window.__printed.push({ kind: 'browser', html, title }); return { ok: true }; };
      window.__printOk = true;
      window.KiwiPrinter.printReceipt = async (doc) => { window.__printed.push({ kind: 'receipt', doc: JSON.parse(JSON.stringify(doc)) }); return { ok: window.__printOk }; };
      window.KiwiPrinter.printLabels = async (labels) => { window.__printed.push({ kind: 'labels', labels: JSON.parse(JSON.stringify(labels)) }); return { ok: true }; };
    });

    t.step('1 · catalogue');
    await page.waitForSelector('.px-grid-all [data-px-item="chemise"]', wait);
    const all = await cards(page);
    assert.equal(await page.$$eval('[data-px-panel] .px-grid-all', (g) => g.filter((x) => x.offsetParent).length), 1, 'every family sits in one continuous grid');
    assert.ok(all.includes('chemise') && all.includes('jupe') && all.includes('drap') && all.length > 15, 'tops, bottoms and household linen together: ' + all.length);
    await click(page, '#px-catalog-search');
    await page.type('#px-catalog-search', 'jupe');
    await page.waitForFunction(() => [...document.querySelectorAll('.px-grid-all [data-px-item]')].filter((el) => el.offsetParent).length < 5, { timeout: 5000 });
    const found = await cards(page);
    assert.ok(found.length >= 1 && found.every((id) => /jupe/.test(id)), 'the search keeps only skirts: ' + found);
    await page.$eval('#px-catalog-search', (el) => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForFunction((n) => [...document.querySelectorAll('.px-grid-all [data-px-item]')].filter((el) => el.offsetParent).length === n, { timeout: 5000 }, all.length);

    t.step('2 · dépôt sans nettoyage à sec ni photo');
    await click(page, '[data-px-item="chemise"]');
    await page.waitForSelector('#px-sheet-veil.is-open [data-px-svc]', wait);
    const svcs = await page.$$eval('#px-sheet-veil.is-open [data-px-svc]', (els) => els.map((el) => el.dataset.pxSvc));
    assert.ok(svcs.length >= 2 && !svcs.includes('sec'), 'treatments offered, dry cleaning not among them: ' + svcs);
    assert.equal(await page.$('#px-photo-add'), null, 'no condition-photo capture on the till');
    await click(page, '#px-sheet-veil.is-open #px-sheet-add');
    await page.waitForSelector('#px-ticket .px-line', wait);
    await click(page, '#px-validate');
    await page.waitForSelector('#px-client-veil.is-open #px-cl-q', wait);
    await click(page, '#px-cl-new');
    await click(page, '#px-cl-name'); await page.type('#px-cl-name', 'Salma Comptoir');
    await click(page, '#px-cl-tel'); await page.type('#px-cl-tel', '0612 34 56 78');
    await click(page, '#px-cl-create');
    await page.waitForSelector('#px-date-veil.is-open [data-px-d]', wait);
    await click(page, '#px-date-veil.is-open [data-px-d="0"]');
    await page.waitForSelector('#px-tags-veil.is-open .px-tag-id', wait);
    const no = await page.$eval('#px-tagsm .px-tag-id', (el) => el.textContent.replace(/[⁦-⁩‎‏]/g, '').trim().replace(/-1$/, ''));

    t.step('3 · impression');
    await click(page, '#px-tags-veil.is-open #px-tags-print');
    await toasted(page, /Impression système, ticket \+ duplicata \+ 1 étiquette/);
    const sheet = (await page.evaluate(() => window.__printed))[0];
    assert.ok(sheet && sheet.kind === 'browser' && (sheet.html.match(/DUPLICATA · ATELIER/g) || []).length === 1 && sheet.html.includes('Salma Comptoir') && sheet.title.includes(no), 'nothing paired: one system print page with the ticket, its workshop duplicate and the label');
    await page.evaluate(() => { window.__printed.length = 0; window.__paired = true; });
    await click(page, '#px-tags-veil.is-open #px-tags-print');
    await page.waitForFunction(() => window.__printed.length >= 3, { timeout: 8000 });
    const printed = await page.evaluate(() => window.__printed);
    const [client, dup, labels] = printed;
    assert.ok(client.kind === 'receipt' && !client.doc.copy && client.doc.ref === no, 'first the customer ticket: ' + JSON.stringify(client.doc.ref));
    assert.ok(dup.kind === 'receipt' && dup.doc.copy === 'DUPLICATA · ATELIER' && dup.doc.ref === no && JSON.stringify(dup.doc.lines) === JSON.stringify(client.doc.lines) && dup.doc.total === client.doc.total, 'then a workshop duplicate, marked, with the same lines and total');
    assert.ok(labels.kind === 'labels' && labels.labels.length === 1 && labels.labels[0].title.startsWith(no) && labels.labels[0].sub === 'Salma Comptoir' && labels.labels[0].hideBarcode === true && /Chemise/.test(labels.labels[0].detail), 'then one label per piece: order number first, customer, garment, no barcode: ' + JSON.stringify(labels.labels));
    await toasted(page, /Ticket \+ duplicata \+ 1 étiquette imprimés/);
    await page.evaluate(() => { window.__printed.length = 0; window.__printOk = false; });
    await click(page, '#px-tags-veil.is-open #px-tags-print');
    await toasted(page, /imprimante injoignable/);
    assert.equal((await page.evaluate(() => window.__printed)).length, 1, 'a printer out of reach stops after the first ticket, and says so');
    await click(page, '#px-tags-veil.is-open #px-tags-pay');
    await click(page, '#px-pay-veil.is-open [data-px-paymode="pickup"]');
    await page.waitForFunction((id) => [...document.querySelectorAll('#toast-stack .toast')].some((n) => n.textContent.includes(id) && /enregistrée/.test(n.textContent)), { timeout: 8000 }, no);
    const order = orderIn(await stored(page), no);
    assert.ok(order, 'the deposit is saved on the device: ' + no);
    const orderId = order.id;

    t.step('4 · retrait : la file des prêtes sans chercher');
    await view(page, 'commandes');
    await page.$eval('[data-px-board-filter="todo"]', (el) => el.click());
    await page.waitForSelector(`[data-px-order="${orderId}"] [data-px-ready]`, wait);
    await click(page, `[data-px-order="${orderId}"] [data-px-ready]`);
    await sleep(300);
    await view(page, 'retrait');
    assert.equal(await page.$eval('#px-rt-q', (el) => el.value), '', 'nothing typed');
    await page.waitForSelector(`[data-px-rt-give="${orderId}"]`, wait);
    const head = await page.$eval('[data-px-panel="retrait"] .px-head-sub', (el) => el.textContent);
    const readyCount = Number((head.match(/(\d+) commande/) || [])[1]);
    assert.ok(readyCount >= 1, 'the ready queue is on screen with its count: ' + head);
    assert.equal(await page.$('[data-px-panel="retrait"] .px-bempty'), null, 'no empty-state message while orders are ready');

    t.step('5 · WhatsApp');
    await page.evaluate(() => {
      window.KiwiCaisseLang && window.KiwiCaisseLang.set && window.KiwiCaisseLang.set('ar');
      window.__opened = [];
      window.__openReturns = null;
      window.open = (url) => { const w = { opener: 'x', location: { href: '' } }; window.__opened.push({ url, w }); return window.__openReturns === 'win' ? w : null; };
    });
    /* Notified = the retrait card names who notified (« · <canal> · Nadia »). */
    const notified = async (p = page) => {
      await view(p, 'commandes'); await view(p, 'retrait');
      await p.waitForSelector(`[data-px-rt-give="${orderId}"]`, wait);
      return /Nadia/.test(await p.$eval(`[data-px-rt-give="${orderId}"]`, (el) => el.closest('.px-rt-card').querySelector('.px-rt-who').innerText));
    };
    await click(page, `[data-px-rt-wa="${orderId}"]`);
    await page.waitForSelector('#px-wa-veil.is-open #px-wa-text', wait);
    const draft = await page.$eval('#px-wa-text', (el) => el.value);
    assert.ok(/^Bonjour Salma, votre commande /.test(draft) && /est prête chez /.test(draft) && /Solde à régler au retrait/.test(draft), 'the draft is French, to the customer by first name, with the balance, whatever the cashier\'s language: ' + JSON.stringify(draft));
    await click(page, '#px-wa-veil.is-open #px-wa-send');
    await toasted(page, /n’a pas pu s’ouvrir/);
    assert.equal(await page.$('#px-wa-confirm'), null, 'a blocked window offers no « Marquer prévenu »');
    assert.notEqual(await notified(), true, 'and marks nothing');
    await page.evaluate(() => { window.__openReturns = 'win'; });
    await page.waitForSelector(`[data-px-rt-wa="${orderId}"]`, wait);
    await click(page, `[data-px-rt-wa="${orderId}"]`);
    await page.waitForSelector('#px-wa-veil.is-open #px-wa-send', wait);
    await click(page, '#px-wa-veil.is-open #px-wa-send');
    await toasted(page, /Brouillon WhatsApp ouvert pour Salma Comptoir/);
    const opened = await page.evaluate(() => window.__opened.at(-1).w);
    assert.ok(/^https:\/\/wa\.me\/212612345678\?text=Bonjour%20Salma/.test(opened.location.href) && opened.opener === null, 'the draft opens in WhatsApp, detached from the till: ' + opened.location.href.slice(0, 60));
    assert.notEqual(await notified(), true, 'an opened draft is not yet a notification');
    await click(page, `[data-px-rt-wa-confirm="${orderId}"]`);
    await toasted(page, /marqué prévenu/);
    assert.equal(await notified(), true, '« Marquer prévenu » marks the order notified, by the cashier signed in');
    assert.equal(await page.$(`[data-px-rt-wa="${orderId}"]`), null, 'and the card no longer offers the draft');
    await page.evaluate(() => { window.KiwiCaisseLang && window.KiwiCaisseLang.set && window.KiwiCaisseLang.set('fr'); });

    t.step('6 · thème');
    const before = await page.evaluate(() => document.documentElement.getAttribute('data-caisse-theme') || 'light');
    await click(page, '#px-theme');
    await page.waitForFunction((b) => (document.documentElement.getAttribute('data-caisse-theme') || 'light') !== b, { timeout: 5000 }, before);
    const after = await page.evaluate(() => ({ theme: document.documentElement.getAttribute('data-caisse-theme'), pressed: document.querySelector('#px-theme').getAttribute('aria-pressed') }));
    assert.ok(after.pressed === String(after.theme === 'dark'), 'the theme button flips the till and says which: ' + JSON.stringify({ before, after }));
    await click(page, '#px-theme');

    assert.deepEqual(errors, []);
  });
} finally {
  await h.close();
  await h.S.finish();
}
