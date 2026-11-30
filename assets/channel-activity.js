/* Shopify › « Activité récente » : le fil de ce que la synchronisation a fait,
 * servi par GET /api/shopify/status (functions/api/shopify/_activity.js).
 * Chargé à la demande par assets/channel-link.js (renderShopify). Pur affichage :
 * aucun appel réseau ici. tools/shopify-activity-view-test.mjs le tient. */

const STR = {
  fr: {
    title: 'Activité récente', empty: 'Rien pour l’instant. Les commandes Shopify et les envois de stock apparaîtront ici.',
    orderDone: 'Commande {r} · stock retiré dans Kiwi', orderPending: 'Commande {r} · stock en attente', orderDead: 'Commande {r} · à traiter à la main', orderCancelled: 'Commande {r} annulée',
    pushPending1: '1 variante à envoyer à Shopify', pushPending: '{n} variantes à envoyer à Shopify', pushFailed1: 'Envoi vers Shopify échoué · 1 variante', pushFailed: 'Envoi vers Shopify échoué · {n} variantes',
    stock1: 'Stock modifié dans Shopify', stock: 'Stock modifié dans Shopify · {n} fois', refund1: 'Remboursement reçu de Shopify', refund: '{n} remboursements reçus de Shopify',
    sync: 'Stock Kiwi synchronisé avec Shopify', connected: 'Boutique connectée · {shop}',
  },
  en: {
    title: 'Recent activity', empty: 'Nothing yet. Shopify orders and stock pushes will show here.',
    orderDone: 'Order {r} · stock taken in Kiwi', orderPending: 'Order {r} · stock pending', orderDead: 'Order {r} · needs a manual fix', orderCancelled: 'Order {r} cancelled',
    pushPending1: '1 variant waiting to go to Shopify', pushPending: '{n} variants waiting to go to Shopify', pushFailed1: 'Push to Shopify failed · 1 variant', pushFailed: 'Push to Shopify failed · {n} variants',
    stock1: 'Stock changed in Shopify', stock: 'Stock changed in Shopify · {n} times', refund1: 'Refund received from Shopify', refund: '{n} refunds received from Shopify',
    sync: 'Kiwi stock synced to Shopify', connected: 'Shop connected · {shop}',
  },
  ar: {
    title: 'النشاط الأخير', empty: 'لا شيء بعد. ستظهر هنا طلبات Shopify وإرسالات المخزون.',
    orderDone: 'الطلب {r} · خُصم المخزون في Kiwi', orderPending: 'الطلب {r} · المخزون في الانتظار', orderDead: 'الطلب {r} · يحتاج معالجة يدوية', orderCancelled: 'أُلغي الطلب {r}',
    pushPending1: 'متغير واحد في انتظار الإرسال إلى Shopify', pushPending: '{n} متغيرات في انتظار الإرسال إلى Shopify', pushFailed1: 'فشل الإرسال إلى Shopify · متغير واحد', pushFailed: 'فشل الإرسال إلى Shopify · {n} متغيرات',
    stock1: 'تغيّر المخزون في Shopify', stock: 'تغيّر المخزون في Shopify · {n} مرات', refund1: 'استرداد وارد من Shopify', refund: '{n} عمليات استرداد واردة من Shopify',
    sync: 'تمت مزامنة مخزون Kiwi مع Shopify', connected: 'تم ربط المتجر · {shop}',
  },
};

const CSS = `
.shp-activity { margin: 0; padding: 0; min-height: 0; border: 1px solid var(--n-200); border-radius: 12px; background: var(--paper-soft); overflow: hidden; }
.shp-activity .shp-activity-h { margin: 0; padding: 11px 14px; border-bottom: 1px solid var(--n-200); color: var(--n-500); font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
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
.shp-activity span { min-width: 0; color: var(--ink); font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
.shp-activity li[data-tone="bad"] span { color: #8f2f23; font-weight: 600; }
.shp-activity time { color: var(--n-500); font-size: 11.5px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.shp-activity p { margin: 0; padding: 14px; color: var(--n-500); font-size: 12.5px; line-height: 1.5; }
html[data-theme="dark"] .shp-activity li[data-tone="bad"] span { color: #f0a89e; }
`;

const lang = () => {
  try { const l = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || localStorage.getItem('kiwiLang') || 'fr'; return STR[l] ? l : 'fr'; } catch (_) { return 'fr'; }
};
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => (o[k] == null ? '' : String(o[k])));

/** One line of text and its tone for an activity item, in the screen's language. */
export function describe(item, l = lang()) {
  const t = STR[l] || STR.fr, n = Number(item.n) || 0, one = n === 1;
  switch (item.kind) {
    case 'order': {
      const key = { done: 'orderDone', pending: 'orderPending', dead: 'orderDead', cancelled: 'orderCancelled' }[item.state] || 'orderPending';
      return { text: fill(t[key], { r: item.ref || '' }), tone: { done: 'ok', dead: 'bad', cancelled: 'neutral' }[item.state] || 'wait' };
    }
    case 'push': return item.state === 'failed'
      ? { text: fill(one ? t.pushFailed1 : t.pushFailed, { n }), tone: 'bad' }
      : { text: fill(one ? t.pushPending1 : t.pushPending, { n }), tone: 'wait' };
    case 'hook': return item.topic === 'refunds/create'
      ? { text: fill(one ? t.refund1 : t.refund, { n }), tone: 'neutral' }
      : { text: fill(one ? t.stock1 : t.stock, { n }), tone: 'neutral' };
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

/** Paints the activity card into `slot` (emptied first). */
export function paintActivity(slot, items, now = Date.now()) {
  if (!slot) return;
  const doc = slot.ownerDocument || document;
  if (!doc.querySelector('style[data-shp-activity-css]')) {
    const st = doc.createElement('style'); st.setAttribute('data-shp-activity-css', ''); st.textContent = CSS; doc.head.appendChild(st);
  }
  const l = lang(), t = STR[l];
  const card = doc.createElement('div'); card.className = 'shp-activity'; card.setAttribute('data-shp-activity', '');
  const h = doc.createElement('div'); h.className = 'shp-activity-h'; h.textContent = t.title; card.appendChild(h);
  const rows = (Array.isArray(items) ? items : []).map((x) => [x, describe(x, l)]).filter(([, d]) => d);
  if (!rows.length) {
    const p = doc.createElement('p'); p.textContent = t.empty; card.appendChild(p);
  } else {
    const ol = doc.createElement('ol');
    for (const [x, d] of rows) {
      const li = doc.createElement('li'); li.setAttribute('data-tone', d.tone);
      const dot = doc.createElement('i'); dot.setAttribute('aria-hidden', 'true');
      const span = doc.createElement('span'); span.textContent = d.text;
      const time = doc.createElement('time'); time.dateTime = new Date(Number(x.ts)).toISOString(); time.textContent = when(x.ts, l, now);
      time.title = fullTime(x.ts, l);
      li.append(dot, span, time); ol.appendChild(li);
    }
    card.appendChild(ol);
  }
  slot.textContent = ''; slot.appendChild(card);
}
