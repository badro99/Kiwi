#!/usr/bin/env node
/* Hotel economat and folio links, end to end without a browser.
 * The till checks run the real hotel module and sale recorder
 * (tools/hotel-pos-harness.mjs) and read the device outbox; the caisse context
 * runs caisse-app.js over the real cash identity helpers; the registry screen
 * runs cuLoadEconomat/cuSaveEconomat over the real /api/store on SQLite; the
 * operator void and restore run functions/api/admin/sales.js on SQLite. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { boot } from './hotel-pos-harness.mjs';
import { named, ROOT } from './invoice-vat-harness.mjs';
import splitFunctions from './split-functions.cjs';
import { fixture } from './server-money-fixture.mjs';
import { createHotelRequestHarness, MERCHANT } from './fixtures/hotel-request-db.mjs';
import { onRequestGet as storeGet, onRequestPost as storePost } from '../functions/api/store.js';
import { roomChargeId, roomChargeReversalId } from '../functions/api/hotel/_room-charge-data.js';

process.on('unhandledRejection', (error) => { console.error(error); process.exit(1); });
const EXPECTED = 21;
let checks = 0;
async function check(name, fn) { await fn(); checks += 1; process.stdout.write(`  ok ${checks} - ${name}\n`); }

const field = fs.readFileSync('docs/ops/HOTEL_ECONOMAT_FIELD_TEST.md', 'utf8');

/* ── the till: a folio charge, run through the real hotel module and recorder ── */
const liveIds = [];
function hotelTill(options = {}) {
  const h = boot(options);
  h.window.KiwiLive = { isOn: () => true, postSale: (payload) => { const id = 'live-' + (liveIds.length + 1); liveIds.push({ id, payload }); return { ok: true, queued: true, id }; } };
  return h;
}
const OUTBOX = 'kiwi:hotelRoomChargeOutbox:v1';
const outbox = (h) => JSON.parse(h.storage.get(OUTBOX) || '[]');
async function postExtra(h, unit = '80') {
  h.api.openChargeSheet(101, 'diner');
  const sheet = () => h.node('#ht-chargem').innerHTML;
  const asked = sheet();
  h.node('#ht-ch-reveal').onclick();
  const revealed = sheet();
  h.node('#ht-ch-match').onclick();
  h.node('#ht-ch-unit').oninput({ target: { value: unit } });
  await h.node('#ht-ch-add').onclick();
  return { asked, revealed };
}

await check('room, folio and chambre all record as the dedicated room method', async () => {
  const h = hotelTill();
  for (const method of ['room', 'folio', 'chambre']) {
    const entry = h.window.KiwiPosSale.record('hotel', { total: 10, method, ref: 'm-' + method });
    assert.equal(entry.method, 'room', method);
  }
  assert.equal(h.window.KiwiPosSale.record('hotel', { total: 10, method: 'especes', ref: 'm-cash' }).method, 'cash', 'control: cash stays cash');
});
await check('the recorded sale carries the live-link id the folio is linked by', async () => {
  const h = hotelTill();
  const entry = h.window.KiwiPosSale.record('hotel', { total: 25, method: 'room', ref: 'link-1' });
  const posted = liveIds.at(-1);
  assert.equal(entry.saleId, posted.id);
  assert.equal(posted.payload.method, 'room');
});

/* KiwiCaisseContext as caisse-app.js builds it, over the real cash identity helpers. */
function caisseContext({ terminal = 'terminal-7f3a', cashier, shiftOpenedAt = null, staff } = {}) {
  const app = fs.readFileSync('assets/caisse-app.js', 'utf8');
  const identity = fs.readFileSync('assets/caisse-accounting/cash-identity.js', 'utf8');
  const block = app.slice(app.indexOf('window.KiwiCaisseContext = Object.freeze({'), app.indexOf('const terminalIdButton'));
  assert.ok(block.length > 40, 'KiwiCaisseContext block found');
  const storage = new Map([['kiwi:caisse:terminal-id:v1', terminal]]);
  const ctx = vm.createContext({
    window: { KiwiLive: { merchant: () => 'synthetic-hotel' }, KiwiStaff: staff },
    localStorage: { getItem: (k) => storage.get(k) ?? null }, currentCashier: cashier, shiftOpenedAt, cashSessionKey: '',
    currentMerchantSlug: () => '', String, Date, Object,
  });
  vm.runInContext(['cashSessionId', 'cashActorId'].map((n) => named(identity, n)).join('\n') + '\n' + block, ctx);
  return ctx.window.KiwiCaisseContext;
}
const CASHIER = { id: 'staff-amal', name: 'Amal', pinCode: '4821', password: 'pw-amal-secret', pin: '4821', role: 'manager' };
await check('caisse context exports stable shift, cashier, and terminal identity', async () => {
  const opened = new Date(Date.UTC(2026, 11, 6, 7, 0));
  const kc = caisseContext({ cashier: CASHIER, shiftOpenedAt: opened });
  const a = kc.current(), b = kc.current();
  assert.deepEqual({ ...a }, { merchant: 'synthetic-hotel', terminalId: 'terminal-7f3a', cashierId: 'staff-amal', cashierName: 'Amal', shiftId: 'shift-' + opened.getTime(), shiftOpenedAt: opened.getTime() });
  assert.deepEqual({ ...b }, { ...a }, 'the same identity on every read');
  assert.ok(Object.isFrozen(kc));
  assert.equal(caisseContext({ cashier: CASHIER }).current().shiftId, '', 'no open service, no shift id');
});
await check('the caisse context never exports an unlock PIN', async () => {
  const out = JSON.stringify(caisseContext({ cashier: CASHIER, shiftOpenedAt: new Date() }).current());
  assert.doesNotMatch(out, /4821|pw-amal-secret|pinCode|password/);
  assert.deepEqual(Object.keys(JSON.parse(out)).sort(), ['cashierId', 'cashierName', 'merchant', 'shiftId', 'shiftOpenedAt', 'terminalId']);
});
await check('the till asks for the name before revealing the stored guest', async () => {
  const h = hotelTill();
  const { asked, revealed } = await postExtra(h);
  assert.ok(asked.includes('Demandez au client de dire son nom'));
  assert.ok(!asked.includes('Synthetic guest'), 'the guest name is not on screen yet');
  assert.ok(revealed.includes('Synthetic guest') && revealed.includes('Le nom correspond'));
  assert.equal(h.stay.charges.length, 1, 'the charge is posted after the name matched');
});
await check('room charge transport is durable and retries after the sale queue', async () => {
  let answer = { status: 404, body: { error: 'sale-not-found' } };
  const sent = [];
  const h = hotelTill({ fetchImpl: async (url, opts) => { sent.push([url, JSON.parse(opts.body)]); return new Response(JSON.stringify(answer.body), { status: answer.status }); } });
  await postExtra(h);
  assert.equal(outbox(h).length, 1, 'the link is in the device outbox before any network');
  await h.api.flushRoomCharges();
  assert.equal(sent.length, 1);
  assert.equal(outbox(h).length, 1, 'the server has not seen the sale yet: the link stays queued');
  answer = { status: 200, body: { ok: true } };
  await h.api.flushRoomCharges();
  assert.equal(sent.length, 2);
  assert.equal(outbox(h).length, 0, 'acknowledged, it leaves the queue');
});
await check('the room-charge payload links the room but excludes guest identity', async () => {
  const h = hotelTill();
  await postExtra(h);
  const [row] = outbox(h);
  assert.deepEqual(Object.keys(row).sort(), ['cashierId', 'merchant', 'roomId', 'saleId', 'shiftId', 'terminalId']);
  assert.deepEqual(row, { merchant: 'synthetic-hotel', terminalId: 'terminal-test', saleId: h.stay.charges[0].saleId, roomId: 'room:101', shiftId: 'shift-test', cashierId: 'staff-test' });
  assert.equal(row.saleId, liveIds.at(-1).id, 'linked by the sale the recorder queued');
  assert.doesNotMatch(JSON.stringify(row), /Synthetic guest|guest|customer|contact/i);
});

/* ── the dashboard: the registry screen, run over the real /api/store on SQLite ── */
const registryDb = await createHotelRequestHarness();
registryDb.raw.exec("ALTER TABLE merchant_config ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
registryDb.raw.prepare('DELETE FROM store_docs WHERE merchant = ? AND feature = ?').run(MERCHANT, 'hotel-units');
function registryScreen() {
  const views = fs.readFileSync('assets/hotel/views.js', 'utf8');
  const core = fs.readFileSync('assets/hotel.js', 'utf8');
  const importExpr = "(await import('./request.mjs?v=1').catch(() => { throw new Error(tx('Chargement impossible. Réessayez.')); }))";
  let src = ['cuLoadEconomat', 'cuSaveEconomat'].map((n) => splitFunctions.declaration(views, n)).join('\n') + '\n' + named(core, 'cuEconomatDraft');
  assert.ok(src.includes(importExpr), 'request import found');
  src = src.split(importExpr).join('__request');
  const requests = [], toasts = [];
  const route = async (url, opts = {}) => {
    const u = new URL(url, 'https://kiwi.test');
    requests.push(opts.method === 'POST' ? 'POST ' + u.pathname : 'GET ' + u.pathname + u.search);
    const request = new Request(u, { method: opts.method || 'GET', headers: { cookie: registryDb.ownerCookie, 'Content-Type': 'application/json' }, ...(opts.body ? { body: opts.body } : {}) });
    if (u.pathname === '/api/store') return (opts.method === 'POST' ? storePost : storeGet)({ request, env: registryDb.env });
    if (u.pathname === '/api/inventory/hotel-reports') return Response.json({ report: { rows: [] } });
    if (u.pathname === '/api/hotel/room-charges') return Response.json({ shifts: [] });
    return Response.json({ error: 'unexpected' }, { status: 404 });
  };
  const state = { loading: false, loaded: false, saving: false, error: '', rev: 0, registry: { units: [], terminalUnits: {} }, draft: null, report: null, reportError: '', shifts: [], shiftReport: null, selectedShift: '' };
  const ctx = vm.createContext({
    __request: { hotelRequest: route }, cuEconomatState: state, isCustomHotel: () => true, cuMerchantSlug: () => MERCHANT, cuCaptureEconomatDraft() {}, rerender() {},
    tx: (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => (vars && k in vars ? vars[k] : '{' + k + '}')), txk: (s) => s,
    toast: (m) => toasts.push(m), encodeURIComponent, Date, Promise, JSON, Number, String, Array, Object, Error,
  });
  vm.runInContext(src, ctx);
  let confirmed = false;
  const el = { closest: () => ({ querySelector: (sel) => (sel === '[data-hx-econ-confirm]' ? { checked: confirmed } : null) }) };
  return { ctx, state, requests, toasts, el, confirm: (v) => { confirmed = v; } };
}
const registryRow = () => registryDb.one('SELECT data, rev FROM store_docs WHERE merchant = ? AND feature = ?', MERCHANT, 'hotel-units');
const settle = () => new Promise((r) => setTimeout(r, 15));
await check('registry activation requires the physical till confirmation', async () => {
  const s = registryScreen();
  await s.ctx.cuLoadEconomat(true);
  assert.deepEqual(s.requests, ['GET /api/store?feature=hotel-units&merchant=' + MERCHANT], 'no registry yet: no reports are read');
  s.state.draft.units.push({ id: 'bar-1', name: 'Bar', kind: 'outlet', storeType: 'bar', locationId: 'loc-bar-1', active: true });
  s.state.draft.terminals = [{ terminalId: 'till-bar-1', unitId: 'bar-1' }];
  await s.ctx.cuSaveEconomat(s.el);
  assert.equal(s.toasts.at(-1), 'Confirmez le relevé de toutes les caisses');
  assert.ok(!s.requests.some((r) => r.startsWith('POST')), 'nothing is sent');
  assert.ok(!registryRow(), 'nothing is stored');
});
await check('the first registry write submits units and terminalUnits together', async () => {
  const s = registryScreen();
  await s.ctx.cuLoadEconomat(true);
  s.state.draft.units.push({ id: 'bar-1', name: 'Bar', kind: 'outlet', storeType: 'bar', locationId: 'loc-bar-1', active: true });
  s.state.draft.terminals = [{ terminalId: 'till-bar-1', unitId: 'bar-1' }];
  s.confirm(true);
  await s.ctx.cuSaveEconomat(s.el);
  await settle();
  assert.equal(s.requests.filter((r) => r === 'POST /api/store').length, 1, 'one write');
  const row = registryRow();
  assert.equal(row.rev, 1);
  const stored = JSON.parse(row.data);
  assert.deepEqual(stored.units.map((u) => u.id), ['economat-central', 'bar-1']);
  assert.deepEqual(stored.terminalUnits, { 'till-bar-1': 'bar-1' }, 'the tills are in the same write as the units');
  assert.equal(s.toasts.at(-1), 'Unités et caisses enregistrées ensemble');
  assert.equal(s.state.error, '');
});
await check('the dashboard reads both inventory and shift reports', async () => {
  const s = registryScreen();
  await s.ctx.cuLoadEconomat(true);
  const reports = s.requests.filter((r) => !r.startsWith('GET /api/store'));
  assert.equal(reports.length, 2);
  assert.equal(reports[0], 'GET /api/inventory/hotel-reports?merchant=' + MERCHANT);
  assert.match(reports[1], new RegExp('^GET /api/hotel/room-charges\\?merchant=' + MERCHANT + '&mode=shifts&since=\\d+$'));
  assert.deepEqual(JSON.parse(JSON.stringify(s.state.report)), { rows: [] });
  assert.deepEqual(JSON.parse(JSON.stringify(s.state.shifts)), []);
});

/* ── the operator console: void and restore of a room sale, on SQLite ── */
const money = await fixture(ROOT);
const roomSale = 'room-sale-1';
money.insert(roomSale, 9000, { method: 'room' });
money.sql.prepare(`INSERT INTO hotel_room_charge_events (merchant, id, kind, sale_id, outlet_id, shift_id, cashier_id, room_id, amount_cents, occurred_ts)
  VALUES (?, ?, 'room-charge', ?, 'bar-1', 'shift-1', 'staff-1', 'room:101', 9000, 1)`).run(money.merchant, roomChargeId(roomSale), roomSale);
const folioEvents = () => money.sql.prepare('SELECT id, kind, amount_cents, reversal_of FROM hotel_room_charge_events WHERE merchant = ? ORDER BY kind').all(money.merchant).map((r) => ({ ...r }));
await check('operator void appends the deterministic folio reversal', async () => {
  const r = await money.call('admin', { ids: [roomSale], action: 'void', reason: 'formation', force: true }, 'operator');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(folioEvents(), [
    { id: roomChargeId(roomSale), kind: 'room-charge', amount_cents: 9000, reversal_of: '' },
    { id: roomChargeReversalId(roomSale), kind: 'room-charge-reversal', amount_cents: -9000, reversal_of: roomChargeId(roomSale) },
  ]);
  const again = await money.call('admin', { ids: [roomSale], action: 'void', reason: 'formation', force: true }, 'operator');
  assert.equal(again.status, 409);
  assert.equal(folioEvents().length, 2, 'a second void adds no second reversal');
});
await check('unsafe restore of a reversed room sale is refused', async () => {
  const r = await money.call('admin', { ids: [roomSale], action: 'restore', force: true }, 'operator');
  assert.equal(r.status, 409);
  assert.equal(r.body.error, 'room-charge-restore-unsupported');
  assert.ok(money.row(roomSale).void_ts, 'the sale stays out');
  assert.equal(folioEvents().length, 2, 'the folio keeps its reversal');
});

await check('the field packet keeps Discovery D evidence-blocked', async () => {
  assert.match(field, /without coaching/i);
  assert.match(field, /all five scenarios/i);
  assert.match(field, /Do not create the live `hotel-units` registry during discovery/);
});

await check('the storeroom hero stays readable whatever the skin does to --mint and --paper', async () => {
  const css = fs.readFileSync('assets/hotel.css', 'utf8');
  const hero = css.slice(css.indexOf('.hx-eco-hero {'), css.indexOf('.hx-eco-grid'));
  assert.match(hero, /--eco-deep:#053B2C; --eco-green:#0B6E4F; --eco-on:#F7F5F0; --eco-lit:#7DF2B0;/);
  // Light Vexel sets --mint to atlas green and dark sets --paper to black: none may colour this surface.
  assert.doesNotMatch(hero, /var\(--(mint|paper|riad|atlas)\)/);
  assert.match(css, /\[data-theme="dark"\] \.hx-pill\.ok \{ color: var\(--mint\); \}/);
});

/* L'écran Économat exécuté pour de vrai (vm, sans navigateur) : on lit les
 * compteurs et la liste qu'il rend à partir d'un registre et d'un catalogue. */
const economatSource = fs.readFileSync('assets/hotel-economat.js', 'utf8');
function renderEconomat({ snapshot, catalogue = [], doc = {} }) {
  const pages = [];
  const listeners = {};
  const nodes = {};
  const node = (key) => (nodes[key] = nodes[key] || { innerHTML: '' });
  const document = {
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    querySelector: (sel) => (sel === '[data-eco-stock]' ? node('stock') : null),
    getElementById: (id) => (id === 'eco-items' ? node('datalist') : null),
  };
  const modals = [];
  const window = {
    Kiwi: { handlers: {}, appPage: (id, page) => pages.push(page), toast: () => {}, activePage: 'economat', modal: (m) => { modals.push(m); const d = m.body.match(/<datalist id="eco-items">([^]*?)<\/datalist>/); if (d) node('datalist').innerHTML = d[1]; return { close() {} }; } },
    KiwiVenue: { getCurrentVenueData: () => ({ type: 'hotel', name: 'Hôtel test' }) },
    KiwiInventory: { snapshot: () => snapshot, pending: () => 0, locationId: () => 'u-economat' },
    KiwiProcurement: { doc: () => doc },
    KiwiStockOperatingDay: { catalogue: () => catalogue },
  };
  vm.runInNewContext(economatSource, { window, document, setTimeout: () => 0 });
  window.Kiwi.handlers['nav-economat']();
  const body = pages.at(-1).body;
  const kpi = (label) => Number(body.match(new RegExp('<div class="l">' + label + '</div><div class="v">(\\d+)</div>'))?.[1]);
  /* Taper dans un champ : l'écouteur délégué de la page reçoit l'événement. */
  const type = (target) => (listeners.input || []).forEach((fn) => fn({ target }));
  return { body, tracked: kpi('Articles suivis'), low: kpi('Stock bas'), rows: (body.match(/class="hx-eco-row"/g) || []).length, window, nodes, node, type, modals };
}

await check('counts read every storeroom row; only the list is bounded and says how many it hides', async () => {
  const snapshot = {};
  for (let i = 0; i < 150; i += 1) snapshot[`item-${String(i).padStart(3, '0')}||u-economat`] = i < 130 ? 2 : 50;
  const catalogue = Array.from({ length: 150 }, (_, i) => ({ id: `item-${String(i).padStart(3, '0')}`, name: `Item ${i}`, unit: 'unite', reorderLevel: 10 }));
  const view = renderEconomat({ snapshot, catalogue });
  assert.equal(view.tracked, 150);
  assert.equal(view.low, 130);
  assert.equal(view.rows, 120);
  assert.match(view.body, /30 autres lignes non affichées/);
  assert.doesNotMatch(renderEconomat({ snapshot: { 'a||u-economat': 1 } }).body, /non affichées/);
});
await check('low stock follows the item reorder level and never invents one', async () => {
  const view = renderEconomat({
    snapshot: { 'draps||u-economat': 30, 'serviettes||u-economat': 8, 'savon||u-economat': 3, 'eau||u-economat': 4, 'vide||u-economat': 0 },
    catalogue: [
      { id: 'draps', name: 'Draps', unit: 'unite', reorderLevel: 40 },
      { id: 'serviettes', name: 'Serviettes', unit: 'unite', reorderLevel: 10 },
      { id: 'savon', name: 'Savon', unit: 'unite', reorderLevel: 2 },
    ],
  });
  // draps 30 < 40 et serviettes 8 < 10 : bas ; savon 3 ≥ 2 : disponible ; eau n'a pas de seuil : on n'en invente pas
  // (l'ancien « 5 ou moins » la classait basse) ; vide est à zéro : rupture, donc à commander.
  assert.equal(view.low, 3);
  assert.match(view.body, /<b>Draps<\/b>[^]*?À commander/);
  assert.match(view.body, /<b>Savon<\/b><small>[^<]*<\/small><\/div><div class="hx-eco-qty">3<\/div><span class="hx-pill ok/);
  assert.match(view.body, /<b>eau<\/b><small>eau[^<]*Seuil non défini<\/small><\/div><div class="hx-eco-qty">4<\/div><span class="hx-pill ok/, 'a row with no reorder level is available and says the level is missing');
  assert.doesNotMatch(view.body, /<b>Savon<\/b><small>[^<]*Seuil non défini/, 'a row with a level does not say it is missing');
  assert.match(view.body, /<b>vide<\/b>[^]*?Rupture/);
  const quiet = renderEconomat({ snapshot: { 'eau||u-economat': 4, 'sel||u-economat': 9 } });
  assert.equal(quiet.low, 0, 'with no level anywhere, nothing is called low');
  assert.match(quiet.body, /2 sans seuil défini/, 'the count of rows without a level is on the low-stock card');
});
await check('the missing-level wording exists in French, English and Arabic', async () => {
  for (const key of ['noThreshold', 'noThresholdN']) {
    const found = [...economatSource.matchAll(new RegExp(`STR\\.(fr|en|ar)\\.${key} = '([^']+)'`, 'g'))];
    assert.deepEqual(found.map((m) => m[1]).sort(), ['ar', 'en', 'fr'], key + ' in three languages');
    found.forEach((m) => assert.ok(!/\u2014/.test(m[2]), key + ' has no em dash'));
  }
});
await check('rows show the catalogue name, unit and ledger location, not the bare id', async () => {
  const view = renderEconomat({
    snapshot: { 'it-7f3a||u-bar': 12 },
    catalogue: [{ id: 'it-7f3a', name: 'Eau minérale 1,5 L', unit: 'bouteille' }],
  });
  assert.match(view.body, /<b>Eau minérale 1,5 L<\/b><small>it-7f3a · bouteille · u-bar · Seuil non défini<\/small>/);
});

await check('every storeroom item can be found by search, beyond the first 120 rows', async () => {
  const snapshot = {};
  for (let i = 0; i < 300; i += 1) snapshot[`item-${String(i).padStart(3, '0')}||u-economat`] = 50;
  const view = renderEconomat({ snapshot, catalogue: [{ id: 'item-287', name: 'Peignoir brodé', unit: 'unite' }] });
  assert.match(view.body, /data-eco-search/, 'a search field sits above the list');
  assert.doesNotMatch(view.body, /Peignoir brodé/, 'item 287 is past the first 120 rows');
  const field = { value: 'peignoir', matches: (sel) => sel === '[data-eco-search]', closest: () => null };
  view.type(field);
  const stock = view.node('stock').innerHTML;
  assert.match(stock, /<b>Peignoir brodé<\/b><small>item-287/, 'the search reaches a row the list hid');
  assert.equal((stock.match(/class="hx-eco-row"/g) || []).length, 1);
  field.value = 'zzz-rien';
  view.type(field);
  assert.match(view.node('stock').innerHTML, /Aucun article ne correspond/);
});
await check('the receipt form suggests any item, not only the first 120', async () => {
  const snapshot = {};
  for (let i = 0; i < 300; i += 1) snapshot[`item-${String(i).padStart(3, '0')}||u-economat`] = 50;
  const view = renderEconomat({ snapshot, catalogue: [{ id: 'item-287', name: 'Peignoir brodé', unit: 'unite' }] });
  view.window.Kiwi.handlers['eco-receive']();
  assert.doesNotMatch(view.node('datalist').innerHTML, /item-287/);
  view.type({ id: 'eco-item', value: 'Peignoir', matches: () => false, closest: () => null });
  assert.match(view.node('datalist').innerHTML, /<option value="item-287">Peignoir brodé<\/option>/);
  view.type({ id: 'eco-item', value: 'item-29', matches: () => false, closest: () => null });
  assert.equal((view.node('datalist').innerHTML.match(/<option /g) || []).length, 10, 'item-290 … item-299');
});
await check('recent activity merges orders and receipts and shows the newest first', async () => {
  const t0 = Date.UTC(2026, 9, 1);
  const day = (n) => t0 + n * 86400000;
  const doc = {
    // Quatre vieilles commandes en tête de liste, puis la plus récente en cinquième.
    orders: [1, 2, 3, 4].map((n) => ({ id: 'po' + n, number: 'BC-0000' + n, status: 'sent', createdAt: day(n), updatedAt: day(n) }))
      .concat([{ id: 'po9', number: 'BC-00009', status: 'sent', createdAt: day(20), updatedAt: day(20) }]),
    receipts: [5, 6, 7, 8, 18].map((n) => ({ id: 'grn' + n, number: 'BR-0000' + n, receivedAt: day(n), createdAt: day(n) })),
  };
  const view = renderEconomat({ snapshot: {}, doc });
  const shown = [...view.body.matchAll(/<div class="hx-eco-event[^"]*"><i><\/i><div><b>([^<]+)<\/b>/g)].map((m) => m[1]);
  assert.deepEqual(shown, ['BC-00009', 'BR-000018', 'BR-00008', 'BR-00007', 'BR-00006', 'BR-00005']);
});

assert.equal(checks, EXPECTED, `expected ${EXPECTED} checks, ran ${checks}`);
process.stdout.write(`hotel-economat-ui-test: ${checks} checks passed\n`);
