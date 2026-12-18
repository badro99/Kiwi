#!/usr/bin/env node
/* Carnet · soldé deux fois hors ligne, de la caisse au remboursement (r22, creditbook#B2).
 *
 * Two offline tills each settle the same 42,50 MAD debt and sync through the REAL
 * /api/store route on SQLite: the customer is 42,50 MAD ahead and the server keeps
 * a durable « Soldé deux fois hors ligne » alert. The REAL till carnet
 * (assets/pos-epicerie/carnet.js) shows it with « Rembourser l'avance »; that link
 * used to open dashboard.html#/credit, the whole list, and left the owner to find
 * the customer and the amount. It now carries the customer (#/credit?c=<id>): the
 * REAL credit page (assets/trade-workspaces.js, Chromium) focuses that card and
 * opens its refund with the exact advance. A reload keeps the alert and the
 * advance (they live on the server, not in the tab); refunding exactly that
 * amount through the real route clears both. Controls: a customer with nothing to
 * refund is focused without a refund; the plain #/credit opens nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { fixture } from './server-money-fixture.mjs';
import { onRequestGet, onRequestPost } from '../functions/api/store.js';
import { makeSession, SESS_COOKIE, tillDeviceToken, TILL_COOKIE } from '../functions/auth/_lib.js';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const req = createRequire(path.join(root, 'app/package.json'));
let puppeteer;
try { puppeteer = req('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable'); process.exit(process.env.CI ? 1 : 0); }
const check = (ok, msg, detail) => { if (!ok) throw new Error(msg + (detail !== undefined ? ' · ' + JSON.stringify(detail) : '')); console.log('  ✓ ' + msg); };
console.log('■ Carnet · soldé deux fois hors ligne, de la caisse au remboursement exact');

/* ── 1 · two offline tills settle one debt, through the real route ───────── */
const f = await fixture(root);
const secret = f.env.AUTH_SECRET;
const cookies = { owner: `${SESS_COOKIE}=${await makeSession('money-owner', secret)}` };
for (let i = 0; i < 2; i++) cookies[i] = `${TILL_COOKIE}=${await tillDeviceToken(secret, f.merchant, 0, 'term_double_settle_' + i)}`;
let merge;
vm.runInNewContext(read('assets/vertical-state.js'), { window: { KiwiStore: { define(name, o) { if (name === 'verticalops') merge = o.merge; return {}; }, currentVenue: () => 'fixture' }, addEventListener() {} },
  localStorage: { getItem: () => null, setItem() {} }, document: { addEventListener() {} }, setInterval: () => 0, setTimeout: () => 0, console });
async function store(role, { data, baseRev = 0, body } = {}) {
  const get = data === undefined && !body;
  const url = new URL('https://kiwi.test/api/store');
  if (get) { url.searchParams.set('feature', 'verticalops'); url.searchParams.set('merchant', f.merchant); }
  const r = await (get ? onRequestGet : onRequestPost)({ env: f.env, request: new Request(url, { method: get ? 'GET' : 'POST',
    headers: { Cookie: cookies[role] || '', 'Content-Type': 'application/json' }, ...(get ? {} : { body: JSON.stringify(body || { merchant: f.merchant, feature: 'verticalops', data, baseRev }) }) }) });
  return { status: r.status, body: await r.json() };
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const at = (n) => new Date(1792404000000 + n * 1000).toISOString();
const seed = { verticals: { epicerie: { schema: 1, device: 'fixture', updatedAt: 1, data: { v: 2, day: {}, carnet: [
  { id: 'c-atlas', name: 'TEST KIWI Avance', phone: '0600000000', hist: [{ id: 'e0', type: 'debt', amt: 42.5, label: 'TEST KIWI', at: at(0) }] },
  { id: 'c-owes', name: 'TEST KIWI Dette', phone: '0600000001', hist: [{ id: 'o0', type: 'debt', amt: 18, label: 'TEST KIWI', at: at(0) }] },
] } } }, commands: [], seq: 0 };
check((await store('owner', { data: seed })).status === 200, 'a 42,50 MAD debt is on the book');
const tills = [0, 1].map(() => ({ doc: clone(seed), rev: 1 }));
for (const [i, t] of tills.entries()) {
  t.doc.verticals.epicerie.data.carnet[0].hist.push({ id: 'e' + (i + 1), type: 'pay', amt: 42.5, label: 'TEST KIWI', at: at(i + 1), offline: true, settlementOf: 'e0' });
  t.doc.verticals.epicerie.updatedAt++;
}
for (const [i, t] of tills.entries()) {
  for (let n = 0; n < 10; n++) {
    const r = await store(i, { data: t.doc, baseRev: t.rev });
    if (r.status === 409) { t.doc = merge(clone(t.doc), r.body.data); t.rev = r.body.rev; continue; }
    check(r.status === 200, `till ${i + 1} syncs its offline settlement`, r.body); t.rev = r.body.rev; break;
  }
}
const serverClient = async () => (await store('owner')).body.data.verticals.epicerie.data.carnet.find((c) => c.id === 'c-atlas');
const settled = await serverClient();
check((settled.creditAlerts || []).length === 1 && settled.creditAlerts[0].advanceCents === 4250, 'the server keeps one alert for the exact 42,50 MAD advance', settled.creditAlerts);

/* ── 2 · the till's own alert, from the real carnet ─────────────────────── */
function tillSheet(client) {
  const nodes = new Map();
  const element = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, innerHTML: '', setAttribute() {}, getAttribute: () => null, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const $ = (s) => { if (!nodes.has(s)) nodes.set(s, element()); return nodes.get(s); };
  const window = { KiwiPosDispatch: {}, crypto: globalThis.crypto };
  const ctx = vm.createContext({ window, document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], createElement: element }, console, Intl, Date, setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {} });
  vm.runInContext(read('assets/pos-epicerie/carnet.js').replace(/import\('\.\.\/credit-history-page\.js\?v=\d+'\)/, 'Promise.resolve({ bindHistoryPages() {} })'), ctx);
  const book = window.KiwiPosDispatch.createEpicerieCarnet({ $, $$: () => [], esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    r2: (n) => Math.round(n * 100) / 100, icons() {}, initials: () => 'TK', politeName: (s) => s, pvReal: () => true, pvName: () => '', toast() {}, state: { ticket: { lines: [] }, carnetQuery: '' },
    day: {}, epicerieOps: null, root: {}, ITEMS: {}, ticketTotal: () => 0, ticketCount: () => 0, openVeil() {}, closeVeil() {}, focusModal() {}, postDay() {}, queueIfOffline() {}, renderBadges() {} });
  const c = { ...clone(client), hist: client.hist.map((h) => ({ ...h, at: new Date(h.at) })) };
  book.CARNET.push(c); book.CRED[c.id] = c;
  return book.openArdoise(c.id).then(() => $('#ep-ardm').innerHTML);
}
const sheet = await tillSheet(settled);
const link = (sheet.match(/<div role="alert">[^]*?<a href="([^"]+)">([^<]+)<\/a><\/div>/) || [])[1] || '';
check(/Soldé deux fois hors ligne/.test(sheet) && /42,5\d? MAD/.test(sheet), 'the till shows « Soldé deux fois hors ligne · 42,50 MAD en avance »');
check(link === 'dashboard.html#/credit?c=c-atlas', 'its « Rembourser l’avance » link names this customer', link);

/* ── 3 · the dashboard credit page, in Chromium, on the real route ──────── */
const html = read('dashboard.html');
const sheets = [...html.matchAll(/<link rel="stylesheet" href="(assets\/[^"]+\.css)(?:\?v=\d+)?"/g)].map((m) => m[1]).filter((h) => /tokens|trade-workspaces|dashboard-shell|design-vexel\.css/.test(h));
const page0 = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${sheets.map((s) => `<link rel="stylesheet" href="/${s}">`).join('\n')}
<script>
  window.KiwiI18n = { getLang: () => 'fr' };
  window.KiwiEnv = { isReal: () => true };
  window.KiwiVenue = { getCurrentVenueData: () => ({ id: '${f.merchant}', name: 'Épicerie TEST KIWI', type: 'epicerie' }), getVenue: () => '${f.merchant}', subscribe: () => {} };
  const subs = [];
  window.__doc = null;
  window.KiwiVerticalState = { store: { get: (id) => id === '${f.merchant}' ? window.__doc : null, subscribe: (fn) => subs.push(fn) } };
  window.KiwiIdentity = { state: { authenticated: true, stores: [{ merchant: '${f.merchant}' }] } };
  window.KiwiCloudDoc = { currentSlug: () => '${f.merchant}', pullAll: async () => { const r = await fetch('/api/store'); window.__doc = (await r.json()).data; subs.forEach((fn) => fn()); } };
  window.Kiwi = { handlers: {}, toast: () => {}, appPage: (nav, o) => { const el = document.querySelector('main'); el.innerHTML = '<h1>' + o.title + '</h1>' + o.body; return { el }; },
    modal: (o) => { const el = document.createElement('section'); el.setAttribute('role', 'dialog'); el.innerHTML = o.body; document.body.append(el); return { el, close: () => el.remove() }; } };
</script><script src="/assets/trade-workspaces.js"></script></head><body><main></main></body></html>`;
const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let refundPosts = 0;
const server = http.createServer(async (rq, res) => {
  const pathname = decodeURIComponent(new URL(rq.url, 'http://local').pathname);
  if (pathname === '/api/store') {
    let raw = ''; for await (const chunk of rq) raw += chunk;
    const r = rq.method === 'GET' ? await store('owner') : (refundPosts++, await store('owner', { body: JSON.parse(raw) }));
    res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r.body)); return;
  }
  if (pathname === '/dashboard.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page0); return; }
  const p = path.resolve(root, '.' + pathname);
  if (!p.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const S = suite('credit-book-double-settlement', { browser });

/* What view-link does on the real dashboard: the address opens the credit page. */
async function arrive(page) {
  await page.waitForFunction(() => !!window.KiwiTradeWorkspaces);
  await page.evaluate(async () => { await window.KiwiCloudDoc.pullAll(); window.KiwiTradeWorkspaces.render('credit'); });
}
const state = (page) => page.evaluate(() => {
  const card = document.querySelector('[data-tw-client="c-atlas"]'), dialog = document.querySelector('[role=dialog]');
  return { focused: [...document.querySelectorAll('.tw-focus')].map((n) => n.dataset.twClient), current: card?.getAttribute('aria-current'),
    alert: card?.querySelector('.kpg-badge.bad')?.textContent || '', dialog: !!dialog, available: dialog?.querySelector('[data-refund-available]')?.textContent || '',
    who: dialog?.querySelector('p')?.textContent || '', refundButton: !!card?.querySelector('[data-tw-refund]') };
});

await S.run('le lien de l’alerte ouvre l’avance exacte, un rechargement la garde, le remboursement l’éteint', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(base + link, { waitUntil: 'load' });
  await arrive(page);
  let s = await state(page);
  check(s.focused.join() === 'c-atlas' && s.current === 'true', 'the credit page opens on that customer’s card', s);
  check(s.dialog && /TEST KIWI Avance/.test(s.who) && /42[,.]50/.test(s.available), 'and its refund, with the exact 42,50 MAD advance', s);
  check(/Soldé deux fois|deux fois/i.test(s.alert), 'the card carries the double-settlement alert', s.alert);

  await page.reload({ waitUntil: 'load' });
  await arrive(page);
  s = await state(page);
  check(s.dialog && /42[,.]50/.test(s.available) && /deux fois/i.test(s.alert), 'after a reload the alert and the exact advance are still there (they live on the server)', s);

  await page.click('#tw-refund-amount', { clickCount: 3 });
  await page.keyboard.type('42.50');
  await page.click('[role=dialog] [type=submit]');
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 8000 });
  const after = await serverClient();
  check(refundPosts === 1 && !(after.creditAlerts || []).length, 'refunding exactly that amount goes through the real route once and clears the alert', { posts: refundPosts, alerts: after.creditAlerts });
  s = await state(page);
  check(!s.alert && !s.refundButton, 'the card no longer shows an alert or anything to refund', s);
});

await S.run('témoins : rien à rembourser, rien d’ouvert sans client', async (t) => {
  const ctx = await browser.createBrowserContext(); t.defer(() => ctx.close());
  const page = t.watch(await ctx.newPage());
  await page.goto(base + 'dashboard.html#/credit?c=c-owes', { waitUntil: 'load' });
  await arrive(page);
  const owes = await page.evaluate(() => ({ focused: [...document.querySelectorAll('.tw-focus')].map((n) => n.dataset.twClient), dialog: !!document.querySelector('[role=dialog]'), active: document.activeElement?.dataset?.twClient }));
  check(owes.focused.join() === 'c-owes' && !owes.dialog && owes.active === 'c-owes', 'a customer who owes is focused, with no refund opened', owes);
  await page.goto(base + 'dashboard.html#/credit', { waitUntil: 'load' });
  await arrive(page);
  const plain = await page.evaluate(() => ({ focused: document.querySelectorAll('.tw-focus').length, dialog: !!document.querySelector('[role=dialog]') }));
  check(plain.focused === 0 && !plain.dialog, 'the plain #/credit opens the list and nothing else', plain);
});

await browser.close(); server.close(); f.close(); S.finish();
