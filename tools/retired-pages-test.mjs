#!/usr/bin/env node
/* Les pages retirées du site public (21 déc. 2026).
 *
 * La refonte refusée le 20 décembre a laissé sept adresses en ligne : les
 * fichiers ont quitté le dépôt, mais Cloudflare Pages garde une semaine en
 * cache ce qu'il a déjà servi. Google pouvait donc encore lire des pages que
 * personne ne tient plus. Chaque adresse part maintenant, en permanent, vers la
 * page qui répond à la même question. La porte les redirige avant tout, donc le
 * cache des fichiers n'est plus jamais interrogé.
 *
 * Et le fichier qui relie le site à l'app iPhone : sans l'identifiant d'équipe
 * Apple (réglage Cloudflare), il répond 404 au lieu d'un fichier faux.
 *   node tools/retired-pages-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { RETIRED, publicSiteAnswer } = await import('../functions/_public-pages.js');
let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n++; };

const gone = ['/fr/clients/', '/fr/donnees-et-assistance/', '/fr/guides/changer-logiciel-caisse/', '/en/customers/', '/en/data-and-support/', '/en/guides/switch-pos/'];
for (const route of gone) {
  ok(RETIRED[route], `${route} a une destination`);
  for (const p of [route, route.slice(0, -1), `${route}index.html`]) {
    const r = publicSiteAnswer(p, {});
    ok(r && r.status === 301, `${p} : redirection permanente`);
    ok(r.headers.get('Location') === RETIRED[route], `${p} : vers ${RETIRED[route]}`);
  }
  ok(!fs.existsSync(path.join(ROOT, route, 'index.html')), `${route} : plus aucun fichier derrière`);
}
for (const to of new Set(Object.values(RETIRED))) {
  const clean = decodeURI(to.split('#')[0]);
  // L'annuaire est rendu par une Pages Function, l'assistance par support.html.
  ok([path.join(clean, 'index.html'), clean.slice(1) + '.html', path.join('functions', clean, '[[path]].js')].some((f) => fs.existsSync(path.join(ROOT, f))), `${to} existe`);
  ok(!RETIRED[clean], `${to} n'est pas elle-même redirigée`);
}
ok(publicSiteAnswer('/fr/', {}) === null, 'une page vivante passe');
ok(publicSiteAnswer('/fr/tarifs/', {}) === null, 'la page des tarifs passe');

const AASA = '/.well-known/apple-app-site-association';
ok(publicSiteAnswer(AASA, {}).status === 404, 'app iPhone : 404 sans identifiant d’équipe');
ok(publicSiteAnswer(AASA, { APNS_TEAM_ID: 'pas-bon' }).status === 404, 'app iPhone : 404 si l’identifiant est mal formé');
const aasa = publicSiteAnswer(AASA, { APNS_TEAM_ID: 'ABCDE12345' });
ok(aasa.status === 200 && aasa.headers.get('Content-Type') === 'application/json', 'app iPhone : JSON');
const body = await aasa.json();
ok(body.applinks.details[0].appIDs[0] === 'ABCDE12345.com.kiwios.pro', 'app iPhone : la bonne app');
ok(body.webcredentials.apps[0] === 'ABCDE12345.com.kiwios.pro', 'app iPhone : mots de passe enregistrés proposés');
const paths = JSON.stringify(body.applinks);
const rules = body.applinks.details[0].components;
ok(['/dashboard', '/dashboard.html'].every((p) => rules.findIndex((r) => r['/'] === p && r.exclude && r['?'] === '?*') < rules.findIndex((r) => r['/'] === p && !r.exclude) && rules.some((r) => r['/'] === p && r.exclude)), 'app iPhone : une adresse avec des paramètres reste au navigateur');
ok(paths.includes('/dashboard') && !paths.includes('reset') && !paths.includes('"/*"'), 'app iPhone : le tableau de bord seulement, jamais tout le site');

const links = publicSiteAnswer('/.well-known/assetlinks.json', {});
const [android] = await links.json();
ok(links.status === 200 && android.target.package_name === 'com.kiwios.pro', 'app Android : la bonne app');
const documented = fs.readFileSync(path.join(ROOT, 'docs/ops/APP.md'), 'utf8').match(/(?:[0-9A-F]{2}:){31}[0-9A-F]{2}/)[0];
ok(android.target.sha256_cert_fingerprints.includes(documented), 'app Android : l’empreinte est celle de docs/ops/APP.md');

const mw = fs.readFileSync(path.join(ROOT, 'functions/_middleware.js'), 'utf8');
ok(mw.indexOf('publicSiteAnswer(path, env)') > 0 && mw.indexOf('publicSiteAnswer(path, env)') < mw.indexOf('const isLandingPath'), 'la porte redirige avant de servir une page publique');
console.log(`retired-pages-test: ${n} vérifications tenues`);
