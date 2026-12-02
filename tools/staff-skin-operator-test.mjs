/* Design 2027 de la caisse · en vue opérateur aussi, c'est la seule caisse.
 *
 * 19 nov. 2026 : la vue opérateur de Santos Store recevait le design de la
 * caisse appairée du navigateur, pas celui du magasin à l'écran. Depuis le
 * 1er déc. 2026 (owner : « classic till gets removed once and for all »), il
 * n'y a plus de choix à faire : chaque magasin, chaque vue, chaque appareil
 * reçoit la caisse 2027, et le serveur ne lit plus aucun réglage de magasin.
 *   node tools/staff-skin-operator-test.mjs
 */
import assert from 'node:assert/strict';
import { staffSkinOn } from '../functions/_middleware.js';

let reads = 0;
const env = { DB: { prepare() { reads++; throw new Error('no store setting is read any more'); } } };
const req = (path, cookie) => new Request('https://kiwi-os.com' + path, { headers: cookie ? { Cookie: cookie } : {} });
let passed = 0;
const ok = async (label, run) => { await run(); passed++; console.log('  ✓ ' + label); };

await ok('operator view of a store once set to the old design: 2027', async () => {
  assert.equal(await staffSkinOn(req('/kiwi-caisse?pair=1&op=1&merchant=santos-store', 'kiwi_till_store=amira-cafe'), env, 'device'), true);
});
await ok('a paired till, with or without an address: 2027', async () => {
  assert.equal(await staffSkinOn(req('/kiwi-caisse?merchant=amira-cafe', 'kiwi_till_store=santos-store'), env, 'device'), true);
  assert.equal(await staffSkinOn(req('/kiwi-caisse'), env, 'device'), true);
});
await ok('the team app: 2027', async () => {
  assert.equal(await staffSkinOn(req('/kiwi-serveur'), env, 'employee'), true);
});
await ok('a page outside the staff map is never marked', async () => {
  assert.equal(await staffSkinOn(req('/dashboard'), env, undefined), false);
});
await ok('and the database is never asked', async () => {
  assert.equal(reads, 0);
});

console.log(`staff-skin-operator: ${passed} passed`);
