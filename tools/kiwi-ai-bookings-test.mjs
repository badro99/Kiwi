/* Kiwi AI · les réservations : le même compte que l'accueil et la page Réservations, dans les cinq écritures.
 * « combien de réservations ce soir ? » recevait « ce moment de la journée n'a pas encore commencé », et « demain ? » la prévision des ventes.
 *
 *   node tools/kiwi-ai-bookings-test.mjs */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW, at } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { say } from '../assets/kiwi-ai/core/say.mjs';

const L = await localShops({ fresh: true }), m = L.shops.atlas.merchant, OWNER = { owner: true }, LANGS = ['fr', 'en', 'ar', 'dj', 'az'], N = (t) => t.replace(/[\u202f\u00a0\u2066-\u2069]/g, ' ').replace(/\*\*/g, '');
const B = (id, day, h, n, status = 'confirmed') => ({ id, status, startAt: at(day, h), endAt: at(day, h + 1.5), partySize: n, customer: { name: 'Prénom ' + id }, resourceId: 't' + n });
const put = (bookings) => L.db.prepare("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'reservations', ?, 1, ?)").run(m, JSON.stringify({ resources: [2, 4, 5, 6].map((n) => ({ id: 't' + n, name: 'Table ' + n })), bookings }), NOW);
const DAY = [B('a', '2026-12-24', 19.5, 2), B('b', '2026-12-24', 20, 5, 'requested'), B('c', '2026-12-24', 25, 4), B('d', '2026-12-24', 13, 4), B('e', '2026-12-24', 8, 2, 'completed'), B('f', '2026-12-24', 20, 6, 'cancelled'), B('g', '2026-12-25', 13, 5), B('h', '2026-12-26', 20.5, 6), B('i', '2026-12-23', 20, 4, 'completed'), B('j', '2026-12-23', 21, 2, 'no_show'), B('k', '2027-01-02', 20, 2)];
put(DAY); const shop = (now = NOW) => openShop(L.env, m, { now }), W = (await words(await shop())).card, read = (q, prev) => understand(q, W, prev || null);
const ask = async (args, who = OWNER, now, lang = 'fr') => lookup(await shop(now), 'shop_info', { what: 'bookings', ...args }, lang, who), F = async (args, now) => { const f = (await ask(args, OWNER, now)).facts; return [f.when, f.bookings, f.guests]; };
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

await test('ce soir, aujourd’hui, demain, un jour, une semaine, et tout ce qui vient', async () => {
  assert.deepEqual(await F({ day: 'today', part: 'evening' }), ['tonight', 3, 11], 'une table à 1 h du matin est de ce soir ; une annulée n’en est pas');
  assert.deepEqual(await F({ day: 'today' }), ['today', 4, 15]); assert.deepEqual(await F({ day: 'today', part: 'midday' }), ['today', 1, 4]); assert.deepEqual(await F({ day: 'tomorrow' }), ['tomorrow', 1, 5]); assert.deepEqual(await F({ day: 'tomorrow', part: 'evening' }), ['tomorrow', 0, 0]);
  assert.deepEqual(await F({ day: '2026-12-24..2026-12-27' }), ['ahead', 6, 26]); assert.deepEqual(await F({ day: 'yesterday' }), ['past', 1, 4]); assert.deepEqual(await F({}), ['coming', 7, 28]);
  const t = (await ask({ day: 'today' })).facts; assert.deepEqual([t.to_confirm, t.done, t.cancelled], [1, 1, 1]); assert.equal((await ask({ day: 'yesterday' })).facts.did_not_come, 1);
  /* à 22 h, celle de 19 h 30 est finie : l'accueil ne l'attend plus, la réponse non plus */
  assert.deepEqual(await F({ day: 'today', part: 'evening' }, at('2026-12-24', 22)), ['tonight', 1, 4]);
});
await test('la question est lue du premier coup, dans les cinq écritures, et « et demain ? » reste sur les réservations', () => {
  const R = [['combien de réservations ce soir ?', 'today', 'evening'], ['combien de couverts ce soir ?', 'today', 'evening'], ['qui a réservé ce soir ?', 'today', 'evening'], ['combien de tables réservées ce soir ?', 'today', 'evening'], ['how many bookings tonight?', 'today', 'evening'], ['how many tables are booked tonight?', 'today', 'evening'], ['كم حجز هذا المساء؟', 'today', 'evening'], ['شحال من حجز عندي الليلة؟', 'today', 'evening'], ['chhal mn reservation had lila ?', 'today', 'evening'],
    ['réservations demain ?', 'tomorrow'], ['réservations samedi ?', '2026-12-26'], ['réservations cette semaine', '2026-12-24..2026-12-27'], ['réservations ce week-end', '2026-12-26..2026-12-27'], ['réservations le 31 ?', '2026-12-31'], ['réservations hier ?', 'yesterday'], ['mes réservations'], ['réservations à midi ?', undefined, 'midday']];
  for (const [q, day, part] of R) { const U = read(q), c = U.calls[0]; assert.deepEqual([c && c.name, c && c.args.what, c && c.args.day, c && c.args.part, U.sure], ['shop_info', 'bookings', day, part, true], q); }
  const prev = { calls: [{ name: 'shop_info', args: { what: 'bookings', day: 'today', part: 'evening' } }], text: 'combien de réservations ce soir ?', lang: 'fr' }; for (const q of ['et demain ?', 'and tomorrow?']) assert.deepEqual(read(q, prev).calls[0].args, { what: 'bookings', day: 'tomorrow' }, q);
  assert.equal(read('réservations annulées ce soir ?').calls[0].args.state, 'cancelled'); assert.deepEqual(read('comment prendre une réservation ?').calls[0], { name: 'how_to', args: { topic: 'bookings' } });
});
await test('ce qui n’en est pas une question reste où il était', () => {
  for (const q of ['il me reste du sucre en réserve ?', 'qui travaille ce soir ?', 'et demain ?', 'combien de couverts avons-nous vendus hier ?', 'combien j’ai vendu ce soir ?', 'rappelle-moi la réservation de demain']) assert.notEqual(((read(q).calls[0] || {}).args || {}).what, 'bookings', q);
  const someone = (W.team || [])[0]; assert.notEqual(read(`réservations de ${someone}`).sure, true, 'une personne nommée : pas sûr, plutôt que le compte de tout le monde');
});
await test('la phrase dit le compte, les personnes et la première heure, sans un trou', async () => {
  for (const l of LANGS) for (const a of [{ day: 'today', part: 'evening' }, { day: 'today' }, { day: 'today', part: 'midday' }, { day: 'tomorrow' }, { day: 'tomorrow', part: 'evening' }, { day: '2026-12-26' }, { day: '2026-12-26..2026-12-27' }, { day: '2027-01' }, { day: '2026-12-31' }, { day: 'yesterday' }, {}, { day: 'today', state: 'cancelled' }, { day: 'yesterday', state: 'cancelled' }]) { const t = say('shop_info', await ask(a, OWNER, NOW, l), l); assert.ok(t.length > 12 && !/undefined|NaN|\[object|null| {2}|—/.test(t), `${l} ${JSON.stringify(a)} : ${t}`); }
  const fr = async (a) => N(say('shop_info', await ask(a), 'fr')); assert.match(await fr({ day: 'today', part: 'evening' }), /^Ce soir, 3 réservations pour 11 personnes\. La première est à 19 h 30, pour 2 personnes\. Une attend votre confirmation\./);
  assert.equal(await fr({ day: 'tomorrow' }), 'Demain, une réservation pour 5 personnes, à 13 h.'); assert.equal(await fr({ day: '2026-12-26..2026-12-27' }), 'Du 26 au 27 décembre, une réservation pour 6 personnes, samedi 26 décembre à 20 h 30.'); assert.equal(await fr({ day: 'yesterday', state: 'cancelled' }), 'Mercredi 23 décembre, aucune réservation annulée.');
});
await test('le nom d’un client ne va jamais dans les faits, et sur la fiche seulement pour le patron', async () => {
  const own = await ask({ day: 'today' }), man = await ask({ day: 'today' }, { owner: false, may: async () => false }); assert.ok(!/Prénom/.test(JSON.stringify(own.facts))); assert.ok(/Prénom/.test(JSON.stringify(own.card)));
  assert.ok(!/Prénom/.test(JSON.stringify(man))); assert.equal(man.facts.bookings, 4); assert.equal(man.card.booked.length, 4); assert.ok(N(say('shop_info', man, 'fr')).startsWith('Aujourd’hui, 4 réservations pour 15 personnes.'));
});
await test('rien de noté se dit, et un hôtel renvoie à sa page', async () => {
  put([]); const none = await ask({ day: 'today' }); assert.equal(none.ask, 'no-bookings-yet'); for (const l of LANGS) assert.ok(say('shop_info', none, l).length > 20, l); assert.match(say('shop_info', none, 'fr'), /page Réservations/);
  /* la page n'est pas activée chez ce commerce : ni « allez sur la page », ni bouton qui ne ferait rien */
  const off = Object.assign(Object.create(await shop()), { flags: { reservations: false } }), q = await lookup(off, 'shop_info', { what: 'bookings' }, 'fr', OWNER); assert.equal(q.ask, 'bookings-not-on'); for (const l of LANGS) assert.ok(say('shop_info', q, l).length > 20, l);
  const how = async (s, l) => lookup(s, 'how_to', { topic: 'bookings' }, l, OWNER); for (const l of LANGS) { const a = await how(await shop(), l), b = await how(off, l); assert.equal(a.card.page, 'nav-reservations'); assert.equal(b.card, null); assert.ok(b.facts.steps.length > 20 && b.facts.steps !== a.facts.steps, l); }
  const inn = await lookup(Object.assign(Object.create(await shop()), { type: 'hotel' }), 'shop_info', { what: 'bookings' }, 'fr', OWNER); assert.equal(inn.ask, 'stays-on-their-page'); assert.match(say('shop_info', inn, 'fr'), /page Réservations/);
});
console.log(`réservations : ${n} groupes, tout est juste.`); process.exit(0);
