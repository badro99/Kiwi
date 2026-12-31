/* Kiwi AI · les noms et les dépenses par sujet.
 *
 *   node tools/kiwi-ai-names-test.mjs
 *
 * Une question sur une personne, une maison ou une chose n'a que deux réponses justes : ses chiffres à elle, ou « je ne trouve pas ».
 * Jamais ceux d'un autre au nom voisin, jamais le total de toute la boutique. Les montants sont refaits ici depuis les factures
 * de la base, sans passer par Kiwi AI. */
import assert from 'node:assert/strict';
import { desk } from './kiwi-ai/desk.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import fs from 'node:fs';
import { METHODS } from '../assets/expenses/engine.js';
import { nameOf } from '../assets/kiwi-ai/core/names.mjs';
import { writer } from '../assets/kiwi-ai/core/say/writer.mjs';

const { L, ask, chain, read, test, done } = await desk(['atlas', 'nour']);
const flat = (t) => String(t).replace(/[\u202f\u00a0]/g, ' '), spaced = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ' '), near = (a, b, why) => assert.ok(Math.abs(a - b) < 1, `${why} : ${a} au lieu de ${b}`);
/* Les factures telles que la page Dépenses les garde. */
const TODAY = '2026-12-24', bills = (k) => JSON.parse(L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'").get(L.shops[k].merchant).data).list.filter((x) => !x.deleted && x.date <= TODAY);
const total = (k, from, to, f = () => true) => bills(k).filter((x) => x.date >= from && x.date <= to && f(x)).reduce((t, x) => t + x.amountCents, 0) / 100, cat = (...c) => (x) => c.includes(x.category), told = (re) => (x) => re.test(`${x.supplier || ''} ${x.note || ''}`);
assert.ok(NOW && bills('atlas').length > 300);

await test('une lettre de plus, c’est quelqu’un d’autre : on le dit, et on propose les noms proches', async () => {
  for (const [q, word] of [['combien a vendu Karim Alaoui ?', 'Karim Alaoui'], ['combien a vendu Salma Alaoui ?', 'Salma Alaoui'], ['ch7al bi3at Rachida lyoum', 'Rachida'], ['heures de Salma Tazi', 'Salma Tazi'], ['كم باعت سلمى العلوي هذا الشهر؟', 'سلمى العلوي'], ['how much did Yasmine sell today?', 'Yasmine']]) { const r = await ask('atlas', q); assert.ok(r.p.ask, `${q} : ${r.text}`); assert.ok(r.text.includes(word), r.text); assert.doesNotMatch(flat(r.text), /\d{3}/, r.text); }
  const near = await ask('atlas', 'combien me doit Karim Alaoui ?'); assert.match(near.text, /Vouliez-vous dire .*Karim Lahlou/); const none = await ask('atlas', 'combien me doit Mounir ?'); assert.match(none.text, /Je ne trouve pas « Mounir »/);
  for (const q of ['combien a vendu Salma cette semaine ?', 'كم باعت سلمى هذا الشهر؟', 'ch7al bi3at Salma lyoum']) assert.equal((await ask('atlas', q)).call.args.seller, 'Salma Idrissi', q);
});
await test('une maison inconnue n’est pas une maison connue qui partage un mot', async () => {
  for (const q of ['combien je dois à Bricoma Express ?', 'combien j’ai dépensé chez Bricoma Express ?', 'commande pour Atlas Gaz', 'est-ce que je dois payer Tazi Express ?', 'combien j’ai payé à la Lydec ?']) { const r = await ask('atlas', q); assert.ok(r.p.ask, `${q} : ${r.text}`); assert.match(r.text, /Je ne trouve pas/); }
  const r = await ask('atlas', 'combien j’ai dépensé chez le boucher ?'); assert.equal(r.call.args.supplier, 'Boucherie El Amal'); near(r.p.facts.total, total('atlas', '2026-01-01', TODAY, (x) => x.supplier === 'Boucherie El Amal'), 'le boucher');
});
await test('une dette de zéro se dit : « ne vous doit rien », jamais ses achats', async () => {
  assert.match((await ask('atlas', 'combien me doit Karim Lahlou ?')).text, /ne vous doit rien/); assert.match((await ask('atlas', 'how much does Karim Lahlou owe me?')).text, /owes you nothing/); assert.match((await ask('atlas', 'شحال كنسال كريم لحلو')).text, /ما كتسال \*\*Karim Lahlou\*\* والو/); assert.match((await ask('atlas', 'ch7al katsal Karim Lahlou ?')).text, /Ma katsal \*\*Karim Lahlou\*\* walou/);
});

const YEAR = ['2026-01-01', TODAY], NOV = ['2026-11-01', '2026-11-30'];
await test('dépensé pour une chose : la même somme que les factures, dans les cinq écritures', async () => {
  const C = [
    [['combien j’ai dépensé en viande ?', 'how much did I spend on meat this year?', 'chhal sreft f lham?', 'ch7al khsert f lhem?', 'شحال صرفت على اللحم هاد العام؟'], total('atlas', ...YEAR, cat('meat'))],
    [['mes dépenses de viande en novembre', 'dépenses viande novembre', 'how much did I spend on meat last month?'], total('atlas', ...NOV, cat('meat'))],
    [['combien j’ai dépensé en électricité ?', 'combien j’ai payé d’eau ?', 'what does electricity cost me?', 'ch7al sreft f lma w do?', 'كم صرفت على الكهرباء والماء؟', 'شحال صرفت فالضو؟'], total('atlas', ...YEAR, cat('energy'))],
    [['combien j’ai dépensé en emballages ?', 'how much did I spend on packaging?', 'كم أنفقت على التغليف هذا العام؟'], total('atlas', ...YEAR, cat('packaging'))],
    [['combien m’a coûté l’internet cette année ?', 'what did I pay for internet this year?', 'l’internet me coûte combien ?', 'شحال خلصت ف الأنترنت؟', 'ch7al kay9am 3liya l’internet?'], total('atlas', ...YEAR, told(/internet/i))],
    [['combien m’a coûté le comptable cette année ?', 'how much did the accountant cost me this year?', 'combien m’a coûté la fiduciaire cette année ?', 'المحاسب شحال كيكلفني؟', 'شحال خسرت ف الكونطابل؟'], total('atlas', ...YEAR, told(/fiduciaire/i))],
    [['combien j’ai dépensé en poulet ?'], total('atlas', ...YEAR, told(/poulet|volaille/i))],
    [['combien j’ai dépensé en café cette année ?'], total('atlas', ...YEAR, told(/caf[ée]|torr[ée]faction/i))],
  ];
  for (const [Q, want] of C) { assert.ok(want > 100, Q[0]); for (const q of Q) { const r = await ask('atlas', q); assert.equal(r.call.name, 'expenses', q); near(r.p.facts.total, want, q); assert.equal(r.parts.length, 1, `${q} : une seule réponse`); } }
  const two = await ask('atlas', 'j’ai dépensé combien en café et en viande ?'); assert.equal(two.parts.length, 2); near(two.parts[1].r.facts.total, total('atlas', ...YEAR, cat('meat')), 'la viande');
});
await test('pas de case à ce nom : la case la plus proche, et la phrase le dit', async () => {
  const r = await ask('atlas', 'combien j’ai dépensé en lait ?'); assert.match(r.text, /Je n’ai pas « lait » à part/); near(r.p.facts.total, total('atlas', ...YEAR, cat('grocery')) + 120, 'épicerie, et les 120 MAD de courses pris dans la caisse ce matin');
  assert.match((await ask('atlas', 'how much did the plumber cost me this year?')).text, /I do not have “plumber” on its own/);
});
await test('jamais acheté : on le dit, sans un chiffre', async () => {
  for (const q of ['combien j’ai dépensé en jouets ?', 'combien j’ai dépensé pour la Coupe du monde ?', 'how much did the lawyer cost me this year?', 'combien me coûte Hassan ?']) { const r = await ask('atlas', q); assert.equal(r.p.ask, 'expense-unknown', `${q} : ${r.text}`); assert.doesNotMatch(flat(r.text), /\d/, r.text); }
});
await test('un article de la carte garde son prix de revient ; son achat, c’est « m’a coûté ce mois-là »', async () => {
  for (const q of ['combien me coûte le café ?', 'how much does the coffee cost me?', 'combien me coûte un tajine ?', 'شحال كيكلفني الطاجين؟']) assert.equal((await ask('atlas', q)).call.name, 'item', q);
  const r = await ask('atlas', 'combien m’a coûté le poulet le mois dernier ?'); assert.equal(r.call.name, 'expenses'); near(r.p.facts.total, total('atlas', ...NOV, told(/poulet|volaille/i)), 'poulet');
});
await test('le loyer prévu, et l’équipe : leur vrai montant, pas « aucune dépense »', async () => {
  for (const q of ['quel est mon loyer ?', 'combien je paie de loyer ?', 'how much is my rent?', 'شحال الكرا؟', 'كم صرفت على الكراء هذه السنة؟']) { const r = await ask('atlas', q); assert.equal(r.p.facts.planned_per_month_in_charges, 14000, q); assert.match(flat(r.text), /14[ ,]000/, q); }
  for (const q of ['combien j’ai dépensé en salaires ?', 'how much did I spend on staff?', 'combien me coûte mon équipe ?']) assert.equal((await ask('atlas', q)).call.name, 'team', q);
});
await test('« combien je dépense par mois ? » : factures, équipe et loyer, refait à la main ; par jour, la même somme', async () => {
  /* juin à novembre : six mois entiers */
  const b = total('atlas', '2026-06-01', '2026-11-30') / 6, r = await ask('atlas', 'combien je dépense par mois ?'), e = r.p.facts.per_month_with_everything; near(r.p.facts.per_month, b, 'factures'); near(e.fixed_costs, 14000, 'loyer'); near(e.salaries, 36358.94, 'équipe'); near(e.total, b + 14000 + 36358.94, 'tout'); assert.ok(flat(r.text).includes(spaced(e.total)), r.text);
  for (const q of ['how much do I spend per month?', 'كم أصرف في الشهر؟', 'شحال كنصرف ف الشهر؟', 'ch7al kansref f chher?', 'combien je dépense pour mon café par mois ?']) near((await ask('atlas', q)).p.facts.per_month_with_everything.total, e.total, q);
  for (const q of ['combien je dépense par jour ?', 'how much do I spend a day?', 'ch7al kansref f nhar?']) near((await ask('atlas', q)).p.facts.per_day_with_everything.total * 183, e.total * 6, q);
  const n = await ask('nour', 'combien je dépense par mois ?'); near(n.p.facts.per_month_with_everything.total, total('nour', '2026-06-01', '2026-11-30') / 6 + 4500, 'boutique'); assert.doesNotMatch(n.text, /équipe/);
});
await test('un montant qui manque se demande, puis se donne d’un chiffre', async () => {
  const [a, b] = await chain('atlas', 'j’ai payé le plombier', '450 dh'); assert.equal(a.p.ask, 'which-amount'); assert.match(a.text, /plombier/); assert.equal(b.card.row.amountCents, 45000); assert.equal(b.card.row.category, 'repairs');
  const [, d] = await chain('atlas', 'khellest Bricoma', '1200'); assert.deepEqual([d.card.row.amountCents, d.card.row.supplier], [120000, 'Bricoma']);
});
await test('chaque façon de payer une dépense a son nom, et une quantité son accord', async () => {
  for (const lang of ['fr', 'en', 'ar', 'dj', 'az']) for (const k of METHODS) assert.notEqual(nameOf('pay', k, lang), k, `${k} en ${lang}`);
  const w = writer('fr'); assert.equal(flat(w.qty('40 botte')), '40 bottes'); assert.equal(flat(w.qty('1 botte')), '1 botte'); assert.equal(flat(w.qty('81.4 kg')), '81,4 kg');
  const cards = fs.readFileSync(new URL('../assets/kiwi-ai/ui/cards.mjs', import.meta.url), 'utf8'); assert.doesNotMatch(cards, /x\.u\.n\([rs]\.(?:have|order|need)\)/, 'la carte écrit ses quantités comme la phrase');
});
await test('ce qu’on approuve est écrit au centime, partout', async () => {
  for (const [q, re] of [['j’ai payé 1200,50 dh à Torréfaction Médina par virement', /1 200,50 MAD[^]*1 679,50 MAD/], ['ajoute une dépense de 349,90 dh chez Bricoma', /349,90 MAD/], ['je dois 1499,95 dh à Bricoma', /1 499,95 MAD/], ['mets le café noir à 13,50', /13,50 MAD/]]) assert.match(flat((await ask('atlas', q)).text), re, q);
});
await test('une phrase sur l’argent n’est jamais lue comme le chiffre d’affaires', async () => {
  for (const q of ['how much did the accountant cost me this year?', 'combien m’a coûté le comptable ?', 'combien j’ai dépensé pour le Ramadan ?', 'what does electricity cost me?', 'combien me coûte Kiwi ?']) { const U = read('atlas', q); assert.ok(U.sure, q); assert.equal(U.calls[0].name, 'expenses', q); }
});
done();
