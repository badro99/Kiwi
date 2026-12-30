/* Kiwi AI · gagner ou perdre de l'argent, dit franchement.
 *
 * « Vous gardez −6 393 MAD » n'est pas une phrase. Une perte se dit « vos dépenses dépassent vos ventes de 6 393 MAD », et à une
 * question par oui ou non, le premier mot est oui ou non. `about` vient de core/read/losing.mjs ; sans lui, la phrase ne répond pas oui. */
const T = {
  fr: { so: ' jusqu’ici', yes: 'Oui', no: 'Non', loses: ['vous perdez de l’argent', 'vous avez perdu de l’argent'], makes: ['vous gagnez de l’argent', 'vous avez gagné de l’argent'], not: ['Vous ne perdez pas d’argent.', 'Vous n’avez pas perdu d’argent.'], even: ['Vous êtes juste à l’équilibre.', 'Vous avez fini juste à l’équilibre.'],
    over: (P, x, past) => `${P}, vos dépenses ${past ? 'ont dépassé' : 'dépassent'} vos ventes de **${x}**.`, left: (P, x, past) => `${P}, il vous ${past ? 'est resté' : 'reste'} **${x}** une fois tout payé, avant l’impôt.`,
    oneUp: (a, b) => `C’est à cause de l’achat exceptionnel de ${a} : sans lui, il vous resterait ${b}.`, oneDown: (a, b) => `Même sans l’achat exceptionnel de ${a}, il y aurait une perte de ${b}.`, one: (a, b) => `Sans l’achat exceptionnel de ${a}, ce serait ${b}.`,
    endDown: (x) => `À ce rythme, le mois finira avec environ **${x} de perte**.`, endUp: (x) => `À ce rythme, il vous restera environ **${x}** à la fin du mois.`,
    need: (a, b, c) => `Pour ne plus perdre d’argent, il vous faut **${a} de ventes par jour** ; vous en faites ${b}, il en manque ${c}.`, from: (a, b) => `Vous gagnez de l’argent dès ${a} de ventes par jour ; vous en faites ${b}.`, needed: (a, b, c) => `Il fallait **${a} de ventes par jour** pour ne pas perdre d’argent ; vous en avez fait ${b}, il en a manqué ${c}.`, fromed: (a, b) => `Vous gagnez de l’argent dès ${a} de ventes par jour ; vous en avez fait ${b}.`,
    big: (n, x) => `Votre plus gros poste : ${n}, ${x}.`, lack: { pay: 'les salaires', bills: 'le loyer et les factures', cost: 'le coût de certains articles' }, and: ' et ', care: (l) => `Attention : ${l} ne sont pas encore dans Kiwi, le vrai résultat est donc plus bas.`, care1: (l) => `Attention : ${l} n’est pas encore dans Kiwi, le vrai résultat est donc plus bas.` },
  en: { so: ' so far', yes: 'Yes', no: 'No', loses: ['you are losing money', 'you lost money'], makes: ['you are making money', 'you made money'], not: ['You are not losing money.', 'You did not lose money.'], even: ['You are just about breaking even.', 'You just about broke even.'],
    over: (P, x, past) => `${P}, your costs ${past ? 'were' : 'are'} **${x}** higher than your sales.`, left: (P, x, past) => `${P}, **${x}** ${past ? 'was' : 'is'} left once everything ${past ? 'was' : 'is'} paid, before income tax.`,
    oneUp: (a, b) => `That comes from the one-off purchase of ${a}: without it, you would keep ${b}.`, oneDown: (a, b) => `Even without the one-off purchase of ${a}, there would be a loss of ${b}.`, one: (a, b) => `Without the one-off purchase of ${a}, it would be ${b}.`,
    endDown: (x) => `At this pace, the month will end with a loss of about **${x}**.`, endUp: (x) => `At this pace, about **${x}** will be left at the end of the month.`,
    need: (a, b, c) => `To stop losing money, you need **${a} of sales a day**. You make ${b}, so ${c} a day is missing.`, from: (a, b) => `You make money from ${a} of sales a day; you make ${b}.`, needed: (a, b, c) => `You needed **${a} of sales a day** not to lose money. You made ${b}, so ${c} a day was missing.`, fromed: (a, b) => `You make money from ${a} of sales a day; you made ${b}.`,
    big: (n, x) => `Your biggest cost: ${n}, ${x}.`, lack: { pay: 'salaries', bills: 'rent and bills', cost: 'the cost of some items' }, and: ' and ', care: (l) => `Careful: ${l} are not in Kiwi yet, so the real result is lower.`, care1: (l) => `Careful: ${l} is not in Kiwi yet, so the real result is lower.` },
  ar: { so: ' إلى الآن', yes: 'نعم', no: 'لا', loses: ['أنت تخسر المال', 'لقد خسرت المال'], makes: ['أنت تربح المال', 'لقد ربحت المال'], not: ['أنت لا تخسر المال.', 'لم تخسر المال.'], even: ['أنت تقريبا بلا ربح ولا خسارة.', 'أنهيت الفترة تقريبا بلا ربح ولا خسارة.'],
    over: (P, x, past) => `${P}، ${past ? 'كانت ' : ''}مصاريفك أكبر من مبيعاتك بـ **${x}**.`, left: (P, x, past) => `${P}، ${past ? 'بقي' : 'يبقى'} لك **${x}** بعد أداء كل شيء وقبل الضريبة.`,
    oneUp: (a, b) => `السبب هو الشراء الاستثنائي بقيمة ${a}: بدونه كان سيبقى لك ${b}.`, oneDown: (a, b) => `حتى بدون الشراء الاستثنائي بقيمة ${a}، كان سينقصك ${b}.`, one: (a, b) => `بدون الشراء الاستثنائي بقيمة ${a}، كان سيبقى ${b}.`,
    endDown: (x) => `بهذا المعدل، سينتهي الشهر بخسارة تقارب **${x}**.`, endUp: (x) => `بهذا المعدل، سيبقى لك حوالي **${x}** في نهاية الشهر.`,
    need: (a, b, c) => `لكي لا تخسر، تحتاج إلى **${a} من المبيعات في اليوم**. أنت تبيع بـ ${b}: ينقصك ${c} في اليوم.`, from: (a, b) => `تبدأ في الربح من ${a} في اليوم، وأنت تبيع بـ ${b}.`, needed: (a, b, c) => `لكي لا تخسر، كنت تحتاج إلى **${a} من المبيعات في اليوم**. بعت بـ ${b}: نقصك ${c} في اليوم.`, fromed: (a, b) => `تبدأ في الربح من ${a} في اليوم، وقد بعت بـ ${b}.`,
    big: (n, x) => `أكبر مصروف: ${n}، ${x}.`, lack: { pay: 'الأجور', bills: 'الكراء والفواتير', cost: 'تكلفة بعض المنتجات' }, and: ' و', care: (l) => `انتبه: ${l} غير مسجلة في Kiwi بعد، فالنتيجة الحقيقية أقل.`, care1: (l) => `انتبه: ${l} غير مسجلة في Kiwi بعد، فالنتيجة الحقيقية أقل.` },
  dj: { so: ' لحد دابا', yes: 'آه', no: 'لا', loses: ['راك كتخسر', 'خسرتي'], makes: ['راك كتربح', 'ربحتي'], not: ['راك ما كتخسرش.', 'ما خسرتيش.'], even: ['راك لا رابح لا خاسر.', 'ساليتي لا رابح لا خاسر.'],
    over: (P, x, past) => `${P}، المصاريف ديالك ${past ? 'فاتو' : 'فايتين'} البيع بـ **${x}**.`, left: (P, x, past) => `${P}، ${past ? 'بقى' : 'كيبقى'} ليك **${x}** من بعد ما تخلص كلشي وقبل الضريبة.`,
    oneUp: (a, b) => `السبب هو ديك الشرية ديال ${a}: بلا بيها كان غادي يبقى ليك ${b}.`, oneDown: (a, b) => `واخا بلا ديك الشرية ديال ${a}، كان غادي ينقصك ${b}.`, one: (a, b) => `بلا ديك الشرية ديال ${a}، كان غادي يبقى ${b}.`,
    endDown: (x) => `إلا بقيتي هاكا، غادي يسالي الشهر بخسارة ديال تقريبا **${x}**.`, endUp: (x) => `إلا بقيتي هاكا، غادي يبقى ليك تقريبا **${x}** ف آخر الشهر.`,
    need: (a, b, c) => `باش ما تبقاش تخسر، خاصك تبيع بـ **${a} ف النهار**. دابا كتبيع بـ ${b}: ناقصك ${c} ف النهار.`, from: (a, b) => `كتبدا تربح من ${a} ف النهار، ونتا كتبيع بـ ${b}.`, needed: (a, b, c) => `باش ما تخسرش، كان خاصك تبيع بـ **${a} ف النهار**. بعتي بـ ${b}: نقصك ${c} ف النهار.`, fromed: (a, b) => `كتبدا تربح من ${a} ف النهار، ونتا بعتي بـ ${b}.`,
    big: (n, x) => `أكبر مصروف: ${n}، ${x}.`, lack: { pay: 'الخلصة ديال الخدامة', bills: 'الكرا والفاكتورات', cost: 'الثمن اللي كتقام بيه شي سلعة' }, and: ' و', care: (l) => `رد البال: مازال ما دخلتيش ${l} ف Kiwi، يعني الرقم الحقيقي قل من هادشي.` },
  az: { so: ' 7tal daba', yes: 'Ah', no: 'La', loses: ['rak katkhser', 'khserti'], makes: ['rak katrbe7', 'rbe7ti'], not: ['Rak ma katkhserch.', 'Ma khsertich.'], even: ['Rak la rabe7 la khaser.', 'Saliti la rabe7 la khaser.'],
    over: (P, x, past) => `${P}, lmsarf dyalek ${past ? 'fato' : 'faytin'} lbi3 b **${x}**.`, left: (P, x, past) => `${P}, ${past ? 'b9a' : 'kayb9a'} lik **${x}** men be3d ma tkhelles kolchi w 9bel dariba.`,
    oneUp: (a, b) => `Sabab howa dik cherya dyal ${a}: bla biha kan ghadi yb9a lik ${b}.`, oneDown: (a, b) => `Wakha bla dik cherya dyal ${a}, kan ghadi yn9sek ${b}.`, one: (a, b) => `Bla dik cherya dyal ${a}, kan ghadi yb9a ${b}.`,
    endDown: (x) => `Ila b9iti haka, ghadi ysali chher b khsara dyal ta9riban **${x}**.`, endUp: (x) => `Ila b9iti haka, ghadi yb9a lik ta9riban **${x}** f akher chher.`,
    need: (a, b, c) => `Bach ma tb9ach tkhser, khassek tbi3 b **${a} f nhar**. Daba katbi3 b ${b}: na9sek ${c} f nhar.`, from: (a, b) => `Katbda trbe7 men ${a} f nhar, w nta katbi3 b ${b}.`, needed: (a, b, c) => `Bach ma tkhserch, kan khassek tbi3 b **${a} f nhar**. B3ti b ${b}: n9sek ${c} f nhar.`, fromed: (a, b) => `Katbda trbe7 men ${a} f nhar, w nta b3ti b ${b}.`,
    big: (n, x) => `Akbar mesrouf: ${n}, ${x}.`, lack: { pay: 'lkhelsa dyal lkheddama', bills: 'lekra w lfactourat', cost: 'taman li kat9am bih chi sel3a' }, and: ' w ', care: (l) => `Red lbal: mazal ma dekhelti ${l} f Kiwi, ya3ni ra9m l7a9i9i 9ell men hadchi.` },
};
/* « environ 8 200 » : une projection ne se donne pas au dirham près. */
const about100 = (v) => { const x = Math.abs(v), k = x >= 1000 ? 100 : 10; return Math.max(k, Math.round(x / k) * k); };

/* « jusqu'ici » pour un mois en cours, et ce qui n'est pas encore entré : les réponses de décision le disent avec les mêmes mots. */
export function losingParts(lang) {
  const W = T[lang] || T.fr;
  return { so: W.so, lack: (f) => { if (!(f.missing || []).length) return ''; const L = f.missing.map((x) => W.lack[/salar/.test(x) ? 'pay' : /rent|bill/.test(x) ? 'bills' : 'cost']); return (L.length === 1 && W.care1 && L[0] === W.lack.cost ? W.care1 : W.care)(L.join(W.and)); } };
}
export function losingWords(u, lang, when) {
  const W = T[lang] || T.fr, { m, name } = u;
  return function losing(f, about) {
    const r = f.result_before_income_tax, live = !!f.in_progress, k = live ? 0 : 1, down = r < 0, even = f.sales_without_vat > 0 && Math.abs(r) < f.sales_without_vat * 0.005, o = (f.one_off_purchases_included || [])[0], w = f.result_without_one_off, P = when(f.period) + (live ? W.so : '');
    const out = []; if (even) out.push(`**${W.even[k]}**`); else if (about === 'howmuch') { if (!down) out.push(`**${W.not[k]}**`); } else if (about === 'which') { const v = (down ? W.loses : W.makes)[k]; out.push(`**${v.charAt(0).toUpperCase() + v.slice(1)}.**`); } else if (about) out.push(`**${(about === 'losing') === down ? W.yes : W.no}${lang === 'ar' || lang === 'dj' ? '،' : ','} ${(down ? W.loses : W.makes)[k]}.**`);
    out.push(down ? W.over(P, m(-r), !live) : W.left(P, m(r), !live));
    if (o) out.push(!down ? W.one(m(o.amount), m(w)) : w > 0 ? W.oneUp(m(o.amount), m(w)) : W.oneDown(m(o.amount), m(-w)));
    const end = f.month_end_at_this_pace; if (end != null && Math.abs(end) >= 5) out.push(end < 0 ? W.endDown(m(about100(end))) : W.endUp(m(about100(end))));
    const b = f.break_even_sales_per_day_with_vat, a = f.average_sales_per_day_with_vat; if (b > 0) { if (a >= b) { if (!down) out.push((live ? W.from : W.fromed)(m(Math.round(b)), m(Math.round(a)))); } else if (Math.round(b) > Math.round(a)) out.push((live ? W.need : W.needed)(m(Math.round(b)), m(Math.round(a)), m(Math.round(b) - Math.round(a)))); }
    if (down && !o && f.biggest_cost) { const n = name('cat', f.biggest_cost.name); out.push(W.big(lang === 'ar' || lang === 'dj' ? n : n.charAt(0).toLowerCase() + n.slice(1), m(f.biggest_cost.amount))); }
    const lack = losingParts(lang).lack(f); if (lack) out.push(lack);
    return out.join(' ');
  };
}
