/* Kiwi AI · le cerveau : une question que les règles n'ont pas comprise.
 *
 * Le modèle choisit des recherches, le serveur les lance, le modèle écrit la réponse ; quatre tours au
 * plus. Le calcul reste au code : les recherches additionnent, `calc` compte, et une phrase dont un
 * chiffre n'est nulle part ne s'affiche pas (_figures.js). Les noms des gens partent en codes (_mask.js).
 *
 *   await converse({ shop, W, people, owner, lang, q, history, guess, notes, look, run, emit })
 *     look(name, args)           → { facts, card, args } ou { ask, info }, déjà passé par la porte
 *     run(model, payload)        → le flux SSE de Workers AI, ou { stream, model } quand l'autre modèle a répondu
 *     settle(model, usage, sent) → le vrai coût, une fois l'appel fini
 *     emit(événement)            → { step } { text } { reset } { card } { done }  */
import { schemas, cleanArgs, TOOLS } from '../../../assets/kiwi-ai/core/tools.mjs';
import { compose } from '../../../assets/kiwi-ai/core/brain.mjs';
import { DEEPSEEK_FLASH, GEMMA_VISION } from '../ai/_models.js';
import { RULES, shopNote } from './_prompt.js';
import { makeMask } from './_mask.js';
import { makeKnown, unsupported, sentences } from './_figures.js';

export const BRAIN = DEEPSEEK_FLASH, SPARE = GEMMA_VISION, MAX_TOKENS = 900;
const TURNS = 4, LOOKUPS = 8, FACTS = 2600, PAST = 6, CARDS = 2, SETTINGS = 400;
/* Neurones par million de jetons : entrée, entrée déjà en mémoire, sortie (page des prix de Workers AI, 23 déc. 2026). */
const RATES = { [DEEPSEEK_FLASH]: [27273, 545, 109091], [GEMMA_VISION]: [9091, 9091, 27273] };
export function spent(model, u) { const r = RATES[model]; if (!r || !u) return null; const cached = (u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens) || 0; return Math.ceil((Math.max(0, (u.prompt_tokens || 0) - cached) * r[0] + cached * r[1] + (u.completion_tokens || 0) * r[2]) / 1e6); }

/* Trop de demandes à la minute, ou le modèle occupé : l'autre répond. Le budget du jour atteint, lui, arrête tout. */
export const busy = (e) => { if (!e || /neuron quota/.test(String(e.message))) return false; const s = Number(e.status || e.statusCode); return s === 429 || s === 408 || s >= 500 || /rate.?limit|too many|capacity|overload|timeout|timed out|3040|3036|deprecated|no such model|network|fetch failed/i.test(String(e.message || e)); };

/* Le flux du modèle : du texte, des recherches demandées, et ce que ça a coûté. */
export async function read(stream, onText) {
  const dec = new TextDecoder(), calls = []; let buf = '', text = '', usage = null, finish = null;
  const line = (l) => {
    if (!l.startsWith('data:')) return; const s = l.slice(5).trim(); if (!s || s === '[DONE]') return; let j; try { j = JSON.parse(s); } catch (_) { return; }
    if (j.usage) usage = j.usage; const c = j.choices && j.choices[0], d = (c && (c.delta || c.message)) || (typeof j.response === 'string' ? { content: j.response } : null); if (c && c.finish_reason) finish = c.finish_reason; if (!d) return;
    for (const t of d.tool_calls || []) { const i = t.index ?? calls.length, f = t.function || t; const x = calls[i] = calls[i] || { id: '', name: '', args: '' }; if (t.id) x.id = t.id; if (f.name && !x.name) x.name = f.name; if (f.arguments != null) x.args += typeof f.arguments === 'string' ? f.arguments : JSON.stringify(f.arguments); }
    if (typeof d.content === 'string' && d.content) { text += d.content; if (onText) onText(d.content, calls.length > 0); }
  };
  const reader = stream.getReader();
  for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } }
  if (buf.trim()) line(buf.trim());
  return { text, calls: calls.filter((c) => c && c.name), usage, finish };
}

/* Les faits d'une recherche, assez courts pour le modèle : dix lignes au plus, sinon cinq. */
export function shorten(facts, max = FACTS) {
  for (const n of [12, 8, 5, 3]) { const s = JSON.stringify(facts, (k, v) => (Array.isArray(v) && v.length > n ? [...v.slice(0, n), `… ${v.length - n} more`] : v)); if (s.length <= max) return s; }
  return JSON.stringify(facts).slice(0, max);
}
const KEEP = new Set(['propose', 'message', 'file', 'open']);
const CLAIM = /\b(?:j['’]ai (?:bien )?(?:chang|modifi|envoy|appliqu|enregistr|suppr|déclar)|i(?:['’]ve| have) (?:changed|updated|sent|applied|saved|removed|filed))/i;

export async function converse(/** @type {any} */ { shop, W, people = {}, owner = true, lang = 'fr', q, history = [], guess = null, notes = [], look, run, settle = () => {}, emit = () => {}, model = BRAIN }) {
  const mask = makeMask(people), known = makeKnown(), results = [];
  /* Les réglages d'une recherche, écrits pour le modèle : sans un nom, et jamais plus longs que ça. */
  const sealed = (c) => JSON.stringify(mask.args(cleanArgs(c.name, c.args), (TOOLS[c.name] || {}).p)).slice(0, SETTINGS);
  /* Ce que l'écran a deviné dit de quel Karim on parle : lu en premier. */
  if (guess && guess.calls) guess.calls.slice(0, 3).forEach(sealed); const ask = mask.question(q);
  const past = history.slice(-PAST).filter((m) => m && m.text).map((m) => ({ role: m.role === 'kiwi' ? 'assistant' : 'user', content: (m.role === 'kiwi' ? mask.facts(String(m.text)) : mask.question(m.text)).slice(0, 700) + (m.calls && m.calls.length ? `\n(looked up: ${m.calls.filter((c) => Object.prototype.hasOwnProperty.call(TOOLS, c.name)).slice(0, 3).map((c) => c.name + ' ' + sealed(c)).join('; ')})` : '') }));
  known.owner(q); known.put(shop.today); known.put(shop.hour); for (const m of history.slice(-PAST)) known[m.role === 'kiwi' ? 'put' : 'owner'](String(m.text || '')); for (const n of notes) known.put(n);
  const messages = [{ role: 'system', content: RULES }, ...past, { role: 'user', content: `${shopNote(shop, W, { lang, owner, notes: notes.map((n) => mask.question(n)) })}\n\nMESSAGE: ${ask}` }];

  async function search(calls) {
    const L = calls.filter((c) => Object.prototype.hasOwnProperty.call(TOOLS, c.name)).slice(0, Math.max(0, LOOKUPS - results.length));
    const got = await Promise.all(L.map(async (c) => {
      const args = mask.back(cleanArgs(c.name, c.args)), key = c.name + JSON.stringify(args), old = results.find((r) => r.key === key); if (old) return { ...old, again: true };
      let r; const odd = c.name === 'calc' ? known.strangers(String(args.expression || '')) : []; if (odd.length) r = { ask: 'number-from-nowhere', info: { numbers: odd, say: 'use figures from the results' } }; else try { r = await look(c.name, args); } catch (_) { r = { ask: 'failed' }; } return { key, name: c.name, args: r.args || args, r };
    }));
    got.forEach((g, i) => { if (!g.again) results.push(g); if (g.name !== 'calc') known.put(g.args); known.put(g.r.facts); known.put(g.r.info); L[i].out = g; });
    if (L.length) {
      messages.push({ role: 'assistant', content: '', tool_calls: L.map((c, i) => ({ id: c.id || `k${results.length}_${i}`, type: 'function', function: { name: c.name, arguments: sealed(c) } })) });
      L.forEach((c, i) => messages.push({ role: 'tool', tool_call_id: c.id || `k${results.length}_${i}`, name: c.name, content: shorten(mask.facts(c.out.r.ask ? { ask: c.out.r.ask, info: c.out.r.info } : c.out.r.facts || {})) }));
    }
    return L;
  }
  /* Ce que les règles ont compris à moitié : cherché d'avance, le modèle peut répondre du premier coup. */
  const early = guess && guess.calls && guess.calls.length ? guess.calls.slice(0, 3).map((c, i) => ({ id: 'g' + i, name: String(c.name || ''), args: JSON.stringify(c.args || {}) })) : [];
  if (early.length) { early.forEach((c) => emit({ step: c.name })); await search(early); }

  let shown = '', dropped = [], used = null, turn = 0, limit = TURNS, fixed = false, spareTurn = false; const cut = [];
  for (; turn < limit; turn++) {
    const final = turn === limit - 1; let wait = '', said = '', /** @type {any} */ held = results.length ? null : [], mute = false, markup = false;
    /* Une phrase prête : ses chiffres sont-ils connus ? La première compte plus que les autres : sans elle, la réponse n'a pas de tête, alors on se tait et on fait réécrire. */
    const put = (piece) => {
      if (/<\/?\s?｜|DSML/.test(piece)) { markup = true; return; } const bad = unsupported(mask.show(piece), known);
      if (bad.length || CLAIM.test(piece)) { dropped.push(...(bad.length ? bad : ['claim'])); cut.push({ bad, piece: piece.trim() }); if (!said && bad.length && !fixed) mute = true; return; }
      if (mute) return; let t = mask.show(piece); if (!said) t = t.trimStart(); else if (/\n\s*$/.test(said)) t = t.replace(/^[ \t]+/, ''); if (/\n\s*\n\s*$/.test(said) || !said) t = t.replace(/^\s*\n/, ''); if (!t) return; said += t; emit({ text: t });
    };
    /* Tant que rien n'a été cherché, la première phrase peut n'être qu'une annonce (« je regarde vos chiffres ») : elle attend la suivante. */
    const hold = (piece) => { if (!held) return put(piece); held.push(piece); if (held.join('').trim().length > 160) { const l = held; held = null; l.forEach(put); } };
    const onText = (t) => { wait += t; const s = sentences(wait); wait = s.rest; s.ready.forEach(hold); };
    if (final) messages.push({ role: 'user', content: 'No more lookups. Write the answer now, from the results above only.' });
    const payload = { messages, tools: schemas(), tool_choice: final ? 'none' : 'auto', stream: true, stream_options: { include_usage: true }, max_tokens: MAX_TOKENS, temperature: 0.3, top_p: 0.9, chat_template_kwargs: { thinking: false } };
    let r; try { const got = await run(model, payload); used = got.model || model; r = await read(got.stream || got, onText); } catch (e) { if (model !== SPARE && busy(e)) { model = SPARE; turn--; if (final) messages.pop(); if (said) emit({ reset: 1 }); continue; } throw e; }
    await settle(used, r.usage, payload);
    if (r.calls.length && !final) {
      if (said) emit({ reset: 1 });
      r.calls.forEach((c) => emit({ step: c.name })); const L = await search(r.calls); if (L.length) continue;
    }
    if (held) { const l = held; held = null; l.forEach(put); } if (wait.trim()) put(wait);
    shown = said;
    /* La tête de la réponse, ou presque tout, a été retirée : une seule chance de réécrire, avec ce qui manque. */
    if (dropped.length && !fixed && (mute || said.trim().length < 40)) { fixed = true; limit = Math.max(limit, turn + 3); if (said) emit({ reset: 1 }); messages.push({ role: 'assistant', content: r.text.slice(0, 1500) }, { role: 'user', content: `These figures are in no result: ${[...new Set(dropped)].slice(0, 6).join(', ')}. Call calc if you need them, then write the whole answer again with figures from the results only.` }); dropped = []; continue; }
    /* Il voulait encore chercher au lieu d'écrire : un dernier tour, une seule fois. */
    if (markup && !said.trim() && !spareTurn) { spareTurn = true; limit = turn + 2; continue; }
    break;
  }
  const good = results.filter((g) => !g.r.ask), useful = good.length ? good : results;
  if (!shown.trim()) { shown = [...new Set(useful.slice(0, 2).map((g) => compose(g.name, g.r, lang)).filter(Boolean))].join('\n\n'); if (shown) emit({ text: shown }); }
  /* Les fiches : ce qui s'applique d'un geste d'abord, puis les deux dernières recherches utiles. */
  const act = good.filter((g) => g.r.card && KEEP.has(g.r.card.type)), rest = good.filter((g) => g.r.card && !KEEP.has(g.r.card.type) && !(early.length && good.length > early.length && early.some((c) => c.out === g))), cards = [...act, ...rest.slice(-CARDS)];
  for (const g of cards) emit({ card: g.r.card, name: g.name, args: g.args, facts: g.r.facts });
  const done = { calls: results.map((g) => ({ name: g.name, args: g.args })), turns: turn + 1, dropped: dropped.length, model: used === SPARE ? 'spare' : 'main' }; emit({ done });
  return { text: shown, cards: cards.map((g) => g.r.card), parts: results, cut, ...done };
}
