/* Kiwi AI · « combien il me reste » dit le chiffre de la page Marges, et chez qui part l'argent.
 * L'assistant oubliait ce que prennent les plateformes, la carte et les emballages, que Marges retire (42 000 MAD d'écart sur un mois) ;
 * « mon plus gros fournisseur ? » recevait les hausses de prix, « chez qui je dépense le plus ? » les meilleurs clients.
 *
 *   node tools/kiwi-ai-left-test.mjs */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { lead } from '../assets/kiwi-ai/core/lead.mjs';
import Charges from '../assets/charges-engine.js';

const L = await localShops({ fresh: true }), m = L.shops.atlas.merchant, OWNER = { owner: true }, LANGS = ['fr', 'en', 'ar', 'dj', 'az'], open = () => openShop(L.env, m, { now: NOW });
const W = (await words(await open())).card, read = (q) => understand(q, W, null), ask = async (name, args) => lookup(await open(), name, args, 'fr', OWNER), profit = async (a = {}) => (await ask('profit', { period: '2026-11', ...a })).facts, near = (a, b, d = 1, t = '') => assert.ok(Math.abs(a - b) <= d, `${t} ${a} / ${b}`), N = (t) => t.replace(/[\u202f\u00a0\u2066-\u2069]/g, ' ');
const plain = JSON.parse(L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'charges'").get(m).data), put = (f, d) => L.db.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(m, f, JSON.stringify(d), NOW), of = (f, name) => (f.costs.find((x) => x.name === name) || {}).amount || 0;
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

/* Novembre, vente par vente, par la règle de Marges : ce que le regroupement par canal doit retrouver. */
const from = Date.parse('2026-11-01T05:00:00+01:00'), to = Date.parse('2026-12-01T05:00:00+01:00'), sales = L.db.prepare("SELECT * FROM sales WHERE merchant = ? AND ts >= ? AND ts < ? AND amount > 0 AND void_ts IS NULL AND channel <> 'refund'").all(m, from, to).map((s) => ({ ...s, parts: s.payment_parts ? JSON.parse(s.payment_parts).map((p) => ({ method: p.method, amountCents: p.amountCents ?? p.amount_cents ?? Math.round(p.amount * 100) })) : null, rows: JSON.parse(s.lines || '[]').map((l) => ({ itemId: l.i, qty: l.q })) }));
const oneByOne = (doc) => { const d = Charges.normalize(doc); let com = 0, pack = 0; for (const s of sales) { const c = Charges.commissionOf(d, s), k = Charges.packagingOf(d, s, s.rows); com += c.method + c.channel; pack += k.order + k.items; } return { com, pack }; };
const RATES = { ...plain, commissions: { channels: { glovo: 25 }, methods: { card: 1.5 }, fees: { glovo: 2 } }, packaging: { channels: { takeaway: 1.5, glovo: 3 }, items: { b_cafe: 0.4 } } }, before = await profit();

await test('sans aucun taux réglé, rien ne change', () => { assert.equal(of(before, 'commissions'), 0); assert.ok(sales.length > 500); });
await test('commissions et emballages : la règle de Marges, à moins d’un dirham', async () => {
  put('charges', RATES); const f = await profit(), want = oneByOne(RATES); assert.ok(want.com > 1000 && want.pack > 500);
  near(of(f, 'commissions'), want.com, 1, 'commissions'); near(of(f, 'packaging'), want.pack, 1, 'emballages');
  /* les achats d'emballages, déjà comptés vente par vente, ne se retirent pas une deuxième fois */
  near(before.result_before_income_tax - f.result_before_income_tax, want.com + want.pack - of(before, 'packaging'), 2, 'le reste'); near(f.sales_without_vat - f.cost_of_goods - f.total_costs_besides_goods, f.result_before_income_tax, 0.05, 'la somme');
  assert.equal(f.gross_margin_pct, before.gross_margin_pct); assert.ok(f.break_even_sales_per_day_with_vat > before.break_even_sales_per_day_with_vat, 'il faut vendre plus');
});
await test('« delivery » couvre déjà Glovo : un article n’est compté qu’une fois', async () => { const doc = { ...plain, packaging: { channels: {}, items: { b_cafe: 1, p_msemen: 2 } } }; put('charges', doc); near(of(await profit(), 'packaging'), oneByOne(doc).pack, 1); });
await test('les emballages comptés au stock, au prix d’achat de chacun', async () => {
  put('charges', plain); const costs = JSON.parse((L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'costs'").get(m) || {}).data || '{}'); put('costs', { ...costs, packaging: { on: true, channels: { takeaway: [{ a: 'sac', q: 1 }] }, byItem: { b_cafe: [{ a: 'gobelet', q: 1 }] }, art: { sac: { n: 'Sac', c: 0.8 }, gobelet: { n: 'Gobelet', c: 0.5 } } } });
  const out = sales.filter((s) => Charges.leavesShop(s.channel)), want = out.filter((s) => s.channel === 'takeaway').length * 0.8 + out.reduce((t, s) => t + s.rows.filter((r) => r.itemId === 'b_cafe').reduce((x, r) => x + r.qty, 0), 0) * 0.5; near(of(await profit(), 'packaging'), want, 1); put('costs', costs);
});
await test('quelques jours seulement : leur part des commissions, pas celle du mois', async () => { put('charges', RATES); const f = await profit({ period: '2026-11:sundays' }); assert.equal(f.only_these_days, 5); const all = await profit(); assert.ok(of(f, 'commissions') > 0 && of(f, 'commissions') < of(all, 'commissions') / 3); });
await test('« combien Glovo me prend ? » : le montant, et qui le prend', async () => {
  for (const q of ['combien je paie de commissions ?', 'combien Glovo me prend ?', 'how much commission do I pay Glovo?', 'combien de frais de carte ?', 'شحال كياخد كلوفو؟']) { const u = read(q); assert.deepEqual([u.calls, u.focus, u.sure], [[{ name: 'profit', args: { period: 'last_month', cost: 'commissions' } }], 'fees', true], q); }
  assert.equal(read('est-ce que Glovo vaut le coup avec 30 % de commission ?').focus, 'delivery_decide');
  put('charges', RATES); const r = await ask('profit', { period: '2026-11', cost: 'commissions' }), G = r.facts.commissions; assert.equal(G[0].name, 'glovo'); near(G.reduce((t, x) => t + x.amount, 0), of(r.facts, 'commissions'), 0.05);
  for (const l of LANGS) { const t = N(lead('profit', r, 'fees', l).text); assert.ok(!/undefined|NaN|\[object/.test(t) && t.includes('Glovo'), t); assert.ok(t.replace(/[ ,.]/g, '').includes(String(Math.round(of(r.facts, 'commissions')))), t); }
  /* « combien Glovo me prend ? » : la part de Glovo d'abord, le total ensuite ; une plateforme sans taux le dit */
  assert.deepEqual(read('combien Glovo me prend ?').about, { app: 'glovo' }); for (const l of LANGS) { const t = N(lead('profit', r, 'fees', l, { app: 'glovo' }).text).replace(/[ ,.]/g, ''), at = [G[0].amount, of(r.facts, 'commissions')].map((x) => t.indexOf(String(Math.round(x)))); assert.ok(at[0] > 0 && at[1] > at[0], `${l} : ${t}`); assert.ok(/Yassir/.test(lead('profit', r, 'fees', l, { app: 'yassir' }).text)); }
  put('charges', { ...RATES, commissions: { channels: {}, methods: { transfer: 1, wallet: 1 }, fees: {} } }); L.db.prepare("UPDATE sales SET method = 'wallet' WHERE merchant = ? AND method = 'card' AND rowid % 9 = 0").run(m); L.db.prepare("UPDATE sales SET method = 'transfer' WHERE merchant = ? AND method = 'card' AND rowid % 9 = 1").run(m); assert.deepEqual((await profit({ cost: 'commissions' })).commissions.map((x) => x.name), ['transfer'], '« Autre » et virement : une ligne');
  put('charges', plain); const z = await ask('profit', { period: '2026-11', cost: 'commissions' }); for (const l of LANGS) { const t = lead('profit', z, 'fees', l).text; assert.ok(t.length > 40 && !/(?<![a-z0-9])\d+(?![a-z0-9])/.test(t), `aucun taux : on le dit, pas « 0 » (${t})`); }
});
await test('le plus gros fournisseur est celui à qui on a le plus payé', async () => {
  for (const q of ['quel est mon plus gros fournisseur ?', 'who is my biggest supplier?', 'chez qui je dépense le plus ?', 'quels sont mes fournisseurs les plus chers ?', 'mes principaux fournisseurs', 'شكون اكبر مورد عندي؟', 'chkoun akbar fournisseur 3ndi ?']) { const u = read(q); assert.deepEqual([u.calls, u.focus, u.sure], [[{ name: 'expenses', args: { period: 'last_3_months', by: 'supplier' } }], 'houses', true], q); }
  for (const [q, tool] of [['quel fournisseur a augmenté ses prix ?', 'supplier_prices'], ['à qui je dois le plus ?', 'owed'], ['qui dépense le plus ?', 'customers']]) assert.equal(read(q).calls[0].name, tool, q);
  const r = await ask('expenses', { period: 'last_3_months', by: 'supplier' }), by = new Map(); for (const e of await (await open()).spent('2026-09-01', '2026-11-30')) if (e.supplier) by.set(e.supplier, (by.get(e.supplier) || 0) + (e.cents ?? e.amountCents)); const [who, c] = [...by].sort((a, b) => b[1] - a[1])[0];
  assert.deepEqual([r.card.rows[0].name, r.card.rows[0].value], [who, c / 100]); for (const l of LANGS) { const t = N(lead('expenses', r, 'houses', l).text); assert.ok(t.includes(who) && t.replace(/[ ,.]/g, '').includes(String(Math.round(c / 100))) && !/undefined|NaN/.test(t), t); }
});
await test('un loyer prévu, aucune facture : pas de carte « 0 MAD » sous « 14 000 par mois »', async () => { const r = await ask('expenses', { about: 'loyer', period: 'this_year' }); if (r.facts.total === 0) { assert.equal(r.facts.planned_per_month_in_charges, 14000); assert.equal(r.card, null); } else assert.ok(r.card.hero > 0); });
await test('« qui travaille en ce moment ? », « combien j’ai perdu en annulations ? »', () => {
  assert.deepEqual(read('qui travaille en ce moment ?').calls, [{ name: 'shop_info', args: { what: 'on_shift' } }]); assert.equal(read('qu’est-ce qui se vend en ce moment ?').calls[0].args.period, 'last_30_days');
  for (const q of ['combien j’ai perdu en annulations ?', 'combien m’ont coûté les annulations ?']) { const u = read(q); assert.deepEqual([u.calls[0].name, u.sure], ['cancellations', true], q); }
});
console.log(`ce qui reste : ${n} groupes, tout est juste.`); process.exit(0);
