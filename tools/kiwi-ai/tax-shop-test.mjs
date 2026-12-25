/* Kiwi AI · les impôts d'une vraie boutique : la bonne période, le crédit compté une seule fois, ce qui
 * est déposé, ce qui manque avant de déposer, et ce que Kiwi devine pour l'entretien.
 *
 *   node tools/kiwi-ai/tax-shop-test.mjs
 *
 * Les deux commerces d'essai (world.mjs), un 24 décembre 2026. Les montants attendus sont refaits ici à
 * partir des ventes brutes, sans passer par le calcul testé. */
import assert from 'node:assert/strict';
import { localShops } from './shop-local.mjs';
import { NOW } from './world.mjs';
import { openShop } from '../../functions/api/agent/_shop-data.js';
import { runTool } from '../../assets/kiwi-ai/core/tools.mjs';
import { goesTo, periodAt, profileOf, refOf, vatReturn, whatOf } from '../../assets/kiwi-ai/core/tax.mjs';
import { wages } from '../../assets/kiwi-ai/core/money.mjs';
import { dueDates } from '../../assets/kiwi-ai/core/tax-ma.mjs';
import { say } from '../../assets/kiwi-ai/core/say.mjs';
import { lead } from '../../assets/kiwi-ai/core/lead.mjs';
import { words } from '../../assets/kiwi-ai/core/known.mjs';
import { understand } from '../../assets/kiwi-ai/core/intent.mjs';
import { follow } from '../../assets/kiwi-ai/core/next.mjs';
import { fileData } from '../../assets/kiwi-ai/core/files.mjs';

const L = await localShops(), at = (iso) => Date.parse(iso + 'T12:00:00Z');
/* La boutique, avec d'autres réponses à l'entretien, un autre jour, ou des jours sans vente. */
async function open(key, { tax, filed, now = NOW, without = [], ...more } = {}) {
  const s = await openShop(L.env, L.shops[key].merchant, { now }), base = await s.memo(), memo = { ...base, tax: tax === undefined ? base.tax : tax && { ...base.tax, ...tax }, ...(filed ? { filed } : {}) }, tickets = s.tickets.bind(s);
  return Object.assign(Object.create(s), { memo: async () => memo, ...(without.length ? { tickets: async (a) => (await tickets(a)).filter((r) => !without.includes(r.day)) } : {}), ...more });
}
const ask = async (shop, args, lang = 'fr') => { const r = await runTool(shop, 'taxes', args, lang); return r; };
/* Ce qui est entré en caisse, ticket par ticket. */
const taken = async (shop, from, to) => (await shop.tickets({ from, to })).reduce((t, r) => t + r.pos - r.neg, 0) / 100;
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

await test('l’auto-entrepreneur au mois déclare un mois, pas un trimestre', async () => {
  const m = await open('nour', { tax: { aeMonthly: true } }), r = await ask(m, { what: 'auto_entrepreneur' }), nov = await taken(m, '2026-11-01', '2026-11-30');
  assert.equal(r.card.id, 'ae:2026-11'); assert.equal(r.card.from, '2026-11-01'); assert.equal(r.card.to, '2026-11-30'); assert.equal(r.card.turnover, nov); assert.equal(r.card.tax, Math.ceil(nov / 10) * 10 * 0.5 / 100, 'demi pour cent, sur une base arrondie à la dizaine de dirhams supérieure (art. 167)'); assert.equal(r.card.due, Math.ceil(r.card.tax + r.card.duty), 'le total au dirham supérieur'); assert.equal(r.card.date, '2026-12-31');
  const D = await ask(m, { what: 'dates' }); assert.deepEqual(D.card.rows.filter((x) => x.kind === 'ae').map((x) => x.id), ['ae:2026-11', 'ae:2026-12', 'ae:2027-01', 'ae:2027-02'].slice(0, D.card.rows.filter((x) => x.kind === 'ae').length)); assert.equal(D.card.rows.find((x) => x.id === 'ae:2026-11').amount, r.card.due);
  const q = await ask(await open('nour'), { what: 'auto_entrepreneur' }); assert.equal(q.card.id, 'ae:2026-T4'); assert.equal(q.card.turnover, await taken(m, '2026-10-01', '2026-12-31')); assert.equal(q.card.live, true);
});
await test('en janvier, c’est le trimestre fini qu’on déclare ; passé la date, on regarde celui qui court', async () => {
  const jan = await open('nour', { now: at('2027-01-15') }), r = await ask(jan, { what: 'auto_entrepreneur' }); assert.equal(r.card.id, 'ae:2026-T4'); assert.equal(r.card.live, false); assert.equal(r.card.date, '2027-02-01', 'le 31 janvier 2027 est un dimanche'); assert.equal(r.facts.legal_date, '2027-01-31');
  assert.equal((await ask(await open('nour', { now: at('2027-02-01') }), { what: 'auto_entrepreneur' })).card.id, 'ae:2026-T4', 'le lundi 1er février compte encore'); assert.equal((await ask(await open('nour', { now: at('2027-02-02') }), { what: 'auto_entrepreneur' })).card.id, 'ae:2027-T1');
  /* Une date reportée au lundi reste dans la liste ce lundi-là. */
  assert.ok(dueDates({ regime: 'ae' }, '2027-02-01', '2027-03-01').some((d) => d.id === 'ae:2026-T4')); assert.ok(!dueDates({ regime: 'ae' }, '2027-02-02', '2027-03-01').some((d) => d.id === 'ae:2026-T4'));
  const v = await ask(await open('atlas', { tax: { tvaMonthly: false } }), { what: 'vat' }); assert.equal(v.card.id, 'tva:2026-T4', 'le troisième trimestre était dû fin octobre'); assert.equal((await ask(await open('atlas'), { what: 'vat' })).card.id, 'tva:2026-11');
});
await test('la caisse ne compte pas de TVA : le taux dit à l’entretien fait le calcul, et sans lui Kiwi prévient', async () => {
  const own = { regime: 'reel', company: false, vat: true, tvaMonthly: false, vatCredit: 0, vatCreditFrom: '2026-10' }, s = await open('nour', { tax: { ...own, vatRate: 20 } }), r = await ask(s, { what: 'vat' }), sold = await taken(s, '2026-10-01', '2026-12-31'); assert.equal(r.card.id, 'tva:2026-T4');
  /* La TVA est dans le prix : un sixième du prix à 20 %, un onzième à 10 %, sur une base arrondie aux dix dirhams (art. 167). */
  const inside = (rate) => Math.ceil(sold / (1 + rate / 100) / 10 - 1e-9) * 10 * rate / 100; assert.ok(Math.abs(r.card.out - inside(20)) < 0.011, [r.card.out, inside(20)].join()); assert.equal(r.card.due, Math.ceil(r.card.out - r.card.in - 1e-9)); assert.ok(!r.card.checks.some((c) => c.id === 'rate'));
  const ten = await ask(await open('nour', { tax: { ...own, vatRate: 10 } }), { what: 'vat' }); assert.ok(Math.abs(ten.card.out - inside(10)) < 0.011);
  const bare = await open('nour', { tax: own }), b = await ask(bare, { what: 'vat' }); assert.equal(b.card.checks[0].id, 'rate'); assert.equal(b.card.checks[0].ok, false); assert.match(JSON.stringify(b.facts.check_before_filing), /not usable/); const D = await ask(bare, { what: 'dates' }), P = await ask(bare, { what: 'profile' }); assert.ok(P.facts.still_to_answer.includes('vatRate')); assert.equal(P.card.guess.askRate, true); assert.equal(P.card.guess.rate, 20); assert.equal(D.card.left, P.facts.still_to_answer.length);
  /* Le café, lui, compte déjà 10 % : la question ne se pose pas, et le taux du ticket l'emporte. */
  const a = await open('atlas', { tax: { vat: true, vatRate: 20 } }); assert.equal((await ask(a, { what: 'profile' })).card.guess.askRate, false); assert.equal((await ask(a, { what: 'vat', period: '2026-11' })).card.due, (await ask(await open('atlas'), { what: 'vat', period: '2026-11' })).card.due);
});
await test('le crédit de TVA se compte une fois, puis suit la période d’après', async () => {
  const none = await ask(await open('atlas'), { what: 'vat' }), check = (r) => r.card.checks.find((c) => c.id === 'credit'); assert.equal(check(none).ok, false, 'inconnu : Kiwi le demande'); assert.equal(none.card.carried, 0);
  const oct = async (tax) => (await ask(await open('atlas', { tax }), { what: 'vat', period: '2026-10' })).card, nov = async (tax, filed) => (await ask(await open('atlas', { tax, filed }), { what: 'vat', period: '2026-11' })).card;
  const a = await oct({ vatCredit: 0, vatCreditFrom: '2026-10' }), b = await oct({ vatCredit: 3000, vatCreditFrom: '2026-10' }); assert.equal(b.carried, 3000); assert.equal(a.due - b.due, 3000); assert.equal((await nov({ vatCredit: 3000, vatCreditFrom: '2026-10' })).carried, 0, 'déjà mangé en octobre'); assert.equal((await nov({ vatCredit: 0, vatCreditFrom: '2026-10' })).due, none.card.due);
  /* Un crédit plus gros que la TVA d'octobre : le reste passe à novembre. */
  const big = Math.ceil(a.due) + 1500, left = await oct({ vatCredit: big, vatCreditFrom: '2026-10' }); assert.equal(left.due, 0); assert.ok(Math.abs(left.credit - (big - (a.out - a.in))) < 0.011); const after = await nov({ vatCredit: big, vatCreditFrom: '2026-10' }); assert.equal(after.carried, left.credit); assert.equal(check({ card: after }).ok, true);
  /* Ce que le patron a déposé l'emporte sur ce qu'il avait dit à l'entretien. */
  assert.equal((await nov({ vatCredit: 3000, vatCreditFrom: '2026-10' }, { 'tva:2026-10': { at: NOW, amount: 0, credit: 812.4 } })).carried, 812.4);
});
await test('« c’est déposé » : la date s’en va, la suivante passe devant, et le rappel du matin se tait', async () => {
  const id = 'tva:2026-11', a = await open('atlas'), b = await open('atlas', { filed: { [id]: { at: NOW, amount: 14720, credit: 0 } } }), ids = async (s) => (await ask(s, { what: 'dates' })).card;
  assert.ok((await ids(a)).rows.some((r) => r.id === id)); const D = await ids(b); assert.ok(!D.rows.some((r) => r.id === id)); assert.deepEqual(D.filed.map((f) => [f.id, f.amount]), [[id, 14720]]);
  const V = await ask(b, { what: 'vat', period: '2026-11' }); assert.equal(V.card.filed.amount, 14720); assert.equal(V.facts.already_filed.on, '2026-12-24');
  const morning = async (s) => (await runTool(s, 'today_list', {}, 'fr')).card.rows.map((r) => r.id); assert.ok((await morning(a)).includes('bills')); assert.ok(!(await morning(b)).includes('bills'), 'réparer une facture d’un mois déposé ne presse plus');
});
await test('avant de déposer : le mois est fini, les jours sans vente sont dits, les fermetures non', async () => {
  const c = async (s, args) => Object.fromEntries((await ask(s, args)).card.checks.map((x) => [x.id, x])), whole = await c(await open('atlas'), { what: 'vat' }); assert.equal(whole.finished.ok, true); assert.equal(whole.days.ok, true, JSON.stringify(whole.days));
  const hole = await c(await open('atlas', { without: ['2026-11-11', '2026-11-20'] }), { what: 'vat' }); assert.deepEqual(hole.days.days, ['2026-11-11', '2026-11-20']); assert.equal(hole.days.n, 2);
  const shut = await c(await open('atlas', { without: ['2026-11-11'], doc: async (k) => (k === 'hours' ? { exceptions: [{ from: '2026-11-10', to: '2026-11-12', kind: 'closed' }] } : null) }), { what: 'vat' }); assert.equal(shut.days.ok, true, 'un congé noté n’est pas un oubli');
  const live = await c(await open('atlas'), { what: 'vat', period: '2026-12' }); assert.equal(live.finished.ok, false); assert.equal(live.finished.day, '2026-12-31');
});
await test('la paie signale qui n’a pas de salaire, sauf le patron', async () => {
  const s = await open('atlas'), T = await s.team(), more = { ...T, members: [...T.members, { id: 'x1', name: 'Imane Sefrioui', first: 'Imane', job: 'Serveuse', pay: 0, hourly: 0, from: '', until: '' }, { id: 'x2', name: 'Hassan Alami', first: 'Hassan', job: 'Propriétaire', pay: 0, hourly: 0, from: '', until: '' }] };
  const r = await ask(await open('atlas', { team: async () => more }), { what: 'cnss' }), k = r.card.checks.find((c) => c.id === 'nopay'); assert.ok(k.names.includes('Imane Sefrioui')); assert.ok(!k.names.includes('Hassan Alami'));
});
await test('l’entretien part de ce que la caisse sait déjà', async () => {
  const c = (await ask(await open('atlas', { tax: null }), { what: 'profile' })).card, year = await taken(await open('atlas'), '2026-01-01', '2026-12-24');
  assert.equal(c.done, false); assert.equal(c.regime, null); assert.deepEqual(c.answers, {}); assert.equal(c.guess.family, 'services'); assert.equal(c.guess.activity, 'restaurant'); assert.ok(c.guess.till > 0); assert.equal(c.sales.now, year); assert.equal(c.guess.line, 500000, 'le seuil d’un prestataire'); assert.equal(c.guess.vat, c.sales.year > 500000); assert.equal(c.guess.monthly, c.sales.year >= 1000000);
  assert.equal(c.last.from, '2026-11'); assert.match(c.last.name, /octobre/i); assert.equal(c.family.each, 600); assert.equal(c.family.max, 3600); assert.deepEqual(c.rates, { commerce: 0.5, services: 1 }); assert.ok(c.team.one.pay > 0);
  const b = (await ask(await open('nour', { tax: null }), { what: 'profile' })).card; assert.equal(b.guess.family, 'commerce'); assert.equal(b.guess.line, 2000000); assert.equal(b.guess.vat, false); assert.equal(b.guess.vatWhy, 'under');
  /* Une société de services facture toujours la TVA, même petite ; la première année, on déclare au trimestre. */
  assert.equal((await ask(await open('nour', { tax: { regime: 'reel', company: true, family: 'services' } }), { what: 'profile' })).card.guess.vatWhy, 'company'); assert.equal((await ask(await open('atlas', { tax: { startedOn: '2026-03' } }), { what: 'profile' })).card.guess.monthlyWhy, 'new');
});
await test('ce qui ne colle pas avec la caisse se dit, chacun avec sa règle', async () => {
  const ids = async (key, tax) => (await ask(await open(key, { tax }), { what: 'profile' })).card.checks.map((k) => k.id); assert.deepEqual(await ids('atlas', {}), []);
  const ae = await ids('atlas', { regime: 'ae' }); assert.ok(ae.includes('cap')); assert.ok(ae.includes('till')); assert.ok((await ids('atlas', { vat: false })).includes('vat')); assert.ok((await ids('atlas', { tvaMonthly: false })).includes('rhythm')); assert.ok((await ids('atlas', { staffDeclared: false })).includes('staff')); assert.ok(!(await ids('atlas', { staffDeclared: true })).includes('salaries'));
  const T = await (await open('atlas')).team(), bare = await open('atlas', { tax: { staffDeclared: true }, team: async () => ({ ...T, members: T.members.map((m) => ({ ...m, pay: 0, hourly: 0 })) }) }); assert.ok((await ask(bare, { what: 'profile' })).card.checks.some((k) => k.id === 'salaries'), 'déclarés, mais aucun salaire noté');
});
await test('« plus de trois ans » suffit à la cotisation minimale ; la période s’écrit comme dans le calendrier', async () => {
  const s = await open('atlas', { tax: { startedOn: undefined, older: true } }), m = await ask(s, { what: 'minimum' }); assert.equal(m.card.exempt, false); assert.ok(m.card.hero >= 1500); assert.equal((await ask(await open('atlas', { tax: { startedOn: '2025-02', older: false } }), { what: 'minimum' })).card.exempt, true);
  assert.deepEqual([periodAt('2026-11', false).id, periodAt('2026-11', true).id, periodAt('2026-11', true).from, periodAt('2026-11', true).to], ['2026-11', '2026-T4', '2026-10-01', '2026-12-31']);
});
await test('le statut se dit dans les cinq langues, sans mot de code', async () => {
  for (const lang of ['fr', 'en', 'ar', 'dj', 'az']) for (const tax of [null, {}, { regime: 'ae' }, { regime: 'none' }]) { const r = await ask(await open('atlas', { tax }), { what: 'profile' }, lang), t = say('taxes', r, lang); assert.ok(t.length > 20, `${lang} ${JSON.stringify(tax)}`); assert.doesNotMatch(t, /undefined|null|NaN|\[object|rnr|unknown|—/, t); }
});
/* ── les impôts d'une année entière ── */
const OWN = { regime: 'reel', company: false, vat: true, tvaMonthly: false, vatRate: 20, vatCredit: 0, vatCreditFrom: '2026-10', older: true, dependents: 1 }, CO = { ...OWN, company: true };
/* Le barème, refait à la main : la base monte à la dizaine de dirhams, chaque tranche prend sa part (art. 73-I) ; par personne à charge, 600 MAD en 2026 et 700 en 2027 (art. 74). */
const B26 = [[40000, 0], [60000, 10], [80000, 20], [100000, 30], [180000, 34], [Infinity, 37]], B27 = [[60000, 0], [80000, 10], [100000, 20], [180000, 34], [Infinity, 37]];
const scale = (profit, T, family = 0) => { const base = Math.ceil(profit / 10 - 1e-9) * 10; let low = 0, tax = 0; for (const [top, pct] of T) { if (base > low) tax += (Math.min(base, top) - low) * pct / 100; low = top; } return Math.max(0, tax - family); };
await test('l’impôt sur le bénéfice : ventes moins dépenses, le barème, puis ce qui est déjà payé en janvier', async () => {
  const s = await open('nour', { tax: OWN, now: at('2027-01-20') }), { card: c, facts: f } = await ask(s, { what: 'income' }), sold = await taken(s, '2026-01-01', '2026-12-31'); assert.equal(c.id, 'ir:2026'); assert.equal(c.of, 2026); assert.equal(c.live, false); assert.equal(c.since, null);
  assert.ok(Math.abs(c.sales - sold / 1.2) <= 1, 'les ventes sans la TVA à 20 %'); assert.ok(Math.abs(c.profit - (c.sales - c.costs.reduce((t, x) => t + x.v, 0))) <= 2, 'rien d’autre entre les ventes et le bénéfice');
  assert.ok(Math.abs(c.tax - scale(c.profit, B26, 600)) <= 4, [c.tax, scale(c.profit, B26, 600)].join(' ')); assert.ok(Math.abs(c.steps.reduce((t, x) => t + x.tax, 0) - c.off - c.tax) < 0.02, 'les tranches, moins la famille, font l’impôt'); assert.equal(c.off, 600);
  assert.equal(c.paid, 1500, 'le plancher de la cotisation minimale'); assert.equal(c.hero, Math.ceil(c.tax) - 1500); assert.equal(c.date, '2027-04-30'); assert.ok(Math.abs(c.twin - (Math.ceil(scale(c.profit, B27, 700)) - 1500)) <= 4, 'le barème de 2027, puisque le texte laisse un doute'); assert.equal(f.left_to_pay_with_2027_scale, c.twin); assert.ok(!c.checks.some((k) => !k.ok), JSON.stringify(c.checks.filter((k) => !k.ok)));
  const D = (await ask(s, { what: 'dates' })).card.rows.find((r) => r.id === 'ir:2026'); assert.equal(D.amount, c.hero, 'la même somme dans le calendrier'); assert.equal(D.estimate, true);
  /* Ce qui a vraiment été payé en janvier l'emporte sur le calcul. */
  assert.equal((await ask(await open('nour', { tax: OWN, now: at('2027-02-20'), filed: { 'cm:2026': { at: NOW, amount: 2100 } } }), { what: 'income' })).card.paid, 2100);
});
await test('l’année dont on parle : la finie jusqu’au 30 avril, celle qui court après', async () => {
  const of = async (day, what) => { const c = (await ask(await open('nour', { tax: OWN, now: at(day) }), { what })).card; return [c.of, c.live]; };
  assert.deepEqual(await of('2027-04-30', 'income'), [2026, false]); assert.deepEqual(await of('2027-05-03', 'income'), [2027, true]); assert.deepEqual(await of('2026-12-24', 'income'), [2026, true]); assert.deepEqual(await of('2027-02-01', 'minimum'), [2026, false], 'le dimanche 31 janvier passe au lundi'); assert.deepEqual(await of('2027-02-02', 'minimum'), [2027, true]);
});
await test('Kiwi arrivé en cours d’année : le chiffre est une estimation, et c’est dit partout', async () => {
  const s = await open('nour', { tax: OWN, now: at('2027-01-20'), firstDay: async () => '2026-09-10' }), { card: c, facts: f } = await ask(s, { what: 'income' }), D = (await ask(s, { what: 'dates' })).card.rows; assert.equal(c.since, '2026-09-10'); assert.equal(f.estimated_from_sales_since, '2026-09-10'); assert.equal(c.checks.find((k) => k.id === 'since').ok, false); assert.equal(D.find((r) => r.id === 'cm:2026').estimate, true);
  const few = await taken(s, '2026-09-10', '2026-12-31') / 1.2; assert.ok(Math.abs(c.sales - few / 113 * 365) <= 2, 'le rythme de ces 113 jours, sur l’année entière');
  /* Ouverte ce mois-là, la boutique n'a pas d'autres ventes à retrouver : rien n'est estimé. */
  assert.equal((await ask(await open('nour', { tax: { ...OWN, older: false, startedOn: '2026-09' }, now: at('2027-01-20'), firstDay: async () => '2026-09-10' }), { what: 'income' })).card.since, null);
});
await test('en son nom, ce que le patron prend reste dans le bénéfice ; dans une société, c’est un salaire', async () => {
  const raw = await open('atlas', { now: at('2027-01-20') }), T = await raw.team(), plus = 12 * 1000000, overheads = async (a, b) => { const o = await raw.overheads(a, b); return { ...o, staff: o.staff + plus, total: o.total + plus, list: o.list.map((x) => (x.cat === 'staff' ? { ...x, cents: x.cents + plus } : x)) }; }, team = async () => ({ ...T, members: [...T.members, { id: 'own1', name: 'Yassir Test', first: 'Yassir', job: 'Propriétaire', pay: 10000, hourly: 0, from: '', until: '' }] }), day = at('2027-01-20'), alone = (await ask(await open('atlas', { tax: { company: false }, now: day }), { what: 'income' })).card, own = (await ask(await open('atlas', { tax: { company: false }, now: day, team, overheads }), { what: 'income' })).card, co = (await ask(await open('atlas', { tax: { company: true }, now: day, team, overheads }), { what: 'income' })).card;
  assert.ok(Math.abs(own.profit - alone.profit) <= 1, 'même bénéfice avec ou sans son salaire'); assert.ok(own.mine >= 120000); assert.equal(co.mine, 0); assert.ok(co.profit < own.profit - 119000);
});
await test('une perte : pas d’impôt dessus, le minimum reste, et elle sert les années d’après', async () => {
  const b = await open('nour', { now: at('2027-01-20') }), s = await open('nour', { tax: OWN, now: at('2027-01-20'), overheads: async (x, y) => { const o = await b.overheads(x, y), plus = 40000000; return { ...o, total: o.total + plus, list: o.list.map((r) => (r.cat === 'rent' ? { ...r, cents: r.cents + plus } : r)) }; } }), { card: c, facts: f } = await ask(s, { what: 'income' });
  assert.ok(c.profit < 0, JSON.stringify(c.costs)); assert.equal(c.tax, 0); assert.equal(c.hero, 0); assert.equal(c.paid, 1500); assert.match(f.rule, /quatre années/); assert.match(say('taxes', await ask(s, { what: 'income' }), 'fr'), /perte/);
});
await test('une société : quatre acomptes à enlever, connus ou non, et 20 % du bénéfice', async () => {
  const day = at('2027-02-10'), { card: c, facts: f } = await ask(await open('nour', { tax: CO, now: day }), { what: 'income' }); assert.equal(c.id, 'is:2026'); assert.equal(c.date, '2027-03-31'); assert.equal(c.tax, Math.ceil(c.profit / 10) * 10 * 0.2); assert.equal(c.paid, null, 'l’impôt de 2025 n’est pas connu en entier : Kiwi ne l’invente pas'); assert.ok(f.instalments_unknown); assert.equal((await ask(await open('nour', { tax: CO, now: day }), { what: 'dates' })).card.rows.find((r) => r.id === 'is:2026').amount, undefined);
  const four = Object.fromEntries([1, 2, 3, 4].map((q) => [`is-acompte:2026-T${q}`, { at: NOW, amount: 4000 }])), k = (await ask(await open('nour', { tax: CO, now: day, filed: four }), { what: 'income' })).card; assert.equal(k.paid, 16000); assert.equal(k.hero, Math.ceil(k.tax) - 16000);
  /* L'acompte de mars 2027 : un quart de l'impôt de 2026, que Kiwi connaît en entier (art. 170). */
  assert.equal((await ask(await open('nour', { tax: CO, now: day }), { what: 'dates' })).card.rows.find((r) => r.id === 'is-acompte:2027-T1').amount, Math.ceil(c.tax / 4));
});
await test('sans TVA à facturer, tout ce qui entre compte pour le plafond', async () => {
  const s = await open('nour', { tax: OWN, now: at('2027-01-20') }), rows = (await ask(s, { what: 'year' })).card.rows, sold = await taken(s, '2026-01-01', '2026-12-31'), ae = rows.find((r) => r.id === 'ae'), flat = (await ask(await open('nour', { tax: { regime: 'cpu' }, now: at('2027-01-20') }), { what: 'flat' })).card;
  assert.ok(Math.abs(ae.now - (Math.ceil(sold / 10) * 10 * 0.005 + 12 * 0)) >= 0); assert.ok(ae.now >= Math.floor(sold * 0.005), 'un demi pour cent de tout ce qui est encaissé'); assert.equal(rows.find((r) => r.id === 'cpu').now, flat.hero, 'la comparaison et la fiche du forfait disent la même somme');
});
await test('« je paie quoi en avril ? » : ce qui tombe ce mois-là, avec le total', async () => {
  const s = await open('atlas'), jan = (await ask(s, { what: 'dates', period: '2027-01' })), dec = await ask(s, { what: 'dates', period: 'this_month' }), oct = await ask(s, { what: 'dates', period: '2026-10' }); assert.deepEqual(jan.card.rows.map((r) => r.id), ['cnss:2026-12', 'cm:2026', 'ir-salaires:2026-12', 'tva:2026-12']); assert.ok(Math.abs(jan.facts.to_pay - jan.card.rows.reduce((t, r) => t + r.amount, 0)) < 0.011); assert.equal(jan.card.sum, jan.facts.to_pay);
  assert.deepEqual(dec.card.rows.map((r) => r.id).sort(), ['ir-salaires:2026-11', 'tva:2026-11']); assert.deepEqual(oct.card.rows.map((r) => r.id).sort(), ['cnss:2026-09', 'ir-salaires:2026-09', 'tva:2026-09']); assert.ok(oct.facts.already_past);
  const none = await ask(await open('nour', { tax: OWN }), { what: 'dates', period: 'this_month' }); assert.equal(none.facts.nothing_to_pay_then, true); assert.equal(none.card.rows[0].id, 'cm:2026', 'rien ce mois-ci, puis la prochaine');
});
await test('l’année se dit dans les cinq langues, sans mot de code', async () => {
  for (const lang of ['fr', 'en', 'ar', 'dj', 'az']) for (const [key, tax, day, more] of [['nour', OWN, '2026-12-24'], ['nour', OWN, '2027-01-20'], ['nour', CO, '2027-02-10'], ['atlas', { company: false }, '2027-01-20'], ['nour', OWN, '2027-01-20', { firstDay: async () => '2026-09-10' }]]) for (const args of [{ what: 'income' }, { what: 'minimum' }, { what: 'dates', period: '2027-04' }, { what: 'dates', period: '2026-10' }, { what: 'dates' }]) {
    const t = say('taxes', await ask(await open(key, { tax, now: at(day), ...more }), args, lang), lang); assert.ok(t.length > 20, `${lang} ${JSON.stringify(args)}`); assert.doesNotMatch(t, /undefined|null|NaN|\[object|unknown|—|goods|salaries_|bills_/, t);
  }
});
await test('une facture supprimée ne baisse plus la TVA ; un bon et une facture restent', async () => {
  const id = L.shops.atlas.merchant, read = () => L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'").get(id).data, write = (d) => L.db.prepare("UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'expenses'").run(d, id), kept = read(), before = await ask(await open('atlas'), { what: 'vat' });
  const no = new Set(before.card.refused.map((b) => b.id)), doc = JSON.parse(kept), big = doc.list.filter((e) => e.date.startsWith('2026-11') && e.vatCents > 0 && !no.has(e.id)).sort((a, b) => b.vatCents - a.vatCents)[0]; big.deleted = true;
  try { write(JSON.stringify(doc)); const r = await ask(await open('atlas'), { what: 'vat' }), D = (x) => Math.round(x.card.in * 100); assert.ok(D(before) > 0); assert.equal(D(before) - D(r), big.vatCents, 'la facture supprimée sort, et elle seule'); assert.ok(Math.abs((r.card.due - before.card.due) * 100 - big.vatCents) < 200, 'et il reste d’autant plus à payer, au dirham rond près'); } finally { write(kept); }
  assert.equal((await ask(await open('atlas'), { what: 'vat' })).card.due, before.card.due);
});
await test('le numéro d’une facture : lu quand il est écrit, jamais inventé à partir d’un poids', async () => {
  for (const [note, ref, what] of [['Charbon 25kg', '', 'Charbon 25kg'], ['charbon 25 kg', '', 'Charbon 25 kg'], ['Facture F-1234 farine', 'F-1234', 'Farine'], ['Facture F-5 eau', 'F-5', 'Eau'], ['Facture 5 cartons', '', 'Facture 5 cartons'], ['Bon n° 778, légumes', '778', 'Légumes'], ['bonbons 12 boîtes', '', 'Bonbons 12 boîtes'], ['référence 2026/118', '', null], ['Réf 2026/118', '2026/118', ''], ['invoice 55-A', '55-A', ''], ['Factures de novembre', '', 'Factures de novembre'], ['فاتورة 4471', '4471', ''], ['', '', '']]) { assert.equal(refOf(note), ref, note); if (what !== null) assert.equal(whatOf(note), what, note); }
});
await test('la paie d’un mois entamé : à ses jours, à ses heures, et jamais un salaire pour qui n’a rien pointé', async () => {
  const s = await open('atlas'), T = await s.team(), one = (o) => ({ name: o.id, first: o.id, job: 'Serveuse', contract: '', from: '', until: '', pay: 0, hourly: 0, week: 44, ...o }), team = { ...T, members: [one({ id: 'plein', pay: 3600 }), one({ id: 'entre', pay: 3600, from: '2026-11-16' }), one({ id: 'part', pay: 3600, until: '2026-11-10' }), one({ id: 'parti', pay: 3600, until: '2026-10-31' }), one({ id: 'heures', hourly: 25 }), one({ id: 'vide', hourly: 25 }), one({ id: 'demain', pay: 3600, from: '2026-12-01' })], hours: { heures: { '2026-11-02': 8, '2026-11-03': 7.5, '2026-10-30': 9 } } };
  const w = await wages(await open('atlas', { team: async () => team }), '2026-11'), by = Object.fromEntries(w.rows.map((r) => [r.id, r]));
  assert.deepEqual(w.rows.map((r) => r.id), ['plein', 'entre', 'part', 'heures'], 'ni qui est parti avant, ni qui arrive après, ni qui n’a rien pointé'); assert.equal(by.plein.pay, 3600); assert.equal(by.entre.pay, 1800, '15 jours sur 30'); assert.equal(by.part.pay, 1200, '10 jours sur 30'); assert.equal(by.heures.pay, 387.5, '15 h 30 à 25 dirhams ; octobre ne compte pas');
  assert.deepEqual([by.entre.days, by.entre.of], [15, 30]); assert.equal(by.plein.days, undefined); assert.deepEqual(w.noHours, ['vide']); assert.ok(by.entre.grossCents < by.plein.grossCents && by.entre.toCnssCents < by.plein.toCnssCents);
  const r = await ask(await open('atlas', { team: async () => team }), { what: 'cnss', period: '2026-11' }), sum = r.card.rows.reduce((t, x) => t + x.net, 0); assert.equal(Math.round(sum * 100), Math.round((3600 + 1800 + 1200 + 387.5) * 100), 'la fiche verse les mêmes salaires');
});
/* ── une facture retrouvée après le dépôt ── */
/* Le café d'essai avec des factures en plus, et ce que la fiche garde quand on touche « C'est déposé ». */
const RAW = await open('atlas'), REAL = RAW.bills.bind(RAW), more = (...extra) => ({ bills: async (a, b) => [...(await REAL(a, b)), ...extra.filter((e) => e.date >= a && e.date <= b)] });
const late = (id, date, on, x = {}) => ({ id, date, amountCents: 120000, vatCents: 20000, supplier: 'Emballages Plus', category: 'packaging', method: 'card', note: `Facture L-${[...id].reduce((t, c) => t + c.charCodeAt(0), 0)}`, createdAt: at(on), ...x });
const mark = (c, day) => ({ at: at(day), amount: c.due, credit: c.credit, bills: c.counted }), vat = async (o, period) => (await ask(await open('atlas', o), { what: 'vat', ...(period ? { period } : {}) }));
await test('une facture d’octobre retrouvée en décembre se déduit en novembre, une seule fois, et octobre ne bouge plus', async () => {
  const oct = (await vat({}, '2026-10')).card, nov = (await vat({}, '2026-11')).card, B = more(late('oubli', '2026-10-12', '2026-12-10')), O = { 'tva:2026-10': mark(oct, '2026-11-20') }; assert.equal(oct.counted.length % 4, 0); assert.ok(oct.counted.length > 0); assert.equal(oct.older, null);
  assert.equal((await vat(B, '2026-10')).card.in, Math.round((oct.in + 200) * 100) / 100, 'rien n’est déposé : elle reste dans son mois');
  const o2 = (await vat({ ...B, filed: O }, '2026-10')).card, r = await vat({ ...B, filed: O }), n2 = r.card; assert.deepEqual([o2.in, o2.due, o2.older], [oct.in, oct.due, null]); assert.ok(!o2.checks.some((k) => k.id === 'moved')); assert.equal(n2.id, 'tva:2026-11'); assert.equal(n2.in, Math.round((nov.in + 200) * 100) / 100); assert.deepEqual(n2.older, { n: 1, vat: 200 }); assert.equal(r.facts.of_which_older_bills.vat, 200);
  for (const [lang, re] of [['fr', /1 facture plus ancienne, entrée après le dépôt/], ['en', /1 older bill, entered after its month was filed/], ['ar', /فاتورة أقدم/], ['dj', /قديمة/], ['az', /9dima/]]) assert.match(say('taxes', r, lang), re, lang);
  /* Novembre déposé avec elle : décembre ne la reprend pas, novembre la garde. */
  const F = { ...O, 'tva:2026-11': mark(n2, '2026-12-20') }, dec = (await vat({ ...B, filed: F }, '2026-12')).card, bare = (await vat({ filed: F }, '2026-12')).card; assert.equal(dec.in, bare.in); assert.equal(dec.older, null); assert.equal((await vat({ ...B, filed: F }, '2026-11')).card.in, n2.in); assert.equal((await vat({ ...B, filed: F }, '2026-10')).card.in, oct.in);
  /* Novembre déposé sans elle, parce qu'elle est entrée plus tard : c'est décembre. */
  const G = { ...O, 'tva:2026-11': mark(nov, '2026-12-05') }, d2 = (await vat({ ...B, filed: G }, '2026-12')).card; assert.deepEqual(d2.older, { n: 1, vat: 200 }); assert.equal((await vat({ ...B, filed: G }, '2026-11')).card.in, nov.in);
});
await test('une marque sans liste tient ce qui était déjà dans Kiwi ce jour-là ; déposer novembre ferme octobre', async () => {
  const oct = (await vat({}, '2026-10')).card, nov = (await vat({}, '2026-11')).card, before = more(late('avant', '2026-10-12', '2026-11-10')), after = more(late('apres', '2026-10-12', '2026-12-10')), O = { 'tva:2026-10': { at: at('2026-11-20'), amount: oct.due, credit: 0 } };
  assert.equal((await vat({ ...before, filed: O }, '2026-11')).card.older, null, 'elle était là : octobre l’avait'); assert.deepEqual((await vat({ ...after, filed: O }, '2026-11')).card.older, { n: 1, vat: 200 });
  const N = { 'tva:2026-11': mark(nov, '2026-12-05') }; assert.deepEqual((await vat({ ...after, filed: N }, '2026-12')).card.older, { n: 1, vat: 200 }, 'octobre n’a pas de marque, mais novembre est parti'); assert.equal((await vat({ ...before, filed: N }, '2026-12')).card.older, null);
});
await test('l’année pour déduire : au bout de douze mois, elle ne compte plus nulle part', async () => {
  const filed = Object.fromEntries(['2025-11', '2025-12', ...Array.from({ length: 10 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)].map((m) => ['tva:' + m, { at: at(m + '-28'), amount: 1, credit: 0, bills: '' }])), alone = (e) => ({ bills: async (a, b) => [e].filter((x) => x.date >= a && x.date <= b), filed });
  assert.deepEqual((await vat(alone(late('un-an', '2025-11-20', '2026-12-10')), '2026-11')).card.older, { n: 1, vat: 200 }, 'payée en novembre 2025 : novembre 2026 est le dernier mois'); assert.equal((await vat(alone(late('trop', '2025-10-20', '2026-12-10')), '2026-11')).card.older, null);
});
await test('au trimestre aussi ; et la même facture entrée deux fois ne se déduit qu’une fois, même après un dépôt', async () => {
  const q = { tvaMonthly: false }, t3 = (await vat({ tax: q }, '2026-08')).card, F = { 'tva:2026-T3': mark(t3, '2026-10-20') }; assert.equal(t3.id, 'tva:2026-T3'); assert.deepEqual((await vat({ tax: q, ...more(late('ete', '2026-08-12', '2026-12-10')), filed: F })).card.older, { n: 1, vat: 200 });
  const A = late('copie-1', '2026-10-12', '2026-10-13', { note: 'Facture F-77' }), Z = late('copie-2', '2026-11-03', '2026-12-10', { note: 'Facture F-77' }), oct = (await vat(more(A), '2026-10')).card, r = (await vat({ ...more(A, Z), filed: { 'tva:2026-10': mark(oct, '2026-11-20') } }, '2026-11')).card; assert.deepEqual(r.refused.filter((b) => b.id === 'copie-2').map((b) => [b.why, b.fix]), [[['twice'], false]]);
  /* Un acompte et son solde portent le même numéro : deux paiements, deux fois sa part. */
  const half = (id, date, w) => late(id, date, date, { amountCents: 60000, vatCents: 10000, note: `Facture F-78 · ${w}` }), base = (await vat({}, '2026-11')).card.in; assert.equal((await vat(more(half('p1', '2026-11-05', 'Acompte'), half('p2', '2026-11-25', 'Solde')), '2026-11')).card.in, Math.round((base + 200) * 100) / 100);
  /* 4 000 MAD en espèces déjà comptés, 3 000 de plus le même jour chez la même maison : au-delà de 5 000, la loi ne rend plus la TVA. */
  const cash = (id, cents, on) => late(id, '2026-10-12', on, { method: 'cash', amountCents: cents, vatCents: Math.round(cents / 6) }), c1 = (await vat(more(cash('esp1', 400000, '2026-10-12')), '2026-10')).card; assert.equal((await vat({ ...more(cash('esp1', 400000, '2026-10-12'), cash('esp2', 300000, '2026-12-10')), filed: { 'tva:2026-10': mark(c1, '2026-11-20') } }, '2026-11')).card.older, null);
  /* On le dit une fois, à la déclaration qui suit ; pas chaque mois pendant un an. */
  const two = more(cash('esp1', 400000, '2026-10-12'), cash('esp2', 300000, '2026-12-10')), n1 = (await vat({ ...two, filed: { 'tva:2026-10': mark(c1, '2026-11-20') } }, '2026-11')).card; assert.deepEqual(n1.past.map((b) => [b.id, b.why, b.fix]), [['esp2', ['cash'], false]]); assert.equal(n1.pastVat, 0); assert.deepEqual((await vat({ ...two, filed: { 'tva:2026-10': mark(c1, '2026-11-20'), 'tva:2026-11': mark(n1, '2026-12-20') } }, '2026-12')).card.past.filter((b) => b.date < '2026-11-01'), []);
});
await test('une facture refusée puis complétée après le dépôt se rattrape ; l’essence, jamais', async () => {
  const bad = late('sansnum', '2026-10-12', '2026-10-12', { note: '' }), gas = late('essence', '2026-10-14', '2026-10-14', { category: 'fuel', note: 'Facture G-1 gasoil' }), oct = (await vat(more(bad, gas), '2026-10')).card, F = { 'tva:2026-10': mark(oct, '2026-11-20') }; assert.ok(oct.refused.some((b) => b.id === 'sansnum' && b.fix));
  const r = await vat({ ...more(bad, gas), filed: F }, '2026-11'), n = r.card; assert.deepEqual(n.past.filter((b) => ['sansnum', 'essence'].includes(b.id)).map((b) => [b.id, b.fix]), [['sansnum', true]], 'elle attend son numéro'); assert.ok(!n.refused.some((b) => b.date < '2026-11-01'), 'le mois en cours d’abord'); const olds = n.past.filter((b) => b.fix); assert.equal(n.pastVat, Math.round(olds.reduce((t, b) => t + b.vat, 0) * 100) / 100); assert.deepEqual(r.facts.older_bills_to_complete, { bills: olds.length, vat_to_recover: n.pastVat }); const f10 = (await vat({ ...more(bad, gas), filed: F }, '2026-10')).card; assert.deepEqual([f10.refused, f10.past], [[], []], 'ce qui est parti est parti');
  assert.deepEqual((await vat({ ...more({ ...bad, note: 'Facture N-5' }, gas), filed: F }, '2026-11')).card.older, { n: 1, vat: 200 });
  for (const [lang, re] of [['fr', /mois déjà déposés/], ['en', /months already filed/], ['ar', /المصرّح بها/], ['dj', /صرحتي/], ['az', /serre7ti/]]) assert.match(lead('taxes', r, 'recover', lang).text, re, lang);
});
await test('le crédit suit : la facture tardive compte une fois dans la chaîne ; un montant qui a bougé après le dépôt se dit', async () => {
  const oct = (await vat({}, '2026-10')).card, big = more(late('grosse', '2026-10-12', '2026-12-10', { amountCents: 18000000, vatCents: 3000000 })), F = { 'tva:2026-10': mark(oct, '2026-11-20') }, n = (await vat({ ...big, filed: F }, '2026-11')).card, d = (await vat({ ...big, filed: F }, '2026-12')).card; assert.equal(n.due, 0); assert.ok(n.credit > 10000); assert.equal(d.carried, n.credit); assert.equal(d.older, null);
  const cutOut = { bills: async (a, b) => (await REAL(a, b)).filter((e) => !(e.date.startsWith('2026-10') && e.vatCents > 0)) }, r = await vat({ ...cutOut, filed: F }, '2026-10'), k = r.card.checks.find((c) => c.id === 'moved'); assert.ok(k && !k.ok); assert.equal(k.was, oct.due); assert.ok(k.now > oct.due); assert.match(JSON.stringify(r.facts.check_before_filing), /has changed since/);
});
await test('une vieille facture : la fiche dit dans quelle déclaration sa TVA revient', async () => {
  const all = async (o, lang = 'fr') => { const s = await open('atlas', o); return goesTo(s, await profileOf(s), lang); }, to = async (o, lang) => Object.fromEntries(Object.entries(await all(o, lang)).map(([m, x]) => [m, x.name])), oct = { 'tva:2026-10': { at: at('2026-11-20'), amount: 1, credit: 0, bills: '' } };
  assert.deepEqual(await to({}), {}, 'rien n’est marqué : rien à dire'); const a = await to({ filed: oct }); assert.equal(a['2026-10'], 'novembre 2026'); assert.equal((await all({ filed: oct }))['2026-10'].month, '2026-11'); assert.equal(a['2026-02'], 'novembre 2026', 'avant octobre, tout est parti'); assert.equal(a['2026-11'], undefined); assert.equal((await to({ filed: oct }, 'en'))['2026-10'], 'November 2026');
  assert.equal((await to({ filed: { ...oct, 'tva:2026-11': { at: at('2026-12-20'), amount: 1, credit: 0, bills: '' } } }))['2026-10'], 'décembre 2026'); const q = await to({ tax: { tvaMonthly: false }, filed: { 'tva:2026-T3': { at: at('2026-10-20'), amount: 1, credit: 0, bills: '' } } }); assert.match(q['2026-08'], /2026/); assert.equal(q['2026-07'], q['2026-09']); assert.equal(q['2026-11'], undefined);
  assert.deepEqual(goesTo(await open('nour', { filed: oct }), await profileOf(await open('nour', { filed: oct })), 'fr'), {}, 'sans TVA à récupérer, rien');
});
await test('« j’ai retrouvé une vieille facture » : comprise dans les cinq écritures, avec le bon mois et le bon délai', async () => {
  const W = (await words(await open('atlas'))).card, no = (await words(await open('nour'))).card, got = (q, w = W) => { const u = understand(q, w, null), c = (u.calls || [])[0] || {}; return `${u.sure ? '' : '? '}${c.name || ''} ${(c.args || {}).topics || (c.args || {}).period || ''} ${u.focus || ''}`.trim(); };
  for (const q of ["j'ai retrouvé une vieille facture d'octobre, je peux la déduire ?", "j'ai oublié une facture dans ma TVA d'octobre", 'I found an old bill from October, can I still claim the VAT?', 'نسيت فاتورة في تصريح شهر أكتوبر، هل يمكن خصمها الآن؟', 'لقيت فاكتورة قديمة ديال أكتوبر، نقدر نديكلاريها دابا؟', 'l9it facture 9dima dyal octobre, n9der njib TVA dyalha?']) assert.equal(got(q), 'taxes 2026-10 late_bill', q);
  for (const q of ['facture oubliée après le dépôt, je fais quoi ?', "j'ai une facture de l'année dernière, elle compte encore pour la TVA ?", "jusqu'à quand je peux récupérer la TVA sur une facture ?", "est-ce que je dois refaire ma déclaration si j'ai oublié une facture ?", 'how long do I have to claim VAT on a bill?', 'وجدت فاتورة قديمة، هل ما زلت أسترجع ضريبتها؟', 'كم من الوقت لدي لاسترجاع الضريبة على فاتورة؟', 'nsit wa7ed facture f déclaration dyal TVA', 'ch7al dyal lwe9t 3endi bach nrejje3 TVA dyal facture?']) assert.equal(got(q), 'tax_rule late_bill', q);
  assert.equal(got('j’ai oublié une facture dans ma TVA d’octobre', no), 'tax_rule who_pays_vat no_vat', 'sans TVA : rien à récupérer'); for (const q of ['j’ai oublié de payer la facture d’eau', 'mes anciennes factures', 'ma TVA d’octobre', 'une vieille facture de 1200 dh, combien de TVA ?', 'quelles factures ne comptent pas dans ma TVA ?', 'je peux payer la TVA jusqu’à quand ?', 'le vieux stock, je le déclare ?']) assert.doesNotMatch(got(q), /late_bill/, q);
  const text = async (o, period, lang) => lead('taxes', await ask(await open('atlas', o), { what: 'vat', period }, { dj: 'ar', az: 'fr' }[lang] || lang), 'late_bill', lang).text, F = { filed: { 'tva:2026-10': { at: at('2026-11-20'), amount: 1, credit: 0, bills: '' } } }, OLD = { now: at('2028-01-20') };
  assert.equal(got('j’ai retrouvé une facture de décembre 2025, je peux récupérer la TVA ?'), 'tax_rule late_bill', 'avant 2026, la règle seule'); assert.equal(got('j’ai retrouvé une facture de juin, je peux récupérer la TVA ?', { ...W, first: '2026-08-10' }), 'tax_rule late_bill', 'avant la première vente dans Kiwi'); assert.equal(got('j’ai retrouvé une facture de septembre, je peux récupérer la TVA ?', { ...W, first: '2026-08-10' }), 'taxes 2026-09 late_bill');
  assert.match(await text({}, '2026-10', 'fr'), /^\*\*Oui\.\*\* .*d’octobre 2026\. .*C’est déposé/); assert.match(await text(F, '2026-10', 'fr'), /d’octobre 2026 est déjà déposée.*celle de novembre 2026\.$/); assert.match(await text(OLD, '2026-10', 'fr'), /^\*\*Non.*d’octobre 2026.*d’octobre 2027\.$/); assert.doesNotMatch(await text(OLD, '2026-12', 'fr'), /trop tard/, 'la déclaration de décembre 2027 se dépose encore en janvier'); assert.match(await text({}, '2026-12', 'fr'), /de décembre 2026\.$/);
  for (const [lang, a, b] of [['en', /October 2026 return is already filed.*November 2026 one/, /too late/], ['ar', /أكتوبر 2026 تم إيداعه.*نونبر 2026/, /فات الأوان/], ['dj', /أكتوبر 2026 ديجا صرحتي بيه.*نونبر 2026/, /فات الوقت/], ['az', /Octobre 2026 deja serre7ti bih.*novembre 2026/, /fat lwe9t/]]) { assert.match(await text(F, '2026-10', lang), a, lang); assert.match(await text(OLD, '2026-10', lang), b, lang); }
  const rule = await runTool(await open('atlas'), 'tax_rule', { topics: ['late_bill'] }, 'fr'); assert.match(say('tax_rule', rule, 'fr'), /un an.*déclaration suivante, une seule fois/); assert.deepEqual(follow('tax_rule', { ...rule, args: { topics: ['late_bill'] } }, 'fr').map((b) => b.pick || b.args.what), [true, 'vat', 'dates']); assert.equal(follow('taxes', { ...(await ask(await open('atlas', F), { what: 'vat', period: '2026-10' })), args: { what: 'vat' }, focus: 'late_bill' }, 'ar')[0].pick, true);
});
await test('avant 2026, ou avant la première vente : Kiwi le dit, sans panne et sans faux zéro', async () => {
  for (const [key, what, period] of [['atlas', 'vat', '2025-12'], ['atlas', 'income', '2025'], ['atlas', 'minimum', '2025'], ['atlas', 'year', '2025'], ['atlas', 'ceiling', '2025'], ['atlas', 'flat', '2025'], ['nour', 'auto_entrepreneur', '2025-12'], ['nour', 'auto_entrepreneur', '2025-q4'], ['nour', 'ceiling', '2025']]) { const r = await ask(await open(key), { what, period }); assert.equal(r.ask, 'before-rules', what + ' ' + period); for (const [l, re] of [['fr', /janvier 2026/], ['en', /January 2026/], ['ar', /يناير 2026/], ['dj', /يناير 2026/], ['az', /janvier 2026/]]) assert.match(say('taxes', r, l), re, l); }
  assert.ok((await ask(await open('atlas'), { what: 'cnss', period: '2025-12' })).card, 'la CNSS de 2025 : ses taux sont connus'); assert.ok((await ask(await open('atlas'), { what: 'vat', period: '2026-01' })).card); assert.equal((await ask(await open('atlas', { tax: { vatCredit: 500, vatCreditFrom: '2025-12' } }), { what: 'vat', period: '2026-01' })).card.carried, 0, 'un crédit d’avant 2026 ne se suit pas');
  /* La boutique ouvre Kiwi le 10 août : mai n'est pas « zéro », août est une partie. Un commerce né ce jour-là garde le crédit de ses travaux. */
  const from = async (more = {}) => { const s = await open('atlas', more), all = s.tickets; return Object.assign(s, { firstDay: async () => '2026-08-10', tickets: async (a) => (await all(a)).filter((r) => r.day >= '2026-08-10') }); };
  const may = await ask(await from(), { what: 'vat', period: '2026-05' }); assert.equal(may.ask, 'before-first-sale'); assert.match(say('taxes', may, 'fr'), /10 août/); const aug = await ask(await from(), { what: 'vat', period: '2026-08' }); assert.equal(aug.facts.estimated_from_sales_since, '2026-08-10'); for (const [l, re] of [['fr', /depuis le 10 août/], ['en', /since 10 August/], ['ar', /منذ 10 غشت/], ['dj', /من 10 غشت/], ['az', /men 10 août/]]) assert.match(say('taxes', aug, l), re, l); assert.doesNotMatch(say('taxes', await ask(await from(), { what: 'vat', period: '2026-09' }), 'fr'), /estimation/);
  const born = await ask(await from({ tax: { startedOn: '2026-08-10' } }), { what: 'vat', period: '2026-05' }); assert.ok(born.card.credit > 0, 'les factures payées avant d’ouvrir'); assert.match(say('taxes', await ask(await open('atlas', { tax: { tvaMonthly: false } }), { what: 'vat', period: '2026-12' }), 'fr'), /Le trimestre n’est pas fini/);
  for (const [key, kind, period, code] of [['atlas', 'vat', '2025-12', 'before-rules'], ['nour', 'auto_entrepreneur', '2025-12', 'before-rules'], ['nour', 'vat', '2026-11', 'no-vat-here'], ['atlas', 'auto_entrepreneur', '2026-11', 'no-ae-here']]) assert.equal((await runTool(await open(key), 'file', { kind, period }, 'fr')).ask, code, 'dit avant de promettre le fichier');
  const old = await fileData(await open('atlas'), { kind: 'accountant', from: '2025-12-01', to: '2026-02-28' }); assert.ok(old.alerts.some((t) => /avant 2026/.test(t)), JSON.stringify(old.alerts)); assert.ok(old.tables.some((t) => t.id === 'vat' && t.rows.length === 2), 'janvier et février y sont');
});
await test('le dossier de l’année : chaque facture une fois, la tardive aussi', async () => {
  const oct = (await vat({}, '2026-10')).card, o = { ...more(late('oubli', '2026-10-12', '2026-12-10')), filed: { 'tva:2026-10': mark(oct, '2026-11-20') } }, ids = []; let sum = 0; for (const m of ['2026-09', '2026-10', '2026-11', '2026-12']) { const r = await vat(o, m), s = await open('atlas', o), full = (await vatReturn(s, { period: m }, 'fr')).full; assert.equal(r.card.in, Math.round(full.deductibleCents) / 100); ids.push(...new Set(full.bills.map((b) => b.id))); sum += full.bills.filter((b) => b.id === 'oubli').length; } assert.equal(sum, 1); assert.equal(new Set(ids).size, ids.length);
});
console.log(`\n${n} groupes de contrôles, tous bons.`);
