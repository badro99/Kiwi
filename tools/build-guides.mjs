#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import { COMPANY, APP_STORE, INSTAGRAM } from '../content/site/company.mjs';
import path from 'node:path';

import {
  LEGACY_FACES_V, ROOT, SITE, UI, absolute, alternateLinks as chromeAlternates, esc, header as chromeHeader,
  icon, json, localizeFooterAnchors, plainText, sitemapRow as chromeSitemapRow, stamp, writeOrCheck as chromeWriteOrCheck,
} from './site-chrome.mjs';
import { FEATURE_HUB, FEATURE_LOCALES, FEATURE_PAGES, FEATURES_MODIFIED } from '../content/features/manifest.mjs';
import { buyer, callback } from '../content/site/buyer.mjs';
import { decisions, routes as buyerRoutes } from '../content/site/decisions.mjs';
import { FEATURE_LINKS, SITE_LOCALES, SITE_MODIFIED, TRADES, COMMERCE } from '../content/site/manifest.mjs';
import { prices as PRICES } from './landing-pricing.mjs';

import {
  ASSET_VERSIONS, CATEGORIES, FEATURED, GOALS, HUBS, LANDING_LOCALES, PATHS, PUBLISHED_LOCALES,
  TOPIC_CARDS, TOPIC_CATEGORY, TOPIC_GOALS, TOPICS,
} from '../content/guides/manifest.mjs';
import { AURA, subpageFooter, subpageHeader, subpageScripts, subpageStyles, trialCta } from './subpage-chrome.mjs';

const CHECK = process.argv.includes('--check');



/* ── Bibliothèque · libellés localisés ───────────────────────────────────────
 * Le chrome (navigation, langues, liens d'évitement) vit dans UI ci-dessus.
 * Ici vivent uniquement les libellés de la bibliothèque : recherche, tri,
 * filtres, états vides et parcours. Les trois langues sont rédigées, pas
 * traduites mot à mot, et l'arabe isole chaque nombre avec <bdi dir="ltr">
 * pour que « 9 min » ne se réordonne pas au milieu d'une phrase RTL. */
/* Un nombre arabe et son nom accordé : un, deux (le duel, sans chiffre),
 * 3 à 10 (pluriel), 11 et plus (singulier accusatif). Le chiffre est isolé
 * dans <bdi dir="ltr"> comme partout ailleurs. */
const arCount = (n, [one, two, few, many]) => (n === 1 ? one : n === 2 ? two : `<bdi dir="ltr">${n}</bdi> ${n >= 3 && n <= 10 ? few : many}`);

const LIB = Object.freeze({
  fr: {
    toolsLabel: 'Rechercher et filtrer les guides',
    searchLabel: 'Rechercher un guide',
    searchPlaceholder: 'Rechercher un sujet, une question ou un guide…',
    searchPlaceholderShort: 'Un sujet, une question…',
    searchHelp: 'La recherche porte sur les titres, les résumés, les catégories et les mots-clés. Tout se passe dans votre navigateur, sans compte ni envoi de données.',
    goalsTitle: 'Commencez par le problème à régler',
    goalsLabel: 'Filtrer les guides par problème',
    allGoals: 'Tous les guides',
    featuredTitle: 'À lire en premier',
    gridTitle: 'La bibliothèque',
    read: 'Lire le guide',
    category: 'Catégorie',
    minutes: (n) => `${n} min de lecture`,
    updated: (d) => `Mis à jour le ${d}`,
    published: (d) => `Publié le ${d}`,
    filteredOne: (total) => `{n} guide affiché sur ${total}`,
    filteredMany: (total) => `{n} guides affichés sur ${total}`,
    emptyTitle: 'Aucun guide ne correspond à cette combinaison.',
    emptyBody: 'Essayez un autre mot, une autre catégorie, ou revenez à la bibliothèque complète.',
    reset: 'Réinitialiser les filtres',
    pathsTitle: 'Parcours guidés',
    pathsDeck: 'Les mêmes guides, lus dans l’ordre où la décision se prend.',
    step: (n) => `Étape ${n}`,
    pathLength: (n) => `${n} guides`,
    factGuides: 'Guides publiés', factLanguages: 'Langues', factUpdated: 'Dernière révision',
    ctaDemo: 'Voir Kiwi sur votre restaurant',
  },
  en: {
    toolsLabel: 'Search and filter the guides',
    searchLabel: 'Search a guide',
    searchPlaceholder: 'Search a topic, a question or a guide…',
    searchPlaceholderShort: 'A topic, a question…',
    searchHelp: 'Search covers titles, summaries, categories and keywords. It runs in your browser, with no account and nothing sent anywhere.',
    goalsTitle: 'Start from the problem to solve',
    goalsLabel: 'Filter the guides by problem',
    allGoals: 'All guides',
    featuredTitle: 'Start here',
    gridTitle: 'The library',
    read: 'Read the guide',
    category: 'Category',
    minutes: (n) => `${n} min read`,
    updated: (d) => `Updated ${d}`,
    published: (d) => `Published ${d}`,
    filteredOne: (total) => `{n} of ${total} guides shown`,
    filteredMany: (total) => `{n} of ${total} guides shown`,
    emptyTitle: 'No guide matches this combination.',
    emptyBody: 'Try another word, another category, or go back to the full library.',
    reset: 'Reset filters',
    pathsTitle: 'Guided paths',
    pathsDeck: 'The same guides, read in the order the decision gets made.',
    step: (n) => `Step ${n}`,
    pathLength: (n) => `${n} guides`,
    factGuides: 'Published guides', factLanguages: 'Languages', factUpdated: 'Last reviewed',
    ctaDemo: 'See Kiwi on your restaurant',
  },
  ar: {
    toolsLabel: 'ابحث في الأدلة وصنفها',
    searchLabel: 'ابحث عن دليل',
    searchPlaceholder: 'ابحث عن موضوع أو سؤال أو دليل…',
    searchPlaceholderShort: 'موضوع أو سؤال…',
    searchHelp: 'يشمل البحث العناوين والملخصات والتصنيفات والكلمات المفتاحية. يعمل داخل متصفحك، دون حساب ودون إرسال أي بيانات.',
    goalsTitle: 'ابدأ من المشكلة التي تريد حلها',
    goalsLabel: 'تصفية الأدلة حسب المشكلة',
    allGoals: 'كل الأدلة',
    featuredTitle: 'ابدأ من هنا',
    gridTitle: 'المكتبة',
    read: 'اقرأ الدليل',
    category: 'التصنيف',
    /* L'arabe accorde le nom au nombre : 3 à 10 au pluriel, 11 et plus au
     * singulier accusatif. « دقيقة قراءة » était un calque de « min de lecture ». */
    minutes: (n) => `تُقرأ في ${arCount(n, ['دقيقة', 'دقيقتين', 'دقائق', 'دقيقة'])}`,
    updated: (d) => `حُدّث في ${d}`,
    published: (d) => `نُشر في ${d}`,
    filteredOne: (total) => `النتائج: <bdi dir="ltr">{n}</bdi> من أصل <bdi dir="ltr">${total}</bdi>`,
    filteredMany: (total) => `النتائج: <bdi dir="ltr">{n}</bdi> من أصل <bdi dir="ltr">${total}</bdi>`,
    emptyTitle: 'لا يوجد دليل بهذه المعايير.',
    emptyBody: 'جرّب كلمة أخرى أو تصنيفا آخر، أو ارجع إلى المكتبة كاملة.',
    reset: 'إلغاء التصفية',
    pathsTitle: 'مسارات قراءة',
    pathsDeck: 'نفس الأدلة، بالترتيب الذي يُتّخذ به القرار.',
    step: (n) => `الخطوة <bdi dir="ltr">${n}</bdi>`,
    pathLength: (n) => arCount(n, ['دليل واحد', 'دليلان', 'أدلة', 'دليلا']),
    factGuides: 'أدلة منشورة', factLanguages: 'اللغات', factUpdated: 'آخر مراجعة',
    ctaDemo: 'شاهد Kiwi في مطعمك',
  },
});

/* Le temps de lecture est MESURÉ, jamais saisi à la main : il vient du
 * fragment réellement publié, donc il ne peut pas mentir sur la longueur du
 * texte. L'arabe compte moins de mots pour la même idée, d'où un débit plus
 * bas. */
/* 160 mots/minute, pas les 250 d'un texte de magazine : ces guides portent des
 * formules, des tableaux et des conversions d'unités, qu'on relit. L'arabe dit
 * la même chose en moins de mots, d'où un débit plus bas pour une durée
 * comparable. Les durées écrites à la main variaient de 130 à 216 mots/minute
 * d'un guide à l'autre, et la carte ne pouvait donc pas s'accorder avec
 * l'article. Une seule formule mesurée remplace les sept estimations. */
const WORDS_PER_MINUTE = Object.freeze({ fr: 160, en: 160, ar: 150 });
const DATE_LOCALE = Object.freeze({ fr: 'fr-FR', en: 'en-US', ar: 'ar-u-nu-latn' });


function readingMinutes(fragment, locale) {
  const words = plainText(fragment).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE[locale]));
}

const formatDate = (iso, locale) => new Intl.DateTimeFormat(DATE_LOCALE[locale], {
  timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
}).format(new Date(iso));


/* FAQPage n'est émis que si la page MONTRE vraiment une FAQ : on lit les
 * paires <summary>/<p> du fragment publié. Un balisage qui décrirait des
 * questions absentes de l'écran est une donnée structurée invalide, et Google
 * la sanctionne. `loyalty` n'a pas de section FAQ, donc n'en reçoit pas. */
function faqEntries(fragment) {
  const section = fragment.match(/<section class="faq"[\s\S]*?<\/section>/);
  if (!section) return [];
  return [...section[0].matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)]
    .map((match) => ({ question: plainText(match[1]), answer: plainText(match[2]) }))
    .filter((entry) => entry.question && entry.answer);
}

const outputPath = (route) => path.join(ROOT, route.replace(/^\//, ''), 'index.html');
const contentPath = (id, locale) => path.join(ROOT, 'content', 'guides', 'pages', id, `${locale}.html`);
/* `assets/liquid-lens.js` est la lentille liquide du produit (CLAUDE.md §4 :
 * « never invent a different selection style »). On la référence SANS `?v=`,
 * volontairement : son estampille appartient au cycle de `tools/bump-stamp.js`,
 * qui ne connaît pas les pages de guides générées. Figer un numéro ici le
 * laisserait diverger en silence, exactement le piège de §3. `_headers` sert
 * `/assets/*` en `max-age=3600, stale-while-revalidate`, donc une correction de
 * la lentille atteint les guides en une heure au plus, sans estampille. */
const landingRoutes = Object.freeze(Object.fromEntries(LANDING_LOCALES.map((locale) => [locale, `/${locale}/`])));
const hubRoutes = Object.freeze(Object.fromEntries(PUBLISHED_LOCALES.map((locale) => [locale, `/${locale}/guides/`])));

const clusters = [
  { id: 'hub', routes: hubRoutes, pages: HUBS, type: 'hub' },
  ...TOPICS.map((topic) => ({ ...topic, type: 'article' })),
];


function validateManifest() {
  if (PUBLISHED_LOCALES.join(',') !== 'fr,en,ar') throw new Error('published locales must be exactly fr, en and ar');
  const ids = new Set();
  const routes = new Set();
  const images = new Set();

  for (const cluster of clusters) {
    if (ids.has(cluster.id)) throw new Error(`duplicate guide id: ${cluster.id}`);
    ids.add(cluster.id);
    for (const locale of PUBLISHED_LOCALES) {
      const route = cluster.routes[locale];
      const page = cluster.pages[locale];
      if (!route || !page) throw new Error(`${cluster.id}: missing ${locale} route or metadata`);
      if (!route.startsWith(`/${locale}/guides/`) || !route.endsWith('/')) {
        throw new Error(`${cluster.id}/${locale}: invalid localized route ${route}`);
      }
      if (routes.has(route)) throw new Error(`duplicate guide route: ${route}`);
      routes.add(route);
      for (const field of ['title', 'description', 'ogTitle', 'ogDescription', 'image', 'imageAlt']) {
        if (typeof page[field] !== 'string' || !page[field].trim()) throw new Error(`${cluster.id}/${locale}: missing ${field}`);
      }
      if (cluster.type === 'article' && (!page.section || !/^\d{4}-\d{2}-\d{2}T/.test(page.datePublished) || !/^\d{4}-\d{2}-\d{2}T/.test(page.dateModified))) {
        throw new Error(`${cluster.id}/${locale}: article section or publication dates are invalid`);
      }
      if (images.has(page.image)) throw new Error(`social image reused: ${page.image}`);
      images.add(page.image);
      if (!fs.existsSync(path.join(ROOT, page.image))) throw new Error(`${cluster.id}/${locale}: missing ${page.image}`);
      if (cluster.type === 'article') {
        const summary = TOPIC_CARDS[cluster.id] && TOPIC_CARDS[cluster.id][locale];
        if (typeof summary !== 'string' || !summary.trim()) {
          throw new Error(`${cluster.id}/${locale}: résumé de carte manquant dans TOPIC_CARDS`);
        }
        if (summary.includes('\u2014')) throw new Error(`${cluster.id}/${locale}: le résumé de carte contient un tiret cadratin`);
      }
    }
    if (cluster.type !== 'article') continue;
    const categoryId = TOPIC_CATEGORY[cluster.id];
    if (!CATEGORIES.some((category) => category.id === categoryId)) {
      throw new Error(`${cluster.id}: catégorie inconnue ou absente (${categoryId})`);
    }
    const goals = TOPIC_GOALS[cluster.id] || [];
    if (!goals.length) throw new Error(`${cluster.id}: aucun objectif déclaré dans TOPIC_GOALS`);
    for (const goal of goals) {
      if (!GOALS.some((entry) => entry.id === goal)) throw new Error(`${cluster.id}: objectif inconnu ${goal}`);
    }
  }

  /* Un parcours ou une mise en avant qui pointerait vers un sujet retiré
   * produirait un lien mort dans les trois langues à la fois. */
  const topicIds = new Set(TOPICS.map((topic) => topic.id));
  for (const id of FEATURED) {
    if (!topicIds.has(id)) throw new Error(`FEATURED renvoie à un sujet inexistant: ${id}`);
  }
  if (FEATURED.length > 3) throw new Error('FEATURED ne doit pas dépasser trois guides');
  for (const path of PATHS) {
    if (path.steps.length < 2 || path.steps.length > 4) {
      throw new Error(`parcours ${path.id}: il faut entre deux et quatre guides`);
    }
    if (new Set(path.steps).size !== path.steps.length) {
      throw new Error(`parcours ${path.id}: un guide y figure deux fois`);
    }
    for (const step of path.steps) {
      if (!topicIds.has(step)) throw new Error(`parcours ${path.id} renvoie à un sujet inexistant: ${step}`);
    }
    for (const locale of PUBLISHED_LOCALES) {
      if (!path.titles[locale] || !path.decks[locale]) {
        throw new Error(`parcours ${path.id}: titre ou chapeau ${locale} manquant`);
      }
    }
  }
  for (const group of [CATEGORIES, GOALS]) {
    for (const entry of group) {
      for (const locale of PUBLISHED_LOCALES) {
        if (!entry.labels[locale]) throw new Error(`libellé ${locale} manquant pour ${entry.id}`);
      }
    }
  }
}

const fragmentCache = new Map();
function readFragment(cluster, locale) {
  const key = `${cluster.id}/${locale}`;
  if (fragmentCache.has(key)) return fragmentCache.get(key);
  let value = loadFragment(cluster, locale);
  if (cluster.id === 'pos') {
    const example = proExample(locale);
    value = value.replace(/(<section class="faq"[\s\S]*?<\/summary>\s*<p>[\s\S]*?)(<\/p>)/, (_, answer, end) =>
      answer + ' <a href="' + buyerRoutes.price[locale] + '#pro">' + example + '</a>' + end);
  }
  fragmentCache.set(key, value);
  return value;
}

function loadFragment(cluster, locale) {
  const file = contentPath(cluster.id, locale);
  if (!fs.existsSync(file)) throw new Error(`${path.relative(ROOT, file)} is missing`);
  const source = fs.readFileSync(file, 'utf8').trim();
  const expectedId = cluster.type === 'hub' ? 'guides' : 'article';
  if (!source.startsWith(`<main id="${expectedId}"`) || !source.endsWith('</main>')) {
    throw new Error(`${path.relative(ROOT, file)} must contain only <main id="${expectedId}">…</main>`);
  }
  if ((source.match(/<main\b/g) || []).length !== 1 || (source.match(/<h1\b/g) || []).length !== 1) {
    throw new Error(`${path.relative(ROOT, file)} must contain exactly one main and one h1`);
  }
  return source;
}

/* ── Bibliothèque · balisage généré ──────────────────────────────────────────
 * Les cartes, objectifs, mises en avant et parcours sont PRODUITS depuis le
 * manifeste, pas écrits à la main dans les trois fragments du hub. C'est la
 * seule façon de garantir que FR, EN et AR listent exactement les mêmes
 * guides.
 *
 * Refonte d'octobre 2026 (audit design H4 à H10) : chaque guide apparaît UNE
 * fois. Les guides mis en avant ouvrent la grille au lieu d'être répétés dans
 * une section à part ; un seul filtre, par problème, remplace le doublon
 * objectifs + catégories + tri ; les motifs abstraits cèdent la place à une
 * icône Material Symbols par sujet, qui dit de quoi parle le guide. */
const TOPIC_ICONS = Object.freeze({
  pos: 'point_of_sale', food: 'calculate', stock: 'inventory_2', menu: 'menu_book',
  breakEven: 'monitoring', openRestaurant: 'storefront', loyalty: 'favorite',
});


/* Le texte sur lequel porte la recherche. Il réunit ce que le visiteur voit
 * (titre, résumé, catégorie) et ce qu'il pourrait taper (rubrique éditoriale,
 * mots du slug). Il est produit ici, donc il ne peut pas décrire un guide
 * autrement que la carte elle-même. */
function searchHaystack(topic, locale, categoryLabel) {
  const page = topic.pages[locale];
  const slugWords = decodeURI(topic.routes[locale])
    .replace(/^\/[a-z]{2}\/guides\//, '').replace(/\/$/, '').replace(/-/g, ' ');
  return plainText([
    page.ogTitle, TOPIC_CARDS[topic.id][locale], categoryLabel,
    page.section, slugWords, page.description,
  ].join(' ')).toLowerCase();
}

function guideCard(topic, locale, position, { featured = false, lead = false } = {}) {
  const page = topic.pages[locale];
  const lib = LIB[locale];
  const route = topic.routes[locale];
  const category = CATEGORIES.find((entry) => entry.id === TOPIC_CATEGORY[topic.id]);
  const categoryLabel = category.labels[locale];
  const minutes = readingMinutes(readFragment(topic, locale), locale);
  const modified = page.dateModified.slice(0, 10);
  const published = page.datePublished.slice(0, 10);
  const freshened = modified !== published;
  const dateLabel = freshened ? lib.updated(formatDate(modified, locale)) : lib.published(formatDate(published, locale));
  const goals = (TOPIC_GOALS[topic.id] || []).join(' ');
  const headingId = `card-${esc(topic.id)}`;
  const classes = ['guide-card', featured && 'guide-card--featured', lead && 'guide-card--lead'].filter(Boolean).join(' ');

  return `<li class="${classes}" data-guide`
    + ` data-id="${esc(topic.id)}" data-category="${esc(category.id)}" data-goals="${esc(goals)}"`
    + ` data-modified="${esc(modified)}" data-reading="${minutes}" data-order="${position}"`
    + ` data-haystack="${esc(searchHaystack(topic, locale, categoryLabel))}">`
    + `<article aria-labelledby="${headingId}">`
    + `<a class="card-link" href="${esc(route)}" data-guide-link="${esc(topic.id)}">`
    + `<span class="card-top"><span class="card-icon" role="img" aria-label="${esc(page.imageAlt)}">${icon(TOPIC_ICONS[topic.id] || 'description')}</span>`
    + `<span class="card-category">${esc(categoryLabel)}</span>`
    + (featured ? `<span class="card-flag">${esc(lib.featuredTitle)}</span>` : '')
    + `</span>`
    + `<h3 class="card-title" id="${headingId}">${esc(page.ogTitle)}</h3>`
    + `<span class="card-summary">${esc(TOPIC_CARDS[topic.id][locale])}</span>`
    + `<span class="card-meta"><span class="card-reading">${lib.minutes(minutes)}</span>`
    + `<span class="card-dot" aria-hidden="true"></span>`
    + `<time datetime="${esc(modified)}">${dateLabel}</time>`
    + `<span class="card-go">${icon('arrow_forward')}<span class="visually-hidden">${esc(lib.read)}</span></span></span>`
    + `</a></article></li>`;
}

/* La recherche et le filtre par problème vivent dans l'en-tête sombre du hub
 * (jeton <!--GUIDES_SEARCH--> des fragments) : c'est la première chose qu'un
 * visiteur voit, au lieu d'un premier guide relégué à 1 480 px sur iPhone. */
function searchMarkup(locale) {
  const lib = LIB[locale];
  const goalPills = [
    `<li><button type="button" class="goal-pill" data-goal="" aria-pressed="true">${esc(lib.allGoals)}</button></li>`,
    ...GOALS.map((goal) => `<li><button type="button" class="goal-pill" data-goal="${esc(goal.id)}" aria-pressed="false">${esc(goal.labels[locale])}</button></li>`),
  ].join('');
  return `<div class="library-tools" data-library-tools role="search" aria-label="${esc(lib.toolsLabel)}">
<div class="search-field"><label class="visually-hidden" for="guides-search">${esc(lib.searchLabel)}</label>
${icon('search', 'search-icon')}
<input type="search" id="guides-search" data-guides-search placeholder="${esc(lib.searchPlaceholder)}" data-placeholder-short="${esc(lib.searchPlaceholderShort)}" autocomplete="off" spellcheck="false" aria-describedby="guides-search-help"></div>
<p class="visually-hidden" id="guides-search-help">${esc(lib.searchHelp)}</p>
<nav class="goal-rail" aria-labelledby="goals-title">
<h2 class="rail-title" id="goals-title">${esc(lib.goalsTitle)}</h2>
<div role="group" aria-label="${esc(lib.goalsLabel)}"><ul class="goal-list">${goalPills}</ul></div>
</nav>
</div>`;
}

function libraryMarkup(locale) {
  const lib = LIB[locale];
  const total = TOPICS.length;
  /* Les guides mis en avant d'abord, le premier en grand, puis les autres dans
   * l'ordre du manifeste : une seule liste, chaque guide une seule fois. */
  const featured = FEATURED.map((id) => TOPICS.find((topic) => topic.id === id)).filter(Boolean);
  const ordered = [...featured, ...TOPICS.filter((topic) => !FEATURED.includes(topic.id))];
  const cards = ordered.map((topic, index) => guideCard(topic, locale, index + 1, {
    featured: FEATURED.includes(topic.id), lead: index === 0,
  })).join('');

  const paths = PATHS.map((path) => {
    const steps = path.steps.map((id, index) => {
      const topic = TOPICS.find((entry) => entry.id === id);
      if (!topic) return '';
      const step = locale === 'ar' ? `<bdi dir="ltr">${index + 1}</bdi>` : String(index + 1);
      return `<li><a href="${esc(topic.routes[locale])}" data-path-link="${esc(path.id)}">`
        + `<span class="path-step" aria-label="${esc(plainText(lib.step(index + 1)))}">${step}</span>`
        + `<span class="path-name">${esc(topic.pages[locale].ogTitle)}</span></a></li>`;
    }).join('');
    return `<li class="path-card"><h3>${esc(path.titles[locale])}</h3>`
      + `<p>${esc(path.decks[locale])}</p>`
      + `<ol class="path-steps">${steps}</ol>`
      + `<p class="path-length">${lib.pathLength(path.steps.length)}</p></li>`;
  }).join('');

  /* Le total publié est déjà dans les faits de l'en-tête (« Guides publiés 7 »,
   * juste au-dessus) : le compteur de la bibliothèque reste vide tant que rien
   * n'est filtré et ne parle que pour dire combien de guides sont affichés. */
  return `<div class="library" data-guides-library>
<section class="library-all" aria-labelledby="all-title">
<div class="section-rule"><h2 id="all-title">${esc(lib.gridTitle)}</h2>
<p class="library-count" data-guides-count role="status" aria-live="polite" data-count-total="" data-count-one="${esc(lib.filteredOne(total))}" data-count-many="${esc(lib.filteredMany(total))}"></p></div>
<ol class="guide-grid" data-guides-grid>${cards}</ol>
<div class="library-empty" data-guides-empty hidden>
<p class="empty-title">${esc(lib.emptyTitle)}</p>
<p class="empty-body">${esc(lib.emptyBody)}</p>
<button type="button" class="button button--outline" data-guides-reset>${esc(lib.reset)}</button>
</div>
</section>
<section class="paths" aria-labelledby="paths-title">
<div class="section-rule"><h2 id="paths-title">${esc(lib.pathsTitle)}</h2><p>${esc(lib.pathsDeck)}</p></div>
<ol class="paths-grid">${paths}</ol>
</section>
</div>`;
}

/* Précédent / suivant suit l'ordre du manifeste, donc il ne peut pas pointer
 * vers un guide retiré ni oublier un guide ajouté. */
function articleSequence(cluster, locale) {
  const index = TOPICS.findIndex((topic) => topic.id === cluster.id);
  if (index < 0) return '';
  const ui = UI[locale];
  const link = (topic, rel, label) => {
    if (!topic) return '';
    return `<a class="sequence-link sequence-link--${rel}" rel="${rel}" href="${esc(topic.routes[locale])}">`
      + `<span class="sequence-label">${esc(label)}</span>`
      + `<span class="sequence-title">${esc(topic.pages[locale].ogTitle)}</span></a>`;
  };
  const previous = link(TOPICS[index - 1], 'prev', ui.previousGuide);
  const next = link(TOPICS[index + 1], 'next', ui.nextGuide);
  if (!previous && !next) return '';
  return `<nav class="article-sequence" aria-label="${esc(ui.sequenceLabel)}">${previous}${next}</nav>`;
}


const header = (locale, routes, active = 'guides') => chromeHeader(locale, routes, PUBLISHED_LOCALES, active);
const alternateLinks = (routes) => chromeAlternates(routes, PUBLISHED_LOCALES);

/* Le hub garde son hero et sa note éditoriale écrits à la main ; la
 * bibliothèque elle-même est injectée ici. Un fragment de hub sans ce jeton
 * fait échouer la construction, pour qu'aucune langue ne puisse publier une
 * page de guides sans sa bibliothèque. */
const LIBRARY_PLACEHOLDER = '<!--GUIDES_LIBRARY-->';
const FACTS_PLACEHOLDER = '<!--GUIDES_FACTS-->';
const SEARCH_PLACEHOLDER = '<!--GUIDES_SEARCH-->';

/* Le fait affiché dans l'en-tête est COMPTÉ, pas saisi : « 7 guides publiés »
 * vient de la longueur du manifeste et la date de la plus récente révision
 * réelle. Un huitième guide met donc l'en-tête à jour tout seul, dans les
 * trois langues. */
function heroFacts(locale) {
  const lib = LIB[locale];
  const newest = TOPICS.map((topic) => topic.pages[locale].dateModified).sort().at(-1);
  const number = (value) => (locale === 'ar' ? `<bdi dir="ltr">${value}</bdi>` : String(value));
  const rows = [
    [lib.factGuides, number(TOPICS.length)],
    [lib.factLanguages, '<bdi dir="ltr">FR · EN · AR</bdi>'],
    [lib.factUpdated, `<time datetime="${esc(newest.slice(0, 10))}">${formatDate(newest, locale)}</time>`],
  ];
  return `<dl class="hero-facts">${rows
    .map(([term, value]) => `<div><dt>${esc(term)}</dt><dd>${value}</dd></div>`)
    .join('')}</dl>`;
}

const organization = (locale) => ({
  '@type': 'Organization',
  '@id': `${SITE}/#organization`,
  name: 'Kiwi',
  url: absolute(`/${locale}/`),
  logo: { '@type': 'ImageObject', url: absolute('/images/kiwi-logo.svg') },
  description: UI[locale].orgDescription,
  ...COMPANY,
  knowsAbout: CATEGORIES.map((category) => category.labels[locale]),
});

/* La catégorie et la durée de lecture rejoignent la signature existante, et
 * la durée est celle MESURÉE sur le texte publié : la carte de la
 * bibliothèque et l'article affichent donc forcément le même chiffre. On
 * remplace le dernier <span> de la signature, qui porte la durée dans les
 * vingt-et-un fragments ; si ce motif disparaît un jour, la construction
 * échoue au lieu de publier une signature muette. */
/* Les cartes « à lire ensuite » en bas de chaque article portaient des
 * durées et un nombre de guides saisis à la main ; ils dérivaient (« 5
 * méthodes » pour sept guides publiés, 14 min pour un guide qui en compte 12).
 * La durée vient maintenant du même calcul que la bibliothèque et la
 * signature, et le compte de la longueur du manifeste. */
const MINUTE_WORD = {
  fr: () => 'min', en: () => 'min',
  ar: (n) => (n >= 3 && n <= 10 ? 'دقائق' : 'دقيقة'),
};
const LIBRARY_COUNT = /<strong>\d+ (méthodes|guides FR|methods|guides EN|طرق|أدلة AR)<\/strong>/g;
function syncRelatedCards(fragment, locale) {
  const byRoute = new Map(TOPICS.map((topic) => [topic.routes[locale], topic]));
  return fragment
    .replace(/<a class="related-card" href="([^"]+)">[\s\S]*?<\/a>/g, (card, href) => {
      const topic = byRoute.get(href);
      if (!topic) return card;
      const minutes = readingMinutes(readFragment(topic, locale), locale);
      return card.replace(/<span>([^<]*?) · \d+ (?:min|دقيقة|دقائق)<\/span>/,
        (_, label) => `<span>${label} · ${minutes} ${MINUTE_WORD[locale](minutes)}</span>`);
    })
    .replace(LIBRARY_COUNT, (_, word) => `<strong>${TOPICS.length} ${word}</strong>`);
}

function proExample(locale) {
  const pro = PRICES[2];
  const annual = '<bdi dir="ltr">' + pro.total.toLocaleString(locale === 'ar' ? 'fr' : locale) + '</bdi>';
  return {
    fr: `Exemple pour un établissement. Kiwi Pro coûte ${pro.monthly} MAD HT par mois ou ${annual} MAD HT pour un an. Demandez séparément le coût du matériel et de l’installation.`,
    en: `Example for one location. Kiwi Pro costs ${pro.monthly} MAD per month or ${annual} MAD per year before tax. Ask separately about equipment and setup.`,
    ar: `مثال لمطعم واحد. ثمن Kiwi Pro قبل الضريبة هو ${pro.monthly} درهم في الشهر أو ${annual} درهم للسنة كاملة. اسأل عن تكلفة المعدات والتركيب على حدة.`,
  }[locale];
}

function worksheet(locale) {
  const d = decisions[locale];
  return `<section id="worksheet"><h2>${d.costs}</h2><p>${proExample(locale)}</p>
    <table><thead><tr><th>${d.observations}</th><th>${d.other}</th><th>Kiwi Pro</th></tr></thead>
    <tbody>${d.worksheet.map((row,i)=>`<tr><th scope="row">${row}</th><td></td><td>${i===2?PRICES[2].total+' '+buyer[locale].tax:''}</td></tr>`).join('')}</tbody></table>
    <button class="button" type="button" hidden data-print-sheet>${d.print}</button></section>`;
}
function guideAction(id, locale) {
  const d = decisions[locale], b = buyer[locale];
  const stock = ['food','stock'].includes(id);
  const target = stock ? FEATURE_LINKS.stock[locale] : id==='menu' ? FEATURE_LINKS.orderpro[locale] :
    buyerRoutes.price[locale] + (id==='loyalty' ? '#plus' : '#pro');
  const label = stock ? {fr:'Stock et recettes',en:'Stock and recipes',ar:'المخزون والوصفات'}[locale] :
    id==='menu' ? 'OrderPro' : id==='loyalty' ? 'Kiwi Plus · '+b.fit[1] : b.compare;
  return `<aside class="buyer-info guide-offer">
    <p><a href="${target}">${label}</a></p>
    <p><a href="${TRADES[0].routes[locale]}#plan">Kiwi Pro · ${b.fit[2]}</a></p>
    <a href="${callback}" data-kiwi-demo>${d.trades.restaurant[1]}</a></aside>`;
}
function enrichArticle(cluster, locale, fragment) {
  const lib = LIB[locale];
  const minutes = readingMinutes(fragment, locale);
  const category = CATEGORIES.find((entry) => entry.id === TOPIC_CATEGORY[cluster.id]);
  const byline = fragment.match(/<div class="byline">[\s\S]*?<\/div>/);
  if (!byline) throw new Error(`${cluster.id}/${locale}: la signature de l'article est introuvable`);
  const rebuilt = byline[0].replace(
    /<span>(?:(?!<\/span>)[\s\S])*<\/span>(\s*)<\/div>$/,
    `<span class="byline-category">${esc(category.labels[locale])}</span>`
      + '<span class="byline-separator" aria-hidden="true"></span>'
      + `<span>${lib.minutes(minutes)}</span>$1</div>`);
  if (rebuilt === byline[0]) throw new Error(`${cluster.id}/${locale}: la durée de lecture est introuvable dans la signature`);
  const page = cluster.pages[locale];
  const date = page.dateModified.slice(0,10);
  const review = page.datePublished.slice(0,10) === date ? '' : `<time datetime="${date}" itemprop="dateModified">${lib.updated(formatDate(date, locale))}</time>`;
  const team = `<a href="${buyerRoutes.trust[locale]}">${decisions[locale].team}</a>`;
  const action = guideAction(cluster.id, locale);
  const targets = {
    pos: ['cout','cost'], stock: ['mouvements','movements'], food: ['plat','dish'],
    menu: ['matrice','matrix'], loyalty: ['kiwi','kiwi'], breakEven: ['exemple','example'],
    openRestaurant: ['economics','economics'],
  };
  const target = targets[cluster.id][locale === 'fr' ? 0 : 1];
  const anchor = fragment.indexOf('id="' + target + '"');
  const end = fragment.indexOf('</section>', anchor);
  if (anchor < 0 || end < 0) throw Error('Missing guide section ' + target);
  const contextual = fragment.slice(0, end + 10) + action + fragment.slice(end + 10);
  return readableTables(syncRelatedCards(contextual, locale)
    .replace(/<section class="faq"/, m=>(cluster.id==='pos' ? worksheet(locale) : '')+m)
    .replace(byline[0], rebuilt.replace('</div>', review + team + '</div>'))
    .replace(/<\/main>$/, articleSequence(cluster, locale) + '</main>'));
}

/* Les tableaux, lisibles sur téléphone et alignés comme des chiffres (audit
 * A1 et A3). Le générateur pose deux choses que le texte ne peut pas porter
 * seul :
 *   · `data-label` sur chaque cellule, recopié de l'en-tête de sa colonne :
 *     sous 620 px chaque ligne devient une fiche « libellé · valeur » au lieu
 *     d'un tableau de 620 px qui cachait sa dernière colonne hors de l'écran ;
 *   · `class="num"` sur une colonne dont TOUTES les cellules sont des
 *     montants, des pourcentages ou des quantités : alignée en fin de ligne,
 *     en chiffres tabulaires, pour que les virgules se répondent. Une colonne
 *     de formules (« 42 ÷ 0,80 = 52,50 MAD/kg ») reste du texte. */
const NUMERIC_CELL = /^[+\-−]?\d[\d\s.,]*(?:\s?(?:%|MAD|DH|dirhams?|درهم|€))?(?:\s?\/\s?[\p{L}]+)?$/iu;
function readableTables(fragment) {
  return fragment.replace(/<table class="data-table">([\s\S]*?)<\/table>/g, (whole, inner) => {
    const head = inner.match(/<thead>[\s\S]*?<\/thead>/);
    if (!head) return whole;
    const labels = [...head[0].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => plainText(m[1]));
    const rows = [...inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]).filter((row) => /<td\b/.test(row));
    const numeric = labels.map((_, column) => rows.length > 0 && rows.every((row) => {
      const cell = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)][column];
      return cell && NUMERIC_CELL.test(plainText(cell[1]));
    }));
    const body = inner.replace(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g, (row, attrs, cells) => {
      let column = -1;
      const marked = cells
        .replace(/<td\b([^>]*)>/g, (_, rest) => {
          column += 1;
          const cls = numeric[column] ? ' class="num"' : '';
          return `<td${cls} data-label="${esc(labels[column] || '')}"${rest}>`;
        });
      column = -1;
      return `<tr${attrs}>` + marked.replace(/<th\b([^>]*)>/g, (_, rest) => {
        column += 1;
        return numeric[column] ? `<th class="num"${rest}>` : `<th${rest}>`;
      }) + '</tr>';
    });
    return `<table class="data-table">${body}</table>`;
  });
}

function pageBody(cluster, locale) {
  const fragment = readFragment(cluster, locale);
  if (cluster.type === 'article') return dressMain(enrichArticle(cluster, locale, fragment), 'article', locale);
  for (const token of [LIBRARY_PLACEHOLDER, FACTS_PLACEHOLDER, SEARCH_PLACEHOLDER]) {
    if (!fragment.includes(token)) {
      throw new Error(`content/guides/pages/hub/${locale}.html doit contenir ${token}`);
    }
  }
  return dressMain(fragment
    .replace(SEARCH_PLACEHOLDER, searchMarkup(locale))
    .replace(FACTS_PLACEHOLDER, heroFacts(locale))
    .replace(LIBRARY_PLACEHOLDER, libraryMarkup(locale)), 'guides', locale);
}

/* L'habillage du nouveau site (décembre 2026), posé sur les fragments sans
 * les réécrire : le <main> prend la couche de lecture (assets/site/editorial.css),
 * le titre prend la montée en fente de l'accueil (site.js, `.display`), la
 * flèche texte des boutons devient l'icône du site, et la page finit sur
 * l'appel à l'essai de l'accueil. */
const ARROW_TEXT = '<span class="arrow" aria-hidden="true">↗</span>';
function dressMain(markup, id, locale) {
  const open = `<main id="${id}">`;
  if (!markup.startsWith(open)) throw new Error(`${id}/${locale}: le fragment doit s'ouvrir sur ${open}`);
  const kind = id === 'article' ? 'ed--article' : 'ed--hub';
  const dressed = `<main id="${id}" class="ed ${kind}">` + markup.slice(open.length)
    .replace(/<h1 class="(article-title|library-title)"/, '<h1 class="$1 display"')
    .replaceAll(ARROW_TEXT, `<span class="arrow" aria-hidden="true">${icon('north_east')}</span>`)
    .replace(/<\/main>$/, `${trialCta(locale, id === 'article' ? { plan: 'pro', trade: 'restaurant' } : {})}\n</main>`);
  return locale === 'fr' ? frenchSpacing(dressed) : dressed;
}

/* La typographie française : une espace insécable avant « : ; ! ? » et à
 * l'intérieur des guillemets, pour qu'un titre ne commence jamais une ligne
 * par « : formule » (revue du 7 déc. 2026, point 7). Posée ici, au rendu, sur
 * les seuls nœuds de texte (jamais dans une balise ni un attribut), pour que
 * les textes sources restent écrits simplement. */
function frenchSpacing(html) {
  return html.replace(/(<(script|style)\b[\s\S]*?<\/\2>)|>([^<]+)</g, (whole, raw, _tag, text) => {
    if (raw) return raw;
    return `>${text.replace(/ ([:;!?»])/g, ' $1').replace(/« /g, '« ')}<`;
  });
}

function structuredData(cluster, locale) {
  const ui = UI[locale];
  const page = cluster.pages[locale];
  const route = cluster.routes[locale];
  const url = absolute(route);
  const breadcrumbs = [
    { '@type': 'ListItem', position: 1, name: ui.home, item: absolute(`/${locale}/`) },
    { '@type': 'ListItem', position: 2, name: ui.guides, item: absolute(`/${locale}/guides/`) },
  ];

  if (cluster.type === 'hub') {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage', '@id': `${url}#collection`,
          name: page.title.replace(/ · Kiwi$/, ''), description: page.description, url,
          inLanguage: ui.language,
          isPartOf: { '@id': `${SITE}/#organization` },
          publisher: { '@id': `${SITE}/#organization` },
          about: CATEGORIES.map((category) => ({ '@type': 'Thing', name: category.labels[locale] })),
          mainEntity: {
            '@type': 'ItemList', numberOfItems: TOPICS.length,
            itemListOrder: 'https://schema.org/ItemListOrderAscending',
            itemListElement: TOPICS.map((topic, index) => ({
              '@type': 'ListItem', position: index + 1,
              url: absolute(topic.routes[locale]), name: topic.pages[locale].ogTitle,
              description: TOPIC_CARDS[topic.id][locale],
            })),
          },
        },
        organization(locale),
        { '@type': 'BreadcrumbList', itemListElement: breadcrumbs.slice(0, 1).concat({ '@type': 'ListItem', position: 2, name: ui.guides }) },
      ],
    };
  }

  breadcrumbs.push({ '@type': 'ListItem', position: 3, name: page.ogTitle });
  const fragment = readFragment(cluster, locale);
  const category = CATEGORIES.find((entry) => entry.id === TOPIC_CATEGORY[cluster.id]);
  const minutes = readingMinutes(fragment, locale);
  const questions = faqEntries(fragment);
  /* FAQPage seulement si la page MONTRE les questions. Un balisage qui
   * déclarerait une FAQ absente de l'écran est invalide, et le guide
   * fidélisation n'a pas de section FAQ : il n'en reçoit donc pas. */
  const faq = questions.length ? [{
    '@type': 'FAQPage', '@id': `${url}#faq`, inLanguage: ui.language,
    mainEntity: questions.map((entry) => ({
      '@type': 'Question', name: entry.question,
      acceptedAnswer: { '@type': 'Answer', text: entry.answer },
    })),
  }] : [];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article', '@id': `${url}#article`, headline: page.ogTitle,
        description: page.description, image: [absolute('/' + page.image)],
        datePublished: page.datePublished, dateModified: page.dateModified,
        inLanguage: ui.language,
        articleSection: category.labels[locale],
        timeRequired: `PT${minutes}M`,
        wordCount: plainText(fragment).split(/\s+/).filter(Boolean).length,
        author: { '@type': 'Organization', name: ui.author, url: absolute(`/${locale}/`) },
        publisher: { '@id': `${SITE}/#organization` },
        isPartOf: { '@id': `${absolute(`/${locale}/guides/`)}#collection` },
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      },
      organization(locale),
      ...faq,
      { '@type': 'BreadcrumbList', itemListElement: breadcrumbs },
    ],
  };
}

function renderPage(cluster, locale) {
  const ui = UI[locale];
  const page = cluster.pages[locale];
  const route = cluster.routes[locale];
  const url = absolute(route);
  const isArticle = cluster.type === 'article';
  const articleMeta = isArticle ? `
  <meta property="article:published_time" content="${esc(page.datePublished)}">
  <meta property="article:modified_time" content="${esc(page.dateModified)}">
  <meta property="article:section" content="${esc(page.section)}">` : '';
  const mainId = isArticle ? 'article' : 'guides';

  return `<!doctype html>
<html lang="${locale}" dir="${ui.dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(page.title)}</title>
  <meta name="description" content="${esc(page.description)}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${esc(url)}">
${alternateLinks(cluster.routes)}
  <meta property="og:type" content="${isArticle ? 'article' : 'website'}">
  <meta property="og:site_name" content="Kiwi">
  <meta property="og:locale" content="${ui.ogLocale}">
  <meta property="og:title" content="${esc(page.ogTitle)}">
  <meta property="og:description" content="${esc(page.ogDescription)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${esc(absolute('/' + page.image))}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:alt" content="${esc(page.imageAlt)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">${articleMeta}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(page.twitterTitle || page.ogTitle)}">
  <meta name="twitter:description" content="${esc(page.twitterDescription || page.ogDescription)}">
  <meta name="twitter:image" content="${esc(absolute('/' + page.image))}">
  <meta name="twitter:image:alt" content="${esc(page.twitterImageAlt || page.imageAlt)}">
  ${subpageStyles()}
  <script type="application/ld+json">${json(structuredData(cluster, locale))}</script>
</head>
<body${isArticle ? ' data-trade="restaurant"' : ''}>
  ${AURA}
  <div class="reading-progress" data-reading-progress aria-hidden="true"></div>
  ${subpageHeader(locale, cluster.routes, 'guides', mainId, isArticle ? 'pro' : 'basic', isArticle ? 'restaurant' : '')}
  ${pageBody(cluster, locale)}
  ${subpageFooter(locale)}
  ${subpageScripts([
    `<script src="/assets/articles/article.js?v=${ASSET_VERSIONS.js}" defer></script>`,
    ...(isArticle ? [] : [`<script src="/assets/articles/guides-library.js?v=${ASSET_VERSIONS.library}" defer></script>`]),
  ])}
</body>
</html>
`;
}

const sitemapRow = (route, routes, lastmod, locales = PUBLISHED_LOCALES) => chromeSitemapRow(route, routes, lastmod, locales);

function renderSitemap() {
  const newest = TOPICS.map((topic) => topic.pages.fr.dateModified.slice(0, 10)).sort().at(-1);
  const landingRows = LANDING_LOCALES.map((locale) => sitemapRow(landingRoutes[locale], landingRoutes, undefined, LANDING_LOCALES));
  const guideRows = clusters.flatMap((cluster) => {
    const lastmod = cluster.type === 'hub' ? newest : cluster.pages.fr.dateModified.slice(0, 10);
    return PUBLISHED_LOCALES.map((locale) => sitemapRow(cluster.routes[locale], cluster.routes, lastmod));
  });
  /* Les pages Fonctionnalités (tools/build-features.mjs) vivent dans le même
   * sitemap : une seule source, donc pas deux générateurs qui se disputent
   * le fichier. Leur date est celle de leur contenu (manifeste). */
  const featureLastmod = FEATURES_MODIFIED.slice(0, 10);
  const featureRows = [FEATURE_HUB, ...FEATURE_PAGES].flatMap((entry) => FEATURE_LOCALES
    .map((locale) => sitemapRow(entry.routes[locale], entry.routes, featureLastmod, FEATURE_LOCALES)));
  /* Les pages par métier du site et Kiwi Commerce (tools/build-site.mjs). Les
   * accueils sont déjà dans landingRows, avec leurs sept langues. */
  const tradeRows = [...TRADES, COMMERCE].flatMap((trade) => SITE_LOCALES
    .map((locale) => sitemapRow(trade.routes[locale], trade.routes, SITE_MODIFIED.slice(0, 10), SITE_LOCALES)));
  const decisions = Object.values(buyerRoutes).flatMap(routes => SITE_LOCALES.map(l=>sitemapRow(routes[l],routes)));
  const services = ['support','status','privacy','terms','cookies','mentions-legales']
    .map(name=>`  <url><loc>${SITE}/${name}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${[...landingRows, ...tradeRows, ...guideRows, ...featureRows, ...decisions, ...services].join('\n')}\n</urlset>\n`;
}

/* llms.txt : la carte du site pour les assistants (ChatGPT, Claude,
 * Perplexity…). Les titres et résumés sont lus dans les pages anglaises déjà
 * générées et les prix dans la grille publiée : rien n'est réécrit à la main,
 * donc rien ne peut diverger du site. */
const LLMS_SITE = 'https://kiwi-os.com';
const absUrl = (route) => LLMS_SITE + encodeURI(route);
function pageSummary(route) {
  const html = fs.readFileSync(outputPath(route), 'utf8');
  const raw = (re) => (html.match(re) || [])[1] || '';
  const decode = (v) => v.replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return {
    title: decode(raw(/<title>([^<]*)<\/title>/)).replace(/\s*·\s*Kiwi$/, '').replace(/^Kiwi\s*·\s*/, ''),
    description: decode(raw(/<meta name="description" content="([^"]*)"/)),
  };
}
function llmsEntry(routes) {
  const { title, description } = pageSummary(routes.en);
  const others = ['fr', 'ar'].filter((l) => routes[l]).map((l) => `[${l.toUpperCase()}](${absUrl(routes[l])})`).join(', ');
  return `- [${title}](${absUrl(routes.en)}): ${description} Also in ${others}.`;
}
function renderLlms() {
  const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'landing-pricing.json'), 'utf8')).en;
  const n = (v) => v.toLocaleString('en-US');
  const plan = (tier, i) => {
    const p = PRICES[i];
    const price = p.fixed ? `${n(p.monthly)} MAD a month, no annual plan` : `${n(p.monthly)} MAD a month, or ${n(p.annual)} MAD a month on the annual plan (${n(p.total)} MAD a year)`;
    return `- Kiwi ${tier.name}: ${price}. ${tier.features.join('; ')}.`;
  };
  const guides = clusters.filter((c) => c.type !== 'hub');
  const hub = clusters.find((c) => c.type === 'hub');
  return `# Kiwi

> Kiwi is point-of-sale (POS) and management software for businesses in Morocco: restaurants and cafés, clothing boutiques, grocery stores, home and décor shops, hotels and riads, and dry cleaners. The till keeps selling without internet, and the software works in French, Arabic and English. ${pricing.body}

Kiwi also runs Kiwi Commerce, an ecommerce website service for Morocco: the Kiwi team builds and hosts the merchant's online store, linked to the Kiwi stock, with orders landing on the till and in the dashboard, cash on delivery and Ozon Express shipping. It serves shops with or without the Kiwi till, online-only sellers, and restaurants with their own couriers. Basic pack: a one-off fee, no subscription and no commission on sales; on quote, the same team also does branding (naming, logo, visual identity, tone of voice), content (product photography, copywriting, video), SEO, GEO (generative engine optimization, for mentions in AI answers, with no guaranteed placement), Google Maps listings, Meta Ads and Google Ads. The site exists in French (default), English and Arabic; every page below links its other languages. Additional home pages are available in [German](${LLMS_SITE}/de/), [Spanish](${LLMS_SITE}/es/), [Italian](${LLMS_SITE}/it/) and [Dutch](${LLMS_SITE}/nl/).

## Getting started

- Devices: Kiwi runs in the browser on a Windows computer or a Mac, an Android tablet or phone, an iPhone or an iPad, with nothing to install to sell. On iPhone and iPad there is also the app [Kiwi Pro on the App Store](${APP_STORE}).
- Hardware: the merchant keeps their own equipment. Receipts print on a thermal printer over Bluetooth, USB or the small Kiwi program on the counter computer; a USB barcode scanner or the phone camera reads barcodes.
- Languages: French, Arabic and English. Receipts print in real Arabic letters.
- Trial: 15 days free, no commitment. Kiwi charges a fixed subscription and takes no commission on sales.
- Contact, demo and help: WhatsApp [+212 624 495 159](https://wa.me/212624495159), email contact@kiwi-os.com.
- Team: designed in Cologne, with a team in Morocco, in Tangier and Casablanca. Founders: Badr-Eddin Bakkioui (CEO) and Zakariae Attahiri (CTO).
- Instagram: [@kiwi.os.ma](${INSTAGRAM}).

## Pricing

Prices checked on 12 December 2026 in Moroccan dirhams (MAD), before tax. Annual totals are paid once. A 15-day trial requires an email and WhatsApp number for contact about the trial. ${buyer.en.scope} ${buyer.en.setup}

${decisions.en.printing} ${decisions.en.trades.pressing[0]}

${pricing.tiers.map(plan).join('\n')}
- Kiwi ${pricing.ultimate.name}: priced on quote. ${pricing.ultimate.description}
${Object.values(buyerRoutes).map(llmsEntry).join('\n')}

## Software by business type

${TRADES.map((t) => llmsEntry(t.routes)).join('\n')}
${llmsEntry(COMMERCE.routes)}

## Features

${[FEATURE_HUB, ...FEATURE_PAGES].map((f) => llmsEntry(f.routes)).join('\n')}

## Guides for restaurant owners in Morocco

${llmsEntry(hub.routes)}
${guides.map((g) => llmsEntry(g.routes)).join('\n')}

## Directory

- [Kiwi business directory](${absUrl('/en/directory/')}): businesses in Morocco by city and trade. Any business can be listed for free after review. Also in [FR](${absUrl('/fr/annuaire/')}), [AR](${absUrl('/ar/annuaire/')}).

## Company

- [Support](${LLMS_SITE}/support): help, contact and account questions.
- [Service status](${LLMS_SITE}/status): automated service checks with their scope and time.
- [Cookies](${LLMS_SITE}/cookies), [Privacy policy](${LLMS_SITE}/privacy), [Terms](${LLMS_SITE}/terms), [Legal notice](${LLMS_SITE}/mentions-legales) (French).
`;
}

function listPublishedGuideFiles() {
  const results = [];
  const walk = (directory) => {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name === 'index.html') results.push(file);
    }
  };
  for (const locale of PUBLISHED_LOCALES) walk(path.join(ROOT, locale, 'guides'));
  return results;
}

const writeOrCheck = (file, expected, drift) => chromeWriteOrCheck(file, expected, drift, CHECK);

/* ── Annuaire Kiwi · le même cadre que les guides ─────────────────────────────
 * Les pages de l'annuaire sont rendues par une Pages Function (elles lisent
 * D1), donc elles ne passent pas par ce générateur. Elles portent pourtant le
 * même en-tête et le même pied de page : on les écrit ici, une fois, dans
 * functions/api/_directory-chrome.js, avec les estampilles des feuilles et des
 * scripts. `--check` échoue quand ce module n'est plus à jour, comme pour une
 * page de guide. Les liens de langue de l'en-tête sont des jetons
 * (%%ROUTE_fr%%) que la page remplace par ses propres adresses. */
const DIRECTORY_ROUTES = Object.freeze({ fr: '/fr/annuaire/', en: '/en/directory/', ar: '/ar/annuaire/' });
function contentStamp(rel) {
  const digest = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
  return parseInt(digest.slice(0, 7), 16);
}
/* Depuis le 7 déc. 2026, l'annuaire porte le cadre de l'accueil (tools/build-site.mjs) :
 * même en-tête, même pied de page, site.css et site.js. Le pied de l'accueil
 * porte lui-même le lien de l'annuaire (revue du 7 déc., point 10) : plus d'ajout ici. */
import { LIGHT, phoneAsset, header as siteHeader, footer as siteFooter } from './build-site.mjs';
function directoryChrome() {
  const tokens = Object.fromEntries(PUBLISHED_LOCALES.map((code) => [code, `%%ROUTE_${code}%%`]));
  const chrome = Object.fromEntries(PUBLISHED_LOCALES.map((locale) => [locale, {
    header: siteHeader(locale, tokens, 'directory', false),
    footer: siteFooter(locale),
  }]));
  const assets = {
    legacyFaces: `/assets/fonts/legacy-faces.css?v=${LEGACY_FACES_V}`,
    siteCss: `/assets/site/site.css?v=${stamp('assets/site/site.css')}`,
    iconsCss: `/assets/site/icons.css?v=${stamp('assets/site/icons.css')}`,
    directoryCss: `/assets/directory/directory.css?v=${contentStamp('assets/directory/directory.css')}`,
    lens: `/assets/liquid-lens.js?v=${stamp('assets/liquid-lens.js')}`,
    phone: phoneAsset,
    trades: `/assets/trades.js?v=${stamp('assets/trades.js')}`,
    demoFunnel: `/assets/landing-demo-funnel.js?v=${stamp('assets/landing-demo-funnel.js')}`,
    siteJs: `/assets/site/site.js?v=${stamp('assets/site/site.js')}`,
    directoryJs: `/assets/directory/directory.js?v=${contentStamp('assets/directory/directory.js')}`,
  };
  return `// Generated by tools/build-guides.mjs. Do not edit by hand: run
// \`node tools/build-guides.mjs\` (the guide pages and this chrome move together).
// The directory pages (functions/api/_directory-page.js) wear the home page's
// header and footer (tools/build-site.mjs), and load site.css and site.js.
export const LIGHT = ${JSON.stringify(LIGHT)};
export const AURA = ${JSON.stringify(AURA)};
export const DIRECTORY_ROUTES = ${JSON.stringify(DIRECTORY_ROUTES)};
export const ASSETS = ${JSON.stringify(assets, null, 2)};
export const CHROME = ${JSON.stringify(chrome, null, 2)};
`;
}

validateManifest();
const expectedOutputs = new Set(clusters.flatMap((cluster) => PUBLISHED_LOCALES.map((locale) => outputPath(cluster.routes[locale]))));
for (const route of Object.values(buyerRoutes.move)) expectedOutputs.add(outputPath(route));
const unexpected = listPublishedGuideFiles().filter((file) => !expectedOutputs.has(file));
if (unexpected.length) throw new Error(`published guide pages missing from manifest:\n${unexpected.map((file) => '  ' + path.relative(ROOT, file)).join('\n')}`);

const drift = [];
for (const cluster of clusters) {
  for (const locale of PUBLISHED_LOCALES) {
    writeOrCheck(outputPath(cluster.routes[locale]), renderPage(cluster, locale), drift);
  }
}
writeOrCheck(path.join(ROOT, 'sitemap.xml'), renderSitemap(), drift);
writeOrCheck(path.join(ROOT, 'llms.txt'), renderLlms(), drift);
writeOrCheck(path.join(ROOT, 'functions', 'api', '_directory-chrome.js'), directoryChrome(), drift);

if (drift.length) {
  console.error('generated guide files are stale:');
  drift.forEach((file) => console.error(`  ${file}`));
  console.error('run: node tools/build-guides.mjs (after a bump-stamp of trades.js or landing-demo-funnel.*, this is expected)');
  process.exit(1);
}
if (CHECK) console.log(`guide source is deterministic (${expectedOutputs.size} pages + sitemap.xml)`);
