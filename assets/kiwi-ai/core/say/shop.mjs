/* Kiwi AI · les phrases sur la boutique elle-même (core/shop.mjs) et sur le nombre de clients, dans
 * les cinq écritures. Même contrat que say/fr.mjs : u → { say, ask }. */
/* « 08:00 » se lit 8 h, 8 am, 08:00 ou 8h. */
export const HOUR = {
  fr: (t) => (/^(24|00):00$/.test(t) ? 'minuit' : t === '12:00' ? 'midi' : `${+t.slice(0, 2)}\u00a0h${t.slice(3) === '00' ? '' : '\u00a0' + t.slice(3)}`),
  en: (t) => { const h = +t.slice(0, 2) % 24, k = t.slice(3); return h === 0 && k === '00' ? 'midnight' : h === 12 && k === '00' ? 'noon' : `${h % 12 || 12}${k === '00' ? '' : ':' + k}\u00a0${h < 12 ? 'am' : 'pm'}`; },
  ar: (t) => (t === '24:00' ? '00:00' : t),
  az: (t) => (/^(24|00):00$/.test(t) ? 'nos lil' : `${+t.slice(0, 2)}h${t.slice(3) === '00' ? '' : t.slice(3)}`),
};
HOUR.dj = HOUR.ar;
/* La semaine : les jours de suite aux mêmes heures ne font qu'un. */
const runs = (W) => { const out = []; for (const d of W) { const k = JSON.stringify(d.periods), x = out[out.length - 1]; if (x && x.k === k) { x.to = d.weekday; x.n++; } else out.push({ k, from: d.weekday, to: d.weekday, n: 1, periods: d.periods }); } return { on: out.filter((x) => x.periods.length), off: out.filter((x) => !x.periods.length), days: W.filter((x) => x.periods.length).length }; };
const H = HOUR, names = (f, u, others, job = true) => u.some(f.team.map((x) => (job && x.job ? `${x.name} (${x.job})` : x.name)), 8, others);

const fr = (u) => {
  const { m, n, d, list } = u, h = H.fr, s = (k, one, many) => `${n(k)} ${k < 2 ? one : many}`, others = (k) => s(k, 'autre', 'autres'), P = (l) => l.map((p, i) => `${i ? 'puis ' : ''}de ${h(p.from)} à ${h(p.to)}`).join(', ');
  return {
    say: {
      shop_info(f) {
        if (f.plan) return `Vous êtes sur **${f.plan}**.`;
        if (f.team) return f.people === 1 ? `Votre équipe, c’est une personne : ${names(f, u, others)}.` : `Votre équipe compte **${n(f.people)} personnes** : ${names(f, u, others)}.`;
        if (f.planned) { const D = `${u.cap(f.weekday)} ${d(f.day)}`; return f.planned.length ? `**${D}**, ${f.planned.length === 1 ? 'une personne est prévue' : `${n(f.planned.length)} personnes sont prévues`} : ${u.some(f.planned.map((x) => `**${x.name}** (${h(x.from)} à ${h(x.to)})`), 8, others)}.` : /not filled/.test(f.note || '') ? `Le planning n’est pas encore rempli pour ${f.weekday} ${d(f.day)}. Vous le faites dans Équipe.` : `Personne n’est au planning ${f.weekday} ${d(f.day)}.`; }
        if (f.on_shift) {
          const L = f.on_shift, one = (x) => `**${x.name}** depuis ${h(x.since)}${x.on_break ? ' (en pause)' : ''}`, plan = (f.planned_today || []).filter((x) => !L.some((y) => y.name === x.name));
          return `${L.length === 1 ? `Une personne au travail en ce moment : ${one(L[0])}.` : L.length ? `**${n(L.length)} personnes** au travail en ce moment : ${u.some(L.map(one), 8, others)}.` : f.none ? 'Personne ne pointe sur Kiwi, je ne vois donc pas qui est là.' : 'Personne n’a pointé pour l’instant.'}${plan.length ? ` ${L.length ? 'Encore prévus' : 'Prévus'} aujourd’hui : ${u.some(plan.map((x) => `${x.name} (${h(x.from)} à ${h(x.to)})`), 8, others)}.` : ''}`;
        }
        if (f.items != null) { const c = f.categories.filter((x) => x.name), lo = Math.min(...f.categories.map((x) => x.from)), hi = Math.max(...f.categories.map((x) => x.to)); return `Votre ${f.catalogue ? 'catalogue' : 'carte'} compte **${s(f.items, 'article', 'articles')}**, de ${n(lo)} à ${m(hi)}${c.length > 1 ? ` : ${u.some(c.map((x) => `${x.name} (${n(x.items)})`), 8, others)}` : ''}.${f.hidden_right_now ? ` ${s(f.hidden_right_now, 'article est retiré', 'articles sont retirés')} de la vente en ce moment.` : ''}`; }
        if (f.whole_week) { const R = runs(f.week), D = (r) => (r.n === 1 ? `le ${r.from}` : `du ${r.from} au ${r.to}`); return `Vous ouvrez **${R.days} jours sur 7** : ${R.on.map((r) => `${r.n === 7 ? 'tous les jours' : D(r)} ${P(r.periods)}`).join(' ; ')}${R.off.length ? `. Fermé ${list(R.off.map(D))}` : ''}.`; }
        if (f.periods) {
          const day = `**${u.cap(f.weekday)} ${d(f.day)}**`, sp = f.special && !/^(closed|special hours)$/.test(f.special) ? ` (${f.special})` : '';
          if (!f.today) return f.open_that_day ? `${day}${sp}, vous êtes ouvert ${P(f.periods)}.` : `${day}${sp}, vous êtes fermé.`;
          return !f.open_that_day ? `Vous êtes **fermé** aujourd’hui${sp}.` : f.open_now ? `Vous êtes **ouvert** en ce moment, jusqu’à **${h(f.closes_at)}**. Aujourd’hui${sp} : ${P(f.periods)}.` : f.opens_at ? `Vous êtes **fermé** en ce moment et vous ouvrez à **${h(f.opens_at)}**. Aujourd’hui${sp} : ${P(f.periods)}.` : `Vous êtes **fermé** : la journée est finie. Aujourd’hui${sp}, c’était ${P(f.periods)}.`;
        }
        if (f.open) { const L = [`${m(f.opening_float)} de fond`, `${m(f.cash_sales + (f.cash_tips || 0))} encaissés en espèces depuis ${h(f.since)}`, f.cash_put_in && `${m(f.cash_put_in)} ajoutés`].filter(Boolean), O = [f.cash_taken_out && `${m(f.cash_taken_out)} sortis`, f.cash_refunds && `${m(f.cash_refunds)} remboursés`].filter(Boolean); return `Il devrait y avoir environ **${m(f.should_hold)}** ${f.open_drawers > 1 ? `dans vos ${n(f.open_drawers)} caisses ouvertes` : 'dans la caisse'} : ${list(L)}${O.length ? `, moins ${list(O)}` : ''}.`; }
        if (f.closed_day) { const g = f.difference; return `La caisse est fermée. Dernière clôture : **${u.wd(f.closed_day)} ${d(f.closed_day)} à ${h(f.closed_at)}**${f.counted != null ? `, avec **${m(f.counted)}** comptés` : ''}${g == null ? '' : g ? `, ${m(Math.abs(g))} de ${g < 0 ? 'moins' : 'plus'} que prévu` : ', pile le montant prévu'}.`; }
        return '';
      },
      customers(f) {
        if (f.with_a_phone != null) return `Vous avez **${s(f.clients, 'client enregistré', 'clients enregistrés')}** : ${s(f.active_last_30_days, 'est venu', 'sont venus')} ces 30 derniers jours, ${s(f.new_this_month, 'est nouveau', 'sont nouveaux')} ce mois-ci.`;
        if (f.came_today != null) return f.came_today ? `**${s(f.came_today, 'client enregistré', 'clients enregistrés')}** ${f.came_today < 2 ? 'est passé' : 'sont passés'} aujourd’hui : ${u.some(f.list.map((x) => `${x.name} (${h(x.at)})`), 5, others)}.` : 'Aucun client enregistré n’est passé pour l’instant aujourd’hui.';
      },
    },
    ask: {
      'no-clock-yet': () => 'Personne ne pointe encore sur Kiwi, et le planning est vide. Faites pointer l’équipe à la caisse et je vous dirai qui est là.', 'no-items-yet': () => 'Je ne vois encore aucun article avec un prix. Ajoutez-les, ou importez-les d’un fichier Excel.', 'no-hours-yet': () => 'Vos horaires ne sont pas encore dans Kiwi. Entrez-les dans Paramètres, « Heures d’ouverture ».', 'no-drawer-yet': () => 'Aucune caisse n’a été ouverte ces derniers jours : je ne peux pas dire ce qu’elle contient.', 'howto-unknown': () => 'Je ne sais pas encore expliquer ça. L’équipe Kiwi peut vous aider.',
    },
  };
};

const en = (u) => {
  const { m, n, d, list } = u, h = H.en, s = (k, one, many) => `${n(k)} ${k === 1 ? one : many}`, others = (k) => s(k, 'other', 'others'), P = (l) => l.map((p, i) => `${i ? 'then ' : ''}from ${h(p.from)} to ${h(p.to)}`).join(', ');
  return {
    say: {
      shop_info(f) {
        if (f.plan) return `You’re on **${f.plan}**.`;
        if (f.team) return f.people === 1 ? `Your team is one person: ${names(f, u, others)}.` : `Your team is **${n(f.people)} people**: ${names(f, u, others)}.`;
        if (f.planned) { const D = `${f.weekday} ${d(f.day)}`; return f.planned.length ? `**${D}**: ${f.planned.length === 1 ? 'one person is scheduled' : `${n(f.planned.length)} people are scheduled`}, ${u.some(f.planned.map((x) => `**${x.name}** (${h(x.from)} to ${h(x.to)})`), 8, others)}.` : /not filled/.test(f.note || '') ? `The schedule for ${D} is not filled in yet. You do it in Team.` : `Nobody is on the schedule on ${D}.`; }
        if (f.on_shift) {
          const L = f.on_shift, one = (x) => `**${x.name}** since ${h(x.since)}${x.on_break ? ' (on a break)' : ''}`, plan = (f.planned_today || []).filter((x) => !L.some((y) => y.name === x.name));
          return `${L.length === 1 ? `One person is working right now: ${one(L[0])}.` : L.length ? `**${n(L.length)} people** are working right now: ${u.some(L.map(one), 8, others)}.` : f.none ? 'Nobody clocks in with Kiwi, so I can’t see who is there.' : 'Nobody has clocked in yet.'}${plan.length ? ` ${L.length ? 'Still expected' : 'Expected'} today: ${u.some(plan.map((x) => `${x.name} (${h(x.from)} to ${h(x.to)})`), 8, others)}.` : ''}`;
        }
        if (f.items != null) { const c = f.categories.filter((x) => x.name), lo = Math.min(...f.categories.map((x) => x.from)), hi = Math.max(...f.categories.map((x) => x.to)); return `Your ${f.catalogue ? 'catalogue' : 'menu'} has **${s(f.items, 'item', 'items')}**, from ${n(lo)} to ${m(hi)}${c.length > 1 ? `: ${u.some(c.map((x) => `${x.name} (${n(x.items)})`), 8, others)}` : ''}.${f.hidden_right_now ? ` ${s(f.hidden_right_now, 'item is', 'items are')} off sale right now.` : ''}`; }
        if (f.whole_week) { const R = runs(f.week), D = (r) => (r.n === 1 ? r.from : `${r.from} to ${r.to}`); return `You open **${R.days} days a week**: ${R.on.map((r) => `${r.n === 7 ? 'every day' : D(r)} ${P(r.periods)}`).join('; ')}${R.off.length ? `. Closed ${list(R.off.map((r) => (r.n === 1 ? `on ${r.from}` : D(r))))}` : ''}.`; }
        if (f.periods) {
          const day = `**${f.weekday} ${d(f.day)}**`, sp = f.special && !/^(closed|special hours)$/.test(f.special) ? ` (${f.special})` : '';
          if (!f.today) return f.open_that_day ? `On ${day}${sp} you’re open ${P(f.periods)}.` : `On ${day}${sp} you’re closed.`;
          return !f.open_that_day ? `You’re **closed** today${sp}.` : f.open_now ? `You’re **open** right now, until **${h(f.closes_at)}**. Today${sp}: ${P(f.periods)}.` : f.opens_at ? `You’re **closed** right now and you open at **${h(f.opens_at)}**. Today${sp}: ${P(f.periods)}.` : `You’re **closed**: the day is over. Today${sp} was ${P(f.periods)}.`;
        }
        if (f.open) { const L = [`${m(f.opening_float)} of float`, `${m(f.cash_sales + (f.cash_tips || 0))} taken in cash since ${h(f.since)}`, f.cash_put_in && `${m(f.cash_put_in)} put in`].filter(Boolean), O = [f.cash_taken_out && `${m(f.cash_taken_out)} taken out`, f.cash_refunds && `${m(f.cash_refunds)} refunded`].filter(Boolean); return `There should be about **${m(f.should_hold)}** in ${f.open_drawers > 1 ? `your ${n(f.open_drawers)} open tills` : 'the till'}: ${list(L)}${O.length ? `, minus ${list(O)}` : ''}.`; }
        if (f.closed_day) { const g = f.difference; return `The till is closed. Last closing: **${u.wd(f.closed_day)} ${d(f.closed_day)} at ${h(f.closed_at)}**${f.counted != null ? `, with **${m(f.counted)}** counted` : ''}${g == null ? '' : g ? `, ${m(Math.abs(g))} ${g < 0 ? 'less' : 'more'} than expected` : ', exactly as expected'}.`; }
        return '';
      },
      customers(f) {
        if (f.with_a_phone != null) return `You have **${s(f.clients, 'customer', 'customers')}** on record: ${n(f.active_last_30_days)} came in the last 30 days and ${s(f.new_this_month, 'is', 'are')} new this month.`;
        if (f.came_today != null) return f.came_today ? `**${s(f.came_today, 'known customer', 'known customers')}** ${f.came_today === 1 ? 'has' : 'have'} come in today: ${u.some(f.list.map((x) => `${x.name} (${h(x.at)})`), 5, others)}.` : 'No known customer has come in yet today.';
      },
    },
    ask: {
      'no-clock-yet': () => 'Nobody clocks in with Kiwi yet, and the schedule is empty. Have the team clock in on the till and I’ll tell you who is there.', 'no-items-yet': () => 'I don’t see any item with a price yet. Add them, or import them from an Excel file.', 'no-hours-yet': () => 'Your opening hours aren’t in Kiwi yet. Enter them in Settings, “Opening hours”.', 'no-drawer-yet': () => 'No till has been opened in the last few days, so I can’t say what’s in it.', 'howto-unknown': () => 'I can’t explain that one yet. The Kiwi team can help you.',
    },
  };
};

/* 1 شخص واحد · 2 شخصان · 3-10 أشخاص · 11+ شخصا */
const ar = (u) => {
  const { m, n, d, list } = u, h = H.ar, few = (k, one, two, some, many) => (k === 1 ? one : k === 2 ? two : `${n(k)} ${k % 100 >= 3 && k % 100 <= 10 ? some : many}`), others = (k) => `${n(k)} آخرين`, P = (l) => l.map((p, i) => `${i ? 'ثم ' : ''}من ${h(p.from)} إلى ${h(p.to)}`).join('، ');
  return {
    say: {
      shop_info(f) {
        if (f.plan) return `اشتراكك هو **${f.plan}**.`;
        if (f.team) return `فريقك يضم **${few(f.people, 'شخصا واحدا', 'شخصين', 'أشخاص', 'شخصا')}**: ${names(f, u, others)}.`;
        if (f.planned) { const D = `${f.weekday} ${d(f.day)}`; return f.planned.length ? `**${D}**: في الجدول ${u.some(f.planned.map((x) => `**${x.name}** (من ${h(x.from)} إلى ${h(x.to)})`), 8, others)}.` : /not filled/.test(f.note || '') ? `جدول العمل ليوم ${D} غير معبأ بعد. تعبئه في صفحة الفريق.` : `لا أحد في جدول العمل يوم ${D}.`; }
        if (f.on_shift) {
          const L = f.on_shift, one = (x) => `**${x.name}** منذ ${h(x.since)}${x.on_break ? ' (في استراحة)' : ''}`, plan = (f.planned_today || []).filter((x) => !L.some((y) => y.name === x.name));
          return `${L.length ? `في العمل الآن **${few(L.length, 'شخص واحد', 'شخصان', 'أشخاص', 'شخصا')}**: ${u.some(L.map(one), 8, others)}.` : f.none ? 'لا أحد يسجل حضوره في Kiwi، لذلك لا أرى من هو حاضر.' : 'لم يسجل أحد حضوره بعد.'}${plan.length ? ` ${L.length ? 'وما زلنا ننتظر اليوم' : 'المبرمجون اليوم'}: ${u.some(plan.map((x) => `${x.name} (من ${h(x.from)} إلى ${h(x.to)})`), 8, others)}.` : ''}`;
        }
        if (f.items != null) { const c = f.categories.filter((x) => x.name), lo = Math.min(...f.categories.map((x) => x.from)), hi = Math.max(...f.categories.map((x) => x.to)); return `${f.catalogue ? 'الكتالوج' : 'القائمة'} ${f.catalogue ? 'يضم' : 'تضم'} **${few(f.items, 'منتجا واحدا', 'منتجين', 'منتجات', 'منتجا')}**، من ${n(lo)} إلى ${m(hi)}${c.length > 1 ? `: ${u.some(c.map((x) => `${x.name} (${n(x.items)})`), 8, others)}` : ''}.${f.hidden_right_now ? ` منها ${n(f.hidden_right_now)} خارج البيع الآن.` : ''}`; }
        if (f.whole_week) { const R = runs(f.week), D = (r) => (r.n === 1 ? `يوم ${r.from}` : `من ${r.from} إلى ${r.to}`); return `تفتح **${few(R.days, 'يوما واحدا', 'يومين', 'أيام', 'أيام')} في الأسبوع**: ${R.on.map((r) => `${r.n === 7 ? 'كل يوم' : D(r)} ${P(r.periods)}`).join('؛ ')}${R.off.length ? `. مغلق ${list(R.off.map(D))}` : ''}.`; }
        if (f.periods) {
          const day = `**${f.weekday} ${d(f.day)}**`, sp = f.special && !/^(closed|special hours)$/.test(f.special) ? ` (${f.special})` : '';
          if (!f.today) return f.open_that_day ? `يوم ${day}${sp}، يفتح محلك ${P(f.periods)}.` : `يوم ${day}${sp}، محلك مغلق.`;
          return !f.open_that_day ? `محلك **مغلق** اليوم${sp}.` : f.open_now ? `محلك **مفتوح** الآن حتى **${h(f.closes_at)}**. ساعات اليوم${sp}: ${P(f.periods)}.` : f.opens_at ? `محلك **مغلق** الآن ويفتح على الساعة **${h(f.opens_at)}**. ساعات اليوم${sp}: ${P(f.periods)}.` : `محلك **مغلق**: انتهى يوم العمل. ساعات اليوم${sp} كانت ${P(f.periods)}.`;
        }
        if (f.open) { const L = [`${m(f.opening_float)} رصيد البداية`, `${m(f.cash_sales + (f.cash_tips || 0))} مبيعات نقدية منذ ${h(f.since)}`, f.cash_put_in && `${m(f.cash_put_in)} أضيفت`].filter(Boolean), O = [f.cash_taken_out && `${m(f.cash_taken_out)} أخرجت`, f.cash_refunds && `${m(f.cash_refunds)} ردت للزبناء`].filter(Boolean); return `يفترض أن يكون في ${f.open_drawers > 1 ? `الصناديق المفتوحة (${n(f.open_drawers)})` : 'الصندوق'} حوالي **${m(f.should_hold)}**: ${list(L)}${O.length ? `، ناقص ${list(O)}` : ''}.`; }
        if (f.closed_day) { const g = f.difference; return `الصندوق مغلق. آخر إغلاق: **${u.wd(f.closed_day)} ${d(f.closed_day)} على الساعة ${h(f.closed_at)}**${f.counted != null ? `، وفيه **${m(f.counted)}**` : ''}${g == null ? '' : g ? `، ${g < 0 ? 'أقل' : 'أكثر'} من المنتظر بـ ${m(Math.abs(g))}` : '، تماما كما كان منتظرا'}.`; }
        return '';
      },
      customers(f) {
        if (f.with_a_phone != null) return `لديك **${few(f.clients, 'زبون واحد مسجل', 'زبونان مسجلان', 'زبناء مسجلين', 'زبونا مسجلا')}**: ${n(f.active_last_30_days)} زاروك في آخر 30 يوما، و${n(f.new_this_month)} جدد هذا الشهر.`;
        if (f.came_today != null) return f.came_today ? `زارك اليوم **${few(f.came_today, 'زبون مسجل واحد', 'زبونان مسجلان', 'زبناء مسجلين', 'زبونا مسجلا')}**: ${u.some(f.list.map((x) => `${x.name} (${h(x.at)})`), 5, others)}.` : 'لم يأت اليوم أي زبون مسجل حتى الآن.';
      },
    },
    ask: {
      'no-clock-yet': () => 'لا أحد يسجل حضوره في Kiwi بعد، والتخطيط فارغ. اجعل الفريق يسجل حضوره على الصندوق وسأخبرك بمن هو حاضر.', 'no-items-yet': () => 'لا أرى أي منتج بثمن بعد. أضف منتجاتك أو استوردها من ملف Excel.', 'no-hours-yet': () => 'ساعات عملك ليست في Kiwi بعد. أدخلها في الإعدادات، « ساعات العمل ».', 'no-drawer-yet': () => 'لم يُفتح أي صندوق في الأيام الأخيرة، لذلك لا أستطيع أن أقول ما فيه.', 'howto-unknown': () => 'لا أعرف بعد كيف أشرح هذا. فريق Kiwi يمكنه مساعدتك.',
    },
  };
};

const darija = (z) => (u) => {
  const { m, n, d, list } = u, t = (a, b) => (z ? b : a), h = z ? H.az : H.ar, others = (k) => `${n(k)} ${t('آخرين', 'khrin')}`, P = (l) => l.map((p, i) => `${i ? t('ومن ', 'w men ') : t('من ', 'men ')}${h(p.from)} ${t('حتى', 'tal')} ${h(p.to)}`).join(t('، ', ', '));
  const DAY = { lundi: 'tnin', mardi: 'tlat', mercredi: 'larb3', jeudi: 'lkhmis', vendredi: 'jem3a', samedi: 'sebt', dimanche: 'l7edd' }, wd = (x) => (z ? DAY[x] || x : x), nas = (k) => (k === 1 ? t('واحد', 'wa7ed') : k === 2 ? t('جوج', 'jouj') : n(k));
  return {
    say: {
      shop_info(f) {
        if (f.plan) return `${t('الاشتراك ديالك', 'L abonnement dyalek')}: **${f.plan}**.`;
        if (f.team) return `${t('ف الفريق ديالك', 'F l équipe dyalek')} **${nas(f.people)}${f.people > 1 ? t(' د الناس', ' d nas') : ''}**: ${names(f, u, others)}.`;
        if (f.planned) { const D = `${f.weekday} ${d(f.day)}`; return f.planned.length ? `**${D}**: ${t('خدامين', 'khddamin')} ${u.some(f.planned.map((x) => `**${x.name}** (${t('من', 'men')} ${h(x.from)} ${t('حتى', '7tal')} ${h(x.to)})`), 8, others)}.` : /not filled/.test(f.note || '') ? `${t('البلانينغ ديال', 'Le planning dyal')} ${D} ${t('باقي ما تعمرش. كتعمرو ف الفريق.', 'ba9i ma t3emmerch. Kat3emrou f Équipe.')}` : `${t('حتى واحد ما كاين ف البلانينغ نهار', '7ta wa7ed ma kayn f le planning nhar')} ${D}.`; }
        if (f.on_shift) {
          const L = f.on_shift, one = (x) => `**${x.name}** ${t('من', 'men')} ${h(x.since)}${x.on_break ? t(' (ف الاستراحة)', ' (f la pause)') : ''}`, plan = (f.planned_today || []).filter((x) => !L.some((y) => y.name === x.name));
          return `${L.length ? `${t('خدامين دابا', 'Khdamin daba')} **${nas(L.length)}${L.length > 1 ? t(' د الناس', ' d nas') : ''}**: ${u.some(L.map(one), 8, others)}.` : f.none ? t('حتى واحد ما كيبوانطي ف Kiwi، داكشي علاش ما كنشوفش شكون كاين.', '7ta wa7ed ma kaypointi f Kiwi, dakchi 3lach ma kanchoufch chkoun kayn.') : t('باقي ما بوانطا حتى واحد.', 'Ba9i ma pointa 7ta wa7ed.')}${plan.length ? ` ${L.length ? t('باقي غادي يجيو اليوم', 'Ba9i ghadi yjiw lyouma') : t('اللي مبرمجين اليوم', 'Li f planning lyouma')}: ${u.some(plan.map((x) => `${x.name} (${h(x.from)} ${t('حتى', 'tal')} ${h(x.to)})`), 8, others)}.` : ''}`;
        }
        if (f.items != null) { const c = f.categories.filter((x) => x.name), lo = Math.min(...f.categories.map((x) => x.from)), hi = Math.max(...f.categories.map((x) => x.to)); return `${f.catalogue ? t('ف الكاتالوك', 'F l catalogue') : t('ف المونو', 'F l menu')} ${t('عندك', '3endek')} **${n(f.items)} ${t('د المنتوجات', 'd les articles')}**, ${t('من', 'men')} ${n(lo)} ${t('حتى لـ', 'tal')} ${m(hi)}${c.length > 1 ? `: ${u.some(c.map((x) => `${x.name} (${n(x.items)})`), 8, others)}` : ''}.${f.hidden_right_now ? ` ${n(f.hidden_right_now)} ${t('محيدين من البيع دابا', 'm7eydin men lbi3 daba')}.` : ''}`; }
        if (f.whole_week) { const R = runs(f.week), D = (r) => (r.n === 1 ? `${t('نهار', 'nhar')} ${wd(r.from)}` : `${t('من', 'men')} ${wd(r.from)} ${t('حتى', 'tal')} ${wd(r.to)}`); return `${t('كتحل', 'Kat7ell')} **${n(R.days)} ${t('أيام ف السيمانة', 'iyam f simana')}**: ${R.on.map((r) => `${r.n === 7 ? t('كل نهار', 'koul nhar') : D(r)} ${P(r.periods)}`).join(t('؛ ', '; '))}${R.off.length ? `. ${t('مسدود', 'Mesdoud')} ${list(R.off.map(D))}` : ''}.`; }
        if (f.periods) {
          const day = `**${wd(f.weekday)} ${d(f.day)}**`, sp = f.special && !/^(closed|special hours)$/.test(f.special) ? ` (${f.special})` : '';
          if (!f.today) return f.open_that_day ? `${t('نهار', 'Nhar')} ${day}${sp} ${t('كتحل', 'kat7ell')} ${P(f.periods)}.` : `${t('نهار', 'Nhar')} ${day}${sp} ${t('المحل مسدود', 'lma7al mesdoud')}.`;
          return !f.open_that_day ? `${t('المحل', 'Lma7al')} **${t('مسدود', 'mesdoud')}** ${t('اليوم', 'lyouma')}${sp}.` : f.open_now ? `${t('المحل', 'Lma7al')} **${t('محلول', 'me7loul')}** ${t('دابا، حتى لـ', 'daba, 7ta l')} **${h(f.closes_at)}**. ${t('اليوم', 'Lyouma')}${sp}: ${P(f.periods)}.` : f.opens_at ? `${t('المحل', 'Lma7al')} **${t('مسدود', 'mesdoud')}** ${t('دابا وكيتحل مع', 'daba w kayt7ell m3a')} **${h(f.opens_at)}**. ${t('اليوم', 'Lyouma')}${sp}: ${P(f.periods)}.` : `${t('المحل', 'Lma7al')} **${t('مسدود', 'mesdoud')}**: ${t('النهار سالا. اليوم', 'nhar sala. Lyouma')}${sp} ${t('كان', 'kan')} ${P(f.periods)}.`;
        }
        if (f.open) { const L = [`${m(f.opening_float)} ${t('ديال الفون', 'dyal le fond')}`, `${m(f.cash_sales + (f.cash_tips || 0))} ${t('دخلات كاش من', 'dakhlat cash men')} ${h(f.since)}`, f.cash_put_in && `${m(f.cash_put_in)} ${t('تزادت', 'tzadet')}`].filter(Boolean), O = [f.cash_taken_out && `${m(f.cash_taken_out)} ${t('خرجات', 'kherjat')}`, f.cash_refunds && `${m(f.cash_refunds)} ${t('ترجعات للكليان', 'trej3at l les clients')}`].filter(Boolean); return `${f.open_drawers > 1 ? `${t('ف الكيسات المحلولين', 'F les caisses li me7loulin')} (${n(f.open_drawers)})` : t('ف الكيسا', 'F la caisse')} ${t('خاص يكون تقريبا', 'khass ykoun ta9riban')} **${m(f.should_hold)}**: ${list(L)}${O.length ? `, ${t('ناقص', 'na9es')} ${list(O)}` : ''}.`; }
        if (f.closed_day) { const g = f.difference; return `${t('الكيسا مسدودة. آخر مرة تسدات', 'La caisse mesdouda. Akher merra tseddat')}: **${wd(u.wd(f.closed_day))} ${d(f.closed_day)} ${t('مع', 'm3a')} ${h(f.closed_at)}**${f.counted != null ? `, ${t('وتحسب فيها', 'w t7seb fiha')} **${m(f.counted)}**` : ''}${g == null ? '' : g ? `, ${g < 0 ? t('ناقصة', 'na9sa') : t('زايدة', 'zayda')} ${m(Math.abs(g))} ${t('على اللي كان خاص يكون', '3la li kan khass ykoun')}` : `, ${t('مقادة بالضبط', 'm9adda b debt')}`}.`; }
        return '';
      },
      customers(f) {
        if (f.with_a_phone != null) return `${t('عندك', '3endek')} **${n(f.clients)} ${t('د الكليان مسجلين', 'd les clients msejjlin')}**: ${n(f.active_last_30_days)} ${t('جاو ف هاد 30 يوم اللخرة، و', 'jaw f had 30 youm lekhra, w ')}${n(f.new_this_month)} ${t('جداد هاد الشهر', 'jdad had chher')}.`;
        if (f.came_today != null) return f.came_today ? `${t('جاو اليوم', 'Jaw lyouma')} **${n(f.came_today)} ${t('د الكليان المسجلين', 'd les clients msejjlin')}**: ${u.some(f.list.map((x) => `${x.name} (${h(x.at)})`), 5, others)}.` : t('اليوم باقي ما جا حتى كليان مسجل.', 'Lyouma ba9i ma ja 7ta client msejjel.');
      },
    },
    ask: {
      'no-clock-yet': () => t('باقي حتى واحد ما كيبوانطي ف Kiwi، والبلانينغ خاوي. خلي الفريق يبوانطي ف الكيسا ونقول ليك شكون كاين.', 'Ba9i 7ta wa7ed ma kaypointi f Kiwi, w l planning khawi. Khelli l équipe tpointi f la caisse w ngoul lik chkoun kayn.'), 'no-items-yet': () => t('باقي ما كنشوف حتى منتوج بالثمن ديالو. زيدهم ولا دخلهم من فيشي Excel.', 'Ba9i ma kanchouf 7ta article b taman dyalou. Zidhom wla dekhelhom men fichier Excel.'), 'no-hours-yet': () => t('ساعات العمل ديالك باقي ما كايناش ف Kiwi. دخلها ف الإعدادات، « ساعات العمل ».', 'Les horaires dyalek ba9i ma kaynin f Kiwi. Dekhelhom f Paramètres, « Heures d’ouverture ».'), 'no-drawer-yet': () => t('حتى كيسا ما تحلات ف هاد الأيام، ما نقدرش نقول ليك شحال فيها.', '7ta caisse ma t7ellat f had l iyam, ma n9derch ngoul lik ch7al fiha.'), 'howto-unknown': () => t('باقي ما كنعرفش نشرح ليك هادي. الفريق ديال Kiwi يقدر يعاونك.', 'Ba9i ma kan3refch nchre7 lik hadi. L équipe dyal Kiwi t9der t3awnek.'),
    },
  };
};
export const SHOP = { fr, en, ar, dj: darija(false), az: darija(true) };
