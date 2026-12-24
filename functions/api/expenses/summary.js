// GET /api/expenses/summary?merchant=<slug>&month=YYYY-MM
//
// Ce que la page Dépenses ne peut pas savoir seule : l'argent entré ce mois-là,
// journée commerciale par journée commerciale (coupure du commerce, 05:00 par
// défaut, dans son fuseau), et les retraits que l'équipe a faits au tiroir.
//
// Les ventes viennent de la table `sales`, celle des KPI : remboursements
// (lignes négatives) déduits, ventes annulées exclues. Les retraits sont les
// mouvements « sortie » de cash_session_events ; la page décide lesquels sont
// des dépenses (un dépôt en banque n'en est pas une, assets/expenses/engine.js).
// Un paiement enregistré dans Stock › Fournisseurs est une dépense du mois :
// il est rendu ici (`stockPayments`), jamais recopié dans le document.
//
// GET …&from=YYYY-MM-DD&to=YYYY-MM-DD[&pack=1] : les dépenses de ces journées
// que les charges fixes et la paie ne couvrent pas, pour Marge réelle et le
// Résultat net (../_overheads.js). pack=1 : l'emballage est déjà dans la marge.
//
// Réservé au patron et aux opérateurs Kiwi (./_owner.js).
import { json } from '../../auth/_lib.js';
import { businessBoundary, businessDate, merchantCutoff, merchantZone } from '../_business-day.js';
import { legacyBucketFor } from '../_sales-scope.js';
import { expensesReader } from './_owner.js';
import { cashOutsIn, firstSaleTs, overheadsOf, staffNames, stockPaymentsIn } from '../_overheads.js';

async function teamNames(env, merchant) {
  try {
    const row = await env.DB.prepare(`SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'`).bind(merchant).first();
    return staffNames(row && row.data ? JSON.parse(row.data) : null);
  } catch (_) { return []; }
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function nextMonth(month) {
  const [, y, m] = month.match(MONTH);
  return Number(m) === 12 ? `${Number(y) + 1}-01` : `${y}-${String(Number(m) + 1).padStart(2, '0')}`;
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);
  const url = new URL(request.url);
  const merchant = String(url.searchParams.get('merchant') || '').slice(0, 64);
  const month = String(url.searchParams.get('month') || '');
  if (!(await expensesReader(request, env, merchant))) return json({ error: 'owner-required' }, 403);
  const fromDay = String(url.searchParams.get('from') || ''), toDay = String(url.searchParams.get('to') || '');
  if (fromDay || toDay) {
    if (!DAY.test(fromDay) || !DAY.test(toDay) || fromDay > toDay) return json({ error: 'bad-period' }, 400);
    try {
      const first = await firstSaleTs(env, [merchant, await legacyBucketFor(request, env, merchant)].filter(Boolean));
      const o = await overheadsOf(env, merchant, fromDay, toDay, { first, packagingInMargin: url.searchParams.get('pack') === '1' });
      return json({ ok: true, from: fromDay, to: toDay, extras: o.extras, goods: o.goods });
    } catch (_) { return json({ error: 'summary-unavailable' }, 503); }
  }
  if (!MONTH.test(month)) return json({ error: 'bad-month' }, 400);

  /* Les ventes d'avant un changement de nom restent sous l'ancien slug du
     compte : le patron les retrouve ici comme dans ses KPI (sales-summary.js),
     jamais une autre session. */
  const [zone, cutoff, legacy, staff] = await Promise.all([merchantZone(env, merchant), merchantCutoff(env, merchant),
    legacyBucketFor(request, env, merchant), teamNames(env, merchant)]);
  const from = businessBoundary(month + '-01', cutoff, zone);
  const to = businessBoundary(nextMonth(month) + '-01', cutoff, zone);
  try {
    const [sales, cashOuts, stockPayments] = await Promise.all([
      env.DB.prepare(`SELECT ts, COALESCE(amount_cents, CAST(ROUND(amount * 100) AS INTEGER)) AS cents
        FROM sales WHERE merchant IN (?, ?) AND ts >= ? AND ts < ? AND void_ts IS NULL`).bind(merchant, legacy || merchant, from, to).all(),
      cashOutsIn(env, merchant, from, to, cutoff, zone),
      stockPaymentsIn(env, merchant, month + '-01', month + '-31'),
    ]);
    const perDay = new Map();
    for (const row of (sales && sales.results) || []) {
      const day = businessDate(Number(row.ts), cutoff, zone);
      perDay.set(day, (perDay.get(day) || 0) + (Number(row.cents) || 0));
    }
    const salesDays = [...perDay.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([day, salesCents]) => ({ day, salesCents }));
    return json({ ok: true, month, zone, cutoff, salesDays, cashOuts, stockPayments, staff });
  } catch (_) {
    return json({ error: 'summary-unavailable' }, 503);
  }
}
