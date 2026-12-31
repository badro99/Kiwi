/* Invoices past their date (assets/sky/late.js + functions/api/invoices/_summary.js): the home page says what the register
 * says, names the one that has waited longest, and says nothing it was not told. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { registerSummary } from '../functions/api/invoices/_summary.js';

const src = readFileSync(new URL('../assets/sky/late.js', import.meta.url), 'utf8'), plain = (x) => JSON.parse(JSON.stringify(x)), wait = () => new Promise((r) => setTimeout(r, 5));
function open({ shut = false, answer, slug = 'a', page = true } = {}) {
  const on = {}, asked = [], due = [], hear = (n, f) => (on[n] = on[n] || []).push(f), send = (e) => { if (e.type === 'kiwi:due') due.push(1); (on[e.type] || []).forEach((f) => f(e)); }, state = { venue: 'a', slug, answer };
  const window = { KiwiVenue: { getVenue: () => state.venue, isCustom: () => true }, KiwiEnv: { isReal: () => true }, KiwiStore: { slugFor: () => state.slug }, KiwiSkyPages: page ? { invoicing: { get shut() { return shut; } } } : {} };
  vm.runInNewContext(src, { window, document: { documentElement: { hasAttribute: () => true, classList: { contains: () => false } }, hidden: false, baseURI: 'http://x/' }, addEventListener: hear, dispatchEvent: send, Event, CustomEvent, Intl, Date, Map, JSON, encodeURIComponent, URL, fetch: async (u) => { asked.push(u); const a = state.answer; if (a === 'down') throw new Error('offline'); return a === 'no' ? { ok: false } : { ok: true, json: async () => ({ ok: true, summary: a }) }; } });
  const read = (again) => { let x; send(new CustomEvent('kiwi:late', { detail: { again, take: (v) => { x = v; } } })); return x === null || x === undefined ? null : plain(x); };
  return { read, asked, due, state, late: window.KiwiSkyLate.late };
}
const S = (o) => ({ outstanding: 900, late: 700, waiting: 3, lateCount: 2, oldest: { name: ' Atelier Essai ', due: '2026-12-01' }, ...o });

test('the register is asked once, and what it answers is said', async () => {
  const x = open({ answer: S() }); assert.equal(x.read(), null); await wait(); assert.equal(x.due.length, 1); assert.deepEqual(x.read(), { n: 2, cents: 700, name: 'Atelier Essai', due: '2026-12-01' });
  x.read(); x.read(); await wait(); assert.equal(x.asked.length, 1); assert.match(x.asked[0], /summary=1&merchant=a$/);
  x.read(true); await wait(); assert.equal(x.asked.length, 2); assert.equal(x.due.length, 1, 'the same answer does not draw the page again');
  x.state.answer = S({ late: 0, lateCount: 0, oldest: undefined }); x.read(true); await wait(); assert.equal(x.read(), null, 'paid since: the line leaves'); assert.equal(x.due.length, 2);
});
test('nothing late, no answer, or no right to see it: not a word', async () => {
  for (const answer of [S({ late: 0, lateCount: 0, oldest: undefined }), 'no', 'down']) { const x = open({ answer }); x.read(); await wait(); assert.equal(x.read(), null); }
  for (const o of [{ shut: true }, { page: false }]) { const x = open({ ...o, answer: S() }); x.read(); await wait(); assert.equal(x.read(), null); assert.equal(x.asked.length, 0, 'the server is not even asked'); }
});
test('another shop never inherits the late invoices of the one before', async () => {
  const x = open({ answer: S() }); x.read(); await wait(); assert.ok(x.read()); x.state.venue = x.state.slug = 'b'; x.state.answer = 'down'; assert.equal(x.read(), null); await wait(); assert.equal(x.read(), null); assert.match(x.asked[1], /merchant=b$/);
  const y = open({ answer: S() }); y.read(); y.state.venue = 'b'; await wait(); y.state.answer = 'down'; assert.equal(y.read(), null, 'an answer that arrives after the change is dropped');
});
test('the sample register is counted as the page counts it', () => {
  const d = (o) => ({ id: 'x', displayStatus: 'overdue', balanceCents: 100, dueDate: '2026-12-10', customer: { name: 'A' }, ...o }), L = open().late;
  assert.deepEqual(plain(L([d({ displayStatus: 'issued', balanceCents: 5000 }), d(), d({ id: 'y', dueDate: '2026-11-02', balanceCents: 40, customer: { name: 'B' } }), d({ displayStatus: 'paid', balanceCents: 0 })])), { n: 2, cents: 140, name: 'B', due: '2026-11-02' }); assert.equal(L([]), null);
});
test('the server names the invoice that has waited longest, and only when one is late', async () => {
  const row = (id, o) => ({ id, type: 'invoice', status: 'issued', number: id, due_date: '2026-12-20', valid_until: null, ttc_cents: 1000, paid: 0, credited: 0, ...o }), asked = [];
  const db = (rows, who) => ({ prepare: (q) => ({ bind: (...a) => ({ all: async () => ({ results: rows }), first: async () => { asked.push([q, a]); return /SELECT customer/.test(q) ? who : { amount: 0, n: 0 }; } }) }) });
  const s = await registerSummary({ merchant: 'm', db: db([row('F1'), row('F2', { due_date: '2026-11-30', paid: 400 }), row('F3', { due_date: '2026-10-01', paid: 1000 }), row('F4', { due_date: '2027-01-15' })], { customer: JSON.stringify({ name: 'Riad Essai' }) }) }, '2026-12-31');
  assert.deepEqual([s.late, s.lateCount, s.outstanding, s.waiting], [1600, 2, 2600, 3]); assert.deepEqual(s.oldest, { due: '2026-11-30', name: 'Riad Essai' }); assert.deepEqual(asked.find(([q]) => /SELECT customer/.test(q))[1], ['m', 'F2'], 'read inside this shop only');
  asked.length = 0; const none = await registerSummary({ merchant: 'm', db: db([row('F4', { due_date: '2027-01-15' })]) }, '2026-12-31'); assert.equal(none.oldest, undefined); assert.ok(!asked.some(([q]) => /SELECT customer/.test(q))); assert.equal((await registerSummary({ merchant: 'm', db: db([row('F1')], { customer: 'not json' }) }, '2026-12-31')).oldest.name, '');
});
