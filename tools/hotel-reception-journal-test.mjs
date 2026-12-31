#!/usr/bin/env node
import { hotelBills, hotelTestSource } from './hotel-test-source.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

const source = hotelTestSource();
const styles = fs.readFileSync(new URL('../assets/hotel.css', import.meta.url), 'utf8');
// Execute the complete production module, including register(). Only expose
// references at its final IIFE boundary; never extract/reimplement its functions.
assert.match(source, /\}\)\(\);\s*$/);
const instrumented = source.replace(/\}\)\(\);\s*$/, `
  window.__journalTest = {
    cuReceptionBuckets, cuReceptionJournal, cuReceptionSelection,
    cuAllStays, cuStayCache, cuFetchStaysForWindow, cuFetchInHouseStays,
    cuRefreshReception, cuSubmitStay, cuStayScope,
    cuState, cuHydrate, cuDocument, cuMerge, nowLabel,
    cuCommercialState, cuCommercialBody, cuQuoteRows, cuStayQuoteSignature, cuWireStayCommercial, cuLoadCommercial,
    cuProductionState, cuProductionBody, cuLoadProduction,cuSejoursBody,
    cuRoomStatus, cuRoomOccupancy, folioModalHtml, cuTonight, cuStaysChanged, cuFoliosBody, postCharge, cuParseDelimitedLine
  };
})();`);
const transportSource = fs.readFileSync('assets/request-deadline.mjs','utf8').replace('export ', '') + '\n' + fs.readFileSync('assets/hotel/request.mjs','utf8').replace(/^import .*;\n/gm,'').replace('export ', '');
const proofSource = fs.readFileSync('assets/hotel/checkout-proof.mjs', 'utf8').replace(/^export /gm, '');
const TODAY = '2026-09-08';
const clone = (value) => JSON.parse(JSON.stringify(value));
const ids = (rows) => Array.from(rows, (row) => row.id).sort();
const response = (stays) => ({ ok: true, json: async () => ({ stays: clone(stays) }) });
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function stay(id, status = 'confirmed', checkIn = TODAY, checkOut = '2026-09-10', extra = {}) {
  return {
    id, status, code: 'RES-' + id, updatedAt: 100, resourceId: 'room:1',
    customer: { name: 'Guest ' + id }, partySize: 2,
    ...extra,
    hotel: { checkIn, checkOut, channel: 'direct', roomTypeName: 'Chambre', ...extra.hotel },
  };
}

function boot({ venue = 'scoped', merchant = 'journal-alpha' } = {}) {
  let activeVenue = venue, activeMerchant = merchant;
  let now = Date.parse(TODAY + 'T13:24:00Z');
  class FixtureDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const data = new Map(), docs = new Map(), handlers = {}, requests = [], replies = [];
  const forms = [], modals = [], unexpected = [];
  const localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
  const docKey = () => activeMerchant || activeVenue;
  const getDoc = () => clone(docs.get(docKey()) || { bookings: [] });
  const window = {
    localStorage, addEventListener() {},
    Kiwi: {
      handlers, toast() {},
      appPage() { return { el: { querySelector() { return null; } }, close() {} }; },
      modal(options) {
        const form = forms.shift();
        assert.ok(form, 'an editor form must be supplied to the modal fixture');
        const modal = { options, closed: 0, el: { querySelector: () => form }, close() { this.closed++; } };
        // Production stores an unbound close callback.
        modal.close = () => { modal.closed++; };
        modals.push(modal);
        return modal;
      },
    },
    KiwiVenue: {
      getVenue: () => activeVenue,
      getCurrentVenueData: () => ({ id: activeVenue, slug: activeMerchant, name: 'Synthetic hotel', type: 'hotel', custom: true, profileInfo: { rooms: 2 } }),
      getVenueType: () => 'hotel', isCustom: () => true, subscribe: () => () => {},
    },
    KiwiStore: { slugFor: () => activeMerchant },
    KiwiReservations: { get: getDoc, set: (doc) => docs.set(docKey(), clone(doc)), subscribe: () => () => {} },
  };
  const context = {
    window, localStorage, console, document: { addEventListener() {} },
    setTimeout() { return 0; }, clearTimeout() {},
    Date: FixtureDate, Math, JSON, Object, Array, String, Number, Map, Set, URL, URLSearchParams, Intl,
    crypto: { randomUUID },
    FormData: class { constructor(form) { this.form = form; } get(key) { return this.form.elements[key]?.value ?? ''; } },
    fetch(url, options = {}) {
      requests.push({ url: new URL(url, 'https://synthetic.invalid'), options });
      if (!replies.length) {
        unexpected.push(String(url));
        return Promise.reject(new Error('Unexpected fixture request: ' + url));
      }
      return Promise.resolve(replies.shift());
    },
  };
  // Load the real shared transport into the same VM fetch fixture.
  vm.createContext(context);
  vm.runInContext(transportSource, context);
  vm.runInContext(hotelBills(), context);
  // The real departure loop (checkout-proof.mjs) with its two sheets answered by the fixture.
  vm.runInContext(proofSource + `
    checkoutProof = async (kit, tx, amount, opts) => { window.__proofAsked = amount; window.__proofOpts = opts; return window.__proofCode ?? null; };
    overstayChoice = async (kit, tx, money, late) => { window.__overstayAsked = late; return window.__overstayChoice ?? null; };
    noShowChoice = async (kit, tx, money, stay) => { window.__noShowAsked = stay; return window.__noShowChoice ?? null; };
    window.__proofModule = { departure, checkoutProof, overstayChoice, noShow };`, context);
  vm.runInContext(instrumented.replace(/import\('\.\/request\.mjs(?:\?v=\d+)?'\)/g, 'Promise.resolve({ hotelRequest })')
    .replace(/import\('\.\/checkout-proof\.mjs(?:\?v=\d+)?'\)/g, 'Promise.resolve(window.__proofModule)'), context, { filename: 'assets/hotel.js', timeout: 5000 });
  return {
    api: window.__journalTest, window, handlers, requests, modals, forms, data,
    tick(ms = 1) { now += ms; return now; },
    reply: (...items) => replies.push(...items),
    switchTenant(slug, id = activeVenue) { activeMerchant = slug; activeVenue = id; },
    setDoc(bookings) { docs.set(docKey(), { bookings: clone(bookings) }); },
    getDoc,
    assertNetwork() { assert.deepEqual(unexpected, [], 'every fetch uses an explicit synthetic reply'); assert.equal(replies.length, 0, 'all expected requests were made'); },
  };
}

function journal(f, rows, selection = {}) {
  Object.assign(f.api.cuReceptionSelection(), { date: TODAY, view: 'arrivals', q: '' }, selection);
  return f.api.cuReceptionJournal(rows, TODAY);
}
function rowIds(html) {
  return Array.from(html.matchAll(/data-action="hx-stay-edit" data-arg="([^"]*)"/g), (m) => m[1]).sort();
}
function formFixture() {
  const values = { name: 'Retry Guest', checkIn: TODAY, checkOut: '2026-09-10', roomTypeId: 'type:chambre', resourceId: '', partySize: '2', channel: 'direct', status: 'confirmed', stayMode:'overnight',dayUsePrice:'',arrivalTime:'09:00',departureTime:'18:00' };
  const elements = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value, addEventListener() {} }]));
  elements.resourceId.options = [{ value: '', dataset: {} }];
  elements.resourceId.selectedOptions = elements.resourceId.options;
  const submit = { disabled: false }, error = { textContent: '' }, events = {};
  return {
    elements, submit, error, events,
    querySelector: (selector) => ({ '[type="submit"]': submit, '[data-hx-stay-error]': error })[selector] || null,
    querySelectorAll: () => [],
    addEventListener(name, callback) { events[name] = callback; },
  };
}

test('commercial directory renders typed filters, navigation and escaped identities', () => {
  const f = boot(), st = f.api.cuCommercialState();
  st.accounts = [{ id: 'account-test', kind: 'agency', name: '<script>unsafe()</script>', legalName: 'Test', paymentDays: 30 }, { id: 'company-test', kind: 'company', name: 'Company', paymentDays: 0 }];
  st.kind = 'agency';
  const html = f.api.cuCommercialBody();
  assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>/);
  assert.match(html, /hx-account-stays/); assert.match(html, /hx-account-edit/);
  assert.doesNotMatch(html, /data-arg="company-test"/);
  for (const action of ['hx-commercial', 'hx-account-new', 'hx-contract-new', 'hx-account-stays']) assert.equal(typeof f.handlers[action], 'function');
});
test('calendar separates same-day hourly occupancy from the following overnight stay',()=>{
  const f=boot();
  const st=f.api.cuState();st.rooms={101:{id:'room:101',n:101,typeId:'type:chambre',status:'libre'}};
  f.setDoc([stay('day-use','confirmed',TODAY,TODAY,{resourceId:'room:101',hotel:{dayUse:true,arrivalTime:'09:00',departureTime:'14:00'}}),stay('night','confirmed',TODAY,'2026-09-09',{resourceId:'room:101',hotel:{arrivalTime:'15:00',departureTime:'11:00'}})]);
  const html=f.api.cuSejoursBody(),bars=[...html.matchAll(/style="left:([\d.]+)%;width:calc\(([\d.]+)% - 1px\)" data-action="hx-stay-edit" data-arg="([^"]+)"/g)];
  assert.equal(bars.length,2);assert.equal(bars[0][3],'day-use');
  assert.ok(Number(bars[0][1])+Number(bars[0][2])<=Number(bars[1][1]),'day-use and overnight bars do not cover one another');
  assert.match(html,/Day-use · 09:00–14:00/);
});
test('contract cards follow the account filter and monthly reporting stays reachable', () => {
  const f = boot(), st = f.api.cuCommercialState();
  st.accounts = [{ id: 'account-agency', kind: 'agency', name: 'Agency', paymentDays: 0 }, { id: 'account-company', kind: 'company', name: 'Company', paymentDays: 0 }];
  st.contracts = [{ id: 'rate-company', accountId: 'account-company', name: 'Company only', occupancy: 1, board: 'bb', amountCents: 10000 }];
  st.kind = 'agency';
  assert.doesNotMatch(f.api.cuCommercialBody(), /Company only/);
  assert.match(f.api.cuCommercialBody(), /hx-production/);
  assert.equal(typeof f.handlers['hx-production'], 'function');
});
test('monthly report discards out-of-order replies and isolates hotels', async () => {
  const f = boot(), first = deferred(), second = deferred();
  f.reply(first.promise, second.promise);
  f.api.cuProductionState().month = '2027-01'; const a = f.api.cuLoadProduction();
  f.api.cuProductionState().month = '2027-02'; const b = f.api.cuLoadProduction();
  second.resolve({ ok: true, json: async () => ({ month: '2027-02', groups: [], totals: [] }) }); await b;
  first.resolve({ ok: true, json: async () => ({ month: '2027-01', groups: [{ name: 'Stale month' }], totals: [] }) }); await a;
  assert.equal(f.api.cuProductionState().report.month, '2027-02');
  assert.doesNotMatch(f.api.cuProductionBody(), /Stale month/);
  f.switchTenant('journal-beta'); assert.equal(f.api.cuProductionState().report, null);
  f.assertNetwork();
});
test('monthly report does not retain stale totals after failure and escapes account labels', async () => {
  const f = boot(), st = f.api.cuProductionState();
  st.report = { month: st.month, nights: 2, reservations: 1, unassigned: 0, totals: [2], groups: [{ name: '<script>bad()</script>', kind: 'company', nights: 2, days: [2] }] };
  assert.match(f.api.cuProductionBody(), /&lt;script&gt;/); assert.match(f.api.cuProductionBody(), /scope="col"/);
  f.reply({ ok: false, json: async () => ({ error: 'production-limit' }) });
  await f.api.cuLoadProduction();
  assert.equal(st.report, null); assert.match(st.error, /total partiel/);
  assert.doesNotMatch(f.api.cuProductionBody(), /<table/);
  f.assertNetwork();
});
test('late commercial reads cannot expose another hotel directory', async () => {
  const f = boot(), pending = deferred(); f.reply(pending.promise);
  const load = f.api.cuLoadCommercial(); f.switchTenant('journal-beta');
  pending.resolve({ ok: true, json: async () => ({ rev: 1, accounts: [{ id: 'private-alpha', kind: 'agency', name: 'Alpha agency' }], contracts: [] }) });
  await load;
  assert.equal(f.api.cuCommercialState().accounts.length, 0);
  assert.doesNotMatch(f.api.cuCommercialBody(), /Alpha agency/);
  f.switchTenant('journal-alpha'); assert.equal(f.api.cuCommercialState().accounts.length, 1);
  f.assertNetwork();
});
test('commercial quote view keeps cents, escapes labels and calls itself a simulation', () => {
  const f = boot();
  const html = f.api.cuQuoteRows({ totalCents: 10005, taxBasis: 'inclusive', rows: [{ date: TODAY, label: '<img src=x>', quantity: 1, unitCents: 10005, amountCents: 10005 }] });
  /* Amounts follow the page's locale since 2026-10-12 (« 100,05 MAD »); the cents are what matter. */
  assert.match(html, /100[.,]05 MAD/); assert.match(html, /pas une facture/); assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<img/);
});
test('quote response after a date edit cannot become an accepted price', async () => {
  const f = boot(), form = formFixture(), click = {}, result = { textContent: '', innerHTML: '' }, button = { addEventListener(type, fn) { click[type] = fn; } };
  const box = { innerHTML: '', querySelector(s) { return s === '[data-hx-quote]' ? button : result; } };
  const original = form.querySelector;
  form.querySelector = s => s === '[data-hx-commercial-stay]' ? box : original(s);
  Object.assign(form.elements, { accountId: { value: 'agency-test' }, board: { value: 'bb' }, priceMode: { value: 'contract' } });
  f.reply({ ok: true, json: async () => ({ rev: 1, accounts: [], contracts: [] }) });
  await f.api.cuWireStayCommercial(form, null);
  const delayed = deferred(); f.reply(delayed.promise);
  const loading = click.click(); form.elements.checkOut.value = '2026-09-20';
  delayed.resolve({ ok: true, json: async () => ({ rev: 1, quote: { totalCents: 10000, rows: [] } }) });
  await loading; assert.equal(form.__commercialQuote, null); assert.equal(button.disabled, false); f.assertNetwork();
});
test('daily movements use the selected day; presence and overdue use current status', () => {
  const f = boot();
  const rows = [
    stay('arrival'), stay('arrived', 'checked_in'),
    stay('departure', 'checked_in', '2026-09-05', TODAY),
    stay('departed', 'completed', '2026-09-05', TODAY),
    stay('overdue-house', 'checked_in', '2026-08-01', '2026-08-03'),
    stay('overdue-arrival', 'confirmed', '2026-09-07'),
    stay('overdue-request', 'requested', '2026-09-07'),
    stay('future', 'confirmed', '2026-09-09'),
    stay('cancelled', 'cancelled', TODAY, TODAY), stay('no-show', 'no_show', TODAY, TODAY),
    stay('old-cancelled', 'cancelled', '2026-09-01', '2026-09-02'),
    stay('old-no-show', 'no_show', '2026-09-01', '2026-09-02'),
    { id: 'non-hotel', status: 'checked_in' },
  ];
  const buckets = f.api.cuReceptionBuckets(rows, TODAY, TODAY);
  assert.deepEqual(ids(buckets.arrivals), ['arrival', 'arrived']);
  assert.deepEqual(ids(buckets.departures), ['departed', 'departure']);
  assert.deepEqual(ids(buckets.inhouse), ['arrived', 'departure', 'overdue-house']);
  // B22 · the fixture clock is 14:24 in Casablanca, past the 11:00 check-out: today's in-house departure is late.
  assert.deepEqual(ids(buckets.attention), ['departure', 'overdue-arrival', 'overdue-house', 'overdue-request']);
  const morning = boot();
  morning.tick(Date.parse(TODAY + 'T08:30:00Z') - Date.parse(TODAY + 'T13:24:00Z'));   // 09:30 in Casablanca
  assert.deepEqual(ids(morning.api.cuReceptionBuckets(rows, TODAY, TODAY).attention), ['overdue-arrival', 'overdue-house', 'overdue-request'],
    'before 11:00 a guest due out today is not late yet');
  const future = f.api.cuReceptionBuckets(rows, '2026-09-09', TODAY);
  assert.deepEqual(ids(future.arrivals), ['future']);
  assert.deepEqual(ids(future.inhouse), ids(buckets.inhouse));
  assert.deepEqual(ids(future.attention), ids(buckets.attention));
  for (const view of ['arrivals', 'departures', 'inhouse', 'attention']) {
    assert.deepEqual(rowIds(journal(f, rows, { view })), ids(buckets[view]), view + ' renders exactly its bucket');
  }
});

test('journal search matches accent-insensitive names, internal/OTA references and assigned room numbers', () => {
  const f = boot();
  const rows = [stay('elodie', 'confirmed', TODAY, undefined, { customer: { name: 'Élodie Atlas' }, code: 'KIWI-742', hotel: { externalRef: 'OTA-982' } }), stay('other', 'confirmed', TODAY, undefined, { resourceId: 'room:2' })];
  for (const q of ['ELODIE', 'kiwi-742', 'ota-982', '1']) assert.deepEqual(rowIds(journal(f, rows, { q })), ['elodie'], q);
  assert.deepEqual(rowIds(journal(f, rows, { q: '2' })), ['elodie', 'other']);
  assert.deepEqual(rowIds(journal(f, rows, { q: 'absent' })), []);
});

test('journal escapes guest text, references, notes, dates, statuses and action attributes', () => {
  const f = boot(), attack = `<img src=x onerror="alert('x')">&`;
  const escaped = '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;';
  const row = stay(attack, attack, TODAY, attack, { customer: { name: attack }, code: attack, note: attack, partySize: attack, hotel: { externalRef: attack, roomTypeName: attack } });
  const html = journal(f, [row]);
  assert.ok(!html.includes(attack));
  assert.ok(!/<img\b|<script\b/i.test(html));
  assert.ok(html.includes(`data-arg="${escaped}"`));
  assert.ok(html.includes(`<b>${escaped}</b>`));
  assert.ok(html.split(escaped).length >= 9, 'all independent untrusted row fields are escaped');
  const filtered = journal(f, [row], { q: attack, date: attack });
  assert.ok(filtered.includes(`value="${escaped}"`));
  assert.ok(!filtered.includes(attack));
});

test('journal actions are registered by the whole module and controls have accessible labels', () => {
  const f = boot(), html = journal(f, [stay('sample')]);
  for (const name of ['hx-daily-apply', 'hx-daily-refresh', 'hx-stay-new', 'hx-stay-edit', 'hx-stay-cancel-confirm']) assert.equal(typeof f.handlers[name], 'function', name);
  for (const [, action] of html.matchAll(/data-action="([^"]+)"/g)) assert.equal(typeof f.handlers[action], 'function', action);
  for (const control of ['date', 'view', 'search']) assert.match(html, new RegExp(`<label[^>]*>[^<]+<(?:input|select)[^>]*data-hx-daily-${control}`));
  assert.match(html, /aria-label="Ouvrir le dossier RES-sample"/);
});

test('date/view/search apply handler updates filters and refreshes both server reads', async () => {
  const f = boot();
  let reported = 0;
  const controls = {
    '[data-hx-daily-date]': { value: '', checkValidity: () => false, reportValidity() { reported++; } },
    '[data-hx-daily-view]': { value: 'inhouse' },
    '[data-hx-daily-search]': { value: 'Atlas' },
  };
  const button = { closest: () => ({ querySelector: (selector) => controls[selector] }) };
  f.handlers['hx-daily-apply'](button);
  assert.equal(reported, 1);
  assert.equal(f.requests.length, 0);
  Object.assign(controls['[data-hx-daily-date]'], { value: '2026-10-03', checkValidity: () => true });
  f.reply(response([]), response([]));
  f.handlers['hx-daily-apply'](button);
  await new Promise(setImmediate);
  assert.deepEqual(clone(f.api.cuReceptionSelection()), { date: '2026-10-03', view: 'inhouse', q: 'Atlas' });
  const windowRead = f.requests.find((r) => r.url.searchParams.has('from'));
  const presenceRead = f.requests.find((r) => r.url.searchParams.get('status') === 'checked_in');
  assert.equal(windowRead.url.searchParams.get('from'), '2026-10-03');
  assert.equal(windowRead.url.searchParams.get('to'), '2026-10-03');
  assert.ok(presenceRead);
  assert.equal(presenceRead.url.searchParams.has('from'), false, 'overdue presence is not bounded by the movement date');
  f.assertNetwork();
});

test('window fetch retains returned cancellations and a newer document cancellation beats a stale network stay', async () => {
  const f = boot();
  f.setDoc([stay('newer-doc', 'cancelled', TODAY, undefined, { updatedAt: 900 }), stay('server-cancelled')]);
  f.reply(response([stay('newer-doc'), stay('server-cancelled', 'cancelled', TODAY, undefined, { updatedAt: 800 })]));
  const returned = await f.api.cuFetchStaysForWindow(TODAY, TODAY);
  assert.equal(f.requests[0].url.searchParams.get('includeCancelled'), '1');
  assert.equal(f.requests[0].options.cache, 'no-store');
  assert.equal(returned.find((s) => s.id === 'server-cancelled').status, 'cancelled');
  assert.equal(f.api.cuStayCache().get('server-cancelled').status, 'cancelled');
  assert.equal(f.api.cuAllStays().get('newer-doc').status, 'cancelled');
  assert.equal(f.api.cuAllStays().get('server-cancelled').status, 'cancelled');
  assert.deepEqual(rowIds(journal(f, Array.from(f.api.cuAllStays().values()))), []);
  f.assertNetwork();
});

for (const reader of ['cuFetchStaysForWindow', 'cuFetchInHouseStays']) {
  test(`${reader}: late replies stay with their originating merchant across a shared venue id`, async () => {
    const f = boot(), pending = deferred();
    const alphaCache = f.api.cuStayCache();
    Object.assign(f.api.cuReceptionSelection(), { q: 'Alpha private', date: TODAY });
    f.reply(pending.promise);
    const work = f.api[reader](TODAY, TODAY);
    // The read loads its deadline helper first; the request leaves a few microtasks later.
    for (let k = 0; k < 50 && !f.requests[0]; k++) await Promise.resolve();
    assert.equal(f.requests[0].url.searchParams.get('merchant'), 'journal-alpha');
    f.switchTenant('journal-beta');
    f.setDoc([stay('beta-doc')]);
    const betaCache = f.api.cuStayCache();
    assert.notEqual(alphaCache, betaCache);
    assert.equal(f.api.cuReceptionSelection().q, '');
    pending.resolve(response([stay('alpha-private', 'checked_in')]));
    await work;
    assert.deepEqual(ids(f.api.cuAllStays().values()), ['beta-doc']);
    assert.equal(betaCache.size, 0);
    assert.ok(!journal(f, Array.from(f.api.cuAllStays().values())).includes('alpha-private'));
    f.switchTenant('journal-alpha');
    assert.equal(f.api.cuStayCache(), alphaCache);
    assert.equal(alphaCache.get('alpha-private').id, 'alpha-private');
    assert.equal(f.api.cuReceptionSelection().q, 'Alpha private');
    f.assertNetwork();
  });

  test(`${reader}: older overlapping response cannot overwrite a newer cancellation`, async () => {
    const f = boot(), pending = deferred();
    f.reply(pending.promise);
    const work = f.api[reader](TODAY, TODAY);
    f.api.cuStayCache().set('race', stay('race', 'cancelled', TODAY, undefined, { updatedAt: 500 }));
    pending.resolve(response([stay('race', 'checked_in', TODAY, undefined, { updatedAt: 100 })]));
    await work;
    assert.equal(f.api.cuAllStays().get('race').status, 'cancelled');
    f.assertNetwork();
  });
}

test('unconnected hotels isolate fallback cache and filter scope by the selected merchant slug', () => {
  const f = boot({ merchant: '' });
  f.window.KiwiVenue.getCurrentVenueData = () => ({ slug: 'offline-alpha', type: 'hotel' });
  const alpha = f.api.cuStayCache();
  alpha.set('private', stay('private'));
  f.api.cuReceptionSelection().q = 'private';
  f.window.KiwiVenue.getCurrentVenueData = () => ({ slug: 'offline-beta', type: 'hotel' });
  assert.notEqual(f.api.cuStayCache(), alpha);
  assert.equal(f.api.cuAllStays().size, 0);
  assert.equal(f.api.cuReceptionSelection().q, '');
});

test('complete in-house snapshots remove departed guests even when a stale document and date cache retain them', async () => {
  const f = boot();
  const departed = stay('departed-elsewhere', 'checked_in', '2026-08-01', '2026-08-03');
  const present = stay('still-here', 'checked_in', '2026-09-01', '2026-09-12');
  f.setDoc([departed, present]);
  f.reply(response([departed, present]), response([departed, present]), response([present]));
  await f.api.cuFetchStaysForWindow('2026-08-01', '2026-09-12');
  await f.api.cuFetchInHouseStays();
  assert.deepEqual(rowIds(journal(f, Array.from(f.api.cuAllStays().values()), { view: 'inhouse' })), ['departed-elsewhere', 'still-here']);
  await f.api.cuFetchInHouseStays();
  assert.deepEqual(rowIds(journal(f, Array.from(f.api.cuAllStays().values()), { view: 'inhouse' })), ['still-here']);
  assert.deepEqual(rowIds(journal(f, Array.from(f.api.cuAllStays().values()), { view: 'attention' })), []);
  f.reply(response([]));
  await f.api.cuFetchInHouseStays();
  assert.deepEqual(rowIds(journal(f, Array.from(f.api.cuAllStays().values()), { view: 'inhouse' })), [], 'an empty successful snapshot is authoritative too');
  f.assertNetwork();
});

test('failed and malformed reads keep known records and show an explicit unverified warning', async () => {
  for (const reader of ['cuFetchStaysForWindow', 'cuFetchInHouseStays']) {
    for (const bad of [{ ok: false }, { ok: true, json: async () => ({ stays: null }) }]) {
      const f = boot();
      f.api.cuStayCache().set('known', stay('known', 'checked_in'));
      f.reply(bad);
      await f.api[reader](TODAY, TODAY);
      const html = journal(f, Array.from(f.api.cuAllStays().values()), { view: 'inhouse' });
      assert.deepEqual(rowIds(html), ['known']);
      assert.match(html, /role="status"/);
      f.assertNetwork();
    }
  }
});

test('a capped in-house response warns without treating omitted guests as departed', async () => {
  const f = boot();
  f.setDoc([stay('outside-page', 'checked_in')]);
  const rows = Array.from({ length: 1000 }, (_, i) => stay('page-' + i, 'checked_in'));
  f.reply(response(rows));
  await f.api.cuFetchInHouseStays();
  const html = journal(f, Array.from(f.api.cuAllStays().values()), { view: 'inhouse' });
  assert.ok(rowIds(html).includes('outside-page'));
  assert.match(html, /role="status"/);
  f.assertNetwork();
});

test('a reservation typed at the desk starts on the Direct channel, not on an OTA', () => {
  const f = boot(), form = formFixture();
  form.elements.channel.value = '';
  f.forms.push(form);
  f.handlers['hx-stay-new']();
  assert.equal(form.elements.channel.value, 'direct');
});

test('editor-generated clientRef survives an ambiguous submit retry and blocks concurrent double submission', async () => {
  const f = boot(), form = formFixture(), pending = deferred();
  f.forms.push(form);
  f.handlers['hx-stay-new']();
  assert.ok(form.__hxClientRef, 'the actual editor generates the reference');
  assert.equal(typeof form.events.submit, 'function');
  f.reply(pending.promise);
  const first = f.api.cuSubmitStay(form, null, f.modals[0]);
  assert.equal(form.submit.disabled, true);
  await f.api.cuSubmitStay(form, null, f.modals[0]);
  assert.equal(f.requests.length, 1);
  f.reply({ ok: true, json: async () => ({ stays: [] }) });
  pending.reject(new Error('Synthetic lost response after possible server commit'));
  await first;
  assert.equal(form.submit.disabled, false);
  assert.ok(form.error.textContent);
  const saved = stay('saved-on-retry');
  f.reply({ ok: true, json: async () => ({ booking: saved }) });
  await f.api.cuSubmitStay(form, null, f.modals[0]);
  assert.ok(String(f.requests[1].url).includes('clientRef='), 'uncertain create is reread by its stable reference before retry');
  const payloads = f.requests.filter((r) => r.options.body).map((r) => JSON.parse(r.options.body));
  assert.equal(payloads.length, 2);
  assert.equal(payloads[0].clientRef, form.__hxClientRef);
  assert.deepEqual(payloads[1], payloads[0]);
  assert.deepEqual(ids(f.getDoc().bookings), ['saved-on-retry']);
  assert.equal(f.modals[0].closed, 1);
  assert.equal(form.submit.disabled, false);
  f.assertNetwork();
});

test('an editor cannot submit to a newly active tenant and a late save cannot alter its document', async () => {
  const f = boot(), form = formFixture(), pending = deferred();
  f.forms.push(form);
  f.handlers['hx-stay-new']();
  f.switchTenant('journal-beta');
  await f.api.cuSubmitStay(form, null, f.modals[0]);
  assert.equal(f.requests.length, 0);
  assert.ok(form.error.textContent);
  f.switchTenant('journal-alpha');
  f.reply(pending.promise);
  const work = f.api.cuSubmitStay(form, null, f.modals[0]);
  f.switchTenant('journal-beta');
  f.setDoc([stay('beta-only')]);
  pending.resolve({ ok: true, json: async () => ({ booking: stay('alpha-save') }) });
  await work;
  assert.deepEqual(ids(f.getDoc().bookings), ['beta-only']);
  assert.deepEqual(ids(f.api.cuAllStays().values()), ['beta-only']);
  f.switchTenant('journal-alpha');
  assert.ok(f.api.cuAllStays().has('alpha-save'));
  f.assertNetwork();
});

test('secondary styling: daily controls have responsive layout and visible keyboard focus', () => {
  assert.match(styles, /\.hx-daily-controls\b/);
  assert.match(styles, /\.hx-daily[^{}]*:focus(?:-visible)?[^{}]*\{[^}]+(?:outline|box-shadow|border-color)\s*:/);
  assert.match(styles, /@media[^{}]*(?:max-width|width\s*<=)[\s\S]*?\.hx-daily(?:-controls|-row)\b/);
});

test('a late older in-house snapshot cannot resurrect a departure after a newer complete snapshot', async () => {
  const f = boot(), older = deferred(), newer = deferred();
  const row = stay('departed-between-reads', 'checked_in');
  f.setDoc([row]);
  f.reply(older.promise, newer.promise);
  const first = f.api.cuFetchInHouseStays();
  f.tick();
  const second = f.api.cuFetchInHouseStays();
  newer.resolve(response([]));
  await second;
  older.resolve(response([row]));
  await first;
  assert.deepEqual(rowIds(journal(f, Array.from(f.api.cuAllStays().values()), { view: 'inhouse' })), []);
  f.assertNetwork();
});

test('a check-in recorded after the in-house read starts survives that snapshot omission', async () => {
  const f = boot(), pending = deferred();
  f.reply(pending.promise);
  const work = f.api.cuFetchInHouseStays();
  f.setDoc([stay('just-arrived', 'checked_in', TODAY, undefined, { updatedAt: f.tick() })]);
  pending.resolve(response([]));
  await work;
  assert.deepEqual(rowIds(journal(f, Array.from(f.api.cuAllStays().values()), { view: 'inhouse' })), ['just-arrived']);
  f.assertNetwork();
});

function folioFixture({ paid = false } = {}) {
  const f = boot();
  const st = f.api.cuState();
  Object.assign(st.rooms[1], { status: 'occ', hk: 'clean', guest: 'Synthetic Folio Guest', updatedAt: 100 });
  st.folios[1] = {
    room: 1, guest: 'Synthetic Folio Guest', src: 'direct', pax: 1, nights: 1, updatedAt: 100,
    lines: [{ label: 'Nuit déjà réglée', amt: 600, src: 'room', paid: true }, { label: 'Taxe de séjour', amt: 25, src: 'taxe', paid }],
  };
  return f;
}

for (const result of [{ ok: false }, undefined, false, {}, { ok: 'true' }]) {
  test(`checkout preserves the complete room and folio when postSale returns ${JSON.stringify(result)}`, () => {
    const f = folioFixture(), sales = [];
    f.window.KiwiLive = { isOn: () => true, postSale: (sale) => { sales.push(sale); return result; } };
    const before = clone(f.window.KiwiHotelRooms.current()), storage = Array.from(f.data);
    f.handlers['hx-checkout-pay'](null, '1|card');
    assert.equal(sales.length, 1);
    assert.equal(sales[0].amount, 25, 'only the unpaid balance is submitted');
    assert.deepEqual(clone(f.window.KiwiHotelRooms.current()), before);
    assert.deepEqual(Array.from(f.data), storage, 'no rejected checkout state is persisted');
  });
}

test('zero-balance checkout persists a closure through hydration and both stale merge directions', () => {
  const f = folioFixture({ paid: true });
  const stale = clone(f.window.KiwiHotelRooms.current());
  let sales = 0;
  f.window.KiwiLive = { isOn: () => true, postSale() { sales++; return { ok: false }; } };
  f.handlers['hx-checkout-pay'](null, '1');
  assert.equal(sales, 0, 'zero balance does not create another sale');
  const closed = clone(f.window.KiwiHotelRooms.current());
  const room = closed.rooms.find((r) => r.n === 1), folio = closed.folios.find((r) => r.room === 1);
  assert.equal(room.status, 'sale');
  assert.equal(room.hk, 'dirty');
  assert.equal(room.guest, null);
  assert.ok(folio.closedAt > stale.folios[0].updatedAt);
  assert.equal(folio.settlementAmount, 0);
  assert.deepEqual(folio.lines, stale.folios[0].lines);
  const persisted = JSON.parse(f.data.get('kiwi:hotel-rooms:v2:scoped:journal-alpha'));
  assert.ok(persisted.folios.find((x) => x.room === 1).closedAt);
  for (const doc of [persisted, f.api.cuMerge(closed, stale), f.api.cuMerge(stale, closed)]) {
    const hydrated = f.api.cuHydrate(doc);
    assert.equal(hydrated.folios[1], undefined, 'closed folio never reappears in the open ledger');
    assert.equal(hydrated.rooms[1].status, 'sale');
    const roundTrip = f.api.cuDocument(hydrated);
    assert.equal(roundTrip.folios.find((x) => x.room === 1).closedAt, folio.closedAt);
    assert.deepEqual(clone(roundTrip.folios.find((x) => x.room === 1).lines), stale.folios[0].lines);
  }
  f.handlers['hx-checkout-pay'](null, '1');
  assert.equal(sales, 0);
  assert.deepEqual(clone(f.window.KiwiHotelRooms.current()), closed, 'repeated closure is a no-op');
});

test('accepted checkout queues only the outstanding balance and closes once', () => {
  const f = folioFixture(), sales = [];
  f.window.KiwiLive = { isOn: () => true, postSale: (sale) => { sales.push(sale); return { ok: true }; } };
  f.handlers['hx-checkout-pay'](null, '1|cash');
  f.handlers['hx-checkout-pay'](null, '1|cash');
  assert.equal(sales.length, 1);
  assert.equal(sales[0].amount, 25);
  assert.equal(sales[0].method, 'cash', 'the tender chosen at the desk is the one recorded');
  const folio = f.window.KiwiHotelRooms.current().folios.find((x) => x.room === 1);
  assert.equal(folio.settlementAmount, 25);
  assert.equal(folio.settlementState, 'queued');
  assert.ok(folio.closedAt);
});

test('checkout without a chosen tender records nothing (no silent card sale)', () => {
  const f = folioFixture(), sales = [];
  f.window.KiwiLive = { isOn: () => true, postSale: (sale) => { sales.push(sale); return { ok: true }; } };
  const before = clone(f.window.KiwiHotelRooms.current());
  f.handlers['hx-checkout-pay'](null, '1');
  assert.equal(sales.length, 0);
  assert.deepEqual(clone(f.window.KiwiHotelRooms.current()), before);
});

/* B15 · encaisser ne fait pas partir le client. Avant : « Espèces · 37 MAD » sur le folio
   d'un walk-in enregistrait la vente ET clôturait le séjour (chambre à blanc, folio fermé). */
function unpaidFolio() {
  const f = folioFixture();
  f.api.cuState().folios[1].lines.push({ label: 'Minibar', amt: 12.35, src: 'fee' });
  return f;
}
test('B15 · taking a folio payment records it and keeps the stay, room and folio open', () => {
  const f = unpaidFolio(), sales = [];
  f.window.KiwiLive = { isOn: () => true, postSale: (sale) => { sales.push(sale); return { ok: true }; } };
  const html = f.api.folioModalHtml(1);
  assert.match(html, /data-action="hx-checkout-pay" data-arg="1\|cash\|pay">[^<]*37,35/, 'the cash button takes the payment, to the centime');
  assert.match(html, /12,35/, 'the folio shows centimes');
  assert.doesNotMatch(html, /data-action="hx-checkout-pay" data-arg="1(\|(cash|card))?"/, 'no departure while a balance is due');
  f.handlers['hx-checkout-pay'](null, '1|cash|pay');
  f.handlers['hx-checkout-pay'](null, '1|cash|pay');
  assert.equal(sales.length, 1, 'a second click takes nothing more');
  assert.equal(sales[0].amount, 37.35); assert.equal(sales[0].method, 'cash');
  const doc = f.window.KiwiHotelRooms.current();
  const room = doc.rooms.find((r) => r.n === 1), folio = doc.folios.find((x) => x.room === 1);
  assert.equal(room.status, 'occ', 'the guest is still in the room');
  assert.equal(room.guest, 'Synthetic Folio Guest');
  assert.ok(folio && !folio.closedAt, 'the folio stays open');
  assert.ok(folio.lines.every((l) => l.paid), 'every line is now paid');
  assert.equal(f.requests.length, 0, 'no stay status change is sent');
  const after = f.api.folioModalHtml(1);
  assert.match(after, /data-action="hx-checkout-pay" data-arg="1">/, 'once settled, an explicit departure is offered');
  assert.doesNotMatch(after, /\|pay"/);
  f.handlers['hx-checkout-pay'](null, '1');
  assert.equal(sales.length, 1, 'the departure takes no second payment');
  const gone = f.window.KiwiHotelRooms.current();
  assert.equal(gone.rooms.find((r) => r.n === 1).status, 'sale', 'the departure sends the room to housekeeping');
  assert.equal(gone.folios.find((x) => x.room === 1).settlementState, 'previously-recorded');
});

test('B15 · a refused folio payment changes nothing', () => {
  const f = unpaidFolio();
  f.window.KiwiLive = { isOn: () => true, postSale: () => ({ ok: false }) };
  const before = clone(f.window.KiwiHotelRooms.current()), storage = Array.from(f.data);
  f.handlers['hx-checkout-pay'](null, '1|card|pay');
  f.handlers['hx-checkout-pay'](null, '1||pay');
  assert.deepEqual(clone(f.window.KiwiHotelRooms.current()), before);
  assert.deepEqual(Array.from(f.data), storage);
});

/* B6 · H-7F9D8D61 (800 MAD, nothing paid) left without a word: a reservation had no folio, so the
   server's unpaid-checkout guard (linked folios only) stayed silent and nothing could be paid on
   the dashboard. A reservation checked in from the dashboard now opens its folio, linked to the stay. */
test('B6 · checking a reservation in opens its unpaid folio, linked to the stay, once', async () => {
  const { stayBalance } = await import('../functions/api/hotel/_stay-balance.js');
  const f = boot();
  const room = f.api.cuState().rooms[1];
  const res = stay('resa-b6', 'confirmed', TODAY, '2026-09-10', { resourceId: room.id, hotel: { total: 800, nights: 2 } });
  f.reply({ ok: true, json: async () => ({ booking: { ...res, status: 'checked_in' } }) });
  await f.handlers['hx-stay-checkin'](null, 'resa-b6');
  const folio = f.api.cuState().folios[room.n];
  assert.ok(folio, 'a folio is opened');
  assert.equal(folio.stayId, 'resa-b6', 'linked to the stay');
  assert.equal(folio.lines.length, 1); assert.equal(folio.lines[0].amt, 800); assert.ok(!folio.lines[0].paid, 'the stay price is due');
  const balance = stayBalance({ ...res, status: 'checked_in' }, [folio]);
  assert.equal(balance.linked, true, 'the server now knows this stay');
  assert.equal(balance.owedCents, 80000, 'and that 800 MAD are owed: a departure asks for the manager code');
  f.reply({ ok: true, json: async () => ({ booking: { ...res, status: 'checked_in' } }) });
  await f.handlers['hx-stay-checkin'](null, 'resa-b6');
  assert.equal(f.api.cuState().folios[room.n], folio, 'a second check-in does not replace the folio');
  f.assertNetwork();
});

test('B6 · a stay billed to a commercial account opens no folio (it is invoiced)', async () => {
  const f = boot();
  const room = f.api.cuState().rooms[1];
  const res = stay('resa-agency', 'confirmed', TODAY, '2026-09-10', { resourceId: room.id, commercial: { accountId: 'acc-agency' }, hotel: { total: 1600, nights: 2 } });
  f.reply({ ok: true, json: async () => ({ booking: { ...res, status: 'checked_in' } }) });
  await f.handlers['hx-stay-checkin'](null, 'resa-agency');
  assert.equal(f.api.cuState().folios[room.n], undefined);
  f.assertNetwork();
});

test('rejected walk-in leaves room availability, folios and sold count unchanged', async () => {
  for (const result of [{ ok: false }, undefined]) {
    const f = boot();
    f.api.cuState().roomTypes['type:chambre'].rate = 600;
    f.window.KiwiLive = { isOn: () => true, postSale: () => result };
    const before = clone(f.window.KiwiHotelRooms.current()), storage = Array.from(f.data);
    await f.handlers['hx-walkin-room'](null, '1');
    assert.equal(f.requests.length, 0, 'no tender chosen yet: nothing is registered');
    const walk = stay('walkin-reg', 'checked_in', TODAY);
    f.reply({ ok: true, json: async () => ({ booking: walk }) },
      { ok: true, json: async () => ({ booking: { ...walk, status: 'confirmed' } }) },
      { ok: true, json: async () => ({ booking: { ...walk, status: 'cancelled' } }) });
    await f.handlers['hx-walkin-room'](null, '1|cash');
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(clone(f.window.KiwiHotelRooms.current()), before);
    assert.deepEqual(Array.from(f.data), storage);
    const actions = f.requests.map((x) => JSON.parse(x.options.body).action + ':' + (JSON.parse(x.options.body).status || ''));
    assert.deepEqual(actions, ['save:checked_in', 'status:confirmed', 'cancel:'], 'a refused payment undoes the registered stay by the traced path');
    f.assertNetwork();
  }
});

test('accepted walk-in enters the stay register, keeps its tender, and checks out as completed', async () => {
  const f = boot(), sales = [];
  f.api.cuState().roomTypes['type:chambre'].rate = 600;
  f.window.KiwiLive = { isOn: () => true, postSale: (sale) => { sales.push(sale); return { ok: true }; } };
  const walk = stay('walkin-ok', 'checked_in', TODAY);
  f.reply({ ok: true, json: async () => ({ booking: walk }) });
  await f.handlers['hx-walkin-room'](null, '1|card');
  const body = JSON.parse(f.requests[0].options.body);
  assert.equal(f.requests[0].url.pathname, '/api/hotel/stays');
  assert.equal(body.action, 'save'); assert.equal(body.channel, 'walkin'); assert.equal(body.status, 'checked_in');
  assert.equal(body.checkIn, TODAY); assert.equal(body.resourceId, f.api.cuState().rooms[1].id);
  assert.match(body.clientRef, /^walkin-1-\d+$/);
  assert.equal(sales.length, 1); assert.equal(sales[0].method, 'card'); assert.equal(sales[0].amount, 600);
  assert.equal(f.api.cuState().folios[1].stayId, 'walkin-ok');
  f.reply({ ok: true, json: async () => ({ booking: { ...walk, status: 'completed' } }) });
  f.handlers['hx-checkout-pay'](null, '1|cash');
  await new Promise((r) => setImmediate(r));
  const done = JSON.parse(f.requests[1].options.body);
  assert.equal(done.action, 'status'); assert.equal(done.status, 'completed'); assert.equal(done.id, 'walkin-ok');
  f.assertNetwork();
});

test('real hotel charge labels use the Casablanca clock even when the demo clock exists', () => {
  const f = boot();
  f.window.KiwiDemoClock = { getSimState: () => ({ simHourLabel: '03h', simMinute: 7 }) };
  const expected = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(TODAY + 'T13:24:00Z'));
  assert.equal(f.api.nowLabel(), expected);
});

test('guest identity, birth date and accompanying minors survive editor submission', async () => {
  const f = boot(), form = formFixture();
  const guest = { id: 'synthetic-guest-1', name: 'Synthetic Guest', sex: 'F', nationality: 'MA', birthDate: '1990-02-12', minorsUnder18: 2, residenceCountry: 'MA', idDocType: 'passeport', idDocNumber: 'TEST-ONLY-001' };
  const booking = stay('guest-fields', 'confirmed', TODAY, undefined, { guests: [guest] });
  f.setDoc([booking]);
  f.forms.push(form);
  f.handlers['hx-stay-edit'](null, booking.id);
  const html = f.modals[0].options.body;
  assert.match(html, /data-hx-guest-id="synthetic-guest-1"/);
  assert.match(html, /data-hx-guest-birth[^>]*value="12\/02\/1990"/);
  assert.match(html, /data-hx-guest-minors[^>]*value="2"/);
  const fields = { name: guest.name, sex: guest.sex, nationality: guest.nationality, birth: guest.birthDate, minors: '2', residence: guest.residenceCountry, 'id-type': guest.idDocType, 'id-num': guest.idDocNumber };
  form.querySelectorAll = () => [{
    getAttribute: (key) => key === 'data-hx-guest-id' ? guest.id : null,
    querySelector: (selector) => ({ value: fields[selector.replace('[data-hx-guest-', '').replace(']', '')] }),
  }];
  f.reply({ ok: true, json: async () => ({ booking }) });
  await f.api.cuSubmitStay(form, booking, f.modals[0]);
  assert.deepEqual(JSON.parse(f.requests[0].options.body).guests, [guest]);
  f.assertNetwork();
});

// Opt-in, synthetic visual fixture only. The browser receives production journal
// markup and inline styles, with no production script, credentials or network API.
if (process.argv.includes('--preview')) {
  const f = boot();
  const names = [
    'Élodie de Saint-Germain et Alexandre Montfort, famille de démonstration',
    'ليلى وعبد الرحمن، عائلة تجريبية للاختبار فقط',
    'SyntheticGuestWithAnUnbrokenVeryLongNameForNarrowScreenOverflowInspection',
    'Maya & Noé, invités fictifs',
  ];
  const rows = Array.from({ length: 20 }, (_, i) => stay('preview-' + (i + 1), i % 5 === 0 ? 'checked_in' : 'confirmed', TODAY, '2026-09-12', {
    resourceId: i % 7 === 0 ? '' : 'room:' + (i % 2 + 1),
    customer: { name: names[i % names.length] + ' · ' + (i + 1) },
    code: 'DEMO-2026-' + String(i + 1).padStart(4, '0'),
    note: i % 2 ? 'ملاحظة تجريبية طويلة: الوصول في المساء، غرفة هادئة وسرير إضافي للأطفال، لا توجد بيانات ضيوف حقيقية.' : 'Note fictive de réception : arrivée prévue en soirée, chambre calme souhaitée, deux bagages à conserver et confirmation du petit-déjeuner pour toute la famille.',
    hotel: { channel: ['direct', 'booking', 'airbnb', 'expedia'][i % 4], externalRef: 'SYNTHETIC-LONG-REFERENCE-' + (i + 1), roomTypeName: 'Chambre familiale avec terrasse et vue sur le jardin' },
  }));
  const markup = journal(f, rows);
  assert.equal(rowIds(markup).length, 20);
  const tokens = fs.readFileSync(new URL('../assets/tokens.css', import.meta.url), 'utf8');
  const output = '/tmp/kiwi-chellah-reception-preview.html';
  fs.writeFileSync(output, `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Réception · aperçu synthétique</title>
<style>${tokens}</style><style>${styles}</style>
<style>body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--sans,Arial,sans-serif)}main{max-width:1180px;margin:auto;padding:16px}body>p{margin:16px;font-size:13px}</style>
</head><body><p>Aperçu statique · 20 dossiers fictifs · aucune donnée client réelle. Les boutons ne déclenchent aucune opération.</p>
<main class="hx-page">${markup}</main></body></html>`, 'utf8');
  console.log('Synthetic reception preview: ' + output);
}

/* Ticket #0001 · le journal listait les mouvements du jour sans permettre de
 * les enregistrer : aucun bouton pour marquer une arrivée ou un départ. */
test('the reception journal offers the movements it lists', () => {
  const f = boot();
  const arriving = stay('bk-arrive', 'confirmed', TODAY, '2026-09-11');
  const leaving = stay('bk-leave', 'checked_in', '2026-09-05', TODAY, { resourceId: 'room:2' });

  const arrivals = journal(f, [arriving, leaving], { view: 'arrivals' });
  assert.match(arrivals, /data-action="hx-stay-checkin" data-arg="bk-arrive"/,
    'a confirmed arrival can be checked in straight from the journal');

  const departures = journal(f, [arriving, leaving], { view: 'departures' });
  assert.match(departures, /data-action="hx-stay-checkout" data-arg="bk-leave"/,
    'an in-house guest leaving today can be checked out from the journal');
  assert.doesNotMatch(departures, /data-action="hx-stay-checkin" data-arg="bk-leave"/,
    'a guest already in the house is never offered a second check-in');
  f.assertNetwork();
});

/* Ticket #0001 · la chambre 102, occupée par un client arrivé, s'affichait
 * « Libre · propre » — et proposait de la revendre en walk-in. */
/* B11 · Dupont moved 106 → 109 while in house: 106 went straight to « libre · propre ». */
test('B11 · a room a guest was moved out of goes to cleaning until it is cleaned', () => {
  const f = boot();
  const rooms = f.api.cuState().rooms, [ka, kb] = Object.keys(rooms);
  assert.ok(kb, 'the fixture hotel has two rooms');
  const left = rooms[ka], now = rooms[kb];
  left.status = 'libre'; left.updatedAt = 100; now.status = 'libre';
  f.setDoc([stay('bk-moved', 'checked_in', '2026-09-05', '2026-09-12', { resourceId: now.id, updatedAt: 600, hotel: { roomSegments: [
    { roomId: left.id, fromDate: '2026-09-05', toDate: TODAY, movedAt: 500 }, { roomId: now.id, fromDate: TODAY, toDate: '2026-09-12' }] } })]);
  assert.equal(f.api.cuRoomStatus(left).key, 'sale', 'the room left is dirty, not « prête à vendre »');
  assert.equal(f.api.cuRoomStatus(left).label, 'À nettoyer');
  assert.equal(f.api.cuRoomStatus(now).key, 'occ', 'the new room is occupied');
  left.updatedAt = 700;
  assert.equal(f.api.cuRoomStatus(left).key, 'libre', 'once cleaned after the move, it is free again');
});

test('room status follows the stays, not only the housekeeping document', () => {
  const f = boot();
  const rooms = f.api.cuState().rooms;
  const key = Object.keys(rooms)[0];
  assert.ok(key, 'the fixture hotel exposes at least one room');
  const room = rooms[key];
  room.status = 'libre';

  assert.equal(f.api.cuRoomStatus(room).key, 'libre',
    'a room with no stay stays free');

  f.setDoc([stay('bk-inhouse', 'checked_in', '2026-09-05', '2026-09-12', { resourceId: room.id, updatedAt: 200 })]);
  const occupied = f.api.cuRoomStatus(room);
  assert.equal(occupied.key, 'occ',
    'a checked-in guest makes the room read occupied even while housekeeping says libre');

  f.setDoc([stay('bk-leaving', 'checked_in', '2026-09-05', TODAY, { resourceId: room.id, updatedAt: 300 })]);
  assert.equal(f.api.cuRoomStatus(room).label, 'Départ aujourd’hui',
    'a stay ending today reads as a departure');

  f.setDoc([stay('bk-gone', 'completed', '2026-09-05', TODAY, { resourceId: room.id, updatedAt: 400 })]);
  assert.equal(f.api.cuRoomStatus(room).key, 'libre',
    'once checked out the room returns to what housekeeping says');

  room.status = 'hs';
  f.setDoc([stay('bk-inhouse2', 'checked_in', '2026-09-05', '2026-09-12', { resourceId: room.id, updatedAt: 500 })]);
  assert.equal(f.api.cuRoomStatus(room).key, 'hs',
    'an out-of-service room is never presented as sellable or occupied');
  f.assertNetwork();
});

/* B29 · 20 stays still checked in days after their departure (yassine, 29 Nov): the plan said
 * « Libre · propre · prête à vendre », Réception « Occupation ce soir 1/26 ». */
test('B29 · a checked-in guest past the departure date keeps the room occupied, flagged « Départ dépassé »', () => {
  const f = boot();
  const rooms = f.api.cuState().rooms, [ka, kb] = Object.keys(rooms), room = rooms[ka], other = rooms[kb];
  room.status = 'libre'; other.status = 'libre';
  f.setDoc([stay('bk-overdue', 'checked_in', '2026-09-01', '2026-09-05', { resourceId: room.id, updatedAt: 200 })]);
  assert.equal(f.api.cuRoomStatus(room).key, 'occ', 'not « prête à vendre »');
  assert.equal(f.api.cuRoomStatus(room).label, 'Départ dépassé');
  assert.equal(f.api.cuTonight().sold, 1, 'counted in « Occupation ce soir »');
  assert.equal(f.api.cuRoomStatus(other).key, 'libre', 'the room next door is still free');
  f.setDoc([stay('bk-overdue', 'checked_in', '2026-09-01', '2026-09-05', { resourceId: room.id, updatedAt: 200 }),
    stay('bk-now', 'checked_in', TODAY, '2026-09-10', { resourceId: room.id, updatedAt: 300 })]);
  assert.equal(f.api.cuRoomStatus(room).label, 'Occupée', 'a current in-house stay reads first');
  f.setDoc([stay('bk-overdue', 'completed', '2026-09-01', '2026-09-05', { resourceId: room.id, updatedAt: 900 })]);
  assert.notEqual(f.api.cuRoomStatus(room).label, 'Départ dépassé', 'checked out: the flag goes');
  assert.equal(f.api.cuTonight().sold, 0);
});

/* B30 · H-A4C620E1 moved 102 → 101 in house: the folio stayed « Ch. 102 », its Départ dirtied 102. */
test('B30 · a stay moved while in house takes its folio to the new room', () => {
  const f = boot();
  const st = f.api.cuState(), [ka, kb] = Object.keys(st.rooms), from = st.rooms[ka], to = st.rooms[kb];
  st.folios[from.n] = { room: from.n, guest: 'Guest moved', stayId: 'bk-move', nights: 2, pax: 1, lines: [{ label: 'Séjour', amt: 600, src: 'room' }] };
  f.setDoc([stay('bk-move', 'checked_in', TODAY, '2026-09-10', { resourceId: from.id, updatedAt: 100 })]);
  f.api.cuStaysChanged();
  assert.ok(st.folios[from.n], 'not moved yet: the folio stays');
  f.api.cuStayCache().set('bk-move', stay('bk-move', 'checked_in', TODAY, '2026-09-10', { resourceId: to.id, updatedAt: 200 }));
  f.api.cuStaysChanged();
  assert.equal(st.folios[from.n], undefined, 'the old room has no folio left');
  assert.equal(st.folios[to.n]?.room, to.n, 'the folio is the new room\'s: till charges and the Départ follow it');
  assert.equal(st.folios[to.n].stayId, 'bk-move');
  assert.equal(st.folios[to.n].lines[0].amt, 600, 'with its lines');
  // A room that already has its own folio is never overwritten.
  st.folios[from.n] = { room: from.n, guest: 'Walk-in', lines: [] };
  f.api.cuStayCache().set('bk-move', stay('bk-move', 'checked_in', TODAY, '2026-09-10', { resourceId: from.id, updatedAt: 300 }));
  f.api.cuStaysChanged();
  assert.equal(st.folios[from.n].guest, 'Walk-in');
  assert.equal(st.folios[to.n].stayId, 'bk-move');
});

/* 28 Dec 2026 · played: 101 → 102, then out. The server's copy brought the bill of 101 back: « Vente walk-in · 1 200 MAD », with its cash and card buttons. */
test('a moved bill never comes back in the old room, before or after the departure', () => {
  const f = boot(), api = f.api;
  const st = api.cuState(), [ka, kb] = Object.keys(st.rooms), from = st.rooms[ka], to = st.rooms[kb], merge = f.window.__kiwiHotelSections.bills().merge;
  st.folios[from.n] = { room: from.n, guest: 'Salma', stayId: 'bk-away', nights: 2, pax: 2, updatedAt: 50, lines: [{ t: '20:10', label: 'Dîner', amt: 1200, src: 'resto' }] };
  const server = clone(api.cuDocument(st));           // what the server still holds
  f.tick(1000);
  f.setDoc([stay('bk-away', 'checked_in', TODAY, '2026-09-10', { resourceId: to.id, updatedAt: 200 })]);
  api.cuStaysChanged();
  const after = api.cuHydrate(clone(merge(api.cuMerge, clone(api.cuDocument(st)), server)));
  assert.equal(after.folios[from.n], undefined, 'the server copy does not bring the bill back');
  assert.equal(after.folios[to.n].lines[0].amt, 1200, 'the bill is in the new room');

  // A shop that already carries the ghost: the guest left and paid in the new room, the old copy is still open.
  st.folios[from.n] = clone(server.folios.find((x) => +x.room === +from.n));
  f.tick(1000);
  f.window.__kiwiHotelSections.bills().close(st, to.n, st.folios[to.n], { settlementAmount: 1200, settlementMethod: 'cash', settlementState: 'queued' }, () => f.tick(1));
  f.setDoc([stay('bk-away', 'completed', TODAY, '2026-09-10', { resourceId: to.id, updatedAt: 300, checkout: { at: 300, owedCents: 120000, forced: true } })]);
  api.cuStaysChanged();
  assert.equal(st.folios[from.n], undefined, 'nothing left to collect in the old room');
  assert.doesNotMatch(api.cuFoliosBody(), /Salma/, 'and nothing on the bills page');
  const paid = st.closedFolios.filter((x) => x.stayId === 'bk-away' && x.lines.length);
  assert.equal(paid.length, 1); assert.equal(paid[0].settlementAmount, 1200, 'the paid bill itself is kept');

  // The room is sold again: the paid bill of the first guest stays on record for the invoice.
  f.tick(1000);
  f.window.__kiwiHotelSections.bills().close(st, to.n, { room: to.n, guest: 'Next', stayId: 'bk-next', lines: [], updatedAt: 1 }, { settlementAmount: 0 }, () => f.tick(1));
  const kept = merge(api.cuMerge, clone(api.cuDocument(st)), clone(api.cuDocument(st))).folios.filter((x) => x.stayId === 'bk-away' && x.lines.length);
  assert.equal(kept.length, 1, 'kept through a save, though another guest used the room since');
});

test('a charge or a payment posted on the old room follows the guest, and an owed bill is never dropped', () => {
  const f = boot(), st = f.api.cuState(), [ka, kb] = Object.keys(st.rooms), from = st.rooms[ka], to = st.rooms[kb];
  const dinner = { t: '20:10', label: 'Dîner', amt: 300, src: 'resto' };
  st.folios[to.n] = { room: to.n, guest: 'Omar', stayId: 'bk-two', updatedAt: 100, lines: [clone(dinner)] };
  st.folios[from.n] = { room: from.n, guest: 'Omar', stayId: 'bk-two', updatedAt: 150, lines: [{ ...dinner, paid: true, paidBy: 'card', paidAt: 140 }, { t: '09:00', label: 'Spa', amt: 80, src: 'spa' }] };
  f.setDoc([stay('bk-two', 'checked_in', TODAY, '2026-09-10', { resourceId: to.id, updatedAt: 200 })]);
  f.api.cuStaysChanged();
  assert.equal(st.folios[from.n], undefined);
  assert.deepEqual(clone(st.folios[to.n].lines.map((l) => [l.label, l.amt, l.paid === true])), [['Dîner', 300, true], ['Spa', 80, false]]);
  // Forced out with money owed: the bill stays, someone still has to collect it.
  f.setDoc([stay('bk-two', 'completed', TODAY, '2026-09-10', { resourceId: to.id, updatedAt: 300, checkout: { at: 300, owedCents: 8000, forced: true } })]);
  f.api.cuStaysChanged();
  assert.ok(st.folios[to.n], 'an owed bill is still there');
  // Settled at the hotel till: nothing to collect here any more.
  f.setDoc([stay('bk-two', 'completed', TODAY, '2026-09-10', { resourceId: to.id, updatedAt: 400, checkout: { at: 400, owedCents: 0, forced: false } })]);
  f.api.cuStaysChanged();
  assert.equal(st.folios[to.n], undefined, 'paid elsewhere: the bill closes by itself');
});

/* B31 · « Terminée » in the dossier with 600 MAD unpaid: a 409, then « Enregistrement indisponible ». */
test('B31 · closing a stay from its dossier with money owed asks the manager code, then sends it', async () => {
  for (const code of ['1234', null]) {
    const f = boot(), form = formFixture();
    f.forms.push(form);
    f.handlers['hx-stay-new']();
    form.elements.status.value = 'completed';
    f.window.__proofCode = code;
    f.reply({ ok: false, status: 409, json: async () => ({ error: 'stay-unpaid', owedCents: 60000, linked: true }) });
    if (code) f.reply({ ok: true, json: async () => ({ booking: stay('closed', 'completed') }) });
    await f.api.cuSubmitStay(form, null, f.modals[0]);
    const sent = f.requests.filter((r) => r.options.body).map((r) => JSON.parse(r.options.body));
    assert.match(String(f.window.__proofAsked), /600/, 'the unpaid sheet shows what is owed');
    if (code) {
      assert.equal(sent.length, 2);
      assert.equal(sent[1].force, true); assert.equal(sent[1].pin, '1234');
      assert.equal(sent[1].clientRef, sent[0].clientRef, 'the same dossier is sent again');
      assert.equal(f.modals[0].closed, 1, 'saved');
    } else {
      assert.equal(sent.length, 1, 'dismissed: nothing more is sent');
      assert.match(form.error.textContent, /il reste un solde à régler/, 'and the reason is said, not « indisponible »');
    }
    f.assertNetwork();
  }
});

test('B31 · Réception offers Check-out on every in-house row, early departures included', () => {
  const f = boot();
  const html = journal(f, [stay('early', 'checked_in', '2026-09-07', '2026-09-12')], { view: 'inhouse' });
  assert.match(html, /data-action="hx-stay-checkout" data-arg="early"/);
});

test('B29 nits · a reservation\'s folio sits with its stay, the bell opens Réception\'s view, a charge toast keeps its centimes', async () => {
  const f = boot();
  const st = f.api.cuState(), room = st.rooms[Object.keys(st.rooms)[0]];
  f.setDoc([stay('bk-in', 'checked_in', TODAY, '2026-09-10', { resourceId: room.id, updatedAt: 100, hotel: { total: 600 } })]);
  st.folios[room.n] = { room: room.n, guest: 'Guest bk-in', stayId: 'bk-in', nights: 2, pax: 2, lines: [] };
  const html = f.api.cuFoliosBody();
  assert.doesNotMatch(html, /Ventes walk-in/, 'not listed as a walk-in sale');
  assert.match(html, new RegExp('data-action="hx-folio" data-arg="' + room.n + '">Ouvrir la note'), 'its note opens from the stay row');
  const toasts = []; f.window.Kiwi.toast = (m, o) => toasts.push(o && o.desc);
  f.api.postCharge(room.n, 'Frais', 12.35, 'fee');
  assert.match(toasts[0], /12,35 MAD postés/, '12,35 stays 12,35');
  f.reply(response([]), response([]));
  f.handlers['nav-reception'](null, 'attention');
  assert.equal(f.api.cuReceptionSelection().view, 'attention', 'the « Départs en retard » reminder opens the late view');
  await new Promise((r) => setImmediate(r));
});

/* B36 · after a departure from Réception the rooms document still said libre/clean while Ménage listed the room. */
test('B36 · a departure leaves its room to clean in the rooms document, unless someone is in it', () => {
  const f = boot();
  const st = f.api.cuState(), room = st.rooms[Object.keys(st.rooms)[0]];
  Object.assign(room, { status: 'occ', hk: 'clean', updatedAt: 100 });
  f.setDoc([stay('bk-out', 'completed', '2026-09-06', TODAY, { resourceId: room.id, updatedAt: 500, checkout: { at: 500 } })]);
  f.api.cuStaysChanged();
  assert.equal(room.status, 'sale'); assert.equal(room.hk, 'dirty', 'the plan, Ménage and the rooms document agree');
  room.hk = 'clean'; room.status = 'libre';
  f.api.cuStaysChanged();
  assert.equal(room.hk, 'clean', 'cleaned since: the departure does not dirty it again');
  const other = st.rooms[Object.keys(st.rooms)[1]];
  Object.assign(other, { status: 'occ', hk: 'clean', updatedAt: 100 });
  f.setDoc([stay('bk-old', 'completed', '2026-09-06', TODAY, { resourceId: other.id, updatedAt: 500, checkout: { at: 500 } }), stay('bk-new', 'checked_in', TODAY, '2026-09-10', { resourceId: other.id, updatedAt: 600 })]);
  f.api.cuStaysChanged();
  assert.equal(other.status, 'occ', 'a guest already in the room keeps it occupied');
});

/* B32 · H-8EE66854 (no folio) had nowhere to take its 1 000 MAD. */
test('B32 · « Encaisser sur la note » opens a note for an in-house stay that had none', () => {
  const f = boot();
  const st = f.api.cuState(), room = st.rooms[Object.keys(st.rooms)[0]];
  f.setDoc([stay('bk-nofolio', 'checked_in', '2026-09-07', '2026-09-10', { resourceId: room.id, updatedAt: 100, hotel: { total: 1000, nights: 3, channel: 'direct' } })]);
  f.api.cuStaysChanged();
  const html = journal(f, [stay('bk-nofolio', 'checked_in', '2026-09-07', '2026-09-10', { resourceId: room.id })], { view: 'inhouse' });
  assert.ok(html.length > 0);
  f.forms.push({ elements: {} });
  f.handlers['hx-folio'](null, String(room.n));
  const note = st.folios[room.n];
  assert.equal(note?.stayId, 'bk-nofolio', 'the note belongs to the stay');
  assert.equal(note.lines[0].amt, 1000, 'its price is on it, ready to be cashed');
  assert.equal(note.lines[0].src, 'room');
});

/* B33 · H-7573BBEA left 19 nights late, billed the 2 booked nights. */
test('B33 · a late departure is asked first, then billed to the agency account without a code', async () => {
  const f = boot(), sent = [];
  const late = { error: 'stay-overstay', nights: 3, nightlyCents: 40000, extraCents: 120000, bookedCheckOut: '2026-09-05', departureDate: TODAY };
  const replies = [{ status: 409, body: late }, { status: 409, body: { error: 'stay-unpaid', owedCents: 200000, accountId: 'acc', accountName: 'Atlas Voyages' } }, { status: 200, body: { booking: {} } }];
  f.window.__overstayChoice = 'bill'; f.window.__proofCode = { settle: 'account' };
  const out = await f.window.__proofModule.departure({ kit: f.window.Kiwi, tx: (s) => s, money: (c) => String(c / 100),
    send: async (extra) => { sent.push(extra); const r = replies.shift(); return { status: r.status, json: async () => r.body }; } });
  assert.equal(out.res.status, 200);
  assert.deepEqual(clone(sent), [{}, { overstay: 'bill' }, { overstay: 'bill', settle: 'account' }]);
  assert.equal(f.window.__overstayAsked.nights, 3);
  assert.equal(f.window.__proofOpts.account, 'Atlas Voyages', 'the sheet offers the agency account');
  assert.equal(f.window.__proofOpts.folio, false, 'no note to open from the dossier');
});

/* B35 · an overdue in-house stay was missing from tonight's column. */
test('B35 · an overdue stay still in house is drawn on tonight\'s column and counted as sold', () => {
  const f = boot();
  const st = f.api.cuState(); st.rooms = { 101: { id: 'room:101', n: 101, typeId: 'type:chambre', status: 'occ' } };
  f.setDoc([stay('bk-overdue', 'checked_in', '2026-09-01', '2026-09-05', { resourceId: 'room:101' })]);
  const html = f.api.cuSejoursBody();
  assert.match(html, /data-action="hx-stay-edit" data-arg="bk-overdue"/, 'the bar reaches tonight');
});

/* B37 · a rooming list pasted from Excel: « TESTKIWI Lefèvre, Amélie » became name / nationality / document. */
test('B37 · an Excel (tab) line splits on tabs only; a CSV line still splits on commas', () => {
  const f = boot();
  assert.deepEqual(clone(f.api.cuParseDelimitedLine('TESTKIWI Lefèvre, Amélie\tFR\t18FV12345')), ['TESTKIWI Lefèvre, Amélie', 'FR', '18FV12345']);
  assert.deepEqual(clone(f.api.cuParseDelimitedLine('"Rossi, Marco",IT,YA1234567')), ['Rossi, Marco', 'IT', 'YA1234567']);
  assert.deepEqual(clone(f.api.cuParseDelimitedLine('Smith;GB;123')), ['Smith', 'GB', '123']);
});

/* N31b · B19 · group rooms read « · Direct » in the journal. */
test('N31b · the journal names the group and the agency of a group room', () => {
  const f = boot();
  const html = journal(f, [stay('grp-room', 'confirmed', TODAY, '2026-09-10', { hotel: { groupName: 'Circuit Nord', channel: 'direct' }, commercial: { billTo: { name: 'Sahara Tours' } } })]);
  assert.match(html, /Circuit Nord · Sahara Tours/);
  assert.doesNotMatch(html, /· Direct/);
});

/* B41 · « Non présenté » was one click at 17:00, free, with no reason. */
test('B41 · a no-show asks its reason and fee before anything is sent', async () => {
  const f = boot(), sent = [];
  const out = await f.window.__proofModule.noShow({ kit: f.window.Kiwi, tx: (s) => s, money: (c) => String(c / 100), stay: {}, send: async (x) => { sent.push(x); return { status: 200, json: async () => ({}) }; } });
  assert.equal(out.cancelled, true, 'dismissed: nothing sent');
  assert.equal(sent.length, 0);
  f.window.__noShowChoice = { reason: 'aucune nouvelle', noShowFee: 'first-night' };
  const done = await f.window.__proofModule.noShow({ kit: f.window.Kiwi, tx: (s) => s, money: (c) => String(c / 100), stay: { id: 'x' }, send: async (x) => { sent.push(x); return { status: 200, json: async () => ({ booking: {} }) }; } });
  assert.equal(done.res.status, 200);
  assert.deepEqual(clone(sent), [{ reason: 'aucune nouvelle', noShowFee: 'first-night' }], 'the reason and the fee travel with the no-show');
});
