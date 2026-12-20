#!/usr/bin/env node
/* Pages « Fonctionnalités » de kiwi-os.com, en FR, EN et AR.
 *
 *   node tools/build-features.mjs           (écrit les pages)
 *   node tools/build-features.mjs --check   (échoue si une page diffère de sa source)
 *
 * Sources : content/features/manifest.mjs (adresses, titres, plan),
 * content/features/pages/*.mjs (texte), content/landing-pricing.json et
 * tools/landing-pricing.mjs (prix et contenu des plans, les mêmes que
 * l'accueil), content/guides/manifest.mjs (guides liés). L'en-tête, le pied
 * de page, les feuilles et l'appel final sont ceux de l'accueil
 * (tools/subpage-chrome.mjs, partagé avec les guides) ; la mise en page
 * reprend celle des pages métier, et ce qui n'existe qu'ici vit dans
 * assets/site/editorial.css. Le sitemap est écrit par tools/build-guides.mjs, qui lit le même
 * manifeste.
 *
 * Chaque phrase qui décrit un comportement du logiciel porte `data-claim` :
 * tools/features-pages-test.mjs vérifie qu'elle pointe vers un test du gate
 * (tools/feature-claims-map.json). */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { ROOT, SITE, UI, absolute, alternateLinks, esc, icon, json, writeOrCheck } from './site-chrome.mjs';
import { AURA, arrowButton, subpageFooter, subpageHeader, subpageScripts, subpageStyles, trialCta } from './subpage-chrome.mjs';
import { TRADES } from '../content/site/manifest.mjs';
import { decisions, routes as buyerRoutes } from '../content/site/decisions.mjs';
import CHROME from '../content/site/chrome.mjs';
import { COMPANY } from '../content/site/company.mjs';
import { TOPICS, TOPIC_CARDS } from '../content/guides/manifest.mjs';
import { FEATURE_HUB, FEATURE_LOCALES, FEATURE_MORE, FEATURE_PAGES, FEATURES_MODIFIED, FEATURES_PUBLISHED, HUB_CARDS } from '../content/features/manifest.mjs';
import hubCopy from '../content/features/pages/hub.mjs';
import caisseCopy from '../content/features/pages/caisse.mjs';
import stockCopy from '../content/features/pages/stock.mjs';
import orderproCopy from '../content/features/pages/orderpro.mjs';
import { emblem } from './site-emblems.mjs';

const CHECK = process.argv.includes('--check');
const inventory = structuredClone(stockCopy);
for (const [locale, text] of Object.entries({
  fr:'Basic suit les quantités. Plus ajoute tailles, couleurs et marges. Pro déduit les ingrédients des recettes.',
  en:'Basic tracks quantities. Plus adds sizes, colours and margins. Pro deducts recipe ingredients.',
  ar:'تتبّع الكميات مع Basic. للمقاسات والألوان وهوامش الربح اختر Plus، ولخصم مكوّنات الوصفات اختر Pro.',
})) {
  inventory[locale].card = text;
  inventory[locale].deck = text;
}
const COPY = Object.freeze({ caisse: caisseCopy, stock: inventory, orderpro: orderproCopy });
const pricingCopy = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'landing-pricing.json'), 'utf8'));
/* tools/landing-pricing.mjs lit le JSON par un chemin relatif : on l'importe
 * depuis la racine pour avoir les mêmes prix et le même format que l'accueil. */
process.chdir(ROOT);
const { prices, formatPrice } = await import('./landing-pricing.mjs');

export const PLAN_INDEX = Object.freeze({ basic: 0, plus: 1, pro: 2, ultra: 3 });
/* Les plans montrés dans l'encadré de chaque page : le plan qui inclut la
 * fonction, puis ceux qui y ajoutent quelque chose dont la page parle. */
export const PLAN_LADDER = Object.freeze({ caisse: ['basic', 'plus'], stock: ['basic', 'plus', 'pro'], orderpro: ['pro'] });
export const WHATSAPP = 'https://wa.me/212624495159';

const FEAT = Object.freeze({
  fr: {
    skip: 'Aller au contenu', breadcrumbs: 'Fil d’Ariane', essentials: 'L’essentiel',
    start: 'Commencer mes 15 jours', demo: 'Rappel pour une démo', plan: 'Plan',
    perMonth: 'par mois', included: 'Ce plan comprend',
    annual: (a, t) => `ou ${a} MAD HT par mois, soit ${t} MAD HT en un paiement annuel`,
    trial: '15 jours gratuits, sans engagement, sans commission sur vos ventes.',
    planLine: (name, m) => `Kiwi ${name} · ${m} MAD HT par mois · 15 jours d’essai`,
    ladderFrom: 'dès',
    faq: 'Questions fréquentes', related: 'Pour aller plus loin', relatedDeck: 'Les guides Kiwi qui vont avec cette fonction.',
    others: 'Les autres fonctions', allFeatures: 'Toutes les fonctionnalités', guide: 'Guide',
    ctaTitle: 'Essayez-le sur votre commerce.', ctaBody: 'Créez votre compte, chargez quelques articles et faites une vraie vente. Les 15 premiers jours sont gratuits.',
    shotNote: 'Capture de la démo Kiwi, sans données de client.',
    orgDescription: 'Kiwi édite un logiciel de caisse et de gestion utilisé par des cafés, restaurants et commerces au Maroc.',
    trialShort: '15 jours gratuits', from: 'dès',
  },
  en: {
    skip: 'Skip to content', breadcrumbs: 'Breadcrumb', essentials: 'The essentials',
    start: 'Start my 15 days', demo: 'Request a demo call', plan: 'Plan',
    perMonth: 'a month', included: 'This plan includes',
    annual: (a, t) => `or ${a} MAD a month, paid once a year at ${t} MAD before tax`,
    trial: '15 days free, no commitment, no commission on your sales.',
    planLine: (name, m) => `Kiwi ${name} · ${m} MAD a month before tax · 15-day trial`,
    ladderFrom: 'from',
    faq: 'Frequently asked questions', related: 'Go further', relatedDeck: 'The Kiwi guides that go with this feature.',
    others: 'Other features', allFeatures: 'All features', guide: 'Guide',
    ctaTitle: 'Try it on your own business.', ctaBody: 'Create your account, load a few items and make a real sale. The first 15 days are free.',
    shotNote: 'Screenshot of the Kiwi demo, with no customer data.',
    orgDescription: 'Kiwi builds point-of-sale and management software used by cafes, restaurants and shops in Morocco.',
    trialShort: '15 days free', from: 'from',
  },
  ar: {
    /* L'arabe est écrit, pas calqué (revue du 7 déc. 2026, point 3) : le bouton
     * reprend la formule du reste du site, « L'essentiel » devient « باختصار ». */
    skip: 'انتقل إلى المحتوى', breadcrumbs: 'مسار التصفح', essentials: 'باختصار',
    start: 'ابدأ تجربتي لـ15 يوما', demo: 'اطلب مكالمة للعرض', plan: 'الباقة',
    perMonth: 'في الشهر', included: 'تشمل هذه الباقة',
    annual: (a, t) => `أو <bdi dir="ltr">${a}</bdi> درهم شهريًا قبل الضريبة، وتدفع <bdi dir="ltr">${t}</bdi> درهم قبل الضريبة دفعة واحدة في السنة`,
    trial: '15 يوما مجانا، دون التزام، ودون عمولة على مبيعاتك.',
    planLine: (name, m) => `Kiwi ${name} · <bdi dir="ltr">${m}</bdi> درهم شهرياً قبل الضريبة · تجربة 15 يوما`,
    ladderFrom: 'ابتداء من',
    faq: 'أسئلة متكررة', related: 'للتعمق أكثر', relatedDeck: 'أدلة Kiwi المرتبطة بهذه الخاصية.',
    others: 'خصائص أخرى', allFeatures: 'كل الخصائص', guide: 'دليل',
    ctaTitle: 'جربه في محلك.', ctaBody: 'أنشئ حسابك، أضف بعض السلع وسجّل أول بيعة حقيقية. أول 15 يوما مجانا.',
    shotNote: 'لقطة من نسخة Kiwi التجريبية، بلا بيانات زبناء.',
    orgDescription: 'تطوّر Kiwi برنامج كاشير وإدارة تستعمله مقاه ومطاعم ومتاجر في المغرب.',
    trialShort: '15 يوما مجانا', from: 'ابتداء من',
  },
});

const num = (value, locale) => (locale === 'ar' ? `<bdi dir="ltr">${value}</bdi>` : value);
const money = (amount, locale) => formatPrice(amount, locale);
const tier = (plan, locale) => pricingCopy[locale].tiers[PLAN_INDEX[plan]];
const planName = (plan) => pricingCopy.fr.tiers[PLAN_INDEX[plan]].name;
export const signupHref = (plan) => `/dashboard.html?plan=${plan}&period=monthly`;
export const demoHref = (message) => `${WHATSAPP}?text=${encodeURIComponent(message)}`;
const outputPath = (route) => path.join(ROOT, decodeURI(route).replace(/^\//, ''), 'index.html');

/* Les images : URL versionnée par le contenu (une capture refaite change
 * d'URL, donc aucun cache ne sert l'ancienne), largeur et hauteur lues dans le
 * fichier pour réserver la place avant le chargement. */
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
function webpSize(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') throw new Error(`${file}: pas un WebP`);
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (chunk === 'VP8L') { const bits = b.readUInt32LE(21); return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }; }
  if (chunk === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  throw new Error(`${file}: en-tête WebP inconnu`);
}
export function shotFile(name, locale) { return path.join(ROOT, 'assets', 'features', `${name}-${locale}.webp`); }
import { sources } from './site-pictures.mjs';
function img(name, locale, alt, { eager = false, phone = false } = {}) {
  const file = shotFile(name, locale);
  if (!fs.existsSync(file)) throw new Error(`capture manquante : ${path.relative(ROOT, file)} (node tools/capture-feature-shots.mjs ${name})`);
  const { w, h } = webpSize(file);
  const src = `/assets/features/${name}-${locale}.webp?v=${hash(file)}`;
  return `<img src="${src}" width="${w}" height="${h}" alt="${esc(alt)}"${sources(src, eager ? '(max-width:700px) 90vw, 76vw' : '(max-width:700px) 90vw, 45vw')}${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"${phone ? ' class="is-phone"' : ''}>`;
}

function claimsOf(copy) {
  const byId = new Map();
  for (const fact of copy.facts) byId.set(fact.claim, fact.text);
  for (const section of copy.sections) for (const point of section.points) if (point.text) byId.set(point.claim, point.text);
  return byId;
}
/* Une promesse peut revenir dans une section sans réécrire son texte : elle
 * reprend alors celui de l'encadré « L'essentiel ». */
function pointText(copy, point) {
  const text = point.text || claimsOf(copy).get(point.claim);
  if (!text) throw new Error(`promesse ${point.claim} sans texte`);
  return text;
}

/* Les deux actions de chaque page, avec les boutons de l'accueil : l'essai
 * (pilule os, flèche qui pivote) et la démo WhatsApp (pilule au filet). */
import { signup, requirement, callback, buyer } from '../content/site/buyer.mjs';
function ctaButtons(locale, plan, demoMessage) {
  const f = FEAT[locale];
  return arrowButton(signup(plan, locale, plan === 'pro' ? 'restaurant' : ''), buyer[locale].trial, 'button--dark', ' data-feature-cta="signup"')
    + `<a class="button button--ghost" href="${callback}" data-kiwi-demo data-feature-cta="demo">${esc(f.demo)} <span class="arrow arrow--chat" aria-hidden="true">${icon('edit_note')}</span></a>` + requirement(locale);
}

function planLadder(entry, locale) {
  const f = FEAT[locale];
  const p = pricingCopy[locale];
  return PLAN_LADDER[entry.id].map((plan) => {
    const price = prices[PLAN_INDEX[plan]];
    const main = plan === entry.plan;
    return `<li${main ? ' class="is-main"' : ''} data-plan="${plan}"><strong>Kiwi ${esc(planName(plan))}</strong>`
      + `<span class="ladder-price">${esc(f.ladderFrom)} ${num(money(price.monthly, locale), locale)} ${esc(buyer[locale].tax)}${esc(p.monthlySuffix)}</span></li>`;
  }).join('');
}

/* L'encadré du plan : celui des pages métier (.plan-box), avec l'échelle des
 * plans qui ajoutent quelque chose dont la page parle. */
function planBox(entry, copy, locale) {
  const f = FEAT[locale];
  const p = pricingCopy[locale];
  const plan = entry.plan;
  const price = prices[PLAN_INDEX[plan]];
  const features = tier(plan, locale).features.map((feature) => `<li>${icon('check')}<span>${esc(feature)}</span></li>`).join('');
  const annual = f.annual(money(price.annual, locale), money(price.total, locale));
  return `<section class="feature-plan section" id="plan" aria-labelledby="plan-title">
      <div class="wrap"><div class="plan-box" data-plan="${plan}" data-reveal>
        <div class="plan-lead">
          <p class="eyebrow">Kiwi ${esc(planName(plan))}</p>
          <h2 class="title" id="plan-title">${esc(copy.plan.title)}</h2>
          <p class="muted">${esc(copy.plan.body)}</p>
          <p class="price"><span class="plan-amount">${num(money(price.monthly, locale), locale)}</span><span>${esc(buyer[locale].tax)}${esc(p.monthlySuffix)}</span></p>
          <p class="muted plan-annual">${locale === 'ar' ? annual : esc(annual)}</p>
          <p class="plan-trial">${esc(f.trial)}</p>
          <div class="actions">${ctaButtons(locale, plan, copy.plan.demo)}</div>
        </div>
        <div class="plan-detail">
          <p class="plan-includes">${esc(f.included)}</p><ul class="points">${features}</ul>
          <ul class="plan-ladder">${planLadder(entry, locale)}</ul>
        </div>
      </div></div>
    </section>`;
}

/* La FAQ de l'accueil : la question, le « + » menthe, puis l'encart WhatsApp
 * avec le message de la page. */
function faqSection(copy, locale) {
  const c = CHROME[locale];
  const items = copy.faq.map(([q, a]) => `<details><summary>${esc(q)}${icon('add')}</summary><p>${esc(a)}</p></details>`).join('');
  return `<section class="section" id="faq" aria-labelledby="faq-title">
      <div class="wrap faq-grid">
        <div class="section-head"><h2 class="title" id="faq-title">${esc(FEAT[locale].faq)}</h2></div>
        <div>
          <div class="faq">${items}</div>
          <aside class="ask"><div><h3>${esc(c.askTitle)}</h3><p>${esc(c.askBody)}</p></div><a class="button" href="${esc(demoHref(copy.plan.demo))}" target="_blank" rel="noreferrer" data-feature-cta="chat">${esc(c.askCta)} <span class="arrow arrow--chat" aria-hidden="true">${icon('chat')}</span></a></aside>
        </div>
      </div>
    </section>`;
}

/* Pour aller plus loin : les guides liés en cartes, puis les autres fonctions
 * en pastilles, comme « Les autres métiers » d'une page métier. */
function furtherReading(entry, locale) {
  const f = FEAT[locale];
  const cards = entry.guides.map((id) => {
    const topic = TOPICS.find((t) => t.id === id);
    if (!topic) throw new Error(`${entry.id}: guide inconnu ${id}`);
    return `<li><a class="ed-guide" href="${esc(topic.routes[locale])}"><span class="ed-guide-kicker">${icon('menu_book')}${esc(f.guide)}</span>`
      + `<strong>${esc(topic.pages[locale].ogTitle)}</strong><span class="ed-guide-summary">${esc(TOPIC_CARDS[id][locale])}</span>`
      + `<span class="ed-guide-go">${icon('arrow_forward')}</span></a></li>`;
  }).join('');
  const others = FEATURE_PAGES.filter((other) => other.id !== entry.id).map((other) => {
    const copy = COPY[other.id][locale];
    return `<a class="chip" href="${esc(other.routes[locale])}">${icon(other.icon)}${esc(copy.nav)}</a>`;
  }).join('');
  return `<section class="section" aria-labelledby="related-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="related-title">${esc(f.related)}</h2><p class="lede">${esc(f.relatedDeck)}</p></div>
        <ul class="ed-guides" data-reveal>${cards}</ul>
        <nav class="feature-others" aria-labelledby="others-title"><h3 id="others-title">${esc(f.others)}</h3>
          <div class="chips chips--trades">${others}<a class="chip" href="${esc(FEATURE_HUB.routes[locale])}">${icon('grid_view')}${esc(f.allFeatures)}</a></div>
        </nav>
      </div>
    </section>`;
}

/* Le héros d'une page : celui d'une page métier, centré, puis la vraie
 * capture posée sur l'horizon de l'accueil (globe.js l'allume). */
function heroVisual(copy, locale) {
  const f = FEAT[locale];
  const phone = copy.hero.phone;
  const frame = phone
    ? `<figure class="shot shot--phone feature-phone">${img(copy.hero.shot, locale, copy.hero.alt, { eager: true })}</figure>`
    : `<figure class="device device--desk">${img(copy.hero.shot, locale, copy.hero.alt, { eager: true })}</figure>`;
  return `<div class="hero-visual"${phone ? '' : ' data-tilt'}>
        <img class="hero-dome" src="/assets/site/art/horizon.webp" width="1536" height="624" alt="" aria-hidden="true" decoding="async">
        <div class="wrap stage${phone ? ' stage--phone' : ''}">${frame}</div>
        <p class="wrap demo-label">${esc(f.shotNote)} <button type="button" class="buyer-link" hidden data-zoom data-close-label="${decisions[locale].close}">${decisions[locale].zoom}</button></p>
      </div>`;
}

function hardware(locale) {
  const d = decisions[locale];
  const rows = [
    ['Windows · Chrome / Edge', 'USB / Bluetooth · '+d.bridge],
    ['Android · Chrome', 'Bluetooth / USB · '+d.bridge],
    ['Android POS', d.integrated],
    ['iPad · Safari', d.bridge, d.online],
  ];
  return `<section class="wrap buyer-article buyer-info"><h2>${d.tablet}</h2><p>${d.tabletAnswer} ${d.printing}</p>
    <div tabindex="0" role="region" aria-label="${d.printer}" class="equipment"><table>
    <thead><tr>${d.matrix.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([device,connection,offline])=>`<tr><th scope="row">${device}</th><td>${connection}</td>
      <td>${offline||d.check}</td><td>${d.check}</td><td>${d.check}</td></tr>`).join('')}</tbody></table></div>
    <p><a href="${WHATSAPP}?text=${encodeURIComponent(d.printerAsk)}" rel="noreferrer">${d.printer} · WhatsApp</a></p></section>`;
}
function useCases(entry, locale) {
  const related = {stock:['boutique','maison'],caisse:['epicerie'],orderpro:['restaurant']}[entry.id];
  const d = decisions[locale];
  return `<div class="wrap buyer-info">${related.map(id=>`<p><a href="${TRADES.find(t=>t.id===id).routes[locale]}#plan">${d.trades[id][0]}</a></p>`).join('')}
    <a href="${buyerRoutes.price[locale]}#${entry.plan}">${buyer[locale].compare}</a>
    ${entry.id==='stock' ? ` · <a href="${buyerRoutes.move[locale]}">${d.catalog}</a>`:''}</div>`;
}
function featureMain(entry, locale) {
  const copy = COPY[entry.id][locale];
  const f = FEAT[locale];
  const hubCopyLocale = hubCopy[locale];
  const price = prices[PLAN_INDEX[entry.plan]];
  const facts = copy.facts.map((fact) => `<li data-claim="${esc(fact.claim)}">${icon('check_circle')}<span>${esc(fact.text)}</span></li>`).join('');
  const rows = copy.sections.map((section, index) => {
    const points = section.points.map((point) => `<li data-claim="${esc(point.claim)}">${icon('check')}<span>${esc(pointText(copy, point))}</span></li>`).join('');
    const body = section.body.map((paragraph) => `<p class="muted">${esc(paragraph)}</p>`).join('');
    const shot = !section.shot ? ''
      : section.shot.phone
        ? `<figure class="shot shot--phone feature-phone">${img(section.shot.name, locale, section.shot.alt)}</figure>`
        : `<figure class="shot">${img(section.shot.name, locale, section.shot.alt)}</figure>`;
    const n = String(index + 1).padStart(2, '0');
    const kicker = locale === 'ar' ? `<bdi dir="ltr">${n}</bdi> · ${esc(section.kicker)}` : esc(`${n} · ${section.kicker}`);
    return `<article class="row${shot ? '' : ' row--text'}" id="${esc(section.id)}" aria-labelledby="${esc(section.id)}-title" data-reveal>
          <div class="row-copy"><p class="eyebrow">${kicker}</p><h2 class="subtitle" id="${esc(section.id)}-title">${esc(section.title)}</h2>${body}<ul class="points">${points}</ul></div>
          ${shot}
        </article>${['imprimantes','printers'].includes(section.id) ? hardware(locale) : ''}`;
  }).join('\n        ');

  return `<main id="feature" class="ed ed--feature" data-feature="${esc(entry.id)}">
    <section class="hero hero--trade feature-hero" aria-labelledby="hero-title">
      <div class="wrap">
        <div class="hero-copy">
          <p class="eyebrow">${esc(copy.eyebrow)}</p>
          <h1 class="display display--trade" id="hero-title">${esc(copy.h1[0])} <span class="accent-text">${esc(copy.h1[1])}</span></h1>
          <p class="lede">${esc(copy.deck)}${entry.id==='stock' ? ` <a class="buyer-link" href="${buyerRoutes.price[locale]}#plus">Plus</a> · <a class="buyer-link" href="${buyerRoutes.price[locale]}#pro">Pro</a>` : ''}</p>
          <div class="hero-actions">${ctaButtons(locale, entry.plan, copy.plan.demo)}</div>
          <p class="hero-note">${f.planLine(esc(planName(entry.plan)), money(price.monthly, locale))}</p>
        </div>
      </div>
      ${heroVisual(copy, locale)}
    </section>

    <section class="section feature-facts-band" aria-labelledby="facts-title">
      <div class="wrap"><h2 id="facts-title" class="visually-hidden">${esc(f.essentials)}</h2><ul class="feature-facts" data-reveal>${facts}</ul></div>
    </section>

    <section class="section feature-rows" aria-label="${esc(copy.nav)}">
      <div class="wrap rows">
        ${rows}
      </div>
    </section>

    ${useCases(entry, locale)}
    ${planBox(entry, copy, locale)}
    ${faqSection(copy, locale)}
    ${furtherReading(entry, locale)}
    ${trialCta(locale, { title: f.ctaTitle, body: f.ctaBody, actions: ctaButtons(locale, entry.plan, copy.plan.demo) })}
  </main>`;
}

/* Sur le hub, chaque carte est une carte métier de l'accueil : l'emblème
 * dessiné (tools/site-emblems.mjs) dans la vignette, puis le nom, le texte et
 * le plan. Les captures du vrai produit restent en tête de chaque page. */
const CARD_EMBLEM = Object.freeze({ caisse: 'caisse', stock: 'catalogue', orderpro: 'orderpro' });

function hubMain(locale) {
  const copy = hubCopy[locale];
  const f = FEAT[locale];
  const p = pricingCopy[locale];
  /* Dix cartes, un seul abonnement (propriétaire, 14 déc. 2026) : chaque
   * carte dit le plan qui l'inclut, sans prix par carte, pour ne pas laisser
   * croire qu'une fonction se paie à part. */
  const inPlan = (plan) => (plan === 'any' ? copy.includedAny.replace('{plan}', `Kiwi ${planName('basic')}`) : copy.included.replace('{plan}', `Kiwi ${planName(plan)}`));
  const card = ({ href, attrs, art, ic, title, summary, plan, go }) => `<li class="feature-card"><a class="trade-card" href="${esc(href)}"${attrs}>`
    + `<span class="thumb" aria-hidden="true">${emblem(art, locale, null, 'fx--thumb')}</span>`
    + `<span class="card-body"><span class="card-title"><span class="badge">${icon(ic)}</span><h3>${esc(title)}</h3></span>`
    + `<span class="feature-card-summary">${esc(summary)}</span>`
    + `<span class="feature-card-foot"><span class="feature-card-plan">${esc(inPlan(plan))}</span>`
    + `<span class="go">${esc(go)} ${icon('arrow_forward')}</span></span></span></a></li>`;
  const cards = HUB_CARDS.map((id) => {
    const page = FEATURE_PAGES.find((entry) => entry.id === id);
    if (page) {
      const c = COPY[id][locale];
      return card({ href: page.routes[locale], attrs: ` data-feature-link="${esc(id)}"`, art: CARD_EMBLEM[id], ic: page.icon, title: c.nav, summary: c.card, plan: page.plan, go: copy.read });
    }
    const entry = FEATURE_MORE.find((e) => e.id === id);
    const trade = TRADES.find((t) => t.id === entry.trade);
    const proof = entry.landingClaim ? ` data-landing-claim="${esc(entry.landingClaim)}"` : ` data-site-claim="${esc(entry.siteClaim)}"`;
    const [title, summary] = copy.cards[id];
    return card({ href: trade.routes[locale], attrs: proof, art: entry.emblem, ic: entry.icon, title, summary, plan: entry.plan, go: copy.readMore });
  }).join('');
  const plans = ['basic', 'plus', 'pro', 'ultra'].map((plan) => {
    const price = prices[PLAN_INDEX[plan]];
    /* Un plan cliqué ouvre les tarifs, sa carte allumée jusqu'au premier geste (assets/site/site.js). */
    return `<li data-plan="${plan}"><a href="/${locale}/?plan=${plan}#pricing" data-plan-link="${plan}"><strong>Kiwi ${esc(planName(plan))}</strong><span>${num(money(price.monthly, locale), locale)} ${esc(buyer[locale].tax)}${esc(p.monthlySuffix)}</span></a></li>`;
  }).join('');
  return `<main id="feature" class="ed ed--features">
    <section class="hero hero--trade feature-hero feature-hero--hub" aria-labelledby="hero-title">
      <div class="wrap">
        <div class="hero-copy">
          <p class="eyebrow">${esc(copy.eyebrow)}</p>
          <h1 class="display display--trade" id="hero-title">${esc(copy.h1[0])} <span class="accent-text">${esc(copy.h1[1])}</span></h1>
          <p class="lede">${esc(copy.deck)}</p>
          <div class="hero-actions">${ctaButtons(locale, 'basic', copy.demo)}</div>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="pages-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="pages-title">${esc(copy.pagesTitle)}</h2><p class="lede">${esc(copy.pagesDeck)}</p></div>
        <ul class="feature-cards" data-reveal>${cards}</ul>
      </div>
    </section>

    <section class="section" aria-labelledby="plans-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="plans-title">${esc(copy.plansTitle)}</h2><p class="lede">${esc(copy.plansDeck)}</p></div>
        <ul class="feature-plan-list" data-reveal>${plans}</ul>
        <div class="hero-actions feature-plans-link">${arrowButton(`/${locale}/#pricing`, copy.plansLink, 'button--ghost')}</div>
      </div>
    </section>

    ${trialCta(locale, { title: f.ctaTitle, body: f.ctaBody, actions: ctaButtons(locale, 'basic', copy.demo) })}
  </main>`;
}

const organization = (locale) => ({
  '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Kiwi', url: absolute(`/${locale}/`),
  logo: { '@type': 'ImageObject', url: absolute('/images/kiwi-logo.svg') },
  description: FEAT[locale].orgDescription, ...COMPANY,
});

function structuredData(entry, locale) {
  const ui = UI[locale];
  const meta = entry.pages[locale];
  const url = absolute(entry.routes[locale]);
  const hub = hubCopy[locale];
  if (entry.id === 'hub') {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage', '@id': `${url}#collection`, url, name: meta.ogTitle, description: meta.description,
          inLanguage: ui.language, isPartOf: { '@id': `${SITE}/#organization` }, publisher: { '@id': `${SITE}/#organization` },
          datePublished: FEATURES_PUBLISHED, dateModified: FEATURES_MODIFIED,
          mainEntity: {
            '@type': 'ItemList', numberOfItems: HUB_CARDS.length, itemListOrder: 'https://schema.org/ItemListOrderAscending',
            itemListElement: HUB_CARDS.map((id, index) => {
              const page = FEATURE_PAGES.find((p) => p.id === id);
              const more = FEATURE_MORE.find((e) => e.id === id);
              const route = page ? page.routes[locale] : TRADES.find((t) => t.id === more.trade).routes[locale];
              const [name, description] = page ? [COPY[id][locale].nav, COPY[id][locale].card] : hub.cards[id];
              return { '@type': 'ListItem', position: index + 1, url: absolute(route), name, description };
            }),
          },
        },
        organization(locale),
        { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: [
          { '@type': 'ListItem', position: 1, name: ui.home, item: absolute(`/${locale}/`) },
          { '@type': 'ListItem', position: 2, name: hub.nav },
        ] },
      ],
    };
  }
  const copy = COPY[entry.id][locale];
  const price = prices[PLAN_INDEX[entry.plan]];
  const featureList = [...new Set([...claimsOf(copy).values()])];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage', '@id': `${url}#webpage`, url, name: meta.ogTitle, description: meta.description,
        inLanguage: ui.language, datePublished: FEATURES_PUBLISHED, dateModified: FEATURES_MODIFIED,
        isPartOf: { '@id': `${absolute(FEATURE_HUB.routes[locale])}#collection` },
        primaryImageOfPage: { '@type': 'ImageObject', url: absolute('/' + meta.image), width: 1200, height: 630 },
        about: { '@id': `${SITE}/#software` }, breadcrumb: { '@id': `${url}#breadcrumb` },
        publisher: { '@id': `${SITE}/#organization` },
      },
      {
        '@type': 'SoftwareApplication', '@id': `${SITE}/#software`, name: `Kiwi · ${copy.nav}`,
        applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url, inLanguage: ui.language,
        description: meta.description, featureList, publisher: { '@id': `${SITE}/#organization` },
        offers: {
          '@type': 'Offer', name: `Kiwi ${planName(entry.plan)}`, price: String(price.monthly), priceCurrency: 'MAD',
          url: absolute(signupHref(entry.plan)), category: 'subscription', availability: 'https://schema.org/InStock',
          priceSpecification: { '@type': 'UnitPriceSpecification', price: String(price.monthly), priceCurrency: 'MAD', billingDuration: 'P1M', valueAddedTaxIncluded: false, unitCode: 'MON', referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' } },
          eligibleRegion: { '@type': 'Country', name: 'Morocco' },
        },
      },
      organization(locale),
      {
        '@type': 'FAQPage', '@id': `${url}#faq`, inLanguage: ui.language,
        mainEntity: copy.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
      },
      { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: [
        { '@type': 'ListItem', position: 1, name: ui.home, item: absolute(`/${locale}/`) },
        { '@type': 'ListItem', position: 2, name: hub.nav, item: absolute(FEATURE_HUB.routes[locale]) },
        { '@type': 'ListItem', position: 3, name: copy.nav },
      ] },
    ],
  };
}

function renderPage(entry, locale) {
  const ui = UI[locale];
  const meta = entry.pages[locale];
  const url = absolute(entry.routes[locale]);
  const main = entry.id === 'hub' ? hubMain(locale) : featureMain(entry, locale);
  return `<!doctype html>
<html lang="${locale}" dir="${ui.dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(meta.title)}</title>
  <meta name="description" content="${esc(meta.description)}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${esc(url)}">
${alternateLinks(entry.routes, FEATURE_LOCALES)}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Kiwi">
  <meta property="og:locale" content="${ui.ogLocale}">
  <meta property="og:title" content="${esc(meta.ogTitle)}">
  <meta property="og:description" content="${esc(meta.ogDescription)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${esc(absolute('/' + meta.image))}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:alt" content="${esc(meta.imageAlt)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(meta.ogTitle)}">
  <meta name="twitter:description" content="${esc(meta.ogDescription)}">
  <meta name="twitter:image" content="${esc(absolute('/' + meta.image))}">
  <meta name="twitter:image:alt" content="${esc(meta.imageAlt)}">
  ${subpageStyles()}
  <script type="application/ld+json">${json(structuredData(entry, locale))}</script>
</head>
<body${entry.id === 'orderpro' ? ' data-trade="restaurant"' : ''}>
  ${AURA}
  ${subpageHeader(locale, entry.routes, 'features', 'feature', entry.plan, entry.id === 'orderpro' ? 'restaurant' : '')}
  ${main}
  ${subpageFooter(locale)}
  ${subpageScripts()}
</body>
</html>
`;
}

function validate() {
  if (FEATURE_LOCALES.join(',') !== 'fr,en,ar') throw new Error('les pages Fonctionnalités sont en fr, en et ar');
  const routes = new Set();
  for (const entry of [FEATURE_HUB, ...FEATURE_PAGES]) {
    for (const locale of FEATURE_LOCALES) {
      const route = entry.routes[locale];
      if (!route || !route.startsWith(`/${locale}/`) || !route.endsWith('/')) throw new Error(`${entry.id}/${locale}: adresse invalide ${route}`);
      if (routes.has(route)) throw new Error(`adresse en double : ${route}`);
      routes.add(route);
      if (entry.id !== 'hub' && !route.startsWith(FEATURE_HUB.routes[locale])) throw new Error(`${entry.id}/${locale}: la page doit vivre sous le hub`);
      const meta = entry.pages[locale];
      for (const field of ['title', 'description', 'ogTitle', 'ogDescription', 'image', 'imageAlt']) {
        if (typeof meta[field] !== 'string' || !meta[field].trim()) throw new Error(`${entry.id}/${locale}: ${field} manquant`);
      }
      if (!fs.existsSync(path.join(ROOT, meta.image))) throw new Error(`${entry.id}/${locale}: image de partage manquante ${meta.image} (node tools/capture-feature-shots.mjs --og)`);
    }
    if (entry.id !== 'hub') {
      if (!(entry.plan in PLAN_INDEX) || !PLAN_LADDER[entry.id]?.includes(entry.plan)) throw new Error(`${entry.id}: plan inconnu ou absent de l'échelle`);
      for (const locale of FEATURE_LOCALES) {
        const copy = COPY[entry.id][locale];
        const ids = copy.facts.map((f) => f.claim).concat(copy.sections.flatMap((s) => s.points.map((p) => p.claim)));
        const en = COPY[entry.id].fr;
        const frIds = en.facts.map((f) => f.claim).concat(en.sections.flatMap((s) => s.points.map((p) => p.claim)));
        if (ids.join() !== frIds.join()) throw new Error(`${entry.id}/${locale}: les promesses ne suivent pas le français`);
        if (copy.faq.length !== en.faq.length) throw new Error(`${entry.id}/${locale}: la FAQ n'a pas autant de questions que le français`);
      }
    }
  }
}

function listPublished() {
  const found = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, item.name);
      if (item.isDirectory()) walk(file);
      else if (item.name === 'index.html') found.push(file);
    }
  };
  for (const locale of FEATURE_LOCALES) walk(path.join(ROOT, decodeURI(FEATURE_HUB.routes[locale]).slice(1)));
  return found;
}

/* Rend chaque page sans rien écrire : tools/features-pages-test.mjs vérifie ce
 * rendu, et le mode --check vérifie que le disque est ce rendu. */
export function renderFeatureSite() {
  validate();
  const pages = [];
  for (const entry of [FEATURE_HUB, ...FEATURE_PAGES]) {
    for (const locale of FEATURE_LOCALES) pages.push({ entry, locale, file: outputPath(entry.routes[locale]), html: renderPage(entry, locale) });
  }
  return pages;
}

function main() {
  const drift = [];
  const expected = new Set();
  for (const page of renderFeatureSite()) {
    expected.add(page.file);
    writeOrCheck(page.file, page.html, drift, CHECK);
  }
  const stray = listPublished().filter((file) => !expected.has(file));
  if (stray.length) {
    console.error('pages publiées absentes du manifeste :');
    stray.forEach((file) => console.error('  ' + path.relative(ROOT, file)));
    process.exit(1);
  }
  if (drift.length) {
    console.error('pages Fonctionnalités en retard sur leur source :');
    drift.forEach((file) => console.error('  ' + file));
    console.error('lancer : node tools/build-features.mjs');
    process.exit(1);
  }
  if (CHECK) console.log(`  ✓ ${expected.size} pages Fonctionnalités conformes à leur source`);
}

if (process.argv[1] && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
