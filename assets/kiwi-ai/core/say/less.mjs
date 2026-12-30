/* Kiwi AI · ce qui est mis de côté ou trié par un nombre, dans chaque langue : « hors loyer », « 5 factures de plus de 1 000 MAD »,
 * « 3 articles à moins de 3 pièces ». Lu par say/spent.mjs, say/*.mjs et core/money.mjs. */
const low = (s) => String(s).replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase()), join = (L, and) => (L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} ${and}${L[L.length - 1]}`);
/* f.without : ['Loyer', 'Boucherie El Amal'] ; une case s'écrit en minuscules, une maison garde sa majuscule. */
export const without = (names, lang) => { const L = names || []; return !L.length ? '' : { fr: () => `hors ${join(L.map(low), 'et ')}`, en: () => `not counting ${join(L.map(low), 'and ')}`, ar: () => `دون احتساب ${join(L, 'و')}`, dj: () => `بلا ${join(L, 'و ')}`, az: () => `bla ${join(L.map(low), 'w ')}` }[lang](); };

/* Entre, au-dessus, au-dessous : `x` est déjà écrit avec sa monnaie. */
const range = (f, m, W) => (f.bills_over && f.bills_under ? W.between(m(f.bills_over), m(f.bills_under)) : f.bills_over ? W.over(m(f.bills_over)) : W.under(m(f.bills_under)));
const RANGE = {
  fr: { over: (a) => `de plus de ${a}`, under: (a) => `de moins de ${a}`, between: (a, b) => `entre ${a} et ${b}` }, en: { over: (a) => `over ${a}`, under: (a) => `under ${a}`, between: (a, b) => `between ${a} and ${b}` },
  ar: { over: (a) => `بأكثر من ${a}`, under: (a) => `بأقل من ${a}`, between: (a, b) => `بين ${a} و${b}` }, dj: { over: (a) => `فايتين ${a}`, under: (a) => `قل من ${a}`, between: (a, b) => `بين ${a} و ${b}` }, az: { over: (a) => `kter men ${a}`, under: (a) => `9ell men ${a}`, between: (a, b) => `bin ${a} w ${b}` },
};
const plural = (lang, k, n) => ({ fr: k > 1 ? `${n(k)} factures` : '1 facture', en: k > 1 ? `${n(k)} bills` : '1 bill', ar: k === 1 ? 'فاتورة واحدة' : k === 2 ? 'فاتورتان' : `${n(k)} ${k % 100 >= 3 && k % 100 <= 10 ? 'فواتير' : 'فاتورة'}`, dj: k === 1 ? 'فاكتورة وحدة' : k === 2 ? 'جوج فاكتورات' : `${n(k)} د الفاكتورات`, az: k === 1 ? 'facture we7da' : k === 2 ? 'jouj factures' : `${n(k)} d les factures` })[lang];
/* `at` : « chez Boucherie El Amal », « hors loyer ». Vide quand la question n'a pas trié par montant. */
export function sized(f, { m, n }, lang, when, at) {
  if (!f.bills_over && !f.bills_under) return ''; const R = range(f, m, RANGE[lang]), P = when(f.period), B = (f.biggest_bills || [])[0], F = plural(lang, f.bills, n), T = m(f.total), b = B && f.bills > 1 ? [B.to, m(B.amount)] : null;
  if (lang === 'fr') return f.bills ? `${P}, **${F} ${R}**${at}, **${T}** en tout.${b ? ` La plus grosse : ${b[0]}, ${b[1]}.` : B ? ` C’est ${B.to}.` : ''}` : `${P}, aucune facture ${R}${at}.`;
  if (lang === 'en') return f.bills ? `${P}, **${F} ${R}**${at}, **${T}** in total.${b ? ` The biggest: ${b[0]}, ${b[1]}.` : B ? ` It is ${B.to}.` : ''}` : `${P}, no bill ${R}${at}.`;
  if (lang === 'ar') return f.bills ? `${P}، **${F} ${R}**${at}، مجموعها **${T}**.${b ? ` أكبرها: ${b[0]}، ${b[1]}.` : B ? ` وهي من ${B.to}.` : ''}` : `${P}، لا توجد أي فاتورة ${R}${at}.`;
  if (lang === 'dj') return f.bills ? `${P} كاينة **${F} ${R}**${at}، **${T}** ف المجموع.${b ? ` الكبيرة: ${b[0]}، ${b[1]}.` : B ? ` ديال ${B.to}.` : ''}` : `${P} ما كاينة حتى فاكتورة ${R}${at}.`;
  return f.bills ? `${P} kayna **${F} ${R}**${at}, **${T}** f total.${b ? ` Lekbira: ${b[0]}, ${b[1]}.` : B ? ` Dyal ${B.to}.` : ''}` : `${P} ma kayna 7ta facture ${R}${at}.`;
}

/* f.fewer_than : { limit, items: [{ item, left, unit?, sizes?: [{ size, left }] }] } */
export function scarce(f, { n, qty }, lang) {
  const L = f.fewer_than; if (!L) return ''; const N = n(L.limit), one = (x) => `**${x.item}** (${x.sizes ? x.sizes.map((s) => `${s.size} : ${n(s.left)}`).join(', ') : x.unit ? qty(`${x.left} ${x.unit}`) : n(x.left)})`, rest = L.count - Math.min(8, L.items.length), more = rest > 0 ? { fr: ` Et ${n(rest)} de plus.`, en: ` And ${n(rest)} more.`, ar: ` و${n(rest)} غيرها.`, dj: ` و ${n(rest)} خرين.`, az: ` W ${n(rest)} khrin.` }[lang] : '', all = L.items.slice(0, 8).map(one).join(lang === 'ar' || lang === 'dj' ? '، ' : ', '), k = L.count;
  if (!k) return { fr: `Rien n’est sous ${N} en stock.`, en: `Nothing is under ${N} in stock.`, ar: `لا يوجد شيء أقل من ${N} في المخزون.`, dj: `ما كاين والو قل من ${N} ف السطوك.`, az: `Ma kayn walo 9ell men ${N} f stock.` }[lang];
  return { fr: `**${n(k)} ${k > 1 ? 'articles' : 'article'}** à moins de ${N} : ${all}.${more}`, en: `**${n(k)} ${k > 1 ? 'items' : 'item'}** under ${N}: ${all}.${more}`, ar: `**${k === 1 ? 'منتج واحد' : k === 2 ? 'منتجان' : `${n(k)} ${k <= 10 ? 'منتجات' : 'منتجا'}`}** أقل من ${N}: ${all}.${more}`, dj: `**${k === 1 ? 'سلعة وحدة' : `${n(k)} د السلعات`}** قل من ${N}: ${all}.${more}`, az: `**${k === 1 ? 'article wa7ed' : `${n(k)} d les articles`}** 9ell men ${N}: ${all}.${more}` }[lang];
}

/* Ce que Kiwi ne peut pas faire de la demande, ajouté à la réponse : la couleur qui n'est notée nulle part, l'heure d'un rappel. */
const NOHUE = { fr: 'Les couleurs ne sont pas notées dans Kiwi : c’est toutes couleurs confondues.', en: 'Colours are not entered in Kiwi, so this counts all of them.', ar: 'الألوان غير مسجلة في Kiwi: هذا العدد لكل الألوان معا.', dj: 'الألوان ما مقيداش ف Kiwi: هاد العدد ديال كاع الألوان.', az: 'Les couleurs ma m9eyydinch f Kiwi: had l3adad dyal ga3 les couleurs.' };
const NORING = { fr: 'Il s’affichera ce jour-là en haut de Kiwi AI, sans sonner à l’heure dite.', en: 'It shows at the top of Kiwi AI that day; it does not ring at that time.', ar: 'سيظهر في ذلك اليوم أعلى Kiwi AI، ولن يرن في الساعة المحددة.', dj: 'غادي يبان ليك داك النهار الفوق ف Kiwi AI، ما كيصونيش ف ديك الساعة.', az: 'Ghadi yban lik dak nhar lfou9 f Kiwi AI, ma kaysonnich f dik sa3a.' };
const NOREASON = { fr: 'Je n’ai pas la raison de chaque annulation : demandez à la personne qui l’a faite.', en: 'I do not have the reason for each cancellation: ask the person who made it.', ar: 'لا أعرف سبب كل إلغاء: اسأل من قام به.', dj: 'ما عنديش السبب ديال كل تيكي: سول اللي حيدو.', az: 'Ma 3endich sabab dyal kol ticket: sewwel li 7eyydo.' };
const ONLYHUE = { fr: (c) => `Je ne compte que ce qui est en ${low(c)}.`, en: (c) => `This counts ${low(c)} only.`, ar: (c) => `هذا العدد للون ${c} فقط.`, dj: (c) => `هاد العدد غير ديال ${c}.`, az: (c) => `Had l3adad ghir dyal ${low(c)}.` };
const HOUR = /(?<![\p{L}\d])\d{1,2} ?(?:h(?:eures?)?(?: ?\d{2})?|:\d{2}|am|pm|o['’]?clock)(?![\p{L}\d])|(?:الساعة|ساعة|مع|فال?|ف ال?) ?(?:\d{1,2}|الوحدة|جوج|الثانية|الثالثة|التلاتة|الرابعة|الربعة|الخامسة|الخمسة|السادسة|الستة|السابعة|السبعة|الثامنة|التمنية|التاسعة|التسعود|العاشرة|العشرة)(?![\p{L}\d])/iu;
export function aside(f, lang) { const P = [].concat(f.proposal || [])[0] || {}, t = f.color_not_kept ? NOHUE : P.reminder && HOUR.test(P.reminder) ? NORING : null; return f.reasons ? ' ' + NOREASON[lang] : f.color ? ' ' + ONLYHUE[lang](f.color) : t ? ' ' + t[lang] : ''; }
/* « et par vendeuse ? » après le ticket moyen : celui de chacune, le plus haut d'abord. */
export function perHand(f, { m, n }, lang) {
  const R = f.split === 'seller' ? (f.rows || []).filter((x) => x.tickets > 0).map((x) => ({ ...x, avg: x.amount / x.tickets })).sort((a, b) => b.avg - a.avg).slice(0, 6) : []; if (!R.length) return '';
  const T = { fr: (k) => `${n(k)} ticket${k > 1 ? 's' : ''}`, en: (k) => `${n(k)} ticket${k > 1 ? 's' : ''}`, ar: (k) => (k === 1 ? 'تذكرة واحدة' : k === 2 ? 'تذكرتان' : `${n(k)} ${k % 100 >= 3 && k % 100 <= 10 ? 'تذاكر' : 'تذكرة'}`), dj: (k) => `${n(k)} تيكي`, az: (k) => `${n(k)} ticket` }[lang];
  return `${{ fr: 'le ticket moyen par personne', en: 'the average ticket per person', ar: 'معدل التذكرة لكل بائع', dj: 'التيكي ف المتوسط ديال كل واحد', az: 'ticket f lmoyenne dyal kol wa7ed' }[lang]}${lang === 'fr' ? ' ' : ''}: ${R.map((x) => `**${x.name}** ${m(x.avg)} (${T(x.tickets)})`).join(lang === 'ar' || lang === 'dj' ? '، ' : ', ')}.`;
}
/* Rembourser plus que la moitié des ventes du jour : un pourcentage n'y dit plus rien. */
export const big = (r, f) => r.amount > (f.total || 0);
/* « en vert » quand la boutique n'a que du noir et du beige. */
export const noHue = (lang) => (i) => { const L = (i.colors || []).join(lang === 'ar' || lang === 'dj' ? '، ' : ', '), x = i.item, c = i.asked; return {
  fr: x ? `**${x}** n’existe pas en ${low(c)} dans votre catalogue. Ses couleurs : ${L}.` : `Vous n’avez rien en ${low(c)}. Vos couleurs : ${L}.`, en: x ? `**${x}** does not come in ${low(c)} in your catalogue. Its colours: ${L}.` : `You have nothing in ${low(c)}. Your colours: ${L}.`,
  ar: x ? `**${x}** غير موجود باللون «${c}» في قائمتك. ألوانه: ${L}.` : `ليس عندك أي منتج باللون «${c}». ألوانك: ${L}.`, dj: x ? `**${x}** ما كاينش ف اللون « ${c} » عندك. الألوان ديالو: ${L}.` : `ما عندك والو ف اللون « ${c} ». الألوان ديالك: ${L}.`, az: x ? `**${x}** ma kaynch f ${low(c)} 3endek. Les couleurs dyalo: ${L}.` : `Ma 3endek walo f ${low(c)}. Les couleurs dyalek: ${L}.` }[lang]; };
/* « comme d'habitude » : un écart de moins de 1 %, jamais un jour sans point de comparaison. */
export const asEver = (f) => (f.change_pct == null ? Math.abs(f.change || 0) < 1 : Math.abs(f.change_pct) < 1);
