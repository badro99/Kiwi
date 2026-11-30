#!/usr/bin/env node
/* Hôtel · proforma A4 du dossier (assets/hotel/hotel-paper.js).
 * Hôtel Chellah, 30 nov. 2026 : la feuille doit se lire comme celle de leur
 * ancien logiciel (une ligne par nuit avec la chambre, les encaissements en
 * négatif, un cumul, le compte facturé avec son ICE à droite, la somme en
 * lettres, la signature) et rester nette en noir et blanc. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'assets/hotel/hotel-paper.js'), 'utf8');
const ctx = { window: {}, document: {} };
vm.runInNewContext(src, ctx);
const P = ctx.window.KiwiHotelPaper;
let n = 0;
const ok = (name, fn) => { fn(); n++; };

const nights = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
const draft = {
  lines: nights.map((date) => ({ id: 'stay:s1:' + date, date, roomId: 'room:135', label: 'Chambre double', board: 'bb', quantity: 1, amountCents: 67320, kind: 'lodging' })),
  payers: [
    { id: 'guest:s1', name: 'Luis Ramirez', kind: 'individual', amountCents: 0 },
    { id: 'account:a1', name: 'Mantenimiento <y> Montaje', kind: 'company', address: 'Av. Omar Ibn Khattab, Tanger', ice: '001556854000086', amountCents: 471240 },
  ],
  totalCents: 471240, paidCents: 134640, note: 'Voucher 4411',
};
const data = { source: {
  rooms: [{ id: 's1', code: 'H-20726', roomId: 'room:135', name: 'Luis Ramirez', checkIn: '2026-11-23', checkOut: '2026-11-30' }],
  accountPayments: [
    { payer: 'account:a1', amountCents: 134640, method: 'cash', date: '2026-11-24' },
    { payer: 'account:a1', amountCents: 99999, method: 'card', date: '2026-11-25', voidedAt: 1 },
  ],
} };
const seller = { name: 'Chellah Hotel', legalName: 'KSAR CHELLAH SARL', address: '47-49 rue Allal Ben Abdellah', city: 'Tanger', phone: '+212 539 321002', email: 'resa@example.ma', rc: '1241', cnss: '1827974', fiscal: '04901389', patente: '50434640', ice: '001515415000044' };
const html = P.proforma({ saved: { draft }, data, seller, roomLabel: (id) => 'Ch. ' + id.slice(5), boardLabel: (k) => (k === 'bb' ? 'Bed & Breakfast' : k), words: (c) => (c === 471240 ? 'quatre mille sept cent douze dirhams et quarante centimes' : ''), now: new Date('2026-11-30T10:21:40Z') });
const rows = [...html.matchAll(/<tr( class="pay")?><td>([^<]*)<\/td><td class="c">([^<]*)<\/td><td class="lb">([^<]*)<\/td><td class="n">([^<]*)<\/td><td class="n">([^<]*)<\/td><\/tr>/g)]
  .map((m) => ({ pay: !!m[1], date: m[2], qty: m[3], label: m[4], amt: m[5].replace(/ /g, ' '), cum: m[6].replace(/ /g, ' ') }));

ok('one row per night plus the live payment, by date, the payment after that day’s night', () => {
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((r) => r.date), ['23/11/2026', '24/11/2026', '24/11/2026', '25/11/2026', '26/11/2026', '27/11/2026', '28/11/2026', '29/11/2026']);
  assert.equal(rows[2].pay, true);
  assert.equal(rows[2].label, 'Encaissement Espèces');
  assert.equal(rows[2].amt, '-1 346,40');
});
ok('the label names the formula and the room, like « Bed and Breakfast Ch. 135 »', () => {
  assert.equal(rows[0].label, 'Bed &amp; Breakfast Ch. 135');
  assert.equal(rows[0].qty, '1');
  assert.equal(rows[0].amt, '673,20');
});
ok('the running total follows every line, payments included', () => {
  assert.deepEqual(rows.map((r) => r.cum), ['673,20', '1 346,40', '0,00', '673,20', '1 346,40', '2 019,60', '2 692,80', '3 366,00']);
});
ok('totals: total TTC, already paid, net to pay', () => {
  const flat = html.replace(/ /g, ' ');
  assert.match(flat, /<td class="n"><b>4 712,40<\/b><\/td><td class="n">1 346,40<\/td>/);
  assert.match(flat, /Net à payer \(Dh\) :<b>3 366,00<\/b>/);
});
ok('a voided payment is not printed', () => { assert.ok(!html.includes('Carte')); });
ok('guest on the left, billed account on the right with address and ICE, escaped', () => {
  assert.match(html, /<section class="parties"><div><b>Luis Ramirez<\/b><\/div><div class="to"><b>Mantenimiento &lt;y&gt; Montaje<\/b><br>Av\. Omar Ibn Khattab, Tanger<br>ICE 001556854000086<\/div>/);
  assert.ok(!html.includes('<y>'));
});
ok('reservation reference, title, voucher, amount in words, signature, terms', () => {
  assert.match(html, /Résa n°<\/span> : H-20726/);
  assert.match(html, /<h1>Facture <b>Proforma<\/b><\/h1>/);
  assert.match(html, /Observ\. \/ Voucher<\/small>Voucher 4411/);
  assert.match(html, /\*\*\* Quatre mille sept cent douze dirhams et quarante centimes \*\*\*/);
  assert.match(html, /Signature client/);
  assert.match(html, /Bills are due upon delivery of the invoice\./);
});
ok('the hotel legal footer carries RC, CNSS, IF, Patente and ICE', () => {
  assert.match(html, /RC 1241 - CNSS 1827974 - IF 04901389 - Patente 50434640 - ICE 001515415000044/);
});
ok('it says it is not a fiscal invoice and carries no invoice number', () => {
  assert.match(html, /Document non fiscal/);
  assert.ok(!/Facture n°/.test(html));
});
ok('black and white paper: white background only, no grey fills, no italics, no em dash', () => {
  const bgs = [...html.matchAll(/background:\s*([^;}\s]+)/g)].map((m) => m[1]);
  assert.ok(bgs.every((b) => b === '#fff'), bgs.join(','));
  assert.ok(!/font-style:\s*italic/.test(html));
  assert.ok(!html.includes('—'));
});
ok('a dossier without an account leaves the right block empty', () => {
  const solo = P.proforma({ saved: { draft: { ...draft, payers: [draft.payers[0]] } }, data, seller });
  assert.match(solo, /<section class="parties"><div><b>Luis Ramirez<\/b><\/div><div><\/div><\/section>/);
});

ok('with a logo, the header is the logo with phone and email under it, no second name', () => {
  const withLogo = P.proforma({ saved: { draft }, data, seller: { ...seller, logo: 'data:image/png;base64,AAAA' } });
  assert.match(withLogo, /<header class="hd logo"><img src="data:image\/png;base64,AAAA" alt="Chellah Hotel"><div class="ct">Tél : /);
  assert.ok(!/class="nm"/.test(withLogo));
  assert.match(html, /<header class="hd"><div class="nm">Chellah Hotel<\/div>/);
});

console.log(`✓ hotel-paper-test · ${n} checks, proforma A4 du dossier`);
