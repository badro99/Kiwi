// What a new merchant told the setup (assets/setup/studio-app.js): trade, size,
// how they work, team roles, what they used before, whether they want help with
// the import, how they heard of Kiwi. Stored on the ACCOUNT (store_docs row
// 'account:<id>' / 'signup-profile'), never on the till: no /api/store route serves
// it, only the operator console reads it (api/admin/clients.js). No names, no codes.
import { activeAccountSession, json } from '../../auth/_lib.js';

const FEATURE = 'signup-profile';
const str = (v, n) => (typeof v === 'string' ? v.replace(/[<>]/g, '').trim().slice(0, n) : '');
const num = (v, max) => (Number.isFinite(+v) && +v >= 0 ? Math.min(Math.round(+v * 100) / 100, max) : 0);
const words = (v, n, each) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, n).map((x) => str(x, each)).filter(Boolean) : []);

export function cleanProfile(raw) {
  const answers = {};
  if (raw && raw.answers && typeof raw.answers === 'object' && !Array.isArray(raw.answers)) {
    for (const [k, v] of Object.entries(raw.answers).slice(0, 12)) {
      if (!/^[a-zA-Z]{1,20}$/.test(k)) continue;
      if (typeof v === 'number') answers[k] = num(v, 10000);
      else if (typeof v === 'string') answers[k] = str(v, 20);
      else if (Array.isArray(v)) answers[k] = words(v, 6, 20);
    }
  }
  const files = raw && raw.files && typeof raw.files === 'object' ? { catalog: str(raw.files.catalog, 120), history: num(raw.files.history, 50) } : { catalog: '', history: 0 };
  return {
    trade: str(raw && raw.trade, 30),
    city: str(raw && raw.city, 60),
    venueCount: num(raw && raw.venueCount, 500),
    teamSize: num(raw && raw.teamSize, 1000),
    roles: words(raw && raw.roles, 40, 30),
    goals: words(raw && raw.goals, 10, 20),
    dailyGoal: num(raw && raw.dailyGoal, 1e9),
    answers,
    before: ['none', 'cahier', 'excel', 'caisse'].includes(raw && raw.before) ? raw.before : '',
    tillName: str(raw && raw.tillName, 60),
    importHelp: !!(raw && raw.importHelp === true),
    heard: str(raw && raw.heard, 20),
    files,
    lang: ['fr', 'en', 'ar'].includes(raw && raw.lang) ? raw.lang : 'fr',
  };
}

export async function onRequest({ request, env }) {
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'unavailable' }, 503);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin && !['capacitor://localhost', 'ionic://localhost', 'https://localhost', 'http://localhost'].includes(origin)) return json({ error: 'origin' }, 403);
  const session = await activeAccountSession(request, env);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const key = 'account:' + session.aid;
  try {
    if (request.method === 'GET') {
      const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(key, FEATURE).first();
      return json({ profile: row ? JSON.parse(row.data) : null });
    }
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    const text = await request.text();
    if (text.length > 8192) return json({ error: 'size' }, 413);
    let raw;
    try { raw = JSON.parse(text); } catch (_) { return json({ error: 'format' }, 400); }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return json({ error: 'format' }, 400);
    const clean = { ...cleanProfile(raw), ts: Date.now() };
    await env.DB.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,1,?) ON CONFLICT(merchant,feature) DO UPDATE SET data=excluded.data,rev=store_docs.rev+1,updated_ts=excluded.updated_ts').bind(key, FEATURE, JSON.stringify(clean), Date.now()).run();
    return json({ ok: true });
  } catch (_) { return json({ error: 'unavailable' }, 503); }
}
