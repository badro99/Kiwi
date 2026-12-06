/* Le cadre du nouveau site pour les guides et les fonctionnalités.
 *
 * Décembre 2026 (propriétaire : « les sous-pages sont loin du niveau de
 * l'accueil ») : les guides (tools/build-guides.mjs) et les fonctionnalités
 * (tools/build-features.mjs) portent EXACTEMENT l'en-tête et le pied de page de
 * l'accueil, rendus par les fonctions exportées de tools/build-site.mjs, et
 * chargent la feuille du site (assets/site/site.css) plus la couche de lecture
 * assets/site/editorial.css. L'ancienne feuille assets/articles/article.css
 * n'est plus chargée par ces pages (l'annuaire la garde tant que son propre
 * habillage n'a pas changé), donc ses classes ne peuvent plus entrer en
 * collision avec celles du site.
 *
 * Ce module vit à part de tools/site-chrome.mjs parce que build-site.mjs
 * importe site-chrome.mjs : l'inverse ferait un cycle d'import qui casse au
 * premier `stamp()` évalué au chargement. */
import { header as siteHeader, footer as siteFooter, scripts as siteScripts, arrowButton } from './build-site.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, esc, stamp, LEGACY_FACES_V } from './site-chrome.mjs';

/* editorial.css n'est lié que par les guides et les fonctionnalités, pages que
 * tools/stamps.js ne parcourt pas : bump-stamp retirerait son entrée du
 * manifeste. Son estampille suit donc son contenu, comme l'annuaire. */
export function contentStamp(rel) {
  const digest = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
  return parseInt(digest.slice(0, 7), 16);
}
import HOME_COPY from '../content/site/home.mjs';
import CHROME from '../content/site/chrome.mjs';
import { FEATURE_LINKS, HOME } from '../content/site/manifest.mjs';

export { arrowButton };

/* La couche fixe de l'accueil : deux lueurs et un champ de points (site.js). */
export const AURA = '<div class="aura" aria-hidden="true"><span class="aura-glow aura-glow--a"></span><span class="aura-glow aura-glow--b"></span><canvas class="aura-dots"></canvas></div>';

/* Les feuilles et la police, dans l'ordre de l'accueil, plus la couche de
 * lecture. `.js` sur <html> arme les apparitions (site.css, [data-reveal]). */
export function subpageStyles() {
  return `<meta name="theme-color" content="#000000">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="preload" href="/assets/fonts/inter-tight-latin.woff2?v=1" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/fonts/legacy-faces.css?v=${LEGACY_FACES_V}">
  <link rel="stylesheet" href="/assets/site/site.css?v=${stamp('assets/site/site.css')}">
  <link rel="stylesheet" href="/assets/site/editorial.css?v=${contentStamp('assets/site/editorial.css')}">
  <script>document.documentElement.classList.add('js')</script>`;
}

/* L'en-tête de l'accueil. Deux retouches seulement : l'entrée de la barre qui
 * porte la page (« Fonctionnalités » ou « Guides ») prend la lentille et
 * aria-current, et le lien d'évitement vise le <main> de la page. */
export function subpageHeader(locale, routes, active, mainId) {
  const target = active === 'features' ? FEATURE_LINKS.hub[locale] : active === 'guides' ? FEATURE_LINKS.guides[locale] : null;
  let html = siteHeader(locale, routes, null, false);
  if (target) {
    const plain = `<a data-lens-item href="${esc(target)}">`;
    if (!html.includes(plain)) throw new Error(`subpage-chrome: l'en-tête n'a pas de lien ${target}`);
    html = html.replace(plain, `<a data-lens-item class="on" href="${esc(target)}" aria-current="page">`);
  }
  return html.replace('<a class="skip-link" href="#main">', `<a class="skip-link" href="#${mainId}">`);
}

/* Le pied de l'accueil, plus un lien : l'Annuaire Kiwi, après « Tarifs »,
 * pour que l'annuaire reste relié depuis les guides et les fonctionnalités. */
export const DIRECTORY_ROUTES = Object.freeze({ fr: '/fr/annuaire/', en: '/en/directory/', ar: '/ar/annuaire/' });
const DIRECTORY_LABEL = Object.freeze({ fr: 'Annuaire Kiwi', en: 'Kiwi directory', ar: 'دليل Kiwi' });
export function subpageFooter(locale) {
  const html = siteFooter(locale);
  const pricing = `<li><a href="${esc(HOME.routes[locale])}#pricing">`;
  const at = html.indexOf(pricing);
  if (at < 0) throw new Error(`subpage-chrome: le pied ${locale} n'a pas de lien Tarifs`);
  const end = html.indexOf('</li>', at) + '</li>'.length;
  return html.slice(0, end) + `<li><a href="${DIRECTORY_ROUTES[locale]}">${esc(DIRECTORY_LABEL[locale])}</a></li>` + html.slice(end);
}

export function subpageScripts(extra = []) {
  return [siteScripts(), ...extra].join('\n  ');
}

/* L'appel final de l'accueil : le ticket de l'essai sort de l'imprimante au
 * défilement (site.js règle --print sur [data-cta-receipt]), le titre, puis
 * l'essai et la démo. `copy` remplace le titre et le texte quand la page a les
 * siens ; le ticket reste celui de l'accueil. */
export function trialCta(locale, { title, body, plan = 'basic', actions } = {}) {
  const c = CHROME[locale];
  const h = HOME_COPY[locale].cta;
  const r = h.receipt;
  const zero = locale === 'en' ? '0.00' : '0,00';
  const receipt = `<div class="cta-receipt" data-cta-receipt aria-hidden="true"><span class="cta-slot"></span><span class="cta-paper"><span class="fx-ticket is-on" lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}">
    <span class="fx-logo">kiwi</span><span class="fx-bar"></span><span class="fx-rule"></span>
    <span class="fx-row"><b>${esc(r.item)}</b><span>${esc(r.days)}</span></span>
    <span class="fx-rule"></span>
    <span class="fx-row fx-big"><span>${esc(r.due)}</span><bdi dir="ltr" class="fx-mad">${zero}<small>MAD</small></bdi></span>
    <span class="fx-rule"></span><span class="fx-thanks">${esc(r.thanks)}</span><span class="fx-code"></span>
  </span></span></div>`;
  const buttons = actions || `${arrowButton(`/dashboard.html?plan=${plan}&period=monthly`, c.start)}${arrowButton(`${HOME.routes[locale]}?demo=1`, c.demo, 'button--ghost', ' data-kiwi-demo')}`;
  return `<section class="section section--cta ed-cta" aria-labelledby="trial-title">
      <div class="wrap"><div class="cta" data-reveal>
        ${receipt}<h2 class="title" id="trial-title">${esc(title || h.title)}</h2>
        <p class="lede">${esc(body || h.body)}</p>
        <div class="hero-actions">${buttons}</div>
      </div></div>
    </section>`;
}
