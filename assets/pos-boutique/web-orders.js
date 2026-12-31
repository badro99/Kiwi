/* La caisse boutique et maison · les commandes de la boutique en ligne.
 *
 * Les commandes du site (Kiwi Commerce, functions/api/shop/orders.js) arrivent
 * en attente. C'est l'équipe du magasin qui les prépare et les expédie : elle
 * les voit donc ici, en tête de la page Livraisons, et un compteur sur le
 * bouton « Livraisons » l'avertit qu'une commande attend, où qu'elle soit
 * dans la caisse.
 *
 *   · Confirmer (après avoir appelé le client) : la commande devient une vente
 *     à livrer, comme depuis le tableau de bord (/api/shop/decide) ; elle
 *     apparaît aussitôt dans « En cours », prête pour Ozon.
 *   · Si Kiwi ne compte pas assez de pièces, la caisse le dit ; un second
 *     geste confirme quand même (la pièce est bien en boutique).
 *   · Refuser demande un motif, gardé dans l'historique.
 *
 * Rien n'est décidé par la tablette : le serveur vérifie la boutique, le
 * module et l'état de la commande, et une commande déjà traitée ailleurs
 * (tableau de bord, autre caisse) répond 409. */
const EVERY = 60 * 1000;
const PHRASES = {
  'Commandes en ligne': ['Online orders', 'طلبات المتجر الإلكتروني'],
  'À confirmer avec le client, puis à préparer.': ['Confirm with the customer, then prepare.', 'أكّد مع الزبون ثم حضّر الطلب.'],
  'Confirmer la livraison': ['Confirm delivery', 'تأكيد التوصيل'],
  'Confirmer quand même': ['Confirm anyway', 'تأكيد على أي حال'],
  'Refuser': ['Decline', 'رفض'],
  'Refuser la commande': ['Decline the order', 'رفض الطلب'],
  'Annuler': ['Cancel', 'إلغاء'],
  'Motif (facultatif)': ['Reason (optional)', 'السبب (اختياري)'],
  'Livraison': ['Delivery', 'التوصيل'],
  'Remise': ['Discount', 'خصم'],
  'À encaisser à la livraison': ['To collect on delivery', 'المبلغ عند التسليم'],
  'Commande confirmée': ['Order confirmed', 'تم تأكيد الطلب'],
  'Elle est dans « En cours », prête à partir.': ['It is in “Out”, ready to go.', 'إنه في «الجارية»، جاهز للإرسال.'],
  'Commande refusée': ['Order declined', 'تم رفض الطلب'],
  'Cette commande a déjà été traitée': ['This order was already handled', 'تمت معالجة هذا الطلب من قبل'],
  'Rien n’a été enregistré. Réessayez.': ['Nothing was recorded. Try again.', 'لم يُسجَّل شيء. أعد المحاولة.'],
  'Stock insuffisant': ['Not enough stock', 'المخزون غير كافٍ'],
  'en stock': ['in stock', 'في المخزون'],
  'demandé(s)': ['ordered', 'مطلوب'],
  'Confirmez seulement si la pièce est bien en boutique.': ['Confirm only if the piece really is in the shop.', 'أكّد فقط إذا كانت القطعة موجودة فعلًا في المحل.'],
  'pièce réservée pour une livraison': ['piece set aside for a delivery', 'قطعة محجوزة لتوصيل'],
  'Nouvelle commande en ligne': ['New online order', 'طلب جديد من المتجر الإلكتروني'],
  'Ouvrez Livraisons pour la confirmer.': ['Open Deliveries to confirm it.', 'افتح التوصيلات لتأكيده.'],
};
const tr = (s) => {
  const C = window.KiwiCaisseLang;
  let lang = 'fr';
  try { lang = (C && C.get && C.get()) || 'fr'; } catch (_) { lang = 'fr'; }
  const own = PHRASES[s];
  if (own && (lang === 'en' || lang === 'ar')) return own[lang === 'en' ? 0 : 1];
  return C && typeof C.tr === 'function' ? C.tr(s) : s;
};

/* Les styles, ajoutés à ceux de la page Livraisons (bqd-css), que la caisse
   maison recopie sous #pos-maison (pos-maison/delivery.js). */
export const WEB_ORDERS_CSS = [
  '#pos-boutique .bqw{border:1px solid rgba(217,154,43,.45);border-radius:14px;background:rgba(217,154,43,.08);padding:14px;display:flex;flex-direction:column;gap:10px;}',
  '#pos-boutique .bqw-h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;}',
  '#pos-boutique .bqw-h b{font-size:16px;font-weight:700;}',
  '#pos-boutique .bqw-h span{font-size:12.5px;color:var(--ink-3,#6F6C65);}',
  '#pos-boutique .bqw-o{border:1px solid var(--line,#E2DDD2);border-radius:12px;background:var(--paper-elev,#FFFDFA);padding:12px 14px;display:flex;flex-direction:column;gap:8px;}',
  '#pos-boutique .bqw-top{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:13px;color:var(--ink-3,#6F6C65);}',
  '#pos-boutique .bqw-top b{color:var(--ink,#0A0F0D);font-size:15px;font-variant-numeric:tabular-nums;}',
  '#pos-boutique .bqw-who{font-size:14px;line-height:1.45;}',
  '#pos-boutique .bqw-who b{font-size:15px;}',
  '#pos-boutique .bqw-who a{color:inherit;}',
  '#pos-boutique .bqw-l{display:flex;justify-content:space-between;gap:10px;font-size:14px;}',
  '#pos-boutique .bqw-ls{border-top:1px dashed var(--line,#E2DDD2);padding-top:8px;display:flex;flex-direction:column;gap:4px;}',
  '#pos-boutique .bqw-t{font-weight:700;}',
  '#pos-boutique .bqw-acts{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;align-items:center;}',
  '#pos-boutique .bqw-acts input{flex:1 1 200px;min-height:44px;padding:0 12px;border-radius:12px;border:1px solid var(--line,#E2DDD2);font:inherit;color:inherit;background:var(--k-surface-2,var(--paper,#F7F5F0));}',
  '#pos-boutique .bqw-warn{font-size:13px;color:var(--k-warning,#8A5A00);line-height:1.45;}',
].join('\n');

const st = { reserved: [], orders: [], enabled: false, slug: '', busy: '', decline: '', force: '', short: null };
const mad = (cents, d) => d.fmtMAD((Number(cents) || 0) / 100);

export async function webOrdersLoad(slug) {
  st.slug = slug || '';
  if (!slug || typeof fetch !== 'function') { st.orders = []; st.enabled = false; return st.orders; }
  try {
    const r = await fetch('/api/shop/orders?status=pending&merchant=' + encodeURIComponent(slug), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const j = r.ok ? await r.json() : null;
    st.enabled = !!(j && j.ok && j.enabled !== false);
    if (j) st.reserved = st.enabled && Array.isArray(j.reserved) ? j.reserved : [];
    st.orders = st.enabled && Array.isArray(j.orders) ? j.orders.filter((o) => o.status === 'pending') : [];
  } catch (_) { /* hors ligne : la liste d'avant reste affichée */ }
  return st.orders;
}

/* Ce que cette taille doit à une livraison confirmée (functions/api/_delivery-reserved.js) :
   { q, ref, say }. La caisse vend une famille de couleur, la commande nomme la teinte exacte. */
export function webReserved(pid, size, color) {
  const cat = window.KiwiBoutiqueCatalog;
  const family = (c) => { try { const v = (cat.listVariants(pid) || []).find((x) => String(x.colorId) === String(c)); return String(v ? cat.colorFamily(v) : c); } catch (_) { return String(c); } };
  const mine = st.reserved.filter((r) => r[0] === pid && String(r[1]) === String(size) && (!color || !r[2] || family(r[2]) === family(color)));
  return { q: mine.reduce((n, r) => n + (Number(r[3]) || 0), 0), ref: String((mine[0] || [])[4] || ''), say: tr('pièce réservée pour une livraison') };
}

export function webOrdersHtml(d) {
  if (!st.enabled || !st.orders.length) return '';
  const esc = d.esc;
  const card = (o) => {
    const c = o.customer || {};
    const lines = (o.lines || []).map((l) => '<div class="bqw-l"><span>' + esc(l.quantity) + ' × ' + esc(l.title) + (l.size && l.size !== 'TU' ? ' · ' + esc(l.size) : '') + (l.color ? ' · ' + esc(l.color) : '') + '</span><span>' + esc(mad(l.unitCents * l.quantity, d)) + '</span></div>').join('')
      + (o.discountCents ? '<div class="bqw-l"><span>' + esc(tr('Remise')) + '</span><span>−' + esc(mad(o.discountCents, d)) + '</span></div>' : '')
      + (o.deliveryCents ? '<div class="bqw-l"><span>' + esc(tr('Livraison')) + '</span><span>' + esc(mad(o.deliveryCents, d)) + '</span></div>' : '');
    const when = (() => { try { return new Date(o.createdTs).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } })();
    const busy = st.busy === o.id;
    let acts;
    if (st.decline === o.id) {
      acts = '<input data-bqw-reason maxlength="200" placeholder="' + esc(tr('Motif (facultatif)')) + '" aria-label="' + esc(tr('Motif (facultatif)')) + '">'
        + '<button type="button" class="bqd-btn" data-bqw-cancel>' + esc(tr('Annuler')) + '</button>'
        + '<button type="button" class="bqd-btn" data-bqw-decline-go="' + esc(o.id) + '"' + (busy ? ' disabled' : '') + '>' + esc(tr('Refuser la commande')) + '</button>';
    } else {
      const forcing = st.force === o.id;
      acts = '<button type="button" class="bqd-btn" data-bqw-decline="' + esc(o.id) + '"' + (busy ? ' disabled' : '') + '>' + esc(tr('Refuser')) + '</button>'
        + '<button type="button" class="bqd-btn go" data-bqw-confirm="' + esc(o.id) + '"' + (busy ? ' disabled' : '') + '>' + esc(tr(forcing ? 'Confirmer quand même' : 'Confirmer la livraison')) + '</button>';
    }
    const short = st.force === o.id && st.short ? '<div class="bqw-warn">' + esc(tr('Stock insuffisant')) + ' : '
      + st.short.map((s) => esc(s.title) + (s.size && s.size !== 'TU' ? ' · ' + esc(s.size) : '') + ' : ' + esc(s.inStock) + ' ' + esc(tr('en stock')) + ', ' + esc(s.wanted) + ' ' + esc(tr('demandé(s)'))).join(' ; ')
      + '. ' + esc(tr('Confirmez seulement si la pièce est bien en boutique.')) + '</div>' : '';
    const tel = String(c.phone || '').replace(/[^\d+]/g, '');
    return '<div class="bqw-o" data-bqw-id="' + esc(o.id) + '">'
      + '<div class="bqw-top"><b>' + esc(o.number) + '</b><span>' + esc(when) + '</span></div>'
      + '<div class="bqw-who"><b>' + esc(c.name) + '</b><br>' + (tel ? '<a href="tel:' + esc(tel) + '">' + esc(c.phone) + '</a>' : esc(c.phone || '')) + ' · ' + esc(c.city || '') + '<br>' + esc(c.address || '') + (c.note ? '<br><small>' + esc(c.note) + '</small>' : '') + '</div>'
      + '<div class="bqw-ls">' + lines + '<div class="bqw-l bqw-t"><span>' + esc(tr('À encaisser à la livraison')) + '</span><span>' + esc(mad(o.totalCents, d)) + '</span></div></div>'
      + short + '<div class="bqw-acts">' + acts + '</div></div>';
  };
  return '<section class="bqw" aria-label="' + esc(tr('Commandes en ligne')) + '"><div class="bqw-h"><b>' + esc(tr('Commandes en ligne')) + ' · ' + st.orders.length + '</b><span>'
    + esc(tr('À confirmer avec le client, puis à préparer.')) + '</span></div>' + st.orders.slice().sort((a, b) => a.createdTs - b.createdTs).map(card).join('') + '</section>';
}

async function decide(id, action, extra) {
  const r = await fetch('/api/shop/decide', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(Object.assign({ merchant: st.slug, id, action }, extra || {})),
  });
  const j = await r.json().catch(() => null);
  return { status: r.status, j: j || {} };
}

/* Un clic dans la page Livraisons. Rend true quand il était pour ce bloc.
   repaint() redessine le bloc, reload() recharge toute la page (la commande
   confirmée y entre dans « En cours »). */
export function webOrdersClick(target, d, repaint, reload) {
  const t = (sel) => target.closest && target.closest(sel);
  let b;
  if (t('[data-bqw-cancel]')) { st.decline = ''; repaint(); return true; }
  if ((b = t('[data-bqw-decline]'))) { st.decline = b.dataset.bqwDecline; st.force = ''; st.short = null; repaint(); return true; }
  if ((b = t('[data-bqw-decline-go]'))) {
    const id = b.dataset.bqwDeclineGo, box = b.closest('[data-bqw-id]');
    const reason = String(((box && box.querySelector('[data-bqw-reason]')) || {}).value || '').trim().slice(0, 200);
    act(id, 'decline', { reason }, d, repaint, reload);
    return true;
  }
  if ((b = t('[data-bqw-confirm]'))) {
    const id = b.dataset.bqwConfirm;
    act(id, 'confirm', st.force === id ? { force: true } : null, d, repaint, reload);
    return true;
  }
  return false;
}

async function act(id, action, extra, d, repaint, reload) {
  if (st.busy) return;
  st.busy = id; repaint();
  let out = null;
  try { out = await decide(id, action, extra); } catch (_) { out = null; }
  st.busy = '';
  if (out && out.status === 409 && out.j.error === 'short') {
    st.force = id; st.short = Array.isArray(out.j.short) ? out.j.short : []; repaint(); return;
  }
  st.force = ''; st.short = null; st.decline = '';
  if (out && out.status === 200 && out.j.ok) {
    d.toast(tr(action === 'confirm' ? 'Commande confirmée' : 'Commande refusée'), 4000, 'success', action === 'confirm' ? tr('Elle est dans « En cours », prête à partir.') : '');
  } else if (out && out.status === 409) {
    d.toast(tr('Cette commande a déjà été traitée'), 5000, 'warn');
  } else {
    d.toast(tr('Rien n’a été enregistré. Réessayez.'), 6000, 'warn');
    repaint(); return;
  }
  await webOrdersLoad(st.slug);
  paintBadges();
  reload();
}

/* Le compteur sur le bouton « Livraisons », relu chaque minute, où que soit
   la caisse. Une commande nouvelle fait aussi une notification. */
let watching = null, seen = null;
function paintBadges() {
  if (!watching) return;
  const n = st.enabled ? st.orders.length : 0;
  watching.root.querySelectorAll('[data-mz-view="livraisons"],[data-bq-view="livraisons"]').forEach((btn) => {
    let b = btn.querySelector('.kw-web-badge');
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('b'); b.className = 'kw-web-badge'; btn.appendChild(b); }
    b.textContent = String(n);
  });
}
function badgeCss() {
  if (document.getElementById('kw-web-badge-css')) return;
  const s = document.createElement('style');
  s.id = 'kw-web-badge-css';
  s.textContent = '.kw-web-badge{margin-inline-start:auto;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--warning,#D99A2B);color:var(--ink,#0A0F0D);font-size:11.5px;font-weight:700;display:inline-grid;place-items:center;font-variant-numeric:tabular-nums;}';
  document.head.appendChild(s);
}
export function webOrdersWatch(root, slugFn, demo, toast) {
  if (demo || !root || watching || typeof setInterval !== 'function') return;
  watching = { root, slugFn, toast };
  badgeCss();
  const tick = async () => {
    if (!root.isConnected) return;
    if (document.hidden) return;
    const slug = slugFn && slugFn();
    if (!slug) return;
    await webOrdersLoad(slug);
    const ids = new Set(st.orders.map((o) => o.id));
    if (seen && toast && [...ids].some((id) => !seen.has(id))) toast(tr('Nouvelle commande en ligne'), 8000, 'success', tr('Ouvrez Livraisons pour la confirmer.'));
    seen = ids;
    paintBadges();
  };
  setTimeout(tick, 4000);
  setInterval(tick, EVERY);
}
