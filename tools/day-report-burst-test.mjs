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

/* Revue de 771448448 : une vente de l'autre caisse arrivée APRÈS la propre écriture
   de cette caisse ne doit pas être perdue quand l'écriture prévue tombe 45 s
   après la rafale et voit cette écriture récente. Horloge simulée. */
{
  let clock = 1_000_000, n = 0;
  const pending = [];
  const c2 = vm.createContext({
    shiftOpenedAt: new Date(1), shiftOpenedBy: 'Amira', registerClosing: false, journal: [],
    reconcileJournalSales() {}, buildDayReport: () => ({ txns: 1, gross: 5 }),
    storeIsReal: () => false, isReportableJournalEntry: () => true,
    window: { KiwiDayReport: { save() { n++; } } }, toast() {},
    Date: { now: () => clock },
    setTimeout: (fn, ms) => { pending.push({ fn, at: clock + ms }); return pending.length; },
  });
  vm.runInContext(provisionalSource, c2, { filename: 'kiwi-caisse.html:saveProvisional' });
  const runDue = (until) => { clock = until; for (let k = 0; k < pending.length; k++) { const p = pending[k]; if (p && p.at <= clock) { pending[k] = null; p.fn(); } } };
  const t0 = clock;
  c2.saveProvisional('soon');             // t0 : vente de l'autre caisse, écriture prévue à t0+45
  clock = t0 + 40000; c2.saveProvisional(true); // t0+40 : cette caisse écrit elle-même
  assert.equal(n, 1, 'this till wrote at t0+40');
  clock = t0 + 42000; c2.saveProvisional('soon'); // t0+42 : nouvelle vente de l'autre caisse, après cette écriture
  runDue(t0 + 45000);
  assert.equal(n, 1, 'at t0+45 the write is not repeated 5 s after this till wrote');
  runDue(t0 + 85000);
  assert.equal(n, 2, 'but the sale that came after it reaches the shared report 45 s after that write (t0+85), not at the close');
  runDue(t0 + 300000);
  assert.equal(n, 2, 'and nothing more is written without a new sale');
  /* Sans vente après la propre écriture : rien de reprogrammé. */
  clock = t0 + 400000; c2.saveProvisional('soon');
  clock = t0 + 401000; c2.saveProvisional(true);
  assert.equal(n, 3);
  runDue(t0 + 445000); runDue(t0 + 600000);
  assert.equal(n, 3, "a sale this till's own write already carried adds no write");
}

const ingest = fs.readFileSync(new URL('../assets/caisse-accounting/cloud-sales.js', import.meta.url), 'utf8');
assert.match(ingest, /saveProvisional\('soon'\)/, 'the feed ingestion asks for a coalesced write');
assert.doesNotMatch(ingest, /saveProvisional\(true\)/, 'and no longer for one per sale');
console.log('✓ day-report-burst : a burst of the other till\'s sales writes the shared day report once');
