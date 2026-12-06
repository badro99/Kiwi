#!/usr/bin/env node
/* La caisse 2027 ne referme plus l'addition suivante sous les doigts du caissier.
 *   node tools/till-pay-next-bill-browser-test.mjs
 *
 * Nuit simulée 8 (7 déc.) : la caisse du comptoir encaisse une table, puis
 * ouvre aussitôt l'addition de la table QR 11. Le paiement de la table
 * précédente avait laissé un minuteur (« le moment payé se ferme seul »,
 * 1,2 s, 4 s avec de la monnaie à rendre) qui fermait le paiement À L'ÉCRAN
 * quand il tombait, c'est-à-dire celui de la table 11 : le caissier perdait
 * l'écran avant « Valider », et la commande de 60 MAD est restée due.
 *
 * Tenu ici, sur la caisse restaurant de démonstration (aucune /api derrière
 * le serveur statique) : une table payée en espèces avec monnaie à rendre,
 * puis en carte, et à chaque fois l'addition d'une autre table ouverte dès
 * que la première a quitté l'écran ; cinq secondes plus tard, ce paiement-là
 * est toujours ouvert, au montant de sa table. Vrais clics. */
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
const S = suite('till-pay-next-bill', { browser });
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
    const sessions = named.map((t, i) => ({ id: 'tsx-next-bill-' + i, mode: 'table', table: t.name, opened_ts: now - 600000, seen_ts: now - 600000 }));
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

/* Pay table `a` with `kind`, then open table `b`'s bill as soon as `a` has left the screen. */
async function payThenNext(page, a, b, kind) {
  await toFloor(page);
  await tillTapTable(page, a.id);
  await payOpen(page);
  await kitClick(page, `k-pay >>> [data-method="${kind}"]`, 10000);
  if (kind === 'cash') {
    /* More than the bill: change to hand back, the 4 s paid moment. */
    const chips = await page.evaluate(() => [...document.querySelector('k-pay').shadowRoot.querySelectorAll('[data-chip]')].map((c) => c.getAttribute('data-chip')));
    const over = chips.map(Number).filter((v) => v > a.total).sort((x, y) => x - y)[0];
    await kitClick(page, over ? `k-pay >>> [data-chip="${over}"]` : 'k-pay >>> [data-chip]', 10000);
  }
  await kitClick(page, 'k-pay >>> [data-w="confirm"]', 10000);
  await page.waitForFunction((id) => !(tableOrders[id] || []).length, { timeout: 10000 }, a.id);
  check(true, `table ${a.name} is paid (${kind})`);
  /* The cashier does not wait for the paid moment: the next guests are at the counter. */
  await page.waitForFunction(() => !window.KiwiTillFrame.paying() || mode === 'salle', { timeout: 6000 }).catch(() => {});
  await toFloor(page);
  await tillTapTable(page, b.id);
  await payOpen(page);
  const turn = Date.now();
  await sleep(5000);
  const state = await page.evaluate(() => ({ paying: window.KiwiTillFrame.paying(), sel: String(selectedId), total: currentTotal() }));
  check(state.paying && state.sel === String(b.id), `five seconds later, table ${b.name}'s payment is still open`, JSON.stringify(state) + ' after ' + (Date.now() - turn) + ' ms');
  check(Math.abs(state.total - b.total) < 0.005, 'at its own amount', JSON.stringify(state));
}

await S.run('cash with change, then the next bill', async (tr) => {
  const { page, seated } = await open(tr);
  await payThenNext(page, seated[0], seated[1], 'cash');
});
await S.run('card, then the next bill', async (tr) => {
  const { page, seated } = await open(tr);
  await payThenNext(page, seated[0], seated[2], 'card');
});

await S.finish();
server.close();
