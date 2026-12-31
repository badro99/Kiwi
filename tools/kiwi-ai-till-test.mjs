/* Kiwi AI · la caisse d'hier, ce qui dort au garde-manger, et les questions entières qui n'héritent de rien.
 * « Est-ce que la caisse était juste hier ? » recevait les ventes d'hier ; « qu'est-ce qui dort ? » recevait la liste à commander ;
 * « mon meilleur jour de la semaine ? » posée après une question de marge devenait une comparaison de marges.
 *
 *   node tools/kiwi-ai-till-test.mjs */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { compose } from '../assets/kiwi-ai/core/brain.mjs';
import { closing, counting } from '../assets/kiwi-ai/core/till.mjs';

const L = await localShops({ fresh: true }), m = L.shops.atlas.merchant, OWNER = { owner: true }, LANGS = ['fr', 'en', 'ar', 'dj', 'az'], open = () => openShop(L.env, m, { now: NOW }), ask = async (name, args) => lookup(await open(), name, args, 'fr', OWNER);
const W = { items: ['Tajine kefta', 'Café noir'], cats: ['Boissons'], stock: ['Lait', 'Poulet entier'], suppliers: ['Volailles Atlas'], clients: [], team: ['Karim Berrada'], regime: 'is', today: '2026-12-24' };
const read = (q, prev = null) => { const u = understand(q, W, prev), k = u.calls[0] || { args: {} }; return { name: k.name, args: k.args, focus: u.focus || null, sure: u.sure, calls: u.calls, lang: u.lang }; };
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); }, clean = (t) => assert.ok(t.length > 15 && !/undefined|NaN|null|\[object|−\s?0/.test(t), t), drawer = (day) => ({ what: 'drawer', day });

await test('« la caisse était juste hier ? » est comprise dans les cinq écritures', () => {
  for (const q of ['est-ce que la caisse était juste hier ?', 'il manquait combien dans la caisse hier ?', 'écart de caisse hier', 'was the till right yesterday?', 'واش الصندوق كان مضبوط البارح؟', 'شحال ناقص ف الصندوق البارح؟', 'wach la caisse kant m9adda lbar7 ?', 'à quelle heure la caisse a fermé hier ?']) { const r = read(q); assert.deepEqual([r.name, r.args.what, r.args.day, r.sure], ['shop_info', 'drawer', 'yesterday', true], q); }
  for (const q of ['qui a fermé la caisse hier ?', 'شكون سد الصندوق البارح؟']) assert.deepEqual([read(q).args.day, read(q).focus], ['yesterday', 'till_who'], q);
  assert.equal(read('la caisse est juste ?').args.day, 'last');
  /* ce que le tiroir devrait contenir, le mode d'emploi et la panne ne changent pas */
  for (const q of ['combien j’ai en caisse ?', 'combien il doit y avoir en caisse ?']) assert.deepEqual([read(q).args.what, read(q).args.day], ['drawer', undefined], q);
  assert.equal(read('comment fermer la caisse ?').name, 'how_to'); assert.notEqual(read('la caisse ne marche pas').args.what, 'drawer');
});
await test('un jour fermé : compté, manquant, en trop, et par qui', async () => {
  const of = async (day) => (await ask('shop_info', drawer(day))).facts, ok = await of('yesterday'), less = await of('2026-12-19'), more = await of('2026-12-22');
  assert.ok(ok.counted > 0 && ok.missing == null && ok.over == null && /Nadia/.test(ok.closed_by) && ok.closed_at === '23:24'); assert.equal(less.missing, 20); assert.equal(more.over, 10);
  for (const f of [ok, less, more]) for (const l of LANGS) for (const who of [undefined, 'till_who']) clean(compose('shop_info', { facts: f }, l, who));
  const fr = (f) => compose('shop_info', { facts: f }, 'fr'); assert.match(fr(ok), /était juste hier/); assert.match(fr(less), /manquait \*\*20\s/); assert.match(fr(more), /\*\*10\s\S+ de trop/); assert.equal((await of('last')).till_day, '2026-12-23');
  assert.deepEqual([counting('2026-12-31', '01:00'), counting('2026-12-30', '23:24')], ['2027-01-01', '2026-12-30']);
  assert.match(fr(await of('2026-12-01')), /huit derniers jours/); assert.match(compose('shop_info', { facts: await of('today') }, 'fr', 'till_who'), /pas encore fermée/);
});
await test('personne n’a compté, deux tiroirs qui se compensent, une passation : jamais « juste »', async () => {
  const S = await open(), at = NOW - 864e5, card = (x) => x, e = (terminal, type, h, o = {}) => ({ terminal_id: terminal, session_id: terminal + 's', event_type: type, occurred_ts: at + h * 36e5, ...o }), say = async (D) => { const r = await closing(S, D, '2026-12-23', 'fr', card); for (const l of LANGS) clean(compose('shop_info', { facts: r.facts }, l)); return { ...r, text: compose('shop_info', { facts: r.facts }, 'fr') }; };
  const blind = await say([e('a', 'open', 0), e('a', 'close', 6, { counted_cents: null, gap_cents: 0 })]); assert.equal(blind.facts.not_counted, 1); assert.equal(blind.card, null); assert.match(blind.text, /sans être comptée/);
  const both = await say([e('a', 'open', 0), e('b', 'open', 0), e('a', 'close', 6, { counted_cents: 1e5, gap_cents: -5000 }), e('b', 'close', 6, { counted_cents: 1e5, gap_cents: 5000 })]); assert.deepEqual([both.facts.missing, both.facts.over, both.facts.counted], [50, 50, 2000]); assert.match(both.text, /n’étaient pas justes/); assert.deepEqual(both.card.rows, []);
  const hand = await say([e('a', 'open', 0), e('a', 'handover', 3, { counted_cents: 8e4, gap_cents: -3000 }), e('a', 'close', 6, { counted_cents: 1e5, gap_cents: 0 })]); assert.equal(hand.facts.missing, 30); assert.match(hand.text, /manquait/);
  const still = await say([e('a', 'open', 0)]); assert.equal(still.facts.still_open, 1); assert.match(still.text, /pas encore été fermée/); assert.match((await say([])).text, /Aucune caisse/);
});
await test('ce qui dort au garde-manger : plus d’un mois d’avance, jamais la liste à commander', async () => {
  const r = await ask('stock', { what: 'dead' }), f = r.facts; assert.ok(f.long_in_stock && f.to_order == null); assert.ok(f.long_in_stock.every((x) => x.days_left > 30)); assert.ok(f.worth_beyond_a_month >= 0); assert.ok(!f.long_in_stock.length || r.card.pantry && r.card.total === f.worth_beyond_a_month);
  for (const l of LANGS) { clean(compose('stock', r, l)); for (const o of [{ long_in_stock: [], worth_beyond_a_month: 0, in_no_recipe: 0 }, { long_in_stock: [], worth_beyond_a_month: 0, in_no_recipe: 2 }, { sleeping_unknown: 'x', most_money_in: [{ name: 'Huile', worth: 900 }] }, { sleeping_unknown: 'x', most_money_in: [] }]) clean(compose('stock', { facts: o }, l)); }
  assert.match(compose('stock', { facts: { sleeping_unknown: 'x', most_money_in: [] } }, 'fr'), /pas encore dire/);
});
await test('une question entière n’hérite pas de celle d’avant', () => {
  const after = (first, q) => { const p = read(first); return read(q, { calls: p.calls, focus: p.focus, lang: p.lang }); };
  assert.deepEqual([after('شحال ربحت هاد الشهر؟', 'شنو احسن نهار ف السيمانة؟').name, after('شحال ربحت هاد الشهر؟', 'شنو احسن نهار ف السيمانة؟').args.by], ['sales', 'weekday']);
  const peak = after('combien de commandes à emporter aujourd’hui ?', 'quelle est mon heure de pointe ?'); assert.deepEqual([peak.args.by, peak.args.period, peak.sure], ['hour', 'last_30_days', true]);
  for (const q of ['which day was my best this month?', 'quel jour a été le meilleur ce mois-ci ?', 'اشمن نهار كان احسن هاد الشهر؟']) assert.deepEqual([after('combien Glovo me prend ?', q).args.by, read(q).args.by, read(q).focus], ['day', 'day', 'best'], q);
  assert.equal(read('quel jour de la semaine a été le meilleur ce mois-ci ?').args.by, 'weekday');
  assert.equal(after('combien hier ?', 'et ce mois-ci ?').args.period, 'this_month');
});
await test('« quels plats se vendent ensemble ? » n’est pas un classement ; « tatsalli » est du stock', () => { for (const q of ['quels plats se vendent ensemble ?', 'which dishes sell together?']) assert.equal(read(q).sure, false, q); assert.equal(read('quels plats se vendent le mieux ?').sure, true); assert.deepEqual([read('wach kayn chi haja tatsalli ?').name, read('wach kayn chi haja tatsalli ?').args.what], ['stock', 'low']); });
console.log(`la caisse, le garde-manger, les suites : ${n} groupes, tout est juste.`); process.exit(0);
