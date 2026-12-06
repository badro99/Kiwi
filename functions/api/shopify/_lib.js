// Shopify inventory connector shared by Pages Functions and the retry worker.
// No token is ever returned to the browser: D1 stores AES-GCM ciphertext only.

import { deadlineFetch } from '../../../assets/request-deadline.mjs';
import { failureCause, logPushes } from './_push-log.js';

export const SHOPIFY_API_VERSION = '2026-07';
export const SHOPIFY_SCOPES = 'read_products,read_inventory,write_inventory,read_orders,read_locations';

const enc = new TextEncoder();
const dec = new TextDecoder();
const clampQty = (v) => Math.max(0, Math.min(1000000000, Math.round(Number(v) || 0)));
/* A body that stalls past the deadline is a timeout, not an empty object: the
 * callers then refuse to treat it as a provider answer.
 * r22 · shopify#B0. A body that is not JSON (a proxy's HTML error page, a cut
 * answer) used to become {}: the caller then read « no token » or « no data »
 * and said OAuth refused or malformed reply, and whoever looked for the cause
 * went to reinstall the app. It is now its own error, redacted (the call and
 * the HTTP status, never a byte of the body): shopify-unreadable-<call>-<status>,
 * with `status` for failureCause and `code` 'provider-body-unreadable'. */
const readJson = (res, call) => res.json().catch((e) => {
  if (e && e.code === 'request-timeout') throw e;
  const err = /** @type {Error & { status?: number, code?: string }} */ (new Error(`shopify-unreadable-${call}-${res.status}`));
  err.status = res.status;
  err.code = 'provider-body-unreadable';
  throw err;
});
/* One bound for every provider call; the env override exists so a test need not wait it out. */
const providerDeadline = (env) => (Number(env && env.SHOPIFY_DEADLINE_MS) > 0 ? Number(env.SHOPIFY_DEADLINE_MS) : 15000);
const small = (v, n = 240) => String(v == null ? '' : v).slice(0, n);

function bytesToB64(bytes) {
  let s = '';
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
}

function b64ToBytes(value) {
  const s = atob(String(value || ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function normalizeShopDomain(value) {
  let s = String(value || '').trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '').split('/')[0].replace(/\.$/, '');
  if (!s.includes('.')) s += '.myshopify.com';
  return /^[a-z0-9][a-z0-9-]{1,62}\.myshopify\.com$/.test(s) ? s : '';
}

/* ── Plusieurs apps Shopify ─────────────────────────────────────────────────
 * Le don d'identifiants (connect-direct.js) n'est accepté que si l'app et la
 * boutique sont dans la MÊME organisation Shopify. Une seule app ne peut donc
 * pas relier deux boutiques de deux organisations sans passer par la ronde
 * publique. L'app par défaut reste SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET ;
 * SHOPIFY_EXTRA_APPS (secret Cloudflare, JSON) en ajoute d'autres, chacune
 * réservée aux boutiques qu'elle nomme ET aux commerces Kiwi qui peuvent les
 * relier :
 *   [{"id":"…","secret":"…","shops":["xxxx.myshopify.com"],"merchants":["slug"]}]
 * `merchants` est obligatoire : le don d'identifiants ne demande rien à la
 * boutique, donc sans cette liste n'importe quel compte Kiwi pourrait réclamer
 * un jeton pour une boutique de cette organisation (voir shopifyAppAllows).
 * Une boutique absente de toute liste garde l'app par défaut. Un JSON
 * illisible, ou une entrée sans `shops` ou sans `merchants`, ne casse rien :
 * on retombe sur l'app par défaut, jamais sur une autre. Le secret ne sort
 * jamais de ce module, ni dans un message d'erreur. */
function extraApps(env) {
  const raw = env && env.SHOPIFY_EXTRA_APPS;
  if (!raw) return [];
  let list;
  try { list = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) { return []; }
  if (!Array.isArray(list)) list = [list];
  return list.filter((a) => a && a.id && a.secret && Array.isArray(a.shops) && Array.isArray(a.merchants)).map((a) => ({
    id: String(a.id),
    secret: String(a.secret),
    shops: a.shops.map((s) => normalizeShopDomain(s)).filter(Boolean),
    merchants: a.merchants.map((m) => String(m || '').trim()).filter(Boolean),
  }));
}

/* Un commerce peut-il relier cette boutique ? Oui pour toute boutique de l'app
 * par défaut (règle inchangée : les verrous d'exclusivité de connect*.js
 * suffisent). Pour une boutique servie par une app supplémentaire, seulement
 * les commerces que l'entrée nomme. À appeler AVANT tout échange de jeton. */
export function shopifyAppAllows(env, merchant, ...shops) {
  const wanted = shops.map((s) => normalizeShopDomain(s)).filter(Boolean);
  const app = extraApps(env).find((a) => wanted.some((s) => a.shops.includes(s)));
  return !app || app.merchants.includes(String(merchant || ''));
}

/* L'app qui parle pour cette boutique. `shops` accepte plusieurs domaines :
 * le domaine saisi et le domaine permanent (xxxx.myshopify.com) qui signe les
 * webhooks peuvent différer. */
export function shopifyApp(env, ...shops) {
  const wanted = shops.map((s) => normalizeShopDomain(s)).filter(Boolean);
  for (const app of extraApps(env)) {
    if (wanted.some((s) => app.shops.includes(s))) return { id: app.id, secret: app.secret };
  }
  return { id: String(env && env.SHOPIFY_CLIENT_ID || ''), secret: String(env && env.SHOPIFY_CLIENT_SECRET || '') };
}

export async function sha256Hex(value) {
  const hash = await crypto.subtle.digest('SHA-256', enc.encode(String(value || '')));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTime(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function hmac(secret, message, format) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(secret || '')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(String(message || ''))));
  if (format === 'hex') return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
  return bytesToB64(sig);
}

export async function verifyOAuthHmac(url, secret) {
  if (!secret) return false;
  const u = url instanceof URL ? url : new URL(url);
  const sent = u.searchParams.get('hmac') || '';
  const pairs = [];
  for (const [key, value] of u.searchParams.entries()) {
    if (key !== 'hmac' && key !== 'signature') pairs.push([key, value]);
  }
  pairs.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const message = pairs.map(([key, value]) => `${key}=${value}`).join('&');
  return constantTime(sent, await hmac(secret, message, 'hex'));
}

export async function verifyWebhookHmac(raw, sent, secret) {
  return !!secret && constantTime(sent, await hmac(secret, raw, 'base64'));
}

async function tokenKey(secret) {
  if (!secret || String(secret).length < 24) throw new Error('shopify-token-key-missing');
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(String(secret)));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptToken(value, secret) {
  if (!value) return '';
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await tokenKey(secret), enc.encode(String(value)));
  return `v1.${bytesToB64(iv)}.${bytesToB64(new Uint8Array(body))}`;
}

export async function decryptToken(value, secret) {
  if (!value) return '';
  const parts = String(value).split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') throw new Error('shopify-token-format');
  const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(parts[1]) }, await tokenKey(secret), b64ToBytes(parts[2]));
  return dec.decode(body);
}

export async function exchangeAuthorizationCode(env, shop, code) {
  const app = shopifyApp(env, shop);
  const res = await deadlineFetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: app.id,
      client_secret: app.secret,
      code: String(code || ''),
      expiring: '1',
    }),
  }, providerDeadline(env));
  const data = await readJson(res, 'oauth');
  if (!res.ok || !data.access_token || !data.refresh_token) throw new Error(`shopify-oauth-${res.status}`);
  return data;
}

/* ── Le don d'identifiants client (client credentials) ──────────────────────
 * Shopify n'impose la ronde du navigateur — autoriser, rediriger, revenir avec
 * un `code` — que lorsque l'app et la boutique appartiennent à des
 * organisations DIFFÉRENTES. Quand elles sont dans la même organisation, la
 * boutique nous connaît déjà : un POST serveur à serveur suffit, sans `state`,
 * sans redirection, sans callback public. C'est le seul chemin praticable quand
 * l'app n'a pas d'App URL publique — Shopify affiche alors « Example Domain »
 * et l'autorisation ne peut pas revenir.
 *
 * Ce que Shopify rend ici ne comporte PAS de `refresh_token` : le jeton vit
 * environ 24 h et on en redemande un, avec les mêmes identifiants, quand il
 * approche de sa fin. C'est précisément ce qui distingue les deux modes en
 * base, et pourquoi aucune colonne nouvelle n'est nécessaire : voir
 * `isClientCredentials`. */
export async function exchangeClientCredentials(env, shop) {
  const app = shopifyApp(env, shop);
  const res = await deadlineFetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: app.id,
      client_secret: app.secret,
    }),
  }, providerDeadline(env));
  const data = await readJson(res, 'client-credentials');
  /* Le corps d'erreur de Shopify peut contenir de quoi identifier l'app, et
   * `error_description` a déjà été vu répéter des valeurs envoyées. On ne
   * relaie donc QUE `error`, qui est une énumération OAuth fermée
   * (`invalid_request`, `invalid_client`, `unauthorized_client`,
   * `unsupported_grant_type`, `invalid_scope`…), filtrée en plus par une
   * expression qui n'admet que des lettres et des tirets bas. Jamais la
   * description, jamais le corps, jamais le secret.
   *
   * Sans cette énumération, un refus se lit « 400 » et ne dit pas s'il faut
   * corriger les identifiants, installer l'app, ou déplacer l'app dans la
   * bonne organisation Shopify — trois gestes très différents. */
  if (!res.ok || !data.access_token) {
    const reason = /^[a-z_]{1,40}$/.test(String(data.error || '')) ? `-${data.error}` : '';
    throw new Error(`shopify-client-credentials-${res.status}${reason}`);
  }
  return data;
}

/* Une connexion par don d'identifiants n'a pas de jeton de rafraîchissement —
 * `exchangeAuthorizationCode` en exige un et refuse sans, donc son absence
 * identifie le mode sans ambiguïté et sans colonne supplémentaire. C'est
 * délibéré : une colonne neuve serait absente de la base DÉPLOYÉE tant que la
 * migration n'a pas été passée, et tout ce fichier retomberait en silence dans
 * le mauvais mode — l'exacte panne que ce dépôt a déjà connue trois fois. */
export function isClientCredentials(row) {
  return !!row && !row.refresh_token_enc;
}

async function refreshConnectionToken(env, row) {
  /* Deux façons d'obtenir un jeton neuf, un seul appelant. Le don
   * d'identifiants n'a rien à rafraîchir : on redemande simplement, avec les
   * mêmes identifiants d'app, ce que la boutique nous donnerait aujourd'hui. */
  let data;
  if (isClientCredentials(row)) {
    data = await exchangeClientCredentials(env, row.shop_domain);
  } else {
    const refresh = await decryptToken(row.refresh_token_enc, env.SHOPIFY_TOKEN_KEY);
    if (!refresh) throw new Error('shopify-refresh-missing');
    const res = await deadlineFetch(`https://${row.shop_domain}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: shopifyApp(env, row.shop_domain).id,
        client_secret: shopifyApp(env, row.shop_domain).secret,
        refresh_token: refresh,
      }),
    }, providerDeadline(env));
    data = await readJson(res, 'refresh');
    if (!res.ok || !data.access_token || !data.refresh_token) throw new Error(`shopify-refresh-${res.status}`);
  }
  const now = Date.now();
  // Refreshing a token must never activate inventory writes before the merchant
  // confirms the mapping preview.
  const status = row.status === 'active' ? 'active' : row.location_id ? 'ready' : 'needs_location';
  await env.DB.prepare(
    `UPDATE shopify_connections
        SET access_token_enc = ?, refresh_token_enc = ?, token_expires_ts = ?,
            refresh_expires_ts = ?, status = ?, updated_ts = ?, last_error = ''
      WHERE merchant = ?`
  ).bind(
    await encryptToken(data.access_token, env.SHOPIFY_TOKEN_KEY),
    /* NULL, et non une chaîne chiffrée vide : c'est cette absence qui dit
     * « don d'identifiants » au prochain passage. L'écraser romprait le mode. */
    data.refresh_token ? await encryptToken(data.refresh_token, env.SHOPIFY_TOKEN_KEY) : null,
    now + Math.max(60, Number(data.expires_in) || 3600) * 1000,
    data.refresh_token ? now + Math.max(3600, Number(data.refresh_token_expires_in) || 7776000) * 1000 : 0,
    status, now, row.merchant
  ).run();
  return data.access_token;
}

/* Les abonnements aux webhooks sont identiques quel que soit le don qui a
 * produit le jeton. Ils vivaient dans callback.js ; les deux chemins de
 * connexion les partagent désormais, pour qu'un sujet ajouté ici n'oublie
 * jamais l'autre mode. */
export async function registerWebhooks(env, merchant, linkId, request) {
  const appUrl = String(env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, '');
  const uri = `${appUrl}/api/channel/shopify/${linkId}`;
  const query = `mutation KiwiWebhook($topic: WebhookSubscriptionTopic!, $webhook: WebhookSubscriptionInput!) {
    webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhook) {
      webhookSubscription { id topic uri }
      userErrors { field message }
    }
  }`;
  const failures = [];
  for (const topic of ['ORDERS_CREATE', 'ORDERS_PAID', 'ORDERS_CANCELLED', 'REFUNDS_CREATE', 'INVENTORY_LEVELS_UPDATE', 'APP_UNINSTALLED']) {
    try {
      const out = await shopifyGraphQL(env, merchant, query, { topic, webhook: { uri } });
      const errors = (out.data.webhookSubscriptionCreate && out.data.webhookSubscriptionCreate.userErrors) || [];
      // Re-authorising can encounter an already-existing subscription. That is
      // healthy and must not make the connector look broken.
      const real = errors.filter((e) => !/already|taken|exists/i.test(String(e && e.message || '')));
      if (real.length) failures.push(`${topic}: ${real.map((e) => e.message).join(' · ')}`);
    } catch (e) { failures.push(`${topic}: ${e && e.message || e}`); }
  }
  return failures.join(' · ').slice(0, 600);
}


/* Les abonnements de Kiwi chez Shopify qui pointent vers CE lien (et eux seuls :
 * un autre abonnement de la boutique ne nous appartient pas). Au mieux : une
 * boutique déjà désinstallée n'en a plus, et la déconnexion côté Kiwi doit passer
 * quand même. Rend le nombre retiré et les échecs, jamais un jeton. */
export async function removeWebhooks(env, merchant, linkId) {
  const removed = [], failures = [];
  if (!linkId) return { removed: 0, failures };
  let nodes = [];
  try {
    const out = await shopifyGraphQL(env, merchant, `query KiwiHooks { webhookSubscriptions(first: 100) { nodes { id uri endpoint { __typename ... on WebhookHttpEndpoint { callbackUrl } } } } }`, {});
    nodes = (out && out.data && out.data.webhookSubscriptions && out.data.webhookSubscriptions.nodes) || [];
  } catch (e) { failures.push('list: ' + (e && e.message || e)); }
  const ours = nodes.filter((h) => String(h.uri || (h.endpoint && h.endpoint.callbackUrl) || '').endsWith('/api/channel/shopify/' + linkId));
  for (const h of ours) {
    try {
      const out = await shopifyGraphQL(env, merchant, `mutation KiwiUnhook($id: ID!) { webhookSubscriptionDelete(id: $id) { deletedWebhookSubscriptionId userErrors { field message } } }`, { id: h.id });
      const errors = (out && out.data && out.data.webhookSubscriptionDelete && out.data.webhookSubscriptionDelete.userErrors) || [];
      if (errors.length) failures.push(errors.map((x) => x.message).join(' · ')); else removed.push(h.id);
    } catch (e) { failures.push(String(e && e.message || e)); }
  }
  return { removed: removed.length, failures };
}

export async function connectionFor(env, merchant) {
  return env.DB.prepare(
    `SELECT merchant, shop_domain, access_token_enc, refresh_token_enc,
            token_expires_ts, refresh_expires_ts, scopes, location_id,
            location_name, channel_link_id, status, connected_ts, updated_ts,
            last_sync_ts, last_error
       FROM shopify_connections WHERE merchant = ?`
  ).bind(merchant).first();
}

export async function accessTokenFor(env, merchant) {
  let row = await connectionFor(env, merchant);
  if (!row || row.status === 'disconnected') throw new Error('shopify-not-connected');
  if (Number(row.token_expires_ts || 0) > Date.now() + 120000) {
    return { row, token: await decryptToken(row.access_token_enc, env.SHOPIFY_TOKEN_KEY) };
  }
  /* Se réautoriser n'a de sens que pour le code d'autorisation : là, le jeton
   * de rafraîchissement finit par périmer et seul le marchand peut le renouveler
   * dans son navigateur. Le don d'identifiants, lui, n'a pas de fin — tant que
   * l'app reste installée, on redemande un jeton. Faire tomber cette branche
   * dessus déconnecterait la boutique toutes les 24 h. */
  if (!isClientCredentials(row) && Number(row.refresh_expires_ts || 0) <= Date.now()) {
    throw new Error('shopify-reauthorize');
  }
  const lock = await sha256Hex(`shopify-refresh:${merchant}`);
  const now = Date.now();
  let acquired = false;
  try {
    await env.DB.prepare(
      'DELETE FROM shopify_oauth_states WHERE state_hash = ? AND expires_ts <= ?'
    ).bind(lock, now).run();
    const write = await env.DB.prepare(
      `INSERT OR IGNORE INTO shopify_oauth_states (state_hash, merchant, shop_domain, created_ts, expires_ts)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(lock, merchant, row.shop_domain, now, now + 120000).run();
    acquired = !!(write && write.meta && Number(write.meta.changes) === 1);
  } catch (_) {}
  if (!acquired) {
    // Another request is refreshing. The old access token remains valid during
    // the two-minute early-refresh window, so concurrent sales keep flowing.
    if (Number(row.token_expires_ts || 0) > now) {
      return { row, token: await decryptToken(row.access_token_enc, env.SHOPIFY_TOKEN_KEY) };
    }
    throw new Error('shopify-refresh-in-progress');
  }
  try {
    const token = await refreshConnectionToken(env, row);
    row = await connectionFor(env, merchant);
    return { row, token };
  } finally {
    await env.DB.prepare('DELETE FROM shopify_oauth_states WHERE state_hash = ?').bind(lock).run().catch(() => {});
  }
}

export async function shopifyGraphQL(env, merchant, query, variables) {
  const { row, token } = await accessTokenFor(env, merchant);
  const res = await deadlineFetch(`https://${row.shop_domain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables: variables || {} }),
  }, providerDeadline(env));
  const payload = await readJson(res, 'graphql');
  /* r22 · shopify#B2. A 401 or 429 from the Admin API can carry the REST shape,
     `errors` as a STRING ("[API] Invalid API key or access token…"): `.map`
     on it threw a TypeError that lost the status and Shopify's own words. */
  const errors = Array.isArray(payload.errors) ? payload.errors
    : (typeof payload.errors === 'string' && payload.errors ? [{ message: payload.errors }] : []);
  if (!res.ok || errors.length) {
    const message = errors.map((e) => e && e.message).filter(Boolean).join(' · ');
    /* Le statut HTTP et les codes Shopify (THROTTLED, ACCESS_DENIED…) suivent
       l'erreur : failureCause (_push-log.js) dit pourquoi un envoi a échoué,
       sans que le message brut sorte jamais vers le navigateur. */
    const err = /** @type {Error & { status?: number, codes?: string[] }} */ (new Error(small(message || `shopify-graphql-${res.status}`, 300)));
    err.status = res.status;
    err.codes = errors.map((e) => e && e.extensions && e.extensions.code).filter((c) => typeof c === 'string').slice(0, 5);
    throw err;
  }
  /* HTTP 200 with no data and no errors is a malformed reply, not an empty shop. */
  if (!payload || typeof payload.data !== 'object' || payload.data === null || Array.isArray(payload.data)) {
    throw new Error('shopify-graphql-malformed');
  }
  return { row, data: payload.data };
}

/* Une boutique Shopify a deux noms en .myshopify.com : celui que le commerçant
 * tape à la connexion (maison121.myshopify.com, qui redirige) et son domaine
 * PERMANENT (qtrh13-p1.myshopify.com), le seul que Shopify écrit dans
 * X-Shopify-Shop-Domain. Les deux ouvrent l'API ; seul le second signe les
 * webhooks. On le demande à Shopify, jamais on ne le devine. */
export async function shopPermanentDomain(env, merchant) {
  const out = await shopifyGraphQL(env, merchant, 'query KiwiShopDomain { shop { myshopifyDomain } }');
  return normalizeShopDomain(out.data && out.data.shop && out.data.shop.myshopifyDomain) || '';
}

export async function listLocations(env, merchant) {
  const q = `query KiwiLocations { locations(first: 100, includeInactive: false) { nodes { id name isActive } } }`;
  const out = await shopifyGraphQL(env, merchant, q, {});
  return ((out.data.locations && out.data.locations.nodes) || []).filter((x) => x && x.id && x.isActive !== false);
}

export async function listShopifyVariants(env, merchant, locationId) {
  const query = `query KiwiVariants($after: String, $location: ID!) {
    productVariants(first: 100, after: $after) {
      nodes {
        id title sku barcode
        product { id title }
        inventoryItem {
          id tracked
          inventoryLevel(locationId: $location) { quantities(names: ["available"]) { name quantity } }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const all = [];
  let after = null;
  for (let page = 0; page < 50; page++) {
    const out = await shopifyGraphQL(env, merchant, query, { after, location: locationId });
    const conn = out.data.productVariants || {};
    for (const v of conn.nodes || []) {
      const level = v && v.inventoryItem && v.inventoryItem.inventoryLevel;
      const available = level && (level.quantities || []).find((q) => q && q.name === 'available');
      all.push({
        id: small(v && v.id, 120),
        productId: small(v && v.product && v.product.id, 120),
        productTitle: small(v && v.product && v.product.title, 120),
        variantTitle: small(v && v.title, 80),
        inventoryItemId: small(v && v.inventoryItem && v.inventoryItem.id, 120),
        title: small(`${v && v.product && v.product.title || ''} · ${v && v.title || ''}`, 220),
        sku: small(v && v.sku, 120).trim(),
        barcode: small(v && v.barcode, 120).trim(),
        tracked: !!(v && v.inventoryItem && v.inventoryItem.tracked),
        quantity: available ? clampQty(available.quantity) : null,
      });
    }
    if (!conn.pageInfo || !conn.pageInfo.hasNextPage || !conn.pageInfo.endCursor) break;
    after = conn.pageInfo.endCursor;
  }
  return all.filter((v) => v.id && v.inventoryItemId && v.tracked);
}

function indexUnique(rows, valuesFor) {
  const map = new Map();
  for (const row of rows) {
    for (const raw of valuesFor(row)) {
      const key = String(raw || '').trim().toLowerCase();
      if (!key) continue;
      const list = map.get(key) || [];
      if (!list.includes(row)) list.push(row);
      map.set(key, list);
    }
  }
  return map;
}

export function buildExactVariantMapping(catalog, shopifyVariants) {
  const products = new Map(((catalog && catalog.products) || []).map((p) => [String(p.id), p]));
  const kiwi = ((catalog && catalog.variants) || []).map((v) => ({
    id: String(v.id || ''),
    title: `${(products.get(String(v.productId)) || {}).name || ''} · ${v.colorLabel || v.colorFamily || ''} · ${v.size || ''}`,
    sku: String(v.sku || (products.get(String(v.productId)) || {}).sku || '').trim(),
    barcodes: (Array.isArray(v.barcodes) ? v.barcodes : []).map((b) => String(typeof b === 'string' ? b : b && b.code || '').trim()).filter(Boolean),
    stock: clampQty(v.stock),
  })).filter((v) => v.id);
  const shop = (shopifyVariants || []).filter((v) => v && v.id && v.inventoryItemId);
  const kb = indexUnique(kiwi, (v) => v.barcodes);
  const sb = indexUnique(shop, (v) => [v.barcode]);
  const ks = indexUnique(kiwi, (v) => [v.sku]);
  const ss = indexUnique(shop, (v) => [v.sku]);
  const used = new Set();
  const matches = [], ambiguous = [], unmatched = [];
  for (const v of kiwi) {
    let hit = null, method = '', hasAmbiguousIdentifier = false;
    const barcodeCandidates = new Set();
    for (const code of v.barcodes) {
      const key = code.toLowerCase();
      const left = kb.get(key) || [], right = sb.get(key) || [];
      if (left.length === 1 && right.length === 1) barcodeCandidates.add(right[0]);
      else if (left.length && right.length) hasAmbiguousIdentifier = true;
    }
    if (barcodeCandidates.size === 1) { hit = [...barcodeCandidates][0]; method = 'barcode'; }
    if (!hit && v.sku) {
      const key = v.sku.toLowerCase();
      const left = ks.get(key) || [], right = ss.get(key) || [];
      if (left.length === 1 && right.length === 1) { hit = right[0]; method = 'sku'; }
      else if (left.length && right.length) hasAmbiguousIdentifier = true;
    }
    /* Un catalogue repris de Shopify range la SKU de chaque variante comme code
     * importé (CHICTRATEC, 27 nov. 2026 : 607 variantes, aucune SKU Kiwi, aucun
     * code-barres Shopify). Un code Kiwi égal à une SKU Shopify, unique des deux
     * côtés, est un identifiant exact comme les deux autres : jamais un nom. */
    if (!hit) {
      const skuCandidates = new Set();
      for (const code of v.barcodes) {
        const key = code.toLowerCase();
        const left = kb.get(key) || [], right = ss.get(key) || [];
        if (left.length === 1 && right.length === 1) skuCandidates.add(right[0]);
        else if (left.length && right.length) hasAmbiguousIdentifier = true;
      }
      if (skuCandidates.size === 1) { hit = [...skuCandidates][0]; method = 'sku'; }
      else if (skuCandidates.size > 1) hasAmbiguousIdentifier = true;
    }
    if (hit && !used.has(hit.id)) {
      used.add(hit.id);
      matches.push({ kiwi: v, shopify: hit, method });
    } else if (hasAmbiguousIdentifier || barcodeCandidates.size > 1 || (hit && used.has(hit.id))) {
      ambiguous.push(v);
    } else {
      unmatched.push(v);
    }
  }
  return { matches, ambiguous, unmatched, unmatchedShopify: shop.filter((v) => !used.has(v.id)) };
}

export function stockSnapshot(catalog) {
  const out = new Map();
  for (const v of (catalog && catalog.variants) || []) if (v && v.id) out.set(String(v.id), clampQty(v.stock));
  return out;
}

export async function enqueueStockChanges(env, merchant, before, after, sourceRev, forceAll) {
  if (!env.DB) return 0;
  let connection;
  connection = await connectionFor(env, merchant);
  if (!connection || connection.status !== 'active' || !connection.location_id) return 0;
  const prior = stockSnapshot(before), next = stockSnapshot(after);
  const ids = [...next.keys()].filter((id) => forceAll || prior.get(id) !== next.get(id));
  if (!ids.length) return 0;
  let links = [];
  try {
    const rs = await env.DB.prepare(
      `SELECT kiwi_variant_id FROM shopify_variant_links
        WHERE merchant = ? AND location_id = ? AND status = 'active'`
    ).bind(merchant, connection.location_id).all();
    links = (rs.results || []).map((r) => String(r.kiwi_variant_id));
  } catch (_) { throw new Error('shopify-mappings-unavailable'); }
  const allowed = new Set(links);
  const now = Date.now();
  const statements = ids.filter((id) => allowed.has(id)).map((id) => env.DB.prepare(
    `INSERT INTO shopify_sync_outbox
       (id, merchant, kiwi_variant_id, target_quantity, source_rev, status, attempts,
        next_attempt_ts, last_error, created_ts, updated_ts)
     VALUES (?, ?, ?, ?, ?, 'pending', 0, 0, '', ?, ?)
     ON CONFLICT (merchant, kiwi_variant_id) DO UPDATE SET
       id = excluded.id, target_quantity = excluded.target_quantity,
       source_rev = excluded.source_rev, status = 'pending', attempts = 0,
       next_attempt_ts = 0, last_error = '', updated_ts = excluded.updated_ts`
  ).bind(crypto.randomUUID(), merchant, id, next.get(id), Number(sourceRev) || 0, now, now));
  if (!statements.length) return 0;
  await env.DB.batch(statements);
  return statements.length;
}

/* inventorySetQuantities userErrors : STALE = la quantité a bougé côté Shopify ;
   un article, un emplacement ou un stockage introuvable ne reviendra pas en
   réessayant (vu en production : 1 901 essais sur un article supprimé). */
const GONE_CODES = /^(INVALID_INVENTORY_ITEM|INVALID_LOCATION|ITEM_NOT_STOCKED_AT_LOCATION|NON_MUTABLE_INVENTORY_ITEM)$/;
export function userErrorKind(errors) {
  const list = Array.isArray(errors) ? errors : [];
  if (list.some((e) => /STALE/.test(String(e && e.code || '')))) return 'stale';
  if (list.some((e) => GONE_CODES.test(String(e && e.code || ''))
    || /could not be found|not stocked at/i.test(String(e && e.message || '')))) return 'gone';
  return 'retry';
}

function retryDelay(attempts) {
  return Math.min(3600000, Math.max(15000, (2 ** Math.min(8, attempts)) * 5000));
}

export async function flushShopifyOutbox(env, merchant, limit = 10) {
  if (!env.DB) return { processed: 0, failed: 0 };
  const now = Date.now();
  const cap = Math.max(1, Math.min(50, Number(limit) || 10));
  let rs;
  try {
    /* Chaque commerce a son tour. La minute du cron sert toute la plateforme :
       triée par ancienneté seule, la file d'une grosse boutique (un import, une
       reprise de stock) prenait les 50 places et les autres attendaient qu'elle
       se vide. `turn` numérote les lignes de CHAQUE commerce, la plus ancienne
       d'abord : la première ligne de chacun passe avant la deuxième de qui que
       ce soit. Pour un seul commerce, c'est l'ordre d'avant. */
    rs = await env.DB.prepare(
      `SELECT o.id, o.merchant, o.kiwi_variant_id, o.target_quantity, o.attempts,
              l.inventory_item_id, l.location_id, l.last_shopify_quantity,
              ROW_NUMBER() OVER (PARTITION BY o.merchant ORDER BY o.updated_ts, o.id) AS turn
         FROM shopify_sync_outbox o
         JOIN shopify_variant_links l
           ON l.merchant = o.merchant AND l.kiwi_variant_id = o.kiwi_variant_id
        WHERE ((o.status IN ('pending','failed') AND o.next_attempt_ts <= ?)
               OR (o.status = 'processing' AND o.updated_ts < ?))
          AND l.status = 'active' AND (? = '' OR o.merchant = ?)
        ORDER BY turn, o.updated_ts, o.id LIMIT ?`
    ).bind(now, now - 5 * 60 * 1000, merchant || '', merchant || '', cap * 4).all();
  } catch (_) {
    /* A read that fails is not an empty queue: the caller must be able to tell. */
    return { processed: 0, failed: 0, error: 'outbox-read-failed' };
  }
  let processed = 0, failed = 0, unrecorded = 0;
  /** @type {{ merchant: string, outcome: string, id: string, cause?: string }[]} */
  const log = [];
  /* Un commerce dont Shopify ne répond pas (panne, quota, jeton refusé) n'use
     pas la minute des autres : après son premier échec de transport, ses lignes
     suivantes ne sont pas prises ce tour-ci. Elles restent « pending », sans
     tentative comptée, et reviennent à la minute suivante. La sélection prend
     quatre fois la taille du lot : les lignes laissées ainsi ne coûtent pas de
     place, le lot s'arrête à `cap` lignes réellement tentées. Seulement pour le
     cron de toute la plateforme : « Synchroniser » d'un seul commerce essaie
     chacune de ses lignes et rend la cause de chaque échec. */
  const resting = new Set();
  let attempted = 0;
  for (const row of rs.results || []) {
    if (attempted >= cap) break;
    if (resting.has(row.merchant)) continue;
    const claimed = await env.DB.prepare(
      `UPDATE shopify_sync_outbox SET status = 'processing', updated_ts = ?
        WHERE id = ? AND (status IN ('pending','failed') OR (status = 'processing' AND updated_ts < ?))`
    ).bind(Date.now(), row.id, Date.now() - 5 * 60 * 1000).run();
    if (!claimed || !claimed.meta || Number(claimed.meta.changes) !== 1) continue;
    attempted++;
    const key = String(row.id);
    const input = {
      name: 'available',
      reason: 'correction',
      referenceDocumentUri: `https://kiwi-os.com/inventory-sync/${key}`,
      quantities: [{
        inventoryItemId: row.inventory_item_id,
        locationId: row.location_id,
        quantity: clampQty(row.target_quantity),
        changeFromQuantity: row.last_shopify_quantity == null ? null : clampQty(row.last_shopify_quantity),
      }],
    };
    const mutation = `mutation KiwiInventorySet($input: InventorySetQuantitiesInput!, $key: String!) {
      inventorySetQuantities(input: $input) @idempotent(key: $key) {
        inventoryAdjustmentGroup { changes { name delta quantityAfterChange } }
        userErrors { code field message }
      }
    }`;
    try {
      const out = await shopifyGraphQL(env, row.merchant, mutation, { input, key });
      const payload = out.data.inventorySetQuantities || {};
      const errors = payload.userErrors || [];
      if (errors.length) {
        const kind = userErrorKind(errors);
        const message = small(errors.map((e) => e && e.message).filter(Boolean).join(' · ') || 'inventory-rejected', 300);
        /* Un écart (Shopify modifié de son côté) ou un article que Shopify n'a
           plus ne se règle pas en réessayant : la ligne sort de la file (drift,
           cancelled), le lien dit pourquoi (drift, missing), et « Réconcilier »
           les reprend. Seule une erreur passagère reste « failed » et revient. */
        const outStatus = kind === 'stale' ? 'drift' : kind === 'gone' ? 'cancelled' : 'failed';
        const linkStatus = kind === 'stale' ? 'drift' : kind === 'gone' ? 'missing' : 'active';
        const writes = [
          env.DB.prepare(`UPDATE shopify_sync_outbox SET id = ?, status = ?, attempts = attempts + 1, next_attempt_ts = ?, last_error = ?, updated_ts = ? WHERE id = ?`)
            .bind(crypto.randomUUID(), outStatus, Date.now() + retryDelay(Number(row.attempts) + 1), message, Date.now(), row.id),
          /* `updated_ts` reste l'instant de la quantité connue (voir
             observeInventoryLevel) : un refus ne dit rien de l'état Shopify. */
          env.DB.prepare(`UPDATE shopify_variant_links SET status = ? WHERE merchant = ? AND kiwi_variant_id = ?`)
            .bind(linkStatus, row.merchant, row.kiwi_variant_id),
        ];
        /* Un souci d'une seule variante se lit dans les compteurs : il ne
           recouvre pas l'erreur de la connexion. */
        if (outStatus === 'failed') writes.push(env.DB.prepare(`UPDATE shopify_connections SET last_error = ?, updated_ts = ? WHERE merchant = ?`)
          .bind(message, Date.now(), row.merchant));
        await env.DB.batch(writes);
        const outcome = outStatus === 'drift' ? 'drift' : outStatus === 'cancelled' ? 'gone' : 'failed';
        /* Un refus de Shopify (userErrors) : la cause vient de ses codes. */
        log.push(outcome === 'failed'
          ? { merchant: row.merchant, outcome, id: row.kiwi_variant_id, cause: failureCause({ codes: errors.map((e) => e && e.code), message }) }
          : { merchant: row.merchant, outcome, id: row.kiwi_variant_id });
        failed++; continue;
      }
      await env.DB.batch([
        env.DB.prepare(`DELETE FROM shopify_sync_outbox WHERE id = ?`).bind(row.id),
        env.DB.prepare(`UPDATE shopify_variant_links SET last_shopify_quantity = ?, status = 'active', updated_ts = ? WHERE merchant = ? AND kiwi_variant_id = ?`)
          .bind(clampQty(row.target_quantity), Date.now(), row.merchant, row.kiwi_variant_id),
        env.DB.prepare(`UPDATE shopify_connections SET last_sync_ts = ?, last_error = '', updated_ts = ? WHERE merchant = ?`)
          .bind(Date.now(), Date.now(), row.merchant),
      ]);
      log.push({ merchant: row.merchant, outcome: 'pushed', id: row.kiwi_variant_id });
      processed++;
    } catch (e) {
      const message = small(e && e.message || e, 300);
      const recorded = await env.DB.batch([
        env.DB.prepare(`UPDATE shopify_sync_outbox SET status = 'failed', attempts = attempts + 1, next_attempt_ts = ?, last_error = ?, updated_ts = ? WHERE id = ?`)
          .bind(Date.now() + retryDelay(Number(row.attempts) + 1), message, Date.now(), row.id),
        env.DB.prepare(`UPDATE shopify_connections SET last_error = ?, updated_ts = ? WHERE merchant = ?`)
          .bind(message, Date.now(), row.merchant),
      ]).then(() => true, () => false);
      /* The failure itself could not be written: the row stays 'processing' until
         the five-minute recovery picks it up. Say so instead of hiding it. */
      if (!recorded) unrecorded++;
      log.push({ merchant: row.merchant, outcome: 'failed', id: row.kiwi_variant_id, cause: failureCause(e) });
      failed++;
      if (!merchant) resting.add(row.merchant);
    }
  }
  /* The history the activity feed reads; after the queue, never part of it. */
  await logPushes(env, log);
  return unrecorded ? { processed, failed, unrecorded } : { processed, failed };
}
