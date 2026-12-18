#!/usr/bin/env node
/* Kiwi · the dashboard folio counts what the hotel till took (assets/hotel-folio.js).
 *
 * The till takes the deposit and the departure balance and can post extras on
 * the room; the server keeps them on the stay ledger (/api/hotel/stay-payments).
 * Before, the dashboard folio knew none of it: reception was offered
 * « Espèces · 600 MAD » for a stay already paid at the till. Held here, on the
 * real file in a vm:
 *   · the folio of a real hotel reads the till for its stay, the demo never does;
 *   · while it reads, no pay button can be pressed; a failed read says so and
 *     leaves the reception folio as it was;
 *   · once the till took money for the stay, the till settles it: the folio lists
 *     what the till took and what is left, and offers no cash, card or departure
 *     button (nothing can be collected twice); fully paid says « Prêt à facturer »;
 *   · charges posted at the till alone are listed and change no button;
 *   · the departure handler in hotel.js is untouched (byte proofs);
 *   · a till label is text, never markup; every new string is in EN and AR.
 *   node tools/hotel-folio-till-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let n = 0;
const check = (ok, label, detail) => { assert.ok(ok, label + (detail !== undefined ? ' · ' + JSON.stringify(detail).slice(0, 400) : '')); n++; console.log('  ✓ ' + label); };
const source = fs.readFileSync(new URL('../assets/hotel-folio.js', import.meta.url), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 0));

function folio(custom, answer) {
  const folios = { 5: { room: 5, guest: 'TEST KIWI', stayId: 's-1', lines: [{ src: 'room', label: 'Nuits', amt: 600, t: '' }], updatedAt: 0, src: 'direct', pax: 2, nights: 2 } };
  const fetches = [];
  const body = { innerHTML: '' };
  const host = { closest: (sel) => (sel === '.kiwi-modal-body' ? body : null) };
  const closing = { innerHTML: '' };   // a folio just closed stays in the page while it fades out
  const old = { closest: (sel) => (sel === '.kiwi-modal-body' ? closing : null) };
  const hosts = (sel) => (/data-hx-till="s-1"/.test(sel) ? [[closing, old], [body, host]].filter(([b]) => /data-hx-till="s-1"/.test(b.innerHTML)).map(([, h]) => h) : []);
  const document = { querySelector: (sel) => hosts(sel)[0] || null, querySelectorAll: hosts };
  let factory;
  const window = { __kiwiHotelInternal: { define: (name, f) => { factory = f; } } };
  const fetch = async (url) => { fetches.push(url); const a = answer(); if (a === 'offline') throw new Error('offline'); return { ok: a.ok !== false, status: a.status || 200, json: async () => a.body }; };
  vm.runInNewContext(source, { window, document, fetch, Date, setTimeout, encodeURIComponent, URLSearchParams });
  const total = (f) => f.lines.reduce((s, l) => s + l.amt, 0);
  const paid = (f) => f.lines.filter((l) => l.paid).reduce((s, l) => s + l.amt, 0);
  const scope = new Proxy({
    F: () => folios, K: () => ({ handlers: {}, toast() {} }), MAD: (x) => x + ' MAD',
    SRC: { direct: { fee: 0, label: 'Direct' } }, SRC_DOT: {}, SRC_LBL: { room: 'Chambre' }, ROOMS: { 5: { guest: 'x' } },
    esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    isCustomHotel: () => custom, tx: (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? ''), txn: (c) => String(c),
    cuDraftMoney: (c) => (c / 100).toFixed(2), folioTotal: total, folioPaid: paid, folioBySrc: (f, g) => f.lines.filter((l) => l.src === g).reduce((s, l) => s + l.amt, 0),
    hxLang: () => 'fr', roomTypeOf: () => ({ name: 'Double' }), srcPill: () => '', cuMerchantSlug: () => 'atlas-riad', fmt: String,
  }, { get: (t, k) => (k in t ? t[k] : (() => '')) });
  const api = factory(scope);
  const open = () => { body.innerHTML = api.folioModalHtml(5, false); return body; };
  const reopen = () => { closing.innerHTML = api.folioModalHtml(5, false); return open(); };
  return { api, folios, fetches, body, open, reopen };
}
const paidAtTill = (payments, charges = []) => () => ({ body: { ok: true, payments, charges, paidCents: payments.reduce((s, p) => s + p.amountCents, 0), chargedCents: charges.reduce((s, p) => s + p.amountCents, 0) } });

/* 1. Paid in full at the till. */
let h = folio(true, paidAtTill([{ amountCents: 15000, method: 'carte', occurredTs: Date.parse('2026-11-01T14:32:00Z') }, { amountCents: 45000, method: 'especes', occurredTs: Date.parse('2026-11-03T10:05:00Z') }]));
let html = h.open().innerHTML;
check(h.fetches.length === 1 && h.fetches[0] === '/api/hotel/stay-payments?merchant=atlas-riad&stayId=s-1', 'a real hotel folio reads the till for its stay', h.fetches);
check(/data-hx-till="s-1"/.test(html) && /Lecture de la caisse/.test(html), 'while it reads, the folio says so', html.slice(0, 300));
check(/data-arg="5\|cash\|pay" disabled/.test(html) && /data-arg="5\|card\|pay" disabled/.test(html), 'and no pay button can be pressed meanwhile');
await tick(); await tick();
html = h.body.innerHTML;
check(/Caisse de l’hôtel/.test(html), 'the folio shows the hotel till block once read', html);
check(/150 MAD/.test(html) && /450 MAD/.test(html) && /Carte/.test(html) && /Espèces/.test(html), 'each till payment with its method and amount');
check(/Réglé à la caisse/.test(html) && /600 MAD/.test(html), 'the till total');
check(!/data-action="hx-checkout-pay"/.test(html), 'paid at the till: no cash, card or departure button on the dashboard');
check(/Prêt à facturer/.test(html) && /Le départ se fait à la caisse de l’hôtel/.test(html), 'ready to invoice at reception, departure at the till');
check(h.fetches.length === 1, 'one read per opening, not one per render');
check(!JSON.stringify(h.folios).includes('__till') && !Object.keys({ ...h.folios[5] }).includes('__till'), 'the till read is never saved with the folio');

/* 1b. Closed and reopened at once: the sheet on screen gets the answer, its buttons work. */
h = folio(true, paidAtTill([]));
h.reopen(); await tick(); await tick();
html = h.body.innerHTML;
check(!/Lecture de la caisse/.test(html) && /data-arg="5\|cash\|pay">/.test(html), 'a folio reopened while the last one closes can be paid', html.slice(-500));

/* 2. Deposit only, plus an extra posted at the till. */
h = folio(true, paidAtTill([{ amountCents: 15000, method: 'carte', occurredTs: 1 }], [{ amountCents: 2000, label: '<b>Hammam</b>', occurredTs: 2 }]));
h.open(); await tick(); await tick();
html = h.body.innerHTML;
check(/Reste 470 MAD à encaisser à la caisse de l’hôtel/.test(html), 'the rest is said: 600 + 20 posted at the till − 150 taken = 470', html.match(/Reste[^<]*/)?.[0]);
check(!/data-action="hx-checkout-pay"/.test(html) && !/Prêt à facturer/.test(html), 'and the dashboard collects none of it');
check(/&lt;b&gt;Hammam&lt;\/b&gt;/.test(html) && !/<b>Hammam/.test(html), 'a till label is shown as text');

/* 3. Charges posted at the till alone change no button. */
h = folio(true, paidAtTill([], [{ amountCents: 2000, label: 'Hammam', occurredTs: 2 }]));
h.open(); await tick(); await tick();
html = h.body.innerHTML;
check(/Hammam/.test(html) && /data-arg="5\|cash\|pay">/.test(html) && /Espèces · 600 MAD/.test(html), 'a till charge is listed, the reception still collects its own folio', html.match(/Espèces · [^<]*/)?.[0]);

/* 4. The read fails: said, and the reception folio stays usable. */
h = folio(true, () => 'offline');
h.open(); await tick(); await tick();
html = h.body.innerHTML;
check(/Caisse injoignable/.test(html) && /data-arg="5\|cash\|pay">/.test(html), 'a failed read is said and the folio stays usable', html.slice(0, 400));

/* 5. The demo never reads; a stay without id never reads. */
h = folio(false, paidAtTill([]));
html = h.open().innerHTML;
check(h.fetches.length === 0 && !/data-hx-till/.test(html), 'the demo hotel reads nothing');
h = folio(true, paidAtTill([])); delete h.folios[5].stayId;
h.open();
check(h.fetches.length === 0, 'a folio not linked to a stay reads nothing');

/* 6. hotel.js (byte-pinned by the split proofs) is untouched; every new string has EN and AR. */
const handlers = fs.readFileSync(new URL('../assets/hotel-core/handlers.js', import.meta.url), 'utf8');
check(/const due = folioTotal\(f\) - folioPaid\(f\);/.test(handlers), 'the departure handler is unchanged');
const lang = fs.readFileSync(new URL('../assets/hotel-language.js', import.meta.url), 'utf8');
for (const k of ['Caisse de l’hôtel', 'Lecture de la caisse…', 'Réglé à la caisse', 'Prêt à facturer à la réception', 'Caisse injoignable : seuls les montants de la réception sont comptés', 'Carte', 'Espèces', 'Réglé en ligne', 'Posté à la caisse', 'Reste {amount} à encaisser à la caisse de l’hôtel', 'Le départ se fait à la caisse de l’hôtel']) {
  check(new RegExp(JSON.stringify(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ': \\{ en: "[^"]+", ar: "[^"]*[\\u0600-\\u06FF]').test(lang), 'EN and AR for « ' + k + ' »');
}

console.log(`✓ hotel-folio-till-test · ${n} checks`);
