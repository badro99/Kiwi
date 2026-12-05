#!/usr/bin/env node
/* Kiwi · la file des Z vers l'archive (assets/day-report-archive.js) suit la
 * discipline de la file des ventes (rating 22 : sync#A2, dayreport#A0, A1, A2,
 * B0, B1, B2). Le vrai fichier tourne en vm, avec une horloge à la main :
 *   1. un POST qui ne répond jamais rend la main à l'échéance, puis repart seul ;
 *   2. une relecture qui ne répond jamais ne bloque plus la journée ;
 *   3. un 500 repart seul, sans attendre une nouvelle écriture ni le réseau ;
 *   4. stockage plein : la file reste en mémoire, part quand même, et la caisse le dit ;
 *   5. une journée refusée garde son motif, la caisse le dit une fois, elle ne repart pas ;
 *   6. au chargement, ce qui attendait d'une session précédente repart. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../assets/day-report-archive.js', import.meta.url), 'utf8');
let n = 0;
const ok = (c, l) => { assert.ok(c, l); n++; console.log('  ✓ ' + l); };
const flushMicro = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

function world({ full = false, seed = null } = {}) {
  let clock = 0; const timers = [];
  const setT = (f, ms) => { const t = { at: clock + (ms || 0), f }; timers.push(t); return t; };
  const clearT = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
  const advance = async (ms) => {
    const end = clock + ms;
    for (;;) {
      await flushMicro();
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift(); clock = t.at; t.f();
    }
    clock = end; await flushMicro();
  };
  const store = new Map(seed ? [['kiwi:dayreports-archive:v1:shop', JSON.stringify(seed)]] : []);
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (full) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); store.set(k, String(v)); },
    removeItem: (k) => store.delete(k),
  };
  const calls = [], toasts = [], events = [];
  const net = { mode: 'hang', answer: null };
  const fetch = (url, init) => {
    calls.push({ url, init });
    if (net.mode === 'hang') return new Promise((res, rej) => { init && init.signal && init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))); });
    if (net.mode === 'down') return Promise.resolve({ ok: false, status: 500, json: async () => ({}) });
    return Promise.resolve({ ok: true, status: 200, json: async () => net.answer(JSON.parse(init && init.body || '{}'), url) });
  };
  const listeners = {};
  const ctx = {
    console, JSON, Object, Array, String, Math, Promise, AbortController,
    Date: class extends Date { static now() { return 1_800_000_000_000 + clock; } },
    setTimeout: setT, clearTimeout: clearT, localStorage, fetch,
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    addEventListener: (t, f) => { listeners[t] = f; },
    dispatchEvent: (e) => { events.push(e); return true; },
    toast: (m) => toasts.push(m),
    KiwiDayReport: { isReal: () => true, storeSlug: () => 'shop' },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  new vm.Script(src, { filename: 'day-report-archive.js' }).runInContext(ctx);
  return { A: ctx.KiwiDayReportArchive, net, calls, toasts, events, store, advance, listeners };
}
const doc = (days) => ({ days: Object.fromEntries(days.map((d) => [d, { day: d, closed: [{ z: 1, total: 100 }] }])) });
const savedAll = (body) => ({ ok: true, saved: Object.keys(body.days || {}), kept: [], refused: [] });
const posts = (w) => w.calls.filter((c) => c.init && c.init.method === 'POST');

/* 1 · POST sans réponse */
{
  const w = world();
  w.A.noted(doc(['2026-12-01']), 'shop');
  await w.advance(1000);
  ok(w.A.status('shop').busy, 'a hanging POST is in flight');
  await w.advance(21000);
  ok(!w.A.status('shop').busy, 'the deadline ends it: busy is released');
  ok(w.A.status('shop').waiting.includes('2026-12-01'), 'and the day still waits');
  w.net.mode = 'up'; w.net.answer = savedAll;
  await w.advance(31000);
  ok(posts(w).length === 2 && w.A.status('shop').waiting.length === 0, 'then it is resent on its own and acknowledged');
}
/* 2 · relecture sans réponse */
{
  const w = world();
  let got = null;
  w.A.want('shop', '2026-11-02', (r) => { got = r; });
  await w.advance(21000);
  ok(got === null && w.A.cached('shop', '2026-11-02') === null, 'a hanging read ends at the deadline');
  w.net.mode = 'up'; w.net.answer = () => ({ ok: true, report: { day: '2026-11-02' } });
  ok(w.A.want('shop', '2026-11-02', (r) => { got = r; }) === false, 'it is asked again only after the retry delay');
  await w.advance(5 * 60 * 1000 + 1);
  w.A.want('shop', '2026-11-02', (r) => { got = r; });
  await w.advance(10);
  ok(got && got.day === '2026-11-02', 'and then the day arrives');
}
/* 3 · 500 : repart seul */
{
  const w = world();
  w.net.mode = 'down';
  w.A.noted(doc(['2026-12-02', '2026-12-03']), 'shop');
  await w.advance(10);
  ok(posts(w).length === 1, 'the first send fails with a 500');
  w.net.mode = 'up'; w.net.answer = savedAll;
  await w.advance(31000);
  ok(posts(w).length === 2 && w.A.status('shop').waiting.length === 0, 'a retry goes out without a new write or an online event');
}
/* 4 · stockage plein */
{
  const w = world({ full: true });
  w.net.mode = 'down';
  w.A.noted(doc(['2026-12-04']), 'shop');
  await w.advance(10);
  const s = w.A.status('shop');
  ok(s.unsaved && s.waiting.includes('2026-12-04'), 'the queue lives in memory when storage refuses it');
  ok(w.toasts.some((t) => /tablette est pleine/.test(t)), 'and the till says so: ' + w.toasts[0]);
  w.net.mode = 'up'; w.net.answer = savedAll;
  await w.advance(31000);
  const sent = posts(w).map((c) => JSON.parse(c.init.body));
  ok(sent.length === 2 && sent[1].days['2026-12-04'], 'the in-memory day is what the retry sends');
  ok(w.A.status('shop').waiting.length === 0, 'and the ack empties it');
}
/* 5 · refus */
{
  const w = world();
  w.net.mode = 'up';
  w.net.answer = (body) => ({ ok: true, saved: [], kept: [], refused: Object.keys(body.days).map((d) => ({ day: d, why: 'too-large' })) });
  w.A.noted(doc(['2026-12-05']), 'shop');
  await w.advance(10);
  const s = w.A.status('shop');
  ok(s.waiting.length === 0 && s.refused.length === 1 && s.refused[0].why === 'too-large', 'a refused day keeps its reason: ' + JSON.stringify(s.refused));
  ok(w.toasts.filter((t) => /refusé/.test(t) && /2026-12-05/.test(t) && /too-large/.test(t)).length === 1, 'the till says it once, with the day and the reason');
  w.A.noted(doc(['2026-12-05']), 'shop');
  await w.advance(60000);
  ok(posts(w).length === 1, 'the same refused copy is not resent');
  ok(w.events.some((e) => e.type === 'kiwi-day-report-archive' && e.detail.status.refused.length === 1), 'the status is published for screens');
}
/* 6 · au chargement */
{
  const w = world({ seed: { sent: {}, wait: { '2026-11-30': { day: '2026-11-30' } } } });
  w.net.mode = 'up'; w.net.answer = savedAll;
  await w.advance(6000);
  ok(posts(w).length === 1 && w.A.status('shop').waiting.length === 0, 'a day left waiting by a previous session is sent at load');
}
console.log(`\n${n} checks passed · day-report-archive-queue-test`);
