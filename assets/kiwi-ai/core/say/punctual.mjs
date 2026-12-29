/* Kiwi AI · les phrases des retards (core/punctual.mjs), dans les cinq écritures.
 * Un retard se dit avec ses minutes, jamais avec un reproche ; quand Kiwi ne peut pas savoir, il le dit. */
const plural = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
const span = (min, unit, hour) => { const h = Math.floor(min / 60), r = min % 60; return min < 60 ? unit(min) : hour(h, r ? String(r).padStart(2, '0') : ''); };
const L = {
  fr: { late: (n) => `${n} retard${n > 1 ? 's' : ''}`, days: (n) => `${n} jour${n > 1 ? 's' : ''}`, dur: (x) => span(x, (k) => `${k} minute${k > 1 ? 's' : ''}`, (h, r) => `${h}\u00a0h${r ? `\u00a0${r}` : ''}`), on: (d) => `le ${d}`,
    empty: (P) => `${P}, le planning d’Équipe est vide. Sans heure prévue, je ne peux pas dire qui est en retard. Remplissez-le, et je le comparerai aux pointages.`,
    most: (P, a, w) => `${P}, c’est **${a}** qui a le plus de retards : **${w.late} en ${w.days}**, ${w.total} en tout, le plus long de ${w.longest} ${w.on}.`, once: (P, a, w) => `${P}, **${a}** a un seul retard en ${w.days} : **${w.longest}**, ${w.on}.`, one: (P, a, w) => `${P}, **${a}** a **${w.late} en ${w.days}**, ${w.total} en tout. Le plus long : ${w.longest}, ${w.on}.`, zero: (P, a, w) => `${P}, **aucun retard** pour **${a}** en ${w.days}.`,
    then: (l) => `Ensuite ${l}.`, small: (l, x) => `Pour ${l}, jamais plus de ${x}.`, none: (P, n) => `${P}, **personne n’est arrivé en retard** : ${n} débuts de journée prévus, tous à l’heure ou à cinq minutes près.`, nobody: (P) => `${P}, **personne n’est arrivé en retard**.`,
    absent: (l) => `Au planning, mais sans pointage : ${l}.`, today: (l) => `Pas encore de pointage aujourd’hui : ${l}.`, at: (h) => `prévu à ${h}`, silent: (l) => `Aucun pointage depuis un mois pour ${l} : je ne peux rien en dire.`, partly: (a, b) => `Le planning n’est rempli que pour ${a} jour${a > 1 ? 's' : ''} sur ${b}.` },
  en: { late: (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`), days: (n) => `${n} day${n > 1 ? 's' : ''}`, dur: (x) => span(x, (k) => `${k} minute${k > 1 ? 's' : ''}`, (h, r) => `${h} h${r ? ` ${r}` : ''}`), on: (d) => `on ${d}`,
    empty: (P) => `${P}, the schedule in Team is empty. With no planned start, I can’t say who is late. Fill it in and I will compare it with the clock-ins.`,
    most: (P, a, w) => `${P}, **${a}** was late the most: **${w.late} in ${w.days}**, ${w.total} in all, the longest ${w.longest} ${w.on}.`, once: (P, a, w) => `${P}, **${a}** was late only once in ${w.days}: **${w.longest}**, ${w.on}.`, one: (P, a, w) => `${P}, **${a}** was late **${w.late} in ${w.days}**, ${w.total} in all. The longest: ${w.longest}, ${w.on}.`, zero: (P, a, w) => `${P}, **${a}** was **never late** in ${w.days}.`,
    then: (l) => `Then ${l}.`, small: (l, x) => `For ${l}, never more than ${x}.`, none: (P, n) => `${P}, **nobody was late**: ${n} planned starts, all on time or within five minutes.`, nobody: (P) => `${P}, **nobody was late**.`,
    absent: (l) => `On the schedule but with no clock-in: ${l}.`, today: (l) => `Not clocked in yet today: ${l}.`, at: (h) => `due at ${h}`, silent: (l) => `No clock-in for a month from ${l}, so I can’t say anything there.`, partly: (a, b) => `The schedule is filled in for only ${a} day${a > 1 ? 's' : ''} out of ${b}.` },
  ar: { late: (n) => plural(n, 'تأخير واحد', 'تأخيران', 'تأخيرات', 'تأخيرا'), days: (n) => plural(n, 'يوم واحد', 'يومين', 'أيام', 'يوما'), dur: (x) => span(x, (k) => plural(k, 'دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'), (h, r) => `${h} س${r ? ` و${r} د` : ''}`), on: (d) => `يوم ${d}`,
    empty: (P) => `${P}، جدول العمل فارغ في صفحة الفريق. بدون ساعة محددة لا أستطيع أن أقول من تأخر. املأه وسأقارنه بتسجيل الحضور.`,
    most: (P, a, w) => `${P}، أكثر التأخيرات لدى **${a}**: **${w.late} في ${w.days}**، والمجموع ${w.total}، وأطولها ${w.longest} ${w.on}.`, once: (P, a, w) => `${P}، تأخير واحد فقط لدى **${a}** في ${w.days}: **${w.longest}** ${w.on}.`, one: (P, a, w) => `${P}، لدى **${a}** **${w.late} في ${w.days}**، والمجموع ${w.total}. أطولها: ${w.longest} ${w.on}.`, zero: (P, a, w) => `${P}، **لا تأخير** لدى **${a}** في ${w.days}.`,
    then: (l) => `ثم ${l}.`, small: (l, x) => `أما ${l}، فلم يتجاوز التأخير ${x}.`, none: (P, n) => `${P}، **لم يتأخر أحد**: كل بدايات العمل المبرمجة (${n}) كانت في وقتها أو بفارق خمس دقائق.`, nobody: (P) => `${P}، **لم يتأخر أحد**.`,
    absent: (l) => `في الجدول دون أي تسجيل حضور: ${l}.`, today: (l) => `لم يسجل حضورهم بعد اليوم: ${l}.`, at: (h) => `الموعد ${h}`, silent: (l) => `لا يوجد أي تسجيل حضور منذ شهر لدى ${l}، فلا أستطيع أن أقول شيئا.`, partly: (a, b) => `الجدول مملوء ل${plural(a, 'يوم واحد', 'يومين', 'أيام', 'يوما')} فقط من أصل ${b}.` },
  dj: { late: (n) => plural(n, 'تعطيلة وحدة', 'جوج تعطيلات', 'تعطيلات', 'تعطيلة'), days: (n) => plural(n, 'نهار واحد', 'يوماين', 'أيام', 'يوم'), dur: (x) => span(x, (k) => (k === 1 ? 'دقيقة' : `${k} ${k <= 10 ? 'دقايق' : 'دقيقة'}`), (h, r) => `${h} س${r ? ` و${r} د` : ''}`), on: (d) => `نهار ${d}`,
    empty: (P) => `${P}، البلانينگ خاوي ف صفحة الفريق. بلا ساعة محددة ما نقدرش نقول شكون تعطل. عمرو، ونقارنو مع البوانطاج.`,
    most: (P, a, w) => `${P}، أكتر التعطيلات عند **${a}**: **${w.late} ف ${w.days}**، ${w.total} ف المجموع، وأطول وحدة ${w.longest} ${w.on}.`, once: (P, a, w) => `${P}، تعطيلة وحدة عند **${a}** ف ${w.days}: **${w.longest}** ${w.on}.`, one: (P, a, w) => `${P}، عند **${a}** **${w.late} ف ${w.days}**، ${w.total} ف المجموع. أطول وحدة: ${w.longest} ${w.on}.`, zero: (P, a, w) => `${P}، **حتى تعطيلة** عند **${a}** ف ${w.days}.`,
    then: (l) => `من بعد ${l}.`, small: (l, x) => `عند ${l}، التعطيل عمرو ما فات ${x}.`, none: (P, n) => `${P}، **حتى واحد ما تعطل**: كاع البديات اللي ف البلانينگ (${n}) كانو ف الوقت، ولا بفرق 5 دقايق.`, nobody: (P) => `${P}، **حتى واحد ما تعطل**.`,
    absent: (l) => `ف البلانينگ وما كاين حتى بوانطاج: ${l}.`, today: (l) => `باقي ما كاين بوانطاج اليوم: ${l}.`, at: (h) => `مع ${h}`, silent: (l) => `ما كاين حتى بوانطاج هادي شهر عند ${l}، ما نقدر نقول والو.`, partly: (a, b) => `البلانينگ معمر غير ل${plural(a, 'نهار واحد', 'يوماين', 'أيام', 'يوم')} من ${b}.` },
  az: { late: (n) => `${n} retard${n > 1 ? 's' : ''}`, days: (n) => (n === 1 ? 'nhar wa7ed' : n === 2 ? 'youmayn' : `${n} ${n <= 10 ? 'iyam' : 'youm'}`), dur: (x) => span(x, (k) => (k === 1 ? 'd9i9a' : `${k} ${k <= 10 ? 'd9aye9' : 'd9i9a'}`), (h, r) => `${h}\u00a0h${r ? `\u00a0${r}` : ''}`), on: (d) => `nhar ${d}`,
    empty: (P) => `${P}, le planning khawi f la page Équipe. Bla sa3a m7edda ma n9derch n9oul chkoun t3ettel. 3emmrou, w n9arnou m3a le pointage.`,
    most: (P, a, w) => `${P}, akter retards 3end **${a}**: **${w.late} f ${w.days}**, ${w.total} f lmejmou3, w atwel wa7ed ${w.longest} ${w.on}.`, once: (P, a, w) => `${P}, retard wa7ed 3end **${a}** f ${w.days}: **${w.longest}** ${w.on}.`, one: (P, a, w) => `${P}, 3end **${a}** **${w.late} f ${w.days}**, ${w.total} f lmejmou3. Atwel wa7ed: ${w.longest} ${w.on}.`, zero: (P, a, w) => `${P}, **7ta retard** 3end **${a}** f ${w.days}.`,
    then: (l) => `Men be3d ${l}.`, small: (l, x) => `3end ${l}, retard 3emmrou ma fat ${x}.`, none: (P, n) => `${P}, **7ta wa7ed ma t3ettel**: ga3 lbedyat li f le planning (${n}) kanou f lwe9t, wla b far9 5 d9aye9.`, nobody: (P) => `${P}, **7ta wa7ed ma t3ettel**.`,
    absent: (l) => `F le planning w ma kayn 7ta pointage: ${l}.`, today: (l) => `Ba9i ma kayn pointage lyouma: ${l}.`, at: (h) => `m3a ${h}`, silent: (l) => `Ma kayn 7ta pointage hadi chher 3end ${l}, ma n9der n9oul walou.`, partly: (a, b) => `Le planning m3emmer ghir l ${a} iyam men ${b}.` },
};
/* Une ou deux personnes qu'on remarque, puis tous ceux qui n'ont que quelques minutes, d'un seul trait. */
export function punctualWords(u, lang, when) {
  const W = L[lang] || L.fr, few = 10, more = (k) => ({ fr: `${k} autres`, en: `${k} others`, ar: `${k} آخرون`, dj: `${k} خرين`, az: `${k} khrin` }[lang] || String(k));
  const words = (x) => ({ late: W.late(x.times_late), days: W.days(x.planned_days), total: W.dur(x.minutes_late), longest: x.longest ? W.dur(x.longest.minutes) : '', on: x.longest ? W.on(u.d(x.longest.date)) : '' });
  return (f, a = {}) => {
    const P = when(f.period), R = f.people || [], late = R.filter((x) => x.times_late), out = [], silent = f.never_clocks_in || []; if (!f.planned_starts && !silent.length) return W.empty(P);
    const quiet = silent.length ? W.silent(u.list(silent)) : ''; if (!R.length) return quiet || W.empty(P);
    if (a.person && R.length === 1) out.push(!late.length ? W.zero(P, R[0].name, words(R[0])) : R[0].times_late === 1 ? W.once(P, R[0].name, words(R[0])) : W.one(P, R[0].name, words(R[0])));
    else if (!late.length) out.push(R.some((x) => x.absent || x.not_clocked_in_today) ? W.nobody(P) : W.none(P, f.planned_starts));
    else {
      const [x, ...rest] = late, long = rest.filter((y) => y.longest.minutes >= few), tiny = rest.filter((y) => y.longest.minutes < few);
      out.push((x.times_late === 1 ? W.once : W.most)(P, x.name, words(x))); if (long.length) out.push(W.then(u.some(long.map((y) => `${y.name} (${W.late(y.times_late)}, ${W.dur(y.minutes_late)})`), 3, more)));
      if (tiny.length) out.push(W.small(u.some(tiny.map((y) => y.name), 4, more), W.dur(Math.max(...tiny.map((y) => y.longest.minutes)))));
    }
    const gone = R.flatMap((x) => (x.absent || []).map((day) => `${a.person && R.length === 1 ? '' : x.name + ' '}${W.on(u.d(day))}`)), here = R.filter((x) => x.not_clocked_in_today).map((x) => `${x.name} (${W.at(x.not_clocked_in_today)})`);
    if (gone.length) out.push(W.absent(u.some(gone, 4, more))); if (here.length) out.push(W.today(u.list(here))); if (quiet) out.push(quiet);
    if (f.days_with_a_schedule < f.days_asked * 0.6) out.push(W.partly(f.days_with_a_schedule, f.days_asked)); return out.join(' ');
  };
}
