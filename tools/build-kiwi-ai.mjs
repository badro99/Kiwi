/* Assemble Kiwi AI : assets/kiwi-ai/kiwi-ai.js, et kiwi-ai-files.js, l'atelier des PDF et des Excel.
 *
 *   node tools/build-kiwi-ai.mjs           écrit les fichiers
 *   node tools/build-kiwi-ai.mjs --check   dit s'ils sont à jour, sans rien écrire
 *
 * Les sources : assets/kiwi-ai/ui et assets/kiwi-ai/core. esbuild vient de app/node_modules (déjà
 * épinglé pour l'app). Le style et les icônes Material entrent dans le fichier : une seule URL à
 * estampiller, et l'écran s'ouvre d'un coup même avec un mauvais réseau. L'atelier ne se charge qu'au premier
 * « Télécharger » ; son adresse porte l'empreinte de son contenu, écrite dans l'autre : rien à estampiller. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), UI = path.join(ROOT, 'assets/kiwi-ai/ui'), ICONS = path.join(ROOT, 'assets/icons/material');
export const OUT = path.join(ROOT, 'assets/kiwi-ai/kiwi-ai.js'), FILES = path.join(ROOT, 'assets/kiwi-ai/kiwi-ai-files.js');
/* Seules les icônes nommées dans les sources entrent : tout nom cité dans un icon(…), un « ic: » ou une première question. */
export function iconsUsed() {
  const known = new Set(fs.readdirSync(ICONS).filter((f) => /^[a-z0-9_]+\.svg$/.test(f)).map((f) => f.slice(0, -4))), used = new Set();
  const files = [...fs.readdirSync(UI).filter((x) => x.endsWith('.mjs')).map((x) => path.join(UI, x)), path.join(ROOT, 'assets/kiwi-ai/core/next.mjs'), ...fs.readdirSync(path.join(ROOT, 'assets/kiwi-ai/core/say')).map((x) => path.join(ROOT, 'assets/kiwi-ai/core/say', x))];
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    for (const m of t.matchAll(/\bicon\(/g)) { let i = m.index + m[0].length, d = 1; const from = i; while (i < t.length && d) { if (t[i] === '(') d++; else if (t[i] === ')') d--; i++; } const names = [...t.slice(from, i).matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]); for (const n of names) if (known.has(n)) used.add(n); else if (names.length === 1 && t.slice(from, i).trim().startsWith("'")) throw new Error(`${path.basename(f)} : l’icône « ${n} » n’est pas dans assets/icons/material`); }
    for (const m of t.matchAll(/\bic: [^,'{}]*\? '([a-z0-9_]+)' : '([a-z0-9_]+)'/g)) for (const n of [m[1], m[2]]) if (known.has(n)) used.add(n); else throw new Error(`${path.basename(f)} : l’icône « ${n} » n’est pas dans assets/icons/material`);
    for (const m of t.matchAll(/\bic: '([a-z0-9_]+)'|\badd\('([a-z_]+)', '/g)) { const n = m[1] || m[2]; if (known.has(n)) used.add(n); else if (m[1]) throw new Error(`${path.basename(f)} : l’icône « ${n} » n’est pas dans assets/icons/material`); }
  }
  return Object.fromEntries([...used].sort().map((n) => { const d = /<path[^>]*\sd="([^"]+)"/.exec(fs.readFileSync(path.join(ICONS, n + '.svg'), 'utf8')); if (!d) throw new Error('icône illisible : ' + n); return [n, d[1]]; }));
}
const SAY = '/* Kiwi AI · fichier assemblé par tools/build-kiwi-ai.mjs. Les sources sont dans assets/kiwi-ai. */\n', COMMON = { bundle: true, write: false, minify: true, charset: 'utf8', target: ['safari15', 'chrome100'], legalComments: 'none', logLevel: 'silent' };
const print = (code) => 'h' + createHash('sha256').update(code).digest('hex').slice(0, 10);
/* L'atelier : un module, chargé par import() depuis ui/later.mjs. Il porte sa propre empreinte. */
export async function buildFiles() {
  const esbuild = createRequire(path.join(ROOT, 'app/package.json'))('esbuild');
  const code = SAY + (await esbuild.build({ ...COMMON, entryPoints: [path.join(ROOT, 'assets/kiwi-ai/files/index.mjs')], format: 'esm' })).outputFiles[0].text;
  return `${code}export const PRINT="${print(code)}";\n`;
}
export async function build(workshop) {
  const esbuild = createRequire(path.join(ROOT, 'app/package.json'))('esbuild'), mark = (code) => /export const PRINT="(h[0-9a-f]{10})"/.exec(code)[1], files = mark(workshop || await buildFiles());
  const virtual = { name: 'kiwi', setup(b) {
    b.onResolve({ filter: /^kiwi:/ }, (a) => ({ path: a.path, namespace: 'kiwi' }));
    b.onLoad({ filter: /.*/, namespace: 'kiwi' }, async (a) => {
      if (a.path === 'kiwi:later') return { contents: 'export const LATER = ' + JSON.stringify({ files: [`/assets/kiwi-ai/kiwi-ai-files.js?v=${files}`, files] }) };
      if (a.path === 'kiwi:icons') return { contents: 'export const ICONS = ' + JSON.stringify(iconsUsed()) };
      const css = fs.readdirSync(UI).filter((f) => f.endsWith('.css')).sort().map((f) => fs.readFileSync(path.join(UI, f), 'utf8')).join('\n');
      return { contents: 'export const CSS = ' + JSON.stringify((await esbuild.transform(css, { loader: 'css', minify: true, target: 'safari15' })).code.trim()) };
    });
  } };
  const r = await esbuild.build({ ...COMMON, entryPoints: [path.join(UI, 'app.mjs')], format: 'iife', globalName: 'KiwiAI', plugins: [virtual] });
  return SAY + r.outputFiles[0].text;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const workshop = await buildFiles(), made = [[OUT, await build(workshop)], [FILES, workshop]], old = made.filter(([f, code]) => !fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== code);
  if (process.argv.includes('--check')) { if (old.length) { console.error(`✗ ${old.map(([f]) => path.basename(f)).join(', ')} : pas à jour, node tools/build-kiwi-ai.mjs`); process.exit(1); } console.log('✓ kiwi-ai.js et kiwi-ai-files.js à jour'); }
  else for (const [f, code] of made) { fs.writeFileSync(f, code); console.log(`✓ ${path.basename(f)} · ${Math.round(code.length / 1024)} Ko`); }
}
