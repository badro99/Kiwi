/* Kiwi AI · la conversation : « plutôt 5 % », « et les boissons ? », « fais-le », et les heures du commerce.
 *
 *   node tools/kiwi-ai-follow-test.mjs
 *
 * Chaque question se lit avec la précédente, comme à l'écran. Un « fais-le » ne change rien : il prépare,
 * et le patron touche Appliquer. */
import assert from 'node:assert/strict';
import { desk } from './kiwi-ai/desk.mjs';

const { ask, chain, read, test, done } = await desk(['atlas']);
const args = (r) => { const { kind, ...a } = r.call.args; return a; }, is = (r, name, a, why) => { assert.equal(r.call.name, name, why || JSON.stringify(r.call)); assert.deepEqual(args(r), a, why); };

await test('un changement se corrige : un autre chiffre, un autre rayon, un autre article', async () => {
  const [, b, c, d] = await chain('atlas', 'augmente les desserts de 10 %', 'plutôt 5 %', 'et les boissons ?', 'et le café ?'); is(b, 'change', { category: 'Desserts', percent: 5 }); is(c, 'change', { category: 'Boissons', percent: 5 }); is(d, 'change', { items: ['Café noir'], percent: 5 });
  const [, e, f] = await chain('atlas', 'raise coffee by 1 dh', 'make it 2', 'and tea?'); is(e, 'change', { items: ['Café noir'], add: 2 }); is(f, 'change', { items: ['Thé à la menthe'], add: 2 });
  const [, g, h] = await chain('atlas', 'zid 5% f les boissons', 'la 10%', 'o les desserts?'); is(g, 'change', { category: 'Boissons', percent: 10 }); is(h, 'change', { category: 'Desserts', percent: 10 });
  const [, i] = await chain('atlas', 'mets le cheesecake à 40', 'non 38'); is(i, 'change', { items: ['Cheesecake'], new_price: 38 }); const [, j] = await chain('atlas', 'augmente le café de 10 %', 'baisse-le plutôt de 5 %'); is(j, 'change', { items: ['Café noir'], percent: -5 });
});
await test('une supposition se précise', async () => {
  const [, b, c] = await chain('atlas', 'si j\'augmente les boissons de 5 %', 'et 10 % ?', 'et les desserts ?'); is(b, 'item', { item: 'all', category: 'Boissons', percent: 10 }); is(c, 'item', { item: 'all', category: 'Desserts', percent: 10 });
  const [, d, e] = await chain('atlas', 'et si le poulet augmente de 10 % ?', 'et 20 % ?', 'et le bœuf ?'); is(d, 'item', { item: 'all', ingredient: 'Poulet fermier', percent: 20 }); is(e, 'item', { item: 'all', ingredient: 'Bœuf', percent: 20 });
  const [, f] = await chain('atlas', 'si le tajine poulet passe à 80', 'et 85 ?'); is(f, 'item', { item: 'Tajine poulet citron', price: 85 });
});
await test('« fais-le » prépare ce qui vient d’être supposé, dans les cinq langues, et rien d’autre', async () => {
  for (const [what, go, want] of [['si j\'augmente les desserts de 10 %', 'fais-le', { category: 'Desserts', percent: 10 }], ['si le tajine poulet passe à 85', 'vas-y', { items: ['Tajine poulet citron'], new_price: 85 }], ['what if I raise all prices by 5%?', 'do it', { items: ['all'], percent: 5 }], ['what if chicken goes up by 5 dh', 'ok do it', { ingredient: 'Poulet fermier', add: 5 }], ['إلا زاد الدجاج 10%', 'ديرها', { ingredient: 'Poulet fermier', percent: 10 }], ['ila zad ljaj b 5 dh', 'dirha', { ingredient: 'Poulet fermier', add: 5 }], ['et si le poulet augmente de 10 % ?', 'applique ces prix', { ingredient: 'Poulet fermier', percent: 10 }], ['si le poulet passe à 60 combien me coûte le tajine', 'fais-le', { items: ['Tajine poulet citron'], ingredient: 'Poulet fermier', ingredient_price: 60 }]]) {
    const [, r] = await chain('atlas', what, go); is(r, 'change', want, `${what} · ${go} ${JSON.stringify(r.call)}`); assert.equal(r.card.type, 'propose'); assert.ok(r.card.rows.length);
  }
  /* Sans supposition devant, « fais-le » ne veut rien dire : Kiwi ne devine pas un changement. */
  for (const q of ['fais-le', 'do it', 'ديرها']) { const U = read('atlas', q); assert.ok(!U.sure || !U.calls.some((c) => c.name === 'change'), q); } const after = read('atlas', 'fais-le', { calls: [{ name: 'sales', args: { period: 'yesterday' } }], lang: 'fr' }); assert.ok(!after.calls.some((c) => c.name === 'change'));
});
await test('heures de pointe et heures creuses : les ventes par heure, et la bonne moitié de la réponse', async () => {
  for (const q of ['heures de pointe', 'peak hours', 'وقت الزحام', 'أوقات الذروة', 'wa9t z7am', 'à quelle heure je vends le plus']) { const r = await ask('atlas', q); is(r, 'sales', { period: 'last_30_days', by: 'hour' }, q); assert.match(r.text, /12/, q); }
  /* Les trois heures les plus calmes, recalculées sur la même fiche. */
  for (const q of ['quelles sont mes heures creuses', 'when are my quiet hours?', 'شنو هوما السوايع الهانيين', 'à quelle heure je vends le moins', 'what time do I sell the least']) { const r = await ask('atlas', q), low = [...r.card.series].filter((x) => x.v > 0).sort((a, b) => a.v - b.v).slice(0, 3).map((x) => String(x.l).replace(/\D/g, '')); is(r, 'sales', { period: 'last_30_days', by: 'hour' }, q); const first = r.text.split('. ')[0]; for (const h of low) assert.ok(first.includes(h), `${q} : ${first} ne dit pas ${h}`); }
  is(await ask('atlas', 'mes heures de pointe le samedi'), 'sales', { period: 'last_8_saturdays', by: 'hour' }); is(await ask('atlas', 'heures de Salma cette semaine'), 'team', { period: 'this_week', person: 'Salma Idrissi' }); is(await ask('atlas', 'liste-moi les clients enregistrés venus aujourd\'hui'), 'customers', { what: 'today', period: 'today' });
});
done();
