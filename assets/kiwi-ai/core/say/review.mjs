/* Kiwi AI · la carte passée en revue : retirer, revoir un prix, mettre en avant. `parts` : les trois phrases de la langue, vides quand
 * la revue n'a rien trouvé pour elles. On répond sur la partie demandée ; si elle est vide, on le dit pour elle seule, puis ce que la
 * revue a trouvé quand même (la fiche dessous le montre). « Rien à changer » : seulement quand les trois sont vides. */
const NONE = {
  fr: { remove: 'Rien à retirer.', reprice: 'Aucun prix à revoir.', push: 'Rien de plus à mettre en avant.', all: 'Rien à changer : tout se vend et tout rapporte.' },
  en: { remove: 'Nothing to remove.', reprice: 'No price to review.', push: 'Nothing more to push.', all: 'Nothing to change: everything sells and everything pays.' },
  ar: { remove: 'لا شيء يستحق الحذف.', reprice: 'لا ثمن يستحق المراجعة.', push: 'لا شيء يستحق ترويجا أكثر.', all: 'لا شيء يحتاج إلى تغيير: كل شيء يباع وكل شيء يربح.' },
  dj: { remove: 'ما كاين ما يتحيد.', reprice: 'ما كاين حتى ثمن خاصو يتراجع.', push: 'ما كاين ما تزيد تبيّن.', all: 'ما كاين ما يتبدل: كلشي كيتباع وكلشي رابح.' },
  az: { remove: 'Ma kayn ma yt7eyyed.', reprice: 'Ma kayn 7ta prix khassou ytraje3.', push: 'Ma kayn ma tzid tbeyyen.', all: 'Ma kayn ma ytbeddel: kolchi kaytba3 w kolchi rabe7.' },
};
export function reviewed(what, parts, lang) {
  const found = [parts.remove, parts.reprice, parts.push].filter(Boolean).join(' '), no = NONE[lang];
  return !found ? no.all : parts[what] || [what && what !== 'all' ? no[what] : '', found].filter(Boolean).join(' ');
}

/* « Et ça me rapporte combien ? », « et je perds combien ? » après la revue : on chiffre la partie dont on vient de parler. Avant, tout
 * recevait le chiffre des plats à retirer, même un prix à augmenter. Un prix : ce qu'il ajoute, et la baisse des ventes qu'il supporte
 * (la même que sur la fiche de l'article). À pousser : une vente de plus, et le double. À retirer : ce que ça coûte au plus. */
const W = {
  fr: ({ m, p, list }) => ({
    gain: (t, L) => `**${m(t, true)} par mois**${L.length > 1 ? ' en tout' : ''} si vous en vendez autant : ${L.length > 1 ? list(L.map((x) => `**${x.name}** à ${m(x.price_idea)} (${m(x.gain_per_month_if_same_quantity, true)})`)) : `**${L[0].name}** à ${m(L[0].price_idea)} au lieu de ${m(L[0].price)}`}.`,
    risk: (x) => `Vous y gagnez tant que **${x.name}** ne perd pas plus de **${p(x.can_lose_up_to_sales_pct)}** de ses ventes. Si vous en vendez autant, c’est **${m(x.gain_per_month_if_same_quantity, true)} par mois**.`,
    push: (x) => `Une vente de plus de **${x.name}** vous laisse **${m(x.margin_per_unit)}**.${x.margin_per_month > 0 ? ` En vendre deux fois plus, c’est **${m(x.margin_per_month, true)} par mois**.` : ''}`,
    cost: (c, k) => `${k > 1 ? 'Les' : 'Le'} retirer vous coûte au plus **${m(c)} de marge par mois**, et sans doute moins : la plupart des clients prendront autre chose à la place.`,
    blind: (L, also) => (also ? ` Sans compter ${list(L)} : le coût n’est pas noté.` : `Je ne peux pas le dire : le coût de ${list(L)} n’est pas noté.`), little: (k) => `${k > 1 ? 'Les' : 'Le'} retirer ne vous coûte presque rien.`, none: (k) => (k > 1 ? 'Les retirer ne vous coûte rien : ils ne se vendent plus.' : 'Le retirer ne vous coûte rien : il ne se vend plus.'),
  }),
  en: ({ m, p, list }) => ({
    gain: (t, L) => `**${m(t, true)} a month**${L.length > 1 ? ' in all' : ''} if you sell as many: ${L.length > 1 ? list(L.map((x) => `**${x.name}** at ${m(x.price_idea)} (${m(x.gain_per_month_if_same_quantity, true)})`)) : `**${L[0].name}** at ${m(L[0].price_idea)} instead of ${m(L[0].price)}`}.`,
    risk: (x) => `You still win as long as **${x.name}** loses no more than **${p(x.can_lose_up_to_sales_pct)}** of its sales. If you sell as many, it is **${m(x.gain_per_month_if_same_quantity, true)} a month**.`,
    push: (x) => `One more sale of **${x.name}** leaves you **${m(x.margin_per_unit)}**.${x.margin_per_month > 0 ? ` Selling twice as many is **${m(x.margin_per_month, true)} a month**.` : ''}`,
    cost: (c, k) => `Removing ${k > 1 ? 'them' : 'it'} costs you at most **${m(c)} of margin a month**, and probably less: most customers will order something else instead.`,
    blind: (L, also) => (also ? ` Not counting ${list(L)}: the cost is not entered.` : `I cannot tell: the cost of ${list(L)} is not entered.`), little: (k) => `Removing ${k > 1 ? 'them' : 'it'} costs you almost nothing.`, none: (k) => (k > 1 ? 'Removing them costs you nothing: they no longer sell.' : 'Removing it costs you nothing: it no longer sells.'),
  }),
  ar: ({ m, p, list }) => ({
    gain: (t, L) => `**${m(t, true)} في الشهر**${L.length > 1 ? ' في المجموع' : ''} إذا بعت نفس الكمية: ${L.length > 1 ? list(L.map((x) => `**${x.name}** بـ ${m(x.price_idea)} (${m(x.gain_per_month_if_same_quantity, true)})`)) : `**${L[0].name}** بـ ${m(L[0].price_idea)} بدل ${m(L[0].price)}`}.`,
    risk: (x) => `تبقى رابحا ما دام **${x.name}** لا يخسر أكثر من **${p(x.can_lose_up_to_sales_pct)}** من مبيعاته. وإذا بعت نفس الكمية، فالزيادة **${m(x.gain_per_month_if_same_quantity, true)} في الشهر**.`,
    push: (x) => `كل وحدة إضافية من **${x.name}** تترك لك **${m(x.margin_per_unit)}**.${x.margin_per_month > 0 ? ` وبيع الضعف يعني **${m(x.margin_per_month, true)} في الشهر**.` : ''}`,
    cost: (c, k) => `${k > 1 ? 'حذفها' : 'حذفه'} يكلفك على الأكثر **${m(c)} من الربح في الشهر**، وربما أقل: أغلب الزبائن سيطلبون شيئا آخر.`,
    blind: (L, also) => (also ? ` دون احتساب ${list(L)}: التكلفة غير مسجلة.` : `لا أستطيع الجواب: تكلفة ${list(L)} غير مسجلة.`), little: (k) => `${k > 1 ? 'حذفها' : 'حذفه'} لا يكلفك شيئا تقريبا.`, none: (k) => (k > 1 ? 'حذفها لا يكلفك شيئا: لم تعد تباع.' : 'حذفه لا يكلفك شيئا: لم يعد يباع.'),
  }),
  dj: ({ m, p, list }) => ({
    gain: (t, L) => `**${m(t, true)} ف الشهر**${L.length > 1 ? ' ف المجموع' : ''} إلا بعتي نفس الكمية: ${L.length > 1 ? list(L.map((x) => `**${x.name}** بـ ${m(x.price_idea)} (${m(x.gain_per_month_if_same_quantity, true)})`)) : `**${L[0].name}** بـ ${m(L[0].price_idea)} ف بلاصت ${m(L[0].price)}`}.`,
    risk: (x) => `كتبقى رابح إلا **${x.name}** ما خسرش كتر من **${p(x.can_lose_up_to_sales_pct)}** ديال البيع ديالو. وإلا بعتي نفس الكمية، **${m(x.gain_per_month_if_same_quantity, true)} ف الشهر**.`,
    push: (x) => `كل وحدة زايدة من **${x.name}** كتخلي ليك **${m(x.margin_per_unit)}**.${x.margin_per_month > 0 ? ` وإلا بعتي الدوبل، **${m(x.margin_per_month, true)} ف الشهر**.` : ''}`,
    cost: (c, k) => `إلا ${k > 1 ? 'حيدتيهم' : 'حيدتيه'} كتخسر على الأكتر **${m(c)} ديال الربح ف الشهر**، ويمكن قل: بزاف د الكليان غادي ياخدو حاجة أخرى.`,
    blind: (L, also) => (also ? ` بلا ما نحسبو ${list(L)}: الثمن ديال الشرا ما مسجلش.` : `ما نقدرش نقول ليك: الثمن ديال الشرا ديال ${list(L)} ما مسجلش.`), little: (k) => `إلا ${k > 1 ? 'حيدتيهم' : 'حيدتيه'} تقريبا ما كتخسر والو.`, none: (k) => (k > 1 ? 'إلا حيدتيهم ما كتخسر والو: ما بقاوش كيتباعو.' : 'إلا حيدتيه ما كتخسر والو: ما بقاش كيتباع.'),
  }),
  az: ({ m, p, list }) => ({
    gain: (t, L) => `**${m(t, true)} f chher**${L.length > 1 ? ' f total' : ''} ila b3ti nefs lkemmiya: ${L.length > 1 ? list(L.map((x) => `**${x.name}** b ${m(x.price_idea)} (${m(x.gain_per_month_if_same_quantity, true)})`)) : `**${L[0].name}** b ${m(L[0].price_idea)} f blast ${m(L[0].price)}`}.`,
    risk: (x) => `Katb9a rabe7 ila **${x.name}** ma khserch kter men **${p(x.can_lose_up_to_sales_pct)}** dyal lbi3 dyalou. W ila b3ti nefs lkemmiya, **${m(x.gain_per_month_if_same_quantity, true)} f chher**.`,
    push: (x) => `Kol we7da zayda men **${x.name}** katkhelli lik **${m(x.margin_per_unit)}**.${x.margin_per_month > 0 ? ` W ila b3ti ddouble, **${m(x.margin_per_month, true)} f chher**.` : ''}`,
    cost: (c, k) => `Ila ${k > 1 ? '7eyyedtihom' : '7eyyedtih'} katkhser 3la l akter **${m(c)} dyal rbe7 f chher**, w ymken 9ell: bezzaf d les clients ghadi yakhdou 7aja khra.`,
    blind: (L, also) => (also ? ` Bla ma n7esbou ${list(L)}: taman chra ma msejjelch.` : `Ma n9derch ngoul lik: taman chra dyal ${list(L)} ma msejjelch.`), little: (k) => `Ila ${k > 1 ? '7eyyedtihom' : '7eyyedtih'} ta9riban ma katkhser walou.`, none: (k) => (k > 1 ? 'Ila 7eyyedtihom ma katkhser walou: ma b9awch kaytba3ou.' : 'Ila 7eyyedtih ma katkhser walou: ma b9ach kaytba3.'),
  }),
};
export function weighed(u, lang) {
  const w = W[lang](u);
  const off = (f) => { const R = f.remove || [], c = f.remove_all_cost_per_month || 0, B = R.filter((x) => x.sold > 0 && x.margin_per_month == null).map((x) => `**${x.name}**`); return !R.length ? '' : c > 0 ? w.cost(c, R.length) + (B.length ? w.blind(B, true) : '') : B.length ? w.blind(B, false) : R.some((x) => x.sold > 0) ? w.little(R.length) : w.none(R.length); };
  const up = (f) => { const L = (f.reprice || []).filter((x) => x.gain_per_month_if_same_quantity > 0); return L.length ? w.gain(L.reduce((t, x) => t + x.gain_per_month_if_same_quantity, 0), L) : ''; };
  const risk = (f) => { const x = (f.reprice || [])[0]; return x && x.can_lose_up_to_sales_pct > 0 && x.gain_per_month_if_same_quantity > 0 ? w.risk(x) : up(f); };
  const push = (f) => { const x = (f.push_more || []).find((y) => y.margin_per_unit > 0); return x ? w.push(x) : ''; };
  /* La partie demandée d'abord ; vide, la première qui répond à la question : gagner, un prix ; perdre, ce qu'on retire. Rien nulle part : la phrase de la revue. */
  const first = (f, a, asked, order) => { for (const g of [asked[(a || {}).what], ...order]) { const t = g && g(f); if (t) return t; } return ''; };
  return { gain: (f, i, a) => first(f, a, { remove: off, reprice: up, push }, [up, push, off]), loss: (f, i, a) => first(f, a, { remove: off, reprice: risk, push }, [off, risk, push]) };
}
