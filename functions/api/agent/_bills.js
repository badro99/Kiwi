/* Kiwi AI · une facture pas encore payée, et le paiement d'un fournisseur. Appelé par le bouton d'une fiche (save.js), jamais
 * par le modèle.
 *
 * La mémoire (`kiwiai`) tient le plan : `bills` = une facture à payer, avec sa TVA ; `paid` = un paiement et ce qu'il règle.
 * Le plan s'écrit d'abord, d'un seul coup ; les livres suivent, et chaque pas se rejoue sans rien compter deux fois :
 *   une facture à payer   → une ligne `bill` du grand livre, du reste dû (page Fournisseurs) ;
 *   un paiement           → une dépense avec sa part de TVA pour chaque facture notée ici, un paiement du grand livre pour le reste
 *                           (ce que la page Fournisseurs aurait écrit) ;
 *   un paiement par chèque → le chèque entre dans la page Chèques, avec sa date : c'est lui qui solde le compte (_cheques.js) et qui
 *                           compte comme dépense, pour tout son montant. La part qui règle une facture notée ici reste donc sur la
 *                           ligne `bill`, face au chèque, et sa TVA se lit dans `pays` (_shop-data.js › bills), au jour du chèque.
 * Annuler efface le plan et refait les mêmes pas. */
import { ledgerEntryStatement } from '../_ledger.js';
import { createSupplier, findSupplierByName, getSupplier, updateSupplier } from '../_suppliers.js';
import { mutateDoc, readDoc } from '../_doc-cas.js';
import { chequesReady, createCheque, merchantDays, moveCheque } from '../_cheques.js';
import { openShop } from './_shop-data.js';
import { owing } from '../../../assets/kiwi-ai/core/owed.mjs';
import { settle, restOf, vatShare } from '../../../assets/kiwi-ai/core/settle.mjs';
import { refOf } from '../../../assets/kiwi-ai/core/bill.mjs';
import { METHODS, isCategory } from '../../../assets/expenses/engine.js';

export class No extends Error { constructor(code) { super(code); this.code = code; } }
const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, ID = /^[A-Za-z0-9_-]{3,56}$/;
export const realDay = (d) => typeof d === 'string' && DAY.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const text = (v, n) => String(v == null ? '' : v).replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
const named = (v) => { if (typeof v !== 'string' || !ID.test(v) || v in {}) throw new No('id'); return v; }, money = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n <= 0 || n > 1e11) throw new No('amount'); return n; };

/* Ce que le grand livre porte encore de cette facture : ce qu'un chèque a payé y reste, le chèque est en face. */
const onBooks = (b) => Math.max(0, b.cents - (b.pays || []).reduce((t, p) => t + (p.chq ? 0 : p.cents), 0));
/* La mémoire reste petite : les factures soldées et les vieux paiements partent les premiers. */
const MOST = 300, SPAN = 420 * 864e5;
const trimBills = (B) => { const now = Date.now(), L = Object.entries(B).filter(([, b]) => restOf(b) > 0 || now - (b.at || 0) < SPAN); if (L.length > MOST) L.sort((a, b) => (restOf(a[1]) > 0 ? 1 : 0) - (restOf(b[1]) > 0 ? 1 : 0) || (a[1].at || 0) - (b[1].at || 0)); return Object.fromEntries(L.slice(-MOST)); };
const trimPaid = (P) => Object.fromEntries(Object.entries(P).sort((a, b) => (a[1].at || 0) - (b[1].at || 0)).slice(-MOST));

/* La fiche du fournisseur : la sienne, celle du même nom (sortie des archives), ou une nouvelle. L'ICE vit sur elle. */
async function cardOf(env, merchant, name, ice) {
  const s = await findSupplierByName(env, merchant, name); if (!s) { const r = await createSupplier(env, merchant, { name, ice }, { source: 'kiwi-ai' }); if (!r.ok) throw new No('busy'); return r.supplier; }
  const patch = { ...(Number(s.archived) === 1 ? { archived: false } : {}), ...(ice && String(s.ice || '').replace(/\D/g, '') !== ice ? { ice } : {}) }; if (!Object.keys(patch).length) return s; const r = await updateSupplier(env, merchant, s.id, patch); if (!r.ok) throw new No('busy'); return r.supplier || s;
}

/* Le grand livre montre le reste dû de cette facture, sur une seule ligne vivante : l'ancienne s'archive, la nouvelle s'écrit, dans
 * le même lot. La clé porte l'heure de naissance et la version : effacer puis renoter la même fiche ne retombe jamais sur une ligne
 * archivée. La facture se relit avant et après : si deux gestes se croisent, c'est le dernier état qui reste écrit. */
async function mirror(env, merchant, id, by) {
  const read = async () => own(obj(obj((await readDoc(env, merchant, 'kiwiai', {})).data).bills), id), mark = (b) => (b ? `${(b.at || 0).toString(36)}-${b.v}` : ''), head = `kiwi:${id}:`; let b = await read();
  for (let i = 0; i < 4; i++) {
    const left = b ? onBooks(b) : 0, key = left > 0 ? head + mark(b) : '', steps = [env.DB.prepare('UPDATE money_ledger SET archived = 1, voided_by = ? WHERE merchant = ? AND idem_key >= ? AND idem_key < ? AND idem_key <> ? AND archived = 0').bind(by, merchant, head, `kiwi:${id};`, key)];
    if (key) { const e = ledgerEntryStatement(env, merchant, { idemKey: key, amountCents: left, direction: 'in', partyType: 'supplier', partyId: b.supplierId, date: b.date, kind: 'bill', method: 'other', ref: b.ref, note: b.note, createdBy: by }); if (!e.ok) throw new No('busy'); steps.push(e.statement, env.DB.prepare("UPDATE money_ledger SET archived = 0, voided_by = '' WHERE merchant = ? AND idem_key = ? AND archived = 1").bind(merchant, key)); }
    let now; try { await env.DB.batch(steps); now = await read(); } catch (_) { throw new No('busy'); } if (mark(now) === mark(b)) return; b = now;
  }
  throw new No('busy');
}

/* « Pas encore payée ». Corriger la fiche et réenregistrer remplace ; annuler l'efface, sauf si une partie est déjà payée. */
export async function owe(env, merchant, b, by) {
  const id = named(b.id); let next = null;
  if (!b.off) {
    const r = obj(b.row), cents = money(r.amountCents), vatCents = Number(r.vatCents) || 0, name = text(r.supplier, 80), note = text(r.note, 200); if (!name) throw new No('supplier'); if (!realDay(r.date)) throw new No('day'); if (r.due && !realDay(r.due)) throw new No('due'); if (!Number.isSafeInteger(vatCents) || vatCents < 0 || vatCents >= cents) throw new No('vat');
    const ice = String(b.ice || '').replace(/\D/g, ''); if (ice && ice.length !== 15) throw new No('ice'); const s = await cardOf(env, merchant, name, ice);
    next = { supplierId: String(s.id), supplier: String(s.name), date: r.date, ...(r.due ? { due: r.due } : {}), cents, vatCents, category: isCategory(r.category) ? r.category : 'other', note, ref: refOf(note), ...(r.source === 'scan' ? { scan: true } : {}) };
  }
  const memo = await mutateDoc(env, merchant, 'kiwiai', {}, (d) => {
    const m = obj(d), B = { ...obj(m.bills) }, was = own(B, id); if (was && (was.pays || []).length) throw new No('paid');
    if (b.off) { delete B[id]; return { ...m, bills: B }; } B[id] = { ...next, v: (was ? was.v : 0) + 1, at: was ? was.at : Date.now(), ...(was && was.photo ? { photo: true } : {}), pays: [] }; return { ...m, bills: trimBills(B) };
  });
  if (!memo) throw new No('busy'); const now = own(obj(memo.bills), id); await mirror(env, merchant, id, by); return { bill: now ? { id, supplier: now.supplier, cents: now.cents } : null };
}

/* Son numéro, donné après coup : il suit la facture, pour ce qu'il en reste à payer et pour la part payée par chèque, qui n'a pas de ligne
 * dans les dépenses. `id` : une dépense du plan (« k_2 », la deuxième) ou une part payée par chèque (_shop-data.js › byCheque). */
const billOf = (m, id) => { const /** @type {any} */ c = /^(.+)_(\d+)$/.exec(String(id)), P = c && own(obj(m.paid), c[1]), p = P && (P.parts || [])[c[2] - 1]; return p ? p.bill : Object.keys(obj(m.bills)).find((k) => (m.bills[k].pays || []).some((y, i) => y.chq && `${y.id}_${k}_${i + 1}` === id)) || ''; };
export async function numberIt(env, merchant, id, tag, by) {
  if (!billOf(obj((await readDoc(env, merchant, 'kiwiai', {})).data), id)) return null; let hit = null, key = '';
  const memo = await mutateDoc(env, merchant, 'kiwiai', {}, (d) => {
    const m = obj(d), k = billOf(m, id), x = k ? own(obj(m.bills), k) : null; hit = x ? { supplier: x.supplier } : null; if (!x || !tag) return m;
    const note = [tag, x.note].filter(Boolean).join(' · ').slice(0, 200); key = k; return { ...m, bills: { ...m.bills, [k]: { ...x, v: x.v + 1, note, ref: refOf(note) } } };
  });
  if (!memo) throw new No('busy'); if (key) await mirror(env, merchant, key, by); return hit;
}

/* Un chèque daté de plus tard paie ce jour-là : la TVA l'attend. */
const paidDay = (plan) => (plan.cheque && plan.cheque.due > plan.date ? plan.cheque.due : plan.date);
/* Les dépenses d'un plan : une par facture réglée, au nom de cette facture. Une part seulement : « acompte », et sa TVA. */
const rowsOf = (id, plan, B) => (plan.cheque ? [] : plan.parts).map((p, i) => { const b = own(B, p.bill) || {}; return { id: `${id}_${i + 1}`, photo: b.photo ? p.bill : null, row: { date: plan.date, amountCents: p.cents, vatCents: p.vatCents, supplier: plan.supplier, category: b.category || 'other', method: plan.method, note: [b.note, p.cents < b.cents ? (restOf(b) > 0 ? 'Acompte' : 'Solde') : ''].filter(Boolean).join(' · ').slice(0, 200), source: b.scan ? 'scan' : 'manual' } }; });
const payKey = (id, plan) => `sup:kiwi:${id}:${plan.at.toString(36)}`, chqKey = (id, plan) => `kiwi-${id}-${plan.at.toString(36)}`;
/* Reprendre un chèque : seulement s'il n'est ni débité ni revenu ; après, c'est à la page Chèques de le dire. */
async function takeBack(env, merchant, key, by, now) {
  const c = await env.DB.prepare('SELECT id, status FROM cheques WHERE merchant = ? AND idem_key = ?').bind(merchant, key).first(); if (!c || c.status === 'cancelled') return; if (c.status !== 'issued') throw new No('cashed');
  const r = await moveCheque(env, merchant, c.id, { requestId: 'kiwi-off-' + c.id, to: 'cancelled', reason: 'Paiement annulé dans Kiwi AI' }, { actor: by, only: '', today: await merchantDays(env, merchant, now) }); if (!r.ok) throw new No(r.error === 'illegal-transition' ? 'cashed' : 'busy');
}

/* Payer : le plan se calcule sur ce qui est dû maintenant, pas sur ce que la fiche montrait. Le même identifiant deux fois : le
 * même plan. → { plan, rows } : les dépenses à écrire (save.js les passe par la porte des dépenses). */
export async function pay(env, merchant, b, by, now = Date.now()) {
  const id = named(b.id), kept = own(obj(obj((await readDoc(env, merchant, 'kiwiai', {})).data).paid), id); let plan = b.off ? null : kept, gone = null, touched = [];
  if (b.off && !kept) throw new No('gone'); if (b.off && kept.cheque) await takeBack(env, merchant, chqKey(id, kept), by, now);
  let /** @type {any} */ asked = null; if (!b.off && !plan) {
    const cents = money(b.amountCents), date = b.date, method = METHODS.includes(b.method) ? b.method : null; if (!realDay(date) || Date.parse(date) > now + 36 * 36e5) throw new No('day'); if (!method) throw new No('method'); const card = await getSupplier(env, merchant, b.supplierId); if (!card) throw new No('supplier');
    const s = (await owing(await openShop(env, merchant, { now }))).find((x) => x.id === String(card.id)); if (!s || !(s.cents > 0)) throw new No('settled'); const q = method === 'cheque' ? obj(b.cheque) : null; if (q && q.date && !realDay(q.date)) throw new No('due');
    asked = { cents, date, method, cheque: q && (await chequesReady(env)) ? { due: q.date || date, number: text(q.number, 40) } : null, supplier: String(card.name), supplierId: String(card.id), ...settle(s.debts, cents, typeof b.bill === 'string' ? b.bill : '') };
  }
  const memo = await mutateDoc(env, merchant, 'kiwiai', {}, (d) => {
    const m = obj(d), B = { ...obj(m.bills) }, P = { ...obj(m.paid) }; touched = [];
    if (b.off) { gone = own(P, id); if (!gone) return m; for (const p of gone.parts) { const x = own(B, p.bill); if (x) { B[p.bill] = { ...x, v: x.v + 1, pays: x.pays.filter((y) => y.id !== id) }; touched.push(p.bill); } } delete P[id]; return { ...m, bills: B, paid: P }; }
    const was = own(P, id); if (was) { plan = was; touched = was.parts.map((p) => p.bill); return m; }
    plan = { at: now, supplierId: asked.supplierId, supplier: asked.supplier, cents: asked.cents, date: asked.date, method: asked.method, ...(asked.cheque ? { cheque: asked.cheque } : {}), note: text(b.note, 200), ledger: asked.rest, parts: [] };
    for (const p of asked.parts) {
      if (!p.bill) { plan.ledger += p.cents; continue; } const x = own(B, p.bill); if (!x || restOf(x) < p.cents) throw new No('busy');
      const vatCents = vatShare(x, p.cents); plan.parts.push({ bill: p.bill, cents: p.cents, vatCents }); B[p.bill] = { ...x, v: x.v + 1, pays: [...(x.pays || []), { id, cents: p.cents, vatCents, date: paidDay(plan), ...(plan.cheque ? { chq: true } : {}) }] }; touched.push(p.bill);
    }
    P[id] = plan; return { ...m, bills: B, paid: trimPaid(P) };
  });
  if (!memo) throw new No('busy'); const B = obj(memo.bills), P = b.off ? gone || kept : plan, key = payKey(id, P);
  if (P.cheque) {
    if (!b.off) { const r = await createCheque(env, merchant, { idemKey: chqKey(id, P), direction: 'issued', amountCents: P.cents, number: P.cheque.number, receptionDate: P.date, dueDate: P.cheque.due, partyType: 'supplier', partyId: P.supplierId, partyName: P.supplier, note: P.note }, { actor: by, source: 'kiwi-ai', today: await merchantDays(env, merchant, now) }).catch(() => ({ ok: false })); if (!r.ok) throw new No('busy'); }
  } else if (P.ledger > 0) {
    try {
      if (b.off) await env.DB.prepare('UPDATE money_ledger SET archived = 1, voided_by = ? WHERE merchant = ? AND idem_key = ? AND archived = 0').bind(by, merchant, key).run();
      else { const e = ledgerEntryStatement(env, merchant, { idemKey: key, amountCents: P.ledger, direction: 'out', partyType: 'supplier', partyId: P.supplierId, date: P.date, kind: 'payment', method: P.method, note: P.note, createdBy: by }); if (!e.ok) throw new No('busy'); await e.statement.run(); }
    } catch (_) { throw new No('busy'); }
  }
  for (const k of [...new Set(touched)]) await mirror(env, merchant, k, by);
  return { plan: P, rows: rowsOf(id, P, B), off: !!b.off };
}
