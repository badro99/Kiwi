/* Kiwi AI · les réservations, en phrases, dans les cinq écritures (core/bookings.mjs). */
import { HOUR } from './shop.mjs';

const ar3 = (k, one, two, few, many, n) => (k === 1 ? one : k === 2 ? two : `${n(k)} ${k % 100 >= 3 && k % 100 <= 10 ? few : many}`);
/* « ل » se colle à un mot, pas à un chiffre. */
const to = (g) => (/^\d/.test(g) ? `لـ **${g}**` : `**ل${g}**`);
const L = {
  fr: ({ n, d, wd }) => ({
    B: (k) => (k === 1 ? 'une réservation' : `${n(k)} réservations`), G: (k) => (k === 1 ? 'une personne' : `${n(k)} personnes`),
    P: { tonight: 'Ce soir', today: 'Aujourd’hui', tomorrow: 'Demain', coming: 'À venir', midday: 'Ce midi' }, day: (x, p) => `${wd(x)} ${d(x)}${p === 'evening' ? ' au soir' : p === 'midday' ? ' à midi' : ''}`, span: (a, b) => `Du ${a.slice(0, 7) === b.slice(0, 7) ? (a.slice(8) === '01' ? '1er' : +a.slice(8)) : d(a)} au ${d(b)}`, late: (P) => `${P} soir`, noon: (P) => `${P} midi`,
    has: (P, b, g) => `${P}, **${b}**${g ? ` pour **${g}**` : ''}.`, one: (P, b, g, h, x) => `${P}, **${b}**${g ? ` pour **${g}**` : ''}, ${x ? x + ' ' : ''}à **${h}**.`, none: (P) => `${P}, aucune réservation.`, first: (h, x, g) => ` La première est ${x ? x + ' ' : ''}à **${h}**${g}.`, next: (h, x, g) => ` La prochaine est ${x ? x + ' ' : ''}à **${h}**${g}.`, on: 'aujourd’hui', of: (g) => `, pour ${g}`,
    wait: (k) => (k === 1 ? ' Une attend votre confirmation.' : ` ${n(k)} attendent votre confirmation.`), done: (k) => (k === 1 ? ' Une autre est déjà passée.' : ` ${n(k)} autres sont déjà passées.`), gone: (k) => (k === 1 ? ' Une autre n’a pas été honorée.' : ` ${n(k)} autres n’ont pas été honorées.`), off: (k) => (k === 1 ? ' Une autre a été annulée.' : ` ${n(k)} autres ont été annulées.`), called: (P, k) => (k ? `${P}, **${k === 1 ? 'une réservation annulée' : n(k) + ' réservations annulées'}**.` : `${P}, aucune réservation annulée.`),
    ask: { 'no-bookings-yet': (i) => `Aucune réservation n’est encore notée dans Kiwi.${i.page ? ' Elles se prennent dans la page Réservations.' : ''}`, 'bookings-not-on': () => 'Les réservations ne sont pas activées dans votre Kiwi. Écrivez-nous et nous les ajoutons.', 'stays-on-their-page': () => 'Les séjours et les arrivées se lisent dans la page Réservations. Je ne les compte pas encore ici.' },
  }),
  en: ({ n, d, wd }) => ({
    B: (k) => (k === 1 ? 'one booking' : `${n(k)} bookings`), G: (k) => (k === 1 ? 'one person' : `${n(k)} people`),
    P: { tonight: 'Tonight', today: 'Today', tomorrow: 'Tomorrow', coming: 'Coming up', midday: 'At lunch today' }, day: (x, p) => `on ${wd(x)} ${d(x)}${p === 'evening' ? ' in the evening' : p === 'midday' ? ' at lunch' : ''}`, span: (a, b) => `From ${a.slice(0, 7) === b.slice(0, 7) ? +a.slice(8) : d(a)} to ${d(b)}`, late: (P) => `${P} evening`, noon: (P) => `${P} at lunch`,
    has: (P, b, g) => `${P}: **${b}**${g ? ` for **${g}**` : ''}.`, one: (P, b, g, h, x) => `${P}: **${b}**${g ? ` for **${g}**` : ''}, ${x ? x + ' ' : ''}at **${h}**.`, none: (P) => `${P}: no bookings.`, first: (h, x, g) => ` The first is ${x ? x + ' ' : ''}at **${h}**${g}.`, next: (h, x, g) => ` The next one is ${x ? x + ' ' : ''}at **${h}**${g}.`, on: 'today', of: (g) => `, for ${g}`,
    wait: (k) => (k === 1 ? ' One is waiting for you to confirm it.' : ` ${n(k)} are waiting for you to confirm them.`), done: (k) => (k === 1 ? ' One more is already over.' : ` ${n(k)} more are already over.`), gone: (k) => (k === 1 ? ' One more did not turn up.' : ` ${n(k)} more did not turn up.`), off: (k) => (k === 1 ? ' One more was cancelled.' : ` ${n(k)} more were cancelled.`), called: (P, k) => (k ? `${P}: **${k === 1 ? 'one booking' : n(k) + ' bookings'} cancelled**.` : `${P}: no booking was cancelled.`),
    ask: { 'no-bookings-yet': (i) => `No booking is noted in Kiwi yet.${i.page ? ' They are taken on the Bookings page.' : ''}`, 'bookings-not-on': () => 'Bookings are not switched on in your Kiwi. Write to us and we will add them.', 'stays-on-their-page': () => 'Stays and arrivals are on the Bookings page. I do not count them here yet.' },
  }),
  ar: ({ n, d, wd }) => ({
    B: (k) => ar3(k, 'حجز واحد', 'حجزان', 'حجوزات', 'حجزا', n), G: (k) => ar3(k, 'شخص واحد', 'شخصين', 'أشخاص', 'شخصا', n),
    P: { tonight: 'هذا المساء', today: 'اليوم', tomorrow: 'غدا', coming: 'القادمة', midday: 'ظهر اليوم' }, day: (x, p) => `${wd(x)} ${d(x)}${p === 'evening' ? ' مساء' : p === 'midday' ? ' ظهرا' : ''}`, span: (a, b) => `من ${d(a)} إلى ${d(b)}`, late: (P) => `${P} مساء`, noon: (P) => `${P} ظهرا`,
    has: (P, b, g) => `${P}: **${b}**${g ? ` ${to(g)}` : ''}.`, one: (P, b, g, h, x) => `${P}: **${b}**${g ? ` ${to(g)}` : ''}، ${x ? x + ' ' : ''}على الساعة **${h}**.`, none: (P) => `${P}: لا يوجد أي حجز.`, first: (h, x, g) => ` الأول ${x ? x + ' ' : ''}على الساعة **${h}**${g}.`, next: (h, x, g) => ` الحجز القادم ${x ? x + ' ' : ''}على الساعة **${h}**${g}.`, on: 'اليوم', of: (g) => `، ${to(g).replace(/\*\*/g, '')}`,
    wait: (k) => ` ${ar3(k, 'حجز واحد ينتظر', 'حجزان ينتظران', 'حجوزات تنتظر', 'حجزا تنتظر', n)} تأكيدك.`, done: (k) => ` ${ar3(k, 'حجز آخر انتهى', 'حجزان آخران انتهيا', 'حجوزات أخرى انتهت', 'حجزا آخر انتهت', n)}.`, gone: (k) => ` ${ar3(k, 'حجز واحد لم يحضر صاحبه', 'حجزان لم يحضر أصحابهما', 'حجوزات لم يحضر أصحابها', 'حجزا لم يحضر أصحابها', n)}.`, off: (k) => ` ${ar3(k, 'حجز آخر ألغي', 'حجزان آخران ألغيا', 'حجوزات أخرى ألغيت', 'حجزا آخر ألغيت', n)}.`, called: (P, k) => (k ? `${P}: **${ar3(k, 'حجز واحد ملغى', 'حجزان ملغيان', 'حجوزات ملغاة', 'حجزا ملغى', n)}**.` : `${P}: لم يلغ أي حجز.`),
    ask: { 'no-bookings-yet': (i) => `لا يوجد أي حجز مسجل في Kiwi بعد.${i.page ? ' تسجل الحجوزات في صفحة الحجوزات.' : ''}`, 'bookings-not-on': () => 'الحجوزات غير مفعلة في Kiwi عندك. راسلنا ونضيفها لك.', 'stays-on-their-page': () => 'الإقامات والوصول في صفحة الحجوزات. لا أحسبها هنا بعد.' },
  }),
  dj: ({ n, d, wd }) => ({
    B: (k) => ar3(k, 'حجز واحد', 'جوج حجوزات', 'حجوزات', 'حجز', n), G: (k) => (k === 1 ? 'شخص واحد' : k === 2 ? 'جوج دالناس' : k <= 10 ? `${n(k)} دالناس` : `${n(k)} شخص`),
    P: { tonight: 'هاد الليلة', today: 'اليوم', tomorrow: 'غدا', coming: 'اللي جايين', midday: 'اليوم فالغدا' }, day: (x, p) => `${wd(x)} ${d(x)}${p === 'evening' ? ' فالليل' : p === 'midday' ? ' فالغدا' : ''}`, span: (a, b) => `من ${d(a)} حتى ${d(b)}`, late: (P) => `${P} فالليل`, noon: (P) => `${P} فالغدا`,
    has: (P, b, g) => `${P} عندك **${b}**${g ? ` ${to(g)}` : ''}.`, one: (P, b, g, h, x) => `${P} عندك **${b}**${g ? ` ${to(g)}` : ''}، ${x ? x + ' ' : ''}مع **${h}**.`, none: (P) => `${P} ما كاين حتى حجز.`, first: (h, x, g) => ` الأول ${x ? x + ' ' : ''}مع **${h}**${g}.`, next: (h, x, g) => ` اللي جاي ${x ? x + ' ' : ''}مع **${h}**${g}.`, on: 'اليوم', of: (g) => `، ${to(g).replace(/\*\*/g, '')}`,
    wait: (k) => ` ${ar3(k, 'واحد كيتسنى', 'جوج كيتسناو', 'كيتسناو', 'كيتسناو', n)} تأكدهم.`.replace('واحد كيتسنى تأكدهم', 'واحد كيتسنى تأكدو'), done: (k) => ` ${ar3(k, 'واحد آخر داز', 'جوج خرين دازو', 'خرين دازو', 'خرين دازو', n)}.`, gone: (k) => ` ${ar3(k, 'واحد ما جاش', 'جوج ما جاوش', 'ما جاوش', 'ما جاوش', n)}.`, off: (k) => ` ${ar3(k, 'واحد آخر تلغى', 'جوج خرين تلغاو', 'خرين تلغاو', 'خرين تلغاو', n)}.`, called: (P, k) => (k ? `${P}: **${ar3(k, 'حجز واحد تلغى', 'جوج حجوزات تلغاو', 'حجوزات تلغاو', 'حجز تلغى', n)}**.` : `${P} ما تلغى حتى حجز.`),
    ask: { 'no-bookings-yet': (i) => `ما كاين حتى حجز مسجل فـ Kiwi.${i.page ? ' كيتسجلو فصفحة الحجوزات.' : ''}`, 'bookings-not-on': () => 'الحجوزات ما مفعلينش فـ Kiwi ديالك. كتب لينا ونزيدوهم.', 'stays-on-their-page': () => 'الإقامات واللي جايين كاينين فصفحة الحجوزات. مازال ما كنحسبهمش هنا.' },
  }),
  az: ({ n, d, wd }) => ({
    B: (k) => (k === 1 ? 'reservation we7da' : `${n(k)} dyal reservations`), G: (k) => (k === 1 ? 'wa7ed' : `${n(k)} dyal nas`),
    P: { tonight: 'Had lila', today: 'Lyoum', tomorrow: 'Ghedda', coming: 'Li jayin', midday: 'Lyoum f lghda' }, day: (x, p) => `${wd(x)} ${d(x)}${p === 'evening' ? ' f lil' : p === 'midday' ? ' f lghda' : ''}`, span: (a, b) => `Mn ${d(a)} 7ta l ${d(b)}`, late: (P) => `${P} f lil`, noon: (P) => `${P} f lghda`,
    has: (P, b, g) => `${P} 3andek **${b}**${g ? ` l **${g}**` : ''}.`, one: (P, b, g, h, x) => `${P} 3andek **${b}**${g ? ` l **${g}**` : ''}, ${x ? x + ' ' : ''}m3a **${h}**.`, none: (P) => `${P} ma kayna 7ta reservation.`, first: (h, x, g) => ` Lwla ${x ? x + ' ' : ''}m3a **${h}**${g}.`, next: (h, x, g) => ` Li jaya ${x ? x + ' ' : ''}m3a **${h}**${g}.`, on: 'lyoum', of: (g) => `, l ${g}`,
    wait: (k) => (k === 1 ? ' We7da katsenna t2akedha.' : ` ${n(k)} kaytsennaw t2akedhom.`), done: (k) => (k === 1 ? ' We7da khra dazt.' : ` ${n(k)} khrin dazo.`), gone: (k) => (k === 1 ? ' We7da khra ma jatch.' : ` ${n(k)} khrin ma jawch.`), off: (k) => (k === 1 ? ' We7da khra tlghat.' : ` ${n(k)} khrin tlghaw.`), called: (P, k) => (k ? `${P}: **${k === 1 ? 'reservation we7da tlghat' : n(k) + ' dyal reservations tlghaw'}**.` : `${P} ma tlghat 7ta reservation.`),
    ask: { 'no-bookings-yet': (i) => `Ma kayna 7ta reservation msejla f Kiwi.${i.page ? ' Katsejel f page Réservations.' : ''}`, 'bookings-not-on': () => 'Les réservations ma m activinch f Kiwi dyalek. Kteb lina w nzidohom.', 'stays-on-their-page': () => 'Les séjours w les arrivées kaynin f page Réservations. Mazal ma kan7sebhomch hna.' },
  }),
};
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/* u : l'écriture des nombres et des dates (writer.mjs) → { line(f), ask } */
export function bookedWords(u, lang) {
  const w = (L[lang] || L.fr)(u), h = HOUR[lang] || HOUR.fr, who = (f) => (f.guests > f.bookings || f.bookings === 1 && f.guests > 1 ? w.G(f.guests) : '');
  const title = (f) => (f.until ? w.span(f.day, f.until) : f.when === 'tonight' || f.when === 'coming' ? w.P[f.when] : f.when === 'today' ? w.P[f.part === 'midday' ? 'midday' : 'today'] : f.when === 'tomorrow' ? (f.part === 'evening' ? w.late(w.P.tomorrow) : f.part === 'midday' ? w.noon(w.P.tomorrow) : w.P.tomorrow) : cap(w.day(f.day, f.part)));
  const where = (x, f) => (x.day && (x.day !== f.day || f.until) ? w.day(x.day) : x.today && (f.until || !/^(?:tonight|today)$/.test(f.when)) ? w.on : ''), party = (x) => (x.guests > 1 ? w.of(w.G(x.guests)) : '');
  return {
    ask: w.ask,
    line(f, a = {}) {
      if (f.bookings == null) return '';
      const P = title(f), x = f.next, more = (f.to_confirm ? w.wait(f.to_confirm) : '') + (f.done ? w.done(f.done) : '') + (f.did_not_come ? w.gone(f.did_not_come) : '') + (f.cancelled ? w.off(f.cancelled) : '');
      if (a.state === 'cancelled') return w.called(P, f.cancelled || 0);
      if (!f.bookings) return w.none(P) + more + (f.next_one ? w.next(h(f.next_one.at), where(f.next_one, f), party(f.next_one)) : '');
      if (f.bookings === 1 && (x || (f.list || [])[0])) { const y = x || f.list[0]; return w.one(P, w.B(1), who(f), h(y.at), f.until || !f.day ? where(y.day === f.day && !f.until ? {} : y, f) : '') + more; }
      return w.has(P, w.B(f.bookings), who(f)) + (x ? w[x.first ? 'first' : 'next'](h(x.at), where(x, f), party(x)) : '') + more;
    },
  };
}
