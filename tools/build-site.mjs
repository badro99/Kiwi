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
import { stories, verifyStory } from '../content/site/stories.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

import { ROOT, SITE, esc, json, absolute, stamp, icon, LEGACY_FACES_V } from './site-chrome.mjs';
import { legacyPages } from './site-legacy.mjs';
import { TOPICS } from '../content/guides/manifest.mjs';
import { SITE_LOCALES, OTHER_HOMES, OTHER_NAMES, HOME, TRADES, COMMERCE, PLAN_INDEX, FEATURE_LINKS, SITE_PUBLISHED, SITE_MODIFIED } from '../content/site/manifest.mjs';
import { sources } from './site-pictures.mjs';
import { decisions, routes as buyerRoutes } from '../content/site/decisions.mjs';
import HOME_COPY from '../content/site/home.mjs';
import COMMERCE_COPY from '../content/site/commerce.mjs';
import SERVICE_COPY, { SITUATIONS, FAMILIES } from '../content/site/commerce-services.mjs';
import CHROME from '../content/site/chrome.mjs';
import { COMPANY, APP_STORE } from '../content/site/company.mjs';
import { figure } from './site-figures.mjs';
import { emblem, trial, seal, planMark, skyline } from './site-emblems.mjs';

/* Le logo Kiwi Commerce, en haut à gauche de la page Boutique en ligne,
 * dessiné dans la page (pas en <img>) : le navigateur
 * trace les vecteurs à la taille affichée, net sur tout écran. Source unique :
 * images/kiwi-commerce-logo.svg (fichier Kiwi Systems, viewBox recadré). */
const COMMERCE_LOGO = () => fs.readFileSync(path.join(ROOT, 'images/kiwi-commerce-logo.svg'), 'utf8')
  .replace(/<\?xml[^>]*>/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<title>[\s\S]*?<\/title>/, '')
  .replace(/<svg [^>]*?viewBox="([^"]+)"[^>]*>/, (m, vb) => `<svg class="commerce-logo" xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" aria-hidden="true" focusable="false">`)
  .replace(/\n\s*/g, '').trim();

process.chdir(ROOT);
const { pricingCopy, prices, formatPrice } = await import('./landing-pricing.mjs');

const TRADE_COPY = {};
for (const trade of TRADES) TRADE_COPY[trade.id] = (await import(`../content/site/trades/${trade.id}.mjs`)).default;

const WA = '212624495159';
const wa = (text) => `https://wa.me/${WA}?text=${encodeURIComponent(text)}`;
import { buyer, pricingRoutes, signup, callback, requirement } from '../content/site/buyer.mjs';
/* L'empreinte de l'image suit son adresse : une capture refaite s'affiche tout de
 * suite, sans attendre le cache d'un visiteur déjà venu. */
const shotHash = new Map();
const shotSrc = (name, locale) => {
  if (name.startsWith('/')) return name.replace('{locale}', locale);
  const src = `/assets/site/shots/${name}-${locale}.webp`;
  if (!shotHash.has(src)) shotHash.set(src, createHash('sha256').update(fs.readFileSync(path.join(ROOT, src))).digest('hex').slice(0, 8));
  return `${src}?v=${shotHash.get(src)}`;
};
const PLAN_NAMES = ['Basic', 'Plus', 'Pro', 'Ultra'];
/* Les deux fichiers propres au site portent l'estampille du manifeste, comme le
 * reste de assets/ : après une retouche, `node tools/bump-stamp.js assets/site/site.css`
 * puis `node tools/build-site.mjs --out .` (stamp-drift-test tient la première). */
const SITE_CSS_V = stamp('assets/site/site.css');
const SITE_JS_V = stamp('assets/site/site.js');

/* ── Morceaux communs ─────────────────────────────────────────────────── */
/* For a prospect without WhatsApp (owner, 6 Dec 2026): the same enquiry by the
 * site's form, which the team receives by e-mail; plain mailto without JS. */
// Une phrase par ligne quand le titre ne tient pas sur une seule : jamais un mot orphelin.
function sentences(t) {
  return String(t).split(/(?<=[.!?؟])\s+/).map((x) => `<span class="sent">${esc(x)}</span>`).join(" ");
}

function formRoute(name, message, label) {
  const mail = `mailto:contact@kiwi-os.com?subject=${encodeURIComponent(name)}&body=${encodeURIComponent(message)}`;
  return `<a class="form-route" href="${esc(mail)}" data-kiwi-demo data-subject="${/ultra|ultimate/i.test(name) ? name : 'Commerce'}" data-note="${esc(message)}">${icon('edit_note')}<span>${esc(label)}</span></a>`;
}

export function arrowButton(href, label, cls = '', attrs = '') {
  return `<a class="button${cls ? ' ' + cls : ''}" href="${esc(href)}"${attrs}>${esc(label)} <span class="arrow" aria-hidden="true">${icon('north_east')}</span></a>`;
}

/* A WhatsApp enquiry: the chat glyph instead of the arrow (Kiwi Commerce, 6 Dec 2026). */
function chatButton(href, label, cls = '', attrs = ' target="_blank" rel="noreferrer"') {
  return `<a class="button${cls ? ' ' + cls : ''}" href="${esc(href)}"${attrs}>${esc(label)} <span class="arrow arrow--chat" aria-hidden="true">${icon('chat')}</span></a>`;
}

function points(list) {
  return `<ul class="points">${list.map(([claim, text]) => `<li data-claim="${esc(claim)}">${icon('check')}<span>${text}</span></li>`).join('')}</ul>`;
}

/* L'art du fond (assets/site/art/) : peint par GPT d'après la scène 3D de
 * l'ancienne landing, une image fixe de quelques dizaines de Ko au lieu de
 * three.js. Décor seulement : aucune donnée, aucun texte. */
// horizon : l'horizon d'une planète sombre au liseré menthe (GPT, 6 déc.), qui
// remplace le dôme en maillage néon, trop « globe tech ».
const ART = { horizon: [1536, 624], ribbon: [1536, 1024] };
function art(name, cls) {
  const [w, h] = ART[name];
  return `<img class="${cls}" src="/assets/site/art/${name}.webp" width="${w}" height="${h}" alt="" aria-hidden="true" loading="lazy" decoding="async">`;
}

/* Le héros : la vraie capture sur le dôme, avec la caisse posée devant.
 * `desk` et `till` sont des captures de assets/site/shots/. */
function heroVisual(locale, desk, till, label, picker = '') {
  const img = (name, alt, eager) => `<img src="${esc(shotSrc(name, locale))}" width="1280" height="800" alt="${esc(alt)}"${sources(shotSrc(name,locale), '(max-width: 700px) 90vw, (max-width: 1280px) 74vw, 1024px')}${eager && !till ? ' fetchpriority="high"' : ' decoding="async"'}>`;
  const tag = till && till[2] ? `<a class="till-tag" href="${esc(till[2].href)}">${icon(till[2].icon)}<span>${esc(till[2].name)}</span>${icon('arrow_forward', 'flip')}</a>` : '';
  return `<div class="hero-visual" data-tilt>
        ${art('horizon', 'hero-dome').replace(' loading="lazy"', '')}
        ${picker.includes('data-switch') ? '<span class="dome-light" aria-hidden="true"></span>' : ''}${picker}<div class="wrap stage${till ? ' stage--pair' : ''}">
          <figure class="device device--desk" id="hero-desk">${img(desk[0], desk[1], true)}</figure>
          ${till ? `<figure class="device device--till" id="hero-till">${img(till[0], till[1], false)}${tag}</figure>` : ''}
        </div>
        <p class="wrap demo-label">${esc(label)} <button type="button" class="buyer-link" hidden data-zoom data-close-label="${decisions[locale].close}">${decisions[locale].zoom}</button></p>
      </div>`;
}

// Also invalidate the public entry points when the shared phone library
// is updated independently of the installed till.
export const phoneAsset = '/assets/phone.js?v='+stamp('assets/phone.js')+'&content='+crypto.createHash('sha256').update(fs.readFileSync('assets/phone.js')).digest('hex').slice(0,12);
export const AURA = '<div class="aura" aria-hidden="true"></div>';
export const LIGHT = `<link rel="stylesheet" href="/assets/site/light.css?v=${stamp('assets/site/light.css')}">
  <link rel="stylesheet" href="/assets/site/buyer.css?v=${stamp('assets/site/buyer.css')}">`;

/* Le sélecteur de métier du héros : chaque bouton montre la vraie caisse du
 * métier sur la tablette et son tableau de bord derrière (site.js), et la lentille liquide suit le choix. */
function tradeSwitch(locale) {
  const c = CHROME[locale];
  const buttons = TRADES.map((t, i) => {
    const tc = TRADE_COPY[t.id][locale];
    return `<button type="button" data-lens-item${i === 0 ? ' class="on"' : ''} aria-pressed="${i === 0}" data-src="${esc(shotSrc(TRADE_COPY[t.id].shots.hero, locale))}" ${sources(shotSrc(TRADE_COPY[t.id].shots.hero,locale), '(max-width: 700px) 90vw, 56vw','data-')} data-desk-src="${esc(shotSrc(TRADE_COPY[t.id].shots.dash, locale))}" ${sources(shotSrc(TRADE_COPY[t.id].shots.dash,locale), '(max-width: 700px) 90vw, (max-width: 1280px) 74vw, 1024px','data-desk-')} data-desk-alt="${esc(tc.dashAlt)}" data-alt="${esc(tc.heroAlt)}" data-intent="${t.id}" data-plan="${t.plan === 'any' ? 'basic' : t.plan}" data-chat="${esc(wa(t.id === 'restaurant' ? buyer[locale].ask : tc.name + ' · Kiwi ' + PLAN_NAMES[PLAN_INDEX[t.plan] ?? 0]))}" data-href="${esc(t.routes[locale])}" data-icon-key="${esc(t.icon)}" data-name="${esc(tc.name)}">${icon(t.icon)}<span>${esc(c.switchNames[t.id])}</span></button>`;
  }).join('');
  return `<div class="wrap switch-wrap"><div class="switch" data-lens-demo data-switch role="group" aria-label="${esc(c.switchLabel)}">${buttons}</div></div>`;
}

/* Les onglets du héros d'une page métier : chaque vraie capture du métier
 * (la caisse puis les écrans des rangées, sans les détails ni le téléphone)
 * passe sur la tablette, avec la même lentille que le sélecteur de l'accueil. */
function heroTabs(locale, t, tc) {
  const c = CHROME[locale];
  // Les fiches (OrderPro, tailles) tiennent entières dans leur rangée : pas d'onglet en double.
  const rowName = (r) => (Array.isArray(r) ? r[0] : r);
  const names = [t.shots.hero, ...t.shots.rows.map(rowName).filter((n) => !/orderpro|tailles/.test(n))].filter((n, i, all) => all.indexOf(n) === i);
  if (names.length < 2) return '';
  const alt = (n) => (n === t.shots.hero ? tc.heroAlt : tc.rows[t.shots.rows.findIndex((r) => rowName(r) === n)].alt);
  const buttons = names.map((n, i) => `<button type="button" data-lens-item${i === 0 ? ' class="on"' : ''} aria-pressed="${i === 0}" data-src="${esc(shotSrc(n, locale))}" ${sources(shotSrc(n,locale), '(max-width: 700px) 90vw, 74vw','data-')} data-alt="${esc(alt(n))}">${esc(c.heroTabs[n])}</button>`).join('');
  return `<div class="wrap switch-wrap switch-wrap--tabs"><div class="switch switch--tabs" data-lens-demo data-tabs role="group" aria-label="${esc(c.tabsLabel)}">${buttons}</div></div>`;
}

export function languageMenu(locale, routes, includeOthers) {
  const c = CHROME[locale];
  const own = SITE_LOCALES.map((code) => `<a href="${esc(routes[code])}" hreflang="${code}" lang="${code}"${code === locale ? ' aria-current="true"' : ''}><b>${code.toUpperCase()}</b>${esc(CHROME[code].languageName)}</a>`);
  const others = includeOthers ? Object.entries(OTHER_HOMES).map(([code, href]) => `<a href="${href}" hreflang="${code}" lang="${code}"><b>${code.toUpperCase()}</b>${esc(OTHER_NAMES[code])}</a>`) : [];
  return `<details class="language-menu">
          <summary aria-label="${locale.toUpperCase()}, ${esc(c.languagePicker)}"><span>${locale.toUpperCase()}</span>${icon('expand_more')}</summary>
          <div class="menu-pop" role="group" aria-label="${esc(c.languagePicker)}">${[...own, ...others].join('')}</div>
        </details>`;
}

export function header(locale, routes, active, isHome, ask, plan = 'basic', trade = '') {
  const c = CHROME[locale];
  const home = HOME.routes[locale];
  const links = [
    [`${home}#metiers`, c.trades, active === 'trade'],
    [COMMERCE.routes[locale], c.commerce, active === 'commerce'],
    [FEATURE_LINKS.hub[locale], c.features],
    [`${home}#pricing`, c.pricing],
    [FEATURE_LINKS.guides[locale], c.guides],
  ];
  const tradeLinks = TRADES.map((t) => `<a href="${esc(t.routes[locale])}">${icon(t.icon)}${esc(TRADE_COPY[t.id][locale].name)}</a>`).join('');
  /* Sur ordinateur, « Métiers » ouvre au survol (ou au clavier) la liste des
   * six métiers et de la boutique en ligne ; le lien reste l'ancre de l'accueil. */
  const tradesPop = `<div class="menu-pop trades-pop">${tradeLinks}<a href="${esc(COMMERCE.routes[locale])}">${icon(COMMERCE.icon)}${esc(c.commerce)}</a></div>`;
  const lens = links.map(([href, label, on], i) => `<a data-lens-item class="${[i === 0 ? 'nav-trades' : '', on ? 'on' : ''].filter(Boolean).join(' ')}" href="${esc(href)}">${esc(label)}</a>${i === 0 ? tradesPop : ''}`).join('').replace(/ class=""/g, '');
  const sheet = links.slice(1).map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join('');
  const demo = (cls) => (ask ? chatButton(ask.href, c.heroChat, cls) : arrowButton(callback, c.demo, cls, ' data-kiwi-demo'));
  return `<a class="skip-link" href="#main">${esc(c.skip)}</a>
  <header class="site-header">
    <div class="nav-shell">
      <a class="brand${active === 'commerce' ? ' brand--commerce' : ''}" href="${esc(home)}" aria-label="${esc(active === 'commerce' ? `Kiwi Commerce · ${c.brandLabel}` : c.brandLabel)}">${active === 'commerce' ? COMMERCE_LOGO() : '<img src="/images/kiwi-logo.svg" width="855" height="455" alt="">'}</a>
      <nav class="nav-center" data-lens-demo aria-label="${esc(c.navLabel)}">${lens}</nav>
      <div class="nav-end">
        <a class="nav-signin" href="/dashboard.html?lang=${locale}">${esc(c.signIn)}</a>
        ${demo('button--small')}
        ${ask ? arrowButton('mailto:contact@kiwi-os.com?subject=Kiwi%20Commerce', ask.label, 'button--mint button--small nav-trial', ' data-kiwi-demo data-subject="Commerce"') : arrowButton(signup(plan, locale, trade), c.navTrial, 'button--mint button--small nav-trial')}
        ${languageMenu(locale, routes, isHome)}
        <details class="nav-menu">
          <summary aria-label="${esc(c.menu)}">${icon('menu', 'when-closed')}${icon('close', 'when-open')}</summary>
          <div class="menu-pop menu-sheet"><nav aria-label="${esc(c.navLabel)}"><p>${esc(c.trades)}</p>${tradeLinks}<p>Kiwi</p>${sheet}<a href="/dashboard.html?lang=${locale}">${esc(c.signIn)}</a></nav>${demo('')}</div>
        </details>
      </div>
    </div>
  </header>${!ask && active !== 'directory' ? `<nav class="phone-actions" hidden aria-label="${c.navTrial}"><a href="${esc(signup(plan,locale,trade))}">${c.navTrial}</a><a href="${callback}" data-kiwi-demo>${buyer[locale].call}</a></nav>` : ''}`;
}

export function footer(locale) {
  const c = CHROME[locale];
  const home = HOME.routes[locale];
  const tradeLinks = TRADES.map((t) => `<li><a href="${esc(t.routes[locale])}">${esc(TRADE_COPY[t.id][locale].name)}</a></li>`).join('');
  return `<footer class="site-footer">
    <div class="wrap">
      <div class="footer-grid">
        <div class="footer-brand"><img src="/images/kiwi-mark.svg" width="902" height="1197" alt="Kiwi"><p>${esc(c.footerLine)}</p><p>${esc(c.devices)}</p><p>${esc(c.madeIn)}</p></div>
        <nav aria-label="${esc(c.trades)}"><p class="foot-h">${esc(c.trades)}</p><ul>${tradeLinks}</ul></nav>
        <nav aria-label="${esc(c.product)}"><p class="foot-h">${esc(c.product)}</p><ul>
          <li><a href="${esc(FEATURE_LINKS.hub[locale])}">${esc(c.features)}</a></li>
          <li><a href="${esc(COMMERCE.routes[locale])}">Kiwi Commerce</a></li>
          <li><a href="${esc(FEATURE_LINKS.caisse[locale])}">${esc(c.featureCaisse)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.stock[locale])}">${esc(c.featureStock)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.orderpro[locale])}">OrderPro</a></li>
          <li><a href="${esc(home)}#pricing">${esc(c.pricing)}</a></li>
          <li><a href="${esc(home)}#security">${esc(c.security)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.guides[locale])}">${esc(c.guides)}</a></li>
          <li><a href="${esc(DIRECTORY_HOME[locale])}">${esc(c.directory)}</a></li>
          <li><a href="${APP_STORE}" target="_blank" rel="noreferrer">${esc(c.appStore)}</a></li>
        </ul></nav>
        <nav aria-label="${esc(c.legal)}"><p class="foot-h">${esc(c.legal)}</p><ul>
          <li><a href="/mentions-legales.html">${esc(c.legalNotice)}</a></li>
          <li><a href="/privacy.html">${esc(c.privacy)}</a></li>
          <li><a href="/terms.html">${esc(c.terms)}</a></li>
          <li><a href="/cookies.html">${esc(c.cookies)}</a></li>
        </ul></nav>
        <nav aria-label="${esc(c.talk)}"><p class="foot-h">${esc(c.talk)}</p><ul>
          <li><a href="${buyerRoutes.trust[locale]}">${decisions[locale].team}</a></li>
          <li><a href="/support?lang=${locale}">${esc(c.support)}</a></li>
          <li><a href="/status?lang=${locale}">${esc(c.status)}</a></li>
          <li><a href="tel:+212624495159" dir="ltr">+212 624 495 159</a></li>
          <li><a href="mailto:contact@kiwi-os.com" dir="ltr">contact@kiwi-os.com</a></li>
          <li><a href="${esc(wa(pricingCopy[locale].demoMessages.demo))}" target="_blank" rel="noreferrer">WhatsApp</a></li>
        </ul></nav>
      </div>
      <div class="footer-base"><p>© 2026 · Kiwi. ${esc(c.rights)}</p><p>${esc(c.trial)}</p></div>
    </div>
    <div class="footer-mark" aria-hidden="true"><span></span></div>
  </footer>`;
}

function faqBlock(list, title, locale, message) {
  const c = CHROME[locale];
  return `<section class="section" aria-labelledby="faq-title">
      <div class="wrap faq-grid">
        <div class="section-head"><h2 class="title" id="faq-title">${esc(title)}</h2></div>
        <div>
          <div class="faq">${list.map(([q, a]) => `<details><summary>${esc(q)}${icon('add')}</summary><p>${a}</p></details>`).join('')}</div>
          <aside class="ask"><div><h3>${esc(c.askTitle)}</h3><p>${esc(c.askBody)}</p></div>${chatButton(wa(message ?? pricingCopy[locale].demoMessages.demo), c.askCta)}</aside>
        </div>
      </div>
    </section>`;
}

/* Le ticket de l'essai : le même ticket que la section des langues, qui sort
 * de l'imprimante au défilement (site.js règle --print). 0 à payer, c'est l'essai. */
function ctaReceipt(locale, r) {
  const zero = locale === 'en' ? '0.00' : '0,00';
  return `<div class="cta-receipt" data-cta-receipt aria-hidden="true"><span class="cta-slot"></span><span class="cta-paper"><span class="fx-ticket is-on" lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}">
    <span class="fx-logo">kiwi</span><span class="fx-bar"></span><span class="fx-rule"></span>
    <span class="fx-row"><b>${esc(r.item)}</b><span>${esc(r.days)}</span></span>
    <span class="fx-rule"></span>
    <span class="fx-row fx-big"><span>${esc(r.due)}</span><bdi dir="ltr" class="fx-mad">${zero}<small>MAD</small></bdi></span>
    <span class="fx-rule"></span><span class="fx-thanks">${esc(r.thanks)}</span><span class="fx-code"></span>
  </span></span></div>`;
}

function ctaBlock(locale, copy, plan = 'basic', trade = '') {
  const c = CHROME[locale];
  return `<section class="section section--cta" aria-labelledby="cta-title">
      <div class="wrap"><div class="cta" data-reveal>
        ${copy.receipt ? ctaReceipt(locale, copy.receipt) : ''}<h2 class="title" id="cta-title">${esc(copy.title)}</h2>
        <p class="lede">${esc(copy.body)}</p>
        <div class="hero-actions">${arrowButton(signup(plan, locale, trade), buyer[locale].trial)}${arrowButton(callback, c.demo, 'button--ghost', ' data-kiwi-demo')}</div>${requirement(locale)}
      </div></div>
    </section>`;
}

export function head(locale, page) {
  const c = CHROME[locale];
  const canonical = absolute(page.routes[locale]);
  const alternates = [
    ...SITE_LOCALES.map((code) => `<link rel="alternate" hreflang="${code}" href="${esc(absolute(page.routes[code]))}">`),
    ...(page.otherHomes ? Object.entries(OTHER_HOMES).map(([code, href]) => `<link rel="alternate" hreflang="${code}" href="${esc(SITE + href)}">`) : []),
    `<link rel="alternate" hreflang="x-default" href="${esc(absolute(page.routes.fr))}">`,
  ].join('\n  ');
  const family = [HOME,...TRADES,COMMERCE].find(t=>t.routes[locale]===page.routes[locale])?.id
    || Object.keys(buyerRoutes).find(key=>buyerRoutes[key][locale]===page.routes[locale]);
  const image = absolute('/assets/site/share/'+family+'-'+locale+'.jpg');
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
  <meta name="theme-color" content="#0A0F0D">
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
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${esc(page.meta.title)}">
  <meta name="twitter:title" content="${esc(page.meta.title)}">
  <meta name="twitter:description" content="${esc(page.meta.description)}">
  <meta name="twitter:image" content="${esc(image)}">
  <meta name="twitter:image:alt" content="${esc(page.meta.title)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="apple-itunes-app" content="app-id=6807952061">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="preload" href="/assets/fonts/inter-tight-latin.woff2?v=1" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/fonts/legacy-faces.css?v=${LEGACY_FACES_V}">
  <link rel="stylesheet" href="/assets/site/site.css?v=${SITE_CSS_V}">
  <link rel="stylesheet" href="/assets/site/icons.css?v=${stamp('assets/site/icons.css')}">
  ${LIGHT}

  <script type="application/ld+json">${json(page.ld)}</script>
</head>`;
}

const OG_OTHER = { de: 'de_DE', es: 'es_ES', it: 'it_IT', nl: 'nl_NL' };

export function scripts(visual = true) {
  return `<script src="${phoneAsset}" defer></script>
  <script src="/assets/liquid-lens.js?v=${stamp('assets/liquid-lens.js')}" defer></script>
  <script src="/assets/trades.js?v=${stamp('assets/trades.js')}" defer></script>
  <script src="/assets/landing-demo-funnel.js?v=${stamp('assets/landing-demo-funnel.js')}" defer></script>
  <script src="/assets/site/site.js?v=${SITE_JS_V}" defer></script>
  ${visual ? `<script src="/assets/site/globe.js?v=${stamp('assets/site/globe.js')}" defer></script>
  <script src="/assets/site/bands.js?v=${stamp('assets/site/bands.js')}" defer></script>` : ''}`.trimEnd();
}

const ORG = {
  '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Kiwi', url: `${SITE}/`,
  logo: `${SITE}/images/kiwi-logo.svg`, ...COMPANY,
};

function software(locale, id, description, tier = null, annual = false) {
  const b = buyer[locale];
  const offers = prices.flatMap((price, i) => {
    if (tier !== null && i !== tier) return [];
    return (annual && price.total ? [false,true] : [false]).map(yearly => {
      const amount = String(yearly ? price.total : price.monthly);
      return {
        '@type':'Offer', name:`Kiwi ${PLAN_NAMES[i]} · ${yearly ? b.annual : b.per}`,
        url:absolute(pricingRoutes[locale]) + (yearly ? '?period=annual' : '') + '#' + PLAN_NAMES[i].toLowerCase(),
        eligibleRegion:{'@type':'Country',name:'Morocco'}, price:amount,priceCurrency:'MAD',
        priceSpecification:{'@type':'UnitPriceSpecification',price:amount,priceCurrency:'MAD',billingDuration:yearly?'P1Y':'P1M',valueAddedTaxIncluded:false},
      };
    });
  });
  return { '@type':'SoftwareApplication','@id':SITE+'/#software',name:'Kiwi',applicationCategory:'BusinessApplication',
    operatingSystem:'Web, iOS, iPadOS, Android, Windows, macOS',description,inLanguage:CHROME[locale].language,
    publisher:{'@id':ORG['@id']},offers };
}

function fullCost(locale, index) {
  const b = buyer[locale], price = prices[index];
  const n = value => `<bdi dir="ltr">${formatPrice(value,locale)}</bdi>`;
  return `Kiwi ${PLAN_NAMES[index]} · ${n(price.monthly)} ${b.tax} ${b.per} · ${b.annual} · ${n(price.total)} ${b.tax} (${n(price.annual)} ${b.per})`;
}

function faqLd(id, list) {
  return { '@type': 'FAQPage', '@id': `${id}#faq`, mainEntity: list.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/<[^>]+>/g, '') } })) };
}

/* ── Tarifs ───────────────────────────────────────────────────────────── */
function comparison(locale) {
  const b = buyer[locale], p = pricingCopy[locale];
  const rows = [...p.tiers, p.ultimate].map(({ name }, i) => {
    const rate = prices[i];
    const n = value => `<bdi dir="ltr">${formatPrice(value, locale)}</bdi>`;
    const cells = [rate ? n(rate.monthly) : p.quote, rate?.total ? `${n(rate.total)} <small>(${n(rate.annual)} ${b.per})</small>` : rate ? b.monthly : p.quote, b.fit[i]];
    return `<tr><th scope="row"><a href="#${name.toLowerCase()}">${name}</a></th>${cells.map((v,j) => `<td data-label="${b.labels[j+1]}">${v}</td>`).join('')}</tr>`;
  }).join('');
  return `<table class="comparison"><caption>${b.compare} · ${b.tax}</caption><thead><tr>${b.labels.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
  <p class="trial-help">${b.scope} <a href="/terms">${b.terms}</a></p>`;
}

function pricingSection(locale) {
  const p = pricingCopy[locale];
  const c = CHROME[locale];
  const tiers = p.tiers.map((tier, i) => {
    const price = prices[i];
    const contact = !tier.signupPlan;
    const yearlyTotal = price.total ? `${formatPrice(price.total, locale)} ${buyer[locale].tax} · ${buyer[locale].annual}` : buyer[locale].monthly;
    const amount = (value, cls) => `<p class="amount ${cls}"${cls === 'is-yearly' ? ' hidden' : ''}><b>${formatPrice(value, locale)}</b><span>${esc(buyer[locale].tax)} ${esc(p.monthlySuffix)}</span></p>`;
    const cta = contact ? `<div class="tier-cta">${arrowButton(wa(tier.contactMessage), tier.cta, '', ' target="_blank" rel="noreferrer"')}${formRoute(tier.name, tier.contactMessage, p.formRoute)}</div>` : arrowButton(signup(tier.signupPlan, locale), buyer[locale].tryPlan.replace('{plan}', tier.name), '');
    const li = (f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`;
    /* Six points visibles, le reste derrière « voir les autres » ; jamais un seul caché. */
    const cut = tier.features.length > 7 ? 6 : tier.features.length;
    const shown = tier.features.slice(0, cut);
    const rest = tier.features.slice(cut);
    const more = rest.length ? `<details class="more"><summary>${esc(c.seeMore.replace('{n}', rest.length))}${icon('expand_more')}</summary><ul class="points">${rest.map(li).join('')}</ul></details>` : '<span class="more"></span>';
    return `<article id="${tier.name.toLowerCase()}" data-plan="${tier.name.toLowerCase()}" tabindex="-1" class="tier${price.glow ? ' tier--glow' : ''}">
          <h3>${planMark(i)}${esc(tier.name)}${price.glow ? `<span class="tag">${esc(c.proTag)}</span>` : ''}</h3>
          <div class="amounts">${amount(price.monthly, 'is-monthly')}${amount(price.annual || price.monthly, 'is-yearly')}<p class="bill is-yearly" hidden>${esc(yearlyTotal)}</p></div>
          ${cta}
          <ul class="points">${shown.map(li).join('')}</ul>
          ${more}
          <p class="fit">${icon('storefront')}<span>${esc(c.tierFit[i])}</span></p>
        </article>`;
  }).join('');
  return `<section class="section" id="pricing" aria-labelledby="pricing-title" data-period="mensuel">
      <div class="wrap">
        <div class="section-head section-head--center">
          <h2 class="title" id="pricing-title">${decisions[locale].priceTitle}</h2>
          <p class="lede">${buyer[locale].category}. ${buyer[locale].title} ${fullCost(locale,0)}. ${buyer[locale].after}</p>
          ${requirement(locale)}
          ${comparison(locale)}
          <span class="visually-hidden" role="status" data-billing-status></span>
          <div class="billing" hidden data-lens-demo role="group" aria-label="${esc(p.billingLabel)}">${p.periods.map((period, i) => `<button type="button" data-lens-item data-period="${period.value}" aria-pressed="${i === 0}"${i === 0 ? ' class="on"' : ''}>${esc(period.label)}</button>`).join('')}</div>
        </div>
        <div class="tiers" data-reveal>${tiers}</div>
        <div class="ultimate" id="ultimate" tabindex="-1"><div><h3>${esc(p.ultimate.name)} · ${esc(p.quote)}</h3><p>${esc(p.ultimate.description)}</p></div><div class="ultimate-cta">${arrowButton(wa(p.ultimate.contactMessage), p.ultimate.cta, 'button--ghost', ' target="_blank" rel="noreferrer"')}${formRoute(p.ultimate.name, p.ultimate.contactMessage, p.formRoute)}</div></div>
        <p class="trade-more">${esc(c.pricingFoot)}</p>
        <p class="trial-help"><a href="${buyerRoutes.trust[locale]}">${decisions[locale].team}</a> · <a href="${buyerRoutes.move[locale]}">${decisions[locale].catalog}</a></p>
      </div>
    </section>`;
}

/* ── Accueil ──────────────────────────────────────────────────────────── */
/* Les cartes métier en bento : 7/5, 5/7, 6/6 sur l'accueil (six cartes),
 * 6/6 puis 4/4/4 sur une page métier (les cinq autres). Chaque vignette est
 * le tiers parlant de la vraie caisse (plan de salle, grille de caftans…). */
const BENTO = { 6: [7, 5, 5, 7, 6, 6], 5: [6, 6, 4, 4, 4] };
// La vignette de chaque carte est la nature morte du métier (assets/site/art/<id>.webp).
function tradeCards(locale, exclude) {
  const c = CHROME[locale];
  const list = TRADES.filter((t) => t.id !== exclude);
  return list.map((t, i) => {
    const tc = TRADE_COPY[t.id][locale];
    return `<a class="trade-card span-${BENTO[list.length][i]}" href="${esc(t.routes[locale])}">
          <span class="thumb thumb--photo" aria-hidden="true"><img src="/assets/site/art/${t.id}.webp" width="1024" height="1024" alt="" aria-hidden="true" loading="lazy" decoding="async"></span>
          <div class="card-body">
            <div class="card-title"><span class="badge">${icon(t.icon)}</span><h3>${esc(tc.name)}</h3><span class="go">${esc(c.seePage)} ${icon('arrow_forward')}</span></div>
            <p>${esc(tc.card)}</p>
          </div>
        </a>`;
  }).join('');
}

/* Accueil : les métiers en index numéroté. La liste défile, le dessin du
 * métier actif reste posé à côté (survol, focus ou ligne au centre de l'écran). */
function tradeIndex(locale) {
  const c = CHROME[locale];
  const rows = TRADES.map((t, i) => {
    const tc = TRADE_COPY[t.id][locale];
    return `<li><a class="tindex-row${i ? '' : ' is-on'}" href="${esc(t.routes[locale])}" data-i="${i}">
            <span class="tindex-n">${String(i + 1).padStart(2, '0')}</span>
            <span class="tindex-name">${esc(tc.name)}</span>
            <span class="tindex-card"><span>${esc(tc.card)}</span></span>
            <span class="tindex-go"><span class="visually-hidden">${esc(c.seePage)}</span>${icon('arrow_forward')}</span>
          </a></li>`;
  }).join('');
  // Une nature morte par métier (photographies générées pour Kiwi, assets/site/art/).
  const figs = TRADES.map((t, i) => `<div class="tindex-fig tindex-fig--photo${i ? '' : ' is-on'}" data-i="${i}"><img src="/assets/site/art/${t.id}.webp" width="1024" height="1024" alt="" aria-hidden="true" loading="lazy" decoding="async">${seal(t.id)}</div>`).join('');
  return `<div class="tindex" data-tindex>
        <ol class="tindex-list" data-reveal>${rows}</ol>
        <div class="tindex-stage" aria-hidden="true">${figs}</div>
      </div>`;
}

/* La journée de la phrase passe d'un appareil à l'autre, parce que la même
 * caisse tourne sur chacun : l'ouverture sur un iPad, la vente sur un terminal
 * Android à imprimante, le stock sur un téléphone, le carnet sur un vieux PC de
 * caisse, la panne d'Internet sur une tablette Android, le soir sur un iPhone.
 * Chaque écran est une vraie capture de la démo, prise à la taille de
 * l'appareil (tools/capture-site-shots.mjs). site.js lit data-at, une fraction
 * des mots de la phrase. Les cadres sont dessinés en CSS (site.css). */
// Six appareils photographiés (images générées pour Kiwi, assets/site/devices/,
// fond transparent). L'écran de chaque photo a été mesuré : `scr` donne sa boîte
// en % de la photo, et la vraie capture de la caisse s'y pose, nette.
// `dw` est la largeur de l'appareil en cqw de la scène, `r` le rayon de l'écran.
const DEVICES = [
  { kind: 'ipad', shot: 'epicerie-ouverture', w: 1280, h: 800, word: null, photo: [1200, 837] },
  { kind: 'terminal', shot: 'epicerie-terminal', w: 1366, h: 724, word: /^(encaisse|rings|يسجّل)/i, photo: [1200, 1054] },
  { kind: 'android', shot: 'epicerie-stock-phone', w: 390, h: 844, word: /^(stock|المخزون)/i, photo: [576, 1100] },
  { kind: 'pc', shot: 'epicerie-carnet-pc', w: 1024, h: 768, word: /^(note|notes|ويقيّد|يقيّد)/i, photo: [1200, 1223] },
  { kind: 'tablet', shot: 'epicerie-horsligne', w: 1280, h: 757, word: /^(internet|انقطع)/i, photo: [1200, 883] },
  { kind: 'iphone', shot: 'dashboard-phone', w: 390, h: 844, word: /^(soir|night|المساء)/i, photo: [560, 1100] },
];
function statementScreens(locale, text) {
  const names = HOME_COPY[locale].statement.devices;
  const words = String(text).split(/\s+/);
  // Chaque appareil arrive à mi-chemin entre son mot et une cadence régulière,
  // pour que la phrase et les six appareils avancent ensemble sans qu'aucun ne
  // passe en coup de vent. La phrase entière s'allume sur 1,25 de cette échelle.
  const at = DEVICES.map((d, k) => { if (!d.word) return 0; const i = words.findIndex((w) => d.word.test(w)); return ((i < 0 ? 0 : i / words.length) + k * 0.19) / 2; });
  for (let i = 1; i < at.length; i++) at[i] = Math.min(1.05, Math.max(at[i], at[i - 1] + 0.13));
  const clock = '<span class="dev-bar" aria-hidden="true"><b>15:00</b>' + icon('wifi_off') + icon('battery_5_bar') + '</span>';
  const devs = DEVICES.map((d, i) => {
    const [, alt] = names[i];
    const photo = `<img class="dev-photo" src="/assets/site/devices/${d.kind}.webp" width="${d.photo[0]}" height="${d.photo[1]}" alt="" aria-hidden="true" loading="lazy" decoding="async">`;
    const img = `<img src="${esc(shotSrc(d.shot, locale))}"${sources(shotSrc(d.shot,locale),'(max-width: 700px) 88vw, 42vw')} width="${d.w}" height="${d.h}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
    const device = `<div class="dev dev--${d.kind}${i ? '' : ' is-on'}" data-dev data-at="${at[i].toFixed(3)}">${photo}<div class="dev-screen">${d.kind === 'tablet' ? clock : ''}${img}</div></div>`;
    return i ? `<template data-example="${i}">${device}</template>` : device;
  }).join('');
  const caption = names.map(([name], i) => `<span${i ? '' : ' class="is-on"'}><b>${String(i + 1).padStart(2, '0')}</b>${esc(name)}</span>`).join('');
  return `<figure class="statement-device devices">
              <div class="devices-stage">${devs}</div>
              <figcaption class="devices-name">${caption}</figcaption>
              <label class="device-picker" hidden>${decisions[locale].matrix[0]}
              <select data-device>${names.map(([name],i)=>`<option value="${i}">${esc(name)}</option>`).join('')}</select></label>
            </figure>`;
}

/* L'annuaire Kiwi présenté dans la bande des clients : le texte, deux boutons,
 * trois promesses, et une fiche d'exemple (aucun commerce inventé). La figure
 * reprend le dessin des fiches de functions/api/_directory-page.js. */
const DIRECTORY_HOME = { fr: '/fr/annuaire/', en: '/en/directory/', ar: '/ar/annuaire/' };
const DIRECTORY_ADD = { fr: '/fr/annuaire/ajouter/', en: '/en/directory/add/', ar: '/ar/annuaire/ajouter/' };
function directoryIntro(locale, d) {
  const x = d.sample;
  const until = x.open.split('{t}').map(esc).join('<bdi dir="ltr">22:00</bdi>');
  const rows = [['menu_book', x.rows[0]], ['calendar_month', x.rows[1]], ['location_on', x.rows[2]]]
    .map(([ic, label]) => `<li>${icon(ic)}<span>${esc(label)}</span></li>`).join('');
  return `<div class="home-dir" data-reveal>
          <div class="home-dir-copy">
            <p class="eyebrow">${esc(d.eyebrow)}</p>
            <h3 class="home-dir-title">${esc(d.title)}</h3>
            <p class="lede">${esc(d.body)}</p>
            <div class="hero-actions">${arrowButton(DIRECTORY_ADD[locale], d.add, 'button--mint')}${arrowButton(DIRECTORY_HOME[locale], d.browse, 'button--ghost')}</div>
            <ul class="home-dir-points">${d.points.map(([ic, title, text]) => `<li>${icon(ic)}<b>${esc(title)}</b><span>${esc(text)}</span></li>`).join('')}</ul>
          </div>
          <figure class="dir-sample home-dir-fig"><figcaption>${esc(d.sample.label)}</figcaption>
            <figcaption class="dir-sample-tag">${icon('visibility')}${esc(x.label)}</figcaption>
            <div class="dir-sample-card">
              ${skyline()}
              <div class="dir-sample-head"><span class="dir-sample-logo">${icon('local_cafe')}</span><div><p class="dir-sample-name">${esc(x.name)}</p><p class="dir-sample-meta">${esc(x.meta)}</p></div></div>
              <div class="dir-sample-badges"><span class="dir-sample-badge">${icon('verified')}${esc(x.badge)}</span><span class="dir-sample-open"><span class="dir-sample-dot"></span><span>${until}</span></span></div>
              <ul class="dir-sample-rows">${rows}</ul>
            </div>
          </figure>
        </div>`;
}

function renderStories(locale) {
  return stories.map(story => {
    verifyStory(story);
    const copy = story[locale];
    const trade = TRADES.find(t => t.id === story.trade);
    if (!trade || !fs.existsSync('.' + story.photo)) throw Error('Check story trade and image');
    return `<article id="${story.id}"><h2>${esc(story.name)} · ${esc(story.city)}</h2>
      <p>${esc(copy.role)} · <time datetime="${story.date}">${story.date}</time></p>
      <p>${esc(copy.before)}</p><p>${esc(story.device)} · ${esc(copy.task)}</p>
      <img src="${story.photo}" alt="${esc(copy.alt)}" loading="lazy" width="640">
      <a href="${trade.routes[locale]}">${esc(TRADE_COPY[trade.id][locale].name)}</a></article>`;
  }).join('');
}
const customerLogos = `<div class="logos" data-reveal>
          <span class="logo logo--mono logo--mix-restaurant"><img src="/images/clients/mix-restaurant.png" width="184" height="186" alt="MIX Restaurant" loading="lazy"></span>
          <span class="logo logo--mono logo--pasta-corner"><img src="/images/clients/pasta-corner.png" width="206" height="168" alt="Pasta Corner" loading="lazy"></span>
          <span class="logo logo--wide"><img src="/images/clients/startoner.png" width="462" height="114" alt="Startoner" loading="lazy"></span>
          <span class="logo logo--wide"><img src="/images/clients/claro.png" width="126" height="38" alt="Claro" loading="lazy"></span>
        </div>`;

function renderHome(locale) {
  const h = structuredClone(HOME_COPY[locale]);
  const d = decisions[locale], b = buyer[locale];
  h.faq[3][0] = d.invoice;
  h.faq[5][1] = b.need + ' ' + b.setup;
  h.faq.push(...d.questions.map((question,i) => [question,[b.need,[b.after,d.trialEnd,d.cancel].join(' '),d.steps[0] + ' ' + d.scope,d.printing,d.data][i]]));
  const c = CHROME[locale];
  const id = absolute(HOME.routes[locale]);
  const page = {
    routes: HOME.routes, otherHomes: true, meta: h.meta, ogShot: 'resto-ticket',
    ld: { '@context': 'https://schema.org', '@graph': [
      ORG,
      { '@type': 'WebSite', '@id': `${SITE}/#website`, url: `${SITE}/`, name: 'Kiwi', publisher: { '@id': ORG['@id'] }, inLanguage: ['fr-MA', 'en-MA', 'ar-MA'] },
      { '@type': 'WebPage', '@id': `${id}#webpage`, url: id, name: h.meta.title, description: h.meta.description, inLanguage: c.language, isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': `${SITE}/#software` }, datePublished: SITE_PUBLISHED, dateModified: SITE_MODIFIED },
      software(locale, id, h.meta.description),
      faqLd(id, h.faq),
    ] },
  };
  /* Les piliers en bento : trois portent leur figure dessinée (carnet, stock,
   * caisse hors ligne), les autres forment une liste réglée. */
  const PILLAR_LAYOUT = { 'caisse.carnet': ['span-7 pillar--shot', 'carnet'], 'stock.sale': ['span-5 pillar--shot', 'stock'], 'caisse.offline': ['span-4 pillar--shot pillar--tall', 'offline'] };
  const PILLAR_ORDER = ['caisse.carnet', 'stock.sale', 'caisse.offline', 'caisse.manager', 'caisse.invoice', 'op.qr', 'caisse.cloudprint', 'home.approvals', 'epicerie.wa'];
  const byClaim = Object.fromEntries(h.pillars.map((p) => [p[3], p]));
  // Les piliers sans capture ne refont pas une grille de cartes : ils forment
  // une seule carte en liste réglée, à côté de la carte hors ligne.
  const ordered = [...PILLAR_ORDER.filter((id) => byClaim[id]), ...h.pillars.map((p) => p[3]).filter((id) => !PILLAR_ORDER.includes(id))];
  const listed = ordered.filter((id) => !PILLAR_LAYOUT[id]);
  const cards = ordered.filter((id) => PILLAR_LAYOUT[id]).map((id) => {
    const [ic, title, text, claim] = byClaim[id];
    const [cls, img] = PILLAR_LAYOUT[claim];
    const shotImg = img ? `<span class="pillar-shot" aria-hidden="true">${emblem(img, locale, title, 'fx--pillar')}</span>` : '';
    void cls;
    return `<article class="feat" data-claim="${esc(claim)}" data-reveal><div class="feat-copy"><h3>${esc(title)}</h3><p>${text} <a class="buyer-link" href="${(claim === 'stock.sale' ? FEATURE_LINKS.stock : FEATURE_LINKS.caisse)[locale]}">${c.seePage}</a></p></div><div class="feat-fig">${shotImg}</div></article>`;
  });
  const list = `<ol class="feat-more" data-reveal data-stagger>${listed.map((id) => {
    const [, title, text, claim] = byClaim[id];
    /* Une ligne par fonction : la liste ne garde que la première phrase. */

    const plan = ['op.qr','caisse.manager','home.approvals'].includes(id) ? 'pro' : 'basic';
    const target = id === 'op.qr' ? FEATURE_LINKS.orderpro[locale] : id === 'caisse.cloudprint' ? FEATURE_LINKS.caisse[locale] + (locale==='fr'?'#imprimantes':'#printers') : '#' + plan;
    return `<li data-claim="${esc(claim)}"><details><summary>${esc(title)}</summary><p>${text} <a class="buyer-link" href="${target}">Kiwi ${PLAN_NAMES[PLAN_INDEX[plan]]}</a></p></details></li>`;
  }).join('')}</ol>`;
  /* Les trois piliers dessinés partagent une scène épinglée sur grand écran :
   * le défilement passe de l'un à l'autre, un rail compte 01 / 03 (site.js). */
  const rail = `<div class="feat-rail" aria-hidden="true">${cards.map((_, i) => `<span class="feat-tick"><b>${String(i + 1).padStart(2, '0')}</b><span class="feat-bar"></span></span>`).join('')}</div>`;
  const pillars = `<div class="feat-pin" data-feat-pin><div class="feat-stage">${cards.join('')}${rail}</div></div>` + (listed.length ? list : '');
  /* Chaque essai porte un petit état de caisse qui bascule quand il entre à l'écran. */
  const stepUi = (ui) => {
    if (!ui) return '';
    const ar = (t) => /[\u0600-\u06FF]/.test(t) && locale !== 'ar' ? ' lang="ar" dir="rtl"' : '';
    // Sans état de départ, la puce est réservée dès la première image (un
    // contour et un curseur), puis le texte s'y tape.
    const from = ui[0] ? `<span class="from"${ar(ui[0])}>${esc(ui[0])}</span>` : `<span class="from from--caret"${ar(ui[1])}></span>`;
    return `<span class="step-ui" aria-hidden="true">${from}<span class="to${ui[0] ? '' : ' to--type'}"${ar(ui[1])}>${esc(ui[1])}</span></span>`;
  };
  const proof = h.proof.items.map(([title, text, claim, ui], i) => `<li data-claim="${esc(claim)}"><details${i===0?' open':''}><summary>${esc(title)}</summary><p>${text}</p>${stepUi(ui)}</details></li>`).join('');
  const security = h.security.items.map(([ic, title, text]) => `<li>${icon(ic)}<div><h3>${esc(title)}</h3><p>${esc(text)}</p></div></li>`).join('');
  // Le montant reste une suite latine isolée : sans <bdi>, « MAD » saute de côté dans la ligne arabe.
  const sampleHtml = (sample) => sample.split(' · ').map((part, i) => (i && /\d/.test(part) ? `<bdi dir="ltr">${esc(part.replace(" درهم",""))}</bdi>${part.endsWith(" درهم")?" درهم":""}` : esc(part))).join(' · ');
  // Le même ticket, imprimé dans la langue choisie (figure « langs », site.js).
  const scriptsList = h.languages.rows.map(([sample, label, lang]) => `<li><button type="button"${lang === 'ar' ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"'} data-lang="${lang}"><span${lang ? ` lang="${lang}"` : ''}${lang ? ` dir="${lang === 'ar' ? 'rtl' : 'ltr'}"` : ''} class="sample">${sampleHtml(sample)}</span><span>${esc(label)}</span></button></li>`).join('');

  return `${head(locale, page)}
<body>
  ${AURA}
  ${header(locale, HOME.routes, null, true)}
  <main id="main">
    <section class="hero hero--home" aria-labelledby="hero-title">
      <div class="wrap">
        <div class="hero-copy">
          <p class="eyebrow">${buyer[locale].category}</p>
          <h1 class="display" id="hero-title">${buyer[locale].title}</h1>
          <p class="lede">${buyer[locale].deck} <a class="price-link" href="#pricing">${buyer[locale].see}</a></p>
          <div class="hero-actions">${arrowButton(signup('basic', locale), buyer[locale].trial)}${chatButton(wa(pricingCopy[locale].demoMessages.demo), c.heroChat, 'button--ghost')}</div>
          ${requirement(locale)}
        </div>
      </div>
      ${heroVisual(locale, [TRADE_COPY.restaurant.shots.dash, TRADE_COPY.restaurant[locale].dashAlt], [TRADE_COPY.restaurant.shots.hero, TRADE_COPY.restaurant[locale].heroAlt, { href: TRADES[0].routes[locale], icon: TRADES[0].icon, name: TRADE_COPY.restaurant[locale].name }], h.hero.demoLabel, tradeSwitch(locale))}
    </section>

    <section class="section section--band" id="clients" aria-labelledby="clients-title">
      <div class="wrap">
        <div class="section-head section-head--center"><h2 class="title" id="clients-title">${decisions[locale].stories[0]}</h2><p class="lede">${esc(h.clients.body)}</p></div>
        <div class="clients-stage">
        ${customerLogos}
        <p class="trial-help"><a href="${buyerRoutes.stories[locale]}">${decisions[locale].proof}</a></p>
        <blockquote class="quote" id="testimonials" data-reveal><p data-qwords>${h.clients.quote.split(/\s+/).map((w) => `<span class="qw">${esc(w)}</span>`).join(' ')}</p><footer><b>${esc(h.clients.author)}</b><span>${esc(h.clients.place)}</span></footer></blockquote>
        <div class="quotes-more" data-reveal>${h.clients.more.map(([q, who, where]) => `<blockquote class="quote-sm"><p>${esc(q)}</p><footer><b>${esc(who)}</b><span>${esc(where)}</span></footer></blockquote>`).join('')}</div>
        </div>
      </div>
    </section>

    ${pricingSection(locale)}
    <p class="wrap trial-help"><a href="${buyerRoutes.price[locale]}">${decisions[locale].price[0]}</a></p>

    <section class="section" id="metiers" aria-labelledby="trades-title">
      <div class="wrap">
        <div class="section-head section-head--wide"><h2 class="title" id="trades-title">${esc(h.trades.title)}</h2><p class="lede">${esc(h.trades.body)}</p></div>
        ${tradeIndex(locale)}
        <p class="trade-more">${esc(h.trades.more)}</p>
      </div>
    </section>

    ${commerceHome(locale)}

    <section class="statement" aria-labelledby="statement-title">
      <div class="statement-track">
        <div class="statement-stage">
          <div class="wrap statement-grid">
            <div class="statement-copy">
              <p class="eyebrow" id="statement-title">${esc(h.statement.eyebrow)}</p>
              <p class="statement-text" data-claim="caisse.offline" data-words>${esc(h.statement.text)}</p>
            </div>
            ${statementScreens(locale, h.statement.text)}
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="features" aria-labelledby="pillars-title">
      <div class="wrap">
        <div class="section-head section-head--wide"><h2 class="title" id="pillars-title">${esc(h.pillarsHead.title)}</h2><p class="lede">${esc(h.pillarsHead.body)}</p></div>
        <div class="feats">${pillars}</div>
      </div>
    </section>

    <section class="section section--band" id="stats" aria-labelledby="proof-title">
      <div class="wrap"><div class="proof" data-reveal>
        <div class="section-head"><h2 class="title" id="proof-title">${decisions[locale].tests}</h2><p class="lede">${esc(h.proof.body)}</p></div>
        <ol class="buyer-tests">${proof}</ol><p class="buyer-info"><a data-kiwi-demo href="${callback}">${decisions[locale].demo}</a></p>
      </div></div>
    </section>

    <section class="section" aria-labelledby="lang-title">
      <div class="wrap split">
        <div class="row-copy"><h2 class="title" id="lang-title">${esc(h.languages.title)}</h2><p class="lede">${esc(h.languages.body)}</p><ul class="scripts" data-claim="caisse.arabic" data-langs aria-label="${esc(h.languages.eyebrow)}">${scriptsList}</ul><label class="amount-field"><span>${esc(h.languages.amount)}</span><span class="amount-input"><input type="text" inputmode="numeric" autocomplete="off" maxlength="6" value="1850" data-amount dir="ltr"><b>MAD</b></span></label></div>
        <div class="lang-fig" id="lang-till" data-reveal>${figure('langs', locale, h.languages.figAlt)}</div>
      </div>
    </section>

    <section class="section" id="security" aria-labelledby="security-title">
      <div class="wrap">
        <div class="secure">
          <div class="section-head"><h2 class="title" id="security-title">${esc(h.security.title)}</h2><p class="lede">${esc(h.security.body)} <a class="buyer-link" href="${buyerRoutes.trust[locale]}">${d.team}</a></p></div>
          <ul class="secure-list" data-reveal>${security}</ul>
          <p class="trial-help"><a href="${buyerRoutes.trust[locale]}">${decisions[locale].trust[0]}</a></p>
        </div>
      </div>
    </section>

    <section class="section"><div class="wrap">${directoryIntro(locale, h.clients.directory)}</div></section>
    ${faqBlock(h.faq, h.faqTitle, locale)}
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
      { '@type': 'WebPage', '@id': `${id}#webpage`, url: id, name: tc.meta.title, description: tc.meta.description, inLanguage: c.language, about: { '@id': `${SITE}/#software` }, breadcrumb: { '@id': `${id}#breadcrumb` }, datePublished: SITE_PUBLISHED, dateModified: SITE_MODIFIED },
      { '@type': 'BreadcrumbList', '@id': `${id}#breadcrumb`, itemListElement: [
        { '@type': 'ListItem', position: 1, name: c.home, item: absolute(HOME.routes[locale]) },
        { '@type': 'ListItem', position: 2, name: tc.name, item: id },
      ] },
      software(locale, id, tc.meta.description, planIdx),
      faqLd(id, tc.faq),
    ] },
  };

  const day = tc.day.map(([time, title, text]) => `<li><time>${esc(time)}</time><h3>${esc(title)}</h3><p>${esc(text)}</p></li>`).join('');
  const rows = tc.rows.map((row, i) => `<article class="row" data-reveal>
          <div class="row-copy"><h2 class="subtitle">${esc(row.title)}</h2><p class="muted">${esc(row.body)}</p>${points(row.points)}</div>
          ${figure(t.figures[i], locale, row.alt)}
        </article>`).join('');
  const also = tc.also.map(([ic, title, text, claim]) => `<li${claim ? ` data-claim="${esc(claim)}"` : ''}>${icon(ic)}<h3>${esc(title)}</h3><p>${esc(text)}</p></li>`).join('');
  // Une page métier peut lister ce que SON plan lui apporte (planPoints) ;
  // sinon, les lignes du plan dans la grille tarifaire.
  const tierFeatures = pricingCopy[locale].tiers[planIdx].features;
  const planPrice = prices[planIdx];
  const planBlock = `<section id="plan" class="section" aria-labelledby="plan-title">
      <div class="wrap"><div class="plan-box" data-reveal>
        <div>
          <p class="eyebrow">${esc(c.planEyebrow)}</p>
          <h2 class="title" id="plan-title">${planName ? c.planTitle.split('{plan}').map(esc).join(`<bdi>Kiwi ${esc(planName)}</bdi>`) : esc(c.planAnyTitle)}</h2>
          <p class="price"><b>${formatPrice(planPrice.monthly, locale)}</b><span>${esc(buyer[locale].tax)} ${esc(pricingCopy[locale].monthlySuffix)}</span></p>
          <p class="muted">${fullCost(locale,planIdx)} · <a href="/terms">${buyer[locale].terms}</a></p>
          <div class="actions">${arrowButton(signup(signupPlan, locale, trade.id), buyer[locale].trial, 'button--mint')}${arrowButton(`${pricingRoutes[locale]}?trade=${trade.id}#${signupPlan}`, c.allPlans, 'button--ghost')}</div>${requirement(locale)}
        </div>
        <div><p class="muted plan-why">${esc(tc.planWhy)}</p><ul class="points">${(tc.planPoints ?? tierFeatures).map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('')}</ul></div>
      </div></div>
    </section>`;
  const retail = ['pressing','maison'].includes(trade.id);
  const features = Object.values(FEATURE_LINKS).map(routes=>routes[locale]);
  const topics = tc.related.filter(([href])=> !features.includes(href) &&
    !(retail && /guides|orderpro|qr|restaurant/i.test(href)));
  topics.push([buyerRoutes.price[locale],buyer[locale].compare], [buyerRoutes.move[locale],decisions[locale].catalog]);
  const related = topics.filter(([href],i,all)=>all.findIndex(([other])=>other===href)===i).map(([href, label]) => `<li><a href="${esc(href)}">${icon('arrow_forward', 'flip')}${esc(label)}</a></li>`).join('');

  return `${head(locale, page)}
<body data-trade="${trade.id}">
  ${AURA}
  ${header(locale, trade.routes, 'trade', false, null, signupPlan, trade.id)}
  <main id="main">
    <section class="hero hero--trade" aria-labelledby="hero-title">
      <div class="wrap">
        <div class="hero-copy">
          <p class="eyebrow">${esc(tc.eyebrow)}</p>
          <h1 class="display display--trade" id="hero-title">${esc(tc.h1)}</h1>
          <p class="lede">${esc(tc.deck)}</p>
          <div class="hero-actions">${arrowButton(signup(signupPlan, locale, trade.id), buyer[locale].trial)}${chatButton(wa(trade.id === 'restaurant' ? buyer[locale].ask : tc.name + ' · Kiwi ' + PLAN_NAMES[planIdx]), c.heroChat, 'button--ghost')}</div>
          ${requirement(locale)}
          <p class="hero-note"><a href="#plan">${esc(planName ? c.heroPlan.replace('{plan}', `Kiwi ${planName}`).replace('{price}', formatPrice(planPrice.monthly, locale)) : c.heroAny.replace('{price}', formatPrice(prices[0].monthly, locale)))}</a></p>
          <div class="buyer-info" id="example"><p>${decisions[locale].trades[trade.id][0]}</p>
          <a data-kiwi-demo href="${callback}">${decisions[locale].trades[trade.id][1]}</a> · <a href="${FEATURE_LINKS.caisse[locale]}#${locale === 'fr' ? 'imprimantes' : 'printers'}">${decisions[locale].printer}</a> · <a href="${buyerRoutes.move[locale]}">${decisions[locale].catalog}</a></div>
        </div>
      </div>
      ${heroVisual(locale, [t.shots.hero, tc.heroAlt], null, HOME_COPY[locale].hero.demoLabel, heroTabs(locale, t, tc))}
    </section>

    <section class="section" aria-labelledby="day-title">
      <div class="wrap">
        <div class="section-head"><p class="eyebrow">${esc(c.dayEyebrow)}</p><h2 class="title" id="day-title">${esc(tc.dayTitle)}</h2></div>
        <ol class="day" data-reveal>${day}</ol>
      </div>
    </section>

    <section class="section" aria-label="${esc(tc.name)}">
      <div class="wrap rows">${rows}</div>
    </section>

    <section class="section" aria-labelledby="also-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="also-title">${esc(c.alsoTitle)}</h2></div>
        <ul class="also" data-reveal>${also}</ul>
      </div>
    </section>

    ${planBlock}
    ${faqBlock(tc.faq, c.faqTitle, locale)}

    <section class="section" aria-labelledby="more-title">
      <div class="wrap">
        <div class="section-head"><h2 class="subtitle also-title" id="more-title">${esc(c.otherTrades)}</h2></div>
        <div class="chips chips--trades" data-reveal>${TRADES.filter((t) => t.id !== trade.id).map((t) => `<a class="chip" href="${esc(t.routes[locale])}">${icon(t.icon)}${esc(TRADE_COPY[t.id][locale].name)}</a>`).join('')}<a class="chip" href="${esc(COMMERCE.routes[locale])}">${icon(COMMERCE.icon)}${esc(c.commerce)}</a></div>
        <div class="links"><div><h3>${esc(c.readMore)}</h3><ul>${related}</ul></div><div><h3>${esc(c.features)}</h3><ul>
          <li><a href="${esc(FEATURE_LINKS.caisse[locale])}">${icon('arrow_forward', 'flip')}${esc(c.featureCaisse)}</a></li>
          <li><a href="${esc(FEATURE_LINKS.stock[locale])}">${icon('arrow_forward', 'flip')}${esc(c.featureStock)}</a></li>
${retail ? '' : `          <li><a href="${esc(FEATURE_LINKS.orderpro[locale])}">${icon('arrow_forward', 'flip')}OrderPro</a></li>`}
        </ul></div></div>
      </div>
    </section>

    ${ctaBlock(locale, tc.cta, signupPlan, trade.id)}
  </main>
  ${footer(locale)}
  ${scripts()}
</body>
</html>
`;
}

/* ── Kiwi Commerce ────────────────────────────────────────────────────── */
/* Le site de vente relié au stock Kiwi (propriétaire, 6 déc. 2026 : « the
 * Shopify of Morocco », disponible ; 14 déc. : le nom Kiwi Commerce en titre,
 * les atouts d'abord, ouvert sans magasin ni caisse, forfait sans abonnement,
 * SEO et publicité sur devis). Le nom d'aucun concurrent n'apparaît ; chaque
 * phrase sur le logiciel a sa preuve dans tools/web-orders-test.mjs. */
/* La vitrine en carte : la fiche d'un article (taille, stock lu dans la
 * caisse, commande payée à la livraison), la commande qui arrive dans Kiwi et
 * le colis en route. Un dessin d'interface en HTML, lu comme une image. */
function shopCard(k) {
  const sizes = ['S', 'M', 'L', 'XL'].map((z) => `<span class="${z === 'M' ? 'on' : z === 'XL' ? 'out' : ''}"${z === 'XL' ? ` title="${esc(k.soldOut)}"` : ''}>${z}</span>`).join('');
  return `<div class="shop" role="img" aria-label="${esc(k.alt)}" data-reveal>
          <div class="shop-card" aria-hidden="true">
            <div class="shop-top"><span class="shop-name">${icon('storefront')}${esc(k.shop)}</span><span class="shop-live">${esc(k.live)}</span></div>
            <div class="shop-item">
              <img src="/assets/site/art/djellaba.webp" width="240" height="240" alt="${esc(k.item)}" loading="lazy" decoding="async">
              <div><p class="shop-title">${esc(k.item)}</p><p class="shop-sub">${esc(k.variant)}</p><p class="shop-price">${esc(k.price)}</p></div>
            </div>
            <div class="shop-sizes"><span class="shop-label">${esc(k.size)}</span>${sizes}</div>
            <div class="shop-stock">${icon('sync_alt')}<span>${esc(k.stockLabel)}</span><b>${esc(k.stock)}</b></div>
            <span class="shop-cta">${esc(k.cta)}</span>
          </div>
          <div class="shop-order" aria-hidden="true">
            <span class="shop-bell">${icon('notifications_active')}</span>
            <span class="shop-order-text"><b>${esc(k.order)}</b><span>${esc(k.orderLine)}</span><span>${esc(k.cod)}</span></span>
            <span class="shop-confirm">${esc(k.confirm)}</span>
          </div>
          <div class="shop-ship" aria-hidden="true">${icon('local_shipping')}<span>${esc(k.ship)}</span><b>${esc(k.shipState)}</b></div>
        </div>`;
}

function commerceHome(locale) {
  const k = COMMERCE_COPY[locale];
  const hc = k.home;
  return `<section class="section section--commerce" id="commerce" aria-labelledby="commerce-title">
      <div class="wrap split commerce-split">
        <div class="row-copy">
          <p class="eyebrow">${esc(hc.eyebrow)}</p>
          <h2 class="title" id="commerce-title">${esc(hc.title)}</h2>
          <p class="lede">${esc(hc.body)}</p>
          ${points(hc.points)}
          <p class="svc-home">${esc(SERVICE_COPY[locale].homeLine)} <a href="${esc(COMMERCE.routes[locale])}">${SERVICE_COPY[locale].strip.filter((_, i) => i !== 1).map(esc).join(' · ')}</a></p>
          <div class="hero-actions">${arrowButton(COMMERCE.routes[locale], hc.more)}</div>
        </div>
        ${shopCard(hc.card)}
      </div>
    </section>`;
}

/* Le tableau de bord de Kiwi Commerce : la vraie capture de l'accueil, sur
 * le même dôme, chargée seulement quand on y arrive. */
/* Kiwi Commerce montre le tableau de bord de la boutique démo (Maison Mansour),
 * pas celui du café de l'accueil : la page parle à des boutiques. */
function dashVisual(locale) {
  const h = HOME_COPY[locale].hero;
  const k = COMMERCE_COPY[locale];
  return `<div class="hero-visual" data-tilt>
        ${art('horizon', 'hero-dome')}
        <div class="wrap stage"><figure class="device device--desk"><img src="${esc(shotSrc('dashboard-boutique', locale))}" width="1280" height="800" alt="${esc(k.dashAlt)}"${sources(shotSrc('dashboard-boutique', locale), '(max-width: 700px) 90vw, (max-width: 1280px) 74vw, 1024px')} loading="lazy" decoding="async"></figure></div>
        <p class="wrap demo-label">${esc(h.demoLabel)}</p>
      </div>`;
}

/* Retirée de la page le 20 déc. 2026 (propriétaire) : à refaire, pas à rebrancher
 * telle quelle.
 * Les services de Kiwi Commerce (content/site/commerce-services.mjs) : trois
 * colonnes, la situation, la boutique, la liste. La liste est entière et allumée
 * tant que rien n'est choisi ; site.js ([data-svc]) éteint le reste ensuite.
 * Une seule photographie (art/boutique.webp) porte les sept scènes. */
function serviceScene(id, w) {
  const order = `<div class="sv-card sv-order"><span class="sv-ic">${icon('notifications_active')}</span><span class="sv-two"><b>${esc(w.newOrder)}</b><span>${esc(w.orderLine)}</span></span><span class="sv-ok">${esc(w.confirm)}</span></div>`;
  const SCENES = {
    all: () => `<div class="sv-card sv-buy"><span class="sv-two"><b>${esc(w.item)}</b><span>${esc(w.price)}</span></span><span class="sv-ok">${esc(w.order)}</span></div>`,
    brand: () => '',
    insta: () => `<div class="sv-dms">${w.dms.map((t) => `<span class="sv-dm">${esc(t)}</span>`).join('')}</div>${order}`,
    shop: () => `<div class="sv-sync"><div class="sv-card sv-place">${icon('storefront')}<b>${esc(w.inShop)}</b><span>${esc(w.left)}</span></div><span class="sv-link">${icon('sync_alt')}<span>${esc(w.stock)}</span></span><div class="sv-card sv-place">${icon('language')}<b>${esc(w.online)}</b><span>${esc(w.left)}</span></div></div>`,
    google: () => `<div class="sv-search"><div class="sv-card sv-query">${icon('search')}<span>${esc(w.query)}</span></div><div class="sv-card sv-hit"><b>${esc(w.shop)}</b><span>${esc(w.result)}</span><span class="sv-map">${icon('location_on')}${esc(w.map)}</span></div><div class="sv-card sv-ghost"><u></u><u></u></div></div>`,
    ai: () => '',
    sales: () => `<div class="sv-ad sv-ad--top"><b>${esc(w.shop)}</b><span>${esc(w.sponsored)}</span></div><div class="sv-ad sv-ad--end"><span>${esc(w.adText)}</span><span class="sv-ok">${esc(w.order)}</span></div>`,
  };
  return SCENES[id]();
}

function servicesSection(locale) {
  const v = SERVICE_COPY[locale];
  const [q, before, name, after] = v.geo.chats[0];
  const brandKit = `<div class="sv-card sv-kit"><span>${icon('verified')}${esc(v.scene.logo)}</span><span><span class="sv-dots"><u></u><u></u><u></u></span>${esc(v.scene.colours)}</span><span><b class="sv-aa">Aa</b>${esc(v.scene.type)}</span></div>`;
  const ai = `<div class="sv-ai"><span class="sv-ask">${esc(q)}</span><div class="sv-card sv-reply">${icon('auto_awesome')}<p>${esc(before)} <b>${esc(name)}</b>${after.startsWith(':') ? '\u202f' : ' '}${esc(after)}</p></div></div>`;
  const scenes = SITUATIONS.map(({ id }, i) => `<div class="sv-scene sv-scene--${id}${i ? '' : ' is-on'}" data-svc-scene="${id}">${id === 'brand' ? `<span class="sv-tag">${esc(v.scene.logo)}</span>${brandKit}` : id === 'ai' ? ai : serviceScene(id, v.scene)}</div>`).join('');
  const picks = SITUATIONS.map(({ id, lights }, i) => `<button type="button" data-lens-item${i ? '' : ' class="on"'} aria-pressed="${!i}" data-svc-pick="${id}" data-lights="${lights ? lights.join(' ') : ''}" data-href="${esc(wa(v.situations[id][2]))}">${esc(v.situations[id][0])}</button>`).join('');
  const answers = SITUATIONS.map(({ id }, i) => `<p class="${i ? '' : 'is-on'}" data-svc-answer="${id}">${esc(v.situations[id][1])}</p>`).join('');
  const list = FAMILIES.map((f) => `<li>
            <div class="svc-fam"><h3>${esc(v.families[f.id][0])}</h3><span class="svc-tag${f.quote ? '' : ' svc-tag--base'}">${esc(f.quote ? v.quote : v.base)}</span><p>${esc(v.families[f.id][1])}</p></div>
            <ul>${f.services.map((s) => `<li class="svc-item is-lit" data-svc-item="${s}">${esc(v.services[s])}</li>`).join('')}</ul>
          </li>`).join('');
  return `<section class="section section--services" id="services" aria-labelledby="services-title">
      <div class="wrap">
        <div class="section-head section-head--wide"><p class="eyebrow">${esc(v.eyebrow)}</p><h2 class="title" id="services-title">${sentences(v.title)}</h2><p class="lede">${esc(v.lede)}</p></div>
        <div class="svc" data-svc>
          <div class="svc-picks" role="group" aria-label="${esc(v.pickLabel)}" data-lens-demo>${picks}</div>
          <div class="svc-mid">
            <div class="svc-stage" data-scene="all" aria-hidden="true">
              <img class="svc-photo" src="/assets/site/art/boutique.webp" width="1024" height="1024" alt="" aria-hidden="true" loading="lazy" decoding="async">
              ${scenes}
              <span class="sv-eg">${esc(v.example)}</span>
            </div>
            <div class="svc-answers" aria-live="polite">${answers}</div>
            ${chatButton(wa(v.situations.all[2]), v.ask, 'button--mint svc-cta')}
          </div>
          <ul class="svc-list">${list}</ul>
        </div>
      </div>
    </section>`;
}

/* Le GEO : ce que nous faisons, et une conversation d'exemple où le nom du
 * commerce est « Votre boutique ». Trois questions se relaient (site.js,
 * [data-geo]) ; sans script ou en mouvement réduit, la première reste. */
function geoSection(locale) {
  const v = SERVICE_COPY[locale];
  const g = v.geo;
  const turns = g.chats.map(([q, before, name, after], i) => `<div class="geo-turn${i ? '' : ' is-on'}" data-geo-turn>
              <p class="geo-q">${esc(q)}</p>
              <div class="geo-a"><span class="geo-ic">${icon('auto_awesome')}</span><div><span class="geo-dots"><u></u><u></u><u></u></span><p class="geo-text">${esc(before)} <b>${esc(name)}</b>${after.startsWith(':') ? (locale === 'fr' ? '\u202f' : '') : ' '}${esc(after)}</p><span class="geo-src">${icon('link')}${esc(g.source)}</span></div></div>
            </div>`).join('');
  return `<section class="section section--geo" id="geo" aria-labelledby="geo-title">
      <div class="wrap geo">
        <div class="row-copy">
          <p class="eyebrow">${esc(g.eyebrow)}</p>
          <h2 class="title" id="geo-title">${esc(g.title)}</h2>
          <p class="lede">${esc(g.body)}</p>
        </div>
        <div class="geo-chat" role="img" aria-label="${esc(g.alt)}" data-geo data-reveal>
          <div class="geo-top" aria-hidden="true"><span>ChatGPT</span><span>Gemini</span><span>Perplexity</span><b>${esc(v.example)}</b></div>
          <div class="geo-turns" aria-hidden="true">${turns}</div>
        </div>
        <ul class="geo-points" data-reveal data-stagger>${g.points.map(([b, t]) => `<li>${icon('check')}<span><b>${esc(b)}</b> ${esc(t)}</span></li>`).join('')}</ul>
        <p class="geo-honest">${esc(g.honest)}</p>
      </div>
    </section>`;
}

function renderCommerce(locale) {
  const k = COMMERCE_COPY[locale];
  const v = SERVICE_COPY[locale];
  const c = CHROME[locale];
  const id = absolute(COMMERCE.routes[locale]);
  const from = formatPrice(prices[0].monthly, locale);
  const page = {
    routes: COMMERCE.routes, meta: k.meta, ogShot: TRADE_COPY.boutique.shots.hero,
    ld: { '@context': 'https://schema.org', '@graph': [
      ORG,
      { '@type': 'WebPage', '@id': `${id}#webpage`, url: id, name: k.meta.title, description: k.meta.description, inLanguage: c.language, about: { '@id': `${id}#service` }, breadcrumb: { '@id': `${id}#breadcrumb` }, datePublished: SITE_PUBLISHED, dateModified: SITE_MODIFIED },
      { '@type': 'Service', '@id': `${id}#service`, name: k.name, serviceType: k.serviceType, description: k.meta.description, url: id, provider: { '@id': ORG['@id'] }, areaServed: { '@type': 'Country', name: 'Morocco' }, availableLanguage: ['fr', 'ar', 'en'], isRelatedTo: { '@id': `${SITE}/#software` }, hasOfferCatalog: { '@type': 'OfferCatalog', name: v.eyebrow, itemListElement: FAMILIES.map((f) => ({ '@type': 'OfferCatalog', name: v.families[f.id][0], itemListElement: f.services.map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: v.services[s] } })) })) } },
      { '@type': 'BreadcrumbList', '@id': `${id}#breadcrumb`, itemListElement: [
        { '@type': 'ListItem', position: 1, name: c.home, item: absolute(HOME.routes[locale]) },
        { '@type': 'ListItem', position: 2, name: k.name, item: id },
      ] },
      faqLd(id, k.faq),
    ] },
  };
  const ask = (cls) => chatButton(wa(k.askMessage), k.ask, cls);
  const flow = k.flow.map(([num, title, text, claim]) => `<li data-claim="${esc(claim)}"><span class="flow-num">${esc(num)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p></li>`).join('');
  const rows = k.rows.map((row) => `<article class="row" data-reveal>
          <div class="row-copy"><p class="eyebrow">${esc(row.eyebrow)}</p><h2 class="subtitle">${esc(row.title)}</h2><p class="muted">${esc(row.body)}</p>${points(row.points)}</div>
          <div class="commerce-stage">${emblem(row.fig, locale, row.alt, 'fx--stage')}</div>
        </article>`).join('');
  const tiles = (list) => list.map(([ic, title, text, claim]) => `<li${claim ? ` data-claim="${esc(claim)}"` : ''}>${icon(ic)}<h3>${esc(title)}</h3><p>${esc(text)}</p></li>`).join('');
  const also = tiles(k.also);

  return `${head(locale, page)}
<body>
  ${AURA}
  ${header(locale, COMMERCE.routes, 'commerce', false, { href: wa(k.askMessage), label: k.navAsk })}
  <main id="main">
    <section class="hero hero--trade hero--commerce" aria-labelledby="hero-title">
      <div class="wrap commerce-hero">
        <div class="hero-copy">
          <p class="eyebrow">${esc(k.eyebrow)}</p>
          <h1 class="display display--trade" id="hero-title">${k.h1.split('|').map((l) => `<span class="l">${esc(l)}</span>`).join(' ')}</h1>
          <p class="lede">${esc(k.deck)}</p>
          <div class="hero-actions">${ask('button--mint')}${formRoute(k.name, k.askMessage, k.formLabel)}</div>
          <p class="hero-note">${esc(k.note.replace('{price}', from))}</p>
        </div>
        <div class="commerce-stage commerce-stage--hero">${emblem('vitrine', locale, k.heroAlt, 'fx--stage')}</div>
      </div>
    </section>

    <section class="section" aria-labelledby="pros-title">
      <div class="wrap">
        <div class="section-head"><p class="eyebrow">${esc(k.prosEyebrow)}</p><h2 class="title" id="pros-title">${esc(k.prosTitle)}</h2></div>
        <ul class="also" data-reveal>${tiles(k.pros)}</ul>
      </div>
    </section>

    ${geoSection(locale)}

    <section class="section" aria-labelledby="who-title">
      <div class="wrap">
        <div class="section-head"><p class="eyebrow">${esc(k.whoEyebrow)}</p><h2 class="title" id="who-title">${esc(k.whoTitle)}</h2></div>
        <ul class="also" data-reveal>${tiles(k.who)}</ul>
        <div class="hero-actions">${ask('button--mint')}</div>
      </div>
    </section>

    <section class="section" aria-labelledby="flow-title">
      <div class="wrap">
        <div class="section-head"><p class="eyebrow">${esc(k.flowEyebrow)}</p><h2 class="title" id="flow-title">${esc(k.flowTitle)}</h2></div>
        <ol class="flow" data-reveal>${flow}</ol>
      </div>
    </section>

    <section class="section" aria-label="${esc(k.name)}">
      <div class="wrap rows rows--commerce"><article class="row row--store" data-reveal>
        <div class="row-copy"><p class="eyebrow">${esc(k.storeEyebrow)}</p><h2 class="subtitle">${esc(k.storeTitle)}</h2><p class="muted">${esc(k.storeBody)}</p></div>
        <div class="commerce-stage">${emblem('boutique', locale, k.storeAlt, 'fx--stage')}</div>
      </article>${rows}</div>
    </section>

    <section class="section" aria-labelledby="dash-title">
      <div class="wrap"><div class="section-head"><p class="eyebrow">${esc(k.dashEyebrow)}</p><h2 class="title" id="dash-title">${esc(k.dashTitle)}</h2><p class="lede">${esc(k.dashBody)}</p></div></div>
      ${dashVisual(locale)}
    </section>

    <section class="section" aria-labelledby="also-title">
      <div class="wrap">
        <div class="section-head"><h2 class="subtitle also-title" id="also-title">${esc(k.alsoTitle)}</h2></div>
        <ul class="also" data-reveal>${also}</ul>
      </div>
    </section>

    <section class="section" aria-labelledby="plan-title">
      <div class="wrap"><div class="plan-box plan-box--quote" data-reveal>
        <div class="plan-lead">
          <p class="eyebrow">${esc(k.planEyebrow)}</p>
          <h2 class="title" id="plan-title">${k.planTitle.split('Kiwi Commerce').map(esc).join('<bdi>Kiwi Commerce</bdi>')}</h2>
          <div class="actions plan-actions">${ask('button--mint')}${arrowButton(signup('basic', locale), buyer[locale].pos, 'button--ghost')}</div>
        </div>
        <div><p class="muted plan-body">${esc(k.planBody.replace('{price}', from))}</p><ul class="points">${k.planPoints.map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('')}</ul><p class="muted plan-body">${esc(k.planMore.replace('{price}', from))}</p></div>
      </div></div>
    </section>

    ${faqBlock(k.faq, k.faqTitle, locale, k.askMessage)}

    <section class="section" aria-labelledby="cta-title">
      <div class="wrap"><div class="cta" data-reveal>
        <h2 class="title" id="cta-title">${esc(k.cta.title)}</h2>
        <p class="lede">${esc(k.cta.body)}</p>
        <div class="hero-actions">${ask('button--mint')}${formRoute(k.name, k.askMessage, k.formLabel)}</div>
      </div></div>
    </section>
  </main>
  <div class="commerce-bar" data-commerce-bar>${ask('button--mint')}</div>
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
    pages.push({ route: COMMERCE.routes[locale], html: renderCommerce(locale) });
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
  const gate = path.join(out, 'functions/_trial-data.js');
  const data = `// Generated by tools/build-site.mjs
export const prices = ${JSON.stringify(prices)};
export const phoneScript = '${phoneAsset}';
`;
  if (check) {
    if (!fs.existsSync(gate) || fs.readFileSync(gate, 'utf8') !== data) drift.push('functions/_trial-data.js');
  } else {
    fs.mkdirSync(path.dirname(gate), { recursive: true });
    fs.writeFileSync(gate, data);
  }
  // GitHub Pages sert la racine telle quelle : elle reste la copie de /fr/.
  const files = [...pages, ...buyerPages(), ...legacyPages(), { route: '/', html: pages.find((p) => p.route === HOME.routes.fr).html }];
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

function buyerPages() {
  return Object.entries(buyerRoutes).flatMap(([kind,routes]) => SITE_LOCALES.map(locale => {
    const d = decisions[locale], b = buyer[locale], c = CHROME[locale];
    const route = routes[locale], id = absolute(route);
    const [title, description] = d[kind];
    const graph = [ORG,
      { '@type':'WebPage', '@id':id+'#webpage', url:id, name:title, description, inLanguage:c.language,
        about:{'@id': SITE+'/#software'},breadcrumb:{'@id':id+'#breadcrumb'} },
      { '@type':'BreadcrumbList','@id':id+'#breadcrumb',itemListElement:[
        {'@type':'ListItem',position:1,name:c.home,item:absolute(HOME.routes[locale])},
        {'@type':'ListItem',position:2,name:title,item:id},
      ] },
    ];
    if (kind === 'price') graph.push(software(locale,id,description,null,true));
    const page = {routes,meta:{title,description},ogShot:'dashboard',ld:{'@context':'https://schema.org','@graph':graph}};
    const body = {
      price: () => `${pricingSection(locale)}<p class="wrap buyer-info"><a href="${TOPICS.find(t=>t.id==='pos').routes[locale]}#worksheet">${d.costs}</a></p>
        <section class="wrap buyer-article buyer-info"><h2>${d.questions[1]}</h2><p>${b.after} ${d.trialEnd}</p><p>${d.cancel}</p><p>${b.setup} ${d.access[3]}</p>
        <a href="${FEATURE_LINKS.caisse[locale]}#${locale==='fr'?'imprimantes':'printers'}">${d.printer}</a> · <a href="${COMMERCE.routes[locale]}">Kiwi Commerce</a></section>`,
      move: () => `<section class="wrap buyer-article buyer-info"><h2>${d.catalog}</h2><ol>${d.steps.map(step=>`<li>${step}</li>`).join('')}</ol>
        <p>${d.scope}</p><a download href="/assets/site/catalogue.csv">${d.csv}</a>
        <p><a href="${TOPICS.find(t=>t.id==='pos').routes[locale]}#worksheet">${d.costs}</a> · <a href="${FEATURE_LINKS.stock[locale]}">${c.featureStock}</a> · <a href="${buyerRoutes.price[locale]}">${b.compare}</a></p></section>`,
      trust: () => `<section class="wrap buyer-article buyer-info"><h2>${d.team}</h2><p>${d.contact}</p>
        <p><a href="${callback}" data-kiwi-demo>${d.discover}</a> · <a href="/support?lang=${locale}">${d.existing}</a></p>
        <p><a href="mailto:contact@kiwi-os.com">contact@kiwi-os.com</a> · <a href="tel:+${WA}"><bdi dir="ltr">+${WA}</bdi></a> · <a href="${wa(pricingCopy[locale].demoMessages.demo)}">WhatsApp</a></p>
        ${d.access.map(text=>`<p>${text}</p>`).join('')}
        <p>${b.after} ${d.trialEnd} ${d.cancel}</p><p>${b.need}</p><p>${d.data}</p><p>${d.rights} · <a href="mailto:dpo@kiwi-os.com">dpo@kiwi-os.com</a></p>
        <p><a href="/privacy">${b.privacy} (FR)</a> · <a href="/terms">${b.terms} (FR)</a> · <a href="/mentions-legales">${c.legalNotice} (FR)</a></p><time datetime="2026-12-20">20/12/2026</time></section>`,
      stories: () => `<section class="wrap buyer-article buyer-info"><h2>${d.proof}</h2>
        ${customerLogos}
        ${renderStories(locale)}
        <p><a href="${HOME.routes[locale]}#clients">${d.stories[0]}</a></p>
        <p>${d.invite}</p><a href="mailto:contact@kiwi-os.com?subject=${encodeURIComponent(d.proof)}">${d.proof}</a>
        <p>${TRADES.map(t=>`<a href="${t.routes[locale]}">${c.switchNames[t.id]}</a>`).join(' · ')}</p></section>`,
    };
    return {route,html:`${head(locale,page)}
<body>${AURA}${header(locale,routes,null,false)}
  <main id="main">
    <div class="wrap buyer-heading"><a class="buyer-link" href="${HOME.routes[locale]}">${c.home}</a>
    <h1 class="title">${title.replace(/ ([?!:·])/g,'\u00a0$1')}</h1><p class="lede">${description}</p></div>
    ${body[kind]()}
    ${kind==='move'?ctaBlock(locale,HOME_COPY[locale].cta):''}
  </main>
  ${footer(locale)}${scripts(false)}
</body></html>\n`};
  }));
}
