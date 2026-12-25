/* Kiwi AI · les questions déjà rangées (kiwi-ai/heard.txt) et le tiers témoin des vieux carnets : les règles et la seconde lecture ne se
 * trompent pas plus qu'avant.
 *
 *   node tools/kiwi-ai-heard-test.mjs           les totaux
 *   node tools/kiwi-ai-heard-test.mjs --ko      les phrases de heard.txt lues de travers ou mises en doute à tort
 *
 * Les seuils ne font que descendre. Le témoin n'est jamais montré, seulement compté : on ne règle rien dessus. */
import assert from 'node:assert/strict';
import { desk } from './kiwi-ai/desk.mjs';
import { WANT, books, heard, kindOf, tag } from './kiwi-ai/books.mjs';
import { rules, understand } from '../assets/kiwi-ai/core/intent.mjs';

/* Deux sortes qui répondent à la même question : une vieille facture à déduire est une règle ou la fiche de la TVA. */
const kin = (a, b) => a === b || /^tax/.test(a) && /^tax/.test(b);
const { W } = await desk(['atlas', 'nour']), show = process.argv.includes('--ko'), L = heard(), wrong = [], held = []; let sure = 0;
for (const { shop, kind, q } of L) {
  const r = rules(q, W[shop]), u = understand(q, W[shop]); if (r.sure) { sure++; if (!kin(kindOf(r), kind)) wrong.push([shop, kind, tag(r), q]); else if (!u.sure) held.push([shop, kind, u.doubt, q]); }
}
if (show) { for (const x of wrong) console.log('  de travers :', x.join(' | ')); for (const x of held) console.log('  en doute à tort :', x.join(' | ')); }
console.log(`✓ heard.txt : ${L.length} phrases, ${sure} lues d'une traite, ${wrong.length} de travers, ${held.length} justes mises en doute`);
assert.ok(L.length >= 1440, 'des phrases ont disparu'); assert.ok(sure >= 1360, `${sure} phrases sûres`); assert.ok(wrong.length <= 13, `${wrong.length} lues de travers (13 au plus) : --ko les montre`); assert.ok(held.length <= 4, `${held.length} justes mises en doute (4 au plus) : --ko les montre`);

const got = new Set(); let ok = 0, ko = 0, stopped = 0, lost = 0;
for (const { q, kind, h } of books()) { if (!h || got.has(q)) continue; got.add(q); const r = rules(q, W.atlas); if (!r.sure) continue; const fine = WANT[kind].test(tag(r)), u = understand(q, W.atlas); if (fine) { ok++; if (!u.sure) lost++; } else { ko++; if (!u.sure) stopped++; } }
console.log(`✓ témoin : ${ok} justes dont ${lost} mises en doute, ${ko} de travers dont ${stopped} arrêtées`);
assert.ok(ok >= 945, `${ok} lectures justes`); assert.ok(ko <= 41, `${ko} lectures de travers`); assert.ok(stopped >= 14, `${stopped} mauvaises lectures arrêtées`); assert.ok(lost <= 18, `${lost} bonnes lectures mises en doute`);
console.log('les questions rangées : tout est juste.');
