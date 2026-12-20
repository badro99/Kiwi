#!/usr/bin/env node
/* « Demander une démo » · a lost answer, a full device, a reload (r22, landing#B0 + landing#B1).
 *
 * The REAL sheet (assets/landing-demo-funnel.js in a vm, opened in a minimal DOM)
 * posts to the REAL route (functions/api/demo-request.js) on SQLite built from
 * schema.sql. The team's mail and lead webhooks are counted.
 *
 *  B1 · every network failure or deadline read « your request did not go
 *       through », and each retry created a new request: a request stored
 *       whose answer was lost came back as a second row and a second mail to
 *       the team. Now the sheet says it does not know, the request carries one
 *       identity kept with the draft, and the server answers a repeat with the
 *       same reference without writing or mailing again. Controls: a new
 *       request is a new row; the same identity with another phone number is a
 *       new request and does not learn the first one's reference; the server's
 *       own refusal (503) stays « did not go through ».
 *  B0 · keepPending swallowed a refused storage: the sheet still said « kept
 *       on this device » and closing the page lost the request. Now it checks
 *       the write and warns, with WhatsApp and copy still there.
 *  Reload · a draft kept after a lost answer comes back on the next visit with
 *       its identity, and sending it then is recognised (one row, one mail).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as submit } from '../functions/api/demo-request.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sql = new DatabaseSync(':memory:');
sql.exec(read('schema.sql'));
class Statement {
  constructor(q) { this.q = q; this.args = []; }
  bind(...a) { this.args = a.map((x) => (x === undefined ? null : x)); return this; }
  async first() { return sql.prepare(this.q).get(...this.args) ?? null; }
  async all() { return { results: sql.prepare(this.q).all(...this.args) }; }
  async run() { const r = sql.prepare(this.q).run(...this.args); return { meta: { changes: Number(r.changes) } }; }
}
const env = {
  DB: { prepare: (q) => new Statement(q) }, AUTH_SECRET: 'landing-demo-retry-secret-0123456789',
  SUPPORT_ALERT_EMAIL: 'equipe@kiwi.invalid', MAIL_WEBHOOK: 'https://mail.kiwi.invalid/send', LEADS_WEBHOOK: 'https://leads.kiwi.invalid/in',
};
/* The server's outgoing calls: one mail and one lead per request the team must handle. */
const outgoing = [];
globalThis.fetch = async (url) => { outgoing.push(String(url)); return new Response('{}', { status: 200 }); };
const mails = () => outgoing.filter((u) => u.startsWith('https://mail.')).length;
const leads = () => outgoing.filter((u) => u.startsWith('https://leads.')).length;
const rows = () => sql.prepare('SELECT id, reference, phone FROM demo_requests ORDER BY created_ts, rowid').all();

let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
console.log('■ Démo · une réponse perdue, un appareil plein, un retour sur la page');

/* The page's network, one switch per scenario. `lose` lets the request reach the
   real route, then drops the answer on the way back. */
let net = 'up';
let ipSeq = 0;
async function pageFetch(url, options) {
  if (net === 'down') throw new TypeError('Failed to fetch');
  if (net === 'proxy') return new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } });
  if (net === 'refused') return new Response(JSON.stringify({ error: 'storage-unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  const waits = [];
  const res = await submit({ env, waitUntil: (p) => waits.push(p), request: new Request('https://kiwi.test' + url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://kiwi.test', 'CF-Connecting-IP': '10.1.0.' + (++ipSeq) }, body: options.body }) });
  await Promise.all(waits);
  if (net === 'lose') throw new TypeError('Failed to fetch');
  return res;
}

/* A minimal DOM: the sheet's body is the one node whose markup we read. */
function fakeDom() {
  const body = { innerHTML: '', scrollTop: 0, querySelector: () => ({ focus() {} }) };
  const node = () => ({
    className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {}, addEventListener() {}, remove() {},
    querySelector: (s) => (s === '[data-body]' ? body : { focus() {} }),
  });
  const document = {
    documentElement: { getAttribute: (a) => (a === 'lang' ? 'fr' : null), classList: { add() {}, remove() {} } },
    body: { appendChild() {} }, activeElement: null, readyState: 'complete',
    addEventListener() {}, getElementById: () => ({}), querySelector: () => null, createElement: node,
  };
  return { document, body };
}
function memoryStorage(refuse) {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (refuse && refuse(k)) throw Object.assign(new Error('QuotaExceededError'), { name: 'QuotaExceededError' }); m.set(k, String(v)); },
    removeItem: (k) => m.delete(k),
  };
}
function page({ local = memoryStorage(), session = memoryStorage() } = {}) {
  const { document, body } = fakeDom();
  const window = {};
  const ctx = {
    window, document, console, JSON, Object, Array, String, Number, Date, Math, RegExp, Promise, Uint8Array, encodeURIComponent,
    setTimeout, clearTimeout, AbortController, crypto: globalThis.crypto, fetch: pageFetch,
    requestAnimationFrame: (f) => f(), location: { pathname: '/fr/', search: '', hash: '' }, history: {},
    localStorage: local, sessionStorage: session, navigator: {},
  };
  window.window = window;
  vm.createContext(ctx);
  vm.runInContext(read('assets/trades.js'), ctx);
  vm.runInContext(read('assets/landing-demo-funnel.js'), ctx);
  const F = window.KiwiDemoFunnel;
  F.open();
  return { F, body, local, session, html: () => body.innerHTML };
}
const SALMA = { firstName: 'Salma', business: 'TEST KIWI Café', family: 'restaurant', trade: 'cafe', phone: '0612345678', email: '', day: 'tomorrow', part: 'morning', note: 'La caisse' };
const fill = (F, v) => Object.assign(F._state(), v);
const refOf = (html) => (html.match(/<b dir="ltr">([^<]+)<\/b>/) || [])[1] || '';

/* ── B1 · the answer is lost on the way back ───────────────────────────── */
let first = '';
{
  const p = page();
  fill(p.F, SALMA);
  net = 'lose';
  await p.F._send();
  ok(rows().length === 1 && mails() === 1 && leads() === 1, 'the request reached the server: one row, one mail, one lead', { rows: rows().length, mails: mails(), leads: leads() });
  first = rows()[0].reference;
  ok(p.F._phase() === 'failed' && /Nous ne savons pas si votre demande est arrivée/.test(p.html()) && /data-uncertain/.test(p.html()),
    'no answer: the sheet says it does not know whether the request arrived', p.html().slice(0, 200));
  ok(!/Votre demande n’est pas partie/.test(p.html()), 'it no longer claims the request did not go through');
  ok(/Réessayer ne crée pas de doublon/.test(p.html()) && /data-wa-fail/.test(p.html()) && /data-copy-request/.test(p.html()) && /data-retry/.test(p.html()),
    'retrying is safe and said so; WhatsApp, copy and retry stay');

  net = 'up';
  await p.F._send();
  ok(p.F._phase() === 'done' && refOf(p.html()) === first, 'the retry is recognised: same reference shown', { shown: refOf(p.html()), first });
  ok(rows().length === 1 && mails() === 1 && leads() === 1, 'and nothing new for the team: still one row, one mail, one lead', { rows: rows().length, mails: mails(), leads: leads() });
}

{
  /* Two sends of the same draft at the same time (a double tap through a slow network). */
  const p = page();
  fill(p.F, { ...SALMA, phone: '0611111111', firstName: 'Nadia' });
  net = 'up';
  const before = rows().length;
  const a = p.F._send(), b = p.F._send();
  await Promise.all([a, b]);
  const mine = rows().filter((r) => r.phone === '0611111111');
  ok(mine.length === 1 && rows().length === before + 1, 'two sends of the same draft at once still make one row', { mine: mine.length });
}

{
  /* Controls. */
  const p = page();
  fill(p.F, { ...SALMA, firstName: 'Omar', phone: '0622222222' });
  net = 'up';
  await p.F._send();
  const ref = refOf(p.html());
  ok(p.F._phase() === 'done' && ref && ref !== first && rows().length === 3, 'control: a new request is a new row with its own reference', { ref, rows: rows().length });

  const q = page();
  fill(q.F, { ...SALMA, firstName: 'Intrus', phone: '0633333333', submission: rows()[0].id });
  await q.F._send();
  const shown = refOf(q.html());
  ok(q.F._phase() === 'done' && shown && shown !== first && rows().length === 4,
    'control: the same identity with another phone is a new request and never shows the first one’s reference', { shown, first, rows: rows().length });

  const r = page();
  fill(r.F, { ...SALMA, firstName: 'Refus', phone: '0644444444' });
  net = 'refused';
  await r.F._send();
  ok(/Votre demande n’est pas partie/.test(r.html()) && !/data-uncertain/.test(r.html()), 'control: the server’s own refusal (503) still says the request did not go through');
  net = 'proxy';
  await r.F._send();
  ok(/data-uncertain/.test(r.html()), 'a 502 page from a proxy, with no word from our server, is uncertain');
  net = 'down';
  await r.F._send();
  ok(/data-uncertain/.test(r.html()), 'a network failure is uncertain');
}

/* ── B0 · the device refuses to keep the draft ─────────────────────────── */
{
  const p = page({ local: memoryStorage((k) => k === 'kiwiDemoFunnelPending') });
  fill(p.F, { ...SALMA, firstName: 'Plein', phone: '0655555555' });
  net = 'refused';
  await p.F._send();
  ok(/role="alert" data-not-kept/.test(p.html()) && /cet appareil n’a pas pu garder votre demande/.test(p.html()),
    'a refused storage is said, as an alert, before the page is closed', p.html().slice(0, 300));
  ok(!/data-kept>/.test(p.html()) && !/Votre demande est gardée sur cet appareil/.test(p.html()), 'it no longer claims the request is kept on this device');
  ok(/data-wa-fail/.test(p.html()) && /data-copy-request/.test(p.html()), 'WhatsApp and copy are still offered');

  const c = page();
  fill(c.F, { ...SALMA, firstName: 'Garde', phone: '0666666666' });
  await c.F._send();
  const held = JSON.parse(c.local.getItem('kiwiDemoFunnelPending') || 'null');
  ok(/data-kept>/.test(c.html()) && held && held.state.phone === '0666666666', 'control: a working storage keeps the draft and says so');
}

{
  const local = memoryStorage();
  local.setItem('kiwiDemoFunnelPending',JSON.stringify({at: Date.now()-15*86400000,state:SALMA}));
  const p = page({local});
  ok(local.getItem('kiwiDemoFunnelPending')===null && !p.F._state().phone,'expired drafts are deleted before display');
  fill(p.F,{...SALMA,sessionOnly:true});
  net='down';
  await p.F._send();
  ok(!local.getItem('kiwiDemoFunnelPending'),'temporary mode never writes to the persistent store');
  const id=p.F._state().submission;
  p.F._state().note='Edited';
  await p.F._send();
  ok(p.F._state().submission!==id,'edited answers start a different request');
  p.F._discard();
  ok(!p.F._state().phone && !local.getItem('kiwiDemoFunnelPending'),'discard clears the current draft');
  ok(p.F._clock(Date.UTC(2026,11,10,23,30)).today==='2026-12-10','the UI uses the same local day as the operator at the boundary');
}

/* ── Reload · the kept draft comes back with its identity ──────────────── */
{
  const local = memoryStorage();
  const p = page({ local });
  fill(p.F, { ...SALMA, firstName: 'Retour', phone: '0677777777' });
  net = 'lose';
  await p.F._send();
  const stored = rows().filter((r) => r.phone === '0677777777');
  const mailsBefore = mails();
  ok(stored.length === 1, 'the request was stored, the answer lost');

  /* The visitor closes the tab and comes back later: a new session, the same device. */
  const again = page({ local, session: memoryStorage() });
  ok(!again.F._state().phone && /data-resume/.test(again.html()) && /data-discard/.test(again.html()),'private until explicit resume');
  again.F._resume();
  ok(again.F._state().phone === '0677777777' && again.F._state().submission === stored[0].id, 'the draft comes back with its identity', again.F._state().submission);
  net = 'up';
  await again.F._send();
  ok(again.F._phase() === 'done' && refOf(again.html()) === stored[0].reference && rows().filter((r) => r.phone === '0677777777').length === 1 && mails() === mailsBefore,
    'sending it again is recognised: same reference, one row, no second mail', { ref: refOf(again.html()), mails: mails() - mailsBefore });
  ok(local.getItem('kiwiDemoFunnelPending') === null, 'and the kept draft is cleared once the server confirms');
}

console.log(`✓ landing-demo-retry · ${checks} checks`);
