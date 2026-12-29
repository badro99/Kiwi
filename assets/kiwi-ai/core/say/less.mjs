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
