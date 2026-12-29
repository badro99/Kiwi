/* Kiwi AI · les écritures de tous les jours, remises d'aplomb avant toute lecture.
 *
 *   « facture elec nov », « this yr », « chekat », « lbi3at »     un mot raccourci ou collé
 *   « فهاد السيمانة », « دالخدامة »                               la préposition collée au mot
 *   « mn 1 dec l db », « since early dec », « l3am li fat f dec »  une date dite à l'envers ou à moitié
 *
 * s : la phrase normalisée (norm). known(mot) : Kiwi connaît déjà ce mot, on n'y touche pas. */
const B = '(?<![a-z0-9\\u0621-\\u064a])', E = '(?![a-z0-9\\u0621-\\u064a])', re = (r) => new RegExp(B + '(?:' + r + ')' + E, 'g');
const MONTHS = 'janvier|january|jan|fevrier|february|fev|feb|mars|march|avril|april|avr|apr|mai|may|juin|june|juillet|july|aout|august|septembre|september|sept|octobre|october|oct|novembre|november|nov|decembre|december|dec|دجنبر|ديسمبر|نونبر|نوفمبر|اكتوبر|شتنبر|سبتمبر|غشت|يوليوز|يوليو|يونيو|ماي|ابريل|مارس|فبراير|يناير';
/* « dec » seul n'est aucun autre mot ; « mar » est « passé » en darija, il reste. */
const WORD = { btwn: 'between', btw: 'between', yr: 'year', yrs: 'years', elec: 'electricite', lelec: 'electricite', chekat: 'cheques', chikat: 'cheques', lchekat: 'cheques', ccheques: 'cheques', lkriydi: 'credit', kriydi: 'credit', lkridiyat: 'credits', fakrni: 'fekkerni', fakerni: 'fekkerni', fkerni: 'fekkerni', lbi3at: 'lbi3', lmabi3at: 'lbi3', dec: 'decembre', sep: 'septembre' };
const SHORTWORD = re(Object.keys(WORD).join('|'));
const TONOW = '(?:jusqu a |jusqu |l |7tal |7ta l |7tta l |hta l |till |until |to |up to |حتي ل ?|حتي |ل ?)(?:db|daba|dba|now|maintenant|today|aujourd hui|lyoum|الان|دابا|اليوم)';
const FROMTO = re(`(?:mn|men|من|from|depuis|since|de|du) ((?:nhar |le |the |نهار |يوم )?(?!\\d{1,2} ?h)[^ ]+(?: (?!w |et |and |و)[^ ]+){0,2}?) ${TONOW}`);
const EARLY = re(`(depuis|since|from|mn|men|من|منذ) (?:early|the start of|the beginning of|beginning of|le debut d[eu]?|debut d[eu]?|bdayt|بدايه|اول) (?:mois (?:de |d ))?(${MONTHS})(?: (\\d{4}))?`);
const LASTYEAR = re(`(l ?3am li ?fat|last year|l annee derniere|l an dernier|العام (?:اللي |لي )?فات|العام الماضي) (?:f|fi|in|en|au mois de|ف|في) (${MONTHS})(?! \\d{4})`);
/* « توقعات مبيعات راس السنه » : la nuit du 31, pas toute l'année. « قبل راس السنه » reste une échéance. */
const NEWYEAR = /(?<=(?:مبيعات|توقعات|المبيعات|البيع|توقع|مداخيل) (?:ديال )?)راس (?:ال)?(?:سنه|عام)(?![\u0621-\u064a])/g;
/* La préposition collée : « فهاد » ف هاد. « دال » + mot : ديال ال. Un mot que Kiwi connaît garde sa forme (« دالك », « Dalila »). */
const GLUEDHAD = /(?<![\u0621-\u064a])(و?)([فبلد])(هاد|هذا|هذه|هادشي)(?![\u0621-\u064a])/g, GLUEDOF = /(?<![\u0621-\u064a])د(ال[\u0621-\u064a]{4,})(?![\u0621-\u064a])/g;
/* « next wk » : « wk » se lit aussi ailleurs, ici c'est la semaine. */
const WEEK = re('(next|this|last|per|each|every|a) wks?');

/* La langue de la réponse se lit sur les mots tapés : « sales on dec 22 » reste de l'anglais. */
export const respelled = (raw) => String(raw || '').toLowerCase().search(SHORTWORD) >= 0;
/* « قيد 45 غير دالكارطون » : « note 45, rien que pour le carton », pas « change le prix ». */
const ONLYFOR = /^(\s*(?:note[rz]?|add|log|ajoute[rz]?|9e?yy?e?d\S*|qe?yy?e?d\S*|sejj?e?l\S*|قيد\S*|سجل\S*) \d+(?:\.\d+)?(?: (?:dh|درهم|drhm|mad))?) (?:غير|ghir|gha|juste|just|only|seulement) (?=\S{3})/;
export function spellings(s0, known) {
  let s = s0.replace(ONLYFOR, '$1 ');
  if (/[a-z]/.test(s)) s = s.replace(SHORTWORD, (w) => WORD[w]).replace(WEEK, '$1 week');
  s = s.replace(GLUEDHAD, '$1$2 $3').replace(GLUEDOF, (w, x) => (known(w) ? w : `ديال ${x}`));
  s = s.replace(LASTYEAR, '$2 $1').replace(EARLY, (_, f, mo, yy) => `depuis ${mo}${yy ? ' ' + yy : ''}`).replace(FROMTO, 'depuis $1').replace(NEWYEAR, 'ليله راس العام');
  return s;
}
