/* Kiwi AI · « je dois combien au boucher ? » : un métier, pas un nom. Le carnet connaît « Boucherie El Amal ».
 *
 *   trade('ch7al khass nkhelles l moul lkhodra', ['Marché de gros Ouled', …]) → '… l marche de gros ouled'
 *
 * Seulement quand une seule maison du carnet fait ce métier : sinon Kiwi ne choisit pas à la place du patron. */
import { ARABIC, motif as M, norm } from './norm.mjs';
import { sense, sounds, strip } from './names.mjs';
import { dull } from './words.mjs';

const FROM = '(?:(?:fournisseur|marchand|livreur|gars|mec|monsieur) (?:de |d |des |du )(?:la |l )?', SELLS = '(?: (?:guy|man|supplier|seller|vendor|merchant))';
const TRADES = [
  [M(`bouchers?|butchers?|(?:l)?g?ge?zzar|(?:l)?gzz?ar|moul (?:l)?(?:7am|l7em|lhem|lham)|${FROM}viandes?)|meat${SELLS}`, '(?:ال)?(?:جزاره?|كزاره?|مجزره|ملحمه|بوشر[يى]\\S*)|مول (?:ال)?لحم'), /bouch|viande|butcher|gezz|جزار|لحم/],
  [M(`volaillers?|moul (?:d)?(?:djaj|jaj|dja9)|${FROM}(?:poulets?|volailles?))|(?:chicken|poultry)${SELLS}`, 'مول (?:ال)?(?:دجاج|جاج)|(?:ال)?رياش'), /volail|poul|chicken|djaj|دجاج/],
  [M(`primeurs?|maraichers?|legumiers?|greengrocers?|(?:l)?khodd?ar|moul (?:l)?(?:khodd?ra|khodar|lkhodra)|${FROM}(?:fruits(?: et (?:de )?legumes)?|legumes?))|(?:vegetables?|veg|veggie|fruit|produce)${SELLS}`, '(?:ال)?خضار|مول (?:ال)?(?:خضر\\S*|ديسير)'), /march|legum|primeur|fruit|khod|خضر|سوق/],
  [M(`boulangers?|bakers?|moul (?:l)?(?:khobz)|${FROM}pain)|bread${SELLS}`, '(?:ال)?(?:خباز|مخبزه|مخبز|فران)|مول (?:ال)?خبز'), /boulang|pain|khobz|baker|خبز/],
  [M(`poissonniers?|fishmongers?|moul (?:l)?(?:7out|hout)|${FROM}poissons?)|fish${SELLS}`, '(?:ال)?(?:حوات|سماك)|مول (?:ال)?(?:حوت|سمك)'), /poisson|maree|hout|fish|حوت|سمك/],
  [M(`laitiers?|milkman|moul (?:l)?(?:7lib|hlib)|${FROM}lait)|(?:milk|dairy)${SELLS}`, 'مول (?:ال)?حليب'), /lait|dairy|7lib|حليب/],
  [M(`torrefacteurs?|${FROM}cafe)|coffee${SELLS}`, 'مول البن|(?:ال)?(?:تحميص|محمصه)\\S*'), /torref|cafe|coffee|بن|قهوه/],
  [M(`moul (?:l)?(?:monada|lmonada|limonad\\w*)|${FROM}(?:boissons?|sodas?|limonades?))|(?:drinks?|soda|beverage)${SELLS}`, 'مول (?:ال)?(?:مونادا|مشروبات)'), /boisson|drink|soda|monada|limonad|مشروب/],
  [M(`${FROM}emballages?)|packaging${SELLS}`, 'مول (?:ال)?(?:امبالاج|تغليف)|(?:ال)?(?:تغليف|تعليب)'), /emball|packag/],
  [M(`imprimeurs?|${FROM}(?:imprimes?|etiquettes?))|printing${SELLS}`, 'مول (?:ال)?طباعه|(?:ال)?(?:مطبعه|طباعه)'), /print|imprim|طباع/],
  [M(`moul (?:t)?toub|${FROM}tissus?)|fabric${SELLS}`, 'مول (?:ال)?ثوب|(?:ال)?(?:نسيج|اثواب)'), /tissu|toub|textile|fabric|ثوب/],
];
/* « rappelle-moi d'appeler le boucher », « écris au boucher » : les mots du patron restent les siens dans la note. */
const NOTED = M('rappel\\w*|remind\\w*|note\\w*|retiens|fe?kk?er\\w*|n?3a?9e?l', 'ذكر\\S*|فكر\\S*|سجل|عقل');
export function trade(s, suppliers = []) {
  if (!suppliers.length || NOTED.test(s)) return s; const names = suppliers.map((n) => [n, norm(n)]); if (names.some(([, n]) => n.length > 3 && s.includes(n))) return s;
  for (const [said, house] of TRADES) { const m = said.exec(s); if (!m) continue; const hit = names.filter(([, n]) => house.test(n)); if (hit.length !== 1) continue;
    /* « جزاره الامل » : la suite du nom doit être celle de la maison ; « جزاره النور » en est une autre. */
    let rest = s.slice(m.index + m[0].length); const own = hit[0][1].split(' ').filter((w) => w.length > 2 && !house.test(w)), next = /^\s*(\S{3,})/.exec(rest);
    if (next && ARABIC.test(m[0]) && ARABIC.test(next[1])) { const w = strip(next[1]); if (own.some((o) => sounds(w, o) || sounds(next[1], o))) rest = rest.slice(next[0].length); else if (!dull(next[1]) && !sense(next[1]) && next[1].startsWith('ال')) continue; }
    return s.slice(0, m.index) + m[0].replace(/\S.*$/, hit[0][1]) + rest;
  }
  return s;
}
