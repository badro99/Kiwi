#!/usr/bin/env node
/* Réduire les fichiers au déploiement ne doit changer que leur poids : jamais la
 * copie de travail, jamais un nom que deux écrans partagent, jamais un
 * déploiement en panne parce qu'un outil manque (audit du 21 déc. 2026, point 21).
 *   node tools/minify-deploy-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { targets, minifyAll, optionsFor, esbuildLock, chosenRoot } from './minify-deploy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-minify-test-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const copy = (files) => { const d = fs.mkdtempSync(path.join(tmp, 'c-')); for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); } return d; };

await ok('la copie de travail est refusée, une copie jetable passe', () => {
  assert.equal(chosenRoot([], {}), null); assert.equal(chosenRoot(['--dir', ROOT], {}), null); assert.equal(chosenRoot(['--dir'], {}), null);
  assert.equal(chosenRoot(['--dir', copy({ '.git/HEAD': 'x' })], {}), null, 'un autre dépôt non plus');
  const d = copy({ 'assets/a.js': '' }); assert.equal(chosenRoot(['--dir', d], {}), d); assert.equal(chosenRoot([], { CF_PAGES: '1' }), ROOT);
  const env = { ...process.env }; delete env.CF_PAGES;
  assert.equal(spawnSync(process.execPath, [path.join(ROOT, 'tools/minify-deploy.mjs')], { env }).status, 2);
});

await ok('un fichier qui échoue ou sort vide reste tel quel, les autres passent', async () => {
  const d = copy({ 'assets/bad.js': 'var a = ;', 'assets/empty.js': 'var kept = 1;', 'assets/ok.js': 'var b   =   1;', 'assets/vendor/x.js': 'var   v = 1;', 'assets/y.min.js': 'var   y = 1;', 'autre.js': 'var   z = 1;' });
  const r = await minifyAll(d, async (s, o) => { if (o.sourcefile.includes('bad')) throw new Error('syntaxe'); return { code: o.sourcefile.includes('empty') ? '' : 'var b=1;' }; });
  const read = (f) => fs.readFileSync(path.join(d, f), 'utf8');
  assert.equal(read('assets/bad.js'), 'var a = ;'); assert.equal(read('assets/empty.js'), 'var kept = 1;'); assert.equal(read('assets/ok.js'), 'var b=1;');
  for (const f of ['assets/vendor/x.js', 'assets/y.min.js', 'autre.js']) assert.match(read(f), / {3}/, f + ' n’est pas touché');
  assert.equal(r.kept.length, 2);
});

const h16 = (t) => createHash('sha256').update(t).digest('hex').slice(0, 16);
const worker = (sums) => `var CACHE = 'x';\n/* SUMS:begin · essai */\nvar SUMS = {\n${Object.entries(sums).map(([k, v]) => `  "${k}": "${v}"`).join(',\n')}\n};\n/* SUMS:end */\n`;
await ok('le service worker garde l’empreinte des octets publiés, sinon plus rien hors ligne', async () => {
  const src = 'var b   =   1;', d = copy({ 'assets/ok.js': src, 'assets/bad.js': 'var a = ;', 'kiwi-sw.js': worker({ 'assets/ok.js': '7 ' + h16(src), 'assets/bad.js': '2 ' + h16('var a = ;') }) });
  await minifyAll(d, async (s, o) => { if (o.sourcefile.includes('bad')) throw new Error('syntaxe'); return { code: 'var b=1;' }; });
  const sw = fs.readFileSync(path.join(d, 'kiwi-sw.js'), 'utf8');
  for (const f of ['assets/ok.js', 'assets/bad.js']) assert.ok(sw.includes(`"${f}": "${f.includes('ok') ? 7 : 2} ${h16(fs.readFileSync(path.join(d, f), 'utf8'))}"`), f);
});
await ok('une empreinte déjà fausse, ou un bloc absent, laisse tout tel quel', async () => {
  for (const sw of [worker({ 'assets/ok.js': '7 0000000000000000' }), 'var CACHE = 1;']) {
    const d = copy({ 'assets/ok.js': 'var b   =   1;', 'kiwi-sw.js': sw });
    await assert.rejects(minifyAll(d, async () => ({ code: 'var b=1;' })));
    assert.equal(fs.readFileSync(path.join(d, 'assets/ok.js'), 'utf8'), 'var b   =   1;'); assert.equal(fs.readFileSync(path.join(d, 'kiwi-sw.js'), 'utf8'), sw);
  }
});

await ok('le lockfile réduit porte la version et les empreintes de app/', () => {
  const { manifest, lock } = esbuildLock(ROOT), linux = lock.packages['node_modules/@esbuild/linux-x64'];
  assert.equal(manifest.dependencies.esbuild, lock.packages['node_modules/esbuild'].version);
  assert.ok(linux && /^sha512-/.test(linux.integrity), 'Cloudflare construit sous Linux x64');
  assert.ok(Object.keys(lock.packages).every((k) => k === '' || /esbuild/.test(k)));
});

let esbuild = null;
try { esbuild = createRequire(path.join(ROOT, 'app/package.json'))('esbuild'); } catch (_) {}
if (!esbuild) console.log('  ○ skip esbuild unavailable · npm --prefix app ci');
else {
  await ok('les globales, les commentaires de licence et la cascade CSS survivent', async () => {
    const js = (await esbuild.transform('/*! licence */\n/* note interne */\nvar KiwiX = { a: 1 };\nfunction shared(longName) { return longName + 1; }\nconst TOP = shared(1);\nclass Till {}\n', optionsFor('a.js'))).code;
    const box = vm.createContext({}); vm.runInContext(js, box);
    assert.equal(vm.runInContext('KiwiX.a + shared(1) + TOP + Till.name', box), '5Till');
    assert.match(js, /licence/); assert.doesNotMatch(js, /note interne/);
    const css = (await esbuild.transform('.a { color: red; }\n.a { color: var(--x, #0B6E4F); }\n@layer k { .b { margin: 0px } }', optionsFor('a.css'))).code;
    assert.equal(css.trim(), '.a{color:red}.a{color:var(--x, #0B6E4F)}@layer k{.b{margin:0px}}');
  });
  await ok('chaque fichier du site passe, et les noms du haut de page restent', async () => {
    const names = (s) => new Set([...s.matchAll(/\bwindow\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)].map((m) => m[1]));
    /* Les morceaux d'un fichier livré (tools/fixtures/<x>/split.json) ne se chargent
       jamais seuls : une page ne lit que le fichier assemblé. */
    const refs = new Set(['dashboard.html', 'kiwi-caisse.html', 'kiwi-serveur.html', 'kiwi-kds.html', 'kiwi-admin.html', 'kiwi-sw.js', 'assets/pos-dispatch.js'].filter((p) => fs.existsSync(path.join(ROOT, p))).flatMap((p) => fs.readFileSync(path.join(ROOT, p), 'utf8').match(/assets\/[\w./-]+\.(?:mjs|js|css)/g) || []));
    let before = 0, after = 0; const bad = [], parts = [];
    await Promise.all(targets(ROOT).map(async (f) => {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      try {
        const { code } = await esbuild.transform(src, optionsFor(f));
        before += src.length; after += code.length;
        if (!f.endsWith('.css')) { const left = names(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '')), kept = names(code); for (const g of left) if (!kept.has(g)) bad.push(f + ' perd window.' + g); }
      } catch (e) { (refs.has(f) || !/(Unexpected end of file|Unexpected "\}")/.test(e.message) ? bad : parts).push(f + ' : ' + e.message.split('\n')[1]); }
    }));
    assert.deepEqual(bad, []);
    assert.ok(after < before * 0.8, `gain trop faible : ${before} → ${after}`);
    assert.ok(parts.length <= 16, 'un nouveau morceau illisible seul : ' + parts.join(', '));
    console.log(`    ${(before / 1e6).toFixed(1)} → ${(after / 1e6).toFixed(1)} Mo`);
  });
}
if (esbuild) await ok('sur le vrai site, chaque empreinte du service worker est celle du fichier publié', async () => {
  const d = fs.mkdtempSync(path.join(tmp, 'site-'));
  fs.cpSync(path.join(ROOT, 'assets'), path.join(d, 'assets'), { recursive: true, filter: (f) => fs.statSync(f).isDirectory() || /\.(js|mjs|css)$/.test(f) });
  fs.copyFileSync(path.join(ROOT, 'kiwi-sw.js'), path.join(d, 'kiwi-sw.js'));
  await minifyAll(d, esbuild.transform);
  const sums = [...fs.readFileSync(path.join(d, 'kiwi-sw.js'), 'utf8').matchAll(/^ {2}"([^"]+)": "\w+ ([0-9a-f]{16})"/gm)];
  assert.ok(sums.length > 600, 'bloc SUMS relu');
  assert.deepEqual(sums.filter(([, f, h]) => fs.existsSync(path.join(d, f)) && createHash('sha256').update(fs.readFileSync(path.join(d, f))).digest('hex').slice(0, 16) !== h).map((m) => m[1]), []);
});
console.log(`minify-deploy: ${n} vérifications`);
