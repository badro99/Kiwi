// /api/channel/shopify/<link-id> — Shopify parle enfin à Kiwi sans intermédiaire.
//
//   POST  X-Shopify-Hmac-Sha256: <base64(HMAC-SHA256(corps brut, secret))>
//         X-Shopify-Topic: orders/create
//         X-Shopify-Shop-Domain: boutique.myshopify.com
//         { id, name, currency, total_price, line_items:[…], shipping_address:{…} }
//     →   { ok, id, number }
//
// ── Pourquoi cette porte est différente de /api/channel/order ────────────────
// L'autre porte demande « Authorization: Bearer kwc.… ». Shopify ne sait pas
// l'envoyer : dans son écran Notifications on ne configure QU'UNE URL, aucun
// en-tête. Jusqu'ici la seule issue était un relais (Make, Zapier) qui recevait
// le webhook et le reposait avec la clé. Un relais, c'est un troisième compte à
// payer, un quota mensuel qui saute un jour de forte affluence, et un endroit de
// plus où la clé de caisse dort en clair.
//
// Alors on inverse : l'identité voyage dans le CHEMIN, et l'authentification
// dans la signature. L'identifiant de lien (chl-<uuid>) n'est pas un secret —
// c'est une poignée de recherche. Ce qui prouve l'appel, c'est le HMAC que
// Shopify calcule avec un secret que lui et nous sommes seuls à connaître.
//
// ── Le corps BRUT, et rien d'autre ──────────────────────────────────────────
// Le HMAC se calcule sur les octets exacts reçus. Faire request.json() puis
// re-sérialiser change une espace, un ordre de clés, la notation d'un nombre —
// et la signature ne correspond plus. Pire : elle correspondrait sur un corps
// qui n'est plus celui qu'on a vérifié. On lit donc le texte une fois, on
// vérifie, et seulement ensuite on analyse cette même chaîne.
//
// ── Ce que cette porte refuse ───────────────────────────────────────────────
// Pas de secret enregistré → 401. Une boutique dont le commerçant n'a pas fini
// la configuration ne doit PAS avoir une porte ouverte en attendant : accepter
// du non-signé, c'est accepter n'importe qui.
// Devise autre que MAD → refus. Imprimer « 240 MAD » pour une commande de
// 240 EUR est une erreur qu'aucun écran ne rattrape ensuite.
//
// Comme l'autre porte : rien n'est auto-accepté. La commande arrive `pending`
// et attend le même geste humain qu'une commande au comptoir.

import { json } from '../../../auth/_lib.js';
import { loadParts, packCatalog, runCatalogWrite } from '../../_catalog-parts.js';
import { startOfWeek } from '../../order/_lib.js';
import { merchantZone } from '../../_business-day.js';
import { __test as catalogFns } from '../../catalog.js';
import { enqueueInboundStock, flushInboundStock } from '../../shopify/_inbound-stock.js';
import { reverseShopifyOrder } from '../../shopify/_order-reversal.js';
import { bookShopifySale, reverseShopifySale } from '../../shopify/_book-sale.js';
import { saleMoveId } from '../../shopify/_move-ids.js';
import { shopifyApp, shopPermanentDomain, verifyWebhookHmac } from '../../shopify/_lib.js';
import { poke } from '../../_live.js';
import { writeStockLines } from '../../_stock-lines.js';
import { Countries, merchantCountry } from '../../_country.js';   // la devise attendue suit le pays du commerce

const MAX_LINES = 60;
const MAX_TOTAL = 200000;          // 200 000 MAD — garde-fou, pas une règle
const MAX_PENDING = 60;
const MAX_BODY = 512 * 1024;       // un webhook Shopify normal pèse quelques Ko
const CHANNEL = 'shopify';

/* Shopify pousse une trentaine de sujets sur la même URL si on l'y abonne.
 * Seuls ceux-ci créent un ticket ; les autres reçoivent 200 (sans quoi Shopify
 * réessaie pendant 48 h) mais ne fabriquent rien. */
const TOPICS = {
  'orders/create': 1,
  'orders/paid': 1,
  'inventory_levels/update': 1,
  'app/uninstalled': 1,
  // Annulation et remboursement rendent les pièces au stock (_order-reversal.js).
  'orders/cancelled': 1,
  'refunds/create': 1,
};

const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const money = (value) => {
  if (value == null || value === '') return 0;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return NaN;
  return Math.round(amount * 100) / 100;
};

/* La signature se vérifie avec verifyWebhookHmac (shopify/_lib.js) : une seule
 * implémentation, à temps constant, pour le connecteur et ce point d'entrée. */

async function mark(env, id, ok, err) {
  try {
    await env.DB.prepare(
      ok ? 'UPDATE channel_links SET last_ts = ?, last_err = NULL WHERE id = ?'
         : 'UPDATE channel_links SET last_err = ? WHERE id = ?'
    ).bind(ok ? Date.now() : str(err, 120), id).run();
  } catch (_) {}
}

/* ── Shopify → Kiwi ──────────────────────────────────────────────────────────
 * Le format de Shopify n'est pas le nôtre et n'a aucune raison de l'être. Les
 * montants arrivent en CHAÎNES décimales ("129.90"), les articles s'appellent
 * line_items, et l'adresse vit dans shipping_address quand il y en a une. */
function translate(o) {
  const rawLines = Array.isArray(o && o.line_items) ? o.line_items : [];
  const lines = rawLines.slice(0, MAX_LINES).map((l) => {
    const variant = str(l && l.variant_title, 120);
    const hasVariant = variant && variant !== 'Default Title';
    const rawProps = Array.isArray(l && l.properties) ? l.properties : [];
    const propStrs = rawProps.map((p) => {
      const k = str(p && (p.name || p.key), 40);
      const val = str(p && p.value, 60);
      return k && val ? `${k}: ${val}` : '';
    }).filter(Boolean);
    const optionsText = [hasVariant ? variant : '', ...propStrs].filter(Boolean).join(' · ');
    const visuals = [];
    if (hasVariant) visuals.push({ emoji: '', name: variant });
    propStrs.forEach((p) => visuals.push({ emoji: '', name: p }));

    const item = {
      id: str(l && l.id, 40),
      name: str((l && (l.title || l.name)) || '', 80),
      qty: Math.min(99, Math.max(1, Math.round(Number(l && l.quantity) || 1))),
      unitPrice: Math.max(0, money(l && l.price)),
      options: str(optionsText, 200),
      note: '',
    };
    if (visuals.length) item.visuals = visuals.slice(0, 12);
    return item;
  });

  const ship = (o && o.shipping_address) || null;
  const cust = (o && o.customer) || {};
  const bill = (o && o.billing_address) || {};
  const addr = ship || null;
  const address = addr
    ? [addr.address1, addr.address2, addr.zip, addr.city].filter(Boolean).join(', ')
    : '';

  const name = str(
    (addr && addr.name) ||
    [cust.first_name, cust.last_name].filter(Boolean).join(' ') ||
    bill.name || '', 80
  );

  /* SQLite's legacy INTEGER affinity accepts fractional MAD; do not round to
   * whole dirhams. Normalize using centimes, then retain the existing API unit. */
  const total = money(o && o.total_price);

  const shopNote = str(o && o.note, 180);
  const note = shopNote;

  return {
    total,
    lines,
    // Un client qui se fait livrer et un client qui vient chercher n'occupent
    // pas la cuisine de la même façon.
    mode: ship ? 'delivery' : 'takeout',
    customer: {
      name,
      phone: str((addr && addr.phone) || o.phone || cust.phone || '', 32),
      address: str(address, 240),
      note: str(note, 240),
    },
    // `name` est le numéro visible par le client (« #1042 ») ; `id` est stable
    // et numérique. On préfère l'id : c'est lui qui ne bouge pas d'un renvoi à
    // l'autre.
    ref: str((o && (o.id || o.name)) || '', 48),
  };
}

async function webhookSeen(env, shop, id) {
  if (!id) return false;
  return !!(await env.DB.prepare('SELECT 1 AS seen FROM shopify_webhook_events WHERE shop_domain = ? AND webhook_id = ?').bind(shop, id).first());
}
async function rememberWebhook(env, shop, id, topic) {
  if (!id) return;
  await env.DB.prepare(`INSERT OR IGNORE INTO shopify_webhook_events (shop_domain, webhook_id, topic, received_ts) VALUES (?, ?, ?, ?)`)
    .bind(shop, id, topic, Date.now()).run();
}

/* Le domaine tapé à la connexion n'est pas forcément celui que Shopify met
 * dans ses webhooks (voir shopPermanentDomain). Vu en production le
 * 21 octobre : Maison 121, reliée sous maison121.myshopify.com, refusait
 * depuis le 6 septembre CHAQUE webhook signé par qtrh13-p1.myshopify.com,
 * son domaine permanent. Aucune commande en ligne n'atteignait le stock
 * Kiwi, et chaque envoi de stock suivant butait sur une quantité Shopify
 * qui avait bougé (37 variantes en écart). La signature reste la porte ; on
 * demande une fois à Shopify, avec le jeton de ce commerce, quel est le vrai
 * domaine, et on le garde sur la ligne du canal. Un domaine déjà connu et
 * différent est refusé sans appel. */
async function samePermanentShop(env, link, cfg, shop) {
  const cached = str(cfg && cfg.myshopifyDomain, 120).toLowerCase();
  if (cached) return cached === shop;
  let real = '';
  try { real = await shopPermanentDomain(env, link.merchant); } catch (_) { return false; }
  if (!real) return false;
  try {
    /* Un seul champ, et seulement sur la ligne telle qu'on l'a lue : une
       reconnexion écrite entre-temps n'est jamais écrasée par cette copie. */
    await env.DB.prepare(
      `UPDATE channel_links SET config = json_set(config, '$.myshopifyDomain', ?)
        WHERE id = ? AND config IS ? AND json_valid(config)`
    ).bind(real, link.id, link.config).run();
  } catch (_) {}
  return real === shop;
}

async function observeInventoryLevel(env, merchant, payload) {
  const inventoryItemId = str(payload && (payload.inventory_item_id || payload.admin_graphql_api_id), 160);
  const locationRaw = str(payload && payload.location_id, 80);
  const locationId = locationRaw.startsWith('gid://') ? locationRaw : `gid://shopify/Location/${locationRaw}`;
  const available = Math.max(0, Math.round(Number(payload && payload.available) || 0));
  /* Shopify ne garantit pas l'ordre des livraisons : un niveau plus ancien,
   * réessayé, peut arriver après un plus récent. `updated_ts` du lien porte
   * l'instant de l'état que last_shopify_quantity décrit (le `updated_at` du
   * webhook, ou l'heure de notre dernier envoi réussi) ; une livraison plus
   * ancienne n'écrase plus rien. Sans cela, le changeFromQuantity de l'envoi
   * suivant était faux et la variante tombait en écart. */
  const levelTs = Date.parse(str(payload && payload.updated_at, 40)) || 0;
  if (!inventoryItemId) return;
  const itemId = inventoryItemId.startsWith('gid://') ? inventoryItemId : `gid://shopify/InventoryItem/${inventoryItemId}`;
  try {
    const link = await env.DB.prepare(
      `SELECT kiwi_variant_id, last_shopify_quantity FROM shopify_variant_links
        WHERE merchant = ? AND inventory_item_id = ? AND location_id = ?`
    ).bind(merchant, itemId, locationId).first();
    if (!link) return;
    const pending = await env.DB.prepare(
      `SELECT target_quantity FROM shopify_sync_outbox
        WHERE merchant = ? AND kiwi_variant_id = ? AND status IN ('pending','processing')`
    ).bind(merchant, link.kiwi_variant_id).first();
    const expected = pending ? Number(pending.target_quantity) : Number(link.last_shopify_quantity);
    const drift = Number.isFinite(expected) && expected !== available;
    const written = await env.DB.prepare(
      `UPDATE shopify_variant_links
          SET last_shopify_quantity = ?, status = ?, updated_ts = ?
        WHERE merchant = ? AND kiwi_variant_id = ? AND (? = 0 OR updated_ts <= ?)`
    ).bind(available, drift ? 'drift' : 'active', levelTs || Date.now(), merchant, link.kiwi_variant_id, levelTs, levelTs).run();
    if (!written || !written.meta || !Number(written.meta.changes)) return;   // livraison périmée
    await env.DB.prepare(
      `UPDATE shopify_connections SET last_error = ?, updated_ts = ? WHERE merchant = ?`
    ).bind(drift ? 'Stock modifié directement dans Shopify · réconciliation requise' : '', Date.now(), merchant).run();
  } catch (_) {}
}

/* Shopify has already deducted its own inventory when the order webhook lands.
 * Apply the same movement once to Kiwi, directly from the immutable variant
 * link. This path deliberately does NOT call the outbound queue: an online sale
 * must never echo back into Shopify and deduct twice. */
async function applyShopifyOrderStock(env, merchant, order) {
  const ref = str(order && (order.id || order.name), 36);
  const lines = Array.isArray(order && order.line_items) ? order.line_items : [];
  if (!ref || !lines.length) return { applied: 0, unmatched: 0 };
  let links;
  try {
    const rs = await env.DB.prepare(
      `SELECT kiwi_variant_id, shopify_variant_id FROM shopify_variant_links
        WHERE merchant = ? AND status IN ('active','drift')`
    ).bind(merchant).all();
    links = new Map((rs.results || []).map((r) => [String(r.shopify_variant_id), String(r.kiwi_variant_id)]));
  } catch (_) { return { applied: 0, unmatched: lines.length }; }
  if (!links.size) return { applied: 0, unmatched: lines.length };

  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await env.DB.prepare('SELECT data, rev FROM catalogs WHERE merchant = ?').bind(merchant).first()
      .then((r) => loadParts(env.DB, merchant, r)).catch(() => null);
    if (!row || !row.data) return { applied: 0, unmatched: lines.length };
    let data, rawData;
    try { rawData = JSON.parse(row.data); } catch (_) { return { applied: 0, unmatched: lines.length }; }
    // Refuse to risk slicing an un-compacted journal. The order remains safely
    // queued and the connector reports unmatched stock instead of corrupting
    // older sale movements.
    if (Array.isArray(rawData.moves) && rawData.moves.length > 11000) return { applied: 0, unmatched: lines.length };
    data = catalogFns.sanitize(rawData);
    catalogFns.materialize(data);
    const existing = new Set((data.moves || []).map((m) => String(m.id)));
    // The materialized stock is shared by all lines in this attempt. Never
    // journal pieces Kiwi no longer has, including repeated variant lines.
    const left = new Map(data.variants.map((v) => [v.id, Math.max(0, Number(v.stock) || 0)]));
    const orderedAt = Date.parse(order.created_at);
    let applied = 0, unmatched = 0, short = 0, at = Date.now();
    for (const line of lines) {
      const shopifyVariantId = String(line && line.variant_id || '');
      const gid = shopifyVariantId.startsWith('gid://') ? shopifyVariantId : `gid://shopify/ProductVariant/${shopifyVariantId}`;
      const kiwiVariantId = links.get(gid);
      const qty = Math.max(0, Math.min(1000000, Math.round(Number(line && line.quantity) || 0)));
      if (!kiwiVariantId || !qty) { unmatched++; continue; }
      const lineId = String(line && (line.id || line.variant_id) || '');
      const moveId = saleMoveId(ref, lineId);
      if (existing.has(moveId)) {
        const move = data.moves.find(m => String(m.id) === moveId);
        short += Math.max(0, qty - Math.abs(Number(move.d) || 0));
        continue;
      }
      const variant = (data.variants || []).find((v) => v.id === kiwiVariantId);
      if (!variant) { unmatched++; continue; }
      // A later physical count already includes this historical order, just
      // as in catch-up. Older retry payloads without a date retain the fallback.
      if (Number.isFinite(orderedAt) && Number(variant.baseAt || variant.stockAt || 0) >= orderedAt) continue;
      const take = Math.min(qty, left.get(kiwiVariantId) || 0);
      // Kiwi had fewer pieces than Shopify sold: no negative move is journalled,
      // but the shortfall is reported so the merchant can reconcile the count.
      short += qty - take;
      left.set(kiwiVariantId, (left.get(kiwiVariantId) || 0) - take);
      at = Number.isFinite(orderedAt) ? orderedAt : Math.max(at + 1, Number(variant.baseAt || variant.stockAt || 0) + 1);
      data.moves.push({ id: moveId, vid: kiwiVariantId, d: -take, at, why: take ? 'vente' : 'solde-shopify', ref: `shopify:${ref}`.slice(0, 64) });
      existing.add(moveId); applied++;
    }
    if (!applied) return { applied: 0, unmatched, short };
    catalogFns.materialize(data);
    const next = Number(row.rev || 0) + 1;
    const packed = packCatalog(data);
    const write = await runCatalogWrite(env.DB, merchant, packed, env.DB.prepare(
      `UPDATE catalogs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND rev = ?`
    ).bind(packed.head, next, Date.now(), merchant, Number(row.rev || 0)), row.split).catch(() => null);
    if (write && write.meta && Number(write.meta.changes) === 1) {
      await poke(env, merchant, 'catalog');   // la vente en ligne sort du stock de la caisse tout de suite
      const said = { ref: `shopify:${ref}`.slice(0, 64), label: str(order.name, 40), actor: 'Shopify' };
      await writeStockLines(env, merchant, data, data.moves.filter((m) => m && m.ref === said.ref && existing.has(String(m.id))), { say: () => said });
      return { applied, unmatched, short };
    }
  }
  return { applied: 0, unmatched: lines.length };
}

async function persistStockWork(env, merchant, order) {
  // The order is already durable. A 2xx now requires durable retry ownership,
  // not successful inventory I/O in this one request's lifetime.
  await enqueueInboundStock(env, merchant, order);
  await flushInboundStock(env, applyShopifyOrderStock, merchant, String(order.id || order.name || ''), 1);
}

export async function onRequestPost(context) {
  try { return await receiveWebhook(context); }
  catch (_) { return json({ error: 'webhook-storage-unavailable' }, 503); }
}
async function receiveWebhook(context) {
  const { request, env, params } = context;
  if (!env.DB) return json({ error: 'not-configured' }, 503);

  const linkId = str(params && params.link, 64);
  if (!linkId) return json({ error: 'unauthorized' }, 401);

  let link;
  try {
    link = await env.DB.prepare(
      'SELECT id, merchant, channel, config, status FROM channel_links WHERE id = ?'
    ).bind(linkId).first();
  } catch (_) { return json({ error: 'unauthorized' }, 401); }
  // Un seul message pour « lien inconnu », « lien en pause » et « mauvais
  // canal » : les distinguer dirait à qui cherche laquelle de ses tentatives
  // approche.
  if (!link || link.status !== 'active' || link.channel !== CHANNEL) {
    return json({ error: 'unauthorized' }, 401);
  }

  let cfg = {};
  try { cfg = link.config ? JSON.parse(link.config) : {}; } catch (_) { cfg = {}; }
  /* Deux façons de relier une boutique, et le MÊME secret de signature : celui de
   * l'APP Kiwi (env.SHOPIFY_CLIENT_SECRET, jamais stocké en base). La ronde OAuth
   * marque sa ligne `oauth: true`, le don d'identifiants (connect-direct.js)
   * `grant: 'client_credentials'` : les webhooks qu'elles enregistrent sont
   * signés par l'app, pas par un secret saisi par le commerçant. Ne lire que
   * `oauth` rendait 401 « unconfigured » à CHAQUE webhook d'une boutique reliée
   * par le don d'identifiants, qui n'a pas de `shopifySecret` — et n'en aura
   * jamais : on ne recopie pas le secret de l'app dans une ligne de la base.
   * Seule une ligne saisie à la main (channel/keys.js) porte son propre secret. */
  const appSigned = !!(cfg && (cfg.oauth || cfg.grant === 'client_credentials'));
  /* L'app qui a enregistré ces webhooks se choisit par la boutique de la ligne
   * (domaine saisi et domaine permanent), jamais par l'en-tête de la requête :
   * c'est le HMAC qui doit prouver la boutique, pas l'inverse. */
  const secret = str(appSigned ? shopifyApp(env, cfg.shop, cfg.myshopifyDomain).secret : cfg && cfg.shopifySecret, 200);
  if (!secret) {
    /* La configuration n'est pas finie. On refuse — et on l'écrit sur la ligne
     * du canal, parce que c'est le seul endroit où le commerçant peut le lire
     * sans ouvrir les journaux Cloudflare. */
    await mark(env, link.id, false, 'clé de signature Shopify non enregistrée');
    return json({ error: 'unconfigured' }, 401);
  }

  /* Le corps brut, lu UNE fois. Tout le reste en découle. */
  let raw;
  try { raw = await request.text(); } catch (_) {
    await mark(env, link.id, false, 'corps illisible');
    return json({ error: 'bad-body' }, 400);
  }
  if (!raw || raw.length > MAX_BODY) {
    await mark(env, link.id, false, 'corps vide ou trop gros');
    return json({ error: 'bad-body' }, 400);
  }

  const sent = str(request.headers.get('X-Shopify-Hmac-Sha256'), 100);
  if (!sent || !(await verifyWebhookHmac(raw, sent, secret))) {
    await mark(env, link.id, false, 'signature Shopify invalide');
    return json({ error: 'bad-signature' }, 401);
  }

  /* La boutique déclarée, quand le commerçant l'a enregistrée. Le HMAC reste la
   * vraie porte ; ceci n'attrape que le cas d'un secret recopié d'une boutique
   * à l'autre. */
  const shop = str(request.headers.get('X-Shopify-Shop-Domain'), 120).toLowerCase();
  const known = str(cfg && cfg.shop, 120).toLowerCase();
  if (known && shop && known !== shop && !(await samePermanentShop(env, link, cfg, shop))) {
    await mark(env, link.id, false, 'boutique inattendue : ' + shop);
    return json({ error: 'wrong-shop' }, 401);
  }

  /* Sujet hors liste : 200 sans rien fabriquer. Répondre en erreur ferait
   * réessayer Shopify pendant 48 h pour un message qu'on ne veut pas. */
  const topic = str(request.headers.get('X-Shopify-Topic'), 60);
  if (!TOPICS[topic]) return json({ ok: true, ignored: topic || 'sans-sujet' });

  let o;
  try { o = JSON.parse(raw); } catch (_) {
    await mark(env, link.id, false, 'corps JSON illisible');
    return json({ error: 'bad-json' }, 400);
  }

  const deliveryId = str(request.headers.get('X-Shopify-Webhook-Id'), 120);
  if (await webhookSeen(env, shop || known, deliveryId)) {
    return json({ ok: true, duplicate: true });
  }

  if (topic === 'app/uninstalled') {
    try {
      await env.DB.batch([
        env.DB.prepare(`UPDATE shopify_connections SET status = 'disconnected', updated_ts = ?, last_error = 'Application désinstallée dans Shopify' WHERE merchant = ?`).bind(Date.now(), String(link.merchant || '').toLowerCase()),
        env.DB.prepare(`UPDATE channel_links SET status = 'paused' WHERE id = ?`).bind(link.id),
      ]);
    } catch (_) {}
    await rememberWebhook(env, shop || known, deliveryId, topic);
    return json({ ok: true });
  }

  if (topic === 'inventory_levels/update') {
    await observeInventoryLevel(env, String(link.merchant || '').toLowerCase(), o);
    await rememberWebhook(env, shop || known, deliveryId, topic);
    await mark(env, link.id, true);
    return json({ ok: true });
  }

  if (topic === 'orders/cancelled' || topic === 'refunds/create') {
    const out = await reverseShopifyOrder(env, String(link.merchant || '').toLowerCase(), topic, o);
    if (!out.done) {
      /* Rien de durable : 503, Shopify réessaie (jusqu'à 48 h). */
      await mark(env, link.id, false, 'retour de stock non enregistré');
      return json({ error: 'reversal-not-persisted' }, 503);
    }
    /* Hors Maroc, la commande payée est une vente (shopify/_book-sale.js) : son
     * annulation ou son remboursement en retire le montant. Le retour de stock
     * ci-dessus est idempotent, un 503 ici se rejoue sans rien doubler. */
    if (await merchantCountry(env, String(link.merchant || '').toLowerCase()) !== Countries.DEFAULT) {
      let money;
      try { money = await reverseShopifySale(env, String(link.merchant || '').toLowerCase(), topic, o); }
      catch (_) { money = { done: false }; }
      if (!money.done) {
        await mark(env, link.id, false, 'retour de vente non enregistré');
        return json({ error: 'reversal-not-persisted' }, 503);
      }
      out.sale = money;
    }
    await rememberWebhook(env, shop || known, deliveryId, topic);
    await mark(env, link.id, true);
    return json({ ok: true, ...out });
  }

  /* Une commande déjà annulée (rejeu tardif de orders/paid) ne fabrique ni
   * ticket ni mouvement de stock. */
  if (o && o.cancelled_at) {
    await mark(env, link.id, true);
    return json({ ok: true, ignored: 'cancelled' });
  }

  /* La devise, avant tout le reste. Un ticket marocain affiche des dirhams ;
   * une commande en euros imprimée telle quelle ferait encaisser dix fois
   * trop, et rien en aval ne le rattraperait. La devise attendue est celle du
   * pays du commerce (functions/api/_country.js) : l'euro pour un commerce
   * espagnol, le dirham sinon. */
  const cur = str(o && (o.currency || o.presentment_currency), 8).toUpperCase();
  const country = await merchantCountry(env, String(link.merchant || '').toLowerCase());
  const home = Countries.currencyOf(country);
  if (cur && cur !== home) {
    await mark(env, link.id, false, 'devise ' + cur + ' · ce commerce encaisse en ' + home);
    await env.DB.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts)
      VALUES (?, ?, ?, 1, ?) ON CONFLICT(merchant, feature) DO NOTHING`)
      .bind(String(link.merchant || '').toLowerCase(), 'shopify-currency:' + str(o.id || o.name || deliveryId, 96),
        JSON.stringify({ code: 'unsupported-currency', currency: cur, orderRef: str(o.id || o.name, 96) }), Date.now()).run();
    await rememberWebhook(env, shop || known, deliveryId, topic);
    return json({ ok: true, issue: 'unsupported-currency', currency: cur });
  }

  /* Hors Maroc : pas de ticket en attente, la commande payée est une vente
   * (shopify/_book-sale.js). Une commande pas encore payée attend orders/paid. */
  if (country !== Countries.DEFAULT) {
    const shopMerchant = String(link.merchant || '').toLowerCase();
    const booked = await bookShopifySale(env, shopMerchant, o);
    if (booked.error) {
      await mark(env, link.id, false, 'commande illisible · ' + booked.error);
      return json({ error: booked.error }, 400);
    }
    if (booked.booked) {
      try { await persistStockWork(env, shopMerchant, o); }
      catch (_) { return json({ error: 'stock-retry-not-persisted' }, 503); }
    }
    await mark(env, link.id, true);
    return json({ ok: true, ...booked });
  }

  const t = translate(o);
  const merchant = String(link.merchant || '').toLowerCase();

  if (!Number.isFinite(t.total) || t.total <= 0 || t.total > MAX_TOTAL) {
    await mark(env, link.id, false, 'total absent ou hors bornes');
    return json({ error: 'bad-total' }, 400);
  }
  if (t.lines.some((line) => !Number.isFinite(line.unitPrice))) {
    await mark(env, link.id, false, 'prix de ligne invalide');
    return json({ error: 'bad-line-price' }, 400);
  }
  if (!t.lines.length) {
    await mark(env, link.id, false, 'commande sans ligne');
    return json({ error: 'empty-order' }, 400);
  }

  /* Shopify REPOUSSE : toute réponse hors 2xx est réessayée jusqu'à 48 h, et un
   * pic de latence suffit. Deux tickets pour une commande, c'est un plat
   * préparé deux fois. */
  if (t.ref) {
    try {
      const dup = await env.DB.prepare(
        'SELECT id, number FROM orders WHERE merchant = ? AND channel = ? AND ext_ref = ?'
      ).bind(merchant, CHANNEL, t.ref).first();
      if (dup) {
        await persistStockWork(env, merchant, o);
        await mark(env, link.id, true);
        return json({ ok: true, id: dup.id, number: dup.number, duplicate: true });
      }
    } catch (_) { /* colonnes pas encore ajoutées → l'insert le dira */ }
  }

  try {
    const pending = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM orders WHERE merchant = ? AND status = 'pending'"
    ).bind(merchant).first();
    if (pending && pending.n >= MAX_PENDING) {
      await mark(env, link.id, false, 'file d\'attente pleine');
      return json({ error: 'queue-full' }, 429);
    }
  } catch (_) {}

  const now = Date.now();
  const id = 'ord-' + now.toString(36) + '-' + crypto.randomUUID().slice(0, 8);

  let row;
  try {
    // Le numéro est attribué DANS l'insert : deux canaux qui déposent la même
    // seconde ne peuvent pas recevoir le même numéro.
    row = await env.DB.prepare(
      `INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status,
                           created_ts, updated_ts, channel, ext_ref, customer)
       SELECT ?, ?, COALESCE(MAX(number), 0) + 1, ?, '', ?, ?, 'pending', ?, ?, ?, ?, ?
         FROM orders WHERE merchant = ? AND created_ts >= ?
       RETURNING number`
    ).bind(
      id, merchant, t.mode, t.total, JSON.stringify(t.lines), now, now,
      CHANNEL, t.ref, JSON.stringify(t.customer),
      merchant, startOfWeek(now, await merchantZone(env, merchant))
    ).first();
  } catch (e) {
    /* The SELECT before INSERT cannot serialize concurrent Shopify retries.
     * The unique database index does; after losing that race, return the row
     * created by the winner as a successful replay. */
    if (t.ref) {
      try {
        const raced = await env.DB.prepare(
          'SELECT id, number FROM orders WHERE merchant = ? AND channel = ? AND ext_ref = ?'
        ).bind(merchant, CHANNEL, t.ref).first();
        if (raced) {
          await persistStockWork(env, merchant, o);
          await mark(env, link.id, true);
          return json({ ok: true, id: raced.id, number: raced.number, duplicate: true });
        }
      } catch (_) { /* preserve the original write error below */ }
    }
    const detail = String((e && e.message) || e);
    await mark(env, link.id, false, detail);
    return json({ error: 'write-failed', detail }, 500);
  }

  try { await persistStockWork(env, merchant, o); }
  catch (_) { return json({ error: 'stock-retry-not-persisted' }, 503); }
  await mark(env, link.id, true);
  await poke(env, merchant, 'orders');   // la commande du site sonne au comptoir tout de suite
  return json({ ok: true, id, number: (row && row.number) || 1 });
}

export const __test = { translate, applyShopifyOrderStock, observeInventoryLevel };
