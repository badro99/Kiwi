/* Split allocation in centimes: one rule for the till's split engine
 * (assets/caisse/split-tender.js) and the Design 2027 split pane
 * (assets/kit/till.js). Before 5 Dec 2026 each carried its own copy and they
 * disagreed on zero and negative weights (rating 22: till#B1, tables#B0). */

/* An integer total in centimes into n shares: rounded down, the leftover
   centimes one each to the first shares. */
export function splitEqualCents(totalCents, n) {
  const count = Math.max(1, Math.floor(Number(n) || 0));
  const total = Math.round(Number(totalCents) || 0);
  const base = Math.floor(total / count);
  const left = total - base * count;
  const out = [];
  for (let i = 0; i < count; i++) out.push(base + (i < left ? 1 : 0));
  return out;
}

/* An integer total in centimes pro rata to weights. Negative or unreadable
   weights count as 0; when every weight is 0 the total splits equally.
   Leftover centimes go by largest remainder, ties to the earlier share, so the
   shares always sum to the total. */
export function splitWeightedCents(totalCents, weights) {
  const list = Array.isArray(weights) ? weights : [];
  if (!list.length) return [];
  const total = Math.round(Number(totalCents) || 0);
  const clean = list.map((w) => Math.max(0, Number(w) || 0));
  const sum = clean.reduce((s, w) => s + w, 0);
  if (!(sum > 0)) return splitEqualCents(total, clean.length);
  const raw = clean.map((w) => total * w / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((s, c) => s + c, 0);
  raw.map((r, i) => ({ i, f: r - Math.floor(r) }))
    .sort((a, b) => b.f - a.f || a.i - b.i)
    .forEach((x) => { if (left > 0) { out[x.i] += 1; left--; } });
  return out;
}
