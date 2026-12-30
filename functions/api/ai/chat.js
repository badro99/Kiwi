/* POST /api/ai/chat { merchant, lang, q, history, guess, read, keep } → un flux d'événements
 *
 *   data: {"read":{"calls":[…],"focus":…}}  {"read":{"think":true}}  {"read":null}
 *   data: {"step":"sales"}  {"text":"…"}  {"reset":1}  {"card":{…},"name":"sales","args":{…}}  {"done":{…}}  {"error":"quota"}
 *
 * La seule route de Kiwi AI où une question part à un modèle (les autres réponses viennent de
 * /api/agent/tool, sans IA). Elle vit sous /api/ai/ exprès : la feuille de consentement de l'app
 * iPhone (app/src/native-privacy.js) garde tout ce chemin, y compris dans les versions déjà installées.
 *
 * read : d'abord une lecture (../agent/_reader.js), cinq neurones au lieu de cent cinquante. Une phrase devient une recherche, et le
 * navigateur la lance et l'écrit lui-même. Il ne reste au modèle entier que ce qui demande de réfléchir, dans le même flux ;
 * keep : ses règles ont déjà une réponse solide, rien ne suit la lecture ;
 * general : l'écran sait signaler un conseil général (../agent/_general.js) et redemander quel chiffre ({ read: { unclear: true } }).
 *
 * La porte et les droits sont ceux des recherches (../agent/_door.js), les noms des gens partent en
 * codes (../agent/_mask.js), un chiffre qui ne vient de nulle part ne s'affiche pas (../agent/_figures.js). */
import { json } from '../../auth/_lib.js';
import { aiDoor, bodyOf, lookup, LANGS } from '../agent/_door.js';
import { openShop } from '../agent/_shop-data.js';
import { converse, spent, busy, BRAIN, SPARE, MAX_TOKENS } from '../agent/_brain.js';
import { checking, reading } from '../agent/_reader.js';
import { general, legal } from '../agent/_general.js';
import { words } from '../../../assets/kiwi-ai/core/known.mjs';
import { runAiWithGateway } from './_run.js';
import { quotaOk, quotaBody, DAILY_CAPS } from './_quota.js';
import { budgets, estimateNeurons, adjustNeurons } from './_neurons.js';

const SLOW = 9000, LONG = 1200;
/* Ce qu'une version déjà installée (l'app iPhone) ne sait pas dire : pour elle, le grand modèle répond. */
export const newer = (R) => (R.calls || []).some((x) => x.name === 'how_to' && /^(?:exchange|sizes_colors)$/.test((x.args || {}).topic) || x.name === 'customers' && (x.args || {}).what === 'last_buys');
/* Un flux qui a vraiment commencé : le premier morceau est arrivé. */
async function started(stream) {
  const r = stream.getReader(), first = await r.read(); let sent = false;
  return new ReadableStream({ async pull(c) { if (!sent) { sent = true; if (first.done) return c.close(); return c.enqueue(first.value); } const x = await r.read(); if (x.done) c.close(); else c.enqueue(x.value); }, cancel: (e) => r.cancel(e) });
}
/* Le modèle principal ; s'il refuse (vingt demandes par minute pour tout Kiwi) ou s'il ne dit rien
 * pendant neuf secondes, l'autre part aussi et le premier qui parle répond. */
export function race(call, model, slow = SLOW) {
  const go = (m) => call(m).then(started).then((stream) => ({ stream, model: m })); if (model === SPARE) return go(SPARE);
  return new Promise((ok, no) => {
    let won = null, spare = null, mainErr = null, timer = null; const win = (x) => { clearTimeout(timer); if (won) return void x.stream.cancel().catch(() => {}); won = x; ok(x); };
    const second = () => { clearTimeout(timer); if (won || spare) return; spare = go(SPARE).then(win, (e) => { spare = { dead: e }; if (mainErr) no(mainErr); }); };
    timer = setTimeout(second, slow); go(BRAIN).then(win, (e) => { mainErr = e; if (!busy(e) || (spare && spare.dead)) { clearTimeout(timer); return no(e); } second(); });
  });
}
const history = (l) => (Array.isArray(l) ? l : []).slice(-6).filter((m) => m && typeof m.text === 'string').map((m) => ({ role: m.role === 'kiwi' ? 'kiwi' : 'user', text: m.text.slice(0, 900), calls: (Array.isArray(m.calls) ? m.calls : []).slice(0, 3).filter((c) => c && typeof c.name === 'string').map((c) => ({ name: c.name.slice(0, 40), args: c.args && typeof c.args === 'object' ? c.args : {} })), ...(m.general === true ? { general: true } : {}) }));

export async function onRequestPost({ request, env: base, waitUntil }) {
  const b = await bodyOf(request); if (!b) return json({ error: 'body' }, 400);
  const q = String(b.q || '').trim().slice(0, LONG); if (!q) return json({ error: 'q' }, 400);
  const door = await aiDoor(request, base, b.merchant); if (door.error) return json({ error: door.error }, door.status);
  if (!base.AI) return json({ error: 'unbound' }, 503);
  /* Le budget suit la question jusqu'au bout du flux, bien après que la réponse est partie. */
  const env = Object.create(base), state = {}; budgets.set(env, state);
  if (!(await quotaOk(env, door.merchant, 'ask', DAILY_CAPS.ask, { models: [BRAIN], maxTokens: MAX_TOKENS }))) { budgets.delete(env); return json(quotaBody('ask'), 429); }
  const lang = LANGS.includes(b.lang) ? b.lang : 'fr', pipe = new TransformStream(), out = pipe.writable.getWriter(), enc = new TextEncoder(); let gone = false;
  const send = (e) => { if (!gone) out.write(enc.encode(`data: ${JSON.stringify(e)}\n\n`)).catch(() => { gone = true; }); };
  const reserved = (model, p) => estimateNeurons({ models: [model], maxTokens: p.max_tokens });
  const call = (payload) => async (model) => {
    if (gone) throw new Error('parti'); try { return await runAiWithGateway(env, model, payload); } catch (e) { /* Refusé avant de travailler : rien n'est facturé, la réserve est rendue. */ if (e && e.aiInference && Number(e.status || e.statusCode) === 429) await adjustNeurons(env, door.merchant, state.day, -reserved(model, payload)).catch(() => {}); throw e; }
  };
  const work = (async () => {
    try {
      out.write(enc.encode(': kiwi\n\n')).catch(() => { gone = true; });
      const shop = await openShop(env, door.merchant, { buckets: door.buckets }), soft = (p, d) => p.then((x) => x || d, () => d), sure = (p, d) => p.then((x) => x || d);
      /* Les carnets où chercher les noms à cacher : si l'un d'eux ne se lit pas, la question ne part pas, et le navigateur garde sa lecture. */
      const [W, clients, debtors, team, sellers, memo] = await Promise.all([words(shop, {}, lang, door.owner ? {} : { suppliers: false, clients: false, tax: false }).then((r) => r.card), sure(shop.clients(), []), sure(shop.debtorNames(), []), sure(shop.team(), { members: [] }), sure(shop.sellers(), []), door.owner ? soft(shop.memo(), {}) : {}]);
      const notes = (Array.isArray(memo.notes) ? memo.notes : []).map((n) => String((n && n.text) || n || '').slice(0, 200)).filter(Boolean).slice(-8);
      /* Tous ceux qu'il faut cacher : l'équipe, ceux qui sont partis, et les vendeurs que seules les ventes connaissent. */
      const people = { clients: [...clients.map((c) => c.name), ...debtors], team: [...[...team.members, ...(team.left || [])].map((m) => m.name), ...sellers] };
      const settle = async (model, usage, payload) => { const real = spent(model, usage); if (real != null && state.day) await adjustNeurons(env, door.merchant, state.day, real - reserved(model, payload)).catch(() => {}); };
      const past = history(b.history);
      if (b.read === true) {
        const last = past[past.length - 1], prev = last && !last.general && last.calls.length ? last.calls[last.calls.length - 1] : null, prevGeneral = last && last.general && past.length >= 2 && past[past.length - 2].role === 'user' ? past[past.length - 2].text : null; let R = null;
        /* check : { call, focus, said }, la réponse que cette lecture a donnée. Une panne ne la défait pas. */
        const said = b.check && typeof b.check === 'object' && b.check.call && typeof b.check.call.name === 'string' ? b.check : null;
        if (said) { let C = null; try { C = await checking({ shop, W, people, q, prev, call: said.call, focus: said.focus, said: said.said, run: (payload) => call(payload)(BRAIN), settle: (usage, payload) => settle(BRAIN, usage, payload) }); } catch (e) { if (state.denied || /neuron quota|parti/.test(String(e && e.message)) || !busy(e)) throw e; } send({ check: (C && C.calls && b.many !== true && (C.calls.length > 1 || newer(C)) ? { think: true } : C) || { ok: true } }); send({ done: { calls: [], turns: 0 } }); return; }
        try { R = await reading({ shop, W, people, q, prev, prevGeneral, draft: b.draft && typeof b.draft === 'object' ? b.draft : null, run: (payload) => call(payload)(BRAIN), settle: (usage, payload) => settle(BRAIN, usage, payload) }); } catch (e) { if (state.denied || /neuron quota|parti/.test(String(e && e.message)) || !busy(e)) throw e; }
        /* La loi va aux règles vérifiées de Kiwi. Une version déjà installée (l'app iPhone) ne sait ni signaler un conseil général, ni redemander, ni recevoir deux recherches : pour elle, comme avant. */
        if (R && b.many !== true && newer(R)) R = { think: true };
        if (R && (R.law || (R.general || R.unclear) && b.general !== true || R.calls && R.calls.length > 1 && !R.decided && b.many !== true)) R = { think: true };
        send({ read: R }); if (b.keep === true || (R && (R.calls || R.unclear || R.ok))) { send({ done: { calls: (R && R.calls) || [], turns: 0 } }); return; }
        if (R && R.general && !legal(q)) { const G = await general({ people, lang, q, history: past, run: (model, payload) => race(call(payload), model), emit: send, settle, model: BRAIN }); if (G.text) return; }
      }
      const guess = b.guess && Array.isArray(b.guess.calls) ? { calls: b.guess.calls.slice(0, 3).filter((c) => c && typeof c.name === 'string') } : null;
      await converse({
        shop, W, people, owner: door.owner, lang, q, history: past, guess, notes, emit: send,
        look: (name, args) => lookup(shop, name, args, lang, door), run: (model, payload) => race(call(payload), model), settle,
      });
    } catch (e) {
      if (!gone) { if (!/neuron quota|parti/.test(String(e && e.message))) console.error('kiwi-ai chat', e && e.message); send({ error: state.denied || /neuron quota/.test(String(e && e.message)) ? 'quota' : busy(e) ? 'busy' : 'failed' }); }
    } finally { budgets.delete(env); out.close().catch(() => {}); }
  })();
  if (waitUntil) waitUntil(work);
  return new Response(pipe.readable, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}
