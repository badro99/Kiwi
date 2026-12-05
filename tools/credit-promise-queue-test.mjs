#!/usr/bin/env node
/* Rating 22, creditbook#A0, A1, B0 : la file « Paiera le … » et le plafond
 * hors ligne de la caisse (assets/credit-book/till-credit.js), sur le banc de
 * credit-till-test.
 *  A0 · 401, 403, 408, 429 et le réseau gardent la promesse ; un refus
 *       définitif (400, 409, 422) l'enlève de la file mais la garde à part et
 *       le dit, traduit.
 *  A1 · plus de coupe à 200 lignes ; une tablette pleine garde la promesse en
 *       mémoire et le dit ; une promesse notée pendant un envoi n'est pas
 *       écrasée ; « aujourd'hui » est le jour du magasin.
 *  B0 · un plafond jugé hors ligne dit son âge. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULE = process.env.TILL_CREDIT_MODULE || path.join(ROOT, 'assets/credit-book/till-credit.js');
let n = 0;
const ok = (c, name) => { assert.ok(c, name); n++; console.log('  ✓ ' + name); };

/* ── le banc ── */
class El {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this.q = {}; this.style = {}; this.dataset = {}; this.className = ''; this.innerHTML = ''; this.textContent = ''; this.answers = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k === 'src' && this.src ? this.src : k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { this.children.push(c); c.parent = this; return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); this.parent = null; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  dispatchEvent(e) { (this.listeners[e.type] || []).forEach((f) => f(e)); }
  querySelector(sel) { return this.q[sel] || (this.q[sel] = new El('q')); }
  querySelectorAll() { return []; }
  focus() {}
  answer(o) { this.answers.push(o); }
}
const body = new El('body'), head = new El('head');
const store = new Map();
globalThis.window = globalThis;
/* Le kit : défini d'office (caisse 2027), ou chargé à la demande (caisse
   classique) : une balise <script> de pin.js ou overlays.js le définit. */
const defined = new Set(['k-pin-pad', 'k-sheet']);
const loadedScripts = [];
head.appendChild = function (c) {
  El.prototype.appendChild.call(this, c);
  if (c.tagName === 'SCRIPT') {
    loadedScripts.push(c.src);
    setTimeout(() => {
      if (/kit\/overlays\.js/.test(c.src)) defined.add('k-sheet');
      if (/kit\/pin\.js/.test(c.src)) defined.add('k-pin-pad');
      c.onload && c.onload();
    }, 0);
  }
  return c;
};
const headFind = (pred) => head.children.find(pred) || null;
globalThis.document = { body, head, activeElement: null, createElement: (t) => new El(t), createTextNode: (t) => Object.assign(new El('#text'), { textContent: String(t) }), getElementById: () => null,
  get scripts() { return head.children.filter((c) => c.tagName === 'SCRIPT'); },
  querySelector: (sel) => (/^link/.test(sel) ? headFind((c) => c.tagName === 'LINK' && /kit\/tokens-2027\.css/.test(c.href || ''))
    : /^meta/.test(sel) ? headFind((c) => c.tagName === 'META' && c.name === 'kiwi-sprite') : null) };
let storageFull = false;
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { if (storageFull && /^kiwiCreditPromises:/.test(k)) throw new Error('QuotaExceededError'); store.set(k, String(v)); }, removeItem: (k) => store.delete(k) };
globalThis.customElements = { get: (name) => (defined.has(name) ? class {} : undefined) };
globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
store.set('kiwiPairedVenue', JSON.stringify({ merchant: 'till-fixture' }));

const calls = [];
let answer = () => ({ status: 503, body: { error: 'credit-unavailable' } });
globalThis.fetch = async (url, init = {}) => {
  const body = init.body ? JSON.parse(init.body) : null;
  calls.push({ url: String(url), body });
  const out = await answer(String(url), body);
  return { ok: out.status >= 200 && out.status < 300, status: out.status, json: async () => out.body };
};
const flushTicks = () => new Promise((r) => setTimeout(r, 0));

const C = await import(pathToFileURL(MODULE).href);
await flushTicks();
const sheets = () => body.children.filter((c) => c.className === 'kc-credit-veil');
const Q = 'kiwiCreditPromises:till-fixture';
const queue = () => JSON.parse(store.get(Q) || '[]');
const row = (id, extra = {}) => ({ source: 'carnet', customer: 'k1', name: 'TEST KIWI', id, amountCents: 5000, dueDate: '2099-01-01', at: Date.now(), ...extra });

console.log('credit-promise-queue-test');

/* A0 · réessayable ou définitif */
for (const status of [401, 403, 408, 429, 503]) {
  store.set(Q, JSON.stringify([row('tp-' + status)]));
  answer = () => ({ status, body: { error: 'x' } });
  await C.flushPromises('till-fixture');
  ok(queue().length === 1, `a promise answered ${status} stays queued for a retry`);
}
{
  store.set(Q, JSON.stringify([row('tp-net')]));
  answer = () => { throw new TypeError('Failed to fetch'); };
  await C.flushPromises('till-fixture');
  ok(queue().length === 1, 'a network failure keeps the promise');
}
{
  const toasts = [];
  store.delete('kiwiCreditPromisesRefused:till-fixture');
  store.set(Q, JSON.stringify([row('tp-bad'), row('tp-good')]));
  answer = (url, b) => (b.id === 'tp-bad' ? { status: 400, body: { error: 'bad-date' } } : { status: 200, body: { ok: true } });
  await C.flushPromises('till-fixture', (t) => toasts.push(t));
  ok(queue().length === 0, 'a definitive refusal and a success both leave the queue');
  const refused = JSON.parse(store.get('kiwiCreditPromisesRefused:till-fixture') || '[]');
  ok(refused.length === 1 && refused[0].id === 'tp-bad' && refused[0].status === 400, 'the refused promise is kept apart with its status');
  ok(toasts.length === 1 && /refusée par le serveur/.test(toasts[0]) && /TEST KIWI/.test(toasts[0]), 'and the till says which one was refused');
  ok(C.promiseStatus('till-fixture').refused === 1, 'promiseStatus counts it');
}

/* A1 · une promesse notée pendant un envoi */
{
  store.set(Q, JSON.stringify([row('tp-a')]));
  let release;
  answer = (url, b) => (b.id === 'tp-a' ? new Promise((r) => { release = () => r({ status: 503, body: {} }); }) : { status: 503, body: {} });
  const flushing = C.flushPromises('till-fixture');
  await flushTicks();
  store.set(Q, JSON.stringify(queue().concat([row('tp-b')])));   // promiseAfterSale écrit pendant l'envoi
  release(); await flushing;
  ok(queue().map((p) => p.id).join() === 'tp-a,tp-b', 'a promise noted while the queue was being sent is not overwritten');
}

/* A1 · plus de coupe à 200, tablette pleine, jour du magasin */
{
  answer = () => ({ status: 503, body: {} });
  store.set(Q, JSON.stringify(Array.from({ length: 230 }, (_, i) => row('tp-old-' + i))));
  window.KiwiDayReport = { today: () => '2026-12-05' };
  const toasts = [];
  const p = C.promiseAfterSale({ merchant: 'till-fixture', source: 'carnet', customer: 'k1', name: 'TEST KIWI', amountCents: 5000, toast: (t) => toasts.push(t) });
  const sheet = sheets()[0];
  const input = sheet.querySelector('input[type=date]');
  ok(/min="2026-12-06"/.test(sheet.children[0].innerHTML) && /max="2027-12-05"/.test(sheet.children[0].innerHTML), 'the date picker counts from the store day');
  input.value = '2026-12-20';
  input.dispatchEvent({ type: 'change' });
  await p; await flushTicks();
  ok(queue().length === 231 && queue()[0].id === 'tp-old-0', 'the queue keeps every promise, no cut at 200');
  storageFull = true;
  const p2 = C.promiseAfterSale({ merchant: 'till-fixture', source: 'carnet', customer: 'k2', name: 'TEST KIWI', amountCents: 3000, toast: (t) => toasts.push(t) });
  const s2 = sheets()[0];
  const i2 = s2.querySelector('input[type=date]');
  i2.value = '2026-12-21'; i2.dispatchEvent({ type: 'change' });
  await p2; await flushTicks();
  ok(toasts.some((t) => /gardée en mémoire seulement/.test(t)), 'with storage full the till says the promise is only in memory');
  ok(C.promiseStatus('till-fixture').pending === 232 && C.promiseStatus('till-fixture').inMemory === true, 'and it is still in the queue');
  storageFull = false;
  answer = () => ({ status: 200, body: { ok: true } });
  await C.flushPromises('till-fixture');
  ok(C.promiseStatus('till-fixture').pending === 0 && !C.promiseStatus('till-fixture').inMemory, 'once sent, the memory queue empties');
  delete window.KiwiDayReport;
}

/* B0 · le plafond hors ligne dit son âge */
{
  answer = () => ({ status: 503, body: {} });
  store.set('kiwiCreditLimits:till-fixture', JSON.stringify({ 'carnet:k9': 10000 }));
  store.set('kiwiCreditLimitsAt:till-fixture', JSON.stringify(Date.now() - 30 * 3600000));
  const toasts = [];
  const r = await C.creditGate({ merchant: 'till-fixture', source: 'carnet', customer: 'k9', amountCents: 5000, toast: (t) => toasts.push(t) });
  ok(r.ok === true && r.offline === true && r.limitsAt > 0, 'an offline decision on the cached limit carries the limit time');
  ok(toasts.length === 1 && /Plafond connu il y a 30 h/.test(toasts[0]), 'and the till shows its age next to the decision: ' + toasts[0]);
  store.delete('kiwiCreditLimitsAt:till-fixture');
  const t2 = [];
  await C.creditGate({ merchant: 'till-fixture', source: 'carnet', customer: 'k9', amountCents: 5000, toast: (t) => t2.push(t) });
  ok(t2.length === 1 && /date inconnue/.test(t2[0]), 'a cached limit with no date says so');
  answer = (url) => (/\?merchant=/.test(url) ? { status: 200, body: { limits: { 'carnet:k9': 10000 } } } : { status: 503, body: {} });
  await C.refreshLimits('till-fixture');
  const t3 = [];
  await C.creditGate({ merchant: 'till-fixture', source: 'carnet', customer: 'k9', amountCents: 5000, toast: (t) => t3.push(t) });
  ok(t3.length === 0, 'a limit read less than an hour ago needs no note');
}
console.log(`✓ credit-promise-queue-test · ${n} checks`);
