// The Wallet card's self-check (scorecard 785, 2 Dec 2026): for one shop, is
// the web card, Apple Wallet and Google Wallet ready, and if not, why. Read
// from the shop (loadMerchant) and from which secrets the server holds; no
// network call, and never a secret's value, only whether it is there.
//
// Reasons:
//   off / plan / no-program   the shop: switch off, plan without Loyalty+, no programme
//   apple-not-configured      no pass certificate: customers get the web card
//   apple-no-push             passes install, but no pass-certificate relay
//                             (workers/wallet-push/), so they do not update; the
//                             app's APNs key cannot sign a Wallet push
//   google-not-configured     no Google Wallet issuer account: the web card instead
import { cardView } from './_card.js';
import { appleConfigured } from './_pkpass.js';
import { googleConfigured } from './_google.js';
import { passPushConfigured } from './_notify.js';

const ready = (/** @type {string | null} */ reason = null) => ({ ok: true, reason });
const down = (reason) => ({ ok: false, reason });

export function walletHealth(env, m) {
  const shop = !m ? 'off' : m.planHeld ? 'plan' : !m.on ? 'off' : !cardView({ fidelity: m.fidelity, client: {} }) ? 'no-program' : null;
  if (shop) return { web: down(shop), apple: down(shop), google: down(shop) };
  return {
    web: ready(),
    apple: !appleConfigured(env) ? down('apple-not-configured') : passPushConfigured(env) ? ready() : ready('apple-no-push'),
    google: googleConfigured(env) ? ready() : down('google-not-configured'),
  };
}
