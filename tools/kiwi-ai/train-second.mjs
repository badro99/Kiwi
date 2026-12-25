/* Kiwi AI · apprend la seconde lecture (assets/kiwi-ai/core/read/second.mjs) et écrit ses poids.
 *
 *   node tools/kiwi-ai/train-second.mjs           écrit assets/kiwi-ai/core/read/second-data.mjs
 *   node tools/kiwi-ai/train-second.mjs --dry     mesure sans rien écrire
 *
 * À relancer après un changement de read/words.mjs ou de heard.txt, puis node tools/build-kiwi-ai.mjs. Le même texte donne
 * toujours les mêmes poids (le hasard part d'un nombre fixe). Tout se passe ici, sans IA et sans réseau.
 *
 * Elle apprend sur heard.txt, sur owed-phrases.txt, sur asked.json et sur les deux tiers des vieux carnets que les règles lisent bien. Le dernier tiers, le témoin,
 * ne sert qu'à mesurer : on n'en affiche que des totaux. */
import fs from 'node:fs'; import { gzipSync } from 'node:zlib'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { desk } from './desk.mjs'; import { QUESTIONS } from './questions.mjs'; import { QUESTIONS as UNSEEN } from './unseen.mjs'; import { WANT, asked, books, heard, kindOf, owed, tag } from './books.mjs';
import { DOUBT, open, readAs, rules } from '../../assets/kiwi-ai/core/intent.mjs';
import { load, second, traits } from '../../assets/kiwi-ai/core/read/second.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/kiwi-ai/core/read/second-data.mjs'), DRY = process.argv.includes('--dry');
/* Un mot compte quand on l'a vu cinq fois, un trait ou une paire trois ; les sortes rares pèsent un peu plus. */
const WORD = 5, TRAIT = +(process.env.TRAIT || 3), POW = 0.5, L2 = 1e-3, EPOCHS = 20, RATE = 0.15;

const { W } = await desk(['atlas', 'nour']), look = (q, shop) => open(` ${readAs(q, W[shop])} `, W[shop], null, q), all = books(), mine = [...heard(), ...owed(), ...asked().filter((x) => x.kind)];
const ex = []; { const seen = new Set(); for (const { q, kind, h } of all) { if (h || seen.has(q)) continue; seen.add(q); const r = rules(q, W.atlas); if (r.sure && WANT[kind].test(tag(r))) { ex.push([q, 'atlas', kindOf(r)]); } } }
for (const { shop, kind, q } of mine) ex.push([q, shop, kind]);
for (const { shop, q } of [...QUESTIONS, ...UNSEEN]) { const r = rules(q, W[shop]); if (r.sure) ex.push([q, shop, kindOf(r)]); }
const n = {}; for (const e of ex) n[e[2]] = (n[e[2]] || 0) + 1; const kinds = Object.keys(n).filter((k) => n[k] >= 3).sort(), C = kinds.length, at = new Map(kinds.map((k, i) => [k, i])), used = ex.filter((e) => at.has(e[2]));
const X = used.map(([q, shop, y]) => ({ f: traits(look(q, shop)), y: at.get(y), v: (used.length / C / n[y]) ** POW })), cnt = new Map(); for (const x of X) for (const f of x.f) cnt.set(f, (cnt.get(f) || 0) + 1);
const seen = [...cnt].filter(([f, k]) => k >= (f.startsWith('w:') ? WORD : TRAIT) && !f.includes('|')).map(([f]) => f).sort(), idx = new Map(seen.map((f, i) => [f, i]));
/* Une régression logistique à C sortes, apprise phrase après phrase (adagrad). */
const w = new Float64Array(seen.length * C), b = new Float64Array(C), G = new Float64Array(seen.length * C).fill(1e-8), Gb = new Float64Array(C).fill(1e-8), D = X.map((x) => ({ i: x.f.map((f) => idx.get(f)).filter((i) => i != null), y: x.y, v: x.v }));
const guess = (I) => { const z = Float64Array.from(b); for (const i of I) for (let k = 0; k < C; k++) z[k] += w[i * C + k]; const m = Math.max(...z); let t = 0; for (let k = 0; k < C; k++) t += (z[k] = Math.exp(z[k] - m)); for (let k = 0; k < C; k++) z[k] /= t; return z; };
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
for (let e = 0; e < EPOCHS; e++) for (let j = 0; j < D.length; j++) { const d = D[Math.floor(rnd() * D.length)], p = guess(d.i); for (let k = 0; k < C; k++) { const g = (p[k] - (k === d.y ? 1 : 0)) * d.v; Gb[k] += g * g; b[k] -= RATE * g / Math.sqrt(Gb[k]); for (const i of d.i) { const a = i * C + k, h = g + L2 * w[a]; G[a] += h * h; w[a] -= RATE * h / Math.sqrt(G[a]); } } }
/* Un signe par poids, de # à } : un pas fixe, et ce qui est plus petit que la moitié du pas vaut zéro. C'est ce qui se compresse le mieux. */
const STEP = +(process.env.STEP || 0.2), Q = new Int8Array(w.length); let nil = 0; for (let i = 0; i < w.length; i++) { const v = Math.max(-45, Math.min(45, Math.round(w[i] / STEP))); Q[i] = v; if (!v) nil++; }
const keep = seen.map((_, i) => i).filter((i) => Q.subarray(i * C, i * C + C).some((v) => v)), grid = keep.map((i) => String.fromCharCode(...[...Q.subarray(i * C, i * C + C)].map((v) => v + 80))).join('');
const data = { kinds, step: STEP, base: [...b].map((v) => +v.toFixed(2)), seen: keep.map((i) => seen[i]).join('|'), grid }, net = load(data);
console.log(`${used.length} exemples (${ex.length - used.length} de sortes trop rares), ${keep.length} traits, ${C} sortes, ${Math.round(nil / w.length * 100)} % de poids nuls, ${Math.round(gzipSync(JSON.stringify(data)).length / 1024)} Ko compressés`);
/* La mesure : le témoin, jamais appris. */
const H = []; { const got = new Set(); for (const { q, kind, h } of all) { if (!h || got.has(q)) continue; got.add(q); const r = rules(q, W.atlas), g = second(look(q, 'atlas'), net), of = g.of(kindOf(r)); H.push({ conf: r.conf, sure: r.sure, reply: !!r.reply, ok: WANT[kind].test(tag(r)), of, best: g.best, top: g.sure, same: g.best === kindOf(r), odd: new Set(r.odd || []).size === 1, missed: (r.missed || []).length }); } }
const S = H.filter((r) => r.sure), U = H.filter((r) => !r.sure), veto = (r) => { if (r.reply || r.of == null) return false; const [, least, other] = DOUBT.find(([top]) => r.conf < top); return r.of < least && r.top >= other; }; console.log(`témoin : ${S.filter((r) => r.ok).length} justes, ${S.filter((r) => !r.ok).length} fausses, ${U.length} hésitent`);
console.log(`  la seconde lecture arrête ${S.filter((r) => !r.ok && veto(r)).length} fausses et ${S.filter((r) => r.ok && veto(r)).length} justes`); for (const t of [0.7, 0.8, 0.9]) { const z = U.filter((r) => r.same && r.top >= t && !r.missed && r.odd); console.log(`  un seul mot inconnu, même avis à ${t} : ${z.length}, dont ${z.filter((r) => r.ok).length} justes`); }
if (!DRY) { fs.writeFileSync(OUT, `/* Kiwi AI · les poids de la seconde lecture, écrits par tools/kiwi-ai/train-second.mjs. Ne pas corriger à la main. */\nexport const SECOND = ${JSON.stringify(data)};\n`); console.log(`✓ ${path.basename(OUT)} · ${Math.round(fs.statSync(OUT).size / 1024)} Ko`); }
process.exit(0);
