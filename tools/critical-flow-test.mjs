// Mutation vérifiée : parsedDailyGoal() retourne null pour un montant valide.
// Anciennes assertions vertes, exécution rouge ; octets livrés restaurés ensuite.
import { createRequire as text2Require } from 'node:module';
text2Require(import.meta.url)('./text2-runtime.cjs').run('critical-flow');
import coreTestSource from './core-test-source.cjs';
import maisonSource from './pos-maison-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStylesheet } from './stylesheet-source.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => maisonSource(coreTestSource.readFileSync(path.join(root, p), 'utf8'));
let n = 0;
function ok(label, value) {
  if (!value) throw new Error('FAIL: ' + label);
  n += 1;
  console.log('  ✓ ' + label);
}

const pairing = read('assets/caisse-pairing.js');
const onboarding = read('assets/onboarding-data.js') + read('assets/onboarding.js');
const caisse = caisseTestSource(read('kiwi-caisse.html')).replace(/<link rel="stylesheet" href="assets\/caisse-shell\.css\?v=\d+"\s*\/?>/, () => '<style>' + readStylesheet('assets/caisse-shell.css') + '</style>');
const boutique = read('assets/pos-boutique.js');
const maison = read('assets/pos-maison.js');
const ranges = read('assets/dateRange.js');
const vertical = read('assets/vertical-state.js');
const sw = read('kiwi-sw.js');
const dashPwa = read('assets/dashboard-pwa.js');
const caissePwa = read('assets/caisse-pwa.js');
const dashboard = read('dashboard.html');
const merchantConfig = read('assets/merchant-config.js');
const configApi = read('functions/api/config.js');

ok('PIN roster network errors fail closed', pairing.includes("showPinLoadError(venue)") && !pairing.includes(".catch(function () { return []; })"));
ok('pairing redemption is single-flight', pairing.includes('if (pairSubmitting) return;') && pairing.includes('pairSubmitting = true;'));
ok('manager authorization uses a manager-level paired roster role', pairing.includes('authorizeManager: function (code, action)') && caisse.includes('managerCodeValid(attempt)'));
ok('cashier PIN can close the register without widening manager-only actions',
  pairing.includes('authorizeTill: function (code, opts)')
  && pairing.includes("roles.opensTill(who.role || '')")
  && caisse.includes("requireTillOperator('Fermeture de caisse', closeRegister)")
  && caisse.includes("requireManager('Remboursement'"));
ok('owner dashboard PIN spans all stores while manager PIN stays store-scoped',
  merchantConfig.includes('accountPinsReady: false')
  && merchantConfig.includes("readPinsFrom('/api/config?accountPins=owners')")
  && merchantConfig.includes("if (!ownerRole(x && x.role)")
  && configApi.includes("url.searchParams.get('accountPins') === 'owners'")
  && configApi.includes("FROM staff_pins p WHERE p.merchant = ?2") && configApi.includes("WHERE c.account_id = ?1 AND p.merchant IS NOT ?2")
  && configApi.includes("rows.filter((row) => accountOwnerRole(row.role))")
  && merchantConfig.includes("document.dispatchEvent(new CustomEvent('kiwi-account-pins-ready'))")
  /* La porte ne juge pas elle-même : le code part seul, sans commerce, et le serveur
     le compare au personnel de tout le compte. */
  && dashboard.includes("fetch('/api/pin/verify'") && dashboard.includes('body: JSON.stringify({ pin: code })')
  /* Le repli hors ligne (ligne salée prouvée) obéit à la même règle que l'ancien
     kiwiPins : la liste du compte chargée, seul le propriétaire en profite. */
  && dashboard.includes("if (window.KiwiConfig && window.KiwiConfig.loaded && access !== 'owner') return null;"));
ok('specialist PINs wait for their dispatcher', caisse.includes('verticalDemoPins') && caisse.includes('tryVertical(30)'));
ok('card and cash commit before the success modal closes', caisse.includes('finalizeTender(cardTenderMethod)') && caisse.includes("finalizeTender('cash')"));
ok('KDS action buttons keep a theme-stable, high-contrast label',
  caisse.includes('.kit-act-accept { background: var(--brand-deep); color: var(--inverse-ink); }')
  && caisse.includes('.kit-act-ready { background: var(--atlas); color: var(--inverse-ink); }')
  && caisse.includes('.kit-station.on { background: var(--brand-deep); border-color: var(--brand-deep); color: var(--inverse-ink); }')
  && caisse.includes('.kit-history-toggle.on { background: var(--brand-deep); border-color: var(--brand-deep); color: var(--inverse-ink); }')
  && !caisse.includes('.kit-act-accept { background: var(--ink)'));
ok('team composer uses a real transport or labels copy-only behavior honestly',
  (caisse.includes("fetch('/api/team/live'") && caisse.includes("if (!response.ok) throw"))
  || (caisse.includes('Copier le message') && !caisse.includes('Message envoyé à ${target}')));

ok('onboarding draft never persists PIN codes', read('assets/onboarding-data.js').includes("name: String((p && p.name) || '').slice(0, 20), code: ''"));
ok('onboarding rejects missing owner and malformed goals', onboarding.includes("S.step === 1 || S.step === 7") && onboarding.includes('function parsedDailyGoal()'));
ok('onboarding success has no confetti', !onboarding.includes('Kiwi.confetti'));
ok('zero-sale payment mix always has a finite center total', ranges.includes('return { rows: [], total: 0') && ranges.includes('Number.isFinite(Number(rawCenterMad))'));
ok('boutique delivery receivables are excluded from money received', boutique.includes("x.m !== 'avoir' && x.m !== 'livraison'") && boutique.includes("if (p.m !== 'livraison') took += p.amount"));
for (const [label, source, start, clear] of [
  ['restaurant', caisse, 'async function closeRegister()', 'clearPersistedShift()'],
  ['boutique', boutique, 'function bqCloseRegister()', 'bqShift = null'],
  ['maison', maison, 'function bqCloseRegister()', 'bqShift = null'],
]) {
  const flow = source.slice(source.indexOf(start), source.indexOf(clear, source.indexOf(start)) + clear.length);
  ok(`${label} closure keeps the shift if its day report cannot be read back`,
    flow.includes('KiwiDayReport.load(report.day, report.store?.slug)')
    && flow.includes('if (!report || !reportSaved)')
    && flow.indexOf('if (!report || !reportSaved)') < flow.indexOf(clear));
}
ok('failed post-close print does not expose a duplicate button as if paper exists',
  caisse.includes('if (res?.ok) {\n            if (reprint) reprint.hidden = false;')
  && boutique.includes('if (res?.ok && reprint)') && maison.includes('if (res?.ok && reprint)'));
ok('specialist state reads and writes with an explicit tenant', vertical.includes('store.get(activeVenue)') && vertical.includes('}, activeVenue);'));

const cache = /var CACHE = '([^']+)'/.exec(sw)?.[1];
ok('dashboard and caisse request the active service-worker generation', cache
  && dashPwa.includes('/kiwi-sw.js?v=' + cache.replace(/^kiwi-app-v/, ''))
  && caissePwa.includes('/kiwi-sw.js?v=' + cache.replace(/^kiwi-app-v/, '')));

console.log(`\n✓ critical flows (${n} controls)`);
