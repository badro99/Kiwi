/* Kiwi AI · les réservations : « combien de réservations ce soir ? », « qui a réservé demain ? », « combien de couverts samedi ? ».
 * L'accueil les montre ; l'assistant répondait par les ventes du soir, ou par la prévision. */
import { motif as M } from './norm.mjs';
import { tokens } from './names.mjs';
import { FILLER } from './words.mjs';
import { dutyDay } from './still.mjs';

const BOOKED = M('reservations?|rezervas\\w*|reservas\\w*|bookings?|(?:qui|who|chkoun|chkon) (?:a |ont |has |have |li |lli )?(?:reserv\\w*|booked)|tables? (?:is |are |est |sont |deja |already )*(?:reservees?|reserved|booked)', '(?:ال|لل|ب|ف)?(?:حجوزات|حجز|حجوزا|ريزيرفاسيون\\S*|رزرفاسيون\\S*)|(?:شكون|من) (?:اللي |لي |الذي )?(?:حجز|حاجز)');
/* « couverts » : les personnes attendues. Hier, la caisse ne les a pas comptées. */
const COVERS = M('couverts?|covers?|personnes? (?:sont )?attendue?s?|(?:people|guests?) (?:are )?(?:expected|coming|booked)|expected (?:people|guests?)', ''), AHEAD = /^(?:today|tomorrow|next_|this_)/;
const DOING = M('comment|how (?:do|can|to|could|should)|kifach|kifash|kif|prendre|activ\\w*|desactiv\\w*|ouvrir|fermer|take|enable|turn (?:on|off)|link|lien|site|widget|acomptes?|deposits?|confirm\\w*|rapport\\w*|chiffre|money|argent|commandes?|orders?|chambres?|rooms?', 'كيف\\S*|تاكيد|اكد|رابط|عربون|غرف\\S*|طلب\\S*');
/* « comment prendre une réservation ? », « activer les réservations en ligne » : le chemin dans Kiwi. */
const PATH = M('comment|how (?:do|can|to|could|should)|kifach|kifash|activ\\w*|enable|turn on|liens?|link|en ligne|online|site', 'كيف\\S*|رابط|اونلاين|عبر الانترنت');
const LAST = M('derni\\w*|passe\\w*|last|past|li fat\\w*|lli fat\\w*', 'الماضي\\S*|الاخير\\S*|اللي فات\\S*|لي فات\\S*|السابق\\S*');
const CALLEDOFF = M('annul\\w*|cancel\\w*|tlgh\\w*', 'ملغ\\S*|الغ\\S*|تلغ\\S*');
/* les mots de la question que cette lecture explique */
const OURS = /^(?:reserv|rezerv|book|tables?$|couverts?$|covers?$|personnes?$|attendu|people$|guests?$|expected|annul|cancel|tlgh)|حجز|حجوز|ريزيرف|رزرف|ملغ|الغ|تلغ/;
const plus = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export function booked(c, go) {
  const { has, say, P } = c, L = (c.prev && c.prev.calls) || [], k = L[L.length - 1];
  /* « et demain ? », juste après : toujours les réservations. */
  const again = !!k && k.name === 'shop_info' && (k.args || {}).what === 'bookings' && (P || c.hours) && !tokens(c.rest).some((w) => w.length > 2 && !FILLER.has(w)), covers = !again && !say(BOOKED); if (covers && !(say(COVERS) && has('howmuch', 'is') && (AHEAD.test(P || '') || /^\d/.test(P || '') && P > c.W.today))) return null;
  if (!covers && !again && say(PATH) && !c.iff && !has('howmuch', 'who', 'sale', 'client', 'supplier', 'remind', 'write')) return go('how_to', { free: 1, topic: 'bookings' }, null, 0.92, { exact: true });
  if (c.iff || c.dh.length || c.pc.length || say(DOING) || has('how', 'add', 'set', 'remove', 'change', 'expense', 'price', 'sale', 'remind', 'write', 'file', 'why', 'compare', 'supplier', 'avg')) return null;
  const T = c.W.today, wd = (new Date(T + 'T12:00:00Z').getUTCDay() + 6) % 7, old = say(LAST); let day = dutyDay(c);
  /* La semaine et le week-end parlent de ce qui vient, sauf « dernier ». */
  if (!old && P === 'this_week') day = `${T}..${plus(T, 6 - wd)}`; else if (!old && /weekend$/.test(P || '') && P !== 'next_weekend') day = `${wd > 5 ? T : plus(T, 5 - wd)}..${plus(T, 6 - wd)}`; else if (!old && P === 'this_month') day = 'rest_of_month'; else if (day == null) day = P;
  /* « la réservation de Nadia » : la liste est la bonne, le compte n'est pas le sien. On ne fait pas semblant d'avoir tout compris. */
  const named = !!(c.person() || c.client());
  const h = /^(\d+)-/.exec(c.hours || ''), part = h ? (+h[1] >= 16 ? 'evening' : +h[1] >= 11 ? 'midday' : undefined) : undefined;
  return go('shop_info', { free: 1, what: 'bookings', day: day || (P === 'today' ? 'today' : undefined), part, state: say(CALLEDOFF) ? 'cancelled' : undefined }, null, named ? 0.5 : 0.93, named ? {} : { whole: true, exact: true, heard: ['stock', 'mot:stock', 'cancel', 'mot:cancel', 'client', 'mot:client', 'future', 'mot:future', ...c.s0.split(' ').filter((w) => OURS.test(w))] });
}
