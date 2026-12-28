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
 *   expenses   ce que la période a coûté, par catégorie (_overheads.js) : le
 *              loyer et les salaires du mois divisés par ses jours d'ouverture
 *              (`fixed`, `staff`, `perDay`), les autres dépenses à leur date
 *              (`others`) ;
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
 *              encaissés, et ce qu'une plateforme de livraison (Glovo) n'a pas
 *              encore versé (`platforms`) ;
 *   cash       ce qui devrait rester : ventes − achats de marchandise −
 *              dépenses, + l'argent apporté et les prêts reçus, − ce que le
 *              patron a repris et les remboursements (« Argent du patron »,
 *              _reports-capital.js, boutique et maison). Ailleurs, ni le fond
 *              de départ ni les apports : Kiwi ne les connaît pas, la phrase
 *              le dit.
 *   enRoute    marchandise payée pas encore reçue : achetée, mais pas encore
 *              en stock. Elle compte dans les achats ET dans la valeur.
 *   value      cash + stock + en route + ce qui est dû et pas déjà compté,
 *              seulement quand la période part de l'ouverture. Le chèque d'un
 *              client paie une vente déjà dans `sales` (_cheques.js › L'argent) :
 *              il est dans `cash` (`owed.inCash`) et ne s'ajoute pas une
 *              deuxième fois (trouvé le 20 déc. 2026) ; seul le chèque d'un
 *              fournisseur qui rembourse s'ajoute, comme les livraisons ;
 *   result     ce que le commerce a fait gagner (ou perdre) depuis
 *              l'ouverture : value − l'argent apporté net − le prêt restant. */
import { loadParts } from './_catalog-parts.js';
import { owedCents } from './receivables.js';
import { capitalList, capitalIn } from './_reports-capital.js';
import { businessBoundary, businessDate } from './_business-day.js';
import { MAX_DAYS, spanDays } from './_reports-period.js';
import { GOODS_CATS, MONTH_CATS } from '../../assets/expenses/engine.js';
import { firstSaleTs, overheadsOf, rowsFor, spentIn } from './_overheads.js';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/* Les achats de marchandise de la page Dépenses (fournisseurs, viandes, légumes,
   épicerie, boissons) : jamais une dépense ici, l'argent de la marchandise est
   déjà compté au coût de ce qui a été vendu (assets/expenses/engine.js). */
const GOODS = new Set(GOODS_CATS);

/* Les autres coûts du rapport Marge : ce qui se retire de la marge pour donner
   le résultat. Charges fixes au jour le jour, paie d'Équipe, et les dépenses et
   retraits de caisse que le prévu ne couvre pas (_overheads.js), le même calcul
   que Marge réelle. Ce qui a été acheté en marchandise est rendu à part, pour
   le comparer à ce qui a été vendu, sans le déduire une seconde fois.
   `perSite[i]` : les étapes de la marge de la boutique i. */
export async function chargesOf(env, sites, fromDay, toDay, perSite) {
  const by = new Map();
  let goods = 0, staff = 0, fixed = 0;
  const rates = [];
  for (let i = 0; i < (sites || []).length; i++) {
    const st = perSite && perSite[i];
    const first = await firstSaleTs(env, sites[i].buckets || [sites[i].merchant]);
    const o = await overheadsOf(env, sites[i].merchant, fromDay, toDay, { first, packagingInMargin: !!(st && st.packaging && num(st.packaging.total) > 0) });
    o.list.forEach((x) => by.set(x.cat, (by.get(x.cat) || 0) + x.cents));
    goods += o.goods; staff += o.staff; fixed += o.fixed; rates.push(o);
  }
  const list = [...by.entries()].map(([cat, cents]) => ({ cat, cents })).sort((a, b) => b.cents - a.cents);
  return { list, total: list.reduce((t, x) => t + x.cents, 0), goods, staff, fixed, ...perDayOf(rates) };
}
/* Le mois et ses jours, pour la phrase sous le chiffre : plusieurs boutiques
   s'additionnent, `days` reste vide quand elles n'ouvrent pas autant de jours. */
function perDayOf(list) {
  const p = list.map((o) => o.perDay).filter((x) => x && x.fixed + x.staff > 0);
  if (!p.length) return { perDay: null, today: null };
  const same = p.every((x) => x.days === p[0].days && x.open === p[0].open), sum = (k) => p.reduce((t, x) => t + x[k], 0);
  return { perDay: { month: p[0].month, fixed: sum('fixed'), staff: sum('staff'), cents: sum('cents'), days: same ? p[0].days : null, open: p.every((x) => x.open) },
    today: list[0].today };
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
  let cents = 0, inCash = 0;
  for (const m of merchants) {
    try {
      const r = await env.DB.prepare(`SELECT COALESCE(SUM(amount_cents), 0) AS c,
        COALESCE(SUM(CASE WHEN party_type = 'supplier' THEN 0 ELSE amount_cents END), 0) AS sold FROM cheques
        WHERE merchant = ? AND direction = 'received' AND status IN ('received', 'deposited')`).bind(m).first();
      cents += num(r && r.c); inCash += num(r && r.sold);
    } catch (_) { /* pas de table chèques */ }
  }
  return { cents, inCash };
}

/* Les commandes payées par une plateforme de livraison (Glovo le 1er et le 15,
   Browse, 28 déc. 2026) : la vente compte au chiffre le jour où elle est
   faite, l'argent arrive au versement qui suit. La règle est celle du tableau
   de bord (assets/delivery.js › payoutOf) : les jours en vigueur au moment de
   la vente, le premier strictement après son jour de caisse, un 31 tombe le
   dernier jour d'un mois court. '' : pas de jours réglés, rien n'est attendu. */
export function payoutDay(hist, ts, cutoff, zone) {
  const rule = (Array.isArray(hist) ? hist : []).filter((x) => x && num(x.at) <= ts).pop();
  const days = rule && Array.isArray(rule.days) ? rule.days.map(num).filter((d) => d >= 1 && d <= 31) : [];
  if (!days.length) return '';
  const [y, m, d] = businessDate(ts, cutoff, zone).split('-').map(Number);
  const inMonth = (mm) => { const last = new Date(Date.UTC(y, mm, 0)).getUTCDate(); return days.map((x) => Math.min(x, last)); };
  const here = inMonth(m).filter((x) => x > d);
  return new Date(here.length ? Date.UTC(y, m - 1, Math.min(...here)) : Date.UTC(y, m, Math.min(...inMonth(m + 1)))).toISOString().slice(0, 10);
}
/* `waiting` : ce que chaque plateforme garde AUJOURD'HUI (`inPeriod` : la part
   vendue pendant la période, déjà dans `sales`) ; `paid` : les versements
   tombés dans la période, au montant des ventes, avant la commission. */
async function platformMoney(env, shops, fromDay, toDay, today) {
  const waiting = new Map(), paid = new Map();
  for (const s of shops) {
    try {
      const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'delivery'").bind(s.merchant).first();
      const own = (row && row.data && JSON.parse(row.data).platforms) || {};
      if (!Object.values(own).some((p) => p && Array.isArray(p.payH) && p.payH.length)) continue;
      const { cutoff, zone } = s.loaded, since = Math.min(businessBoundary(fromDay, cutoff, zone), businessBoundary(today, cutoff, zone)) - 40 * 86400000;
      for (const m of s.buckets) {
        const rs = await env.DB.prepare(`SELECT ts, channel, amount, amount_cents FROM sales
          WHERE merchant = ? AND ts >= ? AND method = 'platform' AND void_ts IS NULL`).bind(m, since).all();
        for (const r of rs.results || []) {
          const id = String(r.channel || '').toLowerCase(), p = Object.hasOwn(own, id) ? own[id] : null;
          const cents = r.amount_cents != null ? Math.round(num(r.amount_cents)) : Math.round(num(r.amount) * 100);
          const at = p && cents > 0 ? payoutDay(p.payH, num(r.ts), cutoff, zone) : '';
          if (!at) continue;
          const day = businessDate(num(r.ts), cutoff, zone), late = at > today;
          if (!late && (at < fromDay || at > toDay)) continue;
          const to = late ? waiting : paid, key = id + at;
          const x = to.get(key) || { id, name: String((p && p.name) || '').slice(0, 40), at, cents: 0, inPeriod: 0 };
          x.cents += cents; if (day >= fromDay && day <= toDay) x.inPeriod += cents;
          to.set(key, x);
        }
      }
    } catch (_) { /* pas de réglage de livraison lisible : rien d'attendu */ }
  }
  const list = (m) => [...m.values()].sort((a, b) => a.at.localeCompare(b.at) || b.cents - a.cents);
  return { waiting: list(waiting), paid: list(paid) };
}

/* totals = data.totals.cur du résumé (net, cogs en centimes).
   ctx.stockByShop : Map commerce → stockValue() déjà calculé par catalogCosts. */
export async function moneyOf(env, ctx, totals) {
  const sites = ctx.sites || [];
  const { fromDay, toDay, today } = ctx.period;
  const sales = Math.round(num(totals && totals.net));
  const goodsSold = totals && totals.cogs != null ? Math.round(num(totals.cogs)) : null;

  const byCat = new Map(), shops = [];
  const stock = { cents: 0, units: 0, unpriced: 0 };
  let startsAtOpening = true;
  /** @type {any[] | null} */
  let capital = null;
  for (const s of sites) {
    const known = ctx.stockByShop && ctx.stockByShop.get(s.merchant);
    const [cl, loaded, st, first] = await Promise.all([capitalList(env, s.merchant), rowsFor(env, s.merchant, fromDay, toDay),
      known || stockOf(env, s.merchant), firstSaleTs(env, s.buckets || [s.merchant])]);
    if (cl) capital = [...(capital || []), ...cl];
    const ex = await spentIn(env, s.merchant, fromDay, toDay, loaded);
    ex.forEach((c, k) => byCat.set(k, (byCat.get(k) || 0) + c));
    stock.cents += st.cents; stock.units += st.units; stock.unpriced += st.unpriced;
    if (first != null && s.cur && s.cur.from > first) startsAtOpening = false;
    shops.push({ merchant: s.merchant, buckets: s.buckets || [s.merchant], spent: ex, first, loaded });
  }
  /* Un achat de marchandise n'est pas une dépense (le patron, 15 et 19 déc.
     2026) : fournisseurs, viande, légumes, épicerie et boissons sortent de la
     liste et entrent dans les achats ci-dessous, une seule fois. */
  let supplierPaid = 0;
  GOODS.forEach((k) => { supplierPaid += byCat.get(k) || 0; });
  const sinceOpening = startsAtOpening && toDay >= today;
  /* Le premier jour de vente, pour ouvrir « depuis l'ouverture » d'un geste :
     null sans vente, '' quand la période dépasserait ce qu'un rapport lit. */
  const born = shops.filter((s) => s.first != null).map((s) => businessDate(s.first, s.loaded.cutoff, s.loaded.zone)).sort()[0] || null;
  const opened = born && spanDays(born, today) > MAX_DAYS ? '' : born;
  /* Le reste est la règle de tous les rapports (_overheads.js) : le loyer et les
     salaires du mois divisés par ses jours d'ouverture, jamais 40 000 sur le
     jour où ils sont payés (le patron, 19 déc. 2026). Depuis l'ouverture, la
     valeur du commerce compte ce qui est vraiment sorti, ou le prévu s'il est plus grand. */
  const cost = new Map(), others = new Map(), rates = [];
  let fixed = 0, staff = 0;
  for (const s of shops) {
    let from = fromDay;
    if (sinceOpening && s.first != null) {
      const opened = businessDate(s.first, s.loaded.cutoff, s.loaded.zone);
      if (opened > from && opened <= toDay) from = opened;
    }
    const o = await overheadsOf(env, s.merchant, from, toDay, { loaded: s.loaded, first: s.first });
    rates.push(o);
    const own = new Map(o.list.map((x) => [x.cat, x.cents])), over = new Map(o.extras.list.map((x) => [x.cat, x.cents]));
    /* Depuis l'ouverture : le plus grand du prévu et de ce qui est vraiment sorti. */
    if (sinceOpening) [...new Set([...own.keys(), ...s.spent.keys()])].forEach((k) => {
      if (GOODS.has(k)) return;
      const plan = (own.get(k) || 0) - (over.get(k) || 0), c = Math.max(plan, s.spent.get(k) || 0);
      over.set(k, c - plan); own.set(k, c);
    });
    own.forEach((c, k) => {
      cost.set(k, (cost.get(k) || 0) + c);
      if (k === 'staff') staff += c;
      else fixed += MONTH_CATS.includes(k) ? c : c - (over.get(k) || 0);
      if (!MONTH_CATS.includes(k) && over.get(k)) others.set(k, (others.get(k) || 0) + over.get(k));
    });
  }
  const listOf = (m) => [...m.entries()].filter(([, c]) => c > 0).map(([cat, cents]) => ({ cat, cents })).sort((a, b) => b.cents - a.cents);
  const day = { fixed, staff, others: listOf(others), ...perDayOf(rates), oneDay: fromDay === toDay, opened };
  const expenses = listOf(cost);
  const expensesTotal = expenses.reduce((t, x) => t + x.cents, 0);
  const merchants = sites.map((s) => s.merchant);
  const delivery = await deliveriesOwed(env, merchants), cheques = await chequesPending(env, merchants);
  /* L'argent chez Glovo paie des ventes déjà dans `sales` : comme le chèque
     d'un client, il est dans `cash` et ne s'ajoute pas une deuxième fois. */
  const platforms = await platformMoney(env, shops, fromDay, toDay, today);
  const held = platforms.waiting.reduce((t, x) => t + x.cents, 0);
  const owed = { cents: delivery + cheques.cents + held, delivery, cheques: cheques.cents, platforms: held, inCash: cheques.inCash + held };

  /* Sans coût d'achat connu, pas d'argent en marchandise à chiffrer : on le dit, on n'invente pas. */
  if (goodsSold == null) {
    return { sales, goodsSold: null, stock, expenses, expensesTotal, supplierPaid, owed, platforms, purchases: null, cash: null, value: null, basis: null, ...day };
  }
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
  const value = sinceOpening ? cash + stock.cents + enRoute + owed.cents - owed.inCash : null;
  return {
    ...day, sales, goodsSold, stockBought, supplierPaid, unexplained, purchases, stock, expenses, expensesTotal, owed, platforms, cash, value,
    basis: sinceOpening ? 'since-opening' : 'renewed',
    enRoute,
    capital: cap ? { own: cap.own, loan: cap.loan, draw: cap.draw, repay: cap.repay, transit: cap.transit, debt: Math.max(0, cap.loan - cap.repay) } : null,
    result: cap && value != null ? value - (cap.own - cap.draw) - (cap.loan - cap.repay) : null,
  };
}
