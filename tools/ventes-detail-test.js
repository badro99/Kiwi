#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const source = require('./pages-pro-test-source.cjs')();

const checks = [
  ["delivery: 'Livraison'", 'Livraison has an explicit payment label'],
  ["unknown: 'Non renseigné'", 'missing legacy payment methods are stated honestly'],
  ['[data-rtx-day-selector]', 'the visible sales page mounts the shared day selector'],
  ['offsets: [0, 1, 2]', 'the page offers today, yesterday and the day before'],
  ['Array.isArray(s.lines)', 'sales render their recorded product lines'],
  ['${qty} × ${escS(l.name)}', 'product quantity and name are rendered'],
  ['${fmt(lineAmount)} MAD', 'each product line renders its amount'],
  // c436fc7c: cash, card and delivery always, plus every method seen that day
  // (virement, chèque…); dashboard-activity-test runs it on real sales.
  ["['all', ...new Set(['cash', 'card', 'transfer', 'cheque', 'delivery', ...seenMethods, ...selectedMethods", 'Tout, the three standing filters and every method seen that day are rendered'],
  // 3d0c42e9: one filter at a time, or the total adds up under a single lit pill.
  ["on || method === 'all' || !salesMethodOk(method) ? [] : [method]", 'choosing a payment type replaces the previous one; the lit one again shows Tout'],
  // 716a3f15: a ticket paid two ways is listed under each method it was paid by.
  ['daySales.filter((s) => salesMethodHit(s, selectedMethods))', 'sale rows are filtered by payment type'],
  ['salesMethodKeys(s).some((k) => chosen.includes(k))', 'a split ticket matches every method of its parts'],
  ['sums(financialWindow, selectedMethods)', 'the cash summary uses the payment-filtered rows independently of activity type'],
  ['String(s.ref || s.label || \'\')', 'each sale resolves its caisse/order reference'],
  ["origin === 'employee'", 'employee-origin sales are labelled separately'],
  ["origin === 'orderpro'", 'OrderPro-origin sales are labelled separately'],
  ["origin === 'caisse'", 'caisse-origin sales are labelled separately'],
  ['s.server', 'the server name is rendered for employee orders'],
];

for (const [needle, message] of checks) {
  if (!source.includes(needle)) throw new Error(message);
}
if (source.includes('<span class="rtx-l">${escS(L.vente)}</span>')) {
  throw new Error('generic Vente label still replaces product details');
}

console.log(`  ✓ Ventes detail gate green (${checks.length + 1} checks: products, payment filters, filtered total, shared days)`);
