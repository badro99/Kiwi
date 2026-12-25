/* Kiwi AI · 3 500 questions de patrons, lues sans IA.
 *
 *   node tools/kiwi-ai/bench-test.mjs
 *
 * Deux carnets de l'ancien assistant (agent-bench.json, agent-wide.json) et le nôtre (asked.json : chaque lecture relue à l'œil).
 * Une question comprise de travers est pire qu'une question laissée à l'IA : le plafond d'erreurs compte plus que le total.
 * Un tiers des vieilles questions sert de témoin : on n'en montre que les totaux, pour ne jamais régler les règles dessus. */
import assert from 'node:assert/strict'; import fs from 'node:fs';
import { desk } from './desk.mjs'; import { WANT, books, tag } from './books.mjs';
const { read } = await desk(['atlas', 'nour']), sign = (U) => (U.reply ? 'reply:' + U.reply : U.calls.map((c) => c.name + JSON.stringify(c.args)).join(' + ') + (U.focus ? '#' + U.focus : ''));
const T = [0, 1].map(() => ({ n: 0, right: 0, wrong: 0, unsure: 0 })), bad = [];
for (const { q, kind, h } of books()) { const U = read('atlas', q, null), v = !U.sure ? 'unsure' : WANT[kind].test(tag(U)) ? 'right' : 'wrong'; T[+h].n++; T[+h][v]++; if (v === 'wrong' && !h) bad.push(`${kind} · ${q} → ${tag(U)}`); }
const [seenSet, hidden] = T, say = (x) => `${x.right} justes, ${x.wrong} fausses, ${x.unsure} laissées à l'IA sur ${x.n}`;
assert.ok(seenSet.wrong <= 3 && seenSet.right >= 2155, `les questions connues : ${say(seenSet)}\n${bad.join('\n')}`); console.log(`✓ les questions connues : ${say(seenSet)}`);
assert.ok(hidden.wrong <= 52 && hidden.right >= 940, `les questions témoins : ${say(hidden)}`); console.log(`✓ les questions témoins : ${say(hidden)}`);
let n = 0; const moved = []; for (const [k, L] of Object.entries(JSON.parse(fs.readFileSync('tools/kiwi-ai/asked.json', 'utf8')))) for (const [q, want] of L) { const U = read(k, q, null), got = U.sure ? sign(U) : 'pas sûr'; n++; if (got !== want) moved.push(`${k} · ${q}\n    voulu ${want}\n    lu    ${got}`); }
assert.equal(moved.length, 0, `${moved.length} lecture(s) ont changé :\n${moved.slice(0, 20).join('\n')}`); console.log(`✓ notre carnet : ${n} questions lues comme prévu`);
process.exit(0);
