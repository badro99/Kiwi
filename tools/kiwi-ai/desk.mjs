/* Kiwi AI · le guichet des tests : une phrase tapée, la lecture, la vraie recherche, la phrase rendue.
 * Rien ne passe par l'IA. `ask` pose une question, `chain` une conversation (chaque question lue avec
 * la précédente, comme à l'écran). */
import assert from 'node:assert/strict';
import { localShops } from './shop-local.mjs';
import { NOW } from './world.mjs';
import { openShop } from '../../functions/api/agent/_shop-data.js';
import { lookup } from '../../functions/api/agent/_door.js';
import { understand } from '../../assets/kiwi-ai/core/intent.mjs';
import { words } from '../../assets/kiwi-ai/core/known.mjs';
import { answer } from '../../assets/kiwi-ai/core/brain.mjs';

export async function desk(shops = ['atlas', 'nour']) {
  const L = await localShops(), OWNER = { owner: true }, S = {}, W = {}; let n = 0;
  for (const k of shops) { S[k] = await openShop(L.env, L.shops[k].merchant, { now: NOW }); W[k] = (await words(S[k])).card; }
  const read = (k, q, prev) => understand(q, W[k], prev);
  const ask = async (k, q, prev) => {
    const U = read(k, q, prev); assert.ok(U.sure, `pas sûr : ${q} ${JSON.stringify({ conf: U.conf, calls: U.calls, odd: U.odd })}`);
    const r = await answer(U, (calls, l) => Promise.all(calls.map((c) => lookup(S[k], c.name, c.args, l, OWNER)))); assert.ok(!/undefined|NaN|\[object/.test(r.text), r.text); assert.ok(r.text, `rien à dire : ${q}`);
    const p = r.parts[0] && r.parts[0].r; return { U, ...r, p, card: p && p.card, call: U.calls[0] };
  };
  const chain = async (k, ...Q) => { const out = []; let prev = null; for (const q of Q) { const r = await ask(k, q, prev); out.push(r); if (r.memory) prev = r.memory; } return out; };
  const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };
  return { L, S, W, read, ask, chain, test, done: () => console.log(`\n${n} groupes, tout est juste.`) };
}
