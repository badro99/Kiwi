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
 * La page 404 a son propre cadre, plus léger (elle parle six langues) : seule
 * la zone head y est tenue, et 404/index.html en reste la copie exacte. */
import fs from 'node:fs';
import path from 'node:path';

import { header, footer } from './build-site.mjs';
import { ROOT, esc, stamp, plainText, LEGACY_FACES_V } from './site-chrome.mjs';
import { HOME } from '../content/site/manifest.mjs';
import CHROME from '../content/site/chrome.mjs';

const DOCS = [
  ['mentions-legales.html', 'legalNotice'],
  ['privacy.html', 'privacy'],
  ['terms.html', 'terms'],
  ['cookies.html', 'cookies'],
];

/* Les pages juridiques n'existent qu'en français : le menu de langue mène à
 * l'accueil anglais ou arabe. L'assistance parle trois langues à la même
 * adresse (?lang=, ancre #sup-xx pour un navigateur sans script). */
const homeRoutes = (self) => ({ fr: self, en: HOME.routes.en, ar: HOME.routes.ar });
const PAGES = [
  ...DOCS.map(([file]) => ({ file, kind: 'legal', locales: ['fr'], routes: homeRoutes('/' + file) })),
  { file: 'status.html', kind: 'status', locales: ['fr'], routes: homeRoutes('/status.html') },
  { file: 'support.html', kind: 'support', locales: ['fr', 'en', 'ar'], routes: { fr: '/support?lang=fr#sup-fr', en: '/support?lang=en#sup-en', ar: '/support?lang=ar#sup-ar' } },
  { file: '404.html', kind: '404', copies: ['404/index.html'] },
];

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
<link rel="stylesheet" href="/assets/site/legal.css?v=${stamp('assets/site/legal.css')}">
<script>document.documentElement.classList.add('js')</script>`;
}

/* Une page à une langue reçoit le cadre tel quel ; l'assistance reçoit les trois,
 * chacun dans un `data-chrome` que sa feuille et son script choisissent. */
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

function siteScripts() {
  return `<script src="/assets/liquid-lens.js?v=${stamp('assets/liquid-lens.js')}" defer></script>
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
        <p class="aside-help">${esc(T.help)} <a href="/support">${esc(T.support)}</a> · <a href="/status.html">${esc(T.status)}</a></p>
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

export function buildLegal(page, src) {
  let out = region(src, 'head', headAssets(), page.file);
  if (page.kind === '404') return out;
  out = region(out, 'header', perLocale(page, (l) => header(l, page.routes, '', false)), page.file);
  let tail = siteScripts();
  if (page.kind === 'legal') {
    const s = sections(out, page.file);
    out = region(s.src, 'aside', aside(page.file, s.list), page.file);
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
