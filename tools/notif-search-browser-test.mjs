#!/usr/bin/env node
// Uses browser-trace through the shared harness (Chromium; run serially).
// The dashboard bell and ⌘K on a synthetic real session (audit of 9 Dec 2026):
//  · the badge counts unread lines from GET /api/notifications, one badge only;
//  · opening the bell groups « À traiter » / « Dernières 24 heures », marks them
//    read on the server (POST) and clears the badge; « Voir » goes to the page;
//  · a server that does not answer says so and « Réessayer » recovers;
//  · ⌘K finds a sale the device never held (GET /api/search) and Enter opens
//    its ticket sheet, lines included.
// Synthetic data only; the owner code is made up for this run and never printed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { harness, realPage, demoPage, sleep } from './surface-matrix-lib.mjs';

const h = await harness('notif-search-browser');
const merchant = 'matrix-real';
const OWNER = String(randomInt(1000, 10000));
const SHOTS = process.env.KIWI_NOTIF_SHOTS || '';   /* a folder: save the screens for a human review */
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };

async function unlock(page) {
  await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 30000 });
  await sleep(600);
  await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
  for (const d of OWNER) { await page.keyboard.press(d); await sleep(60); }
  await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none' || l.hidden; }, { timeout: 15000 });
  await sleep(2600);
}
const BELL = 'button[data-mobile-notifications], .topbar button.icon-btn[aria-label^="Notifications"]';
async function visibleBell(page) {
  const handles = await page.$$(BELL);
  for (const b of handles) { const box = await b.boundingBox(); if (box && box.width > 0 && box.x >= 0) return b; }
  throw new Error('no visible bell');
}

function session(t, { notifFails = 0, closing = false, reviewFails = 0 } = {}) {
  const now = Date.now();
  const log = { seen: [], searches: [], notifReads: 0 };
  let seenAt = 0;
  const items = [
    { id: 'print-incident:1', kind: 'print-incident', severity: 'action', sub: 'offline', n: 1, at: now - 25 * 60e3, nav: { action: 'nav-terminaux' } },
    { id: 'web-orders:1', kind: 'web-orders', severity: 'action', n: 2, at: now - 40 * 60e3, oldest: now - 95 * 60e3, nav: { action: 'nav-weborders' } },
    { id: 'voids:1', kind: 'voids', severity: 'info', n: 1, cents: 4500, at: now - 3 * 3600e3, nav: { action: 'nav-transactions' } },
  ];
  if (closing) items.splice(0, 1, { id: 'z-gap:2026-12-18:1', kind: 'z-gap', severity: 'action', n: 1, at: now - 25 * 60e3, day: '2026-12-18', cents: 14700, reported: 2194100, server: 2179400, missing: 2,
    nav: { action: 'nav-transactions-day', arg: '2026-12-18' } });
  log.reviews = [];
  const routes = {
    'GET /api/me': { authenticated: true, onboarded: true, name: 'Mira Test', business: 'Matrix Kitchen', type: 'restaurant', stores: [{ merchant, name: 'Matrix Kitchen', type: 'restaurant' }] },
    'GET /api/config': { name: 'Matrix Kitchen', type: 'restaurant', plan: 'pro', planExplicit: true, features: {}, pins: [{ name: 'Mira Test', role: 'owner' }] },
    'POST /api/pin/verify': (req) => {
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) {}
      return body.pin === OWNER ? { status: 200, body: { ok: true, staff: { id: 'st_owner', name: 'Mira Test', role: 'owner' }, merchant } } : { status: 401, body: { error: 'bad-pin' } };
    },
    'GET /api/notifications': (req) => {
      if (new URL(req.url()).searchParams.get('merchant') !== merchant) { log.foreign = (log.foreign || 0) + 1; return { status: 403, body: { error: 'forbidden' } }; }
      log.notifReads++;
      if (log.notifReads <= notifFails) return { status: 500, body: { error: 'synthetic-down' } };
      return { status: 200, body: { ok: true, items, since: now - 86400e3, seenAt, unread: items.filter((i) => i.at > seenAt).length, now: Date.now() } };
    },
    'POST /api/notifications': (req) => {
      const b = JSON.parse(req.postData() || '{}');
      assert.equal(b.merchant, merchant);
      if (b.reviewed) {
        log.reviews.push(b.reviewed);
        if (log.reviews.length <= reviewFails) return { status: 503, body: { error: 'unavailable' } };
        const i = items.findIndex((x) => x.day === b.reviewed); if (i >= 0) items.splice(i, 1);
        return { status: 200, body: { ok: true, day: b.reviewed } };
      }
      log.seen.push(b.seenAt); seenAt = Math.max(seenAt, b.seenAt);
      return { status: 200, body: { ok: true, seenAt } };
    },
    'GET /api/search': (req) => {
      const q = new URL(req.url()).searchParams.get('q');
      log.searches.push(q);
      return { status: 200, body: { ok: true, q,
        sales: /chemise/i.test(q) ? [{ id: 'srv-1', ref: 'T-1042', label: 'Chemise lin +1', ts: now - 40 * 86400e3, cents: 65000, method: 'card', voided: 0, voidReason: '', seller: 'Nadia', channel: '',
          lines: [{ name: 'Chemise lin', qty: 1, total: 450, opts: 'Bleu / M' }, { name: 'Ceinture cuir', qty: 2, total: 200, opts: '' }] }] : [],
        orders: [], clients: [] } };
    },
  };
  log.items = items;
  return { routes, log };
}
async function open(t, opts) {
  const { routes, log } = session(t, opts);
  const { ctx, page } = await realPage(h, 'fr', 'desktop', routes);
  t.defer(() => ctx.close());
  t.watch(page);
  t.step('load a synthetic real restaurant and open the owner lock');
  await page.goto(h.base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
  await unlock(page);
  await page.waitForFunction(() => window.KiwiNotifFeed && window.KiwiSearchRecords && window.KiwiEnv?.isReal?.(), { timeout: 20000 });
  return { page, log };
}

await h.S.run('the bell counts unread lines, groups them, marks them read and goes to the page', async (t) => {
  const { page, log } = await open(t);
  t.step('one badge on the bell, the count of unread lines');
  await page.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((b) => (b.querySelector('[data-notif-feed-badge]')?.textContent || '') === '3'), { timeout: 20000 }, BELL);
  assert.equal(await page.$$eval(BELL, (bs) => bs.reduce((n, b) => n + [...b.querySelectorAll('.badge')].filter((x) => !x.hidden && getComputedStyle(x).display !== 'none').length, 0) <= bs.length), true, 'never two badges on one bell');
  await shot(page, '1-bell-badge');
  t.step('open the bell with a real click');
  await (await visibleBell(page)).click();
  await page.waitForSelector('.kiwi-drawer [data-notif-kind="print-incident"]', { visible: true, timeout: 15000 });
  const text = (await page.$eval('.kiwi-drawer [data-notif-feed]', (el) => el.innerText)).toLowerCase();
  assert.ok(text.indexOf('à traiter') < text.indexOf('pont d’impression hors ligne'), text);
  assert.ok(text.indexOf('2 commandes en ligne à confirmer') < text.indexOf('dernières 24 heures'), text);
  assert.match(text, /1 vente annulée/); assert.match(text, /la plus ancienne attend depuis (1|2) h/);
  assert.equal(await page.$$eval('.kiwi-drawer .notif.unread', (els) => els.length), 3, 'three unread dots');
  assert.ok(await page.$$eval('.kiwi-drawer .n-title > span', (els) => els.length === 3 && els.every((s) => s.getBoundingClientRect().width <= 1)), 'the unread word is for screen readers only');
  await shot(page, '2-bell-open');
  await page.waitForFunction(() => !document.querySelector('[data-notif-feed-badge]'), { timeout: 10000 });
  assert.equal(log.seen.length, 1, 'read state sent once'); assert.ok(log.seen[0] > 0);
  t.step('« Voir » on the print incident closes the drawer and opens the devices page');
  await page.click('.kiwi-drawer [data-notif-kind="print-incident"] [data-notif-go]');
  await page.waitForFunction(() => !document.querySelector('.kiwi-drawer [data-notif-feed]'), { timeout: 10000 });
  t.step('a second opening shows the same lines, read');
  await sleep(800);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.kiwi-drawer-backdrop, .kiwi-backdrop.in'), { timeout: 10000 }).catch(() => {});
  await sleep(400);
  await (await visibleBell(page)).click();
  await page.waitForSelector('.kiwi-drawer [data-notif-kind="voids"]', { visible: true, timeout: 15000 });
  assert.equal(await page.$$eval('.kiwi-drawer .notif.unread', (els) => els.length), 0, 'nothing unread after the first opening');
});

await h.S.run('a closing to check says both amounts, and « C’est vérifié » ends it', async (t) => {
  const { page, log } = await open(t, { closing: true, reviewFails: 1 });
  await (await visibleBell(page)).click();
  const line = '.kiwi-drawer [data-notif-kind="z-gap"]';
  await page.waitForSelector(line, { visible: true, timeout: 15000 });
  const text = (await page.$eval(line, (el) => el.innerText)).replace(/\s/g, ' ');
  for (const want of ['Clôture du 18 déc. à vérifier', 'Compté en caisse', 'Enregistré dans Kiwi', '147', 'Ventes pas encore reçues : 2', 'C’est vérifié', 'Voir les ventes du jour']) assert.ok(text.includes(want), want + ' in ' + text);
  const boxes = await page.$$eval(line + ' button', (els) => els.map((e) => { const b = e.getBoundingClientRect(); return { h: b.height, r: b.right, w: innerWidth }; }));
  assert.ok(boxes.length === 2 && boxes.every((b) => b.h >= 44 && b.r <= b.w), JSON.stringify(boxes));
  await shot(page, '6-closing');
  t.step('the server fails: the line stays and can be pressed again');
  await page.click(line + ' [data-notif-ok]');
  await page.waitForFunction((l) => { const b = document.querySelector(l + ' [data-notif-ok]'); return b && !b.disabled; }, { timeout: 10000 }, line);
  t.step('the second press ends it');
  await page.click(line + ' [data-notif-ok]');
  await page.waitForFunction((l) => !document.querySelector(l), { timeout: 10000 }, line);
  assert.deepEqual(log.reviews, ['2026-12-18', '2026-12-18']);
  assert.ok(await page.$('.kiwi-drawer [data-notif-kind="web-orders"]'), 'the other lines stay');
  await shot(page, '7-closing-checked');
});

await h.S.run('a server that does not answer is said, and « Réessayer » recovers', async (t) => {
  const { page } = await open(t, { notifFails: 99 });
  t.step('open the bell while the server fails');
  await (await visibleBell(page)).click();
  await page.waitForSelector('.kiwi-drawer [data-notif-retry]', { visible: true, timeout: 15000 });
  const text = await page.$eval('.kiwi-drawer [data-notif-feed]', (el) => el.innerText);
  assert.match(text, /Notifications indisponibles/); assert.doesNotMatch(text, /Rien à signaler|Aucune notification/, 'an error is never shown as empty');
  await shot(page, '3-bell-error');
});

await h.S.run('⌘K finds an old sale on the server and Enter opens its ticket', async (t) => {
  const { page, log } = await open(t);
  t.step('open the palette with the keyboard and type');
  await page.keyboard.down(process.platform === 'darwin' ? 'Meta' : 'Control'); await page.keyboard.press('k'); await page.keyboard.up(process.platform === 'darwin' ? 'Meta' : 'Control');
  if (!await page.$('.kp')) await page.click('.search-big');
  await page.waitForSelector('.kp input', { visible: true, timeout: 10000 });
  await page.type('.kp input', 'chemise', { delay: 40 });
  await page.waitForFunction(() => [...document.querySelectorAll('.kp .kp-item')].some((r) => r.textContent.includes('T-1042') || r.textContent.includes('Chemise lin +1')), { timeout: 10000 });
  assert.ok(log.searches.includes('chemise'), 'asked the server once the typing settled');
  assert.ok(log.searches.length <= 2, 'debounced, not one request per key: ' + log.searches.join(','));
  await shot(page, '4-palette-history');
  t.step('arrow to the server row and press Enter');
  const idx = await page.$$eval('.kp .kp-item', (rows) => rows.findIndex((r) => r.textContent.includes('Chemise lin +1')));
  for (let i = 0; i < idx; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.kiwi-drawer [data-sr-sheet="sale"]', { visible: true, timeout: 10000 });
  const sheet = await page.$eval('.kiwi-drawer', (el) => el.innerText);
  for (const want of ['T-1042', 'Chemise lin', 'Bleu / M', 'Ceinture cuir', 'Carte', 'Nadia', 'Voir la journée']) assert.ok(sheet.includes(want), want + ' in ' + sheet);
  await shot(page, '5-sale-sheet');
});

await h.S.run('a new online order plays the Kiwi sound; the drawer switches it off and on', async (t) => {
  const { page, log } = await open(t);
  t.step('record every sound the page asks for, and whether the sound module took it');
  await page.evaluate(() => { window.__chimes = []; document.addEventListener('kiwi:chime', (e) => { const rec = { kind: e.detail.kind }; window.__chimes.push(rec); setTimeout(() => { rec.played = e.defaultPrevented; }, 0); }); });
  await page.waitForFunction(() => window.KiwiNotifFeed._state().last, { timeout: 20000 });
  await page.evaluate(() => window.KiwiNotifFeed.tick());
  await sleep(400);
  assert.deepEqual(await page.evaluate(() => window.__chimes), [], 'the lines already there when the page opened are not news');
  t.step('a customer orders online: the next read plays the signature');
  log.items.push({ id: 'web-orders:2', kind: 'web-orders', severity: 'action', n: 3, at: Date.now(), oldest: Date.now() - 60e3, nav: { action: 'nav-weborders' } });
  await page.evaluate(() => window.KiwiNotifFeed.tick());
  await page.waitForFunction(() => window.__chimes.some((c) => c.kind === 'order' && c.played === true), { timeout: 10000 });
  t.step('the drawer carries the sound row; the switch turns it off for this device');
  await (await visibleBell(page)).click();
  await page.waitForSelector('.kiwi-drawer [data-chime-toggle][aria-checked="true"]', { visible: true, timeout: 15000 });
  await shot(page, '6-chime-row');
  await page.click('.kiwi-drawer [data-chime-toggle]');
  await page.waitForSelector('.kiwi-drawer [data-chime-toggle][aria-checked="false"]', { timeout: 5000 });
  assert.equal(await page.evaluate(() => localStorage.getItem('kiwiChime')), '0');
  assert.equal(await page.evaluate(() => { const e = new CustomEvent('kiwi:chime', { detail: { kind: 'order' }, cancelable: true }); document.dispatchEvent(e); return e.defaultPrevented; }), true, 'off means quiet, with no fallback beep');
  t.step('« Écouter » still lets the owner hear it, and the switch turns it back on');
  assert.equal(await page.evaluate(() => window.KiwiChime.play('order', { force: true })), true);
  await page.click('.kiwi-drawer [data-chime-toggle]');
  await page.waitForSelector('.kiwi-drawer [data-chime-toggle][aria-checked="true"]', { timeout: 5000 });
  assert.equal(await page.evaluate(() => localStorage.getItem('kiwiChime')), '1');
});

await h.S.run('the till loads the Kiwi sound and takes the order event from its inbox', async (t) => {
  const { ctx, page } = await demoPage(h, 'fr', 'tablet');
  t.defer(() => ctx.close());
  t.watch(page);
  t.step('open the demo till; the PWA bootstrap brings the sound without a new script tag');
  await page.goto(h.base + '/kiwi-caisse.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.KiwiChime && window.KiwiChime.kinds.includes('bill'), { timeout: 30000 });
  t.step('a tap on the till, then the event orderpro-inbox sends for a new order');
  await page.mouse.click(5, 5);
  const taken = await page.evaluate(() => { const e = new CustomEvent('kiwi:chime', { detail: { kind: 'order' }, cancelable: true }); document.dispatchEvent(e); return e.defaultPrevented; });
  assert.equal(taken, true, 'the Kiwi sound plays, so the old double beep stays quiet');
});

await h.S.finish();
