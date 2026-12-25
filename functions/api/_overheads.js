// Les autres coûts d'un commerce (tout sauf la marchandise), au même endroit
// pour toutes les pages : Dépenses, Rapports › Marge, « Où est votre argent »,
// Marge réelle et le Résultat net (le patron, 19 déc. 2026).
//
//   spentIn      ce qui est vraiment sorti sur des journées : la page Dépenses
//                (saisies, retraits de caisse, paiements faits dans Stock).
//   overheadsOf  ce que la période a coûté : charges fixes au jour le jour,
//                paie d'Équipe, et les dépenses que le prévu ne couvre pas. Une
//                charge prévue PUIS payée ne compte qu'une fois (la plus grande
//                des deux, engine.js › extraCosts).
// Tout en centimes. Les salaires ne sortent d'ici qu'en un seul total.
import Engine from '../../assets/charges-engine.js';
import Former from '../../assets/team/former.js';
import { CHARGE_CAT, GOODS_CATS, extraCosts, spentRows } from '../../assets/expenses/engine.js';
import { businessBoundary, businessDate, addBusinessDays, merchantCutoff, merchantZone } from './_business-day.js';
import { LIVE } from './_ledger.js';
import { payrollFigures } from './_payroll-rule.js';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const monthOf = (day) => day.slice(0, 7);
const firstOf = (day) => monthOf(day) + '-01';
const daysInMonth = (month) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const lastOf = (day) => `${monthOf(day)}-${String(daysInMonth(monthOf(day))).padStart(2, '0')}`;

async function docOf(env, merchant, feature) {
  try {
    const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(merchant, feature).first();
    return row && row.data ? JSON.parse(row.data) : null;
  } catch (_) { return null; }
}

/* Les prénoms de l'équipe, et rien d'autre du document : « Saad » ou « Kawtar
   cuisine » dans le motif d'une sortie, c'est quelqu'un de l'équipe qu'on a
   payé (engine.js › classifyReason). Jamais un code, jamais un salaire. Ceux
   qui sont partis aussi : une sortie d'octobre à leur nom reste de la paie. */
export function staffNames(team) {
  const names = Former.everyone(team).map((m) => String((m && m.firstName) || '').trim()).filter((n) => n.length >= 3 && n.length <= 40);
  return [...new Set(names)].slice(0, 200);
}

/* Les sorties de caisse entre deux instants, avec leur journée commerciale. */
export async function cashOutsIn(env, merchant, from, to, cutoff, zone) {
  const moves = await env.DB.prepare(`SELECT id, occurred_ts, movement_amount_cents, movement_reason, actor_id, movement_category
    FROM cash_session_events WHERE merchant = ? AND event_type = 'movement' AND movement_kind = 'out'
      AND occurred_ts >= ? AND occurred_ts < ? ORDER BY occurred_ts ASC LIMIT 20000`).bind(merchant, from, to).all();
  return ((moves && moves.results) || []).map((row) => ({
    id: String(row.id), occurred_ts: Number(row.occurred_ts), day: businessDate(Number(row.occurred_ts), cutoff, zone),
    movement_kind: 'out', movement_amount_cents: Number(row.movement_amount_cents) || 0,
    movement_reason: String(row.movement_reason || ''), actor_id: String(row.actor_id || ''),
    ...(row.movement_category ? { movement_category: String(row.movement_category) } : {}),
  }));
}

/* Les paiements enregistrés dans Stock › Fournisseurs (grand livre), seulement
   ceux que Dépenses ne connaît pas déjà : une sortie de caisse (« cash:… ») y
   arrive par la caisse, une dépense saisie (`expense-payment`) par son
   document. Une livraison reçue n'est pas un paiement : c'est une dette. Un
   chèque rejeté annule le paiement qu'il faisait. */
export async function stockPaymentsIn(env, merchant, fromDay, toDay) {
  let rows = [];
  try {
    const rs = await env.DB.prepare(`SELECT l.id, l.entry_date, l.amount_cents, l.kind, l.method, l.note, l.cheque_id, l.created_at, s.name AS supplier
      FROM money_ledger l LEFT JOIN suppliers s ON s.merchant = l.merchant AND s.id = l.party_id
      WHERE l.merchant = ? AND l.party_type = 'supplier' AND ${LIVE.replace(/\b(archived|deleted_ts|internal|status)\b/g, 'l.$1')}
        AND ((l.kind = 'payment' AND l.direction = 'out') OR (l.kind = 'cheque-rejected' AND l.direction = 'in'))
        AND l.idem_key NOT LIKE 'cash:%'
      ORDER BY l.created_at ASC LIMIT 20000`).bind(merchant).all();
    rows = (rs && rs.results) || [];
  } catch (_) { return []; /* base sans grand livre */ }
  const bounced = new Map();
  rows.filter((r) => r.kind === 'cheque-rejected' && r.cheque_id).forEach((r) => bounced.set(r.cheque_id, (bounced.get(r.cheque_id) || 0) + 1));
  return rows.filter((r) => {
    if (r.kind !== 'payment') return false;
    const left = r.cheque_id ? bounced.get(r.cheque_id) || 0 : 0;
    if (left) { bounced.set(r.cheque_id, left - 1); return false; }
    return r.entry_date >= fromDay && r.entry_date <= toDay;
  }).map((r) => ({ id: String(r.id), day: String(r.entry_date), amountCents: num(r.amount_cents), method: String(r.method || ''),
    supplier: String(r.supplier || ''), note: String(r.note || '') }));
}

/* Tout ce qui est sorti sur les mois entiers que [fromDay, toDay] touche. */
export async function rowsFor(env, merchant, fromDay, toDay) {
  const [zone, cutoff, doc, team] = await Promise.all([merchantZone(env, merchant), merchantCutoff(env, merchant),
    docOf(env, merchant, 'expenses'), docOf(env, merchant, 'team')]);
  const a = firstOf(fromDay), b = lastOf(toDay);
  let cashOuts = [];
  try { cashOuts = await cashOutsIn(env, merchant, businessBoundary(a, cutoff, zone), businessBoundary(addBusinessDays(b, 1), cutoff, zone), cutoff, zone); }
  catch (_) { /* base sans journal de caisse : les dépenses saisies seules */ }
  const stockPayments = await stockPaymentsIn(env, merchant, a, b);
  return { a, b, rows: spentRows({ expenses: doc && doc.list, cashOuts, stockPayments, staff: staffNames(team) }), team, zone, cutoff };
}

/* catégorie → centimes vraiment sortis, la liste même de la page Dépenses. */
export async function spentIn(env, merchant, fromDay, toDay, loaded) {
  const by = new Map();
  (loaded || await rowsFor(env, merchant, fromDay, toDay)).rows.forEach((r) => {
    if (r.date >= fromDay && r.date <= toDay) by.set(r.category, (by.get(r.category) || 0) + r.amountCents);
  });
  return by;
}

/* La première vente que Kiwi connaît (ancien slug du commerce compris) ; null sans vente,
   undefined si la base n'a pas répondu : l'ignorer n'est pas « aucune vente ». */
export async function firstSaleTs(env, buckets) {
  let first = null;
  for (const b of buckets) {
    try {
      const r = await env.DB.prepare(`SELECT MIN(ts) AS t FROM sales WHERE merchant = ? AND void_ts IS NULL AND amount_cents > 0`).bind(b).first();
      const t = r && r.t != null ? Number(r.t) : null;
      if (t != null && (first == null || t < first)) first = t;
    } catch (_) { return undefined; }
  }
  return first;
}

/* o.today, o.now    la journée commerciale en cours ne porte que sa part écoulée
   o.packagingInMargin  l'emballage est déjà retiré de la marge : ses achats sont
                        alors de la marchandise, sinon une dépense comme une autre
   o.loaded          le rowsFor() déjà lu par l'appelant, réutilisé s'il couvre ces mois
   o.first           firstSaleTs() : les salaires partent de ce mois-là (sans vente, du mois en
                     cours), comme un loyer saisi (charges.js › labourSinceOpening). « Cette année »
                     d'un commerce arrivé en octobre ne porte pas neuf mois de paie sans une vente en
                     face. Non donné : l'appelant a déjà borné sa période.
   Rend { list: [{cat, cents}], total, goods, fixed, staff, extras,
          perDay: { month, fixed, staff, days, open, cents }, today: part écoulée ou null } */
export async function overheadsOf(env, merchant, fromDay, toDay, o = {}) {
  const a = firstOf(fromDay), b = lastOf(toDay);
  /* Une lecture plus large suffit (période ouverte avant la première vente) :
     on n'en garde que les mois demandés, sans relire la base. */
  const covers = o.loaded && o.loaded.a <= a && o.loaded.b >= b;
  const { rows: read, team, zone, cutoff } = covers ? o.loaded : await rowsFor(env, merchant, fromDay, toDay);
  const rows = covers ? read.filter((r) => r.date >= a && r.date <= b) : read;
  /** @type {any} */
  const doc = Engine.normalize(await docOf(env, merchant, 'charges') || {});
  const days = [];
  for (let d = fromDay; d <= toDay && days.length < 1500; d = addBusinessDays(d, 1)) days.push(d);
  const now = o.now == null ? Date.now() : o.now;
  const today = businessDate(now, cutoff, zone);
  const start = businessBoundary(today, cutoff, zone), end = businessBoundary(addBusinessDays(today, 1), cutoff, zone);
  const share = days.includes(today) ? Math.max(0, Math.min(1, (now - start) / (end - start))) : 1;
  /* Le mois se divise par ses jours d'ouverture (Horaires), comme dans assets/charges.js. */
  const hoursDoc = await docOf(env, merchant, 'hours');
  const openOf = (d) => Engine.openOn(hoursDoc, d);
  const weights = Engine.dayWeights(days, openOf, today, share);

  const members = Former.everyone(team);
  const hours = team && team.hours && typeof team.hours === 'object' ? team.hours : {};
  const opened = o.first === undefined ? '' : firstOf(businessDate(o.first == null ? now : o.first, cutoff, zone));
  const labour = (list) => { const f = payrollFigures(members, hours, { days: list.filter((d) => d >= opened) }); return f.salaried || f.rated ? f : null; };
  const rate = doc.social ? doc.social.rate : null;
  const pay = Engine.labourOn(labour, days, weights, today, share);
  const staffView = Engine.staffFor(pay, rate);
  const staff = staffView ? Math.round(staffView.total * 100) : 0;
  /** @type {any} */
  const fixed = Engine.fixedFor(doc, days, weights);

  const monthDaysOf = (month) => Engine.days.monthDays(month + '-01');
  /* Le prévu d'un mois entier, par catégorie de dépense. */
  const planned = new Map();
  const plannedFor = (month) => {
    if (planned.has(month)) return planned.get(month);
    const by = {};
    (doc.lines || []).forEach((l) => { const c = CHARGE_CAT[l.cat] || 'other'; by[c] = (by[c] || 0) + Math.round(Engine.monthlyOf(l, month) * 100); });
    const st = Engine.staffFor(labour(monthDaysOf(month)), rate);
    if (st) by.staff = (by.staff || 0) + Math.round(st.total * 100);
    planned.set(month, by);
    return by;
  };
  /* Ce que le mois coûte et par combien de jours il se divise : les pages
     l'écrivent sous le chiffre, sinon « − 1 538 » ne s'explique pas. */
  const perDay = (day) => {
    const month = day.slice(0, 7), plan = plannedFor(month), over = extras.month[month] || {}, n = Engine.payingDays(month, openOf);
    const sum = (b, keep) => Object.keys(b).reduce((t, c) => t + (keep(c) ? num(b[c]) : 0), 0);
    const rent = (c) => c !== 'staff', staffOnly = (c) => c === 'staff';
    /* Les heures pointées tombent leur jour : seuls les salaires du mois se divisent. */
    const all = labour(monthDaysOf(month)), base = all && Engine.staffFor({ ...all, variablePay: 0 }, rate);
    const f = sum(plan, rent) + sum(over, rent), s = (base ? Math.round(base.total * 100) : 0) + sum(over, staffOnly);
    return { month, fixed: f, staff: s, days: n.days, open: n.open, cents: Math.round((f + s) / n.days) };
  };
  const goodsCats = o.packagingInMargin ? [...GOODS_CATS, 'packaging'] : GOODS_CATS;
  const extras = extraCosts({ rows, from: fromDay, to: toDay, plannedFor, goods: goodsCats, shareOf: (m) => Engine.monthShare(m, days, weights) });

  const by = new Map(extras.list.map((x) => [x.cat, x.cents]));
  const add = (cat, cents) => { if (cents > 0) by.set(cat, (by.get(cat) || 0) + cents); };
  (fixed.lines || []).forEach((l) => add(CHARGE_CAT[l.cat] || 'other', Math.round(l.amount * 100)));
  add('staff', staff);
  const list = [...by.entries()].map(([cat, cents]) => ({ cat, cents })).sort((a, b) => b.cents - a.cents);
  return { list, total: list.reduce((t, x) => t + x.cents, 0), goods: extras.goods,
    fixed: Math.round(num(fixed.total) * 100), staff, extras: { list: extras.list, total: extras.total },
    perDay: perDay(toDay < today ? toDay : today), today: days.includes(today) ? Math.round(share * 1000) / 1000 : null };
}
