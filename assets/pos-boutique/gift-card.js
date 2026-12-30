/* Caisse boutique · « Carte cadeau ». La cliente paie maintenant une somme
 * qu'une autre personne dépensera plus tard.
 *
 * Aucun article ne sort. Le registre des avoirs inscrit une dette (action
 * « gift » de /api/store-credits, functions/api/_gift-cards.js) et la carte se
 * dépense ensuite comme n'importe quel avoir, au paiement, par son code.
 *
 *   · L'ARGENT COMPTE LE JOUR OÙ IL ENTRE, une seule fois, comme un acompte :
 *     une ligne « Carte cadeau » au journal de la caisse et au serveur, dans
 *     son moyen (espèces, carte, virement). Dépensée, la carte vaut 0, comme un
 *     avoir. Jusqu'au 25 décembre 2026 la vente de la carte attendait d'être
 *     dépensée pour compter, et la dépense valait déjà 0 : ces dirhams
 *     n'entraient jamais dans le chiffre, et une carte réglée au TPE manquait
 *     au Z. Un commerce « à la vente » (revenueAtSale) compte, lui, les
 *     articles le jour où la carte les paie, et laisse cette ligne de côté.
 *   · Payée en espèces, la somme est au tiroir du poste avec les ventes ;
 *     la clôture l'attend et la nomme (« Cartes cadeaux vendues »).
 *   · Les espèces demandent une caisse ouverte (sinon l'argent n'aurait pas de
 *     poste où entrer). Carte et virement, non.
 *   · Créer une dette demande l'accord d'un responsable, comme un avoir : son
 *     code, vérifié par le serveur, lié à cette carte et à ce montant.
 *   · Un identifiant de requête gardé tant que le montant et le moyen ne
 *     changent pas : une réponse perdue se rejoue sans vendre deux cartes, et
 *     sans redemander le code.
 *   · La carte s'imprime sur le papier du bon d'avoir, titrée « CARTE CADEAU »
 *     (KiwiReceipt.printVoucher, `gift: true`).
 *   · En démo, rien ne part au registre : un code d'exemple s'affiche.
 * tools/gift-card-sheet-browser-test.mjs, tools/gift-card-test.mjs, tools/gift-card-money-test.mjs */

export const GIFT_PRESETS = [100, 200, 300, 500];
export const GIFT_MIN = 10;
export const GIFT_MAX = 20000;
const METHODS = [['cash', 'Espèces'], ['card', 'Carte'], ['transfer', 'Virement']];

const tr = (x) => { try { return (globalThis.window?.KiwiCaisseLang || { tr: (y) => y }).tr(x); } catch (_) { return x; } };
const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cents = (v) => Math.round((+v || 0) * 100);

/* Le dernier jour où la carte paie : la veille de la bascule (05:00) qui la ferme. */
export function giftLastDay(expiresAt) {
  const t = Number(expiresAt) || 0;
  if (!t) return '';
  const d = new Date(t - 5 * 3600000 - 1);
  if (d.getFullYear() >= 2900) return tr('Sans date limite');
  return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}

/* Ce que la caisse dit quand le registre refuse. Rien n'a été vendu. */
export function giftErrorText(code) {
  if (code === 'manager-cancelled') return tr('Accord du responsable annulé. Rien n’a été vendu.');
  if (code === 'manager-required' || code === 'http-403') return tr('L’accord d’un responsable est nécessaire pour vendre une carte cadeau.');
  if (code === 'bad-amount') return tr('Une carte cadeau vaut entre 10 et 20 000 MAD.');
  if (code === 'subscription-pending' || code === 'http-402') return tr('Abonnement en attente : la carte n’a pas été vendue.');
  return tr('Registre des avoirs injoignable. Rien n’a été vendu.');
}

/* Vendre une carte crée une dette : le responsable frappe son code, le serveur
   le vérifie (/api/pin/verify) et rend un accord lié à CETTE carte (« gift:<id> »)
   et à CE montant, que /api/store-credits relit. Le code, lui, ne voyage pas. */
export function giftApproval(amountCents, requestId, fmt) {
  return new Promise((resolve, reject) => {
    const refuse = (code) => { const error = new Error(code); error.code = code; reject(error); };
    const w = globalThis.window;
    if (!w || typeof w.requireManager !== 'function') { refuse('manager-required'); return; }
    w.requireManager(tr('Carte cadeau') + ' · ' + fmt(amountCents / 100), (manager) => resolve((manager && manager.approval) || ''),
      { kind: 'refund', refundId: requestId, originalSaleId: 'gift:' + requestId, amountCents, refundMethod: 'avoir' },
      { onCancel: () => refuse('manager-cancelled') });
  });
}

/* L'argent d'une carte vendue, comme la caisse range un règlement : un moyen,
   aucun article. Son id suit la carte : rejouée, elle ne compte pas deux fois,
   et le serveur retrouve la carte depuis cette ligne (_gift-cards.js ›
   giftCardOfSale). Le code vaut de l'argent : seules ses quatre dernières
   lettres servent de numéro. */
const JOURNAL = { cash: 'espèces', card: 'carte', transfer: 'virement' };
export function giftSale(credit, amount, method, by, at) {
  const m = JOURNAL[method] || 'espèces';
  return { id: 'CC-' + String(credit.code || '').slice(-4), syncId: 'sale-' + String(credit.id || credit.code || '').replace(/^gift:/, ''),
    tenderVersion: 2, at: new Date(at), clientId: null, by: String(by || '').slice(0, 80), kind: 'carte-cadeau',
    methods: m, parts: [{ m, amount }], lines: [], total: amount };
}
/* La même, comme /api/sale la reçoit. Le libellé porte le « CC- » de la carte :
   une vente ordinaire a le nom de son premier article, et une boutique peut
   tenir un article « Carte cadeau » à son catalogue. */
export function giftSalePost(sale, method) {
  const amountCents = cents(sale.total);
  return { id: sale.syncId, amount: sale.total, amountCents, method, paymentParts: [{ method, amountCents }], ticketAmountCents: amountCents,
    label: 'Carte cadeau ' + sale.id, ref: sale.id, time: sale.at, channel: 'counter' };
}

/* t = { shift(), real(), name() caissière, now(), sold(vente, envoi) la range au
 *       journal et l'envoie, fmt(MAD), toast(msg), request(body) = creditRequest,
 *       intent(prefix), refresh() relit les avoirs } */
export function bqGiftCardFor(t) {
  let veil = document.getElementById('bq-gift-card-sheet');
  if (!veil) {
    veil = document.createElement('div');
    veil.className = 'modal-veil';
    veil.id = 'bq-gift-card-sheet';
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-modal', 'true');
    document.body.appendChild(veil);
  }
  let amount = GIFT_PRESETS[1], method = 'cash', holder = '', pending = null, busy = false, sold = null;
  const key = () => method + ':' + cents(amount);

  const paintForm = () => {
    veil.innerHTML = `
      <div class="modal">
        <h3 class="modal-title">${escHtml(tr('Carte cadeau'))}</h3>
        <p class="modal-subtle">${escHtml(tr('Encaissée maintenant, dépensée plus tard, en une ou plusieurs fois.'))}</p>
        <div class="cm-reasons">${GIFT_PRESETS.map((v) => `<button type="button" class="cm-reason${cents(v) === cents(amount) ? ' is-active' : ''}" data-gc-preset="${v}">${escHtml(t.fmt(v))}</button>`).join('')}</div>
        <div class="cash-input-row" style="margin:10px 0;">
          <label class="cash-input-label" for="gc-amount">${escHtml(tr('Montant'))}</label>
          <input class="cash-input mono" id="gc-amount" type="number" inputmode="decimal" min="${GIFT_MIN}" max="${GIFT_MAX}" step="1" value="${amount || ''}" />
        </div>
        <div class="cm-type">${METHODS.map(([m, label]) => `<button type="button" class="cm-type-btn${m === method ? ' is-active' : ''}" data-gc-method="${m}"><span class="cm-type-label">${escHtml(tr(label))}</span></button>`).join('')}</div>
        <div class="cm-custom-wrap">
          <label class="cash-input-label" for="gc-holder">${escHtml(tr('Pour qui (facultatif)'))}</label>
          <input class="cm-custom-input" id="gc-holder" type="text" maxlength="120" value="${escHtml(holder)}" placeholder="${escHtml(tr('Ex. Pour Salma'))}" autocomplete="off" enterkeyhint="done" />
        </div>
        <div class="modal-actions is-visible">
          <button type="button" class="ma-btn secondary" data-gc-cancel style="flex:1;">${escHtml(tr('Annuler'))}</button>
          <button type="button" class="ma-btn primary" data-gc-sell style="flex:2;"${busy ? ' disabled' : ''}><span>${escHtml(tr('Vendre la carte') + ' · ' + t.fmt(amount || 0))}</span></button>
        </div>
      </div>`;
  };
  const paintDone = () => {
    const c = sold;
    veil.innerHTML = `
      <div class="modal">
        <h3 class="modal-title">${escHtml(tr('Carte cadeau vendue'))}</h3>
        <p class="modal-subtle">${escHtml(c.customerName && c.customerName !== 'Porteur du bon' ? c.customerName : tr('Au porteur'))} · ${escHtml(t.fmt(c.amountCents / 100))}</p>
        <div class="cash-input-row" style="margin:14px 0;flex-direction:column;align-items:flex-start;gap:4px;">
          <span class="cash-input-label">${escHtml(tr('Code de la carte'))}</span>
          <strong class="mono" data-gc-code style="font-size:26px;letter-spacing:0.04em;">${escHtml(c.code)}</strong>
          <span class="cash-input-label">${escHtml(tr("Valable jusqu'au"))} ${escHtml(giftLastDay(c.expiresAt))}</span>
        </div>
        <div class="modal-actions is-visible">
          <button type="button" class="ma-btn secondary" data-gc-cancel style="flex:1;">${escHtml(tr('Terminé'))}</button>
          <button type="button" class="ma-btn primary" data-gc-print style="flex:2;"><span>${escHtml(tr('Imprimer la carte'))}</span></button>
        </div>
      </div>`;
  };
  const readForm = () => {
    const a = veil.querySelector('#gc-amount'); if (a) amount = Math.round(parseFloat(a.value) || 0);
    const h = veil.querySelector('#gc-holder'); if (h) holder = String(h.value || '').trim().slice(0, 120);
  };
  const close = () => veil.classList.remove('is-open');

  const sell = async () => {
    if (busy) return;
    readForm();
    if (!(amount >= GIFT_MIN && amount <= GIFT_MAX)) { t.toast(tr('Une carte cadeau vaut entre 10 et 20 000 MAD.')); return; }
    if (method === 'cash' && !t.shift()) { t.toast(tr('Ouvrez la caisse avant d’encaisser des espèces.')); return; }
    if (!pending || pending.key !== key()) pending = { key: key(), id: t.intent('gift') };
    busy = true; paintForm();
    let credit = null;
    try {
      if (!t.real()) {
        credit = { id: pending.id, code: 'CC-DEMO' + Math.random().toString(36).slice(2, 7).toUpperCase(), amountCents: cents(amount),
          balanceCents: cents(amount), customerName: holder || 'Porteur du bon', expiresAt: Date.now() + 365 * 86400000, createdAt: Date.now() };
      } else {
        if (pending.approval == null) pending.approval = await giftApproval(cents(amount), pending.id, t.fmt);
        const data = await t.request({ action: 'gift', id: pending.id, amountCents: cents(amount), method, customerName: holder, approval: pending.approval });
        credit = data && data.credit;
      }
    } catch (error) {
      const code = error && error.code;
      if (pending && (code === 'manager-required' || code === 'manager-cancelled')) pending.approval = null;   // un accord refusé ou annulé se redemande
      busy = false; paintForm();
      t.toast(giftErrorText(error && error.code));
      return;
    }
    busy = false;
    if (!credit || !credit.code) { paintForm(); t.toast(giftErrorText('')); return; }
    if (t.real()) {
      const sale = giftSale(credit, cents(amount) / 100, method, t.name(), t.now());
      t.sold(sale, giftSalePost(sale, method));
    }
    pending = null; sold = credit;
    try { t.refresh(); } catch (_) {}
    t.toast(tr('Carte cadeau vendue') + ' · ' + credit.code);
    paintDone();
    if (t.drawer && method === 'cash') t.drawer();
  };
  const print = () => {
    const K = globalThis.window?.KiwiReceipt;
    if (!sold || !K || !K.printVoucher) { t.toast(tr('Impression indisponible sur cet appareil')); return; }
    K.printVoucher({ gift: true, code: sold.code, amount: sold.amountCents / 100, balance: sold.balanceCents / 100,
      holderName: sold.customerName && sold.customerName !== 'Porteur du bon' ? sold.customerName : '', motif: tr('Carte cadeau'), from: '',
      at: sold.createdAt || Date.now(), until: sold.expiresAt, untilText: giftLastDay(sold.expiresAt) }).then(
      (r) => t.toast(tr(r && r.ok ? (r.queued ? 'Carte envoyée à l’imprimante' : 'Carte imprimée') : 'Impression échouée')),
      () => t.toast(tr('Impression échouée')));
  };

  veil.onclick = (e) => {
    if (e.target === veil || e.target.closest('[data-gc-cancel]')) { if (!busy) close(); return; }
    if (sold) { if (e.target.closest('[data-gc-print]')) print(); return; }
    const p = e.target.closest('[data-gc-preset]');
    if (p) { readForm(); amount = +p.dataset.gcPreset; paintForm(); return; }
    const m = e.target.closest('[data-gc-method]');
    if (m) { readForm(); method = m.dataset.gcMethod; paintForm(); return; }
    if (e.target.closest('[data-gc-sell]')) sell();
  };
  veil.oninput = (e) => {
    if (!e.target.matches('#gc-amount')) return;
    amount = Math.round(parseFloat(e.target.value) || 0);
    veil.querySelectorAll('[data-gc-preset]').forEach((b) => b.classList.toggle('is-active', cents(b.dataset.gcPreset) === cents(amount)));
    const label = veil.querySelector('[data-gc-sell] span'); if (label) label.textContent = tr('Vendre la carte') + ' · ' + t.fmt(amount || 0);
  };
  veil.onkeydown = (e) => { if (e.key === 'Enter' && e.target.matches('input') && !sold) { e.preventDefault(); sell(); } };
  paintForm();
  veil.classList.add('is-open');
  return { sell, close, el: veil };
}
