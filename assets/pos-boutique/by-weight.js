/* Supermarché · les articles vendus au poids (et au litre).
 *
 * Un article du catalogue peut porter `soldBy: 'kg'` (ou 'l') : son prix est
 * alors celui du kilo. Au comptoir, chaque pesée devient un article VIRTUEL posé
 * dans la projection de vente P, comme une pièce « sans étiquette »
 * (odd-box.js) : « Tomates · 0,750 kg » à 6,00. Les totaux, la remise, le reçu
 * et le Z la lisent donc sans un seul chemin d'argent neuf.
 *
 * Son identifiant dit tout : `kg~<grammes>~<centimes du kilo>~<article>`, et
 * `<centimes du kilo>=<centimes de la ligne>` quand le client a demandé une
 * somme (« pour 20 dirhams ») ou que la balance l'a imprimée : le gramme rond
 * tombait à côté, 20,04 au lieu de 20,00. Une
 * resynchro du catalogue, un ticket en attente ou un rechargement la refont
 * donc à partir de lui seul, au prix du moment où elle a été pesée.
 *
 * Vers le serveur, la ligne redevient l'article du catalogue, avec sa quantité
 * en kilos (wireLine). Le stock du catalogue compte en entiers : les grammes
 * s'additionnent sur la caisse et sortent par kilos ronds (moveKilos).
 *
 * Aucun DOM ici : des règles, lues par tools/supermarket-till-test.mjs. */
const RE = /^(kg|l)~(\d{1,7})~(\d{1,9})(?:=(\d{1,9}))?~(.+)$/;
export const isWeighed = (pid) => RE.test(String(pid || ''));
export function parseWeighed(pid) {
  const m = RE.exec(String(pid || ''));
  return m ? { unit: m[1], grams: +m[2], kg: +m[2] / 1000, perCents: +m[3], per: +m[3] / 100, asked: m[4] ? +m[4] : 0, total: m[4] ? +m[4] / 100 : weighedTotal(+m[3], +m[2]), of: m[5] } : null;
}
/* L'article du catalogue derrière une ligne, pesée ou non. */
export const basePid = (pid) => { const k = parseWeighed(pid); return k ? k.of : pid; };
export const sellsByWeight = (p) => !!p && (p.soldBy === 'kg' || p.soldBy === 'l');

export const weighedPid = (pid, unit, grams, per, asked) =>
  `${unit === 'l' ? 'l' : 'kg'}~${Math.max(1, Math.round(grams))}~${Math.max(0, Math.round((+per || 0) * 100))}${asked > 0 ? '=' + Math.round(asked * 100) : ''}~${pid}`;
/* Le prix d'une pesée, au centime, sans erreur de flottant. */
export const weighedTotal = (perCents, grams) => Math.round((Math.round(perCents) * Math.round(grams)) / 1000 + 1e-9) / 100;
/* Combien de grammes pour « 20 dirhams d'olives ». */
export const gramsFor = (amount, per) => (per > 0 ? Math.max(1, Math.round((amount / per) * 1000)) : 0);

const WEIGHT = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
export const weightLabel = (grams, unit) => `${WEIGHT.format(grams / 1000)} ${unit === 'l' ? 'L' : 'kg'}`;

/* L'article virtuel : celui du catalogue, au prix et au nom de la pesée. Sans
   tailles ni variantes : aucun stock à vérifier ligne par ligne. */
export function weighedProduct(pid, base) {
  const k = parseWeighed(pid);
  if (!k || !base) return null;
  const { sizes, sizeList, _variants, ...rest } = base;
  return { ...rest, id: pid, of: k.of, weighed: true, name: `${base.name} · ${weightLabel(k.grams, k.unit)}`,
    price: k.total, cost: Math.round((+base.cost || 0) * k.grams / 10) / 100,
    sizes: {}, _variants: [] };
}
/* Repose dans P les pesées d'un ticket après une reconstruction du catalogue. */
export function weighedInject(P, ticket) {
  ((ticket && ticket.lines) || []).forEach((ln) => {
    if (!ln || P[ln.pid]) return;
    const k = parseWeighed(ln.pid), p = k && weighedProduct(ln.pid, P[k.of]);
    if (p) P[ln.pid] = p;
  });
}
/* La promotion du kilo, ramenée à la pesée. */
export function weighedPromo(pid, pr) {
  const k = parseWeighed(pid);
  return k && pr ? { ...pr, price: weighedTotal(Math.round(pr.price * 100), k.grams), was: weighedTotal(Math.round(pr.was * 100), k.grams) } : pr;
}

/* « TU » et une couleur unique n'ont rien à dire dans un supermarché. */
export const plainSize = (size) => (/^(TU|U|UNI|UNIQUE)$/i.test(String(size || '').trim()) ? '' : String(size || ''));

/* Une ligne telle que le serveur la range : l'article vrai, sa quantité (en kilos
   quand elle est pesée) et son coût par unité. Panier, vente d'origine et avoir
   passent tous par ici : un retour retrouve toujours la ligne vendue. */
export function wireLine(ln, P, qty) {
  const n = qty == null ? Math.max(1, Number(ln.qty) || 1) : qty;
  const k = parseWeighed(ln.pid), pid = k ? k.of : (ln.pid || ''), p = P[pid];
  const cost = p && +p.cost > 0 ? { unitCost: Math.round(+p.cost * 100) / 100 } : {};
  return {
    itemId: pid, variantId: [pid, ln.size || '', ln.color || ''].join(':'),
    name: k ? (p && p.name) || String(ln.name || 'Article').replace(/ · [\d\s,.]+ (kg|L)$/, '') : null,
    qty: k ? Math.round(k.grams * n) / 1000 : n, unit: k ? k.unit : 'piece',
    supplierId: (p && p.supplierId) || '', ...cost,
  };
}
/* Le chemin inverse : une vente relue du serveur redevient une pesée. */
export function unwireLine(line, item) {
  const unit = String((line && line.unit) || '').toLowerCase();
  if (!item || !(unit === 'kg' || unit === 'l')) return null;
  const qty = Number(line.qty) || 0, total = Number(line.total) || 0;
  if (!(qty > 0)) return null;
  const pid = weighedPid(item.id, unit, qty * 1000, total / qty, total);
  return { pid, unit: total, name: `${item.name} · ${weightLabel(qty * 1000, unit)}` };
}

/* Le stock, en kilos ronds. `move(pid, kilos)` écrit au catalogue. Le reste, au
   plus une demi-unité, attend sur la caisse, boutique par boutique. */
const restKey = (slug) => 'kiwi:weighedRest:v1:' + (slug || 'local');
export function moveKilos(pid, size, delta, slug, move) {
  const k = parseWeighed(pid);
  if (!k) return true;
  let rest = {};
  try { rest = JSON.parse(localStorage.getItem(restKey(slug)) || '{}') || {}; } catch (_) {}
  const key = `${k.of}|${size}`, sum = (Number(rest[key]) || 0) + Math.round(k.grams * delta);
  const whole = Math.round(sum / 1000);
  const ok = whole ? move(k.of, whole) : true;
  if (ok) { const left = sum - whole * 1000; if (left) rest[key] = left; else delete rest[key]; }
  try { localStorage.setItem(restKey(slug), JSON.stringify(rest)); } catch (_) {}
  return ok;
}

/* L'étiquette d'une balance : EAN-13 qui commence par 21 à 29. Les chiffres 1 à 7
   nomment l'article, 8 à 12 disent le poids en grammes OU le prix en centimes
   (chaque balance est réglée d'une façon). null quand ce n'en est pas une. */
export function scaleLabel(code) {
  const c = String(code || '');
  if (!/^2[1-9]\d{11}$/.test(c)) return null;
  let s = 0;
  for (let i = 0; i < 12; i++) s += +c[i] * (i % 2 ? 3 : 1);
  if ((10 - (s % 10)) % 10 !== +c[12]) return null;
  return { item: c.slice(0, 7), plu: String(+c.slice(2, 7)), value: +c.slice(7, 12) };
}
/* Les codes sous lesquels l'article d'une étiquette de balance peut être rangé. */
export const scaleKeys = (s) => [...new Set([s.item, s.item.slice(2), s.plu])];
