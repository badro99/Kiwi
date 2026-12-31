import { ublDocument, ublFileName, saleInvoiceDoc } from '../../../assets/invoicing/ubl.mjs';
import { storeZip } from '../wallet/_zip.js';
import { fail, parseJson, validDay } from './_shared.js';
import { getRow, presentFull, sellerSnapshot } from './_documents.js';
import { businessBoundary, addBusinessDays, businessDate, merchantZone } from '../_business-day.js';
// Contrat interne : reçoit ctx authentifié { env, db, merchant } et l'URL de GET /api/invoices ;
// rend une Response (XML ou zip), ou lève Fail. Lecture seule : rien n'est écrit, rien n'est journalisé.

/* Export UBL 2.1 des documents ÉMIS (factures et avoirs numérotés).
 *   GET /api/invoices?merchant=…&format=ubl&id=…           → un fichier .xml
 *   GET /api/invoices?merchant=…&format=ubl&sale=…         → la facture faite depuis cette vente
 *   GET /api/invoices?merchant=…&format=ubl&from=…&to=…    → un .zip de la période
 * Les montants, le numéro et l'identité du vendeur viennent de la ligne D1 figée
 * à l'émission. Pour une facture de vente, le serveur y a recalculé les montants et
 * posé l'identité légale de la fiche (functions/api/invoice.js) avant de la figer. */

const MAX_PERIOD_DOCS = 2000;
const MAX_PERIOD_DAYS = 400;

const headers = (type, name) => ({
  'content-type': type,
  'content-disposition': `attachment; filename="${name}"`,
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
});

const REASONS = {
  'ubl-not-issued': 'document non émis',
  'ubl-type': 'type non exportable',
  'ubl-no-lines': 'aucune ligne',
  'ubl-total-mismatch': 'total HT différent de la somme des lignes',
  'ubl-negative-amount': 'montant négatif',
};

/* La facture faite depuis une vente vit dans sale_invoices, figée comme la caisse l'a imprimée ; elle porte un
 * numéro de la même série F. Elle manquait ici, à l'unité comme dans l'export du mois (28 déc. 2026). Sa date est
 * le jour civil du commerce ; une identité incomplète se lit dans la fiche, comme sur la feuille. */
async function saleDocs(ctx, rows) {
  if (!rows.length) return [];
  const zone = await merchantZone(ctx.env, ctx.merchant), live = await sellerSnapshot(ctx, {});
  return rows.map((r) => {
    const snap = parseJson(r.snapshot, {}) || {}, doc = saleInvoiceDoc(snap, businessDate(Number(snap.issuedTs) || Number(r.created_ts), 0, zone));
    doc.number = r.number;
    for (const k of Object.keys(live)) if (!doc.seller[k]) doc.seller[k] = live[k];
    return doc;
  });
}

export async function ublExport(ctx, url) {
  const sale = url.searchParams.get('sale');
  if (sale) {
    const row = await ctx.db.prepare('SELECT number, snapshot, created_ts FROM sale_invoices WHERE merchant = ? AND sale_id = ?').bind(ctx.merchant, String(sale).slice(0, 120)).first();
    if (!row) throw fail(404, 'not-found', 'Document introuvable.');
    const [doc] = await saleDocs(ctx, [row]);
    let xml;
    try { xml = ublDocument(doc); } catch (err) { throw fail(409, 'ubl-invalid', REASONS[err && err.message] || 'Export impossible.'); }
    return new Response(xml, { status: 200, headers: headers('application/xml; charset=utf-8', ublFileName(doc)) });
  }
  const id = url.searchParams.get('id');
  if (id) {
    const row = await getRow(ctx, id);
    if (row.type === 'quote') throw fail(400, 'ubl-quote', 'Un devis ne s’exporte pas en UBL : seules les factures et les avoirs émis.');
    if (row.number == null || row.status === 'draft') throw fail(409, 'not-issued', 'Le document n’est pas émis.');
    const doc = await presentFull(ctx, row);
    let xml;
    try { xml = ublDocument(doc); } catch (err) { throw fail(409, 'ubl-invalid', REASONS[err && err.message] || 'Export impossible.'); }
    return new Response(xml, { status: 200, headers: headers('application/xml; charset=utf-8', ublFileName(doc)) });
  }

  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (!validDay(from) || !validDay(to)) throw fail(400, 'invalid-period', 'Période attendue : from et to (AAAA-MM-JJ).');
  if (from > to) throw fail(400, 'invalid-period', 'La date de début dépasse la date de fin.');
  const days = (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000;
  if (days > MAX_PERIOD_DAYS) throw fail(400, 'period-too-long', 'Exportez au plus un an à la fois.');

  const rows = await ctx.db.prepare(
    `SELECT d.id, d.type, d.status, d.number, d.seq, d.issue_date, d.due_date, d.terms_days, d.customer, d.seller,
            d.lines, d.totals, d.payment_method, d.note, d.exemption_mention, o.number AS original_number
       FROM invoice_docs d LEFT JOIN invoice_docs o ON o.id = d.original_id AND o.merchant = d.merchant
      WHERE d.merchant = ? AND d.type IN ('invoice', 'credit_note') AND d.number IS NOT NULL AND d.status != 'draft'
        AND d.issue_date >= ? AND d.issue_date <= ?
      ORDER BY d.type DESC, d.issue_date, d.seq LIMIT ${MAX_PERIOD_DOCS + 1}`
  ).bind(ctx.merchant, from, to).all();
  const list = (rows && rows.results) || [];
  const zone = await merchantZone(ctx.env, ctx.merchant), start = businessBoundary(from, 0, zone), end = businessBoundary(addBusinessDays(to, 1), 0, zone);
  const sold = await ctx.db.prepare(
    `SELECT number, seq, snapshot, created_ts FROM sale_invoices
      WHERE merchant = ? AND created_ts >= ? AND COALESCE(json_extract(snapshot, '$.issuedTs'), created_ts) >= ? AND COALESCE(json_extract(snapshot, '$.issuedTs'), created_ts) < ?
      ORDER BY seq LIMIT ${MAX_PERIOD_DOCS + 1}`
  ).bind(ctx.merchant, start, start, end).all();
  const fromSales = await saleDocs(ctx, (sold && sold.results) || []);
  if (list.length + fromSales.length > MAX_PERIOD_DOCS) throw fail(413, 'period-too-large', 'Trop de documents sur cette période : exportez-la en plusieurs fois.');

  const enc = new TextEncoder();
  const files = [];
  const skipped = [];
  const names = new Set();
  const docs = list.map((r) => ({
    type: r.type, status: r.status, number: r.number, issueDate: r.issue_date, dueDate: r.due_date,
    termsDays: r.terms_days == null ? null : Number(r.terms_days),
    customer: parseJson(r.customer, {}), seller: parseJson(r.seller, null),
    lines: parseJson(r.lines, []), totals: parseJson(r.totals, {}),
    paymentMethod: r.payment_method || null, note: r.note || '', exemptionMention: r.exemption_mention || '',
    originalNumber: r.original_number || null,
  }));
  for (const doc of docs.concat(fromSales)) {
    try {
      const xml = ublDocument(doc);
      const folder = doc.type === 'credit_note' ? 'avoirs/' : 'factures/';
      let name = folder + ublFileName(doc);
      for (let n = 2; names.has(name); n++) name = folder + ublFileName(doc).replace(/\.xml$/, `-${n}.xml`);
      names.add(name);
      files.push({ name, data: enc.encode(xml) });
    } catch (err) {
      skipped.push(`${doc.number} : ${REASONS[err && err.message] || 'export impossible'}`);
    }
  }
  const invoices = files.filter((f) => f.name.startsWith('factures/')).length;
  const credits = files.length - invoices;
  const readme = [
    `Export UBL 2.1 · ${ctx.merchant} · du ${from} au ${to}`,
    `${invoices} facture(s), ${credits} avoir(s) émis.`,
    '',
    'Chaque fichier suit les schémas OASIS UBL 2.1 (Invoice-2 et CreditNote-2).',
    'Montants en MAD, TVA par taux telle qu’imprimée sur la facture.',
    'Identifiants : ICE, IF, RC et TP (patente) en PartyIdentification.',
    '',
    'À savoir : au 5 décembre 2026, la DGI n’a publié ni format, ni plateforme,',
    'ni calendrier pour la facture électronique (CGI art. 145-IX). Ce fichier',
    'n’est pas un dépôt auprès de la DGI : c’est un export dans une norme ouverte,',
    'lisible par un logiciel comptable ou un prestataire.',
    ...(skipped.length ? ['', 'Non exportés :', ...skipped] : []),
    '',
  ].join('\r\n');
  files.unshift({ name: 'LISEZMOI.txt', data: enc.encode(readme) });
  const zip = storeZip(files);
  return new Response(zip, { status: 200, headers: headers('application/zip', `ubl-${from}_${to}.zip`) });
}
