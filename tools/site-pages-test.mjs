#!/usr/bin/env node
/* Le site vitrine par métier (tools/build-site.mjs) : l'accueil et une page
 * par commerce, en FR, EN et AR.
 *
 * Ce que la suite tient, sur chaque page que le générateur produit :
 *   · une seule h1, la langue et le sens d'écriture, l'adresse canonique et
 *     des hreflang réciproques (fr, en, ar, x-default ; l'accueil nomme aussi
 *     les accueils de, es, it, nl) ;
 *   · un titre et une description uniques sur tout le site ;
 *   · un JSON-LD qui se lit : Organization, SoftwareApplication, et une
 *     FAQPage égale à la FAQ affichée ;
 *   · chaque phrase qui décrit le logiciel (data-claim) pointe vers un test du
 *     gate par une ancre unique (tools/site-claims-map.json, ou la carte des
 *     pages Fonctionnalités), et la carte du site ne garde aucune promesse
 *     que les pages n'affichent plus ;
 *   · le plan conseillé et son prix sont ceux de content/landing-pricing.json ;
 *   · ni tiret cadratin, ni italique, ni !important ; les feuilles et scripts
 *     portent l'empreinte de leur contenu ;
 *   · chaque capture existe, pèse moins de 150 Ko et a son texte de
 *     remplacement ; chaque lien interne mène à une page qui existe ;
 *   · l'accueil mène à chaque métier, et chaque métier aux cinq autres. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);

const { sitePages } = await import('./build-site.mjs');
const { HOME, TRADES, COMMERCE, SITE_LOCALES, OTHER_HOMES, PLAN_INDEX } = await import('../content/site/manifest.mjs');
const { prices, formatPrice } = await import('./landing-pricing.mjs');

let failures = 0;
let passes = 0;
function ok(cond, label) {
  if (cond) { passes += 1; return; }
  failures += 1;
  console.error(`  ✗ ${label}`);
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SITE = 'https://kiwi-os.com';
const all = (html, re) => [...html.matchAll(re)];
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const pages = sitePages();
const expected = SITE_LOCALES.length * (2 + TRADES.length);
ok(pages.length === expected, `le générateur produit ${expected} pages (${pages.length})`);
ok(new Set(pages.map((p) => p.route)).size === pages.length, 'chaque page a sa propre adresse');

const siteMap = JSON.parse(read('tools/site-claims-map.json')).claims;
const featureMap = JSON.parse(read('tools/feature-claims-map.json')).claims;
const gate = read('tools/check.js');
const usedSiteClaims = new Set();
const titles = new Map();
const descriptions = new Map();
const routeSet = new Set(pages.map((p) => p.route));

const { iconsCss } = await import('./build-icons.mjs');
const ICONS = read('assets/site/icons.css');
ok(ICONS === iconsCss(), 'assets/site/icons.css : à jour (node tools/build-icons.mjs)');
const iconRules = new Set(all(ICONS, /^\.ms--([a-z0-9_]+)\{--ms:url\(\/assets\/icons\/material\/\1\.svg\)\}$/gm).map((m) => m[1]));
ok(iconRules.size > 0 && [...iconRules].every((n) => fs.existsSync(path.join(ROOT, 'assets/icons/material', `${n}.svg`))), 'icons.css : chaque règle vise un dessin vendu');
const DIRECTORY = { fr: '/fr/annuaire/', en: '/en/directory/', ar: '/ar/annuaire/' };

const familyOf = (route) => [HOME, ...TRADES, COMMERCE].find((page) => Object.values(page.routes).includes(route));

function internalTargetExists(href) {
  const clean = decodeURI(href.split('#')[0].split('?')[0]);
  if (!clean || clean === '/') return true;
  if (routeSet.has(clean)) return true;
  const file = path.join(ROOT, clean);
  if (!file.startsWith(ROOT)) return false;
  if (fs.existsSync(file) && fs.statSync(file).isFile()) return true;
  if (fs.existsSync(path.join(file, 'index.html'))) return true;
  // A page rendered by a Pages Function (the Annuaire): a catch-all route
  // file at the path or one of its parents serves it.
  const parts = clean.split('/').filter(Boolean);
  for (let i = parts.length; i > 0; i--) {
    if (fs.existsSync(path.join(ROOT, 'functions', ...parts.slice(0, i), '[[path]].js'))) return true;
  }
  return false;
}

for (const { route, html } of pages) {
  const family = familyOf(route);
  const locale = Object.entries(family.routes).find(([, r]) => r === route)[0];
  const at = `${route}`;

  ok(all(html, /<h1[\s>]/g).length === 1, `${at} : une seule h1`);
  ok(html.includes(`<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"`), `${at} : lang et dir de la page`);

  const canonical = (html.match(/<link rel="canonical" href="([^"]+)">/) || [])[1];
  ok(canonical === SITE + route, `${at} : adresse canonique`);
  const alternates = Object.fromEntries(all(html, /<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g).map((m) => [m[1], m[2]]));
  for (const code of SITE_LOCALES) ok(alternates[code] === SITE + family.routes[code], `${at} : hreflang ${code}`);
  ok(alternates['x-default'] === SITE + family.routes.fr, `${at} : hreflang x-default vers le français`);
  if (family === HOME) for (const [code, href] of Object.entries(OTHER_HOMES)) ok(alternates[code] === SITE + href, `${at} : hreflang ${code} vers l'accueil existant`);
  ok(Object.values(alternates).includes(SITE + route), `${at} : la page se nomme parmi ses langues`);

  const title = decode((html.match(/<title>([^<]+)<\/title>/) || [])[1] || '');
  const description = decode((html.match(/<meta name="description" content="([^"]+)">/) || [])[1] || '');
  ok(title.length >= 20 && title.length <= 70, `${at} : titre de 20 à 70 signes (${title.length})`);
  ok(description.length >= 70 && description.length <= 170, `${at} : description de 70 à 170 signes (${description.length})`);
  ok(!titles.has(title), `${at} : titre unique (déjà pris par ${titles.get(title)})`);
  ok(!descriptions.has(description), `${at} : description unique (déjà prise par ${descriptions.get(description)})`);
  titles.set(title, route);
  descriptions.set(description, route);

  const ldBlocks = all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g);
  ok(ldBlocks.length === 1, `${at} : un bloc JSON-LD`);
  let graph = [];
  try { graph = JSON.parse(ldBlocks[0]?.[1] || '{}')['@graph'] || []; } catch { ok(false, `${at} : le JSON-LD se lit`); }
  const types = graph.map((node) => node['@type']);
  for (const type of ['Organization', 'SoftwareApplication', 'WebPage', 'FAQPage']) ok(types.includes(type), `${at} : JSON-LD ${type}`);
  if (family !== HOME) ok(types.includes('BreadcrumbList'), `${at} : JSON-LD BreadcrumbList`);
  const faqLd = graph.find((node) => node['@type'] === 'FAQPage');
  const shownQuestions = all(html, /<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>/g)
    .map((m) => decode(m[1].replace(/<[^>]+>/g, '').trim()))
    .filter((q) => faqLd?.mainEntity?.some((e) => e.name === q));
  ok(faqLd && faqLd.mainEntity.length >= 4 && shownQuestions.length === faqLd.mainEntity.length, `${at} : la FAQPage est la FAQ affichée`);
  const software = graph.find((node) => node['@type'] === 'SoftwareApplication');
  ok(software?.offers?.priceCurrency === 'MAD' && Number(software.offers.highPrice) === prices[3].monthly, `${at} : offre en MAD jusqu'à Ultra`);

  for (const m of all(html, /data-claim="([^"]+)"/g)) {
    const id = m[1];
    ok(Boolean(siteMap[id] || featureMap[id]), `${at} : la promesse ${id} a sa preuve`);
    if (siteMap[id]) usedSiteClaims.add(id);
  }
  ok(all(html, /data-claim=/g).length >= (family === HOME ? 9 : 15), `${at} : les phrases sur le logiciel portent leur promesse`);

  ok(!html.includes('—'), `${at} : aucun tiret cadratin`);
  // Kiwi Commerce se présente seul (propriétaire, 6 déc. 2026) : aucun concurrent nommé.
  ok(!/shopify|youcan|woocommerce/i.test(html), `${at} : aucun concurrent nommé`);
  ok(!/font-style:\s*italic/i.test(html) && !/<em[\s>]|<i(?![^>]*\bclass="ms\b)[\s>]/.test(html), `${at} : aucun italique`);
  for (const m of all(html, /\sstyle="([^"]*)"/g)) ok(/^--focus: [\d.]+% [\d.]+%; --zoom: [\d.]+$/.test(m[1]), `${at} : style en ligne limité au détail de capture (${m[1]})`);
  /* Les icônes sont des classes (revue du 7 déc. 2026, point 12) : chaque
   * .ms--<nom> a son dessin vendu et sa règle dans assets/site/icons.css. */
  ok(!html.includes('--ms:'), `${at} : aucune icône en style en ligne`);
  for (const m of all(html, /class="ms ms--([a-z0-9_]+)/g)) ok(iconRules.has(m[1]), `${at} : l'icône ${m[1]} a sa règle dans icons.css`);
  ok(html.includes('/assets/site/icons.css?v='), `${at} : charge icons.css`);
  /* Un seul jeu de liens au pied de chaque page (point 10). */
  const foot = (html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/) || [''])[0];
  for (const href of [DIRECTORY[locale], '/support.html', '/status.html']) ok(all(foot, new RegExp(`href="${href}"`, 'g')).length === 1, `${at} : le pied mène une fois à ${href}`);
  ok(html.includes('class="button button--mint button--small nav-trial"'), `${at} : l'en-tête porte l'essai gratuit`);

  for (const m of all(html, /<img\b[^>]*>/g)) {
    const tag = m[0];
    const src = attr(tag, 'src') || '';
    ok(Boolean(attr(tag, 'alt')) || attr(tag, 'alt') === '' && /aria-hidden|logo/.test(tag), `${at} : ${src} a son texte de remplacement`);
    ok(Boolean(attr(tag, 'width') && attr(tag, 'height')), `${at} : ${src} réserve sa place`);
    if (src.startsWith('/')) {
      const file = path.join(ROOT, decodeURI(src.split('?')[0]));
      const exists = fs.existsSync(file);
      ok(exists, `${at} : ${src} existe`);
      if (exists && src.startsWith('/assets/site/shots/')) ok(fs.statSync(file).size <= 150 * 1024, `${at} : ${src} pèse moins de 150 Ko`);
    }
  }

  for (const m of all(html, /\shref="(\/[^"]*)"/g)) {
    const href = decode(m[1]);
    if (href.startsWith('//')) continue;
    ok(internalTargetExists(href), `${at} : le lien ${href} mène à une page`);
  }

  if (family === HOME) {
    for (const trade of TRADES) ok(html.includes(`href="${trade.routes[locale]}"`), `${at} : l'accueil mène à ${trade.id}`);
    ok(html.includes('id="commerce"') && html.includes(`href="${COMMERCE.routes[locale]}"`), `${at} : l'accueil présente Kiwi Commerce`);
    ok(html.includes('id="pricing"'), `${at} : l'accueil porte les tarifs`);
  } else {
    for (const other of TRADES) if (other !== family) ok(html.includes(`href="${other.routes[locale]}"`), `${at} : mène à ${other.id}`);
    const planIdx = PLAN_INDEX[family.plan];
    ok(planIdx !== undefined, `${at} : le plan ${family.plan} est connu`);
    ok(html.includes(formatPrice(prices[planIdx].monthly, locale)), `${at} : le prix du plan conseillé (${prices[planIdx].monthly} MAD)`);
    ok(html.includes(`plan=${family.plan === 'any' ? 'basic' : family.plan}`), `${at} : l'inscription part sur le plan conseillé`);
  }
}

/* La carte ne garde que ce que les pages affichent, et chaque preuve tient. */
ok(JSON.stringify([...usedSiteClaims].sort()) === JSON.stringify(Object.keys(siteMap).sort()), 'la carte du site ne garde aucune promesse retirée des pages');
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

/* Les sources : ni tiret cadratin ni italique, des empreintes à jour. */
const css = read('assets/site/site.css');
ok(!/font-style:\s*italic/i.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'site.css : aucun italique');
const cssRules = css.replace(/\/\*[\s\S]*?\*\//g, '');
ok(!cssRules.includes('!important'), 'site.css : aucun !important');
ok(!/transition:\s*all/.test(cssRules), 'site.css : aucune transition sur all');
for (const dir of ['content/site', 'content/site/trades']) {
  for (const name of fs.readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith('.mjs'))) {
    ok(!read(`${dir}/${name}`).includes('—'), `${dir}/${name} : aucun tiret cadratin`);
  }
}
/* Les deux fichiers du site portent l'estampille du manifeste (tools/asset-stamps.json) :
 * stamp-drift-test exige qu'elle bouge avec le contenu (node tools/bump-stamp.js). */
const STAMPS = JSON.parse(read('tools/asset-stamps.json'));
for (const rel of ['assets/site/site.css', 'assets/site/site.js', 'assets/site/icons.css']) {
  const v = STAMPS[rel] && STAMPS[rel].v;
  ok(Boolean(v) && pages.every(({ html }) => html.includes(`/${rel}?v=${v}`)), `${rel} : chaque page charge l'estampille du manifeste (${v})`);
}

/* En ligne depuis le 5 déc. 2026 : les pages servies sont celles que le générateur
 * produit, et la racine reste la copie de /fr/ (GitHub Pages la sert telle quelle). */
for (const { route, html } of pages) {
  const file = path.join(decodeURI(route).slice(1), 'index.html');
  ok(fs.existsSync(path.join(ROOT, file)) && read(file) === html, `${file} : à jour (node tools/build-site.mjs --out .)`);
}
ok(read('index.html') === pages.find((p) => p.route === HOME.routes.fr).html, 'index.html : copie exacte de /fr/');

/* Résultats de recherche : un titre au-delà de 60 signes ou un résumé
 * au-delà de 160 est coupé par Google au milieu d'une phrase (7 déc. 2026).
 * Toutes les pages indexées du sitemap, guides et fonctionnalités compris. */
const sitemap = read('sitemap.xml');
const indexed = [...sitemap.matchAll(/<loc>https:\/\/kiwi-os\.com([^<]*)<\/loc>/g)].map((m) => decodeURI(m[1]))
  .filter((r) => /^\/(fr|en|ar)\//.test(r));
const unescape = (v) => v.replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
for (const route of indexed) {
  const html = read(path.join(route.slice(1), 'index.html'));
  const title = unescape((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const desc = unescape((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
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

console.log(failures ? `site-pages-test: ${failures} échec(s), ${passes} vérifications tenues` : `site-pages-test: ${passes} vérifications tenues sur ${pages.length} pages`);
process.exit(failures ? 1 : 0);
