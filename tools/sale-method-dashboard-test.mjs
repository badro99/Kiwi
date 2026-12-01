#!/usr/bin/env node
/* « Corriger le paiement » au tableau de bord · assets/sale-method-fix.js
 *
 * Le bouton n'apparaît que sur une vente que la route accepterait
 * (functions/api/sale/method.js, source 'dashboard') : vraie session, paiement
 * unique en espèces, carte ou virement, 31 jours au plus, jamais remboursée.
 * La route elle-même, depuis la session du propriétaire, est tenue par
 * tools/sale-method-test.mjs ; le parcours à l'écran par
 * tools/sale-method-dashboard-browser-test.mjs. Ici, la règle seule, sur le
 * vrai fichier, dans un bac à sable.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/sale-method-fix.js'), 'utf8');
const DAY = 864e5;
let checks = 0;
const check = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };

function load({ real = true, snapshot = null, refunds = [], lang = 'fr' } = {}) {
  const listeners = [];
  const node = () => ({ id: '', textContent: '', appendChild() {} });
  const document = {
    documentElement: { lang }, head: node(),
    getElementById: () => null, createElement: node,
    addEventListener: (type, fn) => listeners.push([type, fn]), dispatchEvent() {},
  };
  const window = {
    Kiwi: { modal() { throw new Error('no modal in this bench'); }, toast() {} },
    KiwiEnv: { isReal: () => real },
    KiwiLive: { snapshotStatus: () => snapshot, merchant: () => 'banc' },
    KiwiI18n: { getLang: () => lang },
    KiwiVenue: { getVenue: () => 'v-banc' },
    KiwiRefunds: { list: () => refunds },
    KiwiSales: { list: () => [] },
  };
  const ctx = vm.createContext({ window, document, Date, Number, String, Set, Array, Object, JSON, Error, CustomEvent: class {} });
  vm.runInContext(SRC, ctx, { filename: 'sale-method-fix.js' });
  return { api: window.Kiwi.saleMethod, listeners };
}

const now = Date.now();
const sale = (over = {}) => ({ saleId: 's-1', cursor: 41, amount: 120, method: 'card', ts: now - 2 * 3600e3, ref: 'T-0041', ...over });

{
  const { api, listeners } = load();
  check(typeof api.button === 'function' && typeof api.eligible === 'function', 'the module publishes Kiwi.saleMethod.button and .eligible');
  check(listeners.some(([type]) => type === 'click'), 'it takes the click itself, by delegation');
  check(api.eligible(sale()), 'a card sale of today can be corrected');
  check(api.eligible(sale({ method: 'cash' })) && api.eligible(sale({ method: 'transfer' })), 'so can a cash sale and a transfer');
  check(api.eligible(sale({ paymentParts: [{ method: 'card', amountCents: 12000 }] })), 'a single payment part with the same method is still one payment');
  check(!api.eligible(sale({ paymentParts: [{ method: 'card', amountCents: 6000 }, { method: 'cash', amountCents: 6000 }] })), 'a split payment is never offered');
  check(!api.eligible(sale({ paymentParts: [{ method: 'cash', amountCents: 12000 }] })), 'nor a sale whose only part disagrees with its method');
  check(!api.eligible(sale({ method: 'cheque' })) && !api.eligible(sale({ method: 'credit' })) && !api.eligible(sale({ method: 'delivery' })), 'nor a cheque, a credit or a delivery');
  check(!api.eligible(sale({ kind: 'refund' })) && !api.eligible(sale({ amount: -120 })) && !api.eligible(sale({ amount: 0 })), 'nor a refund or a zero ticket');
  check(!api.eligible(sale({ voided: true })) && !api.eligible(sale({ voidTs: now })), 'nor a voided sale');
  check(!api.eligible(sale({ saleId: '' })) && !api.eligible(sale({ cursor: 0 })), 'nor a sale the server does not know yet (no id, no cursor)');
  check(!api.eligible(sale({ channel: 'historique' })), 'nor a sale from before Kiwi');
  check(api.eligible(sale({ ts: now - 30 * DAY })) && !api.eligible(sale({ ts: now - 32 * DAY })), 'the dashboard window is 31 days, like the route');
  const html = api.button(sale({ cursor: '41"><img' }), 'rtx-act-btn');
  check(/class="rtx-act-btn"/.test(html) && /data-sale-method-fix="41&quot;&gt;&lt;img"/.test(html) && !/<img/.test(html), 'the button carries the cursor, escaped, and the host page class');
  check(/aria-label="Corriger le paiement · T-0041"/.test(api.button(sale(), 'kb')), 'its accessible name says what it does and on which ticket');
  check(/viewBox="0 -960 960 960"/.test(html) && /fill="currentColor"/.test(html), 'the icon is a Material Symbol (swap_horiz), filled with currentColor');
  check(api.button(sale({ method: 'cheque' }), 'kb') === '', 'no button at all where the route would refuse');
}
{
  const { api } = load({ refunds: [{ saleId: 's-1', amount: 20 }] });
  check(!api.eligible(sale()) && api.eligible(sale({ saleId: 's-2' })), 'a sale with a refund or a credit note is not offered; its neighbour still is');
}
check(!load({ real: false }).api.eligible(sale()), 'the demo stays the demo: no correction outside a real session');
check(!load({ snapshot: { phase: 'complete' } }).api.eligible(sale()), 'nor in the operator snapshot, which is read-only');
check(/aria-label="تصحيح طريقة الأداء · T-0041"/.test(load({ lang: 'ar' }).api.button(sale(), 'kb')), 'Arabic label in an Arabic dashboard');
check(/aria-label="Correct the payment · T-0041"/.test(load({ lang: 'en' }).api.button(sale(), 'kb')), 'English label in an English dashboard');

/* Chaque refus de la route a sa phrase, dans les trois langues, sans tiret long. */
const codes = [...fs.readFileSync(path.join(ROOT, 'functions/api/sale/method.js'), 'utf8').matchAll(/error: '([a-z-]+)'/g)].map((m) => m[1]);
const mapped = new Set([...SRC.matchAll(/'([a-z-]+)': '([a-z]+)'/g)].map((m) => m[1]));
const generic = new Set(['bad-json', 'sale-required', 'bad-method', 'invalid-source', 'method-failed', 'sale-not-current-business-day']);
const unmapped = codes.filter((c) => !mapped.has(c) && !generic.has(c));
check(codes.length > 15 && unmapped.length === 0, `every error the route returns has its own copy or falls to the generic one on purpose (${unmapped.join(', ') || 'none left'})`);
check(!/—/.test(SRC), 'no em dash anywhere in the copy');
check(!/italic/.test(SRC), 'no italics');

console.log(`✓ ${checks} checks · dashboard payment correction`);
