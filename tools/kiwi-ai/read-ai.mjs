/* Kiwi AI · la lecture par le vrai modèle (functions/api/agent/_reader.js), sur une liste de phrases.
 * Chaque appel compte dans les neurones gratuits partagés avec les commerces (cf.mjs, arrêt net à KIWI_AI_CAP) ; une phrase déjà lue
 * avec la même consigne et le même modèle n'est pas repayée (.kiwi/notes/reader/).
 *
 *   node tools/kiwi-ai/read-ai.mjs atlas <fichier « langue|phrase|attendu »> [--only=3,7,13] [--deepseek] */
import fs from 'node:fs';
import crypto from 'node:crypto';
import { localShop } from './shop-local.mjs';
import cf, { mine, neurons } from './cf.mjs';
import { words } from '../../assets/kiwi-ai/core/known.mjs';
import { ask, tidy, READ } from '../../functions/api/agent/_reader.js';
import { DEEPSEEK_FLASH, GEMMA_VISION } from '../../functions/api/ai/_models.js';

const DIR = new URL('../../.kiwi/notes/reader/', import.meta.url); fs.mkdirSync(DIR, { recursive: true });
const memo = new URL('read.jsonl', DIR), known = new Map(fs.existsSync(memo) ? fs.readFileSync(memo, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((x) => [x.key, x]) : []);
export async function readBy(shop, W, q, model = GEMMA_VISION) {
  const messages = ask(shop, W, q), key = crypto.createHash('sha1').update(model + JSON.stringify(messages)).digest('hex'); if (known.has(key)) return { ...known.get(key), again: true, read: tidy(known.get(key).text) };
  const t0 = performance.now(), r = await cf.run(model, { messages, max_tokens: 160, temperature: 0, chat_template_kwargs: { thinking: false, enable_thinking: false } }), text = r.response ?? r.choices?.[0]?.message?.content ?? '', x = { key, q, model: model.split('/').pop(), text, out: r.usage?.completion_tokens, in: r.usage?.prompt_tokens, cost: neurons(model, r.usage), ms: Math.round(performance.now() - t0) };
  known.set(key, x); fs.appendFileSync(memo, JSON.stringify(x) + '\n'); return { ...x, read: tidy(text) };
}
if (process.argv[1] && process.argv[1].endsWith('read-ai.mjs')) {
  const A = process.argv.slice(2), [which, file] = A.filter((x) => !x.startsWith('--')), only = (A.find((x) => x.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean).map(Number), model = A.includes('--deepseek') ? DEEPSEEK_FLASH : (A.find((x) => x.startsWith('--model=')) || '').slice(8) || GEMMA_VISION;
  const { shop } = await localShop(which), W = (await words(shop)).card, L = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); let sum = 0, paid = 0;
  console.log('consigne :', READ.length, 'signes');
  for (let i = 0; i < L.length; i++) { if (only.length && !only.includes(i + 1)) continue; const [l, q, want] = L[i].split('|'), x = await readBy(shop, W, q, model); if (!x.again) { paid++; sum += x.cost; } const r = x.read; console.log(`${String(i + 1).padStart(2)} ${l} ${q}   [${want || ''}]\n      ${r ? (r.think ? 'PENSER' : r.other ? 'AUTRE' : r.calls.map((c) => c.name + JSON.stringify(c.args)).join(' + ') + (r.focus ? ' ·' + r.focus : '') + (r.about ? ' ' + r.about : '')) : 'ILLISIBLE ' + x.text.slice(0, 200)}   ${x.cost.toFixed(1)} n, ${x.in}+${x.out}, ${x.ms} ms${x.again ? ' (déjà lue)' : ''}`); }
  console.log(`${paid} lectures payées, ${sum.toFixed(0)} neurones ; mes neurones du jour : ${Math.round(mine())}`);
}
