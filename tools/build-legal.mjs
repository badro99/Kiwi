#!/usr/bin/env node
/* Le cadre des pages de confiance de kiwi-os.com : mentions légales,
 * confidentialité, conditions générales, cookies, assistance, état du service
 * et page 404.
 *
 *   node tools/build-legal.mjs            réécrit le cadre de ces pages
 *   node tools/build-legal.mjs --check    échoue si une page n'est plus à jour
 *
 * Ces pages restent écrites à la main : le texte juridique, les coordonnées et
 * les dates de mise à jour vivent dans le fichier HTML de chaque page, à la
 * racine du dépôt, et ce script n'y touche jamais. Il ne remplace que les zones
 * balisées `<!-- legal:nom -->…<!-- /legal:nom -->` :
 *   · head    les polices, assets/site/site.css et assets/site/legal.css, avec
 *             leurs estampilles (tools/asset-stamps.json) ;
 *   · header  l'en-tête de l'accueil (tools/build-site.mjs), une fois par langue
 *             de la page ;
 *   · aside   la liste des documents légaux et le sommaire, tiré des <h2> de
 *             l'article (rail fixe sur ordinateur, menu repliable au téléphone) ;
 *   · footer  le pied de page de l'accueil et les scripts du site.
 * Il pose aussi un `id` sur chaque <h2> de l'article qui n'en a pas, pour que
 * le sommaire y mène ; un id déjà posé (privacy.html#annuaire) ne change pas.
 *
 * Les langues. Les quatre documents juridiques n'existent qu'en français, et
 * personne ne les traduit à la machine : leur menu de langue garde le visiteur
 * sur la page et dit, en anglais et en arabe, que le document est en français ;
 * ouverts avec ?lang=en|ar (ou depuis une page /en/ ou /ar/ du site), ils
 * affichent en tête un court avis dans cette langue (zone `legal:notice`).
 * L'assistance, l'état du service et la page 404 parlent français, anglais et
 * arabe : chaque cadre est rendu dans un `data-chrome`, et le script de la page
 * garde celui de la langue choisie. La langue suit l'adresse (?lang=, ancre
 * #sup-xx, le chemin pour la 404), puis la page du site d'où l'on vient, sinon
 * le français ; jamais la langue du navigateur. */
import { phoneAsset } from './build-site.mjs';
import fs from 'node:fs';
import path from 'node:path';

import { header, footer, LIGHT } from './build-site.mjs';
import { ROOT, esc, stamp, plainText, LEGACY_FACES_V } from './site-chrome.mjs';
import { HOME } from '../content/site/manifest.mjs';
import CHROME from '../content/site/chrome.mjs';

const DOCS = [
  ['mentions-legales.html', 'legalNotice'],
  ['privacy.html', 'privacy'],
  ['terms.html', 'terms'],
  ['cookies.html', 'cookies'],
];

/* Les pages juridiques n'existent qu'en français ; l'assistance, l'état du
 * service et la 404 parlent trois langues à la même adresse (?lang=, ancre
 * #sup-xx pour l'assistance sans script, chemin demandé pour la 404). */
const TRI = ['fr', 'en', 'ar'];
const PAGES = [
  ...DOCS.map(([file]) => ({ file, kind: 'legal', locales: ['fr'], routes: { fr: '/' + file } })),
  {
    file: 'status.html', kind: 'status', locales: TRI,
    routes: { fr: '/status.html?lang=fr', en: '/status.html?lang=en', ar: '/status.html?lang=ar' },
    titles: { fr: 'État des services · Kiwi', en: 'Service status · Kiwi', ar: 'حالة الخدمات · Kiwi' },
  },
  {
    file: 'support.html', kind: 'support', locales: TRI,
    routes: { fr: '/support?lang=fr#sup-fr', en: '/support?lang=en#sup-en', ar: '/support?lang=ar#sup-ar' },
    titles: { fr: 'Assistance · Kiwi', en: 'Support · Kiwi', ar: 'المساعدة · Kiwi' },
  },
  { file: '404.html', kind: '404', locales: TRI, routes: HOME.routes, copies: ['404/index.html'] },
];

/* Le document reste en français ; ce qu'on en dit au visiteur anglophone ou
 * arabophone, dans sa langue. Jamais de traduction du texte juridique ici. */
const FRENCH_ONLY = {
  en: { menu: 'This document is in French only', note: 'This document is available in French only.', ask: 'Questions about it?', team: 'Our team answers in English', support: '/support?lang=en' },
  ar: { menu: 'هذه الوثيقة متوفرة بالفرنسية فقط', note: 'هذه الوثيقة متوفرة بالفرنسية فقط.', ask: 'لديك سؤال حولها؟', team: 'فريقنا يجيبك بالعربية', support: '/support?lang=ar' },
};

const T = {
  docs: 'Documents légaux',
  onPage: 'Sur cette page',
  sections: (n) => `${n} sections`,
  help: 'Une question ?',
  support: 'Assistance',
  status: 'État du service',
};

function headAssets() {
  return `<link rel="preload" href="/assets/fonts/inter-tight-latin.woff2?v=1" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/fonts/legacy-faces.css?v=${LEGACY_FACES_V}">
<link rel="stylesheet" href="/assets/site/site.css?v=${stamp('assets/site/site.css')}">
<link rel="stylesheet" href="/assets/site/icons.css?v=${stamp('assets/site/icons.css')}">
${LIGHT}
<link rel="stylesheet" href="/assets/site/legal.css?v=${stamp('assets/site/legal.css')}">
`;
}

/* Une page à une langue reçoit le cadre tel quel ; les pages à trois langues
 * reçoivent les trois, chacun dans un `data-chrome` que sa feuille et son
 * script choisissent. */
function perLocale(page, render) {
  if (page.locales.length === 1) return render(page.locales[0]);
  return page.locales.map((l) => `<div data-chrome="${l}" lang="${l}" dir="${CHROME[l].dir}">\n${render(l)}\n</div>`).join('\n');
}

const SCROLL_SPY = `<script>
/* Le sommaire : le menu du téléphone se referme au choix d'une section, et le
   rail de l'ordinateur marque la section en cours de lecture. */
(function () {
  var sheet = document.querySelector('.toc--sheet');
  if (sheet) sheet.addEventListener('click', function (e) { if (e.target.closest('a')) sheet.open = false; });
  var links = [].slice.call(document.querySelectorAll('.toc--rail a'));
  if (!links.length || !('IntersectionObserver' in window)) return;
  var mark = function (id) { links.forEach(function (a) { if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); }); };
  var seen = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) { if (entry.isIntersecting) mark(entry.target.id); });
  }, { rootMargin: '-110px 0px -65% 0px' });
  [].forEach.call(document.querySelectorAll('.legal-body h2[id]'), function (h) { seen.observe(h); });
})();
</script>`;

/* Le choix de la langue, avant les scripts différés (site.js lit l'en-tête qui
 * reste). L'adresse d'abord (?lang=, l'ancre #sup-xx de l'assistance), puis la
 * page du site d'où l'on arrive (/en/…, /ar/… : le pied de page anglais ou
 * arabe mène ici sans ?lang=), puis la langue choisie dans l'appli Kiwi
 * (kiwiLang), sinon le français. Jamais la langue du navigateur.
 *   · page à trois langues : html prend la langue et le sens, le titre suit,
 *     seuls l'en-tête et le pied de page de cette langue restent ;
 *   · document en français seul : l'avis de cette langue s'affiche, et les
 *     liens vers les autres documents gardent ?lang= pour qu'il les suive. */
function chooser(page) {
  const multi = page.locales.length > 1;
  return `<script>
(function () {
  var d = document, h = d.documentElement, L = ['fr', 'en', 'ar'], pick = null;
  try { var q = new URLSearchParams(location.search).get('lang'); if (L.indexOf(q) >= 0) pick = q; } catch (_) {}
  if (!pick) { var m = /^#sup-(fr|en|ar)$/.exec(location.hash); if (m) pick = m[1]; }
  if (!pick) { try { var r = new URL(d.referrer); var p = r.origin === location.origin && /^\\/(en|ar)(\\/|$)/.exec(r.pathname); if (p) pick = p[1]; } catch (_) {} }
  /* L'appli Kiwi ouvre l'assistance sans ?lang= (#mot-de-passe-oublie…) : la
   * langue que l'utilisateur y a choisie passe avant le français par défaut. */
  if (!pick) { try { var k = localStorage.getItem('kiwiLang'); if (L.indexOf(k) >= 0) pick = k; } catch (_) {} }
  pick = pick || 'fr';
  h.setAttribute('data-page-lang', pick);${multi ? `
  var TITLE = ${JSON.stringify(page.titles)};
  h.lang = pick; h.dir = pick === 'ar' ? 'rtl' : 'ltr'; d.title = TITLE[pick];
  [].forEach.call(d.querySelectorAll('[data-chrome]'), function (el) { if (el.getAttribute('data-chrome') !== pick) el.remove(); });` : `
  if (pick === 'fr') return;
  var note = d.querySelector('[data-lang-note="' + pick + '"]'); if (note) note.hidden = false;
  [].forEach.call(d.querySelectorAll('a[href]'), function (a) {
    if (/^\\/(mentions-legales|privacy|terms|cookies)\\.html$/.test(a.getAttribute('href'))) a.setAttribute('href', a.getAttribute('href') + '?lang=' + pick);
  });`}
})();
</script>`;
}

/* Le menu de langue d'un document en français seul : le français est la page
 * elle-même ; l'anglais et l'arabe restent sur la page (?lang=, qui affiche
 * l'avis) et disent, dans leur langue, que le document n'existe qu'en français. */
function frenchOnlyMenu(headerHtml, self) {
  const items = TRI.map((code) => {
    const name = esc(CHROME[code].languageName);
    if (code === 'fr') return `<a href="${esc(self)}" hreflang="fr" lang="fr" aria-current="true"><b>FR</b>${name}</a>`;
    return `<a class="lang-fr-only" href="${esc(self)}?lang=${code}" lang="${code}"><b>${code.toUpperCase()}</b><span dir="${CHROME[code].dir}"><span>${name}</span><small>${esc(FRENCH_ONLY[code].menu)}</small></span></a>`;
  }).join('');
  const re = /(<details class="language-menu">[\s\S]*?<div class="menu-pop"[^>]*>)[\s\S]*?(<\/div>\s*<\/details>)/;
  if (!re.test(headerHtml)) throw new Error(`${self}: menu de langue introuvable dans l'en-tête`);
  return headerHtml.replace(re, (_, open, close) => open + items + close);
}

/* L'avis en tête d'un document en français seul, caché tant que la langue
 * choisie est le français. */
function notices() {
  return `<div class="wrap lang-notes">${['en', 'ar'].map((code) => {
    const t = FRENCH_ONLY[code];
    return `<p class="lang-note" data-lang-note="${code}" lang="${code}" dir="${CHROME[code].dir}" role="note" hidden><i class="ms ms--translate" aria-hidden="true"></i><span>${esc(t.note)} ${esc(t.ask)} <a href="${esc(t.support)}">${esc(t.team)}</a>.</span></p>`;
  }).join('')}</div>`;
}

function siteScripts() {
  return `<script src="${phoneAsset}" defer></script>
<script src="/assets/trades.js?v=${stamp('assets/trades.js')}" defer></script>
<script src="/assets/landing-demo-funnel.js?v=${stamp('assets/landing-demo-funnel.js')}" defer></script>
<script src="/assets/liquid-lens.js?v=${stamp('assets/liquid-lens.js')}" defer></script>
<script src="/assets/site/site.js?v=${stamp('assets/site/site.js')}" defer></script>`;
}

const slug = (text) => plainText(text)
  .replace(/^\d+(\.\d+)*\.?\s*/, '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';

/* Pose les id manquants sur les <h2> de l'article et rend la liste du sommaire. */
function sections(src, file) {
  const m = /(<article class="legal-body"[^>]*>)([\s\S]*?)(<\/article>)/.exec(src);
  if (!m) throw new Error(`${file}: <article class="legal-body"> introuvable`);
  const used = new Set();
  const list = [];
  const body = m[2].replace(/<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g, (all, attrs = '', inner) => {
    const has = /\sid="([^"]+)"/.exec(attrs);
    let id = has ? has[1] : slug(inner);
    if (!has) { let n = 2; const base = id; while (used.has(id)) id = `${base}-${n++}`; }
    used.add(id);
    list.push({ id, text: plainText(inner) });
    return has ? all : `<h2 id="${id}"${attrs}>${inner}</h2>`;
  });
  return { src: src.slice(0, m.index) + m[1] + body + m[3] + src.slice(m.index + m[0].length), list };
}

function tocItems(list) {
  return list.map(({ id, text }) => {
    const n = /^(\d+)\.\s*(.+)$/.exec(text);
    return `<li><a href="#${esc(id)}"><span class="toc-n" aria-hidden="true">${n ? n[1].padStart(2, '0') : '·'}</span><span>${esc(n ? n[2] : text)}</span></a></li>`;
  }).join('');
}

function aside(file, list) {
  const c = CHROME.fr;
  const docs = DOCS.map(([href, key]) => `<li><a href="/${href}"${href === file ? ' aria-current="page"' : ''}>${esc(c[key])}</a></li>`).join('');
  return `<aside class="legal-aside">
      <div class="legal-aside-inner">
        <nav class="docs-nav" aria-label="${esc(T.docs)}"><p class="aside-h" aria-hidden="true">${esc(T.docs)}</p><ul>${docs}</ul></nav>
        <nav class="toc toc--rail" aria-label="${esc(T.onPage)}"><p class="aside-h" aria-hidden="true">${esc(T.onPage)}</p><ol>${tocItems(list)}</ol></nav>
        <p class="aside-help">${esc(T.help)} <a href="/support">${esc(T.support)}</a> · <a href="/status">${esc(T.status)}</a></p>
      </div>
    </aside>
    <details class="toc toc--sheet">
      <summary><span>${esc(T.onPage)}</span><span class="toc-count">${esc(T.sections(list.length))}</span><i class="ms ms--expand" aria-hidden="true"></i></summary>
      <nav aria-label="${esc(T.onPage)}"><ol>${tocItems(list)}</ol></nav>
    </details>`;
}

function region(src, name, html, file) {
  const re = new RegExp(`(<!-- legal:${name} -->)[\\s\\S]*?(<!-- /legal:${name} -->)`);
  if (!re.test(src)) throw new Error(`${file}: zone <!-- legal:${name} --> introuvable`);
  return src.replace(re, (_, open, close) => `${open}\n${html}\n${close}`);
}

/* Aperçu de partage : titre, description et adresse lus dans la page même,
 * pour qu'un lien collé dans WhatsApp ou LinkedIn montre une carte. */
function social(page, src) {
  if (page.kind === '404') return '';
  const pick = (re) => (src.match(re) || [])[1] || '';
  const attr = (v) => v.replace(/"/g, '&quot;');
  const title = pick(/<title>([^<]*)<\/title>/), desc = pick(/<meta name="description" content="([^"]*)"/);
  const url = pick(/<link rel="canonical" href="([^"]*)"/);
  return `
<meta property="og:type" content="website">
<meta property="og:site_name" content="Kiwi">
<meta property="og:locale" content="fr_MA">
<meta property="og:title" content="${attr(title)}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://kiwi-os.com/assets/site/share/${page.file.replace('.html','')}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="${attr(title)}">
<meta name="twitter:title" content="${attr(title)}">
<meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="https://kiwi-os.com/assets/site/share/${page.file.replace('.html','')}.jpg">
<meta name="twitter:image:alt" content="${attr(title)}">
<meta name="twitter:card" content="summary_large_image">`;
}

export function buildLegal(page, src) {
  let out = region(src, 'head', headAssets() + social(page, src), page.file);
  out = out.replace('<meta name="theme-color" content="#000000">', '<meta name="theme-color" content="#0A0F0D">');
  const legal = page.kind === 'legal';
  const top = (l) => {
    const html = header(l, page.routes, '', page.kind === '404');
    return legal ? frenchOnlyMenu(html, page.routes.fr) : html;
  };
  out = region(out, 'header', perLocale(page, top), page.file);
  /* La 404 choisit sa langue d'après le chemin demandé (son propre script). */
  let tail = (page.kind === '404' ? '' : chooser(page) + '\n') + siteScripts();
  if (legal) {
    const s = sections(out, page.file);
    out = region(s.src, 'aside', aside(page.file, s.list), page.file);
    out = region(out, 'notice', notices(), page.file);
    tail += '\n' + SCROLL_SPY;
  }
  return region(out, 'footer', perLocale(page, (l) => footer(l)) + '\n' + tail, page.file);
}

export function legalPages() {
  return PAGES.map((page) => {
    const file = path.join(ROOT, page.file);
    const html = buildLegal(page, fs.readFileSync(file, 'utf8'));
    return { page, files: [page.file, ...(page.copies || [])], html };
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'tools', 'build-legal.mjs');
if (isMain) {
  const check = process.argv.includes('--check');
  const drift = [];
  for (const { files, html } of legalPages()) {
    for (const rel of files) {
      const file = path.join(ROOT, rel);
      if (check) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== html) drift.push(rel); continue; }
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== html) { fs.writeFileSync(file, html); console.log(`built ${rel}`); }
    }
  }
  if (drift.length) {
    console.error(`build-legal --check: ${drift.length} page(s) à reconstruire (node tools/build-legal.mjs):\n  ${drift.join('\n  ')}`);
    process.exit(1);
  }
}
