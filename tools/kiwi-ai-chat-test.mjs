/* Kiwi AI · le cerveau et sa route, avec un faux modèle : aucun neurone dépensé.
 *
 *   node tools/kiwi-ai-chat-test.mjs
 *
 * On vérifie ce qui part au modèle (jamais un nom, un téléphone, un code), ce qui s'affiche (aucun
 * chiffre inventé, aucune fausse promesse), les pannes (modèle occupé, muet, budget) et les droits. */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { converse, spent, BRAIN, SPARE } from '../functions/api/agent/_brain.js';
import { makeMask } from '../functions/api/agent/_mask.js';
import { makeKnown, unsupported, sentences } from '../functions/api/agent/_figures.js';
import { onRequestPost, race } from '../functions/api/ai/chat.js';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { norm } from '../assets/kiwi-ai/core/read/norm.mjs';
import { tokens, ordinary } from '../assets/kiwi-ai/core/read/names.mjs';
import { fake, speak, sse, line, enc, USAGE } from './kiwi-ai/fake-ai.mjs';
import { makeSession, tillToken, SESS_COOKIE, TILL_COOKIE } from '../functions/auth/_lib.js';

const L = await localShops(), S = {}, W = {}, P = {}; for (const k of ['atlas', 'nour']) { S[k] = await openShop(L.env, L.shops[k].merchant, { now: NOW }); W[k] = (await words(S[k])).card; P[k] = { clients: [...await S[k].clients(), ...await S[k].debtors()].map((c) => c.name), team: (await S[k].team()).members.map((m) => m.name) }; }
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

const OWNER = { owner: true }, MANAGER = { owner: false, may: async () => true };
async function say(which, ai, o = {}) { const ev = []; const who = o.who || OWNER; const r = await converse({ shop: S[which], W: W[which], people: P[which], lang: 'fr', q: 'question', owner: who.owner, run: ai.run, look: (name, a) => lookup(S[which], name, a, o.lang || 'fr', who), emit: (e) => ev.push(e), ...o }); return { r, ev, text: ev.reduce((t, e) => (e.reset ? '' : t + (e.text || '')), '') }; }
const everything = (ai) => JSON.stringify(ai.sent);
/* Chaque mot de chaque nom, prénoms compris, cherché dans tout ce qui est parti sauf la consigne fixe. Un mot de tous les jours ne compte pas. */
const leaks = (ai, k) => { const W = new Set([...P[k].clients, ...P[k].team].flatMap((x) => tokens(norm(x))).filter((w) => w.length > 2 && !ordinary(w))), out = new Set(tokens(norm(JSON.stringify(ai.sent.flatMap((p) => p.messages.filter((m) => m.role !== 'system')))))); return [...W].filter((w) => out.has(w)); };

await test('une recherche, puis la réponse : étapes, texte, fiche', async () => {
  const total = (await lookup(S.atlas, 'sales', { period: 'last_month' }, 'fr', OWNER)).facts.total, said = Math.round(total).toLocaleString('fr-FR'); assert.ok(total > 1000);
  const ai = fake({ text: 'Je regarde vos chiffres.', calls: [['sales', { period: 'last_month' }]] }, { text: `Novembre a fait **${said} MAD**. C’est votre meilleur mois.` }), { ev, text } = await say('atlas', ai);
  assert.equal(text, `Novembre a fait **${said} MAD**. C’est votre meilleur mois.`); assert.ok(!ev.some((e) => e.reset), 'l’annonce n’a jamais été affichée'); assert.deepEqual(ev.filter((e) => e.step).map((e) => e.step), ['sales']); assert.equal(ev.filter((e) => e.card).length, 1);
  assert.equal(ai.sent.length, 2); assert.equal(ai.sent[1].messages.at(-1).role, 'tool'); assert.ok(ai.sent[1].messages.at(-1).content.includes(String(Math.round(total)).slice(0, 4)));
});
await test('un chiffre inventé ne s’affiche pas ; si rien ne reste, une réécriture, puis la phrase du code', async () => {
  const mixed = fake({ calls: [['sales', { period: 'yesterday' }]] }, { text: 'Hier, vous avez vendu correctement pour un jeudi. Il manque 987 654 MAD pour le mois. Regardez vos soirées.' }), a = await say('atlas', mixed); assert.ok(!/987/.test(a.text)); assert.match(a.text, /correctement/); assert.match(a.text, /soirées/); assert.equal(a.r.dropped, 1);
  const wrong = fake({ calls: [['sales', { period: 'yesterday' }]] }, { text: 'Vous avez fait 987 654 MAD.' }, { text: 'Vous avez fait 876 543 MAD.' }), b = await say('atlas', wrong); assert.equal(wrong.sent.length, 3); assert.match(wrong.sent[2].messages.at(-1).content, /987 654/); assert.ok(!/987|876/.test(b.text)); assert.match(b.text, /MAD/, 'la phrase écrite par le code la remplace'); assert.ok(!/undefined|NaN/.test(b.text));
});
await test('la première phrase retirée : rien ne s’affiche avant la réécriture ; le calcul du patron se vérifie', async () => {
  const day = (await lookup(S.atlas, 'sales', { period: 'yesterday' }, 'fr', OWNER)).facts.total, gain = Math.round(day * 0.1).toLocaleString('fr-FR'), LEAD = `Dix pour cent de plus vous feraient **${gain} MAD** par jour. Vos soirées portent la semaine.`;
  const ai = fake({ calls: [['sales', { period: 'yesterday' }]] }, { text: 'Cela vous ferait 987 654 MAD de plus. Vos soirées portent la semaine, et le midi reste calme. Commencez par la terrasse.' }, { calls: [['calc', { expression: `${day}*0.1`, label: 'hausse' }], ['calc', { expression: '48317*3' }]] }, { text: LEAD }), { text, ev, r } = await say('atlas', ai);
  assert.ok(!ev.some((e) => e.reset), 'rien à effacer : la suite n’a pas été montrée'); assert.equal(text, LEAD); assert.equal(r.parts.at(-1).r.ask, 'number-from-nowhere', 'la calculatrice refuse un nombre inventé');
  const rent = fake({ calls: [['profit', { period: 'last_month' }]] }, { text: 'Vous gardez **1 000 MAD** de plus chaque mois, donc **12 000 MAD** par an.' }); assert.match((await say('atlas', rent, { q: 'et si je baisse le loyer de 1000 ?' })).text, /12 000 MAD/);
});
await test('le code de l’outil écrit comme du texte n’arrive pas à l’écran', async () => {
  const leak = '<｜DSML｜ calls>\n<｜DSML｜ invoke name="calc">\n<｜DSML｜ parameter name="expression" string="true">1+1</｜DSML｜ parameter>\n</｜DSML｜ invoke>\n</｜DSML｜ calls>', ai = fake({ calls: [['sales', { period: 'yesterday' }]] }, { text: leak }, { text: 'Hier était une journée normale.' }), { text } = await say('atlas', ai); assert.equal(text, 'Hier était une journée normale.');
  const stuck = fake({ calls: [['sales', { period: 'yesterday' }]] }, { text: leak }), b = await say('atlas', stuck); assert.ok(!/DSML|｜/.test(b.text)); assert.match(b.text, /MAD/); assert.ok(stuck.sent.length <= 4);
});
await test('« c’est fait » quand rien n’est fait ne s’affiche pas ; la proposition, si', async () => {
  const ai = fake({ calls: [['change', { kind: 'price', items: ['tajine poulet citron'], new_price: 85 }]] }, { text: 'J’ai changé le prix. Le tajine est prêt à passer à **85 MAD**, il suffit de valider.' }), { text, ev } = await say('atlas', ai, { q: 'passe le tajine poulet à 85' }); assert.ok(!/J’ai changé/.test(text)); assert.match(text, /85 MAD/); assert.equal(ev.find((e) => e.card).card.type, 'propose');
});
await test('les noms des gens et les téléphones ne partent jamais, et reviennent à l’écran', async () => {
  for (const k of ['atlas', 'nour']) {
    const who = k === 'nour' ? (await S.nour.debtors())[0].name : P.atlas.clients[3], mate = P[k].team[0];
    const ai = fake({ calls: [['customers', { what: k === 'nour' ? 'debts' : 'lost' }], ['team', { period: 'last_month' }], ['customers', { what: 'best' }], ['message', { kind: k === 'nour' ? 'debt' : 'win_back' }], ['cancellations', { period: 'last_month' }], ['shop_info', { what: 'staff' }]] }, { text: `Commencez par [C1]${mate ? ', puis parlez à [E1]' : ''}. [C999] attendra.` });
    const { text } = await say(k, ai, { q: `Que faire avec ${who} ? son numéro est 0661 23 45 67${mate ? `, et ${mate} travaille ?` : ''}`, history: [{ role: 'user', text: `et ${who} ?` }, { role: 'kiwi', text: `${who} est un bon client.`, calls: [{ name: 'customers', args: { name: who } }] }] });
    const out = everything(ai), names = [...new Set([...P[k].clients, ...P[k].team])].filter((x) => x && x.includes(' ')); assert.ok(names.length > 10 && out.length > 12000);
    for (const x of names) assert.ok(!out.includes(x), 'parti au modèle : ' + x); assert.ok(!/0661|23 45 67/.test(out)); assert.deepEqual(leaks(ai, k), []); assert.ok(!/\+?212\d{6}|(?<!\d)0[5-7]\d{8}(?!\d)/.test(out), 'un téléphone est parti'); assert.ok(/\[C1\]/.test(out));
    assert.ok(text.includes(who) && (!mate || text.includes(mate)), text); assert.ok(!/\[[CET]\d/.test(text));
  }
});
await test('ni un prénom seul, ni un nom deviné par l’écran, ni une note ne part en clair', async () => {
  const debt = (await S.nour.debtors())[0].name, first = debt.split(' ')[0], mate = P.atlas.team[0], one = mate.split(' ')[0], reg = P.atlas.clients[3], calls = [['message', { kind: 'win_back' }], ['team', { person: 'zzz' }], ['salary', { person: 'zzz' }], ['file', { kind: 'payslip' }]];
  /* La devinette du navigateur porte le vrai nom : la recherche le reçoit, le modèle voit un code. */
  const a = fake({ calls: [['message', { kind: 'debt', to: '[C1]' }], ['message', { kind: 'debt' }]] }, { text: '[C1] doit encore payer.' }), r = await say('nour', a, { q: `combien me doit ${first.toLowerCase()} ?`, guess: { calls: [{ name: 'customers', args: { what: 'debts', name: debt } }] } });
  assert.equal(r.r.parts[0].args.name, debt); assert.deepEqual(leaks(a, 'nour'), []); assert.match(JSON.stringify(a.sent[0].messages), /\[C1\]/); assert.ok(r.text.includes(debt), r.text);
  const b = fake({ calls }, { text: 'Voilà.' }); await say('atlas', b, { q: `${one} travaille demain ? et ${reg.toLowerCase()} ?`, notes: [`${one.toLowerCase()} ne travaille pas le lundi`, `${reg} est mon cousin`], history: [{ role: 'user', text: `et ${one.toLowerCase()} ?`, calls: [{ name: 'team', args: { person: one.toLowerCase() } }] }, { role: 'kiwi', text: `${one} a fait 8 heures.` }] }); assert.deepEqual(leaks(b, 'atlas'), []);
  /* Le message affiché, lui, garde le prénom ; un mot de tous les jours reste un mot, même porté par un client. */
  assert.match(r.ev.find((e) => e.card && e.card.type === 'message').card.list[0].text, new RegExp(first)); const m = makeMask({ clients: ['Rose Petit', 'Hassan Café', 'Amine Grand'], team: ['Nora Midi'] }); for (const t of ['quel est mon plus grand jour ?', 'un petit café le midi', 'Café crème et salade']) { assert.equal(m.question(t), t); assert.equal(m.facts(t), t); }
  assert.ok(!/Karim|karim/.test(JSON.stringify(makeMask({ clients: ['Karim Lahlou', 'Karim Tazi'] }).facts({ message: 'Bonjour Karim, à bientôt', team: ['Karim'], Karim: 3 })))); const ar = makeMask({ clients: ['Karim Lahlou', 'سلمى بناني'], team: ['Imane Tazi'] }); assert.equal(ar.question('شحال كيسال ليا كريم؟'), 'شحال كيسال ليا [C1]؟'); assert.equal(ar.question('chhal katsalni salma'), 'chhal katsalni [C2]'); assert.equal(ar.question('واش إيمان خدامة غدا؟'), 'واش [E1] خدامة غدا؟'); for (const t of ['شحال بعت البارح؟', 'ما هو أفضل يوم في الأسبوع؟', 'علاش هبطو المبيعات هاد السيمانة', 'chhal bghit nkhles f chhar']) assert.equal(ar.question(t), t);
  assert.ok(!/karim|lahlou/i.test(makeMask({ clients: ['Karim Lahlou'] }).question('karim ou lahlou, qui doit le plus ?')));
});
await test('des noms écrits comme dans la vraie vie : minuscules, tirets, chiffres, et ceux qui sont aussi des mots', async () => {
  const clients = ['karim lahlou', 'Abdel-Ilah Fassi', 'M’hamed Rami', '7assan', 'Karim2', 'Fatima-Zahra El.Idrissi', 'Søren Dahl', 'Said Alaoui', 'لينا بنعلي', 'Noël Durand', 'Les Amis du Café'], team = ['Rose Petit', 'علي بنعمر'], M = () => makeMask({ clients, team }), clean = (t, ...n) => { for (const x of n) assert.ok(!norm(t).split(/[^\p{L}\p{N}]+/u).includes(norm(x).trim()), `${x} dans : ${t}`); };
  const f = M().facts({ to: ['Said Alaoui', 'Karim2'], message: 'Bonjour karim, bonjour Said, السلام عليكم لينا، Bonjour Noël', team: ['Rose', 'علي'], note: '(Abdel-Ilah) [karim] 7assan, Karim2, Søren et Fatima-Zahra', by: { 'karim lahlou': 3, total: 9 } }); clean(JSON.stringify(f), 'karim', 'Said', 'لينا', 'Noel', 'Rose', 'علي', 'Abdel', 'Ilah', '7assan', 'Karim2', 'Søren', 'Fatima', 'Zahra', 'lahlou'); assert.equal(f.by.total, 9);
  for (const t of ['rose travaille demain ?', 'combien me doit said ?', 'Noël me doit combien ?', '7assan est venu hier ?', 'abdel-ilah a payé ?', '[karim] doit combien ?']) { const m = M(), q = m.question(t); assert.match(q, /\[[CE]\d\]/, t); clean(q, 'rose', 'said', 'noel', '7assan', 'abdel', 'ilah', 'karim'); assert.equal(norm(m.show(q)).includes(norm(t).split(' ')[0].slice(0, 3)) || /doit/.test(t), true); }
  /* Un petit mot reste un petit mot, même quand un client s'appelle « Les Amis du Café » ; « robe rose » revient telle quelle. */
  for (const t of ['Les ventes du café hier ?', 'le chiffre de noël dernier', 'combien pour les amis']) assert.ok(!/\[[CE]\d\] (?:ventes|chiffre)|du \[|de \[/.test(M().question(t)), M().question(t)); const m = M(); assert.equal(m.back({ item: m.question('robe rose') }).item.toLowerCase(), 'robe rose');
});
await test('les prénoms qui sont aussi de petits mots, collés à un chiffre, ou tapés en arabe et en minuscules', async () => {
  const has = (t, n) => norm(t).split(/[^\p{L}\p{N}]+/u).some((w) => w.includes(norm(n).trim())), clean = (t, ...n) => { for (const x of n) assert.ok(!has(t, x), `${x} dans : ${t}`); };
  const clients = ['Tina', 'Sidi Brahim', 'Will Hunt', 'Karim Lahlou', 'Safi Trading', 'لينا بنعلي', 'علي الفاسي', 'Lina Amrani', 'Rani Tazi', 'Rose Petit'], team = ['Kamel', 'كامل', 'Lia'], M = () => makeMask({ clients, team });
  /* Une valeur qui est exactement le nom de quelqu'un est un nom, même si le mot existe ailleurs. */
  const f = M().facts({ team: [{ name: 'Kamel', hours: 12 }, { name: 'كامل' }, { name: 'Lia' }], who: 'Tina', top: ['Will', 'Safi', 'Sidi'], by: { Kamel: 3, Tina: 2 }, message: 'Bonjour Kamel, bonjour Tina' }); clean(JSON.stringify(f), 'Kamel', 'كامل', 'Tina'); assert.ok(!/"Lia"/.test(JSON.stringify(f)));
  /* « Karim2 », « 2karim », « karim06 » : le prénom est dedans. */
  for (const t of ['karim2 doit combien ?', 'appelle 2karim demain', 'message pour Karim06', 'Karim Lahlou2 est venu ?']) clean(M().question(t), 'karim', 'lahlou');
  clean(JSON.stringify(M().facts({ note: 'Karim2, lahlou3 et karim lahlou4' })), 'karim', 'lahlou');
  /* L'arabe n'a pas de majuscule, et beaucoup tapent sans. */
  for (const t of ['شحال كتسالني لينا؟', 'واش علي خدام غدا؟', 'combien doit lina ?', 'rani a payé ?', 'kamel travaille demain ?', 'tina me doit combien ?']) { const q = M().question(t); assert.match(q, /\[[CE]\d\]/, `${t} → ${q}`); }
  clean(M().question('شحال كتسالني لينا؟'), 'لينا'); clean(M().question('combien doit lina ?'), 'lina'); clean(M().question('kamel travaille demain ?'), 'kamel');
  /* Sans personne de ce nom, rien ne change. */
  const N = makeMask({ clients: ['Karim Lahlou'], team: [] }); for (const t of ['كامل اليوم', 'combien en mai ?', 'will I make it?', 'علي نخلص الضريبة']) assert.equal(N.question(t), t);
});
await test('les mêmes petits mots restent lisibles quand la phrase ne parle de personne', async () => {
  const clients = ['Lina Amrani', 'Rani Tazi', 'Hadi Bennis', 'Safi Trading', 'Kamel Drissi', 'Noël Durand', 'Mai Berrada', 'Café Atlas', 'Bijou', 'Ben Omar', 'Al Baraka', 'علي الفاسي', 'لينا بنعلي', 'زيد العلوي', 'Mad Concept', 'Hôtel Sahara', 'Rose Petit'], team = ['Caisse 1', 'Serveur', 'Chef Omar'];
  for (const t of ['ch7al bqa lina had chher mn be3d les charges', 'wach rani khasser had chher', 'Rani khasser, 3lach?', 'hadi ch7al katswa', 'safi bghit nchouf', 'chher kamel ch7al dkhl', 'combien en mai ?', 'le chiffre de mai', 'Mai était bon ?', 'à noël je ferme ?', 'le chiffre de noël dernier', 'combien de café vendu hier ?', 'Café : combien vendu hier ?', 'ben combien j’ai fait hier ?', 'combien dans la caisse ?', 'le serveur a combien de pourboires', '200 dh ou 300 mad ?', 'l’hôtel me coûte combien', 'شحال بقا لينا هاد الشهر', 'شحال علي من الضريبة', 'زيد 5 دراهم فالقهوة', 'المبيعات على الشهر كامل', '3lina ch7al d TVA']) { const m = makeMask({ clients, team }); assert.equal(m.question(t), t); }
  /* Un article « Café noir » n'est pas le client « Café Atlas » ; « Café Atlas », lui, est un client. */
  const f = makeMask({ clients, team }).facts({ items: [{ name: 'Café noir', sold: 9 }, { name: 'Hôtel' }], who: 'Café Atlas', text: 'مرت 3 أيام على آخر زيارة' }); assert.deepEqual(f, { items: [{ name: 'Café noir', sold: 9 }, { name: 'Hôtel' }], who: '[C1]', text: 'مرت 3 أيام على آخر زيارة' });
  /* Et « et lina ? », « combien doit rani », « Bijou me doit » parlent bien de quelqu'un. */
  for (const t of ['et lina ?', 'combien doit rani ?', 'bijou me doit combien ?', 'message pour hadi', 'safi a payé ?', 'mai travaille demain ?', 'noël me doit combien ?', 'واش زيد خلص؟', 'chef omar a pointé ?', 'ولينا؟', 'ميساج لعلي']) assert.match(makeMask({ clients, team }).question(t), /\[[CE]\d\]/, t);
});
await test('l’équipe d’abord, les titres, et un nom au bout d’un long texte', async () => {
  const has = (t, n) => norm(t).split(/[^\p{L}\p{N}]+/u).includes(norm(n).trim()), M = () => makeMask({ clients: ['Khadra Amrani', 'Hajj', 'Karim Lahlou', 'Café Atlas', 'Client'], team: ['Lina', 'Kamel Drissi', 'Mai Berrada', 'Rani'] });
  /* Quelqu'un de l'équipe est caché par défaut, sauf dans les tournures toutes faites. */
  for (const [t, n] of [['salaire kamel ce mois', 'kamel'], ['planning lina demain', 'lina'], ['heures de mai cette semaine : mai arrive tard', 'mai'], ['rani, combien d’heures ?', 'rani'], ['prime lina 300 dh', 'lina']]) assert.ok(!has(M().question(t).replace(/heures de mai/, ''), n), `${n} dans : ${M().question(t)}`);
  for (const t of ['ch7al bqa lina had chher', 'chher kamel ch7al dkhl', 'wach rani khasser', 'combien en mai ?', 'le chiffre de mai 2026', 'l3am kamel']) assert.equal(M().question(t), t);
  /* Un client enregistré « Hajj » ou « Khadra Amrani », salué dans un message ou nommé dans la question. */
  const f = JSON.stringify(M().facts({ message: 'Bonjour Khadra, votre commande est prête', other: 'Bonjour Hajj, à demain', who: 'Hajj' })); assert.ok(!has(f, 'Khadra') && !has(f, 'Hajj'), f);
  assert.ok(!has(M().question('combien doit khadra ?'), 'khadra')); assert.ok(!has(M().question('hajj me doit combien ?'), 'hajj')); assert.equal(M().question('combien de khadra vendue hier ?'), 'combien de khadra vendue hier ?'); assert.equal(M().question('le client a payé ?'), 'le client a payé ?'); assert.equal(M().question('le café me coûte combien ?'), 'le café me coûte combien ?');
  /* Une tournure ne l'emporte jamais sur ce qui désigne quelqu'un ; « Cheikh » est un nom. */
  const V = () => makeMask({ clients: ['Cheikh Diop', 'Karim Cheikh', 'June Smith', 'Haj Ahmed'], team: ['Will', 'Dima', 'Lina Bennis'] }); for (const [t, n] of [['le planning de Will demain', 'will'], ['combien pour Dima ?', 'dima'], ['combien pour dima ?', 'dima'], ['heures de Lina', 'lina'], ['Cheikh me doit combien ?', 'cheikh'], ['et cheikh ?', 'cheikh'], ['will works tomorrow ?', 'will'], ['june owes me how much ?', 'june']]) assert.ok(!has(V().question(t), n), `${n} dans : ${V().question(t)}`);
  assert.ok(!has(JSON.stringify(V().facts({ a: 'Bonjour Cheikh', b: 'Karim Cheikh a payé', c: 'Bonjour Haj' })), 'cheikh')); for (const t of ['will I make it this month?', 'what will sales be in June?', 'sales in June 2026']) assert.equal(V().question(t), t);
  /* Après le six centième signe, la même règle. */
  const long = 'je raconte ma journée au comptoir et la pluie dehors, '.repeat(16); for (const [t, ...n] of [[long + 'et karim lahlou me doit combien ?', 'karim', 'lahlou'], [long + 'combien doit khadra ?', 'khadra'], [long + 'et lina travaille demain ?', 'lina']]) for (const x of n) assert.ok(!has(M().question(t).slice(-60), x), x); assert.match(M().question(long + 'Karim Lahlou'), /\[C1\]$/); assert.ok(!/Lahlou|Khadra/.test(JSON.stringify(M().facts({ note: long + 'Karim Lahlou et Bonjour Khadra' }))));
});
await test('un corps ou des réglages énormes ne gonflent pas ce qui part', async () => {
  const wide = { name: 'x'.repeat(5000), what: 'best', junk: { deep: 'y'.repeat(9000) } }, lines = Array.from({ length: 60 }, () => ({ name: 'z'.repeat(4000), quantity: 2, more: { a: ['w'.repeat(4000)] } })), size = (ai) => JSON.stringify(ai.sent[0]).length;
  const thin = fake({ text: 'Bonjour, tout va bien ici.' }), fat = fake({ text: 'Bonjour, tout va bien ici.' }); await say('atlas', thin); await say('atlas', fat, { history: Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'kiwi' : 'user', text: 'a'.repeat(9000), calls: [{ name: 'customers', args: wide }, { name: 'message', args: { kind: 'supplier_order', lines } }, { name: 'customers', args: wide }, { name: 'customers', args: wide }] })) });
  assert.ok(size(fat) - size(thin) < 12000, `${size(fat)} contre ${size(thin)}`); assert.ok(!/yyyy|wwww/.test(everything(fat)));
});
await test('un code dans les réglages d’une recherche retrouve la personne', async () => {
  const who = (await S.nour.debtors())[0].name, ai = fake({ calls: [['customers', { name: '[C1]' }]] }, { text: '[C1] est un bon client.' }), { r } = await say('nour', ai, { q: `parle moi de ${who}` }); assert.equal(r.calls[0].args.name, who); assert.ok(!r.parts[0].r.ask, JSON.stringify(r.parts[0].r.info || {}));
});
await test('un modèle qui ne s’arrête jamais de chercher : quatre tours, huit recherches, puis il écrit', async () => {
  const many = (i) => ({ calls: [['sales', { period: `last_${i + 2}_days` }], ['sales', { period: `last_${i + 12}_days` }], ['sales', { period: `last_${i + 22}_days` }], ['toString', {}], ['stock', 'pas du json {']] }), ai = fake(many(1), many(2), many(3), many(4)), { r, text } = await say('atlas', ai);
  assert.equal(ai.sent.length, 4); assert.equal(ai.sent[3].tool_choice, 'none'); assert.ok(r.parts.length <= 8); assert.ok(!r.calls.some((c) => c.name === 'toString')); assert.ok(text.length > 20, 'une réponse quand même');
});
await test('DeepSeek refuse (vingt par minute) : Gemma répond ; le budget du jour atteint, lui, arrête', async () => {
  const ai = fake({ throw: 429, why: '3040: Capacity temporarily exceeded' }, { calls: [['sales', { period: 'today' }]] }, { text: 'Bonne journée jusqu’ici.' }), { text, r } = await say('atlas', ai); assert.deepEqual(ai.models, [BRAIN, SPARE, SPARE]); assert.match(text, /Bonne journée/); assert.equal(r.model, 'spare');
  await assert.rejects(say('atlas', fake({ throw: 429, why: 'neuron quota' })), /neuron quota/); await assert.rejects(say('atlas', fake({ throw: 400, why: 'bad input' })), /bad input/);
});
await test('DeepSeek muet : l’autre part, le premier qui parle répond, une seule fois', async () => {
  const made = [], call = (ms) => async (m) => { made.push(m); return speak({ text: m === BRAIN ? 'lent' : 'vite', slow: m === BRAIN ? ms : 1 }); }; const a = await race(call(400), BRAIN, 40); assert.equal(a.model, SPARE); assert.deepEqual(made, [BRAIN, SPARE]);
  made.length = 0; const b = await race(call(5), BRAIN, 200); assert.equal(b.model, BRAIN); await new Promise((r) => setTimeout(r, 260)); assert.deepEqual(made, [BRAIN], 'rien ne part quand le premier a parlé');
  await assert.rejects(race(async (m) => { const e = new Error(m === BRAIN ? 'capacity' : 'capacity'); e.status = 429; throw e; }, BRAIN, 40), /capacity/); await assert.rejects(race(async () => { throw new Error('neuron quota'); }, BRAIN, 40), /neuron quota/);
});
await test('un gérant : ni coût, ni bénéfice, ni impôt dans ce qui part au modèle', async () => {
  const ai = fake({ calls: [['profit', { period: 'last_month' }], ['taxes', { what: 'vat' }], ['sales', { period: 'last_month' }]] }, { text: 'Seul le patron peut voir le bénéfice.' }), { r } = await say('atlas', ai, { who: MANAGER }); assert.deepEqual(r.parts.map((p) => p.r.ask || 'ok'), ['owner-only', 'owner-only', 'ok']);
  const own = (await lookup(S.atlas, 'profit', { period: 'last_month' }, 'fr', OWNER)).facts, open = JSON.stringify(r.parts[2].r.facts), left = Object.values(own).filter((v) => typeof v === 'number' && v > 5000).map((v) => String(v)).filter((v) => !open.includes(v)); assert.ok(left.length > 1, 'le chiffre des ventes, lui, est permis'); for (const v of left) assert.ok(!everything(ai).includes(v), v); assert.match(ai.sent[0].messages.at(-1).content, /MANAGER/); assert.ok(!/Tax status|Suppliers:/.test(ai.sent[0].messages.at(-1).content));
});
await test('un nom entier dans l’autre écriture : une personne, un code', () => {
  const N = makeMask({ clients: ['Zineb Idrissi', 'Zineb Amrani', 'Rachid Idrissi', 'Mehdi Berrada', 'Samira Berrada', 'Khadija Bennani', 'Ikram Tazi'], team: ['Imane Tazi', 'Salma Idrissi', 'Nadia Berrada'] });
  assert.equal(N.question('زينب الإدريسي إمتى آخر مرة جات عندنا؟'), '[C1] إمتى آخر مرة جات عندنا؟'); assert.equal(N.back('[C1]'), 'Zineb Idrissi');
  const two = N.question('سميرة برادة وخديجة بناني شكون لي كتشري بزاف'); assert.match(two, /^\[C2\] و\[C3\] /); assert.deepEqual(['[C2]', '[C3]'].map((x) => N.back(x)), ['Samira Berrada', 'Khadija Bennani']);
  assert.equal(N.back(N.question('صيفط ميساج لإكرام التازي')), 'صيفط ميساج Ikram Tazi', 'pas la cliente et la serveuse'); assert.equal(N.back(N.question('Berrada Mehdi me doit combien')), 'Mehdi Berrada me doit combien', 'le nom de famille d’abord');
  /* Les noms d'une ou deux consonnes (Alaoui, Sanae, Asmae, Ghita, Ali) partaient en clair ; les mots de tous les jours qui leur ressemblent restent. */
  const K = makeMask({ clients: ['Ghita Alaoui', 'Younes Alaoui', 'Sanae Lahlou', 'Asmae El Fassi', 'Abderrahim Bennani', 'Omar Tazi', 'Mouna Alami', 'Ali Bennis', 'Walid Tazi'], team: ['Nour Amrani'] });
  for (const [t, name] of [['واش غيثة العلوي دازت عندنا', 'Ghita Alaoui'], ['شحال شرات أسماء الفاسي', 'Asmae El Fassi'], ['عبد الرحيم بناني شحال كيسالني', 'Abderrahim Bennani'], ['عمر التازي جا اليوم؟', 'Omar Tazi'], ['منى العلمي', 'Mouna Alami'], ['علي بنيس', 'Ali Bennis'], ['واش سناء جات', 'Sanae Lahlou'], ['واش غيثة جات', 'Ghita Alaoui']]) { const q = K.question(t); assert.match(q, /\[C\d+\]/, t); assert.doesNotMatch(q, /غيثة|العلوي|أسماء|الفاسي|الرحيم|بناني|عمر|منى|العلمي|بنيس|سناء/, q); assert.ok(K.back(q).includes(name), K.back(q)); }
  assert.match(K.question('غيثة العلوي ووليد التازي'), /^\[C\d+\] و\[C\d+\]$/);
  for (const t of ['شحال علي هاد الشهر', 'هادي مني أنا', 'هنا كاين مشكل', 'العمر ديال هاد السلعة', 'عباية نور شحال باقي', 'رضا الزبناء', 'كتاب علمي']) assert.equal(makeMask({ clients: ['Ghita Alaoui', 'Omar Tazi', 'Mouna Alami', 'Ali Bennis', 'Hana Tazi', 'Reda Lahlou'], team: ['Nour Amrani'] }).question(t), t);
  /* Un prénom qui est aussi un mot, tout seul : celui de l'équipe et celui dont on parle déjà sont cachés ; un client, quand la phrase parle de quelqu'un. */
  const Z = makeMask({ clients: ['Reda Lahlou', 'Mouna Alami', 'Taha Bennis', 'Ghita Alaoui'], team: ['Omar Tazi', 'Nour Amrani', 'Amal Idrissi'] });
  for (const [t, code] of [['عمر خدام غدا؟', '[E1] خدام غدا؟'], ['شحال خلصات نور', 'شحال خلصات [E2]'], ['واش أمل خدامة غدا', 'واش [E3] خدامة غدا'], ['واش رضا خلص', 'واش [C1] خلص'], ['صيفط ميساج لمنى', 'صيفط ميساج ل[C2]'], ['شحال شرا طه', 'شحال شرا [C3]'], ['صيفط ميساج لغيثة', 'صيفط ميساج ل[C4]'], ['مبيعات رضا هاد الشهر', 'مبيعات [C1] هاد الشهر'], ['صيفط ميساج لطه', 'صيفط ميساج ل[C3]'], ['صيفط ميساج لghita', 'صيفط ميساج ل[C4]']]) assert.equal(Z.question(t), code, t);
  for (const t of ['عباية نور شحال باقي', 'عندي أمل نربح هاد الشهر', 'هادي مني أنا']) assert.equal(Z.question(t), t);
  /* Le carnet en arabe, la question en lettres latines ; une autre orthographe ; la petite lettre collée à un nom du carnet. */
  const Y = () => makeMask({ clients: ['رجاء العلوي', 'يونس التازي', 'Ghita Bennani', 'Asmae Filali', 'Wafae Tazi'], team: ['أنس برادة'] });
  for (const [t, want] of [['raja me doit combien ?', '[C1] me doit combien ?'], ['صيفط ميساج ليونس', 'صيفط ميساج ل[C1]'], ['younous a payé ?', '[C1] a payé ?'], ['rhita est venue ?', '[C1] est venue ?'], ['anas travaille demain', '[E1] travaille demain']]) assert.equal(Y().question(t), want, t);
  const X = () => makeMask({ clients: ['Lina Amrani', 'Said Alaoui', 'Asmae Filali', 'Wafae Tazi', 'Aziz Naji', 'Ali Bennis'], team: ['Mouna Alami'] });
  for (const [t, want] of [['fatoura dlina', 'fatoura d[C1]'], ['فاتورة سعيد', 'فاتورة [C1]'], ['مبيعات أسماء هاد الشهر', 'مبيعات [C1] هاد الشهر'], ['شحال شرات وفاء', 'شحال شرات [C1]'], ['آخر طلب عزيز', 'آخر طلب [C1]'], ['fatoura dali', 'fatoura d[C1]'], ['الفاتورة دعلي', 'الفاتورة د[C1]'], ['آخر طلب منى', 'آخر طلب [E1]']]) assert.equal(X().question(t), want, t);
  for (const t of ['عيد سعيد', 'أسماء الزبناء اللي كيسالو', 'نقط الوفاء', 'زبونة عزيزة علينا', 'fatoura li bqat lina']) assert.equal(X().question(t), t);
  /* Les exceptions tombent dès que quelqu'un est à côté, et ne valent que pour le mot entier (« المديني » n'est pas « المدينين »). */
  const besideSomeone = () => makeMask({ clients: ['Rokaya Naji', 'Sanae Lahlou', 'Asmae Filali', 'Wafae Tazi', 'Said Alaoui', 'Aziz Naji'], team: ['Salma Idrissi'] });
  for (const [t, want] of [['شحال كيسالني سناء ورقية', 'شحال كيسالني [C1] و[C2]'], ['سلمى ورقية', '[E1] و[C1]'], ['ورقية ؟', 'و[C1] ؟'], ['ورقية وسناء', 'و[C1] و[C2]'], ['أسماء المديني خلصات', '[C1] المديني خلصات'], ['شحال نقط وفاء', 'شحال نقط [C1]'], ['نهار سعيد جا للمحل', 'نهار [C1] جا للمحل'], ['عيد سعيد لسعيد', 'عيد سعيد ل[C1]'], ['عزيز علي شحال كيسالو', '[C1] علي شحال كيسالو'], ['شحال خلصات كسناء', 'شحال خلصات ك[C1]']]) assert.equal(besideSomeone().question(t), want, t);
  assert.equal(makeMask({ clients: ['Rokaya Naji'], team: ['Omar Tazi'] }).question('عمر ورقية'), '[E1] و[C1]'); assert.equal(makeMask({ clients: ['رقية ناجي', 'سناء لحلو'] }).question('ورقية وسناء'), 'و[C1] و[C2]');
  for (const t of ['فاتورة ورقية', 'أكياس ورقية', 'برنامج وفاء', 'أسماء المدينين']) assert.equal(besideSomeone().question(t), t);
  for (const t of ['شحال تباع كريم كراميل', 'نسخ ورقية من الفواتير', 'الربح الفعلي']) assert.equal(makeMask({ clients: ['Rim Tazi', 'Roukaya Naji', 'ريم بناني'], team: ['Ali Bennis'] }).question(t), t);
  for (const t of ['ملف اكسل بأسماء المدينين', 'شحال ديال نقط الوفاء عطينا', 'عيد سعيد', 'he said he paid']) assert.equal(Y().question(t), t);
  assert.equal(N.question('بيع عباية نور البارح'), 'بيع عباية نور البارح', 'un article n’est personne');
});
await test('le masque et les phrases, à part', async () => {
  const m = makeMask({ clients: ['Karim Lahlou', 'سلمى بناني'], team: ['Imane Tazi'] }); assert.equal(m.show(m.question('les annulations de Imane Tazi')), 'les annulations d’Imane Tazi'); assert.ok(!/بناني/.test(m.question('شحال كيسال ليا سلمى بناني'))); assert.equal(m.question('le total est 1 234 567 MAD'), 'le total est 1 234 567 MAD'); assert.equal(m.show('bonjour [C42]'), 'bonjour ');
  const k = makeKnown(); k.put({ a: 59261.9, d: '2026-12-31', p: 9.6 }); for (const t of ['59 262 MAD', 'environ 59 000 MAD', '59,262 MAD', '٥٩ ٢٦٢ درهم', '9,6 %', 'le 31 décembre', '3 raisons', '59k MAD']) assert.deepEqual(unsupported(t, k), [], t); for (const t of ['31 MAD', '12 %', '60 500 MAD', '17 tickets', '8 % de plus']) assert.equal(unsupported(t, k).length, 1, t);
  k.put({ period: 'last_30_days', rows: [{ v: 4160, q: 16 }, { v: 3420, q: 9 }, { v: 2640, q: 11 }] }); assert.deepEqual(unsupported('sur les 30 derniers jours, 10 220 MAD dorment', k), [], 'le total des lignes montrées'); assert.equal(unsupported('30 MAD', k).length, 1);
  assert.deepEqual(k.strangers('59262 + 900'), []); assert.deepEqual(k.strangers('59261.9 / 1.2'), []); assert.deepEqual(k.strangers('48317 * 3'), ['48317'], 'un nombre précis venu de nulle part'); assert.deepEqual(unsupported('avec 900 MAD de plus', k), [], 'une hypothèse posée se dit');
  assert.deepEqual(sentences('Env. 3 fois plus. Le prix est 24.50 MAD. Fin').ready.map((x) => x.trim()), ['Env. 3 fois plus.', 'Le prix est 24.50 MAD.']);
});
await test('la vraie route : qui entre, le flux, les compteurs rendus, le budget', async () => {
  const KEY = 'banc-chat-kiwi-ai-secret-0001', shop = L.shops.atlas.merchant, sess = `${SESS_COOKIE}=${await makeSession('acc-atlas', KEY, 0, 'f'.repeat(32))}`, jobs = [];
  const post = (ai, cookie, body = {}) => onRequestPost({ env: { ...L.env, AUTH_SECRET: KEY, ...(ai ? { AI: { run: (m, p) => ai.run(m, p) } } : {}) }, waitUntil: (p) => jobs.push(p), request: new Request('https://kiwi.test/api/ai/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ merchant: shop, lang: 'fr', q: 'Que faire pour vendre plus ?', ...body }) }) });
  const events = async (r) => (await r.text()).split('\n\n').filter((x) => x.startsWith('data:')).map((x) => JSON.parse(x.slice(5))), used = () => (L.db.prepare("SELECT calls FROM ai_usage_kind WHERE merchant = ? AND kind = 'neurons'").get(shop) || {}).calls || 0;
  const silent = fake({ text: 'non' }); assert.equal((await post(silent, '')).status, 403); assert.equal((await post(silent, `${TILL_COOKIE}=${await tillToken(KEY, shop)}`)).status, 403); assert.equal((await post(silent, sess, { merchant: L.shops.nour.merchant })).status, 403); assert.equal((await post(silent, sess, { q: '  ' })).status, 400); assert.equal((await post(null, sess)).status, 503); assert.equal((await post(silent, sess, { junk: 'x'.repeat(90000) })).status, 400, 'un corps énorme n’est pas lu'); assert.equal(silent.sent.length, 0, 'rien n’est parti');
  const ai = fake({ calls: [['sales', { period: 'last_30_days' }]] }, { text: 'Vos soirées portent la semaine.' }), r = await post(ai, sess), ev = await events(r); await Promise.all(jobs); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /event-stream/); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.ok(ev.some((e) => e.step === 'sales') && ev.some((e) => e.card) && ev.at(-1).done); assert.match(ev.map((e) => e.text || '').join(''), /soirées/);
  const real = 2 * spent(BRAIN, USAGE); assert.equal(used(), real, 'le compteur porte le vrai coût, pas la réserve');
  const busy = fake({ throw: 429, why: 'rate limited' }, { text: 'Bonjour, tout va bien.' }); const before = used(); await (await post(busy, sess)).text(); await Promise.all(jobs); assert.equal(used() - before, spent(SPARE, USAGE), 'un refus ne coûte rien');
  L.db.prepare("UPDATE ai_usage_kind SET calls = 4950 WHERE merchant = ? AND kind = 'neurons'").run(shop); const full = await post(ai, sess); assert.equal(full.status, 429); assert.equal((await full.json()).error, 'quota');
});
await test('un vendeur parti il y a deux ans, un nom dans la réponse d’avant, un carnet illisible : aucun nom ne part', async () => {
  const F = await localShops({ fresh: true }), KEY = 'banc-chat-kiwi-ai-secret-0002', shop = F.shops.atlas.merchant, sess = `${SESS_COOKIE}=${await makeSession('acc-atlas', KEY, 0, 'e'.repeat(32))}`, cols = F.db.prepare("SELECT name FROM pragma_table_info('sales')").all().map((c) => c.name), one = F.db.prepare('SELECT * FROM sales WHERE merchant = ? LIMIT 1').get(shop);
  const old = (id, more) => F.db.prepare(`INSERT INTO sales(${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((k) => ({ id, ts: NOW - 700 * 864e5, ...more }[k] ?? one[k]))); old('old-1', { seller_name: 'Abdelwahed Tazrouti', seller_id: 'gone-1' }); old('old-2', { void_actor: 'Ghizlane Boujmal', void_ts: NOW - 700 * 864e5 });
  const ask = async (ai, body, DB = F.env.DB) => { const jobs = [], r = await onRequestPost({ env: { ...F.env, DB, AUTH_SECRET: KEY, AI: { run: (m, p) => ai.run(m, p) } }, waitUntil: (p) => jobs.push(p), request: new Request('https://kiwi.test/api/ai/chat', { method: 'POST', headers: { 'content-type': 'application/json', cookie: sess }, body: JSON.stringify({ merchant: shop, lang: 'fr', ...body }) }) }), t = await r.text(); await Promise.all(jobs); return t.split('\n\n').filter((x) => x.startsWith('data:')).map((x) => JSON.parse(x.slice(5))); };
  const history = [{ role: 'user', text: 'les ventes de Abdelwahed Tazrouti et les annulations de Ghizlane Boujmal ?' }, { role: 'kiwi', text: '**Abdelwahed Tazrouti** a vendu 85 MAD. Ghizlane Boujmal en a annulé une.', calls: [{ name: 'sales', args: { seller: 'Abdelwahed Tazrouti', period: '2025-01' } }] }], ai = fake({ text: 'Vos soirées portent la semaine.' });
  await ask(ai, { q: 'Et pourquoi abdelwahed vendait plus que Ghizlane ?', history }); assert.ok(ai.sent.length); assert.doesNotMatch(JSON.stringify(ai.sent), /abdelwahed|tazrouti|ghizlane|boujmal/i);
  for (const lost of [/UNION SELECT void_actor/, /FROM clients/, /feature = 'verticalops'/, /SELECT b\.customer_id, b\.ticket_ref/]) { const quiet = fake({ text: 'non' }); let hit = 0; const ev = await ask(quiet, { q: 'Que faire pour vendre plus ?', read: true }, { ...F.env.DB, prepare: (sql) => { if (lost.test(sql)) { hit++; throw new Error('D1_ERROR'); } return F.env.DB.prepare(sql); } }); assert.ok(hit, String(lost)); assert.equal(quiet.sent.length, 0, 'un carnet illisible : rien ne part'); assert.equal(ev.at(-1).error, 'failed'); }
});
console.log(`cerveau : ${n} groupes, tout est juste`);
