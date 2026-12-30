/* Kiwi AI · les phrases des boutons, les suites en arabe, et les produits.
 *
 *   node tools/kiwi-ai-phrases-test.mjs
 *
 * La phrase d'un bouton, tapée ou dite, fait la même chose que le bouton. « والشهر الماضي؟ » est une suite. « ventes de
 * café » n'est pas le total de la maison, et « les desserts de Salma » ne sont pas ceux de toute l'équipe : chaque chiffre
 * est recompté ici depuis les tickets. Une boutique toute neuve reçoit une vraie réponse. */
import assert from 'node:assert/strict';
import { desk } from './kiwi-ai/desk.mjs';
import { PHRASES } from '../assets/kiwi-ai/core/next.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { answer } from '../assets/kiwi-ai/core/brain.mjs';
import { say } from '../assets/kiwi-ai/core/say.mjs';
import { lead } from '../assets/kiwi-ai/core/lead.mjs';

const { ask, chain, read, L, test, done } = await desk(['atlas', 'nour']);
const is = (r, name, a, why) => { assert.equal(r.call && r.call.name, name, `${why} ${JSON.stringify(r.call)}`); for (const [k, v] of Object.entries(a)) assert.deepEqual(r.call.args[k], v === null ? undefined : v, `${why} · ${k} ${JSON.stringify(r.call.args)}`); };

await test('chaque phrase d’un bouton, tapée au clavier, fait la même recherche (trois langues, deux commerces)', async () => {
  /* La réponse d'avant, pour les phrases qui n'ont de sens qu'après elle. */
  const AFTER = { why: ['sales', { period: 'this_month' }], why_yesterday: ['sales', { period: 'today' }], last_year: ['sales', { period: 'this_month' }], tomorrow: ['why_changed', { period: 'yesterday' }], afford: ['salary', { net: 4000 }], declare: ['salary', { net: 4000 }], get_there: ['goal', {}], late: ['taxes', { what: 'vat', period: '2026-11' }], late_now: ['taxes', { what: 'vat', period: '2026-10' }] };
  let n = 0; for (const who of ['atlas', 'nour']) for (const q of PHRASES) for (const t of q.texts) {
    const pv = AFTER[q.id], U = read(who, t, pv ? { calls: [{ name: pv[0], args: pv[1] }], lang: 'fr' } : null); n++; assert.ok(U.sure, `${who} · « ${t} » n’est pas compris`);
    assert.deepEqual(U.calls[0], { name: q.name, args: q.args(pv ? { P: pv[1].period, a: pv[1] } : {}) }, `${who} · « ${t} »`);
  }
  assert.ok(n > 250, String(n));
  /* « Comment le déclarer ? » sans personne à embaucher ne parle pas forcément d'un salarié. */
  const U = read('atlas', 'Comment le déclarer ?'); assert.ok(!U.sure || U.calls[0].name !== 'tax_rule');
});
await test('« et » collé au mot, en arabe et en darija : la suite se comprend', async () => {
  for (const [q, name, a] of [['والشهر الماضي؟', 'sales', { period: 'last_month' }], ['والأسبوع الماضي؟', 'sales', { period: 'last_week' }], ['وأمس؟', 'sales', { period: 'yesterday' }], ['والشهر اللي فات؟', 'sales', { period: 'last_month' }], ['والعام الماضي؟', 'sales', { compare: 'last_year' }], ['والقهوة؟', 'sales', { item: 'Café noir', period: 'this_month' }], ['والحلويات؟', 'sales', { category: 'Desserts' }], ['وسلمى؟', 'sales', { seller: 'Salma Idrissi' }], ['والمصاريف؟', 'expenses', {}], ['wlbare7?', 'sales', { period: 'yesterday' }], ['et le café ?', 'sales', { item: 'Café noir' }], ['and coffee?', 'sales', { item: 'Café noir' }]]) is((await chain('atlas', 'كم بعت هذا الشهر؟', q))[1], name, a, q);
});
await test('« ventes de café » : la boisson ; « le café », « mon café » : la maison', async () => {
  for (const q of ['ventes de café ce mois', 'combien de cafés vendus ce mois', 'coffee sales this month', 'how many coffees did I sell this month', 'كم قهوة بعت هذا الشهر', 'شحال د القهوة بعت هاد الشهر', 'ch7al men 9ehwa bi3t had chher']) is(await ask('atlas', q), 'sales', { item: 'Café noir', period: 'this_month' }, q);
  for (const q of ['ventes du café ce mois', 'combien mon café a fait ce mois', 'how much did my café make this month', 'مبيعات القهوة ديالي هاد الشهر']) is(await ask('atlas', q), 'sales', { item: null, period: 'this_month' }, q);
  /* Vendre la maison n'est pas vendre un café. */
  is(await ask('atlas', 'إلا بعت القهوة بشحال تقدر؟'), 'profit', {}, 'valeur');
});
await test('un produit que la carte n’a pas : on le dit, jamais le total de la maison', async () => {
  for (const [q, lost] of [['ventes de pizza ce mois', 'pizza'], ['pizza sales yesterday', 'pizza'], ['مبيعات البيتزا', 'البيتزا'], ['ventes de robes hier', 'robes']]) { const r = await ask('atlas', q); is(r, 'sales', { item: lost }, q); assert.equal(r.p.ask, 'item-not-sold', q); assert.doesNotMatch(r.text, /\d{3}/, r.text); }
});
/* Les cafés vendus, recomptés ticket par ticket dans la base, sans passer par Kiwi AI : depuis le 1er décembre à 5 h, et ce qui
 * est revenu (« at-r027276 » rembourse « at-027276 ») se retire de la personne qui l'a repris. */
function cups(where) {
  const M = L.shops.atlas.merchant, from = Date.parse('2026-12-01T05:00:00Z'), all = (sql) => L.db.prepare(`SELECT id, lines, amount_cents, gross_amount_cents FROM sales WHERE merchant = ? AND ts >= ? AND ts <= ? AND void_ts IS NULL AND ${sql} AND ${where}`).all(M, from, NOW); let q = 0, cents = 0;
  const count = (r, sign, share = 1) => { for (const l of JSON.parse(r.lines || '[]')) if (l.n === 'Café noir') { q += sign * l.q * share; cents += sign * share * l.t * 100 * (r.gross_amount_cents ? r.amount_cents / r.gross_amount_cents : 1); } };
  for (const r of all("channel <> 'refund'")) count(r, 1);
  for (const b of all("channel = 'refund'")) { const o = L.db.prepare('SELECT lines, amount_cents, gross_amount_cents FROM sales WHERE merchant = ? AND id = ?').get(M, b.id.replace('-r', '-')); assert.ok(o, b.id); count(o, -1, -b.amount_cents / o.amount_cents); }
  return { q: Math.round(q * 10) / 10, dh: cents / 100 };
}
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1, `${why} : ${a} au lieu de ${b}`);
await test('un produit et une personne : ses ventes à elle, recomptées dans les tickets', async () => {
  const all = cups('1 = 1'), hers = cups("seller_id = 'w_salma'"), his = cups("seller_id <> 'w_salma'"); near(hers.dh + his.dh, all.dh, 'elle et les autres font toute l’équipe'); assert.ok(hers.q > 20 && hers.q < all.q * 0.9, JSON.stringify([all, hers]));
  for (const q of ['les ventes de café de Salma ce mois', 'Salma’s coffee sales this month', 'combien de cafés Salma a vendu ce mois']) { const r = await ask('atlas', q); is(r, 'sales', { item: 'Café noir', seller: 'Salma Idrissi' }, q); assert.equal(r.p.facts.sold, hers.q, q); near(r.p.facts.amount, hers.dh, q); assert.match(r.text, /Salma/); assert.doesNotMatch(r.text, /vous avez vendu|you sold/); }
  const r = await ask('atlas', 'ventes de café ce mois'); assert.equal(r.p.facts.sold, all.q); near(r.p.facts.amount, all.dh, 'toute l’équipe');
});
await test('un produit et un canal : les cafés livrés, et la phrase le dit', async () => {
  const out = cups("channel IN ('delivery', 'glovo')"), r = await ask('atlas', 'ventes de café en livraison ce mois'); is(r, 'sales', { item: 'Café noir', channel: 'delivery' }, 'livraison'); assert.equal(r.p.facts.sold, out.q); near(r.p.facts.amount, out.dh, 'livraison'); assert.match(r.text, /^En livraison, /);
  for (const [q, re] of [['combien en livraison ce mois', /^En livraison, /], ['delivery sales this month', /^On delivery, /], ['مبيعات التوصيل هذا الشهر', /^في التوصيل، /]]) assert.match((await ask('atlas', q)).text, re, q);
  /* Rien de vendu : une phrase, pas « 0 Desserts pour 0 MAD ». */
  const z = await ask('atlas', 'ventes de desserts en livraison aujourd’hui'); assert.equal(z.p.facts.sold, 0); assert.match(z.text, /aucune vente de Desserts/); assert.doesNotMatch(z.text, /\*\*0/);
});
await test('une dépense, une échéance, une panne : jamais le reste de la question d’avant', async () => {
  for (const [q, name, a] of [['ajoute une dépense de 300 dh de loyer', 'change', { kind: 'expense', amount: 300, items: null }], ['mes échéances', 'taxes', { what: 'dates' }], ['échéances de janvier', 'taxes', { what: 'dates', period: '2027-01' }], ['et si internet coupe ?', 'how_to', { topic: 'offline' }], ['et si le wifi tombe ?', 'how_to', { topic: 'offline' }], ['qu’est-ce qui va bientôt périmer ?', 'how_to', { topic: 'expiry' }]]) is((await chain('atlas', 'mets le tajine poulet citron à 78', q))[1], name, a, q);
  is((await chain('atlas', 'échéances de janvier', 'et février ?'))[1], 'taxes', { what: 'dates', period: '2027-02' }, 'février qui vient');
  /* L'échéance d'un crédit n'est pas un impôt : Kiwi dit qu'il ne suit pas les crédits. Celle d'une « traite » reste à l'IA. */
  assert.equal(read('atlas', 'échéance de mon crédit').reply, 'loan'); assert.ok(!read('atlas', 'date limite de la traite').sure, 'date limite de la traite');
});
/* « Quel plat retirer ? » répondait « Rien à changer : tout se vend et tout rapporte. » au-dessus d'une fiche qui proposait deux hausses
 * de prix. La partie demandée est vide : on le dit pour elle seule, puis ce que la revue a trouvé. « Rien à changer » : tout est vide. */
await test('la carte passée en revue : une partie vide ne cache pas les autres (quatre langues, les deux écritures de la darija)', async () => {
  const DISH = { remove: 'Salade César', reprice: 'Tajine poulet', push: 'Cheesecake' }, FULL = { remove: [{ name: DISH.remove }], reprice: [{ name: DISH.reprice, price: 72, price_idea: 80, gain_per_month_if_same_quantity: 346 }], push_more: [{ name: DISH.push }] };
  const KEY = { remove: 'remove', reprice: 'reprice', push: 'push_more' }, facts = (...on) => Object.fromEntries(Object.entries(KEY).map(([k, f]) => [f, on.includes(k) ? FULL[f] : []])), tell = (what, on, lang) => say('menu_review', { facts: facts(...on), args: what ? { what } : {} }, lang);
  const NONE = {
    fr: { remove: 'Rien à retirer.', reprice: 'Aucun prix à revoir.', push: 'Rien de plus à mettre en avant.', all: 'Rien à changer : tout se vend et tout rapporte.' },
    en: { remove: 'Nothing to remove.', reprice: 'No price to review.', push: 'Nothing more to push.', all: 'Nothing to change: everything sells and everything pays.' },
    ar: { remove: 'لا شيء يستحق الحذف.', reprice: 'لا ثمن يستحق المراجعة.', push: 'لا شيء يستحق ترويجا أكثر.', all: 'لا شيء يحتاج إلى تغيير: كل شيء يباع وكل شيء يربح.' },
    dj: { remove: 'ما كاين ما يتحيد.', reprice: 'ما كاين حتى ثمن خاصو يتراجع.', push: 'ما كاين ما تزيد تبيّن.', all: 'ما كاين ما يتبدل: كلشي كيتباع وكلشي رابح.' },
    az: { remove: 'Ma kayn ma yt7eyyed.', reprice: 'Ma kayn 7ta prix khassou ytraje3.', push: 'Ma kayn ma tzid tbeyyen.', all: 'Ma kayn ma ytbeddel: kolchi kaytba3 w kolchi rabe7.' },
  };
  for (const [lang, no] of Object.entries(NONE)) for (const what of Object.keys(KEY)) {
    const others = Object.keys(KEY).filter((k) => k !== what), why = `${lang} · ${what}`;
    /* Une seule autre partie remplie, puis les deux : la partie demandée d'abord, et mot pour mot ce que la revue en dit seule. */
    for (const on of [[others[0]], [others[1]], others]) { const t = tell(what, on, lang); assert.equal(t, [no[what], ...on.map((k) => tell(k, [k], lang))].join(' '), why); for (const k of on) assert.ok(t.includes(`**${DISH[k]}**`), `${why} · ${k} · ${t}`); assert.ok(!t.includes(no.all), `${why} · ${t}`); }
    /* Remplie : elle seule, comme avant. Tout vide : rien à changer. */
    const full = tell(what, Object.keys(KEY), lang); assert.equal(full, tell(what, [what], lang), why); assert.ok(full.includes(DISH[what]), why); for (const k of others) assert.ok(!full.includes(DISH[k]), `${why} · ${full}`);
    assert.equal(tell(what, [], lang), no.all, why); assert.equal(tell(null, [], lang), no.all, why); assert.doesNotMatch(Object.values(no).join(' '), /\u2014/, lang);
  }
  /* La vraie boutique : aucun prix à revoir, mais des robes qui dorment et une ceinture à montrer. La fiche et la phrase disent pareil. */
  for (const [q, lang] of [['quels prix je dois augmenter ?', 'fr'], ['which prices should I raise?', 'en'], ['أي ثمن أرفع؟', 'ar'], ['شنو الثمن اللي نزيد فيه؟', 'dj'], ['chno taman li nzid fih ?', 'az']]) {
    const r = await ask('nour', q); is(r, 'menu_review', { what: 'reprice' }, q); assert.deepEqual([r.card.reprice.length, r.card.remove.length > 0, r.card.push.length > 0], [0, true, true], q);
    assert.ok(r.text.startsWith(NONE[lang].reprice), `${q} · ${r.text}`); for (const x of [...r.card.remove, ...r.card.push.slice(0, 3)]) assert.ok(r.text.includes(x.name), `${q} · ${x.name} · ${r.text}`);
  }
});
/* « Quels prix augmenter ? » puis « et ça me rapporte combien ? » : Kiwi donnait ce qu'on perd à retirer trois plats. Chaque suite chiffre
 * la partie dont on parle, et les chiffres d'un prix sont ceux de la fiche de l'article, recalculés ici. */
await test('« et ça me rapporte combien ? » après la carte : le prix, le plat à pousser ou celui à retirer, jamais l’un pour l’autre', async () => {
  const plain = (t) => t.replace(/[\u202f\u00a0]/g, ' '), num = (t) => plain(t).replace(/(\d)[ ,](?=\d{3})/g, '$1'), then = async (who, q, next) => { const a = await ask(who, q); return { ...await ask(who, next, a.memory), was: a }; };
  const M = (await ask('atlas', 'analyse ma carte')).p.facts, lost = String(M.remove_all_cost_per_month), total = M.reprice.reduce((t, x) => t + x.gain_per_month_if_same_quantity, 0), first = M.reprice[0]; assert.ok(M.reprice.length > 1 && total > 0 && M.remove.length > 1);
  for (const x of M.reprice) { const w = (await lookup(await openShop(L.env, L.shops.atlas.merchant, { now: NOW }), 'item', { item: x.name, price: x.price_idea }, 'fr', { owner: true })).facts.what_if; assert.equal(x.can_lose_up_to_sales_pct, w.can_lose_up_to_sales_pct, x.name); assert.ok(Math.abs(x.gain_per_month_if_same_quantity - w.effect_per_month_if_same_quantity) <= 1, x.name); }
  /* Un prix : ce qu'il ajoute ; perdre, ou vendre moins : la baisse qu'il supporte. */
  const PRICES = ['quels prix je dois augmenter ?', 'which prices should I raise?', 'ما الأسعار التي يجب أن أرفعها', 'شنو الثمن اللي نزيد فيه؟', 'chno taman li nzid fih ?'];
  const WIN = [['et ça me rapporte combien ?', 'et je gagne combien ?', 'combien ?', 'et si je le fais ?', 'ça change quoi pour mon bénéfice ?'], ['how much would that bring me?', 'how much more would I make?', 'and if I do it?'], ['وكم سأربح؟', 'كم سيجلب لي ذلك؟'], ['وشحال غادي نربح؟', 'شحال غنربح؟', 'شحال غادي يدخل ليا؟'], ['w ch7al ghadi nrbe7 ?', 'ch7al ghadi ydkhel liya ?']];
  const LOSE = [['et je perds combien ?', 'et si je vends moins ?', 'et si les clients partent ?'], ['how much would I lose?'], ['وكم سأخسر؟'], ['وشحال غادي نخسر؟'], ['w ch7al ghadi nkhser ?']];
  for (let i = 0; i < 5; i++) {
    for (const q of WIN[i]) { const r = await then('atlas', PRICES[i], q); is(r, 'menu_review', { what: 'reprice' }, q); assert.ok(num(r.text).includes(`+${total}`), `${q} · ${r.text}`); for (const x of M.reprice) assert.ok(r.text.includes(`**${x.name}**`), `${q} · ${r.text}`); assert.ok(!num(r.text).includes(lost), `${q} · ${r.text}`); }
    for (const q of LOSE[i]) { const r = await then('atlas', PRICES[i], q); assert.ok(plain(r.text).replace(',', '.').includes(String(first.can_lose_up_to_sales_pct)), `${q} · ${r.text}`); assert.ok(r.text.includes(`**${first.name}**`) && !M.remove.some((x) => r.text.includes(x.name)), `${q} · ${r.text}`); }
  }
  /* À pousser : une vente de plus, et le double. À retirer : ce que ça coûte. La revue entière : gagner, les prix ; perdre, les plats retirés. */
  const push = await then('atlas', 'quoi mettre en avant ?', 'et ça me rapporte combien ?'), top = M.push_more[0]; assert.ok(push.text.includes(`**${top.name}**`) && num(push.text).replace(',', '.').includes(`**${top.margin_per_unit} MAD**`) && num(push.text).includes(`+${top.margin_per_month} MAD`), push.text);
  for (const q of ['et je perds combien ?', 'et ça me rapporte combien ?', 'et si je le fais ?']) assert.match(plain((await then('atlas', 'quel plat retirer de la carte ?', q)).text), new RegExp(`^Les retirer vous coûte au plus \\*\\*${lost} MAD`), q);
  assert.ok(num((await then('atlas', 'review my menu', 'how much would that bring me?')).text).includes(`+${total}`)); assert.match(plain((await then('atlas', 'review my menu', 'how much would I lose?')).text), new RegExp(`Removing them costs you at most \\*\\*${lost} MAD`));
  /* Aucun prix à revoir : ce que la revue a trouvé d'autre. Et ce que la revue ne sait pas chiffrer part à l'IA. */
  assert.match((await then('nour', PRICES[0], 'et ça me rapporte combien ?')).text, /\*\*Ceinture tressée\*\*/); assert.equal((await then('nour', PRICES[0], 'et je perds combien ?')).text, 'Les retirer ne vous coûte rien : ils ne se vendent plus.');
  for (const q of ['quoi mettre en avant ?', 'quel plat retirer de la carte ?', 'analyse ma carte']) assert.ok(!read('atlas', 'et si je vends moins ?', (await ask('atlas', q)).memory).sure, q);
  /* « bring me the sales » reste « montre-moi ». */
  is(await ask('atlas', 'bring me the sales of yesterday'), 'sales', { period: 'yesterday' }, 'bring me');
  /* Un coût qui n'est pas noté : on ne dit ni « rien », ni « au plus ». Rien à chiffrer : la phrase de la revue. Jamais de tiret long. */
  const told = (f, focus, lang, what) => (lead('menu_review', { facts: { remove: [], reprice: [], push_more: [], ...f }, args: what ? { what } : {} }, focus, lang) || {}).text;
  for (const lang of ['fr', 'en', 'ar', 'dj', 'az']) {
    const known = { name: 'Flan', sold: 4, margin_per_month: 12 }, blind = { name: 'Harira', sold: 3 }, dust = { name: 'Thé', sold: 1, margin_per_month: 0 }, gone = { name: 'Soupe', sold: 0, margin_per_month: 0 }, off = (...R) => told({ remove: R, remove_all_cost_per_month: R.reduce((t, x) => t + (x.margin_per_month || 0), 0) }, 'loss', lang, 'remove');
    const T = [off(known), off(known, blind), off(blind), off(dust), off(gone), off(gone, gone)]; assert.equal(new Set(T).size, 6, `${lang} ${T.join(' | ')}`); assert.ok(T[1].includes('**Harira**') && T[1].includes('12') && T[2].includes('**Harira**') && !T[2].includes('12'), T.join(' | '));
    for (const focus of ['gain', 'loss']) assert.equal(told({}, focus, lang, 'reprice'), undefined, lang); assert.doesNotMatch(T.join(' '), /\u2014|undefined|NaN/);
  }
});
/* La phrase parlait des prix et la fiche s'ouvrait sur « À retirer ». Elle s'ouvre sur la partie dont on parle, la suite aussi. */
await test('la fiche de la carte s’ouvre sur la partie demandée, et la suite sur celle que la phrase chiffre', async () => {
  const opens = async (who, q, next) => { const a = await ask(who, q), r = next ? await ask(who, next, a.memory) : a, c = r.p.card; assert.equal(c.type, 'menu', q); if (c.open) assert.ok(c[c.open].length, `${q} · une partie vide`); return c.open || null; };
  for (const [q, part] of [['quels prix je dois augmenter ?', 'reprice'], ['which prices should I raise?', 'reprice'], ['ما الأسعار التي يجب أن أرفعها', 'reprice'], ['chno taman li nzid fih ?', 'reprice'], ['quoi mettre en avant ?', 'push'], ['quel plat retirer de la carte ?', 'remove'], ['analyse ma carte', null]]) assert.equal(await opens('atlas', q), part, q);
  for (const [q, next, part] of [['quels prix je dois augmenter ?', 'et ça me rapporte combien ?', 'reprice'], ['quels prix je dois augmenter ?', 'et je perds combien ?', 'reprice'], ['quoi mettre en avant ?', 'et ça me rapporte combien ?', 'push'], ['quel plat retirer de la carte ?', 'et je perds combien ?', 'remove'], ['review my menu', 'how much would that bring me?', 'reprice'], ['review my menu', 'how much would I lose?', null]]) assert.equal(await opens('atlas', q, next), part, `${q} ${next}`);
  /* Aucun prix à revoir : la fiche s'ouvre comme avant, et la suite sur l'article à pousser, le seul que la phrase chiffre. */
  assert.equal(await opens('nour', 'quels prix je dois augmenter ?'), null); assert.equal(await opens('nour', 'quels prix je dois augmenter ?', 'et ça me rapporte combien ?'), 'push');
});
await test('une boutique toute neuve : une vraie réponse, jamais un fichier vide', async () => {
  L.db.prepare("INSERT OR REPLACE INTO merchant_config(merchant,account_id,features,name,type,status,plan,city,till_epoch,updated_ts) VALUES('neuf','acc-neuf','{}','Chez Samir','cafe','active','pro','Fès',0,?)").run(NOW);
  const shop = await openShop(L.env, 'neuf', { now: NOW }), W = (await words(shop)).card, say = async (q, prev) => { const U = understand(q, W, prev); assert.ok(U.sure, q); const r = await answer(U, (calls, l) => Promise.all(calls.map((c) => lookup(shop, c.name, c.args, l, { owner: true })))); return { U, text: r.text, ask: r.parts[0] && r.parts[0].r.ask, info: r.parts[0] && r.parts[0].r.info }; };
  const price = await say('mets le café à 15'); assert.equal(price.ask, 'item-unknown'); assert.ok(price.info.empty); assert.match(price.text, /encore aucun article/);
  assert.equal((await say('ajoute une dépense de 300 dh de loyer', { ...price.U, lang: 'fr' })).ask, undefined);
  for (const q of ['donne-moi un fichier pour mon comptable', 'combien hier ?', 'prévision demain ?']) assert.equal((await say(q)).ask, 'no-sales-yet', q);
  const tax = await say('mes échéances'); assert.equal(tax.ask, 'tax-profile-missing'); assert.doesNotMatch(tax.text, /trois/i);
});
done();
