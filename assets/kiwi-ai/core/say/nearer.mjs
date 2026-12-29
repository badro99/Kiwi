/* Kiwi AI · la phrase qui répond au plus près : la plus grosse facture, le bénéfice à la fin du mois, le plus gros poste salaires compris,
 * les tailles d'un article une par une, la moyenne d'une heure, la marge à un prix donné, les dettes au-dessus d'un montant. Cinq écritures. */
import { writer } from './writer.mjs';
import { hoursName } from '../clock.mjs';
import { add } from '../period.mjs';

export function nearerWords(lang) {
  const u = writer(lang), { n, m, p, d, list } = u, pick = (o) => o[lang] || o.fr, one = (v, a, b) => `${n(v)} ${v === 1 || lang === 'fr' && v < 2 ? a : b}`, sep = lang === 'ar' || lang === 'dj' ? '، ' : ', ', low = (t) => (lang === 'fr' || lang === 'en' ? t.charAt(0).toLowerCase() + t.slice(1) : t);
  /* « la plus grosse facture à payer » : une facture, puis le total. */
  const bill = (f) => {
    const b = f.biggest_bill; if (!b) return ''; const N = `**${b.supplier}**`, A = `**${m(b.left)}**`, L = b.late_days, T = m(f.total_owed);
    return pick({ fr: `Votre plus grosse facture à payer : ${N}, ${A}${L ? `, en retard de ${one(L, 'jour', 'jours')}` : b.due ? `, avant le ${d(b.due)}` : `, reçue le ${d(b.date)}`}. En tout, vous devez ${T} à vos fournisseurs.`, en: `Your biggest bill to pay: ${N}, ${A}${L ? `, ${one(L, 'day', 'days')} late` : b.due ? `, by ${d(b.due)}` : `, received on ${d(b.date)}`}. In all, you owe your suppliers ${T}.`,
      ar: `أكبر فاتورة عليك: ${N}، ${A}${L ? `، متأخرة بـ ${n(L)} يوما` : b.due ? `، قبل ${d(b.due)}` : `، بتاريخ ${d(b.date)}`}. ومجموع ما عليك للموردين ${T}.`, dj: `أكبر فاكتورة خاصها تخلص: ${N}، ${A}${L ? `، معطلة بـ ${n(L)} يوم` : b.due ? `، قبل ${d(b.due)}` : `، من ${d(b.date)}`}. ف المجموع كيسالوك الفورنيسورات ${T}.`, az: `Akbar facture khassha tkhelles: ${N}, ${A}${L ? `, m3etla b ${n(L)} youm` : b.due ? `, 9bel ${d(b.due)}` : `, men ${d(b.date)}`}. F lmejmou3 kaysalouk les fournisseurs ${T}.` });
  };
  /* « bénéfice estimé ce mois-ci » : à ce rythme, à la fin du mois. Ce qui est déjà fait ensuite. */
  const monthEnd = (f) => {
    const e = f.month_end_at_this_pace, now = f.result_before_income_tax; if (e == null || now == null) return ''; const E = m(Math.round(Math.abs(e) / 100) * 100), D = m(Math.abs(now)), up = e >= 0, on = now >= 0;
    return pick({ fr: `À ce rythme, vous finirez le mois avec environ **${E}** ${up ? 'de bénéfice' : 'de perte'}, une fois tout payé et avant l’impôt. Pour l’instant, ${on ? 'il vous reste' : 'il vous manque'} ${D}.`, en: `At this pace, you will end the month with a ${up ? 'profit' : 'loss'} of about **${E}**, once everything is paid and before tax. So far, you are ${on ? 'up' : 'down'} ${D}.`,
      ar: `بهذه الوتيرة ستنهي الشهر ${up ? 'بربح' : 'بخسارة'} قدره حوالي **${E}** بعد أداء كل المصاريف وقبل الضريبة. إلى الآن ${on ? 'بقي لك' : 'ينقصك'} ${D}.`, dj: `بهاد الإيقاع غادي تسالي الشهر ${up ? 'بربح' : 'بخسارة'} ديال تقريبا **${E}** من بعد ما تخلص كلشي وقبل الضريبة. لحد الآن ${on ? 'بقا ليك' : 'ناقصينك'} ${D}.`, az: `B had rythme ghadi tsali chher ${up ? 'b rbe7' : 'b khsara'} dyal t9riban **${E}** men be3d ma tkhelles kolchi w 9bel l impôt. L7edd daba ${on ? 'b9a lik' : 'na9sinek'} ${D}.` });
  };
  /* « et net sans TVA ? », après le bénéfice : il l'est déjà. */
  const noVat = (f) => {
    const r = f.result_before_income_tax, x = f.sales_without_vat; if (r == null || x == null) return ''; const X = `**${m(r)}**`, V = m(x), P = f.period;
    return pick({ fr: `Ce bénéfice est déjà sans TVA : ${X} (${P}), calculé sur ${V} de ventes hors taxe.`, en: `That profit already leaves VAT out: ${X} (${P}), worked out on ${V} of sales before VAT.`, ar: `هذا الربح محسوب أصلا دون الضريبة على القيمة المضافة: ${X} (${P})، من مبيعات قدرها ${V} دون ضريبة.`, dj: `هاد الربح ديجا بلا TVA: ${X} (${P})، محسوب على ${V} ديال البيع بلا TVA.`, az: `Had rbe7 déjà bla TVA: ${X} (${P}), me7soub 3la ${V} d lbi3 bla TVA.` });
  };
  /* « ventes HT de novembre » : le hors taxe, puis le TTC et la TVA dedans. */
  const beforeVat = (f) => {
    const x = f.sales_without_vat, t = f.sales_with_vat; if (x == null || t == null) return ''; const X = `**${m(x)}**`, T = m(t), V = m(f.vat_inside || 0), P = f.period, L = f.in_progress;
    return pick({ fr: `Vos ventes hors taxe (${P}${L ? ', jusqu’ici' : ''}) : ${X}. Avec la TVA, cela fait ${T}, dont ${V} de TVA.`, en: `Your sales before VAT (${P}${L ? ', so far' : ''}): ${X}. With VAT that is ${T}, of which ${V} is VAT.`, ar: `مبيعاتك دون الضريبة (${P}${L ? '، إلى الآن' : ''}): ${X}. ومع الضريبة ${T}، منها ${V} ضريبة على القيمة المضافة.`, dj: `البيع ديالك بلا TVA (${P}${L ? '، لحد دابا' : ''}): ${X}. مع TVA هي ${T}، فيها ${V} ديال TVA.`, az: `Lbi3 dyalek bla TVA (${P}${L ? ', 7tal daba' : ''}): ${X}. M3a TVA hiya ${T}, fiha ${V} d TVA.` });
  };
  /* « mon plus gros poste de dépense » : les salaires et le loyer comptent aussi. */
  const topKind = (f) => {
    const w = f.with_salaries_and_fixed_costs, R = (f.by_category || []).map((x) => ({ name: u.name('cat', x.name), amount: x.amount })); if (!R.length) return '';
    if (!w) { const [x, ...o] = R, S = p(f.by_category[0].share_pct), O = list(o.slice(0, 3).map((y) => `${low(y.name)} (${m(y.amount)})`)), P = f.period, then = (t, e) => (o.length ? `${t} ${O}${e}` : '');
      return pick({ fr: `Dans vos factures (${P}), le plus gros poste : **${low(x.name)}**, **${m(x.amount)}**, soit ${S}.${then(' Ensuite', '.')} Les salaires et le loyer ne sont pas dans ce total.`, en: `In your bills (${P}), the biggest cost: **${low(x.name)}**, **${m(x.amount)}**, ${S} of them.${then(' Then', '.')} Salaries and rent are not in this total.`,
        ar: `في فواتيرك (${P})، أكبر مصروف: **${x.name}**، **${m(x.amount)}**، أي ${S}.${then(' بعده', '.')} الأجور والكراء غير محسوبين هنا.`, dj: `ف الفاكتورات ديالك (${P})، أكبر مصروف: **${x.name}**، **${m(x.amount)}**، يعني ${S}.${then(' من بعد', '.')} الخلصة ديال الناس والكرا ما محسوبينش هنا.`, az: `F les factures dyalek (${P}), akbar masrouf: **${x.name}**, **${m(x.amount)}**, ya3ni ${S}.${then(' Men be3d', '.')} Lkhelsa dyal nas w lkra ma me7soubinch hna.` }); }
    if (w.salaries > 0) R.push({ name: u.name('cat', 'staff_pay'), amount: w.salaries }); if (w.fixed_costs > 0) R.push({ name: pick({ fr: 'Loyer et charges fixes', en: 'Rent and fixed costs', ar: 'الكراء والمصاريف القارة', dj: 'الكرا والمصاريف القارة', az: 'Lkra w les charges fixes' }), amount: w.fixed_costs });
    R.sort((a, b) => b.amount - a.amount); const [x, ...o] = R, S = p(x.amount / w.total * 100), O = list(o.slice(0, 3).map((y) => `${low(y.name)} (${m(y.amount)})`)), P = f.period;
    return pick({ fr: `Votre plus gros poste (${P}) : **${low(x.name)}**, **${m(x.amount)}**, soit ${S} de tout ce qui est sorti. Ensuite ${O}. Total : ${m(w.total)}.`, en: `Your biggest cost (${P}): **${low(x.name)}**, **${m(x.amount)}**, ${S} of everything that went out. Then ${O}. Total: ${m(w.total)}.`,
      ar: `أكبر مصروف عندك (${P}): **${x.name}**، **${m(x.amount)}**، أي ${S} من كل ما خرج. بعده ${O}. المجموع: ${m(w.total)}.`, dj: `أكبر مصروف عندك (${P}): **${x.name}**، **${m(x.amount)}**، يعني ${S} من كاع اللي خرج. من بعد ${O}. المجموع: ${m(w.total)}.`, az: `Akbar masrouf 3endek (${P}): **${x.name}**, **${m(x.amount)}**, ya3ni ${S} men ga3 li khrej. Men be3d ${O}. Lmejmou3: ${m(w.total)}.` });
  };
  /* « l'abaya Nour, par taille » : chacune, même vide. */
  const sizes = (f) => {
    const Z = Object.entries(f.sizes || {}); if (!f.item || !Z.length) return '';
    if (Z.length === 1 && Z[0][0] === '-') return { before: pick({ fr: 'Les tailles ne sont pas renseignées.', en: 'Sizes are not recorded.', ar: 'المقاسات غير مسجلة.', dj: 'القياسات ما مسجلينش.', az: 'Les tailles ma msejlinch.' }) }; const N = `**${f.item}**`, L = Z.slice(0, 14).map(([k, v]) => `${k} : ${n(v)}`.replace(' :', lang === 'fr' ? ' :' : ':')).join(sep);
    return pick({ fr: `${N}, ${one(f.stock, 'pièce', 'pièces')} en stock. Par taille : ${L}.`, en: `${N}, ${one(f.stock, 'piece', 'pieces')} in stock. By size: ${L}.`, ar: `${N}، في المخزون ${n(f.stock)}. حسب المقاس: ${L}.`, dj: `${N}، كاين ${n(f.stock)} ف السطوك. على حساب القياس: ${L}.`, az: `${N}, kayn ${n(f.stock)} f stock. 3la 7sab l9iyas: ${L}.` });
  };
  /* Le classement habituel des heures est en dirhams. Les ex æquo comptent aussi. */
  const rankedHours = (f) => {
    if (!f.hours?.length) return '';
    const k = Math.max(...f.hours.map((x) => x.tickets)), H = list(f.hours.filter((x) => x.tickets === k).map((x) => x.name.replace('h', ':00'))), P = f.period.name + (f.period.hours ? sep + hoursName(f.period.hours, lang) : '');
    return pick({ fr: `${u.cap(P)}, le plus de tickets à **${H}** (${n(k)}).`, en: `${u.cap(P)}, most tickets at **${H}** (${n(k)}).`, ar: `${P}، أكبر عدد من التذاكر في **${H}** (${n(k)}).`, dj: `${P}، كتر عدد ديال التيكيات ف **${H}** (${n(k)}).`, az: `${u.cap(P)}, kter dyal les tickets f **${H}** (${n(k)}).` });
  };
  const weekParts = (f) => {
    if (f.weekend_sales == null) return '';
    const P = f.period.name + (f.period.hours ? sep + hoursName(f.period.hours, lang) : '');
    const [a, b] = pick({ fr: ['Samedi et dimanche', 'Du lundi au vendredi'], en: ['Saturday and Sunday', 'Monday to Friday'], ar: ['السبت والأحد', 'من الاثنين إلى الجمعة'], dj: ['السبت والحد', 'من الاثنين للجمعة'], az: ['Sebt w l7ed', 'Mn tnin l jem3a'] });
    return u.cap(P) + '\n' + a + ' · **' + m(f.weekend_sales) + '**\n' + b + ' · **' + m(f.weekday_sales) + '**';
  };
  const salesHours = (f, amounts = false) => {
    if (!f.hours?.length) return '';
    const P = f.period.name + (f.period.hours ? sep + hoursName(f.period.hours, lang) : '');
    if (amounts) return u.cap(P) + ' · ' + m(f.total) + '\n' + f.hours.map((x) => x.name.replace('h', ':00') + '  ' + m(x.amount)).join('\n');
    return u.cap(P) + ' · ' + pick({ fr: 'Tickets', en: 'Tickets', ar: 'التذاكر', dj: 'التيكيات', az: 'Tickets' }) + '\n' + f.hours.map((x) => x.name.replace('h', ':00') + '  ' + n(x.tickets)).join('\n');
  };
  const recordedHours = (f) => {
    const L = f.people || [], H = L.length === 1 ? L[0].hours : f.total_hours;
    if (H == null) return '';
    const A = pick({ fr: 'Heures travaillées', en: 'Hours worked', ar: 'ساعات العمل', dj: 'سوايع الخدمة', az: 'Sway3 lkhedma' });
    return [L.length === 1 && L[0].name, A, f.period, '**' + u.nx(H) + '**'].filter(Boolean).join(' · ');
  };
  /* Les semaines de bord sont bornées au mois demandé. */
  const salesWeeks = (f) => {
    if (!f.weeks?.length) return '';
    const P = f.period, L = f.weeks.map((x) => {
      const a = x.name < P.from ? P.from : x.name, b = add(x.name, 6) > P.to ? P.to : add(x.name, 6);
      return (a === b ? d(a) : d(a) + ' – ' + d(b)) + '  **' + m(x.amount) + '**';
    });
    return [u.cap(P.name) + ' · ' + m(f.total), ...L].join('\n');
  };
  const noFloat = (f) => {
    if (!f.open || f.opening_float == null || f.should_hold == null) return '';
    const A = '**' + m(f.should_hold - f.opening_float) + '**', B = m(f.opening_float);
    return pick({ fr: `En caisse, hors fond de caisse de ${B}, il devrait rester ${A}.`, en: `Excluding the ${B} opening float, there should be ${A} in the drawer.`, ar: `بعد استبعاد رصيد البداية (${B})، يفترض أن يكون في الصندوق ${A}.`, dj: `بلا الفون ديال ${B}، خاص يكون فالكيسا ${A}.`, az: `Bla le fond dyal ${B}, khass ykoun f la caisse ${A}.` });
  };
  const noVatFile = () => ({ before: pick({ fr: 'La boutique ne facture pas de TVA. Le dossier contient les ventes sans rubrique TVA.', en: 'The shop does not charge VAT. The file includes sales without a VAT section.', ar: 'المحل لا يفرض الضريبة على القيمة المضافة، لذلك لا يتضمن ملف المبيعات خانة لها.', dj: 'المحل ما كيحسبش TVA، داكشي علاش ما كايناش فالملف.', az: 'Lma7al ma kay7sebch TVA, dakchi 3lach ma kaynach f fichier.' }) });
  /* « la moyenne par heure le vendredi » : une heure d'une de ces journées. */
  const hourly = (f) => {
    const H = (f.hours || []).filter((x) => x.tickets), k = f.open_days; if (!(k > 0) || H.length < 2 || !(f.total > 0)) return ''; const a = m(Math.round(f.total / k / H.length)), B = f.best, W = f.weakest, P = f.period.name, h = (x) => (lang === 'fr' ? x.name.replace('h', ' h') : lang === 'en' ? `${x.name.replace('h', '')}:00` : x.name.replace('h', lang === 'az' ? 'h' : '')), v = (x) => m(Math.round(x.amount / k));
    return pick({ fr: `En moyenne, vous vendez **${a} par heure** (${P}, ${one(k, 'jour ouvert', 'jours ouverts')}). La meilleure : ${h(B)}, avec ${v(B)} par jour. La plus calme : ${h(W)}, avec ${v(W)}.`, en: `On average, you sell **${a} an hour** (${P}, ${one(k, 'open day', 'open days')}). The best: ${h(B)}, with ${v(B)} a day. The quietest: ${h(W)}, with ${v(W)}.`,
      ar: `معدل مبيعاتك **${a} في الساعة** (${P}، أيام العمل: ${n(k)}). أحسن ساعة: ${h(B)}، بمعدل ${v(B)} في اليوم. وأهدأها: ${h(W)}، بمعدل ${v(W)}.`, dj: `ف المعدل كتبيع **${a} ف الساعة** (${P}، ${n(k)} د الأيام محلول). أحسن ساعة: ${h(B)}، بـ ${v(B)} ف النهار. والهادية كتر: ${h(W)}، بـ ${v(W)}.`, az: `F lmoyenne katbi3 **${a} f sa3a** (${P}, ${n(k)} d iyam m7loul). A7sen sa3a: ${h(B)}, b ${v(B)} f nhar. W lhadya kter: ${h(W)}, b ${v(W)}.` });
  };
  /* « à 350, je gagne combien dessus ? » : ce que laisse une pièce à ce prix. */
  const atPrice = (f) => {
    const w = f.what_if; if (!w || w.new_margin_per_unit == null || w.warning) return ''; const N = `**${f.item}**`, A = `**${m(w.new_margin_per_unit)}**`, P = m(w.new_price), O = m(f.price), B = f.margin_per_unit == null ? '' : m(f.margin_per_unit), q = p(w.new_margin_pct);
    return pick({ fr: `À ${P}, ${N} vous laisse ${A} par pièce (${q}), une fois la marchandise payée.${B ? ` Au prix actuel de ${O}, elle vous en laisse ${B}.` : ''}`, en: `At ${P}, ${N} leaves you ${A} apiece (${q}) once the goods are paid.${B ? ` At today’s price of ${O}, it leaves ${B}.` : ''}`,
      ar: `بثمن ${P}، يبقى لك من ${N} ${A} في كل قطعة (${q}) بعد أداء ثمن السلعة.${B ? ` وبالثمن الحالي ${O} يبقى لك ${B}.` : ''}`, dj: `بـ ${P}، ${N} كيخلي ليك ${A} ف الوحدة (${q}) من بعد ثمن السلعة.${B ? ` وبالثمن ديال دابا ${O} كيخلي ليك ${B}.` : ''}`, az: `B ${P}, ${N} kaykhelli lik ${A} f lwe7da (${q}) men be3d taman d sel3a.${B ? ` W b taman dyal daba ${O} kaykhelli lik ${B}.` : ''}` });
  };
  /* « qui me doit plus de 400 ? » : le montant se dit, et personne se dit aussi. */
  const over = (f) => {
    const v = f.owing_more_than, w = f.owing_less_than; if (v == null && w == null) return ''; const V = m(v ?? w), k = f.people, L = (f.list || []).slice(0, 8).map((x) => `${x.name} ${m(x.owes)}`).join(sep), all = f.people_owing_in_all, X = v != null;
    if (!k) return pick({ fr: `Personne ne vous doit ${X ? 'plus' : 'moins'} de ${V}.${all ? ` ${one(all, 'client vous doit', 'clients vous doivent')} ${X ? 'moins' : 'plus'} que cela.` : ''}`, en: `Nobody owes you ${X ? 'more' : 'less'} than ${V}.${all ? ` ${one(all, 'customer owes', 'customers owe')} you ${X ? 'less' : 'more'} than that.` : ''}`, ar: `لا أحد مدين لك بـ${X ? 'أكثر' : 'أقل'} من ${V}.${all ? ` عدد المدينين بمبلغ ${X ? 'أقل' : 'أكثر'}: ${n(all)}.` : ''}`, dj: `ما كتسال حتى واحد ${X ? 'كتر' : 'قل'} من ${V}.${all ? ` كاين ${n(all)} كتسالهم ${X ? 'قل' : 'كتر'} من هادشي.` : ''}`, az: `Ma katsal 7ta wa7ed ${X ? 'kter' : '9ell'} men ${V}.${all ? ` Kayn ${n(all)} katsalhom ${X ? '9ell' : 'kter'} men hadchi.` : ''}` });
    return pick({ fr: `**${one(k, 'client', 'clients')}** vous ${k > 1 ? 'doivent' : 'doit'} ${X ? 'plus' : 'moins'} de ${V} : ${L}. Total : **${m(f.total_owed)}**.`, en: `**${one(k, 'customer', 'customers')}** ${k > 1 ? 'owe' : 'owes'} you ${X ? 'more' : 'less'} than ${V}: ${L}. Total: **${m(f.total_owed)}**.`,
      ar: `المدينون لك بـ${X ? 'أكثر' : 'أقل'} من ${V}: **${n(k)}** (${L}). المجموع: **${m(f.total_owed)}**.`, dj: `اللي كتسالهم ${X ? 'كتر' : 'قل'} من ${V}: **${n(k)}** (${L}). المجموع: **${m(f.total_owed)}**.`, az: `Li katsalhom ${X ? 'kter' : '9ell'} men ${V}: **${n(k)}** (${L}). Lmejmou3: **${m(f.total_owed)}**.` });
  };
  /* « quel client vient le plus ? » : le nombre de visites, puis ce qu'il dépense. */
  const often = (f) => {
    const B = f.best || [], b = B[0]; if (!b) return pick({ fr: 'Aucun client enregistré n’est venu sur cette période.', en: 'No known customer came in that period.', ar: 'لم يأت أي زبون مسجل في هذه الفترة.', dj: 'حتى كليان مسجل ما جا ف هاد الوقت.', az: '7ta client msejjel ma ja f had lwe9t.' });
    const P = f.period ? ` (${f.period})` : '', N = `**${b.name}**`, V = `**${n(b.visits)}**`, R = list(B.slice(1, 4).map((x) => `${x.name} (${n(x.visits)})`));
    return pick({ fr: `Le client qui vient le plus${P} : ${N}, ${V} ${b.visits > 1 ? 'visites' : 'visite'} pour ${m(b.spent)}.${R ? ` Ensuite ${R}.` : ''}`, en: `The customer who comes in the most${P}: ${N}, ${V} ${b.visits > 1 ? 'visits' : 'visit'} for ${m(b.spent)}.${R ? ` Then ${R}.` : ''}`, ar: `أكثر زبون يزورك${P}: ${N}، عدد الزيارات ${V} بمبلغ ${m(b.spent)}.${R ? ` بعده ${R}.` : ''}`, dj: `الكليان اللي كيجي كتر${P}: ${N}، ${V} د المرات بـ ${m(b.spent)}.${R ? ` من بعد: ${R}.` : ''}`, az: `Lclient li kayji kter${P}: ${N}, ${V} d lmerrat b ${m(b.spent)}.${R ? ` Men be3d: ${R}.` : ''}` });
  };
  /* « l'objectif du jour, on y est ? » : le but d'aujourd'hui d'abord, puis le mois. */
  const goalToday = (f) => {
    const t = f.today_target, g = f.today_so_far; if (!t || g == null || !(f.left > 0)) return ''; const ok = g >= t, T = `**${m(t)}**`, G = `**${m(g)}**`, R = `**${m(t - g)}**`, D = m(f.done), O = m(f.goal), est = !!f.no_goal_set_by_the_owner;
    return pick({ fr: `${ok ? `Oui, l’objectif du jour est atteint : ${G} pour ${T} visés.` : `Pas encore : pour aujourd’hui il faut ${T}, vous en êtes à ${G}. Il reste ${R}.`} Sur le mois : ${D} sur ${O}${est ? ' (mes prévisions plus 5 %, car vous n’avez pas fixé d’objectif)' : ''}.`, en: `${ok ? `Yes, today’s goal is reached: ${G} against ${T}.` : `Not yet: today needs ${T} and you are at ${G}. ${R} to go.`} For the month: ${D} of ${O}${est ? ' (my forecast plus 5%, since you have not set a goal)' : ''}.`,
      ar: `${ok ? `نعم، تحقق هدف اليوم: ${G} مقابل ${T}.` : `ليس بعد: هدف اليوم ${T} ووصلت إلى ${G}. بقي ${R}.`} وفي الشهر: ${D} من ${O}${est ? ' (توقعاتي زائد 5%، لأنك لم تحدد هدفا)' : ''}.`, dj: `${ok ? `آه، هدف اليوم توصل: ${G} على ${T}.` : `مازال: اليوم خاص ${T} ونتا ف ${G}. باقي ${R}.`} وف الشهر: ${D} من ${O}${est ? ' (التوقعات ديالي زايد 5٪، حيت ما درتيش هدف)' : ''}.`, az: `${ok ? `Ah, l’objectif dyal lyoum weslti lih: ${G} 3la ${T}.` : `Mazal: lyoum khass ${T} w nta f ${G}. Ba9i ${R}.`} W f chher: ${D} men ${O}${est ? ' (les prévisions dyali zayed 5 %, 7it ma dertich objectif)' : ''}.` });
  };
  return { goal: { today: goalToday }, owed: { biggest: bill }, profit: { month_end: monthEnd, no_vat: noVat, before_vat: beforeVat }, expenses: { top_kind: topKind }, stock: { sizes }, sales: { hourly, hour_tickets: rankedHours, hour_rows: (f) => salesHours(f), hour_amounts: (f) => salesHours(f, true), week_parts: weekParts, week_rows: salesWeeks }, team: { hours_worked: recordedHours }, shop_info: { no_float: noFloat }, file: { no_vat_file: noVatFile }, item: { at_price: atPrice }, customers: { over, often } };
}
