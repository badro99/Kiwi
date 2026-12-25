/* Kiwi AI · « combien je vends par jour ? » : la moyenne, puis sur combien de jours elle est comptée. Lu par lead/*.mjs.
 * `per` met l'argent devant ; `per_ticket`, les tickets (« combien de clients par jour ? ») ; `per_day`, ce qui reste au patron. */
const round = (x) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
const sales = (one) => ({ per: (f) => (f.average ? one(f, f.average) : ''), per_ticket: (f) => (f.average ? one(f, f.average, f.average.tickets > 0) : '') });
/* Ce qui reste, par jour d'ouverture : le même nombre de jours que la moyenne des ventes de l'outil. */
const kept = (one) => ({ per_day: (f) => { const open = f.average_sales_per_day_with_vat > 0 ? f.sales_with_vat / f.average_sales_per_day_with_vat : 0; return open ? one(f, f.result_before_income_tax / open) : ''; } });

export const rhythm = {
  fr: ({ m, n }, { s, when }) => {
    const low = (x) => x.charAt(0).toLowerCase() + x.slice(1), BY = { day: 'par jour', week: 'par semaine', month: 'par mois' };
    return { sales: sales((f, a, tk) => {
      const T = s(round(a.tickets), 'ticket', 'tickets'), over = a.per === 'day' ? s(a.over, f.seller ? 'jour' : 'jour d’ouverture', f.seller ? 'jours' : 'jours d’ouverture') : a.per === 'week' ? s(a.over, 'semaine', 'semaines') : `${n(a.over)} mois`, by = a.weekday ? '' : ` ${BY[a.per]}`, one = a.weekday ? `Un ${a.weekday}, ` : '', P = f.period.name;
      const head = f.what ? `**${f.what}** : ${one}vous en vendez en moyenne **${n(round(a.sold))}${by}**, soit ${m(a.amount)}.` : tk ? `${one || ''}${one ? 'vous faites' : 'Vous faites'} en moyenne **${T}${by}**, pour ${m(a.amount)}.` : f.seller ? `${one}**${f.seller}** vend en moyenne **${m(a.amount)}${by}**, en ${T}.` : `${one}${one ? 'vous' : 'Vous'} vendez en moyenne **${m(a.amount)}${by}**, en ${T}.`;
      return `${head} C’est la moyenne ${a.weekday ? P.replace(/^les /, 'des ') : `de ${over}, ${low(when(P))}`}.`;
    }), profit: kept((f, x) => `${x >= 0 ? 'Il vous reste' : 'Vous perdez'} en moyenne **${m(Math.abs(x))} par jour d’ouverture** une fois tout payé, avant l’impôt. ${when(f.period)}, cela fait ${m(f.result_before_income_tax)} sur ${m(f.sales_with_vat)} de ventes.`) };
  },
  en: ({ m, n }, { s, when }) => {
    const low = (x) => x.charAt(0).toLowerCase() + x.slice(1), BY = { day: 'a day', week: 'a week', month: 'a month' };
    return { sales: sales((f, a, tk) => {
      const T = s(round(a.tickets), 'ticket', 'tickets'), over = a.per === 'day' ? s(a.over, f.seller ? 'day' : 'open day', f.seller ? 'days' : 'open days') : a.per === 'week' ? s(a.over, 'week', 'weeks') : s(a.over, 'month', 'months'), by = a.weekday ? '' : ` ${BY[a.per]}`, one = a.weekday ? `On a ${a.weekday}, ` : '', You = one ? 'you' : 'You';
      const head = f.what ? `**${f.what}**: ${one ? low(one) : ''}you sell **${n(round(a.sold))}${by}** on average, ${m(a.amount)}.` : tk ? `${one}${You} get **${T}${by}** on average, for ${m(a.amount)}.` : f.seller ? `${one}**${f.seller}** sells **${m(a.amount)}${by}** on average, in ${T}.` : `${one}${You} sell **${m(a.amount)}${by}** on average, in ${T}.`;
      return `${head} That is the average of ${a.weekday ? f.period.name : `${over}, ${low(when(f.period.name))}`}.`;
    }), profit: kept((f, x) => `You ${x >= 0 ? 'keep' : 'lose'} **${m(Math.abs(x))} per open day** on average once everything is paid, before income tax. ${when(f.period)}, that is ${m(f.result_before_income_tax)} on ${m(f.sales_with_vat)} of sales.`) };
  },
  ar: ({ m, n }, { s, when, tickets, days }) => {
    const BY = { day: 'في اليوم', week: 'في الأسبوع', month: 'في الشهر' };
    return { sales: sales((f, a, tk) => {
      const T = tickets(round(a.tickets)), over = a.per === 'day' ? `${days(a.over)} من العمل` : a.per === 'week' ? s(a.over, 'أسبوع واحد', 'أسبوعين', 'أسابيع', 'أسبوعا') : s(a.over, 'شهر واحد', 'شهرين', 'أشهر', 'شهرا'), by = a.weekday ? '' : ` ${BY[a.per]}`, one = a.weekday ? `يوم ${a.weekday}، ` : '', P = f.period.name;
      const head = f.what ? `**${f.what}**: ${one}تبيع في المتوسط **${n(round(a.sold))}${by}**، أي ${m(a.amount)}.` : tk ? `${one}لديك في المتوسط **${T}${by}**، بقيمة ${m(a.amount)}.` : f.seller ? `${one}مبيعات **${f.seller}** في المتوسط **${m(a.amount)}${by}**، في ${T}.` : `${one}تبيع في المتوسط بـ **${m(a.amount)}${by}**، في ${T}.`;
      return `${head} هذا معدل ${a.weekday ? P : `${over}، ${when(P)}`}.`;
    }), profit: kept((f, x) => `${x >= 0 ? 'يبقى لك' : 'تخسر'} في المتوسط **${m(Math.abs(x))} في كل يوم عمل** بعد أداء كل شيء وقبل الضريبة على الدخل. ${when(f.period)}: ${m(f.result_before_income_tax)} من ${m(f.sales_with_vat)} مبيعات.`) };
  },
  dj: ({ m, n, cap }, { t, when, per, T, D }) => {
    const BY = { day: t('ف النهار', 'f nhar'), week: t('ف السيمانة', 'f simana'), month: t('ف الشهر', 'f ch7er') }, mean = t('ف المتوسط', 'f lmoyenne');
    return { sales: sales((f, a, tk) => {
      const k = T(round(a.tickets)), over = a.per === 'day' ? `${D(a.over)} ${t('د الخدمة', 'd lkhedma')}` : a.per === 'week' ? `${n(a.over)} ${t('د السيمانات', 'd simanat')}` : `${n(a.over)} ${t('د الشهور', 'd chhour')}`, by = a.weekday ? '' : ` ${BY[a.per]}`, one = a.weekday ? `${cap(per(f.period.name))}, ` : '', sell = t('كتبيع', one ? 'katbi3' : 'Katbi3');
      const head = f.what ? `**${f.what}**: ${one}${t('كتبيع', 'katbi3')} ${mean} **${n(round(a.sold))}${by}**, ${t('يعني', 'ya3ni')} ${m(a.amount)}.` : tk ? `${one}${t('كتدير', one ? 'katdir' : 'Katdir')} ${mean} **${k}${by}**, ${t('بـ', 'b')} ${m(a.amount)}.` : f.seller ? `${one}**${f.seller}** ${mean} **${m(a.amount)}${by}**, ${t('ف', 'f')} ${k}.` : `${one}${sell} ${mean} ${t('بـ', 'b')} **${m(a.amount)}${by}**, ${t('ف', 'f')} ${k}.`;
      return a.weekday ? head : `${head} ${t('محسوبة على', 'Me7souba 3la')} ${over}, ${per(f.period.name)}.`;
    }), profit: kept((f, x) => `${x >= 0 ? t('كيبقى ليك', 'Kayb9a lik') : t('كتخسر', 'Katkhser')} ${mean} **${m(Math.abs(x))} ${t('ف كل نهار د الخدمة', 'f koll nhar d lkhedma')}** ${t('من بعد ما تخلص كلشي وقبل الضريبة', 'men be3d ma tkhelles kolchi w 9bel l impôt')}. ${when(f.period)}: ${m(f.result_before_income_tax)} ${t('من', 'men')} ${m(f.sales_with_vat)} ${t('د البيع', 'd lbi3')}.`) };
  },
};
