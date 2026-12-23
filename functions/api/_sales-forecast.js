/* « À préparer demain » : la prévision par article, calculée sur les ventes du
 * commerce lui-même, sans service tiers ni IA payante. Pur JavaScript : le
 * même code tourne sur Workers (functions/api/forecast.js) et dans le banc
 * d'essai hors ligne (tools/sales-forecast-backtest.mjs).
 *
 * Quatre modèles, comparés jour par jour sur tout l'historique du commerce :
 *   · naive   : le même jour de la semaine précédente (la référence à battre) ;
 *   · ets     : lissage exponentiel avec un profil par jour de semaine ;
 *   · gbt     : arbres de décision boostés, un modèle par commerce pour tous
 *               ses articles, nourri du calendrier marocain (_forecast-calendar.js) ;
 *   · blend   : la moyenne de ets et gbt.
 * Un modèle n'est servi que s'il bat la référence d'une marge nette dans le
 * banc d'essai du commerce (pickModel) ; sinon la carte ne s'affiche pas.
 *
 * Ramadan : sans Ramadan dans l'historique, aucun modèle ne peut en apprendre
 * l'effet. Le niveau d'un article se lit alors sur les jours du même régime
 * (Ramadan ou non) dès qu'il y en a assez, et la prévision le signale. */
import { calendarFeatures, addDays, dayDiff } from './_forecast-calendar.js';

/* ── Les séries ─────────────────────────────────────────────────────────── */

// Pas des articles à préparer : un montant libre, un frais, un emballage.
const NOT_AN_ITEM = /^(article libre|frais de livraison|livraison|delivery fee|emballage cadeau|sac|remise|pourboire|tip)\b/i;

/* Les articles d'une ligne de vente. Une formule (« Prépare ton Plat ») compte
 * ses composants : c'est la penne et la sauce qu'on prépare, pas le menu. */
export function lineItems(line) {
  if (!line || typeof line !== 'object') return [];
  if (Array.isArray(line.fc) && line.fc.length) {
    const mult = Number(line.q) > 0 ? Number(line.q) : 1;
    return line.fc.flatMap((c) => lineItems({ ...c, q: (Number(c.q) || 1) * mult }));
  }
  const name = String(line.n || '').replace(/\s+/g, ' ').trim();
  const q = Number(line.q);
  if (!name || !Number.isFinite(q) || q <= 0 || q > 10000 || NOT_AN_ITEM.test(name)) return [];
  // Par nom, pas par identifiant : le 2 décembre 2026, la caisse a commencé à
  // poser un id sur les composants des formules (« Tagliatelle » est devenu
  // it_8) ; la cuisine, elle, prépare toujours des tagliatelles.
  const key = 'n:' + name.toLowerCase();
  return [{ key, name, q, cat: line.c || '' }];
}

/* rows: [{ day, lines(json|array), channel }] → { days[], open:Set, items: Map(key → {name, q:Float64Array}) }.
 * Un jour sans aucune vente est un jour fermé : ni appris, ni noté. */
export function buildSeries(rows, opts = {}) {
  const per = new Map();
  let first = null, last = null;
  for (const r of rows) {
    if (!r || !r.day || r.channel === 'refund') continue;
    let lines = r.lines;
    if (typeof lines === 'string') { try { lines = JSON.parse(lines); } catch (_) { lines = null; } }
    if (!Array.isArray(lines)) continue;
    if (!first || r.day < first) first = r.day;
    if (!last || r.day > last) last = r.day;
    let day = per.get(r.day);
    if (!day) per.set(r.day, day = new Map());
    for (const l of lines) for (const it of lineItems(l)) {
      const cur = day.get(it.key);
      if (cur) cur.q += it.q; else day.set(it.key, { q: it.q, name: it.name, cat: it.cat });
    }
  }
  if (!first) return finish({ days: [], open: new Set(), items: new Map() });
  const to = opts.to || last;
  const days = [];
  for (let d = first; d <= to; d = addDays(d, 1)) days.push(d);
  const items = new Map();
  days.forEach((d, i) => {
    const m = per.get(d);
    if (!m) return;
    for (const [key, v] of m) {
      let it = items.get(key);
      if (!it) items.set(key, it = { key, name: v.name, cat: v.cat, q: new Float64Array(days.length), names: new Map() });
      it.q[i] += v.q;
      it.names.set(v.name, (it.names.get(v.name) || 0) + v.q);
    }
  });
  for (const it of items.values()) it.name = [...it.names.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const open = new Set(days.filter((d) => per.has(d) && per.get(d).size));
  return finish({ days, open, items });
}

/* Les totaux du commerce par jour et la liste des jours ouverts, calculés une fois. */
export function finish(S) {
  S.total = new Float64Array(S.days.length);
  for (const it of S.items.values()) for (let i = 0; i < S.days.length; i += 1) S.total[i] += it.q[i];
  S.openList = S.days.map((d, i) => (S.open.has(d) ? i : -1)).filter((i) => i >= 0);
  return S;
}

/* ── Helpers sur l'historique avant l'origine t (index exclusif) ─────────── */

function openIdx(S, t) {
  const L = S.openList;
  let lo = 0, hi = L.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (L[m] < t) lo = m + 1; else hi = m; }
  return L.slice(0, lo);
}
const dayAt = (S, t) => S.days[t] || addDays(S.days[S.days.length - 1], t - S.days.length + 1);

function regimeOf(day) { return calendarFeatures(day).ramadan; }

/* Les articles actifs à l'origine t : vendus au moins `minDays` jours parmi les 28 derniers jours ouverts. */
export function activeItems(S, t, minDays = 3) {
  const idx = openIdx(S, t).slice(-28);
  const out = [];
  for (const it of S.items.values()) {
    let n = 0, vol = 0;
    for (const i of idx) if (it.q[i] > 0) { n += 1; vol += it.q[i]; }
    if (n >= minDays) out.push({ it, vol, days: n });
  }
  return out.sort((a, b) => b.vol - a.vol);
}

/* Les tiers A/B/C par volume : A fait 80 % du volume, B les 15 % suivants. */
export function tiers(active) {
  const total = active.reduce((s, a) => s + a.vol, 0) || 1;
  let cum = 0;
  const out = new Map();
  for (const a of active) { out.set(a.it.key, cum < 0.8 * total ? 'A' : cum < 0.95 * total ? 'B' : 'C'); cum += a.vol; }
  return out;
}

/* ── Modèle 1 : naïf saisonnier ─────────────────────────────────────────── */

/* Le même jour de semaine précédent où le commerce était ouvert (jusqu'à 4 semaines). */
export function naive(S, it, t) {
  for (let k = 7; k <= 28; k += 7) {
    const i = t - k;
    if (i < 0) break;
    if (S.open.has(S.days[i])) return it.q[i];
  }
  const idx = openIdx(S, t);
  return idx.length ? it.q[idx[idx.length - 1]] : 0;
}

/* ── Modèle 2 : lissage exponentiel, niveau + profil hebdomadaire ───────── */

const ETS_GRID = [];
for (const a of [0.05, 0.1, 0.2, 0.35]) for (const g of [0.05, 0.15, 0.3]) ETS_GRID.push([a, g]);

function etsFit(y, dows, regimes, a, g) {
  // Niveau séparé par régime (Ramadan / hors Ramadan) : l'un n'écrase pas l'autre.
  const L = /** @type {(number | null)[]} */ ([null, null]);
  const s = [new Float64Array(7).fill(1), new Float64Array(7).fill(1)];
  let sse = 0, n = 0;
  for (let k = 0; k < y.length; k += 1) {
    const r = regimes[k], d = dows[k];
    if (L[r] === null) { L[r] = y[k]; continue; }
    const f = L[r] * s[r][d];
    if (k >= 7) { sse += (y[k] - f) ** 2; n += 1; }
    const sd = Math.max(s[r][d], 0.05);
    const lv = Math.max(L[r], 0.05);
    L[r] = a * (y[k] / sd) + (1 - a) * L[r];
    s[r][d] = g * (y[k] / lv) + (1 - g) * s[r][d];
    // Le profil garde une moyenne de 1 : le niveau porte le volume.
    let m = 0; for (let j = 0; j < 7; j += 1) m += s[r][j]; m /= 7;
    if (m > 0) for (let j = 0; j < 7; j += 1) s[r][j] /= m;
  }
  return { sse: n ? sse / n : Infinity, L, s };
}
function etsPredict(st, dow, regime) {
  const r = st.L[regime] !== null ? regime : 1 - regime;
  return st.L[r] === null ? 0 : Math.max(0, st.L[r] * st.s[r][dow]);
}

/* Prévision du jour t avec l'historique avant o (o = t par défaut). Les
 * paramètres se choisissent sur l'historique (erreur à un pas), revus chaque semaine. */
export function ets(S, it, t, cache, o = t) {
  const idx = openIdx(S, o);
  if (!idx.length) return 0;
  let c = cache && cache.get(it.key);
  if (!c || c.o !== o) {
    const y = idx.map((i) => it.q[i]);
    const dows = idx.map((i) => calendarFeatures(S.days[i]).dow);
    const regimes = idx.map((i) => regimeOf(S.days[i]));
    let a, g, pAt;
    if (c && o - c.pAt < 7) ({ a, g, pAt } = c);
    else {
      /* Le premier point de la grille tient lieu de départ : il gagne sur une erreur infinie, comme avant. */
      let best = { a: ETS_GRID[0][0], g: ETS_GRID[0][1], sse: Infinity };
      for (const [aa, gg] of ETS_GRID) { const r = etsFit(y, dows, regimes, aa, gg); if (r.sse < best.sse) best = { a: aa, g: gg, sse: r.sse }; }
      a = best.a; g = best.g; pAt = o;
    }
    c = { a, g, pAt, o, state: etsFit(y, dows, regimes, a, g) };
    if (cache) cache.set(it.key, c);
  }
  const day = dayAt(S, t);
  return etsPredict(c.state, calendarFeatures(day).dow, regimeOf(day));
}

/* ── La fenêtre prévue ──────────────────────────────────────────────────────
 * Une prévision part d'une origine o (premier jour SANS données : tout ce qui
 * précède o est complet) et couvre les jours o+lead … o+lead+H-1.
 *   · restaurant : lead 1, H 1. Calculée au matin du jour J (journée J-1
 *     close), elle dit ce qu'il faut préparer le jour J+1. Jamais une journée
 *     en cours : un chiffre de midi n'est pas une journée.
 *   · boutique : lead 1, H 7. La demande des sept jours qui suivent demain,
 *     à comparer au stock. */

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function windowDays(S, o, lead, H) { const out = []; for (let k = 0; k < H; k += 1) out.push(dayAt(S, o + lead + k)); return out; }

/* Le calendrier de la fenêtre : celui du jour pour H = 1, la part de chaque drapeau sinon. */
function windowCal(days) {
  const cs = days.map(calendarFeatures);
  const share = (k) => mean(cs.map((c) => c[k]));
  return { dow: cs[0].dow, dom: cs[0].dom, friday: share('friday'), weekend: share('weekend'), payday: share('payday'), holiday: share('holiday'),
    eve: share('eve'), afterHoliday: share('afterHoliday'), ramadan: share('ramadan'), eid: share('eid'), school: share('school'), first: cs[0] };
}

/* La part des jours ouverts sur les 28 derniers jours de calendrier : une boutique fermée le dimanche vend six jours sur sept. */
function openRate(S, o) { const from = Math.max(0, o - 28); let n = 0; for (let i = from; i < o; i += 1) if (S.open.has(S.days[i])) n += 1; return o > from ? n / (o - from) : 1; }

export function actual(S, it, o, lead, H) { let s = 0; for (let k = 0; k < H; k += 1) s += it.q[o + lead + k] || 0; return s; }

/* ── Références ─────────────────────────────────────────────────────────── */

/* Naïf saisonnier : H = 1, le même jour de semaine précédent ouvert ; H > 1, les H derniers jours. */
export function naiveH(S, it, o, lead, H) {
  if (H === 1) return naive(S, it, o + lead);
  let s = 0; for (let i = Math.max(0, o - H); i < o; i += 1) s += it.q[i]; return s;
}

/* Moyenne des 28 derniers jours ouverts. */
export function movingAvg(S, it, o, lead, H) {
  const idx = openIdx(S, o).slice(-28);
  const m = mean(idx.map((i) => it.q[i]));
  return H === 1 ? m : m * H * openRate(S, o);
}

export function etsH(S, it, o, lead, H, cache) {
  if (H === 1) return ets(S, it, o + lead, cache, o);
  let s = 0;
  for (let k = 0; k < H; k += 1) s += ets(S, it, o + lead + k, cache, o);
  return s * openRate(S, o);
}

/* ── Modèle 3 : arbres boostés (gradient boosting) ──────────────────────── */

export const GBT_FEATURES = ['lag1', 'lag7', 'lag14', 'ma7', 'ma28', 'wdMean', 'zeroShare', 'trend', 'dowFactor', 'openRate',
  'dow', 'friday', 'weekend', 'dom', 'payday', 'holiday', 'eve', 'afterHoliday', 'ramadan', 'eid', 'school', 'age', 'tmax', 'rain'];

/* Ce qui est commun à tous les articles pour une origine. */
function context(S, o, lead, H, weather) {
  const idx = openIdx(S, o);
  const tot = idx.map((i) => S.total[i]);
  const days = windowDays(S, o, lead, H);
  const cal = windowCal(days);
  let dowFactor = 1;
  if (H === 1) {
    const w = idx.slice(-56);
    const all = w.map((i) => S.total[i]);
    const same = w.filter((i) => calendarFeatures(S.days[i]).dow === cal.dow).map((i) => S.total[i]);
    if (mean(all) > 0 && same.length) dowFactor = mean(same) / mean(all);
  }
  const ws = weather ? days.map((d) => weather.get(d)).filter(Boolean) : [];
  return { idx, days, cal, trend: mean(tot.slice(-28)) > 0 ? mean(tot.slice(-7)) / mean(tot.slice(-28)) : 1, dowFactor, open: openRate(S, o),
    tmax: ws.length ? mean(ws.map((w) => w.tmax)) : -99, rain: ws.length ? ws.reduce((s, w) => s + Math.max(0, w.rain), 0) : -1 };
}

/* drop : des variables neutralisées (banc d'essai : que vaut le calendrier ?). */
function itemRow(S, it, o, lead, H, ctx, drop) {
  const row = itemRowRaw(S, it, o, lead, H, ctx);
  if (drop) for (const f of drop) { const k = GBT_FEATURES.indexOf(f); if (k >= 0) row.x[k] = 0; }
  return row;
}
function itemRowRaw(S, it, o, lead, H, ctx) {
  const v = ctx.idx.map((i) => it.q[i]);
  const m28 = v.slice(-28);
  const scale = Math.max(0.5, mean(m28)) * (H === 1 ? 1 : H);
  const unit = scale / (H === 1 ? 1 : H);
  const lagAt = (i) => (i >= 0 && S.open.has(S.days[i]) ? it.q[i] / unit : -1);
  const target = o + lead;
  const wd = [];
  for (let k = 7; k <= 28; k += 7) { const i = target - k; if (i >= 0 && i < o && S.open.has(S.days[i])) wd.push(it.q[i]); }
  const firstSeen = ctx.idx.findIndex((i) => it.q[i] > 0);
  const c = ctx.cal;
  return {
    scale,
    x: [lagAt(o - 1), lagAt(target - 7 < o ? target - 7 : target - 14), lagAt(target - 14), mean(v.slice(-7)) / unit, mean(m28) / unit, wd.length ? mean(wd) / unit : -1,
      m28.length ? m28.filter((q) => q === 0).length / m28.length : 1, ctx.trend, ctx.dowFactor, ctx.open,
      c.dow, c.friday, c.weekend, c.dom, c.payday, c.holiday, c.eve, c.afterHoliday, c.ramadan, c.eid, c.school,
      firstSeen < 0 ? 0 : Math.log1p(ctx.idx.length - firstSeen), ctx.tmax, ctx.rain],
  };
}

function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* La médiane sans trier la liste : seul le rang du milieu compte (sélection de Hoare).
 * a est un brouillon, réordonné sur ses n premières cases. */
function median(a, n) {
  const m = n >> 1;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const p = a[(lo + hi) >> 1];
    let i = lo, j = hi;
    while (i <= j) {
      while (a[i] < p) i += 1;
      while (a[j] > p) j -= 1;
      if (i <= j) { const t = a[i]; a[i] = a[j]; a[j] = t; i += 1; j -= 1; }
    }
    if (m <= j) hi = j; else if (m >= i) lo = i; else break;
  }
  if (n % 2) return a[m];
  let below = -Infinity;
  for (let i = 0; i < m; i += 1) if (a[i] > below) below = a[i];
  return (below + a[m]) / 2;
}

function leafValue(res, rows, from, to, l1, draft) {
  const n = to - from;
  if (!l1) { let s = 0; for (let q = from; q < to; q += 1) s += res[rows[q]]; return s / n; }
  for (let q = from; q < to; q += 1) draft[q - from] = res[rows[q]];
  return median(draft, n);
}

/* r : le gradient qui choisit les coupes ; res : les résidus bruts qui donnent la valeur
 * d'une feuille (leur moyenne en L2, leur médiane en L1 : LAD-TreeBoost, Friedman 2001).
 * La médiane minimise l'erreur absolue, celle que mesure le WAPE.
 *
 * Le même arbre qu'en relisant chaque valeur à chaque nœud, sans le travail répété
 * (90 jours d'un restaurant chargé : 14 s de calcul, et la caisse attendait derrière) :
 *   · la case de chaque valeur se cherche une fois par apprentissage (T.bins), pas à chaque nœud ;
 *   · une feuille calcule sa médiane, un nœud coupé n'en a pas besoin ;
 *   · en L1 le gradient vaut -1, 0 ou 1 : les sommes sont des entiers exacts, l'histogramme
 *     du grand enfant est donc celui du parent moins celui du petit. En L2 on relit tout,
 *     une soustraction n'y donnerait pas les mêmes arrondis. */
function countRows(T, r, from, to) {
  const { bins, start, size, rows } = T;
  const hs = new Float64Array(size), hc = new Int32Array(size);
  for (let f = 0; f < bins.length; f += 1) {
    const b = bins[f];
    if (!b) continue;
    const at = start[f];
    for (let q = from; q < to; q += 1) { const i = rows[q], k = at + b[i]; hs[k] += r[i]; hc[k] += 1; }
  }
  return { hs, hc };
}
function buildTree(T, r, res, from, to, depth, opts, hist) {
  const { thresholds, start, rows, draft } = T;
  const n = to - from, l1 = opts.loss === 'l1';
  if (depth >= opts.depth || n < 2 * opts.minLeaf) return { v: leafValue(res, rows, from, to, l1, draft) };
  let total = 0; for (let q = from; q < to; q += 1) total += r[rows[q]];
  const { hs, hc } = hist || countRows(T, r, from, to);
  let bestF = -1, bestK = 0, bestGain = 0;
  for (let f = 0; f < thresholds.length; f += 1) {
    const cuts = thresholds[f].length, at = start[f];
    let ls = 0, lc = 0;
    for (let k = 0; k < cuts; k += 1) {
      ls += hs[at + k]; lc += hc[at + k];
      const rc = n - lc;
      if (lc < opts.minLeaf || rc < opts.minLeaf) continue;
      const gain = ls * ls / lc + (total - ls) ** 2 / rc - total * total / n;
      if (bestF < 0 || gain > bestGain) { bestF = f; bestK = k; bestGain = gain; }
    }
  }
  if (bestF < 0 || bestGain <= 1e-9) return { v: leafValue(res, rows, from, to, l1, draft) };
  // La coupe garde l'ordre des lignes de chaque côté.
  const b = T.bins[bestF], spare = T.spare;
  let mid = from, right = 0;
  for (let q = from; q < to; q += 1) { const i = rows[q]; if (b[i] <= bestK) { rows[mid] = i; mid += 1; } else { spare[right] = i; right += 1; } }
  for (let q = 0; q < right; q += 1) rows[mid + q] = spare[q];
  let hl = null, hr = null;
  if (l1 && depth + 1 < opts.depth) {
    const small = mid - from <= to - mid ? countRows(T, r, from, mid) : countRows(T, r, mid, to);
    for (let k = 0; k < hs.length; k += 1) { hs[k] -= small.hs[k]; hc[k] -= small.hc[k]; }
    if (mid - from <= to - mid) { hl = small; hr = { hs, hc }; } else { hr = small; hl = { hs, hc }; }
  }
  return { f: bestF, th: thresholds[bestF][bestK], l: buildTree(T, r, res, from, mid, depth + 1, opts, hl), r: buildTree(T, r, res, mid, to, depth + 1, opts, hr) };
}
const treeOut = (node, x) => { while (node.f !== undefined) node = x[node.f] <= node.th ? node.l : node.r; return node.v; };

export function trainGbt(X, y, opts = {}) {
  const o = { trees: 120, depth: 3, minLeaf: 15, lr: 0.08, sub: 0.8, bins: 24, seed: 7, loss: 'l1', ...opts };
  const n = X.length;
  if (n < 2 * o.minLeaf) return null;
  const nf = X[0].length;
  const thresholds = [], bins = [], start = [];
  let size = 0;
  for (let f = 0; f < nf; f += 1) {
    const vals = new Float64Array(n);
    for (let i = 0; i < n; i += 1) vals[i] = X[i][f];
    vals.sort();
    const picked = new Set();
    for (let k = 1; k < o.bins; k += 1) picked.add(vals[Math.floor(k * (n - 1) / o.bins)]);
    picked.delete(vals[n - 1]);
    const th = [...picked].sort((a, b) => a - b);
    thresholds.push(th); start.push(size);
    if (!th.length) { bins.push(null); continue; }
    size += th.length + 1;
    const b = new Uint16Array(n);
    for (let i = 0; i < n; i += 1) {
      const x = X[i][f];
      let lo = 0, hi = th.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (x <= th[mid]) hi = mid; else lo = mid + 1; }
      b[i] = lo;
    }
    bins.push(b);
  }
  const l1 = o.loss === 'l1';
  const T = { thresholds, bins, start, size, rows: new Int32Array(n), spare: new Int32Array(n), draft: new Float64Array(n) };
  for (let i = 0; i < n; i += 1) T.rows[i] = i;
  const base = leafValue(y, T.rows, 0, n, l1, T.draft);
  const pred = new Float64Array(n).fill(base);
  const r = new Float64Array(n), res = new Float64Array(n);
  const rand = mulberry(o.seed);
  const trees = [];
  for (let k = 0; k < o.trees; k += 1) {
    for (let i = 0; i < n; i += 1) { res[i] = y[i] - pred[i]; r[i] = l1 ? Math.sign(res[i]) : res[i]; }
    let taken = 0;
    for (let i = 0; i < n; i += 1) if (rand() < o.sub) { T.rows[taken] = i; taken += 1; }
    if (taken < 2 * o.minLeaf) continue;
    const tree = buildTree(T, r, res, 0, taken, 0, o, null);
    trees.push(tree);
    for (let i = 0; i < n; i += 1) pred[i] += o.lr * treeOut(tree, X[i]);
  }
  return { base, lr: o.lr, trees };
}
export const gbtPredict = (m, x) => m.trees.reduce((s, tr) => s + m.lr * treeOut(tr, x), m.base);

/* Apprend sur les origines u dont la fenêtre est entièrement connue avant o (au plus `window` jours). */
export function fitGbt(S, o, lead, H, keys, opts = {}) {
  const X = [], y = [];
  const from = Math.max(14, o - (opts.window || 120));
  const set = new Set(keys);
  const items = [...S.items.values()].filter((it) => set.has(it.key));
  for (let u = from; u + lead + H - 1 < o; u += 1) {
    // Restaurant : on n'apprend que des jours ouverts, comme on ne note qu'eux.
    if (H === 1 && !S.open.has(S.days[u + lead])) continue;
    const ctx = context(S, u, lead, H, opts.weather);
    if (ctx.idx.length < 14) continue;
    for (const it of items) {
      const row = itemRow(S, it, u, lead, H, ctx, opts.drop);
      const y0 = actual(S, it, u, lead, H);
      // Un article ne s'apprend qu'une fois apparu.
      if (row.x[GBT_FEATURES.indexOf('age')] === 0 && y0 === 0) continue;
      X.push(row.x); y.push(Math.min(y0 / row.scale, 8));
    }
  }
  return trainGbt(X, y, opts.gbt);
}

export function gbtForecast(model, S, it, o, lead, H, ctx, drop) {
  const row = itemRow(S, it, o, lead, H, ctx, drop);
  return Math.max(0, gbtPredict(model, row.x) * row.scale);
}

/* ── Les métriques ──────────────────────────────────────────────────────── */

export function metrics(recs) {
  let ae = 0, act = 0, bias = 0, ape = 0, nApe = 0;
  for (const r of recs) {
    ae += Math.abs(r.f - r.y); act += r.y; bias += r.f - r.y;
    if (r.y > 0) { ape += Math.abs(r.f - r.y) / r.y; nApe += 1; }
  }
  return { n: recs.length, wape: act ? ae / act : null, mape: nApe ? ape / nApe : null, bias: act ? bias / act : null };
}

/* ── Le banc d'essai : origine glissante sur chaque jour de l'historique ── */

export const MODELS = ['naive', 'ets', 'gbt', 'blend'];
export const REFERENCES = ['zero', 'ma28'];
export const PROFILES = { restaurant: { lead: 1, H: 1 }, retail: { lead: 1, H: 7 } };

export function backtest(S, opts = {}) {
  const lead = opts.lead ?? 1, H = opts.H || 1, warm = opts.warm || 21;
  const recs = [];
  const cache = new Map();
  let gbt = null, gbtAt = -99;
  for (let o = Math.max(1, opts.scoreFrom || 0); o + lead + H - 1 < S.days.length; o += 1) {
    if (H === 1 && !S.open.has(S.days[o + lead])) continue;
    if (openIdx(S, o).length < warm) continue;
    const active = activeItems(S, o, opts.minDays || 3);
    if (!active.length) continue;
    const tier = tiers(active);
    // Les arbres se réapprennent chaque semaine, comme le ferait la tâche de nuit.
    if (o - gbtAt >= (opts.refit || 7)) { gbt = fitGbt(S, o, lead, H, active.map((a) => a.it.key), opts); gbtAt = o; }
    const ctx = context(S, o, lead, H, opts.weather);
    for (const a of active) {
      const it = a.it;
      const fE = etsH(S, it, o, lead, H, cache);
      const fG = gbt ? gbtForecast(gbt, S, it, o, lead, H, ctx, opts.drop) : fE;
      recs.push({ day: dayAt(S, o + lead), key: it.key, tier: tier.get(it.key), y: actual(S, it, o, lead, H),
        naive: naiveH(S, it, o, lead, H), ets: fE, gbt: fG, blend: (fE + fG) / 2, zero: 0, ma28: movingAvg(S, it, o, lead, H) });
    }
  }
  return recs;
}

/* Le résumé du banc d'essai et le modèle retenu. Retenu = bat la référence
 * naïve d'au moins `margin` (WAPE relatif) sur tout l'historique ET d'au
 * moins margin/2 sur les 28 derniers jours notés, ET fait mieux que « zéro »
 * d'au moins `margin` (un WAPE sous 90 %) : prévoir zéro partout donne un WAPE
 * de 100 % sans rien dire, et sur des ventes rares un modèle peut « battre » le
 * naïf en ne prévoyant plus rien. Sinon : rien n'est servi. */
export function summarize(recs, opts = {}) {
  const margin = opts.margin ?? 0.1;
  const days = [...new Set(recs.map((r) => r.day))].sort();
  const recent = new Set(days.slice(-28));
  const out = { days: days.length, from: days[0] || null, to: days[days.length - 1] || null, itemDays: recs.length, models: {}, pick: /** @type {'ets' | 'gbt' | 'blend' | null} */ (null) };
  for (const m of [...MODELS, ...REFERENCES]) {
    const rows = (sel) => recs.filter(sel).map((r) => ({ y: r.y, f: r[m] }));
    out.models[m] = {
      all: metrics(rows(() => true)),
      recent: metrics(rows((r) => recent.has(r.day))),
      A: metrics(rows((r) => r.tier === 'A')), B: metrics(rows((r) => r.tier === 'B')), C: metrics(rows((r) => r.tier === 'C')),
    };
  }
  const base = out.models.naive;
  /** @type {'ets' | 'gbt' | 'blend' | null} */
  let best = null;
  for (const m of /** @type {const} */ (['ets', 'gbt', 'blend'])) {
    const M = out.models[m];
    if (base.all.wape == null || M.all.wape == null) continue;
    M.gain = 1 - M.all.wape / base.all.wape;
    M.gainRecent = base.recent.wape ? 1 - M.recent.wape / base.recent.wape : 0;
    const beats = M.gain >= margin && M.gainRecent >= margin / 2 && M.all.wape <= 1 - margin && M.recent.wape <= 1 - margin / 2;
    if (beats && (!best || M.all.wape < out.models[best].all.wape)) best = m;
  }
  out.pick = days.length >= (opts.minDays || 28) ? best : null;
  return out;
}

/* Le banc d'essai complet d'un commerce : le résumé, le modèle retenu et la
 * dispersion de ses erreurs par tiers (q10/q90 de (réel − prévu) / max(prévu, 1)),
 * pour donner une fourchette tirée du passé du commerce, pas d'une formule. */
export function evaluate(S, profile, opts = {}) {
  const recs = backtest(S, { ...profile, ...opts });
  const sum = summarize(recs, opts);
  const pick = sum.pick;
  if (pick) {
    sum.spread = {};
    for (const tier of ['A', 'B', 'C']) {
      const r = recs.filter((x) => x.tier === tier).map((x) => (x.y - x[pick]) / Math.max(x[pick], 1)).sort((a, b) => a - b);
      if (r.length >= 20) sum.spread[tier] = { q10: r[Math.floor(r.length * 0.1)], q90: r[Math.floor(r.length * 0.9)] };
    }
  }
  return sum;
}

/* ── La prévision servie ────────────────────────────────────────────────── */

/* S finit sur la dernière journée complète. Prévoit la fenêtre qui commence
 * `lead` jours après, avec `model`. `errors` (facultatif) : les erreurs
 * relatives du banc d'essai par tiers, pour une fourchette honnête. */
export function forecast(S, model, opts = {}) {
  const lead = opts.lead ?? 1, H = opts.H || 1;
  const o = S.days.length;
  const active = activeItems(S, o, opts.minDays || 3);
  const tier = tiers(active);
  const ctx = context(S, o, lead, H, opts.weather);
  const cache = new Map();
  const gbt = model === 'gbt' || model === 'blend' ? fitGbt(S, o, lead, H, active.map((a) => a.it.key), opts) : null;
  const items = [];
  for (const a of active) {
    const it = a.it;
    const fE = model === 'ets' || model === 'blend' || !gbt ? etsH(S, it, o, lead, H, cache) : 0;
    const fG = gbt ? gbtForecast(gbt, S, it, o, lead, H, ctx, opts.drop) : fE;
    const f = model === 'naive' ? naiveH(S, it, o, lead, H) : model === 'ets' ? fE : model === 'gbt' ? fG : (fE + fG) / 2;
    const tr = tier.get(it.key);
    const sp = opts.spread && (opts.spread[tr] || opts.spread.A);
    const base = Math.max(f, 1);
    items.push({ key: it.key, name: it.name, cat: it.cat, tier: tr, qty: Math.round(f * 10) / 10, last: naiveH(S, it, o, lead, H),
      lo: sp ? Math.max(0, Math.floor(f + sp.q10 * base)) : null, hi: sp ? Math.ceil(f + sp.q90 * base) : null });
  }
  items.sort((a, b) => b.qty - a.qty);
  const first = ctx.cal.first;
  const sameRegime = ctx.idx.filter((i) => calendarFeatures(S.days[i]).ramadan === first.ramadan).length;
  return { from: ctx.days[0], to: ctx.days[ctx.days.length - 1], lead, H, model, calendar: first, items,
    regimeDays: sameRegime, historyDays: ctx.idx.length };
}

export { calendarFeatures, addDays, dayDiff };
