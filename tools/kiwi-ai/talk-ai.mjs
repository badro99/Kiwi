/* Kiwi AI · des conversations entières, comme dans l'application : les règles lisent, le vrai modèle relit avec leur brouillon (_reader.js), weave() tranche,
 * la recherche répond. Ce que la conversation retient (prev) passe d'une question à la suivante, comme à l'écran (ui/ask.mjs).
 *
 *   node tools/kiwi-ai/talk-ai.mjs <liste.json> [--sans] [--garde] [--grand]
 *   --garde : ajoute ces conversations, relues à l'œil, à talks.json, que tools/kiwi-ai-talk-test.mjs rejoue sans IA
 *   liste : [{ "shop": "nour", "lang": "fr", "q": ["…", "…"] }]    --sans : les règles seules, comme en mode privé
 *   --garde : ajoute ces conversations, relues à l'œil, à talks.json ; tools/kiwi-ai-talk-test.mjs les rejoue sans IA
 *
 * Une lecture coûte cinq neurones gratuits, partagés avec les commerces (cf.mjs, arrêt net à KIWI_AI_CAP) ; une phrase déjà lue avec la même
 * consigne et la même suite n'est pas repayée. « RÉFLÉCHIR » : le grand modèle répondrait (20 à 200 neurones) ; il n'est appelé qu'avec --grand. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { ask as deeply, talkTo } from './ask-ai.mjs';
import cf from './cf.mjs';
import { understand } from '../../assets/kiwi-ai/core/intent.mjs';
import { runTool } from '../../assets/kiwi-ai/core/tools.mjs';
import { answer, heldFrom } from '../../assets/kiwi-ai/core/brain.mjs';
import { doubtful } from '../../assets/kiwi-ai/core/read/both.mjs';
import { draft, review, weave } from '../../assets/kiwi-ai/core/read/tandem.mjs';
import { ask as asked, checking, reading } from '../../functions/api/agent/_reader.js';
import { BRAIN } from '../../functions/api/agent/_brain.js';

const DIR = new URL('../../.kiwi/notes/reader/', import.meta.url), MEMO = new URL('talk.jsonl', DIR); fs.mkdirSync(DIR, { recursive: true });
const known = new Map(fs.existsSync(MEMO) ? fs.readFileSync(MEMO, 'utf8').trim().split('\n').filter(Boolean).map((l) => { const x = JSON.parse(l); return [x.key, x.read]; }) : []);
export async function readBy(T, q, prev, D = null) {
  const last = prev && prev.calls && prev.calls.length ? prev.calls[prev.calls.length - 1] : null, key = crypto.createHash('sha1').update(BRAIN + JSON.stringify(asked(T.shop, T.W, q, last)) + (D ? JSON.stringify(D) : '')).digest('hex'); if (known.has(key)) return known.get(key);
  /* Une coupure de réseau : une seconde fois. L'application, elle, garde la lecture des règles. */
  const go = () => reading({ shop: T.shop, W: T.W, people: T.people, q, prev: last, draft: D, run: (p) => cf.run(BRAIN, p) }), read = await go().catch((e) => { if (e.status === 402) throw e; return go(); }); known.set(key, read); fs.appendFileSync(MEMO, JSON.stringify({ key, q, read }) + '\n'); return read;
}
/* Sa propre réponse, montrée à l'IA (checking) : gardée elle aussi, par question, recherche et phrase. */
async function checkBy(T, q, prev, V, said) {
  const last = prev && prev.calls && prev.calls.length ? prev.calls[prev.calls.length - 1] : null, key = crypto.createHash('sha1').update('check' + BRAIN + JSON.stringify([asked(T.shop, T.W, q, last), V.calls, V.focus || null, said])).digest('hex'); if (known.has(key)) return known.get(key);
  const go = () => checking({ shop: T.shop, W: T.W, people: T.people, q, prev: last, call: V.calls[0], focus: V.focus || null, said, run: (p) => cf.run(BRAIN, p) }), C = await go().catch((e) => { if (e.status === 402) throw e; return go(); }); known.set(key, C); fs.appendFileSync(MEMO, JSON.stringify({ key, q, read: C }) + '\n'); return C;
}
export const tag = (x) => (!x ? '(rien)' : x.think || x.deep ? 'RÉFLÉCHIR' : x.other ? 'AUTRE' : x.reply ? 'reply:' + x.reply : (x.calls || []).map((c) => c.name + JSON.stringify(c.args)).join(' + ') + (x.focus ? ' ·' + x.focus : ''));
/* Une question : ce que les règles ont lu, ce que l'IA a lu, ce qui est retenu, et la réponse. */
export async function turn(T, q, prev, { lang = 'fr', ai = true, said, verdict } = {}) {
  const U = understand(q, T.W, prev, { screen: lang }), R = said !== undefined ? said : ai && !(U.sure && (U.reply || U.conf >= 0.99)) ? await readBy(T, q, prev, draft(U)) : null, look = (calls, l) => Promise.all(calls.map((c) => runTool(T.shop, c.name, c.args, l))); let S = R ? weave(U, R, T.W, prev) : U, C = null, full = null;
  if (S.sure && R && doubtful(U, S)) { full = await answer(S, look); if (full.text && !full.parts.some((p) => p.r.ask)) { C = verdict !== undefined ? verdict : said !== undefined ? { ok: true } : await checkBy(T, q, prev, S, full.text); const N = review(U, S, C, T.W, prev); if (N !== S) { S = N; full = null; } } }
  if (!S.sure) return { U, R, C, S, text: ai ? '→ LE GRAND MODÈLE' : '→ pas sûr', prev };
  full = full || await answer(S, look);
  return { U, R, C, S, text: full.text, cards: full.parts.map((p) => p.r && p.r.card && p.r.card.type).filter(Boolean), prev: full.parts.length ? { calls: full.parts.map((p) => ({ name: p.name, args: p.args })), focus: S.focus || null, lang: S.lang, held: heldFrom(full.parts) } : prev };
}
if (process.argv[1] && process.argv[1].endsWith('talk-ai.mjs')) {
  const A = process.argv.slice(2), [file] = A.filter((x) => !x.startsWith('--')), ai = !A.includes('--sans'), keep = A.includes('--garde'), grand = A.includes('--grand'), book = [], shops = {};
  const L = JSON.parse(fs.readFileSync(file, 'utf8'));
  /* La limite du jour atteinte : une conversation qui n'est pas entièrement gardée se saute, les autres se rejouent. */
  for (let i = 0; i < L.length; i++) try {
    const t = L[i], T = shops[t.shop || 'atlas'] || (shops[t.shop || 'atlas'] = await talkTo(t.shop || 'atlas')); let prev = null; const past = [], kept = [], out = [`#${i} ${t.shop || 'atlas'}`];
    for (const q of t.q) { const r = await turn(T, q, prev, { lang: t.lang || 'fr', ai }); if (!r.S.sure && ai && grand) { const D = await deeply(T, q, { prev, history: past, screen: t.lang || 'fr', force: true }); r.text = `[grand modèle, ${Math.round(D.cost)} neurones] ${D.text}`; r.prev = D.memory || prev; } past.push({ role: 'user', text: q }, { role: 'kiwi', text: r.text, calls: (r.prev && r.prev.calls) || [] }); kept.push({ q, ...(r.R ? { ai: r.R } : {}), ...(r.C && !r.C.ok ? { check: r.C } : {}), want: tag(r.S) }); out.push(`Q ${q}\n  règles ${r.U.sure ? 'sûr' : 'doute'} ${tag(r.U)}${ai ? `\n  IA     ${tag(r.R)}${r.C ? `\n  avis   ${r.C.ok ? 'oui' : 'NON ' + tag(r.C)}` : ''}\n  gardé  ${r.S.by || '-'} ${tag(r.S)}` : ''}\n  → ${String(r.text).replace(/[\u202f\u00a0]/g, ' ').replace(/\n+/g, ' | ').slice(0, 330)}`); prev = r.prev; }
    console.log(out.join('\n') + '\n'); book.push({ shop: t.shop || 'atlas', lang: t.lang || 'fr', turns: kept });
  } catch (e) { if (e.status !== 402) throw e; console.log(`#${i} sautée : limite du jour\n`); }
  if (keep) {
    const at = new URL('talks.json', import.meta.url), old = fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, 'utf8')) : [], id = (x) => x.shop + x.turns.map((y) => y.q).join('|'), all = [...new Map([...old, ...book].map((x) => [id(x), x])).values()];
    fs.writeFileSync(at, '[\n' + all.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n'); console.log(all.length, 'conversations gardées');
  }
  process.exit(0);
}
