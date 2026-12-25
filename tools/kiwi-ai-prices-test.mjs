/* Kiwi AI · les moyennes et les prix.
 *
 *   node tools/kiwi-ai-prices-test.mjs
 *
 * « Combien je vends par jour ? » veut une moyenne, « à combien je le vends ? » un prix, « combien j'achète le poulet ? » ce qu'on
 * paie au fournisseur. Les trois recevaient le total de la journée ou du mois. Tout est recompté ici depuis les ventes et les bons
 * d'achat de la base, sans passer par Kiwi AI. */
import assert from 'node:assert/strict';
import { desk } from './kiwi-ai/desk.mjs';

const { L, ask, chain, read, test, done } = await desk(['atlas', 'nour']);
const flat = (t) => String(t).replace(/[\u202f\u00a0]/g, ' '), near = (a, b, why, by = 1) => assert.ok(Math.abs(a - b) < by, `${why} : ${a} au lieu de ${b}`), spaced = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ' ');
/* La journée tourne à 5 h, le Maroc est à l'heure zéro. */
const dayOf = (ts) => new Date(ts - 5 * 3600e3).toISOString().slice(0, 10), wd = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
const all = Object.fromEntries(['atlas', 'nour'].map((k) => [k, L.db.prepare('SELECT id, ts, amount_cents, lines, seller_name FROM sales WHERE merchant = ? AND void_ts IS NULL').all(L.shops[k].merchant).map((s) => ({ ...s, day: dayOf(s.ts), lines: JSON.parse(s.lines || '[]') }))]));
const sold = (k, from, to, f = () => true) => { const S = all[k].filter((s) => s.day >= from && s.day <= to && f(s)); return { mad: S.reduce((t, s) => t + s.amount_cents, 0) / 100, tickets: S.filter((s) => s.amount_cents > 0).length, days: new Set(S.filter((s) => s.amount_cents > 0).map((s) => s.day)).size, S }; };
/* Un retour n'a pas de lignes à lui : ses articles sont ceux du ticket d'origine, ôtés le jour du retour. */
const back = Object.fromEntries(['atlas', 'nour'].map((k) => [k, L.db.prepare("SELECT sale_id, ts FROM sale_audit WHERE merchant = ? AND action = 'refund'").all(L.shops[k].merchant).map((r) => ({ day: dayOf(r.ts), lines: (all[k].find((s) => s.id === r.sale_id) || { lines: [] }).lines }))]));
const units = (k, from, to, re) => { const n = (x) => x.lines.filter((l) => re.test(l.bn || l.n || '')).reduce((t, l) => t + l.q, 0); return sold(k, from, to).S.reduce((t, s) => t + n(s), 0) - back[k].filter((r) => r.day >= from && r.day <= to).reduce((t, r) => t + n(r), 0); };

await test('par jour, par semaine, par mois : une moyenne sur des jours finis, jamais la journée en cours', async () => {
  const D = sold('atlas', '2026-11-24', '2026-12-23'), w = sold('atlas', '2026-10-26', '2026-12-20'), m = sold('atlas', '2026-06-01', '2026-11-30'); assert.equal(D.days, 30);
  for (const q of ['combien je vends par jour ?', 'how much do I sell a day?', 'كم أبيع في اليوم؟', 'شحال كنبيع ف النهار؟', 'ch7al kanbi3 f nhar?', 'combien je fais par jour en moyenne ?']) { const r = await ask('atlas', q), a = r.p.facts.average; near(a.amount, D.mad / 30, q); near(a.tickets, D.tickets / 30, q, 0.06); assert.deepEqual([a.per, a.over], ['day', 30], q); assert.ok(flat(r.text).replace(/,(?=\d{3})/g, ' ').includes(spaced(D.mad / 30)), r.text); }
  near((await ask('atlas', 'combien je vends par semaine ?')).p.facts.average.amount, w.mad / 8, 'semaine'); near((await ask('atlas', 'كم أبيع في الشهر؟')).p.facts.average.amount, m.mad / 6, 'mois');
  const r = await ask('atlas', 'combien je vends par mois ?'); assert.match(flat(r.text), /par mois\*\*, en [\d ]+ tickets\. C’est la moyenne de 6 mois, du 1er juin au 30 novembre\./); assert.ok(!r.p.facts.period.in_progress);
});
await test('par jour : les clients, un article, un vendeur, un jour de la semaine, un mois donné', async () => {
  const D = sold('atlas', '2026-11-24', '2026-12-23');
  for (const q of ['combien de clients par jour ?', 'how many customers do we get a day?', 'كم زبونا في اليوم؟']) { const r = await ask('atlas', q); assert.equal(r.U.focus, 'per_ticket', q); near(r.p.facts.average.tickets, D.tickets / 30, q, 0.06); assert.match(r.text, new RegExp(`\\*\\*${Math.round(D.tickets / 30)} `)); }
  near((await ask('atlas', 'combien de cafés je vends par jour ?')).p.facts.average.sold, units('atlas', '2026-11-24', '2026-12-23', /^Café noir$/) / 30, 'cafés', 0.06);
  const s = sold('atlas', '2026-11-24', '2026-12-23', (x) => x.seller_name === 'Salma Idrissi'); near((await ask('atlas', 'combien fait Salma par jour ?')).p.facts.average.amount, s.mad / s.days, 'Salma');
  const sat = [...new Set(all.atlas.map((x) => x.day))].filter((d) => d <= '2026-12-23' && wd(d) === 6).sort().slice(-8), t = sat.reduce((x, d) => x + sold('atlas', d, d).mad, 0); const r = await ask('atlas', 'combien je vends le samedi ?'); near(r.p.facts.average.amount, t / 8, 'samedi'); assert.match(r.text, /^Un samedi, vous vendez en moyenne/); assert.match(r.text, /des 8 derniers samedis/);
  const nov = sold('atlas', '2026-11-01', '2026-11-30'); near((await ask('atlas', 'combien je vends par jour en novembre ?')).p.facts.average.amount, nov.mad / nov.days, 'novembre');
  const g = await ask('atlas', 'combien je gagne par jour ?'); assert.equal(g.U.focus, 'per_day'); assert.ok(flat(g.text).includes(`**${spaced(g.p.facts.result_before_income_tax / nov.days)} MAD par jour d’ouverture**`), g.text);
});
await test('un rythme n’est pas une série, ni un objectif, ni une paie', () => {
  const says = (q) => { const U = read('atlas', q, null); assert.ok(U.sure, q); return [U.calls[0].name, U.calls[0].args, U.focus]; };
  assert.deepEqual(says('ventes par jour')[1], { period: 'this_month', by: 'day' }); assert.deepEqual(says('chiffre d’affaires par mois')[1], { period: 'last_12_months', by: 'month' }); assert.deepEqual(says('sales per week')[1], { period: 'last_8_weeks', by: 'week' }); assert.deepEqual(says('combien j’ai vendu par jour cette semaine ?')[1], { period: 'this_week', by: 'day' });
  for (const q of ['combien je dois vendre par jour ?', 'how much should I sell a day?', 'شحال خاصني نبيع ف النهار؟', 'je vends 5000 par jour, c’est bien ?']) assert.deepEqual([says(q)[0], says(q)[2]], ['profit', 'break_even'], q);
  assert.equal(says('ticket moyen par jour')[2], 'average'); assert.equal(says('combien je paie Salma par mois ?')[0], 'salary'); assert.equal(says('combien je dépense par jour ?')[0], 'expenses');
});
await test('à quel prix le vendre : ce que laissent les autres articles, jamais plus de 10 % d’un coup', async () => {
  const q30 = units('atlas', '2026-11-24', '2026-12-23', /^Tajine poulet citron$/), left = 72 / 1.1 - 29.15;
  for (const q of ['à combien je dois vendre le tajine ?', 'how much should I sell the tajine for?', 'بشحال نبيع الطاجين؟', 'b ch7al nbi3 tajine?']) { const r = await ask('atlas', q), a = r.p.facts.advice; assert.equal(r.call.args.advice, true, q); near(a.item_margin_pct, left / (72 / 1.1) * 100, q, 0.06); assert.equal(a.price_idea, 80, q); near(a.gain_per_month_if_same_quantity, 8 / 1.1 * q30, q); assert.equal(r.card.whatIf.new_price, 80); }
  const M = (await ask('atlas', 'quels prix je dois augmenter ?')).p.facts, x = M.reprice.find((y) => y.name === 'Tajine poulet citron'), a = (await ask('atlas', 'à combien vendre le tajine ?')).p.facts.advice; assert.deepEqual([x.price_idea, x.gain_per_month_if_same_quantity, M.average_margin_pct], [a.price_idea, a.gain_per_month_if_same_quantity, a.menu_margin_pct], 'la carte et la fiche disent le même prix');
  assert.match(flat((await ask('atlas', 'quel prix pour le café noir ?')).text), /^Gardez \*\*13 MAD\*\*/); assert.match((await ask('atlas', 'à combien vendre l’escalope milanaise ?')).text, /ce ne sera pas assez/);
  const p = await ask('atlas', 'à combien je vends le tajine ?'); assert.equal(p.call.args.advice, undefined); assert.match(flat(p.text), /se vend 72 MAD/);
});
await test('le gain voulu, le prix d’une chose nouvelle, combien en vendre', async () => {
  const w = (await ask('atlas', 'combien vendre le couscous pour gagner 40 dh ?')).p.facts.what_if; near(w.price_needed, (25.8 + 40) * 1.1, 'gain', 0.01); assert.equal(w.rounded, 73);
  near((await ask('atlas', 'j’achète à 120 et je vends à 200, je gagne combien ?')).p.facts.margin_per_unit, 200 / 1.1 - 120, 'café, TVA retirée', 0.01); near((await ask('nour', 'j’achète à 120 et je vends à 200, je gagne combien ?')).p.facts.margin_per_unit, 80, 'boutique sans TVA', 0.01);
  const n = (await ask('atlas', 'à combien vendre un plat qui me coûte 25 dh ?')).p; near(n.facts.price, 25 / (1 - n.facts.menu_margin_pct / 100) * 1.1, 'nouveau plat', 1); assert.equal(n.card.fresh, true, 'aucun bouton : rien à changer en caisse');
  for (const q of ['combien de tajines je dois vendre pour gagner 5000 ?', 'ch7al men tajine khassni nbi3 bach nrbe7 5000 dh?']) assert.equal((await ask('atlas', q)).p.facts.to_earn.how_many, Math.ceil(5000 / (72 / 1.1 - 29.15)), q);
  const C = await chain('atlas', 'j’ai acheté un sac 120 dh, je le vends à combien ?', 'et pour gagner 100 ?', 'et si ça me coûte 150 ?', 'et à 300 ?'); assert.equal(C[1].p.facts.price, 249); assert.ok(C[1].p.facts.margin_per_unit >= 100, 'pour gagner 100, jamais un prix qui laisse 97'); assert.equal(C[2].p.facts.cost, 150); near(C[3].p.facts.margin_per_unit, 300 / 1.1 - 150, 'à 300', 0.01);
  const F = await chain('atlas', 'à combien je dois vendre le tajine ?', 'oui fais-le'); assert.deepEqual([F[1].call.name, F[1].call.args.kind, F[1].call.args.new_price], ['change', 'price', 80]);
});
await test('ce qu’on paie au fournisseur : le dernier prix, sa hausse, les kilos achetés', async () => {
  const P = L.db.prepare("SELECT unit_cents, qty, created_ts AS ts FROM purchase_order_lines WHERE merchant = ? AND label = 'Poulet fermier' ORDER BY created_ts").all(L.shops.atlas.merchant).map((x) => ({ ...x, day: new Date(x.ts).toISOString().slice(0, 10) })); assert.ok(P.length > 20);
  for (const q of ['combien j’achète le poulet ?', 'combien coûte le poulet ?', 'le poulet a augmenté ?', 'how much do I pay for chicken?', 'بشحال كنشري الدجاج؟', 'كم سعر شراء الدجاج؟', 'b ch7al kanchri djaj?']) { const x = (await ask('atlas', q)).p.facts.paid_now[0]; assert.deepEqual([x.price, x.price_before, x.supplier], [P[P.length - 1].unit_cents / 100, P[0].unit_cents / 100, 'Volailles Chaouia'], q); }
  const kg = P.filter((x) => x.day.startsWith('2026-11')).reduce((t, x) => t + x.qty, 0); near((await ask('atlas', 'combien j’ai acheté de poulet en novembre ?')).p.facts.bought.quantity, kg, 'kilos', 0.1);
  assert.match(flat((await ask('atlas', 'prix d’achat du lait')).text), /\*\*7,20 MAD le litre\*\*, d’après votre fiche de stock/); assert.match((await ask('atlas', 'à combien j’achète le coca ?')).text, /Je ne trouve pas « coca »/); assert.equal((await ask('atlas', 'prix du couscous')).call.name, 'item'); assert.equal((await ask('atlas', 'combien je paie l’eau ?')).call.args.about, 'eau');
});
await test('une autre chose, une chose absente, la tasse ou le commerce : on ne confond pas', async () => {
  const C = await chain('atlas', 'à combien je dois vendre le tajine ?', 'à combien vendre un plat qui me coûte 25 dh ?', 'et pour gagner 100 ?'); assert.equal(C[1].call.args.item, 'new', '« un plat » n’est pas le tajine dont on parlait'); assert.deepEqual([C[2].call.args.item, C[2].call.args.cost], ['new', 25]);
  const D = await chain('atlas', 'à combien je dois vendre le tajine ?', 'et si ça me coûte 32 ?'); assert.deepEqual([D[1].call.args.item, D[1].call.args.cost], ['Tajine poulet citron', 32]);
  for (const q of ['combien de sushis je vends par jour ?', 'combien de pizzas par semaine ?', 'شحال من بيتزا كنبيع ف النهار؟']) { const r = await ask('atlas', q); assert.ok(r.p.ask, q); assert.match(r.text, /Je ne trouve aucune vente|ما لقيت حتى بيعة/); }
  assert.equal((await ask('atlas', 'à combien vendre le café ?')).call.args.item, 'Café noir'); assert.equal((await ask('atlas', 'à combien je peux vendre mon café ?')).U.focus, 'worth'); assert.equal((await ask('atlas', 'شحال نبيع القهوة باش نربح 5 دراهم؟')).p.facts.what_if.rounded, 9); assert.equal((await ask('atlas', 'شحال نبيع القهوة باش نربح 5000 درهم؟')).p.facts.to_earn.how_many, Math.ceil(5000 / (13 / 1.1 - 3)));
  for (const q of ['ajoute le plat tajine royal à 80 dh', 'ajoute un article café gourmand 25 dh', 'add a new dish: lamb tajine 90 dh', 'أضف طبق طاجين الدجاج بسعر ٨٠ درهما']) assert.deepEqual((await ask('atlas', q)).call, { name: 'how_to', args: { topic: 'add_item' } }, `${q} : un article de plus, pas un prix qui change`);
  for (const [q, add] of [['ajoute 5 dh au tajine poulet', 5], ['zid 5 dh f l9ahwa', 5], ['ajoute 2 dh aux boissons', 2]]) assert.equal((await ask('atlas', q)).call.args.add, add, q);
});
done(); process.exit(0);
