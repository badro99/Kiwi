/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Shopify : rattraper les commandes en ligne que Kiwi n'a jamais reçues
 *
 * Vu en production le 21 octobre : Maison 121 refusait depuis le 6 septembre
 * chaque webhook Shopify (domaine permanent, voir samePermanentShop dans
 * channel/shopify/[link].js). Les ventes en ligne de cette période ont bien
 * baissé le stock Shopify, jamais le stock Kiwi. Shopify ne renvoie pas un
 * webhook refusé au-delà de 48 h : il faut aller chercher les commandes.
 *
 * Règles :
 *  · une ligne = un mouvement « vente » daté de la COMMANDE, avec le même
 *    identifiant que celui du webhook (so-<commande>-<ligne>) : rejouer deux
 *    fois, ou recevoir plus tard le webhook de la même commande, ne retire
 *    jamais deux fois la même pièce ;
 *  · une variante comptée (stock saisi) APRÈS la commande l'a déjà dans son
 *    chiffre : la ligne est sautée et dite « déjà comptée » ;
 *  · la quantité est la quantité COURANTE de la ligne (après retours et
 *    retraits), une commande annulée ou de test ne compte pas ;
 *  · une variante ne descend jamais sous zéro : ce que Kiwi n'a plus est
 *    « déjà sorti » (`short`), pas retiré une deuxième fois ;
 *  · une ligne arrivée sur un stock déjà à zéro laisse un mouvement à zéro
 *    (« solde-shopify ») : réglée une fois pour toutes, un réassort ne la fait
 *    pas retirer plus tard ;
 *  · `dryRun` dit tout ce qui serait fait, sans rien écrire.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { __test as catalogFns } from '../catalog.js';
import { loadParts, packCatalog, runCatalogWrite } from '../_catalog-parts.js';
import { shopifyGraphQL } from './_lib.js';
import { saleMoveId } from './_move-ids.js';
import { poke } from '../_live.js';
import { writeStockLines } from '../_stock-lines.js';

/* Bornes d'UN appel : un Worker a un plafond de CPU et de sous-requêtes. Au-delà,
 * l'appel s'arrête ENTRE deux commandes entières et garde sa position (le curseur
 * Shopify de la dernière commande traitée) : l'appel suivant reprend juste après,
 * au lieu de relire les mêmes 1 000 premières commandes et de ne jamais voir les
 * suivantes. Une commande attend le passage suivant plutôt que d'être coupée, sauf
 * la première d'un passage dont les lignes ne tiennent pas dans un passage (plus
 * de MAX_LINE_PAGES pages de 100 lignes, ou plus d'appels qu'il n'en reste) : elle
 * est importée par morceaux (r22, shopify#A2, décision du propriétaire du 6 déc.).
 * Les lignes lues sont appliquées (un mouvement par ligne, idempotent), la
 * position DANS la commande est gardée (`partial`), et le passage suivant reprend
 * ses lignes avant de lister les commandes suivantes. Elle ne compte dans `done`
 * qu'une fois son dernier morceau appliqué. */
const MAX_ORDERS = 1000;
const MAX_CALLS = 30;            // appels GraphQL Shopify par passage
const MAX_LINE_PAGES = 50;       // pages de lignes lues pour UNE commande par passage, le reste au suivant
const CURSOR_DOC = 'shopify-replay';   // store_docs, côté serveur seulement (absent de FEATURES)
const UNRESOLVED_DOC = 'shopify-replay-unresolved';
const CATALOG_JOURNAL_FOLD = 11000;  // = MOVE_MAX du catalogue : au-delà, on replie
const CATALOG_JOURNAL_HARD = 12000;  // limite de sanitize() et du POST catalogue
const tail = (gid) => String(gid || '').split('/').pop();

const ORDERS_QUERY = `query KiwiMissedOrders($q: String!, $after: String) {
    orders(first: 50, after: $after, query: $q, sortKey: CREATED_AT) {
      pageInfo { hasNextPage endCursor }
      edges {
        cursor
        node {
          id name createdAt cancelledAt test
          lineItems(first: 100) { pageInfo { hasNextPage endCursor } nodes { id currentQuantity variant { id } } }
        }
      }
    }
  }`;
const LINES_QUERY = `query KiwiOrderLines($id: ID!, $after: String) {
    order(id: $id) {
      lineItems(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { id currentQuantity variant { id } } }
    }
  }`;

/** Les commandes depuis `sinceTs`, à partir de `after` (curseur d'une commande déjà
 * traitée, ou null pour le début). Rend { orders, next, more, partial } : `more` dit
 * qu'il en reste, `next` est le curseur de la dernière commande ENTIÈRE rendue, d'où
 * repartir. `partial` (ou null) est une commande coupée : la dernière de `orders`
 * porte `partial: true`, et le passage suivant reprend ses lignes à `lineAfter`
 * avant de lister après `cursor`. Une commande reprise porte `resumed: true`.
 * @param {any} env
 * @param {string} merchant
 * @param {number} sinceTs
 * @param {{ after?: string | null, partial?: { lineAfter?: string | null, [k: string]: any } | null, maxOrders?: number, maxCalls?: number }} [opts] */
export async function listShopifyOrdersSince(env, merchant, sinceTs, { after = null, partial = null, maxOrders = MAX_ORDERS, maxCalls = MAX_CALLS } = {}) {
  const since = new Date(Math.max(0, Number(sinceTs) || 0)).toISOString();
  const out = /** @type {any[]} */ ([]), exceptions = /** @type {{ orderId: string, code: string, lineId?: string }[]} */ ([]);
  let page = after || null;
  let next = after || null;
  let calls = 0;
  /* Les pages de lignes restantes de `o`. null : la commande attend le passage
     suivant, entière ; sinon { nodes, lineAfter }, lineAfter non nul si coupée. */
  const readLines = async (o, nodes, info, resumed) => {
    let pages = 0;
    while (info.hasNextPage) {
      if (!info.endCursor) {
        exceptions.push({ orderId: String(o.id || '').slice(0, 160), code: 'shopify-order-lines-cursor-missing' });
        break;
      }
      if (calls >= maxCalls || pages >= MAX_LINE_PAGES) {
        if (out.length && !resumed) return null;
        return { nodes, lineAfter: String(info.endCursor).slice(0, 1024) };
      }
      calls++; pages++;
      const more = await shopifyGraphQL(env, merchant, LINES_QUERY, { id: o.id, after: info.endCursor });
      const lines = (more.data && more.data.order && more.data.order.lineItems) || {};
      for (const n of lines.nodes || []) nodes.push(n);
      info = lines.pageInfo || {};
    }
    return { nodes, lineAfter: null };
  };
  const cut = (o, cursor, lineAfter) => ({
    id: String(o.id || '').slice(0, 160), name: String(o.name || '').slice(0, 40), createdAt: o.createdAt,
    cancelledAt: o.cancelledAt || null, test: !!o.test, cursor: cursor ? String(cursor).slice(0, 1024) : null, lineAfter,
  });
  if (partial) {
    /* resumed = true: readLines only answers null for a fresh order, never here. */
    const r = /** @type {{ nodes: any[], lineAfter: string | null }} */ (await readLines(partial, [], { hasNextPage: true, endCursor: partial.lineAfter }, true));
    const { cursor: _c, lineAfter: _l, ...o } = partial;
    out.push({ ...o, lineItems: { nodes: r.nodes }, resumed: true, partial: !!r.lineAfter });
    if (r.lineAfter) return { orders: out, exceptions, next, more: true, partial: cut(partial, partial.cursor, r.lineAfter) };
    if (partial.cursor) { next = partial.cursor; page = partial.cursor; }
  }
  for (;;) {
    if (out.length + exceptions.length >= maxOrders || calls >= maxCalls) return { orders: out, exceptions, next, more: true, partial: null };
    calls++;
    const res = await shopifyGraphQL(env, merchant, ORDERS_QUERY, { q: `created_at:>='${since}'`, after: page });
    const conn = (res.data && res.data.orders) || {};
    for (const edge of conn.edges || []) {
      const o = edge && edge.node;
      if (!o) continue;
      if (out.length + exceptions.length >= maxOrders) return { orders: out, exceptions, next, more: true, partial: null };
      const li = o.lineItems || {};
      /* Une commande annulée ou de test ne retire rien : inutile de lire ses lignes. */
      const r = o.cancelledAt || o.test ? { nodes: li.nodes || [], lineAfter: null }
        : await readLines(o, (li.nodes || []).slice(), li.pageInfo || {}, false);
      if (!r) return { orders: out, exceptions, next, more: true, partial: null };
      out.push({ ...o, lineItems: { nodes: r.nodes }, ...(r.lineAfter ? { partial: true } : {}) });
      if (r.lineAfter) return { orders: out, exceptions, next, more: true, partial: cut(o, edge.cursor, r.lineAfter) };
      next = edge.cursor || next;
    }
    const info = conn.pageInfo || {};
    if (!info.hasNextPage) return { orders: out, exceptions, next: null, more: false, partial: null };
    page = info.endCursor || next;
  }
}

/* Même document privé pour la reprise et le bilan consultable par le propriétaire.
 * remaining=null signifie que Shopify annonce encore une page sans total exact. */
export async function readReplayProgress(env, merchant) {
  const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(merchant, CURSOR_DOC).first();
  if (!row) return null;
  let progress;
  try { progress = JSON.parse(row.data); } catch { throw new Error('replay-progress-corrupt'); }
  if (!progress || typeof progress !== 'object' || Array.isArray(progress) ||
      !Number.isFinite(progress.since) || !Number.isInteger(progress.done) || progress.done < 0 ||
      typeof progress.more !== 'boolean' ||
      (progress.after !== null && typeof progress.after !== 'string') ||
      (progress.partial != null && (typeof progress.partial !== 'object' || typeof progress.partial.id !== 'string' ||
        typeof progress.partial.lineAfter !== 'string' || (progress.partial.cursor !== null && typeof progress.partial.cursor !== 'string')))) throw new Error('replay-progress-corrupt');
  return { ...progress, unresolved: await readUnresolved(env, merchant) };
}
async function writeProgress(env, merchant, progress) {
  await env.DB.prepare(
    `INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)
     ON CONFLICT (merchant, feature) DO UPDATE SET data = excluded.data, rev = store_docs.rev + 1, updated_ts = excluded.updated_ts`
  ).bind(merchant, CURSOR_DOC, JSON.stringify(progress), Date.now()).run();
}

/* Separate from the bounded recent history and from the replay cursor. Entries
 * survive completed runs and changes to the requested replay window. An order read
 * from its first line in this pass replaces its old entries; a resumed order (the
 * next piece of an order cut across passes) only adds to the ones its earlier
 * pieces left, and drops the old « too many lines » entry, now imported. */
async function readUnresolved(env, merchant) {
  const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(merchant, UNRESOLVED_DOC).first();
  return row ? JSON.parse(row.data) : [];
}
export async function writeUnresolved(env, merchant, orders, exceptions) {
  const fresh = new Set(orders.filter(o => !o.resumed).map(o => String(o.id || '').slice(0, 160)));
  const seen = new Set(orders.map(o => String(o.id || '').slice(0, 160)));
  const kept = (await readUnresolved(env, merchant))
    .filter(e => !fresh.has(e.orderId) && !(seen.has(e.orderId) && e.code === 'shopify-order-too-many-lines'));
  const entries = new Map([...kept, ...exceptions].map(e => [e.orderId + ':' + (e.lineId || '') + ':' + e.code, e]));
  await env.DB.prepare(`INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT (merchant, feature) DO UPDATE SET data = excluded.data, rev = store_docs.rev + 1, updated_ts = excluded.updated_ts`)
    .bind(merchant, UNRESOLVED_DOC, JSON.stringify([...entries.values()]), Date.now()).run();
}

/* Le cœur, sans réseau : des commandes déjà lues, le catalogue, les liens. */
export function planReplay(data, links, orders) {
  const existing = new Set((data.moves || []).map((m) => String(m.id)));
  const byId = new Map((data.variants || []).map((v) => [v.id, v]));
  /* Every external piece is an explicit negative ledger movement. Sellable
     stock stays floored at zero by catalog.materialize, while the signed base
     and movements retain the deficit through restocks and compaction. Only a
     later physical count resolves it. Stable order-line IDs prevent retries
     from deducting twice; a shortage is never evidence of a prior sale. */
  const left = new Map((data.variants || []).map((v) => [v.id, Math.max(0, Math.round(Number(v.stock) || 0))]));
  /** @type {{ orders: number, skippedOrders: number, apply: any[], settle: any[], counted: any[], already: number, unmatched: number, pieces: number, short: number, shortLines: number, exceptions: any[] }} */
  const plan = { orders: 0, skippedOrders: 0, apply: [], settle: [], counted: [], already: 0, unmatched: 0, pieces: 0, short: 0, shortLines: 0, exceptions: [] };
  for (const o of orders || []) {
    if (!o || o.cancelledAt || o.test) { plan.skippedOrders++; continue; }
    const at = Date.parse(o.createdAt);
    if (!Number.isFinite(at)) { plan.skippedOrders++; continue; }
    plan.orders++;
    const ref = tail(o.id);
    for (const line of (o.lineItems && o.lineItems.nodes) || []) {
      const qty = Math.max(0, Math.min(1000000, Math.round(Number(line && line.currentQuantity) || 0)));
      if (!qty) continue;
      const kiwiVariantId = links.get(String(line.variant && line.variant.id || ''));
      const variant = kiwiVariantId && byId.get(kiwiVariantId);
      if (!variant) { plan.unmatched++; plan.exceptions.push({ orderId: String(o.id || '').slice(0, 160), lineId: String(line.id || '').slice(0, 160), code: 'shopify-unmapped-line' }); continue; }
      const moveId = saleMoveId(ref, line.id);
      if (existing.has(moveId)) { plan.already++; continue; }
      const row = { moveId, vid: kiwiVariantId, qty, at, order: String(o.name || ref).slice(0, 40), ref };
      if (Number(variant.baseAt || variant.stockAt || 0) >= at) { plan.counted.push(row); continue; }
      const have = left.get(kiwiVariantId) || 0;
      const take = Math.min(qty, have);
      if (take < qty) { plan.short += qty - take; plan.shortLines++; }
      left.set(kiwiVariantId, have - take);
      plan.apply.push(row);
      plan.pieces += qty;
      existing.add(moveId);
    }
  }
  return plan;
}

/**
 * @param {*} env Untyped Worker bindings; D1 rows are external input.
 * @param {string} merchant
 * @param {{sinceTs?: number, dryRun?: boolean}} [options]
 */
export async function replayShopifyOrders(env, merchant, options = {}) {
  try { return await replayBatch(env, merchant, options); }
  catch (error) {
    if (!options.dryRun) {
      const since = Math.max(0, Number(options.sinceTs) || 0);
      const saved = await readReplayProgress(env, merchant);
      const previous = saved && saved.since === since ? saved : { since, after: null, done: 0, remaining: null, more: true, exceptions: [] };
      // Do not persist arbitrary remote error text (it may carry credentials).
      const code = String(error && error.message || '');
      const lastError = /^(catalog-(missing|busy|journal-too-long)|no-linked-variants)$/.test(code) ? code : 'shopify-replay-failed';
      await writeProgress(env, merchant, { ...previous, lastError, updatedTs: Date.now() });
    }
    throw error;
  }
}
/** @param {any} env @param {string} merchant @param {{ sinceTs?: number, dryRun?: boolean }} [opts] */
async function replayBatch(env, merchant, { sinceTs, dryRun } = {}) {
  const rs = await env.DB.prepare(
    `SELECT kiwi_variant_id, shopify_variant_id FROM shopify_variant_links
      WHERE merchant = ? AND status IN ('active','drift')`
  ).bind(merchant).all();
  const links = new Map((rs.results || []).map((r) => [String(r.shopify_variant_id), String(r.kiwi_variant_id)]));
  if (!links.size) throw new Error('no-linked-variants');
  const since = Math.max(0, Number(sinceTs) || 0);
  const saved = await readReplayProgress(env, merchant);
  const previous = saved && saved.since === since && (saved.after || saved.partial) ? saved : null;
  const after = previous && typeof previous.after === 'string' ? previous.after.slice(0, 1024) : null;
  const partial = previous && previous.partial || null;
  const listed = await listShopifyOrdersSince(env, merchant, since, { after, partial });
  const orders = listed.orders;
  // Conserver toutes les exceptions pour diagnostiquer chaque commande de la reprise.
  const exceptions = [...(previous && previous.exceptions || []), ...listed.exceptions];
  const progress = {
    since, after: listed.more ? listed.next : null, partial: listed.partial || null,
    /* Une commande coupée ne compte qu'avec son dernier morceau. */
    done: Number(previous && previous.done || 0) + orders.filter((o) => !o.partial).length,
    remaining: listed.more ? null : 0, more: listed.more,
    exceptions, lastError: '', updatedTs: Date.now(),
  };
  // Written after the catalogue CAS: retries remain idempotent if this write fails.
  const keepCursor = async (plan) => {
    await writeUnresolved(env, merchant, orders, [...listed.exceptions, ...plan.exceptions]);
    await writeProgress(env, merchant, progress);
  };

  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await loadParts(env.DB, merchant, await env.DB.prepare('SELECT data, rev FROM catalogs WHERE merchant = ?').bind(merchant).first());
    if (!row || !row.data) throw new Error('catalog-missing');
    const raw = JSON.parse(row.data);
    const journal = Array.isArray(raw.moves) ? raw.moves.length : 0;
    /* Au-delà de 12 000 mouvements sanitize() couperait le journal sans le dire : on
       refuse, avec le nombre et la marche à suivre (le statut les expose). Entre
       11 000 et 12 000 le journal est entier mais plus long que la limite de repli :
       le rattrapage le replie lui-même, avec la fonction même du catalogue
       (compactForWrite), au lieu de se bloquer jusqu'à ce que quelqu'un le fasse. */
    if (journal > CATALOG_JOURNAL_HARD) throw Object.assign(new Error('catalog-journal-too-long'), { moves: journal, max: CATALOG_JOURNAL_HARD });
    const data = catalogFns.sanitize(raw);
    catalogFns.materialize(data);
    if (journal > CATALOG_JOURNAL_FOLD) catalogFns.compactForWrite(data);
    const plan = planReplay(data, links, orders);
    const summary = {
      since: Number(sinceTs) || 0, orders: plan.orders, skippedOrders: plan.skippedOrders,
      lines: plan.apply.length, pieces: plan.pieces, counted: plan.counted.length,
      already: plan.already, unmatched: plan.unmatched, short: plan.short, shortLines: plan.shortLines,
      sample: plan.apply.slice(0, 20).map((x) => ({ order: x.order, variant: x.vid, qty: x.qty, at: x.at })),
      /* `more` : d'autres commandes suivent ; le prochain passage reprend à `cursor`. */
      done: progress.done, remaining: progress.remaining, exceptions,
      resumed: !!(after || partial), more: listed.more, cursor: listed.more ? listed.next : null,
      /* Commande importée par morceaux : son nom, tant que des lignes restent à lire. */
      partialOrder: listed.partial ? (listed.partial.name || tail(listed.partial.id)) : null,
    };
    if (dryRun) return { ...summary, applied: 0, dryRun: true };
    if (!(plan.apply.length || plan.settle.length)) { await keepCursor(plan); return { ...summary, applied: 0, dryRun: false }; }
    for (const x of plan.apply) {
      data.moves.push({ id: x.moveId, vid: x.vid, d: -x.qty, at: x.at, why: 'vente', ref: `shopify:${x.ref}`.slice(0, 64) });
    }
    for (const x of plan.settle) {
      data.moves.push({ id: x.moveId, vid: x.vid, d: 0, at: x.at, why: 'solde-shopify', ref: `shopify:${x.ref}`.slice(0, 64) });
    }
    catalogFns.materialize(data);
    const next = Number(row.rev || 0) + 1;
    const packed = packCatalog(data);
    const write = await runCatalogWrite(env.DB, merchant, packed, env.DB.prepare(
      `UPDATE catalogs SET data = ?, rev = ?, updated_ts = ? WHERE merchant = ? AND rev = ?`
    ).bind(packed.head, next, Date.now(), merchant, Number(row.rev || 0)), row.split);
    if (write && write.meta && Number(write.meta.changes) === 1) {
      await keepCursor(plan);
      await poke(env, merchant, 'catalog');
      const by = new Map(plan.apply.map((x) => [x.moveId, x]));
      await writeStockLines(env, merchant, data, data.moves.filter((m) => m && by.has(m.id)),
        { say: (m) => ({ label: (by.get(m.id) || {}).order, actor: 'Shopify' }) });
      return { ...summary, applied: plan.apply.length, dryRun: false };
    }
  }
  throw new Error('catalog-busy');
}
