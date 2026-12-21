#!/usr/bin/env node
/* Le site vitrine · ses sources (texte seul, déclaré « structure » dans
 * tools/source-assertion-manifest.json). tools/site-pages-test.mjs fait tourner
 * le générateur et juge chaque page qu'il produit ; ici, ce que le générateur ne
 * produit pas :
 *   · site.css sans italique, sans !important, sans transition sur all ; les
 *     textes de content/site sans tiret cadratin ;
 *   · chaque promesse de tools/site-claims-map.json a sa preuve : un test du
 *     gate, lancé par check.js, où l'ancre n'apparaît qu'une fois ;
 *   · les titres (20 à 60 signes) et résumés (70 à 160) de toutes les pages
 *     indexées du sitemap, guides et fonctionnalités compris ;
 *   · llms.txt nomme chaque page indexée et la porte le laisse lire sans session. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
let passes = 0;
function ok(cond, label) {
  if (cond) { passes += 1; return; }
  failures += 1;
  console.error(`  ✗ ${label}`);
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const siteMap = JSON.parse(read('tools/site-claims-map.json')).claims;
const gate = read('tools/check.js');

/* Les sources : ni tiret cadratin ni italique. */
const css = read('assets/site/site.css') + read('assets/site/tools.css');
ok(!/font-style:\s*italic/i.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'site.css : aucun italique');
const cssRules = css.replace(/\/\*[\s\S]*?\*\//g, '');
ok(!cssRules.includes('!important'), 'site.css : aucun !important');
ok(!/transition:\s*all/.test(cssRules), 'site.css : aucune transition sur all');
for (const dir of ['content/site', 'content/site/trades', 'content/site/topics']) {
  for (const name of fs.readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith('.mjs'))) {
    ok(!read(`${dir}/${name}`).includes('—'), `${dir}/${name} : aucun tiret cadratin`);
  }
}

/* Chaque promesse du site a sa preuve dans le gate. */
for (const [id, claim] of Object.entries(siteMap)) {
  ok(typeof claim.fr === 'string' && claim.fr.length > 20, `${id} : la promesse est écrite`);
  ok(Array.isArray(claim.contracts) && claim.contracts.length > 0, `${id} : au moins une preuve`);
  for (const contract of claim.contracts || []) {
    const file = path.join(ROOT, contract.file);
    const exists = /^tools\/[\w.-]+test[\w.-]*\.(?:mjs|js)$/.test(contract.file) && fs.existsSync(file);
    ok(exists, `${id} : ${contract.file} existe`);
    ok(gate.includes("'" + path.basename(contract.file) + "'"), `${id} : ${contract.file} est lancé par le gate`);
    if (!exists) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter((line) => line.includes(contract.assertion));
    ok(typeof contract.assertion === 'string' && contract.assertion.length > 15 && lines.length === 1, `${id} : l'ancre « ${contract.assertion} » apparaît une seule fois dans ${contract.file}`);
  }
}

/* Résultats de recherche : un titre au-delà de 60 signes ou un résumé
 * au-delà de 160 est coupé par Google au milieu d'une phrase (7 déc. 2026).
 * Toutes les pages indexées du sitemap, guides et fonctionnalités compris. */
const sitemap = read('sitemap.xml');
const indexed = [...sitemap.matchAll(/<loc>https:\/\/kiwi-os\.com([^<]*)<\/loc>/g)].map((m) => decodeURI(m[1]))
  .filter((r) => /^\/(fr|en|ar)\//.test(r));
const unescape = (v) => v.replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
for (const route of indexed) {
  const served = read(path.join(route.slice(1), 'index.html'));
  const title = unescape((served.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const desc = unescape((served.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  ok(title.length >= 20 && title.length <= 60, `${route} : titre de 20 à 60 signes (${title.length})`);
  ok(desc.length >= 70 && desc.length <= 160, `${route} : description de 70 à 160 signes (${desc.length})`);
}
/* llms.txt (tools/build-guides.mjs) : la carte pour les assistants nomme
 * chaque page indexée, et la porte la laisse lire sans session. */
const llms = fs.existsSync(path.join(ROOT, 'llms.txt')) ? read('llms.txt') : '';
ok(llms.startsWith('# Kiwi\n\n> '), 'llms.txt : titre et résumé en tête');
for (const route of indexed.filter((r) => !/^\/(de|es|it|nl)\//.test(r))) {
  ok(llms.includes(`https://kiwi-os.com${encodeURI(route)}`), `llms.txt nomme ${route}`);
}
ok(/path === '\/llms\.txt'/.test(read('functions/_middleware.js')) && read('_routes.json').includes('"/llms.txt"'), 'llms.txt : servi sans session, hors du Worker');

console.log(failures ? `site-sources-test: ${failures} échec(s), ${passes} vérifications tenues` : `site-sources-test: ${passes} vérifications tenues`);
process.exit(failures ? 1 : 0);
