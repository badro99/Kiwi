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

/* Une photo lue par l'IA : { papers, turn }, ou { error }. Un refus dans l'app iPhone arrive en NotAllowedError. */
export async function readBill(o, body, signal) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 70000), off = () => ctl.abort(); signal.addEventListener('abort', off);
  try { const r = await (o.fetch || fetch)('/api/ai/bill', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: o.merchant, ...body }), signal: ctl.signal }), j = await r.json().catch(() => ({})); return r.ok && Array.isArray(j.papers) ? j : { error: r.status === 429 ? 'quota' : r.status === 422 ? 'unreadable' : r.status === 503 ? 'busy' : 'failed' }; }
  catch (e) { return { error: e && e.name === 'NotAllowedError' ? 'refused' : typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : ctl.signal.aborted ? 'busy' : 'failed' }; } finally { clearTimeout(timer); signal.removeEventListener('abort', off); }
}
/* La photo d'une dépense déjà enregistrée : envoyée, puis attachée. Annulée entre-temps, elle repart. */
export async function sendPhoto(o, id, url) {
  const at = `/api/expenses/receipt?merchant=${encodeURIComponent(o.merchant)}&id=${encodeURIComponent(id)}`, go = (init) => (o.fetch || fetch)(at, { credentials: 'same-origin', ...init });
  try {
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)), r = await go({ method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: bytes }); if (!r.ok) return false;
    const s = await saveOne(o, { op: 'photo', id }); if (s.error === 'gone') await go({ method: 'DELETE' }); return s.ok;
  } catch (_) { return false; }
}

/* Une voix écrite par Whisper : { text }, ou { error }. */
export async function writeDown(o, blob, signal) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 45000), off = () => ctl.abort(); signal.addEventListener('abort', off);
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
    const r = await (o.fetch || fetch)('/api/ai/voice', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: o.merchant, audio: btoa(bin) }), signal: ctl.signal }), j = await r.json().catch(() => ({})); return r.ok && j.ok ? { text: j.text } : { error: r.status === 429 ? 'quota' : 'failed' };
  } catch (e) { return { error: e && e.name === 'NotAllowedError' ? 'refused' : typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed' }; } finally { clearTimeout(timer); signal.removeEventListener('abort', off); }
}

/* Une question à l'IA. on(événement) reçoit { step } { text } { reset } { card } { done } { error }. Dans l'app iPhone,
 * la feuille de consentement s'ouvre d'elle-même sur ce chemin (app/src/native-privacy.js) ; un refus arrive en NotAllowedError. */
export async function streamChat(o, body, on, signal) {
  const r = await (o.fetch || fetch)('/api/ai/chat', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: o.merchant, ...body }), signal });
  if (!r.ok) { on({ error: r.status === 429 ? 'quota' : r.status === 503 ? 'busy' : 'failed' }); return; }
  let buf = ''; const line = (l) => { if (!l.startsWith('data:')) return; let e; try { e = JSON.parse(l.slice(5)); } catch (_) { return; } on(e); }, take = (t) => { buf += t; let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } };
  if (!r.body || !r.body.getReader) { take(await r.text() + '\n'); return; }
  const rd = r.body.getReader(), dec = new TextDecoder(); for (;;) { const { value, done } = await rd.read(); if (done) break; take(dec.decode(value, { stream: true })); } take('\n');
}
