/* Les figures « objet réel » de l'accueil : une photographie de l'objet du
 * métier (le cahier du comptoir, le colis) et, devant, ce que Kiwi en fait.
 *
 * Tout ce qui se lit est du vrai texte, dans la langue de la page ; les photos
 * sont générées pour Kiwi (assets/site/art/). Les montants tiennent ensemble :
 * 96 + 38 = 134, moins 50, reste 84. Le message WhatsApp est celui du carnet
 * (assets/pages-pro/credit-book.js › waText), mot pour mot.
 * Styles : assets/site/objects.css. Au repos, chaque scène montre son état final. */
import { esc, icon } from './site-chrome.mjs';
import { hashed } from './commerce-page.mjs';
import WORDS from '../content/site/figures.mjs';

const art = (name) => hashed(`/assets/site/art/${name}`);

/* Des barres fixes, à l'allure d'un code-barres ; il ne code rien. */
const BARS = '2113122131121321122311213212112312211321312112213';
export function barcode() {
  let x = 0;
  let out = '';
  [...BARS].forEach((c, i) => { const w = Number(c); if (i % 2 === 0) out += `<rect x="${x}" width="${w}" height="20"/>`; x += w; });
  return `<svg class="ob-code" viewBox="0 0 ${x} 20" preserveAspectRatio="none" focusable="false">${out}</svg>`;
}

/* Kiwi Commerce : le client commande sur le téléphone, la commande tombe dans
 * Kiwi, le stock baisse d'un, le colis part. Quatre temps, de haut en bas. */
export function shopScene(k) {
  const sizes = ['S', 'M', 'L', 'XL'].map((z) => `<span${z === 'M' ? ' class="on"' : z === 'XL' ? ' class="out"' : ''}>${z}</span>`).join('');
  const amount = `<bdi>${esc(k.price)}</bdi>`;
  return `<div class="fx ob ob--shop" role="img" aria-label="${esc(k.alt)}" data-reveal>
          <div class="ob-in" aria-hidden="true">
            <div class="ob-parcel"><img src="${art('colis.webp')}" width="960" height="661" alt="${esc(k.ship)}" loading="lazy" decoding="async">
              <div class="ob-label"><span class="ob-carrier">${esc(k.ship)}</span>${barcode()}<span class="ob-due">${amount}</span><span class="ob-cod">${esc(k.cod)}</span></div>
            </div>
            <div class="ob-phone"><div class="ob-screen">
              <div class="ob-bar">${icon('storefront')}<b>${esc(k.shop)}</b><span class="ob-bag">${icon('shopping_bag')}</span></div>
              <img src="${art('djellaba-lin.webp')}" width="840" height="1050" alt="${esc(k.item)}" loading="lazy" decoding="async">
              <div class="ob-sheet">
                <p class="ob-line"><b>${esc(k.item)}</b><b>${amount}</b></p>
                <p class="ob-sub">${esc(k.variant)}</p>
                <div class="ob-sizes">${sizes}</div>
                <span class="ob-buy">${esc(k.cta)}</span>
              </div>
            </div></div>
            <div class="ob-order">
              <p class="ob-app"><img src="${hashed('/assets/site/commerce/kiwi-app.png')}" width="64" height="64" alt="Kiwi" loading="lazy" decoding="async"><span>Kiwi</span></p>
              <b>${esc(k.order)}</b><span class="ob-what">${esc(k.orderLine)}</span>
              <span class="ob-ok">${esc(k.confirm)}</span>
            </div>
            <div class="ob-stock"><span>${esc(k.stockLabel)}</span><b class="ob-flip"><s>3</s><span class="ob-new">2</span></b></div>
            <div class="ob-ship">${icon('local_shipping')}<span>${esc(k.shipState)}</span></div>
          </div>
        </div>`;
}

const REMIND = {
  fr: 'Bonjour Mme Rkia, j’espère que vous allez bien. Petit rappel de Hanout Atlas : <b>84 MAD</b> reste à régler. Merci beaucoup et bonne journée.',
  ar: 'السلام السيدة رقية، لاباس عليك؟ غير تذكير صغير من حانوت الأطلس: باقي <b><bdi dir="ltr">84 MAD</bdi></b> فالكريدي. ملي تقدر الله يخليك، وشكرا بزاف.',
};

/* Le carnet de crédit : le cahier où l'on ne sait plus qui a payé, et le compte
 * de la même cliente dans Kiwi, au dirham près. */
export function carnetScene(locale, inner = false) {
  const c = WORDS[locale].carnet;
  const [initials, name] = c.clients[1];
  const row = (label, n, cls = '') => `<li${cls ? ` class="${cls}"` : ''}><span>${esc(label)}</span><bdi dir="ltr">${n}</bdi></li>`;
  // L'application écrit ses rappels en français, en arabe et en darija : la page anglaise montre le français.
  const lang = locale === 'ar' ? 'ar' : 'fr';
  const scene = `<img class="ob-book" src="${art('cahier.webp')}" width="1280" height="866" alt="${esc(c.title)}" loading="lazy" decoding="async">
      <div class="ob-account">
        <p class="ob-who"><span class="ob-face">${esc(initials)}</span><span><b>${esc(name)}</b><small>${esc(c.since)}</small></span></p>
        <p class="ob-cap">${esc(c.rest)}</p>
        <p class="ob-sum"><span class="ob-new">84</span><small>MAD</small><s>134</s></p>
        <span class="ob-paid"><span></span></span>
        <ul>${row(c.notes[2], 96)}${row(c.notes[3], 38)}${row(c.pay, '−50', 'ob-pay')}</ul>
      </div>
      <div class="ob-msg"${lang === locale ? '' : ` lang="${lang}"`}><span class="ob-via">${icon('chat')}${esc(c.wa)}</span><p>${REMIND[lang]}</p></div>`;
  return inner ? scene : `<div class="fx ob ob--carnet" aria-hidden="true"><div class="ob-in">${scene}</div></div>`;
}
