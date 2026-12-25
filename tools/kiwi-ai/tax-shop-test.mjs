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
import { periodAt } from '../../assets/kiwi-ai/core/tax.mjs';
import { dueDates } from '../../assets/kiwi-ai/core/tax-ma.mjs';
import { say } from '../../assets/kiwi-ai/core/say.mjs';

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
console.log(`\n${n} groupes de contrôles, tous bons.`);
