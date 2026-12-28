/* Kiwi AI · la réponse que l'IA seule a choisie repasse devant elle avant de s'afficher (_reader.js › checking, both.mjs › recheck).
 *
 *   node tools/kiwi-ai-check-test.mjs
 *
 * Le modèle est faux ici : ce qu'on vérifie, c'est ce que Kiwi fait de son avis. Une réponse à côté ne se voit jamais, même une seconde ;
 * une panne ou une lenteur de la relecture ne retire pas une réponse ; et rien n'est relu quand les règles disaient pareil. */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { fake } from './kiwi-ai/fake-ai.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openPreview } from './kiwi-ai/preview.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { checking } from '../functions/api/agent/_reader.js';
import { BRAIN } from '../functions/api/agent/_brain.js';
import { onRequestPost } from '../functions/api/ai/chat.js';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { doubtful, recheck, settle } from '../assets/kiwi-ai/core/read/both.mjs';

let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); }, says = JSON.stringify;
const L = await localShops({ fresh: true }), shop = await openShop(L.env, L.shops.nour.merchant, { now: NOW }), W = (await words(shop)).card, people = { clients: (await shop.clients()).map((c) => c.name), team: [] }, mehdi = people.clients.find((x) => x.startsWith('Mehdi'));
const see = async (text, o) => { const f = fake({ text }); const C = await checking({ shop, W, people, q: 'Mehdi il doit payer quand', call: { name: 'owed', args: {} }, said: `Kiwi ne voit rien pour **${mehdi}**.`, run: (p) => f.run(BRAIN, p), ...o }); return { C, sent: f.sent }; };

await test('ce qui part : la question, la recherche et la phrase, sans un nom ; ce qui revient : oui, une autre recherche, ou réfléchir', async () => {
  const a = await see('{"ok":true}'); assert.deepEqual(a.C, { ok: true }); const out = says(a.sent[0].messages.slice(1)); for (const w of mehdi.split(' ').filter((x) => x.length > 3)) assert.ok(!out.includes(w), w); assert.match(out, /Is that what the owner asked for/); assert.equal(a.sent[0].messages.length, 4);
  const b = await see(says({ tool: 'customers', args: { what: 'debts', name: 'C1' } })); assert.equal(b.C.calls[0].name, 'customers'); assert.ok(String(b.C.calls[0].args.name).startsWith('Mehdi'), 'le nom revient'); assert.deepEqual((await see('{"tool":"think"}')).C, { think: true });
  for (const junk of ['Oui, tout à fait.', '', '{"tool":"inconnu"}']) assert.deepEqual((await see(junk)).C, { ok: true }, 'illisible : la réponse reste'); const none = await see('{"ok":true}', { said: '' }); assert.equal(none.sent.length, 0, 'rien à relire, rien ne part');
});
await test('l’avis : garder, remplacer, ou réfléchir ; et jamais de relecture quand les règles parlaient du même sujet', () => {
  const read = (q, R) => { const U = understand(q, W, null, { screen: 'fr' }); return { U, V: settle(U, R, W, null) }; }, sale = (args, focus = null) => ({ calls: [{ name: 'sales', args }], focus });
  const a = read('ma vente la plus chère ce mois', sale({ period: 'this_month', by: 'item', order: 'best' })); assert.equal(doubtful(a.U, a.V), true); assert.equal(recheck(a.U, a.V, { ok: true }, W), a.V); assert.equal(recheck(a.U, a.V, null, W), a.V, 'une panne ne change rien');
  assert.equal(recheck(a.U, a.V, sale({ period: 'this_month', by: 'ticket' }), W).calls[0].args.by, 'ticket'); for (const C of [{ think: true }, { other: true }, sale({ period: 'this_month', by: 'item', order: 'best' })]) { const D = recheck(a.U, a.V, C, W); assert.equal(D.sure, false); assert.equal(D.deep, true); }
  const b = read('combien j’ai vendu hier ?', sale({ period: 'yesterday' })); assert.equal(doubtful(b.U, b.V), false, 'd’accord avec les règles'); const c = read('mets le blazer ivoire à 299 stp chef', { calls: [{ name: 'change', args: { kind: 'price', items: ['blazer ivoire'], new_price: 299 } }], focus: null }); assert.equal(doubtful(c.U, c.V), false, 'le patron valide lui-même');
});
await test('la vraie route : l’avis, son coût, et une panne qui laisse la réponse', async () => {
  const KEY = 'banc-relecture-kiwi-ai-secret-1', m = L.shops.atlas.merchant, cookie = `${SESS_COOKIE}=${await makeSession('acc-atlas', KEY, 0, 'f'.repeat(32))}`, jobs = [], used = () => (L.db.prepare("SELECT calls FROM ai_usage_kind WHERE merchant = ? AND kind = 'neurons'").get(m) || {}).calls || 0;
  const post = async (ai, body) => { const r = await onRequestPost({ env: { ...L.env, AUTH_SECRET: KEY, AI: { run: (x, p) => ai.run(x, p) } }, waitUntil: (p) => jobs.push(p), request: new Request('https://kiwi.test/api/ai/chat', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: says({ merchant: m, lang: 'fr', q: 'mercredi c’était calme non ?', read: true, ...body }) }) }); const t = await r.text(); await Promise.all(jobs); return t.split('\n\n').filter((x) => x.startsWith('data:')).map((x) => JSON.parse(x.slice(5))); };
  const check = { call: { name: 'sales', args: { period: 'last_wednesday' } }, focus: 'calm', said: 'Hier, vos heures les plus calmes sont 9 h et 17 h.' }, ai = fake({ text: '{"tool":"think"}' }), a = await post(ai, { check }); assert.deepEqual(a[0], { check: { think: true } }); assert.ok(a[1].done); assert.equal(ai.sent.length, 1, 'une seule lecture, le grand modèle attend qu’on l’appelle'); assert.ok(used() > 0);
  const was = used(), b = await post(fake({ throw: 429, why: 'rate limited' }), { check }); assert.deepEqual(b[0], { check: { ok: true } }); assert.equal(used(), was, 'un refus ne coûte rien'); const odd = await post(fake({ text: says({ tool: 'sales', args: { period: 'yesterday' } }) }), { check: { call: 'sales' } }); assert.ok(odd[0].read, 'une demande mal formée est une question ordinaire');
});

const V = await openPreview(); let asked = [];
await test('à l’écran : la réponse à côté ne se voit jamais, la bonne prend sa place', async () => {
  const p = await V.page({ shop: 'nour', ai: 'on' }), text = () => p.in((root) => [...root.querySelectorAll('.it')].pop().innerText.replace(/[\u202f\u00a0]/g, ' ')); await p.in((root) => { window.__all = ''; new MutationObserver(() => { window.__all += root.querySelector('.view').innerText; }).observe(root, { childList: true, subtree: true, characterData: true }); });
  V.reads_(() => ({ calls: [{ name: 'owed', args: {} }], focus: null })); V.checks((b) => { asked.push(b.check); return { calls: [{ name: 'customers', args: { what: 'debts', name: 'Mehdi Berrada' } }], focus: null }; });
  await p.ask('et pour Mehdi, c’est prévu quand'); assert.equal(asked.length, 1); assert.match(asked[0].said, /rien à payer/); assert.match(await text(), /Mehdi Berrada vous doit 210 MAD/); assert.ok(!/rien à payer/.test(await p.in(() => window.__all)), 'pas même une seconde');
  /* « Réfléchir » : le grand modèle répond. */
  asked = []; V.checks((b) => { asked.push(b.check); return { think: true }; }); await p.ask('et pour Mehdi, tu ferais comment'); assert.equal(asked.length, 1); assert.match(await text(), /Je regarde vos ventes/); assert.ok(!/rien à payer/.test(await p.in(() => window.__all)));
  /* La relecture ne répond pas : au bout de trois secondes, la réponse trouvée s'affiche. */
  V.checks(() => null); const t0 = Date.now(); await p.ask('et pour Mehdi alors, quoi de prévu'); assert.match(await text(), /rien à payer/); assert.ok(Date.now() - t0 < 6000);
  /* Les règles et l'IA d'accord : aucune relecture. */
  asked = []; V.reads_(null); V.checks((b) => { asked.push(b.check); return { think: true }; }); await p.ask('combien hier ?'); assert.equal(asked.length, 0); assert.match(await text(), /880 MAD/); assert.deepEqual(p.errors, []);
});
await V.stop(); console.log(`la relecture de soi : ${n} groupes, tout est juste.`); process.exit(0);
