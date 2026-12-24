#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · bump-stamp --sw et garde-fou pre-commit
 *
 *   node tools/bump-stamp-test.mjs
 *
 * Trois choses que rien ne testait :
 *   · un asset charge par une URL nue recoit sa premiere estampille dans tous
 *     ses shells, dans le SW s'il y vit deja, puis dans le manifeste.
 *   · `node tools/bump-stamp.js --sw` avance la génération du service worker
 *     dans les QUATRE fichiers (CACHE + trois register()) puis déplace les
 *     estampilles des bootstraps réécrits — shell, SW, manifeste.
 *   · tools/hooks/pre-commit refuse un commit dont l'index a dérivé, l'accepte
 *     quand il est cohérent, et ignore l'arbre de travail (le travail non
 *     stagé d'une autre session ne le fait pas rougir). Il refuse aussi une
 *     requête sur une table que la prod n'a pas encore, si elle n'est pas déclarée.
 * Les deux tournent dans un arbre jetable (KIWI_STAMPS_ROOT / dépôt git temp).
 * ═══════════════════════════════════════════════════════════════════════════ */
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0; const failures = [];
const ok = (c, m) => { if (c) { passed++; console.log(`  ✓ ${m}`); } else { failures.push(m); console.log(`  ✗ ${m}`); } };
console.log('■ bump-stamp --sw · pre-commit hook (tools/bump-stamp-test.mjs)');

/* ── un mini-dépôt Kiwi : deux shells, un SW, trois bootstraps, un registre ── */
function fixture(dir) {
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
  for (const f of ['stamps.js', 'bump-stamp.js', 'stamp-drift-test.js', 'app-bundle-manifest.json']) {
    fs.copyFileSync(path.join(ROOT, 'tools', f), path.join(dir, 'tools', f));
  }
  const w = (rel, s) => fs.writeFileSync(path.join(dir, rel), s);
  w('assets/dashboard-pwa.js', "navigator.serviceWorker.register('/kiwi-sw.js?v=40').then(function(){});\n");
  w('assets/caisse-pwa.js', "navigator.serviceWorker.register('/kiwi-sw.js?v=40').then(function(){});\n");
  w('assets/employee-live.js', "navigator.serviceWorker.register('/kiwi-sw.js?v=40').then(function(){});\n");
  w('assets/venues.js', 'window.KiwiVenue = {};\n');
  w('assets/procurement.js', 'window.KiwiProcurement = {};\n');
  w('assets/pos-dispatch.js', "const REGISTRY = { '0002': { id: 'boutique', file: 'pos-boutique', rev: '3' } };\n");
  w('assets/pos-boutique.js', '// boutique\n');
  w('dashboard.html', '<script src="assets/venues.js?v=7"></script><script src="assets/dashboard-pwa.js?v=2"></script><script src="assets/procurement.js"></script>\n');
  w('kiwi-caisse.html', '<script src="assets/caisse-pwa.js?v=5"></script><script src="assets/employee-live.js?v=9"></script><script src="assets/procurement.js?r=3"></script>\n');
  w('kiwi-sw.js', "var CACHE = 'kiwi-app-v40';\nvar SHELL = ['/assets/venues.js?v=7','/assets/dashboard-pwa.js?v=2','/assets/caisse-pwa.js?v=5','/assets/employee-live.js?v=9','/assets/procurement.js'];\n");
}
const env = (dir) => ({ ...process.env, KIWI_STAMPS_ROOT: dir });
const run = (dir, args) => spawnSync(process.execPath, [path.join(dir, 'tools/bump-stamp.js'), ...args], { env: env(dir), encoding: 'utf8' });
/* Où vit chaque estampille, selon le scanner de l'outil lui-même (tools/stamps.js),
   exécuté sur le dossier : { asset: { stamps: ['1'], files: ['kiwi-sw.js', …] } }. */
const stampsAt = (dir) => {
  const r = spawnSync(process.execPath, ['-e', "const s = require('./tools/stamps.js'); const o = {}; for (const [a, e] of s.scan()) o[a] = { stamps: [...e.stamps].sort(), files: [...new Set(e.sites.map((x) => x.file))].sort() }; process.stdout.write(JSON.stringify(o));"], { cwd: dir, env: env(dir), encoding: 'utf8' });
  if (r.status !== 0) throw new Error('stamps.scan : ' + r.stderr);
  return JSON.parse(r.stdout);
};
const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

/* A · --sw : génération + estampilles des bootstraps, d'un coup */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-bump-'));
  fixture(dir);
  ok(run(dir, ['--sync']).status === 0, 'fixture : manifeste scellé (--sync)');
  const introduced = run(dir, ['assets/procurement.js']);
  ok(introduced.status === 0, 'un asset sans estampille recoit sa premiere estampille');
  ok(/procurement\.js\?v=1/.test(rd(dir, 'dashboard.html')) && rd(dir, 'kiwi-caisse.html').includes('assets/procurement.js?v=1&r=3'), 'premiere estampille dans les deux shells, query existante conservee');
  ok(/procurement\.js\?v=1/.test(rd(dir, 'kiwi-sw.js')), 'premiere estampille dans SHELL quand la reference y existait deja');
  ok(JSON.parse(rd(dir, 'tools/asset-stamps.json'))['assets/procurement.js']?.v === '1', 'premiere estampille scellee dans le manifeste');
  const r = run(dir, ['--sw']);
  ok(r.status === 0, `--sw sort en 0 (${(r.stderr || '').trim().slice(0, 80)})`);
  ok(/CACHE = 'kiwi-app-v41'/.test(rd(dir, 'kiwi-sw.js')), 'kiwi-sw.js : CACHE v40 → v41');
  for (const b of ['dashboard-pwa', 'caisse-pwa', 'employee-live']) {
    ok(/register\('\/kiwi-sw\.js\?v=41'\)/.test(rd(dir, `assets/${b}.js`)), `${b}.js : register() demande ?v=41`);
  }
  ok(/dashboard-pwa\.js\?v=3/.test(rd(dir, 'dashboard.html')) && /dashboard-pwa\.js\?v=3/.test(rd(dir, 'kiwi-sw.js')), 'dashboard-pwa.js : estampille 2 → 3 dans le shell ET la liste SHELL');
  ok(/caisse-pwa\.js\?v=6/.test(rd(dir, 'kiwi-caisse.html')) && /employee-live\.js\?v=10/.test(rd(dir, 'kiwi-sw.js')), 'caisse-pwa 5 → 6 et employee-live 9 → 10 partout');
  ok(/venues\.js\?v=7/.test(rd(dir, 'dashboard.html')), 'un asset non touché (venues.js) garde son estampille');
  const drift = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
  ok(drift.status === 0, 'après --sw, stamp-drift-test est vert (copies d\'accord, manifeste re-scellé)');
  ok(/CACHE = 'kiwi-app-v41'/.test(rd(dir, 'kiwi-sw.js')) && ['dashboard-pwa', 'caisse-pwa', 'employee-live'].every((b) => /\?v=41'/.test(rd(dir, `assets/${b}.js`))), 'bootstraps et CACHE portent la même génération (ce que pwa-shell-test vérifie sur le vrai dépôt)');
  const again = run(dir, ['--sw']);
  ok(again.status === 0 && /kiwi-app-v42/.test(rd(dir, 'kiwi-sw.js')) && /dashboard-pwa\.js\?v=4/.test(rd(dir, 'dashboard.html')), 'un second --sw avance encore d\'un cran (41 → 42, estampilles 3 → 4)');
  // Git maintenance and macOS file watchers may briefly race disposal. Retry
  // cleanup only; every stamp/hook assertion above still runs exactly once.
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/* Lazy pages-pro URLs participate in drift checks and cascade to their parent. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-lazy-stamp-'));
  fixture(dir);
  fs.mkdirSync(path.join(dir, 'assets/pages-pro'));
  fs.writeFileSync(path.join(dir, 'assets/pages-pro/spa-appointments.js'), '// spa\n');
  fs.writeFileSync(path.join(dir, 'assets/pages-pro.js'), "const LAZY_SECTIONS = [{ url: 'assets/pages-pro/spa-appointments.js?v=1', handlers: [] }];\n");
  fs.appendFileSync(path.join(dir, 'dashboard.html'), '<script src="assets/pages-pro.js?v=1"></script>');
  run(dir, ['--sync']);
  fs.appendFileSync(path.join(dir, 'assets/pages-pro/spa-appointments.js'), '// changed\n');
  const drift = () => spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
  ok(drift().status === 1, 'lazy chunk content drift is rejected');
  ok(run(dir, ['assets/pages-pro/spa-appointments.js']).status === 0, 'lazy chunk bump succeeds');
  ok(rd(dir, 'assets/pages-pro.js').includes('spa-appointments.js?v=2'), 'lazy registry URL moves');
  ok(rd(dir, 'dashboard.html').includes('assets/pages-pro.js?v=2'), 'lazy registry parent stamp cascades');
  ok(drift().status === 0, 'lazy chunk and parent are sealed after bump');
  fs.rmSync(dir, { recursive: true, force: true });
}

/* Un script qui nomme lui-même ses fichiers avec un numéro (feuille du studio, import relatif) :
   personne ne les scellait, le contenu changeait sous la même adresse (24 déc. 2026). */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-hand-stamp-'));
  fixture(dir);
  fs.mkdirSync(path.join(dir, 'assets/setup'));
  fs.writeFileSync(path.join(dir, 'assets/setup/studio.css'), '.ks { color: var(--ink); }\n');
  fs.writeFileSync(path.join(dir, 'assets/setup/count.mjs'), 'export const n = 1;\n');
  fs.writeFileSync(path.join(dir, 'assets/setup/studio.js'), "var CSS = '/assets/setup/studio.css?v=3';\nimport('./count.mjs?v=2');\n");
  fs.appendFileSync(path.join(dir, 'dashboard.html'), '<script src="assets/setup/studio.js?v=8"></script>');
  run(dir, ['--sync']);
  fs.appendFileSync(path.join(dir, 'assets/setup/studio.css'), '/* changed */\n');
  fs.appendFileSync(path.join(dir, 'assets/setup/count.mjs'), '// changed\n');
  const drift = () => spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
  const red = drift();
  ok(red.status === 1 && /studio\.css/.test(red.stdout + red.stderr) && /count\.mjs/.test(red.stdout + red.stderr), 'un fichier que seul un script nomme ne change plus sous la même adresse');
  ok(run(dir, ['--all']).status === 0 && drift().status === 0, '--all le retrouve, le déplace et rescelle');
  const at = stampsAt(dir), v = (a) => at[a].stamps.join();
  ok([v('assets/setup/studio.css'), v('assets/setup/count.mjs'), v('assets/setup/studio.js')].join() === '4,3,9', 'la feuille, l’import relatif .mjs et le script qui les nomme ont tous une nouvelle adresse');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/* Le chargeur de rapport participe au bump et à sa cascade, comme pages-pro. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-report-stamp-'));
  fixture(dir);
  fs.writeFileSync(path.join(dir, 'assets/report.js'), '// rapport\n');
  fs.writeFileSync(path.join(dir, 'assets/dashboard-extra.js'), "new URL('assets/report.js?v=1', document.baseURI);\n");
  fs.appendFileSync(path.join(dir, 'dashboard.html'), '<link rel="preload" href="assets/report.js?v=1" as="script"><script src="assets/dashboard-extra.js?v=1"></script>');
  run(dir, ['--sync']);
  fs.appendFileSync(path.join(dir, 'assets/report.js'), '// modifié\n');
  ok(run(dir, ['assets/report.js']).status === 0, 'report bump succeeds');
  ok(rd(dir, 'assets/dashboard-extra.js').includes('report.js?v=2'), 'report loader URL moves with preload');
  ok(rd(dir, 'dashboard.html').includes('dashboard-extra.js?v=2'), 'report loader stamp cascades');
  ok(spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' }).status === 0, 'report loader and preload seal together');
  fs.rmSync(dir, { recursive: true, force: true });
}

/* B · le hook juge l'index, jamais l'arbre de travail */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-hook-'));
  fixture(dir);
  fs.mkdirSync(path.join(dir, 'tools/hooks'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'tools/hooks/pre-commit'), path.join(dir, 'tools/hooks/pre-commit'));
  fs.chmodSync(path.join(dir, 'tools/hooks/pre-commit'), 0o755);
  fs.copyFileSync(path.join(ROOT, 'tools/install-hooks.sh'), path.join(dir, 'tools/install-hooks.sh'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q');
  // Comme le .gitattributes du dépôt (* -text) : sans lui, core.autocrlf=true (Git pour
  // Windows) exporte l'index en CRLF et les estampilles ne collent plus aux octets.
  git('config', 'core.autocrlf', 'false');
  run(dir, ['--sync']);
  git('add', '-A'); git('commit', '-q', '-m', 'base');
  const inst = spawnSync('sh', ['tools/install-hooks.sh'], { cwd: dir, encoding: 'utf8' });
  ok(inst.status === 0 && fs.existsSync(path.join(dir, '.git/hooks/pre-commit')), 'install-hooks.sh pose .git/hooks/pre-commit');
  const commit = (msg) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', msg], { cwd: dir, encoding: 'utf8' });

  /* 0 · le gate complet, même sans hook/env, compare au manifeste de HEAD. */
  fs.appendFileSync(path.join(dir, 'assets/venues.js'), 'window.KiwiVenue.unbumped = 1;\n');
  const silentlyResealed = JSON.parse(rd(dir, 'tools/asset-stamps.json'));
  silentlyResealed['assets/venues.js'].sha = crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(dir, 'assets/venues.js'))).digest('hex').slice(0, 16);
  fs.writeFileSync(path.join(dir, 'tools/asset-stamps.json'), JSON.stringify(silentlyResealed, null, 2) + '\n');
  const directGate = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { cwd: dir, env: env(dir), encoding: 'utf8' });
  ok(directGate.status !== 0, 'check direct refusé : manifeste re-scellé sans bump, même sans hook/env');
  ok(/manifeste a ete re-scelle/.test(directGate.stdout + directGate.stderr), 'check direct explique le faux vert à partir de HEAD');
  git('checkout', '--', 'assets/venues.js', 'tools/asset-stamps.json');

  /* 1 · un asset édité sans bump, stagé → refusé, avec la commande à lancer */
  fs.appendFileSync(path.join(dir, 'assets/venues.js'), 'window.KiwiVenue.x = 1;\n');
  git('add', 'assets/venues.js');
  const c1 = commit('drift');
  ok(c1.status !== 0, 'commit refusé : venues.js a changé, son estampille non');
  ok(/bump-stamp\.js --all/.test(c1.stdout + c1.stderr), 'le refus indique `node tools/bump-stamp.js --all`');

  /* 2 · bump + stage de tout ce que l'outil a touché → accepté */
  ok(run(dir, ['assets/venues.js']).status === 0, 'bump-stamp déplace venues.js');
  git('add', 'assets/venues.js', 'dashboard.html', 'kiwi-sw.js', 'tools/asset-stamps.json');
  const c2 = commit('bumped');
  ok(c2.status === 0, 'commit accepté une fois l\'estampille déplacée partout');

  /* 3 · re-sceller le manifeste sans bumper ne doit pas contourner le hook.
     C'est exactement le faux vert qui a laissé pos-dispatch.js?v=39 en prod
     alors que son registre local demandait Maison v31. */
  fs.appendFileSync(path.join(dir, 'assets/venues.js'), 'window.KiwiVenue.y = 2;\n');
  const resealed = JSON.parse(rd(dir, 'tools/asset-stamps.json'));
  resealed['assets/venues.js'].sha = crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(dir, 'assets/venues.js'))).digest('hex').slice(0, 16);
  fs.writeFileSync(path.join(dir, 'tools/asset-stamps.json'), JSON.stringify(resealed, null, 2) + '\n');
  git('add', 'assets/venues.js', 'tools/asset-stamps.json');
  const cResealed = commit('resealed without bump');
  ok(cResealed.status !== 0, 'commit refusé : manifeste re-scellé mais estampille inchangée');
  ok(/a change de contenu mais le manifeste a ete re-scelle/.test(cResealed.stdout + cResealed.stderr), 'le refus explique le faux vert et demande un bump');
  ok(run(dir, ['assets/venues.js']).status === 0, 'bump-stamp corrige le re-scellement sans version');
  git('add', 'assets/venues.js', 'dashboard.html', 'kiwi-sw.js', 'tools/asset-stamps.json');
  ok(commit('bumped after reseal').status === 0, 'commit accepté après le vrai bump');

  /* 4 · du travail NON stagé d'une autre session ne fait pas rougir un commit propre */
  fs.appendFileSync(path.join(dir, 'assets/pos-boutique.js'), '// autre session, pas stagé\n');
  fs.writeFileSync(path.join(dir, 'README.md'), 'hello\n');
  git('add', 'README.md');
  const c3 = commit('docs only');
  ok(c3.status === 0, 'un commit sans surface estampillée passe, malgré la dérive non stagée d\'à côté');
  fs.appendFileSync(path.join(dir, 'assets/venues.js'), '// v2\n');
  ok(run(dir, ['assets/venues.js']).status === 0, 'bump-stamp (2e)');
  git('add', 'assets/venues.js', 'dashboard.html', 'kiwi-sw.js', 'tools/asset-stamps.json');
  const c4 = commit('clean index, dirty tree');
  /* bump-stamp scelle le manifeste depuis l'arbre de travail : la dérive non
     stagée de pos-boutique.js est entrée dans le manifeste stagé, que le commit
     rendrait faux. Le hook refuse — et NOMME le fichier et la cause. */
  ok(c4.status !== 0, 'un manifeste qui encode une dérive non stagée (pos-boutique.js) est refusé');
  ok(/pos-boutique\.js est modifié mais NON stagé/.test(c4.stdout + c4.stderr), 'le refus nomme le fichier non stagé et dit quoi faire');
  ok(run(dir, ['assets/pos-boutique.js']).status === 0, 'le frère modifié reçoit lui aussi une nouvelle estampille');
  git('add', 'assets/pos-boutique.js', 'assets/pos-dispatch.js', 'tools/asset-stamps.json');
  ok(commit('clean index, bumped sibling').status === 0, 'une fois le frère bumpé et stagé, le commit passe');

  /* 5 · l'échappatoire explicite */
  fs.appendFileSync(path.join(dir, 'assets/venues.js'), '// v3\n');
  git('add', 'assets/venues.js');
  const c5 = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'skip'], { cwd: dir, encoding: 'utf8', env: { ...process.env, KIWI_SKIP_STAMP_HOOK: '1' } });
  ok(c5.status === 0, 'KIWI_SKIP_STAMP_HOOK=1 passe outre');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/* B2 · une requête sur une table que la prod n'a pas encore se déclare, sinon le
   commit est refusé (portail de nuit rouge les 22 et 23 déc. 2026). */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-hook-schema-'));
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  const sql = fs.readdirSync(path.join(ROOT, 'migrations')).filter((f) => f.endsWith('.sql')).map((f) => 'migrations/' + f);
  for (const f of ['tools/hooks/pre-commit', 'tools/schema-minimum-test.mjs', 'tools/d1-migrations.mjs', 'tools/d1-schema.mjs', 'functions/_schema-version.js', ...sql]) put(f, fs.readFileSync(path.join(ROOT, f)));
  fs.chmodSync(path.join(dir, 'tools/hooks/pre-commit'), 0o755);
  put('tools/schema-fallback-baseline.json', '{}\n');
  put('.gitignore', 'node_modules\n');
  fs.mkdirSync(path.join(dir, 'app/node_modules'), { recursive: true });
  fs.symlinkSync(fs.realpathSync(path.join(ROOT, 'app/node_modules/typescript')), path.join(dir, 'app/node_modules/typescript'), 'junction');
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=tools/hooks', ...a], { cwd: dir, encoding: 'utf8' });
  const commit = (file, text) => { put(file, text); git('add', '-A'); return git('commit', '-q', '-m', 'x'); };
  const ask = (table) => `export const onRequestGet = ({ env }) => env.DB.prepare('SELECT day FROM ${table}').all();\n`;
  git('init', '-q');
  ok(commit('functions/api/a.js', "export const onRequestGet = ({ env }) => env.DB.prepare('SELECT id FROM sales').all();\n").status === 0, 'schéma · une requête sur une table de prod passe');
  const late = commit('functions/api/visits.js', ask('visits_of_tomorrow'));
  ok(late.status !== 0 && /visits_of_tomorrow/.test(late.stdout + late.stderr) && /SCHEMA-FALLBACKS\.md/.test(late.stdout + late.stderr), 'schéma · une table absente de la prod est refusée, nommée, avec la marche à suivre');
  ok(commit('tools/schema-fallback-baseline.json', '{ "api/visits.js : no such table: visits_of_tomorrow": 1 }\n').status === 0, 'schéma · une fois déclarée « en attente », le commit passe');
  fs.rmSync(path.join(dir, 'app'), { recursive: true, force: true });
  ok(commit('functions/api/later.js', ask('visits_of_next_week')).status === 0, 'schéma · sans les dépendances de test, le hook laisse passer');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/* B3 · une suite qui relit des fichiers au lieu d'appeler le code est refusée au commit,
   pas la nuit (portail rouge le 23 déc. 2026) ; celle d'un autre commit n'arrête personne. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-hook-suites-'));
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  for (const f of ['tools/hooks/pre-commit', 'tools/assertion-mix-test.mjs', 'tools/assertion-mix.cjs', 'tools/source-assertion-ratchet-test.mjs', 'tools/source-assertion-classifier.cjs']) put(f, fs.readFileSync(path.join(ROOT, f), 'utf8'));
  fs.chmodSync(path.join(dir, 'tools/hooks/pre-commit'), 0o755);
  put('tools/assertion-mix-baseline.json', '{ "suites": {} }\n');
  put('tools/source-assertion-manifest.json', '{ "structure": {}, "style": {}, "twin": {}, "unbacked": [], "pin": 0 }\n');
  put('tools/check.js', "['calls-test.mjs', 'mostly-test.mjs', 'only-test.mjs', 'later-test.mjs']\n");
  put('.gitignore', 'node_modules\n');
  fs.mkdirSync(path.join(dir, 'app/node_modules'), { recursive: true });
  fs.symlinkSync(fs.realpathSync(path.join(ROOT, 'app/node_modules/typescript')), path.join(dir, 'app/node_modules/typescript'), 'junction');
  const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=tools/hooks', ...a], { cwd: dir, encoding: 'utf8' });
  const commit = (file, text, ...flags) => { put(file, text); git('add', '-A'); return git('commit', '-q', ...flags, '-m', 'x'); };
  const calls = "import assert from 'node:assert/strict';\nimport { price } from '../assets/price.mjs';\nassert.equal(price(2), 4);\nassert.equal(price(3), 6);\n";
  const greps = "import fs from 'node:fs';\nconst html = fs.readFileSync('till.html', 'utf8');\n" + 'abcdef'.split('').map((c) => `assert.ok(html.includes('${c}'));\n`).join('');
  git('init', '-q');
  ok(commit('tools/calls-test.mjs', calls).status === 0, 'suites · une suite qui appelle le code passe');
  const mostly = commit('tools/mostly-test.mjs', calls + greps), said = mostly.stdout + mostly.stderr;
  ok(mostly.status !== 0 && /mostly-test\.mjs: 6 of 8/.test(said) && /node tools\/assertion-mix-test\.mjs/.test(said), 'suites · une suite qui relit surtout des fichiers est refusée, nommée, avec la marche à suivre');
  ok(commit('tools/mostly-test.mjs', calls + greps, '--no-verify').status === 0 && commit('tools/later-test.mjs', calls).status === 0, 'suites · le rouge d’un autre commit n’arrête pas celui-ci');
  const only = commit('tools/only-test.mjs', "import assert from 'node:assert/strict';\n" + greps);
  ok(only.status !== 0 && /only-test\.mjs reads source text and runs nothing/.test(only.stdout + only.stderr), 'suites · une suite qui n’appelle rien du tout est refusée aussi');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/* C · cascade : bumper une verticale réécrit son rev DANS pos-dispatch.js ;
   si le dispatcher est lui-même estampillé, il doit suivre dans le même run
   (sinon il change de contenu en gardant son URL, et `--all` dit « rien »). */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-bump-'));
  fixture(dir);
  const w = (rel, txt) => fs.writeFileSync(path.join(dir, rel), txt);
  w('kiwi-caisse.html', rd(dir, 'kiwi-caisse.html') + '<script src="assets/pos-dispatch.js?v=10"></script>\n');
  w('kiwi-sw.js', rd(dir, 'kiwi-sw.js').replace("'/assets/procurement.js'", "'/assets/procurement.js','/assets/pos-dispatch.js?v=10','/assets/pos-boutique.js?v=3'"));
  ok(run(dir, ['--sync']).status === 0, 'cascade · fixture scellée');
  fs.appendFileSync(path.join(dir, 'assets/pos-boutique.js'), '// changed\n');
  const r = run(dir, ['--all']);
  ok(r.status === 0 && /rev: '4'/.test(rd(dir, 'assets/pos-dispatch.js')), 'cascade · le rev de la verticale avance');
  ok(/pos-dispatch\.js\?v=11/.test(rd(dir, 'kiwi-caisse.html')) && /pos-dispatch\.js\?v=11/.test(rd(dir, 'kiwi-sw.js')), 'cascade · le dispatcher réécrit reçoit sa propre estampille');
  const drift = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
  ok(drift.status === 0, 'cascade · stamp-drift vert après un seul --all');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/* D · fontes et feuilles de style (design 2027 §21.3, « CSS sites ») : un woff2 se
   bumpe comme un script, ses url() se résolvent contre le dossier d'où la feuille
   est SERVIE, et `../fonts/x.woff2` (assets/kit/), `x.woff2` (assets/fonts/) et
   `assets/fonts/x.woff2` (les feuilles natives, servies à la racine du bundle) sont
   UNE clé avec UNE estampille. Les pages hors coquilles (guides, landings Next) qui
   lient assets/fonts/legacy-faces.css suivent aussi. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-bump-fonts-'));
  fixture(dir);
  const w = (rel, txt) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), txt); };
  w('assets/fonts/x.woff2', 'wOF2 pas une vraie fonte, un contenu\n');
  w('assets/fonts/legacy-faces.css', '@font-face{font-family:"IBM Plex Sans Arabic";src:url("x.woff2") format("woff2");font-weight:400}\n');
  w('assets/kit/tokens-2027.css', '@font-face{font-family:"Kiwi Arabic";src:url("../fonts/x.woff2") format("woff2");font-weight:400}\n');
  w('app/src/native-runtime.css', '@font-face{font-family:"IBM Plex Sans Arabic";src:url("assets/fonts/x.woff2") format("woff2");font-weight:400}\n@font-face{font-family:"JetBrains Mono";src:url("native-fonts/jb.woff2") format("woff2")}\n');
  w('app/src/native-shell.css', '@font-face { font-family: "IBM Plex Sans Arabic"; src: url("assets/fonts/x.woff2") format("woff2"); font-weight: 400; }\n');
  for (const f of ['native-runtime.js', 'native-privacy.js', 'native-locale.js', 'index.html', 'native-shell.js']) w(`app/src/${f}`, '//\n');
  w('dashboard.html', rd(dir, 'dashboard.html') + '<link rel="stylesheet" href="assets/fonts/legacy-faces.css">\n');
  w('fr/guides/a.html', '<link rel="stylesheet" href="/assets/fonts/legacy-faces.css" /><link rel="stylesheet" href="/assets/articles/article.css?v=12">\n');
  w('node_modules/pkg/leave-me-alone.html', '<link rel="stylesheet" href="/assets/fonts/legacy-faces.css">\n');
  w('fr/guides/b 2.html', '<link rel="stylesheet" href="/assets/fonts/legacy-faces.css">\n');
  const r1 = run(dir, ['assets/fonts/x.woff2', 'assets/fonts/legacy-faces.css']);
  ok(r1.status === 0, `fontes · bump-stamp d'un woff2 et de sa feuille sort en 0 (${(r1.stderr || '').trim().slice(0, 100)})`);
  ok(/src:url\("x\.woff2\?v=1"\)/.test(rd(dir, 'assets/fonts/legacy-faces.css')), 'fontes · la feuille d\'assets/fonts/ reçoit ?v=1 sur sa url() relative');
  ok(/url\("\.\.\/fonts\/x\.woff2\?v=1"\)/.test(rd(dir, 'assets/kit/tokens-2027.css')), 'fontes · la feuille du kit reçoit ?v=1 sur « ../fonts/x.woff2 » : la même clé');
  ok(/url\("assets\/fonts\/x\.woff2\?v=1"\)/.test(rd(dir, 'app/src/native-runtime.css')) && /url\("assets\/fonts\/x\.woff2\?v=1"\)/.test(rd(dir, 'app/src/native-shell.css')), 'fontes · les deux feuilles natives reçoivent ?v=1, résolues contre la racine du bundle');
  ok(/native-fonts\/jb\.woff2"\)/.test(rd(dir, 'app/src/native-runtime.css')), 'fontes · une fonte hors assets/ (JetBrains Mono, native-fonts/) n\'est pas estampillée');
  ok(/legacy-faces\.css\?v=1/.test(rd(dir, 'dashboard.html')), 'fontes · la coquille liant legacy-faces.css reçoit ?v=1');
  ok(/\/assets\/fonts\/legacy-faces\.css\?v=1/.test(rd(dir, 'fr/guides/a.html')), 'fontes · une page hors coquille (guide) qui lie legacy-faces.css reçoit ?v=1, chemin absolu compris');
  ok(/article\.css\?v=12/.test(rd(dir, 'fr/guides/a.html')), 'fontes · les autres estampilles de cette page ne sont pas touchées (article.css reste à ?v=12)');
  ok(!/\?v=/.test(rd(dir, 'node_modules/pkg/leave-me-alone.html')) && !/\?v=/.test(rd(dir, 'fr/guides/b 2.html')), 'fontes · node_modules/ et les copies de conflit « b 2.html » ne sont pas lues');
  const m1 = JSON.parse(rd(dir, 'tools/asset-stamps.json'));
  ok(m1['assets/fonts/x.woff2']?.v === '1' && m1['assets/fonts/legacy-faces.css']?.v === '1', 'fontes · le manifeste scelle le woff2 et la feuille à ?v=1');
  const d1 = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
  ok(d1.status === 0, `fontes · stamp-drift est vert après le premier bump (${(d1.stdout + d1.stderr).trim().split('\n').pop().slice(0, 100)})`);

  /* le fichier change : l'estampille suit PARTOUT, et la feuille qui le nomme change de contenu, donc la sienne aussi */
  fs.appendFileSync(path.join(dir, 'assets/fonts/x.woff2'), 'octets en plus\n');
  const r2 = run(dir, ['--all']);
  ok(r2.status === 0, 'fontes · --all sort en 0');
  ok(['assets/fonts/legacy-faces.css', 'assets/kit/tokens-2027.css', 'app/src/native-runtime.css', 'app/src/native-shell.css'].every((f) => /x\.woff2\?v=2/.test(rd(dir, f))), 'fontes · le woff2 modifié passe à ?v=2 dans les quatre feuilles qui le nomment');
  ok(/legacy-faces\.css\?v=2/.test(rd(dir, 'dashboard.html')) && /legacy-faces\.css\?v=2/.test(rd(dir, 'fr/guides/a.html')), 'fontes · cascade : la feuille réécrite passe à ?v=2 dans la coquille et dans la page de guide');
  const d2 = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
  ok(d2.status === 0, 'fontes · stamp-drift vert après un seul --all');

  /* deux sites d'une même clé, deux estampilles : refusé */
  w('app/src/native-shell.css', rd(dir, 'app/src/native-shell.css').replace('x.woff2?v=2', 'x.woff2?v=1'));
  const d3 = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
  ok(d3.status !== 0 && /estampilles différentes/.test(d3.stdout + d3.stderr), 'fontes · deux estampilles pour une même clé (feuille native à ?v=1, le reste à ?v=2) : stamp-drift refuse');
  w('app/src/native-shell.css', rd(dir, 'app/src/native-shell.css').replace('x.woff2?v=1', 'x.woff2?v=2'));

  /* une url() qui sort de l'arbre servi ne passe pas pour une clé */
  w('assets/fonts/legacy-faces.css', rd(dir, 'assets/fonts/legacy-faces.css') + '@font-face{src:url("../../../escape.woff2?v=1")}\n');
  const r3 = run(dir, ['--sync']);
  ok(r3.status !== 0 && /sort de l'arbre servi/.test(r3.stdout + r3.stderr), 'fontes · une url() qui sort du dossier servi fait échouer le scan, avec le fichier nommé');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/* Relative cyclic module imports use one stamp per file. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-stamp-modules-'));
  try {
    fixture(dir);
    fs.mkdirSync(path.join(dir, 'assets/pos-maison'));
    fs.writeFileSync(path.join(dir, 'assets/pos-maison.js'), "import { feature } from './pos-maison/sales.js?v=1';\nexport const core = () => feature;\n");
    fs.writeFileSync(path.join(dir, 'assets/pos-maison/sales.js'), "import { core } from '../pos-maison.js?v=1';\nexport const feature = () => core;\n");
    fs.appendFileSync(path.join(dir, 'kiwi-sw.js'), "const modules = ['/assets/pos-maison.js?v=1','/assets/pos-maison/sales.js?v=1'];\n");
    ok(run(dir, ['--sync']).status === 0, 'modules: seal initial graph');
    fs.appendFileSync(path.join(dir, 'assets/pos-maison/sales.js'), '// changed\n');
    ok(run(dir, ['assets/pos-maison/sales.js']).status === 0, 'modules: bump feature and cascade through cycle');
    ok(rd(dir, 'assets/pos-maison.js').includes("./pos-maison/sales.js?v=2"), 'modules: core import follows feature stamp');
    ok(rd(dir, 'assets/pos-maison/sales.js').includes("../pos-maison.js?v=2"), 'modules: cyclic import follows core stamp');
    const check = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
    ok(check.status === 0, 'modules: graph and precache stamps stay sealed');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/* Ticket module enrollment is explicit, idempotent, and follows later bumps. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-stamp-tickets-'));
  try {
    fixture(dir);
    fs.writeFileSync(path.join(dir, 'tickets.html'), '<script type="module" src="assets/tickets.js?v=1"></script>');
    fs.writeFileSync(path.join(dir, 'assets/tickets.js'), "import { createData } from './tickets-data.js?v=1';\n");
    fs.writeFileSync(path.join(dir, 'assets/tickets-data.js'), 'export function createData() {}\n');
    ok(run(dir, ['--sync']).status === 0, 'tickets: seal module graph');
    ok(run(dir, ['--precache', 'assets/tickets-data.js']).status === 0, 'tickets: enroll new module through bump-stamp');
    ok(rd(dir, 'kiwi-sw.js').includes("'/assets/tickets-data.js?v=2'"), 'tickets: new module enters SHELL at its live import stamp');
    ok(rd(dir, 'assets/tickets.js').includes('./tickets-data.js?v=2'), 'tickets: parent import follows enrollment');
    ok(rd(dir, 'tickets.html').includes('assets/tickets.js?v=2'), 'tickets: entry stamp cascades');
    ok(run(dir, ['--precache', 'assets/tickets-data.js']).status === 0, 'tickets: repeated enrollment succeeds');
    ok(rd(dir, 'kiwi-sw.js').split('/assets/tickets-data.js?').length === 2 && rd(dir, 'kiwi-sw.js').includes('tickets-data.js?v=3'), 'tickets: one precache entry follows later bumps');
    const check = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
    ok(check.status === 0, 'tickets: imports, SHELL and manifest agree');
  } finally { fs.rmSync(dir, {recursive:true,force:true}); }
}

/* Les parties du stock remontent au chargeur, puis à la coquille. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-stamp-stock-'));
  try {
    fixture(dir);
    fs.mkdirSync(path.join(dir, 'assets/stock'));
    fs.writeFileSync(path.join(dir, 'assets/stock/counts.js'), '// counts\n');
    fs.writeFileSync(path.join(dir, 'assets/stock.js'), "const urls = ['assets/stock/counts.js?v=1'];\n");
    fs.appendFileSync(path.join(dir, 'dashboard.html'), '<script src="assets/stock.js?v=1"></script>\n');
    fs.appendFileSync(path.join(dir, 'kiwi-sw.js'), "const stock = ['/assets/stock.js?v=1','/assets/stock/counts.js?v=1'];\n");
    ok(run(dir, ['--sync']).status === 0, 'stock : graphe initial scellé');
    fs.appendFileSync(path.join(dir, 'assets/stock/counts.js'), '// modification\n');
    ok(run(dir, ['assets/stock/counts.js']).status === 0, 'stock : partie et chargeur avancent ensemble');
    ok(rd(dir, 'assets/stock.js').includes('assets/stock/counts.js?v=2'), 'stock : URL littérale mise à jour');
    ok(rd(dir, 'dashboard.html').includes('assets/stock.js?v=2'), 'stock : chargeur remonté dans la coquille');
    const check = spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
    ok(check.status === 0, 'stock : manifeste et précache cohérents après cascade');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/* Public booking split: explicit precache registration, first stamp and cascade. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-stamp-booking-'));
  try {
    fixture(dir);
    fs.writeFileSync(path.join(dir, 'assets/booking.js'), "import('/assets/booking-service.js');\n");
    fs.writeFileSync(path.join(dir, 'assets/booking-service.js'), 'export const create = () => ({});\n');
    fs.appendFileSync(path.join(dir, 'dashboard.html'), '<script src="assets/booking.js?v=1"></script>\n');
    ok(run(dir, ['--sync']).status === 0, 'booking: seal importer before registration');
    ok(run(dir, ['--precache', 'assets/booking-service.js']).status === 0, 'booking: register and stamp a new module');
    ok(rd(dir, 'assets/booking.js').includes('/assets/booking-service.js?v=1'), 'booking: dynamic import stamped');
    ok(rd(dir, 'kiwi-sw.js').includes("'/assets/booking-service.js?v=1'"), 'booking: new module in SHELL');
    fs.appendFileSync(path.join(dir, 'assets/booking-service.js'), '// changed\n');
    ok(run(dir, ['assets/booking-service.js']).status === 0, 'booking: subsequent bump succeeds');
    ok(rd(dir, 'assets/booking.js').includes('/assets/booking-service.js?v=2'), 'booking: import follows subsequent stamp');
    ok(rd(dir, 'dashboard.html').includes('assets/booking.js?v=3'), 'booking: importer cascade reaches shell');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/* App serveur : ses import() de modules (request-deadline, reopened-bill) sont des
   sites d'estampille. Le paquet livré (service.js) et ses parties bougent ensemble,
   le module entre dans SHELL, et un module changé sans estampille fait rougir le gate. */
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-stamp-serveur-'));
  try {
    fixture(dir);
    const w = (rel, src) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), src); };
    const parts = ['assets/serveur/service-runtime.js', 'assets/serveur/payments.js'];
    w(parts[0], "function poll() { return import('../request-deadline.mjs'); }\n");
    w(parts[1], "async function refused() { try { (await import('./reopened-bill.mjs')).dropReopenedBill('4', 'card'); } catch (_) {} }\n");
    const bundle = () => parts.map((p) => rd(dir, p)).join('');
    w('assets/serveur/service.js', bundle());
    w('assets/serveur/reopened-bill.mjs', 'export function dropReopenedBill() {}\n');
    w('assets/request-deadline.mjs', 'export async function deadlineFetch() {}\n');
    w('tools/fixtures/serveur/split.json', JSON.stringify({ parts: [...parts, 'assets/serveur/shift-report.js'] }));
    w('assets/serveur/shift-report.js', '');
    w('assets/serveur/service.js', bundle());
    fs.appendFileSync(path.join(dir, 'kiwi-serveur.html'), '<script src="assets/serveur/service.js?v=4"></script>\n');
    w('kiwi-sw.js', rd(dir, 'kiwi-sw.js').replace('var SHELL = [', "var SHELL = ['/assets/serveur/service.js?v=4',"));
    const drift = () => spawnSync(process.execPath, [path.join(dir, 'tools/stamp-drift-test.js')], { env: env(dir), encoding: 'utf8' });
    ok(run(dir, ['--sync']).status === 0, 'serveur : manifeste scellé');
    const bare = drift();
    ok(bare.status !== 0 && /importe '\.\/reopened-bill\.mjs' sans \?v=/.test(bare.stderr), 'serveur : un import() sans estampille fait rougir le gate');
    ok(run(dir, ['--precache', 'assets/serveur/reopened-bill.mjs', 'assets/request-deadline.mjs']).status === 0, 'serveur : première estampille et précache des deux modules');
    const RB = 'assets/serveur/reopened-bill.mjs', RD = 'assets/request-deadline.mjs', SV = 'assets/serveur/service.js';
    const first = stampsAt(dir);
    ok(first[RB].stamps.join() === '1' && first[RD].stamps.join() === '1' && first[RB].files.includes(SV) && first[RD].files.includes(SV), 'serveur : les import() du paquet portent ?v=1');
    ok(rd(dir, SV) === bundle(), 'serveur : le paquet reste la concaténation de ses parties, qui portent donc les mêmes import() estampillés');
    ok(first[RB].files.includes('kiwi-sw.js') && first[RD].files.includes('kiwi-sw.js'), 'serveur : les deux modules entrent dans SHELL, à la même estampille');
    ok(first[SV].stamps.join() === '5' && first[SV].files.includes('kiwi-serveur.html'), 'serveur : le paquet réécrit monte d’une estampille (cascade)');
    ok(drift().status === 0, 'serveur : gate vert après la première estampille');
    fs.appendFileSync(path.join(dir, 'assets/serveur/reopened-bill.mjs'), '// changed\n');
    const stale = drift();
    ok(stale.status !== 0 && /reopened-bill\.mjs a changé de contenu en gardant \?v=1/.test(stale.stderr), 'serveur : un module changé sans estampille fait rougir le gate');
    ok(run(dir, ['assets/serveur/reopened-bill.mjs']).status === 0, 'serveur : bump du module');
    ok(rd(dir, 'assets/serveur/payments.js').includes("import('./reopened-bill.mjs?v=2')") && rd(dir, 'assets/serveur/service.js') === bundle(), 'serveur : paquet et partie à ?v=2, toujours concaténés');
    const second = stampsAt(dir);
    ok(second[RB].stamps.join() === '2' && second[RB].files.includes('kiwi-sw.js') && second[SV].stamps.join() === '6' && second[SV].files.includes('kiwi-serveur.html'), 'serveur : SHELL et coquille suivent');
    ok(drift().status === 0, 'serveur : gate vert après le bump');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

console.log(`\n${failures.length ? '✗' : '✓'} ${passed} passed · ${failures.length} failed`);
if (failures.length) { failures.forEach((f) => console.log(`  ✗ ${f}`)); process.exit(1); }
