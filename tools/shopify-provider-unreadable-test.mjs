#!/usr/bin/env node
/* Shopify · une réponse illisible du fournisseur garde sa propre cause
 * (r22, shopify#B0, functions/api/shopify/_lib.js readJson).
 *
 * readJson changeait un corps qui n'est pas du JSON (page HTML d'un proxy,
 * réponse coupée) en {} : l'appelant lisait alors « pas de jeton » ou « pas de
 * data » et disait « OAuth refusé » ou « réponse malformée ». Celui qui
 * cherchait la cause allait réinstaller l'app pour une panne de transport.
 * Ici, les vrais fichiers, un Shopify simulé et une base SQLite :
 *  1 · échange d'identifiants et code d'autorisation : un corps HTML à 200
 *      lève shopify-unreadable-<appel>-200, code provider-body-unreadable,
 *      sans un octet du corps ; failureCause n'y lit pas un refus d'accès ;
 *  2 · témoin : du JSON valide sans jeton reste un refus (auth) ;
 *  3 · GraphQL : corps HTML à 200, 502 et 429, le statut suit l'erreur et
 *      un 429 reste un quota ; du JSON sans data reste « malformed » ;
 *  4 · la vraie route connect-direct répond provider-unreadable (409, détail
 *      expurgé), la vraie route callback renvoie ?shopify=provider-unreadable,
 *      et un vrai refus garde client-credentials-refused / oauth-failed. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { exchangeAuthorizationCode, exchangeClientCredentials, shopifyGraphQL, encryptToken } from '../functions/api/shopify/_lib.js';
import { failureCause } from '../functions/api/shopify/_push-log.js';
import { onRequestPost as connectDirect } from '../functions/api/shopify/connect-direct.js';
import { onRequestGet as callback } from '../functions/api/shopify/callback.js';

let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
console.log('■ Shopify · réponse illisible du fournisseur (tools/shopify-provider-unreadable-test.mjs)');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const now = Date.now();
sql.prepare("INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES ('acc-u','u@t.invalid','S','B','00','00',?)").run(now);
sql.prepare("INSERT INTO merchant_config (merchant,features,account_id,name,status,updated_ts) VALUES ('shop-u','{}','acc-u','B','active',?)").run(now);
const DB = {
  prepare(q) {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      async first() { const r = sql.prepare(q).get(...args); return r === undefined ? null : r; },
      async all() { return { results: sql.prepare(q).all(...args) }; },
      async run() { const r = sql.prepare(q).run(...args); return { success: true, meta: { changes: r.changes } }; },
    };
    return st;
  },
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
};
/* Valeurs factices, sans la forme d'une vraie clé Shopify. */
const env = {
  DB, AUTH_SECRET: 'shopify-unreadable-auth-secret-32-bytes!!',
  SHOPIFY_CLIENT_ID: 'id-factice', SHOPIFY_CLIENT_SECRET: 'secret-factice-pour-le-test-illisible',
  SHOPIFY_TOKEN_KEY: 'cle-de-chiffrement-factice-de-plus-de-24-caracteres',
};

/* Shopify simulé : chaque appel prend la réponse qu'on lui prépare. */
const HTML = '<!DOCTYPE html><html><body>502 Bad Gateway · secret-du-proxy-ne-pas-relayer</body></html>';
let answer = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async () => answer();
const html = (status) => () => new Response(HTML, { status, headers: { 'Content-Type': 'text/html' } });
const jsonRes = (status, body) => () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const caught = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
const clean = (e) => !String(e && e.message).includes('secret-du-proxy') && !String(e && e.message).includes('<');

try {
  /* ── 1 · les deux échanges de jeton ── */
  answer = html(200);
  let e = await caught(() => exchangeClientCredentials(env, 'boutique-u.myshopify.com'));
  ok(e && e.message === 'shopify-unreadable-client-credentials-200' && e.code === 'provider-body-unreadable' && e.status === 200,
    'client credentials: an HTML body at 200 is its own error, not « no token »', e && { m: e.message, code: e.code, status: e.status });
  ok(clean(e), 'the message carries the call and the status, never a byte of the body');
  ok(failureCause(e) === 'other', 'failureCause does not read it as a refused access (no reinstall advice)', failureCause(e));
  e = await caught(() => exchangeAuthorizationCode(env, 'boutique-u.myshopify.com', 'code-factice'));
  ok(e && e.message === 'shopify-unreadable-oauth-200' && e.code === 'provider-body-unreadable' && clean(e),
    'authorization code: same, shopify-unreadable-oauth-200', e && e.message);

  /* ── 2 · témoin : un vrai refus reste un refus ── */
  answer = jsonRes(200, { error: 'invalid_client' });
  e = await caught(() => exchangeClientCredentials(env, 'boutique-u.myshopify.com'));
  ok(e && /^shopify-client-credentials-/.test(e.message) && e.code !== 'provider-body-unreadable' && failureCause(e) === 'auth',
    'control: readable JSON with no token stays a credentials refusal (auth)', e && e.message);
  answer = jsonRes(200, {});
  e = await caught(() => exchangeAuthorizationCode(env, 'boutique-u.myshopify.com', 'code-factice'));
  ok(e && e.message === 'shopify-oauth-200' && failureCause(e) === 'auth', 'control: an empty JSON object stays an OAuth refusal', e && e.message);

  /* ── 3 · GraphQL, sur une vraie connexion ── */
  sql.prepare(`INSERT INTO shopify_connections (merchant, shop_domain, access_token_enc, refresh_token_enc, token_expires_ts, refresh_expires_ts, status, connected_ts, updated_ts)
    VALUES ('shop-g', 'boutique-g.myshopify.com', ?, 'r', ?, ?, 'active', ?, ?)`).run(await encryptToken('jeton-factice', env.SHOPIFY_TOKEN_KEY), now + 86400000, now + 86400000 * 30, now, now);
  for (const status of [200, 502, 429]) {
    answer = html(status);
    e = await caught(() => shopifyGraphQL(env, 'shop-g', '{ shop { name } }'));
    ok(e && e.message === `shopify-unreadable-graphql-${status}` && e.status === status && e.code === 'provider-body-unreadable' && clean(e),
      `GraphQL: an HTML body at ${status} says unreadable, with its status`, e && { m: e.message, status: e.status });
  }
  ok(failureCause(e) === 'quota', 'an unreadable 429 is still classed as quota');
  answer = jsonRes(200, { extensions: {} });
  e = await caught(() => shopifyGraphQL(env, 'shop-g', '{ shop { name } }'));
  ok(e && e.message === 'shopify-graphql-malformed', 'control: readable JSON without data stays « malformed »', e && e.message);

  /* ── 4 · les vraies routes ── */
  const cookie = `${SESS_COOKIE}=${await makeSession('acc-u', env.AUTH_SECRET)}`;
  const direct = async () => {
    const res = await connectDirect({ env, request: new Request('https://kiwi.test/api/shopify/connect-direct', {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify({ merchant: 'shop-u', shop: 'boutique-u' }) }) });
    return { status: res.status, body: await res.json() };
  };
  answer = html(200);
  let r = await direct();
  ok(r.status === 409 && r.body.error === 'provider-unreadable' && r.body.detail === 'shopify-unreadable-client-credentials-200' && !JSON.stringify(r.body).includes('secret-du-proxy'),
    'connect-direct answers provider-unreadable (409), redacted detail', r);
  answer = jsonRes(401, { error: 'invalid_client' });
  r = await direct();
  ok(r.status === 409 && r.body.error === 'client-credentials-refused', 'control: a real refusal still says client-credentials-refused', r);

  const oauthRound = async () => {
    const state = crypto.randomBytes(12).toString('hex');
    const shop = 'boutique-u.myshopify.com';
    sql.prepare('INSERT INTO shopify_oauth_states (state_hash, merchant, shop_domain, created_ts, expires_ts) VALUES (?,?,?,?,?)')
      .run(crypto.createHash('sha256').update(state).digest('hex'), 'shop-u', shop, now, now + 600000);
    const params = new URLSearchParams({ code: 'code-factice', shop, state, timestamp: String(Math.floor(now / 1000)) });
    const message = [...params.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('&');
    params.set('hmac', crypto.createHmac('sha256', env.SHOPIFY_CLIENT_SECRET).update(message).digest('hex'));
    const res = await callback({ env, request: new Request('https://kiwi.test/api/shopify/callback?' + params) });
    return new URL(res.headers.get('Location')).searchParams.get('shopify');
  };
  answer = html(200);
  ok(await oauthRound() === 'provider-unreadable', 'the OAuth callback sends the merchant back with shopify=provider-unreadable');
  answer = jsonRes(400, { error: 'invalid_request' });
  ok(await oauthRound() === 'oauth-failed', 'control: a real OAuth refusal still says oauth-failed');
} finally {
  globalThis.fetch = realFetch;
}
console.log(`✓ shopify-provider-unreadable · ${checks} checks`);
