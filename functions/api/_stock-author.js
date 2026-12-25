/* QUI A TOUCHÉ AU STOCK, ET LA LIGNE DIT-ELLE VRAI ? (boutique, maison)
 *
 * Dans une boutique, le stock EST le catalogue. La ligne d'historique qu'une
 * caisse envoie ensuite (« mz-<mouvement> », assets/maison-stock-movements.js)
 * ne demande rien : elle raconte un stock qui a déjà bougé. La refuser faute de
 * code responsable, comme pour un registre de restaurant, laissait trois pièces
 * reçues au comptoir entrer dans le stock sans date ni auteur, et le patron n'en
 * savait rien (25 déc. 2026 : 94 lignes ainsi mises de côté chez deux boutiques).
 *
 * toldByCatalog() dit donc lesquelles racontent un mouvement que le catalogue de
 * CE magasin porte vraiment. Celles-là passent, avec la personne que le serveur
 * peut prouver ; un nom qu'il ne peut pas prouver reste écrit, marqué comme tel
 * (meta.unproven). Les autres gardent la règle d'avant : le code d'un responsable. */
import { operatorActor } from '../auth/_lib.js';
import { sessionPerson } from './_permissions.js';
import { readTillSellerProof } from './_seller.js';
import { loadParts } from './_catalog-parts.js';

const FRESH_MS = 10 * 60000;   // au-delà, la personne en poste n'est peut-être plus celle du geste
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const plain = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/* La personne que le serveur connaît, ou '' : la preuve de la caisse d'abord (la
 * tablette du patron peut porter aussi sa session), puis la session du tableau de
 * bord, puis un opérateur Kiwi. */
export async function stockAuthor(request, env, merchant, body) {
  try {
    const till = await readTillSellerProof(body && body.seller && body.seller.proof, env.AUTH_SECRET, merchant);
    if (till) return till.name;
  } catch (_) {}
  try {
    const who = await sessionPerson(request, env);
    if (who && who.owner) return String((who.code && who.code.name) || 'Propriétaire').slice(0, 100);
    if (who && who.staff && who.staff.name) return String(who.staff.name).slice(0, 100);
  } catch (_) {}
  try { if ((await operatorActor(request, env)).id) return 'Équipe Kiwi'; } catch (_) {}
  return '';
}

function parsed(m) { try { return JSON.parse(m.meta || 'null') || {}; } catch (_) { return {}; } }
export function tellsCatalog(m) {
  if (!/^mz-/.test(String(m && m.id))) return false;
  const module = parsed(m).module;
  return module === 'boutique' || module === 'maison';
}

/* Les ids de `list` que le catalogue confirme, avec leur heure. Trois preuves
 * possibles : le mouvement lui-même (même déclinaison, même quantité) ; un état
 * posé (« abs-<déclinaison>-<instant> », « ini-<déclinaison> » à la création,
 * « del-<déclinaison> » à la suppression, dont l'avant et l'après font la quantité) ;
 * ou un socle plus récent que la ligne :
 * le catalogue a été recompté ou replié depuis, son stock contient déjà ce geste.
 * L'article doit être celui de la déclinaison : sans cela, une ligne inventée sur
 * une déclinaison vraie ferait bouger un ingrédient du registre. */
export async function toldByCatalog(env, merchant, list) {
  const mine = (list || []).filter(tellsCatalog);
  const told = new Map();
  if (!mine.length) return told;
  const row = await loadParts(env.DB, merchant, await env.DB.prepare('SELECT data FROM catalogs WHERE merchant = ?').bind(merchant).first());
  if (!row || !row.data) return told;
  const doc = JSON.parse(row.data);
  const wanted = new Set(mine.map((m) => m.id.slice(3)));
  const moves = new Map(), variants = new Map(), products = new Set();
  (doc.moves || []).forEach((x) => { if (x && wanted.has(String(x.id))) moves.set(String(x.id), x); });
  (doc.variants || []).forEach((v) => { if (v) variants.set(String(v.id), v); });
  (doc.products || []).forEach((p) => { if (p) products.add(String(p.id)); });
  const gone = new Map(Object.entries(doc.removed && typeof doc.removed === 'object' ? doc.removed : {}));
  for (const m of mine) {
    const key = m.id.slice(3), move = moves.get(key), v = variants.get(m.variantId);
    if (v ? String(v.productId) !== m.itemId : !(products.has(m.itemId) || gone.has(m.itemId))) continue;
    if (move) {
      if (String(move.vid) === m.variantId && Math.round(num(move.d)) * 1000 === m.qtyMilli) told.set(m.id, num(move.at) || num(m.occurredTs));
      continue;
    }
    const abs = /^abs-(.+)-(\d{10,16})$/.exec(key), left = /^del-(.+)$/.exec(key), set = abs || left || /^ini-(.+)$/.exec(key);
    if (set && set[1] !== m.variantId) continue;
    if (left && v) continue;   // supprimée là-bas, encore ici : la ligne reviendra
    const when = abs ? Number(abs[2]) : num(m.occurredTs);
    const base = v ? num(v.baseAt || v.stockAt) : num(gone.get(m.variantId));
    if (set) {
      const { before, after } = parsed(m);
      if (Math.round((num(after) - num(before)) * 1000) !== m.qtyMilli) continue;
      if (v && base === when && num(after) !== num(v.base)) continue;
    }
    if (base >= when) told.set(m.id, when);
  }
  return told;
}

/* Le nom à garder sur une ligne que personne n'a eu à autoriser. */
export function signLine(m, author, now) {
  if (author && plain(author) === plain(m.actor)) return;
  if (!m.actor) { if (author && Math.abs(now - num(m.occurredTs)) < FRESH_MS) m.actor = author; return; }
  m.meta = JSON.stringify({ ...parsed(m), unproven: 1 });
}
