/* Kiwi AI · Lina, Dima, Hadi : un prénom de l'équipe qui est aussi un mot de tous les jours en darija (« lina » : à nous, « dima » :
 * toujours, « hadi » : celle-ci). « Combien d'heures a fait Lina ? » recevait les ventes de toute la boutique.
 * Rien ne change tant que personne ici ne porte ce prénom ; quand quelqu'un le porte, la phrase décide :
 *   en français et en anglais, ces mots n'existent pas : c'est la personne ;
 *   en darija, il faut une majuscule au milieu de la phrase, ou une place que seul un nom peut tenir (« 3nd lina », « khdmat lina had simana »).
 * « جيب لينا المبيعات » reste « apporte-nous les ventes ». */
import { norm } from './norm.mjs';

const WORDSTOO = { lina: 'لينا', dima: 'ديما', hadi: 'هادي' }, LATIN = Object.keys(WORDSTOO), OF = new Map(Object.entries(WORDSTOO).map(([a, b]) => [b, a]));
const LINK = '(?:dyal|dial|3nd|3and|m3a|3la|b7al|ديال|عند|مع|على|علي|بحال|بين)', WHEN = '(?:had|had|lyoum|lbar7|lbare7|ghdda|ghda|simana|f|هاد|هذا|اليوم|البارح|غدا|السيمانه|الاسبوع|الشهر|ف|في)';
const first = (name) => { const w = norm(String(name || '')).trim().split(/\s+/)[0] || ''; return OF.get(w) || w; };

/** Les mots de la phrase qui, ici, nomment quelqu'un. @param {string} raw @param {string[][]} lists @param {string} lang @returns {Set<string>} */
export function called(raw, lists, lang) {
  const out = new Set(), here = new Set(lists.flat().map(first).filter((w) => LATIN.includes(w))); if (!here.size) return out;
  const s = ` ${norm(raw)} `;
  for (const w of here) {
    const ar = WORDSTOO[w], both = `(?:${w}|${ar})`; if (!new RegExp(` ${both}(?= )`).test(s)) continue;
    const big = new RegExp(`\\S\\s+${w[0].toUpperCase()}${w.slice(1)}(?![\\p{L}])`, 'u').test(raw), latin = new RegExp(` ${w}(?= )`).test(s);
    const place = new RegExp(` ${LINK} ${both}(?= )`).test(s) || new RegExp(` \\S+(?:at|et|ت) ${both} (?:${WHEN} |\\? |$)`).test(s) || new RegExp(` ${both} (?:khd\\S+|ba3\\S*|jat?|dar\\S*|kat\\S+|ghad\\S*|خد\\S+|باع\\S*|جات?|دار\\S*|كات\\S+|كت\\S+|غاد\\S*) `).test(s);
    if (latin && (lang === 'fr' || lang === 'en') || big || place) { out.add(w); out.add(ar); }
  }
  return out;
}
