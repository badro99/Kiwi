/* Kiwi AI · « est-ce que je perds de l'argent ? » : lu sans l'IA, répondu par oui ou non, et une perte dite comme une perte.
 * « Vous gardez −6 393 MAD », « il vous reste −10 000 MAD » n'est pas une phrase ; la fiche ne dit pas « il vous reste » non plus.
 *
 *   node tools/kiwi-ai-losing-test.mjs                                       KIWI_SHOTS=<dossier> : la fiche d'une perte, en photo */
import assert from 'node:assert/strict';
import path from 'node:path';
import { openPreview } from './kiwi-ai/preview.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { answer } from '../assets/kiwi-ai/core/brain.mjs';
import { lead } from '../assets/kiwi-ai/core/lead.mjs';
import { say } from '../assets/kiwi-ai/core/say.mjs';
import { follow } from '../assets/kiwi-ai/core/next.mjs';

const V = await openPreview(), { db, env, shops } = V.L, m = shops.atlas.merchant, OWNER = { owner: true }, N = (t) => t.replace(/[\u202f\u00a0]/g, ' ');
/* Le même café, avec un autre loyer : à 95 000 il perd de l'argent, à 14 000 il en gagne. */
const rent = (v) => { const d = JSON.parse(db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'charges'").get(m).data); d.lines[0].versions[0].amount = v; db.prepare("UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'charges'").run(JSON.stringify(d), m); };
const open = (now = NOW) => openShop(env, m, { now }), W = (await words(await open())).card, read = (q) => understand(q, W, null);
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

const THIS = '{"period":"this_month"}', LAST = '{"period":"last_month"}';
await test('la question se lit sans l’IA, avec ses fautes, dans les cinq façons d’écrire', () => {
  const R = [
    [THIS, 'losing', ['am I loosing money this month at this rate?', 'am I losing money this month at this rate', 'am i loosing money', 'will I lose money this month?', 'is my business losing money?', 'are we at a loss this month?', 'je perds de l’argent ce mois ?', 'est-ce que je perds de l’argent ce mois-ci à ce rythme ?', 'à ce rythme je perds de l’argent ?', 'je suis en perte ce mois ?', 'wach kankhser had chhar?', 'chouf lia wach kayn lkhasara had liamat', 'واش كنخسر هاد الشهر؟', 'هل أخسر المال هذا الشهر؟']],
    [THIS, 'making', ['am I making money this month?', 'are we profitable this month?', 'est-ce que je gagne de l’argent ce mois ?', 'suis-je rentable ce mois ?', 'je fini dans le vert ce mois ci a ton avis', 'avec ce rythme je boucle le mois en positif ?', 'cant tell if im actually making cash', 'wach radi nsalio chhar f l fayda ola la', 'بهاد الريتم واش غانخرج رابح هاد الشهر', 'هل أربح المال هذا الشهر بهذا المعدل؟']],
    [THIS, 'which', ['franchement je gagne ou je perds de largent la', 'avec ce rythme je boucle le mois en positif ou en perte', 'واش انا رابح ولا خاسر هاد ليام', 'mafhemtch wach lme7al kidkhel rbe7 ola rier kanakhsr']],
    [THIS, 'howmuch', ['how much am I losing this month?', 'combien je perds ce mois ?']], [LAST, 'losing', ['did I lose money last month?', 'est-ce que j’ai perdu de l’argent le mois dernier ?']],
    [THIS, undefined, ['combien il me reste ce mois ?', 'how much is left this month?', 'combien il me reste à la fin du mois ?']],
  ];
  for (const [args, about, L] of R) for (const q of L) { const U = read(q), c = U.calls[0]; assert.ok(U.sure, 'laissée à l’IA : ' + q); assert.deepEqual([c.name, JSON.stringify(c.args), U.focus, U.about ?? undefined], ['profit', args, 'losing', about], q); }
  const C = read('what are my costs this month?'); assert.deepEqual([C.sure, C.calls[0].name], [true, 'expenses']);
});
await test('ce qui lui ressemble garde sa réponse', () => {
  const NOT = ['how do I stop losing money?', 'am I losing customers?', 'am I losing money on delivery?', 'which dish makes me lose money?', 'do I make money on the tajine?', 'sur quel plat je perds de l’argent ?', 'est-ce que je gagne de l’argent avec Glovo ?', 'pourquoi je perds de l’argent ?', 'why am I losing money?', 'comment ne plus perdre d’argent ?', 'on a le t-shirt en rouge ?', 'do I have it in black?', 'is my cash drawer positive?', 'la caisse est en négatif ?', 'quel produit est en stock négatif ?', 'is the coffee profitable?', 'à partir de combien de ventes je suis rentable ?', 'quand est-ce que je serai rentable ?', 'when will I be profitable?', 'كيفاش ما نخسرش', 'khsert chi client?', 'combien je gagne par mois ?', 'combien il me reste de poulet ?', 'combien il me reste à payer ?', 'combien il me reste dans la caisse ?', 'what are my fixed costs?', 'what is the cost of a tajine?', 'am I going to make 100000 this month?'];
  for (const q of NOT) assert.notEqual(read(q).focus, 'losing', q);
});
/* Le premier mot répond, dans la langue de la question. */
const FIRST = { en: [/^\*\*Yes, you are losing money\.\*\*/, /^\*\*No, you are losing money\.\*\*/, /^\*\*Yes, you are making money\.\*\*/, /^\*\*No, you are making money\.\*\*/], fr: [/^\*\*Oui, vous perdez/, /^\*\*Non, vous perdez/, /^\*\*Oui, vous gagnez/, /^\*\*Non, vous gagnez/], ar: [/^\*\*نعم، أنت تخسر/, /^\*\*لا، أنت تخسر/, /^\*\*نعم، أنت تربح/, /^\*\*لا، أنت تربح/], dj: [/^\*\*آه، راك كتخسر/, /^\*\*لا، راك كتخسر/, /^\*\*آه، راك كتربح/, /^\*\*لا، راك كتربح/], az: [/^\*\*Ah, rak katkhser/, /^\*\*La, rak katkhser/, /^\*\*Ah, rak katrbe7/, /^\*\*La, rak katrbe7/] }, LANGS = Object.keys(FIRST);
const FOCUS = [['losing', 'losing'], ['losing', 'making'], ['losing', 'howmuch'], ['losing', 'which'], ['losing'], ['why'], ['margin'], ['break_even'], ['target', 5000], ['runway'], ['worth'], ['expand'], ['loan'], ['afford', 5000]];
await test('une perte se dit comme une perte, sur tous les angles, dans les cinq langues', async () => {
  rent(95000); const shop = await open(); for (const l of LANGS) for (const period of ['this_month', 'last_month', 'yesterday']) {
    const r = await lookup(shop, 'profit', { period }, l, OWNER); assert.ok(r.facts.result_before_income_tax < 0); const T = [say('profit', r, l), ...FOCUS.map(([f, a]) => (lead('profit', r, f, l, a) || {}).text)];
    for (const [i, t] of T.entries()) { const what = `${l} ${period} ${i ? FOCUS[i - 1] : 'sans angle'} : ${t}`; assert.ok(t, what); assert.ok(!/[\u2212-]\d/.test(t), 'un montant négatif dans une phrase · ' + what); assert.ok(!/undefined|NaN|\u2014/.test(t), what); }
    assert.ok(!follow('profit', r, l).some((x) => x.args.hire), 'on ne propose pas d’embaucher à qui perd de l’argent');
    if (period === 'this_month') { assert.match(T[1], FIRST[l][0]); assert.match(T[2], FIRST[l][1]); assert.match(N(T[0]), /10[ ,]133/); assert.match(N(T[0]), /12[ ,]700/); assert.match(N(T[0]), /7[ ,]803[^.]*[.;][^.;]*7[ ,]036[^.]*767/, 'ce qu’il faut, ce qu’on fait, ce qui manque'); }
  }
});
await test('« à ce rythme » : les jours finis, un achat exceptionnel ne se répète pas, et rien la première semaine', async () => {
  rent(95000); const shop = await open(), a = (await lookup(shop, 'profit', { period: 'this_month' }, 'fr', OWNER)).facts, b = (await lookup(shop, 'profit', { period: '2026-12-01..2026-12-23' }, 'fr', OWNER)).facts; assert.ok(Math.abs(a.month_end_at_this_pace - b.result_before_income_tax / 23 * 31) < 2, `${a.month_end_at_this_pace} ≠ ${b.result_before_income_tax / 23 * 31}`);
  assert.equal((await lookup(shop, 'profit', { period: 'last_month' }, 'fr', OWNER)).facts.month_end_at_this_pace, undefined);
  /* Le 28 novembre : la machine à 24 000 est payée une fois, pas chaque semaine. */
  const nov = await open(Date.UTC(2026, 10, 28, 11)), f = (await lookup(nov, 'profit', { period: 'this_month' }, 'fr', OWNER)).facts, g = (await lookup(nov, 'profit', { period: '2026-11-01..2026-11-27' }, 'fr', OWNER)).facts, own = f.result_without_one_off - f.result_before_income_tax; assert.ok(own > 20000, 'l’achat est là'); assert.ok(Math.abs(f.month_end_at_this_pace - (g.result_without_one_off / 27 * 30 - own)) < 3, JSON.stringify([f.month_end_at_this_pace, g.result_without_one_off, own]));
  assert.equal((await lookup(await open(Date.UTC(2026, 11, 4, 11)), 'profit', { period: 'this_month' }, 'fr', OWNER)).facts.month_end_at_this_pace, undefined, 'le 4 du mois, trop tôt');
});
await test('un mois qui gagne : la réponse dit non, et ce qui restera', async () => {
  rent(14000); const shop = await open(); for (const l of LANGS) { const r = await lookup(shop, 'profit', { period: 'this_month' }, l, OWNER), a = lead('profit', r, 'losing', l, 'losing').text, b = lead('profit', r, 'losing', l, 'making').text; assert.match(a, FIRST[l][3]); assert.match(b, FIRST[l][2]); assert.match(N(a), /50[ ,]694/); assert.match(N(a), /68[ ,]300/); }
  const U = read('am I loosing money this month at this rate?'), r = await answer(U, (calls, l) => Promise.all(calls.map((c) => lookup(shop, c.name, c.args, l, OWNER)))); assert.match(r.text, FIRST.en[3]);
});
await test('la fiche d’une perte : son nom, en rouge, sous le zéro, et rien ne dépasse', async () => {
  rent(95000); for (const [lang, q, name, never] of [['fr', 'est-ce que je perds de l’argent ce mois-ci ?', 'Perte', /Il vous reste|ce qui vous reste/], ['en', 'am I losing money this month?', 'Loss', /You keep|what you keep/], ['ar', 'هل أخسر المال هذا الشهر؟', 'الخسارة', /يبقى لك/]]) for (const view of ['small', 'desktop']) {
    const p = await V.page({ lang, view, dark: view === 'desktop' }); await p.ask(q); if (process.env.KIWI_SHOTS) { await p.in((root) => root.querySelector('.cascade').scrollIntoView({ block: 'center' })); await new Promise((r) => setTimeout(r, 300)); await p.screenshot({ path: path.join(process.env.KIWI_SHOTS, `loss-${lang}-${view}.png`) }); }
    const r = await p.in((root) => { const C = root.querySelector('.cascade'), B = [...C.querySelectorAll('.cb')], box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.right]; }, last = C.lastElementChild; return { text: root.querySelector('.talk .it:last-child').innerText, name: last.querySelector('.cn').innerText, red: getComputedStyle(last.querySelector('b')).backgroundColor, down: getComputedStyle(root.querySelector('.big.neg')).color, out: B.filter((b) => { const o = box(b), i = box(b.firstElementChild); return i[0] < o[0] - 1 || i[1] > o[1] + 2; }).length, ends: [box(B[B.length - 2].firstElementChild), box(last.querySelector('b'))], zero: getComputedStyle(B[0], '::before').width }; });
    assert.equal(r.name, name); assert.ok(!never.test(r.text), r.text); assert.equal(r.red, r.down, 'la perte est rouge'); assert.equal(r.out, 0, 'une barre dépasse'); assert.equal(r.zero, '1px'); const side = lang === 'ar' ? 1 : 0; assert.ok(Math.abs(r.ends[0][side] - r.ends[1][side]) < 2, 'la dernière dépense finit où finit la perte : ' + JSON.stringify(r.ends)); assert.deepEqual(p.errors, []); await p.close();
  }
  rent(14000);
});
/* Une phrase qui plante rend null sans bruit : en darija, le ticket moyen n'en avait plus (29 déc. 2026). */
await test('les chiffres du jour ont leur première phrase dans les cinq langues', async () => {
  const shop = await open(), gone = []; for (const f of ['average', 'tickets', 'units', 'refunds', 'discounts', 'tips', 'card', 'cash']) for (const l of LANGS) { const r = await lookup(shop, 'sales', { period: 'last_30_days', ...(/^ca/.test(f) ? { by: 'method' } : f === 'units' ? { by: 'item' } : {}) }, l, OWNER); if (!(lead('sales', r, f, l) || {}).text) gone.push(`${l} ${f}`); }
  assert.deepEqual(gone, []);
});
await V.stop(); console.log(`\n${n} groupes, tout est juste.`); process.exit(0);
