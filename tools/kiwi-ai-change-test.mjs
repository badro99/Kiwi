/* Kiwi AI · « augmente les cafés de 10 % » : ce qui est lu, ce qui est préparé, ce qui est dit.
 *
 *   node tools/kiwi-ai-change-test.mjs
 *
 * Rien ne s'applique ici : on vérifie que Kiwi prépare la bonne liste, au bon prix, et qu'un mot qu'il
 * ne connaît pas ne devient jamais « toute la carte ». */
import assert from 'node:assert/strict';
import { desk } from './kiwi-ai/desk.mjs';
import { lookup } from '../functions/api/agent/_door.js';

const { read, ask, S, test, done } = await desk();
const names = (c) => c.rows.map((r) => r.name).sort(), COFFEE = ['Café noir'], SWEETS = ['Cheesecake', 'Cornes de gazelle', 'Crème caramel'], DRINKS = 7;

await test('un rayon entier, dans les cinq langues : seulement ce rayon, et le bon prix', async () => {
  for (const q of ['augmente les desserts de 10 %', 'augmente le prix des desserts de 10%', 'raise dessert prices by 10%', 'increase the desserts by 10 percent', 'زيد 10% فالديسير', 'zid 10% f les desserts', 'ارفع أسعار التحلية بنسبة 10%']) {
    const r = await ask('atlas', q); assert.equal(r.U.calls[0].name, 'change', q); assert.equal(r.card.type, 'propose', q); assert.deepEqual(names(r.card), SWEETS, q);
    /* 35 → 38,5 → 39 · 22 → 24,2 → 24 · 25 → 27,5 → 28 */
    assert.deepEqual(r.card.rows.map((x) => [x.name, x.to]).sort(), [['Cheesecake', 39], ['Cornes de gazelle', 28], ['Crème caramel', 24]], q);
  }
  const d = await ask('atlas', 'baisse les desserts de 10%'); assert.ok(d.card.rows.every((x) => x.to < x.from)); const b = await ask('nour', 'baisse les robes de 20 %'); assert.deepEqual(b.card.rows.map((x) => x.to).sort((a, c) => a - c), [224, 256, 552]); assert.equal(b.card.src, 'catalog');
  const a = await ask('atlas', 'increase all drinks by 5 dh'); assert.equal(a.U.lang, 'en'); assert.equal(a.card.rows.length, DRINKS); assert.ok(a.card.rows.every((x) => x.to === x.from + 5));
});
await test('« les cafés » : le café, pas toute la carte', async () => {
  for (const q of ['augmente les cafés de 10 %', 'augmente le café de 10 %', 'raise coffee by 10%', 'zid 2 dh f lqhwa', 'زيد 2 دراهم فالقهوة', 'zid 2 dh f l9ahwa']) { const r = await ask('atlas', q); assert.equal(r.card.kind, 'price', q); assert.deepEqual(names(r.card), COFFEE, q); }
  /* 13 + 10 % = 14,3 : sous 20 dirhams, on arrondit au demi-dirham, 14,5. */
  assert.equal((await ask('atlas', 'augmente les cafés de 10 %')).card.rows[0].to, 14.5); assert.equal((await ask('atlas', 'zid 2 dh f lqhwa')).card.rows[0].to, 15);
});
await test('un ordre prépare, une supposition calcule', async () => {
  for (const q of ['augmente tous les prix de 5 %', 'je veux augmenter tous les prix de 5 %', 'raise all prices by 5%', 'zid 5% f ga3 les prix', 'زيد 5% فكاع الأثمنة']) { const r = await ask('atlas', q); assert.equal(r.card.type, 'propose', q); assert.ok(r.card.rows.length > 20, q); }
  for (const q of ['si j\'augmente tous les prix de 5 %', 'et si je montais tous mes prix de 5 % ?', 'what if I raise all prices by 5%?', 'combien je gagne si j\'augmente tous les prix de 5 %', 'ila zedt 5% f ga3 les prix']) { const r = await ask('atlas', q); assert.equal(r.U.calls[0].name, 'item', q); assert.equal(r.card.type, 'item', q); }
});
await test('un mot inconnu n’est jamais « tout » : Kiwi le dit et propose', async () => {
  for (const q of ['augmente les smoothies de 10 %', 'raise smoothies by 10%', 'promo 20 % sur les pizzas', 'mets les pizzas à 60 dh', 'baisse les sushis de 5 dh']) { const r = await ask('atlas', q); assert.equal(r.p.ask, 'item-unknown', `${q} ${JSON.stringify(r.U.calls)}`); assert.match(r.p.info.asked, /smoothie|pizza|sushi/); assert.match(r.text, /smoothie|pizza|sushi/i); }
  const r = await ask('atlas', 'augmente les prix de 10 %'); assert.equal(r.card.rows.length > 20, true);
});
await test('une promo sur un rayon, un retrait de rayon', async () => {
  const p = await ask('nour', 'promo -30% sur les abayas'); assert.equal(p.card.promo, 30); assert.deepEqual(p.card.rows.map((x) => x.to), [273, 315, 364]);
  const h = await ask('atlas', 'retire les desserts de la carte'); assert.equal(h.card.kind, 'avail'); assert.equal(h.card.on, false); assert.deepEqual(names(h.card), SWEETS);
  const s = await ask('atlas', 'remets les desserts à la carte'); assert.equal(s.p.ask || s.card.kind, 'already-so');
});
await test('un prix qui ne bouge pas une fois arrondi sort de la liste', async () => {
  const r = await ask('atlas', 'augmente les boissons de 3 %'); assert.ok(r.card.rows.every((x) => x.to !== x.from)); assert.ok(r.card.rows.length < DRINKS); assert.equal(r.p.facts.unchanged_once_rounded, DRINKS - r.card.rows.length);
  const z = await ask('atlas', 'augmente l\'eau minérale de 1 %'); assert.equal(z.p.ask, 'no-price-moves');
});
await test('ce que ça rapporte est dit, hors TVA, et la phrase reste courte', async () => {
  const r = await ask('atlas', 'augmente tous les prix de 5 %'), sum = r.card.rows.reduce((t, x) => t + x.effect, 0); assert.ok(Math.abs(r.p.facts.total_effect_per_month_if_same_quantity - sum) < 1); assert.ok(r.text.length < 420, String(r.text.length)); assert.ok(r.text.includes(Math.round(sum).toLocaleString('fr-FR').replace(/\s/g, '\u202f')) || r.text.replace(/\s/g, '').includes(String(Math.round(sum))), r.text);
  assert.ok(r.p.facts.proposal.length <= 8 && r.p.facts.and_more === r.card.rows.length - r.p.facts.proposal.length, 'le modèle ne lit pas trois cents lignes');
  for (const q of ['raise all prices by 5%', 'زيد 5% فكاع الأثمنة', 'zid 5% f ga3 les prix', 'ارفع كل الأسعار بنسبة 5%']) assert.ok((await ask('atlas', q)).text.length < 420);
});
await test('les heures ou le salaire de quelqu’un que Kiwi ne connaît pas : il le dit et montre l’équipe', async () => {
  for (const [q, tool] of [['heures d\'Omar cette semaine', 'team'], ['combien d\'heures a fait Omar ?', 'team'], ['Omar\'s hours this week', 'team'], ['sway3 dyal Omar had simana', 'team'], ['سوايع عمر هاد السيمانة', 'team'], ['salaire de Karim', 'salary'], ['Karim\'s salary', 'salary'], ['ch7al kaychd Karim f chher', 'salary'], ['الأجرة ديال كريم', 'salary']]) {
    const r = await ask('atlas', q); assert.equal(r.U.calls[0].name, tool, `${q} ${JSON.stringify(r.U.calls)}`); assert.equal(r.p.ask, 'person-unknown', q); assert.ok(r.p.info.team.length === 6, q);
  }
  const ok = await ask('atlas', 'heures de Salma cette semaine'); assert.equal(ok.U.calls[0].args.person, 'Salma Idrissi');
  /* Les horaires du commerce et une vente ne deviennent pas une personne. */
  assert.equal(read('atlas', 'heures d\'ouverture').calls[0].name, 'shop_info'); assert.equal(read('atlas', 'meilleure heure hier').calls[0].name, 'sales'); assert.equal(read('atlas', 'salaire minimum').calls[0].name, 'tax_rule'); assert.equal(read('atlas', 'salaire de 4000 net').calls[0].name, 'salary');
});
await test('de combien, ou à combien : « de 1 dh » n’est pas « à 1 dh »', async () => {
  const CASES = [['baisse le café de 1 dh', { add: -1 }], ['baisse le café à 12 dh', { new_price: 12 }], ['baisse le café à 12', { new_price: 12 }], ['augmente le café de 2 dh', { add: 2 }], ['augmente le café à 15', { new_price: 15 }], ['mets le café à 14', { new_price: 14 }], ['mets le café 2 dh plus cher', { add: 2 }], ['ajoute 2 dh au café', { add: 2 }], ['mets le café 1 dh de moins', { add: -1 }], ['augmente le café de 1,5 dh', { add: 1.5 }],
    ['lower coffee by 1 dh', { add: -1 }], ['lower coffee to 12', { new_price: 12 }], ['raise coffee by 2', { add: 2 }], ['raise coffee to 15', { new_price: 15 }], ['put coffee at 14', { new_price: 14 }], ['make coffee 2 dh more', { add: 2 }],
    ['نقص القهوة ب 1 درهم', { add: -1 }], ['نقص القهوة ل 12 درهم', { new_price: 12 }], ['زيد القهوة ب 2 درهم', { add: 2 }], ['زيد القهوة حتى ل 15', { new_price: 15 }], ['دير القهوة ب 14', { new_price: 14 }], ['زيد 2 دراهم فالقهوة', { add: 2 }], ['نقص 1 درهم من القهوة', { add: -1 }], ['ارفع ثمن القهوة إلى 15 درهم', { new_price: 15 }], ['خفض ثمن القهوة ب 1 درهم', { add: -1 }], ['اجعل ثمن القهوة 14 درهما', { new_price: 14 }],
    ['n9es lqhwa b 1 dh', { add: -1 }], ['n9es lqhwa l 12', { new_price: 12 }], ['zid lqhwa b 2 dh', { add: 2 }], ['zid lqhwa l 15', { new_price: 15 }], ['dir lqhwa b 14', { new_price: 14 }], ['n9es 1 dh mn lqhwa', { add: -1 }]];
  for (const [q, want] of CASES) { const r = await ask('atlas', q), a = r.call.args; assert.equal(r.call.name, 'change', q); assert.deepEqual(Object.fromEntries(['add', 'new_price', 'percent'].filter((k) => a[k] != null).map((k) => [k, a[k]])), want, q); assert.deepEqual(names(r.card), COFFEE, q); assert.equal(r.card.rows[0].to, want.new_price ?? 13 + want.add, q); }
});
await test('plusieurs articles dans la même phrase, chacun son prix ; plusieurs rayons', async () => {
  const to = (r) => Object.fromEntries(r.card.rows.map((x) => [x.name, x.to]));
  for (const q of ['mets le café à 14 et le thé à 12', 'set coffee to 14 and mint tea to 12', 'دير القهوة ب 14 والشاي ب 12']) assert.deepEqual(to(await ask('atlas', q)), { 'Café noir': 14, 'Thé à la menthe': 12 }, q);
  assert.deepEqual(to(await ask('atlas', 'mets le café à 14, le thé à 12 et le cheesecake à 40')), { 'Café noir': 14, 'Thé à la menthe': 12, Cheesecake: 40 }); assert.deepEqual(to(await ask('atlas', 'raise coffee and tea by 1 dh')), { 'Café noir': 14, 'Thé à la menthe': 15 });
  assert.equal((await ask('atlas', 'augmente les boissons et les desserts de 5 %')).card.rows.length, DRINKS + SWEETS.length); assert.deepEqual(names((await ask('atlas', 'retire le cheesecake et la harira')).card), ['Cheesecake', 'Harira']);
});
await test('« et si le poulet augmente » : tous les plats au poulet, le coût du mois, et le prix qui garde la marge', async () => {
  /* Le calcul refait à part : kilos de poulet par plat (la recette) × ce qui s'est vendu en trente jours × la hausse. */
  const KG = { 'Tajine poulet citron': 0.35, 'Couscous du vendredi': 0.2, 'Brochettes de poulet': 0.3, 'Panini poulet': 0.12 }, PRICE = { 'Tajine poulet citron': 72, 'Couscous du vendredi': 70, 'Brochettes de poulet': 65, 'Panini poulet': 36 }, sold = {};
  for (const l of await S.atlas.lines({ from: '2026-11-24', to: '2026-12-23' })) if (KG[l.k]) sold[l.k] = (sold[l.k] || 0) + l.q; const kilos = Object.entries(KG).reduce((t, [k, kg]) => t + kg * (sold[k] || 0), 0); assert.ok(kilos > 100);
  for (const [q, up] of [['et si le poulet augmente de 10 % ?', 5.1], ['si le poulet passe à 80 dh', 29], ['what if chicken goes up by 5 dh', 5], ['إلا زاد الدجاج 10%', 5.1], ['إذا ارتفع الدجاج 10%', 5.1], ['ila zad ljaj b 5 dh', 5], ['si j\'achète le poulet à 45', -6]]) {
    const r = await ask('atlas', q); assert.equal(r.card.type, 'shock', q); assert.equal(r.card.ingredient, 'Poulet fermier', q); assert.deepEqual(names(r.card), Object.keys(KG).sort(), q); assert.ok(Math.abs(r.card.effect + kilos * up) < 1, `${q} : ${r.card.effect} contre ${-kilos * up}`);
    /* La marge en dirhams ne bouge pas : hausse du coût, plus la TVA de 10 %, arrondie au-dessus. */
    for (const x of r.card.rows) { const need = PRICE[x.name] + Math.max(0, KG[x.name] * up) * 1.1; assert.ok(x.keep >= need - 0.001 && x.keep < need + 1, `${q} ${x.name} ${x.keep} ${need}`); }
  }
  /* « j'augmente » parle de la carte ; « le poulet augmente », du fournisseur. */
  for (const [q, item] of [['si j\'augmente le couscous de 10 dh', 'Couscous du vendredi'], ['si je baisse le café de 1 dh', 'Café noir'], ['إلا زدت 2 دراهم فالقهوة', 'Café noir'], ['si le tajine poulet passe à 80', 'Tajine poulet citron'], ['si le café passe à 15 dh', 'Café noir']]) { const r = await ask('atlas', q); assert.equal(r.card.type, 'item', q); assert.equal(r.card.name, item, q); }
  assert.equal((await ask('atlas', 'si le café passe à 110 dh')).card.type, 'shock', 'le kilo de grains, pas la tasse'); for (const q of ['et si le safran augmente de 20 %', 'si la farine augmente de 2 dh']) { const r = await ask('atlas', q); assert.equal(r.p.ask, 'ingredient-unknown', q); assert.match(r.text, /safran|farine/); }
});
await test('viser une marge, ou suivre un fournisseur : le prix se calcule, jamais pour un gérant', async () => {
  const r = await lookup(S.atlas, 'change', { kind: 'price', ingredient: 'poulet', percent: 10 }, 'fr', { owner: true }); assert.deepEqual(r.card.rows.map((x) => [x.name, x.to]).sort(), [['Brochettes de poulet', 67], ['Couscous du vendredi', 72], ['Panini poulet', 37], ['Tajine poulet citron', 74]]);
  /* 29,15 / 0,35 × 1,1 = 91,6 → 92 */
  const m = await lookup(S.atlas, 'change', { kind: 'price', items: ['tajine poulet citron'], target_margin_pct: 65 }, 'fr', { owner: true }); assert.equal(m.card.rows[0].to, 92);
  for (const a of [{ kind: 'price', ingredient: 'poulet', percent: 10 }, { kind: 'price', items: ['soda'], target_margin_pct: 50 }]) assert.equal((await lookup(S.atlas, 'change', a, 'fr', { owner: false, may: async () => true })).ask, 'owner-only');
});
done();
