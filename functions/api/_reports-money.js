/* Rapports › Résumé · « Où est votre argent » (Athletica Wear, 15 déc. 2026 :
 * « combien je devrais avoir, combien dort dans le stock, combien on me doit,
 * après avoir acheté la marchandise et payé les dépenses »).
 *
 * Réservé au patron (comme le coût et la marge). Tout en centimes.
 *
 *   sales      l'argent des ventes de la période (les ventes nettes du résumé :
 *              remises et remboursements déduits) ;
 *   goodsSold  ce que les articles vendus avaient coûté à l'achat (le coût de
 *              la marge réelle : figé sur la ligne, sinon le catalogue) ;
 *   expenses   la page Dépenses (store_docs `expenses`), par catégorie, aux
 *              dates de la période ;
 *   stock      ce qui est en magasin AUJOURD'HUI, au prix d'achat : la
 *              quantité de chaque taille × le prix d'achat du produit ;
 *   purchases  l'argent parti en marchandise sur la période : la catégorie
 *              « Fournisseurs » de la page Dépenses en est (elle n'est pas
 *              une dépense ici). Kiwi ne voit pas chaque facture, alors :
 *                · la période part de l'ouverture (la première vente du
 *                  magasin) et finit aujourd'hui : tout ce qui est en stock a
 *                  été acheté pendant la période → vendu + en stock ;
 *                · sinon le stock est supposé renouvelé à l'identique →
 *                  vendu seulement.  `basis` dit lequel.
 *              Si les fournisseurs ont reçu plus que ça, on prend ce qui a été
 *              payé ; l'écart (`unexplained`) est de la marchandise ni vendue
 *              ni en stock.
 *   owed       ce qu'on doit encore au commerce, aujourd'hui : livraisons pas
 *              encore payées par le transporteur, chèques reçus pas encore
 *              encaissés ;
 *   cash       ce qui devrait rester : ventes − achats de marchandise −
 *              dépenses, + l'argent apporté et les prêts reçus, − ce que le
 *              patron a repris et les remboursements (« Argent du patron »,
 *              _reports-capital.js, boutique et maison). Ailleurs, ni le fond
 *              de départ ni les apports : Kiwi ne les connaît pas, la phrase
 *              le dit.
 *   enRoute    marchandise payée pas encore reçue : achetée, mais pas encore
 *              en stock. Elle compte dans les achats ET dans la valeur.
 *   value      cash + stock + en route + owed, seulement quand la période part
 *              de l'ouverture ;
 *   result     ce que le commerce a fait gagner (ou perdre) depuis
 *              l'ouverture : value − l'argent apporté net − le prêt restant. */
import { loadParts } from './_catalog-parts.js';
import { owedCents } from './receivables.js';
import { capitalList, capitalIn } from './_reports-capital.js';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/* Les catégories de la page Dépenses (assets/expenses/engine.js › CATEGORIES). */
const EXPENSE_CATS = new Set(['meat', 'produce', 'grocery', 'drinks', 'hygiene', 'packaging', 'supplier', 'energy',
  'rent', 'repairs', 'transport', 'staff', 'marketing', 'social', 'equipment', 'taxes', 'other']);

export async function expensesIn(env, merchant, fromDay, toDay) {
  const by = new Map();
  try {
    const row = await env.DB.prepare(`SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'`).bind(merchant).first();
    const list = row && row.data ? (JSON.parse(row.data).list || []) : [];
    for (const x of Array.isArray(list) ? list : []) {
      if (!x || x.deleted || x.deletedAt) continue;
      const day = String(x.date || '').slice(0, 10);
      if (!day || day < fromDay || day > toDay) continue;
      const c = Math.round(num(x.amountCents));
      if (c <= 0) continue;
      const cat = EXPENSE_CATS.has(x.category) ? x.category : 'other';
      by.set(cat, (by.get(cat) || 0) + c);
    }
  } catch (_) { /* pas de dépenses lisibles : zéro */ }
  return by;
}

/* Les charges du rapport Marge (le patron, 15 déc. 2026) : ce qui se retire de
   la marge pour donner le résultat. Les achats de marchandise (fournisseurs,
   viandes, légumes, épicerie, boissons, emballages) n'en sont pas : la marge
   les compte déjà, au coût de ce qui a été vendu. On les rend à part pour le
   dire au patron, sans les déduire une seconde fois. */
const GOODS_CATS = new Set(['supplier', 'meat', 'produce', 'grocery', 'drinks', 'packaging']);
export async function chargesOf(env, sites, fromDay, toDay) {
  const by = new Map();
  for (const s of sites || []) (await expensesIn(env, s.merchant, fromDay, toDay)).forEach((c, k) => by.set(k, (by.get(k) || 0) + c));
  const list = [...by.entries()].filter(([k]) => !GOODS_CATS.has(k)).map(([cat, cents]) => ({ cat, cents })).sort((a, b) => b.cents - a.cents);
  const goods = [...by.entries()].filter(([k]) => GOODS_CATS.has(k)).reduce((t, [, c]) => t + c, 0);
  return { list, total: list.reduce((t, x) => t + x.cents, 0), goods };
}

/* Le stock d'aujourd'hui au prix d'achat : chaque taille (variante) compte sa
   quantité, un produit sans tailles compte la sienne. Une quantité négative
   (vendue au-delà du stock) ne retire rien : elle n'est pas de l'argent. */
export function stockValue(catalog) {
  const products = Array.isArray(catalog && catalog.products) ? catalog.products : [];
  const variants = Array.isArray(catalog && catalog.variants) ? catalog.variants : [];
  const cost = new Map(), seen = new Set();
  for (const p of products) if (p && p.id != null && !p.archived) cost.set(String(p.id), num(p.cost));
  let cents = 0, units = 0, unpriced = 0;
  const add = (pid, q) => {
    if (!(q > 0) || !cost.has(pid)) return;
    const c = cost.get(pid);
    units += q;
    if (c > 0) cents += Math.round(c * 100) * q; else unpriced += q;
  };
  for (const v of variants) {
    if (!v || v.productId == null) continue;
    const pid = String(v.productId);
    seen.add(pid);
    add(pid, Math.floor(num(v.stock)));
  }
  for (const p of products) {
    if (!p || p.id == null || seen.has(String(p.id))) continue;
    add(String(p.id), Math.floor(num(p.stock != null ? p.stock : p.qty)));
  }
  return { cents, units, unpriced };
}

async function stockOf(env, merchant) {
  try {
    const row = await loadParts(env.DB, merchant, await env.DB.prepare('SELECT data FROM catalogs WHERE merchant = ?').bind(merchant).first());
    return row && row.data ? stockValue(JSON.parse(row.data)) : { cents: 0, units: 0, unpriced: 0 };
  } catch (_) { return { cents: 0, units: 0, unpriced: 0 }; }
}

/* Livraisons pas encore payées : ce qui était dû (receivables.js › owedCents),
   moins ce que le transporteur a déjà versé et ce qui est revenu en retour.
   Une livraison passée en perte n'est plus due. */
async function deliveriesOwed(env, merchants) {
  let cents = 0;
  for (const m of merchants) {
    try {
      const rs = await env.DB.prepare(`SELECT s.method, s.amount, s.amount_cents, s.payment_parts, r.gross_ticket_cents,
          COALESCE((SELECT SUM(dc.amount_cents) FROM delivery_collections dc WHERE dc.merchant = s.merchant AND dc.sale_id = s.id), 0) AS got,
          COALESCE((SELECT SUM(a.amount_cents) FROM sale_audit a WHERE a.merchant = s.merchant AND a.sale_id = s.id AND a.action = 'delivery-return'), 0) AS back
        FROM sales s LEFT JOIN sale_receipts r ON r.merchant = s.merchant AND r.sale_id = s.id
        WHERE s.merchant = ? AND s.void_ts IS NULL
          AND (s.method = 'delivery' OR (s.method = 'split' AND s.payment_parts LIKE '%"delivery"%'))
          AND NOT EXISTS (SELECT 1 FROM sale_audit w WHERE w.merchant = s.merchant AND w.sale_id = s.id AND w.action IN ('delivery-writeoff', 'refund'))
        ORDER BY s.ts DESC LIMIT 3000`).bind(m).all();
      for (const r of rs.results || []) cents += Math.max(0, owedCents(r) - num(r.got) - num(r.back));
    } catch (_) { /* base sans ces tables : rien de dû connu */ }
  }
  return cents;
}

async function chequesPending(env, merchants) {
  let cents = 0;
  for (const m of merchants) {
    try {
      const r = await env.DB.prepare(`SELECT COALESCE(SUM(amount_cents), 0) AS c FROM cheques
        WHERE merchant = ? AND direction = 'received' AND status IN ('received', 'deposited')`).bind(m).first();
      cents += num(r && r.c);
    } catch (_) { /* pas de table chèques */ }
  }
  return cents;
}

async function firstSaleTs(env, buckets) {
  let first = null;
  for (const b of buckets) {
    try {
      const r = await env.DB.prepare(`SELECT MIN(ts) AS t FROM sales WHERE merchant = ? AND void_ts IS NULL AND amount_cents > 0`).bind(b).first();
      const t = r && r.t != null ? Number(r.t) : null;
      if (t != null && (first == null || t < first)) first = t;
    } catch (_) { }
  }
  return first;
}

/* totals = data.totals.cur du résumé (net, cogs en centimes). */
export async function moneyOf(env, ctx, totals) {
  const sites = ctx.sites || [];
  const { fromDay, toDay, today } = ctx.period;
  const sales = Math.round(num(totals && totals.net));
  const goodsSold = totals && totals.cogs != null ? Math.round(num(totals.cogs)) : null;

  const byCat = new Map();
  const stock = { cents: 0, units: 0, unpriced: 0 };
  let startsAtOpening = true;
  /** @type {any[] | null} */
  let capital = null;
  for (const s of sites) {
    const cl = await capitalList(env, s.merchant);
    if (cl) capital = [...(capital || []), ...cl];
    const ex = await expensesIn(env, s.merchant, fromDay, toDay);
    ex.forEach((c, k) => byCat.set(k, (byCat.get(k) || 0) + c));
    const st = await stockOf(env, s.merchant);
    stock.cents += st.cents; stock.units += st.units; stock.unpriced += st.unpriced;
    const first = await firstSaleTs(env, s.buckets || [s.merchant]);
    if (first != null && s.cur && s.cur.from > first) startsAtOpening = false;
  }
  /* « Fournisseurs » est de l'achat de marchandise, pas une dépense (le patron,
     15 déc. 2026) : il sort de la liste et entre dans les achats ci-dessous. */
  const supplierPaid = byCat.get('supplier') || 0;
  byCat.delete('supplier');
  const expenses = [...byCat.entries()].map(([cat, cents]) => ({ cat, cents })).sort((a, b) => b.cents - a.cents);
  const expensesTotal = expenses.reduce((t, x) => t + x.cents, 0);
  const merchants = sites.map((s) => s.merchant);
  const delivery = await deliveriesOwed(env, merchants), cheques = await chequesPending(env, merchants);
  const owed = { cents: delivery + cheques, delivery, cheques };

  /* Sans coût d'achat connu, pas d'argent en marchandise à chiffrer : on le dit, on n'invente pas. */
  if (goodsSold == null) {
    return { sales, goodsSold: null, stock, expenses, expensesTotal, supplierPaid, owed, purchases: null, cash: null, value: null, basis: null };
  }
  const sinceOpening = startsAtOpening && toDay >= today;
  const stockBought = sinceOpening ? stock.cents : 0;
  /* Depuis l'ouverture, l'argent mis avant la première vente compte aussi. */
  const cap = capital ? capitalIn(capital, sinceOpening ? '' : fromDay, toDay) : null;
  const enRoute = cap ? cap.enRoute : 0;
  /* Les achats : ce que la marchandise explique (vendu + en stock), ou ce
     qui a été payé aux fournisseurs si c'est plus. L'écart est de la
     marchandise achetée ni vendue ni en stock (perte, cadeau, stock pas
     saisi) : il est dit à part, jamais compté deux fois. */
  const explained = goodsSold + stockBought;
  /* La marchandise en route est payée au fournisseur : elle est dans ce qui a
     été payé, et ce n'est pas un écart (elle n'est simplement pas arrivée). */
  const paid = supplierPaid + (cap ? cap.transit : 0);
  const unexplained = Math.max(0, paid - explained - enRoute);
  const purchases = explained + enRoute + unexplained;
  const moneyIn = cap ? cap.own + cap.loan : 0, moneyOut = cap ? cap.draw + cap.repay : 0;
  const cash = sales - purchases - expensesTotal + moneyIn - moneyOut;
  /* La valeur du commerce n'a de sens que depuis l'ouverture : sur un mois,
     le stock d'aujourd'hui a pu être payé bien avant. */
  const value = sinceOpening ? cash + stock.cents + enRoute + owed.cents : null;
  return {
    sales, goodsSold, stockBought, supplierPaid, unexplained, purchases, stock, expenses, expensesTotal, owed, cash, value,
    basis: sinceOpening ? 'since-opening' : 'renewed',
    enRoute,
    capital: cap ? { own: cap.own, loan: cap.loan, draw: cap.draw, repay: cap.repay, transit: cap.transit, debt: Math.max(0, cap.loan - cap.repay) } : null,
    result: cap && value != null ? value - (cap.own - cap.draw) - (cap.loan - cap.repay) : null,
  };
}
