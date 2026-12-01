/* Le poste de réception et sa passation (`receptionshifts`, assets/hotel/reception-shift.js).
 *
 * Le journal des passations est une pièce de caisse : fond, espèces attendues,
 * espèces comptées, écart. Le document s'écrit par /api/store comme les autres,
 * mais le serveur en garde la vérité :
 *   · une passation enregistrée ne se modifie plus et ne disparaît pas (seule la
 *     plus ancienne sort quand le journal en garde 60) ;
 *   · une nouvelle passation ne peut clore que le poste ouvert sur le serveur ;
 *     le serveur la reconstruit à partir de ce poste (qui l'a ouvert, quand, avec
 *     quel fond), fixe l'heure de clôture et recompte les encaissements de
 *     l'hôtel (canal « hotel », ventes non annulées) entre l'ouverture et la
 *     clôture. Du client, il ne garde que qui clôture, les espèces comptées et la note ;
 *   · un poste ouvert ne se réécrit pas en cours de route (fond, heure, nom) ;
 *   · une ouverture ne peut pas être datée dans le futur ni loin dans le passé ;
 *   · si les ventes ne peuvent pas être recomptées, la clôture répond 503 et rien
 *     n'est enregistré (jamais à partir des chiffres de l'appareil).
 * Réponse : { ok:true, value } ou { ok:false, status, error } (409 = l'appareil
 * n'a pas l'état du serveur, il reçoit la copie serveur). */
export const SHIFT_KEEP = 60;
const OPEN_SKEW_MS = 15 * 60 * 1000;
const MAX_CENTS = 1e10;

const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const cents = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(MAX_CENTS, Math.max(0, n)) : 0; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function prior(doc) {
  const d = isObj(doc) ? doc : {};
  return { open: isObj(d.open) ? d.open : null, log: Array.isArray(d.log) ? d.log.filter(isObj) : [] };
}

/* Encaissements de la réception entre deux instants, comptés sur la base. */
async function hotelTakings(env, merchant, from, to) {
  const q = (voids) => env.DB.prepare(
    `SELECT method, amount_cents, amount FROM sales WHERE merchant = ? AND channel = 'hotel'${voids ? ' AND void_ts IS NULL' : ''} AND ts >= ? AND ts <= ?`
  ).bind(merchant, from, to).all();
  let rows;
  try { rows = (await q(true)).results || []; }
  catch (_) { rows = (await q(false)).results || []; }
  const out = { cashCents: 0, cardCents: 0, otherCents: 0, count: 0 };
  for (const r of rows) {
    const c = r.amount_cents != null ? Math.round(Number(r.amount_cents)) : Math.round(Number(r.amount) * 100);
    if (!(c > 0)) continue;
    if (r.method === 'cash') out.cashCents += c;
    else if (r.method === 'card' || r.method === 'tap') out.cardCents += c;
    else out.otherCents += c;
    out.count += 1;
  }
  return out;
}

export async function guardReceptionShifts(env, merchant, current, next, now) {
  const prev = prior(current);
  if (!isObj(next) || !Array.isArray(next.log) || !(next.open === null || next.open === undefined || isObj(next.open))) return { ok: false, status: 400, error: 'bad-shift' };
  if (next.log.length > SHIFT_KEEP || next.log.some((x) => !isObj(x))) return { ok: false, status: 400, error: 'bad-shift' };

  const head = next.log[0];
  const appended = head && !(prev.log[0] && head.id === prev.log[0].id) ? head : null;
  const rest = appended ? next.log.slice(1) : next.log;
  /* L'historique est conservé tel quel, dans l'ordre ; seule la queue peut tomber au-delà de 60. */
  const kept = Math.min(prev.log.length, SHIFT_KEEP - (appended ? 1 : 0));
  if (rest.length !== kept || rest.some((x, i) => !same(x, prev.log[i]))) return { ok: false, status: 409, error: 'stale' };

  if (appended) {
    const open = prev.open;
    if (!open || appended.id !== open.id) return { ok: false, status: 409, error: 'stale' };
    if (next.open) return { ok: false, status: 400, error: 'bad-shift' };
    const openedAt = Math.round(Number(open.openedAt)) || now;
    const floatCents = cents(open.floatCents);
    /* Le recomptage est la garantie : s'il échoue, rien n'est enregistré à partir des
     * chiffres de l'appareil. L'appareil garde sa saisie et propose de réessayer. */
    let totals;
    try { totals = await hotelTakings(env, merchant, openedAt, now); }
    catch (_) { return { ok: false, status: 503, error: 'shift-totals-unavailable' }; }
    const expected = floatCents + totals.cashCents, counted = cents(appended.countedCents);
    const by = str(open.by, 80) || 'Réception';
    const record = { id: open.id, by, closedBy: str(appended.closedBy, 80) || by, openedAt, closedAt: now, floatCents,
      cashCents: totals.cashCents, cardCents: totals.cardCents, otherCents: totals.otherCents, count: totals.count,
      expectedCents: expected, countedCents: counted, gapCents: counted - expected, note: str(appended.note, 500) };
    return { ok: true, value: { open: null, log: [record].concat(rest) } };
  }

  if (prev.open) {
    /* Un poste ouvert ne change pas en route : seule sa clôture (ci-dessus) le referme. */
    if (!same(next.open || null, prev.open)) return { ok: false, status: 409, error: 'stale' };
    return { ok: true, value: { open: prev.open, log: rest } };
  }
  if (!next.open) return { ok: true, value: { open: null, log: rest } };

  const o = next.open;
  let openedAt = Math.round(Number(o.openedAt));
  if (!Number.isFinite(openedAt) || openedAt > now || openedAt < now - OPEN_SKEW_MS) openedAt = now;
  const id = /^shift-\d{1,16}$/.test(String(o.id || '')) ? String(o.id) : 'shift-' + now;
  return { ok: true, value: { open: { id, by: str(o.by, 80) || 'Réception', floatCents: cents(o.floatCents), openedAt }, log: rest } };
}
