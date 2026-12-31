/* The shop's name arrives while the first reading is still on its way.
 *
 * A dashboard that opens reads its documents at once, before /api/me has said which shop it is: the reading goes out
 * under the stand-in name and is refused (403). When that refusal came back after the real name was known, it was thrown
 * away with nothing asked in its place: on a slow line the day's reports of the till were missing until the tab was left
 * and opened again (31 December 2026).
 *
 * What must hold: the shop one is in is read, once, whatever the order of the answers; an answer about another shop is
 * never written in this one; and a refusal that concerns the shop itself is not asked again and again.
 *   node tools/cloud-doc-late-name-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SOURCE = fs.readFileSync(path.join(ROOT, 'assets', 'cloud-doc.js'), 'utf8');
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms)), res = (status, body) => ({ ok: status < 300, status, json: () => Promise.resolve(body) });
let bad = 0; const ok = async (label, fn) => { try { await fn(); console.log('  ✓ ' + label); } catch (e) { bad++; console.log('  ✗ ' + label + '\n      ' + String(e.message).split('\n')[0]); } };

/* one page: every reading waits until the test answers it */
function page({ locked = false, slug = 'mon-etablissement' } = {}) {
  const disk = new Map(), asked = [], heard = {}, S = { slug, locked, doc: null };
  const listen = (t, f) => { (heard[t] ||= []).push(f); };
  const localStorage = { getItem: (k) => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => disk.set(k, String(v)), removeItem: (k) => disk.delete(k), key: (i) => [...disk.keys()][i] || null, get length() { return disk.size; } };
  const document = { visibilityState: 'visible', addEventListener: listen, dispatchEvent() {}, querySelector: () => null, documentElement: { hasAttribute: () => S.locked } };
  const window = { document, localStorage, KiwiEnv: { isReal: () => true }, addEventListener: listen, dispatchEvent() {} }; window.window = window;
  const fetch = (url) => new Promise((answer) => { asked.push({ shop: new URL(url, 'https://kiwi.test').searchParams.get('merchant'), answer: (status, data) => { answer(res(status, { rev: 3, data })); return wait(); } }); });
  new Function('window', 'document', 'localStorage', 'sessionStorage', 'fetch', 'setTimeout', 'clearTimeout', 'CustomEvent', SOURCE)(window, document, localStorage, localStorage, fetch, setTimeout, clearTimeout, class { constructor(type) { this.type = type; } });
  const doc = window.KiwiCloudDoc.attach({ feature: 'dayreports', slug: () => S.slug, read: () => S.doc, write: (d) => { S.doc = d; }, isEmpty: (d) => !d });
  return Object.assign(S, { page: doc, asked, open() { S.locked = false; const L = heard['kiwi:writes-open'] || []; heard['kiwi:writes-open'] = []; L.forEach((f) => f({})); } });
}
const MINE = { days: { '2026-12-30': { gap: 5 } } }, OTHER = { days: { '2026-12-30': { gap: 999 } } };

await ok('refused under the stand-in name, once the real name is known: the real shop is read', async () => {
  const p = page(); p.page.pull(); p.slug = 'chez-nadia'; await p.asked[0].answer(403);
  assert.deepEqual(p.asked.map((a) => a.shop), ['mon-etablissement', 'chez-nadia']); await p.asked[1].answer(200, MINE); assert.deepEqual(p.doc, MINE); await wait(60); assert.equal(p.asked.length, 2, 'once');
});
await ok('the same behind the code: it is read when the code opens the dashboard', async () => {
  const p = page({ locked: true }); p.page.pull(); p.slug = 'chez-nadia'; await p.asked[0].answer(403); assert.equal(p.asked.length, 1, 'nothing is asked behind the code');
  p.open(); await wait(); assert.deepEqual(p.asked.map((a) => a.shop), ['mon-etablissement', 'chez-nadia']); await p.asked[1].answer(200, MINE); assert.deepEqual(p.doc, MINE);
});
await ok('the name was already read by someone else: nothing more is asked', async () => {
  const p = page(); p.page.pull(); p.slug = 'chez-nadia'; p.page.pull(); await p.asked[1].answer(200, MINE); await p.asked[0].answer(403); await wait(60); assert.equal(p.asked.length, 2); assert.deepEqual(p.doc, MINE);
});
await ok('an answer about another shop is never written in this one', async () => {
  const p = page({ slug: 'chez-omar' }); p.page.pull(); p.slug = 'chez-nadia'; await p.asked[0].answer(200, OTHER); assert.notDeepEqual(p.doc, OTHER);
});
await ok('a refusal of the shop one is in is not asked again and again', async () => {
  const p = page({ slug: 'chez-nadia' }); p.page.pull(); await p.asked[0].answer(403); await wait(80); assert.equal(p.asked.length, 1);
});
console.log(bad ? `✗ ${bad} failed` : '✓ cloud-doc-late-name'); process.exit(bad ? 1 : 0);
