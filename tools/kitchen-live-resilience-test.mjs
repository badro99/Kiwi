#!/usr/bin/env node
/* Tableau de bord › Cuisine en direct (assets/kitchen-live.js) face à une file
 * qui ne répond plus (rating 22 : kitchen#A0, kitchen#A1). Le vrai fichier
 * tourne en vm, horloge à la main :
 *   1. une lecture qui pend finit à l'échéance et le tour suivant repart ;
 *   2. un échec garde les derniers bons lus, marqués « peuvent avoir changé »,
 *      au lieu de les remplacer par un message ; la lecture suivante réussie
 *      efface la marque ;
 *   3. sans aucun bon jamais lu, l'échec reste dit en clair. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../assets/kitchen-live.js', import.meta.url), 'utf8');
let n = 0;
const ok = (c, l) => { assert.ok(c, l); n++; console.log('  ✓ ' + l); };
const micro = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const NOW = 1_800_000_000_000;
const BODY = { ok: true, now: NOW, orders: [{ id: 'a', number: 12, status: 'accepted', mode: 'table', table: '4', created_ts: NOW - 6 * 60000, lines: [{ qty: 2, name: 'Tajine poulet' }] }] };

function world() {
  let clock = 0; const timers = [];
  const setT = (f, ms) => { const t = { at: clock + (ms || 0), f }; timers.push(t); return t; };
  const clearT = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
  const advance = async (ms) => {
    const end = clock + ms;
    for (;;) { await micro(); timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); clock = t.at; t.f(); }
    clock = end; await micro();
  };
  const attrs = new Set();
  const board = { innerHTML: '' }, time = { textContent: '', setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k) };
  const el = { isConnected: true, addEventListener() {}, querySelector: (q) => (q === '[data-kl-board]' ? board : q === '[data-kl-time]' ? time : null) };
  const net = { mode: 'up', calls: 0 };
  const fetch = (url, init) => {
    net.calls++;
    if (net.mode === 'hang') return new Promise((res, rej) => init && init.signal && init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
    if (net.mode === 'down') return Promise.resolve({ ok: false, status: 503, json: async () => ({}) });
    return Promise.resolve({ ok: true, json: async () => BODY });
  };
  const win = {
    Kiwi: { handlers: {}, fullpage: () => ({ el }) },
    KiwiEnv: { isReal: () => true }, KiwiClients: { bookId: () => 'cafe' },
    KiwiI18n: { getLang: () => 'fr' },
    KiwiDayReport: { civilParts: () => ({ hour: '20', minute: '41' }), timezone: () => 'Africa/Casablanca' },
  };
  win.window = win;
  const ctx = {
    window: win, console, Object, String, Number, Math, JSON, Array, Promise, AbortController,
    Date: class extends Date { static now() { return NOW + clock; } },
    setTimeout: setT, clearTimeout: clearT, fetch,
    document: { hidden: false, getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } },
  };
  vm.runInNewContext(src, ctx);
  return { api: win.KiwiKitchenLive, board, time, net, advance };
}

/* 1 et 2 */
{
  const w = world();
  w.api.open();
  await w.advance(10);
  ok(/Tajine poulet/.test(w.board.innerHTML) && /^Lu à /.test(w.time.textContent), 'the live board shows the ticket and its read time');
  w.net.mode = 'hang';
  await w.advance(15000 + 12000 + 10);
  ok(/Tajine poulet/.test(w.board.innerHTML), 'a hung read ends at the deadline and the board keeps the last tickets');
  ok(/peuvent avoir changé/.test(w.time.textContent) && w.time.hasAttribute('data-kl-stale'), 'marked as possibly changed: ' + w.time.textContent);
  const calls = w.net.calls;
  await w.advance(15000 + 12000 + 10);
  ok(w.net.calls > calls, 'polling goes on after a hung read');
  w.net.mode = 'down';
  await w.advance(15000 + 10);
  ok(/Tajine poulet/.test(w.board.innerHTML), 'a 503 keeps the tickets too');
  w.net.mode = 'up';
  await w.advance(15000 + 10);
  ok(/^Lu à /.test(w.time.textContent) && !w.time.hasAttribute('data-kl-stale'), 'a good read clears the mark');
  ok(w.time.textContent === 'Lu à 20:41', 'the read time is in the store zone: ' + w.time.textContent);
}
/* 3 */
{
  const w = world();
  w.net.mode = 'down';
  w.api.open();
  await w.advance(10);
  ok(/Impossible de lire la file/.test(w.board.innerHTML), 'with nothing ever read, the failure is said plainly');
}
console.log(`\n${n} checks passed · kitchen-live-resilience-test`);
