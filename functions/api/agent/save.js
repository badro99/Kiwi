/* POST /api/agent/save { merchant, op, … } → { ok, … }
 *
 * Ce que le patron a validé dans Kiwi AI, et rien d'autre : l'objectif du mois, un rappel, une note, les
 * réponses de l'entretien fiscal, une déclaration qu'il a déposée, ce que la paie demande sur un salarié, une dépense,
 * une facture qu'il complète ou dont il garde la photo, un message ouvert dans WhatsApp. Aucune IA n'arrive ici : le
 * modèle prépare une fiche, seul un geste du patron appelle cette route (assets/kiwi-ai/ui/apply.mjs).
 *
 * Au patron et à un opérateur nommé (la porte des Dépenses et des fournisseurs) : ni gérant, ni caisse.
 * Chaque écriture relit le document et ne passe que si personne n'a écrit entre-temps (_doc-cas.js). */
import { json } from '../../auth/_lib.js';
import { ledgerActor } from '../suppliers/_access.js';
import { onRequestPost as statement } from '../suppliers/expense.js';
import { createSupplier, findSupplierByName, updateSupplier } from '../_suppliers.js';
import { mutateDoc } from '../_doc-cas.js';
import { poke } from '../_live.js';
import { normalize, nextStamp } from '../../../assets/expenses/engine.js';
import { bodyOf } from './_door.js';
import { numberIt, No, owe, pay, realDay } from './_bills.js';

const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/, ID = /^[A-Za-z0-9_-]{3,64}$/, named = (v) => typeof v === 'string' && ID.test(v) && !(v in {});
const text = (v, n) => String(v == null ? '' : v).replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

/* ── la mémoire : le document `kiwiai`, que lui seul lit ── */
const yes = (v) => (typeof v === 'boolean' ? v : undefined), one = (...ok) => (v) => (ok.includes(v) ? v : undefined);
const ASKED = ['own', 'aeMonthly', 'cpuQuarterly', 'vat', 'vatRate', 'tvaMonthly', 'vatCredit', 'opened', 'salaryKind'];
const TAX = {
  regime: one('ae', 'cpu', 'rns', 'reel', 'none'), company: yes, family: one('commerce', 'services'), activity: (v) => text(v, 40) || undefined, vat: yes, vatRate: (v) => (v === 10 || v === 20 ? v : undefined), tvaMonthly: yes, aeMonthly: yes, cpuQuarterly: yes, staffDeclared: yes, salaryKind: one('net', 'gross'),
  dependents: (v) => (Number.isInteger(v) && v >= 0 && v <= 10 ? v : undefined), startedOn: (v) => (MONTH.test(v) || (typeof v === 'string' && realDay(v)) ? v : undefined), older: yes, unsure: (v) => (Array.isArray(v) ? [...new Set(v.filter((k) => ASKED.includes(k)))] : undefined), vatCreditFrom: (v) => (typeof v === 'string' && MONTH.test(v) ? v : undefined), vatCredit: (v) => (Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v * 100) / 100 : undefined),
};
/* Une échéance du calendrier (assets/kiwi-ai/core/tax-ma.mjs › dueDates) : « tva:2026-11 », « ae:2026-T4 », « cm:2026 ». */
const DUE = /^(?:tva|ae|cnss|ir-salaires|is-acompte|is|ir|cm|cpu|cpu-declaration|etat-salaires):\d{4}(?:-(?:0[1-9]|1[0-2])|-T[1-4])?$/, sum = (v) => (Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v * 100) / 100 : 0);
const put = (L, id, row, most) => { const at = L.findIndex((x) => x.id === id), next = at < 0 ? [...L, row] : L.map((x, i) => (i === at ? row : x)); return next.slice(-most); };
/* Une ligne remise après avoir été effacée garde sa date ; jamais une date à venir. */
const past = (at) => (Number.isFinite(at) && at > 0 && at <= Date.now() ? at : Date.now());
const MEMO = {
  goal(d, b) {
    if (!MONTH.test(b.month)) throw new No('month'); const goals = { ...obj(d.goals) };
    if (b.amount == null) delete goals[b.month]; else { const v = Math.round(Number(b.amount)); if (!(v > 0) || v > 1e9) throw new No('amount'); goals[b.month] = { amount: v, at: Date.now() }; }
    return { ...d, goals: Object.fromEntries(Object.entries(goals).sort().slice(-36)) };
  },
  reminder(d, b) {
    if (!named(b.id)) throw new No('id'); const L = list(d.reminders), was = L.find((x) => x.id === b.id);
    if (b.off) return { ...d, reminders: L.filter((x) => x.id !== b.id) }; if (b.done != null && b.text == null) { if (!was) throw new No('gone'); return { ...d, reminders: put(L, b.id, { ...was, done: b.done === true }, 80) }; }
    const t = text(b.text, 200); if (!t) throw new No('text'); if (!realDay(String(b.day))) throw new No('day');
    /* Les rappels déjà faits partent les premiers quand la liste est pleine. */
    const kept = L.length < 80 ? L : L.filter((x) => !x.done); return { ...d, reminders: put(kept, b.id, { id: b.id, text: t, day: b.day, at: Date.now(), ...(b.done === true ? { done: true } : {}) }, 80) };
  },
  note(d, b) { if (!named(b.id)) throw new No('id'); const L = list(d.notes); if (b.off) return { ...d, notes: L.filter((x) => x.id !== b.id) }; const t = text(b.text, 200); if (!t) throw new No('text'); return { ...d, notes: put(L, b.id, { id: b.id, text: t, at: past(b.at) }, 40) }; },
  /* Une réponse remplace l'ancienne ; null l'efface ; ce qui n'est pas prévu ici n'entre pas. */
  tax(d, b) {
    const tax = { ...obj(d.tax) }; let n = 0;
    for (const [k, v] of Object.entries(obj(b.answers))) { if (!Object.prototype.hasOwnProperty.call(TAX, k)) continue; if (v === null) { delete tax[k]; n++; continue; } const ok = TAX[k](v); if (ok === undefined) throw new No(k); tax[k] = ok; n++; }
    if (!n) throw new No('answers'); return { ...d, tax: { ...tax, at: Date.now() } };
  },
  /* « C'est déposé » : la marque du patron, avec ce qu'il a payé et le crédit qui reste. Kiwi n'envoie rien. */
  filed(d, b) {
    if (!(typeof b.id === 'string' && DUE.test(b.id))) throw new No('id'); const f = { ...obj(d.filed) }; if (b.off) delete f[b.id]; else f[b.id] = { at: Date.now(), amount: sum(b.amount), credit: sum(b.credit), ...(typeof b.bills === 'string' && /^tva:/.test(b.id) && /^(?:[0-9a-z]{4}){0,1500}$/.test(b.bills) ? { bills: b.bills } : {}) };
    return { ...d, filed: Object.fromEntries(Object.entries(f).sort((x, y) => (x[1].at || 0) - (y[1].at || 0)).slice(-120)) };
  },
  /* Ce que le bulletin de paie demande et que la page Équipe ne sait pas : le numéro CNSS, les personnes à charge (six au plus, la loi). */
  person(d, b) {
    if (!named(b.id)) throw new No('id'); const P = { ...obj(d.people) }, was = obj(P[b.id]), next = { ...was };
    if (b.cnss !== undefined) { const n = String(b.cnss == null ? '' : b.cnss).replace(/\D/g, ''); if (n && (n.length < 7 || n.length > 10)) throw new No('cnss'); if (n) next.cnss = n; else delete next.cnss; }
    if (b.family !== undefined) { if (!Number.isInteger(b.family) || b.family < 0 || b.family > 6) throw new No('family'); if (b.family) next.family = b.family; else delete next.family; }
    if (next.cnss || next.family) P[b.id] = { ...next, at: Date.now() }; else delete P[b.id];
    return { ...d, people: Object.fromEntries(Object.entries(P).slice(-300)) };
  },
};

/* ── une dépense : la même ligne que la page Dépenses, dans le même document ──
 * Au-delà de ce poids, la page elle-même ne pourrait plus l'enregistrer (functions/api/store.js, `expenses`). */
const HEAVY = 390000, light = (d) => { if (JSON.stringify(d).length > HEAVY) throw new No('full'); return d; };
const iceOf = (v) => { const ice = String(v || '').replace(/\D/g, ''); if (v && ice.length !== 15) throw new No('ice'); return ice; }, photoKey = (merchant, id) => `private/expenses/${merchant}/${id}.jpg`;
/* L'ICE vit sur la fiche du fournisseur : on la crée si elle manque, parce qu'une TVA ne se récupère pas sans lui. */
async function setIce(env, merchant, name, ice) { const s = await findSupplierByName(env, merchant, name); if (s && String(s.ice || '').replace(/\D/g, '') === ice) return true; const r = s ? await updateSupplier(env, merchant, s.id, { ice }) : await createSupplier(env, merchant, { name, ice }, { source: 'kiwi-ai' }); return r.ok; }
async function expense(env, merchant, b) {
  if (!named(b.id)) throw new No('id'); const ice = b.off ? '' : iceOf(b.ice); let /** @type {any} */ row = null;
  const done = await mutateDoc(env, merchant, 'expenses', { list: [] }, (d) => {
    const L = Array.isArray(d && d.list) ? d.list : [], at = L.findIndex((x) => x && x.id === b.id), was = at < 0 ? null : L[at];
    if (b.off) { if (!was) { row = { id: b.id, deleted: true }; return d; } row = { ...was, deleted: true, updatedAt: nextStamp(was.updatedAt) }; }
    else {
      const r = obj(b.row), cents = Number(r.amountCents); if (!Number.isSafeInteger(cents) || cents <= 0) throw new No('amount'); if (!realDay(String(r.date))) throw new No('day');
      const now = Date.now(); row = normalize({ list: [{ ...r, id: b.id, note: text(r.note, 200), supplier: text(r.supplier, 80), source: r.source === 'scan' ? 'scan' : 'manual', receiptKey: b.photo ? photoKey(merchant, b.photo) : was && was.receiptKey, cashEventId: undefined, deleted: false, createdAt: (was && was.createdAt) || now, updatedAt: nextStamp(was && was.updatedAt, now) }] }).list[0]; if (!row) throw new No('row'); if (row.vatCents >= row.amountCents) throw new No('vat');
    }
    return light({ ...d, list: at < 0 ? [...L, row] : L.map((x, i) => (i === at ? row : x)) });
  });
  if (!done) throw new No('busy'); await poke(env, merchant, 'expenses');
  /* La dépense est écrite : un raté de l'ICE ou de la photo ne la reprend pas, il se dit. */
  if (b.off && env.MEDIA) await env.MEDIA.delete(photoKey(merchant, b.id)).catch(() => {}); return { row, ...(ice && row.supplier ? { ice: await setIce(env, merchant, row.supplier, ice).catch(() => false) } : {}) };
}
/* La photo est arrivée (functions/api/expenses/receipt.js) : la dépense la montre, ici, sur la page Dépenses et dans le dossier du comptable. */
async function photo(env, merchant, b) {
  if (!named(b.id)) throw new No('id'); const key = photoKey(merchant, b.id); if (!env.MEDIA || !(await env.MEDIA.head(key).catch(() => null))) throw new No('photo'); let row = null;
  /* Une facture pas encore payée n'est pas une dépense : sa photo l'attend, et la suivra quand elle le deviendra (_bills.js). */
  const kept = await mutateDoc(env, merchant, 'kiwiai', {}, (d) => { const B = obj(obj(d).bills); if (!Object.prototype.hasOwnProperty.call(B, b.id)) return null; return { ...d, bills: { ...B, [b.id]: { ...B[b.id], photo: true } } }; }); if (kept) return { row: null };
  const done = await mutateDoc(env, merchant, 'expenses', { list: [] }, (d) => { const L = Array.isArray(d && d.list) ? d.list : [], at = L.findIndex((x) => x && x.id === b.id && !x.deleted); if (at < 0) throw new No('gone'); row = L[at].receiptKey === key ? L[at] : { ...L[at], receiptKey: key, updatedAt: nextStamp(L[at].updatedAt) }; return light({ ...d, list: L.map((x, i) => (i === at ? row : x)) }); });
  if (!done) throw new No('busy'); await poke(env, merchant, 'expenses'); return { row };
}
/* Une facture à compléter : le numéro va dans la note (là où la page Dépenses l'écrit), l'ICE sur la fiche du fournisseur. */
async function bill(env, merchant, b, by) {
  const ref = text(b.ref, 24), ice = iceOf(b.ice), who = text(b.supplier, 80), tag = ref ? `Facture n° ${ref.replace(/ /g, '')}` : ''; let row = null;
  if (ref && !/^[A-Za-z]{0,6}[-/ ]?[\w/-]*\d[\w/-]*$/.test(ref)) throw new No('ref'); if (!ref && !ice && !who) throw new No('nothing');
  const done = await mutateDoc(env, merchant, 'expenses', { list: [] }, (d) => {
    const L = Array.isArray(d && d.list) ? d.list : [], at = L.findIndex((x) => x && x.id === b.id && !x.deleted); row = null; if (at < 0) return d; const was = L[at];
    row = { ...was, ...(who ? { supplier: who } : {}), ...(tag ? { note: [tag, String(was.note || '')].filter(Boolean).join(' · ').slice(0, 200) } : {}), updatedAt: nextStamp(was.updatedAt) };
    return light({ ...d, list: L.map((x, i) => (i === at ? row : x)) });
  });
  if (!done) throw new No('busy'); const kept = await numberIt(env, merchant, b.id, tag, by), /** @type {any} */ of = row || kept; if (!of) throw new No('gone'); if (row) await poke(env, merchant, 'expenses');
  if (ice) { if (!of.supplier) throw new No('supplier'); if (!(await setIce(env, merchant, of.supplier, ice))) throw new No('busy'); }
  return { row };
}

/* La même ligne sur le relevé du fournisseur, par la route que la page Dépenses appelle (functions/api/suppliers/expense.js).
 * Un raté ici n'annule pas la dépense : la page la rapproche de nouveau à son prochain enregistrement. */
async function link(request, env, merchant, row) {
  if (!row || !row.id) return false; const headers = new Headers(request.headers); headers.delete('content-length'); headers.set('content-type', 'application/json');
  const body = JSON.stringify({ merchant, expenseId: row.id, supplier: row.supplier || '', amountCents: row.amountCents, date: row.date, method: row.method, note: row.note || '', version: row.updatedAt || 0, deleted: row.deleted === true });
  try { const r = await statement({ env, request: new Request(new URL('/api/suppliers/expense', request.url), { method: 'POST', headers, body }) }); return r.ok && (await r.json()).linked === true; } catch (_) { return false; }
}

/* Un message ouvert dans WhatsApp : une ligne au journal des relances de la caisse, qui se taira une semaine pour ce client (assets/pos-boutique/relances.js, « retention »).
 * L'identifiant seul, jamais le texte ni le numéro. Le journal garde six mois et 3 000 envois, comme la caisse. */
const WROTE = 3000, HALF = 184 * 864e5;
async function wrote(env, merchant, b) {
  if (!named(b.id)) throw new No('id'); const known = await env.DB.prepare('SELECT 1 AS k FROM clients WHERE merchant = ? AND id = ?').bind(merchant, b.id).first(); if (!known) throw new No('gone'); const now = Date.now();
  const done = await mutateDoc(env, merchant, 'outreach', { sent: {}, offer: null }, (d) => ({ ...obj(d), offer: obj(d).offer || null, sent: Object.fromEntries(Object.entries({ ...obj(obj(d).sent), [`retention:${b.id}:kiwiai`]: now }).filter(([, ts]) => Number(ts) > now - HALF).sort((x, y) => y[1] - x[1]).slice(0, WROTE)) }));
  if (!done) throw new No('busy'); await poke(env, merchant, 'outreach'); return { wrote: true };
}

const BOOKS = { expense, bill, photo };
/* Ce que le commerce doit (_bills.js). Payer une facture notée ici en fait une dépense ; annuler la retire. */
const DEBTS = {
  owe: (request, env, merchant, b, by) => owe(env, merchant, b, by),
  async pay(request, env, merchant, b, by) {
    const r = await pay(env, merchant, b, by); let linked = true;
    for (const x of r.rows) { const { row } = await expense(env, merchant, r.off ? { id: x.id, off: true } : { id: x.id, row: x.row, photo: x.photo }); if (!(await link(request, env, merchant, row))) linked = r.off; }
    return { linked, paid: r.off ? null : { cents: r.plan.cents, supplier: r.plan.supplier, ...(r.plan.cheque ? { cheque: r.plan.cheque } : {}) } };
  },
};
export async function onRequestPost({ request, env }) {
  const b = await bodyOf(request, 12000); if (!b) return json({ error: 'body' }, 400); if (!env || !env.DB) return json({ error: 'db' }, 503);
  const merchant = String(b.merchant || '').slice(0, 64), op = String(b.op || ''); const actor = await ledgerActor(request, env, merchant, { write: true }); if (!actor) return json({ error: 'forbidden' }, 403);
  try {
    const books = Object.prototype.hasOwnProperty.call(BOOKS, op) && BOOKS[op]; if (books) { const r = await books(env, merchant, b, actor.name); return json({ ok: true, ...r, linked: await link(request, env, merchant, r.row) }); }
    if (op === 'wrote') return json({ ok: true, ...(await wrote(env, merchant, b)) });
    if (Object.prototype.hasOwnProperty.call(DEBTS, op)) return json({ ok: true, ...(await DEBTS[op](request, env, merchant, b, actor.name)) });
    if (!Object.prototype.hasOwnProperty.call(MEMO, op)) return json({ error: 'op' }, 400);
    const memo = await mutateDoc(env, merchant, 'kiwiai', {}, (d) => MEMO[op](obj(d), b)); if (!memo) return json({ error: 'busy' }, 503);
    return json({ ok: true, tax: obj(memo.tax), filed: obj(memo.filed), goals: obj(memo.goals), reminders: list(memo.reminders), notes: list(memo.notes), people: obj(memo.people) });
  } catch (e) { if (e instanceof No) return json({ error: e.code }, e.code === 'busy' ? 503 : e.code === 'gone' ? 404 : 400); console.error('kiwi-ai save', op.slice(0, 20), e && e.message); return json({ error: 'failed' }, 500); }
}
