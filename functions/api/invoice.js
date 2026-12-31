// POST /api/invoice — Création ou réouverture de facture à partir d'une vente D1.
// GET  /api/invoice — Liste des factures de vente d'un établissement.
//
// Règles architecturales (non négociables) :
// 1. Une vente = une seule facture, numérotée séquentiellement par établissement (F-AAAA-0001).
// 2. Idempotence D1 absolue : PRIMARY KEY (merchant, sale_id). Un second appel renvoie
//    le snapshot figé d'origine.
// 3. Authentification tenantFor (session gérant, caisse appairée, console opérateur).
// 4. Bornage et validation stricts (ICE 15 chiffres, nom <= 80 car.), zéro log de données métier.

import { tenantFor } from './_private.js';
import { json } from '../auth/_lib.js';
import { iceCompact, iceProblem, ICE_DETAIL } from './_ice.js';
import { businessDate, merchantZone } from './_business-day.js';
import { allocateNumber } from './_invoice-series.js';
import { reconcileInvoiceSnapshot, sealSeller } from './_invoice-reconcile.js';

export function validateCustomer(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 80);
  const iceRaw = iceCompact(String(raw.ice || '').trim());
  const ifNum = String(raw.if || raw.ifNum || '').trim().slice(0, 30);

  const iceBad = iceProblem(iceRaw);
  if (iceBad) {
    const err = new Error('invalid-ice');
    err.reason = iceBad;
    throw err;
  }

  if (!name && !iceRaw && !ifNum) return null;
  return {
    name: name || '',
    ice: iceRaw || '',
    if: ifNum || '',
  };
}

export function formatInvoiceNumber(year, seq) {
  // Pas de repli sur l'horloge du Worker : l'année vient du fuseau du commerce.
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2999) throw new Error('invalid-series-year');
  const s = Math.max(1, Number(seq) || 1);
  return `F-${y}-${String(s).padStart(4, '0')}`;
}

export async function ensureInvoiceSchema(db) {
  // Schema owned by migrations 0001–0010.
}

export async function getOrCreateSaleInvoice(env, merchant, saleId, customerData, clientSnapshot) {
  if (!env || !env.DB) throw new Error('no-db');
  await ensureInvoiceSchema(env.DB);

  // 1. Vérifier si la facture existe déjà pour cette vente
  const existing = await env.DB.prepare(
    'SELECT merchant, seq, number, sale_id, customer, snapshot, created_ts FROM sale_invoices WHERE merchant = ? AND sale_id = ?'
  ).bind(merchant, saleId).first();

  if (existing) {
    let parsedSnap = null;
    try { parsedSnap = JSON.parse(existing.snapshot); } catch (_) {}
    let parsedCust = null;
    try { parsedCust = existing.customer ? JSON.parse(existing.customer) : null; } catch (_) {}
    return {
      existing: true,
      seq: Number(existing.seq),
      number: existing.number,
      saleId: existing.sale_id,
      customer: parsedCust,
      snapshot: parsedSnap,
      createdTs: Number(existing.created_ts),
    };
  }

  /* Le filet ne vérifiait QUE l'existence — littéralement `SELECT 1`. Tout ce
   * qui s'imprime sur la facture venait ensuite du client sans jamais être
   * confronté à la vente : montants, lignes, TVA, et l'horodatage qui décide de
   * l'année du numéro officiel. On pouvait donc stocker une facture antidatée
   * dans un exercice clos, d'un montant choisi, contre une vente déjà annulée.
   * On lit maintenant la vente pour de bon. */
  const saleRow = await env.DB.prepare(
    'SELECT ts, void_ts, amount, amount_cents, lines, ref, label FROM sales WHERE merchant = ? AND id = ?'
  ).bind(merchant, saleId).first();

  if (!saleRow) {
    const err = new Error('unknown-sale');
    err.status = 404;
    throw err;
  }

  // Une vente annulée ne donne pas lieu à une facture : c'est un avoir.
  if (saleRow.void_ts) {
    const err = new Error('sale-voided');
    err.status = 409;
    throw err;
  }

  // 2. Création d'une nouvelle facture avec retry sur collision séquentielle
  const customer = validateCustomer(customerData);
  const now = Date.now();

  const snap = clientSnapshot && typeof clientSnapshot === 'object' ? { ...clientSnapshot } : {};

  // Keep the sale's civil calendar year in its merchant's timezone. Invoice
  // numbering uses midnight, independently of the till's 05:00 business day.
  const saleTs = Number(saleRow.ts) || now;
  const askedTs = Number(snap.issuedTs);
  const issuedTs = Number.isFinite(askedTs)
    ? Math.min(Math.max(askedTs, saleTs), now)
    : now;
  const year = Number(businessDate(saleTs, 0, await merchantZone(env, merchant)).slice(0, 4));

  /* Le total imprimé doit être celui encaissé. `totals.ttc` est en dirhams
   * (assets/invoice.js le construit depuis amountCents/100), la colonne en
   * centimes fait foi. On refuse tout écart, même un centime,
   * plutôt que de réécrire le champ : corriger le seul TTC laisserait un
   * document dont HT + TVA ne retombent plus dessus. Les lignes d'avant la
   * migration n'ont qu'un montant en dirhams entiers : rien à confronter. */
  if (saleRow.amount_cents != null) {
    const saleCents = Number(saleRow.amount_cents);
    const askedTtc = snap.totals && Number(snap.totals.ttc);
    if (Number.isFinite(saleCents) && Number.isFinite(askedTtc)
        && Math.round(askedTtc * 100) !== saleCents) {
      const err = new Error('total-mismatch');
      err.status = 409;
      throw err;
    }
  }

  // Un détail HT/TVA fourni doit rester positif et retomber sur le TTC.
  if (snap.totals && (snap.totals.ht != null || snap.totals.tva != null)) {
    const { ht, tva, ttc } = snap.totals;
    if (![ht, tva, ttc].every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0)
        || Math.round(ht * 100) + Math.round(tva * 100) !== Math.round(ttc * 100)) {
      const err = new Error('tax-total-mismatch');
      err.status = 409;
      throw err;
    }
  }

  /* Le TTC est celui de la vente ; le taux doit être un taux que le moteur
   * v2 accepte (même série F) ; HT et TVA sont recalculés depuis l'un et
   * l'autre, et les lignes sont celles de la vente. Ce que la caisse a envoyé
   * de différent est remplacé et noté dans `snapshot.reconciled`
   * (functions/api/_invoice-reconcile.js). */
  reconcileInvoiceSnapshot(snap, saleRow);
  await sealSeller(env, merchant, snap);

  /* Le numéro vient de l'allocateur commun (functions/api/_invoice-series.js) :
   * la série F est PARTAGÉE avec les factures saisies au tableau de bord
   * (invoices.js). La réservation dans `invoice_series` et l'INSERT de la
   * facture partent dans le même `DB.batch`, donc dans la même transaction :
   * les deux chemins ne peuvent jamais distribuer le même numéro, et une
   * collision (deux appareils au même instant) annule le lot et recommence. */
  const custStr = customer ? JSON.stringify(customer) : null;
  let allocated;
  try {
    allocated = await allocateNumber(env, merchant, 'F', year, {
      docRef: saleId,
      extra: (seq, number) => {
        snap.number = number;
        snap.issuedTs = issuedTs;
        if (customer) snap.customer = customer;
        return [env.DB.prepare(
          'INSERT INTO sale_invoices (merchant, seq, number, sale_id, customer, snapshot, created_ts) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).bind(merchant, seq, number, saleId, custStr, JSON.stringify(snap), now)];
      },
    });
  } catch (err) {
    const msg = String(err?.message || err || '');
    // Collision sur (merchant, sale_id) : un autre appareil a facturé cette vente
    // entre-temps. Le lot est annulé, la réservation avec lui ; on rend l'existante.
    if (msg.includes('sale_invoices.sale_id') || msg.includes('PRIMARY KEY')) {
      const row = await env.DB.prepare(
        'SELECT merchant, seq, number, sale_id, customer, snapshot, created_ts FROM sale_invoices WHERE merchant = ? AND sale_id = ?'
      ).bind(merchant, saleId).first();
      if (row) {
        let s = null, c = null;
        try { s = JSON.parse(row.snapshot); } catch (_) {}
        try { c = row.customer ? JSON.parse(row.customer) : null; } catch (_) {}
        return {
          existing: true,
          seq: Number(row.seq),
          number: row.number,
          saleId: row.sale_id,
          customer: c,
          snapshot: s,
          createdTs: Number(row.created_ts),
        };
      }
    }
    throw err;
  }

  return {
    existing: false,
    seq: allocated.seq,
    number: allocated.number,
    saleId: saleId,
    customer: customer,
    snapshot: snap,
    createdTs: now,
  };
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }

  const asked = String((body && body.merchant) || '').slice(0, 64).trim();
  if (!asked) return json({ error: 'no-merchant' }, 400);

  const merchant = await tenantFor(request, env, asked, { strict: true });
  if (!merchant) return json({ error: 'forbidden-merchant' }, 403);

  const saleId = String((body && (body.saleId || body.sale_id)) || '').slice(0, 120).trim();
  if (!saleId) return json({ error: 'missing-sale-id' }, 400);

  let customerData = body.customer || null;
  try {
    customerData = validateCustomer(customerData);
  } catch (err) {
    if (err?.message === 'invalid-ice') {
      return json({ error: 'invalid-ice', reason: err.reason || 'length', detail: ICE_DETAIL[err.reason] || ICE_DETAIL.length }, 400);
    }
    return json({ error: 'invalid-customer' }, 400);
  }

  const clientSnapshot = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : null;

  try {
    const result = await getOrCreateSaleInvoice(env, merchant, saleId, customerData, clientSnapshot);
    return json({ ok: true, invoice: result });
  } catch (e) {
    if (e?.message === 'unknown-sale' || e?.status === 404) {
      return json({ error: 'unknown-sale', detail: 'Vente introuvable dans le grand livre D1.' }, 404);
    }
    if (e?.status === 409) return json({ error: String(e.message || 'invoice-conflict') }, 409);
    return json({ error: 'invoice-creation-failed', detail: String(e?.message || e) }, 500);
  }
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return json({ error: 'no-db' }, 503);

  const url = new URL(request.url);
  const asked = String(url.searchParams.get('merchant') || '').slice(0, 64).trim();
  if (!asked) return json({ error: 'no-merchant' }, 400);

  const merchant = await tenantFor(request, env, asked, { strict: false });
  if (!merchant) return json({ error: 'forbidden-merchant' }, 403);

  await ensureInvoiceSchema(env.DB);

  const saleId = url.searchParams.get('saleId') || url.searchParams.get('sale_id');
  if (saleId) {
    const row = await env.DB.prepare(
      'SELECT merchant, seq, number, sale_id, customer, snapshot, created_ts FROM sale_invoices WHERE merchant = ? AND sale_id = ?'
    ).bind(merchant, String(saleId).slice(0, 120)).first();

    if (!row) return json({ ok: true, invoice: null });
    let s = null, c = null;
    try { s = JSON.parse(row.snapshot); } catch (_) {}
    try { c = row.customer ? JSON.parse(row.customer) : null; } catch (_) {}
    return json({
      ok: true,
      invoice: {
        seq: Number(row.seq),
        number: row.number,
        saleId: row.sale_id,
        customer: c,
        snapshot: s,
        createdTs: Number(row.created_ts),
      }
    });
  }

  const rawCursor = url.searchParams.get('cursor');
  let cursor = null;
  if (rawCursor) {
    try {
      cursor = JSON.parse(atob(rawCursor));
      if (!Array.isArray(cursor) || cursor.length !== 2 || !Number.isSafeInteger(cursor[0]) || typeof cursor[1] !== 'string' || cursor[1].length > 120) throw Error();
    } catch (_) { return json({error:'bad-cursor'},400); }
  }
  // Liste des factures pour ce merchant
  try {
    const { results } = await env.DB.prepare(
      `SELECT merchant, seq, number, sale_id, customer, snapshot, created_ts FROM sale_invoices WHERE merchant = ? ${cursor ? 'AND (created_ts < ? OR (created_ts = ? AND number < ?))' : ''} ORDER BY created_ts DESC, number DESC LIMIT 201`
    ).bind(...(cursor ? [merchant,cursor[0],cursor[0],cursor[1]] : [merchant])).all();

    const list = (results || []).slice(0,200).map((row) => {
      let s = null, c = null;
      try { s = JSON.parse(row.snapshot); } catch (_) {}
      try { c = row.customer ? JSON.parse(row.customer) : null; } catch (_) {}
      return {
        seq: Number(row.seq),
        number: row.number,
        saleId: row.sale_id,
        customer: c,
        snapshot: s,
        createdTs: Number(row.created_ts),
      };
    });

    const last = list[list.length-1];
    const nextCursor = results.length > 200 && last ? btoa(JSON.stringify([last.createdTs,last.number])) : null;
    return json({ ok: true, invoices: list, nextCursor });
  } catch (e) {
    return json({ error: 'query-failed', detail: String(e?.message || e) }, 500);
  }
}
