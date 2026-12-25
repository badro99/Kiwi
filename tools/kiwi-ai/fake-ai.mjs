/* Kiwi AI · un faux Workers AI, pour les essais et les photos : aucun neurone dépensé.
 *   fake({ calls: [['sales', { period: 'today' }]] }, { text: 'Bonne journée.' }) : chaque appel joue la ligne suivante.
 *   slow : le silence avant de parler ; pace : le temps entre deux morceaux ; throw : le statut du refus. */
export const enc = new TextEncoder(), USAGE = { prompt_tokens: 5000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 4000 } };
export const sse = (l, ms = 0, pace = 0) => new ReadableStream({ async start(c) { const nap = (t) => new Promise((r) => setTimeout(r, t)); if (ms) await nap(ms); try { for (const x of l) { c.enqueue(enc.encode(x)); if (pace) await nap(pace); } c.close(); } catch (_) { /* le lecteur est parti */ } } });
export const line = (o) => `data: ${JSON.stringify(o)}\n\n`;
export function speak(step) {
  const out = []; for (const p of (step.text || '').match(/[\s\S]{1,7}/g) || []) out.push(line({ choices: [{ delta: { content: p } }] }));
  (step.calls || []).forEach(([name, args], index) => { const s = typeof args === 'string' ? args : JSON.stringify(args), h = s.length >> 1; out.push(line({ choices: [{ delta: { tool_calls: [{ index, id: 'c' + index, function: { name, arguments: s.slice(0, h) } }] } }] }), line({ choices: [{ delta: { tool_calls: [{ index, function: { arguments: s.slice(h) } }] } }] })); });
  /* Un flux coupé n'importe où, y compris au milieu d'une ligne. */
  const all = [...out, line({ choices: [{ delta: {}, finish_reason: step.calls ? 'tool_calls' : 'stop' }] }), line({ choices: [], usage: USAGE }), 'data: [DONE]\n\n'].join(''); return sse(all.match(/[\s\S]{1,41}/g), step.slow, step.pace);
}
export const fake = (...steps) => { const f = { sent: [], models: [], run: async (model, payload) => { f.models.push(model); f.sent.push(JSON.parse(JSON.stringify(payload))); const s = steps[Math.min(f.sent.length, steps.length) - 1]; if (s.throw) { const e = new Error(s.why || 'refus'); e.status = s.throw; throw e; } return speak(s); } }; return f; };
