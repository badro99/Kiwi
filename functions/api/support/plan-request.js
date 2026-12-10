/* Trial to paid, from the ended-trial panel (Fable, 2 Dec 2026, scorecard 1037).
 *
 * The owner picks a plan and a cycle; the request lands in the operator console
 * as ONE task per account (operator_tasks, signal_key 'plan-request'), so the
 * activation is one operator click instead of a WhatsApp conversation. A second
 * request updates the same task (the owner changed their mind) or reopens it if
 * it was closed. « J'ai payé » files a second task ('plan-paid') with the
 * transfer reference, for the operator to match against the bank statement.
 *
 * Nothing here activates anything or touches money: the operator still checks
 * the payment and sets the plan in the console. The bank details are not in the
 * code: they come from the KIWI_BANK_RIB / KIWI_BANK_NAME / KIWI_BANK_HOLDER
 * settings, and when they are not set the panel offers the request alone.
 *
 * GET  /api/support/plan-request?merchant=slug  → { plans, bank, reference, request, paid }
 * POST /api/support/plan-request { merchant, action: 'request'|'paid', plan, cycle }
 * Owner session (or a named operator) of that merchant only: a paired till or an
 * employee cookie is not the owner. */
import { entitledMerchant, json, DEMO_MERCHANTS } from '../../auth/_lib.js';
import { LIST_MONTHLY, ANNUAL_MONTHLY, ANNUAL_TOTAL } from '../_subscription-contract.js';

const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const PLANS = ['basic', 'plus', 'pro', 'ultra'];
const NAMES = { basic: 'Kiwi Basic', plus: 'Kiwi Plus', pro: 'Kiwi Pro', ultra: 'Kiwi Ultra' };

export function planCatalog() {
  return PLANS.map((id) => ({
    id, name: NAMES[id], monthly: LIST_MONTHLY[id],
    annual: ANNUAL_TOTAL[id] ? { monthly: ANNUAL_MONTHLY[id], total: ANNUAL_TOTAL[id] } : null,
  }));
}
/* The transfer reference the owner writes on the bank order: stable per account, and unique.
   A readable head of the slug plus a hash of the WHOLE slug, so two shops whose names
   start alike (or differ only by a dash) never share a reference. */
export function paymentReference(merchant) {
  const slug = String(merchant || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619) >>> 0;
  return 'KIWI-' + slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) + '-' + h.toString(36).toUpperCase().padStart(7, '0').slice(-7);
}
export function bankDetails(env) {
  const rib = String(env?.KIWI_BANK_RIB || '').replace(/\s+/g, ' ').trim();
  if (!/^[0-9 ]{16,40}$/.test(rib)) return null;
  return { rib, bank: String(env?.KIWI_BANK_NAME || '').trim().slice(0, 80), holder: String(env?.KIWI_BANK_HOLDER || '').trim().slice(0, 120) };
}
/* What the operator reads in the console: plan, cycle and the price that goes with them. */
export function requestTask(merchant, plan, cycle) {
  const p = planCatalog().find((x) => x.id === plan);
  if (!p || !['monthly', 'annual'].includes(cycle) || (cycle === 'annual' && !p.annual)) return null;
  const price = cycle === 'annual' && p.annual ? `${p.annual.total} MAD par an (${p.annual.monthly} MAD/mois)` : `${p.monthly} MAD par mois`;
  return {
    title: `Activer ${p.name} · ${cycle === 'annual' ? 'annuel' : 'mensuel'} (demande du client)`,
    detail: `Fin d'essai : le propriétaire de ${merchant} demande ${p.name}, cycle ${cycle === 'annual' ? 'annuel' : 'mensuel'}, ${price}. Référence de virement : ${paymentReference(merchant)}. À activer dans la console après réception du paiement.`,
  };
}

async function openTask(env, merchant, signal) {
  return env.DB.prepare('SELECT id,title,detail,status,updated_ts FROM operator_tasks WHERE merchant=? AND signal_key=?').bind(merchant, signal).first();
}
async function fileTask(env, merchant, signal, title, detail, priority) {
  const now = Date.now(), actor = 'merchant:' + merchant, mutation = crypto.randomUUID();
  const existing = await openTask(env, merchant, signal);
  /* The same request again within a minute (a double tap, a retry): nothing new to tell the operator. */
  if (existing && existing.status !== 'resolved' && existing.title === title && now - (+existing.updated_ts || 0) < 60000) return existing.id;
  if (existing) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE operator_tasks SET title=?,detail=?,priority=?,status='open',snoozed_until=NULL,outcome='',version=version+1,updated_ts=?,mutation_id=? WHERE id=? AND merchant=?`).bind(title, detail, priority, now, mutation, existing.id, merchant),
      env.DB.prepare(`INSERT INTO operator_task_events (id,task_id,merchant,actor_id,actor,action,detail,ts) VALUES (?,?,?,?,?,?,?,?)`).bind(mutation, existing.id, merchant, actor, 'Propriétaire', existing.status === 'resolved' ? 'reopened' : 'updated', title, now),
    ]);
    return existing.id;
  }
  const id = 'pr-' + crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO operator_tasks (id,merchant,signal_key,title,detail,priority,mutation_id,created_ts,updated_ts,created_by) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`).bind(id, merchant, signal, title, detail, priority, mutation, now, now, actor),
    env.DB.prepare(`INSERT INTO operator_task_events (id,task_id,merchant,actor_id,actor,action,detail,ts) SELECT ?,id,merchant,?,?,'created',title,? FROM operator_tasks WHERE id=? AND mutation_id=?`).bind(mutation, actor, 'Propriétaire', now, id, mutation),
  ]);
  return id;
}
const view = (t) => (t ? { status: t.status, title: t.title, at: t.updated_ts } : null);

/* The owner of THIS store (their session) or a named operator. Never a demo shop, never
   an environment without auth (entitledMerchant opens both for read-only surfaces). */
async function allowed(request, env, merchant) {
  if (!SLUG.test(merchant) || !env || !env.AUTH_SECRET || Object.hasOwn(DEMO_MERCHANTS, merchant)) return false;
  return (await entitledMerchant(request, env, merchant)) === merchant;
}

export async function onRequestGet({ request, env }) {
  const merchant = new URL(request.url).searchParams.get('merchant') || '';
  if (!(await allowed(request, env, merchant))) return json({ error: 'forbidden' }, 403);
  let request_ = null, paid = null;
  try { if (env.DB) { request_ = view(await openTask(env, merchant, 'plan-request')); paid = view(await openTask(env, merchant, 'plan-paid')); } } catch (_) {}
  return json({ plans: planCatalog(), bank: bankDetails(env), reference: paymentReference(merchant), request: request_, paid });
}

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const merchant = String(b?.merchant || '');
  if (!(await allowed(request, env, merchant))) return json({ error: 'forbidden' }, 403);
  if (!env.DB) return json({ error: 'unavailable' }, 503);
  const task = requestTask(merchant, String(b?.plan || ''), String(b?.cycle || ''));
  if (!task) return json({ error: 'bad-plan' }, 400);
  try {
    if (b?.action === 'paid') {
      if (!bankDetails(env)) return json({ error: 'no-bank-details' }, 409);
      const title = `Paiement déclaré par le client · ${task.title.replace(/^Activer /, '').replace(/ \(demande du client\)$/, '')}`;
      const detail = `Le propriétaire de ${merchant} dit avoir payé par virement, référence ${paymentReference(merchant)}. Vérifier le relevé bancaire avant d'activer. ${task.detail}`;
      await fileTask(env, merchant, 'plan-paid', title, detail, 1);
    } else if (b?.action === 'request') {
      await fileTask(env, merchant, 'plan-request', task.title, task.detail, 2);
    } else return json({ error: 'bad-action' }, 400);
    return json({ ok: true, request: view(await openTask(env, merchant, 'plan-request')), paid: view(await openTask(env, merchant, 'plan-paid')) });
  } catch (_) { return json({ error: 'task-storage-unavailable' }, 503); }
}
