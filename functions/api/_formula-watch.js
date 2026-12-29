// Plate choices of a paid sale, checked against the kitchen order.
//
// A formula line on a receipt ("Prépare ton Plat") carries its choices in `fc`
// (pasta, sauce, protein). The kitchen order behind the sale holds the same
// plates as `formula` lines followed by their `formula-part` lines, tied by
// formulaUid. On 5 December 2026 at Pasta Corner (ticket #94) a reopened
// takeaway gave three plates one formulaUid: the receipt put every choice
// under the first plate and stock left the wrong ingredients. Ticket #123
// (29 November) swapped two sauces between two plates. Nothing on the server
// noticed.
//
// Paid money is never refused here. A sale whose plates disagree with its
// order is booked as sent, recorded once in sale_audit ('formula-flag', via
// recordSaleFlag in _sale-truth.js) and raised as one operator task per sale,
// with a mail to the team (SUPPORT_ALERT_EMAIL) when MAIL_WEBHOOK is set.
//
// The rule: each plate of the sale, as the set of its choice names, is matched
// to one plate of the order. A sale is flagged when it carries a plate the
// order never had AND the order has a plate the sale lost. Measured on 21 days
// of production sales before it shipped (341 sales with plates): #53, #94,
// #96 and #123 flagged, all four the reopen mix-up. A plate added at the till
// while paying (#12, #50) and a partial payment of a table stay quiet. A split
// bill shares plates out by amount, so it is not compared.

import { sendMail } from '../auth/_lib.js';
import { alertRecipients } from './_support-triage.js';

const ACTOR = 'system:formula-watch';
const ORDER_ID = /sale-(ord-[a-z0-9]+-[a-z0-9]+)/i;

/* Le reçu écrit les options d'un plat de combo dans son nom (« Penne (Poulet) »),
 * la commande les range à part : on compare le nom du plat seul. */
const plateKey = (parts) => parts.map((p) => String((p && (p.n ?? p.name)) || '').split(' (')[0].trim().toLowerCase()).sort().join('|');

/* The order's plates: each `formula` line with the parts that share its uid. */
export function orderPlates(lines) {
  const by = new Map();
  for (const l of lines) if (l && l.kind === 'formula' && l.formulaUid) by.set(String(l.formulaUid), []);
  for (const l of lines) if (l && l.kind === 'formula-part' && by.has(String(l.formulaUid))) by.get(String(l.formulaUid)).push(l);
  return [...by.values()].filter((parts) => parts.length);
}

function doubled(fc) {
  const n = fc.length;
  if (n < 2 || n % 2) return false;
  return plateKey(fc.slice(0, n / 2)) === plateKey(fc.slice(n / 2)) && fc.slice(0, n / 2).every((c, i) => String(c.n) === String(fc[n / 2 + i].n));
}

async function linkedOrders(env, merchant, saleId, ctx) {
  const m = ORDER_ID.exec(String(saleId || ''));
  if (m) {
    const r = await env.DB.prepare('SELECT lines FROM orders WHERE merchant = ? AND id = ?').bind(merchant, m[1]).all();
    return (r && r.results) || [];
  }
  if (ctx && ctx.sessionId) {
    const r = await env.DB.prepare(`SELECT lines FROM orders WHERE merchant = ? AND session_id = ? AND status <> 'rejected'`)
      .bind(merchant, String(ctx.sessionId)).all();
    return (r && r.results) || [];
  }
  return [];
}

/* [{code, detail}] for the sale, [] when its plates are consistent or there is
 * nothing to compare. Never throws. */
export async function formulaFlags(env, merchant, saleId, linesText, ctx = {}) {
  try {
    if (!linesText || ctx.split) return [];
    const lines = JSON.parse(linesText);
    if (!Array.isArray(lines)) return [];
    const plates = lines.filter((l) => l && Array.isArray(l.fc) && l.fc.length);
    if (!plates.length) return [];
    const flags = [];
    const orders = await linkedOrders(env, merchant, saleId, ctx);
    const want = orders.flatMap((o) => { try { return orderPlates(JSON.parse(o.lines || '[]')); } catch (_) { return []; } });
    /* Un combo pour deux peut porter deux fois les mêmes plats : écrit pareil sur la commande, ce n'est pas un doublon. */
    const asked = new Set(want.map(plateKey));
    const twice = plates.filter((l) => (Number(l.q) || 1) === 1 && doubled(l.fc) && !asked.has(plateKey(l.fc)));
    if (twice.length) flags.push({ code: 'formula-doubled', detail: { plates: twice.map((l) => l.fc.map((c) => c.n).join(' / ')) } });
    if (want.length) {
      const pool = want.map(plateKey);
      const extra = plates.filter((l) => { const i = pool.indexOf(plateKey(l.fc)); if (i < 0) return true; pool.splice(i, 1); return false; });
      /* `pool` now holds the ordered plates the sale did not carry. A plate
       * added at the till while paying is extra with nothing missing; a part
       * payment misses plates with nothing extra. A mix does both. */
      if (extra.length && pool.length) flags.unshift({ code: 'formula-mismatch', detail: {
        sold: extra.map((l) => l.fc.map((c) => c.n).join(' / ')),
        ordered: want.map((parts) => parts.map((p) => p.n ?? p.name).join(' / ')),
      } });
    }
    return flags;
  } catch (_) {
    return [];
  }
}

function uuid() {
  return (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/* One operator task per flagged sale (signal formula:<saleId>), a mail on
 * creation. Best effort: the sale is already booked. */
export async function raiseFormulaIncident(env, merchant, saleId, flags, row = {}, t = Date.now()) {
  if (!env || !env.DB || !merchant || !flags || !flags.length) return 'none';
  const f = flags[0];
  const title = 'Plats mélangés sur un ticket · ' + merchant + (row.ref ? ' · #' + row.ref : '');
  const lines = f.code === 'formula-mismatch'
    ? ['Le ticket a encaissé des plats que la commande cuisine n’avait pas.', 'Vendu : ' + f.detail.sold.join(' + '), 'Commandé : ' + f.detail.ordered.join(' + ')]
    : ['Les choix d’un plat sont écrits deux fois : ' + f.detail.plates.join(' + ')];
  const detail = [...lines, 'Vente ' + saleId + ', ' + Math.round((Number(row.amountCents) || 0) / 100) + ' MAD. La vente est comptée ; le stock et le reçu suivent ces choix, à corriger avec le commerçant.'].join('\n').slice(0, 2000);
  try {
    const id = 'fw_' + uuid().replace(/-/g, '').slice(0, 24);
    const mutation = uuid();
    const res = await env.DB.prepare(
      `INSERT INTO operator_tasks (id, merchant, signal_key, title, detail, priority, source_ts, mutation_id, created_ts, updated_ts, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`
    ).bind(id, merchant, 'formula:' + saleId, title, detail, 1, t, mutation, t, t, ACTOR).run();
    if (!res || !res.meta || !res.meta.changes) return 'quiet';
    await env.DB.prepare(
      `INSERT INTO operator_task_events (id, task_id, merchant, actor_id, actor, action, detail, ts) VALUES (?, ?, ?, ?, ?, 'created', ?, ?)`
    ).bind(mutation, id, merchant, ACTOR, 'Veille des plats', title, t).run();
    const to = alertRecipients(env);
    if (to.length && env.MAIL_WEBHOOK) {
      try { await Promise.all(to.map((address) => sendMail(env, { to: address, subject: '[PLATS] ' + title, text: detail + '\n\nÀ suivre dans la console Kiwi, file des tâches (' + merchant + ').' }, 6000))); } catch (_) {}
    }
    return 'created';
  } catch (_) {
    return 'failed';
  }
}
