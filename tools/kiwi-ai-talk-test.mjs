/* Kiwi AI · des conversations entières, relues sans IA : ce que le vrai modèle avait lu ce jour-là est écrit dans kiwi-ai/talks.json.
 *
 *   node tools/kiwi-ai-talk-test.mjs
 *
 * 28 déc. 2026 : sur 142 questions tapées comme un patron les tape, une sur cinq recevait une réponse à côté, presque toujours à la
 * deuxième phrase (« elle achète quoi ? », « et dimanche ? », « depuis quand ? »). Les autres carnets ne posent que des questions
 * seules. Ici chaque phrase garde la suite de la précédente, et la lecture retenue doit rester celle qui a été relue à l'œil.
 * Un changement voulu : node tools/kiwi-ai/talk-ai.mjs <liste> --garde, puis relire. */
import assert from 'node:assert/strict';
import { talkTo } from './kiwi-ai/ask-ai.mjs';
import { tag, turn } from './kiwi-ai/talk-ai.mjs';
import { EMPTYNAME, direction } from '../assets/kiwi-ai/core/read/proof.mjs';
import book from './kiwi-ai/talks.json' with { type: 'json' };

const shops = {}, moved = [], said = new Map(); let n = 0;
for (const t of book) {
  const T = shops[t.shop] || (shops[t.shop] = await talkTo(t.shop)); let prev = null;
  for (const x of t.turns) {
    const r = await turn(T, x.q, prev, { lang: t.lang, said: x.ai || null, verdict: x.check || { ok: true } }), got = tag(r.S); n++; prev = r.prev; said.set(t.shop + x.q, r.text);
    if (got !== x.want) moved.push(`${t.shop} · ${x.q}\n    voulu ${x.want}\n    lu    ${got}`);
    /* Un code d'employé, une valeur vide, une précision réclamée sans raison : jamais à l'écran. */
    assert.doesNotMatch(r.text, /undefined|NaN|\[object|(?:^|[^\p{L}\p{N}])[CE]\d+(?![\p{L}\p{N}])/u, `${x.q} → ${r.text}`); assert.ok(r.text.trim(), `${x.q} : aucune réponse`);
  }
}
assert.equal(moved.length, 0, `${moved.length} lecture(s) ont changé :\n${moved.slice(0, 20).join('\n')}`); console.log(`✓ ${book.length} conversations, ${n} questions : chacune garde la suite de la précédente`);

/* Ce que l'écran dit, pour ce qui était faux : la phrase, pas seulement la recherche. */
const says = (shop, q, re) => assert.match(String(said.get(shop + q) || '').replace(/[\u202f\u00a0]/g, ' '), re, q);
says('atlas', 'Youssef a fait combien d\'heures ce mois', /Youssef Amrani\*\* a travaillé/); says('atlas', 'combien de couverts samedi', /Samedi 19 décembre.*74 tickets/); says('atlas', 'le loyer représente combien de mes ventes', /6,8 %/); says('atlas', 'et si je l\'augmente de 500', /8 000 MAD net/);
says('atlas', 'le thé à la menthe à 15 dh ça donne quoi', /15 MAD\*\* au lieu de 14 MAD/); says('atlas', 'c\'est quand le prochain paiement cnss', /12 janvier/); says('atlas', 'et hier à la même heure', /qu’hier à la même heure/); says('atlas', 'le midi ça marche mieux que le soir ?', /\*\*le midi\*\*/);
says('nour', 'elle achète quoi', /Othmane Alaoui\*\* achète/); says('nour', 'depuis quand', /23 octobre/); says('nour', 'mon plafond auto entrepreneur', /92,9 %/); says('nour', 'et si je le solde à 250', /10 MAD\*\* par vente/); says('nour', 'fais -30% sur ce qui ne se vend pas', /4 prix/); says('nour', 'Houda Tazi elle a payé ?', /390 MAD/);
/* Le mot du patron décide du sens : une remise baisse, une hausse monte, et « elle » n'est le nom de personne. */
for (const [q, way] of [['une remise de 10 % sur les robes', -1], ['augmente les boissons de 5 %', 1], ['zid 5 dh f burger', 1], ['نقص الثمن بـ 10', -1], ['mets le thé à 15', 0]]) assert.equal(direction(q), way, q); for (const w of ['elle', 'lui', 'هي']) assert.ok(EMPTYNAME.test(w)); assert.ok(!EMPTYNAME.test('imane'));
console.log('✓ les phrases qui répondaient à côté répondent à la question');
process.exit(0);
