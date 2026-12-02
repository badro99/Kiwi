// After a client's balance moves (a purchase, a refund, a reward, a receipt
// claim), every card of that client whose shown balance changed is told:
// Apple devices get an empty APNs push on the Pass Type ID topic and come back
// for the new pass; Google objects are patched in place. A replayed sync that
// leaves the balance where it was touches no card and sends nothing.
//
// Apple authenticates a Wallet push by the pass's own certificate (TLS client
// auth), never by the app's .p8 key: a push sent with the app's JWT is refused,
// which left every iPhone card frozen from 25 Nov to 2 Dec 2026 while the
// points moved on the server. Pages Functions cannot present a client
// certificate, so the push goes through the relay Worker (workers/wallet-push/,
// an mTLS binding of the pass certificate), reached by a service binding
// (WALLET_PUSH) or its URL (WALLET_PUSH_URL), with a shared secret
// (WALLET_PUSH_SECRET). Without the relay nothing is sent and the card stays
// marked unsent: the relay's hourly call to /api/wallet/repush tells it later.
import { loadMerchant } from './_merchant.js';
import { cardView } from './_card.js';
import { balanceKey, stripPath } from './_offers.js';
import { touchCards, devicesForSerial, dropPushToken, markCardUnsent } from './_store.js';
import { googleConfigured, patchGoogleObject, objectId, loyaltyObject } from './_google.js';

/* Is there a way to push a pass at all? (also read by _health.js) */
export const passPushConfigured = (env) => !!(env && env.WALLET_PUSH_SECRET && ((env.WALLET_PUSH && typeof env.WALLET_PUSH.fetch === 'function') || /^https:\/\//.test(String(env.WALLET_PUSH_URL || ''))));

export async function sendPassPush(env, pushToken) {
  if (!passPushConfigured(env)) return 'skipped';
  const type = env.WALLET_APNS_PUSH_TYPE || 'background';
  const init = {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-kiwi-wallet-secret': String(env.WALLET_PUSH_SECRET) },
    body: JSON.stringify({ token: String(pushToken), type }),
  };
  const res = env.WALLET_PUSH && typeof env.WALLET_PUSH.fetch === 'function'
    ? await env.WALLET_PUSH.fetch('https://wallet-push/push', init)
    : await fetch(String(env.WALLET_PUSH_URL), init);
  if (!res.ok) return 'failed';
  /* the relay answers with what APNs said */
  let out = {};
  try { out = (await res.json()) || {}; } catch (_) { return 'failed'; }
  const status = Number(out.status), reason = String(out.reason || '');
  if (status === 200) return 'sent';
  /* Only Apple saying the device is gone forgets it: 410, or a 400 whose reason
     is the token itself. Any other 400 (wrong topic, bad push type) is our own
     setup, and dropping on it would disconnect every iPhone for good. */
  if (status === 410 || (status === 400 && reason === 'BadDeviceToken')) return 'removed';
  return 'failed';
}

export async function notifyClientChanged(env, merchant, clientId, { baseUrl = 'https://kiwi-os.com', now = Date.now() } = {}) {
  if (!env || !env.DB || !clientId) return { cards: 0 };
  const m = await loadMerchant(env.DB, merchant);
  if (!m || !m.on) return { cards: 0 };
  const c = await env.DB.prepare('SELECT id, name, points, stamps FROM clients WHERE merchant = ? AND id = ? AND deleted = 0').bind(m.slug, clientId).first();
  const view = c && cardView({ fidelity: m.fidelity, client: c });
  if (!view) return { cards: 0 };
  const cards = await touchCards(env.DB, m.slug, clientId, balanceKey(view), now);
  const out = { cards: cards.length, apple: 0, google: 0 };
  for (const card of cards) {
    try {
      if (card.platform === 'apple') {
        let missed = false;
        for (const d of await devicesForSerial(env.DB, card.serial)) {
          const r = await sendPassPush(env, d.push_token).catch(() => 'failed');
          if (r === 'removed') await dropPushToken(env.DB, d.push_token);
          if (r === 'sent') out.apple++;
          if (r === 'failed' || r === 'skipped') missed = true;
        }
        /* The balance was recorded before the send; a device we could not reach
           (or no relay yet) is told again on the next call or by the relay's
           hourly /api/wallet/repush, instead of waiting for the next change. */
        if (missed) await markCardUnsent(env.DB, card.serial);
      } else if (card.platform === 'google' && googleConfigured(env)) {
        const obj = loyaltyObject(env, { serial: card.serial, clientId, view, stripUrl: baseUrl + stripPath(view, m, 3) });
        /* NOTIFY_ON_UPDATE: the new balance shows as a notification too (Google
           caps these at a few a day per pass on its side). */
        const patch = { loyaltyPoints: obj.loyaltyPoints, heroImage: obj.heroImage, textModulesData: obj.textModulesData, notifyPreference: 'NOTIFY_ON_UPDATE' };
        if (view.ready) patch.messages = [{ id: 'ready-' + now, header: m.name, body: `Votre récompense vous attend : ${view.rewardLabel || 'offerte'}`, messageType: 'TEXT_AND_NOTIFY' }];
        const st = await patchGoogleObject(env, objectId(env, card.serial), patch);
        if (st >= 200 && st < 300) out.google++; else await markCardUnsent(env.DB, card.serial);
      }
    } catch (_) { /* one unreachable device never stops the others */ }
  }
  return out;
}

/* Wraps a loyalty helper that collects the client ids it moved (voidSaleLoyalty,
   restoreSaleLoyalty in clients/_events.js): those clients' cards are told, after
   the answer when the route hands its waitUntil, else inline and fail-soft. */
export const cardsTold = (fn) => async (env, merchant, sale, waitUntil) => {
  const touched = [], n = await fn(env, merchant, sale, touched);
  for (const id of new Set(touched)) {
    const job = notifyClientChanged(env, merchant, id).catch(() => {});
    if (typeof waitUntil === 'function') waitUntil(job); else await job;
  }
  return n;
};
