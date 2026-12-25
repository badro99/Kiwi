/* Kiwi AI · parler au serveur. Plusieurs recherches dans un seul appel ; une panne revient comme une
 * réponse ({ ask: 'failed' }), jamais comme un écran blanc. */
export async function callTools(o, calls, lang) {
  const all = (ask) => calls.map(() => ({ ask }));
  try {
    const r = await (o.fetch || fetch)('/api/agent/tool', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: o.merchant, lang, calls }) });
    if (!r.ok) return all(r.status === 403 ? 'owner-only' : 'failed'); const j = await r.json(); if (j && typeof j.owner === 'boolean') o.owner = j.owner; return j && Array.isArray(j.results) ? calls.map((_, i) => j.results[i] || { ask: 'failed' }) : all('failed');
  } catch (_) { return all(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed'); }
}

/* Ce que le patron a validé : { ok, status, error, … }. Jamais l'IA. */
export async function saveOne(o, body) {
  try { const r = await (o.fetch || fetch)('/api/agent/save', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: o.merchant, ...body }) }), j = await r.json().catch(() => ({})); return { ...j, ok: r.ok && j.ok === true, status: r.status, error: r.ok && j.ok ? null : j.error || 'failed' }; }
  catch (_) { return { ok: false, status: 0, error: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed' }; }
}

/* La photo d'une facture, pour le dossier du comptable (functions/api/expenses/receipt.js, au patron seul). */
export async function photoOf(o, id) {
  const r = await (o.fetch || fetch)(`/api/expenses/receipt?merchant=${encodeURIComponent(o.merchant)}&id=${encodeURIComponent(id)}`, { credentials: 'same-origin' }); if (!r.ok) return null;
  return { type: String(r.headers.get('content-type') || '').split(';')[0], bytes: new Uint8Array(await r.arrayBuffer()) };
}

/* La seule porte vers l'IA. on(événement) reçoit { step } { text } { reset } { card } { done } { error }. Dans l'app iPhone,
 * la feuille de consentement s'ouvre d'elle-même sur ce chemin (app/src/native-privacy.js) ; un refus arrive en NotAllowedError. */
export async function streamChat(o, body, on, signal) {
  const r = await (o.fetch || fetch)('/api/ai/chat', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: o.merchant, ...body }), signal });
  if (!r.ok) { on({ error: r.status === 429 ? 'quota' : r.status === 503 ? 'busy' : 'failed' }); return; }
  let buf = ''; const line = (l) => { if (!l.startsWith('data:')) return; let e; try { e = JSON.parse(l.slice(5)); } catch (_) { return; } on(e); }, take = (t) => { buf += t; let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } };
  if (!r.body || !r.body.getReader) { take(await r.text() + '\n'); return; }
  const rd = r.body.getReader(), dec = new TextDecoder(); for (;;) { const { value, done } = await rd.read(); if (done) break; take(dec.decode(value, { stream: true })); } take('\n');
}
