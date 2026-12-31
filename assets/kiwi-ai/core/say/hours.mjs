/* Kiwi AI · une durée se dit « 25 h 30 », comme partout dans le tableau de bord ; « 25,50 h » ne se dit pas. */
const TIMED = /(\d+)[.,](\d{1,2})(\**)[\s\u00a0]?(h|ساعة|سوايع|sa3a|sway3|heures?|hours?)(?![\p{L}\d])/gu;
/* « 1 000,25 » : les chiffres du groupe restent écrits comme ils étaient */
const split = (h, d) => { const m = Math.round(Number(`0.${d}`) * 60); return m === 60 ? [String(Number(h) + 1).padStart(h.length, '0'), 0] : [h, m]; };
/** les durées d'une phrase @param {string} t */
export const clock = (t) => (typeof t === 'string' ? t.replace(TIMED, (_, h, d, b, unit) => {
  const [H, m] = split(h, d), u = /^(?:heures?|hours?)$/.test(unit) ? 'h' : unit; if (!m) return `${H}\u00a0${u}${b}`;
  return /^\p{Script=Arabic}/u.test(u) ? `${H}\u00a0${u}${b} و${m}\u00a0دقيقة` : `${H}\u00a0h\u00a0${String(m).padStart(2, '0')}${b}`;
}) : t);
/** une durée seule, sur une carte : isolée, pour ne pas se lire à l'envers en arabe @param {number} v */
export const lasted = (v) => { const all = Math.round((Number(v) || 0) * 60), H = Math.floor(all / 60), m = all % 60; return `\u2066${H}\u00a0h${m ? `\u00a0${String(m).padStart(2, '0')}` : ''}\u2069`; };
