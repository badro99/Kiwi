/* Kiwi AI · aucun chiffre inventé.
 *
 * Tout nombre écrit par le modèle doit venir d'une recherche de la conversation, ou de la bouche du
 * patron. On relit la réponse phrase par phrase avant de l'afficher : une phrase dont un chiffre
 * n'est nulle part ne s'affiche pas. Un arrondi honnête (59 262 → 59 000) passe, un calcul de tête non. */
const DIGIT = /[\u0660-\u0669]/g, SPACE = /[\u00a0\u202f\u2009]/g;
const plain = (s) => String(s).replace(DIGIT, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, '.').replace(/٬/g, ' ').replace(SPACE, ' ');
/* 1 234,50 · 1,234.50 · 12.5 · 1234 */
const NUMBER = /(?<![\d\p{L}])\d{1,3}(?:([ ,.])\d{3})(?:\1\d{3})*(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d+)?/gu;

/* Les valeurs possibles d'un nombre écrit : « 1,234 » vaut 1234 en anglais et 1,234 en français. */
function values(raw) {
  const out = new Set(), g = /^\d{1,3}([ ,.])\d{3}(?:\1\d{3})*(?:([.,])(\d{1,2}))?$/.exec(raw);
  if (g) out.add(Number(raw.split(g[1]).join('').replace(',', '.').replace(/(\d+)$/, '$1')) || Number(raw.replace(/[ ,.](?=\d{3})/g, '').replace(',', '.')));
  if (!/ /.test(raw)) { const n = Number(raw.replace(',', '.')); if (Number.isFinite(n)) out.add(n); }
  return [...out].filter(Number.isFinite);
}
export function numbersIn(text) {
  const s = plain(text), out = [];
  for (const m of s.matchAll(NUMBER)) out.push({ raw: m[0], at: m.index, end: m.index + m[0].length, values: values(m[0]), decimals: (/[.,](\d{1,2})$/.exec(m[0]) || [, ''])[1].length, after: s.slice(m.index + m[0].length, m.index + m[0].length + 14), before: s.slice(Math.max(0, m.index - 3), m.index) });
  return out;
}
const MONEY = /^\s?(?:mad|dhs?|dirhams?|درهم|د\.م|%|٪|pour ?cent|percent|k\b|mille|millions?|ألف|الف|مليون)/i, SCALE = /^\s?(k\b|mille|millions?|ألف|الف|مليون)/i;
const priced = (n) => MONEY.test(n.after.replace(/^\*+/, ''));
/* Ce qui est connu : les nombres des recherches. Un nombre lu dans un texte (une date, une heure) ne prouve pas un montant, sauf s'il en est un (« 30 % », « 500 DH »). */
export function makeKnown() {
  const hard = new Set(), soft = new Set(), said = new Set();
  const put = (v) => { if (typeof v === 'number' && Number.isFinite(v)) hard.add(Math.abs(v)); else if (typeof v === 'string') { for (const n of numbersIn(v)) for (const x of n.values) (priced(n) ? hard : soft).add(x); } else if (Array.isArray(v)) { soft.add(v.length); v.forEach(put); totals(v); } else if (v && typeof v === 'object') Object.values(v).forEach(put); };
  /* « ces trois-là font 10 220 MAD » : le total des premières lignes d'une liste est un vrai calcul, on l'accepte. */
  const totals = (l) => { const rows = l.slice(0, 8).filter((x) => x && typeof x === 'object' && !Array.isArray(x)); if (rows.length < 2) return; for (const k of Object.keys(rows[0])) { let t = 0; for (let i = 0; i < rows.length && typeof rows[i][k] === 'number'; i++) { t += rows[i][k]; if (i) hard.add(Math.abs(t)); } } };
  const near = (n, k, unit = 1) => {
    for (const v of n.values) {
      if (Math.abs(k / unit - v) <= 0.5001 * 10 ** -n.decimals) return true;
      /* « environ 59 000 » pour 59 262 : au plus un pour cent d'écart, sur un nombre rond. */
      if (unit === 1 && v >= 100 && Number.isInteger(v) && v % (v >= 10000 ? 500 : v >= 1000 ? 50 : 10) === 0 && Math.abs(k - v) <= v * 0.011) return true;
    }
    return false;
  };
  /* « 1 000 de loyer en moins » : par an 12 000, et le loyer moins 1 000. Le nombre du patron, multiplié par un temps ou retiré d'un chiffre connu, se vérifie ici ; tout autre calcul passe par l'outil calc. */
  const owner = (text) => { for (const n of numbersIn(text)) for (const x of n.values) if (x > 0) { said.add(x); (priced(n) ? hard : soft).add(x); } };
  const derived = (n) => { for (const u of said) { for (const k of [2, 3, 4, 6, 7, 12, 26, 30, 31, 52, 365]) if (near(n, u * k)) return true; for (const f of hard) if (f !== u && (near(n, f + u) || near(n, Math.abs(f - u)))) return true; } return false; };
  const has = (n, { unit = 1, money = false } = {}) => { for (const k of hard) if (near(n, k, unit)) return true; if (!money) for (const k of soft) if (near(n, k, unit)) return true; return derived(n); };
  /* Un calcul part de chiffres connus, de ceux du patron, ou d'une hypothèse ronde (« 900 de plus en publicité »). Un nombre précis sorti de nulle part est refusé : il deviendrait « vérifié » en passant par la calculatrice. */
  const CONST = new Set([365, 1.2, 1.1, 1.14, 1.07, 4.33, 4.345, 52]);
  const strangers = (expr) => { const out = []; for (const m of plain(expr).replace(/(\d)[ ,](?=\d{3}(?!\d))/g, '$1').matchAll(/\d+(?:\.\d+)?/g)) { const v = Number(m[0]), n = { values: [v], decimals: (/\.(\d+)$/.exec(m[0]) || [, ''])[1].length }; if (CONST.has(v) || has(n)) continue; if (m[0].replace('.', '').replace(/^0+|0+$/g, '').length <= 2) { hard.add(v); continue; } out.push(m[0]); } return out; };
  return { put, owner, has, strangers, size: () => hard.size + soft.size };
}
/* Un petit nombre sans unité (« 3 raisons », « d'ici 2 jours ») n'est pas un chiffre du commerce. */
export function unsupported(text, known) {
  const bad = [];
  for (const n of numbersIn(text)) {
    const scale = SCALE.exec(n.after.replace(/^\*+/, '')), unit = !scale ? 1 : /^million|مليون/i.test(scale[1]) ? 1e6 : 1e3, money = priced(n);
    if (known.has(n, { unit, money }) || (unit > 1 && known.has(n, { money }))) continue;
    if (!money && !n.decimals && n.values.every((v) => v <= 10)) continue;
    bad.push(n.raw);
  }
  return bad;
}

/* Découpe ce qui arrive en phrases entières ; le reste attend la suite. */
export function sentences(buffer) {
  const out = []; let from = 0; const r = /(?:[.!?؟…]+["»”)\]*]*(?=\s)|\n+)/g; let m;
  while ((m = r.exec(buffer))) {
    const end = m.index + m[0].length, piece = buffer.slice(from, end);
    /* « M. », « env. », « 1. » en début de ligne ne finissent pas une phrase. */
    if (/(?:^|\s)(?:\d{1,2}|m|mme|env|ex|etc|art|no|n°|st|vs|approx)\.$/i.test(piece)) continue;
    out.push(piece); from = end;
  }
  return { ready: out, rest: buffer.slice(from) };
}
