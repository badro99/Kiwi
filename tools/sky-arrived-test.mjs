#!/usr/bin/env node
// What is still on its way, and the moment it is there (31 Dec 2026). assets/sky/books.js answers
// « is the shop's own copy here? » to several parts of the page at once. The one that asked a moment
// before the clock came round used to learn it alone: the home of a shop that had never sold kept
// saying « Lecture de vos ventes… » for ever. Here the real file runs with a clock turned by hand.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../assets/sky/books.js', import.meta.url), 'utf8');
function shop() {
  const root = { lang: 'fr', hasAttribute: (k) => k === 'data-sky' }, heard = [], ticks = new Map(); let now = 1000, n = 0, done = false, slug = 'essai';
  const window = {
    KiwiEnv: { isReal: () => true }, KiwiVenue: { getVenue: () => 'v-' + slug },
    KiwiCloudDoc: { currentSlug: () => slug, status: () => [] }, KiwiLive: { status: () => ({ on: true, backfillComplete: done }) }
  };
  const document = { documentElement: root, addEventListener() {}, dispatchEvent: (e) => { heard.push(e.detail.what); return true; } };
  const later = (f, ms, every) => { ticks.set(++n, { f, at: now + ms, every: every ? ms : 0 }); return n; };
  vm.runInNewContext(code, {
    window, document, console, Map, Set, Date, navigator: { onLine: true }, performance: { now: () => now }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } },
    setTimeout: (f, ms = 0) => later(f, ms), clearTimeout: (i) => ticks.delete(i), setInterval: (f, ms) => later(f, ms, true), clearInterval: (i) => ticks.delete(i)
  });
  return {
    way: window.KiwiSkyBooks.way, heard, arrive() { done = true; }, move(to) { slug = to; done = false; }, turning: () => [...ticks.values()].filter((t) => t.every).length,
    turn(ms) { for (const end = now + ms; ;) { const next = [...ticks].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) { now = end; return; } now = next[1].at; if (next[1].every) next[1].at += next[1].every; else ticks.delete(next[0]); next[1].f(); } }
  };
}
let checks = 0; const is = (a, b, why) => { assert.deepEqual(a, b, why); checks++; };

{ const s = shop(); is(s.way('sales'), 'read'); s.turn(700); is(s.heard, [], 'nothing is said while nothing changes'); s.arrive(); s.turn(300);
  is(s.heard, ['sales'], 'the clock notices, and says it once'); is(s.way('sales'), ''); is(s.turning(), 0, 'nothing turns any more'); s.turn(5000); is(s.heard.length, 1); }

{ const s = shop(); s.way('sales'); s.turn(260); s.arrive(); is(s.way('sales'), '', 'somebody asks before the clock comes round'); s.turn(300);
  is(s.heard, ['sales'], 'those who waited are told all the same, once'); s.turn(5000); is(s.heard.length, 1); is(s.turning(), 0); }

{ const s = shop(); s.way('sales'); s.turn(12600); is(s.way('sales'), 'off', 'twelve seconds without an answer'); is(s.heard, ['sales'], 'and the words change'); s.arrive(); s.turn(300); is(s.heard, ['sales', 'sales']); is(s.way('sales'), ''); }

{ const s = shop(); s.way('sales'); s.turn(260); s.move('autre'); s.turn(300); is(s.heard, ['sales'], 'another shop: whoever waits asks again, of that one'); is(s.way('sales'), 'read'); s.arrive(); s.way('sales'); s.turn(300); is(s.heard, ['sales', 'sales']); }

console.log(`sky-arrived-test: ${checks} checks`);
