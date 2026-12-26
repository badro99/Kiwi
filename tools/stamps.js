#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · où vit une estampille ?v=, et comment la retrouver partout.
 *
 * Module partagé par `bump-stamp.js` (qui déplace une estampille) et
 * `stamp-drift-test.js` (qui refuse un commit où le contenu a bougé mais pas
 * l'estampille). Aucune dépendance, aucun effet de bord : ce fichier ne fait
 * que lire et décrire.
 *
 * Une même estampille peut vivre dans TROIS endroits qui doivent tous
 * s'accorder — la clé de cache étant l'URL complète, un seul désaccord suffit
 * à casser le hors-ligne ou à re-servir l'ancien fichier :
 *
 *   1. la balise du shell        dashboard.html : assets/venues.js?v=7
 *   2. la liste SHELL du SW      kiwi-sw.js     : '/assets/venues.js?v=7'
 *   3. le champ rev du registre  pos-dispatch.js: rev: '7'  (verticales POS,
 *      où un seul rev pilote à la fois le .js et le .css du même métier)
 * ─────────────────────────────────────────────────────────────────────────── */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/* Les listes de fichiers de app/src/ copiés à la racine du bundle natif vivent
   dans UN fichier de données, lu aussi par tools/build-app-www.mjs. Il n'est
   pas importé du build (un module ES, que ce fichier CommonJS synchrone ne peut
   pas charger) : c'est du JSON, donc aucun des deux outils n'en garde de copie. */
const BUNDLE = require('./app-bundle-manifest.json');

/* KIWI_STAMPS_ROOT : racine de remplacement pour les tests (un arbre jetable
   avec ses propres shells, SW et manifeste). Jamais en usage normal. */
const ROOT = process.env.KIWI_STAMPS_ROOT ? path.resolve(process.env.KIWI_STAMPS_ROOT) : path.resolve(__dirname, '..');
const SW = 'kiwi-sw.js';
const DISPATCH = 'assets/pos-dispatch.js';
const MANIFEST = 'tools/asset-stamps.json';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

/* Les coquilles applicatives : tout .html à la racine et les landings localisées. On ne code pas en dur
   la liste des quatre PWA — un cinquième shell arriverait sinon sans garde. */
function shellDocs() {
  const roots = fs.readdirSync(ROOT).filter(f => f.endsWith('.html'));
  const landings = ['fr', 'en', 'ar', 'de', 'it', 'nl', 'es']
    .map(locale => `${locale}/index.html`).filter(exists);
  return [...roots, ...landings].sort();
}

/* Le sha du contenu, tronqué : on compare des égalités, pas de la crypto. */
function sha(rel) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex').slice(0, 16);
}

/* Le registre des verticales POS : { 'pressing-caisse': '11', … } — un rev par
   métier, qui couvre le .js ET le .css de ce métier. */
function dispatchRevs() {
  if (!exists(DISPATCH)) return {};
  const out = {};
  const src = read(DISPATCH);
  for (const m of src.matchAll(/file:\s*'([^']+)'\s*,\s*rev:\s*'([^']+)'/g)) out[m[1]] = m[2];
  return out;
}

/* Les types d'asset estampillés : les scripts, les feuilles, et (étape 1 du
   design 2027, §21.3) les fontes, pour qu'un woff2 se bumpe comme un script.
   §21.3 ajoute aussi `svg`, mais SEULEMENT les sprites d'icônes
   (assets/icons/material/sprite.<surface>.svg, étape 2) : un `svg` générique
   ferait voir au scanner assets/kiwi-favicon-new.svg, déjà estampillé à ?v=3
   dans la caisse et ?v=2 dans la salle, et le seul moyen de les accorder avec
   bump-stamp réécrirait ~25 pages sans rapport. */
/* `mjs` : les modules que le paquet du serveur importe à la demande
   (import('./reopened-bill.mjs?v=N')), précachés dans la liste SHELL. */
const ASSET_EXT = '(?:m?js|css|woff2|svg)';   // svg : le logo (kiwi-newlogo.svg?v=2) comme les feuilles d'icônes
const ASSET_PATH = `assets\\/(?:[A-Za-z0-9._/-]+?\\.${ASSET_EXT}|pressing-products\\/[a-z0-9-]+\\.webp)`;
const SHELL_RE = () => new RegExp(`(${ASSET_PATH})\\?v=([0-9]+)`, 'g');
const SW_RE = () => new RegExp(`'\\/(${ASSET_PATH})\\?v=([0-9]+)'`, 'g');

/* Les pages HTML qui ne sont pas des coquilles applicatives (guides, pages
   légales, landings Next, modèles, fixtures d'outils) mais qui chargent des
   fontes auto-hébergées : assets/fonts/legacy-faces.css, lié sur toutes les
   pages que tools/plex-census.mjs classe (1), (2) ou (4). On ne regarde que
   assets/fonts/ dans ces pages : leurs autres estampilles (article.css, …) ne
   sont pas à la charge de cet outil. L'arbre est parcouru sur le disque, parce
   que la racine de remplacement des tests n'est pas un dépôt. */
const WALK_SKIP = new Set(['node_modules', '.git', 'graphify-out', '.claude', '.kiwi', 'www', 'ios', 'android', 'Pods']);
const STALE_COPY = / \d+\.[A-Za-z0-9]+$/;
let fontPagesCache = null;
function fontPages() {
  if (fontPagesCache && fontPagesCache.root === ROOT) return fontPagesCache.list;
  const shells = new Set(shellDocs());
  const out = [];
  (function walk(rel) {
    for (const ent of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      if (ent.isDirectory()) {
        if (WALK_SKIP.has(ent.name)) continue;
        walk(rel ? `${rel}/${ent.name}` : ent.name);
      } else if (ent.name.endsWith('.html') && !STALE_COPY.test(ent.name)) {
        const f = rel ? `${rel}/${ent.name}` : ent.name;
        if (shells.has(f)) continue;
        if (fs.readFileSync(path.join(ROOT, f), 'utf8').includes('assets/fonts/')) out.push(f);
      }
    }
  })('');
  fontPagesCache = { root: ROOT, list: out.sort() };
  return fontPagesCache.list;
}
/* À rappeler quand un run vient d'écrire une première référence. */
function resetFontPages() { fontPagesCache = null; }

/* Les feuilles de style dont les url() portent une estampille (§21.3, « CSS
   sites »). Chaque url() se résout contre le dossier d'où la feuille est SERVIE,
   pas celui où elle est écrite : c'est ce qui fait que `../fonts/x.woff2` dans
   assets/kit/ et `assets/fonts/x.woff2` dans native-runtime.css sont une seule
   clé, avec une seule estampille.

     assets/kit/*.css                     servi depuis assets/kit/   (là où il est)
     assets/fonts/*.css                   servi depuis assets/fonts/ (là où il est)
     assets/site/, assets/articles/       servis là où ils sont (site.css, article.css)
     app/src/native-{runtime,shell}.css   servis à la racine du bundle (www/) :
                                          app/src/ n'existe pas pour l'app

   Une url() qui sort de l'arbre servi fait échouer le scan : un chemin faux ne
   peut pas passer pour une clé. */
function cssFiles() {
  const files = [];
  for (const dir of ['assets/kit', 'assets/fonts', 'assets/site', 'assets/articles']) {
    if (!exists(dir)) continue;
    for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      if (f.endsWith('.css') && !STALE_COPY.test(f)) files.push({ file: `${dir}/${f}`, served: `${dir}/` });
    }
  }
  for (const name of BUNDLE.nativeRuntime.concat(BUNDLE.shell)) {
    if (!name.endsWith('.css')) continue;
    const file = BUNDLE.servedAtRoot + name;
    if (exists(file)) files.push({ file, served: '' });
  }
  return files;
}

/* Résout `ref` (tel qu'écrit dans la feuille) contre le dossier servi. Renvoie
   null pour ce qui n'est pas un fichier local (data:, http:, //, #, absolu). */
function resolveServed(served, ref, file) {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(ref)) return null;
  const out = path.posix.normalize(path.posix.join(served || '.', ref));
  if (out.startsWith('../') || out === '..') {
    throw new Error(`${file} : url("${ref}") sort de l'arbre servi (${served || 'racine du bundle'})`);
  }
  return out;
}

const CSS_URL_RE = /url\(\s*(["']?)([^"')\s]+?)\1\s*\)/g;
/* → [{file, written, key, stamp|null}] pour chaque url() locale d'un asset estampillable. */
function cssRefs() {
  const refs = [];
  for (const { file, served } of cssFiles()) {
    const src = read(file);
    for (const m of src.matchAll(CSS_URL_RE)) {
      const q = m[2].match(/^([^?#]+)(?:\?v=([0-9]+))?$/);
      if (!q) continue;
      const key = resolveServed(served, q[1], file);
      if (!key || !new RegExp(`\\.${ASSET_EXT}$`).test(key)) continue;
      refs.push({ file, written: q[1], key, stamp: q[2] || null });
    }
  }
  return refs;
}

/* LE PAQUET DE L'APP SERVEUR et ses modules chargés à la demande.
   assets/serveur/service.js est livré tel quel : la concaténation de ses
   parties (tools/fixtures/serveur/split.json › parts). Ses import() de
   modules locaux sont des sites d'estampille, comme ceux des modules ES de la
   caisse : un module changé sans estampille nouvelle serait servi depuis le
   cache, l'ancien code exécuté sans un mot. Le paquet est le site ; ses
   parties suivent (bump-stamp les réécrit ensemble). */
const SERVEUR_BUNDLE = 'assets/serveur/service.js';
const SERVEUR_IMPORT_RE = () => /import\s*\(\s*'(\.\.?\/[^'?]+\.m?js)(?:\?v=([0-9]+))?'\s*\)/g;
/* Depuis l'étape 2 du rework (6 déc. 2026) l'app serveur a deux paquets,
   assets/serveur/app.js et assets/serveur/service.js (split.json › bundles,
   chacun la concaténation de ses fichiers). Une carte sans `bundles` (l'ancienne
   forme) n'en a qu'un : service.js, fait de toutes les parties. */
function serveurBundles() {
  const map = 'tools/fixtures/serveur/split.json';
  if (!exists(map)) return {};
  try { const m = JSON.parse(read(map)); return m.bundles || { [SERVEUR_BUNDLE]: m.parts || [] }; } catch (_) { return {}; }
}
function serveurBundleParts(bundle) {
  const all = serveurBundles();
  return bundle ? all[bundle] || [] : [].concat(...Object.values(all));
}
/* Les import() des paquets : [{ asset, written, stamp|null, file }]. */
function serveurImports() {
  const out = [];
  for (const bundle of Object.keys(serveurBundles())) {
    if (!exists(bundle)) continue;
    for (const m of read(bundle).matchAll(SERVEUR_IMPORT_RE())) out.push({
      asset: path.posix.normalize(path.posix.join(path.posix.dirname(bundle), m[1])),
      written: m[1],
      stamp: m[2] || null,
      file: bundle,
    });
  }
  return out;
}

/* LES MODULES DE L'HÔTEL chargés à la demande (checkout-proof.mjs,
   request.mjs, group-settle.mjs, review-proof.mjs, ../request-deadline.mjs).
   Les sections de la réception (assets/hotel/*.js) sont des scripts classiques,
   et leur import('./x.mjs') se résout contre leur propre URL. Une URL nue y
   était servie par kiwi-sw.js en stale-while-revalidate : le 29 nov. 2026, sur
   Yassine, views.js?v=13 appelait departure() d'un checkout-proof.mjs encore en
   cache qui ne l'exportait pas — TypeError, « Confirmation non reçue », aucun
   POST, et la carte des modules de l'onglet gardait la vieille copie jusqu'au
   rechargement. Chaque import() de ces fichiers (et chaque `import … from` des
   .mjs) est donc un site d'estampille : un module changé change d'URL, et la
   section qui l'appelle change avec lui. assets/hotel.js est la concaténation
   de assets/hotel-core/*.js (tools/fixtures/hotel-core/split.json) : le paquet
   est le site, ses parties suivent, résolues depuis assets/. */
const HOTEL_BUNDLE = 'assets/hotel.js';
const LOCAL_IMPORT_RE = () => /(?:\bfrom\s+|\bimport\s+|\bimport\s*\(\s*)'(\.\.?\/[^'?]+\.m?js)(?:\?v=([0-9]+))?'/g;
function hotelBundleParts() {
  const map = 'tools/fixtures/hotel-core/split.json';
  if (!exists(map)) return [];
  try { return JSON.parse(read(map)).bundles[0].parts.map((p) => p.file); } catch (_) { return []; }
}
/* Les fichiers servis dont les imports locaux sont des sites : le paquet de
   l'hôtel, puis chaque section et module de assets/hotel/. */
function hotelImporters() {
  const out = exists(HOTEL_BUNDLE) ? [HOTEL_BUNDLE] : [];
  if (exists('assets/hotel')) {
    for (const f of fs.readdirSync(path.join(ROOT, 'assets/hotel')).sort()) {
      if (/\.m?js$/.test(f) && !STALE_COPY.test(f)) out.push('assets/hotel/' + f);
    }
  }
  return out;
}
/* → [{ file, asset, written, stamp|null }] pour chaque import local d'un importeur. */
function hotelImports() {
  const out = [];
  for (const file of hotelImporters()) {
    for (const m of read(file).matchAll(LOCAL_IMPORT_RE())) {
      out.push({ file, asset: path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1])), written: m[1], stamp: m[2] || null });
    }
  }
  return out;
}

/* Toutes les estampilles trouvables, indexées par chemin d'asset.
   → { 'assets/venues.js': { stamps: Set('7'), sites: [{file, stamp}], rev } } */
function scan() {
  const found = new Map();
  const note = (asset, stamp, site) => {
    if (!found.has(asset)) found.set(asset, { stamps: new Set(), sites: [] });
    const e = found.get(asset);
    e.stamps.add(stamp);
    e.sites.push(site);
  };

  for (const doc of shellDocs()) {
    const src = read(doc);
    for (const m of src.matchAll(SHELL_RE())) {
      note(m[1], m[2], { file: doc, kind: 'shell', stamp: m[2] });
    }
  }

  for (const doc of fontPages()) {
    for (const m of read(doc).matchAll(SHELL_RE())) {
      if (m[1].startsWith('assets/fonts/')) note(m[1], m[2], { file: doc, kind: 'shell', stamp: m[2] });
    }
  }

  if (exists(SW)) {
    const src = read(SW);
    for (const m of src.matchAll(SW_RE())) {
      note(m[1], m[2], { file: SW, kind: 'sw', stamp: m[2] });
    }
  }

  for (const r of cssRefs()) {
    if (r.stamp) note(r.key, r.stamp, { file: r.file, kind: 'css', stamp: r.stamp, written: r.written });
  }

  // Literal first-use URLs in pages-pro's lazy registry (also cascade-bumped),
  // the shared permission catalog included (a dependency of the permissions page).
  if (exists('assets/pages-pro.js')) {
    for (const m of read('assets/pages-pro.js').matchAll(/'(assets\/(?:(?:pages-pro|pages)\/[^']+|permissions-catalog)\.js)\?v=([0-9]+)'/g)) {
      note(m[1], m[2], { file: 'assets/pages-pro.js', kind: 'lazy', stamp: m[2] });
    }
  }

  for (const file of ['assets/pages/dashboard-startup.js', 'assets/daterange/renderers.js', 'assets/dateRange.js', 'assets/agent.js', 'assets/booking.js', 'assets/operations-ui.js', 'assets/live-socket.js', 'assets/pressing-ops.js', 'assets/service-requests.js', 'assets/menu-promos-studio.js', 'assets/orderpro-deals.js', 'assets/orderpro-menu.js', 'assets/pages-pro/boutique-web-orders.js', 'assets/stock/purchasing.js']) {
    if (exists(file)) for (const m of read(file).matchAll(SHELL_RE()))
      note(m[1], m[2], { file, kind: 'lazy', stamp: m[2] });
  }
  if (exists('assets/pages/dashboard-loader.js')) {
    for (const m of read('assets/pages/dashboard-loader.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/pages/dashboard-loader.js', kind: 'lazy', stamp: m[2] });
  }

  // L'inventaire boutique du tableau de bord charge à la demande l'écran des
  // tailles (boutique-sizes.js) et la photo de la caisse (retail-icon-picker.js).
  if (exists('assets/pages-pro-boutique.js')) {
    for (const m of read('assets/pages-pro-boutique.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/pages-pro-boutique.js', kind: 'lazy', stamp: m[2] });
  }

  // Interface imprimante, chargée à la demande et préchauffée au repos.
  // The kit core loads its repaint calming by URL (no extra <script> tag in the capped shells).
  if (exists('assets/kit/haptics.js')) {
    for (const m of read('assets/kit/haptics.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/kit/haptics.js', kind: 'lazy', stamp: m[2] });
  }
  if (exists('assets/printer-bridge.js')) {
    for (const m of read('assets/printer-bridge.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/printer-bridge.js', kind: 'lazy', stamp: m[2] });
  }
  // L'addition de la caisse restaurant, importée au premier tirage.
  if (exists('assets/caisse/receipts.js')) {
    for (const m of read('assets/caisse/receipts.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/caisse/receipts.js', kind: 'lazy', stamp: m[2] });
  }

  // Données de l'assistant d'installation, chargées au repos par onboarding.js.
  if (exists('assets/onboarding.js')) {
    for (const m of read('assets/onboarding.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/onboarding.js', kind: 'lazy', stamp: m[2] });
  }

  // Parties privées du stock, chargées au premier geste.
  if (exists('assets/stock.js')) {
    for (const m of read('assets/stock.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/stock.js', kind: 'lazy', stamp: m[2] });
  }

  // Demandes des services de l'économat, chargées à la première visite.
  if (exists('assets/hotel-economat.js')) {
    for (const m of read('assets/hotel-economat.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/hotel-economat.js', kind: 'lazy', stamp: m[2] });
  }

  // Le rapport différé partage l'URL estampillée du preload.
  if (exists('assets/dashboard-extra.js')) {
    for (const m of read('assets/dashboard-extra.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/dashboard-extra.js', kind: 'lazy', stamp: m[2] });
  }

  // OrderPro's ordered private registry has literal, ordered asset URLs.
  if (exists('assets/orderpro-page.js')) {
    for (const m of read('assets/orderpro-page.js').matchAll(SHELL_RE()))
      note(m[1], m[2], { file: 'assets/orderpro-page.js', kind: 'registry', stamp: m[2] });
  }

  // Explicit ES module entries: static and dynamic import URLs are stamp sites.
  const retail = ['assets/pages-pro-office.js', 'assets/clients-directory.js', 'assets/channel-link.js', 'assets/live-link.js', 'assets/boutique-sizes.js', 'assets/hotel-economat-requests.js', 'assets/hotel-economat-transport.js', 'assets/hotel-economat-outbox.js', 'assets/hotel-economat-store.js', 'assets/hotel-economat-api.js', 'assets/pos-epicerie.js', 'assets/pos-maison.js', 'assets/pos-boutique.js', 'assets/tickets.js', 'assets/invoicing.js', 'assets/team-hours.js', 'assets/team.js', 'assets/pressing-caisse.js'];
  for (const dir of ['assets/pos-maison', 'assets/pos-boutique', 'assets/pos-epicerie', 'assets/pressing']) {
    if (exists(dir)) retail.push(...fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.js')).map(f => dir + '/' + f));
  }
  for (const file of retail.filter(exists)) {
    for (const m of read(file).matchAll(/(?:(?:from|import)\s+|import\s*\(\s*)'(\.\.?\/[^']+\.js)\?v=([0-9]+)'/g)) {
      const asset = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1]));
      note(asset, m[2], { file, kind: 'module', stamp: m[2] });
    }
  }

  for (const imp of serveurImports()) {
    if (imp.stamp) note(imp.asset, imp.stamp, { file: imp.file, kind: 'module', stamp: imp.stamp });
  }

  for (const imp of hotelImports()) {
    if (imp.stamp) note(imp.asset, imp.stamp, { file: imp.file, kind: 'module', stamp: imp.stamp });
  }

  const revs = dispatchRevs();
  for (const [base, rev] of Object.entries(revs)) {
    for (const ext of ['js', 'css']) {
      const asset = `assets/${base}.${ext}`;
      if (exists(asset)) note(asset, rev, { file: DISPATCH, kind: 'rev', stamp: rev, base });
    }
  }

  /* Tout autre fichier qu'un script nomme avec un numéro écrit à la main (chargé au premier
     geste, jamais dans le shell) : sans sceau, il changeait sous la même adresse et l'appareil
     gardait l'ancien sans que rien ne le dise (assets/setup/studio.css, 24 déc. 2026). */
  const known = new Set(found.keys());
  for (const w of writtenStamps()) {
    if (known.has(w.asset) || !w.asset.startsWith('assets/') || !exists(w.asset)) continue;
    note(w.asset, w.stamp, { file: w.file, kind: 'lazy', stamp: w.stamp });
  }

  return found;
}

/* Fichiers qui referencent un asset, estampille ou non. `scan()` ne voit que
   les URLs qui ont deja un ?v= ; bump-stamp en a aussi besoin pour poser la
   toute premiere estampille sans modifier a la main les shells et le SW. */
function referenceFiles(asset) {
  const files = [];
  if (exists('assets/booking.js') && read('assets/booking.js').includes("'/" + asset)) files.push('assets/booking.js');
  for (const doc of shellDocs()) {
    if (read(doc).includes(asset)) files.push(doc);
  }
  if (asset.startsWith('assets/fonts/')) {
    for (const doc of fontPages()) {
      if (read(doc).includes(asset)) files.push(doc);
    }
  }
  if (exists('assets/pages/dashboard-loader.js') && read('assets/pages/dashboard-loader.js').includes(asset + '?v=')) files.push('assets/pages/dashboard-loader.js');
  if (exists('assets/pages-pro.js') && read('assets/pages-pro.js').includes(asset + '?v=')) files.push('assets/pages-pro.js');
  if (exists('assets/dashboard-extra.js') && read('assets/dashboard-extra.js').includes(asset + '?v=')) files.push('assets/dashboard-extra.js');
  if (exists('assets/stock.js') && read('assets/stock.js').includes(asset + '?v=')) files.push('assets/stock.js');
  /* Stock › Commandes charge le kit du bon de commande (assets/stock-pics.js) au premier clic. */
  if (exists('assets/stock/purchasing.js') && read('assets/stock/purchasing.js').includes(asset + '?v=')) files.push('assets/stock/purchasing.js');
  if (exists('assets/printer-bridge.js') && read('assets/printer-bridge.js').includes(asset + '?v=')) files.push('assets/printer-bridge.js');
  if (exists('assets/kit/haptics.js') && read('assets/kit/haptics.js').includes(asset + '?v=')) files.push('assets/kit/haptics.js');
  if (exists('assets/caisse/receipts.js') && read('assets/caisse/receipts.js').includes(asset + '?v=')) files.push('assets/caisse/receipts.js');
  if (exists('assets/onboarding.js') && read('assets/onboarding.js').includes(asset + '?v=')) files.push('assets/onboarding.js');
  if (exists('assets/hotel-economat.js') && read('assets/hotel-economat.js').includes(asset + '?v=')) files.push('assets/hotel-economat.js');
  if (exists('assets/pressing-ops.js') && read('assets/pressing-ops.js').includes(asset + '?v=')) files.push('assets/pressing-ops.js');
  if (exists('assets/service-requests.js') && read('assets/service-requests.js').includes(asset + '?v=')) files.push('assets/service-requests.js');
  for (const file of new Set(serveurImports().filter((imp) => imp.asset === asset).map((imp) => imp.file))) files.push(file);
  for (const file of new Set(hotelImports().filter((imp) => imp.asset === asset).map((imp) => imp.file))) files.push(file);
  if (exists(SW) && read(SW).includes(`/${asset}`)) files.push(SW);
  return files;
}

/* Les url() de feuilles qui nomment `asset`, estampillées ou non. */
function cssReferences(asset) {
  return cssRefs().filter((r) => r.key === asset);
}

/* Chaque « nom.js?v=12 » d'un texte. On part du « ?v= » et on remonte au début du nom : chercher le nom
   d'abord repartait de chaque lettre, 23 s de calcul par épreuve sur nos 2 000 scripts (26 déc. 2026). */
function* stampedNames(text) {
  let done = 0;
  for (let at = text.indexOf('?v='); at >= 0; at = text.indexOf('?v=', at + 3)) {
    let from = at, to = at + 3;
    while (from > done && /[\w./-]/.test(text[from - 1])) from--;
    while (to < text.length && text[to] >= '0' && text[to] <= '9') to++;
    if (to === at + 3 || !/^[\w./-]+\.(?:m?js|css|svg)$/.test(text.slice(from, at))) continue;
    done = to;
    yield [text.slice(from, at), text.slice(at + 3, to)];
  }
}

/* Les numéros écrits à la main dans un script : un import relatif, un src posé au moment du besoin.
   bump-stamp ne les déplace pas tous. En retard, un tel numéro fait garder l'ancien fichier à qui
   revient, ou charger deux fois le même (23 déc. 2026 : trois fichiers du kit, deux adresses). */
function writtenStamps() {
  const out = [];
  (function walk(dir) {
    if (!exists(dir)) return;
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'vendor' && e.name !== 'stamped') walk(rel); continue; }
      if (!/\.m?js$/.test(e.name)) continue;
      for (const [name, stamp] of stampedNames(read(rel))) {
        out.push({ file: rel, asset: name[0] === '.' ? path.posix.join(dir, name) : name.replace(/^\//, ''), stamp });
      }
    }
  })('assets');
  return out;
}

function manifestPath() { return path.join(ROOT, MANIFEST); }

function readManifest() {
  if (!fs.existsSync(manifestPath())) return {};
  try { return JSON.parse(fs.readFileSync(manifestPath(), 'utf8')); }
  catch (_) { return {}; }
}

/* Le manifeste : pour chaque asset estampillé, l'estampille et le sha du
   contenu au moment où elle a été posée. C'est la seule chose qui permette de
   dire « ce fichier a changé sans que son URL bouge ». */
function buildManifest() {
  const out = {};
  for (const [asset, e] of [...scan()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (!exists(asset)) continue;
    out[asset] = { v: [...e.stamps].sort((a, b) => Number(b) - Number(a))[0], sha: sha(asset) };
  }
  return out;
}

function writeManifest(m) {
  fs.writeFileSync(manifestPath(), JSON.stringify(m, null, 2) + '\n');
}

/* Les empreintes que le service worker vérifie (kiwi-sw.js › SUMS, 15 déc.
   2026) : pour chaque asset du manifeste, « estampille sha ». Le SW ne garde
   jamais un fichier estampillé dont le contenu ne donne pas ce sha : juste
   après un déploiement, Cloudflare peut servir l'ancien fichier sous la
   nouvelle adresse (Santos Rabat, caisse vide deux heures). Une ligne par
   asset, triée : deux sessions qui estampillent des fichiers différents ne se
   marchent pas dessus au rebase. Clés sans « / » de tête ni « ?v= » : les
   lectures de la liste SHELL (pwa-shell-test, SW_RE) ne les voient pas. */
const SUMS_RE = /\/\* SUMS:begin[^]*?SUMS:end \*\//;
function swSumsBlock(m, swSrc) {
  /* Seulement les fichiers que le SW précache (sa liste SHELL) : un asset que
     les caisses ne chargent pas n'a rien à faire nommé dans kiwi-sw.js
     (ledger-agreement-test lit une mention comme une adoption). */
  /* Dans l'ordre de SHELL : les lectures qui suivent l'ordre des parties d'une
     feuille dans kiwi-sw.js (stylesheet-parts-test) le retrouvent ici aussi. */
  const shell = [...new Set([...String(swSrc || '').matchAll(SW_RE())].map((x) => x[1]))];
  const rows = shell.filter((a) => a !== SW && m[a]).map((a) => `  ${JSON.stringify(a)}: ${JSON.stringify(m[a].v + ' ' + m[a].sha)}`);
  return '/* SUMS:begin · généré par tools/bump-stamp.js depuis tools/asset-stamps.json, ne pas éditer à la main */\nvar SUMS = {\n' + rows.join(',\n') + '\n};\n/* SUMS:end */';
}
function writeSwSums(m) {
  const file = path.join(ROOT, SW);
  if (!fs.existsSync(file)) return false;
  const src = fs.readFileSync(file, 'utf8');
  if (!SUMS_RE.test(src)) return false;   // un SW sans bloc (fixtures des tests) : rien à écrire
  const next = src.replace(SUMS_RE, () => swSumsBlock(m, src));
  if (next !== src) fs.writeFileSync(file, next);
  return next !== src;
}

module.exports = { ROOT, SW, DISPATCH, MANIFEST, BUNDLE, SERVEUR_BUNDLE, serveurBundles, serveurBundleParts, serveurImports, HOTEL_BUNDLE, hotelBundleParts, hotelImporters, hotelImports, read, exists, sha, shellDocs, fontPages, resetFontPages, cssFiles, cssRefs, cssReferences, dispatchRevs, scan, referenceFiles, readManifest, writtenStamps, buildManifest, writeManifest, swSumsBlock, writeSwSums, SUMS_RE };
