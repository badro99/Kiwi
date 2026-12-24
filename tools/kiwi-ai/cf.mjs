/* Kiwi AI · le vrai Workers AI pour les essais, avec un compteur et un arrêt net.
 *
 * Se sert de la connexion wrangler déjà ouverte sur cette machine (jamais écrite ni
 * affichée). Chaque appel est compté en neurones dans .kiwi/notes/neurons.jsonl (ignoré par
 * git) et tout s'arrête à KIWI_AI_CAP par jour (UTC) : les 10 000 neurones gratuits sont
 * partagés avec les commerces en service. Douze appels par minute au plus, pour la même
 * raison : DeepSeek refuse au-delà de vingt pour tout le compte.
 *
 *   node tools/kiwi-ai/cf.mjs            ce que mes essais et tout le compte ont dépensé
 *   export default { run }               la même forme que env.AI (tools/kiwi-local-stack.mjs) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const LEDGER = path.join(ROOT, '.kiwi/notes/neurons.jsonl');
const CONF = path.join(os.homedir(), 'Library/Preferences/.wrangler/config/default.toml');
const API = 'https://api.cloudflare.com/client/v4/';
/* neurones par million de jetons : entrée, entrée déjà en mémoire, sortie (tarif Workers AI, 23 déc. 2026) */
export const RATES = {
  '@cf/deepseek-ai/deepseek-v4.1-flash-1214': [27273, 545, 109091], '@cf/google/gemma-4-26b-a4b-it': [9091, 9091, 27273],
  '@cf/openai/gpt-oss-120b': [31818, 31818, 68182], '@cf/zai-org/glm-5.3-flash': [13636, 2727, 45455],
};
const day = () => new Date(realNow()).toISOString().slice(0, 10);
/* L'heure vraie : dans la pile locale, Date est déplacé au jour du scénario. */
const realNow = () => Math.round(performance.timeOrigin + performance.now());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let tok = null, exp = 0, acc = null;
function read() { const s = fs.readFileSync(CONF, 'utf8'); tok = /oauth_token\s*=\s*"([^"]+)"/.exec(s)?.[1]; exp = Date.parse(/expiration_time\s*=\s*"([^"]+)"/.exec(s)?.[1] || 0); }
function token() {
  if (!tok || exp - realNow() < 60000) {
    read();
    if (exp - realNow() < 60000) { execFileSync('npx', ['--no-install', 'wrangler', 'whoami'], { cwd: ROOT, stdio: 'ignore', timeout: 60000 }); read(); }
  }
  return tok;
}
async function account() {
  if (acc) return acc;
  const r = await (await fetch(API + 'accounts', { headers: { Authorization: 'Bearer ' + token() } })).json();
  acc = r.result?.[0]?.id; if (!acc) throw new Error('aucun compte');
  return acc;
}
export function neurons(model, u) {
  const r = RATES[model] || [130000, 130000, 400000], c = u?.prompt_tokens_details?.cached_tokens || 0;
  return (Math.max(0, (u?.prompt_tokens || 0) - c) * r[0] + c * r[1] + (u?.completion_tokens || 0) * r[2]) / 1e6;
}
export const mine = (d = day()) => {
  try { return fs.readFileSync(LEDGER, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.day === d).reduce((s, x) => s + x.neurons, 0); } catch (_) { return 0; }
};
/* Le compte entier aujourd'hui, commerces compris (compteur de Cloudflare, en retard de quelques minutes). */
export async function accountToday(d = day()) {
  const query = 'query($a:String!,$d:Date!){viewer{accounts(filter:{accountTag:$a}){aiInferenceAdaptiveGroups(limit:50,filter:{date:$d}){sum{totalNeurons} dimensions{modelId}}}}}';
  const r = await (await fetch(API + 'graphql', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: JSON.stringify({ query, variables: { a: await account(), d } }) })).json();
  if (r.errors) throw new Error(JSON.stringify(r.errors).slice(0, 300));
  return (r.data.viewer.accounts[0]?.aiInferenceAdaptiveGroups || []).map((g) => ({ model: g.dimensions.modelId, neurons: Math.round(g.sum.totalNeurons) }));
}
export const CAP = Number(process.env.KIWI_AI_CAP || 3000);
const TAG = process.env.KIWI_AI_TAG || '';
function log(model, u, ms) {
  const n = neurons(model, u);
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
  fs.appendFileSync(LEDGER, JSON.stringify({ day: day(), at: new Date(realNow()).toISOString().slice(11, 19), model: model.split('/').pop(), in: u?.prompt_tokens || 0, cached: u?.prompt_tokens_details?.cached_tokens || 0, out: u?.completion_tokens || 0, neurons: +n.toFixed(2), ms, tag: TAG }) + '\n');
}

const PER_MINUTE = Number(process.env.KIWI_AI_RPM || 12), recent = [];
let queue = Promise.resolve();
/* Une file : chaque appel attend sa place dans la minute. */
const turn = () => (queue = queue.then(async () => {
  for (;;) { const now = realNow(); while (recent.length && now - recent[0] > 60000) recent.shift(); if (recent.length < PER_MINUTE) break; await wait(60050 - (now - recent[0])); }
  recent.push(realNow());
}));

export async function run(model, payload, opts = {}) {
  if (mine() > CAP) { const e = new Error('KIWI_AI_CAP atteint aujourd’hui : ' + Math.round(mine())); e.status = 402; throw e; }
  await turn();
  const t0 = realNow(), headers = { Authorization: 'Bearer ' + token(), 'content-type': 'application/json', ...(opts.headers || opts.extraHeaders || {}) };
  const body = payload.stream ? { stream_options: { include_usage: true }, ...payload } : payload;
  const res = await fetch(`${API}accounts/${await account()}/ai/run/${model}`, { method: 'POST', headers, body: JSON.stringify(body), signal: opts.signal || AbortSignal.timeout(120000) });
  if (payload.stream && res.ok) {
    let usage = null, buf = '';
    const dec = new TextDecoder();
    return res.body.pipeThrough(new TransformStream({
      transform(chunk, c) {
        c.enqueue(chunk); buf += dec.decode(chunk, { stream: true });
        let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l.startsWith('data:') && l.includes('"usage"')) { try { usage = JSON.parse(l.slice(5)).usage || usage; } catch (_) {} } }
      },
      flush() { log(model, usage, realNow() - t0); },
    }));
  }
  const j = await res.json();
  if (!res.ok || j.success === false) { const e = new Error(`${res.status} ${JSON.stringify(j.errors || j).slice(0, 300)}`); e.status = res.status; throw e; }
  const out = j.result || j;
  log(model, out.usage, realNow() - t0);
  return out;
}
export default { run };

if (process.argv[1] === fileURLToPath(import.meta.url)) { console.log('mes essais aujourd’hui :', Math.round(mine()), '· arrêt à', CAP); console.table(await accountToday()); }
