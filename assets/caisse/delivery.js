/* Owner: caisse delivery mode (« Livraison »), spec
 * docs/specs/2026-11-24-plateformes-de-livraison.md.
 * Exposes classic global declarations named dlv* that the catalogue, the 2027
 * frame, the kitchen and the accounting parts call behind a typeof guard.
 * Requires caisse-app.js shared lexical state (mode, cart, kdsOrders,
 * vrapEditingNum, tenderInFlight) at call time, and window.KiwiDelivery
 * (assets/delivery.js, deferred). Nothing here runs at load but one
 * DOMContentLoaded hook that mounts the pill.
 *
 * LE GESTE : le caissier lit la commande sur la tablette Glovo, touche
 * « Livraison », choisit la plateforme, tape les plats. La carte est aux prix
 * de CETTE plateforme ; un plat qu'elle ne vend pas est grisé. Le numéro de la
 * plateforme est facultatif et rien ne bloque jamais. « Envoyer » part en
 * cuisine et range la vente comme réglée par la plateforme (méthode
 * `platform`, canal = la plateforme), jamais en espèces ni en carte. La
 * livraison maison garde les prix de la salle, ajoute ses frais, et se règle
 * comme une vente normale.
 *
 * Rien n'apparaît tant que le patron n'a pas allumé une option. */

let dlvCtx = null;        // { id, ref } : la commande de livraison en cours de saisie
let dlvPayLabel = null;   // le libellé livré de « Encaisser », rendu en sortant
let dlvSending = false;
let dlvRebrand = false;   // la marque se change sur la commande en cours, au lieu d'en ouvrir une
let dlvCashPay = false;   // le livreur de la plateforme a payé en espèces : la vente entre au tiroir

const DLV_T = {
  pill: { fr: 'Livraison', en: 'Delivery', ar: 'توصيل' },
  pick: { fr: 'Quelle livraison ?', en: 'Which delivery?', ar: 'أي توصيل؟' },
  brand: { fr: 'Quelle marque ?', en: 'Which brand?', ar: 'أي علامة؟' },
  rebrand: { fr: 'Changer la marque, {n}', en: 'Change the brand, {n}', ar: 'تغيير العلامة، {n}' },
  cancel: { fr: 'Annuler', en: 'Cancel', ar: 'إلغاء' },
  ref: { fr: 'N° {n} (facultatif)', en: '{n} no. (optional)', ar: 'رقم {n} (اختياري)' },
  dup: { fr: 'Déjà saisie à {t} · #{n}', en: 'Already entered at {t} · #{n}', ar: 'سبق إدخالها على {t} · #{n}' },
  off: { fr: 'Pas vendu sur {n}', en: 'Not sold on {n}', ar: 'غير معروض على {n}' },
  send: { fr: 'Envoyer · {n}', en: 'Send · {n}', ar: 'إرسال · {n}' },
  fee: { fr: 'Frais de livraison', en: 'Delivery fee', ar: 'رسوم التوصيل' },
  feeLess: { fr: 'Baisser les frais de {n}', en: 'Lower the fee by {n}', ar: 'خفض الرسوم بـ {n}' },
  feeMore: { fr: 'Augmenter les frais de {n}', en: 'Raise the fee by {n}', ar: 'رفع الرسوم بـ {n}' },
  leave: { fr: 'Quitter la livraison', en: 'Leave delivery', ar: 'الخروج من التوصيل' },
  sent: { fr: '{n} · commande {o}envoyée en cuisine', en: '{n} · order {o}sent to the kitchen', ar: '{n} · أُرسل الطلب {o}إلى المطبخ' },
  noPrice: { fr: 'Aucun plat n’a encore de prix {n}. Ils se règlent dans le tableau de bord : Menu › Livraison.', en: 'No dish has a {n} price yet. Set them in the dashboard: Menu › Delivery.', ar: 'لا يوجد أي طبق بسعر {n} بعد. تُضبط الأسعار في لوحة القيادة: القائمة › التوصيل.' },
  check: { fr: 'Encaissement à vérifier dans le journal avant de réessayer', en: 'Check the journal before trying again', ar: 'تحقق من السجل قبل إعادة المحاولة' },
  handover: { fr: 'Remis au livreur', en: 'Handed to rider', ar: 'سُلّم للسائق' },
  platform: { fr: 'Plateforme', en: 'Platform', ar: 'منصة' },
  how: { fr: 'Comment est réglée la commande ?', en: 'How is the order paid?', ar: 'كيف دُفع الطلب؟' },
  paidBy: { fr: 'Payée par {n}', en: 'Paid by {n}', ar: 'دفعت {n}' },
  cash: { fr: 'Espèces', en: 'Cash', ar: 'نقدًا' },
  cashIn: { fr: 'dans le tiroir', en: 'in the drawer', ar: 'في الدرج' },
  sentCash: { fr: '{n} · espèces au tiroir, commande {o}envoyée en cuisine', en: '{n} · cash in the drawer, order {o}sent to the kitchen', ar: '{n} · نقدًا في الدرج، أُرسل الطلب {o}إلى المطبخ' },
};
function dlvLang() {
  try { const l = window.KiwiCaisseLang ? window.KiwiCaisseLang.get() : localStorage.getItem('kiwiCaisseLang'); return l === 'en' || l === 'ar' ? l : 'fr'; } catch (_) { return 'fr'; }
}
function dlvT(key, vars) {
  const o = DLV_T[key] || {};
  let s = o[dlvLang()] || o.fr || key;
  Object.keys(vars || {}).forEach((k) => { s = s.split('{' + k + '}').join(String(vars[k])); });
  return s;
}
const dlvEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dlvApi = () => window.KiwiDelivery || null;

/* ── où en est-on ── */
function dlvOn() { const D = dlvApi(); try { return !!(D && D.enabled()); } catch (_) { return false; } }
/* Une commande de livraison rouverte depuis le tableau (pour l'encaisser ou y
   ajouter un plat) reste une commande de livraison : ses prix et son canal la
   suivent sans que le caissier ait à re-choisir la plateforme. */
function dlvOpenOrder() {
  if (typeof mode === 'undefined' || mode !== 'vrap' || vrapEditingNum == null) return null;
  const o = kdsOrders.find((x) => x && x.num === vrapEditingNum);
  return o && o.delivery && o.delivery.id ? o.delivery : null;
}
function dlvCur() {
  if (typeof mode === 'undefined' || mode !== 'vrap') return null;
  return dlvOpenOrder() || dlvCtx;
}
const dlvIsHouse = (c) => !!c && c.id === 'livraison';
function dlvIsPlatform() { const c = dlvCur(); return !!c && !dlvIsHouse(c); }
function dlvName(id) { const D = dlvApi(); return (D && D.labelOf(id)) || id; }
/* « Glovo · Smashlab » : la plateforme, puis la marque choisie. */
function dlvHead(c) { return [dlvName(c.id), c.brand].filter(Boolean).join(' · '); }

/* ── la carte de la marque (Jon's Burgers, 1 janv. 2027) ──
   Blue Tacos ouvre les tacos, Smashlab ses burgers ; ce qui n'est à personne (boissons, jus) reste sous toutes.
   Rien à trier : null. */
function dlvMine() { const c = dlvCur(), D = dlvApi(); return c && c.brand && D && D.brandMenu ? D.brandMenu(c.brand) : null; }
/* Les pastilles suivent la marque, et reviennent entières en sortant. */
let dlvMenuOf = '';
function dlvMenuSync() {
  const f = dlvMine(), key = f ? catOrder.filter((c) => c !== 'all' && f(c)).join('|') + '|' : '';
  if (key === dlvMenuOf) return;
  dlvMenuOf = key;
  if (f && activeCat !== 'all' && !f(activeCat)) { activeCat = 'all'; activeSub = null; }
  renderCatPills(); renderMenu();
}

/* ── les prix ── */
function dlvPriceFor(m) {
  const c = dlvCur(), D = dlvApi();
  if (!m || !c || dlvIsHouse(c)) return m ? m.price : null;
  return D ? D.priceOf(m.id, c.id) : null;
}
/* La carte affichée : à la plateforme, chaque plat à SON prix ; sans prix, il
   reste visible mais grisé (le caissier voit qu'il existe et qu'il n'est pas
   vendu là). La salle et la livraison maison ne changent rien. */
function dlvList(list) {
  const c = dlvCur();
  if (!c || dlvIsHouse(c) || !Array.isArray(list)) return list;
  return list.map((m) => {
    const p = dlvPriceFor(m);
    return p == null ? Object.assign({}, m, { dlvOff: true }) : Object.assign({}, m, { price: p });
  });
}
/* « Pas sur Glovo » sur la tuile grisée du kit 2027 (sinon il dirait « Épuisé »). */
function dlvOffLabel() { const c = dlvCur(); return c ? dlvT('off', { n: dlvName(c.id) }) : ''; }
/* L'article qui entre dans la note : au prix de la plateforme, ou refusé avec
   un mot si elle ne le vend pas. */
function dlvItem(m) {
  const c = dlvCur();
  if (!m || !c || dlvIsHouse(c)) return m;
  const p = dlvPriceFor(m);
  if (p == null) { toast(dlvT('off', { n: dlvName(c.id) })); return null; }
  return Object.assign({}, m, { price: p });
}
/* Les suppléments (lait d'avoine, double fromage) : le prix plateforme quand le
   patron en a mis un, sinon celui de la salle. */
function dlvGroups(groups) {
  const c = dlvCur(), D = dlvApi();
  if (!c || dlvIsHouse(c) || !D || !Array.isArray(groups)) return groups;
  return groups.map((g) => Object.assign({}, g, {
    choices: (g.choices || []).map((ch) => {
      const p = D.choicePriceOf(ch.id, c.id);
      return p == null ? ch : Object.assign({}, ch, { price: p });
    }),
  }));
}
/* Les suppléments d'une formule (« Crema di Fromaggi +15 ») : le prix que le
   patron a mis pour cette plateforme dans Menu › Livraison › Formules, sinon
   celui de la salle. */
function dlvSlots(item, slots) {
  const c = dlvCur(), D = dlvApi();
  if (!item || !c || dlvIsHouse(c) || !D || !D.formulaExtraOf || !Array.isArray(slots)) return slots;
  return slots.map((s) => Object.assign({}, s, {
    choices: (s.choices || []).map((ch) => {
      const p = D.formulaExtraOf(item.id, s.id, ch.itemId, c.id);
      return p == null ? ch : Object.assign({}, ch, { extra: p });
    }),
  }));
}
/* Une promotion de la carte vise la salle : elle ne s'applique pas au prix
   d'une plateforme, qui a déjà sa propre logique. */
function dlvNoPromo() { return dlvIsPlatform(); }

/* ── ce qui voyage avec la commande ── */
function dlvTag() {
  if (!dlvCtx || typeof mode === 'undefined' || mode !== 'vrap') return undefined;
  const tag = { id: dlvCtx.id, ref: String(dlvCtx.ref || '').slice(0, 16), name: dlvName(dlvCtx.id) };
  if (dlvCtx.brand) tag.brand = dlvCtx.brand;
  if (dlvIsHouse(dlvCtx)) {
    const fee = (cart || []).filter((l) => l && l.kind === 'fee').reduce((s, l) => s + (+l.price || 0) * (+l.qty || 0), 0);
    if (fee > 0) tag.fee = Math.round(fee * 100) / 100;
  }
  return tag;
}
/* Les frais de livraison ne partent pas en cuisine. */
function dlvKitchenLine(l) { return !l || l.kind !== 'fee'; }
/* Une commande maison rouverte retrouve sa ligne de frais (le bon de cuisine ne
   l'avait pas emportée). */
function dlvFeeLines(o) {
  const d = o && o.delivery, fee = d && +d.fee;
  if (!d || !(fee > 0)) return [];
  const base = Array.isArray(o.billItems) && o.billItems.length ? o.billItems : (o.items || []);
  const have = base.some((i) => i && i.kind === 'fee');
  return have ? [] : [{ n: dlvT('fee'), p: fee, q: 1, kind: 'fee' }];
}
/* Une commande maison modifiée puis enregistrée : les frais retournent sur la
   commande, jamais parmi les plats. Sans poste de cuisine, leur ligne arrêtait
   l'écran de toute la cuisine. Rend les plats seuls. */
function dlvKeepFees(o, items) {
  if (!o || !o.delivery) return items;
  const fee = items.reduce((sum, i) => sum + (dlvKitchenLine(i) ? 0 : (+i.p || 0) * (+i.q || 0)), 0);
  if (fee !== (+o.delivery.fee || 0)) o.delivery = Object.assign({}, o.delivery, { fee });
  return items.filter(dlvKitchenLine);
}
function dlvMethod(method) { return dlvIsPlatform() && !dlvCashPay ? 'platform' : method; }
/* La vente : son canal est l'option (« glovo », « livraison »), son libellé dit
   la plateforme et son numéro, comme la tablette du livreur. */
function dlvSaleTag(entry, order) {
  if (typeof counterSaleTag === 'function') counterSaleTag(entry, order);   /* sur place au comptoir (counter-flow.js) */
  const d = (order && order.delivery) || dlvTag();
  if (!entry || !d || !/^[a-z]{2,24}$/.test(String(d.id || ''))) return;
  entry.channel = d.id;
  entry.delivery = { id: d.id, ref: String(d.ref || ''), ...(d.brand ? { brand: d.brand } : {}) };
  const head = [d.name || dlvName(d.id), d.brand, d.ref].filter(Boolean).join(' ');
  entry.label = (head + (entry.ref ? ' #' + entry.ref : '')).slice(0, 80);
}
/* Le Z imprimé nomme chaque plateforme, y compris celles que le patron a
   ajoutées (« pfjahez » → « Jahez »). */
function dlvMethodLabels() {
  const D = dlvApi(), out = {};
  try { (D ? D.platforms() : []).forEach((p) => { out[p.id] = p.name; }); } catch (_) {}
  return out;
}
function dlvLabel(e) { return e && e.delivery ? dlvName(e.delivery.id) : dlvT('platform'); }
/* « GLOVO · A3F9 » en tête du bon de cuisine, là où la salle écrit sa table. */
function dlvTicketHead(order) {
  const d = order && order.delivery;
  if (!d) return '';
  return [String(d.name || dlvName(d.id)).toUpperCase(), d.ref].filter(Boolean).join(' · ');
}
function dlvBadge(o) {
  const d = o && o.delivery, D = dlvApi();
  if (!d) return '';
  if (D) { D.ensureCSS(); return ' ' + D.badgeHTML(d.id, d.ref, 20, d.brand); }
  return ' <span class="kdl-badge"><b>' + dlvEsc(d.name || d.id) + '</b>' + (d.ref ? ' ' + dlvEsc(d.ref) : '') + '</span>';
}
const DLV_LOGOS = { glovo: 1, kooul: 1, yassir: 1 };
function dlvSource(o) {
  const d = o.delivery;
  return { kind: 'delivery', label: [d.name || dlvName(d.id), d.brand, d.ref].filter(Boolean).join(' '),
    logo: DLV_LOGOS[d.id] ? 'assets/brands/delivery/' + d.id + '.png' : '' };
}
function dlvHandoverLabel(o) { return o && o.delivery ? dlvT('handover') : 'Remettre au client'; }

/* ── entrer, sortir ── */
function dlvStart(id, brand) {
  const D = dlvApi(), opt = D && D.option(id);
  if (!opt) return;
  if (typeof isFeatureOff === 'function' && isFeatureOff('vrap')) return;
  /* Le chemin livré vers « À emporter » (il ferme ce qui doit l'être et garde
     une commande de table en cours) : on ne réinvente pas la transition. */
  const typing = mode === 'vrap' && vrapView === 'builder';
  if (mode !== 'vrap') { const v = document.querySelector('.mode-pill[data-mode="vrap"]'); if (v) v.click(); }
  if (mode !== 'vrap') return;
  /* Une commande laissée au tableau y reste ; ce qu'on tapait à l'instant se reprend d'un geste, une commande ouverte garde ses ajouts. */
  if (!typing && typeof takeawayPark === 'function') takeawayPark(); else if (typeof saveVrapEdits === 'function') saveVrapEdits();
  const was = typeof takeawayCopy === 'function' ? takeawayCopy() : null;
  currentOrder().setEditing(null);
  dlvCtx = null;
  clearCart();
  dlvCtx = { id, ref: '', ...(brand ? { brand } : {}) };
  setVrapView('builder');
  if (opt.kind === 'house' && opt.fee > 0) {
    currentOrder().append(cart, { uid: newLineUid(), id: 'dlv-fee', kind: 'fee', name: dlvT('fee'), price: opt.fee, qty: 1, note: '', opts: [], optSig: '' });
  }
  dlvRepaint();
  /* Le numéro de la plateforme prend le curseur ; les frais maison attendent qu'on les touche. */
  const input = document.querySelector('.kdl-band input:not(.kdl-fee-in)');
  if (input && !window.matchMedia('(pointer: coarse)').matches) input.focus();
  if (was) takeawayWiped(was);
}
/* `quiet` : appelé par le retour au tableau (après l'envoi ou la flèche
   retour) ; la note a déjà été vidée ou rangée par son propre chemin. Des plats
   encore tapés gardent leur plateforme : la commande attend au tableau. */
function dlvEnd(quiet) {
  if (quiet && (!dlvCtx || (vrapEditingNum == null && (cart || []).length))) { dlvPaint(); return; }
  const had = !!dlvCtx, typed = !quiet && had && vrapEditingNum == null, was = typed && typeof takeawayCopy === 'function' ? takeawayCopy() : null;
  dlvCtx = null;
  if (typed) clearCart();
  if (!quiet && had) setVrapView('board');
  dlvRepaint();
  if (was) takeawayWiped(was);
}
function dlvRepaint() {
  try { dlvMenuSync(); } catch (_) {}
  try { renderMenu(); } catch (_) {}
  try { renderCart(); } catch (_) {}
  dlvPaint();
  try { if (typeof tillKitPaint === 'function') tillKitPaint(); } catch (_) {}
}

/* ── envoyer : la plateforme a encaissé, ou le livreur a payé en espèces ──
   Quand le patron a coché « Le livreur paie aussi en espèces » (Menu ›
   Livraison), la caisse demande d'abord comment la commande est réglée.
   « Espèces » : une vente en espèces au nom de la plateforme, le tiroir
   s'ouvre, l'argent est au Z et au chiffre du jour. */
async function dlvSend(pay) {
  const c = dlvCur();
  if (!c || dlvIsHouse(c) || tenderInFlight || dlvSending) return;
  if (!(cart || []).some((l) => l && l.qty > 0 && l.kind !== 'fee')) return;
  const P = window.KiwiDelivery && window.KiwiDelivery.pay;   /* KiwiDeliveryPay, through the global the till already reads */
  if (!pay && P && P.cashOn && P.cashOn(c.id)) { dlvAskPay(c); return; }
  const name = dlvName(c.id), cash = pay === 'cash';
  dlvSending = true;
  tenderInFlight = true;
  dlvCashPay = cash;
  let settled;
  try { settled = await finalizeTender(cash ? 'cash' : 'platform'); }
  catch (_) { tenderInFlight = false; dlvSending = false; dlvCashPay = false; toast(dlvT('check')); return; }
  tenderInFlight = false;
  dlvSending = false;
  dlvCashPay = false;
  if (settled === 'complete') {
    if (cash) { try { if (typeof openCashDrawer === 'function') openCashDrawer(); } catch (_) {} }
    const sale = journal.find((s) => s && s.id === lastSaleId);
    toast(dlvT(cash ? 'sentCash' : 'sent', { n: name, o: sale && sale.ref ? '#' + sale.ref + ' ' : '' }));
  }
  dlvRepaint();
}
/* La livraison maison envoyée avant d'être payée : le livreur part avec l'addition,
   frais compris (Jon's Burgers, 31 déc. 2026). Le reçu, lui, sort à l'encaissement.
   Une plateforme n'imprime que le bon de cuisine. Appelé avant que la note se vide. */
function dlvBillPaper(order) {
  const c = dlvCur(), HW = window.KiwiHardware;
  if (!order || order.paid || !dlvIsHouse(c) || splitPaidCount(currentVrapSplit()) > 0) return;
  const lines = currentSaleLines(), total = currentTotal(), say = (k) => toast((window.KiwiCaisseLang || { tr: (s) => s }).tr(k), 4000, 'warn');
  if (!lines.length || !(total > 0)) return;
  if (HW && HW.printerReady && !HW.printerReady()) { say('Ticket non imprimé · aucune imprimante'); return; }
  const failed = () => say('Impression échouée · vérifiez l\'imprimante');
  whenNumbered(order, (no) => import(new URL('assets/receipt-prebill.js?v=4', document.baseURI).href)
    .then((m) => m.printPreBill({ lines, total, opts: {}, label: dlvName(c.id) + ' #' + no, how: { thermalOnly: true } }))
    .then((r) => { if (!r || !r.ok) failed(); }, failed));
}
const DLV_CASH = '<svg viewBox="0 -960 960 960" width="40" height="40" fill="currentColor" aria-hidden="true"><path d="M560-440q-50 0-85-35t-35-85q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35ZM280-320q-33 0-56.5-23.5T200-400v-320q0-33 23.5-56.5T280-800h560q33 0 56.5 23.5T920-720v320q0 33-23.5 56.5T840-320H280Zm80-80h400q0-33 23.5-56.5T840-480v-160q-33 0-56.5-23.5T760-720H360q0 33-23.5 56.5T280-640v160q33 0 56.5 23.5T360-400Zm440 240H120q-33 0-56.5-23.5T40-240v-440h80v440h680v80ZM280-400v-320 320Z"/></svg>';
function dlvAskPay(c) {
  const D = dlvApi(), name = dlvName(c.id), v = dlvVeilEl();
  if (D && D.ensureCSS) D.ensureCSS();
  v.innerHTML = '<div class="cloture-card kdl-pick-card"><div class="clo-title">' + dlvEsc(dlvT('how')) + '</div>'
    + '<div class="kdl-pick">'
    + '<button type="button" class="kdl-pick-btn" data-kdl-paid="platform">' + (D ? D.logoHTML(c.id, 40) : '') + '<span>' + dlvEsc(dlvT('paidBy', { n: name })) + '</span></button>'
    + '<button type="button" class="kdl-pick-btn" data-kdl-paid="cash">' + DLV_CASH + '<span>' + dlvEsc(dlvT('cash')) + '</span><small>' + dlvEsc(dlvT('cashIn')) + '</small></button>'
    + '</div><div class="clo-foot"><button type="button" data-kdl-cancel>' + dlvEsc(dlvT('cancel')) + '</button></div></div>';
  v.classList.add('is-open');
}
/* Le bouton « Encaisser » livré (et la carte) devient « Envoyer · Glovo » sur
   une commande de plateforme : on l'intercepte avant son propre écouteur. */
document.addEventListener('click', (e) => {
  const t = e.target && e.target.closest && e.target.closest('#pay-charge, #pay-card');
  if (!t || !dlvIsPlatform()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  dlvSend();
}, true);
/* L'addition du kit 2027 sur une commande de plateforme : son grand bouton dit « Envoyer · Glovo »,
   sans « Diviser » ni « Remise » (ce n'est pas la caisse qui encaisse). « Envoyer en cuisine »
   reste quand le livreur peut payer en espèces : la commande part, elle se règle à son arrivée. */
function dlvBill() {
  const c = dlvCur(), P = window.KiwiDelivery && window.KiwiDelivery.pay;
  if (!c || dlvIsHouse(c)) return null;
  const bill = { payLabel: dlvT('send', { n: dlvName(c.id) }) };
  if (!(P && P.cashOn && P.cashOn(c.id))) bill.sendLabel = '';
  return bill;
}
/* Le titre de la page : « Livraison · Glovo », pas « À emporter · vente au comptoir ». Une commande rouverte garde le sien. */
function dlvTitle() {
  const c = vrapView === 'builder' && !dlvOpenOrder() && dlvCur();
  const el = c && document.querySelector('.main-head[data-mode-section="vrap"] .main-title');
  if (!el) return;
  const words = dlvIsHouse(c) ? [dlvName(c.id), ''] : [dlvT('pill'), '· ' + dlvHead(c)];
  if (el.textContent !== words.join('')) el.innerHTML = dlvEsc(words[0]) + (words[1] ? '<em>' + dlvEsc(words[1]) + '</em>' : '');
}
/* Le kit 2027 : son « Encaisser » passe par ici. Vrai = c'est réglé. */
function dlvPay() {
  if (!dlvIsPlatform()) return false;
  dlvSend();
  return true;
}

/* ── le choix de la plateforme ── */
let dlvVeil = null;
function dlvVeilEl() {
  if (dlvVeil) return dlvVeil;
  dlvVeil = document.createElement('div');
  dlvVeil.className = 'cloture-veil kdl-veil';
  dlvVeil.setAttribute('role', 'dialog');
  dlvVeil.setAttribute('aria-modal', 'true');
  document.body.appendChild(dlvVeil);
  dlvVeil.addEventListener('click', (e) => {
    const b = e.target.closest('[data-kdl-pick]'), paid = e.target.closest('[data-kdl-paid]');
    if (b) { dlvChoose(b.getAttribute('data-kdl-pick')); return; }
    const brand = e.target.closest('[data-kdl-brand]');
    if (brand) { dlvVeil.classList.remove('is-open'); dlvBranded(brand.getAttribute('data-p'), brand.getAttribute('data-kdl-brand')); return; }
    if (paid) { dlvVeil.classList.remove('is-open'); dlvSend(paid.getAttribute('data-kdl-paid')); return; }
    if (e.target === dlvVeil || e.target.closest('[data-kdl-cancel]')) dlvVeil.classList.remove('is-open');
  });
  return dlvVeil;
}
/* Une cuisine, plusieurs marques (Jon's Burgers, 1 janv. 2027) : la plateforme, puis la marque, puis la carte. Une
   seule marque, ou aucune : rien à demander. La livraison maison n'en a pas. */
function dlvChoose(id) {
  const D = dlvApi(), names = id !== 'livraison' && D && D.brands ? D.brands() : [];
  if (names.length < 2) { if (dlvVeil) dlvVeil.classList.remove('is-open'); dlvStart(id, names[0]); return; }
  dlvAskBrand(id, names);
}
function dlvAskBrand(id, names) {
  const D = dlvApi(), v = dlvVeilEl(), pics = names.some((n) => D.brandLogoHTML(n, 52));   /* un logo sur l'une : une lettre sur les autres */
  D.ensureCSS();
  v.innerHTML = '<div class="cloture-card kdl-pick-card"><div class="clo-title kdl-brand-t">' + D.logoHTML(id, 32) + '<span>' + dlvEsc(dlvT('brand')) + '</span></div>'
    + '<div class="kdl-pick kdl-pick-b' + (names.length % 3 ? ' two' : '') + '">' + names.map((n) => '<button type="button" class="kdl-pick-btn" data-p="' + dlvEsc(id) + '" data-kdl-brand="' + dlvEsc(n) + '">' + D.brandLogoHTML(n, 52, pics) + '<bdi>' + dlvEsc(n) + '</bdi></button>').join('') + '</div>'
    + '<div class="clo-foot"><button type="button" data-kdl-cancel>' + dlvEsc(dlvT('cancel')) + '</button></div></div>';
  v.classList.add('is-open');
}
/* Changer de marque en cours de saisie garde les plats et le numéro. */
function dlvBranded(id, name) {
  if (!dlvCtx || dlvCtx.id !== id || !dlvRebrand) { dlvStart(id, name); return; }
  dlvCtx.brand = name;
  dlvRepaint();
}
function dlvOpen() {
  const D = dlvApi();
  if (!D || !dlvOn()) return;
  const opts = D.options();
  dlvRebrand = false;
  if (opts.length === 1) { dlvChoose(opts[0].id); return; }
  dlvVeilEl();
  D.ensureCSS();
  dlvVeil.innerHTML = '<div class="cloture-card kdl-pick-card"><div class="clo-title">' + dlvEsc(dlvT('pick')) + '</div>'
    + '<div class="kdl-pick">' + opts.map((o) => '<button type="button" class="kdl-pick-btn" data-kdl-pick="' + dlvEsc(o.id) + '">'
      + D.logoHTML(o.id, 40) + '<span>' + dlvEsc(o.name) + '</span>'
      + (o.kind === 'house' && o.fee ? '<small class="mono">+' + dlvEsc(fmtMAD(o.fee)) + '</small>' : '') + '</button>').join('') + '</div>'
    + '<div class="clo-foot"><button type="button" data-kdl-cancel>' + dlvEsc(dlvT('cancel')) + '</button></div></div>';
  dlvVeil.classList.add('is-open');
}

/* ── ce qui se voit : la pastille, le bandeau, le bouton ── */
function dlvCSS() {
  if (document.getElementById('kdl-till-css')) return;
  const s = document.createElement('style');
  s.id = 'kdl-till-css';
  s.textContent = '.kdl-band{display:flex;align-items:center;gap:10px;margin:0 0 10px;padding:8px 10px 8px 12px;border:1px solid var(--k-line,var(--line,rgba(0,0,0,.12)));border-inline-start:5px solid var(--kdl-c,#0B6E4F);border-radius:12px;background:var(--k-surface-1,var(--paper,#F7F5F0))}'
    + '.kdl-band-name{font-weight:600;font-size:15px;white-space:nowrap}'
    + '.kdl-band-brand{display:flex;align-items:center;gap:8px;flex:none;max-width:14em;height:44px;margin:-4px 0;padding:0 14px;border:0;border-radius:10px;background:color-mix(in srgb,currentColor 9%,transparent);color:inherit;font:inherit;font-weight:600;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;touch-action:manipulation}'
    + '.kdl-pick-b.two{grid-template-columns:repeat(2,minmax(0,1fr))}.kdl-brand-t{display:flex;align-items:center;gap:12px}.kdl-pick-b .kdl-pick-btn{justify-content:center;min-height:84px;font-size:17px;overflow-wrap:anywhere;text-align:center}'
    + '.kdl-band input{flex:1;min-width:0;height:36px;padding:0 10px;border:1px solid var(--k-line,var(--line,rgba(0,0,0,.15)));border-radius:8px;background:transparent;color:inherit;font:inherit;font-family:"JetBrains Mono",ui-monospace,monospace;text-transform:uppercase}'
    + '.kdl-band input::placeholder{text-transform:none;font-family:inherit;opacity:.6}'
    + '.kdl-fee{flex:1;display:flex;align-items:center;justify-content:flex-end;gap:12px;min-width:0}'
    + '.kdl-fee-l{font-size:13px;color:var(--k-ink-2,#5b635f);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.kdl-fee-ctl{flex:none;display:flex;align-items:center;height:44px;padding:3px;border:1px solid var(--k-line,var(--line,rgba(0,0,0,.14)));border-radius:13px;background:var(--k-surface-0,var(--surface,#fff))}'
    + '.kdl-fee-b{width:38px;height:38px;display:grid;place-items:center;border:0;border-radius:10px;background:transparent;color:inherit;cursor:pointer;touch-action:manipulation;transition:background .14s ease,transform .1s ease}'
    + '.kdl-fee-b:hover{background:color-mix(in srgb,currentColor 7%,transparent)}.kdl-fee-b:active{transform:scale(.92);background:color-mix(in srgb,currentColor 11%,transparent)}'
    + '.kdl-fee-b:disabled{opacity:.3;cursor:default;transform:none;background:transparent}.kdl-fee-b svg{width:20px;height:20px}.kdl-fee-b:focus-visible{outline:2px solid var(--kdl-c,#0B6E4F);outline-offset:-2px}'
    + '.kdl-fee-v{display:flex;align-items:baseline;justify-content:center;gap:4px;min-width:84px;padding:0 4px}'
    + '.kdl-band .kdl-fee-in{flex:none;width:3.6ch;min-width:0;height:36px;padding:0;border:0;border-radius:0;outline:0;background:transparent;color:inherit;text-align:end;text-transform:none;font:600 17px/36px "JetBrains Mono",ui-monospace,monospace;font-variant-numeric:tabular-nums}'
    + '.kdl-fee-v{border-radius:8px;cursor:text;transition:background .14s ease}.kdl-fee-v:hover{background:color-mix(in srgb,currentColor 5%,transparent)}'
    + '.kdl-fee-u{font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--k-ink-2,#5b635f)}'
    + '.kdl-fee-v:focus-within{box-shadow:0 0 0 2px color-mix(in srgb,var(--kdl-c,#0B6E4F) 45%,transparent)}'
    + '@media (max-width:520px){.kdl-fee-l{display:none}}'
    + '.kdl-none{margin:0 0 12px;font-size:15px;line-height:1.4;color:var(--k-warning,#9A6700);text-wrap:pretty}'
    + '.kdl-band-dup{font-size:12px;color:var(--k-warning,#9A6700);white-space:nowrap}'
    + '.kdl-band-x{flex:none;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:8px;background:transparent;color:inherit;cursor:pointer}.kdl-band-x svg{width:20px;height:20px}'
    + '.menu-item.is-dlv-off{opacity:.38;filter:grayscale(1)}'
    + '.kdl-pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:14px 0}'
    + '.kdl-pick-btn{display:flex;flex-direction:column;align-items:center;gap:8px;padding:16px 10px;border:1px solid color-mix(in srgb,currentColor 28%,transparent);border-radius:14px;background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer}'
    + '.kdl-pick-btn:hover,.kdl-pick-btn:focus-visible{background:color-mix(in srgb,currentColor 8%,transparent)}'
    + '.kdl-pick-btn small{font-weight:400;opacity:.7}'
    + '.mode-pill[data-mode="livraison"] .kdl-tile{width:18px;height:18px}'
    + 'body.kdl-platform #pay-card,body.kdl-platform #pay-split,body.kdl-platform #rp-pay-normal [data-action="discount"]{display:none}'
    + 'body.kdl-platform #pay-charge .kdl-tile{margin-inline-end:6px}';
  (document.head || document.documentElement).appendChild(s);
}
const DLV_X = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z"/></svg>';
function dlvPill() {
  const sel = document.querySelector('.mode-selector');
  if (!sel) return null;
  let b = sel.querySelector('.mode-pill[data-mode="livraison"]');
  const vrap = sel.querySelector('.mode-pill[data-mode="vrap"]');
  const show = dlvOn() && !!vrap && !vrap.hidden && !(typeof isFeatureOff === 'function' && isFeatureOff('vrap'));
  if (!show) { if (b) b.remove(); return null; }
  if (!b) {
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'mode-pill';
    b.setAttribute('data-mode', 'livraison');
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="M200-160q-66 0-113-47T40-320q0-66 47-113t113-47q51 0 92 29t59 77h75l-60-178h-84q-17 0-28.5-11.5T242-592q0-17 11.5-28.5T282-632h84q26 0 46 14t28 38l66 196 132-130-30-80h-50q-17 0-28.5-11.5T518-634q0-17 11.5-28.5T558-674h52q25 0 45.5 14t28.5 38l38 104h38q66 0 113 47t47 113q0 66-47 113t-113 47q-66 0-113-47t-47-113q0-27 8-51.5t24-44.5l-10-25-122 122q-11 11-25.5 17t-30.5 6h-77q-18 48-59 77t-92 29Zm0-80q38 0 63-25.5t25-54.5h-88q-17 0-28.5-11.5T160-360q0-17 11.5-28.5T200-400h88q0-29-25-54.5T200-480q-33 0-56.5 23.5T120-400q0 33 23.5 56.5T200-320Zm560 0q33 0 56.5-23.5T840-400q0-33-23.5-56.5T760-480q-33 0-56.5 23.5T680-400q0 33 23.5 56.5T760-320Z"/></svg><span></span>';
    b.addEventListener('click', () => { if (typeof closeSideScreens === 'function') closeSideScreens(); dlvOpen(); });
    vrap.insertAdjacentElement('afterend', b);
  }
  b.querySelector('span').textContent = dlvT('pill');
  return b;
}
function dlvRef(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16); }
/* Le même numéro de plateforme déjà saisi aujourd'hui : on le DIT, on ne
   bloque pas (deux commandes peuvent légitimement se suivre). */
function dlvDuplicate(c) {
  if (!c || !c.ref) return null;
  const since = Date.now() - 18 * 3600000;
  const editing = vrapEditingNum;
  return kdsOrders.find((o) => o && o.delivery && o.delivery.id === c.id && o.delivery.ref === c.ref
    && o.num !== editing && new Date(o.sentAt).getTime() > since) || null;
}
function dlvBand() {
  const builder = document.getElementById('vrap-builder');
  let band = builder && builder.querySelector('.kdl-band');
  const c = dlvCur(), D = dlvApi();
  const none = builder && builder.querySelector('.kdl-none'), bare = !!c && !!D && !dlvIsHouse(c) && !D.priced(c.id);
  if (none && !bare) none.remove();
  if (!builder || !c || !D) { if (band) band.remove(); return; }
  const opt = D.option(c.id) || { id: c.id, name: dlvName(c.id), color: '' };
  if (!band) {
    band = document.createElement('div');
    band.className = 'kdl-band';
    const back = document.getElementById('vrap-back-board');
    if (back) back.insertAdjacentElement('afterend', band); else builder.prepend(band);
    band.addEventListener('input', (e) => {
      if (e.target.matches('.kdl-fee-in')) { dlvSetFee(e.target.value, true); return; }
      if (!e.target.matches('input')) return;
      const v = dlvRef(e.target.value);
      if (e.target.value !== v) e.target.value = v;
      const open = dlvOpenOrder();
      if (open) open.ref = v; else if (dlvCtx) dlvCtx.ref = v;
      dlvDup(band);
    });
    band.addEventListener('click', (e) => {
      if (e.target.closest('.kdl-band-x')) { dlvEnd(false); return; }
      if (e.target.closest('.kdl-band-brand')) { dlvRebrand = true; dlvAskBrand(dlvCtx.id, dlvApi().brands()); return; }
      const step = e.target.closest('[data-kdl-step]');
      if (step) dlvSetFee(dlvFeeNow() + (+step.getAttribute('data-kdl-step') || 0));
    });
    /* Un champ de frais vidé puis quitté repart sur le montant de la note. */
    band.addEventListener('focusout', (e) => { if (e.target.matches('.kdl-fee-in')) dlvFeeSync(band, true); });
  }
  const key = c.id + (c.brand ? '|' + c.brand : '');
  if (band.getAttribute('data-id') !== key) {
    band.setAttribute('data-id', key);
    band.style.setProperty('--kdl-c', opt.color || 'var(--k-ink-2,#5b635f)');
    band.innerHTML = D.logoHTML(c.id, 28) + '<span class="kdl-band-name">' + dlvEsc(opt.name) + '</span>'
      + (!c.brand ? '' : dlvOpenOrder() || D.brands().length < 2 ? '<span class="kdl-band-name"><bdi>' + dlvEsc(c.brand) + '</bdi></span>'
        : '<button type="button" class="kdl-band-brand" aria-label="' + dlvEsc(dlvT('rebrand', { n: c.brand })) + '">' + D.brandLogoHTML(c.brand, 28) + '<bdi>' + dlvEsc(c.brand) + '</bdi></button>')
      + (dlvIsHouse(c) ? dlvFeeHTML() : '<input type="text" inputmode="text" autocomplete="off" spellcheck="false" maxlength="16" aria-label="' + dlvEsc(dlvT('ref', { n: opt.name })) + '" placeholder="' + dlvEsc(dlvT('ref', { n: opt.name })) + '">')
      + '<span class="kdl-band-dup" hidden></span>'
      + (dlvOpenOrder() ? '' : '<button type="button" class="kdl-band-x" aria-label="' + dlvEsc(dlvT('leave')) + '" title="' + dlvEsc(dlvT('leave')) + '">' + DLV_X + '</button>');
  }
  /* Une plateforme allumée sans aucun prix grise toute la carte : dire où ils se mettent. */
  if (bare) {
    const p = none || band.insertAdjacentElement('afterend', Object.assign(document.createElement('p'), { className: 'kdl-none' })), say = dlvT('noPrice', { n: opt.name });
    if (p.textContent !== say) p.textContent = say;
  }
  const input = band.querySelector('input:not(.kdl-fee-in)');
  if (input && document.activeElement !== input) input.value = c.ref || '';
  dlvFeeSync(band);
  dlvDup(band);
}

/* ── les frais de la livraison maison (Jon's Burgers, 27 nov. 2026) ──
   Le montant varie avec la course : le bandeau montre les frais réglés au
   tableau de bord, avec − et + par pas de 5 MAD, et le champ se tape aussi.
   La ligne « Frais de livraison » de la note suit ; à 0, elle disparaît. */
const DLV_FEE_STEP = 5;
const DLV_MINUS = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M200-440v-80h560v80H200Z"/></svg>';
const DLV_PLUS = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>';
function dlvFeeNow() {
  return Math.round((cart || []).filter((l) => l && l.kind === 'fee').reduce((s, l) => s + (+l.price || 0) * (+l.qty || 0), 0) * 100) / 100;
}
const dlvFeeText = (n) => (Math.round(n * 100) % 100 ? (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') : String(Math.round(n)));
function dlvFeeHTML() {
  const step = fmtMAD(DLV_FEE_STEP);
  return '<span class="kdl-fee"><label class="kdl-fee-l" for="kdl-fee-in">' + dlvEsc(dlvT('fee')) + '</label>'
    + '<span class="kdl-fee-ctl"><button type="button" class="kdl-fee-b" data-kdl-step="-' + DLV_FEE_STEP + '" aria-label="' + dlvEsc(dlvT('feeLess', { n: step })) + '">' + DLV_MINUS + '</button>'
    + '<label class="kdl-fee-v"><input class="kdl-fee-in" id="kdl-fee-in" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" maxlength="7"><span class="kdl-fee-u">MAD</span></label>'
    + '<button type="button" class="kdl-fee-b" data-kdl-step="' + DLV_FEE_STEP + '" aria-label="' + dlvEsc(dlvT('feeMore', { n: step })) + '">' + DLV_PLUS + '</button></span></span>';
}
function dlvFeeSync(band, force) {
  const inp = band && band.querySelector('.kdl-fee-in');
  if (!inp) return;
  const now = dlvFeeNow();
  if (force || document.activeElement !== inp) inp.value = dlvFeeText(now);
  const less = band.querySelector('[data-kdl-step^="-"]');
  if (less) less.disabled = now <= 0;
}
/* `typing` : le caissier tape le montant ; on ne réécrit pas son champ. */
function dlvSetFee(raw, typing) {
  const c = dlvCur();
  if (!c || !dlvIsHouse(c)) return;
  const txt = String(raw == null ? '' : raw).replace(',', '.').replace(/[^0-9.]/g, '');
  if (typing && txt === '') return;
  let v = Math.round(Math.max(0, Math.min(9999, +txt || 0)) * 100) / 100;
  if (!Number.isFinite(v)) v = 0;
  const line = (cart || []).find((l) => l && l.kind === 'fee');
  const order = currentOrder();
  if (v > 0 && line) order.patchLine(line, { price: v, qty: 1 });
  else if (v > 0) order.append(cart, { uid: newLineUid(), id: 'dlv-fee', kind: 'fee', name: dlvT('fee'), price: v, qty: 1, note: '', opts: [], optSig: '' });
  else if (line) order.replaceCart((cart || []).filter((l) => !(l && l.kind === 'fee')));
  const open = dlvOpenOrder();
  if (open) open.fee = v;
  try { renderCart(); } catch (_) {}
  try { if (typeof tillKitPaint === 'function') tillKitPaint(); } catch (_) {}
  const band = document.querySelector('#vrap-builder .kdl-band');
  if (band) dlvFeeSync(band, !typing);
}
function dlvDup(band) {
  const el = band.querySelector('.kdl-band-dup');
  const o = dlvDuplicate(dlvCur());
  if (!el) return;
  el.hidden = !o;
  if (o) {
    const at = new Date(o.sentAt);
    el.textContent = dlvT('dup', { t: String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0'), n: ticketNo(o) });
  }
}
function dlvPaint() {
  dlvCSS();
  if (dlvCtx && mode !== 'vrap' && !(cart || []).length) dlvCtx = null;   // une commande tapée garde sa plateforme pendant un tour en salle
  const pill = dlvPill();
  const c = dlvCur();
  if (pill) {
    pill.setAttribute('aria-pressed', c ? 'true' : 'false');
    const vrap = document.querySelector('.mode-pill[data-mode="vrap"]');
    if (vrap && c) vrap.setAttribute('aria-pressed', 'false');
    else if (vrap && mode === 'vrap') vrap.setAttribute('aria-pressed', 'true');
  }
  try { dlvMenuSync(); } catch (_) {}
  dlvBand();
  dlvTitle();
  const platform = dlvIsPlatform();
  document.body.classList.toggle('kdl-platform', platform);
  const lbl = document.querySelector('#pay-charge .pay-charge-lbl');
  if (lbl) {
    if (platform) {
      if (dlvPayLabel == null) dlvPayLabel = lbl.innerHTML;
      const D = dlvApi();
      lbl.innerHTML = (D ? D.logoHTML(c.id, 20) : '') + dlvEsc(dlvT('send', { n: dlvName(c.id) }));
    } else if (dlvPayLabel != null) { lbl.innerHTML = dlvPayLabel; dlvPayLabel = null; }
  }
}
/* Le rail du kit 2027 : « Livraison » sous « À emporter », seulement quand une
   option est allumée. */
function dlvRailItem() {
  if (!dlvPill()) return null;
  return { id: 'delivery', icon: 'two_wheeler', label: dlvT('pill') };
}

/* Le module partagé (assets/delivery.js) arrive APRÈS les scripts différés,
   dont venue-store.js qu'il lit au chargement : la caisse est à son plafond de
   balises <script>, il se charge donc d'ici. */
function dlvBoot() {
  const D = dlvApi();
  if (D && D.subscribe) D.subscribe(() => { if (!dlvOn() && dlvCtx && !(cart || []).length) dlvEnd(false); else dlvPaint(); try { if (typeof tillKitPaint === 'function') tillKitPaint(); } catch (_) {} });
  if (dlvCtx) dlvRepaint(); else dlvPaint();   // une commande de plateforme reprise après un rechargement
  /* Le panneau livré se repeint par ses propres chemins (choix d'une commande,
     retour au tableau) : on suit le mode et la commande ouverte. */
  const sync = () => { try { dlvPaint(); } catch (_) {} };
  let wasVrap = false;
  document.addEventListener('click', () => { wasVrap = mode === 'vrap'; }, true);
  document.addEventListener('click', (e) => {
    /* « À emporter » touché pendant une livraison : on revient au comptoir. En revenant de la salle, elle reprend. */
    if (dlvCtx && wasVrap && e.target && e.target.closest && e.target.closest('.mode-pill[data-mode="vrap"]')) { dlvEnd(false); return; }
    setTimeout(sync, 0);
  });
  document.addEventListener('kiwi-config', sync);
  /* Le rail du kit 2027 s'est peint avant ce module : il le repeint. */
  try { if (typeof tillKitPaint === 'function') tillKitPaint(); } catch (_) {}
}
document.addEventListener('DOMContentLoaded', () => {
  if (dlvApi()) { dlvBoot(); return; }
  const s = document.createElement('script');
  s.src = 'assets/delivery.js?v=36';
  s.onload = dlvBoot;
  document.head.appendChild(s);
});
