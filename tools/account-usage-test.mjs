#!/usr/bin/env node
/* « Mon Kiwi » compte ce que le commerce contient (assets/account-usage.js).
 *
 * Avant, ces nombres se lisaient dans les clés de l'appareil : un restaurant de dix plats, sans client ni réservation,
 * lisait « 0 article à la carte », « 1 fiche client » et « 6 réservations enregistrées ».
 *   node tools/account-usage-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/account-usage.js'), 'utf8');
const load = (globals) => { const window = { ...globals }; vm.runInNewContext(SRC, { window }); const U = window.KiwiAccountUsage; return { menu: U.menu(), stock: U.stock(), clients: U.clients(), bookings: U.bookings() }; };
const many = (n, x = {}) => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, ...x })), venue = (n) => ({ getCurrentVenueData: () => ({ id: 'v1' }), getInventory: (id) => (id === 'v1' ? many(n) : many(99)) });
let n = 0; const ok = (label, f) => { f(); n++; console.log('  ✓ ' + label); };

ok('chaque nombre vient du magasin qui tient la donnée', () => {
  assert.deepEqual(load({ KiwiMenuStore: { items: () => many(10) }, KiwiStockOperatingDay: { catalogue: () => many(6) }, KiwiVenue: venue(0), KiwiClients: { list: () => [] }, KiwiReservations: { get: () => ({ services: many(3), resources: many(2), bookings: [], waitlist: [], settings: {} }) } }), { menu: 10, stock: 6, clients: 0, bookings: 0 });
});
ok('un plat archivé et une ligne supprimée ne comptent plus', () => {
  const U = load({ KiwiMenuStore: { items: () => [...many(4), ...many(3, { archived: true })] }, KiwiClients: { list: () => [...many(2), ...many(1, { deleted: true })] } });
  assert.equal(U.menu, 4); assert.equal(U.clients, 2);
});
ok('une boutique compte son inventaire, pas le stock de cuisine', () => {
  assert.equal(load({ KiwiVenue: venue(17), KiwiStockOperatingDay: { catalogue: () => many(6) } }).stock, 17);
});
ok('un commerce compte son catalogue, un restaurant sa carte', () => {
  const both = (type) => ({ KiwiVenue: { ...venue(0), getVenueType: () => type }, KiwiBoutiqueCatalog: { listProducts: () => many(5) }, KiwiMenuStore: { items: () => many(type === 'boutique' ? 0 : 12) } });
  assert.equal(load(both('boutique')).menu, 5); assert.equal(load(both('restaurant')).menu, 12);
  assert.equal(load({ ...both('restaurant'), KiwiMenuStore: { items: () => [] } }).menu, 0, 'le catalogue d’une boutique du même compte ne compte pas ici');
});
ok('ce qui n’a pas été lu n’est pas dit vide', () => {
  assert.deepEqual(load({}), { menu: 0, stock: null, clients: null, bookings: null });
  assert.equal(load({ KiwiReservations: { get() { throw new Error('fermé'); } } }).bookings, null);
  assert.equal(load({ KiwiVenue: venue(0), KiwiStockOperatingDay: { catalogue: () => [] } }).stock, 0);
});
console.log(`account-usage : ${n} ok`);
