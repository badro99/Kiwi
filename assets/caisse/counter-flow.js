/* Owner: the counter flow and the order comment (Jon's Burgers, 26 Nov 2026).
 * Classic script, loaded with the other caisse declarations before
 * caisse-app.js; it reads the till's shared state (mode, cart, selectedId,
 * tables, vrapEditingNum) only when called.
 *
 *  · The order comment: one free text per order (« allergie arachide, sans
 *    sel »), typed while the order is taken. It prints on the kitchen ticket,
 *    shows on the kitchen screen and travels to the other screens with the
 *    order (the queue keeps it on the first line, `orderNote`). A table keeps
 *    its comment for the whole visit, so every ticket of that table carries it.
 *  · Sur place or à emporter, asked at payment (KiwiCounterFlow.typeAtPay):
 *    the tender gate waits for the answer, the kitchen order made by the
 *    payment carries it, the ticket prints it large and the sale is filed
 *    under the right channel.
 *  · Paying sends (payToKitchen): the counter's « Envoyer en cuisine » is
 *    hidden, « Encaisser » already sends (dispatchUnsentKitchenBeforePayment).
 *  · Kitchen starts at once (direct): read by kdsViewStatus.
 *
 * Mall restaurants (God mode › mallRestaurant, 27 Nov 2026), off by default.
 * A food-court counter: the customer orders, pays, takes a bipeur and sits in
 * the shared food court, so the restaurant has no tables of its own. On:
 *  · no Salle and no « Annuler une vente » (merchant-config.js featureOff):
 *    a paid order is never cancelled, only refunded (manager code, returns.js);
 *  · the three switches above are on whatever Paramètres says (counterFlow);
 *  · each sur place / à emporter order takes the lowest free bipeur of 1..N
 *    (Paramètres › Commande au comptoir), printed large on the receipt and the
 *    kitchen ticket, shown on the board and the kitchen screen, free again at
 *    « Remettre au client »;
 *  · the kitchen ticket prints after the customer's receipt (mallKitchenHolds);
 *  · an order made only of products handed over at the counter (a section's
 *    `handNow`: the drinks in the fridge) takes no bipeur and never reaches the
 *    kitchen: it is ready when it is born and served when it is paid. One dish
 *    in the order, or a menu, and the whole order is an ordinary one;
 *  · the board keeps every paid order until it is handed over (vrapIsCounterSale).
 * Off, none of this runs and the till is the one it was.
 */
function mallOn() {
  try { const f = window.KiwiConfig && window.KiwiConfig.features; return !!f && f.mallRestaurant === true; } catch (_) { return false; }
}
/* Remise sans code (God mode › cashierDiscount, éteint par défaut ; Jon's
   Burgers, 18 déc. 2026) : la personne en caisse fait la remise elle-même, sous
   son nom. La remise seule : offrir un article, rembourser, annuler, ouvrir le
   tiroir demandent toujours un responsable. Une personne à qui le patron a
   retiré ce droit (staff-perms-till.js) garde le code. */
function cashierDiscountOn() {
  try {
    const f = window.KiwiConfig && window.KiwiConfig.features;
    return !!f && f.cashierDiscount === true && window.KiwiCaissePairing?.permits?.('sales.discount') !== false;
  } catch (_) { return false; }
}
function counterFlow() {
  /* Through KiwiDiscountPolicy.counterFlow (discount-policy.js, the same reader as
     KiwiCounterFlow.get): the till already reads that global, so no new link. */
  let f = {};
  try { const P = window.KiwiDiscountPolicy; f = (P && P.counterFlow && P.counterFlow()) || {}; } catch (_) { f = {}; }
  return mallOn() ? Object.assign({}, f, { direct: true, payToKitchen: true, typeAtPay: true }) : f;
}
/* ── Bipeurs (mall) ── The pool is 1..N; a bipeur is busy while an order of
   the last twelve hours carries it and has not been handed over. */
const MALL = { tenderAt: 0, held: [] };
function mallPagerCount() {
  let n = 10;
  try { const P = window.KiwiDiscountPolicy, v = P && P.counterFlow && (P.counterFlow() || {}).pagers; if (Number.isInteger(v)) n = v; } catch (_) {}   /* the same flow() as KiwiCounterFlow.get, through the global the till already reads */
  return Math.max(1, Math.min(20, n));
}
function mallPagersBusy() {
  const busy = new Set(), since = Date.now() - 12 * 3600000;
  (typeof kdsOrders !== 'undefined' && Array.isArray(kdsOrders) ? kdsOrders : []).forEach((o) => {
    const at = o && (o.sentAt instanceof Date ? o.sentAt.getTime() : new Date(o && o.sentAt).getTime());
    if (o && o.pager && !o.pickedUp && !(at < since)) busy.add(+o.pager);
  });
  return busy;
}
function mallTakePager() {
  const busy = mallPagersBusy();
  for (let n = 1; n <= mallPagerCount(); n++) if (!busy.has(n)) return n;
  return 0;
}
function mallPagerLabel(n) { return counterTr('Bipeur') + ' ' + n; }
/* Only products handed over at the counter? The section says it (`handNow`,
   dashboard › Carte › modifier la section). A menu, a pack, an option that is a
   dish of another section or a line the carte does not know: the kitchen. */
function mallHandNow(lines) {
  if (!mallOn()) return false;
  const real = (Array.isArray(lines) ? lines : []).filter((l) => l && +l.qty > 0);
  const now = (m) => !!m && m.handNow === true && !m.formula;
  const optionStays = (o) => {
    const g = o && (carteState.opts || []).find((x) => x && x.id === o.g);
    if (g && (g.pack || g.packOf)) return false;
    const item = typeof optionItem === 'function' ? optionItem(o) : null;
    return !item || now(item);
  };
  return real.length > 0 && real.every((l) => l.kind !== 'formula' && l.kind !== 'formula-part'
    && now(menuLineFind((m) => m.id === l.id)) && (l.opts || []).every(optionStays));
}
/* The board card, in the card's own type (owner, 28 Nov 2026: the dark mint
   pill read as a foreign sticker). The bipeur follows the order number in the
   same size, in --atlas; « Sur place / À emporter » joins the status chips. */
function mallCardTag(o, part) {
  if (!mallOn() || !o || o.delivery) return '';
  if (part === 'badge') return o.service ? '<span class="vrap-badge p-unpaid vrap-service">' + counterTr(o.service === 'surplace' ? 'Sur place' : 'À emporter') + '</span>' : '';
  return o.pager ? '<span class="vrap-pager" style="color:var(--atlas)"> · ' + mallPagerLabel(+o.pager) + '</span>' : '';
}
/* The kitchen ticket waits for the customer's receipt: it is released just
   after the sale is paid (the receipt prints in the same breath), or after a
   few seconds if no receipt comes (a split share, an error), never lost. */
/* true: held, it prints later · false: the caller prints it now. */
function mallKitchenHolds(order, items) {
  if (order && order.handNow) return true;   /* handed over at the counter: no kitchen ticket at all */
  if (!mallOn() || !(Date.now() - MALL.tenderAt < 60000)) return false;
  const job = { done: false };
  job.go = () => {
    if (job.done) return;
    job.done = true;
    const i = MALL.held.indexOf(job);
    if (i >= 0) MALL.held.splice(i, 1);
    try { printKitchenTickets(order, items); } catch (_) {}
  };
  MALL.held.push(job);
  setTimeout(job.go, 8000);
  return true;
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('kiwi:sale-paid', () => {
    MALL.tenderAt = 0;
    if (MALL.hand) { MALL.hand = false; toast(counterTr('À remettre tout de suite · sans bipeur')); }
    const jobs = MALL.held.slice();
    if (jobs.length) setTimeout(() => jobs.forEach((j) => j.go()), 300);
  });
}
/* The two small sheets of this file, styled once (no stylesheet to grow). */
function counterStyle() {
  if (document.getElementById('cf-style')) return;
  const st = document.createElement('style');
  st.id = 'cf-style';
  st.textContent = '.cf-veil{color-scheme:light;position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:16px;background:rgba(10,15,13,.45)}'
    + '.cf-sheet{width:min(440px,100%);box-sizing:border-box;background:#F7F5F0;color:#0A0F0D;border-radius:20px;padding:20px;display:grid;gap:12px;box-shadow:0 24px 60px -24px rgba(5,59,44,.55)}'
    + '.cf-title{margin:0;font-size:20px;font-weight:600}.cf-sub{margin:0;font-size:14px;color:#4b524f;line-height:1.45}'
    + '.cf-text{width:100%;box-sizing:border-box;border:1px solid #cfd3d0;border-radius:12px;padding:10px 12px;font:inherit;font-size:16px;resize:vertical;background:#fff;color:#0A0F0D;-webkit-text-fill-color:#0A0F0D;caret-color:#0B6E4F}'
    + '.cf-acts{display:flex;gap:8px;justify-content:flex-end}.cf-btn{min-height:48px;padding:0 18px;border-radius:12px;border:1px solid #cfd3d0;background:transparent;color:#0A0F0D;font:inherit;font-size:16px;font-weight:600;cursor:pointer}'
    + '.cf-btn.primary{background:#0B6E4F;border-color:#0B6E4F;color:#F7F5F0}'
    + '.cf-picks{display:grid;grid-template-columns:1fr 1fr;gap:10px}.cf-pick{min-height:120px;border-radius:16px;border:1px solid #cfd3d0;background:#fff;color:#053B2C;font:inherit;font-size:18px;font-weight:600;display:grid;place-items:center;gap:6px;padding:14px;cursor:pointer}'
    + '.cf-pick svg{width:40px;height:40px}.cf-pick:focus-visible,.cf-btn:focus-visible{outline:3px solid #0B6E4F;outline-offset:2px}';
  document.head.appendChild(st);
}
function counterTr(s) { const L = window.KiwiCaisseLang; return L && L.tr ? L.tr(s) : s; }
function counterState() {
  if (!window.__kiwiCounterOrder) {
    let tablesSaved = {};
    try { tablesSaved = JSON.parse(localStorage.getItem('kiwiCounterComments') || '{}') || {}; } catch (_) {}
    window.__kiwiCounterOrder = { comment: '', type: '', tables: tablesSaved };
  }
  return window.__kiwiCounterOrder;
}
function counterSaveTables() {
  try { localStorage.setItem('kiwiCounterComments', JSON.stringify(counterState().tables)); } catch (_) {}
}
/* A table's comment belongs to one visit: the next party at that table never
   inherits it. The visit is the table's session (or its opening time). */
function counterTableVisit(id) {
  const t = id && tables[id];
  return t ? String(t.timerSession || t.orderStartedAt || '') : '';
}
function counterCommentGet() {
  const S = counterState();
  if (mode === 'vrap') {
    /* A new counter order starts blank: nothing on the bill, nothing kept. */
    if (!cart.length && vrapEditingNum == null) { S.comment = ''; S.type = ''; S.pager = 0; S.hand = false; }
    if (vrapEditingNum != null) {
      const o = kdsOrders.find((x) => x && x.num === vrapEditingNum);
      if (o && o.comment && !S.comment) S.comment = o.comment;
    }
    return S.comment || '';
  }
  if (!selectedId) return '';
  const c = S.tables[selectedId];
  if (!c) return '';
  if (c.visit !== counterTableVisit(selectedId) || !tables[selectedId] || tables[selectedId].status === 'libre') {
    delete S.tables[selectedId]; counterSaveTables(); return '';
  }
  return c.text || '';
}
function counterCommentSet(text) {
  const S = counterState();
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (mode === 'vrap') { S.comment = clean; return; }
  if (!selectedId) return;
  if (clean) S.tables[selectedId] = { text: clean, visit: counterTableVisit(selectedId) };
  else delete S.tables[selectedId];
  counterSaveTables();
}
/* The bill's comment row (classic panel and the 2027 bill). */
function counterCommentView() {
  return { label: counterTr('Commentaire pour toute la commande'), text: counterCommentGet(),
    add: counterTr('Commentaire pour toute la commande'), edit: counterTr('Modifier le commentaire') };
}
/* A dish's own comment (« sans oignon », « bien cuit ») lives on its line,
   `l.note`: the kitchen ticket prints it under that dish, the kitchen screen
   too (owner, 29 Nov 2026: one order comment for every dish printed at the top,
   the cooks could not tell which dish each request was for). On a line of
   several, the comment takes one unit, like « Offrir » (discounts.js). */
function counterLineFind(uid) {
  const list = mode === 'vrap' ? cart : (selectedId ? (tableOrders[selectedId] || []) : []);
  return list.find((l) => l && String(l.uid) === String(uid) && !l.sent && l.kind !== 'formula-part') || null;
}
function counterLineNoteSet(uid, text) {
  const line = counterLineFind(uid);
  if (!line) return;
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (clean && +line.qty > 1 && !(line.note || '').trim() && !line.formulaUid && !line.kind) {
    const one = Object.assign(JSON.parse(JSON.stringify(line)), { uid: newLineUid(), qty: 1, note: clean });
    currentOrder().patchLine(line, { qty: +line.qty - 1 });
    currentOrder().append(mode === 'vrap' ? cart : tableOrders[selectedId], one);
  } else currentOrder().patchLine(line, { note: clean });
  try { persistShift(); } catch (_) {}
}
function counterCommentEdit(uid) {
  const line = uid != null ? counterLineFind(uid) : null;
  if (uid != null && !line) return;
  const old = line ? String(line.note || '') : counterCommentGet();
  const veil = document.createElement('div');
  counterStyle();
  veil.className = 'cf-veil';
  veil.setAttribute('role', 'dialog');
  veil.setAttribute('aria-modal', 'true');
  veil.innerHTML = '<div class="cf-sheet"><h3 class="cf-title"></h3><p class="cf-sub"></p>'
    + '<textarea class="cf-text" rows="3" maxlength="200"></textarea>'
    + '<div class="cf-acts"><button type="button" class="cf-btn" data-cf="cancel"></button><button type="button" class="cf-btn primary" data-cf="ok"></button></div></div>';
  veil.querySelector('.cf-title').textContent = line ? counterTr('Commentaire pour ce plat') + ' · ' + (line.name || '') : counterTr('Commentaire pour toute la commande');
  veil.querySelector('.cf-sub').textContent = line ? counterTr('Imprimé sous ce plat sur le bon de cuisine et affiché sur l\'écran cuisine.') : counterTr('Allergies, demandes pour toute la commande. Pour un seul plat, touchez le plat sur l\'addition.');
  const area = veil.querySelector('.cf-text');
  area.value = old;
  area.maxLength = line ? 120 : 200;
  area.setAttribute('aria-label', veil.querySelector('.cf-title').textContent);
  veil.querySelector('[data-cf="cancel"]').textContent = counterTr('Annuler');
  veil.querySelector('[data-cf="ok"]').textContent = counterTr('Enregistrer');
  const close = () => { veil.remove(); };
  veil.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cf]');
    if (e.target === veil || (b && b.dataset.cf === 'cancel')) { close(); return; }
    if (!b || b.dataset.cf !== 'ok') return;
    if (line) counterLineNoteSet(uid, area.value); else counterCommentSet(area.value);
    close();
    counterRepaint();
  });
  document.body.appendChild(veil);
  area.focus();
}
function counterRepaint() {
  try { if (mode === 'vrap') renderCart(); else if (mode === 'order' && selectedId) renderOrderPanel(selectedId); else if (selectedId) renderRightPanel(selectedId); } catch (_) {}
  try { if (typeof tillKitPaint === 'function') tillKitPaint(); } catch (_) {}
}
/* The classic panel's row under the bill lines. */
/* Built here rather than in kiwi-caisse.html (the shell's size is frozen):
   under the bill lines of the classic panel. */
function counterCommentHost() {
  let host = document.getElementById('rp-comment');
  const items = document.getElementById('rp-items');
  if (host || !items) return host;
  host = document.createElement('div');
  host.id = 'rp-comment'; host.className = 'rp-comment'; host.hidden = true;
  host.style.cssText = 'display:grid;gap:4px;justify-items:start;padding:8px 16px 4px';
  host.innerHTML = '<span data-cf-label style="font-size:12px;color:var(--n-500,#6b716e)"></span>'
    + '<span data-cf-text hidden style="font-weight:600;white-space:pre-wrap;overflow-wrap:anywhere"></span>'
    + '<button type="button" data-cf-edit style="min-height:40px;padding:0 14px;border-radius:10px;border:1px solid var(--n-200,#d8dcd9);background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer"></button>';
  items.insertAdjacentElement('afterend', host);
  return host;
}
function counterCommentPaint() {
  const host = counterCommentHost();
  if (!host) return;
  const lines = mode === 'vrap' ? cart : (mode === 'order' && selectedId ? (tableOrders[selectedId] || []) : []);
  const show = !!(lines && lines.length) || (mode === 'salle' && !!selectedId);
  host.hidden = !show; host.style.display = show ? "grid" : "none";
  if (!show) return;
  const v = counterCommentView();
  host.querySelector('[data-cf-label]').textContent = v.label;
  const txt = host.querySelector('[data-cf-text]');
  txt.textContent = v.text;
  txt.hidden = !v.text;
  host.querySelector('[data-cf-edit]').textContent = v.text ? v.edit : v.add;
}

/* A kitchen order is born (counter or table): it takes the comment and, at
   the counter, the sur place / à emporter answer given at payment. */
function counterStampOrder(order) {
  if (!order) return order;
  const S = counterState();
  if (order.type === 'takeaway' && !order.delivery) {
    if (S.comment) order.comment = S.comment;
    if (S.type) { order.service = S.type; S.type = ''; }
    const hand = S.hand && mallHandNow(cart);   /* read again: the bill may have changed since the gate */
    S.hand = false;
    if (hand) {
      order.handNow = true; order.status = 'ready'; order.readyAt = new Date().toTimeString().slice(0, 5);
      (order.items || []).forEach((i) => { i.stationAccepted = true; i.stationReady = true; });
      if (Array.isArray(order.relayLines) && order.relayLines[0]) order.relayLines[0].handNow = true;
      S.pager = 0; MALL.hand = true;
    }
    if (S.pager) { order.pager = S.pager; S.pager = 0; }
  } else if (order.type === 'dineIn' && order.table) {
    const c = S.tables[order.table];
    if (c && c.text && c.visit === counterTableVisit(order.table)) order.comment = c.text;
  }
  if (order.comment && Array.isArray(order.relayLines) && order.relayLines[0]) order.relayLines[0].orderNote = order.comment;
  if (order.service && Array.isArray(order.relayLines) && order.relayLines[0]) order.relayLines[0].service = order.service;
  if (order.pager && Array.isArray(order.relayLines) && order.relayLines[0]) order.relayLines[0].pager = order.pager;
  return order;
}
/* The ticket's head: SUR PLACE / À EMPORTER, and the comment. */
function counterTicketFields(order) {
  const out = {};
  if (order && order.delivery && order.delivery.brand) { out.brand = String(order.delivery.brand); out.service = out.brand.toUpperCase(); }   /* la marque, sur sa ligne : celle de la plateforme est déjà pleine */
  else if (order && order.service) out.service = order.service === 'surplace' ? 'SUR PLACE' : 'À EMPORTER';
  /* Not asked at payment: with a dining room, an order without a table leaves with the
     customer, and the kitchen must know to pack it. A counter without tables serves
     both, so its ticket stays silent rather than guess. */
  else if (order && order.type === 'takeaway' && !order.table && !order.delivery
    && typeof tables === 'object' && tables && Object.keys(tables).length) out.service = 'À EMPORTER';
  if (order && order.comment) out.comment = String(order.comment);
  if (order && order.pager) out.table = 'BIPEUR ' + order.pager;   /* à la place de la table, en grand */
  return out;
}
/* The other screens learn the comment and the answer from the queue. */
function counterFromQueue(target, lines) {
  const first = Array.isArray(lines) ? lines.find((l) => l && (l.orderNote || l.service || l.pager || l.handNow)) : null;
  if (!first || !target) return;
  if (first.handNow === true) target.handNow = true;
  if (Number.isInteger(+first.pager) && +first.pager >= 1 && +first.pager <= 20 && !target.pager) target.pager = +first.pager;
  if (first.orderNote && !target.comment) target.comment = String(first.orderNote).slice(0, 200);
  if ((first.service === 'surplace' || first.service === 'emporter') && !target.service) target.service = first.service;
}
/* The sale is filed where it was eaten. */
function counterSaleTag(entry, order) {
  if (entry && order && order.pager && !order.delivery) entry.pager = +order.pager;   /* le reçu l'imprime en grand */
  if (!entry || !order || order.service !== 'surplace' || order.delivery) return;
  entry.channel = 'surplace';
  if (/^à emporter\b/i.test(String(entry.label || ''))) entry.label = String(entry.label).replace(/^à emporter/i, 'Sur place');
}
/* At the counter, paying sends: no separate « Envoyer en cuisine ». A reopened
   order (a phone's, or one with extra dishes) keeps its button. */
function counterHidesSend(editing, editingOrder) {
  return mode === 'vrap' && counterFlow().payToKitchen === true && !(editing && editingOrder);
}

/* The question at payment. Answers once per order (a split asks at its first share). */
function counterAskType() {
  return new Promise((resolve) => {
    const veil = document.createElement('div');
    counterStyle();
    veil.className = 'cf-veil';
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-modal', 'true');
    veil.setAttribute('data-cf-type', '');
    const paths = { surplace: 'M280-80v-366q-51-14-85.5-56T160-600v-280h80v280h40v-280h80v280h40v-280h80v280q0 56-34.5 98T360-446v366h-80Zm400 0v-320H560v-280q0-83 58.5-141.5T760-880v800h-80Z', emporter: 'M240-80q-33 0-56.5-23.5T160-160v-480q0-33 23.5-56.5T240-720h80q0-66 47-113t113-47q66 0 113 47t47 113h80q33 0 56.5 23.5T800-640v480q0 33-23.5 56.5T720-80H240Zm0-80h480v-480h-80v80q0 17-11.5 28.5T600-520q-17 0-28.5-11.5T560-560v-80H400v80q0 17-11.5 28.5T360-520q-17 0-28.5-11.5T320-560v-80h-80v480Zm160-560h160q0-33-23.5-56.5T480-800q-33 0-56.5 23.5T400-720ZM240-160v-480 480Z' };
    const pick = (key) => '<button type="button" class="cf-pick" data-cf-pick="' + key + '"><svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="' + paths[key] + '"/></svg><span></span></button>';
    veil.innerHTML = '<div class="cf-sheet"><h3 class="cf-title"></h3><div class="cf-picks">'
      + ['surplace', 'emporter'].map(pick).join('')
      + '</div><button type="button" class="cf-btn" data-cf="cancel"></button></div>';
    veil.querySelector('.cf-title').textContent = counterTr('Sur place ou à emporter ?');
    veil.querySelector('[data-cf-pick="surplace"] span').textContent = counterTr('Sur place');
    veil.querySelector('[data-cf-pick="emporter"] span').textContent = counterTr('À emporter');
    veil.querySelector('[data-cf="cancel"]').textContent = counterTr('Retour');
    const done = (v) => { veil.remove(); resolve(v); };
    veil.addEventListener('click', (e) => {
      const p = e.target.closest('[data-cf-pick]');
      if (p) { done(p.dataset.cfPick); return; }
      if (e.target === veil || e.target.closest('[data-cf="cancel"]')) done('');
    });
    document.body.appendChild(veil);
    const first = veil.querySelector('[data-cf-pick]');
    if (first) first.focus();
  });
}
async function counterTenderGate(method) {
  if (mode !== 'vrap' || method === 'platform' || counterFlow().typeAtPay !== true) return true;
  if (typeof dlvCur === 'function' && dlvCur()) return true;   /* une livraison n'est ni sur place ni à emporter */
  const S = counterState();
  if (vrapEditingNum != null) {
    const o = kdsOrders.find((x) => x && x.num === vrapEditingNum);
    /* Its payment failed or is being split, and a dish was added since: the
       kitchen has never seen this order and would not see the dish. */
    if (o && o.handNow && cart.some((l) => !(o.items || []).some((i) => i.n === l.name))) {
      toast(counterTr('Encaissez les boissons, puis faites une nouvelle commande'), 5200, 'warn');
      return false;
    }
    if (o && (o.service || (o.status !== 'held' && o.sentAt && o.kitchenDispatchedAt))) return true;   /* déjà en cuisine : on ne redemande pas */
  }
  if (!S.type) {
    const answer = await counterAskType();
    if (!answer) return false;
    S.type = answer;
  }
  if (mallOn()) {
    MALL.tenderAt = Date.now(); MALL.hand = false;
    S.hand = vrapEditingNum == null && mallHandNow(cart);
    if (S.hand) { S.pager = 0; return true; }
    if (!S.pager) S.pager = mallTakePager();
    if (!S.pager) toast(counterTr('Aucun bipeur libre · commande sans bipeur'), 5200, 'warn');
  }
  return true;
}
/* ── The counter order being typed, and the ones that wait (25 Dec 2026) ──
   An order keeps its dishes, its discount and its client until it is paid. A
   look at the floor used to take off the discount and the client; opening a
   table, or another order of the board, erased the whole typed order without
   a word. One note at a time on the till: opening something else puts the
   typed one on the « À emporter » board with all it carries; coming back to
   « À emporter », or touching its card, takes it up again.
   Never handed back during a payment: the tender screen reads the total of
   the cart again, and would ask for the next order's. */
const takeawayDraft = { client: null }, takeawayWaiting = [];
const takeawaySplit = () => { const s = typeof vrapSplits !== 'undefined' && vrapSplits.get('new'); return s && !(s.parts || []).some(p => p && p.paid) ? s : null; };
function takeawayCopy() {
  if (vrapEditingNum != null || !cart.some(l => l && l.kind !== 'fee')) return null;
  const S = typeof counterState === 'function' ? counterState() : {};
  return JSON.parse(JSON.stringify({ cart, discount: vrapDiscount, client: takeawayDraft.client, split: takeawaySplit(),
    codes: carteState.codeBill === 'vrap' ? carteState.codePromos || [] : [],
    comment: S.comment || '', type: S.type || '', pager: S.pager || 0, hand: S.hand === true,
    delivery: typeof dlvCtx !== 'undefined' ? dlvCtx : null }));
}
/* La note se vide (clearCart) : le client et le partage pas encore payé partent avec elle. */
function takeawayForget() {
  takeawayDraft.client = null;
  if (typeof saleClient !== 'undefined' && saleClient && saleClient.ctx === 'vrap:new') saleClient = null;
  if (takeawaySplit()) vrapSplits.delete('new');
}
function takeawayEmpty() {
  const own = currentOrder();
  own.replaceCart([]); own.setDiscount(null);
  if (carteState.codeBill === 'vrap') carteState.codePromos = [];
  takeawayForget();
  if (typeof counterState === 'function') Object.assign(counterState(), { comment: '', type: '', pager: 0, hand: false });
  if (typeof dlvCtx !== 'undefined') dlvCtx = null;
}
function takeawayPark() {
  if (vrapEditingNum != null) saveVrapEdits();
  const was = takeawayCopy();
  if (was) takeawayWaiting.push(was);
  takeawayEmpty();
  currentOrder().setEditing(null);
}
function takeawayPut(was) {
  const own = currentOrder();
  own.setEditing(null); takeawayEmpty();
  own.replaceCart(was.cart); own.setDiscount(was.discount || null);
  carteState.codePromos = was.codes || []; carteState.codeBill = 'vrap';
  takeawayDraft.client = was.client || null;
  if (was.split) vrapSplits.set('new', was.split);
  if (typeof counterState === 'function') Object.assign(counterState(), { comment: was.comment || '', type: was.type || '', pager: was.pager || 0, hand: was.hand === true });
  if (typeof dlvCtx !== 'undefined') dlvCtx = was.delivery || null;
}
/* Retour à « À emporter » : la dernière commande posée reprend sa place. Vrai = il y a une note à montrer. */
function takeawayBack() {
  if (mode === 'vrap' && vrapEditingNum == null && !cart.length && takeawayWaiting.length) { takeawayPut(takeawayWaiting.pop()); try { renderMenu(); } catch (_) {} }
  return vrapEditingNum == null && cart.length > 0;
}
function takeawayContinue(was) {
  if (was) { takeawayPark(); takeawayPut(was); }
  setVrapView('builder');
  if (typeof dlvRepaint === 'function') dlvRepaint(); else { renderMenu(); renderCart(); }
}
/* La croix du panneau, qui vide sans code : rendue d'un geste pendant douze secondes (« Vider la commande », elle, demande un code). */
function takeawayWipe() {
  if (vrapEditingNum != null) saveVrapEdits();
  const was = takeawayCopy();
  currentOrder().setEditing(null); clearCart();
  if (was) takeawayWiped(was);
}
const takeawayDishes = (was) => was.cart.filter(l => l.kind !== 'formula-part' && l.kind !== 'fee').map(l => `${l.qty}× ${l.name}`);
function takeawayWiped(was) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const old = stack.querySelector('[data-vrap-wiped]'); if (old) old.remove();
  const el = document.createElement('div'), copy = document.createElement('span'), btn = document.createElement('button');
  const line = (cls, words) => { const s = document.createElement('span'); s.className = cls; s.textContent = words; copy.appendChild(s); };
  el.className = 'toast is-info'; el.setAttribute('data-vrap-wiped', ''); el.setAttribute('role', 'status'); copy.className = 'toast-copy';
  line('toast-title', counterTr('Commande effacée'));
  line('toast-desc', takeawayDishes(was).join(' · '));
  btn.type = 'button'; btn.className = 'toast-action'; btn.textContent = counterTr('Reprendre');
  copy.appendChild(btn); el.appendChild(copy); stack.appendChild(el);
  const timer = setTimeout(() => el.remove(), 12000);
  btn.addEventListener('click', () => {
    clearTimeout(timer); el.remove();
    if (mode === 'vrap') { takeawayContinue(was); return; }
    takeawayWaiting.push(was); if (mode === 'salle') setMode('vrap');
  });
}
/* La remise d'une commande du tableau vit sur elle ; `o.total` reste brut (l'écho du serveur se reconnaît à lui). */
function takeawayKeepDiscount(o) { if (!o || o.paid) return; if (vrapDiscount) o.discount = JSON.parse(JSON.stringify(vrapDiscount)); else delete o.discount; }
function takeawayDue(o) { return o.paid || !o.discount ? o.total : money(Math.max(0, o.total - vrapDiscountAmount(o.total, o.discount))); }
function takeawayWho(o) { return o && o.client && o.client.name ? ` <span class="vrap-order-who">· ${kdsEsc(o.client.name)}</span>` : ''; }
function takeawayCutBadge(o) {
  const cut = o && !o.paid && o.discount ? vrapDiscountAmount(o.total, o.discount) : 0;
  return cut > 0 ? `<span class="vrap-badge p-paid"><bdi>${kdsEsc(counterTr('Remise'))} −${fmtMAD(cut)}</bdi></span>` : '';
}
function takeawayDraftCard(was, key) {
  const o = { client: was.client, discount: was.discount, total: money(was.cart.reduce((s, l) => s + l.price * l.qty, 0)) };
  const tag = was.delivery && typeof dlvBadge === 'function' ? dlvBadge({ delivery: { ...was.delivery, name: dlvName(was.delivery.id) } }) : '';
  return `<div class="vrap-order is-open" data-vrap-draft="${key}">
    <div class="vrap-order-head"><span class="vrap-order-num">${kdsEsc(counterTr('Commande en cours'))}${tag}${takeawayWho(o)}</span></div>
    <div class="vrap-order-badges"><span class="vrap-badge p-unpaid">${kdsEsc(counterTr('Pas encore envoyé'))}</span>${takeawayCutBadge(o)}</div>
    <div class="vrap-order-items">${takeawayDishes(was).map(d => `<bdi>${kdsEsc(d)}</bdi>`).join(' · ')}</div>
    <div class="vrap-order-foot"><span class="vrap-order-total">${fmtMAD(takeawayDue(o))}</span><div class="vrap-order-acts"><button type="button" class="vrap-act vrap-act-send">${kdsEsc(counterTr('Continuer'))}</button></div></div>
  </div>`;
}
function takeawayDraftCards() { const now = takeawayCopy(); return (now ? takeawayDraftCard(now, 'now') : '') + takeawayWaiting.map((w, i) => takeawayDraftCard(w, i)).join(''); }
/* Début de renderCart : le client d'abord (sa récompense peut changer la remise), puis la carte du tableau. */
function takeawayCartPainted() {
  try { renderSaleClient(); } catch (_) {}
  if (mode === 'vrap' && vrapView === 'board' && vrapEditingNum == null) { try { renderVrapBoard(); } catch (_) {} }
}
/* La journée gardée (caisse/offline.js) : le panier et sa remise y sont déjà, voici le reste. */
function takeawayKeep() { const now = takeawayCopy(); if (now) { delete now.cart; delete now.discount; } return now || takeawayWaiting.length ? { now, waiting: takeawayWaiting } : undefined; }
function takeawayRestore(d) {
  const kept = (d && d.vrapTyped) || {};
  takeawayWaiting.length = 0;
  (Array.isArray(kept.waiting) ? kept.waiting : []).forEach(w => { if (w && Array.isArray(w.cart)) takeawayWaiting.push(w); });
  takeawayDraft.client = null;
  if (vrapEditingNum != null || !cart.length) return;
  if (kept.now) takeawayPut({ ...kept.now, cart: JSON.parse(JSON.stringify(cart)), discount: vrapDiscount });
  else if (cart.every(l => l && l.kind === 'fee')) currentOrder().replaceCart([]);
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('kiwi:tender-gate', (e) => {
    const d = e && e.detail;
    if (d && typeof d.hold === 'function') d.hold(counterTenderGate(d.method));
  });
}
/* The classic panel: its row follows the bill (any repaint of the lines), and
   its button opens the editor. */
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('#rp-comment [data-cf-edit]')) counterCommentEdit();
  });
  document.addEventListener('DOMContentLoaded', () => {
    const items = document.getElementById('rp-items');
    try { counterCommentPaint(); } catch (_) {}
    if (items && typeof MutationObserver === 'function') new MutationObserver(() => { try { counterCommentPaint(); } catch (_) {} }).observe(items, { childList: true });
  });
}
