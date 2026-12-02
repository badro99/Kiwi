/* /api/day-reports · l'archive des rapports journaliers, une ligne par
 * journée commerciale (table day_reports, migration 0043, scorecard 91).
 *
 * Le classeur `dayreports` de store_docs reste la copie de travail que les
 * appareils se partagent ; il est borné (370 journées, 1,5 Mo, voir
 * pruneToBudget dans assets/day-report.js) et, passé le budget, la caisse
 * retire le détail des vieilles journées puis les journées elles-mêmes. Ici,
 * chaque journée est gardée entière, sans limite de durée :
 *
 *   POST { merchant, days: { 'AAAA-MM-JJ': rapport } }   31 journées au plus
 *        → { ok, saved: [jour], kept: [jour], refused: [{ day, why }] }
 *        Une copie qui perd une clôture (dayreportHistoryLost, la règle du
 *        document) ou qui n'a plus le détail que l'archive a (detailTrimmed)
 *        laisse l'archive telle quelle : `kept`.
 *   GET  ?merchant=&day=AAAA-MM-JJ        → { ok, day, report, updatedTs }
 *   GET  ?merchant=[&from=&to=]           → { ok, days: [{ day, closedCount, updatedTs, size }] }
 *        Le premier index d'un magasin reprend les journées de son document
 *        (rattrapage), sans jamais en remplacer une déjà archivée.
 *
 * Mêmes portes que le document : la caisse appairée du magasin, ou une session
 * au palier gérant (docBelowTier 'dayreports') ; écriture refusée à un magasin
 * suspendu (tenantFor strict). Sans la migration : 503 not-migrated, et la
 * caisse garde le document seul, comme avant. */
import { json } from '../auth/_lib.js';
import { tenantFor } from './_private.js';
import { docBelowTier } from './_store-tier.js';
import { dayreportHistoryLost } from './_dayreport-history.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 31;
const MAX_DAY_CHARS = 400000;
const MAX_BODY = 4 * 1024 * 1024;
/* Plafond de lignes par magasin : plus de dix ans de journées. */
export const MAX_ROWS = 4000;
const FIRST_DAY = '2020-01-01';
const missingTable = (e) => /no such table/i.test(String(e && e.message || e));
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
/* Une vraie date du calendrier, de 2020 à demain (une caisse en avance sur UTC
 * près de minuit) : ni 30 février, ni journée inventée des années plus tard. */
const realDay = (day) => {
  if (!DAY.test(day)) return false;
  const [y, m, d] = day.split('-').map(Number);
  return isoDay(Date.UTC(y, m - 1, d)) === day && day >= FIRST_DAY && day <= isoDay(Date.now() + 86400000);
};

async function door(request, env, merchant, write) {
  if (!merchant) return json({ error: 'merchant-required' }, 400);
  const who = await tenantFor(request, env, merchant, write ? { strict: true } : undefined);
  if (who !== merchant || await docBelowTier(request, env, merchant, 'dayreports')) return json({ error: 'forbidden-merchant' }, 403);
  return null;
}
const closedOf = (r) => Math.max(0, Math.round(Number(r && r.closedCount) || 0));

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'not-configured' }, 503);
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: 'too-large' }, 413);
  let body; try { body = JSON.parse(text); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const merchant = String((body && body.merchant) || '').slice(0, 64).trim();
  const shut = await door(request, env, merchant, true);
  if (shut) return shut;
  const days = body && body.days && typeof body.days === 'object' && !Array.isArray(body.days) ? body.days : null;
  if (!days) return json({ error: 'days-required' }, 400);
  const keys = Object.keys(days);
  if (keys.length > MAX_DAYS) return json({ error: 'too-many-days', max: MAX_DAYS }, 413);
  const saved = [], kept = [], refused = [], now = Date.now();
  try {
    for (const day of keys) {
      const report = days[day];
      if (!realDay(day)) { refused.push({ day, why: 'bad-day' }); continue; }
      if (!report || typeof report !== 'object' || Array.isArray(report)) { refused.push({ day, why: 'bad-report' }); continue; }
      const data = JSON.stringify(report);
      if (data.length > MAX_DAY_CHARS) { refused.push({ day, why: 'too-large' }); continue; }
      const row = await env.DB.prepare('SELECT data FROM day_reports WHERE merchant = ? AND day = ?').bind(merchant, day).first();
      if (row) {
        if (row.data === data) { saved.push(day); continue; }
        let old = null; try { old = JSON.parse(row.data); } catch (_) { old = null; }
        if (old && ((report.detailTrimmed && !old.detailTrimmed) || dayreportHistoryLost({ days: { [day]: old } }, { days: { [day]: report } }))) { kept.push(day); continue; }
        /* Une journée clôturée ne change qu'avec une nouvelle clôture : le Z
         * archivé ne se réécrit pas après coup. */
        if (old && closedOf(old) > 0 && closedOf(report) <= closedOf(old)) { kept.push(day); continue; }
      } else {
        const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM day_reports WHERE merchant = ?').bind(merchant).first();
        if (Number(n && n.n) >= MAX_ROWS) { refused.push({ day, why: 'archive-full' }); continue; }
      }
      await env.DB.prepare(
        `INSERT INTO day_reports (merchant, day, data, closed_count, updated_ts) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(merchant, day) DO UPDATE SET data = excluded.data, closed_count = excluded.closed_count, updated_ts = excluded.updated_ts`
      ).bind(merchant, day, data, closedOf(report), now).run();
      saved.push(day);
    }
  } catch (e) {
    if (missingTable(e)) return json({ error: 'not-migrated' }, 503);
    throw e;
  }
  return json({ ok: true, saved, kept, refused });
}

/* Rattrapage : les journées du document qui ne sont pas encore archivées. */
async function catchUp(env, merchant) {
  const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'dayreports'").bind(merchant).first();
  let doc = null; try { doc = row ? JSON.parse(row.data) : null; } catch (_) { doc = null; }
  const days = doc && doc.days && typeof doc.days === 'object' ? doc.days : {};
  const now = Date.now();
  for (const [day, report] of Object.entries(days)) {
    if (!realDay(day) || !report || typeof report !== 'object') continue;
    const data = JSON.stringify(report);
    if (data.length > MAX_DAY_CHARS) continue;
    await env.DB.prepare('INSERT OR IGNORE INTO day_reports (merchant, day, data, closed_count, updated_ts) VALUES (?, ?, ?, ?, ?)')
      .bind(merchant, day, data, closedOf(report), now).run();
  }
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'not-configured' }, 503);
  const url = new URL(request.url);
  const merchant = String(url.searchParams.get('merchant') || '').slice(0, 64).trim();
  const shut = await door(request, env, merchant, false);
  if (shut) return shut;
  const day = String(url.searchParams.get('day') || '');
  try {
    if (day) {
      if (!DAY.test(day)) return json({ error: 'bad-day' }, 400);
      const row = await env.DB.prepare('SELECT data, updated_ts FROM day_reports WHERE merchant = ? AND day = ?').bind(merchant, day).first();
      if (!row) return json({ error: 'not-found' }, 404);
      return json({ ok: true, day, report: JSON.parse(row.data), updatedTs: Number(row.updated_ts) || 0 });
    }
    const any = await env.DB.prepare('SELECT 1 AS x FROM day_reports WHERE merchant = ? LIMIT 1').bind(merchant).first();
    if (!any) await catchUp(env, merchant);
    const from = DAY.test(url.searchParams.get('from') || '') ? url.searchParams.get('from') : '0000-00-00';
    const to = DAY.test(url.searchParams.get('to') || '') ? url.searchParams.get('to') : '9999-12-31';
    const rows = (await env.DB.prepare(
      'SELECT day, closed_count, updated_ts, LENGTH(data) AS size FROM day_reports WHERE merchant = ? AND day >= ? AND day <= ? ORDER BY day LIMIT 2000'
    ).bind(merchant, from, to).all()).results || [];
    return json({ ok: true, days: rows.map((r) => ({ day: r.day, closedCount: Number(r.closed_count) || 0, updatedTs: Number(r.updated_ts) || 0, size: Number(r.size) || 0 })) });
  } catch (e) {
    if (missingTable(e)) return json({ error: 'not-migrated' }, 503);
    throw e;
  }
}
