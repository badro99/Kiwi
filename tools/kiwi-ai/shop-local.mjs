/* Kiwi AI · une boutique d'essai ouverte directement sur sqlite, sans serveur : les recherches se testent en une seconde.
 *   const { shop, T } = await localShop('atlas');   shop : _shop-data.js ; T : le corrigé (truths.mjs) */
import './clock.mjs';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { atlas, nour, seed, NOW } from './world.mjs';
import { openShop } from '../../functions/api/agent/_shop-data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export function d1(sqlite) {
  const st = (sql, args = []) => ({ bind: (...a) => st(sql, a), first: async (c) => { const r = sqlite.prepare(sql).get(...args) || null; return r && c ? r[c] : r; }, all: async () => ({ results: sqlite.prepare(sql).all(...args), success: true, meta: {} }),
    run: async () => { const r = sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; }, __all: () => ({ results: /^\s*(SELECT|WITH)/i.test(sql) ? sqlite.prepare(sql).all(...args) : (sqlite.prepare(sql).run(...args), []) }) });
  return { prepare: (sql) => st(sql), batch: async (l) => l.map((s) => s.__all()), exec: async (s) => { sqlite.exec(s); } };
}
let made = null;
/* fresh : une base neuve, pour un essai qui écrit. */
export async function localShops({ fresh = false } = {}) {
  if (made && !fresh) return made;
  const db = new DatabaseSync(':memory:'), out = {};
  db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  for (const make of [atlas, nour]) {
    const s = make(), id = 'acc-' + s.key;
    db.prepare("INSERT INTO accounts(id,email,business,salt,hash,created_ts,status) VALUES(?,?,?,'s','h',?,'active')").run(id, s.key + '@kiwi-ai.test', s.name, NOW);
    seed(db, s, id, NOW); out[s.key] = s;
  }
  const all = { db, env: { DB: d1(db) }, shops: out }; if (!fresh) made = all; return all;
}
export async function localShop(key) { const L = await localShops(); return { env: L.env, db: L.db, shop: await openShop(L.env, L.shops[key].merchant, { now: NOW }) }; }
