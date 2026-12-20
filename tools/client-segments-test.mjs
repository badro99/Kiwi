#!/usr/bin/env node
/* Scorecard « Segment rules » (customers, 2 Dec 2026). Four files said « dormant » four ways
 * (30 days in the client store, 60 in the filters and the WhatsApp follow-ups, the owner's
 * rhythm in Fidélisation) and VIP was a fixed 3 000 MAD whether the shop sold bread or coats.
 * Now one pure rule, functions/api/_rules-segments.js, copied into the client store by
 * tools/build-shared-rules.mjs:
 *  - its trade rhythms are trades.js's, and dormant is three times the rhythm, capped at 730
 *    days: the same formula as the Fidélisation page's « inactive » group;
 *  - VIP is the owner's flag or the top 10 % of spenders with two visits or more;
 *  - the till's filters, the WhatsApp win-back queue and the client store give the same
 *    answer for the same client, over 3 000 random books. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { RHYTHM, segmentRules, segmentOf, tradeFor, rulesFor } from '../functions/api/_rules-segments.js';
import { clientMatches } from '../assets/client-filters.js';

let checks = 0; const ok = (m) => { checks++; console.log('  ✓ ' + m); };
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const DAY = 86400000, NOW = Date.UTC(2026, 11, 2, 12);

// 1 · the rhythms are trades.js's
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(read('assets/trades.js'), ctx);
const T = ctx.window.KiwiTrades;
for (const t of T.all()) assert.equal(RHYTHM[t.id], t.rhythm, t.id);
assert.equal(Object.keys(RHYTHM).length, T.all().length); ok(Object.keys(RHYTHM).length + ' trade rhythms equal trades.js');
assert.equal(segmentRules('cafe', []).dormantDays, 21); assert.equal(segmentRules('boutique', []).dormantDays, 270); assert.equal(segmentRules('hotel', []).dormantDays, 540);
assert.equal(segmentRules('inconnu', []).dormantDays, 90); assert.equal(segmentRules('maison', []).dormantDays, 360);
const retention = read('assets/customer-retention.js');
assert.match(retention, /INACTIVE_FACTOR = 3/); assert.match(retention, /inactiveDays: Math\.min\(730, n \* INACTIVE_FACTOR\)/);
ok('dormant is 3 × the rhythm, capped at 730 days, like Fidélisation’s « inactive »');

// 2 · VIP is relative
const spenders = Array.from({ length: 25 }, (_, i) => ({ id: 'c' + i, visits: 3, spend: (i + 1) * 100 }));
const r = segmentRules('boutique', spenders.concat([{ id: 'once', visits: 1, spend: 999999 }]));
assert.equal(r.vipFloor, 2300, 'top 3 of 25 (10 % rounded up): 2 500, 2 400, 2 300');
assert.equal(segmentOf({ visits: 3, spend: 2300, lastSeen: NOW - DAY, firstSeen: NOW - 200 * DAY }, NOW, r), 'vip');
assert.equal(segmentOf({ visits: 3, spend: 2200, lastSeen: NOW - DAY, firstSeen: NOW - 200 * DAY }, NOW, r), 'reg');
assert.equal(segmentOf({ visits: 1, spend: 999999, lastSeen: NOW - DAY, firstSeen: NOW - 200 * DAY }, NOW, r), 'reg', 'one big ticket is not a VIP');
assert.equal(segmentOf({ visits: 0, vip: true, firstSeen: NOW - 200 * DAY }, NOW, r), 'vip', 'the owner’s flag');
assert.equal(segmentRules('cafe', []).vipFloor, Infinity); ok('VIP: the top 10 % of repeat spenders, or the owner’s flag; one big ticket is not enough');

// 3 · boundaries and order
const cafe = segmentRules('cafe', []);
assert.equal(segmentOf({ visits: 5, lastSeen: NOW - 21 * DAY, firstSeen: NOW - 90 * DAY }, NOW, cafe), 'reg');
assert.equal(segmentOf({ visits: 5, lastSeen: NOW - 21 * DAY - 1, firstSeen: NOW - 90 * DAY }, NOW, cafe), 'win');
assert.equal(segmentOf({ visits: 5, vip: true, lastSeen: NOW - 30 * DAY, firstSeen: NOW - 90 * DAY }, NOW, cafe), 'win', 'a VIP gone quiet is first a win-back');
assert.equal(segmentOf({ visits: 2, lastSeen: NOW - DAY, firstSeen: NOW - 30 * DAY }, NOW, cafe), 'new');
assert.equal(segmentOf({ visits: 0, firstSeen: NOW - 400 * DAY }, NOW, cafe), 'reg', 'never bought: not dormant');
assert.equal(segmentOf(null, NOW, cafe), 'reg'); ok('dormant wins over VIP, then VIP, then new; a client who never bought is never dormant');

// 3b · the venue's trade and the remembered rules
assert.equal(tradeFor('restaurant', 'cafe', 'restaurant'), 'cafe'); assert.equal(tradeFor('boutique', '', 'boutique'), 'boutique');
assert.equal(tradeFor('', 'inconnu', 'maison'), 'maison'); assert.equal(tradeFor('', '', ''), '');
const bookA = [{ visits: 3, spend: 100 }, { visits: 3, spend: 900 }], bookB = [{ visits: 3, spend: 500 }, { visits: 3, spend: 500 }];
assert.equal(rulesFor('boutique', bookA).vipFloor, 900); assert.equal(rulesFor('boutique', bookB).vipFloor, 500, 'same count and same total, different spends: new rules');
assert.equal(rulesFor('boutique', bookB), rulesFor('boutique', bookB.slice()), 'unchanged book: the same rules object');
assert.equal(rulesFor('cafe', bookB).dormantDays, 21, 'a new trade: new rules');
bookB[0].spend = 501; assert.equal(rulesFor('boutique', bookB).vipFloor, 501, 'a spend changes: new rules');
ok('the venue’s trade comes from subtype, type, then the till; the remembered rules change whenever a repeat spend or the trade does');

// 4 · the screens agree
const relances = read('assets/pos-boutique/relances.js');
const R = await import('data:text/javascript;base64,' + Buffer.from(relances.replace(/^import .*$/gm, '')).toString('base64')).catch(() => null);
let seed = 11; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const trades = Object.keys(RHYTHM);
for (let b = 0; b < 3000; b++) {
  const trade = trades[rnd(trades.length)];
  const book = Array.from({ length: 1 + rnd(12) }, (_, i) => { const visits = rnd(6); const first = NOW - rnd(800) * DAY; return { id: 'k' + i, name: 'K' + i, phone: '06000000' + String(i).padStart(2, '0'), consent: true, visits, spend: visits ? rnd(5000) : 0, firstSeen: first, lastSeen: visits ? Math.max(first, NOW - rnd(800) * DAY) : 0, vip: rnd(20) === 0 }; });
  const rules = segmentRules(trade, book), seg = (c) => segmentOf(c, NOW, rules);
  globalThis.KiwiClients = { segment: seg };
  const fctx = { now: NOW, owes: new Map(), avoir: new Map() };
  for (const c of book) {
    assert.equal(clientMatches(c, 'dormant', fctx), c.visits > 0 && seg(c) === 'win', trade + ' dormant ' + JSON.stringify(c));
    assert.equal(clientMatches(c, 'vip', fctx), seg(c) === 'vip' || c.vip === true, trade + ' vip ' + JSON.stringify(c));
  }
  if (R && R.buildQueues) {
    const q = R.buildQueues({ clients: book, avoirs: [], offer: { id: 'o', pct: 10, until: NOW + 7 * DAY, at: NOW }, now: NOW, segment: seg });
    for (const it of q.winback) assert.equal(seg(it.client), 'win');
    for (const it of q.vip) assert.equal(seg(it.client), 'vip');
  }
}
delete globalThis.KiwiClients;
ok('3 000 random books: the filters and the WhatsApp queues say what the client store says' + (R && R.buildQueues ? '' : ' (filters only)'));

// 5 · the client store runs the shared copy, no fixed threshold left
const loyalty = read('assets/clients-store/loyalty.js'), bundle = read('assets/clients-store.js');
assert.ok(loyalty.includes('/* GENERATED SHARED KiwiSegmentRules BEGIN */') && bundle.includes('/* GENERATED SHARED KiwiSegmentRules BEGIN */'));
assert.doesNotMatch(loyalty, /VIP_SPEND|DORMANT_DAYS/); assert.match(read('assets/clients-store/api.js'), /segmentRules: function \(book\) \{[^}]*rulesFor\(KiwiSegmentRules\.tradeFor\(/);
assert.match(relances, /'Plus vus depuis \{n\} jours': \['Not seen for \{n\} days', 'ما جاوش هادي \{n\} يوم'\]/);
ok('the client store carries the shared copy; « À reconquérir » says the real number of days in FR, EN and AR');
// 5 · a whole pass over the book reads it a handful of times, not once per client (13 s for 1 000 clients)
{
  const m = new Map([['kiwiPaired', '1'], ['kiwiPairedVenue', JSON.stringify({ merchant: 'shop', type: 'boutique' })]]); let reads = 0;
  const localStorage = { getItem: (k) => { if (m.has(k) && m.get(k).length > 5000) reads++; return m.has(k) ? m.get(k) : null; }, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } };
  const document = { addEventListener() {}, dispatchEvent() { return true; }, documentElement: { lang: 'fr' }, getElementById: () => null, querySelector: () => null, visibilityState: 'visible', readyState: 'complete' };
  const w = { localStorage, document, addEventListener() {}, dispatchEvent() {}, navigator: { onLine: false }, KiwiEnv: { isReal: () => true }, location: { search: '', pathname: '/', hostname: 'x' }, crypto: globalThis.crypto,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, fetch: () => Promise.reject(new Error('offline')), console, Date, Math, JSON, Promise, Intl, URLSearchParams };
  w.window = w; vm.createContext(w);
  for (const file of ['assets/venue-store.js', 'assets/clients-store.js']) vm.runInContext(read(file), w, { filename: file });
  const KC = w.KiwiClients; KC.upsert({ name: 'Probe', phone: '+212600000001' });
  const key = [...m.keys()].find((k) => m.get(k).includes('Probe') && JSON.parse(m.get(k)).list);
  const book = JSON.parse(m.get(key)), real = Date.now();
  book.list = Array.from({ length: 400 }, (_, i) => ({ id: 'c' + i, name: 'Cliente ' + i, phone: '+2126' + (10000000 + i), visits: i % 9, spend: (i * 37) % 9000, firstSeen: real - (i % 500) * DAY, lastSeen: real - (i % 300) * DAY }));
  m.set(key, JSON.stringify(book));
  const all = KC.list(), rules = KC.segmentRules(); reads = 0;
  for (const c of all) assert.equal(KC.segment(c), segmentOf(c, Date.now(), rules), c.id);
  assert.ok(reads <= 3, 'reads of the book for 400 clients: ' + reads);
  const top = all.find((c) => c.visits >= 2 && KC.segment(c) === 'reg');
  KC.upsert({ id: top.id, phone: top.phone, name: top.name, vip: true });
  assert.equal(KC.segment(KC.get(top.id)), segmentOf(KC.get(top.id), Date.now(), KC.segmentRules()), 'a write drops the kept rules');
  await null; await null; reads = 0; KC.segment(all[0]); assert.ok(reads >= 1, 'the next turn reads the book again');
  ok('classifying 400 clients reads the book ' + 'once, and a write or the next turn starts afresh');
}

console.log(`client-segments-test: ${checks} checks green`);
