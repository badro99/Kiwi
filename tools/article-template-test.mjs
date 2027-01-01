import fs from 'node:fs';
import vm from 'node:vm';
import { CATEGORIES, FEATURED, GOALS, HUBS, PATHS, PUBLISHED_LOCALES, TOPIC_CARDS, TOPIC_CATEGORY, TOPICS } from '../content/guides/manifest.mjs';
import { FEATURE_HUB, FEATURE_LOCALES, FEATURE_PAGES } from '../content/features/manifest.mjs';
import { SITE_LOCALES, TRADES, COMMERCE, FEATURE_LINKS } from '../content/site/manifest.mjs';
import { TOPICS as SITE_TOPICS } from '../content/site/topics/manifest.mjs';
import { subpageFooter, contentStamp } from './subpage-chrome.mjs';

const read = (path) => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const css = read('assets/site/editorial.css');   // la feuille de lecture des guides publiés
const js = read('assets/articles/article.js');
const landingByLocale = { fr: read('fr/index.html'), en: read('en/index.html'), ar: read('ar/index.html') };
const sitemap = read('sitemap.xml');
const stamps = JSON.parse(read('tools/asset-stamps.json'));
const SITE = 'https://kiwi-os.com';
const guideClusters = [
  Object.fromEntries(PUBLISHED_LOCALES.map((locale) => [locale, `/${locale}/guides/`])),
  ...TOPICS.map((topic) => topic.routes),
];
const LANDING_LOCALES = ['fr', 'en', 'ar', 'de', 'it', 'nl', 'es'];
const landingRoutes = Object.fromEntries(LANDING_LOCALES.map((locale) => [locale, `/${locale}/`]));
const articleRoutesByLocale = Object.fromEntries(PUBLISHED_LOCALES.map((locale) => [
  locale, TOPICS.map((topic) => topic.routes[locale]),
]));
const articleRouteSets = Object.fromEntries(PUBLISHED_LOCALES.map((locale) => [locale, new Set(articleRoutesByLocale[locale])]));
const articleGraph = new Map();
const alternatesByUrl = new Map(guideClusters.flatMap((routes) => {
  const expected = [
    ...PUBLISHED_LOCALES.map((locale) => [locale, SITE + routes[locale]]),
    ['x-default', SITE + routes.fr],
  ];
  return PUBLISHED_LOCALES.map((locale) => [SITE + routes[locale], expected]);
}));
const minimumWords = {
  CollectionPage: { fr: 500, en: 400, ar: 330 },
  Article: { fr: 1000, en: 900, ar: 800 },
};
const pageRecord = (route, metadata, locale, type) => ({
  path: route.slice(1) + 'index.html', url: SITE + route, type,
  minWords: minimumWords[type][locale], image: metadata.image, locale, alternates: 4,
  dateModified: metadata.dateModified, legalReviewDate: metadata.legalReviewDate,
});
const published = [
  ...PUBLISHED_LOCALES.map((locale) => pageRecord(`/${locale}/guides/`, HUBS[locale], locale, 'CollectionPage')),
  ...TOPICS.flatMap((topic) => PUBLISHED_LOCALES.map((locale) => pageRecord(topic.routes[locale], topic.pages[locale], locale, 'Article'))),
];
const footerFrom = (source) => source.match(/<footer\b[\s\S]*?<\/footer>/)?.[0] || '';

let failures = 0;
let checks = 0;
const ok = (condition, message) => {
  checks += 1;
  if (condition) console.log('  ✓ ' + message);
  else { failures += 1; console.log('  ✗ ' + message); }
};

/* La feuille de lecture et le script que les guides publiés chargent vraiment. */
ok(/@media \(prefers-reduced-motion: reduce\)/.test(css) && /@media print/.test(css), 'reduced motion is honoured and a long-form print layout exists');
ok(/\[dir="rtl"\] \.ed /.test(css), 'the reading layout mirrors itself in Arabic');
ok(/IntersectionObserver/.test(js), 'the active entry of the contents follows the reading');
ok(/data-food-cost-calculator/.test(read('fr/guides/calcul-food-cost-restaurant/index.html')) && /updateCalculator/.test(js), 'the food-cost calculator is progressively enhanced');
ok(/Sans JavaScript/.test(read('fr/guides/calcul-food-cost-restaurant/index.html')), 'the calculator keeps its formulas without JavaScript');
ok(/data-break-even-calculator/.test(read('fr/guides/seuil-rentabilite-restaurant/index.html')) && /updateBreakEvenCalculator/.test(js), 'the break-even calculator is progressively enhanced');

const landingGuideRoutes = articleRoutesByLocale;
for (const [locale, source] of Object.entries(landingByLocale)) {
  const routes = landingGuideRoutes[locale];
  ok(source.includes(`href="/${locale}/guides/"`), `${locale.toUpperCase()} landing links to its localized guide hub in navigation`);
  ok(routes.every((href) => fs.existsSync(new URL('../' + href.slice(1) + 'index.html', import.meta.url))), `${locale.toUpperCase()} landing guide links resolve to committed static pages`);
}

const publishedVersions = new Set();
const publishedImages = new Set();
for (const page of published) {
  const source = read(page.path);
  const canonical = source.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const description = source.match(/<meta name="description" content="([^"]+)"/)?.[1] || '';
  const jsonText = source.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/)?.[1] || '';
  const content = source.match(/<div class="article-body"[^>]*>([\s\S]*?)<\/div>\s*<aside class="article-aside"/)?.[1] || source.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] || '';
  const words = content.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-zA-Z0-9#]+;/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  let graph = [];
  try { graph = JSON.parse(jsonText)['@graph'] || []; } catch (_) { graph = []; }
  const image = fs.readFileSync(new URL('../' + page.image, import.meta.url));
  const width = image.length >= 24 ? image.readUInt32BE(16) : 0;
  const height = image.length >= 24 ? image.readUInt32BE(20) : 0;
  const hrefs = [...source.matchAll(/href="(\/(?:fr|en|ar)\/guides\/[^"]*)"/g)].map((match) => match[1].split('#')[0].split('?')[0]);
  const brokenGuideLinks = hrefs.filter((href) => {
    const rel = href.replace(/^\//, '').replace(/\/$/, '') + (href.endsWith('/') ? '/index.html' : '');
    return !fs.existsSync(new URL('../' + rel, import.meta.url));
  });
  if (page.type === 'Article') {
    ok(/class="skip-link" href="#article"/.test(source) && /<main id="article"/.test(source), `${page.path} lets keyboard users skip to the article`);
    ok(/data-reading-progress/.test(source) && /<details class="mobile-toc">/.test(source), `${page.path} has its reading progress and a contents menu that works without JavaScript`);
    const ownRoute = decodeURI(new URL(page.url).pathname);
    const linkedArticles = new Set(hrefs.filter((href) => articleRouteSets[page.locale].has(href) && href !== ownRoute));
    articleGraph.set(ownRoute, linkedArticles);
    ok(linkedArticles.size >= 2, `${page.path} links contextually to at least two localized articles`);
    const articleNode = graph.find((item) => item['@type'] === 'Article');
    ok(articleNode?.dateModified === page.dateModified, `${page.path} structured data exposes its current modification date`);
    if (page.legalReviewDate) {
      const sourceSection = source.match(/<section id="sources"[\s\S]*?<\/section>/)?.[0] || '';
      const visibleText = sourceSection.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const locale = { fr: 'fr-FR', en: 'en-US', ar: 'ar-u-nu-latn' }[page.locale];
      const reviewDate = new Intl.DateTimeFormat(locale, {
        timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
      }).format(new Date(`${page.legalReviewDate}T00:00:00Z`));
      const officialDomains = new Set([...sourceSection.matchAll(/href="https:\/\/([^/]+)\//g)]
        .map((match) => match[1])
        .filter((domain) => /^(?:www\.)?(?:finances\.gov\.ma|cndp\.ma|onssa\.gov\.ma|ompic\.ma|directentreprise\.ma|mcinet\.gov\.ma|rokhas\.ma|idarati\.ma)$/.test(domain)));
      ok((source.match(/href="#sources"/g) || []).length === 2 && source.includes('id="sources"'), `${page.path} exposes its official-source block from both contents menus`);
      ok(officialDomains.size >= 2, `${page.path} cites at least two relevant Moroccan primary-source domains`);
      ok(visibleText.includes(reviewDate), `${page.path} displays its legal-source verification date`);
    }
  }
  const expectedAlternates = alternatesByUrl.get(page.url) || [];
  const htmlAlternates = [...source.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)]
    .map((match) => [match[1], match[2]]);
  const sitemapRow = (sitemap.match(/<url>[\s\S]*?<\/url>/g) || [])
    .find((row) => row.includes(`<loc>${page.url}</loc>`)) || '';
  const sitemapAlternates = [...sitemapRow.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)]
    .map((match) => [match[1], match[2]]);

  ok(canonical === page.url, `${page.path} has its own canonical URL`);
  ok(!/noindex|TEMPLATE|guide-cover-template/.test(source), `${page.path} contains no template or indexing residue`);
  ok((source.match(/rel="alternate" hreflang=/g) || []).length === page.alternates, `${page.path} declares the correct published locale alternates`);
  ok(JSON.stringify(htmlAlternates) === JSON.stringify(expectedAlternates), `${page.path} targets its exact reciprocal FR/EN/AR/x-default cluster`);
  ok(description.length >= 120 && description.length <= 165, `${page.path} has a useful search description`);
  ok(new RegExp(`<html lang="${page.locale}" dir="${page.locale === 'ar' ? 'rtl' : 'ltr'}">`).test(source), `${page.path} declares its language and writing direction`);
  ok((source.match(/<h1\b/g) || []).length === 1, `${page.path} has exactly one H1`);
  ok(words >= page.minWords, `${page.path} has substantive editorial content (${words} words)`);
  ok(graph.some((item) => item['@type'] === page.type), `${page.path} structured data matches its page type`);
  ok(width === 1200 && height === 630, `${page.path} has a unique 1200×630 PNG social image`);
  publishedImages.add(page.image);
  /* Le pied de page des guides est celui de l'accueil (tools/build-site.mjs),
   * plus un seul lien : l'Annuaire Kiwi, après « Tarifs »
   * (tools/subpage-chrome.mjs, décembre 2026). */
  const directoryLink = new RegExp(`<li><a href="/${page.locale}/(?:annuaire|directory)/"[^>]*>[^<]+</a></li>`);
  const guideFooter = footerFrom(source);
  ok(directoryLink.test(guideFooter), `${page.path} links the Kiwi directory from its footer`);
  ok(guideFooter === footerFrom(subpageFooter(page.locale)), `${page.path} carries the exact ${page.locale.toUpperCase()} home page footer`);
  /* Le pied de page de la landing porte des ancres nues (`#pricing`), justes
   * sur `/fr/` et fausses une fois recopiées dans `/fr/guides/` : le visiteur
   * cliquait « Tarifs » et ne bougeait pas. Le générateur les relocalise, donc
   * aucune page publiée ne doit plus contenir d'ancre nue dans son pied. */
  ok(!/href="#/.test(footerFrom(source)), `${page.path} footer sections point at the landing, not at missing anchors inside the guide`);
  /* FAQPage ne doit exister que si la page montre vraiment des questions. */
  const showsFaq = /<section class="faq"/.test(source) && /<details>/.test(source);
  const declaresFaq = graph.some((item) => item['@type'] === 'FAQPage');
  ok(showsFaq === declaresFaq, `${page.path} declares FAQ structured data only when it visibly answers questions`);
  if (page.type === 'Article') {
    const position = TOPICS.findIndex((topic) => topic.routes[page.locale] === decodeURI(new URL(page.url).pathname));
    const expectPrevious = position > 0 ? TOPICS[position - 1].routes[page.locale] : null;
    const expectNext = position < TOPICS.length - 1 ? TOPICS[position + 1].routes[page.locale] : null;
    const previousHref = source.match(/<a class="sequence-link sequence-link--prev" rel="prev" href="([^"]+)"/)?.[1];
    const nextHref = source.match(/<a class="sequence-link sequence-link--next" rel="next" href="([^"]+)"/)?.[1];
    ok(previousHref === (expectPrevious || undefined) && nextHref === (expectNext || undefined), `${page.path} previous and next navigation follows the manifest order`);
    const articleNode = graph.find((item) => item['@type'] === 'Article');
    ok(/^PT\d+M$/.test(articleNode?.timeRequired || ''), `${page.path} structured data states a measured reading duration`);
    ok(articleNode?.articleSection === CATEGORIES.find((entry) => entry.id === TOPIC_CATEGORY[TOPICS[position].id]).labels[page.locale], `${page.path} structured data names its library category`);
  }
  ok(!/<script[^>]+src="https?:\/\//.test(source), `${page.path} needs no external JavaScript`);
  ok(!source.includes('—'), `${page.path} follows the no-em-dash brand voice`);
  ok(page.locale !== 'ar' || /<bdi dir="ltr">/.test(source), `${page.path} isolates Arabic numeric runs`);
  ok(brokenGuideLinks.length === 0, `${page.path} has no broken internal guide links`);
  ok(sitemap.includes(`<loc>${page.url}</loc>`), `${page.path} is discoverable in sitemap.xml`);
  ok(JSON.stringify(sitemapAlternates) === JSON.stringify(expectedAlternates), `${page.path} sitemap row matches its exact reciprocal locale cluster`);

  const cssVersion = source.match(/editorial\.css\?v=(\d+)/)?.[1];
  const jsVersion = source.match(/article\.js\?v=(\d+)/)?.[1];
  publishedVersions.add(`${cssVersion}:${jsVersion}`);
}
for (const locale of PUBLISHED_LOCALES) {
  const routes = articleRoutesByLocale[locale];
  const stronglyConnected = routes.every((start) => {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      for (const next of articleGraph.get(queue.shift()) || []) {
        if (!seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    return routes.every((route) => seen.has(route));
  });
  ok(stronglyConnected, `${locale.toUpperCase()} article graph is strongly connected`);
}
ok(publishedImages.size === published.length, 'every published locale page has its own social image path');
ok(publishedVersions.size === 1 && publishedVersions.has(`${contentStamp('assets/site/editorial.css')}:5`), 'all published guides use the current shared asset versions');
ok(published.every((page) => { const source = read(page.path); return /<link rel="stylesheet" href="\/assets\/site\/site\.css\?v=\d+">/.test(source) && !source.includes('article.css'); }), 'published guides load the home stylesheet and no longer load article.css');

/* ── La bibliothèque · une page de centre de ressources, pas une liste ─────
 * Ces contrôles tiennent la promesse du redesign : la page des guides offre
 * une recherche, des entrées par objectif, des catégories, un tri, un état
 * vide et des parcours, dans les TROIS langues, et ses cartes décrivent
 * exactement les guides du manifeste. */
const libraryJs = read('assets/articles/guides-library.js');
ok(!/\bimport\b|\brequire\(|https?:\/\//.test(libraryJs), 'the library script has no dependency and loads nothing');
try {
  new vm.Script(libraryJs, { filename: 'assets/articles/guides-library.js' });
  ok(true, 'library JavaScript parses cleanly');
} catch (error) {
  ok(false, 'library JavaScript parses cleanly · ' + error.message);
}
ok(/js-library/.test(libraryJs) && /\.ed \.library-tools \{ display: none;/.test(css) && /\.js-library \.ed \.library-tools \{ display: grid; \}/.test(css), 'the filters stay hidden until the script can answer them');

/* ── Le monde de la landing (propriétaire, 13 octobre 2026) ────────────────
 * L'en-tête et le pied sont ceux de la landing. La démo s'ouvre sur place, et
 * la langue comme la navigation restent atteignables sur téléphone (audit H2). */
ok(/\.data-table td::before \{ content: attr\(data-label\)/.test(css) && !/min-width:\s*620px/.test(css), 'phone tables become label and value cards instead of a 620 px scroller');
ok(/\.data-table td\.num \{ text-align: end; font-variant-numeric: tabular-nums;/.test(css), 'numeric table columns are end-aligned and tabular');

for (const locale of PUBLISHED_LOCALES) {
  const hub = read(`${locale}/guides/index.html`);
  const label = locale.toUpperCase();

  ok(/data-guides-search/.test(hub) && /role="search"/.test(hub), `${label} library offers an accessible search field`);
  ok(!/data-guides-sort|filter-pill|data-category="all"/.test(hub) && /<button type="button" class="goal-pill" data-goal="" aria-pressed="true">/.test(hub), `${label} library has one filter, by problem, with an "all guides" entry (audit H5)`);
  ok(hub.includes(`<a class="button button--small" href="/${locale}/?demo=1" data-kiwi-demo>`) && hub.includes(`<script src="/assets/trades.js?v=${stamps['assets/trades.js'].v}" defer></script>`) && hub.includes(`<script src="/assets/landing-demo-funnel.js?v=${stamps['assets/landing-demo-funnel.js'].v}" defer></script>`), `${label} demo button opens the landing's demo sheet in place`);
  ok(/<details class="language-menu">/.test(hub) && PUBLISHED_LOCALES.every((code) => hub.includes(`hreflang="${code}" lang="${code}"`)) && /<details class="nav-menu">/.test(hub) && hub.includes(`href="/${locale}/#security"`), `${label} header keeps languages, Sécurité and a phone menu`);
  ok(/data-guides-empty/.test(hub) && /data-guides-reset/.test(hub), `${label} library has an empty state with a reset control`);
  ok(/data-guides-count/.test(hub) && /aria-live="polite"/.test(hub), `${label} library announces how many guides are shown`);

  const goals = [...hub.matchAll(/data-goal="([^"]+)"/g)].map((match) => match[1]);
  ok(goals.length === GOALS.length && GOALS.every((goal) => goals.includes(goal.id)), `${label} library exposes every goal-based entry point`);
  const categories = [...hub.matchAll(/data-category="([^"]+)"/g)].map((match) => match[1]);
  ok(CATEGORIES.every((category) => categories.includes(category.id)), `${label} library cards cover the full category taxonomy`);
  ok(GOALS.every((goal) => hub.includes(goal.labels[locale])) && CATEGORIES.every((category) => hub.includes(category.labels[locale])), `${label} library labels its goals and categories in its own language`);

  /* Une carte par guide publié, ni plus ni moins, et chacune porte la
   * catégorie, le résumé et la durée du manifeste. */
  const cards = [...hub.matchAll(/<li class="guide-card[^"]*"[^>]*data-id="([^"]+)"[^>]*data-category="([^"]+)"[^>]*data-reading="(\d+)"/g)];
  ok(cards.length === TOPICS.length && new Set(cards.map((card) => card[1])).size === TOPICS.length, `${label} library shows exactly one card per published guide, none repeated`);
  ok(cards[0]?.[1] === FEATURED[0] && /<li class="guide-card guide-card--featured guide-card--lead"/.test(hub), `${label} library opens on the first featured guide`);
  ok(!/card-scene/.test(hub) && (hub.match(/class="card-icon"/g) || []).length === TOPICS.length, `${label} library cards say their subject with an icon, not an abstract pattern (audit H8)`);
  ok(TOPICS.every((topic) => cards.some((card) => card[1] === topic.id)), `${label} library card set matches the manifest`);
  ok(cards.every((card) => card[2] === TOPIC_CATEGORY[card[1]]), `${label} library cards carry their manifested category`);
  ok(TOPICS.every((topic) => hub.includes(TOPIC_CARDS[topic.id][locale])), `${label} library cards use the localized card summary`);
  /* Le résumé de carte remplace les deux paragraphes que la page répétait
   * pour chaque article. */
  ok(!TOPICS.some((topic) => hub.includes(topic.pages[locale].ogDescription) && topic.pages[locale].ogDescription.length > 90), `${label} library no longer repeats full article paragraphs`);

  ok(FEATURED.every((id) => hub.includes(`data-id="${id}"`)) && (hub.match(/guide-card--featured/g) || []).length === FEATURED.length, `${label} library features the manifested guides`);
  ok(PATHS.every((path) => hub.includes(path.titles[locale]) && path.steps.every((step) => hub.includes(`data-path-link="${path.id}"`))), `${label} library publishes every learning path`);
  ok((hub.match(/<h1\b/g) || []).length === 1 && /class="hero-facts"/.test(hub), `${label} library hero states a counted fact under a single H1`);
  /* CLAUDE.md §4 : la sélection passe par la lentille liquide partagée, jamais
   * par un style de sélection inventé pour cette surface. */
  ok(/<nav class="nav-center" data-lens-demo/.test(hub)
    && (hub.match(/data-lens-item/g) || []).length === 5
    && hub.includes(`<a data-lens-item class="on" href="/${locale}/guides/" aria-current="page">`)
    && /src="\/assets\/liquid-lens\.js\?v=\d+"/.test(hub),
    `${label} navigation marks its active item with the shared liquid lens`);
  ok(hub.includes(`>${TOPICS.length}<`) || hub.includes(`<bdi dir="ltr">${TOPICS.length}</bdi>`), `${label} library hero publishes the real number of guides`);

  /* La carte et l'article doivent annoncer la MÊME durée : les deux viennent
   * désormais de la même mesure. */
  for (const card of cards) {
    const topic = TOPICS.find((entry) => entry.id === card[1]);
    const articleSource = read(topic.routes[locale].slice(1) + 'index.html');
    const target = {
      pos: TRADES.find((t) => t.id === 'restaurant').routes,
      openRestaurant: TRADES.find((t) => t.id === 'restaurant').routes,
      stock: FEATURE_LINKS.stock, food: FEATURE_LINKS.stock, menu: FEATURE_LINKS.orderpro,
      breakEven: SITE_TOPICS.find((t) => t.id === 'cost').routes,
    }[topic.id];
    if (target) {
      const cta = articleSource.match(/<aside class="article-cta"[\s\S]*?<\/aside>/)?.[0];
      ok(cta?.includes(`href="${target[locale]}"`), `${label} ${topic.id} links to its local product or calculator`);
    }
    const byline = articleSource.match(/<div class="byline">[\s\S]*?<\/div>/)?.[0] || '';
    ok(new RegExp(`\\b${card[3]}\\b`).test(byline.replace(/<[^>]+>/g, ' ')), `${label} ${topic.id} card and article agree on the reading time (${card[3]} min)`);
  }

  const collection = JSON.parse(hub.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/)[1])['@graph'];
  const itemList = collection.find((node) => node['@type'] === 'CollectionPage')?.mainEntity;
  const guides = [...TOPICS, ...SITE_TOPICS.filter((t) => t.guide)];
  ok(itemList?.['@type'] === 'ItemList' && itemList.numberOfItems === guides.length &&
    itemList.itemListElement.length === guides.length && guides.every((guide, i) => {
      const item = itemList.itemListElement[i];
      return item.position === i + 1 && item.url === SITE + guide.routes[locale] && item.name && item.description;
    }), `${label} ItemList covers every restaurant and trade guide in this language`);
  ok(collection.some((node) => node['@type'] === 'Organization' && node.knowsAbout?.length === CATEGORIES.length), `${label} library states Kiwi's operational expertise`);
}
const sitemapGuideRows = (sitemap.match(/<url>[\s\S]*?<\/url>/g) || []).filter((row) => /<loc>https:\/\/kiwi-os\.com\/(?:fr|en|ar)\/guides\//.test(row));
const tradeGuides = SITE_TOPICS.filter((t) => t.guide);
for (const locale of PUBLISHED_LOCALES) for (const t of tradeGuides) ok(read(`${locale}/guides/index.html`).includes(`href="${t.routes[locale]}"`), `${locale} guide index links to ${t.id}`);
ok(sitemapGuideRows.length === (guideClusters.length + tradeGuides.length) * PUBLISHED_LOCALES.length, 'sitemap has exactly one row for every manifested localized guide page');
const sitemapRows = sitemap.match(/<url>[\s\S]*?<\/url>/g) || [];
const sitemapLocs = sitemapRows.map((row) => row.match(/<loc>([^<]+)<\/loc>/)?.[1]).filter(Boolean);
ok(new Set(sitemapLocs).size === sitemapLocs.length, 'sitemap has no duplicate canonical URL');
ok(sitemapLocs.every((url) => url.startsWith(`${SITE}/`) && !url.includes('://www.')), 'sitemap contains only apex-origin URLs');
for (const locale of LANDING_LOCALES) {
  const expected = [...LANDING_LOCALES.map((code) => [code, SITE + landingRoutes[code]]), ['x-default', SITE + landingRoutes.fr]];
  const row = sitemapRows.find((entry) => entry.includes(`<loc>${SITE + landingRoutes[locale]}</loc>`)) || '';
  const actual = [...row.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((match) => [match[1], match[2]]);
  ok(JSON.stringify(actual) === JSON.stringify(expected), `${locale.toUpperCase()} landing sitemap row is slash-final and matches the exact locale cluster`);
}
/* Les pages Fonctionnalités partagent le sitemap (tools/features-pages-test.mjs tient leurs lignes). */
const featureRows = (FEATURE_PAGES.length + 1) * FEATURE_LOCALES.length;
/* Les pages par métier du site (tools/build-site.mjs, tenues par tools/site-pages-test.mjs). */
const tradeRows = [...TRADES, COMMERCE, ...SITE_TOPICS].length * SITE_LOCALES.length;
ok(sitemapRows.length === published.length + LANDING_LOCALES.length + featureRows + tradeRows, 'sitemap contains only the manifested landings, trade pages, topic pages, guide hubs, localized articles and feature pages');
ok(!/<loc>https:\/\/kiwi-os\.com\/(?:fr|en|ar)<\/loc>/.test(sitemap), 'sitemap contains no redirecting slashless locale URL');

try {
  new vm.Script(js, { filename: 'assets/articles/article.js' });
  ok(true, 'article JavaScript parses cleanly');
} catch (error) {
  ok(false, 'article JavaScript parses cleanly · ' + error.message);
}

console.log(`\n  ${checks - failures}/${checks} article-template checks passed`);
if (failures) process.exit(1);
