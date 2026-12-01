#!/usr/bin/env node
/* Shopify › « Activité récente », l'affichage (assets/channel-activity.js).
 * Le serveur (functions/api/shopify/_activity.js, tools/shopify-activity-test.mjs)
 * donne des faits ; ici, chacun devient une ligne lisible avec son ton, dans la
 * langue de l'écran (FR, EN, AR), au singulier comme au pluriel, avec une heure
 * relative en chiffres latins même en arabe, et un état vide qui dit quoi attendre.
 *   node tools/shopify-activity-view-test.mjs */
import assert from 'node:assert/strict';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
let LANG = 'fr';
globalThis.window = { KiwiI18n: { getLang: () => LANG } };
globalThis.localStorage = { getItem: () => null };
const { describe, when, fullTime, collapsed, namesLine, othersText, unlistedText, orderLink, NAMES_SHOWN, causeText, causeLines, mainCause, causeActions } = await import('../assets/channel-activity.js');

const ITEMS = [
  { kind: 'order', state: 'done', ref: '#1047' }, { kind: 'order', state: 'pending', ref: '#1048' },
  { kind: 'order', state: 'dead', ref: '#1043' }, { kind: 'order', state: 'cancelled', ref: '#1039' },
  { kind: 'push', state: 'pending', n: 1 }, { kind: 'push', state: 'pending', n: 3 },
  { kind: 'push', state: 'failed', n: 1 }, { kind: 'push', state: 'failed', n: 4 },
  { kind: 'hook', topic: 'inventory_levels/update', n: 1 }, { kind: 'hook', topic: 'inventory_levels/update', n: 5 },
  { kind: 'hook', topic: 'refunds/create', n: 1 }, { kind: 'hook', topic: 'refunds/create', n: 2 },
  { kind: 'sync' }, { kind: 'connected', shop: 'atlas.myshopify.com' },
  { kind: 'push', state: 'pushed', n: 1 }, { kind: 'push', state: 'pushed', n: 7 },
  { kind: 'push', state: 'drift', n: 1 }, { kind: 'push', state: 'drift', n: 2 },
  { kind: 'push', state: 'gone', n: 1 }, { kind: 'push', state: 'gone', n: 3 },
];
const TONES = ['ok', 'wait', 'bad', 'neutral', 'wait', 'wait', 'bad', 'bad', 'neutral', 'neutral', 'neutral', 'neutral', 'ok', 'ok', 'ok', 'ok', 'wait', 'wait', 'bad', 'bad'];
for (const l of ['fr', 'en', 'ar']) {
  const lines = ITEMS.map((x) => describe(x, l));
  ok(lines.every((d) => d && d.text && !/\{\w+\}/.test(d.text)), `${l}: every fact becomes a filled line`);
  ok(new Set(lines.map((d) => d.text)).size === lines.length, `${l}: no two different facts read the same`);
  ok(lines.every((d, i) => d.tone === TONES[i]), `${l}: tones: done/sync/connected ok, waiting amber, failures red, the rest neutral`);
  ok(lines[0].text.includes('#1047') && lines[13].text.includes('atlas.myshopify.com'), `${l}: the order number and the shop are named`);
  ok(lines[5].text.includes('3') && !lines[4].text.includes('{n}'), `${l}: counts are written in`);
  ok(!/—/.test(lines.map((d) => d.text).join(' ')), `${l}: no em dash`);
}
/* Why a push failed (causes from the server: quota, auth, missing, other). */
const quota = { kind: 'push', state: 'failed', n: 40, causes: ['quota'] };
ok(causeText(quota, 'fr') === 'Shopify a freiné les envois : trop de demandes en même temps. Kiwi réessaie tout seul.', 'fr: one cause, one plain sentence');
ok(causeText(quota, 'en') === 'Shopify slowed the pushes down: too many requests at once. Kiwi retries on its own.', 'en: one cause');
ok(causeText(quota, 'ar') === 'Shopify خفّف وتيرة الإرسال بسبب كثرة الطلبات في وقت واحد، وKiwi يعيد المحاولة من تلقاء نفسه.', 'ar: one cause, natural Arabic');
const two = { kind: 'push', state: 'failed', n: 5, causes: ['auth', 'missing'] };
ok(causeText(two, 'fr') === "Kiwi n’a plus accès à votre boutique Shopify. Touchez « Réautoriser Shopify ». Article introuvable dans Shopify : supprimé ou déplacé. Touchez « Actualiser les correspondances » pour le relier de nouveau.", 'fr: two causes without counts, in the order given; « introuvable » says what to do next');
ok(causeText(two, 'en') === 'Kiwi no longer has access to your Shopify shop. Tap “Reauthorize Shopify”. Item not found in Shopify: deleted or moved. Tap “Refresh matches” to link it again.', 'en: two causes joined, with the next step');
ok(causeText(two, 'ar') === 'لم يعد لـKiwi إذن الدخول إلى متجرك على Shopify. اضغط «إعادة تفويض Shopify». لم يعثر Shopify على المنتج، رُبّما حُذف أو نُقل. اضغط «تحديث المطابقات» لربطه من جديد.', 'ar: two causes joined, with the next step');
/* With the counts the server sends, each cause says how many articles it covers, one line each. */
const counted = { kind: 'push', state: 'failed', n: 5, causes: ['auth', 'missing'], causeCounts: { auth: 4, missing: 1 } };
ok(JSON.stringify(causeLines(counted, 'fr')) === JSON.stringify(["4 articles : Kiwi n’a plus accès à votre boutique Shopify. Touchez « Réautoriser Shopify ».", '1 article : Article introuvable dans Shopify : supprimé ou déplacé. Touchez « Actualiser les correspondances » pour le relier de nouveau.']), 'fr: two causes, one line each, each with its count of articles');
ok(causeLines(counted, 'en')[0].startsWith('4 items: ') && causeLines(counted, 'en')[1].startsWith('1 item: '), 'en: counts per cause');
ok(causeLines({ ...counted, causeCounts: { auth: 2, missing: 11 } }, 'ar')[0].startsWith('منتجان: ') && causeLines({ ...counted, causeCounts: { auth: 2, missing: 11 } }, 'ar')[1].startsWith('11 منتجًا: ') && causeLines({ ...counted, causeCounts: { auth: 3, missing: 100 } }, 'ar').join('|').includes('3 منتجات: ') && causeLines({ ...counted, causeCounts: { auth: 3, missing: 100 } }, 'ar').join('|').includes('100 منتج: '), 'ar: counts agree (منتجان، 3 منتجات، 11 منتجًا، 100 منتج)');
ok(causeLines({ ...quota, causeCounts: { quota: 40 } }, 'fr').length === 1 && !causeLines({ ...quota, causeCounts: { quota: 40 } }, 'fr')[0].startsWith('40'), 'one cause: no count in front (the line above already says how many)');
/* Shopify said no with a code Kiwi does not name: that is not « didn't say why ». */
ok(/refusé la quantité/.test(causeText({ causes: ['refused'] }, 'fr')) && !/pas dit pourquoi/.test(causeText({ causes: ['refused'] }, 'fr')) && /Réessayer/.test(causeText({ causes: ['refused'] }, 'fr')), 'fr: refused says Shopify refused, what to check, and the button to press');
ok(/refused the quantity/.test(causeText({ causes: ['refused'] }, 'en')) && /رفض Shopify/.test(causeText({ causes: ['refused'] }, 'ar')), 'en/ar: refused');
/* The line's button follows its main cause. */
ok(mainCause({ causes: ['missing', 'auth'], causeCounts: { missing: 3, auth: 1 } }) === 'auth', 'lost access wins the first button even when it is not the most frequent cause');
ok(JSON.stringify(causeActions({ causes: ['missing', 'auth'] })) === '["reauth","mapping"]' && JSON.stringify(causeActions({ causes: ['missing', 'refused'] })) === '["mapping","retry"]' && JSON.stringify(causeActions({ causes: ['quota', 'refused', 'other'] })) === '["retry"]' && JSON.stringify(causeActions({})) === '[]', 'causeActions: one button per distinct way out, each sentence that names a button has it, lost access first');
ok(mainCause(counted) === 'auth' && mainCause({ causes: ['bogus', 'missing'] }) === 'missing' && mainCause({}) === '' && mainCause({ causes: ['refused'] }) === 'refused', 'mainCause: the first known cause decides the button');
ok(causeText({ kind: 'push', state: 'failed', n: 1, causes: ['other'] }, 'fr') === "L’envoi n’a pas abouti et Shopify n’a pas dit pourquoi. Kiwi réessaie tout seul.", 'fr: other');
ok(causeText({ kind: 'push', state: 'failed', n: 1, causes: ['bogus', 'quota'] }, 'en') === 'Shopify slowed the pushes down: too many requests at once. Kiwi retries on its own.', 'an unknown cause from the server is ignored');
ok(causeText({ kind: 'push', state: 'failed', n: 1, causes: ['bogus'] }, 'fr') === '' && causeText({ kind: 'push', state: 'failed', n: 1 }, 'fr') === '' && causeText({ kind: 'push', state: 'failed', n: 1, causes: [] }, 'ar') === '', 'only unknown or no causes: empty text, no line');
ok(causeText(two, 'de') === causeText(two, 'fr'), 'an unknown language falls back to French');
for (const l of ['fr', 'en', 'ar']) ok(!/—/.test(causeText({ causes: ['quota', 'auth', 'missing', 'refused', 'other'] }, l)), `${l}: no em dash in the cause sentences`);
ok(describe({ kind: 'unknown' }, 'fr') === null, 'an unknown kind is skipped, not shown blank');
ok(/1 article à envoyer/.test(describe(ITEMS[4], 'fr').text) && /3 articles à envoyer/.test(describe(ITEMS[5], 'fr').text), 'fr: singular and plural, and the same word as the other push lines (« articles »)');

const now = Date.UTC(2026, 10, 30, 21, 0);
ok(/5\s*min/.test(when(now - 5 * 60e3, 'fr', now)), 'fr: five minutes ago: ' + when(now - 5 * 60e3, 'fr', now));
ok(/^hier$/i.test(when(now - 26 * 3600e3, 'fr', now)), 'fr: yesterday reads « hier »: ' + when(now - 26 * 3600e3, 'fr', now));
ok(/nov/.test(when(now - 9 * 86400e3, 'fr', now)), 'fr: beyond a week, a short date: ' + when(now - 9 * 86400e3, 'fr', now));
/* Le compte arabe (1 déc. 2026) : « 40 منتجات » et « 2 منتجات » étaient faux ; 2 se dit au duel,
 * 3 à 10 au pluriel, 11 à 99 au singulier accusatif, une centaine ronde au singulier. */
const arPush = (state, n) => describe({ kind: 'push', state, n }, 'ar').text;
ok(arPush('failed', 40) === 'فشل الإرسال إلى Shopify · 40 منتجًا' && arPush('failed', 6) === 'فشل الإرسال إلى Shopify · 6 منتجات' && arPush('failed', 2) === 'فشل الإرسال إلى Shopify · منتجان' && arPush('failed', 100) === 'فشل الإرسال إلى Shopify · 100 منتج' && arPush('failed', 1) === 'فشل الإرسال إلى Shopify · منتج واحد', 'ar: article counts agree (1, 2, 3 to 10, 11 to 99, 100)');
ok(arPush('drift', 2) === 'فرق مع Shopify · منتجان للمطابقة' && arPush('pushed', 12) === 'أُرسل المخزون إلى Shopify · 12 منتجًا' && arPush('gone', 2) === 'غير موجود في Shopify · منتجان' && arPush('', 25) === '25 منتجًا في انتظار الإرسال إلى Shopify', 'ar: every push line agrees');
ok(describe({ kind: 'hook', topic: 'inventory_levels/update', n: 2 }, 'ar').text === 'تغيّر المخزون في Shopify · مرتين' && describe({ kind: 'hook', topic: 'inventory_levels/update', n: 14 }, 'ar').text === 'تغيّر المخزون في Shopify · 14 مرة' && describe({ kind: 'hook', topic: 'refunds/create', n: 2 }, 'ar').text === 'عمليتا استرداد واردتان من Shopify' && describe({ kind: 'hook', topic: 'refunds/create', n: 11 }, 'ar').text === '11 عملية استرداد واردة من Shopify', 'ar: stock changes and refunds agree too');
ok(othersText({ kind: 'push', n: 9, names: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }, 'ar') === 'واثنان آخران' && describe({ kind: 'push', state: 'failed', n: 40 }, 'fr').text === 'Envoi vers Shopify échoué · 40 articles', 'ar: two hidden names read as a pair; French unchanged');
const ar = when(now - 9 * 86400e3, 'ar', now) + when(now - 3 * 3600e3, 'ar', now);
ok(/\d/.test(ar) && !/[٠-٩]/.test(ar), 'ar: Latin digits: ' + ar);
const full = fullTime(now, 'ar') + ' ' + fullTime(now, 'fr');
ok(/2026/.test(full) && !/[٠-٩]/.test(full), 'the hover title gives the exact moment, Latin digits in Arabic: ' + full);

/* Fable, 30 Nov: orders by their Shopify number, linked to the admin; failed pushes name their articles. */
const order = { kind: 'order', state: 'dead', ref: '5688123456789', name: '#1047' };
const d = describe(order, 'fr', 'atlas-test.myshopify.com');
ok(d.text === 'Commande #1047 · à traiter à la main' && d.link.href === 'https://atlas-test.myshopify.com/admin/orders/5688123456789' && d.link.label === '#1047', 'an order reads « #1047 » and links to its page in the Shopify admin');
ok(!describe(order, 'fr', '').link && !describe(order, 'fr', 'evil.example.com').link && !orderLink({ ref: '#1047' }, 'atlas-test.myshopify.com'), 'no link without a real myshopify shop and a numeric id');
ok(describe({ kind: 'order', state: 'done', ref: '5688000000001' }, 'fr').text.includes('5688000000001'), 'an older order without a name still reads by its id');
const push = { kind: 'push', state: 'failed', n: 4, names: ['Chemise lin · Blanc M', 'Jean droit · 32'] };
ok(namesLine(push, 'fr') === 'Chemise lin · Blanc M, Jean droit · 32' && unlistedText(push, 'fr') === 'et 2 autres, non listés' && unlistedText(push, 'en') === 'and 2 more, not listed', 'a failed push names its two articles, and says the other two are not listed: ' + unlistedText(push, 'fr'));
ok(unlistedText({ ...push, n: 3 }, 'en') === 'and 1 more, not listed' && unlistedText({ ...push, n: 3 }, 'fr') === 'et 1 autre, non listé', 'one unlisted article: singular in fr and en');
ok(othersText(push, 'fr') === '' && unlistedText({ ...push, n: 2 }, 'fr') === '', 'two names: no button, and nothing unlisted when n equals the names shown');
ok(namesLine(push, 'ar').includes('، ') && namesLine({ ...push, n: 2 }, 'fr') === 'Chemise lin · Blanc M, Jean droit · 32' && namesLine({ kind: 'push', n: 2 }, 'fr') === '', 'Arabic comma; no names, no line');

/* Twelve names out of forty: five shown, seven more behind a button, the rest unlisted. */
const WIDE_NAMES = ['Chemise lin · Blanc M', 'Jean droit · 32', 'Caftan brodé · Bleu nuit S', 'Veste lin · Sable L', 'Chemise lin · Noir M', 'Jean droit · 34', 'Robe longue · Vert sauge M', 'Caftan brodé · Bordeaux M', 'Veste lin · Blanc XL', 'Pantalon chino · Kaki 36', 'Robe longue · Rose poudré S', 'Pantalon chino · Marine 38'];
const wide = { kind: 'push', state: 'failed', n: 40, names: WIDE_NAMES };
ok(NAMES_SHOWN === 5, 'five names are shown before the button');
ok(namesLine(wide, 'fr') === WIDE_NAMES.slice(0, 5).join(', ') && namesLine(wide, 'fr', true) === WIDE_NAMES.join(', '), 'namesLine: the first five collapsed, all twelve when open');
ok(namesLine(wide, 'ar').split('، ').length === 5 && namesLine(wide, 'ar', true).split('، ').length === 12, 'Arabic separator between names, five then twelve');
ok(othersText(wide, 'fr') === 'et 7 autres' && othersText(wide, 'en') === 'and 7 more' && othersText(wide, 'ar') === 'و7 أخرى', 'the button text counts the named articles hidden: ' + othersText(wide, 'fr'));
ok(unlistedText(wide, 'fr') === 'et 28 autres, non listés' && unlistedText(wide, 'en') === 'and 28 more, not listed' && unlistedText(wide, 'ar') === 'و28 أخرى غير مُدرجة', 'the rest (n minus names) is said as plain text: ' + unlistedText(wide, 'fr'));
ok(unlistedText(wide, 'fr', true) === '·\u00a028 autres non listés' && unlistedText(wide, 'en', true) === '·\u00a028 more not listed' && unlistedText(wide, 'ar', true) === '·\u00a028 أخرى غير مُدرجة' && unlistedText({ ...wide, n: 13 }, 'fr', true) === '·\u00a01 autre non listé', 'after the button, the rest reads without a second « et »');
ok(unlistedText({ ...wide, n: 13 }, 'ar') === 'وواحد آخر غير مُدرج' && unlistedText({ ...wide, n: 13 }, 'fr') === 'et 1 autre, non listé', 'one unlisted article, in Arabic too');
ok(othersText({ ...wide, names: WIDE_NAMES.slice(0, 5) }, 'fr') === '' && othersText({ ...wide, names: WIDE_NAMES.slice(0, 4) }, 'fr') === '', 'five names or fewer: no button');

const many = Array.from({ length: 12 }, (_, i) => ({ kind: 'order', state: 'done', ref: String(i), ts: 100 - i })).concat([{ kind: 'sync', ts: 99.5 }, { kind: 'connected', ts: 1 }]).sort((a, b) => b.ts - a.ts);
const short = collapsed(many);
ok(short.length === 8 && short.some((x) => x.kind === 'sync') && short.at(-1).kind === 'connected' && short.every((x, i) => i === 0 || short[i - 1].ts >= x.ts), 'the collapsed card keeps the latest lines, the sync and the connection, in order');

console.log(`✓ shopify-activity-view · ${checks} checks`);
