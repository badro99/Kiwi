/* Annuaire Kiwi · les pages, rendues sur le serveur depuis D1.
 *
 *   /fr/annuaire/                       le hub (recherche ?q=, filtres, pages ?page=)
 *   /fr/annuaire/<ville>/               une ville, si elle a des fiches (sinon 404 noindex)
 *   /fr/annuaire/<ville>/<metier>/      un métier dans une ville, même règle
 *   /fr/annuaire/<slug>/                une fiche
 *   /fr/annuaire/<slug>/signaler/       signaler, corriger, demander le retrait
 *   /fr/annuaire/ajouter/               inscrire un commerce (gratuit, modéré)
 * En anglais sous /en/directory/ (add, report), en arabe sous /ar/annuaire/.
 *
 * Rendu côté serveur, pour les moteurs et pour un téléphone sans JavaScript :
 * les deux formulaires sont des <form> ordinaires qui postent vers
 * /api/directory/submit et /api/directory/report. Le cadre (en-tête, pied de
 * page, feuilles) est celui de l'accueil (tools/build-site.mjs), écrit par
 * tools/build-guides.mjs dans ./_directory-chrome.js ; le corps des pages
 * porte le même noir, les mêmes cartes à filet et la même menthe rare
 * (assets/site/site.css, puis assets/directory/directory.css). Tout texte
 * venu d'un commerce est échappé ; aucune donnée de contact privée n'est lue
 * ici (PUBLIC_COLUMNS, ./_directory.js).
 *
 * Table absente (migration pas encore appliquée) : listes vides, jamais 500. */
import { CHROME, ASSETS } from './_directory-chrome.js';
import { STR, fill } from './_directory-strings.js';
import {
  CITIES, TRADES, PER_PAGE, cityBySlug, tradeById, tradeBySlug,
  listListings, facets, listingBySlug, clientExtras, formToken, openStatus, logoFor, listingLogoTimes,
} from './_directory.js';

export const SITE = 'https://kiwi-os.com';
export const LOCALES = ['fr', 'en', 'ar'];
export const BASE = { fr: '/fr/annuaire/', en: '/en/directory/', ar: '/ar/annuaire/' };
export const WORDS = { fr: { add: 'ajouter', report: 'signaler' }, en: { add: 'add', report: 'report' }, ar: { add: 'ajouter', report: 'signaler' } };

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ldJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const icon = (name, extra = '') => `<i class="ms ms--${name}${extra ? ' ' + extra : ''}" aria-hidden="true"></i>`;
const num = (n, lang) => (lang === 'ar' ? `<bdi dir="ltr">${n}</bdi>` : String(n));
const two = (i) => String(i + 1).padStart(2, '0');
const cityName = (slug, lang) => { const c = cityBySlug(slug); return c ? c.label[lang] : slug; };
const tradeName = (id, lang) => { const t = tradeById(id); return t ? t.label[lang] : id; };
/* Un texte venu d'un commerce (nom, présentation, adresse) s'isole dans un
 * <bdi> : un nom latin dans une page arabe garde sa ponctuation à sa place,
 * et le bloc qui le porte suit la direction de la page (pas de dir="auto"). */
const bdi = (v) => `<bdi>${esc(v)}</bdi>`;
/* « 1 rue Exemple, Casablanca » ; en arabe « <adresse>، الدار البيضاء ». */
const placeLine = (address, city, lang) => (address ? `${bdi(address)}${lang === 'ar' ? '، ' : ', '}${esc(city)}` : esc(city));
const addHref = (lang) => `${BASE[lang]}${WORDS[lang].add}/`;
/* Le bouton de l'accueil (arrowButton de tools/build-site.mjs) : libellé, puis la flèche qui tourne. */
const arrowBtn = (href, label, cls = '', attrs = '') => `<a class="button${cls ? ' ' + cls : ''}" href="${esc(href)}"${attrs}>${esc(label)} <span class="arrow" aria-hidden="true">${icon('north_east')}</span></a>`;
const AURA = '<div class="aura" aria-hidden="true"><span class="aura-glow aura-glow--a"></span><span class="aura-glow aura-glow--b"></span><canvas class="aura-dots"></canvas></div>';

/* Les adresses d'une même page dans les trois langues : `rel` est le chemin
 * sous la base (« casablanca/ », « cafe-atlas-casablanca/signaler/ »). */
export const routes = (rel = '') => Object.fromEntries(LOCALES.map((l) => [l, BASE[l] + rel]));
const relFor = (lang, kind, a = '') => kind === 'add' ? WORDS[lang].add + '/' : kind === 'report' ? `${a}/${WORDS[lang].report}/` : a;

function count(n, lang) {
  const s = STR[lang];
  return n === 0 ? s.countZero : fill(n === 1 ? s.countOne : s.countMany, { n: num(n, lang) });
}

/* ── Le document ─────────────────────────────────────────────────────────── */
/** @param {string} lang @param {{ title: string, description: string, rel: string, canonical?: boolean, noindex?: boolean, ld?: any[], body: string, query?: string, globe?: boolean }} opts */
function page(lang, { title, description, rel, canonical = true, noindex = false, ld = [], body, query = '', globe = false }) {
  const rts = routes(rel);
  const url = SITE + rts[lang] + query;
  let header = CHROME[lang].header;
  for (const l of LOCALES) header = header.split(`%%ROUTE_${l}%%`).join(rts[l]);
  const alternates = canonical && !noindex
    ? LOCALES.map((l) => `  <link rel="alternate" hreflang="${l}" href="${esc(SITE + rts[l] + query)}">`).join('\n')
      + `\n  <link rel="alternate" hreflang="x-default" href="${esc(SITE + rts.fr + query)}">` : '';
  return `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="${noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}">
${canonical && !noindex ? `  <link rel="canonical" href="${esc(url)}">\n${alternates}\n` : ''}  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Kiwi">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(url)}">
  <meta name="twitter:card" content="summary">
  <meta name="theme-color" content="#000000">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="preload" href="${ASSETS.font}" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="${ASSETS.legacyFaces}">
  <link rel="stylesheet" href="${ASSETS.siteCss}">
  <link rel="stylesheet" href="${ASSETS.iconsCss}">
  <link rel="stylesheet" href="${ASSETS.directoryCss}">
  <script>document.documentElement.classList.add('js')</script>
${ld.map((x) => `  <script type="application/ld+json">${ldJson(x)}</script>`).join('\n')}
</head>
<body class="dir-page">
  ${AURA}
  ${header}
  <main id="main">
${body}
  </main>
  ${CHROME[lang].footer}
  <script src="${ASSETS.lens}" defer></script>
  <script src="${ASSETS.trades}" defer></script>
  <script src="${ASSETS.demoFunnel}" defer></script>
  <script src="${ASSETS.siteJs}" defer></script>
${globe ? `  <script src="${ASSETS.globe}" defer></script>\n` : ''}  <script src="${ASSETS.directoryJs}" defer></script>
</body>
</html>
`;
}

/** @param {string} lang @param {any[]} items @param {any[] | null} [backTo] */
/* Le fil d'Ariane n'est plus affiché (propriétaire, 14 déc. 2026 : retiré de
 * toutes les pages) ; il reste dans le JSON-LD pour les moteurs de recherche.
 * `backTo` est gardé pour les appels existants. */
function crumbs(lang, items, backTo = null) { // eslint-disable-line no-unused-vars
  const s = STR[lang];
  const all = [[`/${lang}/`, s.home], ...items];
  const ld = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: all.map(([href, label], i) => ({ '@type': 'ListItem', position: i + 1, name: label, ...(href ? { item: SITE + href } : {}) })),
  };
  return { html: '', ld };
}

/* La barre de recherche : une seule capsule sur ordinateur, trois lignes sur
 * téléphone. Un <form> GET ordinaire, elle marche sans JavaScript. */
function searchForm(lang, { q = '', city = '', trade = '' } = {}) {
  const s = STR[lang];
  const opt = (v, label, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  return `<form class="dir-search" method="get" action="${BASE[lang]}" role="search" aria-label="${esc(s.searchLabel)}">
<div class="dir-search-field"><label class="visually-hidden" for="dir-q">${esc(s.searchLabel)}</label>${icon('search')}<input type="search" id="dir-q" name="q" value="${esc(q)}" placeholder="${esc(s.searchPh)}" maxlength="80" autocomplete="off"></div>
<div class="dir-select"><label class="visually-hidden" for="dir-city">${esc(s.cityLabel)}</label>${icon('location_on', 'dir-select-lead')}<select id="dir-city" name="ville">${opt('', s.allCities, !city)}${CITIES.map((c) => opt(c.slug, c.label[lang], c.slug === city)).join('')}</select>${icon('expand_more', 'dir-select-caret')}</div>
<div class="dir-select"><label class="visually-hidden" for="dir-trade">${esc(s.tradeLabel)}</label>${icon('category', 'dir-select-lead')}<select id="dir-trade" name="metier">${opt('', s.allTrades, !trade)}${TRADES.map((t) => opt(t.slug, t.label[lang], t.slug === trade)).join('')}</select>${icon('expand_more', 'dir-select-caret')}</div>
<button class="button button--mint dir-search-go" type="submit">${icon('search')}<span>${esc(s.searchBtn)}</span></button>
</form>`;
}

/* La couverture d'une fiche, sans photo inventée : le zellige de l'annuaire
 * (assets/directory/zellige.svg) décalé par fiche (six variantes tirées du
 * slug), l'icône du métier ou le logo du client Kiwi, et le nom de la ville
 * dans l'autre écriture (l'arabe sur les pages latines, le latin sur la page arabe). */
export const variant = (key) => { let h = 0; for (const ch of String(key)) h = (h * 31 + Number(ch.codePointAt(0))) >>> 0; return h % 6; };
const otherScript = (city, lang) => { const c = cityBySlug(city); return c ? { text: lang === 'ar' ? c.label.fr : c.label.ar, lang: lang === 'ar' ? 'fr' : 'ar' } : null; };
const logoSrc = (slug, v) => `/api/directory/logo?slug=${esc(slug)}&amp;v=${Number(v)}`;
/* Les marques dont le logo entier, nom compris, prend toute la couverture et la bannière, le symbole
 * seul allant dans le carré de profil. Le propriétaire les nomme une à une (29 déc. 2026). `bg` : le
 * fond du logo ; `mark` : largeur, gauche et haut de l'image dans le carré, en %, pour n'y voir que
 * le symbole (à refaire si le logo change). */
const FULL_LOGO = {
  'dar-bouazza-immo-casablanca': { bg: '#fff', mark: [261, 3.4, 5.9] },
};
const fullLogo = (slug, logo) => (logo && Object.hasOwn(FULL_LOGO, slug) ? FULL_LOGO[slug] : null);
const logoMark = (full, slug, logo, cls) => `<span class="dir-mark ${cls}" style="background:${full.bg}" aria-hidden="true"><img src="${logoSrc(slug, logo)}" alt="" style="width:${full.mark[0]}%;left:${full.mark[1]}%;top:${full.mark[2]}%" decoding="async"></span>`;
function cover(r, lang, logo = 0) {
  const full = fullLogo(r.slug, logo);
  if (full) return `<span class="dir-cover dir-cover--full" style="background:${full.bg}" aria-hidden="true"><img class="dir-full" src="${logoSrc(r.slug, logo)}" alt="" loading="lazy" decoding="async"></span>`;
  const t = tradeById(r.trade);
  const alt = otherScript(r.city, lang);
  const mark = logo
    ? `<span class="dir-cover-logo"><img src="${logoSrc(r.slug, logo)}" alt="" width="64" height="64" loading="lazy" decoding="async"></span>`
    : `<span class="dir-cover-mark">${icon(t ? t.icon : 'storefront')}</span>`;
  return `<span class="dir-cover dir-cover--v${variant(r.slug)}" aria-hidden="true">${mark}${alt ? `<span class="dir-cover-city" lang="${alt.lang}">${esc(alt.text)}</span>` : ''}</span>`;
}

/* Les logos d'une page de cartes : au plus une lecture par client affiché, et
 * une seule requête (les dates, pas les images) pour les inscriptions publiques. */
async function cardLogos(env, rows) {
  /** @type {Record<string, number>} */
  const out = {};
  const pub = rows.filter((r) => !r.client && r.id);
  const times = await listingLogoTimes(env, pub.map((r) => r.id));
  for (const r of pub) if (times[r.id]) out[r.slug] = times[r.id];
  await Promise.all(rows.filter((r) => r.client && r.merchant).map(async (r) => {
    const l = await logoFor(env, r.merchant).catch(() => null);
    if (l) out[r.slug] = l.updated || 1;
  }));
  return out;
}

function card(r, lang, logos = {}) {
  const s = STR[lang];
  const t = tradeById(r.trade);
  const summary = r.description ? r.description.replace(/\s+/g, ' ').slice(0, 180) : '';
  const full = fullLogo(r.slug, logos[r.slug]);
  return `<li class="dir-card${r.client ? ' dir-card--client' : ''}"><article aria-labelledby="dir-${esc(r.slug)}"><a class="dir-card-link" href="${BASE[lang]}${esc(r.slug)}/">
${cover(r, lang, logos[r.slug] || 0)}<span class="dir-card-body">
<span class="dir-card-top">${full ? logoMark(full, r.slug, logos[r.slug], 'dir-mark--card') : ''}<span class="dir-card-trade">${icon(t ? t.icon : 'storefront')}<span>${esc(tradeName(r.trade, lang))}</span></span>${r.client ? `<span class="dir-badge">${icon('verified')}${esc(s.clientBadge)}</span>` : ''}</span>
<h3 class="card-title" id="dir-${esc(r.slug)}">${bdi(r.name)}</h3>${summary ? `<span class="dir-card-summary">${bdi(summary)}</span>` : ''}
<span class="dir-card-meta">${icon('location_on')}<span class="dir-card-place">${placeLine(r.address, cityName(r.city, lang), lang)}</span><span class="dir-card-go">${icon('arrow_forward', 'flip')}</span></span>
</span></a></article></li>`;
}

/* Une fiche d'exemple, dessinée comme une vraie, et dite « exemple » : aucun
 * nom de commerce inventé. La même figure, en aperçu vivant, accompagne le
 * formulaire d'inscription (assets/directory/directory.js la remplit). Ses
 * règles vivent à la fin de assets/site/site.css, que l'accueil partage. */
/** @param {string} lang @param {{ tag: string, name: string, meta: string, tile?: string, badges?: string, desc?: string, rows?: any[], cls?: string, attrs?: string }} card */
function sampleCard(lang, { tag, name, meta, tile = 'local_cafe', badges = '', desc = '', rows = [], cls = '', attrs = '' }) {
  return `<figure class="dir-sample${cls ? ' ' + cls : ''}"${attrs}>
<figcaption class="dir-sample-tag">${icon('visibility')}${esc(tag)}</figcaption>
<div class="dir-sample-card"><span class="dir-cover dir-cover--v2 dir-sample-cover" aria-hidden="true"></span>
<div class="dir-sample-head"><span class="dir-sample-logo" data-p-tile>${icon(tile)}</span><div><p class="dir-sample-name"><bdi data-p-name>${esc(name)}</bdi></p><p class="dir-sample-meta" data-p-meta>${esc(meta)}</p></div></div>
${badges ? `<div class="dir-sample-badges">${badges}</div>` : ''}<p class="dir-sample-desc" data-p-desc${desc ? '' : ' hidden'}>${bdi(desc)}</p>
<ul class="dir-sample-rows">${rows.map(([ic, label, a = '']) => `<li${a}>${icon(ic)}<span>${label && label.html ? label.html : esc(label)}</span>${icon('chevron_right', 'flip dir-sample-chev')}</li>`).join('')}</ul>
</div>
</figure>`;
}

function exampleCard(lang) {
  const s = STR[lang];
  const tm = lang === 'ar' ? `<bdi dir="ltr">${s.sampleUntil}</bdi>` : s.sampleUntil;
  const badges = `<span class="dir-sample-badge">${icon('verified')}${esc(s.clientBadge)}</span><span class="dir-sample-open"><span class="dir-sample-dot"></span><span>${esc(s.openNow)} · ${esc(s.openUntil).replace('{t}', tm)}</span></span>`;
  return sampleCard(lang, { tag: s.sampleLabel, name: s.sampleName, meta: s.sampleMeta, badges, rows: [['menu_book', s.menu], ['calendar_month', s.booking], ['location_on', s.directions]] });
}

/** @param {string} lang @param {any[]} rows @param {number} total @param {{ heading?: string, headingHtml?: string, emptyCity?: string, launch?: boolean, logos?: Record<string, number> }} [opts] */
function listBlock(lang, rows, total, { heading, headingHtml = '', emptyCity = '', launch = false, logos = {} } = {}) {
  const s = STR[lang];
  /* L'annuaire sans aucune fiche : on le dit, et on montre le chemin. */
  if (launch && !rows.length) {
    return `<section class="dir-launch" aria-labelledby="dir-list-title">
<div class="dir-launch-copy">
<p class="dir-kicker"><span class="dir-pulse" aria-hidden="true"></span>${esc(s.emptyKicker)}<span class="visually-hidden" role="status">, ${count(total, lang)}</span></p>
<h2 class="dir-launch-title" id="dir-list-title">${esc(s.emptyTitle)}</h2>
<p class="dir-launch-text">${esc(s.emptyHubText)}</p>
<div class="dir-actions">${arrowBtn(addHref(lang), s.addCta, 'button--mint')}<a class="button button--ghost" href="#dir-how">${esc(s.howLink)}</a></div>
<p class="dir-hint">${icon('verified')}<span>${esc(s.clientHint)}</span></p>
</div>
<div class="dir-launch-fig">${exampleCard(lang)}</div>
</section>`;
  }
  const head = `<div class="dir-list-head"><h2 class="dir-h2" id="dir-list-title">${headingHtml || esc(heading || s.allListings)}</h2><p class="dir-count" role="status">${count(total, lang)}</p></div>`;
  if (!rows.length) {
    return `<section class="dir-list" aria-labelledby="dir-list-title">${head}<div class="dir-empty"><span class="dir-tile dir-tile--lg">${icon('search_off')}</span><div><h3>${esc(emptyCity || s.emptyTitle)}</h3><p>${esc(s.emptyText)}</p><p class="dir-hint">${icon('verified')}<span>${esc(s.clientHint)}</span></p>
<div class="dir-actions">${arrowBtn(addHref(lang), s.addCta, 'button--mint')}</div></div></div></section>`;
  }
  return `<section class="dir-list" aria-labelledby="dir-list-title">${head}<ol class="dir-grid">${rows.map((r) => card(r, lang, logos)).join('')}</ol></section>`;
}

function pager(lang, pageNo, total, hrefFor) {
  const pages = Math.ceil(total / PER_PAGE);
  if (pages <= 1) return '';
  const s = STR[lang];
  const prev = pageNo > 1 ? `<a class="button button--ghost button--small" rel="prev" href="${esc(hrefFor(pageNo - 1))}">${esc(s.prev)}</a>` : '';
  const next = pageNo < pages ? `<a class="button button--ghost button--small" rel="next" href="${esc(hrefFor(pageNo + 1))}">${esc(s.next)}</a>` : '';
  return `<nav class="dir-pager" aria-label="${esc(s.pagerLabel)}">${prev}<span>${fill(s.pageOf, { p: num(pageNo, lang), n: num(pages, lang) })}</span>${next}</nav>`;
}

const STEP_ICONS = ['volunteer_activism', 'how_to_reg', 'verified'];
function steps(lang) {
  const s = STR[lang];
  return `<section class="dir-how" id="dir-how" aria-labelledby="dir-how-title"><h2 class="dir-h2" id="dir-how-title">${esc(s.howTitle)}</h2><ol class="dir-steps">${s.steps.map(([h, p], i) => `<li><span class="dir-step-top"><span class="dir-tile">${icon(STEP_ICONS[i])}</span><span class="dir-step-num" aria-hidden="true">${two(i)}</span></span><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join('')}</ol></section>`;
}

/* Le haut de page : centré comme l'accueil (`center`), ou aligné au début pour une fiche. */
function hero(lang, { crumbsHtml, eyebrow = '', eyebrowHtml = '', h1, deck = '', extra = '', center = true, before = '', after = '', cls = '' }) {
  return `<header class="dir-hero library-hero${center ? ' dir-hero--center' : ''}${cls ? ' ' + cls : ''}"><div class="wrap dir-hero-inner">${crumbsHtml}${before}
${eyebrowHtml || eyebrow ? `<p class="eyebrow">${eyebrowHtml || esc(eyebrow)}</p>` : ''}
${h1}
${deck ? `<p class="lede">${esc(deck)}</p>` : ''}
${extra}
</div>${after}</header>`;
}
const display = (a, b = '') => `<h1 class="display dir-display">${esc(a)}${b ? ` <span class="accent">${esc(b)}</span>` : ''}</h1>`;

const pageParam = (url) => Math.min(500, Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1));

/* ── Le hub ──────────────────────────────────────────────────────────────── */
async function hub(env, lang, url) {
  const s = STR[lang];
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 80);
  const tradeSlug = String(url.searchParams.get('metier') || '');
  const citySlug = String(url.searchParams.get('ville') || '');
  const city = cityBySlug(citySlug), trade = tradeBySlug(tradeSlug);
  /* Un filtre sans recherche a sa propre page, indexable. */
  if (!q && city) return redirect(BASE[lang] + city.slug + '/' + (trade ? trade.slug + '/' : ''));
  const pageNo = pageParam(url);
  const [list, f] = await Promise.all([
    listListings(env, { q, city: city ? city.slug : '', trade: trade ? trade.id : '', page: pageNo }),
    facets(env),
  ]);
  const totalAll = f.reduce((a, x) => a + x.n, 0);
  const citiesWith = cityCounts(f);
  const filtered = !!(q || trade || city);
  const launch = !filtered && totalAll === 0;
  const { html: crumbsHtml, ld } = crumbs(lang, [[BASE[lang], s.directory]]);
  /* Les chiffres ne s'affichent que lorsqu'il y en a : un « 0 » en vitrine ne dit rien d'utile. */
  const facts = totalAll ? `<dl class="dir-stats"><div><dt>${esc(s.factListings)}</dt><dd>${num(totalAll, lang)}</dd></div><div><dt>${esc(s.factCities)}</dt><dd>${num(citiesWith.length, lang)}</dd></div><div><dt>${esc(s.factPrice)}</dt><dd>${esc(s.free)}</dd></div></dl>` : '';
  /* L'annuaire vide porte déjà son appel, plus fort, juste sous la recherche : pas de doublon. */
  const actions = launch ? '' : `<div class="dir-hero-actions">${arrowBtn(addHref(lang), s.addCta, 'button--ghost')}</div>`;
  const logos = await cardLogos(env, list.rows);
  /* Les métiers qui ont des fiches, en tuiles : on parcourt avant de chercher. */
  const tradesWith = TRADES.map((t) => [t, f.filter((x) => x.trade === t.id).reduce((a, x) => a + x.n, 0)]).filter(([, n]) => n > 0);
  const tradeTiles = !filtered && tradesWith.length > 1 ? `<section class="dir-browse dir-browse--trades" aria-labelledby="dir-trades-all"><h2 class="dir-h2" id="dir-trades-all">${esc(s.browseAllTrades)}</h2><ul class="dir-trades">${tradesWith.map(([t, n]) => `<li><a href="${BASE[lang]}?metier=${t.slug}"><span class="dir-trade-ic">${icon(t.icon)}</span><span class="dir-trade-name">${esc(t.label[lang])}</span><span class="dir-trade-n">${count(n, lang)}</span></a></li>`).join('')}</ul></section>` : '';
  /* L'horizon du globe de l'accueil (assets/site/globe.js), sous la recherche ; l'image fixe sans WebGL. */
  const horizon = filtered ? '' : `<div class="hero-visual dir-horizon" aria-hidden="true"><img class="hero-dome" src="/assets/site/art/horizon.webp" width="1536" height="624" alt="" decoding="async"></div>`;
  const body = hero(lang, {
    crumbsHtml, eyebrow: s.eyebrow, h1: display(s.h1a, s.h1b), cls: filtered ? '' : 'dir-hero--globe',
    deck: s.deck, extra: searchForm(lang, { q, city: city ? city.slug : '', trade: trade ? trade.slug : '' }) + actions + facts, after: horizon,
  }) + `<div class="wrap dir-body">
${tradeTiles}
${listBlock(lang, list.rows, list.total, { headingHtml: q ? (city ? fill(esc(s.resultsForIn), { q: bdi(q), city: esc(city.label[lang]) }) : fill(esc(s.resultsFor), { q: bdi(q) })) : esc(trade ? trade.label[lang] : s.allListings), launch, logos })}
${pager(lang, pageNo, list.total, (p) => BASE[lang] + '?' + new URLSearchParams({ ...(q ? { q } : {}), ...(city ? { ville: city.slug } : {}), ...(trade ? { metier: trade.slug } : {}), page: String(p) }).toString())}
${citiesWith.length ? `<section class="dir-browse" aria-labelledby="dir-cities"><h2 class="dir-h2" id="dir-cities">${esc(s.browseCities)}</h2><ul class="dir-citygrid">${citiesWith.map(([c, n]) => cityTile(c, n, lang)).join('')}</ul></section>` : ''}
${steps(lang)}
${launch ? '' : closing(lang)}
</div>`;
  const query = !filtered && pageNo > 1 ? `?page=${pageNo}` : '';
  return html(page(lang, {
    title: s.hubTitle, description: s.hubDescription, rel: '', noindex: filtered, query, body,
    ld: [ld, { '@context': 'https://schema.org', '@type': 'CollectionPage', name: s.hubTitle, description: s.hubDescription, url: SITE + BASE[lang], inLanguage: lang }], globe: !filtered,
  }), filtered ? 60 : 300);
}

/* Une ville en tuile : son nom, le même dans l'autre écriture, et ses fiches. */
function cityTile(c, n, lang) {
  const alt = otherScript(c, lang);
  return `<li><a class="dir-city dir-cover--v${variant(c)}" href="${BASE[lang]}${c}/"><span class="dir-city-name">${esc(cityName(c, lang))}</span>${alt ? `<span class="dir-city-alt" lang="${alt.lang}">${esc(alt.text)}</span>` : ''}<span class="dir-city-n">${count(n, lang)}${icon('arrow_forward', 'flip')}</span></a></li>`;
}

/* L'appel de fin de page, quand des fiches sont déjà là. */
function closing(lang) {
  const s = STR[lang];
  return `<aside class="dir-closing" aria-labelledby="dir-closing-title"><div><h2 class="dir-closing-title" id="dir-closing-title">${esc(s.addH1a)} <span class="accent">${esc(s.addH1b)}</span></h2><p>${esc(s.addDeck)}</p></div>${arrowBtn(addHref(lang), s.addCta, 'button--mint')}</aside>`;
}

function cityCounts(f) {
  const by = new Map();
  for (const x of f) by.set(x.city, (by.get(x.city) || 0) + x.n);
  return CITIES.map((c) => [c.slug, by.get(c.slug) || 0]).filter(([, n]) => n > 0);
}

/* ── Une ville, un métier dans une ville ─────────────────────────────────── */
async function place(env, lang, url, city, trade) {
  const s = STR[lang];
  const pageNo = pageParam(url);
  const [list, f] = await Promise.all([listListings(env, { city: city.slug, trade: trade ? trade.id : '', page: pageNo }), facets(env)]);
  const logos = await cardLogos(env, list.rows);
  const cName = city.label[lang];
  const rel = city.slug + '/' + (trade ? trade.slug + '/' : '');
  const trail = [[BASE[lang], s.directory], [trade ? BASE[lang] + city.slug + '/' : '', cName]];
  if (trade) trail.push(['', trade.label[lang]]);
  const { html: crumbsHtml, ld } = crumbs(lang, trail);
  const title = trade ? fill(s.tradeTitle, { trade: trade.label[lang], city: cName }) : fill(s.cityTitle, { city: cName });
  const description = trade ? fill(s.tradeDescription, { trade: trade.label[lang], city: cName }) : fill(s.cityDescription, { city: cName });
  const trades = TRADES.map((t) => [t, f.filter((x) => x.city === city.slug && x.trade === t.id).reduce((a, x) => a + x.n, 0)]).filter(([, n]) => n > 0);
  const empty = list.total === 0;
  const h1 = trade ? display(trade.label[lang], cName) : display(s.cityH1a, cName);
  const body = hero(lang, { crumbsHtml, eyebrow: s.eyebrow, h1, deck: description, extra: searchForm(lang, { city: city.slug, trade: trade ? trade.slug : '' }) })
    + `<div class="wrap dir-body">
${listBlock(lang, list.rows, list.total, { heading: trade ? trade.label[lang] : cName, emptyCity: fill(s.cityEmpty, { city: cName }), logos })}
${pager(lang, pageNo, list.total, (p) => `${BASE[lang]}${rel}?page=${p}`)}
${!trade && trades.length > 1 ? `<section class="dir-browse" aria-labelledby="dir-trades"><h2 class="dir-h2" id="dir-trades">${esc(fill(s.browseTrades, { city: cName }))}</h2><ul class="dir-trades">${trades.map(([t, n]) => `<li><a href="${BASE[lang]}${city.slug}/${t.slug}/"><span class="dir-trade-ic">${icon(t.icon)}</span><span class="dir-trade-name">${esc(t.label[lang])}</span><span class="dir-trade-n">${count(n, lang)}</span></a></li>`).join('')}</ul></section>` : ''}
${closing(lang)}
</div>`;
  /* Une page de ville sans fiche n'existe pas pour les moteurs : 404, noindex. */
  return html(page(lang, { title, description, rel, noindex: empty, query: pageNo > 1 ? `?page=${pageNo}` : '', body, ld: empty ? [] : [ld] }), 300, empty ? 404 : 200);
}

/* ── Une fiche ───────────────────────────────────────────────────────────── */
export function waNumber(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  if (/^0[567]\d{8}$/.test(d)) return '212' + d.slice(1);
  return d;
}
const telHref = (phone) => 'tel:' + String(phone || '').replace(/[^\d+]/g, '');
const mapHref = (r, lang) => 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(`${r.name}, ${r.address}, ${cityName(r.city, 'fr')}, Maroc`);
const DAY_LD = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

export function listingLd(r, extras, lang) {
  const t = tradeById(r.trade);
  const out = {
    '@context': 'https://schema.org', '@type': t ? t.ld : 'LocalBusiness', name: r.name,
    url: SITE + BASE[lang] + r.slug + '/',
    address: { '@type': 'PostalAddress', addressLocality: cityName(r.city, 'fr'), addressCountry: 'MA', ...(r.address ? { streetAddress: r.address } : {}) },
  };
  if (r.description) out.description = r.description;
  if (r.phone) out.telephone = r.phone.startsWith('+') ? r.phone : '+' + waNumber(r.phone);
  if (r.website) out.sameAs = [r.website];
  if (extras && extras.menu) out.hasMenu = SITE + extras.menu;
  if (extras && extras.logo) out.logo = SITE + '/api/directory/logo?slug=' + encodeURIComponent(r.slug);
  if (extras && extras.hours) {
    out.openingHoursSpecification = extras.hours.flatMap((d) => d.periods.map((p) => ({
      '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/' + DAY_LD[d.day], opens: p.from, closes: p.to,
    })));
  }
  return out;
}

async function listing(env, lang, slug) {
  const r = await listingBySlug(env, slug);
  if (!r) return notFound(lang);
  const s = STR[lang];
  const extras = r.client ? await clientExtras(env, r.merchant) : null;
  const ownLogo = r.client ? 0 : (await listingLogoTimes(env, [r.id]))[r.id] || 0;
  const logoTs = (extras && extras.logo) || ownLogo;
  const t = tradeById(r.trade);
  const cName = cityName(r.city, lang);
  const { html: crumbsHtml, ld } = crumbs(lang, [[BASE[lang], s.directory], [BASE[lang] + r.city + '/', cName], [BASE[lang] + r.city + '/' + (t ? t.slug : r.trade) + '/', tradeName(r.trade, lang)], ['', r.name]],
    /* Le métier est déjà dans le surtitre juste dessous : le retour mène à la ville. */
    [BASE[lang] + r.city + '/', cName]);
  const act = (cls, href, ic, label, rel = '') => `<a class="button dir-act${cls ? ' ' + cls : ''}" href="${esc(href)}"${rel ? ` rel="${rel}"` : ''}>${icon(ic)}${esc(label)}</a>`;
  const actions = [];
  if (extras && extras.menu) actions.push(act('', extras.menu, 'menu_book', s.menu));
  if (extras && extras.booking) actions.push(act(actions.length ? 'button--ghost' : '', extras.booking, 'calendar_month', s.booking));
  if (r.phone) actions.push(act(actions.length ? 'button--ghost' : '', telHref(r.phone), 'call', s.call));
  if (r.whatsapp) actions.push(act('button--ghost', `https://wa.me/${waNumber(r.phone)}`, 'chat', s.whatsapp, 'noopener'));
  if (r.website) actions.push(act('button--ghost', r.website, 'language', s.visit, 'noopener nofollow ugc'));
  if (r.address) actions.push(act(actions.length ? 'button--ghost' : '', mapHref(r, lang), 'location_on', s.directions, 'noopener'));
  /* Ouvert maintenant, sur les horaires publiés par la caisse (openStatus). */
  const st = extras && extras.hours ? openStatus(extras.hours, Date.now(), extras.zone) : null;
  const tm = (x) => (lang === 'ar' ? `<bdi dir="ltr">${esc(x)}</bdi>` : esc(x));
  const dayWord = (d) => (lang === 'fr' ? s.days[d].toLowerCase() : s.days[d]);
  const openPill = !st ? '' : st.open
    ? `<span class="dir-open is-open"><i class="dir-dot" aria-hidden="true"></i>${esc(s.openNow)} · ${esc(s.openUntil).replace('{t}', tm(st.until))}</span>`
    : `<span class="dir-open is-closed">${icon('schedule')}${esc(s.closedNow)} · ${esc(st.inDays === 0 ? s.opensToday : st.inDays === 1 ? s.opensTomorrow : s.opensDay).replace('{day}', esc(dayWord(st.day))).replace('{t}', tm(st.from))}</span>`;
  const full = fullLogo(r.slug, logoTs);
  const logo = full ? logoMark(full, r.slug, logoTs, 'dir-logo') : logoTs
    ? `<img class="dir-logo" src="${logoSrc(r.slug, logoTs)}" alt="" width="112" height="112">`
    : `<span class="dir-logo dir-logo--icon">${icon(t ? t.icon : 'storefront')}</span>`;
  const badges = (r.client ? `<span class="dir-badge">${icon('verified')}${esc(s.clientBadge)}</span>` : '') + openPill;
  const h1 = `<div class="dir-id">${logo}<div class="dir-id-text"><p class="eyebrow">${esc(`${tradeName(r.trade, lang)} · ${cName}`)}</p><h1 class="dir-name">${bdi(r.name)}</h1></div></div>${badges ? `<div class="dir-badges">${badges}</div>` : ''}`;
  const facts = [
    ['location_on', s.address, placeLine(r.address, cName, lang)],
    r.phone ? ['call', s.phone, `<a class="dir-fact-link" href="${esc(telHref(r.phone))}"><bdi dir="ltr">${esc(r.phone)}</bdi></a>`] : null,
    r.website ? ['language', s.website, `<a class="dir-fact-link" href="${esc(r.website)}" rel="noopener nofollow ugc"><bdi dir="ltr">${esc(r.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</bdi></a>`] : null,
  ].filter((x) => x !== null).map(([ic, dt, dd]) => `<div><dt><span class="dir-tile dir-tile--sm">${icon(ic)}</span><span class="dir-sr">${esc(dt)}</span></dt><dd>${dd}</dd></div>`).join('');
  const hours = extras && extras.hours ? `<section class="dir-panel" aria-labelledby="dir-hours"><h2 id="dir-hours">${esc(s.hours)}</h2><table class="dir-hours"><tbody>${extras.hours.map((d) => `<tr><th scope="row">${esc(s.days[d.day])}</th><td>${d.periods.length ? d.periods.map((p) => `<bdi dir="ltr">${esc(p.from)} – ${esc(p.to)}</bdi>`).join(', ') : esc(s.closed)}</td></tr>`).join('')}</tbody></table><p class="dir-note">${esc(s.hoursNote)}</p></section>` : '';
  const kiwi = r.client ? '' : `<section class="dir-panel dir-kiwi" aria-labelledby="dir-kiwi"><h2 id="dir-kiwi">${esc(s.kiwiTitle)}</h2><p>${esc(s.kiwiText)}</p>${arrowBtn(`/${lang}/`, s.kiwiBtn, 'button--small')}</section>`;
  /* La bannière : le zellige de la fiche, et la ville en grand dans l'autre écriture. */
  const alt = otherScript(r.city, lang);
  const banner = full ? `<div class="dir-banner dir-banner--full" style="background:${full.bg}" aria-hidden="true"><img class="dir-full" src="${logoSrc(r.slug, logoTs)}" alt="" decoding="async"></div>`
    : `<div class="dir-banner dir-cover--v${variant(r.slug)}${r.client ? ' dir-banner--client' : ''}" aria-hidden="true">${alt ? `<span class="dir-banner-city" lang="${alt.lang}">${esc(alt.text)}</span>` : ''}</div>`;
  /* Sur téléphone, appeler, écrire et y aller restent sous le pouce. */
  const dock = [
    r.phone ? [telHref(r.phone), 'call', s.call, ''] : null,
    r.whatsapp ? [`https://wa.me/${waNumber(r.phone)}`, 'chat', s.whatsapp, 'noopener'] : null,
    r.address ? [mapHref(r, lang), 'location_on', s.directions, 'noopener'] : null,
  ].filter((x) => x !== null);
  const dockHtml = dock.length ? `<nav class="dir-dock" aria-label="${esc(s.quickActions)}">${dock.map(([href, ic, label, rel], i) => `<a class="dir-dock-btn${i === 0 ? ' is-main' : ''}" href="${esc(href)}"${rel ? ` rel="${rel}"` : ''}>${icon(ic)}<span>${esc(label)}</span></a>`).join('')}</nav>` : '';
  /* D'autres adresses de la même ville, pour continuer à parcourir. */
  const near = (await listListings(env, { city: r.city }).catch(() => ({ rows: [] }))).rows.filter((x) => x.slug !== r.slug).slice(0, 3);
  const nearLogos = await cardLogos(env, near);
  const nearHtml = near.length ? `<section class="dir-list dir-near" aria-labelledby="dir-near"><div class="dir-list-head"><h2 class="dir-h2" id="dir-near">${esc(fill(s.nearbyTitle, { city: cName }))}</h2><a class="dir-near-all" href="${BASE[lang]}${esc(r.city)}/">${esc(s.seeCity)}${icon('arrow_forward', 'flip')}</a></div><ol class="dir-grid">${near.map((x) => card(x, lang, nearLogos)).join('')}</ol></section>` : '';
  const body = hero(lang, { crumbsHtml, before: banner, cls: 'dir-hero--sheet', h1, center: false, extra: actions.length ? `<div class="dir-hero-actions dir-hero-actions--sheet">${actions.join('')}</div>` : '' })
    + `<div class="wrap dir-body"><div class="dir-sheet"><div class="dir-sheet-main">
${r.description ? `<section class="dir-panel" aria-labelledby="dir-about"><h2 id="dir-about">${esc(s.about)}</h2><p class="dir-desc">${bdi(r.description)}</p></section>` : ''}
<section class="dir-panel" aria-labelledby="dir-infos"><h2 id="dir-infos">${esc(s.infos)}</h2><dl class="dir-facts">${facts}</dl>
<p class="dir-note">${icon(r.client ? 'verified' : 'how_to_reg')}<span>${esc(r.client ? s.sourceClient : s.sourcePublic)}</span></p>
<a class="dir-report" href="${BASE[lang]}${esc(r.slug)}/${WORDS[lang].report}/" rel="nofollow">${icon('flag')} ${esc(s.report)}</a></section>
</div><div class="dir-sheet-side">${hours}${kiwi}</div></div>
${nearHtml}</div>${dockHtml}`;
  const title = `${r.name} · ${tradeName(r.trade, lang)} · ${cName} · ${lang === 'ar' ? 'دليل Kiwi' : lang === 'en' ? 'Kiwi directory' : 'Annuaire Kiwi'}`;
  const description = (r.description || `${r.name}, ${tradeName(r.trade, lang)}, ${r.address ? r.address + ', ' : ''}${cName}.`).replace(/\s+/g, ' ').slice(0, 158);
  /* Une fiche qui dit « Ouvert » se relit chaque minute ; les autres gardent cinq minutes. */
  return html(page(lang, { title, description, rel: r.slug + '/', body, ld: [listingLd(r, logoTs && !(extras && extras.logo) ? { ...(extras || {}), logo: logoTs } : extras, lang), ld] }), st ? 60 : 300);
}

/* ── Les formulaires ─────────────────────────────────────────────────────── */
function fieldText(id, label, { value = '', type = 'text', required = false, help = '', max = 80, auto = 'off', invalid = false, lang = 'fr', dir = '' } = {}) {
  const s = STR[lang];
  const helpId = help ? `${id}-help` : '';
  return `<div class="dir-field"><label for="${id}">${esc(label)}${required ? ` <span class="visually-hidden">(${esc(s.required)})</span><span class="dir-req" aria-hidden="true">*</span>` : ''}</label>
<input id="${id}" name="${id.replace(/^f-/, '')}" type="${type}" value="${esc(value)}" maxlength="${max}" autocomplete="${auto}"${dir ? ` dir="${dir}"` : ''}${required ? ' required' : ''}${helpId ? ` aria-describedby="${helpId}"` : ''}${invalid ? ' aria-invalid="true"' : ''}>${help ? `<small id="${helpId}">${esc(help)}</small>` : ''}</div>`;
}

/* `options` : [valeur, libellé, icône?]. L'icône du métier nourrit l'aperçu. */
function fieldSelect(id, label, options, value, lang, invalid) {
  const s = STR[lang];
  return `<div class="dir-field"><label for="${id}">${esc(label)} <span class="visually-hidden">(${esc(s.required)})</span><span class="dir-req" aria-hidden="true">*</span></label>
<div class="dir-field-select"><select id="${id}" name="${id.replace(/^f-/, '')}" required${invalid ? ' aria-invalid="true"' : ''}><option value="">${esc(s.choose)}</option>${options.map(([v, l, ic]) => `<option value="${esc(v)}"${ic ? ` data-icon-key="${esc(ic)}"` : ''}${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${icon('expand_more')}</div></div>`;
}

/* Le logo facultatif (déc. 2026) : un vrai <input type="file">, masqué mais
 * atteignable au clavier, derrière une tuile. assets/directory/directory.js le
 * réduit à 512 px avant l'envoi et l'affiche dans l'aperçu ; sans script, le
 * fichier part tel quel et le serveur le vérifie (logoFromBytes). */
function logoField(lang, invalid) {
  const s = STR[lang];
  return `<div class="dir-field dir-logo-field"><span class="dir-field-label" id="f-logo-label">${esc(s.logo)} <span class="dir-opt">(${esc(s.logoOptional)})</span></span>
<input id="f-logo" class="dir-file" name="logo" type="file" accept="image/png,image/jpeg,image/webp" aria-labelledby="f-logo-label f-logo-cta" aria-describedby="f-logo-help"${invalid ? ' aria-invalid="true"' : ''} data-logo-input>
<label class="dir-drop" for="f-logo"><span class="dir-drop-thumb" data-logo-thumb>${icon('add_photo_alternate')}</span><span class="dir-drop-text"><b id="f-logo-cta" data-logo-cta data-change="${esc(s.logoChange)}">${esc(s.logoCta)}</b><small id="f-logo-help">${esc(s.logoHelp)}</small></span></label>
<button class="dir-drop-clear" type="button" data-logo-clear hidden>${icon('close')}<span>${esc(s.logoClear)}</span></button></div>`;
}

const check = (name, label, on) => `<label class="dir-check"><input type="checkbox" name="${name}" value="1"${on ? ' checked' : ''}><span class="dir-switch" aria-hidden="true"></span><span>${esc(label)}</span></label>`;
const legend = (i, label) => `<legend><span class="dir-legend-num" aria-hidden="true">${two(i)}</span>${esc(label)}</legend>`;
const errorBox = (lang, error) => error ? `<p class="dir-error" role="alert" id="dir-error">${icon('error')}<span>${esc(STR[lang].errors[error] || STR[lang].errors.unavailable)}</span></p>` : '';
const okBox = (lang, title, text) => `<div class="dir-ok" role="status"><span class="dir-ok-icon">${icon('task_alt')}</span><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="dir-actions">${arrowBtn(BASE[lang], STR[lang].back, 'button--mint')}</div></div>`;

function afterSteps(lang, done = 0) {
  const s = STR[lang];
  return `<section class="dir-after" aria-labelledby="dir-after-title"><h2 id="dir-after-title">${esc(s.afterTitle)}</h2><ol>${s.afterSteps.map(([h, p], i) => `<li${i < done ? ' class="is-done"' : ''}><span class="dir-after-num" aria-hidden="true">${i < done ? icon('check') : two(i)}</span><div><h3>${esc(h)}</h3><p>${esc(p)}</p></div></li>`).join('')}</ol></section>`;
}

/** @typedef {{ values?: Record<string, any>, error?: string, thanks?: boolean, status?: number }} FormState */
/** @param {any} env @param {string} lang @param {FormState} [state] */
export async function renderAddPage(env, lang, { values = {}, error = '', thanks = false, status = 200 } = {}) {
  const s = STR[lang];
  const { html: crumbsHtml, ld } = crumbs(lang, [[BASE[lang], s.directory], ['', s.addShort]]);
  const v = values;
  const bad = (f) => error === f;
  const form = thanks
    ? okBox(lang, s.thanksTitle, s.thanksText)
    : `<form class="dir-form" method="post" action="/api/directory/submit" enctype="multipart/form-data" accept-charset="utf-8" novalidate${error ? ' aria-describedby="dir-error"' : ''}>
${errorBox(lang, error)}
<input type="hidden" name="lang" value="${lang}"><input type="hidden" name="t" value="${esc(await formToken(env))}">
<div class="dir-trap" aria-hidden="true"><label for="f-homepage">Homepage</label><input id="f-homepage" name="homepage" type="text" tabindex="-1" autocomplete="off"></div>
<fieldset>${legend(0, s.legendBusiness)}
${fieldText('f-name', s.name, { value: v.name, required: true, auto: 'organization', invalid: bad('name') || bad('duplicate'), lang })}
<div class="dir-row">${fieldSelect('f-trade', s.trade, TRADES.map((t) => [t.id, t.label[lang], t.icon]), v.trade, lang, bad('trade'))}${fieldSelect('f-city', s.city, CITIES.map((c) => [c.slug, c.label[lang]]), v.city, lang, bad('city'))}</div>
${fieldText('f-address', s.address2, { value: v.address, help: s.addressHelp, max: 160, auto: 'street-address', lang })}
${logoField(lang, bad('logo'))}
<div class="dir-field"><label for="f-description">${esc(s.description)}</label><textarea id="f-description" name="description" maxlength="600" aria-describedby="f-description-help"${bad('description') ? ' aria-invalid="true"' : ''}>${esc(v.description)}</textarea><small id="f-description-help">${esc(s.descriptionHelp)}</small></div>
<div class="dir-row">${fieldText('f-website', s.website2, { value: v.website, type: 'url', max: 200, auto: 'url', invalid: bad('website'), lang, dir: 'ltr' })}
${fieldText('f-phone', s.phone2, { value: v.phone, type: 'tel', max: 32, auto: 'tel', invalid: bad('phone') || bad('contact'), lang, dir: 'ltr' })}</div>
<div class="dir-checks">${check('showPhone', s.showPhone, v.showPhone)}${check('whatsapp', s.waOn, v.whatsapp)}</div>
</fieldset>
<fieldset>${legend(1, s.legendContact)}
<div class="dir-row">${fieldText('f-contactName', s.contactName, { value: v.contactName, max: 60, auto: 'name', lang })}${fieldText('f-email', s.email, { value: v.email, type: 'email', max: 160, auto: 'email', invalid: bad('email') || bad('contact'), lang, dir: 'ltr' })}</div>
<p class="dir-privacy">${icon('lock')}<span>${esc(s.contactHelp)}</span></p>
</fieldset>
<div class="dir-form-foot">
<p class="dir-privacy">${esc(s.privacy)} <a href="/privacy.html#annuaire">${esc(s.privacyLink)}</a></p>
<button class="button button--mint dir-submit" type="submit">${esc(s.submit)} <span class="arrow" aria-hidden="true">${icon('north_east')}</span></button>
</div>
</form>`;
  const t = tradeById(v.trade);
  const c = cityBySlug(v.city);
  const preview = thanks ? '' : sampleCard(lang, {
    tag: s.previewLabel, cls: 'dir-preview', attrs: ` data-dir-preview data-placeholder="${esc(s.sampleName)}" data-meta-placeholder="${esc(`${s.trade} · ${s.city}`)}"`,
    name: v.name || s.sampleName, meta: `${t ? t.label[lang] : s.trade} · ${c ? c.label[lang] : s.city}`, tile: t ? t.icon : 'storefront', desc: v.description || '',
    rows: [['location_on', v.address ? { html: placeLine(v.address, c ? c.label[lang] : '', lang).replace(/(، |, )$/, '') } : s.address, ' data-p-addr'], ['call', s.call, ` data-p-phone${v.showPhone && v.phone ? '' : ' hidden'}`], ['language', s.visit, ` data-p-web${v.website ? '' : ' hidden'}`]],
  });
  const trust = `<ul class="dir-trust">${s.steps.map(([h], i) => `<li>${icon(STEP_ICONS[i])}<span>${esc(h)}</span></li>`).join('')}</ul>`;
  const body = hero(lang, { crumbsHtml, eyebrow: s.eyebrow, h1: display(s.addH1a, s.addH1b), deck: thanks ? '' : s.addDeck, extra: thanks ? '' : trust })
    + `<div class="wrap dir-body"><div class="dir-onboard"><div class="dir-onboard-main">${form}</div>
<aside class="dir-onboard-side">${preview}${preview ? `<p class="dir-preview-note">${esc(s.previewNote)}</p>` : ''}${afterSteps(lang, thanks ? 1 : 0)}</aside></div></div>`;
  return html(page(lang, { title: s.addTitle, description: s.addDescription, rel: relFor(lang, 'add'), noindex: thanks || !!error, body, ld: [ld] }), 0, status);
}

/** @param {any} env @param {string} lang @param {string} slug @param {FormState} [state] */
export async function renderReportPage(env, lang, slug, { values = {}, error = '', thanks = false, status = 200 } = {}) {
  const r = await listingBySlug(env, slug);
  if (!r) return notFound(lang);
  const s = STR[lang];
  const { html: crumbsHtml } = crumbs(lang, [[BASE[lang], s.directory], [BASE[lang] + r.slug + '/', r.name], ['', s.reportH1]]);
  const kind = values.kind === 'removal' ? 'removal' : 'correction';
  const choice = (val, ic, label) => `<label class="dir-choice"><input type="radio" name="kind" value="${val}"${kind === val ? ' checked' : ''}><span class="dir-choice-body"><span class="dir-tile dir-tile--sm">${icon(ic)}</span><span>${esc(label)}</span></span></label>`;
  const form = thanks
    ? okBox(lang, s.reportThanks, s.reportThanksText)
    : `<form class="dir-form" method="post" action="/api/directory/report" accept-charset="utf-8" novalidate${error ? ' aria-describedby="dir-error"' : ''}>
${errorBox(lang, error)}
<input type="hidden" name="lang" value="${lang}"><input type="hidden" name="slug" value="${esc(r.slug)}"><input type="hidden" name="t" value="${esc(await formToken(env))}">
<div class="dir-trap" aria-hidden="true"><label for="f-homepage">Homepage</label><input id="f-homepage" name="homepage" type="text" tabindex="-1" autocomplete="off"></div>
<fieldset class="dir-choices">${legend(0, s.kindLabel)}
<div class="dir-row">${choice('correction', 'edit_note', s.kindCorrection)}${choice('removal', 'delete', s.kindRemoval)}</div>
</fieldset>
<div class="dir-fieldset">
<div class="dir-field"><label for="f-message">${esc(s.message)} <span class="visually-hidden">(${esc(s.required)})</span><span class="dir-req" aria-hidden="true">*</span></label><textarea id="f-message" name="message" maxlength="1000" required aria-describedby="f-message-help"${error === 'message' ? ' aria-invalid="true"' : ''}>${esc(values.message)}</textarea><small id="f-message-help">${esc(s.messageHelp)}</small></div>
${fieldText('f-contact', s.contact, { value: values.contact, max: 160, auto: 'email', lang, dir: 'ltr' })}
</div>
<div class="dir-form-foot">
<p class="dir-privacy">${esc(s.privacy)} <a href="/privacy.html#annuaire">${esc(s.privacyLink)}</a></p>
<button class="button button--mint dir-submit" type="submit">${esc(s.reportSubmit)} <span class="arrow" aria-hidden="true">${icon('north_east')}</span></button>
</div>
</form>`;
  const body = hero(lang, { crumbsHtml, eyebrowHtml: bdi(r.name), h1: `<h1 class="display dir-display dir-display--sm">${esc(s.reportH1)}</h1>`, deck: s.reportDeck })
    + `<div class="wrap dir-body"><div class="dir-onboard dir-onboard--single">${form}</div></div>`;
  return html(page(lang, { title: s.reportTitle, description: s.reportDeck, rel: relFor(lang, 'report', r.slug), noindex: true, body }), 0, status);
}

function notFound(lang) {
  const s = STR[lang];
  const { html: crumbsHtml } = crumbs(lang, [[BASE[lang], s.directory], ['', s.notFoundCrumb]]);
  const body = hero(lang, { crumbsHtml, eyebrow: s.eyebrow, h1: `<h1 class="display dir-display dir-display--sm">${esc(s.notFoundH1)}</h1>`, deck: s.notFoundText, extra: searchForm(lang) })
    + `<div class="wrap dir-body">${steps(lang)}${closing(lang)}</div>`;
  return html(page(lang, { title: s.notFoundTitle, description: s.notFoundText, rel: '', noindex: true, body }), 60, 404);
}

/* ── Réponses ────────────────────────────────────────────────────────────── */
function html(body, maxAge, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}
function redirect(to, status = 302) {
  return new Response(null, { status, headers: { Location: to, 'Cache-Control': 'no-store' } });
}

/* Le point d'entrée des trois dossiers de langue (functions/{fr,en,ar}/…/[[path]].js). */
export async function directoryPage(context, lang) {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const url = new URL(request.url);
  const base = BASE[lang];
  if (!url.pathname.endsWith('/')) return redirect(url.pathname + '/' + url.search, 308);
  const segs = url.pathname.slice(base.length - 1).split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x).toLowerCase(); } catch (_) { return ''; } });
  let res;
  try {
    if (!segs.length) res = await hub(env, lang, url);
    else if (segs.length === 1 && segs[0] === WORDS[lang].add) res = await renderAddPage(env, lang, { thanks: url.searchParams.get('merci') === '1' || url.searchParams.get('thanks') === '1' });
    else if (segs.length === 1 && cityBySlug(segs[0])) res = await place(env, lang, url, cityBySlug(segs[0]), null);
    else if (segs.length === 2 && cityBySlug(segs[0]) && tradeBySlug(segs[1])) res = await place(env, lang, url, cityBySlug(segs[0]), tradeBySlug(segs[1]));
    else if (segs.length === 1) res = await listing(env, lang, segs[0]);
    else if (segs.length === 2 && segs[1] === WORDS[lang].report) res = await renderReportPage(env, lang, segs[0], { thanks: url.searchParams.get('merci') === '1' });
    else res = notFound(lang);
  } catch (_) {
    /* Une base qui tousse : le hub vide, ou la page introuvable, plutôt qu'un 500. */
    res = segs.length ? notFound(lang) : await hub({}, lang, url);
  }
  return request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
}
