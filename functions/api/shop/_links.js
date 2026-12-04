/* Kiwi Commerce · les pièces d'un site relié à la caisse (store doc `weblinks`).
 *
 * Un site fait sur mesure (Vogue Home) a ses propres pièces : une photo
 * détourée, un nom propre, une adresse (`p/<slug>/`). La caisse a ses propres
 * articles : un code fournisseur, un prix, un stock, des codes-barres. Ce
 * document les relie, une pièce du site à un article de la caisse :
 *
 *   { site: 'https://…/', links: { '<slug>': { p, v, n } | { x: true } } }
 *
 *   p  l'article de la caisse        v  sa déclinaison (vide : la seule qu'il a)
 *   n  le nombre de pièces de caisse qu'une pièce du site contient (un lot de 6
 *      verres vendu à l'unité en caisse : n = 6), 1 par défaut
 *   x  « pas en caisse » : l'équipe a regardé, la pièce n'y est pas
 *
 * Dès qu'un magasin a relié une pièce, sa boutique en ligne ne montre et
 * n'accepte QUE les pièces reliées (et photographiées) : un article de caisse
 * enregistré sans photo, ou presque épuisé, n'apparaît pas en ligne par
 * hasard. Le propriétaire écrit (OWNER_EDIT_FEATURES) depuis Boutique en ligne
 * › Relier ; la vitrine le relit avec le catalogue (GET /api/shop/catalog). */

const FEATURE = 'weblinks';
export const WEBLINKS_FEATURE = FEATURE;
export const MAX_LINKS = 3000;
export const MAX_LOT = 24;

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const id = (v) => { const s = typeof v === 'string' ? v.trim() : ''; return /^[A-Za-z0-9_.:-]{1,64}$/.test(s) ? s : ''; };

/* L'adresse du site (https, ou http sur la machine de développement), qui sert
   au tableau de bord à lire la liste des pièces (pieces.json) et leurs photos. */
function siteUrl(v) {
  const s = typeof v === 'string' ? v.trim().slice(0, 200) : '';
  if (!s) return '';
  let u;
  try { u = new URL(s); } catch (_) { return ''; }
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  if (!(u.protocol === 'https:' || (local && u.protocol === 'http:'))) return '';
  if (u.username || u.password || u.search || u.hash) return '';
  const path = u.pathname.endsWith('/') ? u.pathname : u.pathname + '/';
  return u.origin + path;
}

export function cleanWebLinks(raw, ts) {
  const d = obj(raw);
  const links = {};
  let n = 0;
  for (const [slug, r0] of Object.entries(obj(d.links))) {
    if (n >= MAX_LINKS) break;
    if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) continue;
    const r = obj(r0);
    if (r.x === true) { links[slug] = { x: true }; n++; continue; }
    const p = id(r.p);
    if (!p) continue;
    const lot = Math.round(Number(r.n));
    links[slug] = { p, v: id(r.v), n: Number.isFinite(lot) ? Math.min(MAX_LOT, Math.max(1, lot)) : 1 };
    n++;
  }
  return { site: siteUrl(d.site), links, updatedTs: Math.max(0, Number(ts) || 0) };
}

export async function readWebLinks(env, merchant) {
  try {
    const row = await env.DB.prepare('SELECT data, updated_ts FROM store_docs WHERE merchant = ? AND feature = ?')
      .bind(merchant, FEATURE).first();
    if (!row || !row.data) return null;
    const doc = JSON.parse(row.data);
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
    return cleanWebLinks(doc, Number(doc.updatedTs) || Number(row.updated_ts) || 0);
  } catch (_) { return null; }
}

/* Les liens qui tiennent dans CE catalogue : l'article existe, il n'est pas
   archivé ni retiré de la boutique (online false), il a une photo, et la
   déclinaison nommée est bien à lui (vide : sa seule déclinaison).
   → null quand le magasin n'a relié aucune pièce (la boutique reste en mode
   « tout le catalogue », celui des boutiques Kiwi Commerce classiques). */
export function resolveLinks(catalog, doc) {
  const entries = Object.entries((doc && doc.links) || {}).filter(([, l]) => l && l.p);
  if (!entries.length) return null;
  const products = new Map((catalog.products || []).map((p) => [p && p.id, p]));
  const byProduct = new Map();
  for (const v of catalog.variants || []) {
    if (!v || !v.id) continue;
    if (!byProduct.has(v.productId)) byProduct.set(v.productId, []);
    byProduct.get(v.productId).push(v);
  }
  const out = [];
  for (const [slug, l] of entries) {
    const p = products.get(l.p);
    if (!p || p.archived || p.online === false || !p.photo) continue;
    const vs = byProduct.get(p.id) || [];
    const v = l.v ? vs.find((x) => x.id === l.v) : vs.length === 1 ? vs[0] : null;
    if (!v) continue;
    out.push({ slug, productId: p.id, variantId: v.id, n: l.n || 1 });
  }
  return out;
}
