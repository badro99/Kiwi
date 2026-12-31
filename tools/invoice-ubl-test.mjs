#!/usr/bin/env node
import { migrated } from './fixtures/migrated-tables.cjs';
/* Export UBL 2.1 des factures et avoirs émis (assets/invoicing/ubl.mjs, functions/api/invoices/_ubl-export.js).
 * Vraies routes, schéma migré sur node:sqlite, aucun navigateur. Ce que la suite tient :
 *   · le XML dit ce que la facture émise dit : numéro, dates, ICE/IF/RC/TP, lignes, TVA par taux, TTC ;
 *   · l'avoir pointe vers sa facture d'origine (BillingReference) ;
 *   · l'ordre des éléments suit les xsd:sequence d'UBL 2.1 (listes recopiées des schémas OASIS) ;
 *   · un brouillon, un devis, un autre commerce ou un visiteur sans session n'obtiennent rien ;
 *   · l'export d'une période est un zip lisible : LISEZMOI, factures/, avoirs/, brouillons exclus. */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ublDocument, saleInvoiceDoc, amountOf, xmlText } from '../assets/invoicing/ubl.mjs';
import { __test as ui } from '../assets/invoicing/ubl-ui.js';

const lib = await import('../functions/auth/_lib.js');
const invoices = await import('../functions/api/invoices.js');
const { getOrCreateSaleInvoice } = await import('../functions/api/invoice.js');

/* ── un lecteur XML minimal : éléments, attributs, texte ── */
function parseXml(xml) {
  const root = { name: '#doc', children: [], attrs: {}, text: '' };
  const stack = [root];
  const re = /<\?[^>]*\?>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[0].startsWith('<?')) continue;
    if (m[5] !== undefined) { stack[stack.length - 1].text += m[5]; continue; }
    if (m[1]) { const top = stack.pop(); assert.equal(top.name, m[2], 'balise fermée dans l’ordre'); continue; }
    const attrs = {};
    for (const a of m[3].matchAll(/([\w:.-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    const node = { name: m[2], attrs, children: [], text: '' };
    stack[stack.length - 1].children.push(node);
    if (!m[4]) stack.push(node);
  }
  assert.equal(stack.length, 1, 'document bien formé');
  return root.children[0];
}
const kids = (n, name) => n.children.filter((c) => c.name === name);
const kid = (n, name) => kids(n, name)[0];
const textOf = (n, ...path) => { let cur = n; for (const p of path) { cur = cur && kid(cur, p); } return cur ? cur.text : undefined; };
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/* ── l'ordre des xsd:sequence d'UBL 2.1, recopié des schémas OASIS (maindoc et
 * CommonAggregateComponents-2.1.xsd). Seuls les éléments qu'on peut émettre
 * comptent ; leur ordre relatif doit être celui-ci. ── */
const SEQ = {
  Invoice: ['cbc:UBLVersionID', 'cbc:CustomizationID', 'cbc:ProfileID', 'cbc:ID', 'cbc:IssueDate', 'cbc:DueDate', 'cbc:InvoiceTypeCode', 'cbc:Note', 'cbc:DocumentCurrencyCode', 'cac:BillingReference', 'cac:AccountingSupplierParty', 'cac:AccountingCustomerParty', 'cac:PaymentMeans', 'cac:PaymentTerms', 'cac:AllowanceCharge', 'cac:TaxTotal', 'cac:LegalMonetaryTotal', 'cac:InvoiceLine'],
  CreditNote: ['cbc:UBLVersionID', 'cbc:CustomizationID', 'cbc:ProfileID', 'cbc:ID', 'cbc:IssueDate', 'cbc:CreditNoteTypeCode', 'cbc:Note', 'cbc:DocumentCurrencyCode', 'cac:BillingReference', 'cac:AccountingSupplierParty', 'cac:AccountingCustomerParty', 'cac:PaymentMeans', 'cac:PaymentTerms', 'cac:TaxTotal', 'cac:LegalMonetaryTotal', 'cac:CreditNoteLine'],
  'cac:Party': ['cac:PartyIdentification', 'cac:PartyName', 'cac:PostalAddress', 'cac:PartyTaxScheme', 'cac:PartyLegalEntity', 'cac:Contact'],
  'cac:PostalAddress': ['cbc:StreetName', 'cbc:CityName', 'cac:Country'],
  'cac:PartyTaxScheme': ['cbc:RegistrationName', 'cbc:CompanyID', 'cac:TaxScheme'],
  'cac:PartyLegalEntity': ['cbc:RegistrationName', 'cbc:CompanyID'],
  'cac:Contact': ['cbc:Telephone', 'cbc:ElectronicMail'],
  'cac:PaymentMeans': ['cbc:PaymentMeansCode', 'cbc:PaymentDueDate'],
  'cac:TaxTotal': ['cbc:TaxAmount', 'cac:TaxSubtotal'],
  'cac:TaxSubtotal': ['cbc:TaxableAmount', 'cbc:TaxAmount', 'cac:TaxCategory'],
  'cac:TaxCategory': ['cbc:ID', 'cbc:Percent', 'cbc:TaxExemptionReason', 'cac:TaxScheme'],
  'cac:ClassifiedTaxCategory': ['cbc:ID', 'cbc:Percent', 'cbc:TaxExemptionReason', 'cac:TaxScheme'],
  'cac:LegalMonetaryTotal': ['cbc:LineExtensionAmount', 'cbc:TaxExclusiveAmount', 'cbc:TaxInclusiveAmount', 'cbc:AllowanceTotalAmount', 'cbc:PayableAmount'],
  'cac:InvoiceLine': ['cbc:ID', 'cbc:InvoicedQuantity', 'cbc:LineExtensionAmount', 'cac:Item', 'cac:Price'],
  'cac:CreditNoteLine': ['cbc:ID', 'cbc:CreditedQuantity', 'cbc:LineExtensionAmount', 'cac:Item', 'cac:Price'],
  'cac:Item': ['cbc:Name', 'cac:ClassifiedTaxCategory'],
  'cac:Price': ['cbc:PriceAmount', 'cac:AllowanceCharge'],
  'cac:AllowanceCharge': ['cbc:ChargeIndicator', 'cbc:AllowanceChargeReason', 'cbc:MultiplierFactorNumeric', 'cbc:Amount', 'cbc:BaseAmount', 'cac:TaxCategory'],
  'cac:BillingReference': ['cac:InvoiceDocumentReference'],
  'cac:InvoiceDocumentReference': ['cbc:ID'],
};
function checkOrder(node, where = node.name) {
  const seq = SEQ[node.name];
  if (seq) {
    let last = -1;
    for (const c of node.children) {
      const at = seq.indexOf(c.name);
      assert.ok(at >= 0, `${where} : ${c.name} n’est pas un enfant attendu`);
      assert.ok(at >= last, `${where} : ${c.name} arrive après un élément qu’il doit précéder`);
      last = at;
    }
  }
  for (const c of node.children) checkOrder(c, where + '/' + c.name);
}
function checkXml(xml) {
  const doc = parseXml(xml);
  checkOrder(doc);
  const cents = (s) => Math.round(Number(s) * 100);
  const lineTag = doc.name === 'Invoice' ? 'cac:InvoiceLine' : 'cac:CreditNoteLine';
  const lines = kids(doc, lineTag).reduce((s, l) => s + cents(textOf(l, 'cbc:LineExtensionAmount')), 0);
  const off = kids(doc, 'cac:AllowanceCharge').reduce((s, a) => s + cents(textOf(a, 'cbc:Amount')), 0);
  const tax = kid(doc, 'cac:TaxTotal');
  const subs = kids(tax, 'cac:TaxSubtotal');
  assert.equal(subs.reduce((s, x) => s + cents(textOf(x, 'cbc:TaxAmount')), 0), cents(textOf(tax, 'cbc:TaxAmount')), 'TVA = somme des sous-totaux');
  assert.equal(subs.reduce((s, x) => s + cents(textOf(x, 'cbc:TaxableAmount')), 0), lines - off, 'bases = somme des lignes, moins les remises du ticket');
  const total = kid(doc, 'cac:LegalMonetaryTotal');
  assert.equal(cents(textOf(total, 'cbc:LineExtensionAmount')), lines, 'total HT = somme des lignes');
  assert.equal(cents(textOf(total, 'cbc:TaxInclusiveAmount')), lines - off + cents(textOf(tax, 'cbc:TaxAmount')), 'TTC = HT + TVA');
  assert.equal(cents(textOf(total, 'cbc:TaxExclusiveAmount')), lines - off, 'HT = lignes moins remises');
  for (const el of [kid(tax, 'cbc:TaxAmount'), kid(total, 'cbc:PayableAmount')]) assert.equal(el.attrs.currencyID, 'MAD');
  return doc;
}

/* ── module pur ── */
assert.equal(amountOf(0), '0.00');
assert.equal(amountOf(5), '0.05');
assert.equal(amountOf(123456), '1234.56');
assert.throws(() => amountOf(-1), /ubl-negative-amount/);
assert.equal(xmlText('a<b & "c"\u0001'), 'a&lt;b &amp; &quot;c&quot;');
const base = {
  type: 'invoice', status: 'issued', number: 'F-2026-00001', issueDate: '2026-12-01', dueDate: '2026-12-31',
  seller: { name: 'S', ice: '001234567000062' }, customer: { name: 'C' },
  lines: [{ description: 'x', qty: 1, unitHT: 1000, discountPct: 0, vatRate: 20 }],
  totals: { htCents: 1000, vatCents: 200, ttcCents: 1200, byRate: [{ rate: 20, baseCents: 1000, vatCents: 200 }] },
};
checkXml(ublDocument(base));
assert.throws(() => ublDocument({ ...base, status: 'draft' }), /ubl-not-issued/, 'un brouillon ne s’exporte pas');
assert.throws(() => ublDocument({ ...base, number: null }), /ubl-not-issued/);
assert.throws(() => ublDocument({ ...base, type: 'quote' }), /ubl-type/, 'un devis ne s’exporte pas');
assert.throws(() => ublDocument({ ...base, lines: [] }), /ubl-no-lines/);
assert.throws(() => ublDocument({ ...base, totals: { ...base.totals, htCents: 999 } }), /ubl-total-mismatch/, 'un total altéré est refusé');
assert.deepEqual(ui.previousMonth('2026-12-05'), ['2026-11-01', '2026-11-30']);
assert.deepEqual(ui.previousMonth('2026-01-15'), ['2025-12-01', '2025-12-31']);
assert.deepEqual(ui.previousMonth('2028-03-01'), ['2028-02-01', '2028-02-29']);
for (const lang of ['fr', 'en', 'ar']) {
  const t = ui.pick(lang);
  for (const [, body] of t.sections) assert.ok(!/—/.test(body), `${lang} : pas de tiret cadratin`);
  assert.equal(t.sources.length, Object.keys(ui.SOURCES).length, `${lang} : chaque source citée`);
  assert.ok(t.sections.length === ui.pick('fr').sections.length, `${lang} : mêmes sections qu’en français`);
}

/* ── vraies routes ── */
const SECRET = 'invoice-ubl-secret-0123456789abcdef', SHOP = 'ubl-shop', OTHER = 'ubl-other', now = Date.now();
const db = new DatabaseSync(':memory:');
migrated(db);
db.prepare(`INSERT INTO accounts (id,email,business,salt,hash,created_ts,status) VALUES ('acc-u','u@ubl.test','UBL Shop','s','h',?,'active')`).run(now);
db.prepare(`INSERT INTO accounts (id,email,business,salt,hash,created_ts,status) VALUES ('acc-o','o@ubl.test','Other','s','h',?,'active')`).run(now);
db.prepare(`INSERT INTO merchant_config (merchant,features,type,account_id,name,status,till_epoch,updated_ts) VALUES (?,'{}','boutique','acc-u','UBL Shop','active',0,?)`).run(SHOP, now);
db.prepare(`INSERT INTO merchant_config (merchant,features,type,account_id,name,status,till_epoch,updated_ts) VALUES (?,'{}','boutique','acc-o','Other','active',0,?)`).run(OTHER, now);
db.prepare(`INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,'business',?,1,?)`).run(SHOP, JSON.stringify({
  name: 'UBL Shop', legal: { legalName: 'UBL & Fils SARL', address: '1 rue A', city: 'Casablanca', ice: '001234567000062', fiscal: '40123456', rc: 'RC 9876', patente: '33221100', phone: '0522000000', email: 'compta@ubl.test' },
}), now);
const env = { AUTH_SECRET: SECRET, DB: {
  prepare(q) {
    const st = db.prepare(q);
    const bound = (p) => ({
      async first() { const row = st.get(...p); return row === undefined ? null : row; },
      async all() { return { results: st.all(...p) }; },
      async run() { const r = st.run(...p); return { meta: { changes: Number(r.changes) }, success: true }; },
    });
    return Object.assign(bound([]), { bind: (...p) => bound(p) });
  },
  async batch(stmts) {
    db.exec('BEGIN');
    try { const out = []; for (const s of stmts) out.push(await s.run()); db.exec('COMMIT'); return out; }
    catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
  },
} };
const owner = lib.sessionCookie(await lib.makeSession('acc-u', SECRET)).split(';')[0];
const stranger = lib.sessionCookie(await lib.makeSession('acc-o', SECRET)).split(';')[0];
let ip = 10;
const hdr = (cookie) => ({ ...(cookie ? { Cookie: cookie } : {}), 'CF-Connecting-IP': `10.8.0.${ip++ % 250}` });
async function post(body) {
  const request = new Request('https://kiwi-os.com/api/invoices', { method: 'POST', headers: { ...hdr(owner), 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: SHOP, ...body }) });
  const res = await invoices.onRequestPost({ request, env });
  return { status: res.status, json: await res.json() };
}
async function get(params, cookie = owner) {
  const request = new Request('https://kiwi-os.com/api/invoices?' + new URLSearchParams({ merchant: SHOP, format: 'ubl', ...params }), { headers: hdr(cookie) });
  return invoices.onRequestGet({ request, env });
}

const CUST = { name: 'Atlas <Distribution>', address: '1 av. Hassan II', ice: '001234567000062', if: '987654' };
const saved = await post({
  action: 'save', type: 'invoice', customer: CUST, termsDays: 30, paymentMethod: 'transfer', note: 'Merci & à bientôt',
  exemptionMention: 'Exonéré de TVA, article 91 du CGI',
  lines: [
    { description: 'Conseil "stratégie"', qty: 2.5, unitHT: 199900, discountPct: 12.5, vatRate: 20 },
    { description: 'Livres', qty: 3, unitHT: 15000, discountPct: 0, vatRate: 0 },
    { description: 'Transport', qty: 1, unitHT: 30000, discountPct: 0, vatRate: 14 },
  ],
});
assert.equal(saved.status, 200);
const draftRes = await get({ id: saved.json.doc.id });
assert.equal(draftRes.status, 409, 'un brouillon ne s’exporte pas');
const inv = (await post({ action: 'issue', id: saved.json.doc.id })).json.doc;
assert.ok(inv.number, 'facture émise');

let res = await get({ id: inv.id });
assert.equal(res.status, 200);
assert.match(res.headers.get('content-type'), /^application\/xml/);
assert.match(res.headers.get('content-disposition'), new RegExp(`filename="${inv.number}\\.xml"`));
assert.equal(res.headers.get('cache-control'), 'no-store');
const xml = await res.text();
const doc = checkXml(xml);
assert.equal(doc.name, 'Invoice');
assert.equal(doc.attrs.xmlns, 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2');
assert.equal(textOf(doc, 'cbc:UBLVersionID'), '2.1');
assert.equal(textOf(doc, 'cbc:ID'), inv.number);
assert.equal(textOf(doc, 'cbc:IssueDate'), inv.issueDate);
assert.equal(textOf(doc, 'cbc:DueDate'), inv.dueDate);
assert.equal(textOf(doc, 'cbc:InvoiceTypeCode'), '380');
assert.deepEqual(kids(doc, 'cbc:Note').map((n) => unesc(n.text)), ['Merci & à bientôt', 'Exonéré de TVA, article 91 du CGI']);
const seller = kid(kid(doc, 'cac:AccountingSupplierParty'), 'cac:Party');
assert.deepEqual(kids(seller, 'cac:PartyIdentification').map((p) => [kid(p, 'cbc:ID').attrs.schemeName, kid(p, 'cbc:ID').text]),
  [['ICE', '001234567000062'], ['IF', '40123456'], ['RC', 'RC 9876'], ['TP', '33221100']], 'identifiants du vendeur figés à l’émission');
assert.equal(unesc(textOf(seller, 'cac:PartyLegalEntity', 'cbc:RegistrationName')), 'UBL & Fils SARL');
const buyer = kid(kid(doc, 'cac:AccountingCustomerParty'), 'cac:Party');
assert.equal(unesc(textOf(buyer, 'cac:PartyName', 'cbc:Name')), 'Atlas <Distribution>', 'texte échappé puis relu tel quel');
assert.equal(textOf(doc, 'cac:PaymentMeans', 'cbc:PaymentMeansCode'), '30', 'virement = 30 (UNCL 4461)');
const subs = kids(kid(doc, 'cac:TaxTotal'), 'cac:TaxSubtotal');
assert.deepEqual(subs.map((s) => [textOf(s, 'cac:TaxCategory', 'cbc:ID'), textOf(s, 'cac:TaxCategory', 'cbc:Percent')]), [['S', '20'], ['S', '14'], ['E', '0']]);
assert.ok(textOf(subs[2], 'cac:TaxCategory', 'cbc:TaxExemptionReason'), 'un taux 0 porte sa mention d’exonération');
const stored = inv.totals;
assert.equal(textOf(doc, 'cac:TaxTotal', 'cbc:TaxAmount'), amountOf(stored.vatCents), 'TVA = celle de la facture émise');
assert.equal(textOf(doc, 'cac:LegalMonetaryTotal', 'cbc:PayableAmount'), amountOf(stored.ttcCents), 'TTC = celui de la facture émise');
const l1 = kids(doc, 'cac:InvoiceLine')[0];
assert.equal(textOf(l1, 'cbc:InvoicedQuantity'), '2.5');
assert.equal(textOf(l1, 'cbc:LineExtensionAmount'), amountOf(437281), '2,5 × 1 999,00 × 0,875 = 4 372,81');
assert.equal(textOf(l1, 'cac:Price', 'cbc:PriceAmount'), '1749.125', 'prix net exact, sans flottant');
assert.equal(textOf(l1, 'cac:Price', 'cac:AllowanceCharge', 'cbc:MultiplierFactorNumeric'), '0.125');
assert.equal(textOf(l1, 'cac:Price', 'cac:AllowanceCharge', 'cbc:BaseAmount'), '1999.00');

// Avoir partiel, lié à la facture
const cnDraft = await post({ action: 'credit-note', id: inv.id, reason: 'Retour livres', lines: [{ description: 'Livres', qty: 1, unitHT: 15000, discountPct: 0, vatRate: 0 }] });
assert.equal(cnDraft.status, 200);
const cn = (await post({ action: 'issue', id: cnDraft.json.doc.id })).json.doc;
res = await get({ id: cn.id });
assert.equal(res.status, 200);
const cdoc = checkXml(await res.text());
assert.equal(cdoc.name, 'CreditNote');
assert.equal(textOf(cdoc, 'cbc:CreditNoteTypeCode'), '381');
assert.equal(textOf(cdoc, 'cac:BillingReference', 'cac:InvoiceDocumentReference', 'cbc:ID'), inv.number, 'l’avoir cite sa facture');
assert.equal(kids(cdoc, 'cac:CreditNoteLine').length, 1);
assert.equal(kid(cdoc, 'cac:PaymentMeans'), undefined, 'pas de moyen de paiement sur un avoir');

// Ce qui ne sort pas
const quote = await post({ action: 'save', type: 'quote', customer: CUST, lines: [{ description: 'Devis', qty: 1, unitHT: 100, vatRate: 20 }] });
assert.equal((await get({ id: quote.json.doc.id })).status, 400, 'un devis ne s’exporte pas');
assert.equal((await get({ id: 'inv_nope' })).status, 404);
assert.equal((await get({ id: inv.id }, null)).status, 401, 'sans session, rien');
assert.equal((await get({ id: inv.id }, stranger)).status, 403, 'un autre compte, rien');
assert.equal((await get({ from: '2026-01-01' })).status, 400, 'période incomplète');
assert.equal((await get({ from: '2026-12-31', to: '2026-01-01' })).status, 400, 'période à l’envers');
assert.equal((await get({ from: '2024-01-01', to: '2026-12-31' })).status, 400, 'plus d’un an refusé');
const stillDraft = await post({ action: 'save', type: 'invoice', customer: CUST, lines: [{ description: 'Brouillon', qty: 1, unitHT: 100, vatRate: 20 }] });
assert.equal(stillDraft.status, 200);

// Période : un zip stocké, lu ici octet par octet
function readZip(bytes) {
  const out = new Map();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    const size = v.getUint32(p + 18, true), nameLen = v.getUint16(p + 26, true), extra = v.getUint16(p + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 30, p + 30 + nameLen));
    const start = p + 30 + nameLen + extra;
    out.set(name, new TextDecoder().decode(bytes.subarray(start, start + size)));
    p = start + size;
  }
  assert.equal(v.getUint32(bytes.length - 22, true), 0x06054b50, 'fin de répertoire central');
  assert.equal(v.getUint16(bytes.length - 12, true), out.size, 'autant d’entrées que de fichiers');
  return out;
}
const day = inv.issueDate;
res = await get({ from: day, to: day });
assert.equal(res.status, 200);
assert.equal(res.headers.get('content-type'), 'application/zip');
assert.match(res.headers.get('content-disposition'), new RegExp(`filename="ubl-${day}_${day}\\.zip"`));
const zip = readZip(new Uint8Array(await res.arrayBuffer()));
assert.deepEqual([...zip.keys()].sort(), ['LISEZMOI.txt', `avoirs/${cn.number}.xml`, `factures/${inv.number}.xml`].sort(), 'brouillons et devis exclus');
assert.equal(zip.get(`factures/${inv.number}.xml`), xml, 'même XML à l’unité et dans la période');
assert.match(zip.get('LISEZMOI.txt'), /1 facture\(s\), 1 avoir\(s\)/);
assert.match(zip.get('LISEZMOI.txt'), /n’est pas un dépôt auprès de la DGI/);
res = await get({ from: '2020-01-01', to: '2020-01-31' });
assert.deepEqual([...readZip(new Uint8Array(await res.arrayBuffer())).keys()], ['LISEZMOI.txt'], 'période vide : la note seule');
assert.equal(db.prepare('SELECT COUNT(*) n FROM invoice_docs WHERE merchant = ?').get(SHOP).n, 4, 'l’export n’écrit rien : facture, avoir, devis, brouillon');

/* ── la facture faite depuis une vente (sale_invoices, prix TTC) : absente de l'export avant le 31 décembre 2026 ── */
const sold = (id, amount, lines, method = 'card') => db.prepare(`INSERT INTO sales (merchant,id,ts,amount,amount_cents,method,ref,lines) VALUES (?,?,?,?,?,?,?,?)`).run(SHOP, id, now - 60000, Math.round(amount / 100), amount, method, '#' + id, JSON.stringify(lines));
sold('s1', 16283, [{ n: 'Tajine <poulet>', q: 2, t: 145 }, { n: 'Thé', q: 3, t: 35.92 }]);
const made = await getOrCreateSaleInvoice(env, SHOP, 's1', { name: 'Riad & Co', ice: '001234567000062' }, { tvaRate: 20, method: 'card', saleRef: '#s1', seller: { name: 'UBL Shop' } });
assert.ok(made.snapshot.lines.at(-1).totalTTC < 0, 'le ticket portait une remise');
res = await get({ sale: 's1' });
assert.equal(res.status, 200);
assert.match(res.headers.get('content-disposition'), new RegExp(`filename="${made.number}\\.xml"`));
const saleXml = await res.text(), sdoc = checkXml(saleXml);
assert.equal(textOf(sdoc, 'cbc:ID'), made.number);
assert.equal(textOf(sdoc, 'cac:LegalMonetaryTotal', 'cbc:PayableAmount'), '162.83', 'le TTC encaissé, au centime');
assert.equal(textOf(sdoc, 'cac:LegalMonetaryTotal', 'cbc:TaxExclusiveAmount'), amountOf(Math.round(made.snapshot.totals.ht * 100)), 'le HT imprimé');
assert.equal(textOf(kid(sdoc, 'cac:AllowanceCharge'), 'cbc:AllowanceChargeReason'), 'Remise', 'la remise est sur le document, jamais une ligne négative');
assert.deepEqual(kids(sdoc, 'cac:InvoiceLine').map((l) => [unesc(textOf(l, 'cac:Item', 'cbc:Name')), textOf(l, 'cbc:InvoicedQuantity')]), [['Tajine <poulet>', '2'], ['Thé', '3']]);
for (const l of kids(sdoc, 'cac:InvoiceLine')) assert.ok(Math.abs(Number(textOf(l, 'cac:Price', 'cbc:PriceAmount')) * Number(textOf(l, 'cbc:InvoicedQuantity')) - Number(textOf(l, 'cbc:LineExtensionAmount'))) < 0.005, 'prix × quantité = ligne');
const ssell = kid(kid(sdoc, 'cac:AccountingSupplierParty'), 'cac:Party');
assert.deepEqual(kids(ssell, 'cac:PartyIdentification').map((p) => kid(p, 'cbc:ID').attrs.schemeName), ['ICE', 'IF', 'RC', 'TP'], 'l’identité que la caisse n’avait pas vient de la fiche');
assert.equal(textOf(sdoc, 'cac:PaymentMeans', 'cbc:PaymentMeansCode'), '48');
sold('s2', 1000, [{ n: 'Café', q: 1, t: 10 }], 'cash');
const zero = await getOrCreateSaleInvoice(env, SHOP, 's2', null, { tvaRate: 0, method: 'cash' });
assert.equal(textOf(checkXml(await (await get({ sale: 's2' })).text()), 'cac:TaxTotal', 'cac:TaxSubtotal', 'cac:TaxCategory', 'cbc:ID'), 'E');
assert.equal((await get({ sale: 'nope' })).status, 404); assert.equal((await get({ sale: 's1' }, stranger)).status, 403);
const month = readZip(new Uint8Array(await (await get({ from: day, to: day })).arrayBuffer()));
assert.deepEqual([...month.keys()].sort(), ['LISEZMOI.txt', `avoirs/${cn.number}.xml`, ...[inv.number, made.number, zero.number].map((x) => `factures/${x}.xml`)].sort(), 'chaque facture émise, d’où qu’elle vienne');
assert.equal(month.get(`factures/${made.number}.xml`), saleXml); assert.match(month.get('LISEZMOI.txt'), /3 facture\(s\), 1 avoir\(s\)/);
/* Au centime, sur mille paniers : les lignes, la remise et la TVA retombent toujours sur la feuille. */
for (let i = 0, x = 7; i < 1000; i++) {
  const next = (m) => { x = (x * 48271) % 2147483647; return x % m; }, rate = [0, 7, 10, 14, 20][next(5)];
  const basket = Array.from({ length: 1 + next(9) }, (_, k) => ({ name: 'a' + k, qty: 1 + next(4), totalTTC: (1 + next(90000)) / 100 }));
  const sum = basket.reduce((t, l) => t + Math.round(l.totalTTC * 100), 0), cut = next(3) ? 0 : next(sum); if (cut) basket.push({ name: 'Remise', qty: 1, totalTTC: -cut / 100 });
  const ttc = sum - cut, ht = rate ? Math.floor((ttc * 100 + (100 + rate) / 2) / (100 + rate)) : ttc;
  checkXml(ublDocument(saleInvoiceDoc({ number: 'F-2026-1', tvaRate: rate, lines: basket, totals: { ht: ht / 100, tva: (ttc - ht) / 100, ttc: ttc / 100 } }, '2026-12-31')));
}

console.log('✓ invoice UBL · factures et avoirs émis en XML UBL 2.1 (ordre des schémas, montants figés, avoir lié), période en zip, brouillons, devis et étrangers refusés');
