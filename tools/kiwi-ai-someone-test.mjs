/* Kiwi AI · quelqu'un de l'équipe, un jour précis.
 * « Combien d'heures a fait Lina ? » recevait les ventes de la boutique : en darija, « lina » veut aussi dire « à nous » (Dima, Hadi : pareil).
 * « Karim travaille demain ? » recevait « a travaillé 0 h demain » ; la carte d'une seule personne affichait un total de 0 h ;
 * « qui est en congé demain ? » recevait la prévision des ventes.
 *
 *   node tools/kiwi-ai-someone-test.mjs */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { compose } from '../assets/kiwi-ai/core/brain.mjs';
import { called } from '../assets/kiwi-ai/core/read/called.mjs';
import { clock, lasted } from '../assets/kiwi-ai/core/say/hours.mjs';

const L = await localShops({ fresh: true }), m = L.shops.atlas.merchant, OWNER = { owner: true }, LANGS = ['fr', 'en', 'ar', 'dj', 'az'], ask = async (name, args) => lookup(await openShop(L.env, m, { now: NOW }), name, args, 'fr', OWNER);
const W = (team, clients = []) => ({ items: ['Tajine kefta', 'Café noir'], cats: ['Boissons'], stock: ['Lait'], suppliers: ['Volailles Atlas'], clients, team, regime: 'is', today: '2026-12-24' }), TEAM = W(['Lina Saidi', 'Dima Alaoui', 'Karim Berrada', 'Hamid Jelloul']), read = (q, w = TEAM) => { const u = understand(q, w, null), c = u.calls[0] || {}; return { ...u, name: c.name, args: c.args || {} }; };
const some = (o) => ({ what: 'on_shift', ...o }); let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

await test('Lina et Dima sont des personnes quand elles sont de l’équipe, nom de famille ou pas', () => {
  for (const w of [TEAM, W(['Lina', 'Dima', 'Karim'])]) for (const [q, tool, key, who] of [
    ['combien d’heures a fait Lina cette semaine ?', 'team', 'person', 'Lina'], ['combien d’heures a fait lina cette semaine ?', 'team', 'person', 'Lina'], ['how many hours did Dima work this week?', 'team', 'person', 'Dima'], ['combien a vendu Lina ce mois-ci ?', 'sales', 'seller', 'Lina'],
    ['quel est le salaire de Lina ?', 'salary', 'person', 'Lina'], ['ch7al khdmat Lina had simana ?', 'team', 'person', 'Lina'], ['شحال خدمات لينا هاد السيمانة؟', 'team', 'person', 'Lina'], ['شحال باعت لينا هاد الشهر؟', 'sales', 'seller', 'Lina']]) { const r = read(q, w); assert.equal(r.name, tool, q); assert.ok(String(r.args[key]).startsWith(who) && r.sure, `${q} ${JSON.stringify(r.args)}`); }
});
await test('« apporte-nous les ventes » reste « nous », et sans Lina dans l’équipe rien ne change', () => {
  for (const q of ['جيب لينا المبيعات ديال اليوم', 'wrini lina lmbi3at']) { const r = read(q); assert.equal(r.name, 'sales', q); assert.ok(!r.args.seller && !r.args.person, q); }
  const none = W(['Karim Berrada']); assert.equal(called('combien a fait Lina ?', [none.team, none.clients], 'fr').size, 0); assert.ok(called('combien me doit Lina ?', [[], ['Lina Fassi']], 'fr').has('lina')); assert.equal(called('dima kanbi3 atay', [['Dima Alaoui']], 'az').size, 0);
});
await test('une personne et un jour : son planning ou son arrivée', async () => {
  for (const [q, day] of [['Karim travaille demain ?', 'tomorrow'], ['is Karim working tomorrow?', 'tomorrow'], ['واش كريم خدام غدا؟', 'tomorrow'], ['wach Lina khddama ghda ?', 'tomorrow'], ['est-ce que Karim vient dimanche ?', '2026-12-27'], ['à quelle heure Karim a pointé hier ?', 'yesterday'], ['à quelle heure est arrivée Lina ?', undefined], ['Karim est là ?', undefined], ['what time did Karim arrive?', undefined], ['الساعة شحال جا كريم؟', undefined]]) { const r = read(q); assert.equal(r.name, 'shop_info', q); assert.equal(r.args.what, 'on_shift', q); assert.match(r.args.person, /Karim|Lina/, q); assert.equal(r.args.day, day, q); assert.ok(r.sure, q); }
  for (const [q, tool] of [['combien d’heures a travaillé Karim cette semaine ?', 'team'], ['combien a vendu Karim hier ?', 'sales'], ['combien me coûte Karim ?', 'salary'], ['Karim travaille cette semaine ?', 'team']]) assert.equal(read(q).name, tool, q);
  /* une cliente qui porte un prénom de l'équipe reste une cliente */
  const both = W(['Salma Idrissi', 'Karim Berrada'], ['Salma Bennani']); for (const q of ['فاش جات سلمى بناني آخر مرة؟', 'quand est venue Salma Bennani ?']) assert.deepEqual([read(q, both).name, read(q, both).args.name], ['customers', 'Salma Bennani'], q); assert.equal(read('Salma travaille demain ?', both).args.person, 'Salma Idrissi');
  for (const l of LANGS) for (const a of [{ person: 'Imane', day: 'tomorrow' }, { person: 'Youssef' }]) { const t = compose('shop_info', await ask('shop_info', some(a)), l); assert.ok(t.length > 15 && !/undefined|NaN|\b0 h\b/.test(t), t); }
});
await test('la carte d’une seule personne porte ses heures, pas zéro', async () => { const r = await ask('team', { period: 'this_week', person: 'Salma' }); assert.ok(r.card.total > 0); assert.equal(r.card.total, r.card.rows[0].hours); const all = await ask('team', { period: 'this_week' }); assert.equal(all.card.total, all.facts.total_hours); });
await test('« qui est en congé demain ? » : ceux que le planning du jour ne porte pas', async () => {
  for (const [q, day] of [['qui est en congé demain ?', 'tomorrow'], ['qui est en repos dimanche ?', '2026-12-27'], ['who is off tomorrow?', 'tomorrow'], ['qui ne travaille pas demain ?', 'tomorrow'], ['شكون ما خدامش غدا؟', 'tomorrow'], ['chkoun makhdamch ghda ?', 'tomorrow'], ['qui est en congé ?', undefined]]) { const r = read(q); assert.deepEqual([r.name, r.args.what, r.args.day, r.focus, r.sure], ['shop_info', 'on_shift', day, 'off', true], q); }
  assert.notEqual(read('qui travaille demain ?').focus, 'off'); assert.notEqual(read('combien de jours de congé par an ?').focus, 'off');
  const now = await ask('shop_info', some({})), staff = (await ask('shop_info', { what: 'staff' })).facts.team.map((x) => x.name), there = new Set([...now.facts.on_shift, ...now.facts.planned_today].map((x) => x.name)); assert.deepEqual(now.facts.not_planned, staff.filter((x) => !there.has(x))); assert.ok(now.facts.not_planned.length > 0);
  for (const l of LANGS) assert.ok(now.facts.not_planned.every((x) => compose('shop_info', now, l, 'off').includes(x)), l);
  /* demain, le planning n'est pas rempli : on ne dit de personne qu'il est en repos */
  const blank = await ask('shop_info', some({ day: 'tomorrow' })); assert.equal(blank.facts.not_planned, undefined); assert.match(compose('shop_info', blank, 'fr', 'off'), /pas encore rempli/);
});
await test('une durée se dit « 25 h 30 », jamais « 25,50 h »', async () => {
  const flat = (t) => t.replace(/[\u00a0\u2066\u2069]/g, (x) => (x === '\u00a0' ? ' ' : ''));
  assert.deepEqual(['a travaillé 25,50 h', '**1 000,25 h**', '7.999 h', '9,99 h', '25,50 ساعة', '12,5 % et 7,20 MAD', 'à 15 h 30'].map((t) => flat(clock(t))), ['a travaillé 25 h 30', '**1 000 h 15**', '7.999 h', '9 h 59', '25 ساعة و30 دقيقة', '12,5 % et 7,20 MAD', 'à 15 h 30']);
  assert.deepEqual([25.5, 25, 7.999, 0.75].map((v) => flat(lasted(v))), ['25 h 30', '25 h', '8 h', '0 h 45']);
  const r = await ask('team', { period: 'this_week' }), f = structuredClone(r.facts); f.total_hours = 103.25; f.people.forEach((x) => { x.hours += 0.5; }); for (const l of LANGS) assert.doesNotMatch(compose('team', { ...r, facts: f }, l), /\d[.,]\d+\**\s?(?:h|ساعة|sa3a)/, l);
});
console.log(`quelqu’un de l’équipe : ${n} groupes, tout est juste.`); process.exit(0);
