import { normalizeModifier, validModifier, normalizeOptionGroup } from './_rules-menu-schema.js';
// /api/menu — the customer self-order menu, published per merchant.
//
// Two halves, mirroring /api/config's trust model:
//
//   GET /api/menu?merchant=<slug>   — PUBLIC read. A customer who scanned a table
//     QR (kiwi-order.html?merchant=<slug>) has NO account and NO gate cookie, so
//     this path is allow-listed past the site gate (functions/_middleware.js).
//     It returns ONLY what a customer is meant to see — the display name, the
//     trade type, and the menu itself. It reads the `menus` table and NOTHING
//     else: never PINs, sales, or account data. Absent row / no DB ⇒ a neutral
//     200 { name:'', type:'', menu:null } so the client shows a clean
//     "menu coming soon" state instead of an error.
//
//   GET /api/menu?mine=1            — the MERCHANT reading its own carte back, to
//     rebuild it in a browser that has never seen it. Same row, but resolved from
//     the session instead of taken on the client's word, and it answers the raw
//     stored carte (an empty one included) plus the slug it resolved — the
//     dashboard has to be able to tell "no carte published" from "not reachable".
//     Without this the carte existed ONLY in the localStorage of the browser that
//     typed it: a phone, an iPad or a private window showed an empty menu, and
//     then published that emptiness back over the real one (see the POST guard).
//
//   POST /api/menu                  — the merchant's dashboard mirrors ITS OWN
//     menu up. The merchant is derived from the authenticated session, NEVER from
//     the body — a client can only ever publish its own slug (same rule as
//     /api/config POST). No session / no DB ⇒ neutral no-op (503) so static hosts
//     (GitHub Pages, local) are unaffected.

import { json, readSession, readCookie, SESS_COOKIE, slugMerchant, accountSlug, slugClaimedByOther, isOperator } from '../auth/_lib.js';
import { sanitizeFormula } from './_menu-formula.js';
import { storeSuspended, storeSubscriptionPending } from './_private.js';
/* The menu promotions rule (happy hour…), shared with the till and the waiter
 * app: a classic script that registers globalThis.KiwiMenuPromos. */
import '../../assets/promo-rules.js';
import '../../assets/menu-promos.js';
const MenuPromos = () => globalThis.KiwiMenuPromos;
import { CORE, MENU_LANGS, normalizeMenuLangs } from './_menu-langs.js';
import { foreignCopy, keepHistory } from './_tenant-guard.js';
import { poke } from './_live.js';
import { merchantZone, validZone, DEFAULT_ZONE } from './_business-day.js';
import { menuEtag, menuTag, menuTagFresh, menuSignature, menuNextChange } from './_menu-etag.js';

// Normalize stored money once so arithmetic edits cannot persist sub-cent drift.
const menuAmount = (value, max) => Math.round(Math.max(0, Math.min(max, Number(value) || 0)) * 100) / 100;
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const MENU_ALLERGENS = [
  'gluten', 'crustaces', 'oeufs', 'poissons', 'arachides', 'soja', 'lait',
  'fruits_a_coque', 'celeri', 'moutarde', 'sesame', 'sulfites', 'lupin', 'mollusques',
];
const MENU_NUTRIENT_LIMITS = { kcal: 5000, protein: 500, carbs: 500, fat: 500, sugars: 500, salt: 500 };
// Media are stored as URLs (uploaded to R2 via /api/media), never as bytes. Only
// same-origin /api/media/ paths are kept: a published menu is rendered on a
// stranger's phone, so it must never be able to point that phone at an
// arbitrary external host.
function mediaUrl(v) {
  const s = str(v, 300);
  return s.indexOf('/api/media/') === 0 ? s : '';
}

// Les horaires d'ouverture, publiés AVEC la carte parce qu'ils voyagent au même
// endroit : le téléphone d'un client. Sans eux la page de commande ne peut pas
// dire « fermé, nous rouvrons demain à 12:00 » — elle prend la commande d'un
// restaurant fermé, et c'est le commerçant qui découvre le problème le matin.
//
// Même discipline que le reste du fichier : une forme, des bornes, et rien qui
// vienne du client sans être recopié champ par champ. Sept jours, deux services
// par jour, quelques exceptions — c'est tout ce qu'une page publique a besoin
// de savoir, et surtout PAS les dérogations internes (qui a ouvert hors
// horaires, quand et pourquoi ne regardent pas le public).
const HHMM = /^([01]\d|2[0-4]):([0-5]\d)$/;
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
function sanitizePeriods(raw) {
  return (Array.isArray(raw) ? raw.slice(0, 2) : [])
    .map((p) => ({ from: str(p && p.from, 5), to: str(p && p.to, 5) }))
    .filter((p) => HHMM.test(p.from) && HHMM.test(p.to) && p.from !== p.to);
}
function sanitizeHours(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const week = {};
  let any = false;
  const src = raw.week && typeof raw.week === 'object' ? raw.week : {};
  for (const d of DAY_KEYS) {
    const periods = sanitizePeriods(src[d] && src[d].periods);
    const open = !!(src[d] && src[d].open) && periods.length > 0;
    if (open) any = true;
    week[d] = { open, periods };
  }
  if (!any) return null;                       // une semaine vide n'est pas un horaire
  const exceptions = (Array.isArray(raw.exceptions) ? raw.exceptions.slice(0, 40) : [])
    .map((e) => ({
      from: str(e && e.from, 10), to: str(e && e.to, 10),
      kind: (e && e.kind) === 'hours' ? 'hours' : 'closed',
      label: str(e && e.label, 60),
      periods: sanitizePeriods(e && e.periods),
    }))
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.from) && /^\d{4}-\d{2}-\d{2}$/.test(e.to)
      && (e.kind === 'closed' || e.periods.length));
  return { v: 1, week, exceptions };
}

// Keep the stored menu small and well-shaped. We trust the merchant (it's their
// own carte) but still bound sizes so a runaway client can't bloat the row.
/* Les traductions d'une entité (assets/menu-i18n.js) : { fr|ar|en: {name,
 * desc?, h, m?} }. Additif — une carte publiée avant n'en a pas et chaque
 * surface retombe sur le libellé canonique. Bornes serrées : c'est du texte
 * qui part dans le DOM de la page client. `k` = déjà demandé à Kiwi AI, sans
 * réponse utilisable : une entrée peut n'avoir que lui, et le perdre ferait
 * redemander le même nom à chaque ouverture du tableau de bord. */
function sanitizeI18n(raw, nameMax, descMax) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const lang of MENU_LANGS) {
    const x = raw[lang];
    if (!x || typeof x !== 'object') continue;
    const name = str(x.name, nameMax).trim(), k = str(x.k, 16);
    if (!name && !k) continue;
    const e = name ? { name, h: str(x.h, 16) } : {};
    if (name && descMax && x.desc != null) e.desc = str(x.desc, descMax);
    if (name && x.m) e.m = 1;
    if (name && x.r) e.r = str(x.r, 16);
    if (k) e.k = k;
    out[lang] = e;
  }
  return Object.keys(out).length ? out : null;
}
/* Pose `i18n` sur une entité assainie quand la source en porte une. */
function withI18n(target, source, nameMax, descMax) {
  /* Un plat sans description n'en a dans aucune langue : Kiwi AI en a inventé quelques-unes. */
  const i18n = sanitizeI18n(source && source.i18n, nameMax, source && source.desc ? descMax : 0);
  if (i18n) target.i18n = i18n;
  return target;
}

function sanitizeNutrition(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const [key, max] of Object.entries(MENU_NUTRIENT_LIMITS)) {
    if (typeof raw[key] !== 'number' || !Number.isFinite(raw[key]) || raw[key] < 0 || raw[key] > max) return null;
    out[key] = raw[key];
  }
  out.perPortion = true;
  return out;
}

function withNutrition(target, source) {
  target.hideNutrition = !!(source && source.hideNutrition);
  target.nutritionComplete = false;
  if (!source || source.nutritionComplete !== true || !Array.isArray(source.allergens)) return target;
  const nutrition = sanitizeNutrition(source.nutrition);
  if (!nutrition) return target;
  const present = new Set(source.allergens.filter((key) => MENU_ALLERGENS.includes(key)));
  target.nutrition = nutrition;
  target.allergens = MENU_ALLERGENS.filter((key) => present.has(key));
  target.nutritionComplete = true;
  return target;
}

/* Un « 86 » peut avoir une fin : « épuisé jusqu'à 18 h ». `availUntil` est un
 * instant absolu (ms) posé par la caisse, qui connaît l'heure murale du
 * commerce. Il n'existe que sur un plat indisponible, et il est résolu ICI, à
 * chaque lecture : passé l'instant, le plat revient disponible pour tout le
 * monde (caisse, app serveur, OrderPro, page QR), qui relisent tous la carte
 * en boucle. Aucun minuteur, aucun appareil ne doit rester allumé pour ça.
 * Plus de sept jours, c'est une erreur de saisie : on garde le 86 sans fin
 * plutôt que d'inventer une date de retour. */
const AVAIL_UNTIL_MAX = 7 * 24 * 3600 * 1000;
export function availUntilOf(it, now) {
  const until = Math.floor(Number(it && it.availUntil));
  if (!(it && it.avail === false) || !Number.isFinite(until) || until <= 0) return null;
  if (until - now > AVAIL_UNTIL_MAX) return null;
  return until;
}

/* A carte whose promotions exceed what the published menu can hold is refused
 * with the names of the rules that would be dropped; the sanitizer stays a
 * reader's tool and keeps cutting for old rows already stored. */
export function promoOverflow(raw) {
  const report = MenuPromos().audit(raw && raw.promos);
  if (!report.ok) return { error: 'promos-too-large', omitted: report.omitted };
  const deals = Array.isArray(raw && raw.deals) ? raw.deals : [];
  if (deals.length > MenuPromos().MAX_DEALS) {
    return { error: 'promos-too-large', omitted: deals.slice(MenuPromos().MAX_DEALS).map((d) => ({ id: str(d && d.id, 40), name: str(d && d.name, 60), reason: 'deal-limit', limit: MenuPromos().MAX_DEALS })) };
  }
  return null;
}

export function sanitizeMenu(raw, now = Date.now()) {
  /** @typedef {Record<string, any>[]} Rows */
  const out = { langs: CORE.slice(), cats: /** @type {Rows} */ ([]), items: /** @type {Rows} */ ([]), stations: /** @type {Rows} */ ([]), kitchenId: '', opts: /** @type {Rows} */ ([]), formulaTemplates: /** @type {Rows} */ ([]) };
  if (!raw || typeof raw !== 'object') return out;
  out.langs = normalizeMenuLangs(raw.langs);
  // La cuisine — le poste qui reçoit tout ce qu'aucune catégorie n'envoie
  // ailleurs. Le nommer est LE réglage de routage du restaurant ; le laisser
  // tomber ici ferait retomber la caisse sur « le premier de la liste », et
  // l'ordre des onglets redeviendrait un routage déguisé.
  out.kitchenId = str(raw.kitchenId, 40);
  // Les postes de préparation, dans l'ordre voulu par le commerçant — c'est
  // l'ordre des onglets de l'écran cuisine. Un tri ou une déduplication qui le
  // bousculerait changerait ce que la cuisine voit sans qu'on l'ait demandé.
  const stations = Array.isArray(raw.stations) ? raw.stations.slice(0, 24) : [];
  out.stations = stations.map((s) => ({
    id: str(s && s.id, 40),
    name: str(s && s.name, 40),
    // #RRGGBB uniquement : cette valeur part dans un attribut style sur la
    // caisse ET sur la page client, donc rien qui ne soit pas une couleur.
    color: /^#[0-9a-fA-F]{6}$/.test(String((s && s.color) || '')) ? String(s.color) : '',
  })).filter((s) => s.id && s.name);
  // Les groupes d'options (« Type de lait », « Cuisson ») et leurs choix. C'est
  // le comptoir qui les pose au moment de la vente, donc les perdre ici ne se
  // verrait pas au tableau de bord — seulement au comptoir, où le produit
  // entrerait dans la note sans qu'on ait demandé quoi que ce soit.
  /* 80, not 40: a pack (_rules-packs.js) takes one group plus one per step. */
  const opts = Array.isArray(raw.opts) ? raw.opts.slice(0, 80) : [];
  out.opts = opts.map((g) => withI18n({
    ...normalizeOptionGroup(g),
    choices: (Array.isArray(g && g.choices) ? g.choices.slice(0, 40) : []).map((c) => withI18n({
      ...normalizeModifier(c),
    }, c, 60, 0)).filter(validModifier),
  }, g, 60, 0)).filter((g) => g.id && g.name);
  const cats = Array.isArray(raw.cats) ? raw.cats.slice(0, 60) : [];
  out.cats = cats.map((c) => withI18n({
    id: str(c && c.id, 40),
    name: str(c && c.name, 80),
    // Le poste de la catégorie : c'est ICI que vit le routage de la cuisine.
    // Vide = la cuisine. Le perdre au passage renverrait toute la carte au
    // même écran dès la prochaine relecture depuis un autre appareil.
    station: str(c && c.station, 40),
    // Les postes en plus, quand la section part à plusieurs endroits (_rules-kitchen-sides.js).
    ...(c && Array.isArray(c.also) && c.also.length ? { also: c.also.slice(0, 8).map((id) => str(id, 40)).filter(Boolean) } : {}),
    // Remis au comptoir : une commande faite seulement de ces produits ne passe pas en cuisine (assets/caisse/counter-flow.js).
    ...(c && typeof c.handNow === 'boolean' ? { handNow: c.handNow } : {}),
    // Le service par plats (courseMenu) : 1 entrées, 2 plats, 3 desserts, 0 sans service. Absent = deviné du nom.
    ...(Number.isInteger(c && c.course) && c.course >= 0 && c.course <= 3 ? { course: c.course } : {}),
    sub: Array.isArray(c && c.sub) ? c.sub.slice(0, 40).map((s) => withI18n({
      id: str(s && s.id, 40),
      name: str(s && s.name, 80),
    }, s, 80, 0)) : [],
  }, c, 80, 0)).filter((c) => c.id);
  const items = Array.isArray(raw.items) ? raw.items.slice(0, 1000) : [];
  out.items = items.map((it) => {
    const until = availUntilOf(it, now);
    const expired = until != null && until <= now;
    const item = {
      id: str(it && it.id, 40),
      name: str(it && it.name, 120),
      price: menuAmount(it && it.price, 1e7),
      catId: str(it && it.catId, 40) || null,
      subId: str(it && it.subId, 40) || null,
      desc: str(it && it.desc, 400),
      avail: !(it && it.avail === false) || expired,
      formulaOnly: !!(it && it.formulaOnly),
      // Explicit merchant opt-in: formula-only items are public by design, but
      // their media should only become a visual choice in OrderPro when asked.
      showPhotoInFormulas: !!(it && it.showPhotoInFormulas),
      archived: !!(it && it.archived),
      // Le poste de préparation (bar, cuisson, froid…). La caisse route le bon de
      // cuisine dessus ; sans ce champ dans la liste blanche il était retiré
      // silencieusement à la publication, et tous les plats d'un vrai restaurant
      // retombaient sur « cuisson ». Additif : les cartes publiées avant lui
      // renvoient une chaîne vide, et les deux pages client l'ignorent.
      station: str(it && it.station, 40),
      // Les groupes d'options portés par ce produit — des identifiants, pas des
      // copies : le libellé vit une seule fois, dans out.opts. Un groupe supprimé
      // laisse un identifiant orphelin, que la caisse écarte à la lecture.
      opts: (Array.isArray(it && it.opts) ? it.opts.slice(0, 12) : [])
        .map((x) => str(x, 40)).filter(Boolean),
      // OrderPro additions — a dish photo or a short vertical clip. Absent for
      // every menu published before they existed, and both pages fall back to
      // their icon tile, so this is purely additive.
      photo: mediaUrl(it && it.photo),
      video: mediaUrl(it && it.video),
    };
    if (until != null && !expired) item.availUntil = until;
    // Les packs du plat (_rules-packs.js), des identifiants comme `opts`. Absent
    // quand il n'y en a pas : une carte sans pack garde sa forme d'avant.
    const packs = [...new Set((Array.isArray(it && it.packs) ? it.packs.slice(0, 6) : []).map((x) => str(x, 40)).filter(Boolean))];
    if (packs.length) item.packs = packs;
    // Les traductions du plat (nom + description), voir sanitizeI18n.
    withI18n(item, it, 120, 400);
    withNutrition(item, it);
    return item;
  }).filter((it) => it.id && it.name);
  const rawItemsById = new Map(items.filter((it) => it && it.id).map((it) => [str(it.id, 40), it]));
  const formulaItemIds = new Set(out.items.filter((it) => !it.archived).map((it) => it.id));
  out.items.forEach((item) => {
    const rawItem = rawItemsById.get(item.id);
    const formula = sanitizeFormula(rawItem && rawItem.formula, formulaItemIds);
    if (formula) item.formula = formula;
    if (formula) withCombo(item, rawItem);
  });
  out.formulaTemplates = (Array.isArray(raw.formulaTemplates) ? raw.formulaTemplates.slice(0, 40) : []).map((t) => {
    const formula = sanitizeFormula(t && t.formula, formulaItemIds);
    return formula ? { id: str(t && t.id, 40), name: str(t && t.name, 80), formula } : null;
  }).filter((t) => t && t.id && t.name);
  if (raw.hours) { const h = sanitizeHours(raw.hours); if (h) out.hours = h; }
  /* Les promotions de la carte (assets/menu-promos.js). Additif : une carte
   * sans promotion garde exactement sa forme d'avant, et chaque écrivain de
   * la table menus passe par ici, y compris la bascule de disponibilité, qui
   * réécrit la carte entière et les aurait sinon effacées. */
  const promos = MenuPromos().sanitize(raw.promos, out);
  if (promos.length) out.promos = promos;
  /* « X achetés, Y offerts » : une liste à part, que sanitize() ne voit jamais
   * (il ramènerait tout genre inconnu à un pourcentage). Même règle additive. */
  const deals = MenuPromos().sanitizeDeals(raw.deals, out);
  if (deals.length) out.deals = deals;
  return out;
}

/* A combo is a formula picked on purpose: its badge and its window ride on the
 * item. Typed or dropped, never coerced: combo must be exactly true. */
const COMBO_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
function withCombo(item, raw) {
  if (!raw || raw.combo !== true) return;
  item.combo = true;
  /* Pour combien de personnes : le patron l'a dit, l'éditeur et OrderPro le relisent. */
  const people = Number(raw.comboPeople);
  if (Number.isInteger(people) && people >= 1 && people <= 10) item.comboPeople = people;
  const badge = str(raw.comboBadge, 18);
  if (badge) item.comboBadge = badge;
  const days = (Array.isArray(raw.comboDays) ? raw.comboDays : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (days.length && days.length < 7) item.comboDays = [...new Set(days)].sort();
  if (COMBO_HHMM.test(raw.comboStart || '') && COMBO_HHMM.test(raw.comboEnd || '')) { item.comboStart = raw.comboStart; item.comboEnd = raw.comboEnd; }
  if (YMD.test(raw.comboFrom || '')) item.comboFrom = raw.comboFrom;
  if (YMD.test(raw.comboTo || '')) item.comboTo = raw.comboTo;
}

/* Public compatibility projection. Old clients only understand `items`, so
 * formula-only products must not be placed there: otherwise an old grid could
 * sell one standalone. Updated clients union `formulaItems` only while painting
 * a formula picker. Archived products leave neither collection. */
export function publicMenu(menu, nutritionEnabled) {
  if (!menu) return null;
  const publicItem = (source) => {
    const item = { ...source };
    /* A combo shows what it saves: computed here, never typed by the owner. */
    const compareAt = item.combo ? MenuPromos().comboCompareAt(item, menu) : 0;
    if (compareAt) item.compareAt = compareAt;
    const showNutrition = nutritionEnabled !== false && item.nutritionComplete === true
      && item.hideNutrition !== true && item.nutrition && Array.isArray(item.allergens);
    delete item.hideNutrition;
    if (!showNutrition) {
      delete item.nutrition;
      delete item.allergens;
      delete item.nutritionComplete;
    }
    return item;
  };
  /* A promotion with a code is the merchant's secret until a guest says it:
   * never on the public carte, only through ?code= below. */
  const promos = MenuPromos().forCodes(menu.promos);
  const deals = MenuPromos().forCodes(menu.deals);
  return Object.assign({}, menu, {
    promos: promos.length ? promos : undefined,
    deals: deals.length ? deals : undefined,
    items: (menu.items || []).filter((it) => !it.archived && !it.formulaOnly).map(publicItem),
    formulaItems: (menu.items || []).filter((it) => !it.archived && it.formulaOnly).map(publicItem),
  });
}

// A boutique publishes stock, not a carte: products × colour × size, each with a
// count and its barcodes. Same trust model and the same bounding as sanitizeMenu.
// Shape mirrors assets/boutique-catalog.js so OrderPro's boutique vertical can
// answer the only two questions a shopper has — how much, and is my size left.
function sanitizeShop(raw) {
  const out = { categories: [], products: [], variants: [], colors: [] };
  if (!raw || typeof raw !== 'object') return out;
  out.categories = (Array.isArray(raw.categories) ? raw.categories.slice(0, 60) : [])
    .map((c) => ({ id: str(c && c.id, 40), name: str(c && c.name, 80) }))
    .filter((c) => c.id);
  out.products = (Array.isArray(raw.products) ? raw.products.slice(0, 1000) : [])
    .map((p) => ({
      id: str(p && p.id, 40),
      name: str(p && p.name, 120),
      categoryId: str(p && p.categoryId, 40) || null,
      priceMAD: Math.max(0, Math.min(1e7, Number(p && p.priceMAD) || 0)),
      photo: mediaUrl(p && p.photo),
      video: mediaUrl(p && p.video),
      // Retiré ou coché pour la boutique en ligne (Kiwi Commerce) ; absent = jamais réglé.
      ...(p && typeof p.online === 'boolean' ? { online: p.online } : {}),
    }))
    .filter((p) => p.id && p.name);
  out.variants = (Array.isArray(raw.variants) ? raw.variants.slice(0, 6000) : [])
    .map((v) => ({
      id: str(v && v.id, 40),
      productId: str(v && v.productId, 40),
      colorId: str(v && v.colorId, 40),
      size: str(v && v.size, 12),
      // La boutique compte en unités entières : on n'annonce jamais 0,5 pièce.
      stock: Math.floor(Math.max(0, Math.min(1e6, Number(v && v.stock) || 0))),
      barcodes: (Array.isArray(v && v.barcodes) ? v.barcodes.slice(0, 8) : [])
        .map((b) => str((b && b.code) != null ? b.code : b, 40)).filter(Boolean),
    }))
    .filter((v) => v.id && v.productId);
  out.colors = (Array.isArray(raw.colors) ? raw.colors.slice(0, 60) : [])
    .map((c) => ({ id: str(c && c.id, 40), label: str(c && c.label, 40), hex: str(c && c.hex, 9) }))
    .filter((c) => c.id);
  if (raw.hours) { const h = sanitizeHours(raw.hours); if (h) out.hours = h; }
  // La révision du catalogue partagé (/api/catalog) dont cette vitrine est tirée.
  out.catalogRev = Math.max(0, Math.min(1e12, Math.floor(Number(raw.catalogRev) || 0)));
  return out;
}

const isShop = (type) => String(type || '').toLowerCase() === 'boutique';

// Une carte vide n'est pas une carte : ni plat, ni catégorie. Sert au garde-fou
// du POST — refuser d'écraser une vraie carte par du vide.
const menuEmpty = (d) => !d || (!(d.items && d.items.length) && !(d.cats && d.cats.length));
const shopEmpty = (d) => !d || !(d.products && d.products.length);

/* Quel magasin de ce compte ? — même règle que /api/config, en PLUS STRICTE.
 *
 * Un login peut tenir plusieurs établissements, et le QR client imprime le slug
 * du MAGASIN (assets/order-qr.js), pas celui du compte : une boutique nommée
 * autrement que la raison sociale publiait donc sa carte dans une ligne que le
 * client ne lisait jamais. Le corps peut désormais nommer le magasin — mais on
 * ne le croit que si la base dit qu'il appartient déjà à ce compte.
 *
 * /api/config accepte en plus un slug SANS fiche (owner null), parce qu'il est
 * lui-même ce qui enregistre un magasin. Ici on refuse : cette ligne se lit
 * PUBLIQUEMENT par slug, et sur une base pas encore migrée storeOwner() répond
 * null pour tout — n'importe quel compte connecté pourrait publier une fausse
 * carte sous le slug d'un autre restaurant. En cas de doute on retombe sur le
 * slug du compte, c'est-à-dire exactement le comportement d'aujourd'hui. */
async function storeOwner(env, slug) {
  try {
    const row = await env.DB.prepare('SELECT account_id FROM merchant_config WHERE merchant = ?')
      .bind(slug).first();
    return row ? (row.account_id || '') : null;
  } catch (_) { return null; }
}
async function resolveMerchant(env, aid, accSlug, wanted, strict) {
  const w = str(wanted, 80).trim();
  if (!w || w === accSlug) return accSlug && (await slugClaimedByOther(env, accSlug, aid)) ? '' : accSlug;
  if ((await storeOwner(env, w)) === aid) return w;
  if (accSlug && (await slugClaimedByOther(env, accSlug, aid))) return '';   // deux comptes au même nom : la carte n'est qu'à celui que le registre nomme
  /* En PUBLICATION, un slug que le registre ne reconnaît pas n'autorise pas à
   * écrire dans le magasin principal du compte : c'est comme ça que la ligne
   * `menus` de la boutique d'Amira s'est retrouvée à porter le nom de son café,
   * le jour où le café renommé s'est présenté sous un slug encore inconnu. En
   * lecture, le repli reste : montrer sa propre carte vaut mieux qu'une page
   * vide. */
  return strict ? '' : accSlug;
}

/* God Mode may edit a menu only from the scoped client dashboard the console
 * opened. A named operator cookie alone is not enough: the same-origin Referer
 * must name the identical merchant and that merchant must already exist in the
 * store registry. This keeps an ordinary operator tab, a typo and a hand-built
 * cross-tenant POST from creating or overwriting an unrelated menu row. */
async function scopedOperatorMerchant(request, env, wanted) {
  const merchant = str(wanted, 80).trim();
  if (!merchant || !(await isOperator(request, env))) return '';
  let ref;
  try {
    ref = new URL(request.headers.get('Referer') || '');
    const here = new URL(request.url);
    if (ref.origin !== here.origin || ref.searchParams.get('merchant') !== merchant || ref.searchParams.get('op') !== '1') return '';
  } catch (_) { return ''; }
  try {
    const row = await env.DB.prepare('SELECT merchant FROM merchant_config WHERE merchant = ?').bind(merchant).first();
    return row ? merchant : '';
  } catch (_) { return ''; }
}

// Is the Order Pro add-on switched on for this merchant?
//
// NOTE this inverts the usual merchant_config rule. Everywhere else a MISSING
// key means the module is ON, because those modules are part of the interface a
// client already pays for. Order Pro is a paid add-on that turns a phone into an
// ordering terminal, so it is OFF unless an operator explicitly set it true.
// Absent row, missing key, bad JSON, DB error → false.
async function orderProEnabled(env, merchant) {
  try {
    const row = await env.DB.prepare(
      'SELECT features FROM merchant_config WHERE merchant = ?'
    ).bind(merchant).first();
    if (!row || !row.features) return false;
    return (JSON.parse(row.features) || {}).orderpro === true;
  } catch (_) { return false; }
}

// Langues supplémentaires de la carte : allumées par défaut, l'opérateur les
// coupe pour le commerçant qui n'en veut pas (features.menuLangs === false).
// L'inverse d'Order Pro, qui doit valoir explicitement true.
// Valeurs nutritionnelles et allergènes : allumées par défaut, comme les
// langues de carte. Une clé explicitement fausse coupe toute publication.
const featureOn = (row, key, dflt) => {
  if (!row || !row.features) return dflt;
  try { const f = JSON.parse(row.features) || {}; return dflt ? f[key] !== false : f[key] === true; } catch (_) { return dflt; }
};

/* Tout ce que la lecture publique demande à merchant_config, en UNE lecture :
 * suspendu, Order Pro, langues, nutrition, fuseau. Mêmes réponses par défaut
 * que les lectures séparées d'avant (storeSuspended, merchantZone, les trois
 * interrupteurs), mais une seule requête D1 au lieu de cinq : chaque caisse
 * relit la carte toutes les 6 s, et ces cinq allers-retours restaient le gros
 * du coût d'un 304 (prod 5 déc. 2026 : ~4 ms sur ~4,5). Une base où la lecture
 * groupée échoue retombe sur les lectures séparées, réponse pour réponse. */
async function menuSwitches(env, merchant) {
  try {
    const row = await env.DB.prepare('SELECT status, features, timezone FROM merchant_config WHERE merchant = ?').bind(merchant).first();
    return {
      suspended: !!(row && String(row.status || '') === 'suspended'),
      orderpro: featureOn(row, 'orderpro', false),
      menuLangs: featureOn(row, 'menuLangs', true),
      menuNutrition: featureOn(row, 'menuNutrition', true),
      zone: validZone(row && row.timezone) || DEFAULT_ZONE,
    };
  } catch (_) {
    const [suspended, orderpro, zone] = await Promise.all([storeSuspended(env, merchant), orderProEnabled(env, merchant), merchantZone(env, merchant)]);
    let row = null;
    try { row = await env.DB.prepare('SELECT features FROM merchant_config WHERE merchant = ?').bind(merchant).first(); } catch (_) { row = null; }
    return { suspended, orderpro, menuLangs: featureOn(row, 'menuLangs', true), menuNutrition: featureOn(row, 'menuNutrition', true), zone };
  }
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  let merchant = (url.searchParams.get('merchant') || '').trim();

  /* ?mine=1 — le commerçant relit SA carte pour la reconstruire dans un
   * navigateur neuf. Le slug demandé n'est qu'une requête : il passe par la même
   * résolution que le POST, donc on relit toujours la ligne où l'on écrit. Sans
   * ce drapeau, rien ne change pour la page client (kiwi-order.html), qui n'a ni
   * session ni compte et continue de lire par slug public. */
  const mine = url.searchParams.get('mine') === '1';
  if (mine) {
    if (!env.DB || !env.AUTH_SECRET) return json({ merchant: '', menu: null, shop: null, unreachable: true });
    const operatorMerchant = await scopedOperatorMerchant(request, env, merchant);
    let sess = null;
    if (operatorMerchant) {
      merchant = operatorMerchant;
    } else {
      try { sess = await readSession(readCookie(request, SESS_COOKIE), env.AUTH_SECRET); } catch (_) {}
      if (!sess || !sess.aid) return json({ error: 'unauthorized' }, 401);
      const acc = await env.DB.prepare('SELECT business FROM accounts WHERE id = ?').bind(sess.aid).first();
      if (!acc) return json({ error: 'unauthorized' }, 401);
      merchant = await resolveMerchant(env, sess.aid, await accountSlug(env, acc.business, sess.aid), merchant);
    }

    let row = null;
    try {
      row = await env.DB.prepare('SELECT name, type, data, updated_ts FROM menus WHERE merchant = ?').bind(merchant).first();
    } catch (_) { return json({ merchant, menu: null, shop: null, unreachable: true }); }

    let parsed = null;
    try { parsed = row && row.data ? JSON.parse(row.data) : null; } catch (_) {}
    const type = (row && row.type) || '';
    // Ici on rend la carte TELLE QUELLE, vide comprise : le tableau de bord doit
    // distinguer « rien de publié » (il peut pousser) de « injoignable » (il ne
    // doit surtout pas pousser, il effacerait).
    return json({
      merchant,
      name: (row && row.name) || '',
      type,
      menu: parsed && !isShop(type) ? sanitizeMenu(parsed) : null,
      shop: parsed && isShop(type) ? sanitizeShop(parsed) : null,
      published: !!row,
      updatedTs: +(row && row.updated_ts) || 0,
    });
  }

  if (!merchant) return json({ error: 'merchant-required' }, 400);
  if (!env.DB) return json({ name: '', type: '', menu: null }); // no backend → neutral

  let name = '';
  let type = '';
  let menu = null;
  let shop = null;
  /* Revalidation (functions/api/_menu-etag.js, docs/ops/CPU.md). A poll that
   * sends back the tag of the carte it holds gets the row without its text
   * when nothing moved, and a 304: no read, no parse, no re-encoding. The
   * promo-code question (?code=) is not a carte and never takes part. */
  const known = url.searchParams.has('code') ? null : menuTag(request.headers.get('If-None-Match'));
  const now = Date.now();
  const FULL = 'SELECT name, type, data, updated_ts, length(data) AS bytes FROM menus WHERE merchant = ?';
  let row = null;
  let readable = false;
  try {
    row = known
      ? await env.DB.prepare('SELECT name, type, updated_ts, length(data) AS bytes, CASE WHEN updated_ts = ? AND length(data) = ? THEN NULL ELSE data END AS data FROM menus WHERE merchant = ?')
        .bind(known.updated, known.bytes, merchant).first()
      : await env.DB.prepare(FULL).bind(merchant).first();
    readable = true;
  } catch (_) { /* table missing / db error → neutral (menu stays null), never tagged */ }

  // `orderpro` is additive: kiwi-order.html (the QR page) ignores it and keeps
  // working for every merchant exactly as before. OrderPro.html — the NFC
  // white-label app — refuses to open unless it is true, and POST /api/order
  // enforces the same rule server-side.
  /* Établissement suspendu ⇒ la page publique s'éteint. Un QR sur une table ou
   * une puce NFC sur un comptoir continue d'exister dans le monde physique bien
   * après qu'un compte a cessé de payer ; laisser la carte se servir toute seule
   * ferait prendre des commandes que personne n'ira préparer. */
  const switches = await menuSwitches(env, merchant);
  if (switches.suspended) {
    return json({ name: (row && row.name) || '', type: (row && row.type) || '', menu: null, shop: null, orderpro: false, menuLangs: false, menuNutrition: false, suspended: true });
  }

  const { orderpro, menuLangs, menuNutrition, zone } = switches;
  const signature = row ? menuSignature({ name: row.name, type: row.type, orderpro, menuLangs, menuNutrition, zone }) : '';
  if (row && row.data == null && known) {
    const tag = menuTagFresh(known, merchant, row, signature, now) ? menuEtag(merchant, row, signature, known.next) : null;
    if (tag) {
      return new Response(null, { status: 304, headers: { 'Cache-Control': 'private, no-cache', ETag: tag } });
    }
    /* Same text, but a switch or the clock moved: read it after all. */
    try { row = await env.DB.prepare(FULL).bind(merchant).first(); } catch (_) { row = null; readable = false; }
  }
  let raw = null;
  if (row) {
    name = row.name || '';
    type = row.type || '';
    if (row.data) {
      try {
        raw = JSON.parse(row.data);
        // A boutique publishes stock instead of a carte. Both live in the same
        // row; `type` says which one to read back.
        if (isShop(type)) shop = sanitizeShop(raw);
        else menu = sanitizeMenu(raw, now);
      } catch (_) { menu = null; shop = null; raw = null; readable = false; }
    }
  }

  /* ?code=ÉTÉ10 · the till asks whether a promo code exists on this carte.
   * Answers with that one promotion, or 404; the rest of the carte stays out. */
  if (url.searchParams.has('code')) {
    const code = url.searchParams.get('code');
    const hit = menu && MenuPromos().byCode(menu.promos, code, Date.now());
    if (hit) return json({ promo: hit });
    const deal = menu && MenuPromos().byCode(menu.deals, code, Date.now());
    return deal ? json({ deal }) : json({ error: 'code-unknown' }, 404);
  }
  if (menu) menu = publicMenu(menu, menuNutrition);
  // A published-but-empty menu is treated as "nothing to show yet" too.
  if (menu && !(menu.items && menu.items.length)) menu = null;
  if (shop && !(shop.products && shop.products.length)) shop = null;
  /* Only an answer read whole from a row is tagged: an error or an absent
   * row keeps no-store, so the next poll asks again from scratch. */
  const tag = readable && row && row.data ? menuEtag(merchant, row, menuSignature({ name: row.name, type: row.type, orderpro, menuLangs, menuNutrition, zone }),
    isShop(type) ? 0 : menuNextChange(raw, now)) : null;
  /* `zone` : le fuseau du magasin (celui que sa caisse déclare). Les horaires
   * publiés sont des heures MURALES du magasin ; la page client les comparait à
   * l'horloge du téléphone, donc un client en voyage, ou un téléphone mal réglé,
   * voyait « ouvert » un commerce fermé. */
  return json({ name, type, menu, shop, orderpro, menuLangs, menuNutrition, zone }, 200,
    tag ? { 'Cache-Control': 'private, no-cache', ETag: tag } : undefined);
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }

  const operatorMerchant = await scopedOperatorMerchant(request, env, body && body.merchant);
  let acc = null;
  let merchant = operatorMerchant;
  if (!merchant) {
    const sess = await readSession(readCookie(request, SESS_COOKIE), env.AUTH_SECRET);
    if (!sess || !sess.aid) return json({ error: 'unauthorized' }, 401);
    acc = await env.DB.prepare('SELECT business FROM accounts WHERE id = ?').bind(sess.aid).first();
    if (!acc) return json({ error: 'unauthorized' }, 401);
    const accSlug = await accountSlug(env, acc.business, sess.aid);
    // Le corps peut nommer LEQUEL des établissements de ce compte publie — refusé
    // si la base ne confirme pas la propriété.
    merchant = await resolveMerchant(env, sess.aid, accSlug, body && body.merchant, true);
  }
  if (!merchant) return json({ error: 'merchant-unknown' }, 404);
  if (await storeSubscriptionPending(env, merchant)) {
    return json({ error: 'subscription-required', merchant }, 402);
  }

  // The display name defaults to the account's own business; a client may send a
  // trimmed override but never another merchant's identity (slug is session-bound).
  const accountBusiness = (acc && acc.business) || '';
  const name = String((body && body.name) || accountBusiness).trim().slice(0, 80) || accountBusiness;
  const type = String((body && body.type) || '').trim().slice(0, 24);

  // One row, two payload shapes — a restaurant publishes its carte, a boutique
  // publishes its stock. `type` decides which sanitizer runs, so a boutique's
  // products can never be flattened by the menu sanitizer (or vice-versa).
  const shop = isShop(type);
  const raw = (body && body.data) || {};

  // Shape guard. Two modules publish into this row (menu-catalog.js for a carte,
  // orderpro-publish.js for stock) and they run in the same page. If one of them
  // posts the WRONG shape for the declared type — a boutique labelled payload
  // carrying {cats,items} instead of {products} — the sanitizer would happily
  // reduce it to empty and wipe the store's real catalogue. That is a silent
  // data loss, so refuse it rather than write it. An honestly empty catalogue
  // still publishes: this only rejects a mismatch, never emptiness.
  const looksShop = Array.isArray(raw.products) || Array.isArray(raw.variants);
  const looksMenu = Array.isArray(raw.items) || Array.isArray(raw.cats);
  if (shop && !looksShop && looksMenu) return json({ error: 'shape-mismatch', expected: 'shop' }, 409);
  if (!shop && !looksMenu && looksShop) return json({ error: 'shape-mismatch', expected: 'menu' }, 409);

  if (!shop) {
    const overflow = promoOverflow(raw);
    if (overflow) return json(overflow, 422);
  }
  const data = shop ? sanitizeShop(raw) : sanitizeMenu(raw);

  /* Restaurant menus use optimistic concurrency. A dashboard must publish the
   * exact revision it read; otherwise a stale God Mode tab could re-save its
   * old localStorage copy and resurrect sections deleted elsewhere. Boutique
   * stock has a separate publisher and keeps its existing contract. */
  let currentMenu = null;
  let currentUpdatedTs = 0;
  let currentRow = null;
  if (!shop) {
    try {
      const row = await env.DB.prepare('SELECT name, type, data, updated_ts FROM menus WHERE merchant = ?').bind(merchant).first();
      currentRow = row;
      if (row) {
        currentUpdatedTs = +row.updated_ts || 0;
        if (row.data && !isShop(row.type)) currentMenu = sanitizeMenu(JSON.parse(row.data));
      }
    } catch (_) { return json({ error: 'read-before-write-failed' }, 500); }
    // A lost response may be retried with the original revision. Only the
    // exact current document and metadata qualify as a no-op.
    if (currentMenu && currentRow.name === name && currentRow.type === type
        && JSON.stringify(currentMenu) === JSON.stringify(data)) {
      return json({ ok: true, merchant, items: data.items.length, cats: data.cats.length, updatedTs: currentUpdatedTs });
    }
    const expected = +(body && body.expectedUpdatedTs) || 0;
    if (currentUpdatedTs && expected !== currentUpdatedTs) {
      return json({ error: 'stale-menu', merchant, data: currentMenu, updatedTs: currentUpdatedTs }, 409);
    }
  } else {
    /* La vitrine d'une boutique est une PROJECTION du catalogue privé
     * (/api/catalog), publiée par chaque tableau de bord ouvert. Sans garde, la
     * dernière arrivée gagnait : un onglet resté hors ligne republiait son vieux
     * stock par-dessus celui d'un appareil à jour. Chaque publication dit donc
     * de quelle révision du catalogue elle est tirée ; plus ancienne que le
     * catalogue partagé, elle est refusée et l'appareil relit avant de
     * republier. L'écriture elle-même est conditionnée à la ligne lue
     * (updated_ts), comme pour la carte. */
    try {
      let sharedRev = 0;   // pas de catalogue partagé (table absente) : rien à comparer
      try {
        const catalog = await env.DB.prepare('SELECT rev FROM catalogs WHERE merchant = ?').bind(merchant).first();
        sharedRev = Number(catalog && catalog.rev) || 0;
      } catch (_) { sharedRev = 0; }
      if (data.catalogRev < sharedRev) {
        return json({ error: 'stale-shop', merchant, catalogRev: sharedRev }, 409);
      }
      const row = await env.DB.prepare('SELECT type, data, updated_ts FROM menus WHERE merchant = ?').bind(merchant).first();
      currentRow = row;
      if (row) currentUpdatedTs = +row.updated_ts || 0;
    } catch (_) { return json({ error: 'read-before-write-failed' }, 500); }
  }

  /* ═══ NE JAMAIS EFFACER UNE CARTE PUBLIÉE PAR DU VIDE ═══════════════════════
   * Le tableau de bord republie sa carte au démarrage. Tant que cette carte ne
   * vivait que dans le localStorage, ouvrir le tableau de bord dans un
   * navigateur neuf — un téléphone, un iPad, une fenêtre privée — envoyait ici
   * un { cats:[], items:[] } tout neuf, et cette ligne écrasait la vraie carte.
   * Le client qui scannait le QR de sa table tombait alors sur « bientôt
   * disponible » : la panne était invisible côté commerçant.
   *
   * Le garde-fou vit ICI, pas seulement dans le client, parce que le déploiement
   * n'est pas instantané : un onglet resté ouvert sur l'ancien build publierait
   * encore du vide demain matin.
   *
   * Vider sa carte reste évidemment permis — mais il faut le dire (allowEmpty),
   * et seul un client qui a d'abord RELU la carte du serveur l'affirme. */
  const wasEmpty = shop ? shopEmpty(data) : menuEmpty(data);
  if (wasEmpty) {
    /** @type {ReturnType<typeof sanitizeMenu> | ReturnType<typeof sanitizeShop> | null} */
    let cur = !shop ? currentMenu : null;
    try {
      const row = shop ? await env.DB.prepare('SELECT type, data, updated_ts FROM menus WHERE merchant = ?').bind(merchant).first() : null;
      if (row && row.data && shop) {
        currentUpdatedTs = +row.updated_ts || 0;
        const parsed = JSON.parse(row.data);
        cur = isShop(row.type) ? sanitizeShop(parsed) : sanitizeMenu(parsed);
        if (isShop(row.type) ? shopEmpty(cur) : menuEmpty(cur)) cur = null;
      }
    } catch (_) { cur = null; }   // pas de table / base absente → rien à protéger
    if (cur) {
      /* `allowEmpty:true` tout seul n'est pas une preuve : les anciennes
       * versions l'envoyaient automatiquement au démarrage. Pour effacer une
       * vraie carte, le navigateur doit nommer la révision exacte qu'il vient
       * de lire. Un onglet neuf, ancien ou en retard ne peut donc plus vider la
       * fiche du serveur. */
      const expected = +(body && body.expectedUpdatedTs) || 0;
      if (!(body && body.allowEmpty === true) || !expected || expected !== currentUpdatedTs) {
        return json({ error: 'refused-empty', merchant, data: cur, updatedTs: currentUpdatedTs }, 409);
      }
    }
  }

  /* Une carte faite des plats d'un autre établissement n'est pas publiée : le
   * 26/09/2026, un onglet God Mode a remplacé la carte de Pasta Corner par celle
   * d'Amira Café (functions/api/_tenant-guard.js). Le navigateur reçoit la
   * carte serveur et l'adopte, comme pour stale-menu. */
  const text = JSON.stringify(data);
  if (!shop && await foreignCopy(env, { table: 'menu', merchant, feature: 'menu', next: data, current: currentMenu, text })) {
    return json({ error: 'foreign-document', merchant, data: currentMenu, updatedTs: currentUpdatedTs }, 409);
  }
  await keepHistory(env, 'menu', merchant, 'menu');

  const updatedTs = Math.max(Date.now(), currentUpdatedTs + 1);
  try {
    if (!shop) {
      const result = currentRow
        ? await env.DB.prepare(
          'UPDATE menus SET name = ?, type = ?, data = ?, updated_ts = ? WHERE merchant = ? AND updated_ts = ?'
        ).bind(name, type, text, updatedTs, merchant, currentUpdatedTs).run()
        : await env.DB.prepare(
          'INSERT INTO menus (merchant, name, type, data, updated_ts) VALUES (?, ?, ?, ?, ?) ON CONFLICT(merchant) DO NOTHING'
        ).bind(merchant, name, type, text, updatedTs).run();
      if (!result || !result.meta || result.meta.changes !== 1) {
        const latest = await env.DB.prepare('SELECT data, updated_ts FROM menus WHERE merchant = ?').bind(merchant).first();
        return json({ error: 'stale-menu', merchant, data: latest && latest.data ? sanitizeMenu(JSON.parse(latest.data)) : null, updatedTs: +(latest && latest.updated_ts) || 0 }, 409);
      }
    } else {
      const result = currentRow
        ? await env.DB.prepare(
          'UPDATE menus SET name = ?, type = ?, data = ?, updated_ts = ? WHERE merchant = ? AND updated_ts = ?'
        ).bind(name, type, text, updatedTs, merchant, currentUpdatedTs).run()
        : await env.DB.prepare(
          'INSERT INTO menus (merchant, name, type, data, updated_ts) VALUES (?, ?, ?, ?, ?) ON CONFLICT(merchant) DO NOTHING'
        ).bind(merchant, name, type, text, updatedTs).run();
      if (!result || !result.meta || result.meta.changes !== 1) {
        return json({ error: 'stale-shop', merchant, updatedTs: currentUpdatedTs }, 409);
      }
    }
  } catch (_) { return json({ error: 'write-failed' }, 500); }

  if (!shop) await poke(env, merchant, 'menu');   // la caisse ouverte relit sa carte tout de suite
  /* Une carte de restaurant liée à Glovo : prix et dispo changés partent en lot, après la réponse. */
  if (!shop && env.GLOVO_TOKEN && context.waitUntil) {
    context.waitUntil(import('./channel/glovo/_glovo-menu.js').then((m) => m.syncGlovoItems(env, merchant)).catch(() => {}));
  }
  return shop
    ? json({ ok: true, merchant, products: data.products.length, variants: data.variants.length, updatedTs })
    : json({ ok: true, merchant, items: data.items.length, cats: data.cats.length, updatedTs });
}
