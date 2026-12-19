// Rapport « Cuisine » : les requêtes (functions/api/reports.js › report=kitchen).
// Le calcul est dans _rules-kitchen-report.js.
//
// Les heures viennent de `order_course` (envoyée, prête, remise), écrites par la
// file de commandes au moment où chaque geste arrive (order/_course.js). Pour
// une commande Glovo, la remise est l'heure où Glovo annonce que le coursier
// l'a prise (`glovo_orders.picked_up_ts`) ; sans annonce, celle de la caisse.
// Une commande refusée ou annulée n'entre pas.
//
// Tout s'additionne dans D1 (docs/ops/CPU.md) : le Worker reçoit des comptes
// par heure, par canal et par minute, jamais les commandes une à une. Seules
// les huit plus lentes reviennent avec leurs plats.

import { hourClock } from './_reports-period.js';
import { KITCHEN_CAP_MS, buildKitchen } from './_rules-kitchen-report.js';

const int = (n) => { const v = Math.round(Number(n)); if (!Number.isSafeInteger(v)) throw new Error('bound'); return String(v); };
const ARR = (x) => `CASE WHEN json_valid(${x}) AND json_type(${x}) = 'array' THEN ${x} ELSE '[]' END`;

/* Le canal d'un bon. La plateforme saisie au comptoir est dans `customer`
   (order/_queue-create.js › cleanDelivery) ; l'API Glovo et les boutiques en
   ligne sont dans `channel`. */
const CHANNEL = `CASE
    WHEN o.mode = 'table' THEN 'surplace'
    WHEN json_valid(o.customer) AND COALESCE(json_extract(o.customer, '$.delivery.id'), '') <> ''
      THEN CASE json_extract(o.customer, '$.delivery.id') WHEN 'livraison' THEN 'delivery' ELSE json_extract(o.customer, '$.delivery.id') END
    WHEN COALESCE(o.channel, '') NOT IN ('', 'kiwi', 'caisse') THEN o.channel
    WHEN o.mode = 'delivery' THEN 'delivery'
    ELSE 'emporter' END`;

export function kitchenBase(sites) {
  const args = [];
  const siteCase = sites.map((s, i) => { args.push(s.merchant); return `WHEN ? THEN ${i}`; }).join(' ');
  for (const s of sites) args.push(s.merchant);
  const min = Math.min(...sites.map((s) => Math.min(s.cur.from, s.prev.from)));
  const max = Math.max(...sites.map((s) => Math.max(s.cur.to, s.prev.to)));
  const pd = sites.map((s, i) => `WHEN site = ${i} AND sent >= ${int(s.cur.from)} AND sent < ${int(s.cur.to)} THEN 'c' `
    + `WHEN site = ${i} AND sent >= ${int(s.prev.from)} AND sent < ${int(s.prev.to)} THEN 'p'`).join(' ');
  const dur = (a, b) => `CASE WHEN ${a} > 0 AND ${b} > ${a} AND ${b} - ${a} <= ${int(KITCHEN_CAP_MS)} THEN ${b} - ${a} END`;
  const sql = `WITH r AS (
    SELECT o.id, o.number, COALESCE(o.table_no, '') AS tb, o.lines, CASE c.merchant ${siteCase} END AS site, ${CHANNEL} AS ch,
      c.sent_ts AS sent, c.ready_ts AS ready, COALESCE(g.picked_up_ts, g.out_ts, c.served_ts) AS gone
    FROM order_course c JOIN orders o ON o.id = c.order_id AND o.merchant = c.merchant
      LEFT JOIN glovo_orders g ON g.kiwi_order_id = o.id AND g.merchant = o.merchant
    WHERE c.merchant IN (${sites.map(() => '?').join(', ')}) AND c.sent_ts >= ${int(min)} AND c.sent_ts < ${int(max)} AND o.status <> 'rejected'
  ), x AS (SELECT r.*, CASE ${pd} END AS pd FROM r), k AS (
    SELECT x.*, ${dur('sent', 'ready')} AS prep,
      /* Un bon oublié puis fermé d'un coup n'a ni préparation ni attente. */
      CASE WHEN ready - sent <= ${int(KITCHEN_CAP_MS)} THEN ${dur('ready', 'gone')} END AS wait,
      /* Payé d'avance, « remis » est l'heure du paiement : la commande finit à « prêt », et sans « prêt » on ne sait pas. */
      ${dur('sent', 'CASE WHEN ready > gone THEN ready WHEN ready IS NULL AND gone - sent < 60000 THEN NULL ELSE gone END')} AS whole,
      CASE WHEN ready - sent > ${int(KITCHEN_CAP_MS)} THEN 1 ELSE 0 END AS stale
    FROM x WHERE pd IS NOT NULL
  )`;
  return { sql, args };
}

const perMinute = (col) => `SELECT pd, ch, CAST(${col} / 60000 AS INTEGER) AS m, COUNT(*) AS n, SUM(${col}) AS s FROM k WHERE ${col} IS NOT NULL GROUP BY pd, ch, m`;
export const KQ = {
  hours: () => 'SELECT pd, site, CAST(sent / 3600000 AS INTEGER) AS h, COUNT(*) AS n, COUNT(prep) AS np, COALESCE(SUM(prep), 0) AS sp FROM k GROUP BY pd, site, h',
  prep: () => perMinute('prep'),
  wait: () => perMinute('wait'),
  channels: () => 'SELECT pd, ch, COUNT(*) AS n, COUNT(whole) AS nt, COALESCE(SUM(whole), 0) AS st, SUM(stale) AS stale FROM k GROUP BY pd, ch',
  /* Le temps d'un plat est celui des commandes où il figure, chaque commande
     comptée une fois. */
  items: () => `SELECT name, COUNT(*) AS n, SUM(prep) AS s FROM (
      SELECT DISTINCT k.id, k.prep, TRIM(COALESCE(json_extract(j.value, '$.name'), '')) AS name
      FROM k, json_each(${ARR('k.lines')}) j WHERE k.pd = 'c' AND k.prep IS NOT NULL AND j.type = 'object'
    ) WHERE name <> '' GROUP BY name HAVING COUNT(*) >= 3 ORDER BY SUM(prep) * 1.0 / COUNT(*) DESC LIMIT 60`,
  slow: () => "SELECT site, number, tb, ch, sent, prep, lines FROM k WHERE pd = 'c' AND prep IS NOT NULL ORDER BY prep DESC, sent DESC LIMIT 8",
};

export async function kitchenReport(env, sites, run, label) {
  const keys = Object.keys(KQ);
  const out = await run(env, kitchenBase(sites), keys.map((k) => KQ[k]()));
  /* Sans les comptes par heure il n'y a pas de rapport : une erreur, pas « aucune commande ». */
  if (out[0].failed) throw new Error('kitchen');
  const rows = Object.fromEntries(keys.map((k, i) => [k, out[i]]));
  const clocks = sites.map((s) => hourClock(s.zone, s.cutoff));
  return buildKitchen(rows, (site, h) => clocks[site](h), label, sites[0].cutoff);
}
