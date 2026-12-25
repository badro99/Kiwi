// POST /api/wallet/enroll — public. The counter stand, the receipt QR and the
// till QR all land on /carte/<shop>, whose page posts here.
//
//   { merchant, name, phone, consent }        counter stand
//   { merchant, name, phone, consent, r }     receipt QR: r = the sale id
//   { merchant, t }                           till QR: single-use token
//
// The rule that keeps a stranger out of someone else's card: a phone already
// in the shop's book gets NO card and NO name or balance here ("ask at the
// till"); only a new phone, or a till token the cashier created in front of
// the customer, hands a card out. A receipt can still credit its own visit to
// a known phone, because the receipt proves the purchase.
// Spec: docs/superpowers/specs/2026-11-27-wallet-loyalty-card-design.md.
import { json } from '../../auth/_lib.js';
import { normalizePhone } from '../_phone.js';
import { spendBudget } from '../_rate-budget.js';
import { applyPurchase, phoneTwins, nextSrvTs } from '../clients.js';
import { loadMerchant } from './_merchant.js';
import { cardView } from './_card.js';
import { offersFor } from './_offers.js';
import { claimSale, releaseClaim, useTillToken, randomId, memberSince } from './_store.js';
import { notifyClientChanged } from './_notify.js';
import { stripPath } from './_offers.js';

/* A receipt left on a table is worth a visit to whoever finds it, so it is
   good for two days, and one number claims at most two a day. */
const RECEIPT_LIFE = 48 * 3600_000, CLAIMS_A_DAY = 2;
/* A receipt QR is proof only when its sale id carries the till's random part
   (live-link.js: FNV of the shop, not zero-padded, + the last 32 characters of a
   random id). An id built from a ticket number alone could be computed, so it
   is never accepted; the till prints the QR only for ids of this shape. */
export const RANDOM_SALE_ID = /^sale-ref-[0-9a-f]{1,8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

async function clientById(env, merchant, id) {
  return env.DB.prepare('SELECT id, name, phone, points, stamps FROM clients WHERE merchant = ? AND id = ? AND deleted = 0').bind(merchant, id).first();
}

async function createClient(env, merchant, { name, phone, consent, now }) {
  const id = 'w' + randomId(15);
  const srv = await nextSrvTs(env, merchant);
  await env.DB.prepare(`INSERT INTO clients (merchant, id, name, phone, consent, source, first_seen, last_seen, updated_ts, srv_ts)
    VALUES (?, ?, ?, ?, ?, 'wallet', ?, ?, ?, ?)`).bind(merchant, id, name, phone, consent ? 1 : 0, now, now, now, srv).run();
  return id;
}

/* The sale behind a receipt QR: this shop's, alive, under two days old, and not
   already credited to anyone (by the till or by an earlier scan). */
async function usableSale(env, merchant, saleId, now) {
  if (!RANDOM_SALE_ID.test(saleId)) return { error: 'receipt-unusable' };
  const sale = await env.DB.prepare('SELECT id, ref, amount, amount_cents, method, ts, void_ts, lines FROM sales WHERE id = ? AND merchant = ?').bind(saleId, merchant).first();
  if (!sale || sale.void_ts != null || !(sale.ts > now - RECEIPT_LIFE) || sale.ts > now + 3600_000) return { error: 'receipt-unusable' };
  /* The till credits « purchase:<client>:<its sale id> », and this sale's id ends with
     the same 32 random characters. Never the ticket number: a restaurant's start again
     every morning and a boutique's every January, so one « 1042 » credited to anyone
     made every later receipt 1042 « already used » (25 Dec 2026). */
  const used = await env.DB.prepare(`SELECT 1 AS x FROM client_purchase_events WHERE merchant = ? AND (ref = ?
      OR (srv_ts >= ? AND substr(ref, 1, 9) = 'purchase:' AND substr(ref, -32) = ?)) LIMIT 1`)
    .bind(merchant, sale.id, Number(sale.ts) - 3600_000, sale.id.slice(-32)).first();
  const claimed = await env.DB.prepare('SELECT 1 AS x FROM wallet_claims WHERE merchant = ? AND sale_id = ?').bind(merchant, sale.id).first();
  return used || claimed ? { already: true } : { sale };
}

/* 'credited', 'taken' (another scan won the race), 'limit' (this number's two
   claims a day) or 'failed'. A purchase that could not be recorded gives the
   receipt back, so it can be claimed again. */
async function creditSale(env, merchant, sale, clientId, now) {
  const claim = await claimSale(env.DB, merchant, sale.id, clientId, now, CLAIMS_A_DAY);
  if (claim !== 'claimed') return claim;
  const cents = sale.amount_cents != null ? Number(sale.amount_cents) : Number(sale.amount) * 100;
  let items = [];
  try { items = (JSON.parse(sale.lines || '[]') || []).map((l) => ({ name: l.n, qty: l.q, total: l.t })); } catch (_) {}
  let r = null;
  try { r = await applyPurchase(env, merchant, { clientId, ref: `purchase:${clientId}:${sale.id}`, saleRef: String(sale.ref || ''), amount: cents / 100, method: sale.method, items }); } catch (_) {}
  if (r && r.ok) return 'credited';
  await releaseClaim(env.DB, merchant, sale.id).catch(() => {});
  return 'failed';
}

/* GET ?merchant=<shop>[&r=<sale>] — what the /carte page paints before the form:
   the shop's colours and program, and whether a receipt QR can still be used.
   Never an amount, a method or anything about a client. */
export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB) return json({ error: 'not-configured' }, 503);
  const q = new URL(request.url).searchParams;
  const m = await loadMerchant(env.DB, q.get('merchant'));
  if (!m || !m.on) return json({ error: 'no-card' }, 404);
  const view = cardView({ fidelity: m.fidelity, client: {} });
  if (!view) return json({ error: 'no-card' }, 404);
  const out = {
    merchant: { slug: m.slug, name: m.name, color: m.color, bg: m.bg, logo: m.logoUrl ? `/api/wallet/strip/logo-${m.slug}.png` : '' },
    program: { model: view.model, target: view.target, rewardLabel: view.rewardLabel, item: view.item || '', perMad: view.perMad || 0, strip: stripPath(view, m, 2) },
  };
  if (q.get('r')) { const u = await usableSale(env, m.slug, str(q.get('r'), 120), Date.now()); out.receipt = u.sale ? 'ok' : u.already ? 'used' : 'unusable'; }
  return json(out);
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return json({ error: 'not-configured' }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const now = Date.now(), origin = new URL(request.url).origin;
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  /* Keyed on the address AND the shop: a café's Wi-Fi or a carrier's shared
     address puts many real customers behind one IP. */
  /* The same canonical slug loadMerchant reads, so "Pasta-Corner " and
     "pasta-corner" spend one budget; anything else is refused before it counts. */
  const slug = String((body && body.merchant) || '').trim().toLowerCase().slice(0, 64);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return json({ error: 'no-card' }, 404);
  const budget = await spendBudget(env, 'ip:' + ip + '@' + slug, 'wallet-enroll', 60, 3600_000, now);
  if (!budget.ok) return json({ error: 'rate-limited' }, 429, { 'Retry-After': String(budget.retryAfter) });

  const m = await loadMerchant(env.DB, slug);
  if (!m || !m.on) return json({ error: 'no-card' }, 404);
  const probe = cardView({ fidelity: m.fidelity, client: {} });
  if (!probe) return json({ error: 'no-card' }, 404);
  /* The card as the customer will see it travels with the offers, so the page
     paints the real balance (points or stamps), never a guess. */
  const issue = async (clientId, extra = {}) => {
    const c = await clientById(env, m.slug, clientId);
    const view = cardView({ fidelity: m.fidelity, client: c || {} });
    if (!view) return json({ error: 'no-card' }, 404);   /* same fidelity as the probe above: never null in practice */
    const card = { model: view.model, balance: view.balance, target: view.target, remaining: view.remaining, ready: view.ready, rewardLabel: view.rewardLabel, item: view.item || '', perMad: view.perMad || 0, text: view.text, firstName: view.firstName };
    const offers = await offersFor(env, { merchant: m, clientId, view, baseUrl: origin });
    card.since = await memberSince(env.DB, m.slug, clientId);   /* after offersFor: the web card it issues may be the first */
    return json({ ok: true, ...extra, card, offers });
  };

  if (body.t) {
    const tok = await useTillToken(env.DB, str(body.t, 64), now);
    if (!tok || tok.merchant !== m.slug) return json({ error: 'token-expired' }, 410);
    return issue(tok.clientId);
  }

  const phone = normalizePhone(body.phone);
  if (!phone) return json({ error: 'bad-phone' }, 400);
  const name = str(body.name, 80);
  /* Consent is the server's rule, not only the form's: no record without it.
     Checked before the lookup, so a known and a new number answer alike. */
  if (body.consent !== true) return json({ error: 'consent-required' }, 400);
  if (!body.r) {
    /* The counter-stand path answers "this number already has a card" for a
       known number, so a known and a new number must look the same until the
       lookup: every attempt spends the same sign-up budget (30 an hour per
       address and shop) before the number is read. The first name is optional
       (owner, 29 Nov 2026): a number alone gets a card, and the till shows
       « Sans nom » until someone fills it in. */
    const signup = await spendBudget(env, 'ip:' + ip + '@' + m.slug, 'wallet-signup', 30, 3600_000, now);
    if (!signup.ok) return json({ error: 'rate-limited' }, 429, { 'Retry-After': String(signup.retryAfter) });
  }
  const twin = (await phoneTwins(env, m.slug, phone, ''))[0] || null;

  if (body.r) {
    const u = await usableSale(env, m.slug, str(body.r, 120), now);
    if (u.error) return json({ error: u.error }, 410);
    if (u.already) return json({ ok: true, already: true });
    const clientId = twin ? twin.id : await createClient(env, m.slug, { name, phone, consent: true, now });
    const result = await creditSale(env, m.slug, u.sale, clientId, now);
    if (result === 'taken') return twin ? json({ ok: true, already: true }) : issue(clientId);
    if (result === 'limit') return json({ error: 'claim-limit' }, 429);
    if (result === 'failed') return twin ? json({ error: 'credit-failed' }, 503) : issue(clientId);
    if (twin) {
      if (context.waitUntil) context.waitUntil(notifyClientChanged(env, m.slug, clientId, { baseUrl: origin }).catch(() => {}));
      return json({ ok: true, credited: true, exists: true });
    }
    return issue(clientId, { credited: true });
  }

  if (twin) return json({ ok: true, exists: true });
  return issue(await createClient(env, m.slug, { name, phone, consent: true, now }));
}
