/* Kiwi AI · les questions de décision : « dois-je augmenter ma publicité ? », « wach nzid serveur? », « mon loyer est-il trop haut ? ».
 *
 *   node tools/kiwi-ai-decide-test.mjs          tout
 *   node tools/kiwi-ai-decide-test.mjs --lu     les phrases du carnet dont la lecture a changé, sans s'arrêter
 *
 * Le carnet (kiwi-ai/decide.json) garde des questions tapées comme un patron les tape, dans les cinq écritures, avec la lecture relue à
 * l'œil, et des phrases qui leur ressemblent sans demander un avis : celles-là ne doivent jamais recevoir une réponse de décision.
 * Les seuils des réponses sont recomptés ici à partir des faits de la boutique, sans passer par le code qui les écrit. */
import assert from 'node:assert/strict';
import { desk } from './kiwi-ai/desk.mjs';
import { of, writer } from '../assets/kiwi-ai/core/say.mjs';
import { decideWords } from '../assets/kiwi-ai/core/say/decide.mjs';
import book from './kiwi-ai/decide.json' with { type: 'json' };

const { ask, read, test, done } = await desk(['atlas', 'nour']), LANGS = ['fr', 'en', 'ar', 'dj', 'az'], show = process.argv.includes('--lu');
const tag = (U) => U.calls.map((c) => c.name + JSON.stringify(c.args)).join(' + ') + (U.focus ? ' ·' + U.focus : '') + (U.about != null ? ' ' + JSON.stringify(U.about) : '');
const words = (lang) => decideWords(writer(lang), lang, of(lang).by), count = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const clean = (t, why) => { assert.ok(t && t.trim(), `${why} : rien`); assert.doesNotMatch(t, /undefined|NaN|\[object|—|Infinity/, `${why} · ${t}`); assert.ok(count(t) <= 85, `${why} · ${count(t)} mots : ${t}`); };
const facts = async (shop, q) => (await ask(shop, q)).p.facts;

await test(`${book.yes.length} questions de décision : la bonne recherche, la bonne langue, une réponse courte`, async () => {
  const moved = [];
  for (const [lang, q, want] of book.yes) {
    const U = read('atlas', q), got = U.sure ? tag(U) : 'laissée à l’IA'; if (got !== want) { moved.push(`${q}\n    voulu ${want}\n    lu    ${got}`); continue; }
    if (lang) assert.ok(U.lang === lang || [U.lang, lang].every((x) => x === 'ar' || x === 'dj'), `${q} · répondu en ${U.lang}`);
    clean((await ask('atlas', q)).text, q);
  }
  if (show) console.log(moved.join('\n')); assert.equal(moved.length, 0, `${moved.length} lecture(s) ont changé :\n${moved.slice(0, 12).join('\n')}`);
});
await test(`${book.no.length} phrases qui y ressemblent : jamais une réponse de décision`, async () => {
  const taken = book.no.filter((q) => { const U = read('atlas', q); return U.sure && U.decided; }); assert.deepEqual(taken, []);
});

await test('publicité : le seuil couvre la dépense, en ventes à la caisse', async () => {
  for (const shop of ['atlas', 'nour']) {
    const f = await facts(shop, 'should I increase my marketing budget?'), keeps = f.gross_margin / f.sales_with_vat, spent = f.costs.find((x) => x.name === 'marketing').amount;
    for (const lang of LANGS) for (const [a, x] of [[{ kind: 'raise' }, 1000], [{ kind: 'raise', amount: 500 }, 500], [{ kind: 'cut' }, spent], [{ kind: 'work' }, spent]]) {
      const t = words(lang).profit.marketing(f, a), u = writer(lang), said = [...Array(400)].map((_, i) => (i + 1) * 10).filter((v) => t.includes(`**${u.m(v)} `)); clean(t, `${shop} ${lang} ${a.kind}`);
      const need = said.find((v) => v * keeps >= x - 1e-6); assert.ok(need && need * keeps < x * 1.12, `${shop} ${lang} ${a.kind} ${x} · seuil ${said} : ${t}`); assert.ok(t.includes(u.m(spent)), t);
    }
  }
});
await test('promotion et baisse des prix : combien d’articles en plus, et jamais « rentable » sous la marge', async () => {
  const f = await facts('atlas', 'should I lower my prices?'), x = f.gross_margin_pct;
  for (const lang of LANGS) for (const kind of ['promo_worth', 'lower_prices']) for (const pct of [5, 10, 20, 30]) {
    const t = words(lang).profit[kind](f, { pct }), more = (x / (x - pct) - 1) * 100, up = [...Array(100)].map((_, i) => i + 1).find((v) => t.includes(`**${writer(lang).p(v)} `)); clean(t, `${lang} ${kind} ${pct}`);
    assert.ok(up >= more - 0.1 && up < more + 1.1, `${lang} ${kind} ${pct} : ${up} au lieu de ${more} · ${t}`);
  }
  for (const lang of LANGS) { const thin = { ...f, gross_margin_pct: 18 }, t = words(lang).profit.promo_worth(thin, { pct: 20 }); clean(t, lang); assert.ok(!t.includes(writer(lang).p(20) + ' '.repeat(1) + 'd’articles')); assert.match(t, /perte|loss|خسارة|khsara/, t); }
  const two = words('en').profit.promo_worth(f, { pct: 50, free: true }), k = x / (x - 50), said = +/\*\*([\d.]+) times/.exec(two)[1]; assert.ok(said >= k && said <= k + 0.5, `${said} pour ${k}`);
});
await test('augmentation : le vrai coût, comparé à ce qui reste ; sans salaire entré, on le dit', async () => {
  const f = await facts('atlas', 'should I give my team a 10% raise?'), sum = (...k) => f.costs.filter((x) => k.includes(x.name)).reduce((t, x) => t + x.amount, 0), net = sum('staff_pay'), all = net + sum('employer_social_charges_estimate');
  for (const lang of LANGS) {
    const u = writer(lang), one = words(lang).profit.raise_pay(f, { amount: 500, who: 'Salma' }), team = words(lang).profit.raise_pay(f, { all: true, pct: 10 }), prize = words(lang).profit.raise_pay(f, { amount: 1000, bonus: true }); for (const t of [one, team, prize]) clean(t, lang);
    assert.ok(one.includes(u.m(Math.round(500 * all / net / 10) * 10)) && one.includes('Salma'), one); assert.ok(team.includes(u.m(Math.round(all * 0.1 / 100) * 100)), team); assert.ok(prize.includes(u.m(Math.round(1000 * all / net / 100) * 100)), prize);
    const loss = words(lang).profit.raise_pay({ ...f, result_before_income_tax: -4000, result_without_one_off: undefined, one_off_purchases_included: [] }, { amount: 500 }); clean(loss, lang); assert.ok(loss.includes(u.m(4000)) && !/[-−]\s?4/.test(loss), loss);
  }
  assert.match((await ask('nour', 'should I give my staff a raise?')).text, /no salary is entered in Team/); assert.match((await ask('nour', 'are my salaries too high?')).text, /Enter the salaries in Team/);
});
await test('heures : la moyenne par jour recomptée ; une heure après minuit vient après 23 h', async () => {
  const f = await facts('atlas', 'should I close at 21h?'), days = (Date.parse(f.period.to) - Date.parse(f.period.from)) / 864e5 + 1, from = f.hours.filter((x) => { const h = parseInt(x.name, 10); return h >= 21 || h < 5; }).reduce((t, x) => t + x.amount, 0);
  for (const lang of LANGS) { const t = words(lang).sales.close_hours(f, { kind: 'close', hour: 21 }); clean(t, lang); assert.ok(t.includes(writer(lang).m(Math.round(from / days / 100) * 100)), t); }
  const night = { period: { from: '2026-12-01', to: '2026-12-10' }, hours: [{ name: '20h', amount: 8000 }, { name: '23h', amount: 1000 }, { name: '1h', amount: 500 }] }, t = words('fr').sales.close_hours(night, { kind: 'close' }); assert.match(t, /\*\*1\sh\*\*.*\*\*50\sMAD\spar\sjour\*\*/, t);
  for (const lang of LANGS) assert.equal(words(lang).sales.close_hours({ ...night, hours: [] }, { kind: 'close' }), '');
});
await test('livraison : ce qui reste sur 100, commission dite ou en exemple', async () => {
  const f = await facts('atlas', 'should I lower my prices?'), k = Math.round(f.gross_margin / f.sales_with_vat * 100);
  for (const lang of LANGS) { const u = writer(lang), t = words(lang).profit.commission(f, { kind: 'stop', pct: 25 }); clean(t, lang); assert.ok(t.includes(u.m(k)) && t.includes(u.m(k - 25)) && t.includes(u.p(25)), t); clean(words(lang).profit.commission(f, { kind: 'start', pct: 70 }), lang); }
});
await test('un poste trop haut, où va l’argent : le bon rang, et un mois perdant n’a rien « gardé »', async () => {
  const f = await facts('atlas', 'is my rent too high?'), rent = f.costs.find((x) => x.name === 'rent').amount;
  for (const lang of LANGS) {
    const u = writer(lang), t = words(lang).profit.cost_high(f, { cost: 'rent' }), s = words(lang).profit.save(f); clean(t, lang); clean(s, lang); assert.ok(t.includes(u.m(rent)) && t.includes(u.p(rent / f.sales_without_vat * 100)), t); assert.ok(s.includes(u.m(f.cost_of_goods)), s);
    const loss = { ...f, result_before_income_tax: -6393, result_without_one_off: undefined, one_off_purchases_included: [] }; for (const x of [words(lang).profit.cost_high(loss, { cost: 'rent' }), words(lang).profit.save(loss), words(lang).profit.marketing(loss, { kind: 'raise' })]) { clean(x, lang); assert.ok(x.includes(u.m(6393)) && !/[-−]\s?6/.test(x), x); }
    clean(words(lang).profit.save({ ...f, costs: [], cost_of_goods: 0 }), lang);
  }
});
await test('un plat, du matériel, un décor, un fournisseur : le chiffre vient des faits', async () => {
  const d = (await ask('atlas', 'should I remove mint tea from the menu?')).p.facts, f = await facts('atlas', 'should I lower my prices?'), g = await facts('atlas', 'should I change supplier?'), keeps = f.gross_margin / f.sales_with_vat;
  for (const lang of LANGS) {
    const u = writer(lang), W = words(lang), off = W.item.dish_off(d); clean(off, lang); assert.ok(off.includes(u.m(d.margin_per_unit * d.last_30_days.sold)), off); clean(W.item.dish_off({ item: 'Café noir', last_30_days: { sold: 0 } }), lang);
    const add = W.profit.dish_add(f), price = [...Array(60)].map((_, i) => i + 1).find((v) => add.includes(`**${u.m(v)}**`)), exVat = price / (f.sales_with_vat / f.sales_without_vat); clean(add, lang); assert.ok((exVat - 10) / exVat * 100 >= f.gross_margin_pct && price < 10 / (1 - f.gross_margin_pct / 100) * 1.25, `${price} · ${add}`);
    const look = W.profit.decor(f, { amount: 5000 }), back = [...Array(300)].map((_, i) => (i + 1) * 50).find((v) => look.includes(`**${u.m(v)} `)); clean(look, lang); assert.ok(back * keeps >= 5000 && back * keeps < 5600, `${back} · ${look}`); clean(W.profit.buy_gear(f), lang);
    const x = g.went_up[0], sup = W.supplier_prices.change_supplier(g); clean(sup, lang); assert.ok(sup.includes(x.supplier) && sup.includes(u.m(x.price_now)) && sup.includes(u.m(x.price_before)) && sup.includes(u.m(x.extra_cost_per_month)), sup);
  }
});
await test('la langue de la question est celle de la réponse', async () => {
  for (const [q, lang] of [['buy one get one free, good idea?', 'en'], ['does 20% discount bring real clients or just cheap people', 'en'], ['wach l affaire mrglan ola la', 'az'], ['un acheté un offert, bonne idée ?', 'fr']]) assert.equal(read('atlas', q).lang, lang, q);
});
done(); process.exit(0);
