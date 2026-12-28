/* Kiwi AI · ce qui se passe maintenant : quelqu'un travaille-t-il ce jour-là, combien de tables sont assises (core/shop.mjs ›
 * onDuty, seated). Rien d'accordé au nom : Kiwi ne sait pas si Imane est une femme. u → { shop_info(f), ask }. */
import { HOUR } from './shop.mjs';

const long = (min, h, m) => (min < 60 ? `${min}\u00a0${m}` : `${Math.floor(min / 60)}\u00a0${h}${min % 60 ? `\u00a0${String(min % 60).padStart(2, '0')}` : ''}`);
const blind = (f) => /^no schedule/.test(f.nothing || '');

const fr = (u) => {
  const { m, n, d, list } = u, h = HOUR.fr, on = (f) => `${f.weekday} ${d(f.day)}`, to = (p) => `de ${h(p.from)} à ${h(p.to)}`;
  return {
    /* Un prix essayé sur un article qui ne se vend pas : « vendez-en 1 700 % de plus » ne veut rien dire. */
    idle(f) { const w = f.what_if, tied = f.money_tied_up; return `À **${m(w.new_price)}** au lieu de ${m(f.price)}, ${w.new_margin_per_unit != null ? `il vous reste **${m(w.new_margin_per_unit)}** par vente. ` : ''}**${f.item}** ne s’est pas vendu ces 30 derniers jours${tied > 0 ? `, et ${m(tied)} dorment en rayon` : ''}. ${w.new_price < f.price ? 'Mieux vaut gagner peu et récupérer cet argent.' : 'Un prix plus haut ne l’aidera pas à partir.'}`; },
    raise: (f) => `Avec **${m(f.raise)} de plus**, ${f.person} touche **${m(f.net_received)} net**. Le poste vous coûte **${m(f.total_cost_per_month)} par mois** au lieu de ${m(f.cost_before)}, soit **${m(f.raise_costs_you_per_month, true)}**, charges comprises.`,
    shop_info(f) {
      if (f.person) {
        const X = `**${f.person}**`, p = f.planned;
        if (f.working_since) return `${X} travaille en ce moment, depuis ${h(f.working_since)}${f.on_break ? ' (en pause)' : ''}.${p ? ` Fin prévue à **${h(p.to)}**.` : ''}`;
        if (f.when === 'today') return f.came_at ? `${X} a pointé à ${h(f.came_at)} aujourd’hui, et a terminé.` : p ? `${X} : **${to(p)}** aujourd’hui. Pas encore de pointage.` : blind(f) ? `Je ne peux pas le dire pour ${X} : aujourd’hui, le planning est vide et personne n’a pointé.` : `${X} ne travaille pas aujourd’hui : ni au planning, ni au pointage.`;
        if (f.when === 'past') return f.came_at ? `Oui, ${X} était là ${on(f)}. Premier pointage à **${h(f.came_at)}**.` : p ? `${X} était au planning ${on(f)}, ${to(p)}, mais n’a pas pointé.` : blind(f) ? `Je ne peux pas le dire pour ${X} : rien n’est noté ${on(f)}, ni planning, ni pointage.` : `${X} n’était pas là ${on(f)} : ni au planning, ni au pointage.`;
        return p ? `${X} travaille ${on(f)}, **${to(p)}**.` : blind(f) ? `Le planning n’est pas encore rempli pour ${on(f)}. Vous le faites dans Équipe.` : `${X} n’est pas au planning ${on(f)}.`;
      }
      if (f.tables_occupied != null) return !f.tables_occupied ? 'Aucune table occupée en ce moment.' : f.tables_occupied === 1 ? `**Une table** occupée en ce moment : la ${f.longest.table}, depuis ${h(f.longest.since)}${f.ordered_so_far ? `, avec ${m(f.ordered_so_far)} de commandes` : ''}.` : `**${n(f.tables_occupied)} tables** occupées en ce moment${f.ordered_so_far ? `, avec **${m(f.ordered_so_far)}** de commandes` : ''}. La plus ancienne : la ${f.longest.table}, depuis ${h(f.longest.since)} (${long(f.longest.minutes, 'h', 'min')}).`;
      return '';
    },
    ask: { 'no-tables-here': () => 'Je ne vois aucune table dans Kiwi pour ce commerce.', 'ingredient-unknown': (i) => `Je ne trouve pas « ${i.asked} » dans le stock ni sur la carte.${(i.near || []).length ? ` Vous avez ${list(i.near)}.` : ''}`, 'nothing-asleep': () => 'Rien ne dort en rayon : tout ce que vous avez en stock s’est vendu ces deux derniers mois.' },
  };
};
const en = (u) => {
  const { m, n, d, list } = u, h = HOUR.en, on = (f) => `on ${f.weekday} ${d(f.day)}`, to = (p) => `from ${h(p.from)} to ${h(p.to)}`;
  return {
    idle(f) { const w = f.what_if, tied = f.money_tied_up; return `At **${m(w.new_price)}** instead of ${m(f.price)}, ${w.new_margin_per_unit != null ? `you keep **${m(w.new_margin_per_unit)}** a sale. ` : ''}**${f.item}** has not sold in the last 30 days${tied > 0 ? `, with ${m(tied)} tied up on the shelf` : ''}. ${w.new_price < f.price ? 'Better a small gain and that money back.' : 'A higher price will not help it move.'}`; },
    raise: (f) => `With **${m(f.raise)} more**, ${f.person} takes home **${m(f.net_received)} net**. The job costs you **${m(f.total_cost_per_month)} a month** instead of ${m(f.cost_before)}, so **${m(f.raise_costs_you_per_month, true)}**, charges included.`,
    shop_info(f) {
      if (f.person) {
        const X = `**${f.person}**`, p = f.planned;
        if (f.working_since) return `${X} is working right now, since ${h(f.working_since)}${f.on_break ? ' (on a break)' : ''}.${p ? ` Due to finish at **${h(p.to)}**.` : ''}`;
        if (f.when === 'today') return f.came_at ? `${X} clocked in at ${h(f.came_at)} today, and has finished.` : p ? `${X}: **${to(p)}** today. Not clocked in yet.` : blind(f) ? `I can’t tell for ${X}: today the schedule is empty and nobody has clocked in.` : `${X} is not working today: not on the schedule, no clock-in.`;
        if (f.when === 'past') return f.came_at ? `Yes, ${X} was there ${on(f)}. First clock-in at **${h(f.came_at)}**.` : p ? `${X} was on the schedule ${on(f)}, ${to(p)}, but did not clock in.` : blind(f) ? `I can’t tell for ${X}: nothing is recorded ${on(f)}, no schedule and no clock-in.` : `${X} was not there ${on(f)}: not on the schedule, no clock-in.`;
        return p ? `${X} works ${on(f)}, **${to(p)}**.` : blind(f) ? `The schedule is not filled in yet for ${f.weekday} ${d(f.day)}. You do that in Team.` : `${X} is not on the schedule ${on(f)}.`;
      }
      if (f.tables_occupied != null) return !f.tables_occupied ? 'No table is occupied right now.' : f.tables_occupied === 1 ? `**One table** is occupied right now: ${f.longest.table}, since ${h(f.longest.since)}${f.ordered_so_far ? `, with ${m(f.ordered_so_far)} ordered` : ''}.` : `**${n(f.tables_occupied)} tables** are occupied right now${f.ordered_so_far ? `, with **${m(f.ordered_so_far)}** ordered` : ''}. The longest: ${f.longest.table}, since ${h(f.longest.since)} (${long(f.longest.minutes, 'h', 'min')}).`;
      return '';
    },
    ask: { 'no-tables-here': () => 'I see no tables in Kiwi for this shop.', 'ingredient-unknown': (i) => `I cannot find “${i.asked}” in the stock or on the menu.${(i.near || []).length ? ` You have ${list(i.near)}.` : ''}`, 'nothing-asleep': () => 'Nothing is asleep on your shelves: everything in stock has sold in the last two months.' },
  };
};
const ar = (u) => {
  const { m, n, d, list } = u, h = HOUR.ar, on = (f) => `يوم ${f.weekday} ${d(f.day)}`, to = (p) => `من ${h(p.from)} إلى ${h(p.to)}`;
  return {
    idle(f) { const w = f.what_if, tied = f.money_tied_up; return `بـ **${m(w.new_price)}** بدل ${m(f.price)}، ${w.new_margin_per_unit != null ? `يبقى لك **${m(w.new_margin_per_unit)}** في كل بيع. ` : ''}لم يُبع **${f.item}** خلال آخر 30 يوما${tied > 0 ? `، و${m(tied)} راكدة في الرف` : ''}. ${w.new_price < f.price ? 'ربح قليل مع استرجاع هذا المال أفضل.' : 'ثمن أعلى لن يساعد على بيعه.'}`; },
    raise: (f) => `بزيادة **${m(f.raise)}**، يصبح الأجر الصافي لـ ${f.person} **${m(f.net_received)}**. التكلفة عليك **${m(f.total_cost_per_month)} في الشهر** بدل ${m(f.cost_before)}، أي **${m(f.raise_costs_you_per_month, true)}** مع الاشتراكات.`,
    shop_info(f) {
      if (f.person) {
        const X = `**${f.person}**`, p = f.planned;
        if (f.working_since) return `${X} في العمل الآن، منذ ${h(f.working_since)}${f.on_break ? ' (في استراحة)' : ''}.${p ? ` نهاية الدوام المقررة: **${h(p.to)}**.` : ''}`;
        if (f.when === 'today') return f.came_at ? `${X}: حضور مسجل اليوم على الساعة ${h(f.came_at)}، وانتهى الدوام.` : p ? `${X}: **${to(p)}** اليوم. لم يُسجل الحضور بعد.` : blind(f) ? `لا أستطيع الجواب عن ${X}: جدول اليوم فارغ ولم يسجل أحد حضوره.` : `لا عمل لـ ${X} اليوم: لا في الجدول ولا في الحضور.`;
        if (f.when === 'past') return f.came_at ? `نعم، حضور ${X} مسجل ${on(f)}، على الساعة **${h(f.came_at)}**.` : p ? `كان اسم ${X} في الجدول ${on(f)}، ${to(p)}، دون تسجيل أي حضور.` : blind(f) ? `لا أستطيع الجواب عن ${X}: لا شيء مسجل ${on(f)}، لا جدول ولا حضور.` : `لا عمل لـ ${X} ${on(f)}: لا في الجدول ولا في الحضور.`;
        return p ? `دوام ${X} ${on(f)}: **${to(p)}**.` : blind(f) ? `جدول ${f.weekday} ${d(f.day)} غير مملوء بعد. املأه في صفحة الفريق.` : `اسم ${X} ليس في الجدول ${on(f)}.`;
      }
      if (f.tables_occupied != null) return !f.tables_occupied ? 'لا توجد أي طاولة مشغولة الآن.' : f.tables_occupied === 1 ? `**طاولة واحدة** مشغولة الآن: ${f.longest.table}، منذ ${h(f.longest.since)}${f.ordered_so_far ? `، بطلبات قيمتها ${m(f.ordered_so_far)}` : ''}.` : `الطاولات المشغولة الآن: **${n(f.tables_occupied)}**${f.ordered_so_far ? `، بطلبات قيمتها **${m(f.ordered_so_far)}**` : ''}. الأقدم: ${f.longest.table}، منذ ${h(f.longest.since)} (${long(f.longest.minutes, 'س', 'د')}).`;
      return '';
    },
    ask: { 'no-tables-here': () => 'لا أرى أي طاولة في Kiwi لهذا المحل.', 'ingredient-unknown': (i) => `لا أجد «${i.asked}» في المخزون ولا في القائمة.${(i.near || []).length ? ` لديك ${list(i.near)}.` : ''}`, 'nothing-asleep': () => 'لا شيء راكد في الرف: كل ما في المخزون بيع منه خلال الشهرين الأخيرين.' },
  };
};
const DAY = { lundi: 'tnin', mardi: 'tlat', mercredi: 'larb3', jeudi: 'lkhmis', vendredi: 'jem3a', samedi: 'sebt', dimanche: 'l7edd' };
const darija = (z) => (u) => {
  const { m, n, d, list } = u, t = (a, b) => (z ? b : a), h = z ? HOUR.az : HOUR.ar, on = (f) => `${t('نهار', 'nhar')} ${z ? DAY[f.weekday] || f.weekday : f.weekday} ${d(f.day)}`, to = (p) => `${t('من', 'men')} ${h(p.from)} ${t('حتى لـ', 'tal')} ${h(p.to)}`;
  return {
    idle(f) { const w = f.what_if, tied = f.money_tied_up; return `${t('بـ', 'B')} **${m(w.new_price)}** ${t('بلاصت', 'blast')} ${m(f.price)}, ${w.new_margin_per_unit != null ? `${t('كيبقى ليك', 'kayb9a lik')} **${m(w.new_margin_per_unit)}** ${t('ف كل بيعة', 'f kol bi3a')}. ` : ''}**${f.item}** ${t('ما تباعش هاد 30 يوم', 'ma tba3ch had 30 yom')}${tied > 0 ? `${t('، و', ', w')} ${m(tied)} ${t('راكدة ف الراف', 'rakda f rayon')}` : ''}. ${w.new_price < f.price ? t('حسن تربح شوية وترجع هاد الفلوس.', '7sen terbe7 chwiya w trejje3 had lflous.') : t('الثمن طالع ما غاديش يعاونو يتباع.', 'Taman tale3 ma ghadich y3awno ytba3.')}`; },
    raise: (f) => `${t('إلا زدتي', 'Ila zedti')} **${m(f.raise)}**, ${f.person} ${t('كيشد', 'kaychedd')} **${m(f.net_received)} net**. ${t('كيتقام عليك بـ', 'Kayt9am 3lik b')} **${m(f.total_cost_per_month)}** ${t('ف الشهر بلاصت', 'f chher blast')} ${m(f.cost_before)}, ${t('يعني', 'ya3ni')} **${m(f.raise_costs_you_per_month, true)}** ${t('مع الشارج', 'm3a les charges')}.`,
    shop_info(f) {
      if (f.person) {
        const X = `**${f.person}**`, p = f.planned;
        if (f.working_since) return `${X} ${t('ف الخدمة دابا، من', 'f lkhedma daba, men')} ${h(f.working_since)}${f.on_break ? t(' (ف لاپوز)', ' (f la pause)') : ''}.${p ? ` ${t('الخدمة كتسالي مع', 'Lkhedma katsali m3a')} **${h(p.to)}**.` : ''}`;
        if (f.when === 'today') return f.came_at ? `${X}: ${t('البوانطاج اليوم مع', 'pointage lyoum m3a')} ${h(f.came_at)}، ${t('والخدمة سالات', 'w lkhedma salat')}.`.replace('،', t('،', ',')) : p ? `${X}: **${to(p)}** ${t('اليوم. باقي ما كاين بوانطاج.', 'lyoum. Ba9i ma kayn pointage.')}` : blind(f) ? `${t('ما نقدرش نقول ليك على', 'Ma n9derch ngoul lik 3la')} ${X}: ${t('البلانينگ ديال اليوم خاوي وحتى واحد ما بوانطا.', 'planning dyal lyoum khawi w 7ta wa7ed ma pointa.')}` : `${t('ما كاينة حتى خدمة لـ', 'Ma kayna 7ta khedma l')} ${X} ${t('اليوم: لا ف البلانينگ، لا ف البوانطاج.', 'lyoum: la f planning, la f pointage.')}`;
        if (f.when === 'past') return f.came_at ? `${t('آه، كاين البوانطاج ديال', 'Ah, kayn pointage dyal')} ${X} ${on(f)}, ${t('مع', 'm3a')} **${h(f.came_at)}**.`.replace(/, /, t('، ', ', ')) : p ? `${X} ${t('كان ف البلانينگ', 'kan f planning')} ${on(f)} (${to(p)})${t('، وما كاين حتى بوانطاج.', ', w ma kayn 7ta pointage.')}` : blind(f) ? `${t('ما نقدرش نقول ليك على', 'Ma n9derch ngoul lik 3la')} ${X}: ${t('ما مكتوب والو', 'ma mektoub walou')} ${on(f)}.` : `${t('ما كانت حتى خدمة لـ', 'Ma kant 7ta khedma l')} ${X} ${on(f)}: ${t('لا ف البلانينگ، لا ف البوانطاج.', 'la f planning, la f pointage.')}`;
        return p ? `${t('الخدمة ديال', 'Lkhedma dyal')} ${X} ${on(f)}: **${to(p)}**.` : blind(f) ? `${t('البلانينگ باقي ما عامرش', 'Planning ba9i ma 3amerch')} ${on(f)}. ${t('عمرو ف الفريق.', '3emmro f Équipe.')}` : `${X} ${t('ما كاينش ف البلانينگ', 'ma kaynch f planning')} ${on(f)}.`;
      }
      if (f.tables_occupied != null) return !f.tables_occupied ? t('ما كاينة حتى طابلة عامرة دابا.', 'Ma kayna 7ta tabla 3amra daba.') : f.tables_occupied === 1 ? `**${t('طابلة وحدة', 'Tabla we7da')}** ${t('عامرة دابا', '3amra daba')}: ${f.longest.table}, ${t('من', 'men')} ${h(f.longest.since)}${f.ordered_so_far ? `, ${t('بـ', 'b')} ${m(f.ordered_so_far)}` : ''}.`.replace(/, /g, t('، ', ', ')) : `${t('الطبالي العامرين دابا', 'Tbali li 3amrin daba')}: **${n(f.tables_occupied)}**${f.ordered_so_far ? `${t('، الطلبات فيهم', ', les commandes fihom')} **${m(f.ordered_so_far)}**` : ''}. ${t('اللي بدات هي الأولى', 'Li bdat hiya lewla')}: ${f.longest.table}, ${t('من', 'men')} ${h(f.longest.since)} (${long(f.longest.minutes, t('س', 'h'), t('د', 'min'))}).`.replace(/, /g, t('، ', ', '));
      return '';
    },
    ask: { 'no-tables-here': () => t('ما كنشوف حتى طابلة ف Kiwi عند هاد المحل.', 'Ma kanchouf 7ta tabla f Kiwi 3nd had lme7el.'), 'ingredient-unknown': (i) => `${t('ما لقيتش', 'Ma l9itch')} « ${i.asked} » ${t('لا ف الستوك لا ف المونو', 'la f stock la f menu')}.${(i.near || []).length ? ` ${t('عندك', '3endek')} ${list(i.near)}.` : ''}`, 'nothing-asleep': () => t('حتى حاجة ما راكدة ف الراف: كلشي اللي ف الستوك تباع منو ف هاد الشهرين.', '7ta 7aja ma rakda f rayon: kolchi li f stock tba3 mno f had chehrayn.') },
  };
};
export const LIVE = { fr, en, ar, dj: darija(false), az: darija(true) };
