#!/usr/bin/env node
/* tools/minify-deploy.mjs · ce que Cloudflare publie, sans les commentaires ni les blancs.
 *
 * Le dépôt reste sans build : on y lit et on y édite les vrais fichiers. Cette
 * étape tourne UNIQUEMENT dans la copie jetable que Cloudflare Pages construit
 * (commande de build : `node tools/minify-deploy.mjs`), et y réécrit sur place
 * les .js, .mjs et .css de assets/. Les URL et leurs `?v=` ne changent pas.
 *
 * Règles :
 *  - jamais dans une copie de travail : sans CF_PAGES=1 ou --dir, elle refuse ;
 *  - les noms ne changent pas (les écrans se parlent par des globales) ;
 *  - les empreintes de kiwi-sw.js suivent les octets publiés, sinon rien ne
 *    resterait hors ligne ;
 *  - un fichier qui ne passe pas reste tel quel ; si esbuild ne s'installe pas,
 *    rien n'est touché et le déploiement continue avec les originaux ;
 *  - la version d'esbuild et ses empreintes viennent de app/package-lock.json.
 *
 *   node tools/minify-deploy.mjs                 sur Cloudflare
 *   node tools/minify-deploy.mjs --dir <copie>   sur une copie, pour mesurer
 * Test : tools/minify-deploy-test.mjs. Mode d'emploi : docs/ops/DEPLOY.md. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Déjà réduits, ou tenus octet pour octet par leur licence. */
const LEAVE = /(^|\/)(vendor|icons)\/|\.min\.(js|css)$/;
export const shrinkable = (rel) => /\.(js|mjs|css)$/.test(rel) && !LEAVE.test(rel);

export function targets(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name), rel = path.relative(root, full).split(path.sep).join('/');
      if (e.isDirectory()) { if (!LEAVE.test(rel + '/')) walk(full); }
      else if (e.isFile() && /\.(js|mjs|css)$/.test(e.name) && !LEAVE.test(rel)) out.push(rel);
    }
  };
  walk(path.join(root, 'assets'));
  return out.sort();
}

/* CSS : les blancs seulement. L'ordre et l'écriture des règles portent la cascade
 * de trois habillages, on n'y laisse rien fusionner. */
export const optionsFor = (file) => file.endsWith('.css')
  ? { loader: 'css', minifyWhitespace: true, legalComments: 'inline', charset: 'utf8', logLevel: 'silent' }
  : { loader: 'js', minifyWhitespace: true, minifySyntax: true, minifyIdentifiers: false, keepNames: false, legalComments: 'inline', charset: 'utf8', logLevel: 'silent' };

const sum = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/* kiwi-sw.js ne garde hors ligne qu'un fichier dont l'empreinte est la sienne
 * (bloc SUMS, tools/bump-stamp.js). Les octets changent, donc les empreintes
 * aussi : sans ce pas, aucune caisse ne garderait plus rien pour travailler
 * sans réseau. Une empreinte qui ne correspondait déjà pas à l'original n'est
 * pas réparée en douce : tout s'arrête et le site part tel quel. */
export function resealWorker(sw, originals, outputs) {
  const open = sw.indexOf('/* SUMS:begin'), close = sw.indexOf('/* SUMS:end */');
  if (open < 0 || close < open) throw new Error('kiwi-sw.js : bloc SUMS introuvable');
  const block = sw.slice(open, close).replace(/"([^"\n]+)": "(\w+) ([0-9a-f]{16})"/g, (all, rel, rev, was) => {
    if (!outputs.has(rel)) return all;
    if (sum(originals.get(rel)) !== was) throw new Error('empreinte périmée avant réduction : ' + rel);
    return `"${rel}": "${rev} ${sum(outputs.get(rel))}"`;
  });
  return sw.slice(0, open) + block + sw.slice(close);
}

export async function minifyAll(root, transform) {
  const files = targets(root), report = { files: files.length, before: 0, after: 0, kept: [] };
  const originals = new Map(), outputs = new Map();
  let next = 0;
  /* Tout se calcule en mémoire ; le disque ne change qu'une fois tout prêt. */
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (next < files.length) {
      const rel = files[next++], source = fs.readFileSync(path.join(root, rel), 'utf8'), size = Buffer.byteLength(source);
      report.before += size;
      try {
        const { code } = await transform(source, { ...optionsFor(rel), sourcefile: rel });
        const small = Buffer.byteLength(code);
        if (!code.trim() && source.trim() && /[{}();]/.test(source.replace(/\/\*[\s\S]*?\*\//g, ''))) throw new Error('sortie vide');
        if (small >= size) { report.after += size; continue; }
        originals.set(rel, source); outputs.set(rel, code);
        report.after += small;
      } catch (e) {
        report.after += size;
        report.kept.push(rel + ' : ' + String(e && e.message || e).split('\n')[0]);
      }
    }
  }));
  const worker = path.join(root, 'kiwi-sw.js'), sw = fs.existsSync(worker) ? fs.readFileSync(worker, 'utf8') : null;
  const sealed = sw === null ? null : resealWorker(sw, originals, outputs);
  const written = [];
  try {
    for (const [rel, code] of outputs) { written.push(rel); fs.writeFileSync(path.join(root, rel), code); }
    if (sealed !== null) fs.writeFileSync(worker, sealed);
  } catch (e) {
    for (const rel of written) fs.writeFileSync(path.join(root, rel), originals.get(rel));
    if (sw !== null) fs.writeFileSync(worker, sw);
    throw e;
  }
  return report;
}

/* Un lockfile réduit à esbuild : `npm ci` vérifie les mêmes empreintes sans
 * installer le reste de app/. */
export function esbuildLock(root) {
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'app/package-lock.json'), 'utf8'));
  const packages = Object.fromEntries(Object.entries(lock.packages).filter(([k]) => /^node_modules\/(esbuild|@esbuild\/[^/]+)$/.test(k)));
  const version = packages['node_modules/esbuild'] && packages['node_modules/esbuild'].version;
  if (!version) throw new Error('esbuild absent de app/package-lock.json');
  const manifest = { name: 'kiwi-minify', version: '1.0.0', private: true, dependencies: { esbuild: version } };
  return { manifest, lock: { name: manifest.name, version: manifest.version, lockfileVersion: lock.lockfileVersion, requires: true, packages: { '': manifest, ...packages } } };
}

async function loadEsbuild(root) {
  const near = path.join(root, 'app/node_modules/esbuild/package.json');
  if (fs.existsSync(near)) return createRequire(near)('esbuild');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-minify-')), { manifest, lock } = esbuildLock(root);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify(lock));
  execFileSync('npm', ['ci', '--no-audit', '--no-fund', '--prefix', dir], { stdio: 'inherit', timeout: 120000 });
  return createRequire(path.join(dir, 'package.json'))('esbuild');
}

export function chosenRoot(argv, env) {
  const i = argv.indexOf('--dir');
  if (i >= 0) {
    const dir = path.resolve(argv[i + 1] || '');
    if (!argv[i + 1] || dir === HERE || fs.existsSync(path.join(dir, '.git'))) return null;
    return dir;
  }
  return env.CF_PAGES === '1' ? HERE : null;
}

async function main() {
  const root = chosenRoot(process.argv.slice(2), process.env);
  if (!root) {
    console.error('minify-deploy : refusé. Cette étape réécrit assets/ sur place ; elle tourne sur Cloudflare (CF_PAGES=1) ou sur une copie sans .git (--dir <copie>).');
    process.exit(2);
  }
  try {
    const { transform } = await loadEsbuild(HERE);
    const r = await minifyAll(root, transform), mb = (n) => (n / 1e6).toFixed(2);
    console.log(`minify-deploy : ${r.files} fichiers, ${mb(r.before)} → ${mb(r.after)} Mo` + (r.kept.length ? `, ${r.kept.length} laissés tels quels` : ''));
    r.kept.forEach((k) => console.log('  tel quel · ' + k));
  } catch (e) {
    /* Une caisse qui se charge un peu moins vite vaut mieux qu'un déploiement en panne. */
    console.error('minify-deploy : rien n’a été réduit, le site part avec les fichiers d’origine · ' + String(e && e.message || e).split('\n')[0]);
  }
  process.exit(0);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
