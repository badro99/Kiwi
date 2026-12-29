/* Kiwi AI · le moteur et l'IA à deux sur la même question (core/read/tandem.mjs, functions/api/agent/_reader.js).
 *
 *   node tools/kiwi-ai-tandem-test.mjs
 *
 * Le modèle est faux ici. On vérifie ce qu'il reçoit (le brouillon du moteur, jamais un nom), ce que Kiwi fait de ce qu'il répond (rien
 * d'oublié, rien d'inventé), que l'app iPhone déjà installée ne voit pas de différence, et ce que le patron a sous les yeux. */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { fake } from './kiwi-ai/fake-ai.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openPreview } from './kiwi-ai/preview.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { reading, tidy } from '../functions/api/agent/_reader.js';
import { BRAIN } from '../functions/api/agent/_brain.js';
import { onRequestPost } from '../functions/api/ai/chat.js';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { doubtful } from '../assets/kiwi-ai/core/read/both.mjs';
import { draft, reach, review, weave } from '../assets/kiwi-ai/core/read/tandem.mjs';
import { astray } from '../assets/kiwi-ai/core/read/uncarried.mjs';
import { answer } from '../assets/kiwi-ai/core/brain.mjs';
import { lookup } from '../functions/api/agent/_door.js';

let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); }, says = JSON.stringify;
const L = await localShops({ fresh: true }), S = {}, W = {}, P = {}; for (const k of ['atlas', 'nour']) { S[k] = await openShop(L.env, L.shops[k].merchant, { now: NOW }); W[k] = (await words(S[k])).card; P[k] = { clients: [...await S[k].clients(), ...await S[k].debtors()].map((c) => c.name), team: (await S[k].team()).members.map((m) => m.name) }; }
const one = (tool, args = {}, more = {}) => ({ tool, args, ...more }), two = (...l) => says({ lookups: l });
const both = (q, raw, k = 'atlas', prev = null) => { const U = understand(q, W[k], prev, { screen: 'fr' }), V = weave(U, raw == null ? null : tidy(raw), W[k], prev); return { U, V, names: (V.calls || []).map((c) => c.name), args: (V.calls || []).map((c) => c.args) }; };

await test('deux recherches, « tout y est », « il manque ceci » : lus, bornés, rien d’inventé', () => {
  const R = tidy(two(one('sales', { period: 'today', magie: 1 }, { ask: 'tickets', for: 'combien de tickets' }), one('customers', { what: 'debts' }, { ask: 'inconnu', for: 'qui me doit' }))); assert.deepEqual(R.calls, [{ name: 'sales', args: { period: 'today' } }, { name: 'customers', args: { what: 'debts' } }]); assert.deepEqual(R.focuses, ['tickets', null]); assert.deepEqual(R.parts, ['combien de tickets', 'qui me doit']);
  assert.deepEqual(tidy('[' + says(one('sales', { period: 'today' })) + ',' + says(one('owed')) + ']').calls.map((c) => c.name), ['sales', 'owed'], 'une liste toute nue'); assert.deepEqual(tidy(two(one('sales', { period: 'today' }))), tidy(says(one('sales', { period: 'today' }))), 'une liste d’une seule');
  assert.deepEqual(tidy('{"ok":true}'), { ok: true }); assert.deepEqual(tidy(says({ tool: 'think', missing: 'payés par carte' })), { think: true, missing: 'payés par carte' });
  for (const bad of [two(one('sales'), one('delete_everything')), two(one('sales'), one('think')), two(one('sales'), one('decide', { about: 'ads' })), two(one('sales'), one('owed'), one('stock'), one('team'), one('goal'))]) assert.deepEqual(tidy(bad), { think: true }, bad); assert.equal(tidy(says({ lookups: [] })), null);
});
await test('le brouillon qui part : les recherches du moteur, ses mots inconnus, jamais un nom', async () => {
  const who = P.nour.clients.find((x) => x.startsWith('Mehdi Berrada')) || P.nour.clients[0], q = `${who} me doit combien et les zblorgs aussi`, f = fake({ text: '{"ok":true}' });
  const R = await reading({ shop: S.nour, W: W.nour, people: P.nour, q, draft: { calls: [{ name: 'customers', args: { what: 'debts', name: who } }, { name: 'effacer', args: {} }], odd: ['zblorgs', who.split(' ')[0].toLowerCase(), 'absent'], lost: true }, run: (p) => f.run(BRAIN, p) }), out = f.sent[0].messages[1].content;
  assert.deepEqual(R, { ok: true }); assert.match(out, /DRAFT: \[\{"tool":"customers"/); assert.match(out, /does not know: zblorgs ·/); assert.match(out, /lost a detail/); assert.ok(!/effacer|absent/.test(out)); for (const w of who.split(' ').filter((x) => x.length > 3)) assert.ok(!out.toLowerCase().includes(w.toLowerCase()), w); assert.ok(out.indexOf('DRAFT') < out.indexOf('MESSAGE'), 'la question vient en dernier');
  const g = fake({ text: '{"ok":true}' }); assert.equal(await reading({ shop: S.nour, W: W.nour, people: P.nour, q, run: (p) => g.run(BRAIN, p) }), null, '« tout y est » sans brouillon ne veut rien dire'); assert.ok(!/DRAFT/.test(g.sent[0].messages[1].content));
  const h = fake({ text: two(one('customers', { what: 'debts', name: '[C1]' }, { for: '[C1] me doit combien' }), one('sales', { period: 'today' }, { for: 'les ventes' })) }), B = await reading({ shop: S.nour, W: W.nour, people: P.nour, q: `${who} me doit combien et les ventes`, run: (p) => h.run(BRAIN, p) }); assert.equal(B.calls[0].args.name, who, 'le nom revient dans la recherche'); assert.ok(B.parts[0].startsWith(who), 'et dans sa part de la phrase');
  assert.equal(draft(understand('bonjour', W.atlas)), null); assert.equal(draft(understand('est-ce que je devrais faire plus de pub ?', W.atlas)), null, 'une décision se lit sans brouillon');
});
await test('« tout y est » : la réponse du moteur part ; quand il doutait, elle est relue une fois finie', () => {
  const a = both('combien j’ai vendu hier ?', '{"ok":true}'); assert.equal(a.V.by, 'both'); assert.equal(a.V.sure, true); assert.deepEqual(a.V.calls, a.U.calls); assert.equal(doubtful(a.U, a.V), false);
  const U = { ...understand('combien j’ai vendu hier ?', W.atlas), sure: false, conf: 0.5, strict: 'two' }, V = weave(U, { ok: true }, W.atlas); assert.equal(V.sure, true); assert.equal(V.by, 'ai'); assert.equal(V.strict, undefined); assert.equal(doubtful(U, V), true);
  const no = weave({ ...U, calls: [] }, { ok: true }, W.atlas); assert.equal(no.sure, false, 'rien à confirmer');
});
await test('deux questions dans une : les deux partent, chacune lue par le moteur', () => {
  const a = both('dis-moi la recette du jour, après tu me sors la liste des gens qui ont une ardoise', two(one('sales', { period: 'today' }, { for: 'la recette du jour' }), one('customers', { what: 'debts' }, { for: 'la liste des gens qui ont une ardoise' }))); assert.deepEqual(a.names, ['sales', 'customers']); assert.equal(a.args[0].period, 'today'); assert.equal(a.args[1].what, 'debts'); assert.equal(a.V.sure, true); assert.equal(a.V.focuses.length, 2);
  /* La date dite une fois vaut pour les deux ; le nom d'une moitié n'entre pas dans l'autre. */
  const mate = P.atlas.team.find((x) => /Salma/.test(x)), b = both('hier : le chiffre, puis les heures de Salma', two(one('sales', { period: 'yesterday' }, { for: 'le chiffre' }), one('team', { period: 'yesterday', person: mate }, { for: 'les heures de Salma' }))); assert.deepEqual(b.names, ['sales', 'team']); assert.equal(b.args[0].period, 'yesterday'); assert.equal(b.args[0].seller, undefined); assert.equal(b.args[1].period, 'yesterday'); assert.equal(b.args[1].person, mate);
  /* Une part que l'IA n'a pas prise dans la phrase ne compte pas : la phrase entière la remplace. Deux fois la même recherche n'en font qu'une. */
  const c = both('combien j’ai vendu hier ?', two(one('sales', { period: 'yesterday' }, { for: 'combien hier' }), one('sales', { period: 'yesterday' }, { for: 'combien hier' }))); assert.equal(c.V.calls.length, 1); assert.equal(c.V.by, 'rules');
  /* Les mots entre deux morceaux reviennent au premier : « toutes les tailles » n'est perdu pour personne. Des morceaux dans le désordre ne s'étirent pas. */
  assert.deepEqual(reach(['ventes du jour', 'le stock de pulls'], 'dis moi ventes du jour depuis 9h et le stock de pulls par taille stp'), ['dis moi ventes du jour depuis 9h', 'le stock de pulls par taille stp']); assert.equal(reach(['le stock', 'les ventes'], 'les ventes et le stock'), null); assert.equal(reach(['les ventes'], 'les ventes'), null);
  const d = both('donne le chiffre du jour depuis 9h et puis il reste combien d’Abaya Nour et dans quelles tailles', two(one('sales', { period: 'today' }, { for: 'le chiffre du jour' }), one('stock', { item: 'Abaya Nour' }, { for: 'il reste combien d’Abaya Nour' })), 'nour'); assert.equal(d.args[0].hours, '9-', 'l’heure dite après le morceau'); assert.equal((d.V.focuses || [])[1], 'sizes', 'les tailles demandées');
  /* Quatre demandes tiennent, quatre partent. */
  const e = both('hier : le chiffre, les dettes, les retards et le stock bas', two(one('sales', { period: 'yesterday' }, { for: 'le chiffre' }), one('customers', { what: 'debts' }, { for: 'les dettes' }), one('team', { what: 'late', period: 'yesterday' }, { for: 'les retards' }), one('stock', { what: 'low' }, { for: 'le stock bas' }))); assert.equal(e.names.length, 4, says(e.V.calls));
});
await test('« il manque ceci » : seulement si la phrase le dit et que le moteur ne l’a pas déjà', () => {
  const q = 'combien de cafés hier ?', w = (missing) => both(q, says({ tool: 'think', missing })).V; assert.equal(both(q, null).U.sure, true); assert.equal(w('hier').by, 'rules', 'il a la date'); assert.equal(w('payés par carte').by, 'rules', 'la phrase ne le dit pas'); assert.equal(both(q, says({ tool: 'think' })).V.by, 'rules', 'sans preuve, le moteur garde sa réponse');
  const U = { ...understand('combien de cafés hier ?', W.atlas), text: 'combien de cafés hier sur la terrasse ?' }, V = weave(U, { think: true, missing: 'sur la terrasse' }, W.atlas); assert.equal(V.sure, false); assert.equal(V.half, true);
});
await test('chacun ce qu’il sait mieux : nos noms, nos heures, ce dont on parlait ; ce qui n’a pas de recherche va à l’IA', () => {
  /* L'IA recopie du brouillon le nom de la carte ; la phrase le dit autrement. Il reste. */
  const a = both('كم بقي من القهوة والبيض', two(one('stock', { item: 'Café en grains' }, { for: 'القهوة' }), one('stock', { item: 'Œufs' }, { for: 'البيض' }))); assert.deepEqual(a.args.map((x) => x.item), ['Café en grains', 'Œufs']);
  /* « l3chiya » : de 14 h à 20 h, même quand l'IA dit autre chose. */
  const U = { ...understand('ch7al dkhel lbare7 f l3chiya', W.atlas), sure: false, conf: 0.5 }, b = weave(U, tidy(says(one('sales', { period: 'yesterday', hours: '18-' }))), W.atlas); assert.equal(b.sure, true); assert.equal(b.calls[0].args.hours, '14-20');
  /* « mets-le en promo » : l'article du classement qu'on vient de montrer. */
  const prev = { calls: [{ name: 'sales', args: { period: 'this_month', by: 'item', order: 'worst' } }], focus: 'worst', about: null, lang: 'fr', held: { item: 'Crème caramel' } }, c = both('ok mets le en promo à 20 % alors', says(one('change', { kind: 'promo', percent: 20 })), 'atlas', prev); assert.equal(c.names[0], 'change'); assert.match(says(c.args[0]), /Crème caramel/);
  /* « la différence entre » deux façons de faire, « ajoute » à un message déjà écrit : aucune recherche ne le porte. */
  const d = both('c’est quoi la différence entre remise et promo dans l’appli', two(one('how_to', { topic: 'discount' }, { for: 'remise' }), one('how_to', { topic: 'promo' }, { for: 'promo' }))); assert.equal(d.V.sure, false);
  const msg = { calls: [{ name: 'message', args: { to: P.atlas.clients[0], what: 'ready' } }], focus: null, about: null, lang: 'fr' }, e = both('ajoute que c’est avant 14h', says(one('change', { kind: 'note', text: 'avant 14h' })), 'atlas', msg); assert.equal(e.V.sure, false, 'une note n’est pas la suite du message');
});
await test('le nom que l’IA recopie : celui de la boutique, dans l’autre écriture aussi', () => {
  const a = both('حضر عرض خصم 10 بالمئة على الفطور البلدي ليوم الاثنين', says(one('change', { kind: 'promo', items: ['الفطور البلدي'], percent: 10, date: '2026-12-28' }))); assert.deepEqual(a.args[0].items, ['Petit-déjeuner beldi']);
  const b = both('شحال من بيتي ديجوني بلدي تباع ليوم قبل 10 ديال الصباح', says(one('sales', { item: 'بيتي ديجوني بلدي', period: 'today', hours: '-10' }))); assert.equal(b.args[0].item, 'Petit-déjeuner beldi'); assert.equal(b.args[0].hours, '-10');
  const c = both('قارن ليا بين الفاكتورات لي خلصنا لمارشي ديال ولاد وتوريفيكاسيون مدينة هاد العام', two(one('expenses', { supplier: 'مارشي ديال ولاد', period: 'this_year' }, { for: 'الفاكتورات لي خلصنا لمارشي ديال ولاد' }), one('expenses', { supplier: 'توريفيكاسيون مدينة', period: 'this_year' }, { for: 'وتوريفيكاسيون مدينة هاد العام' }))); assert.deepEqual(c.args.map((x) => x.supplier), ['Marché de gros Ouled', 'Torréfaction Médina']);
  /* Le nom rendu en lettres latines est bien celui de la phrase arabe ; un nom que la phrase ne dit pas tombe toujours. */
  const d = both('سميرة برادة وخديجة بناني شكون لي كتشري بزاف هاد العام', two(one('customers', { name: 'Samira Berrada', period: 'this_year' }, { for: 'سميرة برادة' }), one('customers', { name: 'Khadija Bennani', period: 'this_year' }, { for: 'وخديجة بناني شكون لي كتشري بزاف هاد العام' })), 'nour'); assert.deepEqual(d.args.map((x) => x.name), ['Samira Berrada', 'Khadija Bennani']);
  const e = both('شحال شرات هاد العام', says(one('customers', { name: 'Samira Berrada', period: 'this_year' })), 'nour'); assert.ok(!e.args.some((x) => x.name), says(e.args));
  /* Un plat et un ingrédient portent le même mot : pour le stock, on ne remplace pas « l'avocat » par « le jus d'avocat ». */
  const g = both('عفاك شحال باقي عندنا ديال لافوكا؟', says(one('stock', { item: 'لافوكا' }))); assert.ok(!/^Jus/.test(g.args[0].item), says(g.args));
  /* La quantité et le chiffre du même article : une réponse, pas deux. */
  const f = both('قارن لي بين مبيعات عصير البرتقال وعصير الأفوكادو من حيث الكمية والمداخيل', two(...['عصير البرتقال', 'عصير الأفوكادو'].flatMap((item) => [one('sales', { item, period: 'this_month' }, { ask: 'units', for: item }), one('sales', { item, period: 'this_month' }, { for: item })]))); assert.deepEqual(f.args.map((x) => x.item), ['Jus d\'orange', 'Jus d\'avocat']);
});
await test('une note pour lundi est un rappel ; le même mode d’emploi ne se redit pas', () => {
  const a = both('il reste quelle couleur en hijab mousseline et note moi de prendre du beige lundi inchaallah', two(one('stock', { item: 'hijab mousseline' }, { for: 'il reste quelle couleur en hijab mousseline' }), one('change', { kind: 'note', date: '2026-12-28', text: 'prendre du beige' }, { for: 'note moi de prendre du beige lundi inchaallah' })), 'nour'); assert.equal((a.V.focuses || [])[0], 'sizes'); assert.equal(a.args[1].kind, 'reminder'); assert.equal(a.args[1].date, '2026-12-28');
  const b = both('ventes du jour et rappel demain matin pr payer fact SRM', two(one('sales', { period: 'today' }, { for: 'ventes du jour' }), one('change', { kind: 'reminder', date: 'tomorrow', text: 'payer fact SRM' }, { for: 'rappel demain matin pr payer fact SRM' }))); assert.match(b.args[1].text, /matin/i);
  const was = { calls: [{ name: 'how_to', args: { topic: 'refund' } }], focus: null }, c = both('wach katrj3 lbi3a automatically l stock', says(one('how_to', { topic: 'refund' })), 'nour', was); assert.equal(c.V.sure, false, 'le grand modèle répond'); assert.equal(both('kifach ndir bach nannuli wa7d ticket', says(one('how_to', { topic: 'refund' })), 'nour').V.sure, true);
});
await test('une date dite une fois vaut pour les deux ; le moteur garde le geste, le face-à-face, et rend au grand modèle ce que rien ne dit', () => {
  const a = both('من نهار الاثنين لتو تشيزكيك ولا كريم كراميل اللي تباع كتر', two(one('sales', { item: 'Cheesecake', period: '2026-12-21..today' }, { for: 'تشيزكيك' }), one('sales', { item: 'Crème caramel' }, { for: 'كريم كراميل اللي تباع كتر' }))); assert.equal(a.args.length, 2); assert.equal(a.args[0].period, a.args[1].period);
  const b = both('mostly lunch or morning?', two(one('sales', { period: 'this_week', hours: '12-15' }, { for: 'lunch' }), one('sales', { period: 'this_week', hours: '-12' }, { for: 'morning' })), 'atlas', { calls: [{ name: 'sales', args: { period: 'this_week', by: 'weekday' } }], focus: 'weekday' }); assert.equal(b.V.focus, 'day_parts'); assert.equal(b.args[0].period, 'this_week');
  const c = both('Quelle est la part des ventes des catégories Desserts et Snacks sur la semaine dernière ?', two(one('sales', { category: 'Desserts', period: 'last_week' }, { ask: 'share', for: 'Desserts' }), one('sales', { category: 'Snacks', period: 'last_week' }, { ask: 'share', for: 'Snacks sur la semaine dernière' }))); assert.deepEqual(c.V.focuses, ['share', 'share']);
  assert.equal(both('Comment j\'annule une vente payée par chèque dans l\'appli ?', '{"ok":true}', 'nour').args[0].topic, 'refund'); assert.equal(both('comment on fait pour creer une remise sur un ticket', says(one('how_to', { topic: 'promo' }))).V.sure, false, 'une promo ne se fait pas sur un ticket');
  assert.equal(both('Show me the gross margin on Abayas as a percentage.', says(one('item', { item: 'all', category: 'Abayas' }, { ask: 'margin' })), 'nour').V.sure, false, 'aucune recherche ne donne la marge d’un rayon en pourcentage');
  assert.equal(both('il reste combien a payer sur le credit frigo et est ce que le loyer est regle', two(one('owed', { supplier: 'credit frigo' }, { for: 'il reste combien a payer sur le credit frigo' }), one('expenses', { about: 'loyer' }, { for: 'est ce que le loyer est regle' }))).V.sure, false, 'un crédit n’est pas un fournisseur');
  const d = both('شحال بقا عندنا فالستوك ديال لافوكا وشحال ديال الليمون دالعصير', two(one('stock', { item: 'لافوكا' }, { for: 'شحال بقا عندنا فالستوك ديال لافوكا' }), one('stock', { item: 'الليمون دالعصير' }, { for: 'وشحال ديال الليمون دالعصير' }))); assert.deepEqual(d.names, ['stock', 'stock']);
});
await test('l’essai avec la vraie IA (29 déc. 2026) : l’article précis, et la question qui aurait disparu', () => {
  /* « عباية بيرل » : l'article, pas son rayon. Kiwi donnait le prix d'une autre abaya. */
  const q = 'شحال باقي من عباية بيرل فالطاي M وشحال ثمنها', p = both(q, two(one('stock', { item: 'عباية بيرل', size: 'M' }, { for: 'شحال باقي من عباية بيرل فالطاي M' }), one('item', { item: 'عباية بيرل' }, { ask: 'price', for: 'وشحال ثمنها' })), 'nour'); assert.deepEqual(p.names, ['stock', 'item']); assert.deepEqual(p.args.map((a) => a.item), ['Abaya Perle', 'Abaya Perle']); assert.equal(p.args[0].size, 'M');
  const c = both('شحال بعنا من العبايات وشحال من الروبات هاد الشهر', two(one('sales', { item: 'العبايات', period: 'this_month' }, { for: 'شحال بعنا من العبايات' }), one('sales', { item: 'الروبات', period: 'this_month' }, { for: 'وشحال من الروبات هاد الشهر' })), 'nour'); assert.ok(!says(c.args).includes('Abaya '), 'le rayon reste le rayon : ' + says(c.args));
  /* « et je peux payer le loyer ? » : sans preuve de cette question-là, il restait deux fois le bénéfice. Le grand modèle répond. */
  const r = both('ch7al rb7t had chher w wach n9der nkhless lkra', two(one('profit', { period: 'this_month' }, { for: 'ch7al rb7t had chher' }), one('profit', { period: 'this_month', cost: 'rent' }, { ask: 'afford', for: 'wach n9der nkhless lkra' })), 'nour'); assert.equal(r.V.sure, false, says(r.V.calls)); assert.equal(r.V.deep, true);
  const t = both('combien aujourd’hui et combien de tickets', two(one('sales', { period: 'today' }, { for: 'combien aujourd’hui' }), one('sales', { period: 'today' }, { ask: 'tickets', for: 'combien de tickets' }))); assert.equal(t.V.sure, true, 'une question prouvée reste à Kiwi');
});
await test('l’essai avec la vraie IA : les noms, les détails perdus, et les questions voisines qui ne bougent pas', () => {
  const big = (x, why) => { assert.equal(x.V.sure, false, `${why} · ${says(x.V.calls)}`); assert.equal(x.V.deep, true, why); }, mine = (x, why) => assert.equal(x.V.sure, true, `${why} · ${says(x.V.calls)}`);
  /* Un nom arabe que le moteur avait trouvé, l'IA le recopie tel quel. */
  assert.deepEqual(both('شنو تمشا كتر فهاذ السيمانة بروشيت الدجاج ولا الكفتة المشوية', two(one('sales', { item: 'بروشيت الدجاج', period: 'this_week' }, { ask: 'units', for: 'بروشيت الدجاج' }), one('sales', { item: 'الكفتة المشوية', period: 'this_week' }, { ask: 'units', for: 'الكفتة المشوية' }))).args.map((a) => a.item), ['Brochettes de poulet', 'Kefta grillée']);
  assert.deepEqual(both('نقص ليا ثمن السمطة المضفورة ب 30 درهم عفاك', says(one('change', { kind: 'price', items: ['السمطة المضفورة'], add: -30 })), 'nour').args[0].items, ['Ceinture tressée']);
  const k = both('السلام، شحال من بسطيلة بالحوت باعت الكوزينة البارح؟', says(one('sales', { item: 'بسطيلة بالحوت', category: 'الكوزينة', period: 'yesterday' }, { ask: 'units' }))); assert.equal(k.args[0].item, 'Pastilla au poisson'); assert.equal(k.args[0].category, undefined, 'la cuisine n’est pas un rayon');
  assert.equal(both('breakfast vs desserts revenue this month', two(one('sales', { category: 'breakfast', period: 'this_month' }, { for: 'breakfast' }), one('sales', { category: 'desserts', period: 'this_month' }, { for: 'desserts revenue this month' }))).args[0].category, 'Petit-déjeuner');
  /* Un détail que rien ne porte : le grand modèle. Le même détail porté, ou une phrase voisine : Kiwi. */
  big(both('ch7al mn commande glovo t annulat had simana', says(one('cancellations', { period: 'this_week' }))), 'les annulations de Glovo'); mine(both('ch7al mn commande t annulat had simana', says(one('cancellations', { period: 'this_week' }))), 'toutes les annulations'); mine(both('ch7al b3na f glovo had simana', says(one('sales', { period: 'this_week', channel: 'glovo' }))), 'les ventes Glovo');
  big(both('Prépare une promo pour demain midi : couscous du vendredi plus thé à la menthe à 85 DH.', says(one('change', { kind: 'promo', items: ['couscous du vendredi', 'thé à la menthe'], new_price: 85, date: 'tomorrow' }))), 'un prix pour les deux'); mine(both('mets le cheesecake et la crème caramel à 30 dh', says(one('change', { kind: 'price', items: ['cheesecake', 'crème caramel'], new_price: 30 }))), 'le même prix, chacun');
  big(both('Comment on fait pour annuler une ligne sur un ticket déjà envoyé en cuisine ?', says(one('how_to', { topic: 'cancelled' }))), 'une ligne en cuisine'); big(both('Bonjour, comment puis-je enregistrer un paiement partiel par chèque ?', says(one('how_to', { topic: 'expense' })), 'nour'), 'un paiement partiel'); mine(both('comment annuler une vente', says(one('how_to', { topic: 'refund' }))), 'annuler une vente');
  big(both('اشنو هي أكثر بياسة تباعت هاد السيمانة وشحال الربح ديالنا فيها', two(one('sales', { period: 'this_week', by: 'item', order: 'best' }, { for: 'اشنو هي أكثر بياسة تباعت هاد السيمانة' }), one('profit', { period: 'this_week' }, { for: 'وشحال الربح ديالنا فيها' })), 'nour'), 'le bénéfice de cette pièce'); big(both('average revenue per staff member last week', says(one('sales', { period: 'last_week', by: 'seller' }))), 'une moyenne par personne'); mine(both('qui a vendu le plus la semaine dernière', says(one('sales', { period: 'last_week', by: 'seller', order: 'best' }))), 'le classement');
  /* Deux fois la même réponse, à un détail sans effet près. */
  const f = both('What is our net profit for December so far, and how much are our fixed costs including rent?', two(one('profit', { period: 'this_month' }, { for: 'What is our net profit for December so far' }), one('profit', { period: 'this_month', cost: 'rent' }, { for: 'how much are our fixed costs including rent' }))); assert.ok(!f.V.sure || f.V.focuses.includes('fixed'), says(f.V));
  /* « combien a acheté Samira » : une somme. « elle achète quoi » : des articles. */
  const who = P.nour.clients[0]; assert.equal(both(`combien a acheté ${who} depuis le début de l'année`, says(one('customers', { name: who, period: 'this_year' }, { ask: 'buys' })), 'nour').args[0].what, undefined); assert.equal(both(`${who} achète quoi d'habitude`, says(one('customers', { name: who }, { ask: 'buys' })), 'nour').args[0].what, 'buys');
  assert.equal(both('مبيعات فئة الأطباق خلال الأسبوعين الأخيرين', says(one('sales', { period: 'last_7_days', category: 'الأطباق' }))).args[0].period, 'last_2_weeks'); assert.match(both('set a reminder monday 10am to pay al manar', says(one('change', { kind: 'reminder', date: '2026-12-28', text: 'pay al manar' })), 'nour').args[0].text, /10 ?am/i);
});
await test('un nom que la boutique ne connaît pas, donné par l’IA : pas encore une réponse', () => {
  const part = (args, ask) => [{ args, r: ask ? { ask } : { facts: {} } }]; assert.equal(astray(part({ supplier: 'Siham' }, 'supplier-unknown'), { by: 'ai' }, W.atlas), true); assert.equal(astray(part({ supplier: 'Siham' }, 'supplier-unknown'), { by: 'rules' }, W.atlas), false, 'les règles seules'); assert.equal(astray(part({}, 'which-client'), { by: 'ai' }, W.atlas), false, 'une vraie question en retour');
  assert.equal(astray(part({ item: W.atlas.items[0] }, 'item-not-sold'), { by: 'ai' }, W.atlas), false, 'un article de la carte, sans vente'); assert.equal(astray(part({ about: 'wifi' }, 'expense-unknown'), { by: 'ai' }, W.atlas), false); assert.equal(astray(part({}), { by: 'ai' }, W.atlas), false);
});
await test('plusieurs clients du même prénom : Kiwi demande lequel, au lieu d’en prendre un', async () => {
  const same = (n) => W.nour.clients.filter((x) => x.startsWith(n + ' ')), first = 'Btissam'; assert.ok(same(first).length > 2, 'la boutique d’essai en a plusieurs');
  const ask = async (q) => { const U = understand(q, W.nour); return { U, r: (await answer(U, (calls, l) => Promise.all(calls.map((c) => lookup(S.nour, c.name, c.args, l, { owner: true }))))) }; };
  for (const q of ['btissam est venue combien de fois cette année', 'dernière visite de btissam', 'ch7al chrat btissam had l3am', 'بتسام شحال صرفات هاد العام']) { const { U, r } = await ask(q); assert.equal(U.calls[0].args.name, first, q); assert.equal(r.parts[0].r.ask, 'several-items-match', q); for (const n of same(first)) assert.ok(r.text.includes(n), `${q} · ${n}`); }
  assert.match((await ask('btissam me doit combien')).r.text, /\*\*Btissam\*\* ne vous doit rien/); assert.equal((await ask('lahlou me doit combien')).r.parts[0].r.ask, 'several-items-match', 'deux Lahlou doivent de l’argent'); assert.match((await ask('reda me doit combien')).r.text, /Reda Lahlou/, 'un seul Reda en doit');
  assert.match((await ask('btissam bennani est venue combien de fois cette année')).r.text, /Btissam Bennani/); const { U: m } = await ask('envoie un message à btissam pour lui dire que sa robe est prête'); assert.equal(m.calls[0].args.to, first, 'jamais un message à la mauvaise');
});
await test('des dates ne sont pas un client ; « t2anoulaw » est une annulation ; un classement n’est pas une part', async () => {
  for (const [q, shop] of [['ما هي تواريخ الشيكات', 'atlas'], ['قائمة الشيكات مع التواريخ', 'atlas']]) { const U = understand(q, W[shop]); assert.equal(U.calls[0].name, 'cheques', q); assert.equal(U.calls[0].args.name, undefined, q); }
  assert.equal(understand('3tini tickets li t2anoulaw had chher', W.nour).calls[0].name, 'cancellations'); assert.equal(understand('3tini tickets dyal had chher', W.nour).calls[0].name, 'sales');
  const look = (calls, l) => Promise.all(calls.map((c) => lookup(S.atlas, c.name, c.args, l, { owner: true }))), U = { lang: 'fr', calls: [{ name: 'sales', args: { period: 'this_month', by: 'channel' } }], focus: 'share', sure: true }; assert.ok(!/100 ?%/.test((await answer(U, look)).text), 'pas « 100 % de vos ventes »');
});
await test('la réponse finie, relue : « il en manque une » y vaut aussi', () => {
  const q = 'la recette du jour et les dettes des clients', U = { ...understand('la recette du jour', W.atlas), text: q }, V = { ...U, by: 'ai' }, X = review(U, V, tidy(two(one('sales', { period: 'today' }, { for: 'la recette du jour' }), one('customers', { what: 'debts' }, { for: 'les dettes des clients' }))), W.atlas); assert.deepEqual(X.calls.map((c) => c.name), ['sales', 'customers']); assert.equal(review(U, V, { ok: true }, W.atlas), V); assert.equal(review(U, V, null, W.atlas), V, 'une panne ne change rien');
});
await test('la vraie route : l’app déjà installée ne reçoit rien qu’elle ne sache lire', async () => {
  const KEY = 'banc-tandem-kiwi-ai-secret-01', m = L.shops.atlas.merchant, cookie = `${SESS_COOKIE}=${await makeSession('acc-atlas', KEY, 0, 'f'.repeat(32))}`, jobs = [];
  const post = async (ai, body) => { const r = await onRequestPost({ env: { ...L.env, AUTH_SECRET: KEY, AI: { run: (x, p) => ai.run(x, p) } }, waitUntil: (p) => jobs.push(p), request: new Request('https://kiwi.test/api/ai/chat', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: says({ merchant: m, lang: 'fr', q: 'la recette du jour et les dettes des clients', read: true, keep: true, general: true, ...body }) }) }), t = await r.text(); await Promise.all(jobs.splice(0)); return t.split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5))); };
  const L2 = two(one('sales', { period: 'today' }, { for: 'la recette du jour' }), one('customers', { what: 'debts' }, { for: 'les dettes des clients' })), D = { calls: [{ name: 'sales', args: { period: 'today' } }] };
  const neuf = await post(fake({ text: L2 }), { many: true, draft: D }); assert.deepEqual(neuf[0].read.calls.map((c) => c.name), ['sales', 'customers']); assert.ok(neuf[1].done); const vieux = await post(fake({ text: L2 }), {}); assert.deepEqual(vieux[0], { read: { think: true } });
  const ok = await post(fake({ text: '{"ok":true}' }), { many: true, draft: D, keep: false }); assert.deepEqual(ok[0], { read: { ok: true } }); assert.ok(ok[1].done, 'rien d’autre ne part'); const odd = await post(fake({ text: '{"ok":true}' }), { many: true, draft: 'n’importe quoi', keep: true }); assert.deepEqual(odd[0], { read: null });
  const check = { call: D.calls[0], said: 'Aujourd’hui, 1 000 MAD.' }; assert.deepEqual((await post(fake({ text: L2 }), { check }))[0], { check: { think: true } }); assert.equal((await post(fake({ text: L2 }), { check, many: true }))[0].check.calls.length, 2);
  /* Un sujet ajouté depuis (l'échange, les tailles, la dernière visite) : elle ne le connaît pas, le grand modèle répond. */
  for (const x of [one('how_to', { topic: 'exchange' }), one('how_to', { topic: 'sizes_colors' }), one('customers', { what: 'last_buys', name: P.atlas.clients[0] })]) { const q = x.tool === 'how_to' ? 'comment échanger un article' : `${P.atlas.clients[0]} a pris quoi la dernière fois`, raw = says(x); assert.deepEqual((await post(fake({ text: raw }), { q }))[0], { read: { think: true } }, raw); assert.equal((await post(fake({ text: raw }), { q, many: true, draft: D }))[0].read.calls[0].name, x.tool, raw); }
});

const V = await openPreview(); let sent = [];
await test('à l’écran : les deux réponses, une seule fois ; et la moitié ne passe plus pour un tout', async () => {
  const p = await V.page({ shop: 'nour', ai: 'on' }), text = () => p.in((root) => [...root.querySelectorAll('.it')].pop().innerText.replace(/[\u202f\u00a0]/g, ' '));
  V.reads_((b) => { sent.push(b); return { calls: [{ name: 'sales', args: { period: 'yesterday' } }, { name: 'customers', args: { what: 'debts', name: 'Mehdi Berrada' } }], focuses: [null, null], abouts: [null, null], days: [null, null], parts: ['la caisse d’hier', 'Mehdi Berrada il me doit combien'], focus: null }; });
  await p.ask('fais-moi la caisse d’hier puis Mehdi Berrada il me doit combien'); assert.equal(sent.length, 1); assert.equal(sent[0].many, true); const t = await text(); assert.match(t, /880 MAD/); assert.match(t, /Mehdi Berrada vous doit 210 MAD/);
  /* Le moteur sûr de lui, et l'IA qui montre ce qu'il a laissé : le grand modèle répond, pas la moitié. */
  V.reads_(() => ({ think: true, missing: 'pendant la prière' })); await p.ask('combien j’ai vendu hier pendant la prière ?'); assert.match(await text(), /Je regarde vos ventes/);
  /* L'IA prend une cliente pour un fournisseur : « je ne trouve pas ce fournisseur » n'est pas la réponse, le grand modèle cherche. */
  V.reads_(() => ({ calls: [{ name: 'expenses', args: { period: 'this_month', supplier: 'Zohra Benkirane' } }], focus: null })); await p.ask('raconte-moi ce que Zohra Benkirane a pris comme dépenses ce mois'); const z = await text(); assert.doesNotMatch(z, /Je ne trouve pas/); assert.match(z, /Je regarde vos ventes/); assert.deepEqual(p.errors, []);
});
await V.stop(); console.log(`à deux : ${n} groupes, tout est juste.`); process.exit(0);
