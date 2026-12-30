/* Kiwi AI · la relecture d'une phrase par l'IA, avec un faux modèle : aucun neurone dépensé.
 *
 *   node tools/kiwi-ai-reader-test.mjs
 *
 * L'IA dit quoi chercher, jamais le résultat (functions/api/agent/_reader.js). On vérifie ce qu'elle a le droit de dire, ce qu'on en
 * garde face aux règles (core/read/both.mjs), ce qui part au modèle (jamais un nom ni un téléphone), et ce que coûte et répond la vraie
 * route quand le modèle se tait, refuse, ou demande à réfléchir. */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { USAGE, fake } from './kiwi-ai/fake-ai.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { BRAIN, spent } from '../functions/api/agent/_brain.js';
import { READ, reading, tidy } from '../functions/api/agent/_reader.js';
import { onRequestPost } from '../functions/api/ai/chat.js';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { settle } from '../assets/kiwi-ai/core/read/both.mjs';

const L = await localShops(), S = {}, W = {}, P = {}; for (const k of ['atlas', 'nour']) { S[k] = await openShop(L.env, L.shops[k].merchant, { now: NOW }); W[k] = (await words(S[k])).card; P[k] = { clients: [...await S[k].clients(), ...await S[k].debtors()].map((c) => c.name), team: (await S[k].team()).members.map((m) => m.name) }; }
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const says = (o) => JSON.stringify(o), call = (tool, args = {}, more = {}) => says({ tool, args, ...more });
/* Une phrase, ce que l'IA en a dit, et ce qui part vraiment : [recherche, réglages, angle, qui a décidé]. */
const both = (q, raw, { shop = 'atlas', prev = null } = {}) => { const U = understand(q, W[shop], prev), V = settle(U, raw == null ? null : tidy(raw), W[shop], prev), c = (V.calls || [])[0] || {}; return { name: c.name, args: c.args, focus: V.focus || null, by: V.by, sure: V.sure, deep: !!V.deep, reply: V.reply, U, V }; };

await test('ce que le modèle écrit est remis en forme : rien d’inventé ne passe', () => {
  assert.deepEqual(tidy('```json\n' + call('sales', { period: 'yesterday', by: 'item', order: 'best', magie: 3 }) + '\n```'), { calls: [{ name: 'sales', args: { period: 'yesterday', by: 'item', order: 'best' } }], focus: null });
  assert.equal(tidy('je ne sais pas'), null); assert.equal(tidy(call('delete_everything')), null); assert.equal(tidy(call('toString')), null); assert.equal(tidy(''), null); assert.equal(tidy('{"tool":'), null);
  assert.deepEqual(tidy(says({ tool: 'think' })), { think: true }); assert.deepEqual(tidy(says({ tool: 'other' })), { other: true }); assert.equal(tidy(call('sales', {}, { ask: 'n’importe quoi' })).focus, null); assert.equal(tidy(call('sales', {}, { ask: 'tickets' })).focus, 'tickets');
  assert.deepEqual(tidy(call('tax_rule', { topics: ['wages_paid_in_cash'] })).calls[0].args.topics, ['cash_salary']); assert.equal(tidy(call('profit', { amount: 15000 }, { ask: 'target' })).about, 15000); assert.deepEqual(tidy(call('sales', { days: ['Friday', 'saturday', 'lundi'] })).days, ['friday', 'saturday']);
});
await test('une tournure que les règles lisent mal : la lecture de l’IA est retenue', () => {
  const a = both('les petits déj avant midi hier, ça a donné quoi ?', call('sales', { period: 'yesterday', hours: '-12' })); assert.equal(a.name, 'sales'); assert.equal(a.args.period, 'yesterday'); assert.equal(a.args.hours, '-12'); assert.equal(a.sure, true); assert.equal(a.by, 'ai');
  const b = both('je dois sortir combien d’argent pour finir décembre tranquille', call('cash_ahead', { until: 'this_month' }, { ask: 'bills' })); assert.equal(b.name, 'cash_ahead'); assert.equal(b.focus, 'bills'); assert.equal(b.sure, true);
});
await test('les deux disent pareil : une seule réponse, celle des règles', () => {
  const a = both('combien j’ai vendu hier ?', call('sales', { period: 'yesterday' })); assert.equal(a.by, 'both'); assert.deepEqual(a.args, a.U.calls[0].args);
});
await test('ce que l’IA ajoute sans que la phrase le dise s’en va', () => {
  assert.equal(both('quels clients viennent le plus souvent ?', call('customers', { what: 'best', period: 'today' })).args.period, undefined, '« aujourd’hui » n’a pas été dit'); assert.equal(both('mes ventes comparées à avant', call('sales', { period: 'this_month', compare: 'last_year' })).args.compare, 'previous');
  assert.equal(both('mes fournisseurs les plus chers', call('expenses', { supplier: 'fournisseurs' })).args.supplier, undefined, '« fournisseurs » n’est le nom de personne');
});
await test('« réfléchir » n’efface pas une lecture solide, et une lecture fragile part au modèle entier', () => {
  const a = both('combien j’ai vendu hier ?', says({ tool: 'think' })); assert.equal(a.by, 'rules'); assert.equal(a.sure, true); const b = both('tu ferais quoi à ma place avec cette boutique vide le mardi', says({ tool: 'think' })); assert.equal(b.sure, false); assert.equal(b.deep, true);
  const c = both('bonjour', call('sales', { period: 'today' })); assert.ok(c.reply, 'un bonjour reste un bonjour'); const d = both('combien j’ai vendu hier ?', null); assert.equal(d.by, 'rules'); assert.equal(d.args.period, 'yesterday');
});
await test('un ordre garde son article et son montant ; un message pour quelqu’un n’est pas un pense-bête', () => {
  const a = both('mets le café à 14 et le thé à 12', call('change', { kind: 'price', items: ['café'], new_price: 14 })); assert.ok(a.sure); assert.equal(a.name, 'change');
  const to = P.nour.clients.find((x) => x.includes(' ')), b = both(`envoie un rappel à ${to}`, call('change', { kind: 'reminder', text: 'rappel' }), { shop: 'nour' }); if (b.U.sure && b.U.calls[0].name === 'message') assert.equal(b.name, 'message');
});
await test('la phrase part sans un nom, et les noms reviennent dans la recherche', async () => {
  const ai = (raw) => { const f = fake({ text: raw }); return { f, run: (p) => f.run(BRAIN, p).then((stream) => stream) }; };
  const who = (await S.nour.debtors())[0].name, a = ai(call('customers', { what: 'debts', name: '[C1]' })), R = await reading({ shop: S.nour, W: W.nour, people: P.nour, q: `${who} me doit combien ? son numéro c’est 0661 23 45 67`, run: a.run }), out = a.f.sent[0].messages[1].content;
  assert.equal(R.calls[0].args.name, who); assert.ok(!out.includes(who)); for (const x of who.split(' ').filter((y) => y.length > 3)) assert.ok(!out.includes(x), x); assert.ok(!/0661|23 45 67/.test(out)); assert.match(out, /\[C1\]/); assert.equal(a.f.sent.length, 1); assert.equal(a.f.sent[0].messages[0].content, READ, 'la consigne est la même pour toutes les boutiques');
  const mate = P.atlas.team[1], b = ai(call('team', { person: '[E1]', period: 'last_week' })), T = await reading({ shop: S.atlas, W: W.atlas, people: P.atlas, q: 'et la semaine dernière ?', prev: { name: 'team', args: { person: mate, period: 'this_week' } }, run: b.run }), sent = b.f.sent[0].messages[1].content; assert.ok(!sent.includes(mate) && !sent.includes(mate.split(' ')[0])); assert.match(sent, /PREVIOUS/); assert.equal(T.calls[0].args.person, mate);
  /* Le vrai modèle rend souvent le code sans ses crochets (28 déc. 2026 : « Je ne trouve pas « E1 » dans votre équipe »). Un code jamais donné reste ce qu'il est : une taille, une table. */
  const c = ai(call('team', { person: 'E1', period: 'this_month' })), V = await reading({ shop: S.atlas, W: W.atlas, people: P.atlas, q: `${mate} a fait combien d’heures ce mois`, run: c.run }); assert.equal(V.calls[0].args.person, mate); const e = ai(call('sales', { item: 'E2 T1 XE1' })), X = await reading({ shop: S.atlas, W: W.atlas, people: P.atlas, q: `${mate} a vendu combien`, run: e.run }); assert.equal(X.calls[0].args.item, 'E2 T1 XE1');
});
await test('la vraie route : une lecture, son coût, le silence, le refus, le budget', async () => {
  const KEY = 'banc-lecture-kiwi-ai-secret-01', shop = L.shops.atlas.merchant, cookie = `${SESS_COOKIE}=${await makeSession('acc-atlas', KEY, 0, 'f'.repeat(32))}`, jobs = [];
  const post = async (ai, body = {}) => { const r = await onRequestPost({ env: { ...L.env, AUTH_SECRET: KEY, AI: { run: (m, p) => ai.run(m, p) } }, waitUntil: (p) => jobs.push(p), request: new Request('https://kiwi.test/api/ai/chat', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: says({ merchant: shop, lang: 'fr', q: 'combien de cafés hier matin ?', read: true, ...body }) }) }); const t = await r.text(); await Promise.all(jobs); return { status: r.status, ev: r.status === 200 ? t.split('\n\n').filter((x) => x.startsWith('data:')).map((x) => JSON.parse(x.slice(5))) : t }; };
  const used = () => (L.db.prepare("SELECT calls FROM ai_usage_kind WHERE merchant = ? AND kind = 'neurons'").get(shop) || {}).calls || 0;
  const ai = fake({ text: call('sales', { period: 'yesterday', item: 'café', hours: '-12' }) }), a = await post(ai, { keep: false }); assert.deepEqual(a.ev[0], { read: { calls: [{ name: 'sales', args: { period: 'yesterday', item: 'café', hours: '-12' } }], focus: null } }); assert.ok(a.ev[1].done); assert.equal(a.ev.length, 2); assert.equal(ai.sent.length, 1, 'le modèle entier ne part pas'); assert.equal(ai.sent[0].max_tokens, 340); assert.equal(used(), spent(BRAIN, USAGE), 'le compteur porte le vrai coût');
  const hold = fake({ text: says({ tool: 'think' }) }), b = await post(hold, { keep: true }); assert.deepEqual(b.ev[0], { read: { think: true } }); assert.ok(b.ev[1].done); assert.equal(hold.sent.length, 1, 'les règles tiennent : rien d’autre ne part');
  const deep = fake({ text: says({ tool: 'think' }) }, { calls: [['sales', { period: 'last_30_days' }]] }, { text: 'Vos soirées portent la semaine.' }), c = await post(deep, { keep: false, q: 'tu ferais quoi à ma place ?' }); assert.deepEqual(c.ev[0], { read: { think: true } }); assert.match(c.ev.map((e) => e.text || '').join(''), /soirées/); assert.ok(c.ev.at(-1).done); assert.equal(deep.sent.length, 3);
  const was = used(), busy = fake({ throw: 429, why: 'rate limited' }), d = await post(busy, { keep: true }); assert.deepEqual(d.ev[0], { read: null }); assert.ok(d.ev[1].done); assert.equal(used(), was, 'un refus ne coûte rien');
  const odd = await post(fake({ text: 'Bonjour ! Comment puis-je vous aider ?' }), { keep: true }); assert.deepEqual(odd.ev[0], { read: null });
  /* Quelqu'un que seules les ventes connaissent, et quelqu'un qui est parti : ni la question, ni les faits, ni la réponse d'avant ne portent leur nom. */
  L.db.prepare("UPDATE sales SET seller_name = 'Rachid Bennani' WHERE merchant = ? AND seller_id = 'w_youssef'").run(shop); const doc = JSON.parse(L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").get(shop).data), gone = doc.members.find((m) => m.firstName === 'Hicham'); gone.lastDay = '2026-12-20'; L.db.prepare("UPDATE store_docs SET data = ? WHERE merchant = ? AND feature = 'team'").run(JSON.stringify(doc), shop);
  const who = fake({ text: says({ tool: 'think' }) }, { calls: [['sales', { period: 'last_month', by: 'seller' }], ['cancellations', { period: 'last_month' }]] }, { text: 'Tout va bien.' }), e = await post(who, { keep: false, q: 'rachid et hicham, tu en penses quoi ?', history: [{ role: 'user', text: 'et rachid ?' }, { role: 'kiwi', text: 'Rachid Bennani a vendu pour 56 297 MAD, Hicham Ouazzani cuisine.', calls: [{ name: 'sales', args: { by: 'seller', seller: 'Rachid Bennani' } }] }] }); assert.ok(e.ev.at(-1).done); assert.equal(who.sent.length, 3);
  const out = says(who.sent.flatMap((p) => p.messages.filter((m) => m.role !== 'system'))); assert.ok(!/rachid|bennani|hicham|ouazzani/i.test(out), out.match(/.{60}(?:rachid|bennani|hicham|ouazzani).{20}/i)); assert.match(out, /by_person/); assert.match(out, /\[E\d\]/);
  L.db.prepare("UPDATE ai_usage_kind SET calls = 4990 WHERE merchant = ? AND kind = 'neurons'").run(shop); const full = await post(ai, { keep: true }); assert.equal(full.status, 429); assert.match(full.ev, /quota/); assert.equal(ai.sent.length, 1, 'au bout du budget, rien ne part');
});
console.log(`la relecture : ${n} groupes, tout est juste.`);
