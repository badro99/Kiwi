/* Supermarché · le retour au comptoir.
 *
 * Une boutique émet un avoir ; un supermarché rend l'argent, ou donne le même
 * article en bon état. Trois règles :
 *
 *   · l'argent ne sort qu'une fois écrit au serveur (/api/sale/refund), avec
 *     l'accord signé d'un responsable et dans le moyen qui a payé le ticket.
 *     Sans réseau, rien ne sort et la caisse le dit ;
 *   · « Périmé » et « Abîmé » ne reviennent jamais en rayon : l'article passe en
 *     perte. Les autres motifs le remettent en stock ;
 *   · un article « Non repris » (market-form.js) se voit sur le ticket. Le
 *     responsable reste libre : c'est lui qui donne l'accord.
 *
 * Ce que CE tiroir a rendu est gardé ici, à part du registre partagé des
 * retours : une relecture du serveur ne doit jamais changer un tiroir. */
import '../refund-split.js?v=2';
import { noReturn } from '../market-form.js?v=121';
import { basePid } from './by-weight.js?v=8';

const tr = (s) => (globalThis.window?.KiwiCaisseLang ? window.KiwiCaisseLang.tr(s) : s);
const KEY = 'kiwi:mkRefunds';
const SRV = { 'espèces': 'cash', carte: 'card', virement: 'transfer', 'chèque': 'cheque' };
const FR = { cash: 'espèces', card: 'carte', transfer: 'virement', cheque: 'chèque' };
const OUT = { cash: 'En espèces', card: 'Sur la carte, au terminal', transfer: 'Par virement', cheque: 'Par chèque' };
const FIELD = { cash: 'cash', card: 'card', transfer: 'transfer', cheque: 'cheque' };
export const LOST = ['Périmé', 'Abîmé'];
export const MARKET_REASONS = ['Périmé', 'Abîmé', 'Erreur d\'achat', 'Changement d\'avis'];
export const isLost = (why) => LOST.includes(why);

/* ───────────── le registre de ce tiroir ───────────── */
function readMine(slug) {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && d.m === slug && Array.isArray(d.list) ? d.list : []; } catch (_) { return []; }
}
function keepMine(slug, row) {
  const list = readMine(slug).filter((r) => r.id !== row.id);
  list.unshift(row);
  try { localStorage.setItem(KEY, JSON.stringify({ m: slug, list: list.slice(0, 400) })); } catch (_) { /* le serveur a l'écriture ; le tiroir le dira à la clôture */ }
}
/* Les remboursements partis dont la réponse n'est pas revenue. Gardés AVANT
   l'envoi : si le réseau coupe, le serveur a peut-être écrit, et rien ne le
   disait plus à la caisse. `attempt` est la signature de CETTE tentative. */
const WAIT = 'kiwi:mkRefundWait';
export function waitingRefunds(slug) {
  try { const d = JSON.parse(localStorage.getItem(WAIT) || 'null'); return d && d.m === slug && Array.isArray(d.list) ? d.list : []; } catch (_) { return []; }
}
function setWaiting(slug, id, row) {
  const list = waitingRefunds(slug).filter((r) => r.id !== id);
  if (row) list.unshift(row);
  try { localStorage.setItem(WAIT, JSON.stringify({ m: slug, list: list.slice(0, 50) })); } catch (_) {}
}
/* Le serveur dit ce qui a déjà été rendu, article par article : une vente relue
   n'en savait rien. `wire(ln, 1)` → { itemId, qty } d'une pièce de la ligne. */
export function applyRefunded(sale, refunded, wire, returnedOf, mark) {
  (refunded || []).forEach((r) => {
    const mine = (sale.lines || []).map((ln) => ({ ln, w: wire(ln, 1) })).filter((x) => x.w.itemId === r.i && x.w.qty > 0);
    let left = Number(r.q) - mine.reduce((n, x) => n + returnedOf(x.ln) * x.w.qty, 0);
    const near = (x) => Math.abs(x.w.qty * (x.ln.qty - returnedOf(x.ln)) - left);
    mine.sort((a, b) => near(a) - near(b)).forEach((x) => {
      const n = Math.min(x.ln.qty - returnedOf(x.ln), Math.floor(left / x.w.qty + 0.001));
      if (n > 0) { mark(x.ln, n); left -= n * x.w.qty; }
    });
  });
}
/* Les remboursements connus : ceux d'ici (`here`), puis ceux des autres caisses,
   lus dans le registre partagé des retours. */
export function refundRows(log, slug) {
  const mine = readMine(slug), known = new Set(mine.map((r) => r.id));
  return mine.map((r) => ({ ...r, here: true })).concat((log || [])
    .filter((r) => r && r.refund && r.refund.id && !known.has(r.refund.id))
    .map((r) => ({ id: r.refund.id, ts: +r.ts, method: r.refund.method, cents: +r.refund.cents || 0, saleRef: r.saleRef, by: r.actor, here: false })))
    .filter((r) => r.cents > 0 && FIELD[r.method]);
}
/* Les totaux du service, nets de ce qui a été rendu. Sans remboursement, `t`
   n'est pas touché : une boutique ne voit aucune différence. */
export function refundTotals(t, rows, inDay, inService) {
  const day = rows.filter((r) => inDay(r.ts)); if (!day.length) return t;
  t.refunds = 0; t.refundsN = day.length; t.refundCash = 0;
  day.forEach((r) => {
    const v = r.cents / 100;
    t[FIELD[r.method]] -= v; t.moneyIn -= v; t.refunds += v;
    if (r.method === 'cash') { t.refundCash += v; if (r.here && inService(r.ts)) t.cashHere -= v; }
    if (r.method === 'card' && r.here) t.cardHere -= v;
  });
  ['refunds', 'refundCash'].forEach((k) => { t[k] = Math.round(t[k] * 100) / 100; });
  return t;
}
/* Les mêmes, pour le rapport (day-report.js) et pour le rapprochement du Z. */
export const refundReportRows = (rows, inDay) => rows.filter((r) => inDay(r.ts)).map((r) => ({ id: r.id, ts: r.ts, amount: -r.cents / 100, method: r.method,
  kind: 'refund', label: 'Remboursement', ref: 'REM-' + (r.saleRef || ''), cashier: r.by || '', lines: null, ...(r.here ? {} : { otherTill: true }) }));
export const refundJournal = (rows, inDay) => rows.filter((r) => inDay(r.ts)).map((r) => ({ id: r.id, origin: true, time: new Date(r.ts), amount: -r.cents / 100, method: r.method, kind: 'refund' }));
/* Le journal du Z (bqZJournal, le même code qu'à la Maison) plus l'argent rendu ici. */
export const withRefunds = (journal, log, slug, inDay) => (journal ? journal.concat(refundJournal(refundRows(log, slug), inDay)) : journal);
export const refundedSum = (rows, inDay) => rows.reduce((n, r) => n + (inDay(r.ts) ? r.cents : 0), 0) / 100;

/* ───────────── les règles, sans écran ───────────── */
/* L'identifiant d'un remboursement ne dépend que de ce qui est rendu : un double
   appui, ou une réponse perdue puis redemandée, retombe sur la même écriture. */
export function refundIdFor(originalId, lines, quantities, returnedOf, cents) {
  const what = Array.from(quantities.entries()).sort((a, b) => a[0] - b[0]).map(([i, q]) => i + '-' + (returnedOf(lines[i]) + q)).join('_') + ':' + cents;
  let a = 2166136261, b = 5381;
  for (let i = 0; i < what.length; i++) { a = Math.imul(a ^ what.charCodeAt(i), 16777619); b = (Math.imul(b, 33) + what.charCodeAt(i)) | 0; }
  return 'rb-' + String(originalId).replace(/[^A-Za-z0-9:_-]/g, '').slice(-45) + '-' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
/* L'argent reçu sur ce ticket, par moyen, et ses avoirs. Un ticket porté sur le
   compte du client n'a rien reçu : il se corrige par un avoir, pas par la caisse. */
export function moneyOf(sale) {
  const parts = Array.isArray(sale && sale.parts) ? sale.parts : [], by = {};
  parts.forEach((p) => { const k = p && SRV[p.m]; if (k && +p.amount > 0) by[k] = (by[k] || 0) + Math.round(+p.amount * 100); });
  if (!parts.length && sale) {
    const word = Object.keys(SRV).find((k) => String(sale.methods || '').includes(k));
    if (word) by[SRV[word]] = Math.round((Number.isFinite(+sale.received) ? +sale.received : +sale.total || 0) * 100);
  }
  const credits = globalThis.KiwiRefundSplit.creditsFromParts(parts);
  return { by, cents: Object.values(by).reduce((a, b) => a + b, 0), credits, creditCents: credits.reduce((a, c) => a + c.cents, 0) };
}
export const canRefund = (sale) => { const m = moneyOf(sale); return m.cents + m.creditCents > 0; };
export const payoutOf = (sale) => { const by = moneyOf(sale).by; return ['cash', 'card', 'transfer', 'cheque'].find((k) => by[k] > 0) || 'cash'; };
export function planRefund(sale, amountCents, method) {
  const m = moneyOf(sale);
  return globalThis.KiwiRefundSplit.preview({ moneyCents: m.cents, credits: m.credits, method, previousCents: Number(sale.refundedCents) || 0, amountCents });
}

/* ───────────── l'écran ─────────────
   d : { esc, fmtMAD, icons, toast, state, P(), findSale, slug, demo, ensureOriginal(sale), paid(sale, ln, qty), returnedOf(ln), pickedQty,
         markReturned(ln, qty, note), stock(ln, qty, ref, why), persistDay, recordReturn, refreshOps, refreshAvoirs, client(sale), loyaltyBack,
         render, print, kick, late(sale), by() } */
export function marketReturns(d) {
  const product = (ln) => d.P()[basePid(ln.pid)] || d.P()[ln.pid] || null;
  const kept = (ln) => noReturn(product(ln));   // « Non repris »
  const picksOf = (ret, sale) => new Map(Array.from(ret.picks).map((i) => [i, d.pickedQty(ret, i, sale.lines[i])]));
  /* Un ticket relu arrondit chaque prix unitaire : rendre tout pouvait demander
     un centime de plus que le payé. Un centime par pièce au plus se retire. */
  const sumOf = (sale, q) => {
    const cents = Math.round(Array.from(q).reduce((n, [i, k]) => n + d.paid(sale, sale.lines[i], k), 0) * 100);
    const over = cents > 0 && canRefund(sale) ? planRefund(sale, cents, payoutOf(sale)).leftCents : 0, pieces = Array.from(q).reduce((n, [, k]) => n + k, 0);
    return over > 0 && over <= pieces ? cents - over : cents;
  };

  function badge(ln) { return kept(ln) ? `<span class="bq-pill warn">${d.esc(tr('Non repris'))}</span>` : ''; }

  function bar(sale, ret) {
    const { esc, fmtMAD } = d, q = picksOf(ret, sale), cents = sumOf(sale, q);
    const how = ret.payout && moneyOf(sale).by[ret.payout] ? ret.payout : payoutOf(sale);
    const ways = Object.keys(moneyOf(sale).by), plan = planRefund(sale, cents, how);
    const refused = Array.from(q.keys()).some((i) => kept(sale.lines[i])), busy = !!d.state.retBusy;
    const back = (plan.allocations || []).filter((a) => a.method === 'credit').map((a) => `${tr('Avoir')} ${a.code || a.creditId || ''} · ${fmtMAD(a.amountCents / 100)}`);
    const say = [canRefund(sale) && plan.leftCents > 0 ? tr('Une partie de ce ticket est sur le compte du client : il se corrige par un avoir.') : '', ret.motif ? tr(isLost(ret.motif) ? 'L’article part en perte, il ne revient pas en rayon.' : 'L’article revient en stock.') : '',
      refused ? tr('Article non repris d’habitude. Le responsable décide.') : '',
      cents > 0 && !plan.leftCents && plan.moneyCents > 0 ? `${tr(OUT[how])} · ${fmtMAD(plan.moneyCents / 100)}` : '', ...back].filter(Boolean);
    return `<div class="bq-ret-bar">
        <div class="bq-ret-bar-lbl">${esc(tr('Motif du retour'))}</div>
        <div class="bq-chips">${MARKET_REASONS.map((m) => `<button class="bq-chip ${ret.motif === m ? 'on' : ''}" type="button" data-bq-motif="${esc(m)}">${esc(tr(m))}</button>`).join('')}</div>
        ${ways.length > 1 ? `<div class="bq-ret-bar-lbl">${esc(tr('Rendre'))}</div><div class="bq-chips">${ways.map((w) => `<button class="bq-chip ${w === how ? 'on' : ''}" type="button" data-mk-payout="${w}">${esc(tr(OUT[w]))}</button>`).join('')}</div>` : ''}
        ${say.map((x) => `<p class="mk-ret-say">${esc(x)}</p>`).join('')}
        <div class="bq-ret-actions">
          ${isLost(ret.motif) ? `<button class="bq-btn secondary" type="button" data-mk-swap ${busy ? 'disabled' : ''}><i data-icon="swap_horiz"></i>${esc(tr('Donner le même, en bon état'))}</button>` : ''}
          ${canRefund(sale) && !(plan.leftCents > 0) ? `<button class="bq-btn primary" type="button" data-mk-refund ${busy || !cents ? 'disabled' : ''}><i data-icon="payments"></i>${esc(busy ? tr('Un instant…') : tr('Rendre l’argent'))}${busy ? '' : ' · ' + fmtMAD(cents / 100)}</button>`
      : `<button class="bq-btn primary" type="button" data-bq-do-avoir><i data-icon="confirmation_number"></i>${esc(tr('Avoir sur le compte'))} · ${fmtMAD(cents / 100)}</button>`}
        </div>
      </div>`;
  }

  /* En haut de la page : ce qui est parti sans réponse, à reprendre avant tout. */
  function unfinished() {
    if (d.demo || d.state.retBusy) return '';
    return waitingRefunds(d.slug()).map((w) => `<div class="bq-ret-bar" style="margin-top:14px;"><div class="bq-ret-bar-lbl">${d.esc(tr('Remboursement à reprendre'))} · ticket ${d.esc(w.saleId)}</div>
        <p class="mk-ret-say">${d.fmtMAD(w.cents / 100)} · ${d.esc(tr('La réponse du serveur n’est pas arrivée. Reprenez-le avant de rendre l’argent.'))}</p>
        <div class="bq-ret-actions"><button class="bq-btn primary" type="button" data-mk-resume="${d.esc(w.id)}"><i data-icon="refresh"></i>${d.esc(tr('Reprendre'))}</button></div></div>`).join('');
  }
  function resume(id) {
    const w = waitingRefunds(d.slug()).find((r) => r.id === id), sale = w && d.findSale(w.saleId);
    if (!w || d.state.retBusy) return;
    if (!sale) { d.toast(tr('Ouvrez d’abord la journée de ce ticket'), 5200, 'warn'); return; }
    d.state.ret = { saleId: w.saleId, picks: new Set(w.picks.map((p) => p[0])), quantities: new Map(w.picks), motif: w.why, payout: w.method };
    refund();
  }

  /* Vrai quand le geste est le nôtre. */
  function click(e) {
    const s = d.state, way = e.target.closest('[data-mk-payout]');
    if (way && s.ret) { s.ret.payout = way.dataset.mkPayout; d.render(); return true; }
    const again = e.target.closest('[data-mk-resume]'); if (again) { resume(again.dataset.mkResume); return true; }
    if (e.target.closest('[data-mk-refund]')) { refund(); return true; }
    if (e.target.closest('[data-mk-swap]')) { swap(); return true; }
    return false;
  }

  /* Le sort de l'article rendu. En perte : la pièce rentre puis sort en casse,
     les deux lignes restent au journal des mouvements, le stock ne bouge pas. */
  function settle(sale, q, lost, note) {
    let missing = 0;
    q.forEach((n, i) => {
      const ln = sale.lines[i], back = d.stock(ln, n, sale.id, 'retour');
      if (lost && back) d.stock(ln, -n, sale.id, 'casse');
      d.markReturned(ln, n, back ? note : `${note} · ${tr('stock à rapprocher')}`);
      if (!back) missing += n;
    });
    d.persistDay();
    if (missing) d.toast(tr('Retour enregistré, stock à rapprocher'), 5200, 'warn');
  }

  /* Le même article contre l'abîmé : pas d'argent, une pièce de moins en stock. */
  function swap() {
    const ret = d.state.ret, sale = ret && d.findSale(ret.saleId);
    if (!sale || d.state.retBusy) return;
    const q = picksOf(ret, sale), why = ret.motif;
    const go = () => {
      let ok = true;
      q.forEach((n, i) => { const ln = sale.lines[i]; if (!d.stock(ln, -n, sale.id, 'casse')) ok = false; d.markReturned(ln, n, `${tr('échangé')} (${tr(why).toLowerCase()})`); });
      d.recordReturn(sale, Array.from(q.keys()), 0, why, 'echange', '', q);
      d.state.ret = null; d.persistDay(); d.refreshOps(); d.render();
      if (ok) d.toast(tr('Échange enregistré'), 3600, 'success', tr('L’article rendu est compté en perte.'));
      else d.toast(tr('Échange enregistré'), 3600, 'warn', tr('Le stock est à rapprocher.'));
    };
    if ((d.late(sale) || Array.from(q.keys()).some((i) => kept(sale.lines[i]))) && typeof window.requireManager === 'function') {
      window.requireManager(`${tr('Échange')} · ticket ${sale.id}`, go);
    } else go();
  }

  const refusal = (code) => ({
    'already-refunded': 'Cet article a déjà été remboursé sur ce ticket. Rien ne sort de la caisse.',
    'refund-waiting': 'Un remboursement de ce ticket attend encore sa réponse. Reprenez-le d’abord, en haut de la page.',
    'refund-exceeds-sale': 'Ce ticket a déjà été remboursé. Rien ne sort de la caisse.',
    'bad-refund-method': 'Ce ticket n’a pas été payé par ce moyen. Choisissez celui du paiement.',
    'sale-not-found': 'La vente n’est pas encore au serveur. Réessayez dans un instant.',
    'manager-required': 'L’accord d’un responsable est nécessaire. Rien ne sort de la caisse.',
    'gift-card-cancel': 'Une carte cadeau s’annule depuis sa vente.',
  }[code] || 'Pas de réponse du serveur. Ne rendez rien, réessayez dans un instant.');
  const stop = (code) => d.toast(tr('Remboursement non fait'), 6000, 'danger', tr(refusal(code)));

  async function refund() {
    const s = d.state, ret = s.ret, sale = ret && d.findSale(ret.saleId);
    if (!sale || s.retBusy) return;
    if (sale.kind === 'acompte') { d.toast(tr('Retour suspendu sur un acompte')); return; }
    if (typeof window.requireManager !== 'function') { d.toast(tr('Autorisation responsable indisponible'), 5200, 'danger'); return; }
    const q = picksOf(ret, sale), cents = sumOf(sale, q), why = ret.motif || 'Non précisé', lost = isLost(why);
    const method = ret.payout && moneyOf(sale).by[ret.payout] ? ret.payout : payoutOf(sale);
    if (!(cents > 0)) return;
    const busy = (on) => { s.retBusy = on; d.render(); };
    busy(true);
    let original;
    try { original = d.demo ? sale.id : (sale.remote && sale.serverId) || await d.ensureOriginal(sale); } catch (e) { busy(false); stop(e && e.code === 'sale-unavailable' ? 'sale-not-found' : ''); return; }
    const id = refundIdFor(original, sale.lines, q, d.returnedOf, cents), sum = d.fmtMAD(cents / 100);
    s.retBusy = false; d.render();
    if (!d.demo && waitingRefunds(d.slug()).some((w) => w.saleId === sale.id && w.id !== id)) { stop('refund-waiting'); return; }
    if (window.KiwiAuthAct) window.KiwiAuthAct({ kind: 'refund', key: 'act.refund', args: { amount: sum } });
    window.requireManager(`${tr('Remboursement')} ${sum} · ticket ${sale.id}`, async (manager) => {
      if (s.retBusy) return;
      busy(true);
      const slug = d.slug(), was = waitingRefunds(slug).find((w) => w.id === id && !readMine(slug).some((r) => r.id === id));
      const attempt = was ? was.attempt : 'at-' + (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
      try {
        let out = [{ method, amountCents: cents }];
        if (!d.demo) {
          setWaiting(slug, id, { id, attempt, saleId: sale.id, cents, method, why: ret.motif || '', picks: Array.from(q), ts: d.now() });
          const res = await fetch('/api/sale/refund', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ merchant: slug, id, attempt, originalSaleId: original, amountCents: cents, refundMethod: method, ref: `REM-${sale.id}`, reason: why, approval: manager && manager.approval,
              items: Array.from(q).map(([i, n]) => { const w = d.wire(sale.lines[i], n), p = d.P()[w.itemId]; return { i: w.itemId, n: w.name || sale.lines[i].name || (p && p.name) || 'Article', q: w.qty }; }) }) });
          const data = await res.json().catch(() => null);
          const other = !!data && data.ok && data.attempt !== attempt, code = other ? 'already-refunded' : (data && data.error) || '';
          if (!res.ok || !data || code) {
            /* Refusé pour de bon : rien n'a été écrit à notre nom. Une tentative
               reprise, elle, reste à l'écran tant que le serveur n'a pas tranché. */
            if (code && res.status < 500 && (!was || code === 'already-refunded' || code === 'refund-exceeds-sale')) setWaiting(slug, id, null);
            if (data && Array.isArray(data.refunded)) {
              applyRefunded(sale, data.refunded, d.wire, d.returnedOf, (ln, n) => d.markReturned(ln, n, tr('remboursé')));
              if (data.refundedCents > 0) sale.refundedCents = data.refundedCents;
              s.ret = null; d.persistDay();
            }
            const e = new Error('refund'); e.code = code; throw e;
          }
          if (Array.isArray(data.allocations) && data.allocations.length) out = data.allocations;
        }
        const money = out.filter((a) => FR[a.method] && a.amountCents > 0), moneyCents = money.reduce((n, a) => n + a.amountCents, 0);
        const by = d.by();
        /* Le tiroir d'abord : tout ce qui suit peut se rejouer, pas lui. */
        if (moneyCents) keepMine(slug, { id, ts: d.now(), method, cents: moneyCents, saleRef: sale.id, by });
        setWaiting(slug, id, null);
        /* Lu avant de marquer les lignes : après, « payé » compte ce qui reste. */
        const lines = Array.from(q).map(([i, n]) => { const ln = sale.lines[i], p = d.P()[ln.pid]; return { qty: n, name: ln.name || (p && p.name) || 'Article', amount: d.paid(sale, ln, n), ref: ln.pid }; });
        sale.refundedCents = (Number(sale.refundedCents) || 0) + cents;
        settle(sale, q, lost, `${tr('remboursé')} (${tr(why).toLowerCase()})`);
        d.recordReturn(sale, Array.from(q.keys()), cents / 100, why, 'refund', id, q, moneyCents ? { refund: { id, method, cents: moneyCents } } : {});
        d.loyaltyBack(sale, cents / 100, id, lines);
        if (out.some((a) => a.method === 'credit')) d.refreshAvoirs();
        s.ret = null; s.retBusy = false; d.refreshOps(); d.render();
        const parts = out.filter((a) => a.amountCents > 0).map((a) => (FR[a.method] ? { m: FR[a.method], amount: a.amountCents / 100 } : { m: 'avoir', code: a.code || a.creditId || '', amount: a.amountCents / 100 }));
        d.kick(parts);
        const slip = d.print({ kind: 'refund', of: sale.id, reason: tr(why), queueId: 'refund:' + id, ref: `REM-${sale.id}`, title: 'Remboursement', amount: cents / 100, lines, customer: d.client(sale) }, parts, { auto: true });
        if (slip === false) d.toast(tr('Ticket non imprimé · aucune imprimante'), 4000, 'warn');
        d.toast(tr('Argent à rendre'), 6000, 'success', parts.map((p) => `${d.fmtMAD(p.amount)} · ${tr(p.m === 'avoir' ? 'Avoir' : OUT[SRV[p.m]])}`).join(', '));
      } catch (e) { s.retBusy = false; d.render(); stop(e && e.code); }
    }, { kind: 'refund', refundId: id, originalSaleId: original, amountCents: cents, refundMethod: method, windowOverride: d.late(sale) }, { needsServer: !d.demo });
  }
  return { badge, bar, click, kept, unfinished };
}
