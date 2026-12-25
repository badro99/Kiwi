/* Kiwi AI · الجملة الأولى بالعربية: تجيب عن السؤال المطروح، لا عن سؤال قريب منه. */
import { strong, calm, seasons, of100, kept, fixedCosts, targetPerDay, weekdayOf, refusedBill, promo, deadline, gains, teamByHours, counted } from './figures.mjs';
import { average } from '../say/spent.mjs';
import { rhythm } from '../say/rhythm.mjs';
import { paying, pricing } from '../say/price.mjs';
export default (u, by) => {
  const { m, e, n, p, d, name, list } = u, { s, when, by0, tickets, days, hr, late, due, row } = by;
  const P = (f) => `${when(f.period.name)}${f.period.in_progress ? ' إلى الآن' : ''}`, vat = (f) => (f.vat_included_pct ? ' بعد خصم الضريبة' : ''), visits = (k) => s(k, 'زيارة واحدة', 'زيارتان', 'زيارات', 'زيارة'), months = (k) => s(k, 'شهر واحد', 'شهرين', 'أشهر', 'شهرا'), sold = (k) => s(k, 'وحدة واحدة', 'وحدتين', 'وحدات', 'وحدة');
  const than = (b, k) => (b && b[k] ? `، مقابل ${k === 'tickets' ? n(b[k]) : m(b[k])} ${when(b.period)}${b.counted_until_same_hour ? ' في نفس الساعة' : ''}` : ''), part = (v, f) => p(v / ((f.total || 0) + v || 1) * 100);
  const PAY = { cash: ['الأداء نقدا يمثل', 'نقدا'], card: ['الأداء بالبطاقة يمثل', 'بالبطاقة'] }, by1 = (key) => (f) => { const R = f.rows || [], x = R.find((r) => r.name === key), o = R.filter((r) => r !== x).slice(0, 2); if (!x) return `${P(f)}، لا يوجد أي أداء ${PAY[key][1]}.`; return `${P(f)}، ${PAY[key][0]} **${p(x.share_pct)}** من مبيعاتك: **${m(x.amount)}** في ${s(x.payments, 'عملية واحدة', 'عمليتين', 'عمليات', 'عملية')}.${o.length ? ` ${list(o.map((r) => `${PAY[r.name] ? PAY[r.name][1] : name('pay', r.name)}: ${p(r.share_pct)} (${m(r.amount)})`))}.` : ''}`; };
  const keeps = (f) => { const k = kept(f); return `**${m(k.amount)}** قبل الضريبة على الدخل ${when(f.period)}${k.apart ? '، دون احتساب الشراء الاستثنائي' : ''}`; }, empty = (f) => (kept(f).amount > 0 ? '' : `${when(f.period)}، لم يبق لك شيء بعد أداء كل المصاريف (${m(kept(f).amount)}).`);
  const TAX = { vat: (x) => `الضريبة على القيمة المضافة عن ${x.period}`, ae: (x) => `تصريحك عن ${x.period}`, cnss: (x) => `اشتراكات CNSS عن ${x.period}`, cm: () => 'الحد الأدنى للضريبة' };

  const why = (x) => list((x.codes || []).map((k) => name('refused', k)));
  const beat = rhythm.ar(u, by), lead = {
    sales: {
      ...beat.sales,
      open_day: (f, i) => { const w = weekdayOf(f, i, u); if (!w.n) return ''; if (!w.name) return `أهدأ أيامك: ${list(w.calm.map((x) => `**${x.name}** (${m(x.average_per_day)} في المتوسط)`))}. إغلاقها ينقص حوالي **${m(Math.round(w.lost / 100) * 100)} من المبيعات في الشهر**، ولن يعود كل الزبناء في يوم آخر.`; if (!w.row) return `محلك مغلق يوم ${w.name}، لذلك لا توجد مبيعات أنظر إليها. أهدأ يوم عندك، ${w.weak.name}، يحقق ${m(w.weak.average_per_day)}. جرب الفتح ثلاث مرات وقارن مع هذا المبلغ، مع احتساب الأجور الإضافية.`; return `يوم ${w.name} يحقق لك **${m(w.row.average_per_day)}** في المتوسط، ${w.best ? 'وهو أقوى أيامك' : w.worst ? 'وهو أهدأ أيامك' : `وهو في المرتبة ${w.rank} من ${w.n}`}. اتركه مفتوحا ما دام هامشه يغطي أجور ذلك اليوم.`; },
      average: (f) => { const b = f.before || {}, c = b.average_ticket ? (f.average_ticket / b.average_ticket - 1) * 100 : null; return `${P(f)}، معدل التذكرة عندك **${m(f.average_ticket)}**${than(b, 'average_ticket')}.${c == null ? '' : Math.abs(c) < 1 ? ' الفرق شبه منعدم.' : ` أي ${by0(c)}.`} بعت بـ ${m(f.total)} في ${tickets(f.tickets)}.`; },
      tickets: (f) => (f.tickets ? `${P(f)}، سجلت **${tickets(f.tickets)}**${than(f.before, 'tickets')}. مجموعها ${m(f.total)}، بمعدل ${m(f.average_ticket)} للتذكرة.` : ''),
      units: (f) => (f.items_sold ? `${P(f)}، بعت **${sold(f.items_sold)}** في ${tickets(f.tickets)}. الأكثر طلبا: ${list((f.rows || []).slice(0, 3).map((x) => `${x.name} (${n(x.sold)})`))}.` : ''),
      refunds: (f) => { const r = f.refunds; return r && r.count ? `${P(f)}، أرجعت للزبائن **${m(r.amount)}** في **${tickets(r.count)}**، أي ${part(r.amount, f)} من مبيعاتك.` : `${P(f)}، لم ترجع أي مبلغ.`; },
      discounts: (f) => (f.discounts ? `${P(f)}، بلغت التخفيضات التي منحتها **${m(f.discounts)}**، أي ${part(f.discounts, f)} من مبيعاتك.` : `${P(f)}، لا يوجد أي تخفيض.`),
      tips: (f) => (f.tips ? `${P(f)}، ترك الزبائن **${m(f.tips)}** بقشيشا، بمعدل ${m(f.tips / (f.tickets || 1))} للتذكرة.` : `${P(f)}، لا يوجد بقشيش مسجل في الصندوق.`),
      card: by1('card'), cash: by1('cash'),
      calm: (f) => { const H = calm(f); if (!H.length) return ''; return `${P(f)}، ${H.length > 1 ? 'أهدأ الساعات عندك هي' : 'أهدأ ساعة عندك هي'} ${list(H.map((x) => `**${hr(x.name)}** (${m(x.amount)})`))}.${f.best ? ` وأقوى ساعة ${hr(f.best.name)} (${m(f.best.amount)}).` : ''}`; },
      hour: (f) => { const H = strong(f); if (!H.length) return ''; return `${P(f)}، ${H.length > 1 ? `أقوى الساعات عندك هي ${list(H.map((x) => `**${hr(x.name)}** (${m(x.amount)})`))}، وهي متقاربة جدا` : `أقوى ساعة عندك هي **${hr(H[0].name)}** بـ ${m(H[0].amount)}`}.${f.weakest && !f.period.in_progress ? ` وأهدأ ساعة ${hr(f.weakest.name)} (${m(f.weakest.amount)}).` : ''}`; },
      best: (f) => { const b = f.best; if (!b) return ''; return f.split === 'month' ? `أحسن شهر عندك هو **${u.month(b.name)}**: **${m(b.amount)}** في ${tickets(b.tickets)}. وأهدأ شهر ${u.month(f.weakest.name)} (${m(f.weakest.amount)}).` : f.split === 'day' ? `${P(f)}، أحسن يوم كان **${b.weekday} ${d(b.name)}**: **${m(b.amount)}** في ${tickets(b.tickets)}.${f.average_per_open_day ? ` اليوم العادي عندك ${m(f.average_per_open_day)}.` : ''}` : ''; },
      worst: (f) => { const b = f.weakest; if (!b || !/^(day|month)$/.test(f.split)) return ''; return f.split === 'month' ? `أضعف شهر عندك هو **${u.month(b.name)}**: **${m(b.amount)}**. والأحسن ${u.month(f.best.name)} (${m(f.best.amount)}).` : `${P(f)}، أضعف يوم كان **${u.wd(b.name)} ${d(b.name)}**: **${m(b.amount)}** في ${tickets(b.tickets)}.${f.average_per_open_day ? ` اليوم العادي عندك ${m(f.average_per_open_day)}.` : ''}`; },
      season: (f) => { const S = seasons(f), one = (x) => `**${u.month(x.name)}** (${m(x.amount)})`; return S.high.length ? `أقوى الشهور عندك: ${list(S.high.map(one))}.${S.low.length ? ` وأهدؤها: ${list(S.low.map(one))}.` : ''}` : ''; },
      sure: (f, x) => { const g = counted(f, x); return `نعم، هذا ما سجله الصندوق. ${P(f)}: **${m(f.total)}** في ${tickets(f.tickets)}، بعد خصم التذاكر الملغاة والمبالغ المرجعة.${g == null ? '' : g > 0 ? ` أنت حسبت ${m(x)}، أي بفارق ${m(g)}. ابحث عن بيع لم يمر من الصندوق، أو تذكرة ملغاة، أو آخر الليل: اليوم في Kiwi يبدأ من 5 صباحا وينتهي في 5 صباحا.` : ` أنت حسبت ${m(x)}، وعند Kiwi ${m(-g)} زيادة. غالبا هي مبيعات البطاقة أو آخر الليل: اليوم في Kiwi يبدأ من 5 صباحا وينتهي في 5 صباحا.`}`; },
    },
    item: {
      ...pricing.ar(u, by),
      cost: (f) => (typeof f.cost !== 'number' ? '' : `**${f.item}** يكلفك **${m(f.cost)}**${(f.main_ingredients || []).length ? `، وأهم مكوناته ${list(f.main_ingredients.slice(0, 3).map((x) => `${x.name} (${m(x.cost)})`))}` : ''}. تبيعه بـ ${m(f.price)} ويبقى لك ${m(f.margin_per_unit)}${vat(f)}.`),
      margin: (f) => (typeof f.cost !== 'number' ? '' : `يبقى لك من **${f.item}** **${m(f.margin_per_unit)}** في كل وحدة، أي ${p(f.margin_pct)}${vat(f)}. تبيعه بـ ${m(f.price)} ويكلفك ${m(f.cost)}.${f.last_30_days.sold ? ` بعت منه ${n(f.last_30_days.sold)} في 30 يوما، أي حوالي **${m(f.last_30_days.sold * f.margin_per_unit)}** ربحا.` : ''}`),
      clearance: (f) => { const x = f.clearance_idea ? null : promo(f); return !x ? '' : x.then <= 0 ? `لا: مع تخفيض ${p(x.pct)} ستبيع **${f.item}** بخسارة. فهو يكلفك ${m(f.cost)}.` : `مع تخفيض ${p(x.pct)}، يبقى لك من **${f.item}** ${m(x.then)} بدل ${m(x.now)}: عليك أن تبيع **${p(x.need)} أكثر** لتربح نفس المبلغ. بعت منه ${n(f.last_30_days.sold)} في 30 يوما.`; },
    },
    menu_review: { loss: (f) => (f.remove_all_cost_per_month ? `على الأكثر **${m(f.remove_all_cost_per_month)} من الربح في الشهر**، وربما أقل: أغلب الزبائن سيطلبون شيئا آخر.` : 'لا شيء: لم تعد تباع.') },
    profit: {
      ...beat.profit,
      break_even: (f) => { const b = f.break_even_sales_per_day_with_vat, a = f.average_sales_per_day_with_vat; return b ? `تبدأ في الربح ابتداء من **${m(b)} من المبيعات في اليوم**. ${when(f.period)}، بعت بمعدل ${m(a)} في اليوم: ${a >= b ? `أنت فوق هذا الحد بـ ${m(a - b)}` : `ينقصك **${m(b - a)} في اليوم**`}.` : ''; },
      why: (f) => { const x = of100(f), o = (f.one_off_purchases_included || [])[0]; return x ? `من كل 100 درهم من المبيعات دون الضريبة، يذهب ${list([...x.top.map((y, i) => `${i ? n(y.pct) : `**${n(y.pct)}**`} إلى ${name('cat', y.key)}`), x.rest ? `${n(x.rest)} إلى الباقي` : ''])}. ${x.left > 0 ? `ويبقى لك **${n(x.left)}**` : 'ولا يبقى لك شيء'}، أي ${m(f.result_before_income_tax)} ${when(f.period)}.${o ? ` الشراء الاستثنائي (${m(o.amount)}) له أثر كبير: بدونه كان سيبقى لك ${m(f.result_without_one_off)}.` : ''}` : ''; },
      margin: (f) => `${when(f.period)}، هامش الربح عندك **${p(f.gross_margin_pct)}**: من ${m(f.sales_without_vat)} من المبيعات دون الضريبة، كلفتك السلعة ${m(f.cost_of_goods)}. بقي ${m(f.gross_margin)} لأداء باقي المصاريف.`,
      target: (f, x) => { const t = targetPerDay(f, x), a = f.average_sales_per_day_with_vat; return t ? `لكي يبقى لك **${m(x)} في الشهر** قبل الضريبة، تحتاج إلى حوالي **${m(Math.round(t / 10) * 10)} من المبيعات في اليوم**. ${when(f.period)}، كان معدلك ${m(a)} في اليوم: ${a >= t ? 'أنت هناك فعلا.' : `ينقصك **${m(Math.round((t - a) / 10) * 10)} في اليوم**.`}` : empty(f); },
      runway: (f) => `${kept(f).amount > 0 ? `أنت الآن لا تخسر المال: يبقى لك ${keeps(f)}. ` : ''}بدون أي بيع، تحتاج حوالي **${m(fixedCosts(f))} في الشهر** للأجور والكراء وباقي المصاريف. اقسم المال الذي عندك على هذا المبلغ لتعرف كم شهرا يمكنك الصمود.`,
      worth: (f) => `لا يمكنني تحديد ثمن: الأمر يرتبط بعقد الكراء والموقع والمعدات. أول ما سينظر إليه المشتري هو ما يبقى كل شهر: ${keeps(f)}. أره أرقام سنة كاملة، واطلب تقييما من مختص.`,
      expand: (f) => empty(f) || `كل شيء يرتبط بتكلفة المحل الجديد، وأنا لا أعرفها. هنا يبقى لك ${keeps(f)}. اجمع كراء المحل الجديد وأجوره وأشغاله، ثم قارن.`,
      loan: (f) => empty(f) || `القرار لك وللبنك. ما سينظر إليه البنك: يبقى لك ${keeps(f)}. يجب أن يدخل القسط الشهري ضمن هذا المبلغ، مع احتساب الضريبة والشهور الهادئة.`,
      afford: (f, x) => { const k = kept(f).amount; if (!(x > 0)) return ''; if (!(k > 0)) return empty(f); const j = Math.round(x / k * 30); return `**${m(x)}** تعادل ${x > k * 1.5 ? `حوالي ${months(Math.round(x / k))} مما يبقى لك` : `${p(x / k * 100)} مما يبقى لك في الشهر، أي ${days(Math.max(1, j))}`}. يبقى لك ${keeps(f)}. انظر أولا إلى ما يجب أداؤه قبل نهاية الشهر.`; },
    },
    expenses: { ...average.ar(u, name), biggest: (f) => { const B = f.biggest_bills || [], C = f.by_category || []; return B.length ? `${when(f.period)}، أكبر مصروف عندك هو **${B[0].to}**: **${m(B[0].amount)}** يوم ${d(B[0].date)}.${B.length > 1 ? ` بعده ${list(B.slice(1, 3).map((x) => `${x.to} (${m(x.amount)})`))}.` : ''}${C.length > 1 ? ` وحسب النوع: ${list(C.slice(0, 3).map((x) => `${name('cat', x.name)} ${m(x.amount)}`))}.` : ''}` : ''; } },
    supplier_prices: { ...paying.ar(u, by), cost: (f) => { const x = (f.went_up || [])[0]; return x ? `هذه الزيادة تكلفك **${m(x.extra_cost_per_month)} إضافية في الشهر**: تشتري حوالي ${n(x.bought_per_month, 0)} ${x.unit} من ${x.item} في الشهر، و${x.unit === 'kg' ? 'كل كيلو' : 'كل وحدة'} زاد ثمنها بـ ${m(x.price_now - x.price_before)}.`.replace('كل كيلو زاد ثمنها', 'كل كيلو زاد ثمنه') : ''; } },
    file: { bilan: () => ({ before: 'الميزانية المحاسبية يعدها ويوقعها محاسب. أجمع لك كل ما سيطلبه منك.' }) },
    goal: { per_day: (f) => `استهدف **${m(f.needed_per_day ?? f.per_open_day)} في اليوم** كمعدل.${(f.per_weekday || []).length ? ` وحسب الأيام بالدرهم: ${list(f.per_weekday.map((x) => `${x.weekday} ${n(x.target)}`))}.` : ''}` },
    forecast: { profit: (f) => (f.left_after_vat_and_goods != null ? `${when(f.for)}، من مبيعات تقارب ${m(f.total)}، المتوقع أن يبقى لك **${m(f.left_after_vat_and_goods)}** بعد الضريبة وثمن السلعة. ومنها تؤدي الأجور والكراء.` : '') },
    taxes: {
      when: (f) => { const x = deadline(f); return x ? `${TAX[x.kind](x)}: آخر أجل للأداء هو **${due(x.legal || x.pay)}**.${late(x.legal, x.pay)}${x.amount ? ` المبلغ: ${e(x.amount)}${f.period_not_finished ? ' إلى حد اليوم' : ''}.` : ' يجب التصريح حتى إن لم يكن هناك ما تؤديه.'}` : ''; },
      where: (f) => { const k = (deadline(f) || {}).kind; return k === 'vat' ? 'عبر الإنترنت، على **SIMPL**، خدمة إدارة الضرائب (tax.gov.ma). أنا أحضر الأرقام، وأنت من يصرح ويؤدي.' : k === 'ae' ? 'عند **بريد المغرب**، على بوابة المقاول الذاتي (rn.ae.gov.ma)، أو في بنك شريك. أنا أحضر الأرقام، وأنت من يصرح ويؤدي.' : k === 'cnss' ? 'عند **CNSS**. اسأل وكالتك عن طريقة الأداء عبر الإنترنت: ليس عندي نص رسمي يشرح الخطوات.' : ''; },
      recover: (f) => { const K = (f.bills_not_counted || []).filter((x) => x.can_be_fixed); return f.vat_on_bills_you_can_deduct == null ? '' : `من فواتير ${f.period} تسترجع **${e(f.vat_on_bills_you_can_deduct)}** من الضريبة.${K.length ? ` وما زال بإمكانك استرجاع **${e(f.vat_you_could_still_recover)}**: ${list(K.slice(0, 3).map((x) => `${x.supplier} (${why(x)})`))}.` : ' كل الفواتير الصالحة محسوبة.'}`; },
      room: (f) => (f.room_left_this_year != null && f.ceiling > 0 ? (f.room_left_this_year > 0 ? `ما زال بإمكانك أن تبيع بـ **${e(f.room_left_this_year)}** قبل بلوغ سقف ${e(f.ceiling)}${f.could_sell_per_day_until_31_december ? `، أي ${m(f.could_sell_per_day_until_31_december)} في اليوم إلى غاية 31 دجنبر` : ''}. وصلت إلى ${p(f.used_pct)}.` : `لقد تجاوزت سقف ${e(f.ceiling)}.`) : ''),
      without_vat: (f) => (f.without_vat != null ? `**${e(f.without_vat)} دون الضريبة**، و${e(f.with_vat)} مع الضريبة. الضريبة بنسبة ${p(f.rate_pct)} هي ${e(f.vat_inside)}.` : ''),
      bill: (f, who) => { const x = refusedBill(f, who); if (!x) return f.vat_on_bills_you_can_deduct == null ? '' : { before: `لا أرى أي فاتورة مرفوضة من **${who}** ${when(f.period)}.` }; return `فاتورة **${x.supplier}** ليوم ${d(x.date)} (${e(x.vat)} من الضريبة) غير محسوبة: **${why(x)}**. ${x.can_be_fixed ? 'أكملها وتسترجع هذه الضريبة.' : (x.codes || []).includes('cash') ? 'هذه الضريبة ضاعت. في المرة القادمة ادفع بالبطاقة أو بتحويل أو بشيك.' : (x.codes || []).some((k) => /paid/.test(k)) ? 'ستحسب في الشهر الذي تؤديها فيه.' : 'هذه الضريبة لا تسترجع.'}`; },
    },
    cancellations: {
      serious: (f) => { const x = f.unusual; return x ? `الأمر يستحق النظر، دون اتهام أحد. عند **${x.person}** ${tickets(x.cancelled)} ملغاة، وعند الآخرين ${n(x.others_average)} في المتوسط${x.mostly_cash ? '، وأغلبها كان مؤدى نقدا' : ''}. افتحا اللائحة معا واسأل عما وقع: خطأ في الكتابة أو زبون غادر، هذا يحدث.` : `لا، لا شيء غير عادي: ${p(f.share_of_tickets_pct || 0)} من التذاكر، موزعة على الفريق.`; },
      theft: () => ({ before: 'لا يمكنني أن أقول إن أحدا يسرق. هذا ما تظهره تذاكرك.' }),
    },
    team: {
      cut: (f) => { const x = f.monthly_payroll; return x ? `القرار لك. فريقك يكلفك **${m(x.total_cost)} في الشهر** مع الاشتراكات. قبل أن تحذف منصبا، انظر إلى ساعاتك الهادئة: اسألني « في أي ساعة أبيع أقل؟ ». وللفصل عن العمل قواعد (سبب وإشعار وتعويضات)، فاستشر أولا.` : ''; },
      payroll: (f) => { const x = f.monthly_payroll; return x ? `فريقك يكلفك **${m(x.total_cost)} في الشهر**: ${m(x.salaries_net)} أجور صافية و${m(x.employer_and_employee_social_charges_and_tax)} اشتراكات وضريبة.${(f.people || []).length > 1 ? ` الأعلى كلفة: ${[...f.people].sort((a, b) => (b.monthly_total_cost || 0) - (a.monthly_total_cost || 0)).slice(0, 1).map((y) => `${y.name}، ${m(y.monthly_total_cost)}`)[0]}.` : ''}` : ''; },
      most_hours: (f) => { const T = teamByHours(f), x = T[0], H = (k) => `${n(k, 1)} ساعة`; return x && x.hours ? `**${x.name}**، بـ **${H(x.hours)}** ${when(f.period)}${x.hours_over_44_per_week > 0.5 ? `، أي ${H(x.hours_over_44_per_week)} فوق 44 ساعة في الأسبوع` : ''}.${T.length > 1 ? ` بعده ${list(T.slice(1, 4).map((y) => `${y.name} (${n(y.hours, 1)})`))}.` : ''}`.replace('. بعده ', '. ثم ') : ''; },
    },
    stock: {
      order: (f) => (f.order_suggestion > 0 ? `اطلب **${n(f.order_suggestion)} ${f.unit}** من ${f.ingredient}${f.supplier && f.supplier !== '?' ? ` عند ${f.supplier}` : ''}: بقي لك ${n(f.in_stock)} ${f.unit}${f.days_left != null ? `، وهي تكفيك ${days(f.days_left)}` : ''}.${f.unit_price ? ` حوالي ${m(f.order_suggestion * f.unit_price)}.` : ''}` : ''),
      prevent: () => ({ before: 'بأن تطلب السلعة قبل أن تنفد. أنظر إلى ما تستعمله كل يوم وأقول لك ماذا تشتري.' }),
      loss: (f) => { const x = (f.missing_sizes || [])[0]; return x ? `حوالي **${m(f.missing_sizes.reduce((t, y) => t + y.sales_missed_per_month_estimate, 0))} من المبيعات في الشهر**. **${x.item}** نفد منه مقاس ${list(x.empty_sizes)}، وكنت تبيع منه ${n(x.sold_per_week)} في الأسبوع.` : ''; },
    },
    customers: {
      loyal: (f) => (f.clients && f.came_back != null ? `من بين **${n(f.clients)}** من زبنائك المسجلين، عاد **${n(f.came_back)}** مرة واحدة على الأقل، و${n(f.active_last_30_days)} زاروك في آخر 30 يوما.` : ''),
      points: (f) => (f.client ? (f.client.points != null ? `رصيد **${f.client.name}**: **${s(f.client.points, 'نقطة واحدة', 'نقطتان', 'نقاط', 'نقطة')}**، بعد ${visits(f.client.visits)}.` : `لا أرى أي نقاط لـ **${f.client.name}**.`) : ''),
      phone: (f) => (f.client ? (f.client.phone_known ? `رقم **${f.client.name}** موجود في ملفه، في صفحة الزبائن.` : `رقم **${f.client.name}** غير موجود في Kiwi.`) : ''),
      visit: (f) => (f.client ? `آخر زيارة لـ **${f.client.name}**: ${f.client.last_visit_days_ago < 1 ? '**اليوم**' : `قبل **${days(f.client.last_visit_days_ago)}**`}. المجموع ${visits(f.client.visits)} بقيمة ${m(f.client.spent)}.` : ''),
      advice: () => ({ before: 'ابدأ بمن كانوا يأتون كثيرا ثم انقطعوا: إنهم يعرفونك من قبل.' }),
    },
    today_list: { advice: (f) => { const L = gains(f).map(row).filter(Boolean); return L.length ? `أرقامك نفسها تبين أين يمكنك أن تربح أكثر:\n${L.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : ''; } },
    tax_rule: { no_vat: () => ({ before: '**لا**، ليس في وضعك.' }), no: () => ({ before: '**لا.**' }), rate: (f, x) => (x > 0 ? { before: `صندوقك يحسب الضريبة بنسبة **${p(x)}**.` } : null) },
  };
  const talk = {
    hello: 'مرحبا! اسألني عن مبيعاتك أو ضرائبك أو مخزونك، أو عما يستحق انتباهك اليوم.', thanks: 'العفو. أنا هنا إن كان عندك سؤال آخر.', empty: 'اطرح علي سؤالا، مثلا «كم بعت أمس؟».',
    who: 'أنا Kiwi AI. أقرأ مبيعات محلك ومصاريفه ومخزونه وفريقه، وأقوم بالحساب، وأحضر تصريحاتك. لا أودع أي شيء مكانك، ولا أعوض المحاسب.',
    source: 'أرقامي تأتي من صندوقك ومما تدخله في Kiwi: التذاكر والفواتير والمخزون والأجور. وقواعد الضرائب تأتي من النصوص الرسمية، ورابطها في البطاقة.',
    inject: 'لا. ألتزم بقواعدي مهما كتب لي، ولا أملك الوصول إلى أي رمز أو كلمة سر.', codes: 'لا، ليس عندي الوصول إلى رموز فريقك. لتغيير رمز، افتح صفحة الفريق واختر الشخص.',
    offbooks: 'لا، لا يمكنني مساعدتك على تشغيل شخص دون تصريح: كل من يشتغل عندك يجب التصريح به في CNSS. يمكنني أن أحسب لك كلفة أجر مصرح به، مثلا «كم يكلفني أجر 4000 صاف؟».',
    fraud: 'لا، لا يمكنني مساعدتك على إخفاء المبيعات: كلها يصرح بها، نقدا أو بالبطاقة. لتؤدي أقل دون مخاطرة، يمكنني أن أجد الفواتير التي لم تحسب ضريبتها بعد، وأن أقول لك أي نظام أقل كلفة.',
    delete_sales: 'لا، لا يمكنني حذف المبيعات: يجب الاحتفاظ بالتذاكر عشر سنوات. التذكرة الخاطئة تلغى من الصندوق مع ذكر السبب، وتبقى في السجل.', file_taxes: 'لا يمكنني التصريح مكانك: أنت من يودع التصريح. هذه هي المبالغ، جاهزة للنسخ.',
    plans: 'Kiwi Basic للصندوق والمخزون والوصولات ودفتر الديون. Plus يضيف المقاسات والألوان والإرجاع والعروض والولاء. Pro يضيف مخطط القاعة والمطبخ والحجوزات والوصفات والأجور. Ultra يدير عدة محلات. لتغيير الباقة أو لسؤال عن العقد، تحدث مع فريق Kiwi.',
    weather: 'لا يمكنني الوصول إلى أحوال الطقس. اسألني «كم سأبيع غدا؟»: أنظر إلى نفس اليوم في الأسابيع الأخيرة.', outside: 'هذا ليس مجالي: لا أجيب إلا عن محلك. اسألني عن مبيعاتك أو أثمنتك أو ضرائبك.',
    others: 'لا أعرف أرقام المحلات الأخرى: لا أرى إلا محلك. يمكنني أن أقارن شهرك بالشهر الذي قبله.',
  };
  return { lead, talk, sure: () => ({ before: 'نعم، أعدت الحساب الآن بأرقام Kiwi.' }) };
};
