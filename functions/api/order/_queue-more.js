/* Des plats en plus sur un bon à emporter déjà parti (24 déc. 2026).
 *
 * La caisse rouvre une commande pour y ajouter une harira, ou encaisse une
 * commande de téléphone avec un plat de plus. Le plat était sur la note et
 * facturé, mais ni le bon, ni la tablette de la cuisine, ni le serveur ne le
 * voyaient. Il rejoint ici SA commande, sous le même numéro ; ce que la cuisine
 * a déjà pris ne bouge pas.
 *
 *   create: { id, more, mode: 'takeout', lines, keep? }
 *
 *   id     le geste, minté par la caisse. Rejoué (réseau tombé), il rend l'état
 *          de la commande sans rien ajouter ;
 *   more   la commande à compléter ;
 *   lines  les plats en plus, aux prix du comptoir comme tout bon de caisse ;
 *   keep   une commande de téléphone changée au comptoir AVANT la cuisine : ce
 *          qui reste de ses lignes, [{ uid, qty, note? }]. Une ligne non citée
 *          part, sauf si la cuisine l'a déjà prise : elle passe alors par
 *          l'annulation, qui prévient le cuisinier.
 *
 * `keep` retire des plats sans code ni trace : il ne vaut que pour une commande
 * que personne n'a encore acceptée. Acceptée entre-temps (une autre caisse), la
 * cuisine l'a : les plats en plus s'ajoutent, aucun ne part, et la réponse le
 * dit (`uncut`). Un plat se retire alors par l'annulation, au code d'une personne.
 *
 * Chaque ligne garde les gestes déjà appliqués (`adds`), et pas seulement le
 * plat ajouté : annulé entre-temps, il revenait sinon au premier rejeu. */
import { json } from '../../auth/_lib.js';
import { sideStarted, openSides, closeSides } from '../_rules-kitchen-sides.js';
import { uniqueLineIds } from './_line-ids.js';
import { cleanLines, idMintedAt } from './_queue-create.js';
import { MAX_LINES, ORDER_ID, statement, storedOrderLines } from './_queue-shared.js';

/* Le bon d'origine peut être en vol, dans une autre requête de la même seconde.
 * Au-delà, il n'existe pas : un refus qui resterait « à réessayer » bloquerait
 * derrière lui tous les bons de la file de cette caisse. */
const IN_FLIGHT_MS = 2 * 60 * 1000;
const OPEN = new Set(['pending', 'accepted', 'ready', 'served']);
const MAX_ADDS = 12;

const keyOf = (l) => String(l.uid || l.lineId || '');
const units = (l) => Math.max(1, Math.round(Number(l.qty) || 1));
const started = (l) => l.stationAccepted === true || l.stationReady === true || sideStarted(l);
const cents = (lines) => lines.reduce((s, l) => s + Math.round((Number(l.unitPrice) || 0) * 100) * units(l), 0);
const already = (lines, id) => lines.some((l) => l && Array.isArray(l.adds) && l.adds.includes(id));
const stamp = (l, id) => ({ ...l, adds: [...(Array.isArray(l.adds) ? l.adds : []), id].slice(-MAX_ADDS) });

/* Les lignes d'origine que le comptoir garde. Une part de menu suit son menu,
 * dans la même proportion ; une ligne sans identifiant ne peut être visée. */
export function keptLines(lines, keep) {
  const wanted = new Map(keep.filter(Boolean).map((k) => [String(k.uid || ''), k]));
  const menus = new Map();   // formulaUid → [gardés, avant]
  const out = [];
  for (const l of lines) {
    if (!l) continue;
    const had = units(l), menu = l.formulaUid && l.kind === 'formula-part' ? menus.get(l.formulaUid) : null;
    let qty = had, note = String(l.note || '');
    if (menu) qty = menu[0] ? Math.max(1, Math.min(had, Math.round((had * menu[0]) / menu[1]))) : 0;
    else if (keyOf(l) && !started(l) && !(l.kind === 'formula' && lines.some((p) => p && p.formulaUid === l.formulaUid && started(p)))) {
      const k = wanted.get(keyOf(l));
      qty = k ? Math.min(had, Math.max(0, Math.round(Number(k.qty) || 0))) : 0;
      if (k && typeof k.note === 'string') note = k.note.trim().slice(0, 200);
    }
    if (l.kind === 'formula' && l.formulaUid) menus.set(l.formulaUid, [qty, had]);
    if (qty) out.push(qty === had && note === String(l.note || '') ? l : { ...l, qty, note });
  }
  return out;
}

export async function addToTakeaway(env, merchant, c, now) {
  const id = String(c.id || '').trim(), orderId = String(c.more || '').trim();
  if (!ORDER_ID.test(id) || !ORDER_ID.test(orderId) || id === orderId) return json({ error: 'bad-id' }, 400);
  const tooMany = (sent) => json({ error: 'too-many-lines', max: MAX_LINES, sent }, 400);
  const keep = Array.isArray(c.keep) ? c.keep.slice(0, MAX_LINES) : null;
  if (Array.isArray(c.lines) && c.lines.length > MAX_LINES) return tooMany(c.lines.length);
  const fresh = cleanLines(c.lines);
  if (!fresh.length && !keep) return json({ error: 'empty-order' }, 400);

  for (let attempt = 0; attempt < 4; attempt++) {
    let cur = null;
    try {
      cur = await statement(env, 'SELECT id, number, mode, status, lines, total, paid_ts, updated_ts FROM orders WHERE id = ? AND merchant = ?', orderId, merchant).first();
    } catch (_) { return json({ error: 'read-failed' }, 500); }
    if (!cur) return json({ error: 'order-not-found', ...(Math.abs(now - idMintedAt(orderId)) < IN_FLIGHT_MS ? { retry: true } : {}) }, 409);

    if (cur.mode === 'table') return json({ error: 'not-takeaway' }, 409);   // une table a sa visite, ses offres et ses tournées

    const before = storedOrderLines(cur).filter(Boolean);
    const answer = (status, total, lines, updatedTs, extra) => json({ ok: true, id: orderId, more: id, number: cur.number, status, total, remainingLines: lines, updatedTs, ...extra });
    if (already(before, id)) return answer(cur.status, cur.total, before, Number(cur.updated_ts) || 0, { replayed: true });
    if (!OPEN.has(cur.status)) return json({ error: 'order-closed', status: cur.status }, 409);
    const cutting = keep && cur.status === 'pending' && cur.paid_ts == null, uncut = keep && !cutting ? { uncut: true } : null;
    if (uncut && !fresh.length) return answer(cur.status, cur.total, before, Number(cur.updated_ts) || 0, uncut);

    /* Remise au comptoir (une boisson du frigo, counter-flow.js) : sa petite
     * sœur ne passe pas non plus par la cuisine. */
    const hand = !!before.length && before[0].handNow === true;
    const cooking = fresh.length > 0 && !hand;
    let base = cutting ? keptLines(before, keep) : before;
    /* Déjà prête : l'ancien reste prêt, seul le nouveau est à faire. Payée, elle
     * est « servie » et c'est son jalon qui dit si la cuisine avait fini. */
    let reopened = cooking && cur.status === 'ready';
    if (cooking && cur.status === 'served') {
      try {
        const course = await statement(env, 'SELECT ready_ts FROM order_course WHERE merchant = ? AND order_id = ?', merchant, orderId).first();
        reopened = !!(course && course.ready_ts != null);
      } catch (_) { /* sans jalons : la commande reste ce qu'elle est */ }
    }
    if (reopened) base = closeSides(openSides(base).map((l) => ({ ...l, stationAccepted: true, stationReady: true })));
    /* « En plus » se dit d'un plat ajouté à ce que la cuisine a déjà : une commande
     * changée avant d'y partir est neuve pour elle, en entier. */
    const added = fresh.map((l) => ({ ...l, ...(cur.status === 'pending' ? {} : { more: id }), ...(hand ? { handNow: true, stationAccepted: true, stationReady: true } : {}) }));
    const lines = uniqueLineIds([...base, ...added]).map((l) => stamp(l, id));
    if (!lines.length) return json({ error: 'empty-order' }, 400);
    if (lines.length > MAX_LINES) return tooMany(lines.length);

    /* La différence, pas la somme : le total d'une commande de téléphone ou de
     * livraison porte aussi ce qui n'est pas une ligne. */
    const total = Math.max(0, Math.round((Number(cur.total) || 0) * 100) + cents(lines) - cents(before)) / 100;
    const status = cooking && cur.status === 'ready' ? 'accepted' : cur.status;
    const updatedTs = Math.max(now, (Number(cur.updated_ts) || 0) + 1);
    try {
      const saved = await statement(env,
        'UPDATE orders SET lines = ?, total = ?, status = ?, updated_ts = ? WHERE id = ? AND merchant = ? AND status = ? AND updated_ts = ? RETURNING id',
        JSON.stringify(lines), total, status, updatedTs, orderId, merchant, cur.status, cur.updated_ts).first();
      if (!saved) continue;   // la cuisine ou l'encaissement est passé entre les deux : on relit
    } catch (_) { return json({ error: 'write-failed' }, 500); }
    if (reopened) {
      /* « Prête » n'est plus vrai. Sans ça, une commande payée ensuite
       * disparaît de la cuisine avec son plat en plus (_queue-paid-ready.js). */
      try { await statement(env, 'UPDATE order_course SET ready_ts = NULL WHERE merchant = ? AND order_id = ?', merchant, orderId).run(); } catch (_) {}
    }
    return answer(status, total, lines, updatedTs, uncut);
  }
  return json({ error: 'concurrent-update', retry: true }, 409);
}
