/* Kiwi AI · parler au serveur. Plusieurs recherches dans un seul appel ; une panne revient comme une
 * réponse ({ ask: 'failed' }), jamais comme un écran blanc. */
export async function callTools(o, calls, lang) {
  const all = (ask) => calls.map(() => ({ ask }));
  try {
    const r = await (o.fetch || fetch)('/api/agent/tool', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: o.merchant, lang, calls }) });
    if (!r.ok) return all(r.status === 403 ? 'owner-only' : 'failed'); const j = await r.json(); return j && Array.isArray(j.results) ? calls.map((_, i) => j.results[i] || { ask: 'failed' }) : all('failed');
  } catch (_) { return all(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed'); }
}
