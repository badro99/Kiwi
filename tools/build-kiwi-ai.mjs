/* Assemble Kiwi AI en un seul fichier : assets/kiwi-ai/kiwi-ai.js.
 *
 *   node tools/build-kiwi-ai.mjs           écrit le fichier
 *   node tools/build-kiwi-ai.mjs --check   dit s'il est à jour, sans rien écrire
 *
 * Les sources : assets/kiwi-ai/ui et assets/kiwi-ai/core. esbuild vient de app/node_modules (déjà
 * épinglé pour l'app). Le style et les icônes Material entrent dans le fichier : une seule URL à
 * estampiller, rien à charger après, et l'écran s'ouvre d'un coup même avec un mauvais réseau. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), UI = path.join(ROOT, 'assets/kiwi-ai/ui'), ICONS = path.join(ROOT, 'assets/icons/material');
export const OUT = path.join(ROOT, 'assets/kiwi-ai/kiwi-ai.js');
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
export async function build() {
  const esbuild = createRequire(path.join(ROOT, 'app/package.json'))('esbuild');
  const virtual = { name: 'kiwi', setup(b) {
    b.onResolve({ filter: /^kiwi:/ }, (a) => ({ path: a.path, namespace: 'kiwi' }));
    b.onLoad({ filter: /.*/, namespace: 'kiwi' }, async (a) => {
      if (a.path === 'kiwi:icons') return { contents: 'export const ICONS = ' + JSON.stringify(iconsUsed()) };
      const css = fs.readdirSync(UI).filter((f) => f.endsWith('.css')).sort().map((f) => fs.readFileSync(path.join(UI, f), 'utf8')).join('\n');
      return { contents: 'export const CSS = ' + JSON.stringify((await esbuild.transform(css, { loader: 'css', minify: true, target: 'safari15' })).code.trim()) };
    });
  } };
  const r = await esbuild.build({ entryPoints: [path.join(UI, 'app.mjs')], bundle: true, write: false, format: 'iife', globalName: 'KiwiAI', minify: true, charset: 'utf8', target: ['safari15', 'chrome100'], legalComments: 'none', plugins: [virtual], logLevel: 'silent' });
  return '/* Kiwi AI · fichier assemblé par tools/build-kiwi-ai.mjs. Les sources sont dans assets/kiwi-ai/ui et assets/kiwi-ai/core. */\n' + r.outputFiles[0].text;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const code = await build(), now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (process.argv.includes('--check')) { if (code !== now) { console.error('✗ assets/kiwi-ai/kiwi-ai.js n’est pas à jour : node tools/build-kiwi-ai.mjs'); process.exit(1); } console.log('✓ kiwi-ai.js à jour'); }
  else { fs.writeFileSync(OUT, code); console.log(`✓ kiwi-ai.js · ${Math.round(code.length / 1024)} Ko`); }
}
