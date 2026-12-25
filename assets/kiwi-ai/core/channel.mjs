/* Kiwi AI · par où une vente est passée.
 *
 * Les caisses écrivent la même chose sous plusieurs noms : « dining » et « surplace », « takeaway » et « emporter », « glovo »,
 * « yassir » et « livraison » (assets/charges-engine.js › OWN_CHANNELS). Un seul endroit les rassemble : ce qu'un filtre couvre,
 * le nom sous lequel on compte, et les mots du patron. Un nom inconnu reste lui-même ; « pfchari » est une plateforme ajoutée par
 * le commerce (assets/delivery.js). Un retour s'écrit « refund » : on ne sait plus par où la vente était passée. */
import { motif as M } from './read/norm.mjs';

const HERE = ['dining', 'dinein', 'dine-in', 'surplace', 'salle', 'table', 'qr', 'terrace', 'terrasse', 'hotel', 'room', 'kiwi', 'serveur', 'orderpro'], AWAY = ['takeaway', 'emporter'], OWN = ['delivery', 'livraison'];
const TILL = ['counter', 'comptoir', 'walkin', 'caisse', 'pos', 'till', 'dashboard', 'generic', ''], WEB = ['shopify', 'storefront', 'online'];
export const APPS = ['glovo', 'yassir', 'kooul', 'jumia', 'uber', 'deliveroo', 'kaalix'];
export const CHANNELS = ['dine_in', 'takeaway', 'delivery', 'online', 'counter', ...APPS, 'shopify'];

/* Ce qu'un filtre couvre ; more : les plateformes ajoutées aussi. */
export const covers = (c) => ({ dine_in: { names: HERE }, takeaway: { names: AWAY }, delivery: { names: [...OWN, ...APPS], more: true }, online: { names: WEB }, counter: { names: TILL } })[c] || { names: [String(c).toLowerCase().replace(/[^a-z-]/g, '')] };
/* Le nom sous lequel une vente se compte. */
const ADDED = /^pf[a-z]{2,}$/;
export const canon = (k) => { const x = String(k == null ? '' : k); return HERE.includes(x) ? 'dine-in' : AWAY.includes(x) ? 'takeaway' : OWN.includes(x) ? 'delivery' : TILL.includes(x) ? 'counter' : ADDED.test(x) ? x[2].toUpperCase() + x.slice(3) : x; };

/* « sur Glovo », « les commandes Yassir » ; Yassir est d'abord un prénom. */
const APP = {
  glovo: M('glovos?', 'كلوفو|غلوفو|جلوفو|قلوفو'), yassir: M('(?:sur|via|avec|par|on|from|through|f|3la|men|mn|commandes?|livraisons?|orders?|deliver\\w*) yassir|yassir express', '(?:عبر|علي|ف|من|طلبات|توصيل|كوموندات) ياسير'),
  kooul: M('kooul'), jumia: M('jumia(?: food)?', 'جوميا'), uber: M('uber ?eats?|uber', 'اوبر'), deliveroo: M('deliveroo'), kaalix: M('kaalix'), shopify: M('shopify', 'شوبيفاي'),
};
const SAID = { delivery: 'delivery', takeaway: 'takeaway', dinein: 'dine_in', online: 'online' };
/* Les canaux nommés dans une phrase, une plateforme avant sa famille. */
export function channelsOf(c) { const apps = Object.keys(APP).filter((k) => c.say(APP[k])); return apps.length ? apps : Object.keys(SAID).filter((k) => c.has(k)).map((k) => SAID[k]); }
export const channelOf = (c) => { const L = channelsOf(c); return L.length === 1 ? L[0] : null; };
