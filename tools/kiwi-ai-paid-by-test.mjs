/* Kiwi AI · les moyens de paiement portent leur nom, et celui qu'on demande répond en premier.
 * La touche « Autre » de la caisse écrit le code « wallet » ; son Z et toutes les pages disent « Virement ». L'assistant disait
 * « wallet », et répondait par la carte et les espèces à « combien par virement hier ? ».
 *
 *   node tools/kiwi-ai-paid-by-test.mjs */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { understand } from '../assets/kiwi-ai/core/intent.mjs';
import { words } from '../assets/kiwi-ai/core/known.mjs';
import { lead } from '../assets/kiwi-ai/core/lead.mjs';

const L = await localShops({ fresh: true }), m = L.shops.nour.merchant, OWNER = { owner: true }, LANGS = ['fr', 'en', 'ar', 'dj', 'az'], open = () => openShop(L.env, m, { now: NOW });
const split = async () => lookup(await open(), 'sales', { period: 'last_month', by: 'method' }, 'fr', OWNER), W = (await words(await open())).card, read = (q) => understand(q, W, null), N = (t) => t.replace(/[\u202f\u00a0\u2066-\u2069]/g, ' ');
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

const before = await split(), was = before.facts.rows.find((x) => x.name === 'transfer'); assert.ok(was && was.payments > 3, 'la boutique d’essai reçoit des virements');
/* une partie des virements, comme la caisse les écrit */
const half = L.db.prepare("UPDATE sales SET method = 'wallet' WHERE merchant = ? AND method = 'transfer' AND rowid % 2 = 0").run(m).changes; assert.ok(half > 1, `${half} ventes`);

await test('« Autre » et virement ne font qu’une ligne, au même total', async () => {
  const r = await split(), T = r.facts.rows; assert.deepEqual(T, before.facts.rows); assert.ok(!/wallet/.test(JSON.stringify([r.facts, r.card])));
  assert.deepEqual(T.map((x) => x.amount), [...T].map((x) => x.amount).sort((x, y) => y - x), 'du plus grand au plus petit');
});
await test('le moyen demandé est lu, dans les cinq écritures', () => {
  const R = { transfer: ['combien par virement hier ?', 'combien j’ai encaissé en virement ce mois ?', 'how much by bank transfer yesterday?', 'شحال بالفيرمون البارح؟', 'chhal b virement lbare7 ?'], cheque: ['combien par chèque hier ?'], card: ['combien par carte hier ?'], cash: ['combien en espèces hier ?'] };
  for (const [focus, Q] of Object.entries(R)) for (const q of Q) { const U = read(q), c = U.calls[0]; assert.deepEqual([c.name, c.args.by, U.focus], ['sales', 'method', focus], q); }
  assert.equal(read('espèces ou carte ?').focus || null, null); assert.notEqual(read('quels chèques arrivent bientôt ?').focus, 'cheque');
});
await test('et il répond en premier, avec son montant', async () => {
  const r = await split(), pct = String(was.share_pct); for (const l of LANGS) { const t = N(lead('sales', r, 'transfer', l).text); assert.ok(!/undefined|NaN|\[object|wallet/.test(t), t); assert.ok(t.replace(/,/g, '.').includes(pct), `${l} : ${t}`); assert.ok(t.replace(/[ ,.]/g, '').includes(String(Math.round(was.amount))), `${l} : ${t}`); }
  assert.match(N(lead('sales', r, 'transfer', 'fr').text), /les virements font \**\d/); assert.match(N(lead('sales', r, 'cheque', 'fr').text), /aucun paiement par chèque/); assert.match(N(lead('sales', r, 'cheque', 'en').text), /no cheque payments/);
});
console.log(`payé comment : ${n} groupes, tout est juste.`); process.exit(0);
