/* Kiwi AI · « par serveur », « heure par heure », « ديال كل منتوج » : comment découper les ventes.
 *
 *   groupOf(c) → 'seller' | 'hour' | 'day' | 'weekday' | 'month' | 'item' | 'category' | 'method' | 'channel' | 'size' | 'color' | null
 *
 * Le mot qui découpe est toujours devant ou collé à la chose : « par », « by », « chaque », « kol », « حسب ». Sans lui,
 * « le serveur » ou « l'heure » veulent dire autre chose. */
import { motif } from './norm.mjs';

const BY = '(?:par|per|by|selon|suivant|for each|for every|each|every|pour chaque|chaque|d chaque|de chaque|kol|koll|kola|dyal kol|dyal koll|d kol|7asab|7sab|hasab|hsab|3la 7sab|b)', AR = '(?:حسب|علي حسب|بحسب|ل?كل|ديال كل|ف كل|فكل|من كل|عند كل)';
const /** @type {any} */ G = [
  ['weekday', `${BY} jours? de (?:la )?semaine|${BY} (?:day of the week|weekday)`, `${AR} (?:ايام|يوم من ايام) (?:ال)?(?:اسبوع|سيمانه)`],
  ['seller', `${BY} (?:serveu\\w*|vendeu\\w*|employee?s?|caissi\\w*|personnes?|waiters?|servers?|sellers?|cashiers?|staff(?: member)?|person|employe\\w*|membre\\w*|serbay\\w*|khddam\\w*|wa7e?d|we7da)|${BY} (?:team )?member`, `${AR} (?:ال)?(?:بايع|بياع|موظف|نادل|سيرفور|سرباي|خدام|واحد|وحده|شخص|مستخدم|كيسيي|الموظفين|البياعه|البايعين|السيرفورات)\\S*`],
  ['hour', `heure par heure|hour by hour|hourly|horaires?(?= (?:des ventes|sales))|${BY} (?:heures?|hours?|sa3a|sa3at|swaye3|creneaux?(?: horaires?)?|tranches? horaires?)`, `ساعه بساعه|${AR} (?:ال)?(?:ساعه|ساعات|سوايع)|بالساعه|بالسوايع`],
  ['size', `${BY} (?:tailles?|sizes?|pointures?|9iyas|taya)`, `${AR} (?:ال)?(?:مقاس|مقاسات|قياس|قياسات|طاي|طايات)`],
  ['color', `${BY} (?:couleurs?|coloris|colou?rs?|loun|lwan|alwan)`, `${AR} (?:ال)?(?:لون|الوان)`],
  ['category', `${BY} (?:categories?|category|rayons?|familles?|sections?)`, `${AR} (?:ال)?(?:صنف|اصناف|فيه|فيات|قسم|كاتيغوري|رايون)\\S*`],
  ['method', `${BY} (?:modes? de (?:paiement|reglement)|moyens? de paiement|payment (?:methods?|types?)|types? de paiement)`, `${AR} (?:ال)?(?:طريقه|طرق|وسيله) (?:ال)?(?:دفع|اداء|خلاص)`],
  ['channel', `${BY} (?:canal|canaux|channels?|types? de (?:service|commande)|order types?)`, `${AR} (?:ال)?(?:قناه|قنوات)`],
  ['item', `${BY} (?:articles?|plats?|produits?|items?|products?|dish(?:es)?|references?|7aja|haja|mentou?j|produit)|(?:article|plat|produit) par (?:article|plat|produit)|item by item`, `${AR} (?:ال)?(?:منتج|منتوج|منتجات|منتوجات|طبق|اطباق|حاجه|ماكله|ارتيكل|سلعه)`],
  ['month', `mois par mois|month by month|chher b chher|${BY} (?:mois|months?|chher|chhar)`, `شهر بشهر|${AR} شهر`],
  ['week', `semaine par semaine|week by week|${BY} (?:semaines?|weeks?|simana)`, `اسبوع باسبوع|${AR} (?:اسبوع|سيمانه)`],
  ['day', `jour par jour|day by day|daily breakdown|nhar b ?nhar|${BY} (?:jours?|days?|nhar|youm)`, `يوم بيوم|نهار بنهار|${AR} (?:يوم|نهار)`],
].map(([k, la, ar]) => [k, motif(la, ar)]);
/* `s` : la phrase entière, avant que les dates n'en soient retirées (« par jour » est lu comme un rythme par when.mjs). */
export const groupOf = (s) => { for (const [k, r] of G) if (r.test(s)) return k; return null; };
