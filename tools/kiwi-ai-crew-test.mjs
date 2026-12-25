/* Kiwi AI · un salaire a un passé, et qui est parti compte encore dans les mois travaillés.
 *
 *   node tools/kiwi-ai-crew-test.mjs
 *
 * La règle est celle d'Équipe (assets/team/pay-rule.js, assets/team/former.js). Le café d'essai (kiwi-ai/world.mjs), un 24 décembre 2026 :
 * Salma gagnait 3 200 jusqu'en octobre et 3 600 depuis novembre ; Karim, 3 000 par mois, est parti le 12 novembre ; Imane s'en va le
 * 20 décembre sans que personne n'ait encore rouvert Équipe. Les montants attendus sont écrits à la main. */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { chargesOf } from '../functions/api/_reports-money.js';
import { runTool } from '../assets/kiwi-ai/core/tools.mjs';
import { result, wages } from '../assets/kiwi-ai/core/money.mjs';
import { fileData } from '../assets/kiwi-ai/core/files.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';

const L = await localShops({ fresh: true }), M = L.shops.atlas.merchant, get = () => JSON.parse(L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").get(M).data);
const put = (d) => L.db.prepare("UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'team'").run(JSON.stringify(d), M), open = () => openShop(L.env, M, { now: NOW });
const was = get(), gone = (more = {}) => ({ id: 'w_karim', firstName: 'Karim', lastName: 'Bennis', function: 'serveur', contract: 'CDI', baseSalary: 3000, hourlyRate: 0, contractHours: 44, startDate: '2025-01-06', lastDay: '2026-11-12', at: NOW, ...more });
const later = { ...was, former: [gone()], hours: { ...was.hours, w_karim: { '2026-10-05': 7.5, '2026-10-06': 7.5, '2026-11-02': 8, '2026-11-12': 6 } }, members: was.members.map((m) => (m.id === 'w_salma' ? { ...m, payHistory: [{ before: '2026-11', baseSalary: 3200, hourlyRate: 0, contractHours: 44 }] } : m.id === 'w_imane' ? { ...m, lastDay: '2026-12-20', pin: '0000', phone: '0600000000' } : m)) };
const net = (w, id) => { const r = w.rows.find((x) => x.id === id); return r ? r.netCents / 100 : null; };
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

const before = await open(), old = {}; for (const m of ['2026-09', '2026-10', '2026-11', '2026-12']) old[m] = await wages(before, m);
const oldProfit = await result(before, '2026-10-01', '2026-10-31'); put(later); const shop = await open();

await test('une augmentation vaut à partir de son mois, les mois d’avant gardent la leur', async () => {
  assert.equal(net(old['2026-10'], 'w_salma'), 3600); assert.equal(net(await wages(shop, '2026-10'), 'w_salma'), 3200); assert.equal(net(await wages(shop, '2026-09'), 'w_salma'), 3200);
  assert.equal(net(await wages(shop, '2026-11'), 'w_salma'), 3600); assert.equal(net(await wages(shop, '2026-12'), 'w_salma'), 3600); assert.equal(net(await wages(shop, '2026-10'), 'w_nadia'), 7500, 'les autres ne bougent pas');
  assert.equal((await runTool(shop, 'salary', { person: 'Salma' }, 'fr')).facts.net_received, 3600);
  put({ ...later, members: later.members.map((m) => (m.id === 'w_nadia' ? { ...m, baseSalary: 8000, payHistory: [{ before: '2027-01', baseSalary: 7500, hourlyRate: 0, contractHours: 44 }] } : m)) }); const next = await open();
  assert.equal((await runTool(next, 'salary', { person: 'Nadia' }, 'fr')).facts.net_received, 7500, 'une augmentation de janvier n’est pas encore là en décembre'); assert.equal(net(await wages(next, '2027-01'), 'w_nadia'), 8000); put(later);
});
await test('qui est parti garde sa paie jusqu’à son dernier jour, et disparaît ensuite', async () => {
  assert.equal(net(await wages(shop, '2026-10'), 'w_karim'), 3000); assert.equal(net(await wages(shop, '2026-11'), 'w_karim'), 1200, '12 jours sur 30'); assert.equal(net(await wages(shop, '2026-12'), 'w_karim'), null);
  assert.equal(net(await wages(shop, '2026-12'), 'w_imane'), Math.round(3500 * 20 / 31 * 100) / 100, 'un dernier jour passé, que personne n’a encore rangé');
  const T = await shop.team(); assert.ok(!T.members.some((m) => ['w_karim', 'w_imane'].includes(m.id)), 'ils ne sont plus de l’équipe d’aujourd’hui'); assert.deepEqual(T.left.map((m) => m.id).sort(), ['w_imane', 'w_karim']);
  assert.ok(!/0600000000|"pin"|0000"/.test(JSON.stringify(T)), 'jamais un code ni un téléphone');
});
await test('le bulletin d’un mois passé dit la paie et les jours de ce mois-là', async () => {
  const slip = (person, month, end) => fileData(shop, { kind: 'payslip', from: month + '-01', to: month + '-' + end, person }); assert.equal((await slip('w_salma', '2026-10', '31')).hero.value, 3200); assert.equal((await slip('w_salma', '2026-11', '30')).hero.value, 3600);
  const k = await slip('w_karim', '2026-11', '30'); assert.equal(k.hero.value, 1200); assert.equal(k.hero.note, 'Karim Bennis'); await assert.rejects(slip('w_karim', '2026-12', '31'), (e) => e.code === 'no-salary-entered');
  assert.equal((await fileData(shop, { kind: 'payslip', from: '2026-10-01', to: '2026-10-31' })).slips.length, was.members.length + 1, 'toute l’équipe d’octobre, celui qui est parti compris');
  const f = await runTool(shop, 'file', { kind: 'payslip', person: 'Karim', period: '2026-10' }, 'fr'); assert.equal(f.facts.net_to_pay, 3000);
});
await test('on peut encore demander ses ventes et ses heures par son nom ; celle d’ici passe d’abord', async () => {
  const t = await runTool(shop, 'team', { person: 'Karim', period: '2026-10' }, 'fr'); assert.equal(t.facts.people[0].name, 'Karim Bennis'); assert.equal(t.facts.people[0].hours, 15); assert.equal(t.facts.people[0].monthly_pay_net, 3000);
  assert.equal((await runTool(shop, 'sales', { seller: 'Karim', period: '2026-10' }, 'fr')).facts.seller, 'Karim Bennis');
  assert.ok((await words(shop)).card.team.includes('Karim Bennis')); const month = await runTool(shop, 'team', { period: '2026-10' }, 'fr'), week = await runTool(shop, 'team', { period: 'this_week' }, 'fr'); assert.ok(month.facts.people.some((x) => x.name === 'Karim Bennis')); assert.ok(!week.facts.people.some((x) => x.name === 'Karim Bennis'));
  put({ ...later, former: [gone({ firstName: 'Salma', lastName: 'Alaoui' })] }); const twin = await open(), s = await runTool(twin, 'salary', { person: 'Salma' }, 'fr'); assert.equal(s.facts.person, 'Salma Idrissi'); assert.ok(!(await words(twin)).card.team.includes('Salma Alaoui'), 'deux Salma : « Salma » reste celle d’ici');
  assert.equal((await runTool(twin, 'salary', { person: 'Salma Alaoui' }, 'fr')).facts.net_received, 3000, 'avec son nom entier, on la trouve'); put(later);
});
await test('le résultat du mois compte la même équipe que les Rapports', async () => {
  for (const [a, b] of [['2026-10-01', '2026-10-31'], ['2026-11-01', '2026-11-30'], ['2026-10-01', '2026-11-30'], ['2026-11-09', '2026-11-15']]) { const r = await result(shop, a, b), R = await chargesOf(L.env, [{ merchant: M, buckets: [M] }], a, b); assert.ok(Math.abs(r.staff - R.staff) <= 2, `${a} ${b} : ${r.staff} au lieu de ${R.staff}`); }
  const r = await result(shop, '2026-10-01', '2026-10-31'); assert.equal(Math.round(r.staff - oldProfit.staff), (3000 - 400) * 100, 'Karim en plus, 400 de moins pour Salma');
});
await test('les salaires ne comptent pas avant la première vente', async () => {
  const a = await result(shop, '2025-10-01', '2025-11-30'), b = await result(shop, '2025-11-01', '2025-11-30'); assert.equal(a.staff, b.staff); assert.equal(Math.round(a.extra), Math.round(b.extra)); assert.ok(b.staff > 0);
});
await test('sans passé ni départ, aucun chiffre ne bouge', async () => {
  put(was); const s = await open(), T = await s.team(); assert.deepEqual(T.left, []); for (const m of Object.keys(old)) assert.deepEqual(await wages(s, m), old[m]); assert.ok(T.members.every((x) => !('past' in x) && !('last' in x)));
});
console.log(`${n} groupes, tout est juste.`);
