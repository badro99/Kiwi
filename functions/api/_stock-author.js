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
import { lineKind } from './_stock-lines.js';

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

/* CE QUE LA LIGNE A LE DROIT DE DIRE. Son mot à l'écran (meta.type) et son motif
 * (reason) suivent celui du mouvement qu'elle raconte : une vente ne se raconte pas
 * en perte, ni une perte en vente. Le même tableau que l'appareil (TYPES et ALIAS de
 * assets/maison-stock-movements.js), tenu par tools/shop-stock-witness-test.mjs.
 * « manual » (Correction) reste toujours permis : c'est le mot des anciennes versions. */
const SAID = {
  initial: 'opening', reception: 'receipt', reassort: 'receipt', 'retour-client': 'sale-reversal', remboursement: 'sale-reversal',
  'transfert-in': 'transfer-in', 'correction-in': 'manual', 'comptage-in': 'count', vente: 'sale', emballage: 'sale', casse: 'loss', perte: 'loss',
  echantillon: 'gift', 'usage-interne': 'staff-meal', 'retour-fourn': 'supplier-return', 'transfert-out': 'transfer-out',
  'correction-out': 'manual', 'comptage-out': 'count', retrait: 'manual',
};
const WORDS = {
  receipt: 'reception', retour: 'retour-client', 'return': 'retour-client', remb: 'remboursement', 'transf-in': 'transfert-in', 'transf-out': 'transfert-out',
  loss: 'perte', expiry: 'perte', echant: 'echantillon', gift: 'echantillon', interne: 'usage-interne', 'staff-meal': 'usage-interne',
  'retour-f': 'retour-fourn', 'supplier-return': 'retour-fourn', comptage: 'comptage-in', count: 'comptage-in', inventaire: 'comptage-in', 'vente-scan': 'vente',
};
export function reasonOfMove(why, d) {
  const word = String(why || '').split(' ')[0], type = WORDS[word] || word;
  if (type === 'transfert') return d > 0 ? 'transfer-in' : 'transfer-out';
  if (type === 'reception' && d < 0) return 'supplier-return';
  return SAID[type] || 'manual';
}
export function honestType(m) {
  if (!tellsCatalog(m)) return;
  const meta = parsed(m);
  if (!meta.type || SAID[meta.type] === m.reason) return;
  delete meta.type;   // la page retombe sur « Correction », entrée ou sortie
  m.meta = JSON.stringify(meta);
}

function parsed(m) { try { return JSON.parse(m.meta || 'null') || {}; } catch (_) { return {}; } }
export function tellsCatalog(m) {
  if (!/^mz-/.test(String(m && m.id))) return false;
  const module = parsed(m).module;
  return module === 'boutique' || module === 'maison';
}

/* Les ids de `list` que le catalogue confirme : { at, cost, late }. Trois preuves
 * possibles : le mouvement lui-même (même déclinaison, même quantité, même motif,
 * et écrit par un appareil : le serveur raconte déjà les siens) ; un état
 * posé (« abs-<déclinaison>-<instant> », « ini-<déclinaison> » à la création,
 * « del-<déclinaison> » à la suppression, dont l'avant et l'après font la quantité) ;
 * ou un socle plus récent que la ligne :
 * le catalogue a été recompté ou replié depuis, son stock contient déjà ce geste.
 * Cette dernière ne dit pas QUEL geste : la ligne reste, marquée `late`, et la page
 * écrit « Reçue en retard, non vérifiée ».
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
  const moves = new Map(), variants = new Map(), products = new Map();
  (doc.moves || []).forEach((x) => { if (x && wanted.has(String(x.id))) moves.set(String(x.id), x); });
  (doc.variants || []).forEach((v) => { if (v) variants.set(String(v.id), v); });
  (doc.products || []).forEach((p) => { if (p) products.set(String(p.id), p); });
  const gone = new Map(Object.entries(doc.removed && typeof doc.removed === 'object' ? doc.removed : {}));
  for (const m of mine) {
    const key = m.id.slice(3), move = moves.get(key), v = variants.get(m.variantId);
    if (v ? String(v.productId) !== m.itemId : !(products.has(m.itemId) || gone.has(m.itemId))) continue;
    /* Le coût aussi vient du catalogue : celui de l'appareil gonflerait les pertes. */
    const p = products.get(m.itemId), cost = p && p.cost != null && p.cost !== '' && num(p.cost) >= 0 ? num(p.cost) : null;
    if (move) {
      if (String(move.vid) === m.variantId && Math.round(num(move.d)) * 1000 === m.qtyMilli && !lineKind(move)
        && (m.reason === 'manual' || m.reason === reasonOfMove(move.why, num(move.d)))) told.set(m.id, { at: num(move.at) || num(m.occurredTs), cost });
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
    if (base >= when) told.set(m.id, { at: when, cost, late: !set || base !== when });
  }
  return told;
}

/* Une ligne que personne n'a eu à autoriser : son heure et son coût sont ceux du
 * catalogue, `told` la distingue d'une correction qu'un responsable a validée, et
 * « Compté par » (by) ou un numéro lisible (refLabel) ne viennent que du serveur. */
export function tellLine(m, proof, author, now) {
  const { by, refLabel, ...said } = parsed(m);
  m.occurredTs = proof.at;
  m.unitCostRate = proof.cost == null ? null : Math.round(proof.cost * 10000);
  m.unitCostCents = proof.cost == null ? null : Math.round(proof.cost * 100);
  m.meta = JSON.stringify({ ...said, told: 1, ...(proof.late ? { late: 1 } : {}) });
  signLine(m, author, now);
}

/* Le nom à garder. */
export function signLine(m, author, now) {
  if (author && plain(author) === plain(m.actor)) return;
  if (!m.actor) { if (author && Math.abs(now - num(m.occurredTs)) < FRESH_MS) m.actor = author; return; }
  m.meta = JSON.stringify({ ...parsed(m), unproven: 1 });
}
