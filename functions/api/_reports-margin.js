// La marge réelle d'une période, côté serveur (Rapports) : le MÊME calcul que
// le tableau de bord (assets/charges-engine.js › steps), nourri par D1 au
// lieu du registre du navigateur. Le patron, 30 nov. 2026 : « la marge vraie
// dans les KPI, et dans les Rapports, avec la façon dont elle est calculée ».
//
//   ventes HT − marchandises − emballages − commissions = marge
//
// D1 somme les ventes par boutique, période et canal ; le moteur reçoit un
// groupe par canal avec `orders` = le nombre de ventes (l'emballage et le
// forfait par commande comptent par vente), les parts par moyen de paiement
// et les lignes regroupées par article. Le coût d'une ligne est celui que la
// caisse a figé (`k`), sinon le prix d'achat du produit au catalogue, comme
// le tableau de bord (_reports-costs.js) ; le reste est estimé au même ratio,
// et sous la moitié des ventes chiffrées il n'y a pas de marge.
// Chaque boutique garde ses propres emballages et commissions (document
// `charges`) et sa TVA ; plusieurs boutiques s'additionnent ensuite.

import Engine from '../../assets/charges-engine.js';
import { LINE_KEYS, UC, UC_JOIN } from './_reports-sql.js';
export { marginSentence } from './_reports-words.js';

const ARR = (x) => `CASE WHEN json_valid(${x}) AND json_type(${x}) = 'array' THEN ${x} ELSE '[]' END`;
const num = (n) => Number(n) || 0;
const r2 = (n) => Math.round(n * 100) / 100;
/* Un taux garde quatre décimales : l’écran l’arrondit une seule fois (46,349 % → 46,3, jamais 46,35 → 46,4). */
const r4 = (n) => Math.round(n * 10000) / 10000;

/* Les requêtes, sur la base de _reports-sql.js (CTE `s`). */
export const MQ = {
  /* Ventes et remboursements par canal. */
  sales: () => `SELECT pd, site, COALESCE(channel, '') AS ch,
      SUM(CASE WHEN rf = 0 THEN 1 ELSE 0 END) AS n, SUM(CASE WHEN rf = 0 THEN c ELSE 0 END) AS cents,
      SUM(CASE WHEN rf = 1 THEN -c ELSE 0 END) AS ref
    FROM s GROUP BY pd, site, ch`,
  /* L'argent de chaque canal par moyen : une vente en plusieurs fois compte
     chaque part sur son moyen (comme le rapport Encaissements). */
  parts: () => `SELECT pd, site, ch, m, SUM(a) AS cents FROM (
      SELECT pd, site, COALESCE(channel, '') AS ch, COALESCE(method, '') AS m, c AS a FROM s
        WHERE rf = 0 AND json_array_length(${ARR('payment_parts')}) = 0
      UNION ALL
      SELECT s.pd, s.site, COALESCE(s.channel, '') AS ch, COALESCE(json_extract(p.value, '$.method'), '') AS m,
        CAST(COALESCE(json_extract(p.value, '$.amountCents'), 0) AS INTEGER) AS a
        FROM s, json_each(${ARR('s.payment_parts')}) p WHERE s.rf = 0
    ) GROUP BY pd, site, ch, m`,
  /* Les lignes vendues, par canal et par article, coût connu à part : ce que
     la ligne a rapporté (sa part du ticket, remise comprise, jamais plus que
     son prix), sa quantité et son coût figé. Les frais de livraison (`kd` =
     fee) ne sont pas une marchandise. Comme le registre du navigateur
     (assets/cost.js › ledger) : un coût figé nul ou absent est INCONNU (la
     caisse épicerie envoie 0), une ligne offerte (`of` sur une ligne à 0 MAD,
     ou un ticket `complimentary`) forme son propre groupe (`off`), sans
     vente, dont le coût entre dans les marchandises (steps › goods.offered)
     au lieu de grossir le ratio mesuré des lignes payées du même article ;
     une ligne à 0 MAD qui n'est pas offerte (un choix de formule) garde sa
     quantité, sans coût. */
  lines: () => `, ml AS (
      SELECT s.pd, s.site, s.id, s.c, COALESCE(s.channel, '') AS ch,
        COALESCE(NULLIF(json_extract(j.value, '$.n'), ''), 'Article') AS name,
        COALESCE(json_extract(j.value, '$.kd'), json_extract(j.value, '$.kind'), '') AS kd,
        CAST(COALESCE(json_extract(j.value, '$.q'), 0) AS REAL) AS q,
        CAST(ROUND(COALESCE(json_extract(j.value, '$.t'), 0) * 100) AS INTEGER) AS t,
        ${LINE_KEYS('j')},
        CAST(COALESCE(json_extract(j.value, '$.of'), 0) AS REAL) AS ofu,
        COALESCE(s.method, '') AS sm
      FROM s, json_each(${ARR('s.lines')}) j WHERE s.rf = 0
    ), mk AS (SELECT ml.*, ${UC('ml')} AS uc FROM ml ${UC_JOIN('ml')}
    ), mw AS (SELECT mk.*, SUM(t) OVER (PARTITION BY pd, site, id) AS tot,
        CASE WHEN (ofu > 0 AND t = 0) OR sm = 'complimentary' THEN 1 ELSE 0 END AS off FROM mk)
    SELECT pd, site, ch, CASE WHEN iid <> '' THEN iid ELSE lower(trim(name)) END AS k, MAX(name) AS name,
      CASE WHEN kd = 'fee' THEN 1 ELSE 0 END AS fee, CASE WHEN uc > 0 THEN 1 ELSE 0 END AS costed, off,
      SUM(q) AS q, SUM(CASE WHEN off = 0 AND tot > 0 THEN t * MIN(1.0, c * 1.0 / tot) ELSE 0 END) AS net,
      SUM(CASE WHEN uc > 0 AND (t > 0 OR off = 1) THEN uc * q * 100 END) AS cost,
      SUM(CASE WHEN off = 1 THEN (CASE WHEN ofu > 0 THEN ofu * q * 100 ELSE t END) ELSE 0 END) AS ofv
    FROM mw GROUP BY pd, site, ch, k, fee, costed, off`,
};

/* Le document `charges` de chaque boutique (emballages, commissions), tel
   que le tableau de bord l'enregistre. Absent ou illisible : rien à déduire. */
export async function chargesDocs(env, sites) {
  return Promise.all(sites.map(async (s) => {
    try {
      const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'charges'").bind(s.merchant).first();
      return Engine.normalize(row && row.data ? JSON.parse(row.data) : {});
    } catch (_) { return Engine.blank(); }
  }));
}

/* La part HT d'un montant TTC pour une boutique et une période, d'après le
   rapport TVA (_reports-build.js vatFor) : un taux inconnu compte sans TVA,
   comme le tiroir du tableau de bord sans réglage. */
export function htShare(vatTotals) {
  const t = vatTotals || {};
  return num(t.ttc) > 0 ? Math.max(0, Math.min(1, (num(t.ht) + num(t.unknown)) / num(t.ttc))) : 1;
}

/* Le registre d'une boutique et d'une période, regroupé, dans la forme que
   le moteur lit (assets/cost.js › ledger) : montants en MAD. */
export function ledgerOf([sales, parts, lines], pd, site) {
  const mine = (r) => r.pd === pd && num(r.site) === site;
  /** @type {{ gross: number, refunds: number,
   *   sales: { channel: string, amount: number, orders: number, fee: number, parts: { method: string, amountCents: number }[] | null, l0: number, ln: number }[],
   *   lines: { itemId: string, name: string, qty: number, collected: number, cost: number | null, offered?: boolean, offeredValue?: number }[] }} */
  const L = { gross: 0, refunds: 0, sales: [], lines: [] };
  const byCh = new Map();
  for (const r of sales.filter(mine)) {
    L.refunds += num(r.ref) / 100;
    if (!(num(r.n) > 0)) continue;
    L.gross += num(r.cents) / 100;
    byCh.set(String(r.ch), { channel: String(r.ch), amount: num(r.cents) / 100, orders: num(r.n), fee: 0, parts: [], rows: [] });
  }
  for (const p of parts.filter(mine)) {
    const g = byCh.get(String(p.ch));
    if (g && num(p.cents)) g.parts.push({ method: String(p.m || ''), amountCents: num(p.cents) });
  }
  for (const l of lines.filter(mine)) {
    const g = byCh.get(String(l.ch));
    if (!g) continue;
    if (num(l.fee)) { g.fee += num(l.net) / 100; continue; }
    const row = { itemId: String(l.k || ''), name: String(l.name || l.k || ''), qty: num(l.q), collected: num(l.off) ? 0 : num(l.net) / 100,
      cost: num(l.costed) && l.cost != null ? num(l.cost) / 100 : null };
    if (num(l.off)) Object.assign(row, { offered: true, offeredValue: num(l.ofv) / 100 });
    g.rows.push(row);
  }
  for (const g of byCh.values()) {
    const sale = { channel: g.channel, amount: g.amount, orders: g.orders, fee: g.fee, parts: g.parts.length ? g.parts : null, l0: L.lines.length, ln: g.rows.length };
    L.lines.push(...g.rows);
    L.sales.push(sale);
  }
  return L;
}

/* Les étapes de plusieurs boutiques, additionnées. Une boutique sans marge
   (trop peu de coûts connus) rend la somme sans marge : on n'additionne pas
   un chiffre avec un trou. */
export function mergeSteps(list) {
  const all = list.filter(Boolean);
  if (!all.length) return null;
  if (all.length === 1) return all[0];
  const sum = (f) => all.reduce((n, s) => n + num(f(s)), 0);
  const salesHT = sum((s) => s.salesHT), baseTTC = sum((s) => s.baseTTC), costedTTC = sum((s) => s.costedTTC);
  const tooFew = all.some((s) => s.tooFew);
  const margin = tooFew ? null : sum((s) => s.margin);
  const byKey = (field, key, add) => {
    const m = new Map();
    all.forEach((s) => (s[field] || []).forEach((x) => { const k = x[key]; m.set(k, m.has(k) ? add(m.get(k), x) : Object.assign({}, x)); }));
    return Array.from(m.values());
  };
  const plus = (a, b, keys) => { keys.forEach((k) => { a[k] = a[k] == null || b[k] == null ? null : r2(num(a[k]) + num(b[k])); }); return a; };
  const pctOf = (x) => Object.assign(x, { pct: x.margin == null || !(x.salesHT > 0) ? null : r4((x.margin / x.salesHT) * 100) });
  return {
    salesTTC: r2(sum((s) => s.salesTTC)), salesHT: r2(salesHT), refundsTTC: r2(sum((s) => s.refundsTTC)), refundsHT: r2(sum((s) => s.refundsHT)),
    feesHT: r2(sum((s) => s.feesHT)),
    goods: { measured: r2(sum((s) => s.goods.measured)), estimated: r2(sum((s) => s.goods.estimated)), offered: r2(sum((s) => s.goods.offered)),
      returned: r2(sum((s) => s.goods.returned)), total: r2(sum((s) => s.goods.total)), ratio: null },
    offered: { measured: r2(sum((s) => s.offered && s.offered.measured)), estimated: r2(sum((s) => s.offered && s.offered.estimated)),
      total: r2(sum((s) => s.offered && s.offered.total)), qty: Math.round(sum((s) => s.offered && s.offered.qty) * 1000) / 1000,
      uncostedTTC: r2(sum((s) => s.offered && s.offered.uncostedTTC)) },
    costedPct: baseTTC > 0 ? r2((costedTTC / baseTTC) * 100) : null, baseTTC: r2(baseTTC), costedTTC: r2(costedTTC),
    estimated: all.some((s) => s.estimated), tooFew,
    packaging: { order: r2(sum((s) => s.packaging.order)), items: r2(sum((s) => s.packaging.items)), total: r2(sum((s) => s.packaging.total)) },
    commissions: { methods: r2(sum((s) => s.commissions.methods)), channels: r2(sum((s) => s.commissions.channels)), total: r2(sum((s) => s.commissions.total)) },
    margin: margin == null ? null : r2(margin), pct: margin == null || !(salesHT > 0) ? null : r4((margin / salesHT) * 100),
    byChannel: byKey('byChannel', 'channel', (a, b) => plus(Object.assign(a, { n: num(a.n) + num(b.n) }),
      b, ['salesTTC', 'salesHT', 'goods', 'measured', 'packaging', 'commissions', 'margin'])).map(pctOf).sort((x, y) => y.salesTTC - x.salesTTC),
    byProduct: byKey('byProduct', 'key', (a, b) => plus(Object.assign(a, { qty: num(a.qty) + num(b.qty), partial: a.partial || b.partial }),
      b, ['salesTTC', 'salesHT', 'goods', 'packaging', 'offered', 'margin'])).map(pctOf).sort((x, y) => y.salesHT - x.salesHT),
  };
}

/* Les étapes de chaque boutique pour une période (`pd` = 'c' ou 'p'), puis
   leur somme. `rows` = [sales, parts, lines] (MQ), `docs` = chargesDocs(),
   `vat[i]` = les totaux TVA de la boutique i pour cette période. */
export function marginFor(rows, docs, vat, pd, siteCount) {
  const perSite = [];
  for (let i = 0; i < siteCount; i++) {
    const share = htShare(vat && vat[i]);
    perSite.push(Engine.steps(docs[i] || Engine.blank(), { L: ledgerOf(rows, pd, i), netOf: (x) => x * share }));
  }
  return { perSite, total: mergeSteps(perSite) };
}

/* Les tuiles du résumé (centimes) : coût des marchandises, part chiffrée,
   marge et taux, tirés des étapes. Sans étapes : rien n'est affirmé. */
export function marginKpis(steps) {
  if (!steps || !(num(steps.salesTTC) > 0 || num(steps.refundsTTC) > 0)) return null;
  return {
    cogs: steps.tooFew ? null : Math.round(num(steps.goods.total) * 100),
    costCoverage: steps.costedPct,
    margin: steps.margin == null ? null : Math.round(steps.margin * 100),
    /* Le taux depuis la marge et les ventes, pas depuis un taux déjà arrondi (46,349 % → 46,3, pas 46,35 → 46,4). */
    marginPct: steps.margin == null || !(num(steps.salesHT) > 0) ? null : Math.round((steps.margin / steps.salesHT) * 1000) / 10,
    salesHT: Math.round(num(steps.salesHT) * 100),
    packaging: Math.round(num(steps.packaging.total) * 100),
    commissions: Math.round(num(steps.commissions.total) * 100),
  };
}
