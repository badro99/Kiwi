/* Kiwi AI · poser une vraie question au vrai modèle, sur une boutique d'essai. Chaque appel compte dans
 * les neurones gratuits partagés avec les commerces (tools/kiwi-ai/cf.mjs, arrêt net à KIWI_AI_CAP).
 *
 *   node tools/kiwi-ai/ask-ai.mjs atlas "Je peux ouvrir un deuxième café ?" / "question suivante"
 *   « / » remet la conversation à zéro ; --brut montre les événements. */
import { localShop } from './shop-local.mjs';
import cf, { mine, neurons } from './cf.mjs';
import { words } from '../../assets/kiwi-ai/core/known.mjs';
import { understand } from '../../assets/kiwi-ai/core/intent.mjs';
import { runTool } from '../../assets/kiwi-ai/core/tools.mjs';
import { answer, hint } from '../../assets/kiwi-ai/core/brain.mjs';
import { converse } from '../../functions/api/agent/_brain.js';

export async function talkTo(which) {
  const { shop } = await localShop(which), W = (await words(shop)).card, clients = (await shop.clients()).map((c) => c.name), debtors = (await shop.debtors()).map((c) => c.name), team = (await shop.team()).members.map((m) => m.name);
  return { shop, W, people: { clients: [...clients, ...debtors], team } };
}
/* La même chose que dans l'application : compris sans IA, sinon le modèle. force : toujours le modèle. */
export async function ask(T, q, { prev = null, history = [], screen = 'fr', force = false, emit = () => {} } = {}) {
  const U = understand(q, T.W, prev, { screen }), look = (name, args) => runTool(T.shop, name, args, U.lang); let cost = 0; const t0 = performance.now(); let first = null;
  if (U.sure && !force) { const r = await answer(U, async (calls, lang) => Promise.all(calls.map((c) => runTool(T.shop, c.name, c.args, lang)))); return { ...r, ai: false, cost, lang: U.lang, ms: performance.now() - t0 }; }
  const settle = (m, u) => { cost += neurons(m, u); };
  const r = await converse({ shop: T.shop, W: T.W, people: T.people, lang: U.lang, q, history, guess: hint(U), look, run: (m, p) => cf.run(m, p), settle, emit: (e) => { if (e.text && first == null) first = performance.now() - t0; emit(e); } });
  return { ...r, ai: true, cost, lang: U.lang, first, ms: performance.now() - t0, memory: r.calls.length ? { calls: r.calls, lang: U.lang } : prev };
}

if (process.argv[1] && process.argv[1].endsWith('ask-ai.mjs')) {
  const A = process.argv.slice(2), raw = A.includes('--brut'), force = A.includes('--ia'), [which, ...Q] = A.filter((x) => !x.startsWith('--')), T = await talkTo(which); let prev = null, history = [];
  for (const q of Q) {
    if (q === '/') { prev = null; history = []; continue; }
    const r = await ask(T, q, { prev, history, force, emit: raw ? (e) => console.log('   ·', JSON.stringify(e).slice(0, 200)) : undefined });
    console.log(`■ ${q}\n  [${r.lang} ${r.ai ? `IA ${r.turns} tour${r.turns > 1 ? 's' : ''}, ${Math.round(r.cost)} neurones, premier mot ${(r.first / 1000).toFixed(1)} s, tout ${(r.ms / 1000).toFixed(1)} s${r.dropped ? `, ${r.dropped} retiré` : ''}${r.model === 'spare' ? ', secours' : ''}` : 'sans IA'}] ${(r.calls || r.parts || []).map((c) => c.name + JSON.stringify(c.args)).join(' + ')}\n${String(r.text).replace(/^/gm, '  ')}\n  fiches : ${(r.cards || (r.parts || []).map((p) => p.r && p.r.card).filter(Boolean)).map((c) => c.type).join(', ')}`);
    prev = r.memory || prev; history.push({ role: 'user', text: q }, { role: 'kiwi', text: r.text, calls: r.calls || (r.parts || []).map((p) => ({ name: p.name, args: p.args })) });
  }
  console.log('mes neurones du jour :', Math.round(mine()));
}
