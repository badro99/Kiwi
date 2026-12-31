/* Scorecard « Fiscal invoice for stays » (2 Dec 2026). The dossier's saved
 * pre-invoice becomes one numbered invoice per payer (the guest, the agency,
 * the company), through invoicing v2: same F-AAAA-NNNN series per
 * establishment, same lock, corrections only by credit note.
 *
 * The pre-invoice speaks TTC (what each payer agreed to pay). An invoice is
 * written HT per VAT rate, and invoicing v2 computes the VAT on each rate's
 * base. So each rate group gets the HT base B whose B + VAT(B) is its TTC;
 * when no such B exists (the VAT rounding jumps a centime), the centime left
 * goes on a 0 % « Arrondi » line, printed and explained, never hidden.
 *
 * The tourist tax (taxe de séjour) is not in the pre-invoice: it is added
 * here, per taxable occupant and per night of lodging (the party minus the
 * guests the reception marked exempt), at the hotel's rate or its room
 * type's (functions/api/_rules-tourist-tax.js), one 0 % line per rate,
 * outside the scope of VAT. */
import { issue } from '../invoices/_lifecycle.js';
import { draftRow, insertStatement, getRow } from '../invoices/_documents.js';
import { keyedId, Fail } from '../invoices/_shared.js';
import { computeTotals } from '../invoices/_tax.js';
import { recordPaid } from './_stay-paid.js';
import { normRates, rateCents, taxablePersons } from '../_rules-tourist-tax.js';

export const STAY_VAT_RATES = [10, 20, 14, 7];
export const DEFAULT_SETTINGS = { stayVat: 10, serviceVat: 10, touristTaxCents: 0, touristTaxByType: {} };
const MAX_TAX_CENTS = 20000, MAX_SLOTS = 20, MAX_INVOICE_LINES = 190;
const STAY_KINDS = new Set(['lodging', 'day_use', 'no_show']);
export const MENTIONS = {
  tax: 'Taxe de séjour : collectée pour le compte de la commune, hors champ de la TVA.',
  round: 'Arrondi : écart de conversion TTC en HT, hors TVA.',
};
/** @param {string} code
 * @returns {never} */
function problem(code) { throw Object.assign(new Error(code), { code }); }

export function normSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const stayVat = s.stayVat == null ? DEFAULT_SETTINGS.stayVat : Number(s.stayVat);
  const serviceVat = s.serviceVat == null ? DEFAULT_SETTINGS.serviceVat : Number(s.serviceVat);
  const touristTaxCents = s.touristTaxCents == null ? 0 : Number(s.touristTaxCents);
  if (!STAY_VAT_RATES.includes(stayVat) || !STAY_VAT_RATES.includes(serviceVat)) problem('invoice-vat-invalid');
  if (!Number.isSafeInteger(touristTaxCents) || touristTaxCents < 0 || touristTaxCents > MAX_TAX_CENTS) problem('invoice-tourist-tax-invalid');
  const byType = s.touristTaxByType && typeof s.touristTaxByType === 'object' ? s.touristTaxByType : {};
  if (Object.values(byType).some((v) => !Number.isSafeInteger(Number(v)) || Number(v) < 0 || Number(v) > MAX_TAX_CENTS)) problem('invoice-tourist-tax-invalid');
  return { stayVat, serviceVat, touristTaxCents, touristTaxByType: normRates({ byType }).byType };
}

/* The largest HT base whose base + VAT (computed as invoicing v2 does) is not
 * above the TTC, and the centime (0 or 1) the rounding leaves. */
export function htBase(ttcCents, rate) {
  const vat = (b) => Math.floor((b * rate + 50) / 100);
  let b = Math.floor(ttcCents * 100 / (100 + rate));
  while (b + 1 + vat(b + 1) <= ttcCents) b++;
  while (b > 0 && b + vat(b) > ttcCents) b--;
  return { baseCents: b, gapCents: ttcCents - b - vat(b) };
}

const dmy = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
const nextDay = (d) => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
/* The number on the door comes from the hotel's rooms; an id reads « room:<code>:102 », its code is for the machine. */
const roomName = (id, roomNo) => { const n = (roomNo && roomNo.get(String(id || ''))) || (/^room:(?:[^:]+:)?([^:]+)$/.exec(id || '') || [])[1]; return n ? 'Ch. ' + n : ''; };
const shareOf = (line, payer) => {
  const parts = Array.isArray(line.parts) ? line.parts : [{ payer: line.payer, amountCents: line.amountCents }];
  return parts.filter((p) => p.payer === payer).reduce((s, p) => s + p.amountCents, 0);
};
/* The tourist tax of a night goes with whoever pays most of that night. */
const mainPayer = (line) => {
  const parts = Array.isArray(line.parts) && line.parts.length ? line.parts : [{ payer: line.payer, amountCents: line.amountCents }];
  return parts.reduce((a, p) => (p.amountCents > a.amountCents ? p : a), parts[0]).payer;
};

/* One payer's invoice lines, from the saved pre-invoice. Lodging nights of
 * one stay are grouped (« 3 nuits du … au … »), every other item keeps its
 * own line. Returns lines in invoicing v2's shape (unitHT in cents, qty 1)
 * and the mention that a 0 % line requires. */
export function stayInvoiceLines(draft, payerId, settings, taxInfo, roomNo) {
  const s = normSettings(settings), rates = { defaultCents: s.touristTaxCents, byType: s.touristTaxByType };
  const groups = new Map(), taxNights = new Map();
  for (const l of draft?.lines || []) {
    if (l.kind === 'lodging' && mainPayer(l) === payerId) {
      const info = (taxInfo && taxInfo.get(l.stayId)) || {}, rate = rateCents(rates, info.typeId), persons = taxablePersons(l.occupants, info.exempt);
      if (rate > 0 && persons > 0) taxNights.set(rate, (taxNights.get(rate) || 0) + persons);
    }
    const ttc = shareOf(l, payerId);
    if (!(ttc > 0)) continue;
    const rate = STAY_KINDS.has(l.kind) ? s.stayVat : s.serviceVat;
    const key = l.kind === 'lodging' || l.kind === 'day_use' ? [l.stayId, l.kind, l.label, l.roomId].join('|') : l.id;
    const g = groups.get(key) || { rate, ttc: 0, kind: l.kind, label: l.label, roomId: l.roomId, dates: [] };
    g.ttc += ttc; g.dates.push(l.date); groups.set(key, g);
  }
  let items = [...groups.values()];
  if (items.length > MAX_INVOICE_LINES) {
    // A very long stay full of room charges: its consumptions fold into one line per rate.
    const keep = items.filter((g) => STAY_KINDS.has(g.kind)), fold = new Map();
    for (const g of items.filter((x) => !STAY_KINDS.has(x.kind))) {
      const f = fold.get(g.rate) || { rate: g.rate, ttc: 0, kind: 'folded', label: 'Consommations et suppléments', roomId: '', dates: [], n: 0 };
      f.ttc += g.ttc; f.n++; f.dates.push(...g.dates); fold.set(g.rate, f);
    }
    items = keep.concat([...fold.values()]);
    if (items.length > MAX_INVOICE_LINES) problem('invoice-too-long');
  }
  const describe = (g) => {
    const dates = g.dates.filter(Boolean).sort(), room = roomName(g.roomId, roomNo);
    if (g.kind === 'lodging') {
      const n = dates.length;
      return [g.label || 'Hébergement', room, n + (n > 1 ? ' nuits' : ' nuit') + ' du ' + dmy(dates[0]) + ' au ' + dmy(nextDay(dates[n - 1]))].filter(Boolean).join(' · ');
    }
    if (g.kind === 'day_use') return [g.label || 'Day-use', room, dmy(dates[0])].filter(Boolean).join(' · ');
    if (g.kind === 'no_show') return ['Non-présentation', room, dmy(dates[0])].filter(Boolean).join(' · ');
    if (g.kind === 'folded') return g.label + ' (' + g.n + ')';
    return [g.label || 'Prestation', room, dmy(dates[0])].filter(Boolean).join(' · ');
  };
  const byRate = new Map();
  for (const g of items) { const r = byRate.get(g.rate) || []; r.push(g); byRate.set(g.rate, r); }
  const lines = [];
  let gap = 0;
  for (const [rate, list] of [...byRate].sort((a, b) => b[0] - a[0])) {
    const ttc = list.reduce((t, g) => t + g.ttc, 0), { baseCents, gapCents } = htBase(ttc, rate);
    gap += gapCents;
    // The base is shared in proportion to each line's TTC; the largest line takes the remainder.
    const shares = list.map((g) => Number(BigInt(baseCents) * BigInt(g.ttc) / BigInt(ttc)));
    let biggest = 0; list.forEach((g, i) => { if (g.ttc > list[biggest].ttc) biggest = i; });
    shares[biggest] += baseCents - shares.reduce((t, v) => t + v, 0);
    list.forEach((g, i) => lines.push({ description: describe(g), qty: 1, unitHT: shares[i], discountPct: 0, vatRate: rate }));
  }
  const mentions = [];
  for (const [rate, personNights] of [...taxNights].sort((a, b) => b[0] - a[0])) lines.push({ description: 'Taxe de séjour · ' + personNights + ' nuitée(s) × ' + (rate / 100).toFixed(2).replace('.', ',') + ' MAD', qty: personNights, unitHT: rate, discountPct: 0, vatRate: 0 });
  if (taxNights.size) mentions.push(MENTIONS.tax);
  if (gap > 0) { lines.push({ description: 'Arrondi', qty: 1, unitHT: gap, discountPct: 0, vatRate: 0 }); mentions.push(MENTIONS.round); }
  if (!lines.length) problem('invoice-empty');
  return { lines, mention: mentions.join(' '), ttcCents: draft.payers?.find((p) => p.id === payerId)?.amountCents || 0 };
}

export function invoiceCustomer(payer) {
  return { name: String(payer?.name || 'Voyageur').slice(0, 120), address: String(payer?.address || '').slice(0, 300),
    ice: String(payer?.ice || '').replace(/\s/g, '').slice(0, 20), if: String(payer?.taxId || '').slice(0, 30), email: '', phone: '', clientId: '' };
}

/* The documents of a payer on a dossier sit on deterministic ids, one slot
 * after another: a slot whose invoice was fully credited (cancelled) is
 * closed, the next one opens. A lost answer replays onto the same slot, so
 * one payer never holds two live invoices for the same dossier. */
const slotId = (merchant, dossierId, payer, n) => keyedId('inv_', merchant, ['hotel-stay', dossierId, payer, n].join('\n'));

/* Every invoice of the dossier, slot by slot, for the screen. */
export async function dossierInvoices(env, merchant, dossierId, payerIds) {
  const out = [];
  try {
    for (const payer of payerIds.slice(0, 40)) {
      for (let n = 1; n <= MAX_SLOTS; n++) {
        const id = await slotId(merchant, dossierId, payer, n);
        const row = await env.DB.prepare('SELECT id, type, status, number, ttc_cents, issue_date FROM invoice_docs WHERE id = ? AND merchant = ?').bind(id, merchant).first();
        if (!row) break;
        out.push({ payer, id: row.id, status: row.status, number: row.number || null, ttcCents: Number(row.ttc_cents), issueDate: row.issue_date || null });
      }
    }
  } catch (_) { return []; }
  return out;
}

/* Issues (or returns) the live invoice of each payer. Errors stay per payer:
 * a company whose ICE is wrong does not stop the guest's invoice. */
export async function issueStayInvoices(ctx, { dossierId, draft, note, settings, payers, identities, taxInfo, roomNo, paid }) {
  const s = normSettings(settings), results = [];
  const wanted = (draft.payers || []).filter((p) => p.amountCents > 0 && (!Array.isArray(payers) || payers.includes(p.id)));
  if (!wanted.length) problem('invoice-empty');
  for (const payer of wanted) {
    try {
      const one = await issueOne(ctx, dossierId, draft, payer, s, note, identities?.get(payer.id), taxInfo, roomNo);
      // What this payer already gave is on the invoice from its first printing.
      results.push({ ...one, balanceCents: await recordPaid(ctx, one.id, paid?.get(payer.id)) });
    } catch (err) {
      results.push({ payer: payer.id, error: err instanceof Fail ? err.code : (err?.code || 'invoice-unavailable') });
    }
  }
  return results;
}

async function issueOne(ctx, dossierId, draft, payer, settings, note, identity, taxInfo, roomNo) {
  for (let n = 1; n <= MAX_SLOTS; n++) {
    const id = await slotId(ctx.merchant, dossierId, payer.id, n);
    const row = await ctx.db.prepare('SELECT id, status, number FROM invoice_docs WHERE id = ? AND merchant = ?').bind(id, ctx.merchant).first();
    if (row && row.status === 'cancelled') continue;
    if (row && row.number) return present(payer, await getRow(ctx, id), true);
    const built = stayInvoiceLines(draft, payer.id, settings, taxInfo, roomNo);
    const totals = computeTotals(built.lines), customer = invoiceCustomer({ ...payer, ...(identity || {}) });
    const fields = { customer: JSON.stringify(customer), lines: JSON.stringify(built.lines), totals: JSON.stringify(totals), ttc_cents: totals.ttcCents,
      note: String(note || '').slice(0, 1000), exemption_mention: built.mention };
    if (!row) {
      const d = draftRow(ctx, { id, type: 'invoice', issue_date: null, due_date: null, terms_days: null, valid_until: null, payment_method: null, internal_note: 'Hôtel · dossier ' + dossierId, ...fields });
      try { await insertStatement(ctx, d).run(); } catch (err) { if (!/UNIQUE|constraint/i.test(String(err?.message || err))) throw err; }
    } else {
      await ctx.db.prepare("UPDATE invoice_docs SET customer = ?, lines = ?, totals = ?, ttc_cents = ?, note = ?, exemption_mention = ?, updated_ts = ? WHERE id = ? AND merchant = ? AND status = 'draft' AND number IS NULL")
        .bind(fields.customer, fields.lines, fields.totals, fields.ttc_cents, fields.note, fields.exemption_mention, Date.now(), id, ctx.merchant).run();
    }
    const res = await issue(ctx, { id });
    const body = await res.json();
    if (!res.ok || !body.doc) problem(body.error || 'invoice-unavailable');
    return { ...present(payer, await getRow(ctx, id), false), warnings: body.warnings || [] };
  }
  problem('invoice-slots-exhausted');
}

function present(payer, row, existing) {
  return { payer: payer.id, id: row.id, status: row.status, number: row.number || null, ttcCents: Number(row.ttc_cents), issueDate: row.issue_date || null, existing };
}
