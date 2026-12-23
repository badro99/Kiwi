#!/usr/bin/env node
/* Kiwi · le style du premier écran (tools/site-critical.mjs), exécuté.
 * Le tri garde tout ce qui PEUT viser l'en-tête et le premier bloc, rien n'est réécrit dans la
 * cascade, et chaque page publique construite est passée par là. L'image, elle, est comparée
 * dans un vrai navigateur par tools/site-critical-browser-test.mjs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canMatch, critical, elements, firstScreen, iconFiles, paintFirst, unpaint } from './site-critical.mjs';
import { sitePages } from './build-site.mjs';
import { legalPages } from './build-legal.mjs';
import { renderFeatureSite } from './build-features.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = (yes, msg) => { assert.ok(yes, msg); n++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); n++; };

/* ── Une petite page, une petite feuille ─────────────────────────────────── */
const HTML = `<!doctype html>
<html lang="fr" dir="ltr">
<head>
  <link rel="preload" href="/f.woff2" as="font">
  <link rel="stylesheet" href="/assets/a/one.css?v=1">
  <link rel="stylesheet" href="/assets/a/icons.css?v=2">
  <script>document.documentElement.classList.add('js')</script>
</head>
<body class="home">
  <header class="top"><a class="brand" href="/">K</a><details class="menu"><summary>Menu <i class="ms ms--menu"></i></summary><p class="pop">x</p></details></header>
  <main id="main">
    <div class="sky" aria-hidden="true"><i></i></div>
    <section class="hero"><h1>Bonjour</h1><p class="lead">Texte</p><ul class="points"><li>a</li><li class="last">b</li></ul></section>
    <section class="below"><h2>Après</h2><i class="ms ms--bolt"></i><i class="ms ms--menu"></i></section>
  </main>
  <footer class="foot">fin</footer>
</body>
</html>`;
const ONE = `:root { --ink: #fff; }
/* un commentaire { trompeur } */
body.home { color: var(--ink); }
.top, .foot { padding: 0; }
.hero h1 { font-size: 40px; animation: rise 1s; }
.hero > p.lead { margin: 0; }
.points li + li { margin: 1px; }
.points li:not(.last) { margin: 2px; }
.menu[open] .pop { display: block; }
.js .hero { opacity: 1; }
.below h2 { color: red; }
.foot a { color: red; }
.hero::before { content: "}"; background: url(../b/x.webp); }
@media (max-width: 600px) { .hero { padding: 1px; } .below { padding: 2px; } }
@media print { .hero { display: none; } }
@supports (display: grid) { .points { display: grid; } .below { display: grid; } }
@keyframes rise { from { opacity: 0; } }
@keyframes never { from { opacity: 0; } }
@font-face { font-family: "A"; src: url("../fonts/a.woff2"); }
@font-face { font-family: "Ar"; src: url("../fonts/ar.woff2"); unicode-range: U+0600-06FF; }`;
const FILES = {
  '/assets/a/one.css': ONE,
  '/assets/a/icons.css': '.ms--menu{--ms:url(/assets/icons/material/menu.svg)}\n.ms--bolt{--ms:url(/assets/icons/material/bolt.svg)}\n.ms--never{--ms:url(/assets/icons/material/never.svg)}',
  '/assets/icons/material/menu.svg': '<svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 -960 960 960" width="24"><path d="M1 2h3"/></svg>',
  '/assets/icons/material/bolt.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M9 9h9"/></svg>',
};
const read = (href) => { if (!(href in FILES)) throw new Error('lecture inattendue : ' + href); return FILES[href]; };
const out = paintFirst(HTML, read);
const first = /<style data-first>([\s\S]*?)<\/style>/.exec(out)[1], late = /<style data-icons>([\s\S]*?)<\/style>/.exec(out)[1];

for (const [rule, why] of [
  [':root{--ink:#fff}', 'les variables'], ['body.home{', 'le corps de la page'], ['.top{padding:0}', "l'en-tête, sans le pied de page qui partageait sa règle"],
  ['.hero h1{', 'le titre du héros'], ['.hero > p.lead{', 'un enfant direct'], ['.points li + li{', 'un voisin'], ['.points li:not(.last){', ':not() compte pour vrai'],
  ['.menu[open] .pop{', 'un menu fermé que le visiteur ouvrira'], ['.js .hero{', 'la classe posée par le script du <head>'], ['.hero::before{content:"}";', 'une accolade dans une chaîne ne ferme rien'],
  ['@media (max-width:600px){.hero{padding:1px}}', "un écran étroit, sans la règle d'en dessous"], ['@supports (display:grid){.points{display:grid}}', '@supports'], ['@keyframes rise{', "l'animation utilisée"],
  ['url("/assets/b/x.webp")', 'une adresse relative devient absolue'], ['url("/assets/fonts/a.woff2")', 'la fonte aussi'], ['.ms.ms--menu{--ms:url("data:image/svg+xml,%3Csvg', "l'icône de l'en-tête, dessinée sur place"],
]) ok(first.includes(rule), `gardé : ${why} (${rule})\n${first}`);
for (const [bit, why] of [['.below', 'le deuxième bloc'], ['.foot', 'le pied de page'], ['never', "l'animation que rien n'appelle"], ['print', "l'impression"], ['U+0600', "la fonte arabe d'une page sans arabe"], ['commentaire', 'les commentaires'], ['ms--bolt', "l'icône d'en dessous"], ['icons/material', 'une requête pour une icône']])
  ok(!first.includes(bit), `laissé aux feuilles : ${why}`);
ok(late.includes('.ms.ms--bolt{') && !late.includes('ms--menu'), "les icônes d'en dessous arrivent après le premier bloc, sans répéter celles du haut");

/* ── L'ordre de la page ──────────────────────────────────────────────────── */
const at = (bit) => { const k = out.indexOf(bit); assert.ok(k >= 0, bit); return k; };
ok(!/<link rel="stylesheet"/.test(out.slice(0, out.indexOf('</head>'))), 'plus une feuille dans le <head>');
ok(at('<style data-first>') < at("classList.add('js')"), "le style passe avant le script d'en-tête, comme les feuilles");
ok(at('class="hero"') < at('one.css?v=1') && at('one.css?v=1') < at('icons.css?v=2') && at('icons.css?v=2') < at('<script> </script>') && at('<script> </script>') < at('class="below"'), 'les feuilles suivent le premier bloc, dans leur ordre, et la suite les attend');
eq(out.match(/one\.css/g).length, 1, 'chaque feuille est liée une fois');
eq(paintFirst(out, read), out, 'une page déjà passée ne change plus');
eq(unpaint(out).replace(/\n\s*/g, '\n'), HTML.replace(/\n\s*/g, '\n'), 'unpaint() rend la page de départ');
eq(paintFirst(unpaint(out), read).replace(/\n\s*/g, '\n'), out.replace(/\n\s*/g, '\n'), 'relire puis réécrire donne la même page');
eq(paintFirst('<html><head></head><body><main></main></body></html>', read), '<html><head></head><body><main></main></body></html>', 'une page sans feuille reste telle quelle');
assert.throws(() => paintFirst(HTML, (h) => h.endsWith('one.css') ? '.hero::after{content:"</style>"}' : read(h)), /style/, 'une feuille qui fermerait la balise est refusée'); n++;

/* ── Le tri, sélecteur par sélecteur ─────────────────────────────────────── */
const list = elements(firstScreen(HTML).html);
for (const s of ['html', '*', 'a:hover', '.hero h1', 'body > header', '.sky ~ .hero', '.sky + .hero', '[class*="oin"] li', 'a[href^="/"]', '.hero:is(.x, .hero) p', 'html[dir="ltr"] .top', '#main .hero', '.points > li:first-child', '.is-stuck.top', 'summary[aria-expanded="true"]', '::view-transition-new(x)'])
  ok(canMatch(list, s), `${s} peut viser le premier écran`);
for (const s of ['.below', '.hero .below', '.top + .hero', 'footer', '.points + .lead', 'a[href^="https"]', 'html[dir="rtl"] .top', '.hero:is(.x, .y) p', 'h1 .hero', '.lead > .hero', '.pop summary'])
  ok(!canMatch(list, s), `${s} ne vise rien du premier écran`);
eq([...iconFiles([{ css: FILES['/assets/a/icons.css'] }, { css: '.ms--menu { --ms: url(/assets/icons/material/other.svg); }' }])].find(([k]) => k === 'menu')[1], '/assets/icons/material/other.svg', "la dernière feuille décide de l'icône, comme dans la cascade");
eq(critical(list, [{ href: '/assets/a/x.css', css: '.top{a:1}.zzz{a:2}.top{a:3}' }]), '.top{a:1}.top{a:3}', "les règles gardées gardent leur ordre");

/* ── Toutes les pages construites ────────────────────────────────────────── */
const built = [...sitePages().map((p) => [p.route, p.html]), ...renderFeatureSite().map((p) => [path.relative(ROOT, p.file), p.html]), ...legalPages().map((p) => [p.page.file, p.html])];
ok(built.length > 70, `${built.length} pages construites`);
let heavy = ['', 0];
for (const [name, html] of built) {
  const style = /<style data-first>([\s\S]*?)<\/style>/.exec(html);
  ok(style && !/<link rel="stylesheet"/.test(html.slice(0, html.indexOf('</head>'))) && /(?:<link rel="stylesheet" href="[^"]+">)+<script> <\/script>/.test(html), `${name} : le premier écran n'attend aucune feuille`);
  if (style[1].length > heavy[1]) heavy = [name, style[1].length];
}
ok(heavy[1] < 40000, `le style écrit dans une page reste sous 40 Ko (le plus lourd : ${heavy[0]}, ${heavy[1]})`);
const guides = fs.readdirSync(path.join(ROOT, 'fr/guides'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => fs.readFileSync(path.join(ROOT, 'fr/guides', e.name, 'index.html'), 'utf8'));
ok(guides.length > 3 && guides.every((h) => paintFirst(h) === h && h.includes('<style data-first>')), `${guides.length} guides français aussi`);
console.log(`✓ site-critical : ${n} contrôles, ${built.length + guides.length} pages, style le plus lourd ${(heavy[1] / 1024).toFixed(1)} Ko (${heavy[0]})`);
