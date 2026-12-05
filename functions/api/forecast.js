// GET /api/forecast?merchant=<slug> · « À préparer demain ».
//
//   { ok: true, kind: 'restaurant'|'retail', ready: true, day, to, H, model,
//     items: [{ name, qty, lo, hi, tier }], calendar, notes, bench }
//   { ok: true, kind, ready: false, reason: 'history'|'no-model', bench }
//   { ok: true, kind: 'none' }   un hôtel, un pressing : rien à préparer
//
// Une journée par jour, pas un appel par écran : la prévision est rangée dans
// store_docs (feature 'sales-forecast') et resservie telle quelle jusqu'à la
// journée commerciale suivante (bascule de 5 h). Le premier écran qui l'ouvre
// après la bascule la recalcule ; c'est la « tâche de nuit », sans cron ni
// secret. Le banc d'essai (le modèle bat-il la référence sur les ventes du
// commerce ?) se refait chaque semaine.
//
// Tout tourne ici, en JavaScript pur (_sales-forecast.js) : aucune IA payante,
// aucun service tiers, les ventes ne quittent pas Cloudflare. Un commerce dont
// aucun modèle ne bat la référence naïve d'une marge nette ne reçoit PAS de
// prévision : la réponse le dit, avec les chiffres (tools/sales-forecast-bench.mjs
// donne les mêmes hors ligne).

import { json } from '../auth/_lib.js';
import { tenantFor } from './_private.js';
import { businessDate, businessBoundary, addBusinessDays, merchantZone, merchantCutoff } from './_business-day.js';
import { buildSeries, evaluate, forecast, PROFILES, calendarFeatures } from './_sales-forecast.js';
import { nextRamadan, holidayOf } from './_forecast-calendar.js';

export const FEATURE = 'sales-forecast';
export const VERSION = 1;
const HISTORY_DAYS = 150;
const BENCH_EVERY_DAYS = 7;
const BENCH_ORIGINS = 56;
const SHOWN = 20;
const MAX_ROWS = 60000;       // ~400 tickets par jour sur 150 jours ; au-delà, les plus récents
const CLAIM_MS = 120000;      // un calcul en cours tient la place deux minutes au plus

const RESTAURANT = /restau|caf|snack|fast|traiteur|boulang|patiss|glac|pizz|burger|tacos|sushi|food|bar|brasserie|salon de th/i;
const NONE = /hotel|hôtel|riad|pressing|spa|coiff|salon|clinique|garage/i;

export function kindOf(type, channels) {
  const t = String(type || '');
  if (NONE.test(t) && !/salon de th/i.test(t)) return 'none';
  if (RESTAURANT.test(t)) return 'restaurant';
  if (t) return 'retail';
  // Sans type déclaré, les canaux de vente parlent : une salle ou de l'emporté, c'est une cuisine.
  return (channels || []).some((c) => /dining|takeaway|surplace|glovo|yassir|livraison/.test(String(c || ''))) ? 'restaurant' : 'retail';
}

/* Ce que la carte doit dire du jour prévu, en codes : le client traduit. */
export function notesFor(day, history) {
  const notes = [];
  const c = calendarFeatures(day);
  const seen = (pred) => history.filter(pred).length;
  if (c.holidayKind) notes.push('holiday:' + c.holidayKind + (seen((d) => holidayOf(d)) < 2 ? ':new' : ''));
  else if (c.eve) notes.push('eve:' + holidayOf(addBusinessDays(day, 1)));
  if (c.ramadan) notes.push(seen((d) => calendarFeatures(d).ramadan) < 7 ? 'ramadan:new' : 'ramadan');
  else {
    const r = nextRamadan(day);
    if (r && r.inDays > 0 && r.inDays <= 14) notes.push('ramadan-soon:' + r.inDays);
  }
  if (c.school) notes.push('school');
  if (c.payday) notes.push('payday');
  if (c.friday) notes.push('friday');
  return notes;
}

function benchView(sum) {
  if (!sum) return null;
  const w = (m, k = 'all') => (sum.models[m] && sum.models[m][k] && sum.models[m][k].wape != null ? Math.round(sum.models[m][k].wape * 1000) / 1000 : null);
  const pick = sum.pick || 'gbt';
  return { days: sum.days, from: sum.from, to: sum.to, pick: sum.pick,
    wape: { naive: w('naive'), ets: w('ets'), gbt: w('gbt'), blend: w('blend'), ma28: w('ma28') },
    recent: { naive: w('naive', 'recent'), model: w(pick, 'recent') },
    tierA: { naive: w('naive', 'A'), model: w(pick, 'A') },
    gain: sum.models[pick] && sum.models[pick].gain != null ? Math.round(sum.models[pick].gain * 1000) / 1000 : null };
}

async function loadRows(env, merchant, fromTs, toTs, cutoff, zone) {
  const res = await env.DB.prepare(
    'SELECT ts, lines, channel FROM sales WHERE merchant = ? AND ts >= ? AND ts < ? AND void_ts IS NULL ORDER BY ts DESC LIMIT ?',
  ).bind(merchant, fromTs, toTs, MAX_ROWS).all();
  return (res.results || []).reverse().map((r) => ({ day: businessDate(Number(r.ts), cutoff, zone), lines: r.lines, channel: r.channel }));
}

/* Le calcul complet, sans D1 : testable (tools/sales-forecast-test.mjs). */
export function compute(rows, { kind, today, previous, now }) {
  const profile = PROFILES[kind === 'restaurant' ? 'restaurant' : 'retail'];
  const yesterday = addBusinessDays(today, -1);
  const S = buildSeries(rows.filter((r) => r.day <= yesterday), { to: yesterday });
  const target = addBusinessDays(yesterday, profile.lead + 1);
  let bench = previous && previous.v === VERSION && previous.kind === kind && previous.benchFull
    && now - previous.benchFull.at < BENCH_EVERY_DAYS * 864e5 ? previous.benchFull : null;
  if (!bench) {
    const sum = S.days.length ? evaluate(S, profile, { scoreFrom: Math.max(0, S.days.length - BENCH_ORIGINS - profile.lead - profile.H) }) : null;
    bench = { at: now, pick: sum ? sum.pick : null, spread: sum ? sum.spread || null : null, view: benchView(sum) };
  }
  const doc = { v: VERSION, kind, today, day: target, computedAt: now, benchFull: bench, bench: bench.view, H: profile.H };
  if (!bench.pick) {
    doc.ready = false;
    doc.reason = !bench.view || (bench.view.days || 0) < 28 ? 'history' : 'no-model';
    return doc;
  }
  const f = forecast(S, bench.pick, { ...profile, spread: bench.spread });
  return Object.assign(doc, {
    ready: true, model: bench.pick, day: f.from, to: f.to, calendar: f.calendar, historyDays: f.historyDays,
    items: f.items.filter((it) => it.qty >= 0.5 || (it.hi || 0) >= 1).slice(0, SHOWN)
      .map((it) => ({ name: it.name, qty: it.qty, lo: it.lo, hi: it.hi, tier: it.tier })),
    notes: notesFor(f.from, S.days.filter((d) => S.open.has(d))),
  });
}

/* Un seul calcul par commerce et par bascule : le premier appel prend la place
 * (updated_ts de la ligne passe à maintenant), les appels simultanés servent la
 * liste d'hier au lieu de refaire le banc chacun. Sans réponse lisible de D1,
 * on calcule (repli doux). */
async function claim(env, merchant, now) {
  try {
    const r = await env.DB.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, '{}', 0, ?)
      ON CONFLICT (merchant, feature) DO UPDATE SET updated_ts = excluded.updated_ts WHERE store_docs.updated_ts < ?`)
      .bind(merchant, FEATURE, now, now - CLAIM_MS).run();
    return !(r && r.meta && r.meta.changes === 0);
  } catch (_) { return true; }
}

function publicView(doc) {
  const { benchFull, ...rest } = doc;
  return { ok: true, ...rest };
}

export function makeForecastHandler(deps) {
  return async function onRequestGet(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const asked = url.searchParams.get('merchant') || '';
    const merchant = await deps.tenant(request, env, asked);
    if (!merchant) return json({ error: 'unauthorized' }, 401);
    if (!env || !env.DB) return json({ ok: false, reason: 'unavailable' });
    const now = deps.now();
    const [zone, cutoff] = await Promise.all([merchantZone(env, merchant), merchantCutoff(env, merchant)]);
    const today = businessDate(now, cutoff, zone);

    let previous = null;
    try {
      const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(merchant, FEATURE).first();
      previous = row ? JSON.parse(row.data || 'null') : null;
    } catch (_) { previous = null; }
    const fresh = previous && previous.v === VERSION;
    if (fresh && previous.today === today) return json(publicView(previous));
    if (!(await claim(env, merchant, now))) return json(fresh ? publicView(previous) : { ok: false, reason: 'busy' });

    let type = null;
    try { type = (await env.DB.prepare('SELECT type FROM merchant_config WHERE merchant = ?').bind(merchant).first())?.type || null; } catch (_) {}
    const fromTs = businessBoundary(addBusinessDays(today, -HISTORY_DAYS), cutoff, zone);
    const toTs = businessBoundary(today, cutoff, zone);
    let rows;
    try { rows = await loadRows(env, merchant, fromTs, toTs, cutoff, zone); }
    catch (_) { return json(fresh ? publicView(previous) : { ok: false, reason: 'unavailable' }); }
    const kind = kindOf(type, [...new Set(rows.slice(-400).map((r) => r.channel))]);
    if (kind === 'none') return json({ ok: true, kind });

    const doc = compute(rows, { kind, today, previous, now });
    // Rangé quel que soit le poste qui a lu (une caisse appairée le plus souvent) :
    // le document ne vient que des ventes du serveur, aucun client n'en fournit
    // une ligne, et il ne contient aucun secret. Sinon chaque caisse referait le
    // banc à chaque ouverture jusqu'à ce que le propriétaire passe.
    try {
      await env.DB.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)
        ON CONFLICT (merchant, feature) DO UPDATE SET data = excluded.data, rev = store_docs.rev + 1, updated_ts = excluded.updated_ts`)
        .bind(merchant, FEATURE, JSON.stringify(doc), now).run();
    } catch (_) {}
    return json(publicView(doc));
  };
}

export const onRequestGet = makeForecastHandler({
  tenant: (request, env, asked) => tenantFor(request, env, asked),
  now: () => Date.now(),
});
