/* Kiwi AI · le point d'équilibre d'un changement de prix, au serveur comme à l'écran (il suit les lignes cochées). */
const r1 = (x) => Math.round(x * 10) / 10;
/* Le prix monte : les ventes qu'on peut perdre sans y perdre. Il baisse : ce qu'il faut vendre en plus. Rien sans le coût de tous les articles. */
export function breakEven(rows) {
  if (!rows.length || rows.some((x) => x.margin_left == null)) return null; const after = rows.reduce((t, x) => t + x.margin_left * x.q, 0), effect = rows.reduce((t, x) => t + x.effect, 0), before = after - effect;
  if (!(before > 0) || !(after > 0) || Math.abs(effect) < 0.01) return null; return effect > 0 ? { up: true, pct: r1((1 - before / after) * 100) } : { up: false, pct: r1((before / after - 1) * 100) };
}
