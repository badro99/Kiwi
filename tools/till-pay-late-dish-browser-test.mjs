#!/usr/bin/env node
/* La caisse 2027 n'encaisse que le montant qu'elle montre.
 *   node tools/till-pay-late-dish-browser-test.mjs
 *
 * 22 déc. 2026 : l'écran disait « Encaissez 45,00 MAD sur votre terminal », un
 * serveur ajoutait un plat à 35 MAD, le caissier validait : 80 MAD étaient
 * inscrits payés par carte, et le plat n'était jamais encaissé. En espèces, le
 * bouton ne faisait plus rien, sans dire pourquoi.
 *
 * Tenu ici, sur la caisse restaurant de démonstration, vrais clics : le montant
 * à l'écran suit l'addition et la caisse le dit ; un plat qui arrive pendant
 * la validation arrête l'encaissement au lieu de l'avaler ; la vente inscrite
 * est toujours celle que l'écran montrait. */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { openServiceFloat } from './surface-matrix-credit-lib.mjs';
import { kitClick, tillTapTable, toFloor } from './service-night/devices.mjs';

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
const S = suite('till-pay-late-dish', { browser });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (yes, msg, detail) => { if (!yes) throw new Error(msg + (detail ? ' · ' + detail : '')); console.log('  ✓ ' + msg); };

async function open(tr) {
  const ctx = await browser.createBrowserContext();
  tr.defer(() => ctx.close());
  const page = tr.watch(await ctx.newPage());
  await page.setViewport({ width: 1366, height: 900 });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  tr.step('open the demo restaurant till in Design 2027');
  // coverage: surface=caisse-restaurant locale=fr viewport=desktop
  await page.goto(base + '/kiwi-caisse.html?demo=restaurant&skin=2027', { waitUntil: 'load', timeout: 60000 });
  await openServiceFloat(page, 300);
  await page.waitForFunction(() => window.KiwiCaisseKitchen && typeof window.KiwiCaisseKitchen.ingest === 'function' && window.KiwiTillFrame
    && typeof window.KiwiTillFrame.paying === 'function' && typeof tillKitOn === 'function' && tillKitOn() && Object.keys(tables).length > 3, { timeout: 20000 });
  /* Three free tables, each with a waiter's round on its bill (as /api/order/queue brings it). */
  const seated = await page.evaluate(() => {
    const free = Object.keys(tables).filter((id) => !(tableOrders[id] || []).length && !(orders[id] || []).length && tables[id].status === 'khawya');
    const named = free.map((id) => ({ id, name: [tables[id].num, tables[id].label, id.replace(/^T/i, '')].map(String).find((n) => n && caisseTableId(n) === id) })).filter((t) => t.name).slice(0, 3);
    const items = menuItems.filter((m) => m.price > 0 && !m.formula);
    const now = Date.now();
    const sessions = named.map((t, i) => ({ id: 'tsx-late-dish-' + i, mode: 'table', table: t.name, opened_ts: now - 600000, seen_ts: now - 600000 }));
    const all = named.map((t, i) => {
      const item = items[i % items.length];
      return { id: 'ord-next-' + i, number: 700 + i, mode: 'table', table: t.name, session: sessions[i].id, status: 'accepted', channel: 'serveur', staff: true,
        server: '', created_ts: now - 300000, updated_ts: now - 300000, total: item.price,
        lines: [{ uid: 'nb' + i, id: item.id, name: item.name, qty: 1, unitPrice: item.price, price: item.price }] };
    });
    window.KiwiCaisseKitchen.ingest(all, all, sessions, [], [], now);
    return named.map((t, i) => ({ ...t, total: all[i].total }));
  });
  check(seated.length === 3, 'three tables hold a round');
  return { page, seated };
}

async function payOpen(page) {
  for (let i = 0; i < 4 && !(await page.evaluate(() => window.KiwiTillFrame.paying())); i++) {
    await kitClick(page, 'k-bill >>> [data-w="pay"]', 10000);
    await page.waitForFunction(() => window.KiwiTillFrame.paying(), { timeout: 2500 }).catch(() => {});
  }
  check(await page.evaluate(() => window.KiwiTillFrame.paying()), 'the payment opens');
}

const LATE = 35;
/* A dish a waiter adds to table `t`, as /api/order/queue brings it. */
const lateDish = (page, t, uid) => page.evaluate((t, uid, price) => {
  const now = Date.now(), session = 'tsx-late-dish-0';
  const o = { id: 'ord-' + uid, number: 750, mode: 'table', table: t.name, session, status: 'accepted', channel: 'serveur', staff: true, server: '', created_ts: now, updated_ts: now,
    total: price, lines: [{ uid, id: 'late-dish', name: 'Plat ajouté', qty: 1, unitPrice: price, price }] };
  window.KiwiCaisseKitchen.ingest([o], [o], [{ id: session, mode: 'table', table: t.name, opened_ts: now - 600000, seen_ts: now }], [], [], now);
}, t, uid, LATE);
const due = (page) => page.evaluate(() => window.KiwiTillFrame.pay().p().due);
const figure = (page) => page.evaluate(() => document.querySelector('k-pay').shadowRoot.querySelector('[data-key-figure]').textContent.replace(/\s+/g, ' '));
const paying = (page) => page.evaluate(() => window.KiwiTillFrame.paying());
const said = (page) => page.evaluate(() => /addition a changé/i.test(document.body.innerText));
const lastSale = (page) => page.evaluate(() => { const j = journal[journal.length - 1]; return { amount: j.amount, method: j.method, table: j.table }; });
const confirm = (page) => kitClick(page, 'k-pay >>> [data-w="confirm"]', 10000);
async function toPayment(page, t, kind) {
  await toFloor(page);
  await tillTapTable(page, t.id);
  await payOpen(page);
  await kitClick(page, `k-pay >>> [data-method="${kind}"]`, 10000);
  check(await due(page) === t.total, `the screen asks ${t.total} MAD (${kind})`);
}
async function recorded(page, t, amount, method) {
  await page.waitForFunction((id) => !(tableOrders[id] || []).length, { timeout: 10000 }, t.id);
  const sale = await lastSale(page);
  check(sale.amount === amount && sale.method === method, `the sale on record is the ${amount} MAD the screen showed`, JSON.stringify(sale));
}

await S.run('card: a dish added while the terminal is in use', async (tr) => {
  const { page, seated } = await open(tr), t = seated[0];
  await toPayment(page, t, 'card');
  tr.step('a waiter adds a dish');
  await lateDish(page, t, 'late1');
  await sleep(600);
  check(await due(page) === t.total + LATE, 'the amount on screen follows the bill', String(await due(page)));
  check((await figure(page)).startsWith(String(t.total + LATE)), 'and reads so', await figure(page));
  check(await said(page), 'the till says the bill changed');
  await confirm(page);
  await recorded(page, t, t.total + LATE, 'card');
});
await S.run('card: a dish that lands while the payment is being recorded', async (tr) => {
  const { page, seated } = await open(tr), t = seated[0];
  await toPayment(page, t, 'card');
  const before = await page.evaluate(() => journal.length);
  tr.step('the ticket number takes a moment, and the dish lands in it');
  await page.evaluate(() => { const real = awaitCanonicalTicketNumber; window.__late = null;
    awaitCanonicalTicketNumber = async (o) => { awaitCanonicalTicketNumber = real; await new Promise((r) => { window.__late = r; }); return real(o); }; });
  await confirm(page);
  await page.waitForFunction(() => typeof window.__late === 'function', { timeout: 5000 });
  await lateDish(page, t, 'late2');
  await page.evaluate(() => window.__late());
  await sleep(900);
  check(await page.evaluate(() => journal.length) === before && await paying(page), 'nothing is recorded, the payment stays open');
  check(await due(page) === t.total + LATE && await said(page), 'the new amount is on screen, and said');
  await confirm(page);
  await recorded(page, t, t.total + LATE, 'card');
});
await S.run('cash: the note already picked no longer covers the bill', async (tr) => {
  const { page, seated } = await open(tr), t = seated[0];
  await toPayment(page, t, 'cash');
  const off = () => page.evaluate(() => { const b = document.querySelector('k-pay').shadowRoot.querySelector('[data-w="confirm"]'); return b.getAttribute('aria-disabled') === 'true' || b.disabled; });
  await kitClick(page, 'k-pay >>> [data-chip="50"]', 10000);
  check(!(await off()), '50 MAD covers the bill');
  await lateDish(page, t, 'late3');
  await sleep(600);
  check(await off(), 'the button says the amount is short, it is not a dead press');
  check((await figure(page)).startsWith(String(t.total + LATE)) && await said(page), 'the new amount is on screen, and said', await figure(page));
  await kitClick(page, 'k-pay >>> [data-chip="100"]', 10000);
  await confirm(page);
  await recorded(page, t, t.total + LATE, 'cash');
});
await S.run('nothing changes: no message, one press', async (tr) => {
  const { page, seated } = await open(tr), t = seated[1];
  await toPayment(page, t, 'card');
  await page.evaluate(() => tillKitPaint());
  await confirm(page);
  await recorded(page, t, t.total, 'card');
  check(!(await said(page)), 'the till says nothing about a change');
});

await S.finish();
server.close();
