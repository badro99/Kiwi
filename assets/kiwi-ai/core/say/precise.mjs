/* Kiwi AI · la même réponse, dans l'unité demandée : le seuil en tickets par jour ou par mois, le gain d'un prix par jour,
 * une marge « nette » qui dit ce qu'elle ne compte pas. */
import { writer } from './writer.mjs';

export function preciseWords(lang) {
  const u = writer(lang), n = u.n, m = u.m, pick = (o) => o[lang] || o.fr, k = (v) => Math.ceil(v), some = (v, one, many) => `${n(v)} ${v === 1 || lang === 'fr' && v < 2 ? one : many}`;
  const day = (f) => f.break_even_sales_per_day_with_vat, sold = (f) => f.average_sales_per_day_with_vat;
  const tickets = (f) => {
    const b = day(f), t = f.average_ticket; if (!(b > 0) || !(t > 0)) return ''; const x = n(k(b / t)), now = n(Math.round(sold(f) / t));
    return pick({ fr: `Il vous faut environ **${x} tickets par jour** pour couvrir vos frais : ${m(b)} de ventes, à ${m(t)} le ticket en moyenne. Vous en faites ${now} par jour.`, en: `You need about **${x} tickets a day** to cover your costs: ${m(b)} of sales, at ${m(t)} a ticket on average. You make ${now} a day.`,
      ar: `تحتاج إلى حوالي **${x} تذكرة في اليوم** لتغطية مصاريفك: ${m(b)} من المبيعات، بمعدل ${m(t)} للتذكرة. أنت تحقق ${now} في اليوم.`, dj: `خاصك تقريبا **${x} تيكي ف النهار** باش تغطي المصاريف: ${m(b)} ديال البيع، بمعدل ${m(t)} للتيكي. نتا كدير ${now} ف النهار.`, az: `Khassek t9riban **${x} ticket f nhar** bach tghetti les charges: ${m(b)} d lbi3, b ${m(t)} l ticket f lmoyenne. Nta katdir ${now} f nhar.` });
  };
  const month = (f) => {
    const b = day(f); if (!(b > 0)) return ''; const x = m(Math.round(b * 30.4 / 100) * 100), now = m(Math.round(sold(f) * 30.4 / 100) * 100);
    return pick({ fr: `Vous gagnez de l’argent à partir de **${x} de ventes par mois**, soit ${m(b)} par jour. À votre rythme, vous en faites environ ${now} par mois.`, en: `You start making money at **${x} of sales a month**, or ${m(b)} a day. At your pace, you make about ${now} a month.`,
      ar: `تبدأ في الربح ابتداء من **${x} من المبيعات في الشهر**، أي ${m(b)} في اليوم. بوتيرتك الحالية تحقق حوالي ${now} في الشهر.`, dj: `كتبدا تربح ملي كتبيع بـ **${x} ف الشهر**، يعني ${m(b)} ف النهار. بهاد الإيقاع كدير تقريبا ${now} ف الشهر.`, az: `Katbda terbe7 melli katbi3 b **${x} f chher**, ya3ni ${m(b)} f nhar. B had rythme katdir t9riban ${now} f chher.` });
  };
  const margin = (f) => {
    if (typeof f.cost !== 'number' || f.margin_per_unit == null) return ''; const g = m(f.margin_per_unit), p = u.p ? u.p(f.margin_pct) : `${f.margin_pct} %`, name = `**${f.item}**`;
    return pick({ fr: `${name} vous laisse **${g}** par vente (${p}), une fois la marchandise payée. Ce n’est pas encore votre net : le loyer, les salaires et l’impôt se paient sur l’ensemble des ventes, pas article par article.`, en: `${name} leaves you **${g}** a sale (${p}) once the goods are paid. That is not your net yet: rent, salaries and tax are paid out of all your sales, not item by item.`,
      ar: `يبقى لك من ${name} **${g}** في كل بيعة (${p}) بعد أداء ثمن السلعة. هذا ليس الصافي بعد: الكراء والأجور والضريبة تؤدى من مجموع المبيعات، وليس من كل صنف.`, dj: `${name} كيخلي ليك **${g}** ف كل بيعة (${p}) من بعد ثمن السلعة. هادشي ماشي هو الصافي: الكرا والخلاص والضريبة كيتخلصو من البيع كامل، ماشي من كل صنف.`, az: `${name} kaykhelli lik **${g}** f koll bi3a (${p}) men be3d taman d sel3a. Hadchi machi howa safi: lkra, lkhlas w l impôt kaytkhelsou men lbi3 kaml, machi men koll article.` });
  };
  const perDay = (f) => {
    const w = f.if_price_changes || f.what_if; if (!w || w.warning || w.effect_per_month_if_same_quantity == null) return ''; const v = w.effect_per_month_if_same_quantity / 30, x = m(Math.abs(Math.round(v * 100) / 100)), up = v >= 0, M = m(Math.abs(w.effect_per_month_if_same_quantity)), N = m(w.new_price), O = m(f.price);
    return pick({ fr: `À **${N}** au lieu de ${O}, vous ${up ? 'gagnez' : 'perdez'} environ **${x} par jour** ${up ? 'de plus' : ''}, soit ${M} par mois, si vous en vendez autant.`, en: `At **${N}** instead of ${O}, you ${up ? 'make' : 'lose'} about **${x} ${up ? 'more ' : ''}a day**, or ${M} a month, if you sell as many.`,
      ar: `بـ **${N}** بدل ${O}، ${up ? 'تربح' : 'تخسر'} حوالي **${x} في اليوم**، أي ${M} في الشهر، إذا بعت نفس الكمية.`, dj: `بـ **${N}** بلاصة ${O}، ${up ? 'كتربح' : 'كتخسر'} تقريبا **${x} ف النهار**، يعني ${M} ف الشهر، إلا بعتي نفس الكمية.`, az: `B **${N}** f blast ${O}, ${up ? 'katrbe7' : 'katkhser'} t9riban **${x} f nhar**, ya3ni ${M} f chher, ila b3ti nefs lkemmiya.` });
  };
  /* « Karim est venu hier ? » : oui ou non, ce jour-là, puis sa dernière visite. */
  const came = (f) => {
    const x = f.client, P = f.period; if (!x || !P) return ''; const v = x.visits, c = x.last_visit_days_ago, N = `**${x.name}**`, S = m(x.spent), k0 = c < 1;
    const last = v ? '' : pick({ fr: ` Sa dernière visite : ${k0 ? 'aujourd’hui' : `il y a ${some(c, 'jour', 'jours')}`}.`, en: ` Last visit: ${k0 ? 'today' : `${some(c, 'day', 'days')} ago`}.`, ar: ` آخر زيارة: ${k0 ? 'اليوم' : `قبل ${n(c)} يوما`}.`, dj: ` آخر مرة جا: ${k0 ? 'اليوم' : `هادي ${n(c)} يوم`}.`, az: ` Akher merra ja: ${k0 ? 'lyouma' : `hadi ${n(c)} youm`}.` });
    return pick(v ? { fr: `Oui : ${N} est venu·e **${n(v)} fois** (${P}), pour ${S}.`, en: `Yes: ${N} came **${some(v, 'time', 'times')}** (${P}), for ${S}.`, ar: `نعم: زيارات ${N} (${P}): **${n(v)}**، بقيمة ${S}.`, dj: `إيه: الزيارات ديال ${N} (${P}): **${n(v)}**، بـ ${S}.`, az: `Iyeh: les visites dyal ${N} (${P}): **${n(v)}**, b ${S}.` }
      : { fr: `Aucune visite de ${N} enregistrée : ${P}.${last}`, en: `No visit from ${N} on record: ${P}.${last}`, ar: `لا توجد أي زيارة مسجلة لـ ${N}: ${P}.${last}`, dj: `ما كاينة حتى زيارة مسجلة ديال ${N}: ${P}.${last}`, az: `Ma kayna 7ta visite msejjla dyal ${N}: ${P}.${last}` });
  };
  /* « Nadia a été absente combien de fois ? » : les jours prévus sans pointage ; les retards viennent après. */
  const away = (f) => {
    const R = f.people || []; if (R.length !== 1) return ''; const x = R[0], D = x.absent || [], N = `**${x.name}**`, k1 = D.length, L = D.slice(-6).map((d) => u.d(d)).join(lang === 'ar' || lang === 'dj' ? '، ' : ', '), late = x.times_late;
    return pick(k1 ? { fr: `${N} : **${some(k1, 'jour', 'jours')}** au planning sans pointage sur ${n(x.planned_days)} (${f.period}) : ${L}.`, en: `${N}: **${some(k1, 'scheduled day', 'scheduled days')}** with no clock-in out of ${n(x.planned_days)} (${f.period}): ${L}.`, ar: `${N}: **${n(k1)}** من أصل ${n(x.planned_days)} أيام مبرمجة دون تسجيل حضور (${f.period}): ${L}.`, dj: `${N}: **${n(k1)}** من ${n(x.planned_days)} يام ف البلانينگ بلا بوانطاج (${f.period}): ${L}.`, az: `${N}: **${n(k1)}** men ${n(x.planned_days)} iyam f le planning bla pointage (${f.period}): ${L}.` }
      : { fr: `Aucune absence : ${N} a pointé chacun de ses ${n(x.planned_days)} jours prévus (${f.period})${late ? `, avec ${some(late, 'retard', 'retards')}` : ''}.`, en: `No absence: ${N} clocked in on all ${n(x.planned_days)} scheduled days (${f.period})${late ? `, and was late ${some(late, 'time', 'times')}` : ''}.`, ar: `لا غياب: سُجل حضور ${N} في كل الأيام المبرمجة وعددها ${n(x.planned_days)} (${f.period})${late ? `، مع تأخيرات عددها ${n(late)}` : ''}.`, dj: `ما كاين حتى غياب: ${N} عندو البوانطاج ف ${n(x.planned_days)} يام كاملين ديال البلانينگ (${f.period})${late ? `، ومعاهم ${n(late)} د التعطيلات` : ''}.`, az: `Ma kayn 7ta ghiyab: ${N} 3endo pointage f ${n(x.planned_days)} iyam kamlin dyal le planning (${f.period})${late ? `, w m3ahom ${n(late)} d les retards` : ''}.` });
  };
  /* « articles bientôt épuisés », dans une boutique : les tailles déjà vides, et rien d'autre quand rien d'autre ne manque. */
  const low = (f) => {
    const M = f.missing_sizes || []; if (!Array.isArray(f.running_low) || f.running_low.length) return ''; const L = M.slice(0, 4).map((x) => `**${x.item}** (${x.empty_sizes.join(', ')})`).join(lang === 'ar' || lang === 'dj' ? '، ' : ', ');
    return pick(M.length ? { fr: `Déjà en rupture, taille par taille : ${L}. À part ça, rien n’est près de manquer au rythme où vous vendez.`, en: `Already out, size by size: ${L}. Apart from that, nothing is about to run out at the pace you sell.`, ar: `نفدت هذه المقاسات: ${L}. غير ذلك، لا شيء قريب من النفاد حسب وتيرة بيعك.`, dj: `سالاو هاد القياسات: ${L}. من غير هادشي، حتى حاجة ما قريبة تسالي على حساب باش كتبيع.`, az: `Salaw had les tailles: ${L}. Men ghir hadchi, 7ta 7aja ma 9riba tsali 3la 7sab bach katbi3.` }
      : { fr: 'Rien n’est près de manquer au rythme où vous vendez, et aucune taille n’est vide.', en: 'Nothing is about to run out at the pace you sell, and no size is empty.', ar: 'لا شيء قريب من النفاد حسب وتيرة بيعك، ولا يوجد أي مقاس فارغ.', dj: 'حتى حاجة ما قريبة تسالي على حساب باش كتبيع، وحتى قياس ما خاوي.', az: 'Hetta 7aja ma 9riba tsali 3la 7sab bach katbi3, w 7ta taille ma khawya.' });
  };
  /* « la masse salariale brute » */
  const gross = (f) => {
    const w = f.monthly_payroll, G = w && w.salaries_gross; if (!(G > 0)) return ''; const R = (f.people || []).filter((x) => x.monthly_pay_gross > 0).sort((x, y) => y.monthly_pay_gross - x.monthly_pay_gross), L = R.slice(0, 6).map((x) => `${x.name} ${m(x.monthly_pay_gross)}`).join(lang === 'ar' || lang === 'dj' ? '، ' : ', ');
    return pick({ fr: `Salaires bruts de l’équipe : **${m(G)} par mois**, pour ${m(w.salaries_net)} nets. Avec vos charges, l’équipe vous coûte ${m(w.total_cost)}. Par personne : ${L}.`, en: `Gross pay for the team: **${m(G)} a month**, for ${m(w.salaries_net)} net. With your charges, the team costs you ${m(w.total_cost)}. Per person: ${L}.`,
      ar: `مجموع الأجور الخام للفريق: **${m(G)} في الشهر**، مقابل ${m(w.salaries_net)} صافية. ومع اشتراكاتك يكلفك الفريق ${m(w.total_cost)}. لكل شخص: ${L}.`, dj: `الصالير brut ديال الفريق كامل: **${m(G)} ف الشهر**، والصافي ${m(w.salaries_net)}. مع les charges ديالك كيتقام عليك الفريق بـ ${m(w.total_cost)}. كل واحد: ${L}.`, az: `Les salaires bruts dyal l'équipe kamla: **${m(G)} f chher**, w net ${m(w.salaries_net)}. M3a les charges dyalek l'équipe kat9am 3lik b ${m(w.total_cost)}. Koll wa7ed: ${L}.` });
  };
  return { customers: { visit: came }, stock: { low }, team: { absent: away, gross }, profit: { break_even_tickets: tickets, break_even_month: month }, item: { margin_net: margin, price_per_day: perDay } };
}
