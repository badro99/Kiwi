/* Kiwi AI · les questions de décision : « dois-je augmenter ma publicité ? », « wach nzid serveur? », « mon loyer est-il trop haut ? ».
 *
 *   node tools/kiwi-ai-decide-test.mjs          tout
 *   node tools/kiwi-ai-decide-test.mjs --lu     les phrases du carnet dont la lecture a changé, sans s'arrêter
 *
 * Le carnet (kiwi-ai/decide.json) garde des questions tapées comme un patron les tape, dans les cinq écritures, avec la lecture relue à
 * l'œil, et des phrases qui leur ressemblent sans demander un avis : celles-là ne doivent jamais recevoir une réponse de décision.
 * Une phrase dont un mot reste inexpliqué n'est pas répondue par les règles : elles donnent leur piste, et l'IA choisit (verdict.mjs).
 * Les seuils des réponses sont recomptés ici à partir des faits de la boutique, sans passer par le code qui les écrit. */
import assert from 'node:assert/strict';
import { desk } from './kiwi-ai/desk.mjs';
import { of, writer } from '../assets/kiwi-ai/core/say.mjs';
import { decideWords } from '../assets/kiwi-ai/core/say/decide.mjs';
import { settle } from '../assets/kiwi-ai/core/read/both.mjs';
import { tidy } from '../functions/api/agent/_reader.js';
import { words as known } from '../assets/kiwi-ai/core/known.mjs';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { localShop } from './kiwi-ai/shop-local.mjs';
import book from './kiwi-ai/decide.json' with { type: 'json' };

const { ask, read: understood, chain, test, done } = await desk(['atlas', 'nour']), LANGS = ['fr', 'en', 'ar', 'dj', 'az'], show = process.argv.includes('--lu');
const tag = (U) => U.calls.map((c) => c.name + JSON.stringify(c.args)).join(' + ') + (U.focus ? ' ·' + U.focus : '') + (U.about != null ? ' ' + JSON.stringify(U.about) : '');
const words = (lang) => decideWords(writer(lang), lang, of(lang).by), count = (t) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const clean = (t, why) => { assert.ok(t && t.trim(), `${why} : rien`); assert.doesNotMatch(t, /undefined|NaN|\[object|—|Infinity|ch7er/, `${why} · ${t}`); assert.ok(count(t) <= 85, `${why} · ${count(t)} mots : ${t}`); };
const quoted = new Map(), keepQuotes = (t, lang) => { for (const m of t.matchAll(/[«“] ?([^»”]{12,}?[?؟]) ?[»”]/g)) quoted.set(m[1].trim(), lang); };
const facts = async (shop, q) => (await ask(shop, q)).p.facts;

await test(`${book.yes.length} questions de décision : la bonne recherche, la bonne langue, une réponse courte`, async () => {
  const moved = []; let alone = 0, hint = 0, open = 0;
  for (const [lang, q, want] of book.yes) {
    const U = understood('atlas', q), got = tag(U); if (!U.sure && !U.guessed) { open++; if (show) console.log(`laissée à l’IA, sans piste : ${q}`); continue; }
    if (got !== want) { moved.push(`${q}\n    voulu ${want}\n    lu    ${got}`); continue; } if (!U.sure) { hint++; continue; } alone++;
    if (lang) assert.ok(U.lang === lang || [U.lang, lang].every((x) => x === 'ar' || x === 'dj'), `${q} · répondu en ${U.lang}`);
    const t = (await ask('atlas', q)).text; clean(t, q); keepQuotes(t, U.lang);
  }
  if (show) console.log(moved.join('\n'), { alone, hint, open }); assert.equal(moved.length, 0, `${moved.length} lecture(s) ont changé :\n${moved.slice(0, 12).join('\n')}`);
  assert.ok(alone >= 330, `${alone} répondues sans l’IA`); assert.ok(open <= 8, `${open} sans piste`);
});
/* La façon la plus courte de le demander : « should I do ads? », « كيفاش نبيع كتر؟ ». Celles-là n'attendent jamais l'IA. */
await test(`${book.plain.length} questions dites au plus simple : toutes répondues sans l’IA`, async () => {
  const moved = book.plain.filter(([, q, want]) => { const U = understood('atlas', q); return !U.sure || tag(U) !== want; }).map(([, q, want]) => `${q}\n    voulu ${want}\n    lu    ${tag(understood('atlas', q)) || 'rien'}`);
  assert.equal(moved.length, 0, `${moved.length} lecture(s) ont changé :\n${moved.slice(0, 12).join('\n')}`);
  for (const [, q] of book.plain) clean((await ask('atlas', q)).text, q);
});
await test(`${book.no.length} phrases qui y ressemblent : jamais une réponse de décision`, async () => {
  const taken = book.no.filter((q) => { const U = understood('atlas', q); return U.sure && U.decided; }); assert.deepEqual(taken, []);
});

/* Ce que le vrai petit modèle a répondu (29 déc. 2026) à des phrases neuves, écrites par un autre que l'auteur des règles. */
const HEARD = [
  ['worth putting 500dh into insta ads this weekend?', '{"tool":"decide","args":{"about":"ads","amount":500}}', 'profit ·marketing {"kind":"raise","amount":500}'],
  ['Glovo wants 30% from me, do I still make anything if i sign up', '{"tool":"decide","args":{"about":"delivery_app","app":"glovo","percent":30}}', 'sales profit ·delivery_decide {"kind":"start","channel":"glovo","pct":30}'],
  ['Thinking of staying open till 1am on Fridays, worth the extra hours?', '{"tool":"decide","args":{"about":"hours","do":"open","hour":1}}', 'sales ·close_hours {"kind":"stay","hour":1}'],
  ['almost a third of sales goes on wages... is that normal for us', '{"tool":"decide","args":{"about":"health"}}', 'profit ·cost_high {"cost":"staff"}'],
  ['ندفع ٧ آلاف درهم إيجار في حي شعبي هل هذا كثير مقارنة بمبيعاتنا؟', '{"tool":"think","args":{"about":"too_high","cost":7000,"type":"rent"}}', 'profit ·cost_high {"cost":"rent"}'],
  ['People keep asking for tacos but we would need a bunch of new ingredients, should we add them', '{"tool":"decide","args":{"about":"add_dish","item":"tacos"}}', 'profit ·dish_add'],
  ['should i cut the price of the lobster', '{"tool":"decide","args":{"about":"prices_down","item":"lobster"}}', null],   // un plat que la boutique n'a pas : le grand modèle
  ['would a free coffee with breakfast bring in enough extra sales?', '{"tool":"think"}', null],
  ['nboosté reel dyal burger wla nkheli reach naturel ?', '{"tool":"decide","args":{"about":"ads","amount":300}}', 'profit ·marketing {"kind":"raise"}'],   // 300 n'est pas dans la phrase
  ['Le loyer bouffe 20% du chiffre c’est trop pour un café à Maarif ?', '{"tool":"decide","args":{"about":"save"}}', 'profit ·cost_high {"cost":"rent"}'],
  ['الموز يفسد بسرعة عندنا هل أطلب نصف الكمية كل يومين بدل طلبية الأسبوع؟', '{"tool":"decide","args":{"about":"supplier"}}', null],   // une quantité, pas un fournisseur
  ['هل أترك المخبزة التي نتعامل معها وأشتري الخبز من الفرن المجاور بسعر أقل؟', '{"tool":"decide","args":{"about":"supplier"}}', 'supplier_prices ·change_supplier {}'],
  ['ثمن البيض زاد مرتين هل أرفع سعر الفطور درهمين', '{"tool":"think","args":{"about":"raise","item":"breakfast","amount":2}}', null],   // un prix, pas une paie
  ['my cook wants more money, can we manage', '{"tool":"decide","args":{"about":"raise","who":"Karim"}}', 'profit ·raise_pay {}'],   // Karim non plus
];
await test('l’IA choisit le sujet, jamais un chiffre ni un nom que la phrase ne dit pas', async () => {
  const { shop } = await localShop('atlas'), W = (await known(shop)).card;
  for (const [q, raw, want] of HEARD) {
    const V = settle(understood('atlas', q), tidy(raw), W, null); if (want == null) { assert.ok(!V.sure && V.deep, `${q} · ${tag(V)}`); continue; }
    assert.ok(V.sure, q); const got = V.calls.map((c) => c.name).join(' ') + ' ·' + V.focus + (V.about != null ? ' ' + JSON.stringify(V.about) : ''); assert.equal(got, want, q);
  }
  for (const raw of ['{"tool":"decide","args":{"about":"the weather"}}', '{"tool":"decide"}', '{"tool":"think","args":{"about":"The owner asks a lot"}}']) assert.deepEqual(tidy(raw), { think: true }, raw);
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
    const t = words(lang).profit[kind](f, { pct }), more = (x / (x - pct) - 1) * 100, up = [...Array(100)].map((_, i) => i + 1).find((v) => [' ', '**'].some((z) => t.includes(`**${writer(lang).p(v)}${z}`) && !(v === pct && z === '**'))); clean(t, `${lang} ${kind} ${pct}`);
    assert.ok(up >= more - 0.1 && up < more + 1.1, `${lang} ${kind} ${pct} : ${up} au lieu de ${more} · ${t}`);
  }
  for (const lang of LANGS) { const thin = { ...f, gross_margin_pct: 18 }, t = words(lang).profit.promo_worth(thin, { pct: 20 }); clean(t, lang); assert.ok(!t.includes(writer(lang).p(20) + ' '.repeat(1) + 'd’articles')); assert.match(t, /perte|loss|خسارة|khsara/, t); }
  const two = words('en').profit.promo_worth(f, { pct: 50, free: true }), k = x / (x - 50), said = +/\*\*([\d.]+) times/.exec(two)[1]; assert.ok(said >= k && said <= k + 0.11, `${said} pour ${k}`);
});
await test('augmentation : le vrai coût, comparé à ce qui reste ; sans salaire entré, on le dit', async () => {
  const f = await facts('atlas', 'should I give my team a 10% raise?'), sum = (...k) => f.costs.filter((x) => k.includes(x.name)).reduce((t, x) => t + x.amount, 0), net = sum('staff_pay'), all = net + sum('employer_social_charges_estimate');
  for (const lang of LANGS) {
    const u = writer(lang), one = words(lang).profit.raise_pay(f, { amount: 500, who: 'Salma' }), team = words(lang).profit.raise_pay(f, { all: true, pct: 10 }), prize = words(lang).profit.raise_pay(f, { amount: 1000, bonus: true }); for (const t of [one, team, prize]) clean(t, lang);
    assert.ok(one.includes(u.m(Math.round(500 * all / net / 10) * 10)) && one.includes('Salma'), one); assert.ok(team.includes(u.m(Math.round(all * 0.1 / 100) * 100)), team); assert.ok(prize.includes(u.m(Math.round(1000 * all / net / 100) * 100)), prize);
    const loss = words(lang).profit.raise_pay({ ...f, result_before_income_tax: -4000, result_without_one_off: undefined, one_off_purchases_included: [] }, { amount: 500 }); clean(loss, lang); assert.ok(loss.includes(u.m(4000)) && !/[-−]\s?4/.test(loss), loss);
  }
  assert.match((await ask('nour', 'should I give my staff a raise?')).text, /no salaries are entered in Team/); assert.match((await ask('nour', 'are my salaries too high?')).text, /Enter the salaries in Team/);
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
    const add = W.profit.dish_add(f), price = [...Array(120)].map((_, i) => i + 1).find((v) => add.includes(`**${u.m(v)}**`)), exVat = price / (f.sales_with_vat / f.sales_without_vat); clean(add, lang); assert.ok((exVat - 20) / exVat * 100 >= f.gross_margin_pct && price < 20 / (1 - f.gross_margin_pct / 100) * 1.25, `${price} · ${add}`);
    const look = W.profit.decor(f, { amount: 5000 }), back = [...Array(300)].map((_, i) => (i + 1) * 50).find((v) => look.includes(`**${u.m(v)} `)); clean(look, lang); assert.ok(back * keeps >= 5000 && back * keeps < 5600, `${back} · ${look}`); clean(W.profit.buy_gear(f), lang);
    const x = g.went_up[0], sup = W.supplier_prices.change_supplier(g); clean(sup, lang); assert.ok(sup.includes(x.supplier) && sup.includes(u.m(x.price_now)) && sup.includes(u.m(x.price_before)) && sup.includes(u.m(x.extra_cost_per_month)), sup);
  }
});
await test('un plat vendu à perte, un coût inconnu, un achat sans hausse : la réponse change de sens', async () => {
  const base = { item: 'Jus de grenade', price: 20, cost: 23, margin_per_unit: -3, last_30_days: { sold: 40, sales: 800 } };
  for (const lang of LANGS) {
    const u = writer(lang), W = words(lang), off = W.item.dish_off(base); clean(off, lang); assert.ok(off.includes(u.m(120)) && !/[-−]\s?120/.test(off) && !off.includes(u.m(800)), off);
    const blind = W.item.dish_off({ ...base, cost: null, margin_per_unit: null }); clean(blind, lang); assert.ok(blind.includes(u.m(800)), blind);
    const none = W.supplier_prices.change_supplier({ went_up: [], went_down: [], unchanged: [] }), flat = W.supplier_prices.change_supplier({ went_up: [], went_down: [], unchanged: ['Lait'] }); clean(none, lang); clean(flat, lang); assert.notEqual(none, flat);
    const up1 = { went_up: [{ item: 'Œufs', supplier: 'Ferme A', unit: 'plateau', price_before: 40, price_now: 45, extra_cost_per_month: 200, cheaper_at: { supplier: 'Ferme B', price: 47 } }] }, t = W.supplier_prices.change_supplier(up1); clean(t, lang); assert.ok(t.includes('/ plateau') && !t.includes('Ferme B'), t);
    assert.ok(W.supplier_prices.change_supplier({ went_up: [{ ...up1.went_up[0], cheaper_at: { supplier: 'Ferme B', price: 41 } }] }).includes('Ferme B'));
  }
  assert.match(words('fr').item.dish_off(base), /^Oui/); assert.match(words('en').item.dish_off(base), /^Yes/);
});
await test('rester ouvert, ouvrir plus tard : la bonne heure et le bon conseil', async () => {
  const f = { period: { from: '2026-12-01', to: '2026-12-10' }, hours: [{ name: '8h', amount: 500 }, { name: '12h', amount: 6000 }, { name: '21h', amount: 1500 }] };
  for (const lang of LANGS) {
    const u = writer(lang), H = words(lang).sales.close_hours, stay = H(f, { kind: 'stay', hour: 1 }), later = H(f, { kind: 'open', later: true }); clean(stay, lang); clean(later, lang);
    assert.ok(stay.includes(u.m(150)) && !stay.includes(u.m(800)), stay); assert.ok(later.includes(u.m(50)), later); assert.notEqual(stay, H(f, { kind: 'close', hour: 21 }));
  }
  assert.deepEqual(['should I close at 8pm?', 'should I stay open until midnight?', 'should I open later?'].map((q) => JSON.parse(JSON.stringify(understood('atlas', q).about))), [{ kind: 'close', hour: 20 }, { kind: 'stay', hour: 24 }, { kind: 'open', later: true }]);
});
/* « Nour » ferme le dimanche : deux remboursements faits ce jour-là en faisaient un jour à −300 DH. */
await test('un jour fermé n’est pas un mauvais jour, et le midi n’est pas « creux » quand c’est le meilleur moment', async () => {
  const day = (await ask('nour', 'should I open on Sundays?')).text; assert.match(day, /closed on Sundays/); assert.doesNotMatch(day, /[−-]\d/);
  assert.doesNotMatch((await ask('nour', 'quel est mon jour le plus faible ?')).text, /dimanche/);
  const noon = (await ask('atlas', 'how do I pull more walk-ins at lunch?')).text; assert.match(noon, /^At lunch, .*sell the most/); assert.doesNotMatch(noon, /quietest/);
  assert.match((await ask('atlas', 'comment remplir le café aux heures creuses ?')).text, /^Vos heures les plus creuses/);
});
await test('un achat exceptionnel sort de son propre poste', async () => {
  const f = await facts('atlas', 'is my rent too high?'), two = { ...f, vat_inside: 0, costs: [...f.costs.filter((x) => !['equipment', 'repairs'].includes(x.name)), { name: 'equipment', amount: 900 }, { name: 'repairs', amount: 12000 }], one_off_purchases_included: [{ what: 'Four', category: 'repairs', amount: 11000 }], result_without_one_off: 30000 };
  const t = words('fr').profit.cost_high(two, { cost: 'repairs' }); assert.ok(t.includes(writer('fr').m(1000)), t); assert.ok(words('fr').profit.cost_high(two, { cost: 'equipment' }).includes(writer('fr').m(900)));
});
await test('les questions que la réponse propose de poser sont comprises', async () => {
  const f = await facts('atlas', 'is my rent too high?'), h = await facts('atlas', 'should I close at 21h?');
  for (const lang of LANGS) { const W = words(lang); for (const k of ['staff', 'goods', 'rent', 'other']) keepQuotes(W.profit.cost_high({ ...f, costs: [...f.costs, { name: 'other', amount: 50 }] }, { cost: k }), lang); for (const t of [W.profit.save(f), W.profit.buy_gear(f), W.profit.raise_pay(f, {}), W.sales.fill_hours(h, {})]) keepQuotes(t, lang); }
  const lost = [...quoted].filter(([q]) => { const U = understood('atlas', q); return !U.sure; }); assert.deepEqual(lost, []); assert.ok(quoted.size >= 20, String(quoted.size));
});
await test('la langue de la question est celle de la réponse', async () => {
  for (const [q, lang] of [['buy one get one free, good idea?', 'en'], ['does 20% discount bring real clients or just cheap people', 'en'], ['wach l affaire mrglan ola la', 'az'], ['un acheté un offert, bonne idée ?', 'fr']]) assert.equal(understood('atlas', q).lang, lang, q);
});
/* « kifach nbi3 kter? » tapé après une question en français recevait sa réponse en français : trop court, il suivait la conversation. */
await test('une question courte garde sa langue au milieu d’une conversation, et une suite garde celle de la conversation', async () => {
  const card = (await known((await localShop('atlas')).shop)).card, first = { fr: 'combien j’ai vendu hier ?', en: 'how much did I sell yesterday?', az: 'ch7al be3t lbare7?', dj: 'شحال بعت البارح؟', ar: 'كم بعت أمس؟' }, prev = Object.fromEntries(LANGS.map((l) => [l, understand(first[l], card, null, { screen: 'fr' })]));
  const kin = (a, b) => a === b || [a, b].every((x) => x === 'ar' || x === 'dj'), lost = [];
  for (const [l, q] of book.plain) if (l) for (const p of LANGS) { const got = understand(q, card, prev[p], { screen: 'fr' }).lang; if (!kin(got, l)) lost.push(`${p} → ${l} : ${got} · ${q}`); }
  assert.deepEqual(lost, []);
  for (const [p, q, want] of [['fr', 'kifach nbi3 kter?', 'az'], ['ar', 'واش نسد بكري؟', 'dj'], ['fr', 'why?', 'en'], ['az', 'et hier ?', 'az'], ['az', 'merci', 'az'], ['en', 'latte?', 'en'], ['fr', 'w lbare7?', 'fr'], ['dj', 'والبارح؟', 'dj'], ['ar', '10%', 'ar'], ['dj', '300 dh', 'dj'], ['az', '5 %', 'az'], ['en', '2000', 'en'], ['fr', '21h ?', 'fr']]) assert.equal(understand(q, card, prev[p], { screen: 'fr' }).lang, want, `${p} → ${q}`);
});
/* Le conseil parlait d'un prix à revoir, et la fiche dessous de la TVA à payer. */
await test('« comment vendre plus ? » : la fiche montre les points du texte, et la liste du jour reste entière', async () => {
  for (const s of ['atlas', 'nour']) for (const q of ['comment vendre plus ?', 'how do I sell more?', 'kifach nbi3 kter?']) {
    const { parts, text } = await ask(s, q), rows = parts[0].r.card.rows; assert.equal(rows.length, (text.match(/^\d\. /gm) || []).length, `${s} · ${q}`); assert.ok(!rows.some((r) => r.id === 'tax' || r.id === 'owed'), `${s} · ${q}`);
    const line = text.match(/^\d\. .*$/gm); rows.forEach((r, i) => { const name = r.reprice || r.remove || (r.first ? [].concat(r.first)[0] : r.item); assert.ok(line[i].includes(name), `${s} · ${q} · ${name} · ${line[i]}`); });
  }
  assert.doesNotMatch((await ask('nour', 'comment vendre plus ?')).text, /plats?\b/); assert.ok((await ask('atlas', 'quoi de neuf aujourd’hui ?')).parts[0].r.card.rows.some((r) => r.id === 'tax'));
});
/* « dois-je fermer le lundi ? » puis « et dimanche ? » : la conversation ne retenait que le sujet, et répondait « votre jour le plus calme est le dimanche ». */
await test('la suite d’une décision repart avec le nouveau détail : un jour, une heure, un poste, un pourcentage, un montant', async () => {
  const NEXT = [['should I close on Mondays?', 'and Sundays?', 'open_day', 0], ['dois-je fermer le lundi ?', 'et mardi ?', 'open_day', 2], ['wach nsedd nhar tnin?', 'w l7ed?', 'open_day', 0], ['واش نسد نهار الاثنين؟', 'والأحد؟', 'open_day', 0], ['هل أغلق يوم الاثنين؟', 'والجمعة؟', 'open_day', 5], ['should I close on Mondays?', 'tuesday and wednesday?', 'open_day', [2, 3]],
    ['dois-je fermer à 21h ?', 'et à 22h ?', 'close_hours', { kind: 'close', hour: 22 }], ['comment remplir le café le matin ?', 'et le soir ?', 'fill_hours', { part: 'evening' }], ['est-ce que je paie trop mes employés ?', 'et le loyer ?', 'cost_high', { cost: 'rent' }], ['is my rent too high?', 'and in October?', 'cost_high', { cost: 'rent' }], ['wach lkra ghali bezzaf?', 'w f octobre?', 'cost_high', { cost: 'rent' }],
    ['dois-je baisser mes prix ?', 'et de 5 % ?', 'lower_prices', { pct: 5 }], ['dois-je faire une promo ?', '20 %', 'promo_worth', { pct: 20 }], ['should I give my staff a raise?', '300 dh', 'raise_pay', { amount: 300, all: true }], ['should I buy a new oven?', 'for 30,000', 'afford', 30000]];
  const plain = (x) => JSON.parse(JSON.stringify(x)); for (const [q, then, focus, about] of NEXT) { const [, b] = await chain('atlas', q, then); assert.equal(b.U.focus, focus, `${q} ▸ ${then}`); assert.deepEqual(plain(b.U.about), about, `${q} ▸ ${then}`); }
  const [, fee] = await chain('atlas', 'est-ce que Glovo vaut le coup ?', 'et avec 25 % ?'); assert.match(fee.text, /Avec 25\s%\sde commission/u); const [, pay] = await chain('atlas', 'should I hire someone?', 'at 4,000'); assert.equal(pay.call.args.net, 4000);
  /* Ce qui a son propre sujet reste une question à lui, et une suite à deux sens va à l'IA. */
  for (const [q, then, name, period] of [['should I close on Mondays?', 'and last Sunday?', 'sales', 'last_sunday'], ['should I close on Mondays?', 'and yesterday?', 'sales', 'yesterday'], ['should I close on Mondays?', 'how much did I sell last Sunday?', 'sales', 'last_sunday']]) { const [, b] = await chain('atlas', q, then); assert.equal(b.call.name, name); assert.equal(b.call.args.period, period); assert.ok(!b.U.focus, then); }
  for (const [q, then] of [['should I close on Mondays?', 'and at 9pm?'], ['should I close at 9pm?', 'and on Sundays?'], ['dois-je faire une promo ?', '-30% sur latte']]) { const one = await ask('atlas', q); assert.ok(!understood('atlas', then, one.memory).sure, `${q} ▸ ${then}`); }
});
/* « 300 dh de plus pour l'équipe » prenait 10 % de la masse salariale et disait « pour une personne ». */
await test('une augmentation pour toute l’équipe se compte par personne payée, et deux jours se comptent tous les deux', async () => {
  const f = await facts('atlas', 'should I give my staff a 300 dh raise?'), sum = (...k) => f.costs.filter((x) => k.includes(x.name)).reduce((t, x) => t + x.amount, 0), net = sum('staff_pay'), rate = (net + sum('employer_social_charges_estimate')) / net, team = (await (await localShop('atlas')).shop.team()).members.filter((m) => m.pay > 0 || m.hourly > 0).length; assert.ok(team > 1); assert.equal(f.people_paid, team);
  for (const lang of LANGS) {
    const u = writer(lang), W = words(lang).profit, t = W.raise_pay(f, { amount: 300, all: true }), alone = W.raise_pay({ ...f, people_paid: undefined }, { amount: 300, all: true }); clean(t, lang); clean(alone, lang);
    assert.ok(t.includes(u.m(Math.round(300 * team * rate / 100) * 100)) && t.includes(String(team)), t); assert.ok(alone.includes(u.m(Math.round(300 * rate / 10) * 10)) && !alone.includes(u.m(f.result_without_one_off)), alone);
  }
  const days = (await ask('atlas', 'how much do I sell per weekday in the last 90 days?')).p.facts.weekdays, of = (n) => days.find((x) => x.name === n).average_per_day;
  for (const [q, l, a, b] of [['should I close on Mondays and Tuesdays?', 'en', 'Monday', 'Tuesday'], ['wach nsedd tnin w tlata?', 'az', 'Monday', 'Tuesday'], ['should I close weekends?', 'en', 'Saturday', 'Sunday'], ['هل أغلق السبت والأحد؟', 'ar', 'Saturday', 'Sunday']]) { const t = (await ask('atlas', q)).text, u = writer(l); for (const x of [of(a), of(b), Math.round((of(a) + of(b)) * 0.0433) * 100]) assert.ok(t.includes(u.m(x)), `${q} · ${u.m(x)} · ${t}`); }
});
/* « f ch7er » et « f chher » dans la même conversation : le mois s'écrit d'une seule façon, et Kiwi comprend les deux. */
await test('en darija, le mois s’écrit pareil partout, et les deux façons de le taper se comprennent', async () => {
  let months = 0; for (const q of ['kifach nbi3 kter?', 'chno a7sen chher 3endi?', 'wach rbe7t had chher?', 'wach nzid f taman?', 'ch7al khasni nbi3 bach nkhelles kolchi?']) { const t = (await ask('atlas', q)).text; if (!t) continue; assert.doesNotMatch(t, /ch7er/, `${q} · ${t}`); months += (t.match(/chher/g) || []).length; } assert.ok(months > 0, 'aucune réponse ne parle du mois');
  const pick = (q) => { const U = understood('atlas', q); return JSON.stringify([U.sure, U.focus, U.calls]); }; assert.equal(pick('wach ghadi nkhser f akher chher?'), pick('wach ghadi nkhser f akher ch7er?'));
});
done(); process.exit(0);
