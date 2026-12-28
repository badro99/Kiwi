/* Kiwi AI · ce qui se passe maintenant (core/shop.mjs, say/live.mjs) : quelqu'un travaille-t-il ce jour-là, combien de tables sont assises ;
 * et les questions qu'on ajoute après un salaire ou un article qui dort. Dans les cinq écritures, et pour un gérant sans les montants.
 *
 *   node tools/kiwi-ai-live-test.mjs */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { runTool } from '../assets/kiwi-ai/core/tools.mjs';
import { say } from '../assets/kiwi-ai/core/say.mjs';

const L = await localShops({ fresh: true }), A = L.shops.atlas.merchant, N = L.shops.nour.merchant, open = (m = A) => openShop(L.env, m, { now: NOW }), LANGS = ['fr', 'en', 'ar', 'dj', 'az'];
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const run = async (name, args, m) => runTool(await open(m), name, args, 'fr'), told = (name, r) => LANGS.map((l) => { const t = say(name, r, l).replace(/[\u202f\u00a0]/g, ' '); assert.ok(t && !/undefined|NaN|\[object/.test(t), `${l} · ${name} : ${t}`); return t; });
const sit = (no, minutes, total, o = {}) => { const id = 'tsx-' + no, at = NOW - minutes * 6e4; L.db.prepare("INSERT INTO table_sessions(id,merchant,mode,table_no,status,opened_ts,seen_ts) VALUES(?,?,?,?,?,?,?)").run(id, A, o.mode || 'table', no, o.status || 'open', at, NOW); if (total) L.db.prepare("INSERT INTO orders(id,merchant,number,mode,table_no,total,lines,status,created_ts,updated_ts,session_id,cancel_ts) VALUES(?,?,?,'table',?,?,'[]','accepted',?,?,?,?)").run('ord-' + no, A, 900 + Number(no.replace(/\D/g, '')), no, total, at, NOW, id, o.cancelled ? NOW : null); };

await test('aucune table, puis quatre : les fermées, les retraits, les oubliées et les commandes annulées ne comptent pas', async () => {
  const none = await run('shop_info', { what: 'tables' }); assert.equal(none.facts.tables_occupied, 0); assert.equal(none.card, null); assert.match(told('shop_info', none)[0], /Aucune table/);
  sit('4', 95, 312); sit('7', 41, 168); sit('12', 22, 96, { cancelled: true }); sit('T2', 9, 0); sit('9', 30, 500, { status: 'closed' }); sit('88', 20, 70, { mode: 'takeout' }); sit('30', 60 * 30, 900);
  const r = await run('shop_info', { what: 'tables' }); assert.equal(r.facts.tables_occupied, 4); assert.equal(r.facts.ordered_so_far, 480); assert.deepEqual(r.card.tables.map((t) => [t.table, t.ordered]), [['4', 312], ['7', 168], ['12', 0], ['T2', 0]]);
  const [fr, en] = told('shop_info', r); assert.match(fr, /\*\*4 tables\*\* occupées.*480 MAD.*la 4, depuis 10 h 07 \(1 h 35\)/); assert.match(en, /\*\*4 tables\*\*.*480 MAD/);
});
await test('un gérant voit les tables et qui travaille, jamais ce que les tables ont commandé', async () => {
  const boss = { owner: false, may: async () => true }, r = await lookup(await open(), 'shop_info', { what: 'tables' }, 'fr', boss), all = JSON.stringify(r); assert.equal(r.facts.tables_occupied, 4); assert.equal(r.card.tables.length, 4); assert.ok(!/ordered|312|480/.test(all), all); told('shop_info', r);
  const p = await lookup(await open(), 'shop_info', { what: 'on_shift', person: 'Youssef', day: 'today' }, 'fr', boss); assert.match(told('shop_info', p)[0], /Youssef Amrani\*\* : \*\*de 15 h 30 à 23 h\*\*/); const y = await lookup(await open(), 'shop_info', { what: 'on_shift', day: '2026-12-19' }, 'fr', boss); assert.match(told('shop_info', y)[0], /5 personnes/);
});
await test('une personne, aujourd’hui, un jour passé, un jour à venir', async () => {
  const at = async (person, day) => told('shop_info', await run('shop_info', { what: 'on_shift', person, ...(day ? { day } : {}) }))[0]; assert.match(await at('Salma'), /Salma Idrissi\*\* travaille en ce moment, depuis 7 h 46/); assert.match(await at('Fatima'), /en pause/); assert.match(await at('Imane'), /ne travaille pas aujourd’hui/);
  assert.match(await at('Imane', '2026-12-19'), /était là samedi 19 décembre.*14 h 29/); assert.match(await at('Imane', '2026-12-26'), /planning/); const who = await run('shop_info', { what: 'on_shift', person: 'Hassan' }); assert.equal(who.ask, 'person-unknown'); assert.match(told('shop_info', who)[0], /Hassan/);
  const empty = await run('salary', { person: 'Salma' }, N); assert.match(told('salary', empty)[0], /Personne n’est encore inscrit/, 'une boutique sans équipe : pas une liste vide');
});
await test('« et deux ? », « et si je l’augmente de 500 ? »', async () => {
  const one = await run('salary', { net: 4000, hire: true }), two = await run('salary', { net: 4000, hire: true, people: 2 }), t1 = one.facts.total_cost_per_month; assert.ok(Math.abs(two.facts.total_for_all_per_month - 2 * t1) < 0.02); assert.ok(Math.abs(two.card.cost - (two.card.net + two.card.cnss + two.card.amo + two.card.ir + two.card.employer)) < 0.02, 'les parts font le total'); assert.match(told('salary', two)[0], /2 postes/);
  const a = one.facts.can_the_shop_afford_it, b = two.facts.can_the_shop_afford_it; assert.ok(Math.abs(a.after_hiring - b.after_hiring - t1) <= 1); const r = await run('salary', { person: 'Nadia', raise: 500 }); assert.equal(r.facts.net_received, 8000); assert.ok(r.facts.raise_costs_you_per_month > 500); assert.match(told('salary', r)[0], /500 MAD de plus.*8 000 MAD net/);
});
await test('« −30 % sur ce qui ne se vend pas » : ce qui dort, et rien d’autre', async () => {
  const dead = (await run('stock', { what: 'dead' }, N)).facts.sleeping.map((x) => x.item); for (const q of ['ce qui ne se vend pas', 'les invendus', 'what is not selling', 'اللي ما كيتباعش']) { const r = await run('change', { kind: 'promo', items: [q], percent: -30 }, N); assert.deepEqual(r.card.rows.map((x) => x.name).sort(), [...dead].sort(), q); }
  /* Cette liste est au patron (stock · dead) : un gérant qui a le droit de changer les prix ne l'obtient pas par une promo. Un article nommé, oui. */
  const boss = { owner: false, may: async () => true }; for (const q of ['ce qui ne se vend pas', 'les invendus', 'what is not selling']) for (const kind of ['promo', 'price', 'hide']) assert.equal((await lookup(await open(N), 'change', { kind, items: [q], percent: -30 }, 'fr', boss)).ask, 'owner-only', `${kind} · ${q}`);
  assert.equal((await lookup(await open(N), 'change', { kind: 'promo', items: ['Robe Sofia'], percent: -30 }, 'fr', boss)).card.rows.length, 1); assert.equal((await lookup(await open(N), 'change', { kind: 'promo', items: ['ce qui ne se vend pas'], percent: -30 }, 'fr', { owner: true })).card.rows.length, dead.length);
  const idle = await run('item', { item: 'blazer ivoire', price: 250 }, N); assert.match(told('item', idle)[0], /ne s’est pas vendu/); assert.ok(!/1 700|%/.test(told('item', idle)[0])); const near = await run('stock', { item: 'tajine kefta' }); assert.equal(near.ask, 'ingredient-unknown'); assert.ok(near.info.near.includes('Kefta grillée')); told('stock', near);
});
console.log(`maintenant : ${n} groupes, tout est juste.`); process.exit(0);
