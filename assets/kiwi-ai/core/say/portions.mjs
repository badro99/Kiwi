/* Kiwi AI · les phrases des portions (core/portions.mjs), dans les cinq écritures. */
const L = {
  fr: ({ n, list, qty }) => ({
    one: (f) => (f.can_make > 0 ? `**${f.item}** se prépare à la demande : avec ce qu’il reste, vous pouvez en servir encore **${n(f.can_make)}**. ${f.limited_by} manquera en premier, il en reste ${qty(`${f.in_stock} ${f.unit}`)}.` : `Plus de quoi préparer **${f.item}** : ${f.limited_by} est à ${qty(`${f.in_stock} ${f.unit}`)}.`),
    many: (f) => `Avec ce qu’il reste en stock : ${list(f.dishes.map((x) => `**${n(x.can_make)}** ${x.item}`))}. Ceux qui partagent un ingrédient ne peuvent pas tous atteindre ce nombre.`,
    ask: { 'dish-no-recipe': (i) => `**${i.item}** est sur votre carte, mais sa recette n’est pas dans Kiwi : je ne peux pas compter les portions qui restent. Ajoutez la recette dans Stock, et je les compterai.`, 'which-percent': () => 'De combien de pour cent ? Écrivez juste le chiffre.' } }),
  en: ({ n, list, qty }) => ({
    one: (f) => (f.can_make > 0 ? `**${f.item}** is made to order: with what is left, you can serve **${n(f.can_make)}** more. ${f.limited_by} runs out first, with ${qty(`${f.in_stock} ${f.unit}`)} left.` : `You can no longer make **${f.item}**: ${f.limited_by} is down to ${qty(`${f.in_stock} ${f.unit}`)}.`),
    many: (f) => `With what is left in stock: ${list(f.dishes.map((x) => `**${n(x.can_make)}** ${x.item}`))}. Dishes that share an ingredient cannot all reach that number.`,
    ask: { 'dish-no-recipe': (i) => `**${i.item}** is on your menu, but its recipe is not in Kiwi, so I cannot count the portions left. Add the recipe in Stock and I will count them.`, 'which-percent': () => 'By how many percent? Just write the number.' } }),
  ar: ({ n, list, qty }) => ({
    one: (f) => (f.can_make > 0 ? `**${f.item}** يحضر عند الطلب: بما تبقى يمكنك تقديم **${n(f.can_make)}** أخرى. أول ما سينفد: ${f.limited_by}، والباقي منه ${qty(`${f.in_stock} ${f.unit}`)}.` : `لم يعد ممكنا تحضير **${f.item}**: الباقي من ${f.limited_by} هو ${qty(`${f.in_stock} ${f.unit}`)}.`),
    many: (f) => `بما تبقى في المخزون: ${list(f.dishes.map((x) => `**${n(x.can_make)}** ${x.item}`))}. الأطباق التي تشترك في نفس المكون لا تبلغ كلها هذا العدد.`,
    ask: { 'dish-no-recipe': (i) => `**${i.item}** موجود في لائحتك، لكن وصفته غير مسجلة في Kiwi، لذلك لا أستطيع حساب الحصص المتبقية. أضف الوصفة في صفحة المخزون وسأحسبها.`, 'which-percent': () => 'بكم في المئة؟ اكتب الرقم فقط.' } }),
  dj: ({ n, list, qty }) => ({
    one: (f) => (f.can_make > 0 ? `**${f.item}** كيتوجد مع الطلب: بداكشي اللي باقي تقدر تخرج **${n(f.can_make)}** خرين. اللي غادي يسالي الأول هو ${f.limited_by}، باقي منو ${qty(`${f.in_stock} ${f.unit}`)}.` : `ما بقاش باش توجد **${f.item}**: ${f.limited_by} باقي منو غير ${qty(`${f.in_stock} ${f.unit}`)}.`),
    many: (f) => `بداكشي اللي باقي ف السطوك: ${list(f.dishes.map((x) => `**${n(x.can_make)}** ${x.item}`))}. الأطباق اللي فيهم نفس الحاجة ما يقدروش يوصلو كاملين لهاد العدد.`,
    ask: { 'dish-no-recipe': (i) => `**${i.item}** كاين ف المينيو، ولكن الوصفة ديالو ما كايناش ف Kiwi، داكشي علاش ما نقدرش نحسب شحال باقي. زيد الوصفة ف السطوك ونحسبها ليك.`, 'which-percent': () => 'شحال ف المية؟ كتب غير الرقم.' } }),
  az: ({ n, list, qty }) => ({
    one: (f) => (f.can_make > 0 ? `**${f.item}** kaytwejjed m3a ttalab: b dakchi li ba9i t9der tkherrej **${n(f.can_make)}** khrin. Li ghadi ysali lewwel howa ${f.limited_by}, ba9i mennou ${qty(`${f.in_stock} ${f.unit}`)}.` : `Ma b9ach bach twejjed **${f.item}**: ${f.limited_by} ba9i mennou ghir ${qty(`${f.in_stock} ${f.unit}`)}.`),
    many: (f) => `B dakchi li ba9i f stock: ${list(f.dishes.map((x) => `**${n(x.can_make)}** ${x.item}`))}. Les plats li fihom nefs l7aja ma y9edrouch yweslou kamlin l had l3adad.`,
    ask: { 'dish-no-recipe': (i) => `**${i.item}** kayn f lmenu, walakin la recette dyalo ma kaynach f Kiwi, dakchi 3lach ma n9derch n7seb ch7al ba9i. Zid la recette f Stock w n7sebha lik.`, 'which-percent': () => 'Ch7al f lmya? Kteb ghir rra9m.' } }),
};
export function portionWords(u, lang) { const w = (L[lang] || L.fr)(u); return { say: (f) => (f.dishes ? w.many(f) : w.one(f)), ask: w.ask }; }
