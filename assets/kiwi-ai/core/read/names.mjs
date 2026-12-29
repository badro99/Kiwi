/* Kiwi AI · reconnaître un nom du commerce dans une phrase : un plat, un rayon, une personne, un
 * fournisseur, un ingrédient, un client. « tajin poulé », « القهوة الكحلة » pour Café noir, « سلمى »
 * pour Salma : d'abord le sens (un petit lexique du commerce), puis le son (les consonnes). */
import { ARABIC, lev, letters } from './norm.mjs';
import { given, vague } from './given.mjs';
import { MORE } from './goods.mjs';
import { dull } from './words.mjs';

/* Un sens, toutes ses écritures. À gauche le mot tel qu'il est souvent écrit sur une carte. */
const SENSE = `poulet:poulet poulets poule chicken djaj dja9 jaj ljaj ddjaj ldjaj lkefta_no دجاج الدجاج دجاجه جاج فراخ|boeuf:boeuf beef begri lbegri بقري البقري عجل|viande:viande viandes meat l7em l7am l7m la7m le7m lham لحم اللحم لحوم|agneau:agneau lamb غنمي خروف|kefta:kefta kofta lkefta كفته الكفته|poisson:poisson poissons fish 7out lhout حوت الحوت سمك|crevette:crevette crevettes shrimp قمرون|merguez:merguez مرقاز|foie:foie liver kebda كبده|
oeuf:oeuf oeufs egg eggs bid lbid بيض البيض|fromage:fromage fromages cheese fromaj lfromaj fromaje formaj frmaj jben lejben ljben جبن الجبن جبنه الجبنه فرماج الفرماج|lait:lait milk 7lib lhlib حليب الحليب|beurre:beurre butter zebda زبده|yaourt:yaourt yogurt danone يوغورت دانون|creme:creme cream كريمه|pain:pain bread khobz lkhobz خبز الخبز|semoule:semoule semolina smida سميد السميده سميده|farine:farine flour d9i9 farina طحين دقيق فرينه|riz:riz rice rouz روز ارز|pates:pates pasta معكرونه|sucre:sucre sugar sokkar skar سكر السكر|sel:sel salt mel7a ملحه|huile:huile oil zit zzit زيت الزيت|
tomate:tomate tomates tomato tomatoes maticha maticha مطيشه ماطيشه طماطم الطماطم|patate:patate patates potato potatoes btata بطاطا البطاطا بطاطس|frites:frites fries frit فريت|oignon:oignon oignons onion onions besla besla بصل البصله|legume:legume legumes vegetables khodra lkhodra خضر الخضر خضره|salade:salade salades salad salads chlada شلاده الشلاده شلاضه سلطه السلطه|menthe:menthe mint na3na3 na3na نعناع النعناع|citron:citron citrons lemon 7amed حامض الحامض|orange:orange oranges letchin limoun lletchin ليمون الليمون برتقال البرتقال لتشين|avocat:avocat avocats avocado avocados lavoca افوكا افوكادو لافوكا|banane:banane bananes banana bananas banan بنان موز الموز|pomme:pomme pommes apple apples teffa7 تفاح|fraise:fraise fraises strawberry فريز|fruit:fruit fruits fakia فاكهه فواكه|amande:amande amandes almond louz لوز|datte:datte dattes date_fruit tmar تمر|miel:miel honey 3sel عسل العسل|olive:olive olives zitoun زيتون|
cafe:cafe cafes coffee coffees 9ahwa kahwa lqahwa l9ahwa 9ehwa l9ehwa 9hwa l9hwa qahwa qehwa lqehwa qhwa lqhwa lkahwa قهوه القهوه قهاوي|the:the thes tea teas atay latay اتاي شاي الشاي|jus:jus juice juices 3asir l3asir عصير العصير|eau:eau eaux water lma الما ماء مياه|soda:soda sodas monada lmonada مونادا المونادا صودا المشروبات_الغازيه|chocolat:chocolat chocolate chokla شوكولا شكلاط|glace:glace icecream laglace لاكلاص مثلجات|gateau:gateau gateaux cake cakes 7elwa helwa حلوه الحلوه كعك|crepe:crepe crepes كريب|omelette:omelette omlette اومليط بيض_مقلي|sandwich:sandwich sandwichs sandwiches ساندويتش سندويتش|pizza:pizza pizzas بيتزا بيتزات|burger:burger burgers hamburger بركر برغر برجر همبرغر|panini:panini paninis بانيني|tacos:tacos taco طاكوس|tajine:tajine tajines tagine tagines tajin tajins tajen طاجين الطاجين طاجينات طواجن|couscous:couscous couscouss kesksou ksksou seksou كسكس الكسكس كسكسو سكسو|brochette:brochette brochettes skewers 9etban ketban قطبان بروشيت شواء|harira:harira حريره الحريره|soupe:soupe soupes soup chorba شوربه|pastilla:pastilla bastila بسطيله|spaghetti:spaghetti spaghettis spagetti سباغيتي سباكيتي|
noir:noir noire noirs black k7el k7la ke7la kehla كحل كحله الكحله الكحل اسود سوداء سودا الاسود|blanc:blanc blanche white byed bida بيض_لون ابيض بيضا|rouge:rouge red 7mer 7emra حمر حمره احمر|vert:vert verte green khder khadra خضر_لون اخضر|gros:gros grande grand big large kbir kbira كبير كبيره|petit:petit petite small sghir sghira صغير صغيره|
boisson:boisson boissons drink drinks beverage beverages mchroubat lmachroubat lmchroubat machroub lmachroub macharib lmacharib mcharib lmcharib مشارب المشارب mchroub lmchroub مشروبات المشروبات مشروب المشروب|dessert:dessert desserts ta7liya 7elwiyat 7alawiyat halawiyat 7elwa l7elwa 7alwa l7alwa تحليه التحليه ديسير حلويات الحلويات حلوي الحلوي|entree:entree entrees starter starters مقبلات|plat:plat plats dish dishes blat lplat بلا بلات اطباق الاطباق طبق الطبق|petitdej:breakfast ftour lftour فطور الفطور|
marche:مارشي المارشي لمارشي مارشيه|emballage:emballage emballages امبالاج لامبالاج الامبالاج امبلاج|torrefaction:torrefaction torref توريفيكاسيون طوريفيكاسيون توريفاكسيون طوريفاكسيون|robe:robe robes dress dresses kswa keswa روبه الروبه روبات كسوه فستان فساتين فساتن روب ردا رداء رداءات فستانات|abaya:abaya abayas 3abaya 3baya ابايا الابايا ابايه الابايه ابايات عبايا العبايا عبايه العبايه عبايات عباءه|soie:soie silk حرير الحرير|ivoire:ivoire ivory ايفوار عاجي|hijab:hijab hijabs 7ijab حجاب الحجاب حجابات|foulard:foulard foulards scarf scarves zif lfoular زيف الزيف فولار الفولار فلفولار فولارات|chemise:chemise chemises shirt shirts qmis lqmis 9mis l9mis qmija lqmija 9mija l9mija 9amija قميجه قميجات قميص قمصان شوميز شوميزات|haut:hauts tops العلويه علويه|blouse:blouse blouses blouza بلوزه بلوزات|haut:haut hauts tops|pantalon:pantalon pantalons trousers pants serwal سروال|jupe:jupe skirt صايه تنوره|veste:veste vestes jacket jackets blazer بلازير جاكيط|pull:pull pulls sweater sweaters jumper tricot triko تريكو كنزه كنزات بيل بيلات|kimono:kimono kimonos كيمونو|caftan:caftan kaftan 9eftan قفطان|chaussure:chaussure chaussures shoe shoes sebbat sbbat صباط الصباط حذاء احذيه|sac:sac sacs bag bags cabas chkara sak صاك الصاك حقيبه حقاءب حقايب شنطه شنط شكاره|pochette:pochette pochettes clutch بوشيط|ceinture:ceinture ceintures belt belts semta سمطه حزام|soiree:soir soiree evening سهره|accessoire:accessoire accessoires accessory accessories lizaccessoires zaccessoires اكسسوارات اكسسوار اكسيسوارات اكسيسوار اكسيسوار ليزاكسيسوار|parfum:parfum perfume ri7a عطر`;
const ID = {}; for (const row of (SENSE + '|' + MORE).replace(/\n/g, '').split('|')) { const i = row.indexOf(':'); if (i > 0) for (const w of row.slice(i + 1).split(' ')) { ID[w] = row.slice(0, i); const v = letters(w); if (v.length > 3) ID[v] = ID[v] || row.slice(0, i); } } /* la question arrive sans hamza : « عباءه » s'y lit « عباه » */
/* « robe du soir » n'est pas « ce soir », « le noir » n'est pas « au noir ». */
const SMALL = new Set('de du des la le les au aux et a en d l the of and with au un une sur grain grains frais fraiche fraiches fermier table'.split(' ')), WEAK = new Set(['cafe', 'plat', 'gros', 'petit', 'soiree', 'blanc', 'noir', 'rouge', 'vert', 'boisson', 'legume', 'viande', 'fruit', 'dessert', 'entree']);

export const strip = (w) => (ARABIC.test(w) ? w.replace(/^(?:و?(?:فال|بال|كال|لل|ال)|[وفبلكد](?=[\u0621-\u064a]{3,}))/, '') : w.replace(/^(?:l|el|d|f|b)(?=[a-z0-9]{4,})/, ''));
const stem = (w) => (ARABIC.test(w) ? w.replace(/(?:ات|ين|ون|ه|ي)$/, '') : w.length > 3 ? w.replace(/(?:es|s|x)$/, '') : w);
/* « الروبات », « abayat » : le pluriel en ـات de la darija, quand le singulier est connu. */
const many = (w) => { const s = ARABIC.test(w) ? /^(.{2,})ات$/.exec(strip(w)) : /^(?:l)?([a-z0-9]{3,})at$/.exec(w); return s ? ID[s[1]] || ID[s[1] + (ARABIC.test(w) ? 'ه' : 'a')] || ID[s[1] + 'e'] || null : null; };
export const sense = (w) => ID[w] || (ARABIC.test(w) || /^(?:l|el|d|f|b)[a-z0-9]{4,}/.test(w) ? ID[strip(w)] : null) || many(w);
/* Un mot de tous les jours, même s'il est aussi le nom de quelqu'un : « rose », « café », « grand ». */
export const ordinary = (w) => dull(w) || !!sense(w);
const key = (w) => sense(w) || stem(ARABIC.test(w) ? strip(w) : w);
export const tokens = (s) => String(s).split(/[^a-z0-9\u0621-\u064a]+/).filter(Boolean);

/* Le son d'un mot : ses consonnes, les mêmes pour « Salma » et « سلمى », « spaghetti » et « سباغيتي ». */
const AR = { ب: 'b', ت: 't', ث: 't', ج: 'j', ح: 'h', خ: 'k', د: 'd', ذ: 'd', ر: 'r', ز: 'z', س: 's', ش: 'c', ص: 's', ض: 'd', ط: 't', ظ: 'd', غ: 'k', ف: 'f', ق: 'k', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', ا: 'a', و: 'o', ي: 'i', ع: '' };
export const loud = (w) => { let s = w; if (ARABIC.test(w)) s = [...w.replace(/ه$/, 'ا')].map((c) => AR[c] ?? '').join(''); else s = w.replace(/7/g, 'h').replace(/[95]/g, 'k').replace(/[32]/g, '').replace(/tch|sh/g, 'ch').replace(/ch/g, 'c').replace(/c(?=[eiy])/g, 's').replace(/(^|[^h])c(?![h])/g, (m, a) => a + (w.includes('ch') || w.includes('sh') ? 'c' : 'k')).replace(/ph/g, 'f').replace(/gh|kh|q/g, 'k').replace(/th/g, 't').replace(/dj|g(?=[ei])/g, 'j').replace(/g/g, 'k').replace(/p/g, 'b').replace(/v|w(?=[aei])/g, (m) => (m === 'v' ? 'f' : 'o')).replace(/x/g, 'ks').replace(/ou|oo|u|w/g, 'o').replace(/y|ee/g, 'i').replace(/e/g, 'a').replace(/ah$|a$/g, 'a'); return s.replace(/(.)\1+/g, '$1'); };
export const bones = (s) => s.replace(/[aoi]/g, '');
export const skeleton = (w) => bones(loud(w));
/* Karim et Karima, Rachid et « رشيدة » : une lettre, et c'est quelqu'un d'autre. */
export const other = (a, b) => { const A = ARABIC.test(a), B = ARABIC.test(b); if (A === B) { const f = (w) => (A ? /[اه]$/ : /ah?$/).test(w); return f(a) !== f(b); } const [ar, la] = A ? [a, b] : [b, a]; return /ah?$/.test(la) ? !/[اهيء]$/.test(ar) : /[اه]$/.test(ar) && !/[aeiy]h?$/.test(la); };
/* L'arabe n'écrit pas les voyelles courtes : ses lettres doivent se retrouver, dans l'ordre, dans le nom latin (هدى → Houda, mais pas هادي). */
const within = (x, y) => { let i = 0; for (const c of y) if (c === x[i]) i++; return i >= x.length; };
export function sounds(a, b) {
  if (given(a) && given(a) === given(b) && ARABIC.test(a) !== ARABIC.test(b) && !vague(ARABIC.test(a) ? a : b)) return 2;
  const [x, y] = ARABIC.test(a) ? [loud(a.replace(/^ا(?=[يو])/, '')), loud(b)] : [loud(b), loud(a)], bx = bones(x), by = bones(y); if (bx.length < 2 || bx !== by) return 0;
  if (bx.length >= 3) return 2; return within(x, y) || (/[ai]$/.test(x) && (within(x.slice(0, -1) + 'a', y) || within(x.slice(0, -1), y) && !/[aoi]/.test(x.slice(0, -1)))) ? 1 : 0;
}

/* « حلويات » : le rayon des desserts, ou les gâteaux de la pâtisserie. */
/* « ليمون » : l'orange en darija, le citron en arabe. */
/* « الطاجين ديال اللحم » : la viande du plat est du bœuf. */
const ALSO = { dessert: 'gateau', orange: 'citron', viande: 'boeuf' }, ALSOSAID = /^[وبف]?(?:ال)?(?:ليمون|لحم)$|^l?l?(?:7|h)a?e?m$|^(?:ال)?حلويات$|^(?:7e?l|7a?l|ha?l)[aw]+iya?t$/;
/* Un mot qui nomme de la marchandise (« pizza », « robes »), pas une taille ni une couleur : la boutique l'a, ou elle ne l'a pas. */
const NOTGOODS = new Set(['mer', 'cafe', 'plat', 'gros', 'petit', 'soiree', 'blanc', 'noir', 'rouge', 'vert']);
export const goodsWord = (w) => { const k = sense(w); return !!k && !NOTGOODS.has(k); };
const cache = new Map();
const keysOf = (n, norm, person) => { const id = person ? '@' + n : n; let k = cache.get(id); if (!k) { if (cache.size > 6000) cache.clear(); const all = tokens(norm(n).replace(/^the(?= |$)/, 'thes')), t = all.filter((w) => !SMALL.has(w) && (w.length > 1 || all.length === 1)); cache.set(id, k = (t.length ? t : all).map((w) => ({ w, k: person ? stem(w) : key(w) }))); } return k; };

/* Le meilleur nom, ou les meilleurs à égalité (« les tajines » : tous). `said` : les mots de la phrase qui l'ont dit. */
export function findName(text, names, norm, { person = false, human = false, loose = true, weak = false, common = () => false } = {}) {
  /* « le thé » est une boisson, « the best » est de l'anglais. */
  const T = tokens(String(text).replace(/(?<![a-z0-9])(le|un|du|de|mon|d|les|au|des|ton|tes|mes) the(?![a-z0-9])/g, '$1 thes').replace(/(?<![a-z0-9])the (?=a la|menthe|vert|noir|marocain)/g, 'thes ')), K = T.map((t) => (t === 'the' ? '' : person ? stem(ARABIC.test(t) ? strip(t) : t) : key(t))), dull = T.map(common); let best = 0, out = [];
  for (const name of names) {
    const ks = keysOf(name, norm, person); if (!ks.length) continue; let hit = 0, sure = 0, meat = 0; const said = new Set();
    for (const { w, k } of ks) {
      let i = K.findIndex((x, j) => (x === k || ALSO[x] === k && ALSOSAID.test(T[j])) && !said.has(j)), v = 1;
      if (i < 0 && loose && w.length > 4) { i = T.findIndex((t, j) => !said.has(j) && !dull[j] && !ARABIC.test(t) && t.length > 3 && !sense(t) && !(human && other(t, w)) && (stem(t) === stem(w) || (t[0] === w[0] && lev(stem(t), stem(w)) <= (w.length > 7 ? 2 : 1)))); v = 0.8; }
      if (i < 0) { i = T.findIndex((t, j) => !said.has(j) && !dull[j] && ARABIC.test(t) !== ARABIC.test(w) && !sense(t) && t.length > 2 && !(human && other(t, w)) && (sounds(t, w) || sounds(strip(t), w)) >= (person ? 1 : 2)); v = 0.7; }
      if (i >= 0) { if (k === 'boeuf' && K[i] === 'viande') meat++; said.add(i); hit += v; if (weak || !WEAK.has(k)) sure++; }
    }
    /* « l7am mafroum » est la viande hachée, pas le tajine de bœuf : « viande » seule ne nomme pas un plat de bœuf. */
    if (meat && said.size === meat) continue;
    if (!hit || (!sure && (hit < ks.length || (ks.length === 1 && person)))) continue;
    /* « 50 dh » ne nomme pas « Eau minérale 50 cl ». */
    if (said.size < ks.length && [...said].every((i) => /^\d+(?:\.\d+)?$/.test(T[i]))) continue;
    /* « le plus » n'est pas le fournisseur « Emballages Plus » : un mot de tous les jours ne suffit pas à nommer quelqu'un. */
    if ([...said].every((i) => dull[i]) && (person || said.size < 2) && !(said.size === ks.length && ks.length > 1)) { if (person || !sense(T[[...said][0]])) continue; }
    /* « الروب لينة » : « لينة » est trop court pour désigner un article à lui seul, mais il départage les robes. */
    if (!person && hit > 0.9 && said.size < ks.length) for (const { w } of ks) { if (w.length < 4 || sense(w)) continue; const i = T.findIndex((t, j) => !said.has(j) && ARABIC.test(t) !== ARABIC.test(w) && !sense(t) && t.length > 2 && (sounds(t, w) || sounds(strip(t), w)) === 1); if (i >= 0) { said.add(i); hit += 0.7; } }
    const score = hit + (hit >= ks.length - 0.35 ? 0.5 : 0);
    if (score > best + 0.01) { best = score; out = [{ name, said, full: hit >= ks.length - 0.35 }]; } else if (score > best - 0.01) out.push({ name, said, full: hit >= ks.length - 0.35 });
  }
  if (!out.length) return null;
  const whole = out.filter((x) => x.full), list = whole.length ? whole : out;
  return { names: list.map((x) => x.name), said: [...new Set(list.flatMap((x) => [...x.said].map((i) => T[i])))], score: best, full: !!whole.length };
}
