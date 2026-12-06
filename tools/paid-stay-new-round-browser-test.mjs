#!/usr/bin/env node
/* Table réglée, nouvelle tournée · in a real Chromium, demo data only.
 *   node tools/paid-stay-new-round-browser-test.mjs
 *
 * Found by the service night (npm run sim:saturday, 5 Dec 2026). With
 * « Table réglée, clients encore à table » on (God mode › tableStaysPaid,
 * Browse), guests pay then order another round from the waiter's phone:
 *
 *   1. The paid visit's closure, read on the next poll, turned the till's
 *      « Réglée » table back to « Libre » while every phone still showed it
 *      « Réglée ».
 *   2. The waiter's « Nouvelle commande » opens a new visit at once. The till
 *      ignored any visit on a table it had closed less than 60 s before, so
 *      the second round stayed off the till: the table read « Libre », 0 MAD,
 *      while the server held an unpaid order. A cashier who then opened and
 *      left that « free » table released it, and the release closed the
 *      waiter's live visit with the round unpaid.
 *   3. A till whose clock runs ahead of the server compared its own close time
 *      with the server's open time: every new visit within the skew looked
 *      older than the close and was pruned (« prune-stale »), unpaid order
 *      and all.
 *
 * Held here, on the demo restaurant till (no /api behind the static server,
 * nothing reaches a merchant): a paid closure keeps « Réglée » when the
 * setting is on; a new visit opened after the payment seats the table and
 * brings its order onto the bill on the first poll, on a till 4 minutes ahead
 * of the server too; a visit opened before the payment is still pruned; with
 * the setting off, a paid closure frees the table as before.
 *
 *   4. A waiter's phone took the payment: the till held the paid lines until
 *      the closure, and keeping « Réglée » must not keep them. The first fix
 *      did, and the next party at that table was charged both visits
 *      (376 MAD for a 180,50 MAD bill, second service night).
 *   5. Same, when the closure and the next party's visit reach the till in
 *      one poll: the closure was skipped (« a newer visit sits there »), the
 *      paid lines stayed, and the new party was billed 260,50 MAD for 127,50
 *      (third service night). This one predates the setting.
 *   6. The till adds the next party's round itself before it has read the
 *      phone's payment: the server opens a new visit for that round and the
 *      till's bill moves to it, paid lines and all. The closure of the paid
 *      visit was then skipped (« the bill is not that visit's »), and the new
 *      party paid both: 272 MAD for 109, 269 for 79 (chaos night, 6 Dec).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openServiceFloat } from './surface-matrix-credit-lib.mjs';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(root, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  if (pathname.startsWith('/api/') || pathname === '/kiwi-sw.js') { res.writeHead(404); res.end(); return; }
  const p = path.resolve(root, '.' + pathname);
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(err ? '' : data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('paid-stay-new-round', { browser });
const check = (yes, msg, detail) => { assert.ok(yes, msg + (detail ? ' · ' + detail : '')); console.log('  ✓ ' + msg); };

async function open(tr) {
  const ctx = await browser.createBrowserContext();
  tr.defer(() => ctx.close());
  const page = tr.watch(await ctx.newPage());
  await page.setViewport({ width: 1366, height: 900 });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message || e)));
  tr.step('open the demo restaurant till');
  // coverage: surface=caisse-entry locale=fr viewport=desktop
  await page.goto(base + '/kiwi-caisse.html?demo=restaurant&skin=2027', { waitUntil: 'load', timeout: 60000 });
  await openServiceFloat(page, 300);
  await page.waitForFunction(() => window.KiwiCaisseKitchen && typeof window.KiwiCaisseKitchen.ingest === 'function'
    && typeof caisseTableId === 'function' && typeof releasePhoneTable === 'function' && Object.keys(tables).length > 3, { timeout: 20000 });
  return { page, errors };
}

/* One night on the till, played inside the page. `skewMs` is how far the till's
 * clock runs AHEAD of the server's; every poll carries the server's clock
 * (serverNow), exactly as /api/order/queue answers. */
const night = (page, { stays, skewMs, phone = false, sameTick = false, noFloor = false, tillRound2 = false, round1AtTill = false }) => page.evaluate(({ stays, skewMs, phone, sameTick, noFloor, tillRound2, round1AtTill }) => {
  window.KiwiConfig = Object.assign(window.KiwiConfig || {}, { features: Object.assign({}, (window.KiwiConfig || {}).features, { tableStaysPaid: stays }) });
  const free = Object.keys(tables).filter((id) => !(tableOrders[id] || []).length && !(orders[id] || []).length && tables[id].status === 'khawya');
  const named = free.map((id) => ({ id, name: [tables[id].num, tables[id].label, id.replace(/^T/i, '')].map(String).find((n) => n && caisseTableId(n) === id) })).filter((t) => t.name);
  const [a, b] = named;
  const srv = () => Date.now() - skewMs;
  const released = [];
  document.addEventListener('kiwi-table-released', (e) => released.push(e.detail));
  const item = menuItems.find((m) => m.price > 0 && !m.formula);
  const order = (t, session, n, at) => ({ id: 'ord-sim-' + n, number: n, mode: 'table', table: t.name, session, status: 'accepted', channel: 'serveur', staff: true,
    server: '', created_ts: at, updated_ts: at, total: item.price, lines: [{ uid: 'l' + n, id: item.id, name: item.name, qty: 1, unitPrice: item.price, price: item.price }] });
  const ingest = (delta, all, sessions, closed) => window.KiwiCaisseKitchen.ingest(delta, all, sessions, closed, [], srv());
  const view = (t) => ({ status: tables[t.id].status, lines: (tableOrders[t.id] || []).length, total: (tableOrders[t.id] || []).reduce((sum, l) => sum + l.price * l.qty, 0) });
  /* A round typed and sent at THIS till: its lines carry no visit tag; the
     kitchen ticket remembers the visit the server answered with. */
  const tillTicket = (t, session, n, uids) => {
    const ticket = { num: 900 + n, opId: 'ord-sim-' + n, type: 'dineIn', table: t.id, session, status: 'new', sentAt: new Date(),
      items: [{ n: item.name, q: 1, p: item.price }], relayLines: uids.map((uid) => ({ id: item.id, uid, name: item.name, qty: 1, unitPrice: item.price })), paid: false, total: item.price };
    kdsOrders.push(ticket); opTickets.set(ticket.opId, ticket);
    return ticket;
  };

  /* Round 1 is seated and on the bill. */
  const opened1 = srv() - 20 * 60000;
  const s1 = { id: 'tsx-round-1', mode: 'table', table: a.name, opened_ts: opened1, seen_ts: opened1 };
  const o1 = order(a, s1.id, 1, opened1 + 60000);
  ingest([o1], [o1], [s1], []);
  if (round1AtTill) {
    const own = (tableOrders[a.id] || []).map((l) => { const c = Object.assign({}, l); delete c.orderSession; delete c.orderProLine; return c; });
    currentOrder().replaceTable(a.id, own);
    tillTicket(a, s1.id, 1, own.map((l) => l.uid));
  }
  if (sameTick) {
    /* Round 1 typed at the till itself: its lines carry no visit tag, the
       kitchen relay only names the bill's visit (timerSession). */
    currentOrder().replaceTable(a.id, (tableOrders[a.id] || []).map((l) => { const c = Object.assign({}, l); delete c.orderSession; delete c.orderProLine; return c; }));
    tableSettlement().project(tables[a.id], { timerSession: s1.id });
  }
  const seated1 = view(a);

  /* The till takes the payment (markPaid's own two steps); or a waiter's phone
     does, and the till only learns « Réglée » from the shared floor, still
     holding the paid lines. */
  if (!phone) {
    releasePhoneTable(a.id, 'settle', true);
    currentOrder().replaceTable(a.id, []); delete orders[a.id];
  }
  if (!noFloor) tableSettlement().project(tables[a.id], stays ? { status: 'khlass', paidAt: Date.now() } : { status: 'khlass' });   // noFloor: the shared floor's « Réglée » never reached this till
  const paidAt = srv();

  /* Next poll: the paid visit is closed on the server. Eight seconds later the
     waiter sends another round: a new visit. With `sameTick` both reach the
     till in one poll (a till that polled just before the payment); its round 1
     was typed at the till. */
  const o1paid = Object.assign({}, o1, { paid: true, paid_ts: paidAt });
  const close1 = [{ id: s1.id, mode: 'table', table: a.name, closed_by: 'service-payment', closed_ts: paidAt }];
  const opened2 = paidAt + 8000;
  const s2 = { id: 'tsx-round-2', mode: 'table', table: a.name, opened_ts: opened2, seen_ts: opened2 };
  const o2 = order(a, s2.id, 2, opened2 + 500);
  let afterClose = null;
  if (tillRound2) {
    /* The till, still showing the table in progress, adds the next party's
       round itself; the server opens a new visit for it and the till's bill
       follows (send-from-floor.js · relayToKitchen). The next poll brings the
       payment's closure, the new visit and the echo of the till's own round. */
    currentOrder().append(tableOrders[a.id] || currentOrder().replaceTable(a.id, []), { uid: 'till-r2', id: item.id, name: item.name, price: item.price, qty: 1, note: '', opts: [], optSig: '', sent: true });
    tillTicket(a, s2.id, 2, ['till-r2']);
    tableSettlement().project(tables[a.id], { timerSession: s2.id });
    const echo = Object.assign(order(a, s2.id, 2, opened2 + 500), { channel: 'caisse', staff: false, lines: [{ uid: 'till-r2', id: item.id, name: item.name, qty: 1, unitPrice: item.price, price: item.price }] });
    ingest([o1paid, echo], [o1paid, echo], [s2], close1);
  } else if (!sameTick) {
    ingest([o1paid], [o1paid], [], close1);
    afterClose = view(a);
    ingest([o2], [o1paid, o2], [s2], []);
  } else ingest([o1paid, o2], [o1paid, o2], [s2], close1);
  const round2 = view(a);
  const pruned = released.filter((r) => r.session === s2.id);

  /* Another table: a visit opened BEFORE its payment is still a zombie. */
  const s3 = { id: 'tsx-zombie', mode: 'table', table: b.name, opened_ts: srv() - 600000, seen_ts: srv() - 600000 };
  releasePhoneTable(b.id, 'caisse', true);
  ingest([], [o1paid, o2], [s2, s3], []);
  const zombie = { ...view(b), pruned: released.some((r) => r.session === s3.id && r.why === 'prune-stale') };
  return { seated1, afterClose, round2, pruned, zombie, price: item.price };
}, { stays, skewMs, phone, sameTick, noFloor, tillRound2, round1AtTill });

try {
  await S.run('till · « Réglée » survives the paid closure, a new round lands at once', async (tr) => {
    const { page, errors } = await open(tr);
    const r = await night(page, { stays: true, skewMs: 0 });
    check(r.seated1.status === 'ka-yaklo' && r.seated1.lines === 1, 'round 1 is seated and on the bill', JSON.stringify(r.seated1));
    check(r.afterClose.status === 'khlass', 'the paid visit closing on the server keeps the table « Réglée »', JSON.stringify(r.afterClose));
    check(r.round2.status === 'ka-yaklo' && r.round2.lines === 1, 'a round ordered 8 s after the payment is on the till at the next poll', JSON.stringify(r.round2));
    check(r.pruned.length === 0, 'the new visit is never released by the till', JSON.stringify(r.pruned));
    check(r.zombie.status === 'khawya' && r.zombie.pruned, 'a visit opened before the payment is still pruned', JSON.stringify(r.zombie));
    check(errors.length === 0, 'no script error on the till', errors.join(' | '));
  });

  await S.run('till · a till 4 minutes ahead of the server keeps the new round', async (tr) => {
    const { page, errors } = await open(tr);
    const r = await night(page, { stays: true, skewMs: 4 * 60000 });
    check(r.round2.status === 'ka-yaklo' && r.round2.lines === 1, 'the new round is seated and billed on a skewed till', JSON.stringify(r.round2));
    check(r.pruned.length === 0, 'the skewed till does not prune the live visit', JSON.stringify(r.pruned));
    check(r.zombie.status === 'khawya' && r.zombie.pruned, 'a real zombie is still pruned on a skewed till', JSON.stringify(r.zombie));
    check(errors.length === 0, 'no script error on the till', errors.join(' | '));
  });

  await S.run('till · paid on a phone: the closure clears the paid bill, the next round bills alone', async (tr) => {
    const { page, errors } = await open(tr);
    const r = await night(page, { stays: true, skewMs: 0, phone: true });
    check(r.afterClose.status === 'khlass' && r.afterClose.lines === 0, 'the paid closure keeps « Réglée » and takes the paid lines off the till', JSON.stringify(r.afterClose));
    check(r.round2.status === 'ka-yaklo' && r.round2.lines === 1, 'the next round is billed alone, never with the paid one', JSON.stringify(r.round2));
    check(errors.length === 0, 'no script error on the till', errors.join(' | '));
  });

  await S.run('till · paid on a phone, the next party seated in the same poll: billed alone', async (tr) => {
    const { page, errors } = await open(tr);
    for (const [stays, noFloor] of [[true, false], [false, false], [true, true]]) {
      const r = await night(page, { stays, skewMs: 0, phone: true, sameTick: true, noFloor });
      check(r.round2.status === 'ka-yaklo' && r.round2.lines === 1, `the new party's bill holds its own round only (setting ${stays ? 'on' : 'off'}${noFloor ? ', « Réglée » never reached the till' : ''})`, JSON.stringify(r.round2));
    }
    check(errors.length === 0, 'no script error on the till', errors.join(' | '));
  });

  await S.run('till · paid on a phone, the till types the next party\'s round before it knows: billed alone', async (tr) => {
    const { page, errors } = await open(tr);
    for (const [stays, round1AtTill] of [[true, false], [false, false], [true, true], [false, true]]) {
      const r = await night(page, { stays, skewMs: 0, phone: true, noFloor: true, tillRound2: true, round1AtTill });
      check(r.round2.status === 'ka-yaklo' && r.round2.lines === 1 && Math.abs(r.round2.total - r.price) < 0.001,
        `the new party pays its own round only, never the paid one (setting ${stays ? 'on' : 'off'}, round 1 ${round1AtTill ? 'typed at the till' : 'from the phone'})`, JSON.stringify(r.round2));
    }
    check(errors.length === 0, 'no script error on the till', errors.join(' | '));
  });

  await S.run('till · setting off: a paid closure frees the table as before', async (tr) => {
    const { page, errors } = await open(tr);
    const r = await night(page, { stays: false, skewMs: 0 });
    check(r.afterClose.status === 'khawya', 'without the setting the paid table is free again', JSON.stringify(r.afterClose));
    check(r.round2.status === 'ka-yaklo' && r.round2.lines === 1, 'a new party seated right after still reaches the till', JSON.stringify(r.round2));
    check(errors.length === 0, 'no script error on the till', errors.join(' | '));
  });
} finally {
  await browser.close().catch(() => {});
  server.close();
}
process.exit(await S.finish({ exit: false }));
