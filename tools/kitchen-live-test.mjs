/* Tableau de bord › Cuisine : un vrai restaurant voit sa vraie file
 * (assets/kitchen-live.js), la démo garde son tableau inventé.
 *   · columns() range les bons de GET /api/order/queue : pending à accepter,
 *     accepted en cuisine, ready prêtes ; servis, refusés et archivés sortent ;
 *     l'âge vient de l'horloge du serveur (body.now), le plus vieux en tête ;
 *   · la lecture passe role=kitchen : elle ne pointe jamais la caisse ;
 *   · rien ne s'écrit : aucun POST depuis ce fichier ;
 *   · restaurant-stations.js › nav-kds demande kds-live avant de construire la
 *     démo, et kds-live ne répond que pour une vraie session ;
 *   · le module se charge par le dashboard-loader, pas par une balise du shell. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'assets/kitchen-live.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

function load(isReal, slug) {
  const handlers = {};
  const ctx = { window: { Kiwi: { handlers }, KiwiEnv: { isReal: () => isReal }, KiwiClients: { bookId: () => slug } }, document: { getElementById: () => null, head: { appendChild() {} } }, console };
  ctx.window.window = ctx.window;
  vm.runInNewContext(src, ctx);
  return { api: ctx.window.KiwiKitchenLive, handlers };
}
const { api, handlers } = load(false, 'cafe-test');
const NOW = 1_800_000_000_000;
const body = { ok: true, now: NOW, orders: [
  { id: 'a', number: 12, status: 'accepted', mode: 'table', table: '4', created_ts: NOW - 6 * 60000, lines: [{ qty: 2, name: 'Tajine poulet', note: 'sans olives' }] },
  { id: 'b', number: 13, status: 'accepted', mode: 'takeaway', created_ts: NOW - 22 * 60000, lines: [{ qty: 1, name: 'Harira' }] },
  { id: 'c', number: 14, status: 'pending', mode: 'table', table: '2', channel: 'kiwi', created_ts: NOW - 30000, lines: [{ q: 1, n: 'Thé à la menthe' }] },
  { id: 'd', number: 15, status: 'ready', mode: 'delivery', channel: 'glovo', created_ts: NOW - 12 * 60000, lines: [{ qty: 3, name: 'Msemen' }] },
  { id: 'e', status: 'served', created_ts: NOW, lines: [{ qty: 1, name: 'Servi' }] },
  { id: 'f', status: 'rejected', created_ts: NOW, lines: [{ qty: 1, name: 'Refusé' }] },
  { id: 'g', status: 'archived', created_ts: NOW, lines: [{ qty: 1, name: 'Archivé' }] },
] };
const cols = api.columns(body);
ok(cols.pending.map((o) => o.id).join() === 'c' && cols.cooking.map((o) => o.id).join() === 'b,a' && cols.ready.map((o) => o.id).join() === 'd', 'pending, in the kitchen (oldest first) and ready; served, rejected and archived leave the board');
ok(cols.cooking[0].age === 22 && cols.cooking[1].age === 6 && cols.pending[0].age === 1, 'ages counted on the server clock: 22 and 6 min, half a minute rounds to 1');
ok(cols.cooking[1].lines[0].q === 2 && cols.cooking[1].lines[0].note === 'sans olives' && cols.pending[0].lines[0].name === 'Thé à la menthe', 'lines keep quantity, name and note (qty/name and q/n shapes)');
ok(api.columns(null).cooking.length === 0 && api.columns({ ok: true }).ready.length === 0, 'no body or no orders draws an empty board, never invented tickets');

ok(typeof handlers['kds-live'] === 'function' && handlers['kds-live']() === null, 'demo session: kds-live answers null, the demo board keeps its place');
const realNoSlug = load(true, '');
ok(realNoSlug.handlers['kds-live']() === null, 'real session without a store slug: no live board (nothing to read)');
ok(/role=kitchen/.test(src) && /\/api\/order\/queue/.test(src) && !/method:\s*'POST'/.test(src), 'reads /api/order/queue with role=kitchen (no till heartbeat) and never POSTs');
ok(!src.includes('—'), 'no em dash in the copy');

const stations = fs.readFileSync(path.join(root, 'assets/pages-pro/restaurant-stations.js'), 'utf8');
const at = stations.indexOf("handlers['nav-kds'] = () => {");
const first = stations.slice(at, at + 700);
ok(at > 0 && /handlers\['kds-live'\] && handlers\['kds-live'\]\(\); if \(live\) return live;/.test(first) && first.indexOf('kds-live') < first.indexOf('KDS_T'), 'restaurant-stations nav-kds asks kds-live before it builds the demo queue');

const loader = fs.readFileSync(path.join(root, 'assets/pages/dashboard-loader.js'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');
ok(/kitchenLive: \{ dependencies: \[\], scripts: \['assets\/kitchen-live\.js\?v=\d+'\] \}/.test(loader) && /load\('kitchenLive'\)/.test(loader) && !shell.includes('assets/kitchen-live.js'), 'loaded after page load by the dashboard loader, not a shell script tag');
console.log(`kitchen-live: ${n} passed`);
