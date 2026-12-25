import { retryDeadInboundStock, flushInboundStock } from './_inbound-stock.js';
import { loadParts, packCatalog, runCatalogWrite } from '../_catalog-parts.js';
import { __test as inboundStock } from '../channel/shopify/[link].js';
// Merchant-facing control plane for the invisible Shopify connector.
// It exposes health and mapping metadata only; encrypted tokens stay server-side.

import { json } from '../../auth/_lib.js';
import { sessionTierAtLeast } from '../../auth/_session-tier.js';
import { tenantFor, ownerMerchant } from '../_private.js';
import { replayShopifyOrders, readReplayProgress } from './_replay-orders.js';
import { activity } from './_activity.js';
import {
  buildExactVariantMapping, connectionFor, enqueueStockChanges,
  flushShopifyOutbox, listLocations, listShopifyVariants, registerWebhooks, removeWebhooks,
} from './_lib.js';
import { operatorActor, namedOperatorId } from '../../auth/_lib.js';
import { poke } from '../_live.js';
import { stockAuthor } from '../_stock-author.js';
import { writeStockLines } from '../_stock-lines.js';

const n = (v) => Math.max(0, Number(v) || 0);
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const key = (v) => clean(v, 160).toLowerCase();
const gidTail = (v) => (clean(v, 160).split('/').pop() || '').replace(/[^A-Za-z0-9_-]/g, '').slice(-28);

function shapeConnection(row) {
  if (!row) return null;
  let error = null;
  try { error = JSON.parse(row.last_error); } catch (_) {}
  return {
    shop: row.shop_domain,
    status: row.status,
    location: row.location_id ? { id: row.location_id, name: row.location_name || '' } : null,
    connectedTs: n(row.connected_ts),
    lastSyncTs: n(row.last_sync_ts),
    lastError: String(error?.code || row.last_error || '').slice(0, 300),
    lastErrorContext: error?.code ? { orderRef: clean(error.orderRef, 96), attempts: n(error.attempts), short: n(error.short) } : null,
  };
}

async function health(env, merchant) {
  const connection = await connectionFor(env, merchant).catch(() => null);
  let mapping = { active: 0, drift: 0 }, queue = { pending: 0, failed: 0 }, legacy = 0;
  try {
    const rows = await env.DB.prepare(
      `SELECT status, COUNT(*) AS n FROM shopify_variant_links WHERE merchant = ? GROUP BY status`
    ).bind(merchant).all();
    for (const row of rows.results || []) mapping[row.status] = n(row.n);
    const outbox = await env.DB.prepare(
      `SELECT status, COUNT(*) AS n FROM shopify_sync_outbox WHERE merchant = ? GROUP BY status`
    ).bind(merchant).all();
    for (const row of outbox.results || []) queue[row.status] = n(row.n);
    const old = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM channel_links WHERE merchant = ? AND channel = 'shopify'
        AND (config IS NULL OR config NOT LIKE '%"oauth":true%')`
    ).bind(merchant).first();
    legacy = n(old && old.n);
  } catch (_) {}
  const progress = await readReplayProgress(env, merchant);
  const replay = progress ? {
    since: n(progress.since), done: n(progress.done),
    remaining: progress.remaining == null ? null : n(progress.remaining), more: !!progress.more,
    lastError: String(progress.lastError || ''), exceptions: progress.exceptions || [], updatedTs: n(progress.updatedTs),
    /* Une grande commande importée par morceaux : son nom tant qu'il reste des lignes. */
    partialOrder: progress.partial ? String(progress.partial.name || progress.partial.id || '').slice(0, 160) : null,
  } : null;
  // Issues belong to orders, independently of the connection's latest ping.
  const issues = await env.DB.prepare(`SELECT CASE WHEN status IN ('pending','dead') THEN json_object('code', CASE WHEN status = 'dead' THEN 'stock-dead' ELSE 'stock-pending' END, 'orderRef', order_ref, 'attempts', attempts, 'short', CASE WHEN json_valid(last_error) THEN json_extract(last_error, '$.short') ELSE 0 END) ELSE last_error END AS data, updated_ts FROM shopify_inbound_stock
    WHERE merchant = ? AND (status IN ('pending','dead') OR last_error LIKE '%"code":"stock-short"%')
    UNION ALL SELECT data, updated_ts FROM store_docs
    WHERE merchant = ? AND feature LIKE 'shopify-currency:%' ORDER BY updated_ts DESC`)
    .bind(merchant, merchant).all();
  const orderIssues = (issues.results || []).map(row => JSON.parse(row.data));
  const shaped = shapeConnection(connection);
  if (shaped && !shaped.lastError && orderIssues.length) {
    shaped.lastError = orderIssues[0].code;
    shaped.lastErrorContext = orderIssues[0];
  }
  return { connection: shaped, orderIssues, mapping, queue, legacyWebhookLinks: legacy, replay, activity: await activity(env.DB, merchant, connection, 30) };
}

async function catalogue(env, merchant) {
  const row = await loadParts(env.DB, merchant, await env.DB.prepare('SELECT data, rev FROM catalogs WHERE merchant = ?').bind(merchant).first());
  if (!row || !row.data) return { data: { products: [], variants: [] }, rev: 0 };
  let data;
  try { data = JSON.parse(row.data); } catch (_) { throw new Error('catalog-invalid'); }
  return { data, rev: n(row.rev), split: !!row.split };
}

function importCandidates(catalog, shopifyVariants, result) {
  const products = new Map(((catalog && catalog.products) || []).map((p) => [String(p.id), p]));
  const kiwiBarcodes = new Set(), kiwiSkus = new Set();
  for (const variant of (catalog && catalog.variants) || []) {
    const product = products.get(String(variant && variant.productId)) || {};
    const sku = key(variant && variant.sku || product.sku);
    if (sku) kiwiSkus.add(sku);
    for (const raw of (Array.isArray(variant && variant.barcodes) ? variant.barcodes : [])) {
      const barcode = key(typeof raw === 'string' ? raw : raw && raw.code);
      if (barcode) kiwiBarcodes.add(barcode);
    }
  }
  const barcodeCounts = new Map(), skuCounts = new Map();
  for (const variant of shopifyVariants || []) {
    const barcode = key(variant && variant.barcode), sku = key(variant && variant.sku);
    if (barcode) barcodeCounts.set(barcode, (barcodeCounts.get(barcode) || 0) + 1);
    if (sku) skuCounts.set(sku, (skuCounts.get(sku) || 0) + 1);
  }
  return (result && result.unmatchedShopify || []).map((variant) => {
    const barcode = key(variant.barcode), sku = key(variant.sku);
    const barcodeSafe = barcode && barcodeCounts.get(barcode) === 1 && !kiwiBarcodes.has(barcode);
    const skuSafe = sku && skuCounts.get(sku) === 1 && !kiwiSkus.has(sku);
    let reason = '';
    if (!barcodeSafe && !skuSafe) {
      if (!barcode && !sku) reason = 'missing-identifier';
      else if ((barcode && barcodeCounts.get(barcode) > 1) || (sku && skuCounts.get(sku) > 1)) reason = 'duplicate-identifier';
      else reason = 'identifier-already-used';
    }
    return { ...variant, eligible: !!(barcodeSafe || skuSafe), matchMethod: barcodeSafe ? 'barcode' : skuSafe ? 'sku' : '', reason };
  });
}

function pendingImportProducts(catalog) {
  const variants = (catalog && catalog.variants) || [];
  const stats = new Map();
  for (const variant of variants) {
    if (!variant || !variant.productId) continue;
    const row = stats.get(variant.productId) || { variants: 0, stock: 0 };
    row.variants++; row.stock += n(variant.stock); stats.set(variant.productId, row);
  }
  return ((catalog && catalog.products) || [])
    .filter((product) => product && String(product.id || '').startsWith('shp_p_') && product.flag === 'Shopify · price required')
    .slice(0, 500)
    .map((product) => {
      const row = stats.get(product.id) || { variants: 0, stock: 0 };
      return {
        productId: product.id,
        name: clean(product.name, 120),
        priceMAD: Math.max(0, Number(product.priceMAD) || 0),
        variants: row.variants,
        stock: row.stock,
      };
    });
}

function preview(result, candidates, catalog) {
  const imports = candidates || [];
  return {
    counts: {
      matched: result.matches.length,
      barcode: result.matches.filter((x) => x.method === 'barcode').length,
      sku: result.matches.filter((x) => x.method === 'sku').length,
      ambiguous: result.ambiguous.length,
      unmatchedKiwi: result.unmatched.length,
      unmatchedShopify: result.unmatchedShopify.length,
      importable: imports.filter((x) => x.eligible).length,
    },
    matches: result.matches.map((x) => ({
      kiwiVariantId: x.kiwi.id,
      kiwiTitle: x.kiwi.title,
      shopifyVariantId: x.shopify.id,
      shopifyTitle: x.shopify.title,
      method: x.method,
      kiwiQuantity: x.kiwi.stock,
      shopifyQuantity: x.shopify.quantity,
    })),
    unmatched: result.unmatched.map((x) => ({ id: x.id, title: x.title, sku: x.sku })),
    ambiguous: result.ambiguous.map((x) => ({ id: x.id, title: x.title, sku: x.sku })),
    unmatchedShopify: imports.slice(0, 5000).map((x) => ({
      shopifyVariantId: x.id,
      title: x.title,
      sku: x.sku,
      barcode: x.barcode,
      quantity: x.quantity,
      eligible: x.eligible,
      reason: x.reason,
    })),
    setup: pendingImportProducts(catalog),
  };
}

function appendImportedVariants(catalog, selected, now) {
  const data = JSON.parse(JSON.stringify(catalog || {}));
  data.v = Number(data.v || 1);
  data.categories = Array.isArray(data.categories) ? data.categories : [];
  data.products = Array.isArray(data.products) ? data.products : [];
  data.variants = Array.isArray(data.variants) ? data.variants : [];
  data.removed = data.removed && typeof data.removed === 'object' && !Array.isArray(data.removed) ? data.removed : {};
  if (!data.categories.some((c) => c && c.id === 'cat_shopify')) {
    data.categories.push({ id: 'cat_shopify', name: 'Shopify imports', color: '#0A0F0D', order: data.categories.length, metaAt: now });
  }
  let products = 0, variants = 0;
  for (const source of selected || []) {
    const productId = `shp_p_${gidTail(source.productId || source.id)}`.slice(0, 40);
    const variantId = `shp_v_${gidTail(source.id)}`.slice(0, 40);
    if (!productId || !variantId || data.variants.some((v) => v && v.id === variantId)) continue;
    let product = data.products.find((p) => p && p.id === productId);
    if (!product) {
      const fallbackTitle = clean(source.title, 220).split(' · ')[0];
      product = {
        id: productId,
        name: clean(source.productTitle || fallbackTitle || 'Shopify product', 120),
        categoryId: 'cat_shopify', priceMAD: 0, cost: 0, art: 'shopping-bag', kind: 'piece',
        flag: 'Shopify · price required', format: 'piece', sku: '', createdAt: now, metaAt: now, archived: true,
      };
      data.products.push(product); products++;
    }
    const label = clean(source.variantTitle && source.variantTitle !== 'Default Title' ? source.variantTitle : 'Standard', 40);
    const quantity = Math.max(0, Math.min(1e6, Math.round(Number(source.quantity) || 0)));
    data.variants.push({
      id: variantId, productId, colorId: `shopify_${gidTail(source.id)}`.slice(0, 40), colorFamily: '', colorSource: label,
      colorLabel: label, colorHex: '', size: 'Unique', stock: quantity, base: quantity, baseAt: now,
      stockAt: now, sku: clean(source.sku, 40), note: clean(source.variantTitle, 60), metaAt: now,
      barcodes: source.barcode ? [{ code: clean(source.barcode, 40), type: 'imported', sym: '', primary: true, at: now }] : [],
    });
    delete data.removed[productId]; delete data.removed[variantId]; variants++;
  }
  return { data, products, variants };
}

function applyImportSetup(catalog, rawRows, now) {
  const data = JSON.parse(JSON.stringify(catalog || {}));
  data.products = Array.isArray(data.products) ? data.products : [];
  const rows = Array.isArray(rawRows) ? rawRows.slice(0, 100) : [];
  if (!rows.length) throw new Error('setup-selection-required');
  const pending = new Map(pendingImportProducts(data).map((product) => [product.productId, product]));
  const seen = new Set();
  let updated = 0;
  for (const row of rows) {
    const productId = clean(row && row.productId, 40);
    const priceMAD = Number(row && row.priceMAD);
    if (!productId || seen.has(productId) || !pending.has(productId)) throw new Error('setup-selection-invalid');
    if (!Number.isFinite(priceMAD) || priceMAD <= 0 || priceMAD > 1e7) throw new Error('setup-price-invalid');
    const product = data.products.find((candidate) => candidate && candidate.id === productId);
    if (!product) throw new Error('setup-selection-invalid');
    product.priceMAD = Math.round(priceMAD * 100) / 100;
    product.archived = false;
    product.flag = 'Shopify';
    product.metaAt = now;
    seen.add(productId); updated++;
  }
  return { data, updated };
}

async function refreshMapping(env, merchant) {
  const connection = await connectionFor(env, merchant);
  if (!connection || !connection.location_id) throw new Error('location-required');
  const [cat, variants] = await Promise.all([
    catalogue(env, merchant),
    listShopifyVariants(env, merchant, connection.location_id),
  ]);
  const result = buildExactVariantMapping(cat.data, variants);
  const candidates = importCandidates(cat.data, variants, result);
  const now = Date.now();
  const statements = [env.DB.prepare('DELETE FROM shopify_variant_links WHERE merchant = ?').bind(merchant)];
  for (const match of result.matches) {
    statements.push(env.DB.prepare(
      `INSERT INTO shopify_variant_links
        (merchant, kiwi_variant_id, shopify_variant_id, inventory_item_id,
         location_id, match_method, last_shopify_quantity, status, updated_ts)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    ).bind(
      merchant, match.kiwi.id, match.shopify.id, match.shopify.inventoryItemId,
      connection.location_id, match.method,
      match.shopify.quantity == null ? null : n(match.shopify.quantity), now
    ));
  }
  statements.push(env.DB.prepare(
    `DELETE FROM shopify_sync_outbox
      WHERE merchant = ? AND NOT EXISTS (
        SELECT 1 FROM shopify_variant_links l
         WHERE l.merchant = shopify_sync_outbox.merchant
           AND l.kiwi_variant_id = shopify_sync_outbox.kiwi_variant_id
      )`
  ).bind(merchant));
  const nextStatus = connection.status === 'active' ? 'active' : 'ready';
  statements.push(env.DB.prepare(
    `UPDATE shopify_connections SET status = ?, updated_ts = ?, last_error = '' WHERE merchant = ?`
  ).bind(nextStatus, now, merchant));
  await env.DB.batch(statements);
  return { ...preview(result, candidates, cat.data), catalog: cat };
}

async function importSelected(env, merchant, rawIds, actor) {
  const ids = [...new Set((Array.isArray(rawIds) ? rawIds : []).map((id) => clean(id, 120)).filter(Boolean))].slice(0, 100);
  if (!ids.length) throw new Error('import-selection-required');
  const connection = await connectionFor(env, merchant);
  if (!connection || !connection.location_id) throw new Error('location-required');
  const remote = await listShopifyVariants(env, merchant, connection.location_id);
  for (let attempt = 0; attempt < 4; attempt++) {
    const cat = await catalogue(env, merchant);
    const mapping = buildExactVariantMapping(cat.data, remote);
    const candidates = importCandidates(cat.data, remote, mapping);
    const eligible = new Map(candidates.filter((x) => x.eligible).map((x) => [x.id, x]));
    const selected = ids.map((id) => eligible.get(id)).filter(Boolean);
    if (selected.length !== ids.length) throw new Error('import-selection-invalid');
    const now = Date.now();
    const imported = appendImportedVariants(cat.data, selected, now);
    if (!imported.variants) throw new Error('import-selection-stale');
    const next = cat.rev + 1;
    const packed = packCatalog(imported.data);
    const write = cat.rev
      ? await runCatalogWrite(env.DB, merchant, packed, env.DB.prepare('UPDATE catalogs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND rev = ?')
        .bind(packed.head, next, now, merchant, cat.rev), cat.split)
      : await runCatalogWrite(env.DB, merchant, packed, env.DB.prepare('INSERT OR IGNORE INTO catalogs (merchant, data, rev, updated_ts) VALUES (?, ?, ?, ?)')
        .bind(merchant, packed.head, next, now), false);
    if (write && write.meta && Number(write.meta.changes) === 1) {
      await poke(env, merchant, 'catalog');
      /* Les pièces que l'import fait apparaître ont une origine : « Stock initial ». */
      const born = imported.data.variants.filter((v) => v && v.baseAt === now && v.base > 0).map((v) => ({ id: 'ini-' + v.id, vid: v.id, d: v.base, at: now }));
      await writeStockLines(env, merchant, imported.data, born, { say: () => ({ ref: 'shopify', label: 'Shopify', actor }) });
      const mapped = await refreshMapping(env, merchant);
      return { imported: imported.variants, createdProducts: imported.products, inactive: true, preview: mapped };
    }
  }
  throw new Error('import-contention');
}

async function configureImportedProducts(env, merchant, rows) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const cat = await catalogue(env, merchant);
    const now = Date.now();
    const configured = applyImportSetup(cat.data, rows, now);
    const next = cat.rev + 1;
    const packed = packCatalog(configured.data);
    const write = cat.rev
      ? await runCatalogWrite(env.DB, merchant, packed, env.DB.prepare('UPDATE catalogs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND rev = ?')
        .bind(packed.head, next, now, merchant, cat.rev), cat.split)
      : null;
    if (write && write.meta && Number(write.meta.changes) === 1) {
      await poke(env, merchant, 'catalog');
      const mapped = await refreshMapping(env, merchant);
      return { updated: configured.updated, preview: mapped };
    }
  }
  throw new Error('setup-contention');
}

function previewPayload(mapped) {
  return {
    counts: mapped.counts,
    matches: mapped.matches,
    unmatched: mapped.unmatched,
    ambiguous: mapped.ambiguous,
    unmatchedShopify: mapped.unmatchedShopify,
    setup: mapped.setup,
  };
}

export async function onRequestGet({ request, env, waitUntil }) {
  if (!env.DB) return json({ error: 'not-configured' }, 503);
  const merchant = await tenantFor(request, env, new URL(request.url).searchParams.get('merchant'));
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  let out;
  try { out = await health(env, merchant); }
  catch (e) { if (e && e.message === 'replay-progress-corrupt') return json({ error: 'replay-progress-corrupt' }, 503); throw e; }
  let locations = [];
  if (out.connection) {
    try { locations = await listLocations(env, merchant); }
    catch (e) {
      out.connection.lastError = out.connection.lastError || String(e && e.message || e).slice(0, 300);
    }
    if (waitUntil && out.queue.pending + out.queue.failed > 0) waitUntil(flushShopifyOutbox(env, merchant, 5));
    try { out.setup = pendingImportProducts((await catalogue(env, merchant)).data); } catch (_) { out.setup = []; }
  }
  return json({ ok: true, merchant, ...out, locations });
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.DB) return json({ error: 'not-configured' }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const merchant = await tenantFor(request, env, body && body.merchant, { strict: true });
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  /* Activer, couper, choisir l'entrepôt, rejouer : la boutique en ligne du patron.
     Ni une caisse appairée ni une session ouverte au comptoir sous son palier
     (connect et connect-direct sont déjà au palier du patron ; CodeRabbit #66). */
  if (await ownerMerchant(request, env, merchant, { strict: true }) !== merchant) {
    let operator = false;
    try { operator = !!(await namedOperatorId(request, env)); } catch (_) { operator = false; }
    if (!operator) return json({ error: 'owner-required' }, 403);
  } else if (!(await sessionTierAtLeast(request, env, 'owner'))) return json({ error: 'tier', need: 'owner' }, 403);
  const action = String(body && body.action || '');

  try {
    /* Déconnecter : la boutique Shopify redevient libre pour un autre commerce Kiwi
       (24 nov. 2026 : Startoner, reliée à Amira Boutique pour un essai, passe chez
       CHICTRATEC SL). Les abonnements de Kiwi sont retirés chez Shopify, le lien
       passe en pause (un webhook en retard est refusé), la connexion, ses liens de
       variantes et ses écritures en attente disparaissent. Le catalogue Kiwi et les
       ventes déjà enregistrées ne bougent pas. */
    if (action === 'disconnect') {
      /* tenantFor accepte une caisse appairée : elle règle le canal, elle ne détache pas
         la boutique. Le propriétaire (sa session) ou un opérateur nommé seulement. */
      const opId = await namedOperatorId(request, env).catch(() => null);   // un opérateur retiré de la table ne compte plus
      if (!opId && (await ownerMerchant(request, env, merchant, { strict: true })) !== merchant) return json({ error: 'owner-only' }, 403);
      const actor = opId ? await operatorActor(request, env).catch(() => ({ label: '', id: '' })) : { label: '', id: '' };
      const connection = await connectionFor(env, merchant);
      if (!connection) return json({ error: 'shopify-not-connected' }, 404);
      const linkId = String(connection.channel_link_id || '');
      const hooks = await removeWebhooks(env, merchant, linkId);
      const ts = Date.now();
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO account_audit (account_id, merchant, action, prev, next, reason, actor, actor_id, detail, ts)
          VALUES ('', ?, 'shopify-disconnect', ?, '', '', ?, ?, ?, ?)`).bind(merchant, String(connection.shop_domain || ''), actor.label || '', actor.id || '', JSON.stringify({ webhooksRemoved: hooks.removed, failures: hooks.failures.length }), ts),
        env.DB.prepare(`UPDATE channel_links SET status = 'paused' WHERE id = ? AND merchant = ?`).bind(linkId, merchant),
        env.DB.prepare('DELETE FROM shopify_variant_links WHERE merchant = ?').bind(merchant),
        env.DB.prepare('DELETE FROM shopify_sync_outbox WHERE merchant = ?').bind(merchant),
        env.DB.prepare('DELETE FROM shopify_connections WHERE merchant = ?').bind(merchant),
      ]);
      return json({ ok: true, action, shop: connection.shop_domain, webhooksRemoved: hooks.removed, webhookFailures: hooks.failures.length });
    }

    if (action === 'select-location') {
      const locationId = String(body && body.locationId || '').slice(0, 160);
      const locations = await listLocations(env, merchant);
      const location = locations.find((x) => x.id === locationId);
      if (!location) return json({ error: 'invalid-location' }, 400);
      await env.DB.prepare(
        `UPDATE shopify_connections
            SET location_id = ?, location_name = ?, status = 'mapping', updated_ts = ?, last_error = ''
          WHERE merchant = ?`
      ).bind(location.id, String(location.name || '').slice(0, 120), Date.now(), merchant).run();
      const mapped = await refreshMapping(env, merchant);
      return json({ ok: true, action, preview: previewPayload(mapped), ...(await health(env, merchant)) });
    }

    if (action === 'refresh-mapping') {
      const mapped = await refreshMapping(env, merchant);
      return json({ ok: true, action, preview: previewPayload(mapped), ...(await health(env, merchant)) });
    }

    if (action === 'activate' || action === 'reconcile') {
      const mapped = await refreshMapping(env, merchant);
      if (!mapped.counts.matched) throw new Error('no-linked-variants');
      if (action === 'activate' && mapped.setup.length) throw new Error('setup-required');
      await env.DB.prepare(`UPDATE shopify_connections SET status = 'active', updated_ts = ?, last_error = '' WHERE merchant = ?`)
        .bind(Date.now(), merchant).run();
      const queued = await enqueueStockChanges(env, merchant, null, mapped.catalog.data, mapped.catalog.rev, true);
      if (waitUntil) waitUntil(flushShopifyOutbox(env, merchant, 25));
      return json({ ok: true, action, queued, preview: previewPayload(mapped), ...(await health(env, merchant)) });
    }

    if (action === 'import-selected') {
      const imported = await importSelected(env, merchant, body && body.variantIds, await stockAuthor(request, env, merchant, body));
      return json({ ok: true, action, imported: imported.imported, createdProducts: imported.createdProducts, inactive: imported.inactive, preview: previewPayload(imported.preview), ...(await health(env, merchant)) });
    }

    if (action === 'configure-imports') {
      const configured = await configureImportedProducts(env, merchant, body && body.products);
      return json({ ok: true, action, updated: configured.updated, preview: previewPayload(configured.preview), ...(await health(env, merchant)) });
    }

    /* Les commandes en ligne que Kiwi n'a jamais reçues (voir _replay-orders.js).
     * Depuis la connexion, ou plus tard si on le demande ; jamais avant, il n'y
     * avait alors aucun lien de variante. dryRun d'abord, pour dire ce qui
     * serait retiré avant de le retirer. */
    if (action === 'replay-orders') {
      const connection = await connectionFor(env, merchant);
      if (!connection) throw new Error('shopify-not-connected');
      /* Un opérateur nommé peut remonter avant la connexion : les commandes
       * reçues entre une reprise de catalogue et la liaison (CHICTRATEC, 26-27
       * nov. 2026) ont baissé Shopify, pas Kiwi, et l'activation pousserait
       * l'ancien chiffre. La règle « variante comptée après la commande » de
       * _replay-orders.js empêche toujours de retirer deux fois. */
      const askedSince = Number(body && body.since) || 0;
      const opSince = askedSince > 0 && (await namedOperatorId(request, env).catch(() => null));
      const sinceTs = opSince ? askedSince : Math.max(Number(connection.connected_ts) || 0, askedSince);
      const result = await replayShopifyOrders(env, merchant, { sinceTs, dryRun: !!(body && body.dryRun) });
      return json({ ok: true, action, result, ...(await health(env, merchant)) });
    }

    /* Les boutiques reliées avant l'annulation/remboursement n'ont pas ces deux
     * abonnements : cette action les enregistre (idempotente). */
    if (action === 'register-webhooks') {
      const connection = await connectionFor(env, merchant);
      if (!connection || !connection.channel_link_id) throw new Error('shopify-not-connected');
      const failed = await registerWebhooks(env, merchant, connection.channel_link_id, request);
      return json({ ok: !failed, action, failed: failed || undefined, ...(await health(env, merchant)) });
    }

    if (action === 'retry') {
      await retryDeadInboundStock(env, merchant);
      await flushInboundStock(env, inboundStock.applyShopifyOrderStock, merchant);
      await env.DB.prepare(
        `UPDATE shopify_sync_outbox SET status = 'pending', next_attempt_ts = 0, last_error = '', updated_ts = ?
          WHERE merchant = ? AND status = 'failed'`
      ).bind(Date.now(), merchant).run();
      const result = await flushShopifyOutbox(env, merchant, 25);
      return json({ ok: true, action, result, ...(await health(env, merchant)) });
    }
  } catch (e) {
    const message = String(e && e.message || e).slice(0, 300);
    /* Journal du catalogue trop long pour être replié ici : une réponse actionnable,
       pas une panne Shopify (rien n'est écrit sur la connexion). */
    if (message === 'catalog-journal-too-long') {
      return json({ error: 'shopify-action-failed', detail: message,
        recovery: { code: 'compact-catalog', moves: Number(e.moves) || null, max: Number(e.max) || 12000,
          fr: 'Le journal du catalogue dépasse 12 000 mouvements : il doit être replié (enregistrement du catalogue depuis la caisse, ou demande à l\'équipe Kiwi) avant de relancer le rattrapage.' } }, 409);
    }
    const clientError = /^(import-|setup-|no-linked-variants|location-required)/.test(message);
    if (!clientError) {
      await env.DB.prepare('UPDATE shopify_connections SET last_error = ?, updated_ts = ? WHERE merchant = ?')
        .bind(message, Date.now(), merchant).run().catch(() => {});
    }
    return json({ error: 'shopify-action-failed', detail: message }, clientError ? 400 : 502);
  }
  return json({ error: 'bad-action' }, 400);
}

export const __test = { preview, importCandidates, appendImportedVariants, pendingImportProducts, applyImportSetup };
