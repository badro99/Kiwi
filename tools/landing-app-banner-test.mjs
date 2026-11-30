#!/usr/bin/env node
/* Site public › le bandeau « Kiwi Pro » de Safari sur iPhone et iPad.
 *
 * Kiwi Pro est sur l'App Store depuis le 13 nov. 2026, mais la page d'accueil
 * ne le disait nulle part : seul support.html en parlait (note Fable du
 * 30 nov. 2026, 5/10). Le commerçant cherche d'abord dans le Store. Tenu ici :
 *   - chaque page d'accueil (la racine et les sept langues) porte une seule
 *     balise apple-itunes-app, dans <head>, avec l'identifiant de Kiwi Pro
 *     (fiche App Store Connect 6807952061, docs/audits/2026-09-28-app-store-release.md) ;
 *   - la racine reste la copie exacte de /fr (tools/rebuild-landing-locales.mjs). */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const APP_ID = '6807952061';
const PAGES = ['index.html', 'fr/index.html', 'en/index.html', 'ar/index.html', 'de/index.html', 'es/index.html', 'it/index.html', 'nl/index.html'];
let checks = 0;
for (const page of PAGES) {
  const html = fs.readFileSync(page, 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  const tags = html.match(/<meta name="apple-itunes-app"[^>]*>/g) || [];
  assert.equal(tags.length, 1, `${page}: one smart app banner tag`);
  assert.ok(head.includes(tags[0]), `${page}: the tag sits in <head>`);
  assert.match(tags[0], new RegExp(`content="app-id=${APP_ID}"`), `${page}: it names Kiwi Pro`);
  checks += 3;
}
assert.equal(fs.readFileSync('index.html', 'utf8'), fs.readFileSync('fr/index.html', 'utf8'), 'the root stays a copy of /fr');
console.log(`✓ landing-app-banner · ${checks + 1} checks`);
