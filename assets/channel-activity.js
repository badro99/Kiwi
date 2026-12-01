/* Shopify › « Activité récente » : le fil de ce que la synchronisation a fait,
 * servi par GET /api/shopify/status (functions/api/shopify/_activity.js).
 * Chargé à la demande par assets/channel-link.js (renderShopify). Pur affichage :
 * aucun appel réseau ici. tools/shopify-activity-view-test.mjs le tient. */

const STR = {
  fr: {
    title: 'Activité récente', empty: 'Rien pour l’instant. Les commandes Shopify et les envois de stock apparaîtront ici.',
    orderDone: 'Commande {r} · stock retiré dans Kiwi', orderPending: 'Commande {r} · stock en attente', orderDead: 'Commande {r} · à traiter à la main', orderCancelled: 'Commande {r} annulée',
    pushPending1: '1 article à envoyer à Shopify', pushPending: '{n} articles à envoyer à Shopify', pushFailed1: 'Envoi vers Shopify échoué · 1 article', pushFailed: 'Envoi vers Shopify échoué · {n} articles',
    stock1: 'Stock modifié dans Shopify', stock: 'Stock modifié dans Shopify · {n} fois', refund1: 'Remboursement reçu de Shopify', refund: '{n} remboursements reçus de Shopify',
    sync: 'Stock Kiwi synchronisé avec Shopify', connected: 'Boutique connectée · {shop}',
    pushed1: 'Stock envoyé à Shopify · 1 article', pushed: 'Stock envoyé à Shopify · {n} articles',
    drift1: 'Écart avec Shopify · 1 article à réconcilier', drift: 'Écart avec Shopify · {n} articles à réconcilier',
    gone1: 'Introuvable dans Shopify · 1 article', gone: 'Introuvable dans Shopify · {n} articles',
    others1: 'et 1 autre', others: 'et {n} autres', unlisted1: 'et 1 autre, non listé', unlisted: 'et {n} autres, non listés', unlistedTail1: '1 autre non listé', unlistedTail: '{n} autres non listés', more: 'Voir tout ({n})', less: 'Réduire', all: 'Tout', issues: 'À traiter',
    noIssues: 'Rien à traiter : chaque envoi et chaque commande est passé.', openOrder: 'Ouvrir la commande dans Shopify', filter: 'Afficher',
    cause: {
      quota: 'Shopify a freiné les envois : trop de demandes en même temps. Kiwi réessaie tout seul.',
      auth: 'Kiwi n’a plus accès à votre boutique Shopify. Touchez « Réautoriser Shopify ».',
      missing: 'Article introuvable dans Shopify : supprimé ou déplacé. Touchez « Actualiser les correspondances » pour le relier de nouveau.',
      refused: 'Shopify a refusé la quantité envoyée (stock non suivi à cet emplacement, ou quantité refusée). Vérifiez l’article dans Shopify, puis touchez « Réessayer ».',
      other: 'L’envoi n’a pas abouti et Shopify n’a pas dit pourquoi. Kiwi réessaie tout seul.',
    },
    causeN1: '1 article :', causeN: '{n} articles :',
  },
  en: {
    title: 'Recent activity', empty: 'Nothing yet. Shopify orders and stock pushes will show here.',
    orderDone: 'Order {r} · stock taken in Kiwi', orderPending: 'Order {r} · stock pending', orderDead: 'Order {r} · needs a manual fix', orderCancelled: 'Order {r} cancelled',
    pushPending1: '1 item waiting to go to Shopify', pushPending: '{n} items waiting to go to Shopify', pushFailed1: 'Push to Shopify failed · 1 item', pushFailed: 'Push to Shopify failed · {n} items',
    stock1: 'Stock changed in Shopify', stock: 'Stock changed in Shopify · {n} times', refund1: 'Refund received from Shopify', refund: '{n} refunds received from Shopify',
    sync: 'Kiwi stock synced to Shopify', connected: 'Shop connected · {shop}',
    pushed1: 'Stock sent to Shopify · 1 item', pushed: 'Stock sent to Shopify · {n} items',
    drift1: 'Out of step with Shopify · 1 item to reconcile', drift: 'Out of step with Shopify · {n} items to reconcile',
    gone1: 'Not found in Shopify · 1 item', gone: 'Not found in Shopify · {n} items',
    others1: 'and 1 more', others: 'and {n} more', unlisted1: 'and 1 more, not listed', unlisted: 'and {n} more, not listed', unlistedTail1: '1 more not listed', unlistedTail: '{n} more not listed', more: 'See all ({n})', less: 'Show less', all: 'All', issues: 'To handle',
    noIssues: 'Nothing to handle: every push and every order went through.', openOrder: 'Open the order in Shopify', filter: 'Show',
    cause: {
      quota: 'Shopify slowed the pushes down: too many requests at once. Kiwi retries on its own.',
      auth: 'Kiwi no longer has access to your Shopify shop. Tap “Reauthorize Shopify”.',
      missing: 'Item not found in Shopify: deleted or moved. Tap “Refresh matches” to link it again.',
      refused: 'Shopify refused the quantity sent (stock not tracked at this location, or a quantity it rejects). Check the item in Shopify, then tap “Retry”.',
      other: 'The push did not go through and Shopify did not say why. Kiwi retries on its own.',
    },
    causeN1: '1 item:', causeN: '{n} items:',
  },
  ar: {
    title: 'النشاط الأخير', empty: 'لا شيء بعد. ستظهر هنا طلبات Shopify وإرسالات المخزون.',
    orderDone: 'الطلب {r} · خُصم المخزون في Kiwi', orderPending: 'الطلب {r} · المخزون في الانتظار', orderDead: 'الطلب {r} · يحتاج معالجة يدوية', orderCancelled: 'أُلغي الطلب {r}',
    pushPending1: 'منتج واحد في انتظار الإرسال إلى Shopify', pushPending: '{n} منتجات في انتظار الإرسال إلى Shopify', pushFailed1: 'فشل الإرسال إلى Shopify · منتج واحد', pushFailed: 'فشل الإرسال إلى Shopify · {n} منتجات',
    pushPending2: 'منتجان في انتظار الإرسال إلى Shopify', pushPending11: '{n} منتجًا في انتظار الإرسال إلى Shopify', pushPending100: '{n} منتج في انتظار الإرسال إلى Shopify', pushFailed2: 'فشل الإرسال إلى Shopify · منتجان', pushFailed11: 'فشل الإرسال إلى Shopify · {n} منتجًا', pushFailed100: 'فشل الإرسال إلى Shopify · {n} منتج',
    stock1: 'تغيّر المخزون في Shopify', stock: 'تغيّر المخزون في Shopify · {n} مرات', refund1: 'استرداد وارد من Shopify', refund: '{n} عمليات استرداد واردة من Shopify',
    stock2: 'تغيّر المخزون في Shopify · مرتين', stock11: 'تغيّر المخزون في Shopify · {n} مرة', stock100: 'تغيّر المخزون في Shopify · {n} مرة', refund2: 'عمليتا استرداد واردتان من Shopify', refund11: '{n} عملية استرداد واردة من Shopify', refund100: '{n} عملية استرداد واردة من Shopify',
    sync: 'تمت مزامنة مخزون Kiwi مع Shopify', connected: 'تم ربط المتجر · {shop}',
    pushed1: 'أُرسل المخزون إلى Shopify · منتج واحد', pushed: 'أُرسل المخزون إلى Shopify · {n} منتجات', pushed2: 'أُرسل المخزون إلى Shopify · منتجان', pushed11: 'أُرسل المخزون إلى Shopify · {n} منتجًا', pushed100: 'أُرسل المخزون إلى Shopify · {n} منتج',
    drift1: 'فرق مع Shopify · منتج واحد للمطابقة', drift: 'فرق مع Shopify · {n} منتجات للمطابقة', drift2: 'فرق مع Shopify · منتجان للمطابقة', drift11: 'فرق مع Shopify · {n} منتجًا للمطابقة', drift100: 'فرق مع Shopify · {n} منتج للمطابقة',
    gone1: 'غير موجود في Shopify · منتج واحد', gone: 'غير موجود في Shopify · {n} منتجات', gone2: 'غير موجود في Shopify · منتجان', gone11: 'غير موجود في Shopify · {n} منتجًا', gone100: 'غير موجود في Shopify · {n} منتج',
    others1: 'وواحد آخر', others: 'و{n} أخرى', others2: 'واثنان آخران', unlisted2: 'واثنان آخران غير مُدرجين', unlistedTail2: 'اثنان آخران غير مُدرجين', unlisted1: 'وواحد آخر غير مُدرج', unlisted: 'و{n} أخرى غير مُدرجة', unlistedTail1: 'واحد آخر غير مُدرج', unlistedTail: '{n} أخرى غير مُدرجة', more: 'عرض الكل ({n})', less: 'عرض أقل', all: 'الكل', issues: 'للمعالجة',
    noIssues: 'لا شيء للمعالجة: كل إرسال وكل طلب مرّ بنجاح.', openOrder: 'فتح الطلب في Shopify', filter: 'عرض',
    cause: {
      quota: 'Shopify خفّف وتيرة الإرسال بسبب كثرة الطلبات في وقت واحد، وKiwi يعيد المحاولة من تلقاء نفسه.',
      auth: 'لم يعد لـKiwi إذن الدخول إلى متجرك على Shopify. اضغط «إعادة تفويض Shopify».',
      missing: 'لم يعثر Shopify على المنتج، رُبّما حُذف أو نُقل. اضغط «تحديث المطابقات» لربطه من جديد.',
      refused: 'رفض Shopify الكمية المرسلة (المخزون غير متتبَّع في هذا الموقع، أو كمية غير مقبولة). راجع المنتج في Shopify ثم اضغط «إعادة المحاولة».',
      other: 'لم يكتمل الإرسال ولم يوضّح Shopify السبب، وKiwi يعيد المحاولة من تلقاء نفسه.',
    },
    causeN1: 'منتج واحد:', causeN2: 'منتجان:', causeN: '{n} منتجات:', causeN11: '{n} منتجًا:', causeN100: '{n} منتج:',
  },
};

const CSS = `
.shp-activity { margin: 0; padding: 0; min-height: 0; border: 1px solid var(--n-200); border-radius: 12px; background: var(--paper-soft); overflow: hidden; }
.shp-activity .shp-activity-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 8px 10px 8px 14px; border-bottom: 1px solid var(--n-200); }
.shp-activity .shp-activity-h { margin: 0; padding: 3px 0; color: var(--n-500); font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.shp-activity-pills { display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--n-100, #F2F0EA); }
.shp-activity-pills button { border: 0; background: transparent; padding: 5px 12px; min-height: 30px; border-radius: 999px; font: inherit; font-size: 12px; font-weight: 600; color: var(--n-600, #4B4944); cursor: pointer; }
.shp-activity-pills button.on { color: var(--ink); }
.shp-activity-main { display: grid; gap: 3px; min-width: 0; justify-items: start; }
.shp-activity a { unicode-bidi: isolate; color: inherit; font-weight: 700; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 35%, transparent); text-underline-offset: 2px; }
.shp-activity a:hover { text-decoration-color: currentColor; }
.shp-activity .shp-activity-names { color: var(--n-500); font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
/* Pourquoi un envoi a échoué : une phrase, sous la ligne rouge, en texte normal. */
.shp-activity .shp-activity-cause { display: block; min-width: 0; color: var(--ink); font-size: 12px; font-weight: 400; font-style: normal; line-height: 1.4; overflow-wrap: anywhere; }
/* Un nom passe à la ligne en entier, avec sa virgule : coupé en deux dans un écran arabe, ses moitiés se liraient dans le désordre. */
.shp-activity .shp-activity-names .shp-activity-nm { display: inline-block; max-width: 100%; }
.shp-activity .shp-activity-names-more { display: inline-block; min-height: 24px; margin: 0; padding: 0 2px; border: 0; background: transparent; color: var(--atlas); font: inherit; font-weight: 700; cursor: pointer; vertical-align: baseline; }
.shp-activity .shp-activity-names-more:hover { text-decoration: underline; }
.shp-activity .shp-activity-act { margin-top: 4px; min-height: 30px; padding: 4px 12px; border: 1px solid var(--n-300, #D4D1C8); border-radius: 999px; background: var(--surface, #FFFDFA); color: var(--ink); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.shp-activity .shp-activity-act:disabled { opacity: .5; cursor: progress; }
.shp-activity .shp-activity-acts { display: flex; flex-wrap: wrap; gap: 6px; }
.shp-activity-foot { padding: 0 14px 10px; }
.shp-activity .shp-activity-more { min-height: 32px; padding: 4px 0; border: 0; background: transparent; color: var(--atlas); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
[dir="rtl"] .shp-activity .shp-activity-h { letter-spacing: 0; }
.shp-activity ol { position: relative; margin: 0; padding: 6px 0; list-style: none; }
.shp-activity li { position: relative; display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 8px 14px; }
.shp-activity li::before { content: ""; position: absolute; inset-inline-start: 18px; top: 0; bottom: 0; width: 1px; background: color-mix(in srgb, var(--n-500, #737b76) 35%, transparent); }
.shp-activity li:first-child::before { top: 50%; }
.shp-activity li:last-child::before { bottom: 50%; }
.shp-activity li:only-child::before { display: none; }
.shp-activity i { position: relative; z-index: 1; width: 9px; height: 9px; border-radius: 50%; background: var(--n-400, #9aa39e); box-shadow: 0 0 0 3px var(--paper-soft); transform: translateY(1px); }
.shp-activity li[data-tone="ok"] i { background: var(--atlas); }
.shp-activity li[data-tone="wait"] i { background: #d99a2b; }
.shp-activity li[data-tone="bad"] i { background: #b43b2c; }
.shp-activity .shp-activity-main > span { min-width: 0; color: var(--ink); font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
.shp-activity li[data-tone="bad"] .shp-activity-main > span { color: #8f2f23; font-weight: 600; }
.shp-activity time { color: var(--n-500); font-size: 11.5px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.shp-activity p { margin: 0; padding: 14px; color: var(--n-500); font-size: 12.5px; line-height: 1.5; }
html[data-theme="dark"] .shp-activity li[data-tone="bad"] .shp-activity-main > span { color: #f0a89e; }
`;

const lang = () => {
  try { const l = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || localStorage.getItem('kiwiLang') || 'fr'; return STR[l] ? l : 'fr'; } catch (_) { return 'fr'; }
};
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => (o[k] == null ? '' : String(o[k])));
/* La forme qui s'accorde avec n : `key1` pour un ; l'arabe a en plus `key2` (duel),
   `key11` (11 à 99, singulier accusatif) et `key100` (centaine ronde) ; sinon `key`. */
const plural = (t, key, n) => (n === 1 && t[key + '1']) || (n === 2 && t[key + '2']) || (n % 100 >= 11 && t[key + '11']) || (n >= 100 && n % 100 <= 2 && t[key + '100']) || t[key];

const SHOP = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

/** The order in Shopify's admin, when its id and the shop are known. */
export function orderLink(item, shop) {
  const ref = String(item && item.ref || ''), host = String(shop || '').toLowerCase();
  return /^\d{4,20}$/.test(ref) && SHOP.test(host) ? 'https://' + host + '/admin/orders/' + ref : '';
}

/* Names shown before the « et N autres » button: the rest is one click away. */
export const NAMES_SHOWN = 5;

const namesOf = (item) => (Array.isArray(item && item.names) ? item.names.filter(Boolean) : []);

/** The names a push line shows: the first five, or all of them once opened. */
export function shownNames(item, open = false) {
  const names = namesOf(item);
  return open ? names : names.slice(0, NAMES_SHOWN);
}

/** « et 7 autres » : the named articles behind the button, '' when five or fewer. */
export function othersText(item, l = lang()) {
  const t = STR[l] || STR.fr, hidden = Math.max(0, namesOf(item).length - NAMES_SHOWN);
  return hidden ? fill(plural(t, 'others', hidden), { n: hidden }) : '';
}

/** « et 28 autres, non listés » : articles the push counted but that are not named
 *  (beyond the cap, or deleted from the catalogue). Plain text, never a button. */
export function unlistedText(item, l = lang(), afterButton = false) {
  const t = STR[l] || STR.fr, rest = Math.max(0, (Number(item && item.n) || 0) - namesOf(item).length);
  if (!rest) return '';
  /* Après « et 7 autres », un second « et » se lirait mal : « · 28 autres non listés ». */
  return afterButton ? '·\u00a0' + fill(plural(t, 'unlistedTail', rest), { n: rest }) : fill(plural(t, 'unlisted', rest), { n: rest });
}

/** « Chemise lin · Blanc M, Jean droit · 32 » : the names shown (five, or all when open). */
export function namesLine(item, l = lang(), open = false) {
  const sep = l === 'ar' ? '، ' : ', ';
  return shownNames(item, open).join(sep);
}

/** Why a push failed: one plain sentence per known cause, in the order the server
 *  gave them. With two causes or more, each says how many articles it covers
 *  (« 3 articles : … ») when the server sent the counts. An unknown cause is ignored. */
export function causeLines(item, l = lang()) {
  const t = STR[l] || STR.fr, list = (Array.isArray(item && item.causes) ? item.causes : []).filter((c) => Object.prototype.hasOwnProperty.call(t.cause, c));
  const counts = item && item.causeCounts && typeof item.causeCounts === 'object' ? item.causeCounts : null;
  return list.map((c) => {
    const n = counts ? Math.floor(Number(counts[c]) || 0) : 0;
    return list.length > 1 && n > 0 ? fill(plural(t, 'causeN', n), { n }) + ' ' + t.cause[c] : t.cause[c];
  });
}

/** The cause lines as one text, '' when there is none. */
export function causeText(item, l = lang()) {
  return causeLines(item, l).join(' ');
}

/** The cause that decides the line's first button: lost access wins whatever its
 *  count (nothing else works until it is fixed), then the first known one. */
export function mainCause(item) {
  const list = (Array.isArray(item && item.causes) ? item.causes : []).filter((c) => Object.prototype.hasOwnProperty.call(STR.fr.cause, c));
  return list.includes('auth') ? 'auth' : list[0] || '';
}

/** Every way out a failed line needs, one per distinct action, in the order of
 *  its sentences (lost access first): 'reauth', 'mapping', 'retry'. Each sentence
 *  that names a button has that button on the row. */
export function causeActions(item) {
  const list = (Array.isArray(item && item.causes) ? item.causes : []).filter((c) => Object.prototype.hasOwnProperty.call(STR.fr.cause, c));
  const order = list.includes('auth') ? ['auth'].concat(list.filter((c) => c !== 'auth')) : list;
  const out = [];
  for (const c of order) { const a = c === 'auth' ? 'reauth' : c === 'missing' ? 'mapping' : 'retry'; if (!out.includes(a)) out.push(a); }
  return out;
}

/** One line of text and its tone for an activity item, in the screen's language.
 *  An order carries `link` (its label and admin URL) when the shop is known. */
export function describe(item, l = lang(), shop = '') {
  const t = STR[l] || STR.fr, n = Number(item.n) || 0;
  switch (item.kind) {
    case 'order': {
      const key = { done: 'orderDone', pending: 'orderPending', dead: 'orderDead', cancelled: 'orderCancelled' }[item.state] || 'orderPending';
      const label = String(item.name || item.ref || '');
      const out = { text: fill(t[key], { r: label }), tone: { done: 'ok', dead: 'bad', cancelled: 'neutral' }[item.state] || 'wait' };
      const href = orderLink(item, shop);
      return href && label ? { ...out, link: { label, href } } : out;
    }
    case 'push': {
      const key = { failed: 'pushFailed', pushed: 'pushed', drift: 'drift', gone: 'gone' }[item.state] || 'pushPending';
      const tone = { failed: 'bad', pushed: 'ok', drift: 'wait', gone: 'bad' }[item.state] || 'wait';
      return { text: fill(plural(t, key, n), { n }), tone };
    }
    case 'hook': return item.topic === 'refunds/create'
      ? { text: fill(plural(t, 'refund', n), { n }), tone: 'neutral' }
      : { text: fill(plural(t, 'stock', n), { n }), tone: 'neutral' };
    case 'sync': return { text: t.sync, tone: 'ok' };
    case 'connected': return { text: fill(t.connected, { shop: item.shop || '' }), tone: 'ok' };
    default: return null;
  }
}

/** « il y a 5 min » within a week, a short date beyond; Latin digits in Arabic too. */
export function when(ts, l = lang(), now = Date.now()) {
  const loc = l === 'ar' ? 'ar-MA-u-nu-latn' : l;
  const diff = Math.round((Number(ts) - now) / 1000), abs = Math.abs(diff);
  try {
    if (abs < 7 * 86400) {
      const rtf = new Intl.RelativeTimeFormat(loc, { numeric: 'auto', style: 'short' });
      if (abs < 60) return rtf.format(0, 'second');
      if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
      if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
      return rtf.format(Math.round(diff / 86400), 'day');
    }
    return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short' }).format(new Date(Number(ts)));
  } catch (_) { return new Date(Number(ts)).toLocaleDateString(); }
}

/** The exact moment, for the hover title: day, month, year and time, Latin digits in Arabic. */
export function fullTime(ts, l = lang()) {
  try { return new Intl.DateTimeFormat(l === 'ar' ? 'ar-MA-u-nu-latn' : l, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(Number(ts))); } catch (_) { return new Date(Number(ts)).toISOString(); }
}

const SHOWN = 8;
const FIXED = ['sync', 'connected'];

/** The collapsed card: the newest lines, the last sync and the connection always among them. */
export function collapsed(items, max = SHOWN) {
  const list = Array.isArray(items) ? items : [];
  const fixed = list.filter((x) => FIXED.includes(x.kind));
  const rest = list.filter((x) => !FIXED.includes(x.kind)).slice(0, Math.max(0, max - fixed.length));
  return rest.concat(fixed).sort((a, b) => Number(b.ts) - Number(a.ts));
}

/** Paints the activity card into `slot` (emptied first).
 *  opts.shop: the shop domain, for order links; opts.actions: { 'push:failed': {label, run} , ... }
 *  for the inline button on a line that needs a hand. */
export function paintActivity(slot, items, now = Date.now(), opts = {}) {
  if (!slot) return;
  const doc = slot.ownerDocument || document;
  if (!doc.querySelector('style[data-shp-activity-css]')) {
    const st = doc.createElement('style'); st.setAttribute('data-shp-activity-css', ''); st.textContent = CSS; doc.head.appendChild(st);
  }
  const l = lang(), t = STR[l], shop = opts.shop || '', actions = opts.actions || {};
  const all = (Array.isArray(items) ? items : []).map((x) => [x, describe(x, l, shop)]).filter(([, d]) => d);
  const issues = all.filter(([, d]) => d.tone === 'bad' || d.tone === 'wait');
  const state = { open: false, only: false };
  /* Each push line remembers whether its names are open, for this paint only. */
  const namesOpen = new Set();
  const card = doc.createElement('div'); card.className = 'shp-activity'; card.setAttribute('data-shp-activity', '');
  const head = doc.createElement('div'); head.className = 'shp-activity-top';
  const h = doc.createElement('div'); h.className = 'shp-activity-h'; h.textContent = t.title; head.appendChild(h);
  card.appendChild(head);
  const body = doc.createElement('div'); body.className = 'shp-activity-body'; card.appendChild(body);
  const foot = doc.createElement('div'); foot.className = 'shp-activity-foot';

  let pills = null;
  if (issues.length && all.length > 1) {
    pills = doc.createElement('div'); pills.className = 'shp-activity-pills'; pills.setAttribute('data-lens-demo', ''); pills.setAttribute('role', 'group'); pills.setAttribute('aria-label', t.filter);
    for (const [only, label] of [[false, t.all], [true, t.issues + ' · ' + issues.length]]) {
      const b = doc.createElement('button'); b.type = 'button'; b.setAttribute('data-lens-item', ''); b.setAttribute('data-shp-filter', only ? 'issues' : 'all');
      b.textContent = label;
      b.addEventListener('click', () => { state.only = only; draw(); });
      pills.appendChild(b);
    }
    head.appendChild(pills);
  }

  function row(x, d) {
    const li = doc.createElement('li'); li.setAttribute('data-tone', d.tone);
    const dot = doc.createElement('i'); dot.setAttribute('aria-hidden', 'true');
    const main = doc.createElement('div'); main.className = 'shp-activity-main';
    const span = doc.createElement('span');
    if (d.link && d.text.includes(d.link.label)) {
      const at = d.text.indexOf(d.link.label);
      const a = doc.createElement('a'); a.href = d.link.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.dir = 'ltr';
      a.textContent = d.link.label; a.title = t.openOrder;
      span.append(d.text.slice(0, at), a, d.text.slice(at + d.link.label.length));
    } else span.textContent = d.text;
    main.appendChild(span);
    /* Un envoi échoué dit pourquoi, sous son texte, avant la liste des noms. */
    if (x.kind === 'push' && x.state === 'failed') {
      /* Une cause par ligne : deux causes ne se lisent plus comme une seule phrase. */
      for (const why of causeLines(x, l)) { const c = doc.createElement('small'); c.className = 'shp-activity-cause'; c.textContent = why; main.appendChild(c); }
    }
    /* Each name isolated (bdi): Latin product names stay whole inside Arabic text. */
    if (x.kind === 'push' && namesOf(x).length) {
      const small = doc.createElement('small'); small.className = 'shp-activity-names';
      const isOpen = namesOpen.has(x);
      const shown = shownNames(x, isOpen);
      shown.forEach((name, i) => {
        const nm = doc.createElement('span'); nm.className = 'shp-activity-nm';
        const b = doc.createElement('bdi'); b.textContent = name; nm.appendChild(b);
        if (i < shown.length - 1) { nm.append(l === 'ar' ? '،' : ','); small.append(nm, ' '); } else small.append(nm);
      });
      const hidden = othersText(x, l), key = String(all.findIndex(([y]) => y === x));
      const toggle = () => {
        const b = doc.createElement('button'); b.type = 'button'; b.className = 'shp-activity-names-more';
        b.setAttribute('aria-expanded', String(isOpen)); b.setAttribute('data-shp-names', key);
        b.textContent = isOpen ? t.less : hidden;
        /* Le fil est redessiné : le focus revient sur le bouton de la même ligne. */
        b.addEventListener('click', () => {
          if (namesOpen.has(x)) namesOpen.delete(x); else namesOpen.add(x);
          draw();
          const again = body.querySelector('[data-shp-names="' + key + '"]'); if (again) again.focus();
        });
        return b;
      };
      /* Fermé : noms, « et 7 autres », puis ce qui n'est pas listé. Ouvert : tous
         les noms, ce qui n'est pas listé, puis « Réduire » en dernier. */
      const rest = unlistedText(x, l, !!hidden && !isOpen);
      if (hidden && !isOpen) small.append(' ', toggle());
      if (rest) small.append(' ' + rest);
      if (hidden && isOpen) small.append(' ·\u00a0', toggle());
      main.appendChild(small);
    }
    /* Une action peut dépendre de la ligne (un échec d'accès propose « Réautoriser »). */
    const pick = actions[x.kind + ':' + (x.state || '')];
    const acts = [].concat(typeof pick === 'function' ? pick(x) : pick).filter((act) => act && act.label && typeof act.run === 'function');
    /* Deux causes, deux sorties : chaque bouton qu'une phrase nomme est sur la ligne. */
    const wrap = acts.length > 1 ? doc.createElement('span') : main;
    if (acts.length > 1) { wrap.className = 'shp-activity-acts'; main.appendChild(wrap); }
    for (const act of acts) {
      const b = doc.createElement('button'); b.type = 'button'; b.className = 'shp-activity-act'; b.textContent = act.label;
      b.setAttribute('data-shp-act', x.kind + ':' + x.state);
      b.addEventListener('click', () => {
        b.disabled = true;
        Promise.resolve().then(() => act.run()).catch(() => {}).then(() => { b.disabled = false; });
      });
      wrap.appendChild(b);
    }
    const time = doc.createElement('time'); time.dateTime = new Date(Number(x.ts)).toISOString(); time.textContent = when(x.ts, l, now);
    time.title = fullTime(x.ts, l);
    li.append(dot, main, time);
    return li;
  }

  function draw() {
    body.textContent = ''; foot.textContent = '';
    if (pills) for (const b of pills.children) {
      const on = (b.getAttribute('data-shp-filter') === 'issues') === state.only;
      b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', String(on));
    }
    const pool = state.only ? issues : all;
    if (!all.length || !pool.length) {
      const p = doc.createElement('p'); p.textContent = all.length ? t.noIssues : t.empty; body.appendChild(p);
      return;
    }
    const keep = state.open || state.only ? pool : collapsed(pool.map(([x]) => x)).map((x) => pool.find(([y]) => y === x));
    const ol = doc.createElement('ol');
    for (const [x, d] of keep) ol.appendChild(row(x, d));
    body.appendChild(ol);
    if (!state.only && all.length > SHOWN) {
      const more = doc.createElement('button'); more.type = 'button'; more.className = 'shp-activity-more';
      more.setAttribute('aria-expanded', String(state.open));
      more.textContent = state.open ? t.less : fill(t.more, { n: all.length });
      more.addEventListener('click', () => { state.open = !state.open; draw(); });
      foot.appendChild(more); body.appendChild(foot);
    }
  }
  draw();
  slot.textContent = ''; slot.appendChild(card);
}
