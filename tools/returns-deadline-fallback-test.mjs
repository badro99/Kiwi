#!/usr/bin/env node
/* Rating 22, returns#A0 et returns#B0 (assets/pages-pro/boutique-promos-returns.js).
 * Quand le module request-deadline.mjs ne se charge pas (déploiement à moitié
 * servi, cache cassé), la lecture et l'écriture des avoirs ne retombent plus
 * sur un fetch nu qui pouvait attendre toujours : le repli s'arrête à 12 s,
 * en-têtes ET corps. Les appels passent tous par ce repli borné. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(process.env.RETURNS_SRC || 'assets/pages-pro/boutique-promos-returns.js', 'utf8');
let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };

console.log('returns-deadline-fallback-test');
ok(!/catch\(\(\) => \(\{ deadlineFetch: \(u, o\) => fetch\(u, o\) \}\)\)/.test(SRC), 'no call site falls back to a bare fetch any more');
const a = SRC.indexOf('const _rBoundedFallback = () =>');
ok(a > 0, 'the bounded fallback exists');
const end = SRC.indexOf('  } });', a) + '  } });'.length;
const fn = SRC.slice(a, end);
const calls = (SRC.match(/import\('\.\.\/request-deadline\.mjs'\)\.catch\(\(\) => _rBoundedFallback\(\)\)/g) || []).length;
ok(calls === 2, 'both the read and the write fall back to it (' + calls + ' call sites)');

function harness(fetchImpl) {
  const timers = [];
  const ctx = { AbortController, Promise, Error,
    setTimeout: (f, ms) => { const t = { f, ms }; timers.push(t); return t; }, clearTimeout: (t) => { if (t) t.cleared = true; },
    fetch: fetchImpl };
  vm.runInNewContext(fn + '\nthis._rDeadline = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module")).catch(() => _rBoundedFallback());', ctx);
  return { get: ctx._rDeadline, fire: () => timers.filter((t) => !t.cleared).forEach((t) => { t.cleared = true; t.f(); }), timers };
}
const hang = (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('aborted'))));

{
  const h = harness(hang);
  const m = await h.get();
  let settled = null;
  m.deadlineFetch('/api/store-credits?merchant=x', {}).then(() => { settled = 'ok'; }, (e) => { settled = e.message; });
  await new Promise((r) => setImmediate(r));
  ok(settled === null && h.timers.some((t) => t.ms === 12000), 'a hanging request has a 12 s deadline');
  h.fire(); await new Promise((r) => setImmediate(r));
  ok(settled === 'aborted', 'and ends at the deadline instead of waiting forever', settled);
}
{
  // en-têtes reçus, corps qui ne vient jamais
  const h = harness((u, o) => Promise.resolve({ ok: true, json: () => new Promise(() => {}) }));
  const m = await h.get();
  const r = await m.deadlineFetch('/api/store-credits', { method: 'POST' });
  let settled = null;
  r.json().then(() => { settled = 'ok'; }, (e) => { settled = e.message; });
  h.fire(); await new Promise((r2) => setImmediate(r2));
  ok(settled === 'request-timeout', 'a body that never arrives ends at the same deadline', settled);
}
{
  const h = harness(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ credits: [] }) }));
  const m = await h.get();
  const data = await (await m.deadlineFetch('/api/store-credits?merchant=x', {})).json();
  ok(Array.isArray(data.credits) && h.timers.every((t) => t.cleared), 'a normal answer clears the timer');
}
console.log(`✓ returns-deadline-fallback-test · ${checks} checks`);
