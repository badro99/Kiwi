// GET /api/wallet/stats?merchant= — the dashboard's Wallet card counts (owner,
// operator or paired till of that shop). Spec:
// docs/superpowers/specs/2026-11-27-wallet-loyalty-card-design.md. `health` is the
// self-check of the three channels (_health.js).
import { json } from '../../auth/_lib.js';
import { tenantFor } from '../_private.js';
import { walletStats } from './_store.js';
import { loadMerchant } from './_merchant.js';
import { walletHealth } from './_health.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const merchant = await tenantFor(request, env, new URL(request.url).searchParams.get('merchant'));
  if (!merchant) return json({ error: 'unauthorized' }, 401);
  return json({ ok: true, ...(await walletStats(env.DB, merchant)), health: walletHealth(env, await loadMerchant(env.DB, merchant)) });
}
