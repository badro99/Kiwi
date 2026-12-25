/* Kiwi AI · un morceau de la journée : « hier soir », « entre 12 h et 15 h ».
 *
 * Une fenêtre s'écrit '18-' (après 18 h), '-12' (avant midi) ou '12-15'. La journée d'un commerce ne tourne pas à
 * minuit mais à l'heure de coupure : « après 18 h » garde donc ce qui s'est vendu à une heure du matin. */
/* « du 21 au 24 décembre » s'arrête aujourd'hui, c'est déjà dit ; « en décembre » demande « jusqu'ici ». */
export const going = (x, live = x && x.in_progress) => !!live && !/\d+ \S+ .*\d+ \S+|^(?:du|from|من|men) \d|^(?:depuis|since|منذ) /.test(String((x && x.name) || x || ''));
export function hoursOf(text) {
  const m = /^(\d{1,2})?-(\d{1,2})?$/.exec(String(text == null ? '' : text).replace(/\s|h/gi, '')); if (!m || (m[1] == null && m[2] == null)) return null;
  const /** @type {any} */ from = m[1] == null ? null : Number(m[1]), /** @type {any} */ to = m[2] == null ? null : Number(m[2]); return from > 24 || to > 24 || from === to ? null : { from, to };
}
/* Cette heure est-elle dans la fenêtre ? `cutoff` : l'heure où la journée du commerce commence. */
export function within(h, cutoff) { const at = (x) => (((x % 24) - cutoff + 24) % 24), a = h.from == null ? 0 : at(h.from), b = h.to == null || at(h.to) === 0 ? 24 : at(h.to); return (hour) => at(hour) >= a && at(hour) < b; }
/* La fenêtre n'a pas encore commencé ce matin à 11 h quand on demande « ce soir ». */
export const later = (h, cutoff, hour) => h.from != null && ((h.from % 24) - cutoff + 24) % 24 > ((hour % 24) - cutoff + 24) % 24;

const pm = (x) => { const h = x % 24; return h === 0 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h} am` : `${h - 12} pm`; }, fr = (x) => (x % 24 === 0 ? 'minuit' : x === 12 ? 'midi' : `${x}\u00a0h`);
const SAY = {
  fr: { both: (a, b) => `entre ${fr(a)} et ${fr(b)}`, from: (a) => `après ${fr(a)}`, to: (b) => `avant ${fr(b)}` },
  en: { both: (a, b) => `between ${pm(a)} and ${pm(b)}`, from: (a) => `after ${pm(a)}`, to: (b) => `before ${pm(b)}` },
  ar: { both: (a, b) => `بين الساعة ${a} و${b}`, from: (a) => `بعد الساعة ${a}`, to: (b) => `قبل الساعة ${b}` },
  dj: { both: (a, b) => `ما بين ${a} و${b}`, from: (a) => `من بعد ${a}`, to: (b) => `قبل ${b}` },
  az: { both: (a, b) => `ma bin ${a}h w ${b}h`, from: (a) => `men be3d ${a}h`, to: (b) => `9bel ${b}h` },
};
export function hoursName(h, lang = 'fr') { const S = SAY[lang] || SAY.fr; return h.from != null && h.to != null ? S.both(h.from, h.to) : h.from != null ? S.from(h.from) : S.to(h.to); }
