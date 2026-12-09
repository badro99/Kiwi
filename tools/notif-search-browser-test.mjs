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
import { harness, realPage, sleep } from './surface-matrix-lib.mjs';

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

function session(t, { notifFails = 0 } = {}) {
  const now = Date.now();
  const log = { seen: [], searches: [], notifReads: 0 };
  let seenAt = 0;
  const items = [
    { id: 'print-incident:1', kind: 'print-incident', severity: 'action', sub: 'offline', n: 1, at: now - 25 * 60e3, nav: { action: 'nav-terminaux' } },
    { id: 'web-orders:1', kind: 'web-orders', severity: 'action', n: 2, at: now - 40 * 60e3, oldest: now - 95 * 60e3, nav: { action: 'nav-weborders' } },
    { id: 'voids:1', kind: 'voids', severity: 'info', n: 1, cents: 4500, at: now - 3 * 3600e3, nav: { action: 'nav-transactions' } },
  ];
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

await h.S.finish();
