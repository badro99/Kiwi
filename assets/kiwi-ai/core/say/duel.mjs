/* Kiwi AI · la première phrase d'un face-à-face (read/duel.mjs) : qui gagne, et de combien. */
import { writer } from './writer.mjs';
const LOW = { fr: ' par mois', en: ' a month', ar: ' في الشهر', dj: ' ف الشهر', az: ' f chher' };
/* « et par rapport à novembre ? », après le bénéfice de décembre : l'écart d'abord, puis chaque mois. */
export function gapWords(parts, lang) {
  if (parts.length !== 2 || parts.some((p) => p.name !== 'profit' || p.focus && p.focus !== 'compare' || !p.r || !p.r.facts || p.r.facts.result_before_income_tax == null)) return '';
  const { m } = writer(lang), [a, b] = parts.map((p) => p.r.facts), x = a.result_before_income_tax, y = b.result_before_income_tax, d = Math.abs(x - y), up = x >= y; if (a.period === b.period || d < 1) return '';
  const so = (f, w) => `${f.period}${f.in_progress ? w : ''}`;
  return { fr: `**${m(d)} de ${up ? 'plus' : 'moins'}** : ${m(x)} de bénéfice (${so(a, ', pas encore fini')}) contre ${m(y)} (${so(b, ', pas encore fini')}).`, en: `**${m(d)} ${up ? 'more' : 'less'}**: ${m(x)} of profit (${so(a, ', not over yet')}) against ${m(y)} (${so(b, ', not over yet')}).`, ar: `**${up ? 'أكثر' : 'أقل'} بـ ${m(d)}**: ربح ${m(x)} (${so(a, '، لم ينته بعد')}) مقابل ${m(y)} (${so(b, '، لم ينته بعد')}).`,
    dj: `**${up ? 'كتر' : 'قل'} بـ ${m(d)}**: ${m(x)} د الربح (${so(a, '، مازال ما سالا')}) مقابل ${m(y)} (${so(b, '، مازال ما سالا')}).`, az: `**${m(d)} ${up ? 'kter' : '9ell'}**: ${m(x)} d rbe7 (${so(a, ', mazal ma sala')}) 9bal ${m(y)} (${so(b, ', mazal ma sala')}).` }[lang];
}
/* « les heures d'Omar et de Salma » : chacun les siennes, et les deux ensemble. */
export function sumWords(parts, lang) {
  const F = parts.map((p) => (p.name === 'team' && p.r && p.r.facts ? p.r.facts : null)); if (F.length < 2 || F.some((f) => !f || (f.people || []).length !== 1 || !(f.people[0].hours > 0)) || new Set(F.map((f) => String(f.period))).size > 1 || new Set(F.map((f) => f.people[0].name)).size < F.length) return '';
  const h = writer(lang).n(Math.round(F.reduce((t, f) => t + f.people[0].hours, 0) * 10) / 10); return { fr: `Ensemble : **${h} h**.`, en: `Together: **${h} h**.`, ar: `المجموع: **${h} ساعة**.`, dj: `المجموع: **${h} ساعة**.`, az: `Lmajmou3: **${h} sa3a**.` }[lang];
}
/* « la part des desserts dans mes ventes » : ce qu'elle pèse, puis ses chiffres. */
export function shareWords(x, y, lang) {
  const [a, t] = [x, y].map((r) => { const f = r && r.facts; return f ? Number(f.amount ?? f.total) : NaN; }); if (!(a >= 0) || !(t > 0) || a > t) return '';
  const { m, p } = writer(lang), q = p(Math.round(a / t * 1000) / 10); return { fr: `**${q}** de vos ventes : ${m(a)} sur ${m(t)}.`, en: `**${q}** of your sales: ${m(a)} out of ${m(t)}.`, ar: `**${q}** من مبيعاتك: ${m(a)} من أصل ${m(t)}.`, dj: `**${q}** من المبيعات ديالك: ${m(a)} من ${m(t)}.`, az: `**${q}** men lbi3 dyalek: ${m(a)} men ${m(t)}.` }[lang];
}
export function duelWords(kind, parts, lang) {
  const u = writer(lang), n = u.n, m = u.m, F = parts.map((p) => p.r && p.r.facts); if (F.length !== 2 || F.some((f) => !f)) return '';
  const S = kind === 'margin' ? F.map((f) => ({ name: f.item, a: f.margin_per_unit == null || !f.last_30_days ? null : Math.round(f.margin_per_unit * f.last_30_days.sold), b: f.margin_per_unit })) : F.map((f) => ({ name: f.seller || f.what, a: kind === 'kept' ? f.margin ?? null : f.amount ?? f.total, b: f.sold ?? null })); if (S.some((x) => x.a == null || !x.name)) return '';
  const [x, y] = S[0].a >= S[1].a ? S : [S[1], S[0]], tie = x.a === y.a; if (tie) return { fr: `Égalité : **${m(x.a)}** chacun.`, en: `A tie: **${m(x.a)}** each.`, ar: `تعادل: **${m(x.a)}** لكل واحد.`, dj: `بحال بحال: **${m(x.a)}** لكل واحد.`, az: `B7al b7al: **${m(x.a)}** l kol wa7ed.` }[lang];
  if (kind === 'margin') {
    const by = x.b >= y.b ? '' : { fr: ` À l’unité, c’est ${y.name} qui laisse le plus : ${m(y.b)} contre ${m(x.b)}.`, en: ` Per sale, ${y.name} leaves more: ${m(y.b)} against ${m(x.b)}.`, ar: ` أما في كل عملية بيع، فـ ${y.name} يترك أكثر: ${m(y.b)} مقابل ${m(x.b)}.`, dj: ` ولكن ف الواحدة، ${y.name} كيخلي كتر: ${m(y.b)} مقابل ${m(x.b)}.`, az: ` Walakin f lwe7da, ${y.name} kaykhelli kter: ${m(y.b)} 9bal ${m(x.b)}.` }[lang];
    return { fr: `**${x.name}** vous rapporte le plus : ${m(x.a)} contre ${m(y.a)}${LOW.fr}.`, en: `**${x.name}** earns you more: ${m(x.a)} against ${m(y.a)}${LOW.en}.`, ar: `**${x.name}** يربحك أكثر: ${m(x.a)} مقابل ${m(y.a)}${LOW.ar}.`, dj: `**${x.name}** كيربحك كتر: ${m(x.a)} مقابل ${m(y.a)}${LOW.dj}.`, az: `**${x.name}** kayrbe7 lik kter: ${m(x.a)} 9bal ${m(y.a)}${LOW.az}.` }[lang] + by;
  }
  if (kind === 'kept') return { fr: `**${x.name}** vous rapporte le plus : ${m(x.a)} de marge contre ${m(y.a)}.`, en: `**${x.name}** earns you more: ${m(x.a)} of margin against ${m(y.a)}.`, ar: `**${x.name}** يربحك أكثر: هامش ${m(x.a)} مقابل ${m(y.a)}.`, dj: `**${x.name}** كيربحك كتر: ${m(x.a)} د الربح مقابل ${m(y.a)}.`, az: `**${x.name}** kayrbe7 lik kter: ${m(x.a)} d rbe7 9bal ${m(y.a)}.` }[lang];
  const pcs = x.b != null && y.b != null && kind !== 'people', q = (z) => (pcs ? { fr: ` (${n(z.b)} vendus)`, en: ` (${n(z.b)} sold)`, ar: ` (${n(z.b)} مبيعة)`, dj: ` (${n(z.b)} مبيوعة)`, az: ` (${n(z.b)} mbi3in)` }[lang] : ''), flip = pcs && y.b > x.b ? { fr: ` En nombre, c’est ${y.name}.`, en: ` By number sold, it is ${y.name}.`, ar: ` أما بالعدد، فهو ${y.name}.`, dj: ` ولكن ف العدد، هو ${y.name}.`, az: ` Walakin f l3adad, howa ${y.name}.` }[lang] : '';
  return { fr: `**${x.name}** ${kind === 'people' ? 'a vendu' : 'se vend'} le plus : ${m(x.a)}${q(x)} contre ${m(y.a)}${q(y)}.`, en: `**${x.name}** ${kind === 'people' ? 'sold' : 'sells'} more: ${m(x.a)}${q(x)} against ${m(y.a)}${q(y)}.`, ar: `**${x.name}** ${kind === 'people' ? 'باع' : 'يباع'} أكثر: ${m(x.a)}${q(x)} مقابل ${m(y.a)}${q(y)}.`, dj: `**${x.name}** ${kind === 'people' ? 'باع' : 'كيتباع'} كتر: ${m(x.a)}${q(x)} مقابل ${m(y.a)}${q(y)}.`, az: `**${x.name}** ${kind === 'people' ? 'ba3' : 'kaytba3'} kter: ${m(x.a)}${q(x)} 9bal ${m(y.a)}${q(y)}.` }[lang] + flip;
}
