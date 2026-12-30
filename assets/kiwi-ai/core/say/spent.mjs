/* Kiwi AI · les bouts de phrase d'une dépense, dans chaque langue : « en loyer », « pour « plombier » », « chez Distrib Boissons »,
 * et ce qui sort en moyenne chaque mois ou chaque jour. Lus par say/*.mjs et lead/*.mjs. */
import { without } from './less.mjs';

const but = (f, lang) => (f.without ? ` ${without(f.without, lang)}` : ''), boxOf = (f, name) => (f.box ? name('cat', f.box) : f.part === 'box' ? String(f.for) : null);
export const forWhat = {
  fr: (f, name) => (!f.for ? '' : boxOf(f, name) ? ` en **${boxOf(f, name).toLowerCase()}**` : f.part ? ` pour « ${f.for} »` : ` chez **${f.for}**`) + but(f, 'fr'),
  en: (f, name) => (!f.for ? '' : boxOf(f, name) ? ` on **${boxOf(f, name).toLowerCase()}**` : f.part ? ` for “${f.for}”` : ` at **${f.for}**`) + but(f, 'en'),
  ar: (f, name) => (!f.for ? '' : boxOf(f, name) ? ` على **${boxOf(f, name)}**` : f.part ? ` على «${f.for}»` : ` عند **${f.for}**`) + but(f, 'ar'),
  dj: (f, name, t) => (!f.for ? '' : boxOf(f, name) ? ` ${t('على', '3la')} **${boxOf(f, name)}**` : f.part ? ` ${t('على', '3la')} « ${f.for} »` : ` ${t('عند', '3end')} **${f.for}**`) + but(f, t('dj', 'az')),
};
/* « combien je dépense par mois ? » : tout ce qui sort, pas seulement les factures. */
const parts = (f, per, words) => { const e = f[`${per}_with_everything`]; return e ? [[f[per], words[0]], [e.salaries, words[1]], [e.fixed_costs, words[2]]].filter(([v]) => v > 0) : []; };
const each = (one) => ({ per_month: (f) => (f.per_month ? one(f, 'per_month') : ''), per_day: (f) => (f.per_day ? one(f, 'per_day') : '') }), all = (f, per) => f[`${per}_with_everything`].total;
export const average = {
  fr: ({ m, list }, name) => each((f, per) => { const L = parts(f, per, ['de factures', 'pour l’équipe', 'de charges fixes']), by = per === 'per_day' ? 'par jour' : 'par mois'; return L.length > 1 ? `En moyenne, il sort **${m(all(f, per))} ${by}** : ${list(L.map(([v, w]) => `${m(v)} ${w}`))}.` : `En moyenne, vous dépensez **${m(f[per])} ${by}**${forWhat.fr(f, name)}${f.for || per === 'per_month' ? '' : ' en factures'}.`; }),
  en: ({ m, list }, name) => each((f, per) => { const L = parts(f, per, ['in bills', 'for the team', 'in fixed costs']), by = per === 'per_day' ? 'a day' : 'a month'; return L.length > 1 ? `On average **${m(all(f, per))} ${by}** goes out: ${list(L.map(([v, w]) => `${m(v)} ${w}`))}.` : `On average you spend **${m(f[per])} ${by}**${forWhat.en(f, name)}${f.for || per === 'per_month' ? '' : ' in bills'}.`; }),
  ar: ({ m, list }, name) => each((f, per) => { const L = parts(f, per, ['فواتير', 'للفريق', 'مصاريف ثابتة']), by = per === 'per_day' ? 'في اليوم' : 'في الشهر'; return L.length > 1 ? `في المتوسط يخرج **${m(all(f, per))} ${by}**: ${list(L.map(([v, w]) => `${m(v)} ${w}`))}.` : `في المتوسط، تصرف **${m(f[per])} ${by}**${forWhat.ar(f, name)}${f.for || per === 'per_month' ? '' : ' في الفواتير'}.`; }),
  dj: ({ m, list }, name, t) => each((f, per) => { const L = parts(f, per, [t('د الفاكتورات', 'd les factures'), t('ديال الناس اللي خدامين', 'd l équipe'), t('د المصاريف الثابتة', 'd les charges fixes')]), by = per === 'per_day' ? t('ف النهار', 'f nhar') : t('ف الشهر', 'f chher'); return L.length > 1 ? `${t('ف المتوسط كيخرج', 'F lmoyenne kaykhrej')} **${m(all(f, per))} ${by}**: ${list(L.map(([v, w]) => `${m(v)} ${w}`))}.` : `${t('ف المتوسط كتصرف', 'F lmoyenne katsref')} **${m(f[per])} ${by}**${forWhat.dj(f, name, t)}.`; }),
};
