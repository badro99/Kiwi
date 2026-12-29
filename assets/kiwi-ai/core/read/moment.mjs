/* Kiwi AI · le moment d'un rappel. La fiche ne garde que le jour : « demain matin » et « vendredi à 9h » restent dans son texte, sinon le
 * patron croit que Kiwi les a retenus. Et « note-moi de prendre du beige lundi » est un rappel pour lundi, pas une note sans date. */
const DAYW = '(?:demain|ce|cet|cette|le|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|tomorrow|this|in the|monday|tuesday|wednesday|thursday|friday|saturday|sunday|gh?e?dd?a|lyoum|had|tnin|tlat|larb3|lkhmis|jem3a|ljm3a|ljem3a|sebt|l7ed|غدا|اليوم|ليوم|هاد|الاثنين|التنين|الثلاثاء|التلات|الاربعاء|الاربع|الخميس|الجمعه|السبت|الاحد|الحد)';
const PART = new RegExp(`(?:^| )${DAYW} (?:f ?|f l |ف|في |فال)?(apres midi|matin|midi|soir|morning|afternoon|evening|noon|l?sba7|l?3chiya|الصباح|صباحا|صباح|العشيه|المساء|مساء)(?= |$)`);
const HOUR = /(?:^| )(?:a|at|vers|m3a|مع|الساعه|علي) (\d{1,2})(?: ?h(?: ?(\d\d))?|:(\d\d))?(?= |$)(?! ?(?:dh|mad|%|kg|jours?|days?|personnes?))/, CLOCK = /(?:^| )(\d{1,2}) ?h(?: ?(\d\d))?(?= |$)/;
const SHOW = { 'apres midi': 'après-midi', صباحا: 'الصباح', صباح: 'الصباح', مساء: 'المساء', العشيه: 'العشية' };
export function moment(text, said) {
  const t = String(text || ''), s = ` ${said || ''} `.replace(/ {2,}/g, ' '); if (!t) return t;
  const h = HOUR.exec(s) || CLOCK.exec(s); if (h && +h[1] < 25) return new RegExp(`(?<!\\d)${h[1]}(?!\\d)`).test(t) ? t : `${h[1]}h${h[2] || h[3] || ''} ${t}`;
  const p = PART.exec(s), w = p && (SHOW[p[1]] || p[1]); if (!w || /matin|midi|soir|morning|afternoon|evening|noon|sba7|3chiya|صباح|عشي|مساء/i.test(t)) return t;
  return `${t} (${w})`;
}
/* « retiens que lundi on est fermé » : un fait à garder, pas un rappel. */
const FACT = /(?<![a-z\u0621-\u064a])(?:que|qu|that|bli|belli|بلي|ان|ferm\w*|closed?|mesdoud\w*|mssed\w*|مسدود\S*|مغلق\S*|سادين)(?![a-z\u0621-\u064a])/;
export const dated = (a, said, today) => a.kind === 'note' && !!a.date && (a.date === 'tomorrow' || /^\d{4}-\d\d-\d\d$/.test(a.date) && a.date > today) && !FACT.test(said || '');
