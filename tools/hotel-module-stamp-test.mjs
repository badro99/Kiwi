#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · les modules de la réception changent d'URL quand ils changent.
 *
 *   node tools/hotel-module-stamp-test.mjs
 *
 * 29 nov. 2026, Yassine : views.js?v=13 faisait
 * `(await import('./checkout-proof.mjs')).departure(…)`, et kiwi-sw.js (stale-
 * while-revalidate pour une URL nue) servait un checkout-proof.mjs plus ancien,
 * qui n'exportait que checkoutProof. TypeError, « Confirmation non reçue »,
 * aucun POST : le départ et le no-show cassés, et la carte des modules de
 * l'onglet gardait la vieille copie jusqu'au rechargement.
 *
 * Correctif : chaque import local des sections de assets/hotel/ (et des .mjs,
 * et du paquet assets/hotel.js) porte ?v=N, suivi par tools/stamps.js, déplacé
 * par tools/bump-stamp.js, scellé dans tools/asset-stamps.json. Ce test prouve :
 *   A · dans le dépôt, aucun import de l'hôtel n'est nu, et les quatre modules
 *       du départ sont importés estampillés ;
 *   B · dans un arbre jetable fait des VRAIS fichiers, un checkout-proof.mjs
 *       modifié sans bump fait rougir stamp-drift-test (même après un --sync) ;
 *       `bump-stamp.js assets/hotel/checkout-proof.mjs` déplace l'import dans
 *       arrivals/views/editors, l'estampille de ces sections dans le chargeur,
 *       celle du chargeur dans dashboard.html, et tout redevient vert ;
 *   C · un nouvel import nu est refusé, `--precache` lui pose sa première
 *       estampille ; le paquet assets/hotel.js reste la concaténation exacte
 *       de ses parties quand review-proof.mjs bouge ;
 *   D · le VRAI gestionnaire fetch de kiwi-sw.js, avec un cache qui tient
 *       l'ancienne copie : l'URL que la section importe après le bump n'est
 *       pas dans le cache et part au réseau (contenu courant), là où l'URL nue
 *       d'avant rendait la copie périmée.
 * ═══════════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let passed = 0; const failures = [];
const ok = (c, m) => { if (c) { passed++; console.log(`  ✓ ${m}`); } else { failures.push(m); console.log(`  ✗ ${m}`); } };
console.log('■ hotel module stamps (tools/hotel-module-stamp-test.mjs)');

/* ── A · le dépôt ─────────────────────────────────────────────────────────── */
const S = require('./stamps.js');
const imports = S.hotelImports();
ok(imports.length >= 20, `les importeurs de l'hôtel sont lus (${imports.length} imports locaux)`);
const bare = imports.filter((i) => !i.stamp);
ok(!bare.length, 'aucun import local nu dans assets/hotel/ ni assets/hotel.js' + (bare.length ? ' — ' + bare.map((i) => `${i.file} → ${i.written}`).join(', ') : ''));
const manifest = S.readManifest();
for (const [file, mod] of [
  ['assets/hotel/views.js', 'assets/hotel/checkout-proof.mjs'],
  ['assets/hotel/editors.js', 'assets/hotel/checkout-proof.mjs'],
  ['assets/hotel/arrivals.js', 'assets/hotel/checkout-proof.mjs'],
  ['assets/hotel/editors.js', 'assets/hotel/group-settle.mjs'],
  ['assets/hotel/views.js', 'assets/hotel/request.mjs'],
  ['assets/hotel/model.js', 'assets/request-deadline.mjs'],
  ['assets/hotel/request.mjs', 'assets/request-deadline.mjs'],
  ['assets/hotel.js', 'assets/hotel/review-proof.mjs'],
]) {
  const hits = imports.filter((i) => i.file === file && i.asset === mod);
  ok(hits.length && hits.every((i) => i.stamp && i.stamp === manifest[mod]?.v), `${file} importe ${mod} à l'estampille scellée (?v=${manifest[mod]?.v})`);
}
const scanned = S.scan();
ok(scanned.get('assets/hotel/checkout-proof.mjs')?.sites.some((s) => s.kind === 'module'), 'checkout-proof.mjs est un site d’estampille du scanner (kind module)');

/* ── B · un arbre jetable fait des vrais fichiers ─────────────────────────── */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-hotel-stamp-'));
const copy = (rel) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel)); };
for (const f of ['tools/stamps.js', 'tools/bump-stamp.js', 'tools/stamp-drift-test.js', 'tools/app-bundle-manifest.json', 'tools/fixtures/hotel-core/split.json',
  'dashboard.html', 'kiwi-sw.js', 'assets/pages/dashboard-loader.js', 'assets/pages/dashboard-startup.js', 'assets/hotel.js', 'assets/request-deadline.mjs']) copy(f);
for (const d of ['assets/hotel', 'assets/hotel-core']) for (const f of fs.readdirSync(path.join(ROOT, d))) if (/\.m?js$/.test(f) && !/ \d+\.m?js$/.test(f)) copy(`${d}/${f}`);
const env = { ...process.env, KIWI_STAMPS_ROOT: dir, KIWI_STAMP_BASELINE: path.join(dir, 'baseline.json') };
const tool = (args) => spawnSync(process.execPath, [path.join(dir, 'tools/bump-stamp.js'), ...args], { env, encoding: 'utf8' });
const drift = () => spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env, encoding: 'utf8' });
const rd = (rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const wr = (rel, s) => fs.writeFileSync(path.join(dir, rel), s);
const stampOf = (rel, asset) => { const m = rd(rel).match(new RegExp(asset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\?v=([0-9]+)')); return m ? Number(m[1]) : null; };
const importStamps = (rel, written) => [...rd(rel).matchAll(new RegExp(`import\\s*\\(\\s*'${written.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\?v=([0-9]+)'`, 'g'))].map((m) => Number(m[1]));

try {
  ok(tool(['--sync']).status === 0, 'arbre jetable : manifeste scellé (--sync)');
  fs.copyFileSync(path.join(dir, 'tools/asset-stamps.json'), env.KIWI_STAMP_BASELINE);
  const d0 = drift();
  ok(d0.status === 0, 'arbre jetable : stamp-drift-test vert au départ' + (d0.status ? ' — ' + (d0.stderr || d0.stdout).trim().split('\n')[0] : ''));
  const before = {
    proof: importStamps('assets/hotel/views.js', './checkout-proof.mjs')[0],
    views: stampOf('assets/pages/dashboard-loader.js', 'assets/hotel/views.js'),
    editors: stampOf('assets/pages/dashboard-loader.js', 'assets/hotel/editors.js'),
    arrivals: stampOf('assets/pages/dashboard-loader.js', 'assets/hotel/arrivals.js'),
    loader: stampOf('dashboard.html', 'assets/pages/dashboard-loader.js'),
  };
  const OLD_PROOF = rd('assets/hotel/checkout-proof.mjs');

  // Le 29 novembre, rejoué : le module gagne un export, personne ne bumpe.
  wr('assets/hotel/checkout-proof.mjs', OLD_PROOF + '\nexport function departureV2() { return true; }\n');
  const d1 = drift();
  ok(d1.status !== 0 && /assets\/hotel\/checkout-proof\.mjs a changé de contenu en gardant \?v=/.test(d1.stderr), 'checkout-proof.mjs modifié sans bump : stamp-drift-test rouge et nomme le module');
  ok(tool(['--sync']).status === 0 && drift().status !== 0, 'un --sync ne blanchit pas la dérive (la référence garde l’ancienne estampille)');

  const r = tool(['assets/hotel/checkout-proof.mjs']);
  ok(r.status === 0, 'bump-stamp.js assets/hotel/checkout-proof.mjs sort en 0');
  for (const f of ['assets/hotel/views.js', 'assets/hotel/editors.js', 'assets/hotel/arrivals.js']) {
    const st = importStamps(f, './checkout-proof.mjs');
    ok(st.length && st.every((v) => v === before.proof + 1), `${f} importe checkout-proof.mjs?v=${before.proof + 1}`);
  }
  ok(rd('kiwi-sw.js').includes(`'/assets/hotel/checkout-proof.mjs?v=${before.proof + 1}'`), 'kiwi-sw.js précache la nouvelle URL du module');
  ok(stampOf('assets/pages/dashboard-loader.js', 'assets/hotel/views.js') === before.views + 1
    && stampOf('assets/pages/dashboard-loader.js', 'assets/hotel/editors.js') === before.editors + 1
    && stampOf('assets/pages/dashboard-loader.js', 'assets/hotel/arrivals.js') === before.arrivals + 1, 'les sections qui l’importent changent d’URL dans le chargeur (cascade)');
  ok(stampOf('dashboard.html', 'assets/pages/dashboard-loader.js') === before.loader + 1, 'le chargeur change d’URL dans dashboard.html (la page fraîche demande la chaîne neuve)');
  const d2 = drift();
  ok(d2.status === 0, 'après le bump, stamp-drift-test est vert' + (d2.status ? ' — ' + (d2.stderr || d2.stdout).trim().split('\n')[0] : ''));

  /* ── C · un import nu, la première estampille, le paquet ──────────────── */
  wr('assets/hotel/late-fee.mjs', 'export const lateFee = () => 0;\n');
  wr('assets/hotel/views.js', rd('assets/hotel/views.js') + "\nwindow.__late = () => import('./late-fee.mjs');\n");
  const d3 = drift();
  ok(d3.status !== 0 && /assets\/hotel\/views\.js importe '\.\/late-fee\.mjs' sans \?v=/.test(d3.stderr), 'un import nu dans une section est refusé, avec la commande à lancer');
  ok(tool(['--precache', 'assets/hotel/late-fee.mjs']).status === 0, 'bump-stamp --precache pose la première estampille');
  ok(/import\('\.\/late-fee\.mjs\?v=1'\)/.test(rd('assets/hotel/views.js')) && rd('kiwi-sw.js').includes("'/assets/hotel/late-fee.mjs?v=1'"), 'première estampille dans la section et dans SHELL');
  ok(drift().status === 0, 'puis stamp-drift-test redevient vert (la section éditée à la main a été bumpée en cascade)');

  const parts = JSON.parse(rd('tools/fixtures/hotel-core/split.json')).bundles[0].parts.map((p) => p.file);
  const rp = importStamps('assets/hotel.js', './hotel/review-proof.mjs')[0];
  wr('assets/hotel/review-proof.mjs', rd('assets/hotel/review-proof.mjs') + '\n// reworded\n');
  ok(tool(['assets/hotel/review-proof.mjs']).status === 0, 'bump-stamp.js assets/hotel/review-proof.mjs sort en 0');
  ok(importStamps('assets/hotel.js', './hotel/review-proof.mjs')[0] === rp + 1, `assets/hotel.js importe review-proof.mjs?v=${rp + 1}`);
  ok(rd('assets/hotel.js') === parts.map(rd).join(''), 'assets/hotel.js reste la concaténation exacte de assets/hotel-core/* (hotel-core-split-test)');
  ok(drift().status === 0, 'stamp-drift-test vert après le bump du paquet');

  /* ── D · le vrai service worker, avec l'ancienne copie en cache ───────── */
  const ORIGIN = 'https://kiwi-os.com';
  const NEW_PROOF = rd('assets/hotel/checkout-proof.mjs');
  const sw = (cached) => {
    const handlers = {}, store = new Map(Object.entries(cached)), net = [];
    class Res { constructor(body) { this.body = body; this.status = 200; this.type = 'basic'; this.redirected = false; } clone() { return new Res(this.body); } arrayBuffer() { return Promise.resolve(new TextEncoder().encode(this.body).buffer); } }   // arrayBuffer + crypto : le SW vérifie l'empreinte d'un fichier estampillé avant de le garder (kiwi-sw.js › SUMS)
    const keyOf = (req) => (typeof req === 'string' ? req : req.url);
    const ctx = vm.createContext({
      self: { addEventListener: (t, fn) => { handlers[t] = fn; }, location: { origin: ORIGIN }, skipWaiting() {}, clients: { claim() {} } },
      caches: { match: async (req) => store.get(keyOf(req)), open: async () => ({ put: async (req, res) => { store.set(keyOf(req), res); }, addAll: async () => {} }), keys: async () => [], delete: async () => true },
      fetch: async (req) => { net.push(keyOf(req)); const p = new URL(keyOf(req)).pathname; return new Res(p === '/assets/hotel/checkout-proof.mjs' ? NEW_PROOF : ''); },
      URL, Response: Res, Promise, console, crypto: globalThis.crypto, setTimeout,
    });
    vm.runInContext(rd('kiwi-sw.js'), ctx, { filename: 'kiwi-sw.js' });
    return {
      net,
      get: (url) => new Promise((resolve) => handlers.fetch({ request: { method: 'GET', url, mode: 'cors' }, waitUntil: () => {}, respondWith: (p) => Promise.resolve(p).then((res) => resolve(res && res.body)) })),
    };
  };
  const proofUrl = (viewsRel, viewsUrl) => new URL(rd(viewsRel).match(/import\('(\.\/checkout-proof\.mjs(?:\?v=[0-9]+)?)'\)/)[1], viewsUrl).href;
  const viewsUrl = `${ORIGIN}/assets/hotel/views.js?v=${stampOf('assets/pages/dashboard-loader.js', 'assets/hotel/views.js')}`;
  const fresh = proofUrl('assets/hotel/views.js', viewsUrl);
  const worker = sw({
    [`${ORIGIN}/assets/hotel/checkout-proof.mjs`]: new (class { constructor() { this.body = OLD_PROOF; } })(),
    [`${ORIGIN}/assets/hotel/checkout-proof.mjs?v=${before.proof}`]: new (class { constructor() { this.body = OLD_PROOF; } })(),
  });
  const staleBody = await worker.get(`${ORIGIN}/assets/hotel/checkout-proof.mjs`);
  ok(staleBody === OLD_PROOF, 'contrôle : l’URL nue d’avant rend la copie en cache (le bug du 29 nov.)');
  const freshBody = await worker.get(fresh);
  ok(/\?v=\d+$/.test(fresh) && freshBody === NEW_PROOF && worker.net.includes(fresh), `l’URL importée après le bump (${fresh.slice(ORIGIN.length)}) part au réseau et rend le module courant`);
  const pinned = await worker.get(`${ORIGIN}/assets/hotel/checkout-proof.mjs?v=${before.proof}`);
  ok(pinned === OLD_PROOF, 'un onglet ouvert avant le déploiement garde la paire cohérente (ancienne section, ancien module, même estampille)');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failures.length ? `\n✗ ${failures.length} échec(s) · ${passed} vert(s)` : `\n✓ ${passed} passed · 0 failed`);
process.exit(failures.length ? 1 : 0);
