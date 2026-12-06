#!/usr/bin/env node
/* Les icônes du site public, en classes : une règle par icône vendue dans
 * assets/icons/material/, écrite dans assets/site/icons.css.
 *
 *   <i class="ms ms--north_east" aria-hidden="true"></i>
 *   .ms--north_east{--ms:url(/assets/icons/material/north_east.svg)}
 *
 * Décembre 2026 (revue du site, point 12) : les pages portaient l'icône en
 * style en ligne (style="--ms:url(…)"), près de 300 attributs sur l'accueil,
 * contre la règle « aucun style en ligne ». La classe est rendue par icon()
 * (tools/site-chrome.mjs, functions/api/_directory-page.js) et posée par le
 * script quand une icône change (assets/site/site.js, assets/directory/directory.js).
 * Toutes les icônes du dossier sont listées, pas seulement celles d'aujourd'hui :
 * l'annuaire et les scripts choisissent la leur à l'exécution.
 *
 *   node tools/build-icons.mjs           écrit assets/site/icons.css
 *   node tools/build-icons.mjs --check   échoue si la feuille n'est plus à jour */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'assets', 'icons', 'material');
export const ICONS_CSS = path.join(ROOT, 'assets', 'site', 'icons.css');

/* Les icônes simples seulement : les sprites (sprite.till.svg) et les
 * variantes de graisse (error.wght500.40.svg) ne sont pas des icônes du site. */
export function iconNames() {
  return fs.readdirSync(DIR).filter((f) => /^[a-z0-9_]+\.svg$/.test(f)).map((f) => f.slice(0, -4)).sort();
}

export function iconsCss(names = iconNames()) {
  return `/* Généré par tools/build-icons.mjs, ne pas modifier à la main. Une classe par
 * icône Material vendue : <i class="ms ms--nom">, la forme est dans site.css (.ms). */
${names.map((n) => `.ms--${n}{--ms:url(/assets/icons/material/${n}.svg)}`).join('\n')}
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const expected = iconsCss();
  if (process.argv.includes('--check')) {
    const actual = fs.existsSync(ICONS_CSS) ? fs.readFileSync(ICONS_CSS, 'utf8') : null;
    if (actual !== expected) {
      console.error('assets/site/icons.css is stale: run node tools/build-icons.mjs');
      process.exit(1);
    }
    console.log(`assets/site/icons.css is current (${iconNames().length} icons)`);
  } else {
    fs.writeFileSync(ICONS_CSS, expected);
    console.log(`built assets/site/icons.css (${iconNames().length} icons)`);
  }
}
