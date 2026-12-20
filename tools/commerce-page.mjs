/* La page Kiwi Commerce : une seule page pour le site web et les cinq autres
 * services (propriétaire, 20 déc. 2026 : « one kiwi commerce », pas une page par
 * service), puis un formulaire qui prend un vrai rendez-vous téléphonique.
 *
 * Les textes vivent dans content/site/commerce-page.mjs, un par ligne, dans les
 * trois langues ; `t()` refuse une phrase inconnue, donc rien ne sort à moitié
 * traduit. La feuille et le script de la page (assets/site/commerce.css et
 * commerce.js) ne sont chargés qu'ici. Les animations sont dans ces deux
 * fichiers : sans script, tout s'affiche, immobile. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { imageSize } from './image-size.mjs';
import { TEXT, CHAT_ANSWER } from '../content/site/commerce-page.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIR = '/assets/site/commerce/';
const LOCALES = ['fr', 'en', 'ar'];

/* L'empreinte du fichier suit son adresse : une image refaite s'affiche tout de suite. */
const seen = new Map();
export function hashed(src) {
  if (!seen.has(src)) seen.set(src, createHash('sha256').update(fs.readFileSync(path.join(ROOT, src))).digest('hex').slice(0, 8));
  return `${src}?v=${seen.get(src)}`;
}

const plain = (s) => s.replace(/[\u00a0\u202f]/g, ' ');
const table = new Map(TEXT.map((row) => [plain(row[0]), row]));

/* Les services, dans l'ordre du discours : le site d'abord. La clé est celle du
 * formulaire (`svc`) et de l'ancre. */
const PANELS = [
  { id: 'site', tone: 'night', title: 'Site web', kind: 'Création de site e-commerce au Maroc', say: 'Un site dessiné pour votre marque. Vos clients commandent et paient à la livraison.', list: ['UX/UI design', 'Site e-commerce', 'Hébergement', 'Stock relié à Kiwi', 'Livraison Ozon Express'], price: 'Pack de base, sans abonnement' },
  { id: 'branding', tone: 'bone', title: 'Branding', kind: 'Agence de branding au Maroc', say: 'Une identité complète, pensée pour durer. La même marque sur votre site, vos sacs et votre vitrine.', list: ['Naming', 'Direction artistique', 'Identité visuelle', 'Tone of voice'] },
  { id: 'content', tone: 'night', title: 'Content', kind: 'Photo, vidéo et copywriting', say: 'Des photos qui donnent envie d’acheter, et des textes qu’on comprend du premier coup.', list: ['Shooting produit', 'Photos de campagne', 'Vidéo', 'Copywriting'] },
  { id: 'seo', tone: 'bone', title: 'SEO', kind: 'Agence SEO au Maroc, Google et Google Maps', say: 'Vos clients cherchent déjà ce que vous vendez. Nous préparons votre site et votre fiche pour ces recherches.', list: ['Audit technique', 'Mots-clés et pages', 'Google Maps', 'Suivi des positions'], note: 'Exemple de recherche. Personne ne peut garantir la première place.' },
  { id: 'geo', tone: 'night', title: 'GEO', kind: 'Generative Engine Optimization', say: 'Vos clients demandent à ChatGPT où acheter. Nous donnons aux IA de bonnes raisons de vous citer.', list: ['Audit de votre présence dans les IA', 'Pages qui répondent aux questions', 'Fiche Google complète', 'Un test chaque mois'], note: 'Exemple. Personne ne peut garantir une place dans une réponse d’IA.' },
  { id: 'ads', tone: 'bone', title: 'Ads', kind: 'Agence Meta Ads et Google Ads', say: 'Vos publicités amènent des clients sur votre site ou sur WhatsApp. Vous fixez le budget.', list: ['Meta Ads : Instagram et Facebook', 'Google Ads', 'Visuels et textes des publicités', 'Un rapport simple'], note: 'Exemple de campagne, avec les produits de Vogue Home.' },
];

const DASH = [
  ['home', 'Votre journée', 'Les ventes du magasin et du site, ensemble, en direct.', 'Tableau de bord Kiwi : les ventes du jour'],
  ['money', 'Où va votre argent', 'Ce qui est entré, ce qui est sorti, ce qui vous reste.', 'Rapport Kiwi : où est passé l’argent des ventes'],
  ['spend', 'Vos dépenses', 'Loyer, salaires, factures. Kiwi fait l’addition.', 'Page Dépenses de Kiwi, avec les charges fixes'],
  ['shop', 'Votre boutique en ligne', 'Les commandes arrivent, les colis partent, vous suivez chaque livraison.', 'Page Boutique en ligne de Kiwi'],
];

const FACTS = [
  ['commerce.catalog', 'Un seul stock', 'Une pièce vendue au magasin s’affiche épuisée sur le site.'],
  ['commerce.confirm', 'Les commandes sur la caisse', 'Vous appelez le client, vous confirmez, c’est tout.'],
  ['commerce.ozon', 'Le colis part tout seul', 'Ozon Express est déjà relié à Kiwi.'],
];

const PIECES = { site: ['language', 'Le site'], till: ['point_of_sale', 'La caisse'], dash: ['dashboard', 'Le tableau de bord'], ozon: ['local_shipping', 'Ozon Express'], couriers: ['two_wheeler', 'Vos livreurs'] };
const WHO = [
  ['storefront', 'Un magasin avec la caisse Kiwi', 'Le magasin et le site vendent le même stock.', ['site', 'till', 'dash', 'ozon'], 'commerce.stock'],
  ['inventory_2', 'Un magasin sans la caisse Kiwi', 'Vous gérez le stock dans le tableau de bord, le site le suit.', ['site', 'dash', 'ozon']],
  ['smartphone', 'Vous vendez seulement en ligne', 'Pas besoin de magasin. Vous gérez tout depuis votre téléphone.', ['site', 'dash', 'ozon']],
  ['restaurant', 'Un restaurant avec ses livreurs', 'Les clients commandent sur votre site. Pas de commission de plateforme.', ['site', 'till', 'dash', 'couriers']],
];

export function commercePage(locale, h) {
  const { esc, icon, arrowButton, emblem, wa, faqBlock, signup, copy, from } = h;
  const at = LOCALES.indexOf(locale);
  const text = (key) => {
    const row = table.get(key);
    if (!row || !row[at]) throw new Error(`Kiwi Commerce : texte manquant (${locale}) « ${key} »`);
    /* En français, « ? » et « : » ne passent jamais seuls à la ligne. */
    return locale === 'fr' ? row[at].replace(/ ([?!:;])/g, '\u00a0$1') : row[at];
  };
  const t = (key) => esc(text(key));
  const pic = (name, { alt = '', cls = '', size } = {}) => {
    const [w, hgt] = size || imageSize(path.join(ROOT, DIR, name));
    return `<img${cls ? ` class="${cls}"` : ''} src="${hashed(DIR + name)}" width="${w}" height="${hgt}" alt="${alt ? t(alt) : ''}"${alt ? '' : ' aria-hidden="true"'} loading="lazy" decoding="async">`;
  };
  const book = (label, cls = '', svc = '') => arrowButton('#reserver', text(label), cls, svc ? ` data-book="${svc}"` : '');
  const whatsapp = (label) => `<a class="k-link" href="${esc(wa(copy.askMessage))}" target="_blank" rel="noreferrer">${t(label)}</a>`;
  const film = (name, size, label, extra = '') => `<video data-film${extra} src="${hashed(`${DIR}${name}.mp4`)}" poster="${hashed(`${DIR}${name}.webp`)}" width="${size[0]}" height="${size[1]}" muted loop playsinline preload="none" aria-label="${t(label)}"></video>`;

  /* ── Les six démonstrations ── */
  const answer = CHAT_ANSWER[locale];
  const words = (s) => s.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' ');
  const pin = `<span class="g-pin">${icon('location_on')}</span>`;
  const who = `<span>VH</span><p><b>voguehome</b>${t('Sponsorisé')}</p>`;
  const shopAd = (img, name, price) => `<span><u>${pic(img)}</u><b>${t(name)}</b>${t(price)}</span>`;
  const story = (cls, set, line, sub) => `<div class="s ${cls}"><div class="s-set">${set}</div><p class="s-line">${line}</p><p class="s-sub">${t(sub)}</p></div>`;
  const VIEW = {
    site: () => `<div class="k-vis k-site">
            <div class="k-win"><div class="k-bar" aria-hidden="true"><span></span><span></span><span></span></div>${film('vogue-d', [1080, 676], 'Film du site Vogue Home : on parcourt la collection, puis on choisit une pièce', ' data-order="8"')}</div>
            <div class="k-phone k-phone--shop">${film('vogue-m', [390, 844], 'Film du site Vogue Home sur téléphone')}</div>
            <div class="k-notif" role="img" aria-label="${t('Nouvelle commande, sur votre caisse et sur votre téléphone')}">${pic('kiwi-app.png', { size: [64, 64] })}<div><p><b>${t('Nouvelle commande')}</b><small>${t('maintenant')}</small></p><p>${t('Bonbonnière Perroquet, 450 MAD')}</p><p class="k-where"><span>${icon('point_of_sale')}${t('Sur votre caisse')}</span><span>${icon('smartphone')}${t('Sur votre téléphone')}</span></p></div></div>
          </div>`,
    branding: () => `<div class="k-vis k-board" data-live role="img" aria-label="${t('L’identité d’Athletica Wear : image de campagne, typographies et couleurs')}"><div class="k-hero-shot">${pic('ath-hero.webp')}</div><div class="k-word">${pic('logo-w.webp')}</div><div class="k-type">${pic('ath-type.webp')}</div><div class="k-pal"><span></span><span></span><span></span><span></span></div></div>`,
    content: () => `<div class="k-vis k-vis--content" data-live>${[['sea.webp', 'Photo de campagne Athletica Wear face à la mer'], ['pichet.webp', 'Photo produit Vogue Home : un pichet isotherme blanc au soleil'], ['mab-look.webp', 'Deux tenues Mabs Outfitters']].map(([img, alt]) => `<span class="v-ph">${pic(img, { alt })}</span>`).join('')}</div>`,
    seo: () => `<div class="k-vis k-goo-vis"><div class="k-goo" data-play role="img" aria-label="${t('Exemple : votre boutique dans une recherche Google')}">
            <div class="g-top">${pic('google.svg', { size: [74, 24] })}<div class="g-bar"><span class="g-typed" data-type>${t('boutique vêtements femme tanger')}</span>${icon('mic')}${icon('photo_camera')}${icon('search')}</div></div>
            <div class="g-tabs"><b>${t('Tous')}</b>${['Maps', 'Images', 'Shopping', 'Vidéos'].map((x) => `<span>${t(x)}</span>`).join('')}</div>
            <div class="g-body">
              <div class="g-in g-local"><h3>${t('Lieux')}</h3><div class="g-map"><svg viewBox="0 0 320 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="320" height="190" fill="#E9EEF0"/><path d="M0 0H320V34C250 52 190 22 120 40 70 52 30 42 0 50Z" fill="#AADAFF"/><path d="M196 120h60v44h-60z" fill="#C5E8C8"/><path d="M34 74h40v28H34z" fill="#C5E8C8"/><g stroke="#fff" fill="none" stroke-linecap="round"><path stroke-width="9" d="M-10 84C70 70 130 104 330 66"/><path stroke-width="7" d="M96 40C110 90 92 140 120 200M214 34C204 90 236 130 224 200"/><path stroke-width="4" d="M-10 130H330M-10 162C90 150 200 176 330 156M40 60V200M160 50V200M280 60V200"/></g><path stroke="#F6D77A" stroke-width="5" fill="none" d="M-10 112C80 120 200 92 330 108"/></svg><span class="g-pin g-pin--you">${icon('location_on')}</span>${pin}${pin}</div>
                <div class="g-place"><div><b>${t('Votre boutique')}</b><p>${t('Boutique de vêtements · Tanger')}</p><p><span class="g-open">${t('Ouvert')}</span> ${t('· Ferme à 21:00')}</p></div>${pic('mab-seo.webp')}<span class="g-round">${icon('call')}</span><span class="g-round">${icon('navigation')}</span></div></div>
              <div class="g-in g-hit"><div class="g-site"><span>${t('V')}</span><p>${t('Votre boutique')}<small>${t('https://votre-boutique.ma')}</small></p></div><h3>${t('Votre boutique à Tanger · Nouvelle collection')}</h3><p>${t('Robes, manteaux et ensembles, en magasin et en ligne. Paiement à la livraison partout au Maroc.')}</p><p class="g-links">${['Nouveautés', 'Robes', 'Livraison', 'Nous trouver'].map((x) => `<span>${t(x)}</span>`).join('')}</p></div>
              <div class="g-in g-ghost" aria-hidden="true"><span></span><span></span><span></span></div>
            </div></div></div>`,
    geo: () => `<div class="k-vis k-gpt-vis"><div class="k-gpt" data-play role="img" aria-label="${t('Exemple : ChatGPT cite votre boutique dans sa réponse')}">
            <div class="c-top"><b>ChatGPT</b>${icon('keyboard_arrow_down')}<span></span>${icon('share')}${icon('more_horiz')}</div>
            <div class="c-body"><p class="c-me">${t('Où acheter de la belle vaisselle à Tanger ?')}</p><div class="c-ai"><span class="c-mark">${pic('chatgpt.svg', { size: [24, 24] })}</span><div><p class="c-say">${words(answer[0])} <span><mark>${esc(answer[1])}</mark></span><span>.</span> ${words(answer[2])}</p><div class="c-cards">${[['zell.webp', 'Tasses en porcelaine'], ['glass.webp', 'Verres en cristal'], ['tea.webp', 'Théières']].map(([img, name]) => `<span>${pic(img)}${t(name)}</span>`).join('')}</div><p class="c-src"><span>${t('V')}</span>${t('votre-boutique.ma')}</p></div></div></div>
            <div class="c-ask">${icon('add')}<span>${t('Poser une question')}</span>${icon('mic')}<b>${icon('arrow_upward')}</b></div></div></div>`,
    ads: () => `<div class="k-vis k-ads" role="img" aria-label="${t('Exemple d’une campagne Vogue Home : story Instagram, publication et Google Shopping')}">
            <div class="a-story" data-story><div class="s-all">${story('s1 is-on', pic('set-ruban.webp', { cls: 's-photo' }), t('Le ruban est déjà mis.'), 'Coffret Senteur, 4 pièces, 690 MAD')}${story('s2', ['s-glow', 's-sh', 's-p'].map((cls) => pic('ad-vase.webp', { cls })).join(''), t('Même sans fleurs.'), 'Vase Galet, 680 MAD')}${story('s3', `${pic('set-the.webp', { cls: 's-photo' })}<span class="s-steam"></span><span class="s-steam"></span><span class="s-steam"></span>`, `${t('L’heure')}<br>${t('du thé.')}`, 'Verre Arlequin, 290 MAD')}</div><div class="a-prog"><span></span><span></span><span></span></div><div class="a-who">${who}</div><div class="a-cta">${t('Commander')}</div></div>
            <div class="a-side"><div class="a-post"><div class="a-who">${who}${icon('more_horiz')}</div><div class="a-pic x-mas"><p>${t('Noël est prêt.')}</p>${pic('set-noel.webp')}<div class="x-snow">${'<span></span>'.repeat(22)}</div></div><div class="a-bar"><span>${t('Voir la collection')}</span>${icon('chevron_right', locale === 'ar' ? 'flip' : '')}</div></div>
              <div class="a-shop"><p>${pic('google.svg', { size: [74, 24] })}<span>${t('Annonces')}</span></p><div>${shopAd('tea.webp', 'Théière Céleste', '630 MAD')}${shopAd('glass.webp', 'Verre Arlequin', '290 MAD')}${shopAd('leaf.webp', 'Feuille dorée', '190 MAD')}</div></div></div>
          </div>`,
  };
  const panels = PANELS.map((p) => `<span class="k-anchor" id="${p.id}"></span><article class="k-panel k-panel--${p.tone}" aria-labelledby="${p.id}-title">
          <div class="k-text"><h2 id="${p.id}-title"><b>${t(p.title)}</b><span>${t(p.kind)}</span></h2><p class="k-say">${t(p.say)}</p><ul class="k-list">${p.list.map((x) => `<li>${t(x)}</li>`).join('')}</ul><div class="k-foot">${book('Réserver un appel', p.tone === 'night' ? 'button--mint' : '', p.id)}<span>${t(p.price || 'Sur devis')}</span></div>${p.note ? `<p class="k-note">${t(p.note)}</p>` : ''}</div>
          ${VIEW[p.id]()}
        </article>`).join('\n        ');

  /* ── Le tableau de bord : quatre vraies pages, une boutique inventée ── */
  const dashList = DASH.map(([, title, line], i) => `<li${i ? '' : ' class="is-on"'}><button type="button" data-dash-go="${i}"><b>${t(title)}</b><span>${t(line)}</span></button></li>`).join('');
  const dashTrack = DASH.map(([name, , , alt]) => `<picture><source media="(max-width: 767px)" srcset="${hashed(`${DIR}dash-m-${name}-${locale}.webp`)}" width="780" height="1688">${pic(`dash-${name}-${locale}.webp`, { alt })}</picture>`).join('');
  const dashCard = (name, on, alt) => `<img class="d-card d-card--${name}" data-on="${on}" src="${hashed(`${DIR}dash-${name}-${locale}.webp`)}" width="${imageSize(path.join(ROOT, DIR, `dash-${name}-${locale}.webp`))[0]}" height="${imageSize(path.join(ROOT, DIR, `dash-${name}-${locale}.webp`))[1]}" alt="${t(alt)}" loading="lazy" decoding="async">`;

  const whoRows = WHO.map(([ic, title, line, pieces, claim]) => `<li><span class="w-ic">${icon(ic)}</span><div><h3>${t(title)}</h3><p${claim ? ` data-claim="${claim}"` : ''}>${t(line)}</p></div><ul class="w-with">${pieces.map((p) => `<li>${icon(PIECES[p][0])}<span>${t(PIECES[p][1])}</span></li>`).join('')}</ul></li>`).join('');

  const offer = (claim, show, title, line) => `<article class="o-tile" data-offer data-claim="${claim}"><div class="o-show" aria-hidden="true">${show}</div><h3>${t(title)}</h3><p>${t(line)}</p></article>`;
  const retail = (name) => `<span><img src="/assets/retail-photos/${name}.webp" width="128" height="128" alt="" aria-hidden="true" loading="lazy" decoding="async"></span>`;

  /* ── Le formulaire : POST /api/demo-request (assets/site/commerce.js) ── */
  const choices = (type, name, list) => `<div class="k-chips">${list.map(([value, label]) => `<label><input type="${type}" name="${name}" value="${value}"><span>${t(label)}</span></label>`).join('')}</div>`;
  const field = (name, label, error, attrs) => `<label><span>${t(label)}</span><input name="${name}" required aria-describedby="k-err-${name}" ${attrs}><small class="k-err" id="k-err-${name}" data-err="${name}" hidden>${t(error)}</small></label>`;

  return `<main id="main">
    <section class="hero hero--trade hero--commerce" aria-labelledby="hero-title">
      <div class="wrap commerce-hero">
        <div class="hero-copy">
          <p class="eyebrow">${t('Création de site e-commerce au Maroc')}</p>
          <h1 class="display display--trade" id="hero-title"><span class="l">${t('Votre boutique en ligne,')}</span> <span class="l">${t('reliée à votre stock.')}</span></h1>
          <p class="lede">${t('Nous créons et hébergeons votre site. Il vend le même stock que votre magasin, et chaque commande arrive sur votre caisse et sur votre téléphone. Nous faisons aussi votre branding, vos photos et vos publicités.')}</p>
          <div class="hero-actions k-acts">${book('Réserver un appel', 'button--mint')}${whatsapp('Écrire sur WhatsApp')}</div>
          <p class="hero-note">${t('Le site : un forfait unique, sans abonnement et sans commission sur vos ventes.')}</p>
        </div>
        <div class="commerce-stage commerce-stage--hero">${emblem('vitrine', locale, copy.heroAlt, 'fx--stage')}</div>
      </div>
    </section>

    <section class="section k-first" aria-label="${t('Nos services')}">
      <div class="wrap"><div class="k-stack">
        ${panels}
      </div></div>
    </section>

    <section class="section k-dash" data-dash aria-labelledby="dash-title">
      <div class="d-top"><div class="section-head"><h2 class="title" id="dash-title">${t('Votre site vend, Kiwi tient les comptes.')}</h2><p class="lede">${t('Chaque site est livré avec le tableau de bord Kiwi.')}</p></div></div>
      <div class="d-pin"><div class="d-stage">
        <div class="d-side"><ol class="d-list">${dashList}</ol><p class="d-note">${t('Boutique d’exemple, chiffres inventés.')}</p></div>
        <div class="d-view"><div class="d-frame"><div class="d-track">${dashTrack}</div></div>${dashCard('fixed', 2, 'Charges fixes : loyer, électricité, comptable, internet, assurance, personnel')}${dashCard('track', 3, 'Suivi des colis : à ramasser, en route, livrés, payés')}</div>
      </div></div>
      <div class="wrap k-kiwi"><ul class="k-kiwi-grid">${FACTS.map(([claim, title, line]) => `<li data-claim="${claim}"><b>${t(title)}</b>${t(line)}</li>`).join('')}</ul></div>
    </section>

    <section class="section k-who" aria-labelledby="who-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="who-title">${t('Avec ou sans magasin.')}</h2><p class="lede">${t('Vous prenez seulement ce qu’il vous faut.')}</p></div>
        <ul class="w-list" data-live>${whoRows}</ul>
      </div>
    </section>

    <section class="section k-more" aria-labelledby="more-title">
      <div class="wrap">
        <div class="section-head"><h2 class="title" id="more-title">${t('De quoi vendre plus.')}</h2><p class="lede" data-claim="commerce.settings">${t('Vous réglez vos offres vous-même, dans le tableau de bord.')}</p></div>
        <div class="o-tiles">
          ${offer('commerce.coupons', `<div class="o-field"><span class="o-code">NOUR10</span><span class="o-ok">${icon('check')}</span></div><div class="o-cut"><s>${t('450 MAD')}</s><b>${t('405 MAD')}</b></div>`, 'Codes promo', 'Vos propres codes, pour Instagram ou pour vos bons clients.')}
          ${offer('commerce.bundles', `<div class="o-pair">${retail('pull')}${retail('echarpe')}<b class="o-badge">${t('-10 %')}</b></div>`, 'Packs de 2 ou 3 pièces', 'Le client prend deux pièces, le prix baisse tout seul.')}
          ${offer('commerce.shipping', `<div class="o-ship"><div class="o-road"><u></u>${icon('local_shipping')}</div><div class="o-line"><span>${t('Livraison')}</span><s>${t('35 MAD')}</s><b>${t('Offerte')}</b></div></div>`, 'Livraison offerte', 'Vous choisissez à partir de quel montant.')}
        </div>
      </div>
    </section>

    <section class="section" id="prix" aria-labelledby="price-title">
      <div class="wrap"><div class="k-price">
        <div class="k-price-a"><h2 id="price-title">${t('Le site : un forfait unique.')}</h2><p class="muted">${t('Vous payez la création. Pas d’abonnement, pas de commission sur vos ventes.')}</p><ul class="points">${['La création du site par l’équipe Kiwi', 'L’hébergement', 'Le stock relié et le tableau de bord', 'Le paiement à la livraison et les colis Ozon Express'].map((x) => `<li>${icon('check')}<span>${t(x)}</span></li>`).join('')}</ul><div class="k-acts">${book('Réserver un appel', 'button--mint', 'site')}</div></div>
        <div class="k-price-b"><h2>${t('Le reste : sur devis.')}</h2><p class="muted">${t('Branding, Content, SEO, GEO et Ads. Vous prenez un seul service ou plusieurs, et vous avez le prix avant de commencer.')}</p><p class="muted">${esc(text('Vous avez un magasin ? La caisse Kiwi s’ajoute dès {price} MAD par mois.').replace('{price}', from))} <a class="k-till" href="${esc(signup('basic'))}">${t('Essayer la caisse')}</a></p><div class="k-acts">${whatsapp('Demander un prix sur WhatsApp')}</div></div>
      </div></div>
    </section>

    <section class="section" aria-labelledby="book-title">
      <div class="wrap"><div class="k-book" id="reserver">
        <div><h2 id="book-title">${t('Parlons de votre commerce.')}</h2><ol class="k-steps">${[['Vous choisissez un moment', 'Nous vous rappelons à l’heure qui vous va.'], ['Nous regardons avant d’appeler', 'Votre commerce sur Google, sur Maps et sur ChatGPT.'], ['15 minutes au téléphone', 'Ce que nous avons vu, ce que nous ferions, et le prix. Gratuit.']].map(([b, line]) => `<li><b>${t(b)}</b>${t(line)}</li>`).join('')}</ol></div>
        <form class="k-form" data-form method="post" action="/api/demo-request" novalidate data-ask="${esc(copy.askMessage)}" data-sending="${t('Envoi en cours')}">
          <fieldset data-q="svc"><legend>${t('De quoi avez-vous besoin ?')}</legend>${choices('checkbox', 'svc', [['branding', 'Branding'], ['site', 'Site web'], ['content', 'Content'], ['seo', 'SEO'], ['geo', 'GEO'], ['ads', 'Ads'], ['à définir', 'Je ne sais pas encore']])}</fieldset>
          <div class="k-two">${field('firstName', 'Votre prénom', 'Écrivez votre prénom.', 'type="text" autocomplete="given-name" maxlength="60"')}${field('business', 'Votre commerce', 'Écrivez le nom de votre commerce.', 'type="text" autocomplete="organization" maxlength="80"')}</div>
          ${field('phone', 'Votre téléphone', 'Vérifiez votre numéro de téléphone.', 'type="tel" inputmode="tel" dir="ltr" autocomplete="tel" maxlength="24" placeholder="06 12 34 56 78"')}
          <fieldset data-q="when"><legend>${t('Quand vous appeler ?')}</legend>${choices('radio', 'day', [['today', 'Aujourd’hui'], ['tomorrow', 'Demain'], ['week', 'Cette semaine']])}${choices('radio', 'part', [['morning', 'Le matin'], ['afternoon', 'L’après-midi'], ['evening', 'Le soir']])}</fieldset>
          <label class="k-trap" aria-hidden="true">Website<input name="website" type="text" tabindex="-1" autocomplete="off"></label>
          <button class="button" type="submit"><span data-label>${t('Réserver mon appel')}</span> <span class="arrow" aria-hidden="true">${icon('north_east')}</span></button>
          <div class="k-fail" data-fail role="alert" hidden><p>${t('Votre demande n’est pas partie. Envoyez-la sur WhatsApp, tout est déjà écrit.')}</p><a class="button button--mint" data-fail-wa href="${esc(wa(copy.askMessage))}" target="_blank" rel="noreferrer">${t('Envoyer sur WhatsApp')}</a></div>
          <p class="k-wa">${t('Ou')} <a href="${esc(wa(copy.askMessage))}" target="_blank" rel="noreferrer">${t('écrivez-nous sur WhatsApp')}</a></p>
        </form>
        <div class="k-done" data-done hidden tabindex="-1"><b>${t('C’est noté.')}</b><p data-done-slot>${t('Nous vous appelons au moment choisi.')}</p><p data-done-soon hidden>${t('Nous vous rappelons très vite.')}</p><p class="k-ref">${t('Votre référence')} <bdi data-done-ref></bdi></p></div>
      </div></div>
    </section>

    ${faqBlock(copy.faq, copy.faqTitle, locale, copy.askMessage)}
  </main>
  <div class="commerce-bar" data-commerce-bar>${book('Réserver un appel', 'button--mint')}</div>`;
}

/* Le libellé du bouton de l'en-tête et de sa version courte au téléphone. */
export function commerceAsk(locale) {
  const at = LOCALES.indexOf(locale);
  return { href: '#reserver', label: table.get('Réserver un appel')[at], short: table.get('Réserver')[at] };
}
