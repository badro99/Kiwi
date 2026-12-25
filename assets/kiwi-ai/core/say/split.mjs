/* Kiwi AI · les phrases d'une chose découpée (core/split.mjs) : qui la vend, à quelle heure, quel jour, dans les cinq écritures. */
const L = {
  fr: (u, h) => { const { n, m, p, list, d } = u, sem = (k) => `la semaine du ${d(k)}`; return {
    seller: (P, f, R) => `${P}, c’est **${R[0].name}** qui a vendu le plus de ${f.what} : **${n(R[0].sold)}** sur ${n(f.sold)}.${R.length > 1 ? ` Ensuite ${list(R.slice(1, 5).map((x) => `${x.name} (${n(x.sold)})`))}.` : ''}`,
    channel: (P, f, R) => `${P}, sur **${n(f.sold)} ${f.what}** : ${list(R.map((x) => `${h.chan(x.name)} ${n(x.sold)} (${p(x.share_pct)})`))}.`,
    hour: (P, f, b, w) => `${P}, ${f.what} part surtout à **${h.hr(b.name)}** : ${n(b.sold)} vendus sur ${n(f.sold)}.${w ? ` Le plus calme : ${h.hr(w.name)} (${n(w.sold)}).` : ''}`,
    weekday: (P, f, b, w) => `${P}, le meilleur jour pour ${f.what} est le **${b.name}** : ${n(b.sold)} en moyenne.${w ? ` Le plus faible : le ${w.name} (${n(w.sold)}).` : ''}`,
    best: (P, f, b, by) => `${P}, vous avez vendu **${n(f.sold)} ${f.what}** pour **${m(f.amount)}**. ${by === 'day' ? `Le meilleur jour : ${b.weekday} ${d(b.name)}` : by === 'week' ? `La meilleure semaine : ${sem(b.name)}` : `Le meilleur mois : ${u.month(b.name)}`}, ${n(b.sold)} vendus.`,
    each: (R) => ` Jour par jour : ${R.map((x) => `${x.weekday} ${n(x.sold)}`).join(', ')}.` }; },
  en: (u, h) => { const { n, m, p, list, d } = u; return {
    seller: (P, f, R) => `${P}, **${R[0].name}** sold the most ${f.what}: **${n(R[0].sold)}** of ${n(f.sold)}.${R.length > 1 ? ` Then ${list(R.slice(1, 5).map((x) => `${x.name} (${n(x.sold)})`))}.` : ''}`,
    channel: (P, f, R) => `${P}, out of **${n(f.sold)} ${f.what}**: ${list(R.map((x) => `${h.chan(x.name)} ${n(x.sold)} (${p(x.share_pct)})`))}.`,
    hour: (P, f, b, w) => `${P}, ${f.what} sells most at **${h.hr(b.name)}**: ${n(b.sold)} of ${n(f.sold)}.${w ? ` Quietest: ${h.hr(w.name)} (${n(w.sold)}).` : ''}`,
    weekday: (P, f, b, w) => `${P}, the best day for ${f.what} is **${b.name}**: ${n(b.sold)} on average.${w ? ` Weakest: ${w.name} (${n(w.sold)}).` : ''}`,
    best: (P, f, b, by) => `${P}, you sold **${n(f.sold)} ${f.what}** for **${m(f.amount)}**. ${by === 'day' ? `Best day: ${b.weekday} ${d(b.name)}` : by === 'week' ? `Best week: the one of ${d(b.name)}` : `Best month: ${u.month(b.name)}`}, ${n(b.sold)} sold.`,
    each: (R) => ` Day by day: ${R.map((x) => `${x.weekday} ${n(x.sold)}`).join(', ')}.` }; },
  ar: (u, h) => { const { n, m, p, list, d } = u; return {
    seller: (P, f, R) => `${P}، أكثر من باع ${f.what} هو **${R[0].name}**: **${n(R[0].sold)}** من أصل ${n(f.sold)}.${R.length > 1 ? ` بعده ${list(R.slice(1, 5).map((x) => `${x.name} (${n(x.sold)})`))}.` : ''}`,
    channel: (P, f, R) => `${P}، من أصل **${n(f.sold)} ${f.what}**: ${list(R.map((x) => `${h.chan(x.name)} ${n(x.sold)} (${p(x.share_pct)})`))}.`,
    hour: (P, f, b, w) => `${P}، يباع ${f.what} أكثر على **${h.hr(b.name)}**: ${n(b.sold)} من أصل ${n(f.sold)}.${w ? ` وأهدأ ساعة ${h.hr(w.name)} (${n(w.sold)}).` : ''}`,
    weekday: (P, f, b, w) => `${P}، أحسن يوم لبيع ${f.what} هو **${b.name}**: ${n(b.sold)} في المعدل.${w ? ` وأضعف يوم ${w.name} (${n(w.sold)}).` : ''}`,
    best: (P, f, b, by) => `${P}، بعت **${n(f.sold)} ${f.what}** بـ **${m(f.amount)}**. ${by === 'day' ? `أحسن يوم: ${b.weekday} ${d(b.name)}` : by === 'week' ? `أحسن أسبوع: أسبوع ${d(b.name)}` : `أحسن شهر: ${u.month(b.name)}`}، بيعت ${n(b.sold)}.`,
    each: (R) => ` يوما بيوم: ${R.map((x) => `${x.weekday} ${n(x.sold)}`).join('، ')}.` }; },
  dj: (u, h) => { const { n, m, p, list, d } = u; return {
    seller: (P, f, R) => `${P} اللي باع كتر ديال ${f.what} هو **${R[0].name}**: **${n(R[0].sold)}** من ${n(f.sold)}.${R.length > 1 ? ` من بعد: ${list(R.slice(1, 5).map((x) => `${x.name} (${n(x.sold)})`))}.` : ''}`,
    channel: (P, f, R) => `${P} من **${n(f.sold)} ${f.what}**: ${list(R.map((x) => `${h.chan(x.name)} ${n(x.sold)} (${p(x.share_pct)})`))}.`,
    hour: (P, f, b, w) => `${P} ${f.what} كيمشي كتر مع **${h.hr(b.name)}**: ${n(b.sold)} من ${n(f.sold)}.${w ? ` والساعة الهانية ${h.hr(w.name)} (${n(w.sold)}).` : ''}`,
    weekday: (P, f, b, w) => `${P} أحسن نهار ديال ${f.what} هو **${b.name}**: ${n(b.sold)} ف المعدل.${w ? ` والنهار الضعيف هو ${w.name} (${n(w.sold)}).` : ''}`,
    best: (P, f, b, by) => `${P} بعتي **${n(f.sold)} ${f.what}** بـ **${m(f.amount)}**. ${by === 'day' ? `أحسن نهار: ${b.weekday} ${d(b.name)}` : by === 'week' ? `أحسن سيمانة: ديال ${d(b.name)}` : `أحسن شهر: ${u.month(b.name)}`}، ${n(b.sold)}.`,
    each: (R) => ` نهار بنهار: ${R.map((x) => `${x.weekday} ${n(x.sold)}`).join('، ')}.` }; },
  az: (u, h) => { const { n, m, p, list, d } = u; return {
    seller: (P, f, R) => `${P} li ba3 kter dyal ${f.what} howa **${R[0].name}**: **${n(R[0].sold)}** men ${n(f.sold)}.${R.length > 1 ? ` Men be3d: ${list(R.slice(1, 5).map((x) => `${x.name} (${n(x.sold)})`))}.` : ''}`,
    channel: (P, f, R) => `${P} men **${n(f.sold)} ${f.what}**: ${list(R.map((x) => `${h.chan(x.name)} ${n(x.sold)} (${p(x.share_pct)})`))}.`,
    hour: (P, f, b, w) => `${P} ${f.what} kaymchi kter m3a **${h.hr(b.name)}**: ${n(b.sold)} men ${n(f.sold)}.${w ? ` Sa3a lhanya: ${h.hr(w.name)} (${n(w.sold)}).` : ''}`,
    weekday: (P, f, b, w) => `${P} a7sen nhar dyal ${f.what} howa **${b.name}**: ${n(b.sold)} f lmo3eddal.${w ? ` Nhar d3if: ${w.name} (${n(w.sold)}).` : ''}`,
    best: (P, f, b, by) => `${P} b3ti **${n(f.sold)} ${f.what}** b **${m(f.amount)}**. ${by === 'day' ? `A7sen nhar: ${b.weekday} ${d(b.name)}` : by === 'week' ? `A7sen simana: dyal ${d(b.name)}` : `A7sen chher: ${u.month(b.name)}`}, ${n(b.sold)}.`,
    each: (R) => ` Nhar b nhar: ${R.map((x) => `${x.weekday} ${n(x.sold)}`).join(', ')}.` }; },
};
/* h : { chan(nom), hr('13h') } de la langue. Rend null quand il n'y a rien à découper : la phrase habituelle suffit. */
export function splitWords(u, lang, h) {
  const S = L[lang](u, h);
  return (P, f) => {
    if (!f.what || !f.sold || f.size) return null; const R = f.rows || [], b = f.best;
    if (f.split === 'seller') return R.length ? S.seller(P, f, R) : null; if (f.split === 'channel') return R.length ? S.channel(P, f, R.slice(0, 4)) : null;
    if (!b || R.length < 2) return null; if (f.split === 'hour' || f.split === 'weekday') return S[f.split](P, f, b, f.weakest);
    return ['day', 'week', 'month'].includes(f.split) ? S.best(P, f, b, f.split) + (f.split === 'day' && R.length <= 8 ? S.each(R) : '') : null;
  };
}
