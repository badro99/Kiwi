/* Kiwi · export d'une facture ou d'un avoir émis en XML UBL 2.1 (OASIS).
 *
 * Un seul module, partagé : le serveur (functions/api/invoices/_ubl-export.js)
 * l'importe pour l'export d'une période, le navigateur pour le document ouvert
 * en démo. Aucune dépendance, aucun accès réseau ni stockage : un document
 * émis entre, une chaîne XML sort.
 *
 * Ce que ce fichier ne prétend pas. La DGI n'a publié, au 5 décembre 2026, ni
 * format, ni plateforme, ni calendrier pour la facture électronique (CGI
 * art. 145-IX renvoie à des critères « fixés par l'administration »). UBL 2.1
 * est la norme ouverte la plus répandue (ISO/IEC 19845:2015, base de Peppol) :
 * c'est un export lisible par un logiciel comptable ou un prestataire, pas un
 * dépôt « conforme DGI ». Aucun CustomizationID n'est donc posé : il n'existe
 * pas de profil marocain à citer.
 *
 * Ordre des éléments. Les schémas UBL sont des xsd:sequence : l'ordre ci-dessous
 * suit UBL-Invoice-2.1.xsd et UBL-CreditNote-2.1.xsd, élément par élément. Ne
 * rien déplacer sans relire le schéma.
 *
 * Montants. Le serveur tient tout en centimes entiers (invoices/_tax.js). Le XML
 * les écrit avec deux décimales, sans flottant. La TVA vient des totaux par taux
 * figés à l'émission, jamais recalculée ici : le XML dit ce que la facture dit.
 * La remise d'une ligne passe par le prix (Price/AllowanceCharge) : le prix net
 * unitaire peut alors porter plus de deux décimales, ce que UBL accepte.
 */

const NS_INVOICE = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
const NS_CREDIT = 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2';
const NS_CAC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2';
const NS_CBC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2';
const CURRENCY = 'MAD';

/* UN/CEFACT 4461 : 10 espèces, 20 chèque, 30 virement, 48 carte, ZZZ autre. */
const PAYMENT_CODES = { cash: '10', cheque: '20', transfer: '30', card: '48', other: 'ZZZ' };

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f￾￿]/g;
export function xmlText(value) {
  return String(value == null ? '' : value)
    .replace(CONTROL, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/* Centimes entiers → « 1234.50 ». Négatif refusé : un avoir porte des montants
 * positifs, c'est son type qui dit le sens. */
export function amountOf(cents) {
  const n = Math.round(Number(cents) || 0);
  if (n < 0) throw new Error('ubl-negative-amount');
  return Math.floor(n / 100) + '.' + String(n % 100).padStart(2, '0');
}

/* Décimal exact d'un nombre de centimes divisé par 10^k (k ≥ 2), sans flottant,
 * zéros de fin retirés jusqu'à deux décimales. */
function decimalOf(bigUnits, scale) {
  const neg = bigUnits < 0n;
  let s = (neg ? -bigUnits : bigUnits).toString().padStart(scale + 1, '0');
  let int = s.slice(0, s.length - scale), frac = s.slice(s.length - scale);
  while (frac.length > 2 && frac.endsWith('0')) frac = frac.slice(0, -1);
  return (neg ? '-' : '') + int + '.' + frac;
}

/* Quantité en millièmes (le serveur arrondit au millième). */
function qtyOf(qty) {
  const milli = BigInt(Math.round((Number(qty) || 0) * 1000));
  let s = decimalOf(milli, 3);
  s = s.replace(/\.?0+$/, '');
  return s || '0';
}

/* Total HT d'une ligne, même formule que invoices/_tax.js (lineHT). */
function lineHT(line) {
  const qtyMilli = BigInt(Math.round((Number(line.qty) || 0) * 1000));
  const discount = BigInt(Math.round((Number(line.discountPct) || 0) * 100));
  const num = qtyMilli * BigInt(Math.round(Number(line.unitHT) || 0)) * (10000n - discount);
  const den = 10000000n;
  return Number((num * 2n + den) / (2n * den));
}

/* Montant HT d'une ligne : figé (`netCents`, facture faite depuis une vente) ou calculé (HT saisi). */
const netOf = (line) => (line.netCents == null ? lineHT(line) : Math.round(Number(line.netCents) || 0));

const el = (name, value, attrs) => {
  if (value == null || value === '') return '';
  const a = attrs ? Object.entries(attrs).filter(([, v]) => v != null && v !== '').map(([k, v]) => ` ${k}="${xmlText(v)}"`).join('') : '';
  return `<${name}${a}>${xmlText(value)}</${name}>`;
};
const money = (name, cents) => `<${name} currencyID="${CURRENCY}">${amountOf(cents)}</${name}>`;
const wrap = (name, inner) => (inner ? `<${name}>${inner}</${name}>` : '');

/* Catégorie de TVA (UNCL 5305) : S taux normal ou réduit, E exonéré. */
function taxCategory(tag, rate, exemption) {
  const exempt = Number(rate) === 0;
  return `<cac:${tag}>`
    + el('cbc:ID', exempt ? 'E' : 'S')
    + el('cbc:Percent', String(Number(rate) || 0))
    + (exempt ? el('cbc:TaxExemptionReason', exemption || 'Exonéré') : '')
    + '<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>'
    + `</cac:${tag}>`;
}

/* Un intervenant. Identifiants marocains en PartyIdentification, chacun nommé
 * par son schéma : ICE (identifiant commun de l'entreprise), IF (identifiant
 * fiscal), RC (registre du commerce), TP (taxe professionnelle / patente).
 * Aucune liste officielle de codes n'existe pour eux : schemeName est libre. */
function party(p, role) {
  const c = p && typeof p === 'object' ? p : {};
  const ids = [['ICE', c.ice], ['IF', c.if], ['RC', c.rc], ['TP', c.patente]]
    .filter(([, v]) => v)
    .map(([scheme, v]) => `<cac:PartyIdentification>${el('cbc:ID', v, { schemeName: scheme })}</cac:PartyIdentification>`)
    .join('');
  const name = c.name || c.legalName || '';
  const address = '<cac:PostalAddress>'
    + el('cbc:StreetName', c.address)
    + el('cbc:CityName', c.city)
    + '<cac:Country><cbc:IdentificationCode>MA</cbc:IdentificationCode></cac:Country>'
    + '</cac:PostalAddress>';
  /* PartyTaxScheme : l'identifiant fiscal porte la TVA au Maroc. Sans IF, le
     bloc reste absent plutôt que d'inventer un numéro. */
  const taxScheme = c.if
    ? `<cac:PartyTaxScheme>${el('cbc:CompanyID', c.if, { schemeName: 'IF' })}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>`
    : '';
  const legal = (c.legalName || name)
    ? `<cac:PartyLegalEntity>${el('cbc:RegistrationName', c.legalName || name)}${el('cbc:CompanyID', c.ice, { schemeName: 'ICE' })}</cac:PartyLegalEntity>`
    : '';
  const contact = wrap('cac:Contact', el('cbc:Telephone', c.phone) + el('cbc:ElectronicMail', c.email));
  const inner = ids + (name ? `<cac:PartyName>${el('cbc:Name', name)}</cac:PartyName>` : '') + address + taxScheme + legal + contact;
  return `<cac:${role}><cac:Party>${inner}</cac:Party></cac:${role}>`;
}

function priceOf(line) {
  /* Vente TTC : le prix HT d'une unité est le montant figé divisé par la quantité, à six décimales. */
  if (line.netCents != null) {
    const milli = BigInt(Math.max(1, Math.round((Number(line.qty) || 0) * 1000)));
    const exact = (BigInt(netOf(line)) * 10000000n + milli / 2n) / milli;   // centimes × 10^4
    return `<cac:Price><cbc:PriceAmount currencyID="${CURRENCY}">${decimalOf(exact, 6)}</cbc:PriceAmount></cac:Price>`;
  }
  const unit = Math.round(Number(line.unitHT) || 0);
  const pct = Math.round((Number(line.discountPct) || 0) * 100); // centièmes de %
  if (!pct) return `<cac:Price>${money('cbc:PriceAmount', unit)}</cac:Price>`;
  /* Prix net = PU × (1 − remise), exact en dix-millièmes de centime. */
  const net = BigInt(unit) * (10000n - BigInt(pct));          // centimes × 10^4
  const off = BigInt(unit) * BigInt(pct);                      // centimes × 10^4
  return '<cac:Price>'
    + `<cbc:PriceAmount currencyID="${CURRENCY}">${decimalOf(net, 6)}</cbc:PriceAmount>`
    + '<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator>'
    + `<cbc:MultiplierFactorNumeric>${decimalOf(BigInt(pct), 4)}</cbc:MultiplierFactorNumeric>`
    + `<cbc:Amount currencyID="${CURRENCY}">${decimalOf(off, 6)}</cbc:Amount>`
    + money('cbc:BaseAmount', unit)
    + '</cac:AllowanceCharge></cac:Price>';
}

function lineXml(line, index, credit, exemption) {
  const tag = credit ? 'CreditNoteLine' : 'InvoiceLine';
  const qtyTag = credit ? 'CreditedQuantity' : 'InvoicedQuantity';
  return `<cac:${tag}>`
    + el('cbc:ID', String(index + 1))
    + `<cbc:${qtyTag} unitCode="C62">${qtyOf(line.qty)}</cbc:${qtyTag}>`
    + money('cbc:LineExtensionAmount', netOf(line))
    + '<cac:Item>'
    + el('cbc:Name', line.description || ('Ligne ' + (index + 1)))
    + taxCategory('ClassifiedTaxCategory', line.vatRate, exemption)
    + '</cac:Item>'
    + priceOf(line)
    + `</cac:${tag}>`;
}

/* Le document, tel que GET /api/invoices?id= le rend (camelCase) ou tel que la
 * ligne D1 le porte une fois décodée. Seuls une facture ou un avoir ÉMIS
 * s'exportent : un brouillon n'a pas de numéro, un devis n'est pas une pièce
 * comptable. */
export function ublFileName(doc) {
  const number = String(doc && doc.number || 'document').replace(/[^A-Za-z0-9._-]+/g, '-');
  return number + '.xml';
}

export function ublDocument(doc) {
  if (!doc || (doc.type !== 'invoice' && doc.type !== 'credit_note')) throw new Error('ubl-type');
  if (!doc.number || doc.status === 'draft') throw new Error('ubl-not-issued');
  const credit = doc.type === 'credit_note';
  const lines = Array.isArray(doc.lines) ? doc.lines : [];
  if (!lines.length) throw new Error('ubl-no-lines');
  const totals = doc.totals || {};
  const byRate = Array.isArray(totals.byRate) ? totals.byRate : [];
  const exemption = doc.exemptionMention || '';
  const sumLines = lines.reduce((s, l) => s + netOf(l), 0);
  /* Remise sur le ticket entier : UBL la porte sur le document, jamais en ligne négative. */
  const allowances = (Array.isArray(doc.allowances) ? doc.allowances : []).filter((a) => a && Number(a.netCents) > 0);
  const off = allowances.reduce((s, a) => s + Math.round(Number(a.netCents)), 0), net = sumLines - off;
  const ht = Number(totals.htCents);
  /* Le total HT figé doit être la somme des lignes : c'est la même formule des
     deux côtés. Un écart veut dire un document altéré, on refuse d'exporter. */
  if (Number.isFinite(ht) && ht !== net) throw new Error('ubl-total-mismatch');
  const vat = Number(totals.vatCents) || 0;
  const ttc = Number(totals.ttcCents) || (net + vat);

  const notes = [doc.note, exemption].filter(Boolean).map((n) => el('cbc:Note', n)).join('');
  const head = el('cbc:UBLVersionID', '2.1')
    + el('cbc:ID', doc.number)
    + el('cbc:IssueDate', doc.issueDate)
    + (credit ? '' : el('cbc:DueDate', doc.dueDate))
    + el(credit ? 'cbc:CreditNoteTypeCode' : 'cbc:InvoiceTypeCode', credit ? '381' : '380', { listID: 'UNCL1001' })
    + notes
    + el('cbc:DocumentCurrencyCode', CURRENCY);
  const billing = credit && doc.originalNumber
    ? `<cac:BillingReference><cac:InvoiceDocumentReference>${el('cbc:ID', doc.originalNumber)}</cac:InvoiceDocumentReference></cac:BillingReference>`
    : '';
  const parties = party(doc.seller, 'AccountingSupplierParty') + party(doc.customer, 'AccountingCustomerParty');
  const code = PAYMENT_CODES[doc.paymentMethod];
  const payment = !credit && code
    ? `<cac:PaymentMeans>${el('cbc:PaymentMeansCode', code, { listID: 'UNCL4461' })}${el('cbc:PaymentDueDate', doc.dueDate)}</cac:PaymentMeans>`
    : '';
  const terms = !credit && Number(doc.termsDays) > 0
    ? `<cac:PaymentTerms>${el('cbc:Note', Number(doc.termsDays) + ' jours')}</cac:PaymentTerms>`
    : '';
  const groups = byRate.length ? byRate : [{ rate: lines[0].vatRate, baseCents: net, vatCents: vat }];
  const allowance = allowances.map((a) => '<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator>'
    + el('cbc:AllowanceChargeReason', a.reason) + money('cbc:Amount', Math.round(Number(a.netCents))) + taxCategory('TaxCategory', groups[0].rate, exemption) + '</cac:AllowanceCharge>').join('');
  const taxTotal = '<cac:TaxTotal>' + money('cbc:TaxAmount', vat)
    + groups.map((g) => '<cac:TaxSubtotal>'
      + money('cbc:TaxableAmount', g.baseCents)
      + money('cbc:TaxAmount', g.vatCents)
      + taxCategory('TaxCategory', g.rate, exemption)
      + '</cac:TaxSubtotal>').join('')
    + '</cac:TaxTotal>';
  const monetary = '<cac:LegalMonetaryTotal>'
    + money('cbc:LineExtensionAmount', sumLines)
    + money('cbc:TaxExclusiveAmount', net)
    + money('cbc:TaxInclusiveAmount', ttc)
    + (off ? money('cbc:AllowanceTotalAmount', off) : '')
    + money('cbc:PayableAmount', ttc)
    + '</cac:LegalMonetaryTotal>';
  const body = lines.map((l, i) => lineXml(l, i, credit, exemption)).join('');
  const root = credit ? 'CreditNote' : 'Invoice';
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + `<${root} xmlns="${credit ? NS_CREDIT : NS_INVOICE}" xmlns:cac="${NS_CAC}" xmlns:cbc="${NS_CBC}">`
    + head + billing + parties + payment + terms + allowance + taxTotal + monetary + body
    + `</${root}>\n`;
}

/* La facture faite depuis une vente (functions/api/invoice.js, assets/invoice.js) : prix TTC, un seul taux,
 * une ligne « Remise » négative quand le ticket a été remisé. Le HT de chaque ligne est la différence de deux
 * cumuls arrondis : la somme des lignes retombe au centime sur le HT figé, sans ligne d'écart. */
const SALE_METHODS = { cash: 'cash', card: 'card', tpe: 'card', transfer: 'transfer', virement: 'transfer', cheque: 'cheque', check: 'cheque' };
export function saleInvoiceDoc(snapshot, issueDate) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const rate = Number(s.tvaRate) || 0, cents = (n) => Math.round((Number(n) || 0) * 100);
  const htOf = (ttc) => (rate > 0 ? Math.floor((ttc * 100 + (100 + rate) / 2) / (100 + rate)) : ttc);
  const lines = [], allowances = [];
  let run = 0;
  /* Les remises en dernier : le cumul ne passe jamais sous zéro. */
  [...(Array.isArray(s.lines) ? s.lines : [])].filter(Boolean).sort((a, b) => Number(cents(a.totalTTC) < 0) - Number(cents(b.totalTTC) < 0)).forEach((l) => {
    const ttc = cents(l.totalTTC), before = htOf(run);
    run += ttc;
    const net = htOf(run) - before;
    if (ttc < 0) allowances.push({ reason: l.name || 'Remise', netCents: -net });
    else lines.push({ description: l.name || 'Article', qty: Number(l.qty) || 1, netCents: net, vatRate: rate });
  });
  const totals = s.totals || {}, own = s.seller && typeof s.seller === 'object' ? s.seller : {}, legal = own.legal && typeof own.legal === 'object' ? own.legal : {};
  const of = (k) => own[k] || legal[k] || '';
  const htCents = cents(totals.ht), vatCents = cents(totals.tva);
  return {
    type: 'invoice', status: 'paid', number: s.number || '', issueDate, dueDate: null, termsDays: null,
    seller: { name: own.name || own.display || '', legalName: of('legalName'), ice: of('ice'), if: of('if') || of('fiscal'), rc: of('rc'), patente: of('patente'), address: of('address'), city: of('city'), phone: of('phone'), email: of('email') },
    customer: s.customer && typeof s.customer === 'object' ? s.customer : {},
    lines, allowances, totals: { htCents, vatCents, ttcCents: cents(totals.ttc), byRate: [{ rate, baseCents: htCents, vatCents }] },
    paymentMethod: SALE_METHODS[String(s.method || '').toLowerCase()] || null, note: s.saleRef ? 'Vente ' + s.saleRef : '', exemptionMention: s.exemptionMention || '',
  };
}

export default { ublDocument, ublFileName, saleInvoiceDoc, amountOf, xmlText };
