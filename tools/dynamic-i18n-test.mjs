#!/usr/bin/env node
/* Garde statique des écritures visibles. Les mutations DOM différées ne sont
 * pas une traduction explicite. KIWI_UPDATE_I18N_BASELINE=1 abaisse les pins.
 * Périmètre : JS propriétaire assets/** et scripts intégrés des HTML racine.
 * Limite : pas de propagation interprocédurale ni de résolution de propriétés
 * métier. Les alias scalaires locaux sont suivis, sans exécuter le produit. */
import planningSourceHelper from './planning-test-source.cjs';
import menuCatalogSource from './menu-catalog-test-source.cjs';
import { ticketsRuntimeSource, ticketsFiles } from './tickets-test-source.mjs';
import orderProSplit from './orderpro-split-source.cjs';
const orderProFiles = ['session', 'table', 'menu', 'cart', 'payment'].map(name => 'assets/orderpro/' + name + '.js');
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { concatParts } from './concat-parts.mjs';
const require = createRequire(import.meta.url);
const ts = require('../app/node_modules/typescript');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.join(ROOT, 'tools/dynamic-i18n-baseline.json');
// employeePick(fr, en, ar) is the waiter app's explicit per-language choice.
// ui(key) reads UI_I18N (menu workspace, menu scan; menu-i18n-test proves every
// key has EN/AR); ct(key) reads the stock table (assets/stock/strings.js, FR/EN/AR, held by
// stock-count-history-language-test); ozonLabel(fr) is the Ozon module's FR/EN/AR table; dlvT(key) is the
// caisse delivery module's FR/EN/AR table (DLV_T, assets/caisse/delivery.js).
const translated = /^(?:t|tr|courseTr|dt|mt|ui|translate|translateCore|i18n|L|text|formatMessage|employeePick|ozonLabel|kkt|kt|ct|dlvT|counterTr|pt)$/; // pt(key, lang) : la table FR/EN/AR de assets/till-paid.js (supermarket-rules-test tient les trois langues) ; // counterTr : KiwiCaisseLang.tr (caisse/counter-flow.js) ; kkt, kt : KiwiKit.t par clé (caisse-kitchen.js, pos-boutique/me-menu.js) ; courseTr : KiwiCaisseLang.tr (caisse/courses.js)
// An icon helper takes a Material Symbols name (« storefront », « lock »), never text a person reads.
const iconCall = /^(?:icon|materialIcon|itSvg|logoHTML)$/; // logoHTML(platformId) draws a delivery platform's logo (assets/delivery.js)
// Kiwi AI writes every word through w(key) (assets/kiwi-ai/ui/words*.mjs: French, English and Arabic side by side, one line per key).
const kiwiAi = /^assets\/kiwi-ai\//;
// The pages under the sky do the same: w(key) reads the W table at the top of each file (assets/sky/*.js: fr, en, ar), whose keys i18n-cross-system-test holds.
// many(key, n) is w(key) in the singular or the plural, ic(name) and mi(name) draw an icon, $(selector) finds an element: none is a word a person reads.
const sky = /^assets\/sky\//;
const visibleKeys = /^(?:title|desc|description|message|body|content|html|label|text|confirmText|cancelText|placeholder)$/;
const prop = n => ts.isPropertyAccessExpression(n) ? n.name.text : ts.isElementAccessExpression(n) && ts.isStringLiteral(n.argumentExpression) ? n.argumentExpression.text : '';
const name = n => ts.isIdentifier(n) ? n.text : prop(n);
function words(s, html) {
  if (html) s = s.replace(/<(style|script|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, tag => [...tag.matchAll(/(?:title|aria-label|placeholder)\s*=\s*["']([^"']*)["']/gi)].map(m => m[1]).join(' '));
  return /[A-Za-zÀ-ÿ]{2,}/.test(s.replace(/&[a-z]+;|&#\d+;/gi, ''));
}
export function scan(source, filename = 'fixture.js') {
  const tree = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const bindings = new Map(), kitWord = filename.startsWith('assets/kit/');   // th(key) is the kit's own esc(t(key)) (assets/kit/core.js): a word per language, never a literal
  function index(n) {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      const list = bindings.get(n.name.text) || []; list.push(n.initializer); bindings.set(n.name.text, list);
    }
    ts.forEachChild(n, index);
  }
  index(tree);
  // A stylesheet (« .kdl-tile{display:grid} », a rule per line) is never words a person reads.
  const css = (t) => /^\s*(?:@media|@keyframes|[.#\[:*a-z][^{}]*)\{[^{}]*[:;}]/i.test(t) && !/[{}]\s*[A-ZÀ-Ý][a-zà-ÿ]+\s+[a-zà-ÿ]{2,}/.test(t);
  function raw(n, html, seen = new Set()) {
    if (!n) return false;
    if (ts.isStringLiteralLike(n)) return !html && css(n.text) || n.text === 'Kiwi AI' ? false : words(n.text, html); // « Kiwi AI »: the product's name, the same in every language
    // In HTML, read the template whole (each ${…} as \u0001): a ${…} inside a tag
    // (« <i style="--c:${c}"> ») must not leave half a tag to read as words.
    // A ${…} that sits inside a tag (« class="${on ? 'is-done' : ''}" », « ${busy ? 'disabled' : ''} ») is an
    // attribute, not copy, unless it fills a title, aria-label or placeholder.
    if (ts.isTemplateExpression(n) && html) {
      let before = n.head.text;
      const inTag = n.templateSpans.map((s) => {
        const tag = before.lastIndexOf('<') > before.lastIndexOf('>') && !/(?:title|aria-label|placeholder)\s*=\s*["']?[^"'<>]*$/i.test(before);
        before += '\u0001' + s.literal.text;
        return tag;
      });
      return words([n.head.text, ...n.templateSpans.map(s => s.literal.text)].join('\u0001'), html) || n.templateSpans.some((s, i) => !inTag[i] && raw(s.expression, html, seen));
    }
    // « '<input aria-label="' + t('x') + '">' » : in HTML a + chain is one template, read whole like one.
    if (html && ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const parts = [];
      const flat = (x) => { if (ts.isParenthesizedExpression(x)) return flat(x.expression); if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.PlusToken) { flat(x.left); flat(x.right); } else parts.push(x); };
      flat(n);
      if (parts.some(ts.isStringLiteralLike)) {
        let text = '', hit = false;
        for (const x of parts) {
          if (ts.isStringLiteralLike(x)) { text += x.text; continue; }
          const tag = text.lastIndexOf('<') > text.lastIndexOf('>') && !/(?:title|aria-label|placeholder)\s*=\s*["']?[^"'<>]*$/i.test(text);
          if (!tag && raw(x, html, seen)) hit = true;
          text += '\u0001';
        }
        return hit || words(text, html);
      }
    }
    if (ts.isTemplateExpression(n)) return words(n.head.text, html) || n.templateSpans.some(s => words(s.literal.text, html) || raw(s.expression, html, seen));
    if (ts.isIdentifier(n)) {
      if (seen.has(n.text)) return false;
      const next = new Set(seen).add(n.text);
      // Un nom ambigu entre plusieurs portées ne permet pas de conclure.
      const values = bindings.get(n.text);
      return values?.length === 1 ? raw(values[0], html, next) : false;
    }
    if (ts.isCallExpression(n)) {
      if (iconCall.test(name(n.expression)) || /^(?:window\.)?KiwiIcon\.svg$/.test(n.expression.getText(tree))) return false; // KiwiIcon.svg(name): a Material glyph, markup only
      // el.getAttribute('data-name') shows the attribute's value, never its name.
      if (name(n.expression) === 'getAttribute') return false;
      if (kitWord && name(n.expression) === 'th') return false;
      if (translated.test(name(n.expression)) || (kiwiAi.test(filename) || sky.test(filename)) && name(n.expression) === 'w' || sky.test(filename) && /^(?:many|ic|mi|\$\$?)$/.test(name(n.expression)) || /^(?:window\.)?(?:KiwiStrings|KiwiCaisseLang|KiwiServeurLang|KiwiCaisseStrings)\./.test(n.expression.getText(tree))) return false;
      return n.arguments.some(a => raw(a, html, seen));
    }
    // Only the chosen branch of « a ? b : c » is displayed, never its condition.
    if (ts.isConditionalExpression(n)) return raw(n.whenTrue, html, seen) || raw(n.whenFalse, html, seen);
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n) || ts.isFunctionLike(n)) return false;
    if (ts.isObjectLiteralExpression(n)) return n.properties.some(p => ts.isPropertyAssignment(p) && visibleKeys.test(name(p.name) || p.name.text) && raw(p.initializer, html, seen));
    let found = false;
    ts.forEachChild(n, child => { if (raw(child, html, seen)) found = true; });
    return found;
  }
  // The declaration in scope where the name is used: « const s » means a different thing in each function.
  function local(id, from) {
    for (let p = from.parent; p; p = p.parent) {
      if (!ts.isBlock(p) && !ts.isSourceFile(p)) continue;
      for (const st of p.statements) if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name) && d.name.text === id && d.initializer) return d.initializer;
    }
    return null;
  }
  const hits = [];
  function visit(n) {
    let args = [], html = false;
    if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsToken, ts.SyntaxKind.PlusEqualsToken].includes(n.operatorToken.kind) && /^(textContent|innerText|innerHTML|title|placeholder)$/.test(prop(n.left))) {
      // Les feuilles de style ne sont pas des libellés.
      // …nor is the text of a <style> element made on the spot (« const s = document.createElement('style') »).
      const target = n.left.expression, made = ts.isIdentifier(target) ? local(target.text, n) : null;
      const styleElement = !!made && /^(?:document\.createElement|el)\(\s*['"]style['"]\s*\)$/.test(made.getText(tree));
      if (!/(?:style|css)/i.test(target.getText(tree)) && !styleElement) args = [n.right];
      html = prop(n.left) === 'innerHTML';
    }
    if (ts.isCallExpression(n)) {
      const method = name(n.expression);
      if (method === 'setAttribute' && ts.isStringLiteralLike(n.arguments[0] || {}) && /^(title|aria-label|placeholder)$/.test(n.arguments[0].text)) args = [n.arguments[1]];
      else if (method === 'insertAdjacentHTML') { args = [n.arguments[1]]; html = true; }
      // A toast's level (« warn », « danger ») is a style code, never words a person reads.
      else if (/^(?:toast|modal|drawer|alert|confirm|showToast|showModal|openModal)$/.test(method)) { args = n.arguments.filter(a => !(ts.isStringLiteral(a) && /^(?:ok|info|warn|warning|danger|error|success)$/.test(a.text))); html = true; }
    }
    if (args.some(a => raw(a, html))) hits.push(tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1);
    // Server gate HTML has no DOM assignment. Inspect its literal skeleton as well.
    // Kiwi is the brand; FR/EN/AR are language switches. Expressions are copy[lang]
    // properties or protocol attributes; embedded scripts are scanned separately below.
    if (filename === 'functions/_middleware.js' && ts.isTemplateExpression(n) && /<[^>]+>/.test(n.head.text)) {
      const html = [n.head.text, ...n.templateSpans.map(s => s.literal.text)].join('\u0001')
        .replace(/aria-label="Kiwi"/g, '').replace(/>(FR|EN|AR)</g, '><');
      // retryPage's split <style> template contains CSS, not visible copy.
      const visible = html.includes('<style>') && !html.includes('</style>') ? html.slice(0, html.indexOf('<style>')) : html;
      if (words(visible, true)) hits.push(tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1);
    }
    ts.forEachChild(n, visit);
  }
  visit(tree); return hits;
}
// Cas de non-régression : attributs, gabarits, alias et mélange traduit/brut.
for (const code of ["x.textContent = ok ? 'Bonjour' : t('b')", "x.textContent='Bonjour'", "x.innerText = `Hello ${n}`", "x.innerHTML='<b>Bonjour</b>'", "x.insertAdjacentHTML('beforeend','<p>Hello</p>')", "x.setAttribute('aria-label','Fermer')", "toast('Erreur', {desc:'Réessayez'})", "modal({title:'Bonjour'})", "const message='Bonjour'; x.textContent=message", "x.textContent=t('clé')+' non traduit'", "x.innerHTML=`<b title=\"Bonjour ${n}\">${t('x')}</b>`", "x.innerHTML=`<i data-c=\"${c}\">Bonjour</i>`"]) assert.equal(scan(code).length, 1, code);
// Kiwi AI's own dictionary call is a translation in its folder only, and a raw sentence there still counts.
assert.equal(scan("x.textContent = app.x.w('netGross', { a: 1 })", 'assets/kiwi-ai/ui/files.mjs').length, 0);
assert.equal(scan("x.textContent = app.x.w('netGross', { a: 1 })", 'assets/other.js').length, 1);
assert.equal(scan("x.textContent = 'Montant net'", 'assets/kiwi-ai/ui/files.mjs').length, 1);
// An attribute read shows the attribute's value, not its name (assets/site/site.js, 7 Dec 2026).
for (const code of ["x.textContent = b.getAttribute('data-name')", "f.setAttribute('placeholder', f.getAttribute(wide ? 'data-placeholder-long' : 'data-placeholder-short'))"]) assert.equal(scan(code).length, 0, code);
assert.equal(scan("x.textContent = b.getAttribute('data-name') + ' MAD'").length, 1);
// The condition of « a ? b : c » is never displayed, only b or c (boutique-sizes.js, 2 Nov 2026).
for (const code of ["const kind = 'taille'; x.textContent = grid(kind) ? w.grid : w.hint"]) assert.equal(scan(code).length, 0, code);
for (const code of ["x.innerHTML='<div class=\"c\">'+icon('storefront')+'</div>'", "x.innerHTML = window.KiwiIcon ? window.KiwiIcon.svg('utensils') : ''", "x.textContent=t('Bonjour')", "x.textContent=mt('copied')", "x.innerHTML='<div class=\"hello\"></div>'", "x.setAttribute('class','hello')", "toast(T.saved,{type:'success'})", "style.textContent='body { color: red }'", "const s = document.createElement('style'); s.textContent = '.a { color: red }'", "s.textContent = '.kdl-tile{display:inline-grid;place-items:center}'", "s.textContent = '#koa-cards{position:fixed}' + '.koa-card{color:var(--ink)}'", "// x.textContent='Bonjour'", "x.textContent='١٢٣'", "x.innerHTML=`<i style=\"--c:${c}\"></i>${t('x')}`", "x.innerHTML=`<input value=\"${v}\" placeholder=\"${t('p')}\">`", "x.innerHTML = '<input aria-label=\"' + t('a') + '\" placeholder=\"' + t('p') + '\">'", "function a(){ const s = 1; } function b(){ const s = document.createElement('style'); s.textContent = '.a{color:red}'; } function c(){ const s = 2; }", "const HOUSE = 'livraison'; x.innerHTML = `<b>${logoHTML(HOUSE, 18)}</b>`"]) assert.equal(scan(code).length, 0, code);
for (const code of ["x.innerHTML = '<b>' + name + '</b> Bonjour'", "x.innerHTML = '<input placeholder=\"' + 'Nom' + '\">'"]) assert.equal(scan(code).length, 1, code);
function walk(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) return /^(vendor|node_modules)$/.test(e.name) ? [] : walk(rel);
    // Kiwi AI: its sources (.mjs) are read, not the packed file, whose names are gone (tools/build-kiwi-ai.mjs).
    if (kiwiAi.test(rel)) return /\.mjs$/.test(rel) || rel === 'assets/kiwi-ai/host.js' ? [rel] : [];
    return /\.js$/.test(rel) && !/(?:\.min\.js| 2\.)/.test(rel) ? [rel] : [];
  });
}
const files = ['functions/_middleware.js', ...walk('assets'), ...fs.readdirSync(ROOT).filter(f => /\.html$/.test(f) && !/ 2\./.test(f))].sort();
const counts = {}, locations = {};
const home = require('./home-test-source.cjs');
const homeParts = new Set(home.metadata().parts.map(p => p.file));
const concat = concatParts(ROOT);
for (const file of files) {
  // A concatenation part is scanned through its bundle, the file the pages load.
  if (concat.has(file)) continue;
  // Keep each split controller's existing pin while scanning every live body.
  if (ticketsFiles.slice(1).includes(file) || planningSourceHelper.planningFiles.includes(file) || orderProFiles.includes(file) || homeParts.has(file) || file.startsWith('assets/menu-catalog/')) continue;
  const src = file === 'assets/daterange/renderers.js' ? home.source() : file === 'assets/team-hours.js' ? planningSourceHelper.planningTestSource() : file === 'assets/orderpro-page.js' ? orderProSplit.orderProScriptSource() : file === 'assets/menu-catalog.js' ? menuCatalogSource() : file === 'assets/tickets.js' ? ticketsRuntimeSource() : fs.readFileSync(path.join(ROOT, file), 'utf8');
  // The gate embeds its browser code in the server template. Scan those sinks too.
  // Its static HTML uses copy[lang]; only Kiwi and the FR/EN/AR language names are fixed.
  const scripts = file.endsWith('.html') || file === 'functions/_middleware.js' ? [...src.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).concat(file === 'functions/_middleware.js' ? [src] : []) : [src];
  // Count every live split file against the original controller's existing pin.
  // No strings are exempted and the split identity suite guards module membership.
  // The retail register day moved byte-proven out of each till (pos-<till>/register.js,
  // 2026-12-09), and the camera sheet the two tills each carried is now one file:
  // both keep the budget of the file they came from.
  const owner = file.startsWith('assets/pressing/') ? 'assets/pressing-caisse.js' : /^assets\/pos-(maison|boutique)\/register\.js$/.test(file) ? file.replace('/register.js', '.js') : file === 'assets/retail-cam-scan.js' ? 'assets/pos-maison/sales.js' : /^assets\/booking-(service|hotel|submission|manage|view)\.js$/.test(file) ? 'assets/booking.js' : file;
  // Gate template substitutions are server-localized copy, not browser literals.
  const hits = scripts.flatMap(s => scan(file === 'functions/_middleware.js' ? s.replace(/'\$\{t\.([\w.]+)\}'/g, (_, key) => 't(' + JSON.stringify(key) + ')') : s, file));
  locations[owner] = (locations[owner] || []).concat(hits.map(line => file + ':' + line));
  counts[owner] = (counts[owner] || 0) + hits.length;
}
// A byte-proven move keeps its existing owner budget, including every live part.
const invoiceSplit = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/fixtures/invoicing/split.json'), 'utf8'));
for (const part of invoiceSplit.parts) {
  counts['assets/invoicing.js'] += counts[part.file] || 0;
  delete counts[part.file];
}
// C1 bodies keep the controller's budget; every live UI part is still scanned.
const hotelSplit = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/fixtures/hotel/split-4.json'), 'utf8'));
for (const part of hotelSplit.parts.filter(p => !p.base)) {
  counts['assets/hotel.js'] += counts[part.file] || 0;
  locations['assets/hotel.js'].push(...(locations[part.file] || []));
  delete counts[part.file];
}
// The serveur app is one controller split by topic (tools/fixtures/serveur/split.json):
// every part keeps the original file's budget, and the two bundles the page loads
// are those parts laid end to end, so they are not counted a second time. Its pin
// (138) is the four old ones (136) plus two French-only toasts the old file's
// name-keyed aliases hid; the scanner now also clears two translated ones.
const serveurSplit = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/fixtures/serveur/split.json'), 'utf8'));
for (const bundle of Object.keys(serveurSplit.bundles || {})) { delete counts[bundle]; delete locations[bundle]; }
for (const part of serveurSplit.parts) {
  counts['assets/serveur-app.js'] += counts[part] || 0;
  locations['assets/serveur-app.js'].push(...(locations[part] || []));
  delete counts[part];
}
const baseline = JSON.parse(fs.readFileSync(BASE, 'utf8'));
const errors = [];
for (const [file, count] of Object.entries(counts)) {
  if (count > (baseline.files[file] ?? 0)) errors.push(`${file}: ${count} > ${baseline.files[file] ?? 0}, lignes ${locations[file].join(', ')}`);
}
if (process.env.KIWI_UPDATE_I18N_BASELINE === '1' && !errors.length) {
  baseline.files = Object.fromEntries(Object.entries(counts).filter(([, n]) => n));
  fs.writeFileSync(BASE, JSON.stringify(baseline, null, 2) + '\n');
}
if (process.env.KIWI_I18N_REPORT === '1') console.log(JSON.stringify(counts, null, 2));
console.log(`${errors.length ? '✗' : '✓'} i18n dynamique : ${files.length} fichiers, ${Object.values(counts).reduce((a,b)=>a+b,0)} écritures héritées, ${errors.length} régressions`);
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
