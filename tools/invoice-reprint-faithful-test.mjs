#!/usr/bin/env node
/* Rating 22, invoices#A0 et A1 (assets/invoice.js › generate).
 *  A0 · une facture déjà numérotée se réimprime telle qu'elle a été émise :
 *       si le profil du magasin a changé depuis (nouvelle adresse, ICE ajouté),
 *       la réimpression ne les recopie pas dans le document émis, et la copie
 *       gardée n'est pas réécrite.
 *  A1 · quand la tablette refuse de garder la facture qui vient d'être émise,
 *       la caisse le dit (« la rouvrir demandera le réseau »), traduit. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(process.env.INVOICE_SRC || path.join(ROOT, 'assets/invoice.js'), 'utf8');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ✓ ' + m); };

function bench({ storageFull = false, lang = 'fr', i18n = null } = {}) {
  const store = new Map(), toasts = [], written = [];
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (storageFull && k.startsWith('kiwi:sale_invoices')) throw new Error('QuotaExceededError'); store.set(k, String(v)); },
    removeItem: (k) => store.delete(k),
  };
  const win = { closed: false, document: { open() {}, write(h) { written.push(h); }, close() {}, title: '' }, close() {} };
  const fakeWindow = {
    KiwiReceipt: { business: () => ({ name: 'TEST KIWI', address: '99 rue Nouvelle', ice: '001234567000089', legal: { address: '99 rue Nouvelle', ice: '001234567000089' } }), config: () => ({ vat: { mode: 'included', rate: 20 } }) },
    KiwiLive: { merchant: () => 'test-kiwi' },
    Kiwi: { toast: (t, o) => toasts.push({ t, type: o && o.type }) },
    KiwiI18n: i18n, open: () => win,
    document: { baseURI: 'https://kiwi.test/', dispatchEvent() {} },
    localStorage,
  };
  if (i18n) { fakeWindow.KiwiI18n = i18n; fakeWindow.KiwiI18N = i18n; fakeWindow.i18n = i18n; }
  const KiwiInvoice = new Function('window', 'document', 'localStorage', 'fetch', 'CustomEvent', `${SRC}; return window.KiwiInvoice;`)(
    fakeWindow, fakeWindow.document, localStorage, (...a) => fakeWindow.fetch(...a), class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } });
  return { KiwiInvoice, store, toasts, written, fakeWindow };
}
const KEY = 'kiwi:sale_invoices:v1:test-kiwi';

console.log('invoice-reprint-faithful-test');
{
  const b = bench();
  const issued = { number: 'F-2026-0007', seq: 7, type: 'invoice', seller: { name: 'TEST KIWI', address: '12 rue Ancienne' }, lines: [], totals: { ttc: 120 } };
  b.store.set(KEY, JSON.stringify({ 'sale-7': issued }));
  const before = b.store.get(KEY);
  const doc = await b.KiwiInvoice.generate({ saleId: 'sale-7', customer: { name: 'Client' } }, 'print');
  ok(doc && doc.seller.address === '12 rue Ancienne', 'the reprint keeps the address printed on the issued invoice');
  ok(!doc.seller.ice && doc.missingICE === true, 'an ICE added to the store profile later is not copied into the issued document');
  ok(b.store.get(KEY) === before, 'the kept copy is not rewritten by a reprint');
  ok(b.written.length === 1 && b.written[0].includes('12 rue Ancienne') && !b.written[0].includes('99 rue Nouvelle'), 'the printed page shows the issued address, not today’s');
}
{
  const b = bench({ storageFull: true });
  b.fakeWindow.fetch = async () => ({ ok: true, status: 200, json: async () => ({ invoice: { number: 'F-2026-0008', seq: 8 } }) });
  const doc = await b.KiwiInvoice.generate({ saleId: 'sale-8', ref: 'T-8', customer: { name: 'Client' }, items: [{ name: 'Article', qty: 1, price: 50 }], total: 50 }, 'print');
  ok(doc && doc.number === 'F-2026-0008', 'the invoice is still issued and shown when the device cannot keep it');
  const warn = b.toasts.find((x) => /pas gardée sur cet appareil/.test(x.t));
  ok(warn && warn.type === 'warning', 'and the till says reopening it will need the network');
  const i18n = fs.readFileSync(path.join(ROOT, 'assets/i18n.js'), 'utf8');
  ok(/'invoice\.notKept': "Invoice issued, but not kept on this device/.test(i18n) && /'invoice\.notKept': "صدرت الفاتورة/.test(i18n), 'the warning has its English and Arabic copy');
}
{
  const b = bench();
  b.fakeWindow.fetch = async () => ({ ok: true, status: 200, json: async () => ({ invoice: { number: 'F-2026-0009', seq: 9 } }) });
  await b.KiwiInvoice.generate({ saleId: 'sale-9', ref: 'T-9', customer: { name: 'Client' }, items: [{ name: 'Article', qty: 1, price: 50 }], total: 50 }, 'print');
  ok(!b.toasts.some((x) => /pas gardée/.test(x.t)) && JSON.parse(b.store.get(KEY))['sale-9'].number === 'F-2026-0009', 'a normal issue keeps the copy and says nothing extra');
}
console.log(`✓ invoice-reprint-faithful-test · ${checks} checks`);
