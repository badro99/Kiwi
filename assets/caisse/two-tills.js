/* Owner: caisse · deux caisses sur une table (r22, décision du propriétaire du
 * 6 décembre 2026 : « yes », fusionner les bons de l'autre caisse et connaître
 * les parts payées ailleurs).
 * Exposes the classic global function declarations below.
 * Requires caisse-app.js shared lexical state (phoneSeats, journal, orders,
 * tableOrders, opTickets, kdsOrders) and the floor/held-sales declarations
 * (tableKey, tableHasOpenSplit). No startup effects.
 *
 * 1 · THE OTHER TILL'S TICKET JOINS THE BILL.
 * canRecoverCaisseTable (caisse-kitchen/orderpro-ingest.js) refused every
 * cashier ticket while this till held lines of its own on the table: matched
 * by product and price alone, our own ticket coming back from the queue could
 * not be told from a real one. So till B's bill missed till A's dishes. Line
 * ids settle it. Every line a till sends carries its own random uid, kept by
 * the server (send-from-floor.js relayLinesFromCaisse, _queue-create.js). A
 * ticket this till sent is recorded with its lines (`relayLines`), and its
 * uids are on our bill; a ticket from the other till has uids we never held.
 * Only that one, whole and with every line identified, joins the bill, as
 * marked lines (attachOrderProTable, idempotent by marker). Anything
 * ambiguous (a line without uid, one uid ours and another not) keeps the
 * old refusal.
 *
 * 2 · A SHARE PAID ON THE OTHER TILL LEAVES THIS BILL.
 * Till A takes a share of the bill; till B still
 * showed the whole bill and offered to charge it again. The queue poll now
 * tells every till what was already collected on an open visit without
 * settling a ticket (`creditCents`, functions/api/_visit-cover.js: the visit's
 * unvoided sales less the tickets stamped paid), the figure the waiter app
 * already subtracts (serveur-app.js serviceVisitCredit). This till subtracts
 * the part it did not collect itself: its own sales of the visit are already
 * on its bill or in its own split. While this till runs a split of its own the
 * split decides what is due, as before.
 *
 * 3 · WHAT THE QUEUE DID NOT HEAR.
 * « Commencer », « Prêt », « Remettre » and the paid stamp were each said once:
 * a network cut at that second lost them for good (a guest never told, a paid
 * order « en cours » on the other till for the whole service). The gesture is
 * written on the ticket first (`untold`, saved with the shift), said, and struck
 * off once the server has answered; every poll says again what is left. */

    /* True when the cashier ticket `o` for table `id` is wholly another till's. */
    function foreignCaisseTicket(o, id) {
      if (!o || o.channel !== 'caisse' || !Array.isArray(o.lines) || !o.lines.length) return false;
      if (!o.lines.every(l => l && l.uid)) return false;
      const mine = opTickets.get(o.id) || kdsOrders.find(t => t && t.opId === o.id);
      if (mine && Array.isArray(mine.relayLines)) return false;
      /* A promotion stamps the server copy `uid~promo` (_guest-pricing.js). */
      const base = (u) => String(u || '').split('~')[0];
      const own = String(o.id) + ':';
      const held = new Set([...(tableOrders[id] || []), ...(orders[id] || [])]
        .filter(l => l && !String(l.orderProLine || '').startsWith(own))
        .flatMap(l => [base(l.uid), base(l.canonicalUid)]).filter(Boolean));
      return !o.lines.some(l => held.has(base(l.uid)));
    }

    /* Centimes THIS till collected on a visit. Same measure as the server: the
       gross of a discounted sale, else its amount (the tip is apart,
       record-sale.js). Sent with the visit's close, so the server settles only
       the orders this money covers even when the close overtakes the last
       share on the network (functions/api/_visit-cover.js, declaredCents). */
    function visitCollectedHere(visit) {
      const key = String(visit || '');
      if (!key) return 0;
      return (Array.isArray(journal) ? journal : []).reduce((sum, row) => sum
        + (row && !row.voided && String(row.session || '') === key
          ? (row.grossAmountCents != null ? Math.round(Number(row.grossAmountCents) || 0) : Math.round((Number(row.amount) || 0) * 100))
          : 0), 0);
    }

    /* Centimes collected on this table's visit by another device. */
    function visitPaidElsewhere(id) {
      const seat = id != null && typeof phoneSeats !== 'undefined' ? phoneSeats.get(tableKey(id)) : null;
      const credit = Math.max(0, Math.round(Number(seat && seat.creditCents) || 0));
      if (!credit || !seat.session) return 0;
      if (typeof tableHasOpenSplit === 'function' && tableHasOpenSplit(id)) return 0;
      return Math.max(0, credit - visitCollectedHere(seat.session));
    }

    /* Qui tient la table : cette caisse (son terminal) et la personne en poste.
       `cashierName` n'existait pas ici : toutes les caisses signaient « Caisse »
       et deux postes ne se voyaient jamais sur la même table. */
    function tableLockSelf() {
      let terminal = '';
      try { terminal = String(localStorage.getItem('kiwi:caisse:terminal-id:v1') || '').trim(); } catch (_) {}
      return { actor: (currentCashier && currentCashier.name) || 'Caisse', actorId: terminal ? ('till:' + terminal).slice(0, 64) : '' };
    }

    /* The 2027 bill: one row « Réglé sur un autre appareil », the total less it. */
    function tillKitPaidElsewhere(b, id) {
      if (!b || b.split) return b;
      const cents = visitPaidElsewhere(id);
      if (!cents) return b;
      b.split = { label: kkt('bill.paid_elsewhere'), amount: -money(cents / 100) };
      b.total = money(Math.max(0, Number(b.total) - cents / 100));
      return b;
    }

    /* 3 · EACH TILL IS ITS OWN (owner, 30 Dec 2026). /api/feed marks a sale
       another till took (`otherTill`, functions/api/feed.js). The journal keeps
       it for one reader only: the day report filed for the dashboard, which is
       the whole store's. Every list, total, drawer and printed Z of this till
       reads ownJournal() and never shows it. otherTillCashCents is the cash and
       cash tip of those sales, for that same filed report. Waiter-app and
       OrderPro sales, made on no till, stay in every journal, as before. */
    function ownJournal() {
      return (Array.isArray(journal) ? journal : []).filter((e) => e && e.otherTill !== true);
    }
    function otherTillCashCents() {
      const minor = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100);
      return (Array.isArray(journal) ? journal : []).reduce((sum, e) => sum
        + (e && e.otherTill === true && !e.voided && e.method === 'cash' ? minor(e.amount) + minor(e.tip) : 0), 0);
    }
    /* Their card sales went through the other till's terminal, not this one's. */
    function otherTillCard() {
      return (Array.isArray(journal) ? journal : []).reduce((sum, e) => sum
        + (e && e.otherTill === true && !e.voided && e.method === 'card' ? Math.round(((Number(e.amount) || 0) + Number.EPSILON) * 100) : 0), 0) / 100;
    }

/* `served` dit « payé » ou « remis », jamais « à cuire ». L'heure où la cuisine
 * a fini ce bon, 0 si elle n'a rien dit : sans elle, une caisse qui rejoint le
 * service rangeait tout ce qui est parti dans ses bons à préparer, en retard
 * (Amira, 19 déc. 2026). `kitchen_done_ts` vient de _queue-paid-ready.js. */
function kitchenDoneTs(o) {
  if (!o || o.status !== 'served') return 0;
  return Number(o.kitchen_done_ts) || (o.mode === 'table' ? Number(o.served_ts) || Number(o.updated_ts) || 1 : 0);
}
