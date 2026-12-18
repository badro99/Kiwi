#!/usr/bin/env node
import cuisineSource from './cuisine-test-source.cjs';
import menuCatalogSource from './menu-catalog-test-source.cjs';
import menuWorkspaceSource from './menu-workspace-test-source.cjs';
import orderProTestSource from './orderpro-test-source.cjs';
import serveurTestSource from './serveur-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
/* tools/menu-i18n-test.mjs — la carte dans la langue de chacun, sans perdre
 * celle du patron (assets/menu-i18n.js v2, 2026-08-22).
 *
 * Ce que la suite tient, et pourquoi :
 *  · le résolveur : une traduction fraîche s'affiche, une traduction périmée
 *    (le patron a renommé) retombe sur le canonique, une correction manuelle
 *    n'est jamais écrasée par la machine, l'index fait marcher t(str) pour les
 *    surfaces qui ne tiennent qu'un libellé, et il n'y a PLUS de substitution
 *    mot à mot (« Strawberry lait » est exactement le bug qu'on enterre) ;
 *  · needs()/apply() : seul ce qui manque part chez Kiwi AI, et une
 *    « traduction » vers l'arabe sans lettre arabe est refusée ;
 *  · la même empreinte dans OrderPro.html que dans
 *    menu-i18n.js — sinon toute traduction y serait « périmée » ;
 *  · functions/api/menu.js laisse passer i18n (bornes, langues connues, m) ;
 *  · l'import (scan) ne traduit plus : il recopie la langue d'origine ;
 *  · le workspace ne RÉÉCRIT plus les libellés avec la traduction, traduit
 *    automatiquement ce qui manque, et porte l'onglet « Traductions » ;
 *  · chaque surface résout l'affichage ; les tickets restent canoniques.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => (rel === 'OrderPro.html' ? orderProTestSource(ROOT) : fs.readFileSync(path.join(ROOT, rel), 'utf8'));
let failures = 0;
const ok = (m) => console.log(`  ✓ ${m}`);
const bad = (m) => { failures++; console.log(`  ✗ ${m}`); };
const assert = (c, m) => (c ? ok(m) : bad(m));

console.log('menu-i18n-test');

/* ── résolveur dans une fausse fenêtre ─────────────────────────────────── */
function loadResolver() {
  const w = { localStorage: { getItem: () => null }, document: { documentElement: { lang: 'fr' } } };
  w.window = w;
  vm.runInContext(read('assets/menu-i18n.js'), vm.createContext(w), { filename: 'menu-i18n.js' });
  return w.KiwiMenuI18n;
}
const workspace = menuWorkspaceSource();
assert((workspace.match(/i18nReview:/g)||[]).length===3 && workspace.includes("esc(ui('i18nReview'))"), 'merchant review contract is visible in FR/EN/AR, including empty translation state');
const M = loadResolver();
assert(M && typeof M.name === 'function' && typeof M.needs === 'function' && typeof M.apply === 'function', 'KiwiMenuI18n expose name/desc/t/index/needs/apply/setManual/clear/summary');
assert(M.LANGS.join(',') === 'fr,ar,en' && M.EXTRA.length === 20, 'langues : le noyau reste fr/ar/en et la liste client porte 20 langues');
const venueLangs = M.langs({ langs: ['es', 'zh-CN', 'xx', 'es', 'he'] });
assert(venueLangs.join(',') === 'fr,ar,en,es,zh-Hans,he', 'langs : noyau en tête, codes canoniques, dédoublonnage et inconnus écartés');
assert(M.asLang('zh-TW') === 'zh-Hant' && M.asLang('es-MX') === 'es', 'asLang : BCP-47 régional résolu vers la langue proposée');
assert(M.rtl('ar') && M.rtl('he') && !M.rtl('es'), 'RTL : arabe et hébreu seulement dans la sélection actuelle');
assert(M.autoPick(venueLangs, ['zh-TW', 'es-ES']) === 'es' && M.autoPick(M.langs({ langs:['zh-Hant'] }), ['zh-HK']) === 'zh-Hant', 'autoPick : premier choix navigateur disponible, variantes chinoises comprises');
const serverLangs = read('functions/api/_menu-langs.js');
const clientLangs = read('assets/menu-i18n.js');
for (const key of ['CORE', 'EXTRA', 'RTL']) {
  const sm = serverLangs.match(new RegExp(`export const ${key} = (\\[[^;]+\\]);`));
  const cm = clientLangs.match(new RegExp(`const ${key} = (\\[[^;]+\\]);`));
  assert(sm && cm && sm[1] === cm[1], `${key} : listes serveur et client identiques octet pour octet`);
}
assert(!/const WORDS = \{/.test(read('assets/menu-i18n.js')), 'plus de table de substitution mot à mot (WORDS)');

const it = { id: 'it1', name: 'Tajine poulet', desc: 'citron confit' };
const d = {
  cats: [{ id: 'c1', name: 'Plats', sub: [{ id: 's1', name: 'Tajines' }] }],
  items: [it, { id: 'it2', name: 'Msemen', desc: '' }],
  opts: [{ id: 'g1', name: 'Cuisson', choices: [{ id: 'x1', name: 'Bien cuit' }] }],
};
assert(M.hash('a', 'bc') !== M.hash('ab', 'c'), 'hash : nom et description ne se confondent pas');
const need0 = M.needs(d, ['ar', 'en']);
assert(need0.ar.count === 6 && need0.en.count === 6 && need0.ar.items.length === 2 && need0.ar.cats[0].sub.length === 1, 'needs : tout manque au départ (6 entrées par langue)');
const n = M.apply(d, 'ar', {
  cats: [{ id: 'c1', name: 'أطباق', sub: [{ id: 's1', name: 'طواجن' }] }],
  items: [{ id: 'it1', name: 'طاجين دجاج', desc: 'ليمون مخلل' }, { id: 'it2', name: 'Msemen' }],
  opts: [{ id: 'g1', name: 'درجة الطهي', choices: [{ id: 'x1', name: 'مطهو جيدا' }] }],
});
assert(n === 5, `apply : 5 traductions écrites, "Msemen" sans lettre arabe refusée (${n})`);
assert(M.name(it, 'ar') === 'Tajine poulet' && M.desc(it, 'ar') === 'ليمون مخلل', 'name : le libellé du patron reste (Browse, 26 nov.) ; desc : traduction fraîche affichée');
assert(M.name(it, 'fr') === 'Tajine poulet' && M.name(it, 'en') === 'Tajine poulet', 'langue non traduite : canonique');
assert(it.name === 'Tajine poulet', 'le libellé canonique n’est JAMAIS remplacé');
M.index(d);
assert(M.t('Plats', 'ar') === 'Plats' && M.t('Bien cuit', 'ar') === 'Bien cuit', 'catégorie et option : la traduction automatique ne renomme plus rien');
assert(M.t('Hot Drinks', 'fr') === 'Hot Drinks', 'le mini-dictionnaire ne renomme plus un libellé du patron');
assert(M.t('Strawberry milk shake', 'fr') === 'Strawberry milk shake', 'aucune substitution partielle (« Strawberry lait » est mort)');
assert(M.needs(d, ['ar']).ar.count === 1 && M.needs(d, ['ar']).ar.items[0].id === 'it2', 'needs après apply : seul Msemen reste à traduire en arabe');
it.name = 'Tajine poulet XL';
assert(M.status(it, 'ar') === 'stale' && M.name(it, 'ar') === 'Tajine poulet XL', 'renommer périme la traduction → canonique affiché');
assert(M.needs(d, ['ar']).ar.items.some((x) => x.id === 'it1'), 'une traduction périmée repart en traduction');
M.setManual(it, 'ar', 'طاجين XL');
assert(M.status(it, 'ar') === 'manual' && M.apply(d, 'ar', { items: [{ id: 'it1', name: 'zzz' }] }) === 0 && M.name(it, 'ar') === 'طاجين XL', 'une correction manuelle n’est jamais écrasée par la machine');
assert(M.needs(d, ['ar'], { force: true }).ar.items.every((x) => x.id !== 'it1'), 'force : retraduit tout SAUF les corrections manuelles');
assert(M.needs(d, ['ar'], { force: 'all' }).ar.items.some((x) => x.id === 'it1'), 'force:"all" : même les corrections');
M.clear(d, 'ar', true);
assert(M.status(it, 'ar') === 'manual' && M.status(d.cats[0], 'ar') === 'missing', 'clear(keepManual) garde les corrections, retire le reste');
const s = M.summary(d);
assert(s.ar.total === 6 && s.ar.manual === 1 && s.ar.missing === 5, 'summary : comptes par statut');
const loc = M.item({ id: 'x', name: 'A', desc: 'B', i18n: { en: { name: 'A-en', desc: 'B-en', h: M.hash('A', 'B') } } }, 'en');
assert(loc.name === 'A' && loc.desc === 'B-en' && loc._src.name === 'A', 'item() : nom tel qu’écrit, description localisée, canonique dans _src');
{ const c = { id: 'cm', name: 'Plats chauds', i18n: { en: { name: 'Hot dishes', m: 1 } } }; M.index({ cats: [c], items: [] }); assert(M.t('Plats chauds', 'en') === 'Hot dishes' && M.name(c, 'en') === 'Hot dishes', 'une traduction écrite à la main par le patron est affichée (t et name)'); }

/* ── même empreinte dans OrderPro, la seule app client (kiwi-order.html
   redirige vers elle depuis l'étape 3c) ─────────────────────────────── */
for (const page of ['OrderPro.html']) {
  const src = read(page);
  const m = src.match(/function menuHash\(name, desc\) \{[\s\S]*?\n    \}/);
  assert(!!m, `${page} : menuHash inlinée`);
  if (m) {
    const ctx = vm.createContext({});
    vm.runInContext(m[0] + '; this.h = menuHash;', ctx);
    const same = ['Tajine poulet', 'Msemen', 'Latte'].every((nm) => ctx.h(nm, 'd') === M.hash(nm, 'd') && ctx.h(nm) === M.hash(nm));
    assert(same, `${page} : même empreinte que menu-i18n.js`);
  }
  assert(/function menuTr\(e, l\)[\s\S]*?x\.h !== menuHash\(e\.name, e\.desc\)/.test(src), `${page} : menuTr vérifie la fraîcheur`);
}
assert(/langs\.forEach\(\(l\) => \{\s*const x = menuTr\(it, l\);\s*(?:\/\*[^]*?\*\/\s*)?if \(x\) byLang\[l\]\[String\(it\.id\)\] =/.test(read('OrderPro.html'))
  && /langs\.forEach\(l => \{ MENU_I18N\[l\] = byLang\[l\]; \}\);/.test(read('OrderPro.html')), 'OrderPro.html : chaque langue publiée remplie depuis it.i18n');
assert(/menuTr\(c, currentLang\) \|\| c\)\.name/.test(read('OrderPro.html')), 'onglets de catégories localisés dans l’app client');

/* ── serveur : la liste blanche laisse passer i18n ─────────────────────── */
const mw = await import(new URL('../functions/api/menu.js', import.meta.url).href);
const san = mw.sanitizeMenu({
  langs: ['es', 'zh-CN', 'xx', 'es'],
  cats: [{ id: 'c', name: 'Plats', i18n: { ar: { name: 'أطباق', h: 'abc' }, es: { name: 'Platos', h: 'def' }, xx: { name: 'no' } }, sub: [{ id: 's', name: 'T', i18n: { en: { name: 'Tajines', h: '1', m: 1 } } }] }],
  items: [{ id: 'i', name: 'Tajine', price: 50, catId: 'c', i18n: { en: { name: 'Chicken tajine', desc: 'd'.repeat(500), h: 'zz' }, ar: { name: '' } } }],
  opts: [{ id: 'g', name: 'Cuisson', i18n: { en: { name: 'Doneness', h: 'q' } }, choices: [{ id: 'x', name: 'Bien cuit', i18n: { en: { name: 'Well done', h: 'r' } }, emoji: '', price: 0 }] }],
});
assert(typeof mw.sanitizeMenu === 'function', 'functions/api/menu.js exporte sanitizeMenu');
assert(san.langs.join(',') === 'fr,ar,en,es,zh-Hans', 'menu.langs passe, noyau en tête, doublons et langue inconnue écartés');
assert(san.cats[0].i18n && san.cats[0].i18n.ar.name === 'أطباق' && san.cats[0].i18n.es.name === 'Platos' && !san.cats[0].i18n.xx, 'cat.i18n passe pour les langues proposées, inconnue écartée');
assert(san.cats[0].sub[0].i18n.en.m === 1, 'sub.i18n passe, drapeau manuel conservé');
assert(san.items[0].i18n.en.desc.length === 400 && !san.items[0].i18n.ar, 'item.i18n : description bornée à 400, entrée sans nom écartée');
assert(san.opts[0].i18n.en.name === 'Doneness' && san.opts[0].choices[0].i18n.en.name === 'Well done', 'opts et choix : i18n passe');
assert(!mw.sanitizeMenu({ items: [{ id: 'i', name: 'A', price: 1 }] }).items[0].i18n, 'sans i18n en entrée, pas de clé i18n en sortie (additif)');

/* ── prompts ─────────────────────────────────────────────────────────── */
const imp = read('functions/api/ai/menu-import.js');
assert(/ne traduis rien/.test(imp) && !/traduis NATURELLEMENT/.test(imp), 'menu-import : le scan recopie la langue d’origine, ne traduit plus');
const tr = read('functions/api/ai/menu-translate.js');
assert(/DÉJÀ dans la langue cible est recopié tel quel/.test(tr) && /exactement les mêmes identifiants/.test(tr), 'menu-translate : recopie l’identique, aucune omission');

/* ── store ───────────────────────────────────────────────────────────── */
const cat = menuCatalogSource();
assert(/function setI18n\(lang, res, opts\)/.test(cat) && /function setI18nEntry\(kind, id, subId, lang, patch\)/.test(cat) && /function clearI18n\(lang, keepManual\)/.test(cat), 'menu-catalog : setI18n / setI18nEntry / clearI18n');
assert(/setI18n, setI18nEntry, clearI18n,/.test(cat), 'menu-catalog : exportés sur window.KiwiMenuStore');

/* ── workspace ───────────────────────────────────────────────────────── */
const ws = menuWorkspaceSource();
assert(!/TRANSLATE_DICT|applyLocalTranslation|openTranslateModal|translateTextDirect/.test(ws), 'workspace : le modal qui ÉCRASAIT les libellés a disparu');
assert(!/S\(\)\.updateItem\(it\.id, \{ name: it\.name, desc: it\.desc \}\)/.test(ws), 'workspace : aucune traduction n’est écrite dans name/desc');
assert(/async function ensureTranslations\(o\)/.test(ws) && /S\(\)\.setI18n\(lang,data,\{force:o\.force\|\|false\}\)/.test(ws), 'workspace : ensureTranslations dépose la réponse via setI18n');
assert(/M\.needs\(d,targets,\{force:o\.force\|\|false\}\)/.test(ws), 'workspace : seules les entrées manquantes/périmées des langues configurées partent (needs)');
assert(!/I18N_LANG_NAMES/.test(ws) && /M\.NAMES\[l\]\|\|l/.test(ws), 'workspace : l’en-tête du tableau lit les noms de langue dans KiwiMenuI18n.NAMES (un identifiant fantôme ne casse qu’au rendu, l’onglet paraît mort)');
assert(/H\['rmw-i18n-add'\]/.test(ws) && /H\['rmw-i18n-remove'\]/.test(ws) && /menuLangFeature\(\)/.test(ws), 'workspace : ajout/retrait unitaire derrière features.menuLangs');
assert(/function scheduleAutoTranslate\(\)/.test(ws) && /S\(\)\.subscribe\(scheduleAutoTranslate\);/.test(ws), 'workspace : traduction automatique 2,5 s après un changement de carte');
assert(/if\(!realSession\(\)\)\{/.test(ws), 'workspace : rien ne part sur le réseau hors session réelle');
assert(/if\(res\.status===429\)\{failed='quota';break;\}/.test(ws) && /i18nCooldown=Date\.now\(\)\+/.test(ws), 'workspace : quota et erreurs → pause, pas de boucle');
assert(/\['i18n',ui\('tabI18n'\)\]/.test(ws) && /i18n:i18nPanel/.test(ws), 'workspace : onglet « Traductions »');
assert(/hb\('rmw-i18n-fill'/.test(ws) && /hb\('rmw-i18n-redo'/.test(ws) && /H\['rmw-i18n-fill'\]=\(\)=>ensureTranslations/.test(ws) && /H\['rmw-i18n-redo'\]/.test(ws), 'workspace : « Traduire ce qui manque » / « Tout retraduire » branchés');
assert(/e\.target\.matches\('\[data-rmw-i18n\]'\)\)\{onI18nEdit\(e\.target\);\}/.test(ws) && /S\(\)\.setI18nEntry\(k\.kind,k\.id,k\.sub\|\|null,k\.lang,patch\)/.test(ws), 'workspace : une cellule corrigée passe par setI18nEntry (manuel)');
assert(!/data-action="rmw-menu-translate" style="display:none;"/.test(ws), 'workspace : plus de bouton caché');
for (const l of ['en', 'ar', 'fr']) assert(new RegExp(`    ${l}: \\{[\\s\\S]*?tabI18n: '`).test(ws), `workspace : clés UI i18n en ${l}`);

/* ── surfaces ────────────────────────────────────────────────────────── */
const caisse = caisseTestSource(read('kiwi-caisse.html'));
assert(/i18n: it\.i18n \|\| null,/.test(caisse) && /carteState\.catI18n = catI18n;/.test(caisse) && /window\.KiwiMenuI18n\.index\(\{ cats: cats, items: allItems/.test(caisse), 'caisse : i18n projeté et index posé à la relecture de la carte');
assert(/function menuName\(m\)/.test(caisse) && /<span class="menu-item-name">\$\{escTeam\(menuName\(m\)\)\}<\/span>/.test(caisse), 'caisse : tuile dans la langue de la caisse');
assert(/\$\{escTeam\(catLabelL\(c\)\)\}<span class="count mono">/.test(caisse) && /escTeam\(subLabelL\(m\) \|\| catLabelL\(m\.cat\)/.test(caisse), 'caisse : pastilles de catégorie et sous-catégorie localisées');
assert((caisse.match(/rp-item-name">\$\{lineName\(l\)\}/g) || []).length === 4, 'caisse : les 4 rendus de ligne de note localisés (affichage seulement)');
assert(/KiwiCaisseLang\.subscribe\(function \(\) \{ try \{ renderCatPills\(\); renderMenu\(\); renderCart\(\); \}/.test(caisse), 'caisse : re-rendu au changement de langue');
const serveur = serveurTestSource(read('kiwi-serveur.html'));
assert(/i18n: it\.i18n \|\| null,/.test(serveur) && /window\.KiwiMenuI18n\.index\(\{ cats, items: allItems/.test(serveur), 'serveur : i18n projeté et index posé');
assert(/window\.KiwiMenuI18n\.(?:name|dish)\(it, employeeLanguage\)/.test(serveur) && /const svLineName = /.test(serveur) && (serveur.match(/svLineName\(l\)/g) || []).length >= 4, 'serveur : grille et lignes de commande dans la langue de l’employé');
const cuisine = cuisineSource();
assert(/<script src="assets\/menu-i18n\.js\?v=\d+" defer><\/script>/.test(cuisine) && /window\.KiwiMenuI18n\.index\(j\.menu\)/.test(cuisine), 'cuisine : charge menu-i18n.js et indexe la carte');
assert(/esc\(l\.name\) \+ kdsTr\(l\.name\)/.test(cuisine) && /\.tk-tr \{/.test(cuisine), 'cuisine : canonique du chef d’abord, traduction dessous');
for (const f of ['assets/kitchen-print-queue.js', 'assets/food-production-print.js', 'assets/escpos.js']) {
  assert(!/KiwiMenuI18n/.test(read(f)), `${f} : les tickets restent canoniques`);
}

// Chaque clé littérale ui('…') / stateUi('…') de l'atelier doit exister dans les
// trois dictionnaires UI_I18N : ui() rend la clé brute quand elle manque, et
// « standalone », « formulaOnly », « archive » sont restés affichés tels quels
// pendant des semaines sans qu'aucun test ne rougisse.
{
  const used = new Set([...ws.matchAll(/\b(?:ui|stateUi)\('([A-Za-z0-9_]+)'/g)].map((m) => m[1]).filter((k) => k !== 'i18nStatus'));
  for (const lang of ['en', 'ar', 'fr']) {
    const start = ws.indexOf(`    ${lang}: {`);
    const end = lang === 'fr' ? ws.indexOf('\n  };', start) : ws.indexOf('\n    },', start);
    const block = ws.slice(start, end);
    const missing = [...used].filter((k) => !new RegExp(`(?:^|[\\s,{])${k}:`, 'm').test(block)); // une clé en début de ligne ou après une autre sur la même ligne
    assert(start > 0 && end > start && missing.length === 0, `UI_I18N.${lang} : clés ui() sans libellé → ${missing.join(', ') || 'aucune'}`);
  }
  assert(!/:has\(\.rmw-formula-builder/.test(ws) && !/1120px/.test(ws) && /\.rmw-item-workspace \.kiwi-modal[^{]*\{max-height:calc\(100vh - 24px\);display:grid/.test(ws), 'éditeur d’article : une seule largeur (680 px) pour tout article, formules comprises ; le corps défile dans une grille plafonnée à l’écran');
}

// Cards retain compact nutrition and option metadata without overlapping the action target.
assert(ws.includes('nutritionCardPill(x)') && ws.includes('class="rmw-row-meta') && /\.rmw-row-meta>span:last-child\{[^}]*-webkit-line-clamp:1;overflow:hidden/.test(fs.readFileSync('assets/restaurant-menu/styles.js','utf8')) && ws.includes('data-rmw-command="actions"'), 'card metadata remains compact and constrained beside a separate action button');

/* ── l'éditeur de carte (assets/menu-catalog.js) dans la langue du patron ──
 * L'éditeur de formule écrivait « aucun produit », « Sans section », « Monter »
 * et « Descendre » en dur, hors de tr(T.…) : un patron en anglais ou en arabe
 * les lisait en français. On rend ici, dans une fausse fenêtre et sans
 * navigateur, chaque éditeur du module en EN puis en AR, et on cherche dans
 * TOUT ce qu'il a écrit (corps, titres, infobulles, toasts, noms par défaut)
 * les fragments français corrigés. */
{
  const FR_FRAGMENTS = ['aucun produit', 'Sans section', 'Monter', 'Descendre', 'Votre établissement',
    'Import indisponible', 'Rechargez la page', '(copie)', 'Produit'];
  function renderCatalogIn(lang) {
    const written = [];
    const keep = (v) => { if (v != null && v !== '') written.push(String(v)); };
    class El {
      constructor() { this._html = ''; this._q = new Map(); this._l = {}; this.value = ''; this.checked = false; this.hidden = false; this.dataset = {}; this.style = {}; this.className = ''; this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
      set innerHTML(v) { this._html = String(v); keep(v); }
      get innerHTML() { return this._html; }
      set textContent(v) { keep(v); }
      get textContent() { return ''; }
      addEventListener(type, fn) { (this._l[type] || (this._l[type] = [])).push(fn); }
      fire(type, ev = {}) { for (const fn of this._l[type] || []) fn({ target: this, preventDefault() {}, stopPropagation() {}, ...ev }); }
      querySelector(sel) { if (!this._q.has(sel)) this._q.set(sel, new El()); return this._q.get(sel); }
      querySelectorAll() { return []; }
      closest() { return null; }
      setAttribute(k, v) { if (/^(title|aria-label|placeholder)$/.test(k)) keep(v); }
      getAttribute() { return null; }
      appendChild() {} remove() {} focus() {} select() {} click() {} contains() { return false; }
    }
    let menu = { seq: 0, cats: [], items: [], stations: [], kitchenId: '', opts: [], formulaTemplates: [] };
    const subs = [];
    const store = {
      get: () => menu,
      update(fn) { const next = fn(structuredClone(menu)); menu = next === undefined ? menu : next; subs.forEach((f) => f()); return menu; },
      subscribe(fn) { subs.push(fn); return () => {}; },
      isEmpty: () => !menu.cats.length && !menu.items.length,
      loadExample() {},
    };
    const modals = [];
    const w = {
      console, setTimeout: () => 0, clearTimeout() {}, structuredClone,
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      KiwiI18n: { getLang: () => lang },
      KiwiStore: { define: () => store },
      KiwiVenue: { getCurrentVenueData: () => ({}) },
      Kiwi: {
        handlers: {},
        modal(o) { for (const k of ['tag', 'title', 'desc', 'body', 'foot']) keep(o[k]); const el = new El(); modals.push(el); return { el, close() {} }; },
        appPage(_id, o) { for (const k of ['title', 'subtitle', 'body']) keep(o[k]); },
        toast(title, o) { keep(title); keep(o && o.desc); },
      },
      document: { readyState: 'loading', body: new El(), head: new El(), documentElement: { lang, getAttribute: () => lang }, createElement: () => new El(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
      addEventListener() {},
    };
    w.window = w;
    vm.runInContext(menuCatalogSource.runtimeSource(), vm.createContext(w), { filename: 'menu-catalog.js' });
    const S = w.KiwiMenuStore;
    S.render();                                        // page vide
    S.promptAddCategory();
    S.addCategory('Tajines');
    S.addItem({ name: 'Atay', price: 12, catId: menu.cats[0].id });
    S.addItem({ name: 'Msemen', price: 8, catId: 'nowhere' });          // sans catégorie connue
    S.addItem({ name: '', price: 0, catId: menu.cats[0].id });           // nom par défaut
    S.addItem({ name: 'Menu', price: 50, catId: menu.cats[0].id,
      formula: { slots: [{ id: 'a', label: 'Boisson', min: 1, max: 1, choices: [{ itemId: menu.items[0].id, extra: 0 }] }] } });
    S.render();                                        // carte remplie
    const formulaId = menu.items[menu.items.length - 1].id;
    S.openItem(formulaId);                             // éditeur de formule
    const itemModal = modals[modals.length - 1];
    itemModal.querySelector('[data-f-add-slot]').fire('click');   // étape vide : « aucun choix », deux étapes : monter/descendre
    S.openItem(null);
    S.duplicateItem(menu.items[0].id);
    S.requestDeleteItem(menu.items[0].id);
    S.openOptions(); S.openStations(); S.openCategoryRoute(menu.cats[0].id);
    S.importMenu();                                    // module d'import absent
    for (const it of menu.items) keep(it.name);
    return { text: written.join('\n') };
  }
  for (const lang of ['en', 'ar']) {
    let out;
    try { out = renderCatalogIn(lang); } catch (e) { bad(`menu-catalog ${lang} : le rendu hors navigateur a échoué (${e.message})`); continue; }
    const leaked = FR_FRAGMENTS.filter((f) => out.text.includes(f));
    assert(leaked.length === 0, `menu-catalog ${lang} : éditeurs (formule, article, options, postes, import) sans fragment français → ${leaked.join(' · ') || 'aucun'}`);
    const want = lang === 'en' ? ['Choices offered: no item yet', 'Uncategorised', 'Move up', 'Move down', 'Your business', 'Import unavailable', 'Product', '(copy)']
      : ['الخيارات المقترحة: لا منتج بعد', 'بلا قسم', 'رفع', 'خفض', 'نشاطك', 'الاستيراد غير متاح', 'منتج', '(نسخة)'];
    const missing = want.filter((s) => !out.text.includes(s));
    assert(missing.length === 0, `menu-catalog ${lang} : les mêmes états sont bien rendus, traduits → ${missing.join(' · ') || 'tous présents'}`);
  }
}

// Contrat de revue, sans navigateur ni appel de traduction.
{
  const dish = { id: 'review', name: 'Crème', desc: 'Vanille', allergens: ['lait'] };
  const doc = { items: [dish] };
  M.apply(doc, 'en', { items: [{ id: 'review', name: 'Cream', desc: 'Vanilla' }] });
  assert(M.status(dish, 'en') === 'unreviewed', 'machine : à vérifier dès la génération');
  M.setManual(dish, 'en', dish.i18n.en.name, dish.i18n.en.desc);
  assert(M.status(dish, 'en') === 'manual', 'approbation sans modification acceptée');
  const saved = JSON.parse(JSON.stringify(dish));
  const clean = mw.sanitizeMenu({ items: [{ ...saved, price: 1, nutritionComplete: true, nutrition: { kcal: 1, protein: 0, carbs: 0, fat: 0, sugars: 0, salt: 0 } }] }).items[0];
  assert(clean.i18n.en.r && M.status(clean, 'en') === 'manual', 'approbation conservée après JSON et assainissement serveur');
  for (const patch of [{ name: 'Crème XL' }, { desc: 'Chocolat' }, { allergens: ['lait', 'oeufs'] }]) {
    const changed = { ...saved, ...patch };
    assert(M.status(changed, 'en') === 'unreviewed', 'source ou allergènes modifiés : validation invalidée');
  }
  assert(dish.name === 'Crème' && dish.desc === 'Vanille', 'revue : source française conservée');
  const guest = vm.createContext({});
  vm.runInContext(read('assets/orderpro-menu.js'), guest);
  const html = guest.KiwiOrderMenu.nutritionDetail({ nutrition: {}, allergens: ['lait'] }, k => k === 'allergen_lait' ? 'Milk' : k);
  assert(/lang="fr"/.test(html) && html.includes('Lait') && html.includes('Milk'), 'client : allergène non validé accompagné de la ligne française');
  assert(ws.includes('rmw-i18n-approve') && ws.includes("i18nStatusUnreviewed:"), 'éditeur : statut à vérifier et action approuver');
}

/* ── r18 i18n#2 / menu#0 : deux entités de même libellé ne s'héritent pas ─── */
{
  const M = loadResolver();
  const withI18n = (e, lang, name) => { e.i18n = Object.assign(e.i18n || {}, { [lang]: { name, m: 1 } }); return e; };
  const dish = withI18n({ id: 'it-jus', name: 'Jus', desc: '' }, 'en', 'Juice');
  const opt = withI18n({ id: 'ch-jus', name: 'Jus', desc: '' }, 'en', 'Fruit juice (side)');
  const bare = { id: 'ch-bare', name: 'Jus', desc: '' };
  const d = { cats: [], items: [dish], opts: [{ id: 'g1', name: 'Boisson', choices: [opt, bare] }] };
  M.index(d);
  const run = (fn) => fn();
  const got = run(() => [M.t('Jus', 'en'), M.t('Jus', 'en', 'it-jus'), M.t('Jus', 'en', 'ch-jus'), M.t('Jus', 'en', 'ch-bare'), M.name(bare, 'en'), M.name(opt, 'en')]);
  assert(got[0] === 'Jus', 't(str) : trois entités « Jus » sans traduction commune, le canonique est rendu, pas la première');
  assert(got[1] === 'Juice' && got[2] === 'Fruit juice (side)', 't(str, lang, id) : chaque entité garde sa traduction');
  assert(got[3] === 'Jus', 'une entité sans traduction fraîche n\'emprunte pas celle d\'une autre (jusqu\'ici : « Juice »)');
  assert(got[4] === 'Jus' && got[5] === 'Fruit juice (side)', 'name() : résolution par entité');
  const twin = withI18n({ id: 'a', name: 'Thé', desc: '' }, 'ar', 'شاي');
  const twin2 = withI18n({ id: 'b', name: 'Thé', desc: '' }, 'ar', 'شاي');
  M.index({ cats: [], items: [twin, twin2] });
  assert(run(() => M.t('Thé', 'ar')) === 'شاي', 'même libellé et même traduction : pas d\'ambiguïté, la traduction est utilisée');
}

console.log(failures ? `\nmenu-i18n-test : ${failures} échec(s)` : '\nmenu-i18n-test : tout passe');
process.exit(failures ? 1 : 0);
