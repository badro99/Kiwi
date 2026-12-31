/* Kiwi AI · le meilleur jour de la semaine, le meilleur canal, et la liste de demain.
 * « Mon meilleur jour de la semaine » donnait la date du record ; « quel canal rapporte le plus » donnait le total sans les canaux ;
 * et demain, l'assistant comptait ses plats à part de « Demain, préparez » sur l'accueil.
 *
 *   node tools/kiwi-ai-weekday-test.mjs */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { say } from '../assets/kiwi-ai/core/say.mjs';

const L = await localShops({ fresh: true }), m = L.shops.atlas.merchant, OWNER = { owner: true }, LANGS = ['fr', 'en', 'ar', 'dj', 'az'], open = () => openShop(L.env, m, { now: NOW });
const W = (await words(await open())).card, read = (q) => understand(q, W, null), ask = async (name, args) => lookup(await open(), name, args, 'fr', OWNER);
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

await test('le jour de la semaine, le plus fort comme le plus calme, sur trois mois', () => {
  for (const q of ['quel est mon meilleur jour de la semaine ?', 'le jour le plus calme de la semaine ?', 'quel est le jour le plus faible de la semaine ?', 'what is my best day of the week?', 'what is my worst day of the week?', 'quietest day of the week?', 'احسن يوم في الاسبوع', 'a7sen nhar f simana'])
    { const u = read(q); assert.deepEqual([u.calls, u.focus, u.sure], [[{ name: 'sales', args: { period: 'last_3_months', by: 'weekday' } }], 'weekday', true], q); }
  assert.equal(read('meilleur jour de la semaine en novembre').calls[0].args.period, '2026-11');
});
await test('ce qui demande autre chose garde sa réponse', () => {
  const at = (q) => read(q).calls[0].args; assert.deepEqual(at('quel est mon meilleur jour ?'), { period: 'all', by: 'day' }); assert.deepEqual(at('mon meilleur jour cette semaine ?'), { period: 'this_week', by: 'weekday' });
  assert.equal(at('quelles sont mes ventes de la semaine ?').by, undefined); assert.equal(at('la meilleure vente de la semaine ?').by, 'item');
});
await test('« quel canal rapporte le plus » met les canaux côte à côte', async () => {
  for (const q of ['quel canal rapporte le plus ce mois-ci ?', 'which channel brings the most this month?', 'mon meilleur canal ?', 'اي قناة تبيع اكثر هذا الشهر؟']) { const u = read(q); assert.deepEqual([u.calls[0].name, u.calls[0].args.by, u.calls[0].args.period, u.sure], ['sales', 'channel', 'this_month', true], q); }
  assert.notEqual(read('combien sur Glovo ce mois-ci ?').calls[0].args.by, 'method'); const f = (await ask('sales', { period: 'this_month', by: 'channel' })).facts; assert.ok(f.rows.length > 1); assert.ok(f.rows[0].amount >= f.rows[1].amount);
});
await test('demain : la liste rangée pour l’accueil, plat pour plat', async () => {
  const put = (d) => L.db.prepare("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'sales-forecast', ?, 1, ?)").run(m, JSON.stringify(d), NOW), items = [['Tajine de midi', 31], ['Café noir', 22], ['Thé à la menthe', 19], ['Soda', 9]].map(([name, qty]) => ({ name, qty, lo: qty - 3, hi: qty + 3 })), doc = { ready: true, day: '2026-12-25', to: '2026-12-25', items };
  const own = (await ask('forecast', {})).facts.likely_best_sellers; assert.ok(own.length > 2 && own[0].item !== 'Tajine de midi');
  put(doc); const a = await ask('forecast', {}); assert.deepEqual(a.facts.likely_best_sellers, items.map((x) => ({ item: x.name, about: x.qty }))); for (const l of LANGS) { const t = say('forecast', a, l); assert.ok(t.includes('Tajine de midi') && t.includes('31') && !/undefined|NaN/.test(t), `${l} : ${t}`); }
  /* un autre jour, une liste d'hier, plusieurs jours à la fois ou rien de prêt : son propre compte */
  for (const d of [{ ...doc, day: '2026-12-24', to: '2026-12-24' }, { ...doc, to: '2026-12-31' }, { ...doc, ready: false }, { ...doc, items: null }]) { put(d); assert.deepEqual((await ask('forecast', {})).facts.likely_best_sellers, own, JSON.stringify(d).slice(0, 80)); }
  put(doc); const wide = (await ask('forecast', { period: 'next_week' })).facts.likely_best_sellers; assert.ok(!wide || wide[0].item !== 'Tajine de midi');
});
console.log(`jour, canal, demain : ${n} groupes, tout est juste.`); process.exit(0);
