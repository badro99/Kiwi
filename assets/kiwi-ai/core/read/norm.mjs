/* Kiwi AI · lire une question comme elle est écrite : français, anglais, arabe, darija en lettres
 * arabes ou latines (« ch7al bi3t lbare7 »), avec les fautes, les chiffres arabes et « 50 000dh ».
 * Rien ne part de l'appareil : la compréhension tourne dans le navigateur. */
import { digits, dirhams } from './numbers.mjs';
export const ARABIC = /[\u0600-\u06ff]/;
const MARKS = /[\u064b-\u065f\u0670\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;

/* Une seule écriture : minuscules sans accents, alif, ya et ta marbouta unifiés, chiffres 0-9, « dh » pour l'argent. */
export function norm(text) {
  let s = String(text || '').normalize('NFKC').slice(0, 600);
  s = s.replace(/[٠-٩]/g, (d) => /** @type {any} */ (d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => /** @type {any} */ (d.charCodeAt(0) - 0x6f0)).replace(/٫/g, '.').replace(/٬/g, '').replace(/٪/g, '%').replace(/؟/g, '?').replace(/[،؛]/g, ',').replace(MARKS, '');
  s = s.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/[ڭگ]/g, 'ك').replace(/پ/g, 'ب').replace(/ڤ/g, 'ف').replace(/چ/g, 'ش').replace(/(?<![\u0621-\u064a])كا(?=(?:ي(?!ن)|ت(?=بيع|مشي|دير|شري|خرج|خدم|خلص|سوي|طلب|كون))[\u0621-\u064a]{2})/g, 'ك'); /* « كايتباع » et « كيتباع » : le même mot */
  s = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[’'`´ʼ]/g, ' ').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/−/g, '-');
  s = s.replace(/(?<![\d.,/-])(\d{1,3})((?:[ ,.]\d{3})+)(?![\d/-])/g, (_, a, b) => a + b.replace(/[ ,.]/g, '')).replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2');
  s = dirhams(digits(s));
  s = s.replace(/(?<![a-z0-9])(\d+(?:\.\d+)?) ?k(?![a-z0-9])/g, (_, a) => String(a * 1000)).replace(/(?<![a-z0-9])(\d+(?:\.\d+)?) ?(?:mille|alf|alaf|الف|الاف)(?![a-z0-9\u0621-\u064a])/g, (_, a) => String(a * 1000));
  s = s.replace(/(?<![a-z0-9])(\d+(?:\.\d+)?) ?(?:dhs?|mads?|dirhams?|derhams?|derhem|drhm|درهما|درهم|دراهم|دهم)(?![a-z0-9\u0621-\u064a])/g, '$1 dh').replace(/(?<![a-z0-9])(\d+(?:\.\d+)?) ?(?:%|pour ?cents?|pourcents?|percent|per cent|fl?[ -]?l?m[iy]{1,2}a|فالميه|في الميه|بالميه|في المايه|فالمايه|بالمايه)(?![a-z0-9\u0621-\u064a])/g, '$1 % ');
  s = s.replace(/(\d)([hj]|kg|er|eme|ème)(?=\d|\b)/g, '$1 $2 ').replace(/(?<!\d)-(?!\d)|(?<=[a-z\u0621-\u064a])-(?=\d)|(?<=\d)-(?=[a-z])/g, ' ').replace(/[!"«»“”()[\]{}:;…*_~<>=|\\#@]/g, ' ').replace(/([?,])/g, ' $1 ').replace(/\.(?!\d)|(?<!\d)\./g, ' . ').replace(/(?<!\d)\/|\/(?!\d)/g, ' ').replace(/\+/g, ' + ');
  return s.replace(/([a-z\u0621-\u064a])\1{2,}/g, '$1').replace(/\s+/g, ' ').trim();
}

/* Les petits mots de chaque langue. Le compte dit la langue, l'écran départage. */
const word = (list) => new Set(list.split(' '));
const FR = word('a quand payer encore ou deja tout toute tous vraiment juste argent prix client facture trop bien baisse baisser augmente augmenter retire enleve heures salaire boissons rayon carte tarifs combien le la les un une des du de mes mon ma est quel quels quelle quelles qui que quoi comment pourquoi ce cette mois hier aujourd hui et je j ai moi sur dans pour par avec c d l s cb jai koi fait faire vendu vendre plus moins ou au aux en ne pas mets montre donne dois peux veux svp stp bonjour salut merci mais si tu te mieux pire plat plats chiffre semaine annee dernier derniere clients depense depenses ca an ans nouvel prevision previsions prevu prevue');
const EN = word('what how much many my is are the did do does i should which who when where show give can last this month yesterday today tomorrow sales and of for with to me you your it in on at a an was were will would could have has am we our sell sold best worst week year than better tell need make take from if why please hello thanks hi all by raise increase lower reduce drinks prices price put set coffee hours salary every more less off back buy one get free good bad idea worth bring unpaid bills bill now left any right compared customers customer orders owe owes owed spent spend items staff rent late busiest brings people real just cheap not some new does balance balances expenses expense invoice invoices invoiced refund refunds refunded since loyalty loyal regulars past weeks days months log owing remaining pending suppliers supplier employees employee remind reminder add make write wait only cancelled canceled discounts revenue turnover overdue unsold waste supplies');
const AZ = word('mazal mazel ba9i lkliyan lklian lfacturat khlsat rad rdd bedel beddel dir diri lia liya lmasarif masarif masrof lmasrof faytin fayta srafna sraft lharira ch7al chhal chehal ch7el bch7al wach wash chno chnou achno chnoua achnou ach chkon chkoun kifach kifash kif 3lach 3lash fin fach fuqach daba bghit had hada hadi hadchi dyal dyali dial diali dyalk dyawli lbare7 lbar7 lbareh lyom lyoum lyouma ghda ghdda ghadi ghad khassni khasni khass khas mzyan bzaf 3afak salam labas zid 3tini werini 7ell li lli li w b f chher chhar simana semana nhar rbe7 rab7 kan kayn kayna ma mn men 3la l7anout 7anout chwiya wakha walo walou bi3t b3t be3t nas khdem khedma flous lflous ila wla wlla nta nti ana kteb sir 7seb chi kter ktar ktr 9ell a khoya zedt nzid zdt n9es nn9es n9est sift sifet seft bach ykhelles tkhelles nkhelles khelles khelless kankhelles kaykhelles katkhelles nkhelsou ykhelsou ghi ghir hna hnaya chouf chof goul gol ndir dir dirli derna drna dert drt khdemt khdemna khdama khddama lih liha lihom mnin mnine imta bla bghina jbna jebna jebt jbt dkhel dkhelna dkhal tzad lkra kolchi koulchi nchri chrit chrina kanchri nbghi jdid jdida wahed wahd jouj zwin mezyan meziane bezaf mochkil mouchkil ytbeddel ola mrglan mrgla nchouf nsift beddel nbeddel 7eyyed n7eyyed lqhwa l9ahwa taman temen atmina kaychd khlas lkhlas sway3 swaye3');
const DJ = /(?:^| )(?:و|ف|ب|ل)?(?:ديال\S*|شحال|بشحال|واش|شنو|شني|اشنو|شكون|كيفاش|فين|علاش|فوقاش|وقتاش|دابا|بغيت|هاد|هادشي|هادي|لبارح|البارح|غادي|غنـ?\S*|خاصني|خاصنا|اللي|لي(?= (?:فات\S*|دازت?|قبل\S*|جاي\S*|كي\S+|كت\S+))|ليا|بزاف|شويه|عافاك|عفاك|السيمانه|عطيني|وريني|زيد|حيد|رد|بدل|كيداير|مزيان|راه|راني|ماشي|حنا|نتا|نتي|كن\S{2,}|كي\S{3,}|كت\S{3,}|ما\S*ش|فال\S+|جوج|عندك|سير|دير|حسب|فصل|باش|كلشي|(?:ال)?كريدي|نخلص\S*|خلصت\S*|خلصنا\S*|فلوس|الفلوس|بالكريدي|(?<!(?:كل|اي|لا|بعض) )شي)(?= |$)/g; /* « كل شيء » est de l'arabe classique, « شي حاجة » de la darija */
export function tongue(s, screen = 'fr') {
  const ar = (s.match(/[\u0621-\u064a]/g) || []).length, la = (s.match(/[a-z]/g) || []).length;
  const arabic = () => ((s.match(DJ) || []).length || /^ ?(?:و?(?:الا|يلا|ايلا))(?= )/.test(s) ? 'dj' : 'ar'); if (ar > 2 && ar >= la * 0.6) return arabic();
  const t = s.split(/[^a-z0-9]+/).filter(Boolean); let f = 0, e = 0, z = 0;
  /* « fin décembre », « fin de mois » : du français ; « fin mchat » : de la darija. */
  const end = /(?<![a-z])fin (?:de |d |du |le )?(?:mois|annee|semaine|journee|trimestre|janv|fev|mars|avril|mai|juin|juil|aout|sept|oct|nov|dec)/.test(s); if (end) f++;
  for (const w of t) { if (end && w === 'fin') continue; if (FR.has(w)) f++; if (EN.has(w)) e++; if (AZ.has(w)) z += w.length > 2 ? 1.4 : 0.5; if (/^(?=.*[a-z])[a-z0-9]*[3795][a-z0-9]*$/.test(w) && !/^\d+(dh|kg|g|h|e|er|j|eme|th|st|nd|rd|cl|ml|l)$/.test(w) && !/^[tq]\d$/.test(w)) z += 1.5; }
  if (ar > 2 && !f && !e && !z) return arabic(); /* « خلصت Distrib » : le nom d'une maison ne change pas la langue */
  if (ar > 2) z += 1.5;
  if (/(?<![a-z])(?:net|gross) (?:profit|margin|sales|income)(?![a-z])/.test(s)) e += 2;
  if (z > 1 && z >= f && z >= e) return 'az';
  if (e > f) return 'en'; if (f > e) return 'fr';
  return screen === 'dj' || screen === 'ar' ? 'fr' : screen === 'az' ? 'az' : screen;
}

/* Une question courte suit la langue de la conversation (« et hier ? »), sauf si son mot de question dit la sienne :
   « kifach nbi3 kter? » après une réponse en français se répond en darija. */
const ASKS = { fr: /(?:^| )(?:comment|combien|pourquoi|quand|quel(?:le)?s?|qui|est ce|dois je|puis je)(?= |$|\?)/, en: /(?:^| )(?:how|what|why|when|which|who|where|should|can|is|are|am|do|does|did)(?= |$|\?)/, az: /(?:^| )(?:wa?ch|wa?sh|kifa(?:ch|sh)|kif|ch7al|chhal|bch7al|3la(?:ch|sh)|fin|fo9a(?:ch|sh)|fuqach|imta|chkoun|chkon|chno|chnou|achno|ach)(?= |$|\?)/, dj: /(?:^| )(?:واش|كيفاش|شحال|بشحال|علاش|فين|فوقاش|وقتاش|شكون|شنو|اشنو)(?= |$|؟|\?)/, ar: /(?:^| )(?:هل|كم|بكم|كيف|لماذا|متي|ماذا|اين)(?= |$|؟|\?)/ };
/* « 10 % », « 300 dh » : un nombre n'a pas de langue, il garde celle de la conversation. */
export const mute = (s) => /\d/.test(s) && !/[a-z\u0621-\u064a]/.test(s.replace(/(?<![a-z])(?:dhs?|mad|h|kg|g|l|cl)(?![a-z])/g, ''));
export const speaks = (s, lang) => !!ASKS[lang] && ASKS[lang].test(s);

/* Un nombre écrit en lettres, de un à trente. */
const NUM = { 1: 'un une one wa7d wahd واحد وحده', 2: 'deux two jouj joj zouj جوج زوج اثنين اثنان تنين', 3: 'trois three tlata tlt telt تلاته ثلاث ثلاثه تلت', 4: 'quatre four reb3a rb3a arb3a ربعه اربع اربعه', 5: 'cinq five khmsa khamsa خمس خمسه', 6: 'six stta sta ست سته', 7: 'sept seven seb3a سبع سبعه', 8: 'huit eight tmnya تمنيه ثمان ثمانيه', 9: 'neuf nine tes3a تسع تسعه تسعود', 10: 'dix ten 3chra عشر عشره', 11: 'onze eleven', 12: 'douze twelve طناش tnach', 15: 'quinze fifteen', 20: 'vingt twenty 3chrin عشرين', 25: 'vingt cinq', 30: 'trente thirty tlatin ثلاثين تلاتين', 50: 'cinquante fifty khmsin خمسين', 75: 'خمسه وسبعين' };
export const NUMBER = {}; for (const [n, l] of Object.entries(NUM)) for (const w of l.split(' ')) NUMBER[w] = Number(n);
NUMBER['خمسه'] = 5; NUMBER['سبعين'] = 70;
export const numWord = Object.keys(NUMBER).sort((a, b) => b.length - a.length).join('|');
export const toNum = (w) => (w == null ? null : /^\d/.test(w) ? Number(w) : NUMBER[w] ?? null);

/* Un motif fait de deux moitiés, latine et arabe. L'arabe accepte les petits mots collés (و ف ب ل ال…). */
const P = '(?:و?(?:فال|بال|لل|ال|ف|ب|ل|ك|د|كال|هاد ال)?)';
/* Les motifs passent par la même orthographe que la question : « الولاء » s'y lit « الولا ». */
export const letters = (t) => t.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/[ڭگ]/g, 'ك').replace(/پ/g, 'ب').replace(/ڤ/g, 'ف').replace(/چ/g, 'ش');
export const motif = (la0, ar0) => { const la = la0 && la0.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), ar = ar0 && letters(ar0); return new RegExp([la && `(?<![a-z0-9])(?:${la})(?![a-z0-9])`, ar && `(?<![\\u0621-\\u064a])${P}(?:${ar})(?![\\u0621-\\u064a])`].filter(Boolean).join('|')); };
export const gmotif = (la, ar) => new RegExp(motif(la, ar).source, 'g');
export function lev(a, b) { if (Math.abs(a.length - b.length) > 2) return 9; const d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = i - 1; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; }
