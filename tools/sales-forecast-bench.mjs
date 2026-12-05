#!/usr/bin/env node
/* Banc d'essai de la prévision « À préparer demain », sur l'historique réel.
 *
 * Les ventes restent sur ce Mac : ce script lit des exports JSON posés hors du
 * dépôt (KIWI_FORECAST_DATA, par défaut ~/Developer/kiwi-forecast-data/<slug>.json,
 * la sortie brute de `wrangler d1 execute … --json` sur
 *   SELECT id, ts, lines, channel FROM sales WHERE void_ts IS NULL AND merchant=? ORDER BY ts)
 * et n'envoie rien nulle part, sauf la météo publique d'Open-Meteo si
 * KIWI_FORECAST_WEATHER=lat,lon est donné (une coordonnée de ville, aucune vente).
 *
 * Pour chaque jour ouvert de l'historique (après 21 jours de chauffe), chaque
 * modèle prévoit le lendemain avec ce qu'il savait la veille ; on compare au
 * réel. Sortie : un tableau par commerce (WAPE, MAPE, biais par tiers A/B/C)
 * et le modèle retenu, ou « rien » quand aucun ne bat la référence.
 *
 *   node tools/sales-forecast-bench.mjs [slug …] [--json out.json] [--md out.md]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { businessDate } from '../functions/api/_business-day.js';
import { buildSeries, backtest, summarize, MODELS, REFERENCES, PROFILES } from '../functions/api/_sales-forecast.js';

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : null; };
const jsonOut = flag('--json');
const mdOut = flag('--md');
const dir = process.env.KIWI_FORECAST_DATA || path.join(os.homedir(), 'Developer/kiwi-forecast-data');
const typesFile = path.join(dir, '_types.json');
const types = fs.existsSync(typesFile) ? JSON.parse(fs.readFileSync(typesFile, 'utf8')) : {};
const profileOf = (slug) => (/restaurant|cafe|snack|traiteur/.test(types[slug] || 'restaurant') ? 'restaurant' : 'retail');
const forceH = flag('--H'), forceLead = flag('--lead');
const slugs = args.length ? args : fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => f.slice(0, -5));

async function weatherFor(from, to) {
  const spec = process.env.KIWI_FORECAST_WEATHER;
  if (!spec) return null;
  const [lat, lon] = spec.split(',').map(Number);
  const cache = path.join(dir, `_weather-${lat}-${lon}-${from}-${to}.json`);
  let j;
  if (fs.existsSync(cache)) j = JSON.parse(fs.readFileSync(cache, 'utf8'));
  else {
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${from}&end_date=${to}&daily=temperature_2m_max,precipitation_sum&timezone=UTC`;
    j = await (await fetch(url)).json();
    fs.writeFileSync(cache, JSON.stringify(j));
  }
  const m = new Map();
  (j.daily?.time || []).forEach((d, i) => m.set(d, { tmax: j.daily.temperature_2m_max[i] ?? -99, rain: j.daily.precipitation_sum[i] ?? -1 }));
  return m;
}

const pct = (v) => (v == null ? '—' : (v * 100).toFixed(1) + ' %');
const report = {};
const md = [];
for (const slug of slugs) {
  const file = path.join(dir, slug + '.json');
  if (!fs.existsSync(file)) { console.log(`${slug}: pas d'export`); continue; }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = (raw[0]?.results || raw).map((r) => ({ day: businessDate(r.ts), lines: r.lines, channel: r.channel }));
  const S = buildSeries(rows);
  const t0 = Date.now();
  const weather = S.days.length ? await weatherFor(S.days[0], S.days[S.days.length - 1]) : null;
  const gbtOpts = process.env.KIWI_GBT_LOSS ? { loss: process.env.KIWI_GBT_LOSS } : undefined;
  const prof = { ...PROFILES[profileOf(slug)] };
  if (forceH) prof.H = +forceH;
  if (forceLead) prof.lead = +forceLead;
  const drop = process.env.KIWI_FORECAST_DROP ? process.env.KIWI_FORECAST_DROP.split(',') : undefined;
  const recs = backtest(S, { weather, gbt: gbtOpts, drop, ...prof });
  const sum = summarize(recs);
  sum.openDays = S.open.size;
  sum.items = S.items.size;
  sum.itemDays = recs.length;
  sum.seconds = (Date.now() - t0) / 1000;
  sum.profile = { kind: profileOf(slug), ...prof };
  report[slug] = sum;
  const line = `${slug} [${profileOf(slug)} lead ${prof.lead} H ${prof.H}]: ${S.open.size} jours ouverts, ${sum.days} jours notés, ${recs.length} article-jours → ${sum.pick || 'AUCUN modèle ne bat la référence'} (${sum.seconds.toFixed(1)} s)`;
  console.log(line);
  md.push(`### ${slug}`, '', `${profileOf(slug) === 'restaurant' ? 'Restaurant : demain, article par article' : 'Boutique : demande des 7 jours après demain'} · ${S.open.size} jours ouverts · ${sum.days} jours notés (${sum.from || '—'} → ${sum.to || '—'}) · ${recs.length} article-jours · modèle retenu : **${sum.pick || 'aucun'}**`, '');
  md.push('| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |', '|---|---|---|---|---|---|---|---|---|');
  for (const m of [...MODELS, ...REFERENCES]) {
    const M = sum.models[m];
    const row = `| ${m} | ${pct(M.all.wape)} | ${pct(M.recent.wape)} | ${M.gain == null ? '—' : pct(M.gain)} | ${pct(M.A.wape)} | ${pct(M.B.wape)} | ${pct(M.C.wape)} | ${pct(M.A.mape)} | ${pct(M.all.bias)} |`;
    md.push(row);
    console.log('   ' + row);
  }
  md.push('');
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2));
if (mdOut) fs.writeFileSync(mdOut, md.join('\n'));
