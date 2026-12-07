#!/usr/bin/env node
/* tools/day-report-burst-test.mjs · les ventes d'une autre caisse ne déclenchent plus une écriture du rapport du jour chacune.
 *
 *   node tools/day-report-burst-test.mjs
 *
 * Nuit simulée 10 (7 déc.) : deux caisses du même restaurant, ~50 refus 409
 * chacune sur POST /api/store feature=dayreports. Le rapport du jour est UN
 * document par magasin ; chaque caisse l'écrivait à chaque vente de l'autre
 * caisse reçue par le flux (ingestSettledCloudSales → saveProvisional(true)).
 * Les deux écrivaient donc à tour de rôle sur la révision que l'autre venait
 * de dépasser : un 409, une fusion, un second envoi du document entier, à
 * chaque vente. Une rafale de ventes reçues fait maintenant UNE écriture,
 * quinze secondes plus tard ; une annulation ou un remboursement sur cette
 * caisse écrit toujours tout de suite. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import caisseTestSource from './caisse-test-source.cjs';

const provisionalSource = caisseTestSource.declarations('lastProvisional', 'saveProvisional');
let saves = 0;
const timers = [];
const ctx = vm.createContext({
  shiftOpenedAt: new Date(1), shiftOpenedBy: 'Amira', registerClosing: false, journal: [],
  reconcileJournalSales() {}, buildDayReport: () => ({ txns: 1, gross: 5 }),
  storeIsReal: () => false, isReportableJournalEntry: () => true,
  window: { KiwiDayReport: { save() { saves++; } } }, toast() {}, Date,
  setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
});
vm.runInContext(provisionalSource, ctx, { filename: 'kiwi-caisse.html:saveProvisional' });

for (let i = 0; i < 12; i++) ctx.saveProvisional('soon');
assert.equal(saves, 0, 'twelve sales from the other till: nothing written yet');
assert.equal(timers.length, 1, 'one write is scheduled for the whole burst');
assert.ok(timers[0].ms >= 10000, 'and it waits for the burst to settle: ' + timers[0].ms + ' ms');
timers[0].fn();
assert.equal(saves, 1, 'the burst ends in one write');
ctx.saveProvisional('soon');
assert.equal(timers.length, 2, 'the next burst schedules its own write');
ctx.saveProvisional(true);
assert.equal(saves, 2, 'a void or refund on this till still writes at once');
timers[1].fn();
assert.equal(saves, 2, 'a burst whose write falls due right after this till wrote the report adds no write (night 17)');
ctx.saveProvisional('soon');
assert.equal(timers.length, 3, 'the next burst schedules again');
vm.runInContext('lastProvisional = 0;', ctx);   // long since the last write
ctx.registerClosing = true;
timers[2].fn();
assert.equal(saves, 2, 'a write scheduled before the close does not run during it');

const ingest = fs.readFileSync(new URL('../assets/caisse-accounting/cloud-sales.js', import.meta.url), 'utf8');
assert.match(ingest, /saveProvisional\('soon'\)/, 'the feed ingestion asks for a coalesced write');
assert.doesNotMatch(ingest, /saveProvisional\(true\)/, 'and no longer for one per sale');
console.log('✓ day-report-burst : a burst of the other till\'s sales writes the shared day report once');
