#!/usr/bin/env node
/* Pressing · un bon que l'appareil refuse d'enregistrer n'est plus perdu (r22, pressing#A0 et #A2).
 * assets/pressing/custody.js:persistPressing avalait l'échec d'écriture locale (mémoire pleine,
 * navigation privée) puis demandait l'envoi au serveur, dont la lecture relisait la copie
 * stockée, plus ancienne : le nouveau bon ne partait jamais, sans que le comptoir le sache.
 * Vrai Chromium, vraie caisse pressing (dépôt complet par l'interface), passée en magasin réel ;
 * le serveur est remplacé par un espion de la lecture faite au moment de l'envoi.
 *  1. un premier dépôt s'enregistre normalement (la copie stockée existe) ;
 *  2. la mémoire refuse : un second dépôt est dit au comptoir, gardé en réserve (IndexedDB),
 *     et c'est lui que l'envoi lit ;
 *  3. une nouvelle page sur le même appareil (rechargement hors ligne) retrouve le second bon par
 *     la récupération que fait le montage, l'envoie, et la réserve se vide quand la mémoire revient.
 * Le montage d'une vraie caisse appareillée n'est pas rejoué : la page démo est passée en magasin
 * réel après son ouverture, puis la récupération du montage est appelée telle quelle. */
import assert from 'node:assert/strict';
import { harness, openTill, sleep } from './surface-matrix-lib.mjs';

const h = await harness('pressing-save-refused');
const wait = { visible: true, timeout: 8000 };
const SCOPE = 'essai-reserve';
const KEY = 'kiwi:pressing-store:v1:' + SCOPE;

async function click(page, selector) {
  await page.waitForSelector(selector, wait);
  await page.$eval(selector, (el) => el.scrollIntoView({ block: 'center' }));
  await page.click(selector);
}
/* The page becomes a real store whose cloud is a spy: every push records what it read. */
async function realStore(page) {
  await page.evaluate((scope) => {
    window.__pushed = [];
    window.__full = false;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (window.__full && String(k).startsWith('kiwi:pressing-store:v1:')) throw new DOMException('quota', 'QuotaExceededError');
      return setItem.call(this, k, v);
    };
    window.KiwiEnv.isReal = () => true;
    window.KiwiPressingOps.scope = () => scope;
    window.KiwiCloudDoc.attach = (o) => ({
      bind: async () => false, pull: async () => false, flush() {},
      push: () => { window.__pushed.push(JSON.parse(JSON.stringify(o.read()))); },
      pushNow: async () => ({ ok: false, status: 0, offline: true }),
    });
  }, SCOPE);
}
/* One deposit through the counter: a shirt, a customer, today's ready date. Returns its number. */
async function deposit(page) {
  await click(page, '[data-px-item="chemise"]');
  await click(page, '#px-sheet-veil.is-open #px-sheet-add');
  await page.waitForSelector('#px-ticket .px-line', wait);
  await click(page, '#px-validate');
  await page.waitForSelector('#px-client-veil.is-open #px-cl-q', wait);
  await click(page, '#px-cl-new');
  await click(page, '#px-cl-name'); await page.type('#px-cl-name', 'Client Réserve');
  await click(page, '#px-cl-tel'); await page.type('#px-cl-tel', '0612 34 56 7' + (deposit.n = ((deposit.n ?? -1) + 1) % 10));
  await click(page, '#px-cl-create');
  await page.waitForSelector('#px-date-veil.is-open [data-px-d]', wait);
  await click(page, '#px-date-veil.is-open [data-px-d="0"]');
  await page.waitForSelector('#px-tags-veil.is-open .px-tag-id', wait);
  const id = await page.$eval('#px-tagsm .px-tag-id', (el) => el.textContent.replace(/[⁦-⁩‎‏]/g, '').trim().replace(/-1$/, ''));
  /* Paid at pickup: the order is committed (ORDERS, then the save) without taking money. */
  await click(page, '#px-tags-veil.is-open #px-tags-pay');
  await click(page, '#px-pay-veil.is-open [data-px-paymode="pickup"]');
  await page.waitForFunction((id) => [...document.querySelectorAll('#toast-stack .toast')].some((n) => n.textContent.includes(id) && /enregistrée/.test(n.textContent)), { timeout: 8000 }, id);
  return id;
}
const ids = (doc) => (doc && doc.orders || []).map((o) => String(o.displayNo || o.id));
const spillRead = (page, key) => page.evaluate((key) => new Promise((resolve) => {
  const r = indexedDB.open('kiwi-pressing-spill', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('docs');
  r.onsuccess = () => { const g = r.result.transaction('docs').objectStore('docs').get(key); g.onsuccess = () => { r.result.close(); resolve(g.result ? JSON.parse(g.result) : null); }; g.onerror = () => resolve('error'); };
  r.onerror = () => resolve('error');
}), key);

try {
  await h.S.run('quota refuses a deposit: said, kept in reserve, pushed, recovered after a reload · fr · tablet', async (t) => {
    const { page } = await openTill(h, t, 'caisse-pressing', 'fr', 'tablet');
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await realStore(page);

    t.step('a first deposit is stored normally');
    const first = await deposit(page);
    const stored = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), KEY) || 'null');
    assert.ok(ids(stored).some((n) => first.startsWith(n) || n.startsWith(first)), 'the first order is stored: ' + first + ' in ' + ids(stored));

    t.step('the device refuses to save: a second deposit');
    await page.evaluate(() => { window.__full = true; window.__pushed.length = 0; document.querySelectorAll('#toast-stack .toast').forEach((n) => n.remove()); });
    const second = await deposit(page);
    const has = (doc, no) => ids(doc).some((n) => no.startsWith(n) || n.startsWith(no));
    const pushed = await page.evaluate(() => window.__pushed);
    assert.ok(pushed.length > 0, 'the till asked to send');
    assert.ok(has(pushed.at(-1), second), 'the push reads the refused deposit, not the older stored copy (' + second + ' in ' + ids(pushed.at(-1)) + ')');
    const stale = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), KEY) || 'null');
    assert.ok(!has(stale, second), 'the device storage really refused it');
    await page.waitForFunction(() => [...document.querySelectorAll('#toast-stack .toast')].some((n) => /Mémoire de la caisse pleine/.test(n.textContent)), { timeout: 5000 });
    let reserve = null;
    for (let i = 0; i < 20 && !has(reserve, second); i++) { reserve = await spillRead(page, KEY); if (!has(reserve, second)) await sleep(100); }
    assert.ok(has(reserve, second), 'the refused document is in the IndexedDB reserve');

    t.step('a fresh page on the same device (offline reload) gets it back and sends it');
    const again = await page.browserContext().newPage();
    t.watch(again);
    await again.setViewport({ width: 1024, height: 768 });
    await again.setBypassServiceWorker(true);
    await again.goto(h.base + '/kiwi-caisse.html', { waitUntil: 'load', timeout: 60000 });
    await again.waitForFunction(() => window.KiwiPosDispatch, { timeout: 30000 });
    await again.evaluate(() => window.KiwiPosDispatch.unlockById('pressing'));
    await again.waitForSelector('#pos-pressing.is-on', { visible: true, timeout: 20000 });
    await again.waitForFunction(() => window.KiwiPressing && window.KiwiPressing.rules, { timeout: 8000 });
    await realStore(again);
    await again.evaluate(() => { window.__full = true; });
    const back = await again.evaluate(() => window.KiwiPressing.store ? window.KiwiPressing.store.recover() : 'no-recovery');
    assert.equal(back, true, 'the mount recovery finds the reserve copy');
    const resent = await again.evaluate(() => window.__pushed);
    assert.ok(resent.length && has(resent.at(-1), second) && has(resent.at(-1), first), 'the recovered order and the stored one are both sent: ' + ids(resent.at(-1)));
    assert.equal(await again.evaluate(() => window.KiwiPressing.store.unsaved()), true, 'storage still full: the till knows the copy is not saved');

    t.step('storage comes back: the next save stores it and empties the reserve');
    await again.evaluate(() => { window.__full = false; window.KiwiPressing.store.persist(); });
    const saved = JSON.parse(await again.evaluate((k) => localStorage.getItem(k), KEY) || 'null');
    assert.ok(has(saved, second), 'the recovered order is now in device storage');
    for (let i = 0; i < 20 && reserve; i++) { reserve = await spillRead(again, KEY); if (reserve) await sleep(100); }
    assert.equal(reserve, null, 'the reserve copy is gone once storage accepted it');
    assert.equal(await again.evaluate(() => window.KiwiPressing.store.unsaved()), false);
    assert.deepEqual(errors, []);
  });
} finally {
  await h.close();
  await h.S.finish();
}
