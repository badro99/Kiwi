// GET /api/product-lookup?merchant=<slug>&code=<code-barres>
//
// Un supermarché reçoit des articles qui portent déjà le code du fabricant. Ce
// code dit partout la même chose : une bouteille de Sidi Ali se scanne pareil à
// Tanger et à Agadir. On demande donc son nom à une base publique avant de le
// faire taper. Le commerçant vérifie, met son prix, et l'article est créé.
//
// La source est Open Food Facts et ses bases sœurs (licence ODbL, citée à
// l'écran). Rien du magasin ne part : seul le code voyage, sous un nom
// d'appelant neutre. Toujours fail-soft : code absent, service lent ou coupé,
// la réponse est { found:false } et la fiche se remplit à la main.
import { json } from '../auth/_lib.js';
import { tenantFor } from './_private.js';

const SOURCES = ['world.openfoodfacts.org', 'world.openbeautyfacts.org', 'world.openproductsfacts.org'];
const WAIT_MS = 3500;
const FIELDS = 'code,product_name,product_name_fr,brands,quantity,categories_tags';

/* Un code de fabricant seulement : 8 à 14 chiffres, clé de contrôle juste. Les
   préfixes 2x sont internes au magasin (étiquettes Kiwi, balances). */
export function makerCode(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!/^\d+$/.test(s) || ![8, 12, 13, 14].includes(s.length)) return '';
  let sum = 0;
  for (let i = s.length - 2; i >= 0; i--) sum += (s.charCodeAt(i) - 48) * ((s.length - i) % 2 === 0 ? 3 : 1);
  if ((10 - (sum % 10)) % 10 !== s.charCodeAt(s.length - 1) - 48) return '';
  const gtin = s.padStart(13, '0');
  return s.length !== 8 && /^2/.test(gtin.slice(-13)) ? '' : s;
}

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const plain = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* « Eau minérale » + « Sidi Ali » + « 1.5 L » → « Sidi Ali Eau minérale 1,5 L ». */
export function productName(p) {
  const base = clean(p && (p.product_name_fr || p.product_name), 60);
  /* La marque, pas la société : « COCA-COLA SERVICES SA/NV » ne se lit pas sur un rayon. */
  const brand = clean(String((p && p.brands) || '').split(',').find((b) => b.trim() && !/(^|[\s/])(services?|s\.?a\.?|nv|s\.?r\.?l\.?|sarl|sas|gmbh|ltd|inc|company|groupe?)(?=[\s/.]|$)/i.test(b)) || '', 30);
  if (!base && !brand) return '';
  const size = clean(p && p.quantity, 14).replace(/ e$/, '').replace(/(\d)\.(\d)/g, '$1,$2').replace(/(\d)\s*(kg|g|l|ml|cl)\b/gi, (_, n, u) => `${n} ${u.toLowerCase() === 'l' ? 'L' : u.toLowerCase()}`);
  const has = (part) => part && plain(base).replace(/ /g, '').includes(plain(part).replace(/ /g, ''));
  const name = [brand && !has(brand) ? brand : '', base, size && !has(size) ? size : ''].filter(Boolean).join(' ').slice(0, 80), letters = base.replace(/[^\p{L}]/gu, '');
  /* Une fiche écrite tout en minuscules ou tout en capitales : un nom de rayon a une majuscule par mot. */
  return letters && (letters === letters.toLowerCase() || (letters.length > 5 && letters === letters.toUpperCase()))
    ? name.toLowerCase().replace(/\p{L}{3,}/gu, (w) => w[0].toUpperCase() + w.slice(1)).replace(/(\d) l\b/g, '$1 L') : name;
}

/* Le rayon probable, en un mot-clé que l'écran traduit (assets/market-stock.js). */
/** @type {[string, RegExp][]} */
const AISLES = [
  ['frozen', /frozen|surgel/], ['baby', /baby|infant|diaper|bebe/], ['drinks', /beverages|waters|sodas|juices|drinks|boissons/],
  ['dairy', /dairies|milk|yogurt|cheese|butter|fromage|lait/], ['breakfast', /coffee|teas|breakfast|cereals-and-their|spreads|honey|jams|chocolate-powder/],
  ['sweets', /biscuits|chocolates|candies|confectioner|snacks|cakes|chips/], ['bakery', /breads|pastries|viennoiser/],
  ['canned', /canned|tomato|sauces|condiments|fishes|olives/], ['dry', /pastas|rices|flours|cereals|legumes|oils|sugars|salts|spices|couscous|semolina|groceries/],
];
export function aisleOf(host, tags) {
  if (host.includes('beauty')) return 'hygiene';
  const all = (Array.isArray(tags) ? tags : []).join(' ').toLowerCase();
  const hit = AISLES.find(([, re]) => re.test(all));
  return hit ? hit[0] : host.includes('products') ? 'cleaning' : '';
}

/** @returns {Promise<{ sure: boolean, name?: string, aisle?: string }>} */
async function ask(host, code) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const r = await fetch(`https://${host}/api/v2/product/${code}.json?fields=${FIELDS}`, {
      headers: { 'User-Agent': 'product-lookup/1.0', Accept: 'application/json' }, signal: stop.signal,
    });
    if (r.status === 404) return { sure: true };
    if (!r.ok) return { sure: false };
    const d = await r.json();
    const name = d && Number(d.status) === 1 ? productName(d.product) : '';
    return name ? { sure: true, name, aisle: aisleOf(host, d.product.categories_tags) } : { sure: true };
  } catch (_) { return { sure: false }; } finally { clearTimeout(t); }
}

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const code = makerCode(url.searchParams.get('code'));
  const merchant = await tenantFor(request, env, url.searchParams.get('merchant') || '', { strict: true, allowPending: true });
  if (!merchant) return json({ error: 'forbidden-merchant' }, 403);
  if (!code) return json({ ok: true, found: false });

  /* Le même code revient d'un magasin à l'autre : la réponse, qui ne dit rien
     d'eux, se garde au bord du réseau. */   // v2 : les noms gardés portaient encore la société (30 déc. 2026)
  const shelf = globalThis.caches && globalThis.caches.default;
  const key = new Request(`https://product-lookup.internal/v2/${code}`);
  if (shelf) { try { const kept = await shelf.match(key); if (kept) return json(await kept.json()); } catch (_) {} }

  const food = await ask(SOURCES[0], code);
  let hit = food.name ? food : null, sure = food.sure;
  if (!hit) {
    const rest = await Promise.all(SOURCES.slice(1).map((h) => ask(h, code)));
    hit = rest.find((r) => r.name) || null; sure = sure && rest.every((r) => r.sure);
  }
  const body = hit ? { ok: true, found: true, name: hit.name, aisle: hit.aisle, source: 'Open Food Facts' } : { ok: true, found: false };
  /* Un service coupé n'est pas un code inconnu : rien n'est gardé dans ce cas. */
  if (shelf && (hit || sure)) {
    const put = shelf.put(key, new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${hit ? 2592000 : 86400}` } })).catch(() => {});
    if (waitUntil) waitUntil(put); else await put;
  }
  return json(body);
}
