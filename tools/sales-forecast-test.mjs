/* « À préparer demain » (functions/api/_sales-forecast.js, _forecast-calendar.js,
 * functions/api/forecast.js) : le calendrier marocain, les séries par article,
 * le banc d'essai qui refuse de servir un modèle qui ne bat pas la référence,
 * le régime Ramadan, l'absence de fuite du futur, et la route. */
import assert from 'node:assert/strict';
import { holidayOf, ramadanOf, nextRamadan, schoolHoliday, calendarFeatures, addDays } from '../functions/api/_forecast-calendar.js';
import { lineItems, buildSeries, backtest, summarize, evaluate, forecast, ets, PROFILES } from '../functions/api/_sales-forecast.js';
import { compute, kindOf, notesFor, makeForecastHandler, FEATURE, VERSION } from '../functions/api/forecast.js';

let pass = 0;
const ok = async (name, fn) => { await fn(); pass += 1; console.log('  ✓ ' + name); };

/* Un générateur déterministe et des ventes synthétiques réalistes : un profil
 * par jour de semaine, un bruit de Poisson, des articles de volumes différents. */
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function poisson(lambda, r) { let L = Math.exp(-lambda), k = 0, p = 1; do { k += 1; p *= r(); } while (p > L); return k - 1; }
function synth({ from = '2026-06-01', days = 120, items = 8, closed = [1], ramadan = null, seed = 3 } = {}) {
  const r = rng(seed);
  const rows = [];
  const WEEK = [1.6, 0, 0.8, 0.9, 1.0, 1.4, 1.8]; // dim … sam ; lundi fermé
  for (let i = 0; i < days; i += 1) {
    const day = addDays(from, i);
    const dow = new Date(day + 'T12:00:00Z').getUTCDay();
    if (closed.includes(dow)) continue;
    const ram = ramadan && day >= ramadan[0] && day <= ramadan[1] ? 0.3 : 1;
    const lines = [];
    for (let k = 0; k < items; k += 1) {
      const q = poisson((12 / (k + 1)) * WEEK[dow] * ram, r);
      if (q > 0) lines.push({ n: 'Plat ' + k, q, t: q * 50 });
    }
    if (lines.length) rows.push({ day, lines: JSON.stringify(lines), channel: 'dining' });
  }
  return rows;
}

await ok('le calendrier : fêtes fixes, Aïds, Mawlid, Ramadan, vacances, paie', () => {
  assert.equal(holidayOf('2026-11-18'), 'national');
  assert.equal(holidayOf('2026-10-31'), 'national');
  assert.equal(holidayOf('2026-03-21'), 'fitr');
  assert.equal(holidayOf('2026-03-22'), 'fitr');
  assert.equal(holidayOf('2026-05-28'), 'adha');
  assert.equal(holidayOf('2026-08-26'), 'mawlid');
  assert.equal(holidayOf('2026-12-07'), null);
  assert.equal(ramadanOf('2026-02-18'), null);
  assert.deepEqual(ramadanOf('2026-02-19'), { day: 1, of: 30, toFitr: 30 });
  assert.equal(ramadanOf('2027-03-09').day, 29);
  assert.equal(ramadanOf('2027-03-10'), null);
  assert.deepEqual(nextRamadan('2027-01-26'), { start: '2027-02-09', end: '2027-03-09', fitr: '2027-03-10', inDays: 14 });
  assert.equal(schoolHoliday('2026-10-20'), true);
  assert.equal(schoolHoliday('2026-12-06'), true);
  assert.equal(schoolHoliday('2026-11-10'), false);
  const c = calendarFeatures('2026-11-30');
  assert.equal(c.payday, 1);
  assert.equal(calendarFeatures('2026-12-04').friday, 1);
  assert.equal(calendarFeatures('2026-11-05').eve, 1, 'veille de la Marche verte');
  assert.equal(calendarFeatures('2027-03-02').lastTenNights, 1);
});

await ok('une formule compte ses composants ; montant libre et frais ne sont pas des articles', () => {
  const its = lineItems({ n: 'Prépare ton Plat', q: 2, fc: [{ n: 'Penne', q: 1, i: 'it_6' }, { n: 'Sauce Pesto', q: 1 }] });
  assert.deepEqual(its.map((x) => [x.name, x.q]), [['Penne', 2], ['Sauce Pesto', 2]]);
  assert.deepEqual(lineItems({ n: 'Article libre', q: 1 }), []);
  assert.deepEqual(lineItems({ n: 'Frais de livraison', q: 1 }), []);
  assert.deepEqual(lineItems({ n: 'Thé', q: -1 }), []);
  // Le même plat avec puis sans identifiant reste un seul article (la caisse a changé le 2 déc. 2026).
  assert.equal(lineItems({ n: 'Tagliatelle', q: 1 })[0].key, lineItems({ n: 'Tagliatelle ', q: 1, i: 'it_8' })[0].key);
});

await ok('les séries : un jour sans vente est fermé, les remboursements ne comptent pas', () => {
  const S = buildSeries([
    { day: '2026-11-01', lines: [{ n: 'A', q: 2 }], channel: 'dining' },
    { day: '2026-11-01', lines: '[{"n":"A","q":1}]', channel: 'takeaway' },
    { day: '2026-11-03', lines: [{ n: 'A', q: 4 }], channel: 'dining' },
    { day: '2026-11-03', lines: [{ n: 'A', q: 9 }], channel: 'refund' },
  ], { to: '2026-11-04' });
  assert.deepEqual(S.days, ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']);
  assert.deepEqual([...S.open], ['2026-11-01', '2026-11-03']);
  assert.deepEqual(Array.from(S.items.get('n:a').q), [3, 0, 4, 0]);
});

const rows = synth();
const S = buildSeries(rows);

await ok('un commerce régulier : un modèle bat la référence et il est retenu', () => {
  const sum = summarize(backtest(S, PROFILES.restaurant));
  assert.ok(sum.days >= 60, 'jours notés : ' + sum.days);
  assert.ok(sum.pick, 'un modèle retenu');
  const base = sum.models.naive.all.wape, best = sum.models[sum.pick].all.wape;
  assert.ok(best <= base * 0.9, `${sum.pick} ${best} vs naïf ${base}`);
  assert.ok(best < 0.9, 'mieux que zéro');
});

await ok('rien à apprendre (bruit pur, ventes rares) : aucun modèle servi', () => {
  const r = rng(11);
  const noise = [];
  for (let i = 0; i < 100; i += 1) {
    const lines = [{ n: 'Fond', q: 1 }];
    for (let k = 0; k < 12; k += 1) if (r() < 0.06) lines.push({ n: 'Rare ' + k, q: 1 + Math.floor(r() * 6) });
    noise.push({ day: addDays('2026-06-01', i), lines, channel: 'counter' });
  }
  const sum = summarize(backtest(buildSeries(noise), PROFILES.retail));
  assert.equal(sum.pick, null, JSON.stringify(Object.fromEntries(Object.entries(sum.models).map(([k, v]) => [k, v.all.wape]))));
});

await ok('pas de fuite du futur : gonfler un jour ne change aucune prévision faite pour lui ou avant', () => {
  const prof = PROFILES.restaurant;
  const clean = backtest(S, prof);
  const k = S.openList[S.openList.length - 12];
  const B = buildSeries(rows);
  for (const it of B.items.values()) it.q[k] += 500;
  for (let i = 0; i < B.days.length; i += 1) B.total[i] = [...B.items.values()].reduce((x, it) => x + it.q[i], 0);
  const dirty = backtest(B, prof);
  const upTo = (recs) => recs.filter((r) => r.day <= S.days[k]);
  const a = upTo(clean), b = upTo(dirty);
  assert.equal(a.length, b.length);
  assert.ok(a.some((r) => r.day === S.days[k]), 'le jour gonflé est noté');
  for (let i = 0; i < a.length; i += 1) for (const m of ['naive', 'ets', 'gbt', 'blend', 'ma28']) assert.equal(a[i][m], b[i][m], m + ' ' + a[i].day);
  // Et le jour gonflé se voit bien dans son réel, et dans les prévisions d'après.
  assert.ok(b.find((r) => r.day === S.days[k]).y >= 500);
  assert.notDeepEqual(dirty.filter((r) => r.day > S.days[k]).map((r) => r.ets), clean.filter((r) => r.day > S.days[k]).map((r) => r.ets));
});

await ok('la prévision suit le jour de semaine et donne une fourchette', () => {
  const sum = evaluate(S, PROFILES.restaurant);
  const f = forecast(S, sum.pick, { ...PROFILES.restaurant, spread: sum.spread });
  const top = f.items[0];
  assert.equal(top.name, 'Plat 0');
  const dow = new Date(f.from + 'T12:00:00Z').getUTCDay();
  const expected = 12 * [1.6, 0, 0.8, 0.9, 1.0, 1.4, 1.8][dow];
  assert.ok(Math.abs(top.qty - expected) <= Math.max(3, expected * 0.35), `${top.qty} vs ${expected} (dow ${dow})`);
  assert.ok(top.lo <= top.qty && top.qty <= top.hi, JSON.stringify(top));
});

await ok('Ramadan : le niveau se lit sur les jours de Ramadan quand il y en a', () => {
  const ramRows = synth({ from: '2026-01-01', days: 70, ramadan: ['2026-02-19', '2026-03-20'], items: 2 });
  const R = buildSeries(ramRows.filter((r) => r.day <= '2026-03-05'), { to: '2026-03-05' });
  const it = R.items.get('n:plat 0');
  const t = R.days.length + 1; // 2026-03-07, samedi de Ramadan
  const f = ets(R, it, t, new Map(), R.days.length);
  // Samedi hors Ramadan ≈ 21,6 ; pendant Ramadan ≈ 6,5.
  assert.ok(f < 12, 'prévision de Ramadan : ' + f);
});

await ok('compute : pas assez d’historique = pas de prévision, et la raison', () => {
  const doc = compute(synth({ days: 20 }), { kind: 'restaurant', today: '2026-06-21', previous: null, now: 1 });
  assert.equal(doc.ready, false);
  assert.equal(doc.reason, 'history');
});

await ok('compute : un historique suffisant donne la liste de demain', () => {
  const today = addDays('2026-06-01', 120);
  const doc = compute(rows, { kind: 'restaurant', today, previous: null, now: 1 });
  assert.equal(doc.ready, true, JSON.stringify(doc.bench));
  assert.equal(doc.day, addDays(today, 1));
  assert.ok(doc.items.length >= 4 && doc.items[0].name === 'Plat 0');
  assert.ok(doc.bench.wape.naive > doc.bench.wape[doc.model]);
  // Le banc d'essai d'une semaine est réutilisé le lendemain.
  const next = compute(rows, { kind: 'restaurant', today: addDays(today, 1), previous: doc, now: 2 });
  assert.equal(next.benchFull, doc.benchFull);
});

await ok('les notes du jour prévu : férié jamais vu, veille, Ramadan proche, paie', () => {
  assert.deepEqual(notesFor('2026-11-18', ['2026-11-10']), ['holiday:national:new']);
  assert.ok(notesFor('2026-11-05', []).includes('eve:national'));
  assert.ok(notesFor('2027-01-30', []).includes('ramadan-soon:10'));
  assert.ok(notesFor('2027-02-12', []).includes('ramadan:new'));
  assert.ok(notesFor('2026-11-30', []).includes('payday'));
});

await ok('le type du commerce', () => {
  assert.equal(kindOf('restaurant'), 'restaurant');
  assert.equal(kindOf('boutique'), 'retail');
  assert.equal(kindOf('hotel'), 'none');
  assert.equal(kindOf('salon de thé'), 'restaurant');
  assert.equal(kindOf(null, ['dining', 'takeaway']), 'restaurant');
  assert.equal(kindOf(null, ['counter']), 'retail');
});

/* La route, sur une base factice. */
function fakeEnv({ doc = null, type = 'restaurant', sales = [], busy = false } = {}) {
  const calls = { sales: 0, writes: 0, claims: 0, limit: null };
  const DB = {
    prepare(sql) {
      let args = [];
      const stmt = {
        bind: (...a) => { args = a; return stmt; },
        first: async () => {
          if (/FROM store_docs/.test(sql)) return doc ? { data: JSON.stringify(doc) } : null;
          if (/SELECT timezone/.test(sql)) return { timezone: 'Africa/Casablanca' };
          if (/business_cutoff/.test(sql)) return { business_cutoff: 5 };
          if (/SELECT type/.test(sql)) return { type };
          return null;
        },
        all: async () => {
          calls.sales += 1; calls.limit = args[3];
          return { results: sales.filter((s) => s.ts >= args[1] && s.ts < args[2]).sort((a, b) => b.ts - a.ts).slice(0, args[3]) };
        },
        run: async () => {
          if (/WHERE store_docs\.updated_ts </.test(sql)) { calls.claims += 1; return { meta: { changes: busy ? 0 : 1 } }; }
          calls.writes += 1; return { meta: { changes: 1 } };
        },
      };
      return stmt;
    },
  };
  return { env: { DB }, calls };
}
const NOW = Date.parse('2026-09-29T10:00:00Z');
const asSales = (rs) => rs.map((r) => ({ ts: Date.parse(r.day + 'T13:00:00Z'), lines: r.lines, channel: r.channel }));
const handler = (tenant = 'pasta') => makeForecastHandler({ tenant: async () => tenant, now: () => NOW });
const req = new Request('https://kiwi.test/api/forecast?merchant=pasta');

await ok('la route : refuse sans commerce, sert le document du jour sans relire les ventes', async () => {
  let r = await makeForecastHandler({ tenant: async () => '', now: () => NOW })({ request: req, env: fakeEnv().env });
  assert.equal(r.status, 401);
  const { env, calls } = fakeEnv({ doc: { v: VERSION, kind: 'restaurant', today: '2026-09-29', ready: true, items: [], benchFull: { secret: 1 } } });
  r = await handler()({ request: req, env });
  const body = await r.json();
  assert.equal(calls.sales, 0);
  assert.equal(body.ready, true);
  assert.equal(body.benchFull, undefined, 'les détails internes du banc ne sortent pas');
});

await ok('la route : calcule, range le document et répond', async () => {
  const { env, calls } = fakeEnv({ sales: asSales(rows) });
  const r = await handler()({ request: req, env });
  const body = await r.json();
  assert.equal(calls.sales, 1);
  assert.equal(calls.claims, 1, 'le calcul prend sa place avant de lire les ventes');
  assert.equal(calls.writes, 1, 'rangé quel que soit le poste qui lit');
  assert.ok(calls.limit > 0 && calls.limit <= 60000, 'lecture des ventes bornée');
  assert.equal(body.kind, 'restaurant');
  assert.equal(body.day, '2026-09-30');
  assert.equal(typeof body.ready, 'boolean');
  const hotel = await handler()({ request: req, env: fakeEnv({ type: 'hotel' }).env });
  assert.deepEqual(await hotel.json(), { ok: true, kind: 'none' });
});

await ok('la route : un calcul déjà en cours sert la liste d’hier, sans refaire le banc', async () => {
  const yesterday = { v: VERSION, kind: 'restaurant', today: '2026-09-28', ready: true, items: [{ name: 'x', qty: 1, lo: 0, hi: 2, tier: 'A' }] };
  let f = fakeEnv({ doc: yesterday, sales: asSales(rows), busy: true });
  let body = await (await handler()({ request: req, env: f.env })).json();
  assert.equal(f.calls.sales, 0);
  assert.equal(f.calls.writes, 0);
  assert.equal(body.today, '2026-09-28');
  f = fakeEnv({ sales: asSales(rows), busy: true });
  body = await (await handler()({ request: req, env: f.env })).json();
  assert.deepEqual(body, { ok: false, reason: 'busy' });
  assert.equal(f.calls.sales, 0);
});

await ok('la route : sur un gros commerce, ce sont les ventes les plus récentes qui sont gardées', async () => {
  const { env, calls } = fakeEnv({ sales: asSales(rows) });
  await handler()({ request: req, env });
  assert.equal(calls.sales, 1);
  const src = (await import('node:fs')).readFileSync('functions/api/forecast.js', 'utf8');
  assert.match(src, /ORDER BY ts DESC LIMIT \?/);
  assert.match(src, /\.reverse\(\)/);
});

assert.equal(FEATURE, 'sales-forecast');
console.log(`sales-forecast-test: ${pass} contrôles passés`);
