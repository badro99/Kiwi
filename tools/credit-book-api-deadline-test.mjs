#!/usr/bin/env node
/* Rating 22, creditbook#A2 : le carnet de crédit du tableau de bord
 * (assets/pages-pro/credit-book.js) parlait au serveur par un fetch sans
 * échéance qui pouvait jeter. Une lecture qui pend laissait la page « en
 * lecture » ; une écriture qui pend ou qui jette laissait l'échéancier
 * « en cours d'enregistrement » (state.saving). Ici la vraie fonction api(),
 * horloge simulée : elle s'arrête à 15 s (lecture) ou 20 s (écriture), ne jette
 * jamais, et rend { status: 0 } que la page traite comme un échec. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const file = process.env.CREDIT_BOOK_SRC || new URL('../assets/pages-pro/credit-book.js', import.meta.url);
const src = fs.readFileSync(file, 'utf8');
const start = src.indexOf('  async function api(method, query, body) {');
const end = src.indexOf('\n  async function load()', start);
assert.ok(start > 0 && end > start, 'api() found');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ✓ ' + m); };

function harness(fetchImpl) {
  const timers = [];
  let now = 0;
  const ctx = vm.createContext({
    fetch: fetchImpl, JSON, Promise, AbortController, encodeURIComponent,
    slug: () => 'test-kiwi',
    setTimeout: (fn, ms) => { const t = { fn, at: now + ms, live: true }; timers.push(t); return t; },
    clearTimeout: (t) => { if (t) t.live = false; },
  });
  vm.runInContext(src.slice(start, end) + '\nthis.api = api;', ctx);
  const tick = () => new Promise((r) => setImmediate(r));
  return {
    api: ctx.api,
    async advance(ms) {
      const until = now + ms;
      for (;;) {
        const t = timers.filter((x) => x.live && x.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!t) break;
        now = t.at; t.live = false; t.fn(); await tick();
      }
      now = until; await tick();
    },
  };
}
const hang = (url, init) => new Promise((resolve, reject) => { init.signal && init.signal.addEventListener('abort', () => reject(new Error('aborted'))); });
const settled = (p) => { let done = false, value; p.then((v) => { done = true; value = v; }, (e) => { done = true; value = { threw: e }; }); return () => (done ? value : undefined); };

console.log('credit-book-api-deadline-test');
{
  const h = harness(hang);
  const got = settled(h.api('GET'));
  await h.advance(14000);
  ok(got() === undefined, 'a hanging read is still waiting at 14 s');
  await h.advance(1000);
  ok(got() && got().status === 0 && got().body.error === 'timeout', 'a hanging read stops at 15 s with status 0, never stuck');
}
{
  let aborted = false;
  const h2 = harness((url, init) => { init.signal.addEventListener('abort', () => { aborted = true; }); return hang(url, init); });
  const got = settled(h2.api('POST', '', { action: 'schedule', rows: [] }));
  await h2.advance(15000);
  ok(got() === undefined, 'a write gets longer than a read (still waiting at 15 s)');
  await h2.advance(5000);
  ok(got() && got().status === 0 && aborted, 'a hanging write stops at 20 s, the request is aborted');
}
{
  const h = harness(() => Promise.reject(new TypeError('Failed to fetch')));
  const r = await h.api('POST', '', { action: 'limit', limitCents: 100 });
  ok(r.status === 0 && r.body.error === 'network', 'a network failure resolves (status 0), it does not throw into a handler that would leave « saving » on');
}
{
  const h = harness(async (url, init) => ({ status: 200, json: async () => ({ ok: true, url, body: init.body || null }) }));
  const r = await h.api('POST', '', { action: 'settings', termDays: 30 });
  ok(r.status === 200 && JSON.parse(r.body.body).merchant === 'test-kiwi' && JSON.parse(r.body.body).termDays === 30, 'a normal answer passes through unchanged');
}
console.log(`✓ credit-book-api-deadline-test · ${checks} checks`);
