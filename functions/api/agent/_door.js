/* Kiwi AI · la porte. La même que les Rapports (functions/api/reports.js) : la session du patron sur
 * SA boutique, ou un opérateur nommé. Une caisse appairée et un employé n'ouvrent rien : derrière,
 * il y a les salaires, le résultat et les impôts. Un gérant voit les ventes, pas l'argent du patron. */
import { entitledMerchant, isOperator } from '../../auth/_lib.js';
import { sessionTierAtLeast } from '../../auth/_session-tier.js';
import { legacyBucketFor } from '../_sales-scope.js';
import { runTool } from '../../../assets/kiwi-ai/core/tools.mjs';
import { home } from '../../../assets/kiwi-ai/core/home.mjs';

const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const LANGS = ['fr', 'en', 'ar', 'dj', 'az'];
export async function aiDoor(request, env, asked) {
  const merchant = String(asked || '').slice(0, 64);
  if (!SLUG.test(merchant)) return { status: 400, error: 'merchant' };
  if (!env || !env.DB) return { status: 503, error: 'db' };
  if ((await entitledMerchant(request, env, merchant)) !== merchant) return { status: 403, error: 'forbidden' };
  if (!(await sessionTierAtLeast(request, env, 'manager'))) return { status: 403, error: 'manager' };
  let owner = false; try { owner = (await isOperator(request, env)) || (await sessionTierAtLeast(request, env, 'owner')); } catch (_) { owner = false; }
  const legacy = await legacyBucketFor(request, env, merchant);
  return { merchant, owner, buckets: legacy && SLUG.test(legacy) && legacy !== merchant ? [merchant, legacy] : [merchant] };
}

/* Ce qu'un gérant peut demander ; le reste est au patron. */
const MANAGER = new Set(['sales', 'why_changed', 'stock', 'cancellations', 'customers', 'forecast', 'goal', 'tax_rule', 'today_list', 'change', 'message', 'how_to', 'calc', 'home']);
const SIGNALS = new Set(['yesterday', 'month', 'order', 'sizes', 'voids', 'lost', 'debts', 'tomorrow', 'goal', 'reminder']);
const HIDDEN = /cost|margin|profit|payroll|salar|stock_value|money|retail|^(due|regime|buy|goods_to_buy)$/i;
const strip = (v) => (Array.isArray(v) ? v.map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !HIDDEN.test(k)).map(([k, x]) => [k, k === 'rows' && Array.isArray(x) && x.some((r) => r && r.level) ? strip(x.filter((r) => SIGNALS.has(r.id))) : strip(x)])) : v);
export async function lookup(shop, name, args, lang, owner) {
  if (!owner && (!MANAGER.has(name) || (name === 'stock' && /value|dead/.test((args || {}).what || '')) || (name === 'change' && /expense|goal/.test((args || {}).kind || '')) || (name === 'sales' && (args || {}).order === 'margin'))) return { ask: 'owner-only' };
  const r = name === 'home' ? await home(shop, lang === 'dj' ? 'ar' : lang === 'az' ? 'fr' : lang) : await runTool(shop, name, args, lang);
  return owner ? r : { ...r, facts: strip(r.facts), card: strip(r.card) };
}
