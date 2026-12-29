/* Kiwi AI · la date d'un rappel, quand la phrase en donne une limite, et la suite qui le corrige.
 *
 *   « rappel payer SRM avant mardi »       la veille, et le texte garde « avant mardi »
 *   … → « non lundi matin 9h mieux »        le même rappel, un autre jour, une autre heure
 *
 * ahead(raw, P, today) → le jour du rappel, ou null. again(c, last) → la recherche corrigée, ou null. */
import { add, period } from '../period.mjs';
import { tokens } from './names.mjs';
import { FILLER } from './words.mjs';

const BEFOREDAY = /(?:^|\s)(?:avant|before|9bel|9bal|qbel|qbl|9bl|قبل)\s+(?!\d{1,2}\s?(?:h|am|pm|:|heures?|o['’]?clock)|midi|noon|(?:ال)?(?:ظهر|فجر|عصر|مغرب|عشاء))(\S+)/iu;
/* « avant mardi », « before the 10th » : un jour. « before bank », « avant la livraison » : pas un jour, la date dite reste la date. */
const ADAY = /^(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|(?:mon|tues|wednes|thurs|fri|satur|sun)day|demain|tomorrow|ghd+a|ghedda|week-?end|\d{1,2}(?!\s?(?:h|am|pm|:))|1er|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|(?:jan|feb|apr|jun|jul|aug|sep|oct|nov|dec)\w*|march|may|next|(?:n?har )?(?:l|el|ej|lj)?-?(?:7ed+|tnin|tlat\w*|a?rbe?3a?|khmis|jj?e?m3a|sebt|sbt)|غد[اًا]*|(?:ال)?(?:أحد|احد|اثنين|إثنين|تنين|ثلاثاء|تلات|أربعاء|اربعاء|ربعاء|خميس|جمعة|سبت)|يوم|نهار)(?![\p{L}\d])/iu;
const LITTLE = /^(?:le|la|l['’]|les|the|end of|la fin|fin|nhar|el|l)\s*(?:de la|de|du|of the|of)?\s*/iu, THEEND = /^(?:la )?(?:fin|end)/iu;
export function ahead(raw, P, today) {
  const at = BEFOREDAY.exec(String(raw)); if (!at) return null; const next = String(raw).slice(at.index + at[0].length - at[1].length); if (!ADAY.test(next) && !ADAY.test(next.replace(LITTLE, '')) && !THEEND.test(next)) return null; const p = P && !/^this_|^last_/.test(P) ? period(P, today) : null; if (!p || p.from <= today) return null; return { day: add(p.from, -1) < today ? today : add(p.from, -1) };
}
/* « before 4pm », « à 18h » sans jour, et l'heure n'est pas passée : aujourd'hui, pas demain. « à 5h », dit en journée : 17 h. */
export function tonight(raw, W) {
  const m = /(?<![\d/.,])(\d{1,2})\s?(?:(h|:)\s?(\d{2})?|(am|pm)|o['’]?clock)(?![\p{L}\d])/iu.exec(String(raw)), n = m ? +m[1] : 0; if (!m || n > 23 || W.hour == null || /\d\s?(?:dh|mad|درهم)/iu.test(m[0])) return undefined;
  const h = m[4] ? (/pm/i.test(m[4]) ? (n % 12) + 12 : n % 12) : n > 0 && n < 6 ? n + 12 : n; return h > W.hour ? 'today' : undefined;
}
/* « a 9h plutôt », « non mardi », « اجعل التذكير الساعة العاشرة » : rien d'autre dans la phrase qu'une date, une heure et ces mots-là. */
const TURN = new Set(('non no nn pardon plutot mieux rather instead better actually finalement en fait make it set move change mets met mettez decale decaler repousse repousser avance le la les l un pour a at to on by du matin soir morning evening afternoon apres midi aprem jour day heure heures h am pm rappel rappels reminder tnbih dir dirha dirou khelliha khellih bdel beddel beddelha f fl m3a sba7 l3chiya lla la machi ghir ma3a '
  + 'اجعل اجعله خليه خليها خلي ديرو ديرها دير بدل بدله بدلو غير غيره حول لا بل ماشي التذكير تذكير الرابيل رابيل الساعه ساعه علي مع ف في صباح الصباح صباحا مساء المساء العشيه عشيه يوم نهار افضل احسن الي ل').split(' '));
const HOUR = /(?:(?:à|a|vers|at|m3a|مع|على|الساعة|ساعة)\s*)?(?<!\d)(\d{1,2})\s?(?:(h|:)\s?(\d{2})?|(am|pm)|heures?)(?!\d)/iu, OLD = /^\s*\d{1,2}\s?(?:h\s?\d{0,2}|:\d{2}|am|pm)\s+/iu;
const AR = { واحده: 1, ثانيه: 2, ثالثه: 3, رابعه: 4, خامسه: 5, سادسه: 6, سابعه: 7, ثامنه: 8, تاسعه: 9, عاشره: 10 };
export function again(c, last) {
  const a = (last && last.args) || {}; if (!last || last.name !== 'change' || a.kind !== 'reminder' || !a.text || c.iff || /\?/.test(c.s0)) return null;
  const T = tokens(c.s0), dated = new Set(tokens(c.s0).filter((w) => !tokens(c.rest).includes(w))), rest = T.filter((w) => !TURN.has(w) && !dated.has(w) && !/^\d+(?:h\d*)?$/.test(w) && !(FILLER.has(w) && w.length < 5) && !AR[w.replace(/^ال/, '')]); if (rest.length || T.length > 9) return null;
  const m = HOUR.exec(c.raw), n = T.map((w) => AR[w.replace(/^ال/, '')]).find(Boolean), at = m ? `${m[1]}${m[4] ? ' ' + m[4].toLowerCase() : `h${m[3] || ''}`}` : n && /ساع/.test(c.s0) ? `${n}h` : null, P = (c.P || '').replace(/^last_(?=\w+day$)/, 'next_'), p = P && !/^this_|^last_/.test(P) ? period(P, c.W.today) : null, day = p && p.from === p.to && p.from >= c.W.today ? p.from : null; if (!at && !day) return null;
  return { name: 'change', args: { ...a, ...(day ? { date: day } : {}), text: at ? `${at} ${a.text.replace(OLD, '')}` : a.text } };
}
