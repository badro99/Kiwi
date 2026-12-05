#!/usr/bin/env node
/* Construit l'accueil et les pages métier de kiwi-os.com (fr, en, ar).
 *
 *   node tools/build-site.mjs --out <dossier>      écrit les pages dans <dossier>
 *   node tools/build-site.mjs --out . --check      compare sans écrire
 *
 * Pourquoi ce générateur plutôt qu'un framework : les guides et les pages
 * fonctionnalités sont déjà produits ainsi (tools/build-guides.mjs,
 * tools/build-features.mjs), sans dépendance et avec leurs preuves. La racine
 * du dépôt reste sans node_modules, le résultat reste du HTML statique que
 * Cloudflare Pages et GitHub Pages servent tels quels, et une page pèse
 * quelques dizaines de Ko au lieu des 556 Ko de l'export Next actuel.
 *
 * Validé par le propriétaire le 5 déc. 2026 : les pages vivent à la racine
 * (--out .), et la racine `index.html` reste la copie exacte de /fr/ (GitHub
 * Pages la sert telle quelle ; Cloudflare redirige `/` vers /fr/). L'export
 * Next anglais d'origine reste la source de de, es, it et nl
 * (content/landing-next/en/, tools/rebuild-landing-locales.mjs).
 *
 * Les promesses : chaque point d'une liste porte `data-claim`, un identifiant
 * de tools/site-claims-map.json ou de tools/feature-claims-map.json, dont les
 * tests nommés prouvent qu'il est vrai (tools/site-pages-test.mjs). */
import fs from 'node:fs';
import path from 'node:path';

import { ROOT, SITE, esc, json, absolute, stamp, icon, LEGACY_FACES_V } from './site-chrome.mjs';
import { SITE_LOCALES, OTHER_HOMES, OTHER_NAMES, HOME, TRADES, PLAN_INDEX, FEATURE_LINKS, SITE_PUBLISHED, SITE_MODIFIED } from '../content/site/manifest.mjs';
import HOME_COPY from '../content/site/home.mjs';
import CHROME from '../content/site/chrome.mjs';

process.chdir(ROOT);
const { pricingCopy, prices, formatPrice } = await import('./landing-pricing.mjs');

const TRADE_COPY = {};
for (const trade of TRADES) TRADE_COPY[trade.id] = (await import(`../content/site/trades/${trade.id}.mjs`)).default;

const WA = '212624495159';
const wa = (text) => `https://wa.me/${WA}?text=${encodeURIComponent(text)}`;
const signup = (plan) => `/dashboard.html?plan=${plan}&period=monthly`;
const shotSrc = (name, locale) => name.startsWith('/') ? name.replace('{locale}', locale) : `/assets/site/shots/${name}-${locale}.webp`;
const PLAN_NAMES = ['Basic', 'Plus', 'Pro', 'Ultra'];
/* Les deux fichiers propres au site portent l'estampille du manifeste, comme le
 * reste de assets/ : après une retouche, `node tools/bump-stamp.js assets/site/site.css`
 * puis `node tools/build-site.mjs --out .` (stamp-drift-test tient la première). */
const SITE_CSS_V = stamp('assets/site/site.css');
const SITE_JS_V = stamp('assets/site/site.js');

/* ── Morceaux communs ─────────────────────────────────────────────────── */
function arrowButton(href, label, cls = '', attrs = '') {
  return `<a class="button${cls ? ' ' + cls : ''}" href="${esc(href)}"${attrs}>${esc(label)} <span class="arrow" aria-hidden="true">${icon('north_east')}</span></a>`;
}

function points(list) {
  return `<ul class="points">${list.map(([claim, text]) => `<li data-claim="${esc(claim)}">${icon('check')}<span>${text}</span></li>`).join('')}</ul>`;
}

/* Une capture de tablette (1280 × 800) ou, pour OrderPro, l'écran du
 * téléphone du client (780 × 1688, assets/features/). */
// Une ligne peut reprendre l'écran du héros : elle en montre alors un
// détail, [nom, point fixe, zoom], pour ne pas répéter la même image.
function shot(spec, locale, alt, eager = false) {
  const [name, focus, zoom] = Array.isArray(spec) ? spec : [spec];
  const phone = name.includes('orderpro');
  const [w, h] = phone ? [780, 1688] : [1280, 800];
  // La caisse arabe est en miroir : le point fixe change de côté avec elle.
  const [fx, fy] = focus ? focus.split(' ').map(parseFloat) : [];
  const at = locale === 'ar' ? 100 - fx : fx;
  const detail = focus ? ` shot--detail" style="--focus: ${at}% ${fy}%; --zoom: ${Number(zoom)}` : '';
  return `<figure class="shot${phone ? ' shot--phone' : ''}${detail}"><img src="${esc(shotSrc(name, locale))}" width="${w}" height="${h}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'}></figure>`;
}

/* L'art du fond (assets/site/art/) : peint par GPT d'après la scène 3D de
 * l'ancienne landing, une image fixe de quelques dizaines de Ko au lieu de
 * three.js. Décor seulement : aucune donnée, aucun texte. */
const ART = { dome: [1536, 624], ribbon: [1536, 1024] };
function art(name, cls) {
  const [w, h] = ART[name];
  return `<img class="${cls}" src="/assets/site/art/${name}.webp" width="${w}" height="${h}" alt="" aria-hidden="true" loading="lazy" decoding="async">`;
}

/* Le héros : la vraie capture sur le dôme, avec la caisse posée devant.
 * `desk` et `till` sont des captures de assets/site/shots/. */
function heroVisual(locale, desk, till, label) {
  const img = (name, alt, eager) => `<img src="${esc(shotSrc(name, locale))}" width="1280" height="800" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' decoding="async"'}>`;
  return `<div class="hero-visual">
        ${art('dome', 'hero-dome').replace(' loading="lazy"', '')}
        <div class="wrap stage${till ? ' stage--pair' : ''}">
          <figure class="device device--desk">${img(desk[0], desk[1], true)}</figure>
          ${till ? `<figure class="device device--till">${img(till[0], till[1], false)}</figure>` : ''}
        </div>
        <p class="wrap demo-label">${esc(label)}</p>
      </div>`;
}

function languageMenu(locale, routes, includeOthers) {
  const c = CHROME[locale];
  const own = SITE_LOCALES.map((code) => `<a href="${esc(routes[code])}" hreflang="${code}" lang="${code}"${code === locale ? ' aria-current="true"' : ''}><b>${code.toUpperCase()}</b>${esc(CHROME[code].languageName)}</a>`);
  const others = includeOthers ? Object.entries(OTHER_HOMES).map(([code, href]) => `<a href="${href}" hreflang="${code}" lang="${code}"><b>${code.toUpperCase()}</b>${esc(OTHER_NAMES[code])}</a>`) : [];
  return `<details class="language-menu">
          <summary aria-label="${locale.toUpperCase()}, ${esc(c.languagePicker)}"><span>${locale.toUpperCase()}</span>${icon('expand_more')}</summary>
          <div class="menu-pop" role="group" aria-label="${esc(c.languagePicker)}">${[...own, ...others].join('')}</div>
        </details>`;
}

function header(locale, routes, active, isHome) {
  const c = CHROME[locale];
  const home = HOME.routes[locale];
  const links = [
    [`${home}#metiers`, c.trades, active === 'trade'],
    [FEATURE_LINKS.hub[locale], c.features],
    [`${home}#pricing`, c.pricing],
    [FEATURE_LINKS.guides[locale], c.guides],
  ];
  const lens = links.map(([href, label, on]) => `<a data-lens-item${on ? ' class="on"' : ''} href="${esc(href)}">${esc(label)}</a>`).join('');
  const tradeLinks = TRADES.map((t) => `<a href="${esc(t.routes[locale])}">${icon(t.icon)}${esc(TRADE_COPY[t.id][locale].name)}</a>`).join('');
  const sheet = links.slice(1).map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join('');
  const demo = (cls) => arrowButton(`${home}?demo=1`, c.demo, cls, ' data-kiwi-demo');
  return `<a class="skip-link" href="#main">${esc(c.skip)}</a>
  <header class="site-header">
    <div class="nav-shell">
      <a class="brand" href="${esc(home)}" aria-label="${esc(c.brandLabel)}"><img src="/images/kiwi-logo.svg" width="855" height="455" alt=""></a>
      <nav class="nav-center" data-lens-demo aria-label="${esc(c.navLabel)}">${lens}</nav>
      <div class="nav-end">
        <a class="nav-signin" href="/dashboard.html">${esc(c.signIn)}</a>
        ${demo('button--small')}
        ${languageMenu(locale, routes, isHome)}
        <details class="nav-menu">
          <summary aria-label="${esc(c.menu)}">${icon('menu', 'when-closed')}${icon('close', 'when-open')}</summary>
          <div class="menu-pop menu-sheet"><nav aria-label="${esc(c.navLabel)}"><p>${esc(c.trades)}</p>${tradeLinks}<p>Kiwi</p>${sheet}<a href="/dashboard.html">${esc(c.signIn)}</a></nav>${demo('')}</div>
        </details>
      </div>
    </div>
  </header>`;
}

function footer(locale) {
  const c = CHROME[locale];
  const home = HOME.routes[locale];
  const tradeLinks = TRADES.map((t) => `<li><a href="${esc(t.routes[locale])}">${esc(TRADE_COPY[t.id][locale].name)}</a></li>`).join('');
  return `<footer class="site-footer">
    <div class="wrap">
      <div class="footer-grid">
        <div class="footer-brand"><img src="/images/kiwi-logo.svg" width="855" height="455" alt="Kiwi"><p>${esc(c.footerLine)}</p><p>${esc(c.madeIn)}</p></div>
        <nav aria-label="${esc(c.trades)}"><h2>${esc(c.trades)}</h2><ul>${tradeLinks}</ul></nav>
        <nav aria-label="${esc(c.product)}"><h2>${esc(c.product)}</h2><ul>
          <li><a href="${esc(FEATURE_LINKS.hub[locale])}">${esc(c.features)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.caisse[locale])}">${esc(c.featureCaisse)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.stock[locale])}">${esc(c.featureStock)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.orderpro[locale])}">OrderPro</a></li>
          <li><a href="${esc(home)}#pricing">${esc(c.pricing)}</a></li>
          <li><a href="${esc(home)}#security">${esc(c.security)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.guides[locale])}">${esc(c.guides)}</a></li>
        </ul></nav>
        <nav aria-label="${esc(c.legal)}"><h2>${esc(c.legal)}</h2><ul>
          <li><a href="/mentions-legales.html">${esc(c.legalNotice)}</a></li>
          <li><a href="/privacy.html">${esc(c.privacy)}</a></li>
          <li><a href="/terms.html">${esc(c.terms)}</a></li>
          <li><a href="/cookies.html">${esc(c.cookies)}</a></li>
        </ul></nav>
        <div><h2>${esc(c.talk)}</h2><ul>
          <li><a href="tel:+212624495159" dir="ltr">+212 624 495 159</a></li>
          <li><a href="mailto:contact@kiwi-os.com" dir="ltr">contact@kiwi-os.com</a></li>
          <li><a href="${esc(wa(pricingCopy[locale].demoMessages.demo))}" target="_blank" rel="noreferrer">WhatsApp</a></li>
        </ul></div>
      </div>
      <div class="footer-base"><p>© 2026 · Kiwi. ${esc(c.rights)}</p><p>${esc(c.trial)}</p></div>
    </div>
  </footer>`;
}

function faqBlock(list, title) {
  return `<section class="section" aria-labelledby="faq-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="faq-title">${esc(title)}</h2></div>
        <div class="faq">${list.map(([q, a]) => `<details><summary>${esc(q)}${icon('add')}</summary><p>${a}</p></details>`).join('')}</div>
      </div>
    </section>`;
}

function ctaBlock(locale, copy, plan = 'basic') {
  const c = CHROME[locale];
  return `<section class="section" aria-labelledby="cta-title">
      <div class="wrap"><div class="cta" data-reveal>
        ${art('dome', 'cta-art')}
        <h2 class="title" id="cta-title">${esc(copy.title)}</h2>
        <p class="lede">${esc(copy.body)}</p>
        <div class="hero-actions">${arrowButton(signup(plan), c.start)}${arrowButton(`${HOME.routes[locale]}?demo=1`, c.demo, 'button--ghost', ' data-kiwi-demo')}</div>
      </div></div>
    </section>`;
}

function head(locale, page) {
  const c = CHROME[locale];
  const canonical = absolute(page.routes[locale]);
  const alternates = [
    ...SITE_LOCALES.map((code) => `<link rel="alternate" hreflang="${code}" href="${esc(absolute(page.routes[code]))}">`),
    ...(page.otherHomes ? Object.entries(OTHER_HOMES).map(([code, href]) => `<link rel="alternate" hreflang="${code}" href="${esc(SITE + href)}">`) : []),
    `<link rel="alternate" hreflang="x-default" href="${esc(absolute(page.routes.fr))}">`,
  ].join('\n  ');
  const image = absolute(shotSrc(page.ogShot, locale));
  // Les autres langues de la page, pour les aperçus de partage (WhatsApp, Facebook).
  const ogAlternates = [
    ...SITE_LOCALES.filter((code) => code !== locale).map((code) => CHROME[code].ogLocale),
    ...(page.otherHomes ? Object.keys(OTHER_HOMES).map((code) => OG_OTHER[code]) : []),
  ].map((value) => `<meta property="og:locale:alternate" content="${value}">`).join('\n  ');
  return `<!doctype html>
<html lang="${locale}" dir="${c.dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(page.meta.title)}</title>
  <meta name="description" content="${esc(page.meta.description)}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${esc(canonical)}">
  ${alternates}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Kiwi">
  <meta property="og:locale" content="${c.ogLocale}">
  ${ogAlternates}
  <meta property="og:title" content="${esc(page.meta.title)}">
  <meta property="og:description" content="${esc(page.meta.description)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(image)}">
  <meta property="og:image:width" content="2560">
  <meta property="og:image:height" content="1600">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="apple-itunes-app" content="app-id=6807952061">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="preload" href="/assets/fonts/inter-tight-latin.woff2?v=1" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/fonts/legacy-faces.css?v=${LEGACY_FACES_V}">
  <link rel="stylesheet" href="/assets/site/site.css?v=${SITE_CSS_V}">
  <script>document.documentElement.classList.add('js')</script>
  <script type="application/ld+json">${json(page.ld)}</script>
</head>`;
}

const OG_OTHER = { de: 'de_DE', es: 'es_ES', it: 'it_IT', nl: 'nl_NL' };

function scripts() {
  return `<script src="/assets/liquid-lens.js?v=${stamp('assets/liquid-lens.js')}" defer></script>
  <script src="/assets/trades.js?v=${stamp('assets/trades.js')}" defer></script>
  <script src="/assets/landing-demo-funnel.js?v=${stamp('assets/landing-demo-funnel.js')}" defer></script>
  <script src="/assets/site/site.js?v=${SITE_JS_V}" defer></script>`;
}

const ORG = {
  '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Kiwi', url: `${SITE}/`,
  logo: `${SITE}/images/kiwi-logo.svg`, email: 'contact@kiwi-os.com', telephone: '+212624495159',
};

function software(locale, id, description, lowPrice) {
  return {
    '@type': 'SoftwareApplication', '@id': `${id}#software`, name: 'Kiwi', applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, iPadOS, Android, Windows, macOS', description, inLanguage: CHROME[locale].language,
    publisher: { '@id': ORG['@id'] },
    offers: { '@type': 'AggregateOffer', priceCurrency: 'MAD', lowPrice: String(lowPrice), highPrice: String(prices[3].monthly), offerCount: 4 },
  };
}

function faqLd(id, list) {
  return { '@type': 'FAQPage', '@id': `${id}#faq`, mainEntity: list.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/<[^>]+>/g, '') } })) };
}

/* ── Tarifs ───────────────────────────────────────────────────────────── */
function pricingSection(locale) {
  const p = pricingCopy[locale];
  const c = CHROME[locale];
  const tiers = p.tiers.map((tier, i) => {
    const price = prices[i];
    const contact = !tier.signupPlan;
    const yearlyTotal = price.total ? p.billedYearly.replace('{total}', formatPrice(price.total, locale)) : p.ultraNoAnnual;
    const amount = (value, cls) => `<p class="amount ${cls}"><b>${formatPrice(value, locale)}</b><span>${esc(p.currency)} ${esc(p.monthlySuffix)}</span></p>`;
    const cta = contact ? arrowButton(wa(tier.contactMessage), tier.cta, 'button--ghost', ' target="_blank" rel="noreferrer"') : arrowButton(signup(tier.signupPlan), tier.cta, price.glow ? 'button--mint' : '');
    return `<article class="tier${price.glow ? ' tier--glow' : ''}">
          <h3>${esc(tier.name)}</h3>
          ${amount(price.monthly, 'is-monthly')}${amount(price.annual || price.monthly, 'is-yearly')}
          <p class="bill is-monthly">${esc(p.billedMonthly)}</p><p class="bill is-yearly">${esc(yearlyTotal)}</p>
          ${cta}
          <ul class="points">${tier.features.map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('')}</ul>
        </article>`;
  }).join('');
  return `<section class="section" id="pricing" aria-labelledby="pricing-title" data-period="mensuel">
      <div class="wrap">
        <div class="section-head section-head--center">
          <h2 class="title" id="pricing-title">${esc(p.title)}</h2>
          <p class="lede">${esc(p.body)}</p>
          <div class="billing" data-lens-demo role="group" aria-label="${esc(p.billingLabel)}">${p.periods.map((period, i) => `<button type="button" data-lens-item data-period="${period.value}" aria-pressed="${i === 0}"${i === 0 ? ' class="on"' : ''}>${esc(period.label)}</button>`).join('')}</div>
        </div>
        <div class="tiers">${tiers}</div>
        <div class="ultimate"><div><h3>${esc(p.ultimate.name)} · ${esc(p.quote)}</h3><p>${esc(p.ultimate.description)}</p></div>${arrowButton(wa(p.ultimate.contactMessage), p.ultimate.cta, 'button--ghost', ' target="_blank" rel="noreferrer"')}</div>
        <p class="trade-more">${esc(c.pricingFoot)}</p>
      </div>
    </section>`;
}

/* ── Accueil ──────────────────────────────────────────────────────────── */
function tradeCards(locale, exclude) {
  const c = CHROME[locale];
  return TRADES.filter((t) => t.id !== exclude).map((t) => {
    const tc = TRADE_COPY[t.id][locale];
    const first = TRADE_COPY[t.id].shots.rows[0];
    const card = Array.isArray(first) ? first[0] : first;
    return `<a class="trade-card" href="${esc(t.routes[locale])}">
          <span class="thumb"><img src="/assets/site/shots/card-${card}-${locale}.webp" width="760" height="475" alt="" aria-hidden="true" loading="lazy" decoding="async"></span>
          <span class="badge">${icon(t.icon)}</span>
          <h3>${esc(tc.name)}</h3>
          <p>${esc(tc.card)}</p>
          <span class="go">${esc(c.seePage)} ${icon('arrow_forward')}</span>
        </a>`;
  }).join('');
}

function renderHome(locale) {
  const h = HOME_COPY[locale];
  const c = CHROME[locale];
  const id = absolute(HOME.routes[locale]);
  const page = {
    routes: HOME.routes, otherHomes: true, meta: h.meta, ogShot: 'resto-ticket',
    ld: { '@context': 'https://schema.org', '@graph': [
      ORG,
      { '@type': 'WebSite', '@id': `${SITE}/#website`, url: `${SITE}/`, name: 'Kiwi', publisher: { '@id': ORG['@id'] }, inLanguage: ['fr-MA', 'en-MA', 'ar-MA'] },
      { '@type': 'WebPage', '@id': `${id}#webpage`, url: id, name: h.meta.title, description: h.meta.description, inLanguage: c.language, isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': `${id}#software` }, datePublished: SITE_PUBLISHED, dateModified: SITE_MODIFIED },
      software(locale, id, h.meta.description, prices[0].monthly),
      faqLd(id, h.faq),
    ] },
  };
  const chips = TRADES.map((t) => `<a class="chip" href="${esc(t.routes[locale])}">${icon(t.icon)}${esc(TRADE_COPY[t.id][locale].name)}</a>`).join('');
  const pillars = h.pillars.map(([ic, title, text, claim]) => `<article class="pillar" data-claim="${esc(claim)}"><span class="pillar-icon">${icon(ic)}</span><h3>${esc(title)}</h3><p>${text}</p></article>`).join('');
  const proof = h.proof.items.map(([title, text, claim]) => `<li data-claim="${esc(claim)}"><h3>${esc(title)}</h3><p>${text}</p></li>`).join('');
  const security = h.security.items.map(([ic, title, text]) => `<article class="pillar"><span class="pillar-icon">${icon(ic)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p></article>`).join('');
  const scriptsList = h.languages.rows.map(([sample, label, lang]) => `<li><span${lang ? ` lang="${lang}"` : ''} class="sample">${esc(sample)}</span><span>${esc(label)}</span></li>`).join('');

  return `${head(locale, page)}
<body>
  ${header(locale, HOME.routes, null, true)}
  <main id="main">
    <section class="hero hero--home" aria-labelledby="hero-title">
      <div class="wrap">
        <div class="hero-copy">
          <p class="eyebrow">${esc(h.hero.eyebrow)}</p>
          <h1 class="display" id="hero-title">${h.hero.title}</h1>
          <p class="lede">${esc(h.hero.deck)}</p>
          <div class="hero-actions">${arrowButton(signup('basic'), c.start)}${arrowButton(`${HOME.routes[locale]}?demo=1`, c.demo, 'button--ghost', ' data-kiwi-demo')}</div>
          <p class="hero-note">${esc(h.hero.note)}</p>
        </div>
      </div>
      ${heroVisual(locale, ['dashboard', h.hero.dashAlt], ['resto-ticket', h.hero.shotAlt], h.hero.demoLabel)}
      <div class="wrap"><nav class="chips" aria-label="${esc(h.hero.chooser)}">${chips}</nav></div>
    </section>

    <section class="section" id="metiers" aria-labelledby="trades-title">
      <div class="wrap">
        <div class="section-head"><p class="eyebrow">${esc(h.trades.eyebrow)}</p><h2 class="title" id="trades-title">${esc(h.trades.title)}</h2><p class="lede">${esc(h.trades.body)}</p></div>
        <div class="trade-grid">${tradeCards(locale)}</div>
        <p class="trade-more">${esc(h.trades.more)}</p>
      </div>
    </section>

    <section class="section section--art" id="features" aria-labelledby="pillars-title">
      ${art('ribbon', 'section-art')}
      <div class="wrap">
        <div class="section-head"><p class="eyebrow">${esc(h.pillarsHead.eyebrow)}</p><h2 class="title" id="pillars-title">${esc(h.pillarsHead.title)}</h2><p class="lede">${esc(h.pillarsHead.body)}</p></div>
        <div class="pillars">${pillars}</div>
      </div>
    </section>

    <section class="section" id="stats" aria-labelledby="proof-title">
      <div class="wrap"><div class="proof" data-reveal>
        <div class="section-head"><p class="eyebrow">${esc(h.proof.eyebrow)}</p><h2 class="title" id="proof-title">${esc(h.proof.title)}</h2><p class="lede">${esc(h.proof.body)}</p></div>
        <ol class="proof-list">${proof}</ol>
      </div></div>
    </section>

    <section class="section" aria-labelledby="lang-title">
      <div class="wrap split">
        <div class="row-copy"><p class="eyebrow">${esc(h.languages.eyebrow)}</p><h2 class="title" id="lang-title">${esc(h.languages.title)}</h2><p class="lede">${esc(h.languages.body)}</p><ul class="scripts" data-claim="caisse.arabic">${scriptsList}</ul></div>
        <figure class="shot lang-shot" data-reveal><img src="${esc(shotSrc('resto-ticket', locale === 'ar' ? 'fr' : 'ar'))}" width="1280" height="800" alt="${esc(h.hero.langAlt)}" loading="lazy" decoding="async"></figure>
      </div>
    </section>

    <section class="section" id="clients" aria-labelledby="clients-title">
      <div class="wrap">
        <div class="section-head section-head--center"><h2 class="title" id="clients-title">${esc(h.clients.title)}</h2><p class="lede">${esc(h.clients.body)}</p></div>
        <div class="logos" data-reveal>
          <img src="/images/clients/mix-restaurant.png" width="184" height="186" alt="MIX Restaurant" loading="lazy">
          <img src="/images/clients/pasta-corner.png" width="206" height="168" alt="Pasta Corner" loading="lazy">
          <img class="wide" src="/images/clients/startoner.png" width="462" height="114" alt="Startoner" loading="lazy">
          <img class="wide" src="/images/clients/claro.png" width="126" height="38" alt="Claro" loading="lazy">
        </div>
        <blockquote class="quote" id="testimonials"><p>${esc(h.clients.quote)}</p><footer><b>${esc(h.clients.author)}</b> · ${esc(h.clients.place)}</footer></blockquote>
      </div>
    </section>

    ${pricingSection(locale)}

    <section class="section section--art section--art-flip" id="security" aria-labelledby="security-title">
      ${art('ribbon', 'section-art')}
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="security-title">${esc(h.security.title)}</h2><p class="lede">${esc(h.security.body)}</p></div>
        <div class="pillars">${security}</div>
      </div>
    </section>

    ${faqBlock(h.faq, h.faqTitle)}
    ${ctaBlock(locale, h.cta)}
  </main>
  ${footer(locale)}
  ${scripts()}
</body>
</html>
`;
}

/* ── Page métier ──────────────────────────────────────────────────────── */
function renderTrade(trade, locale) {
  const t = TRADE_COPY[trade.id];
  const tc = t[locale];
  const c = CHROME[locale];
  const id = absolute(trade.routes[locale]);
  const planIdx = PLAN_INDEX[trade.plan];
  const planName = trade.plan === 'any' ? null : PLAN_NAMES[planIdx];
  const signupPlan = trade.plan === 'any' ? 'basic' : trade.plan;
  const page = {
    routes: trade.routes, meta: tc.meta, ogShot: t.shots.hero,
    ld: { '@context': 'https://schema.org', '@graph': [
      ORG,
      { '@type': 'WebPage', '@id': `${id}#webpage`, url: id, name: tc.meta.title, description: tc.meta.description, inLanguage: c.language, about: { '@id': `${id}#software` }, breadcrumb: { '@id': `${id}#breadcrumb` }, datePublished: SITE_PUBLISHED, dateModified: SITE_MODIFIED },
      { '@type': 'BreadcrumbList', '@id': `${id}#breadcrumb`, itemListElement: [
        { '@type': 'ListItem', position: 1, name: c.home, item: absolute(HOME.routes[locale]) },
        { '@type': 'ListItem', position: 2, name: tc.name, item: id },
      ] },
      software(locale, id, tc.meta.description, prices[planIdx].monthly),
      faqLd(id, tc.faq),
    ] },
  };

  const day = tc.day.map(([time, title, text]) => `<li><time>${esc(time)}</time><h3>${esc(title)}</h3><p>${esc(text)}</p></li>`).join('');
  const rows = tc.rows.map((row, i) => `<article class="row" data-reveal>
          <div class="row-copy"><h2 class="subtitle">${esc(row.title)}</h2><p class="muted">${esc(row.body)}</p>${points(row.points)}</div>
          ${shot(t.shots.rows[i], locale, row.alt)}
        </article>`).join('');
  const also = tc.also.map(([ic, title, text, claim]) => `<li${claim ? ` data-claim="${esc(claim)}"` : ''}>${icon(ic)}<h3>${esc(title)}</h3><p>${esc(text)}</p></li>`).join('');
  const tierFeatures = pricingCopy[locale].tiers[planIdx].features;
  const planPrice = prices[planIdx];
  const planBlock = `<section class="section" aria-labelledby="plan-title">
      <div class="wrap"><div class="plan-box" data-reveal>
        <div>
          <p class="eyebrow">${esc(c.planEyebrow)}</p>
          <h2 class="title" id="plan-title">${esc(planName ? c.planTitle.replace('{plan}', `Kiwi ${planName}`) : c.planAnyTitle)}</h2>
          <p class="price"><b>${formatPrice(planPrice.monthly, locale)}</b><span>${esc(pricingCopy[locale].currency)} ${esc(pricingCopy[locale].monthlySuffix)}</span></p>
          <p class="muted">${esc(planName && planPrice.annual ? c.planYearly.replace('{yearly}', formatPrice(planPrice.annual, locale)) : c.planFrom)}</p>
          <div class="actions">${arrowButton(signup(signupPlan), c.start, 'button--mint')}${arrowButton(`${HOME.routes[locale]}#pricing`, c.allPlans, 'button--ghost')}</div>
        </div>
        <div><p class="muted plan-why">${esc(tc.planWhy)}</p><ul class="points">${tierFeatures.map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('')}</ul></div>
      </div></div>
    </section>`;
  const related = tc.related.map(([href, label]) => `<li><a href="${esc(href)}">${icon('arrow_forward', 'flip')}${esc(label)}</a></li>`).join('');

  return `${head(locale, page)}
<body>
  ${header(locale, trade.routes, 'trade', false)}
  <main id="main">
    <section class="hero hero--trade" aria-labelledby="hero-title">
      <div class="wrap">
        <div class="hero-copy">
          <nav class="crumbs" aria-label="${esc(c.breadcrumb)}"><ol><li><a href="${esc(HOME.routes[locale])}">${esc(c.home)}</a></li><li aria-current="page">${esc(tc.name)}</li></ol></nav>
          <p class="eyebrow">${esc(tc.eyebrow)}</p>
          <h1 class="display display--trade" id="hero-title">${esc(tc.h1)}</h1>
          <p class="lede">${esc(tc.deck)}</p>
          <div class="hero-actions">${arrowButton(signup(signupPlan), c.start)}${arrowButton(`${HOME.routes[locale]}?demo=1`, c.demo, 'button--ghost', ' data-kiwi-demo')}</div>
          <p class="hero-note">${esc(planName ? c.heroPlan.replace('{plan}', `Kiwi ${planName}`).replace('{price}', formatPrice(planPrice.monthly, locale)) : c.heroAny.replace('{price}', formatPrice(prices[0].monthly, locale)))}</p>
        </div>
      </div>
      ${heroVisual(locale, [t.shots.hero, tc.heroAlt], null, HOME_COPY[locale].hero.demoLabel)}
    </section>

    <section class="section" aria-labelledby="day-title">
      <div class="wrap">
        <div class="section-head"><p class="eyebrow">${esc(c.dayEyebrow)}</p><h2 class="title" id="day-title">${esc(tc.dayTitle)}</h2></div>
        <ol class="day">${day}</ol>
      </div>
    </section>

    <section class="section" aria-label="${esc(tc.name)}">
      <div class="wrap rows">${rows}</div>
    </section>

    <section class="section" aria-labelledby="also-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="also-title">${esc(c.alsoTitle)}</h2></div>
        <ul class="also">${also}</ul>
      </div>
    </section>

    ${planBlock}
    ${faqBlock(tc.faq, c.faqTitle)}

    <section class="section" aria-labelledby="more-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="more-title">${esc(c.otherTrades)}</h2></div>
        <div class="trade-grid">${tradeCards(locale, trade.id)}</div>
        <div class="links"><div><h3>${esc(c.readMore)}</h3><ul>${related}</ul></div><div><h3>${esc(c.features)}</h3><ul>
          <li><a href="${esc(FEATURE_LINKS.caisse[locale])}">${icon('arrow_forward', 'flip')}${esc(c.featureCaisse)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.stock[locale])}">${icon('arrow_forward', 'flip')}${esc(c.featureStock)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.orderpro[locale])}">${icon('arrow_forward', 'flip')}OrderPro</a></li>
        </ul></div></div>
      </div>
    </section>

    ${ctaBlock(locale, tc.cta, signupPlan)}
  </main>
  ${footer(locale)}
  ${scripts()}
</body>
</html>
`;
}

/* ── Sortie ───────────────────────────────────────────────────────────── */
export function sitePages() {
  const pages = [];
  for (const locale of SITE_LOCALES) {
    pages.push({ route: HOME.routes[locale], html: renderHome(locale) });
    for (const trade of TRADES) pages.push({ route: trade.routes[locale], html: renderTrade(trade, locale) });
  }
  return pages;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'tools', 'build-site.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  if (outAt < 0 || !args[outAt + 1]) {
    console.error('usage: node tools/build-site.mjs --out <dossier> [--check]');
    process.exit(2);
  }
  const out = path.resolve(args[outAt + 1]);
  const check = args.includes('--check');
  const drift = [];
  const pages = sitePages();
  // GitHub Pages sert la racine telle quelle : elle reste la copie de /fr/.
  const files = [...pages, { route: '/', html: pages.find((p) => p.route === HOME.routes.fr).html }];
  for (const { route, html } of files) {
    const file = path.join(out, decodeURI(route), 'index.html');
    if (check) {
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== html) drift.push(path.relative(out, file));
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
    console.log(`built ${path.relative(out, file)}`);
  }
  if (drift.length) {
    console.error(`build-site --check: ${drift.length} page(s) à reconstruire:\n  ${drift.join('\n  ')}`);
    process.exit(1);
  }
}
