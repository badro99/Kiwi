/* Mouvements de caisse de la caisse maison : sorties (achat fournisseur,
 * dépôt banque, avance, une dépense du jour) et entrées (appoint de monnaie).
 *
 * La caisse restaurant les tient depuis longtemps (caisse-accounting/drawer.js)
 * et les commerçants s'en servent pour noter leurs dépenses payées dans le
 * tiroir. La caisse maison n'en avait aucun : la clôture attendait
 * fond + espèces, donc une dépense payée en liquide passait pour un écart, et
 * le rapport du jour envoyait `cashMovements: []`.
 *
 * Les mouvements vivent sur le poste (kiwi:bqShift) : ils naissent avec lui,
 * partent dans le Z à la clôture et s'effacent avec lui. Chaque mouvement est
 * aussi annoncé au rapprochement (KiwiCashSessions, événement `movement`),
 * comme côté restaurant. Le sens et les motifs sont ceux de la caisse
 * restaurant, mêmes mots, mêmes traductions (caisse-lang.js). */

import { mountPicker, NEW } from '../till-categories.js?v=14';
import { DRAWER, GOODS, mountPaid, newPaidId, paidState, pt, sendPaid } from '../till-paid.js?v=2';

/* Une sortie se classe avec la grille de Dépenses (till-categories.js) : la
   catégorie part avec le mouvement, le détail tapé reste le motif. L'entrée
   garde ses motifs. */
const REASONS = {
  out: ['Achat fournisseur', 'Dépôt banque', 'Avance personnel', 'Autre'],
  in: ['Appoint monnaie', 'Correction', 'Autre'],
};
const tr = (x) => (globalThis.window?.KiwiCaisseLang || { tr: (y) => y }).tr(x);
const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cents = (v) => Math.round((+v || 0) * 100);

/* Les mouvements d'un poste, propres : un montant positif au centime, un sens. */
export function mzMoves(shift) {
  return (shift && Array.isArray(shift.moves) ? shift.moves : [])
    .filter((m) => m && (m.type === 'in' || m.type === 'out') && cents(m.amount) > 0);
}

/* Entrées et sorties du poste, additionnées en centimes entiers. */
export function mzMoveTotals(shift) {
  let inC = 0, outC = 0;
  mzMoves(shift).forEach((m) => { if (m.type === 'in') inC += cents(m.amount); else outC += cents(m.amount); });
  return { movesIn: inC / 100, movesOut: outC / 100 };
}

/* Ce que KiwiDayReport.build lit dans session.cashMovements. */
export function mzReportMoves(shift) {
  return mzMoves(shift).map((m) => ({ ts: +m.ts, type: m.type, amount: cents(m.amount) / 100, reason: String(m.reason || 'Autre') }));
}

/* Ce que le service a réglé sans toucher au tiroir (supermarché) : gardé à part,
   affiché avec les autres, jamais additionné ni envoyé au Z. */
export function mzOffMoves(shift) {
  return (shift && Array.isArray(shift.offMoves) ? shift.offMoves : []).filter((m) => m && cents(m.amount) > 0);
}

/* Ouvre la feuille. ctx : { shift() , save(), emit(kind, cents, reason, who),
 * expected() en MAD, fmt(MAD), toast(msg), actor() nom, off() vrai si coupé,
 * approve(label, kind, go(who)) : le code qui autorise le mouvement }. */
export function openMzCashMove(ctx) {
  if (ctx.off && ctx.off()) { ctx.toast(tr('Mouvements de caisse désactivés pour cet établissement')); return; }
  const shift = ctx.shift();
  if (!shift) return;
  let veil = document.getElementById('mz-cash-move-sheet');
  if (!veil) {
    veil = document.createElement('div');
    veil.className = 'modal-veil';
    veil.id = 'mz-cash-move-sheet'; /* pas l'id du bouton de la caisse : getElementById rendait le bouton et la feuille s'y peignait */
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-modal', 'true');
    document.body.appendChild(veil);
  }
  let type = 'out', reason = REASONS.out[0], picker = null, paid = null;
  const L = () => { const l = globalThis.window?.KiwiCaisseLang?.get?.(); return l === 'en' || l === 'ar' ? l : 'fr'; };
  const paint = () => {
    const list = mzMoves(ctx.shift()).concat(mzOffMoves(ctx.shift())).sort((a, b) => b.ts - a.ts);
    veil.innerHTML = `
      <div class="modal">
        <h3 class="modal-title">${escHtml(tr('Mouvement de caisse'))}</h3>
        <p class="modal-subtle"><span>${escHtml(tr('Caisse actuelle'))}</span> · <span class="mono">${escHtml(ctx.fmt(ctx.expected()))}</span></p>
        <div class="cm-type">
          <button class="cm-type-btn" data-mzcm-type="out"><span class="cm-type-label">${escHtml(tr('Sortie'))}</span></button>
          <button class="cm-type-btn" data-mzcm-type="in"><span class="cm-type-label">${escHtml(tr('Entrée'))}</span></button>
        </div>
        <div class="cash-input-row" style="margin-bottom:10px;">
          <label class="cash-input-label" for="mzcm-amount">${escHtml(tr('Montant'))}</label>
          <input class="cash-input mono" id="mzcm-amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0" />
        </div>
        <div class="tp" data-mzcm-paid hidden></div>
        <div class="cm-reasons">${REASONS[type].map((r) => `<button class="cm-reason" data-mzcm-reason="${escHtml(r)}">${escHtml(tr(r))}</button>`).join('')}</div>
        <div class="tp" data-mzcm-more hidden></div>
        <div class="cm-custom-wrap">
          <label class="cash-input-label" for="mzcm-custom">${escHtml(tr(type === 'in' ? "Précisez le motif de l'entrée" : 'Précisez le motif de la sortie'))}</label>
          <input class="cm-custom-input" id="mzcm-custom" type="text" maxlength="80" placeholder="${escHtml(tr(type === 'in' ? "Ex. Fond d'appoint, remboursement..." : 'Ex. Pain, taxi, courses, réparation...'))}" autocomplete="off" enterkeyhint="done" />
        </div>
        <div class="modal-actions is-visible">
          <button class="ma-btn secondary" data-mzcm-cancel style="flex:1;">${escHtml(tr('Annuler'))}</button>
          <button class="ma-btn primary" data-mzcm-confirm style="flex:2;"><span>${escHtml(tr('Enregistrer'))}</span></button>
        </div>
        <div class="cm-list-wrap">
          <div class="cm-list-label">${escHtml(tr('Mouvements ce service'))}</div>
          <div class="cm-list">${list.length ? list.map((m) => {
            const d = new Date(+m.ts);
            const hm = ((w) => String(w.getHours()).padStart(2, '0') + ':' + String(w.getMinutes()).padStart(2, '0'))(globalThis.window?.KiwiDayReport?.wall?.(d) || d);
            return `<div class="cm-row"><span class="cm-row-reason">${escHtml(m.reason)}${m.by ? ` · <span style="opacity:0.8">${escHtml(m.by)}</span>` : ''}${m.source ? ` · <span style="opacity:0.8" data-nolang>${escHtml([pt(m.source, L()), pt(paidState('', m.id) || 'off', L())].join(' · '))}</span>` : ''}</span>`
              + `<span class="cm-row-time">${hm}</span><span class="cm-row-amt cm-row-amt--${m.type}">${m.type === 'in' ? '+ ' : '− '}${escHtml(ctx.fmt(m.amount))}</span></div>`;
          }).join('') : `<div class="cm-empty">${escHtml(tr('Aucun mouvement enregistré.'))}</div>`}</div>
        </div>
      </div>`;
    veil.querySelectorAll('[data-mzcm-type]').forEach((b) => b.classList.toggle('is-active', b.dataset.mzcmType === type));
    veil.querySelectorAll('[data-mzcm-reason]').forEach((b) => b.classList.toggle('is-active', b.dataset.mzcmReason === reason));
    const out = type === 'out', top = veil.querySelector('[data-mzcm-paid]'), cats = veil.querySelector('.cm-reasons');
    paid = null;
    if (top && out && ctx.market) {
      top.hidden = false;
      const bank = (s) => { const b = cats.querySelector('[data-till-cat=bank]'); if (b) b.hidden = s !== DRAWER; };   /* un dépôt sort toujours du tiroir */
      paid = mountPaid(top, veil.querySelector('[data-mzcm-more]'), { lang: L, onChange: (s) => { if (picker) { if (s !== DRAWER && picker.pick === 'bank') picker.drop(); picker.refresh(); } bank(s); } });
    }
    picker = out ? mountPicker(cats, { idPrefix: 'mzcm', shop: true, market: !!ctx.market, amountInput: veil.querySelector('#mzcm-amount'), ...(ctx.market ? { goods: GOODS, preset: ctx.preset,
      onPayee: (p) => paid && paid.supplier(p && p.kind === 'supplier' ? p : null), supplierNew: (l) => pt('newSupplier', l), staffNote: (l) => (paid && paid.source !== DRAWER ? pt('staffOff', l) : '') } : {}) }) : null;
    if (ctx.preset && ctx.preset.amount > 0 && out) veil.querySelector('#mzcm-amount').value = String(ctx.preset.amount);
    const wrap = veil.querySelector('.cm-custom-wrap'); if (wrap) wrap.hidden = !!picker || reason !== 'Autre';
  };
  const close = () => veil.classList.remove('is-open');
  const confirm = () => {
    const amount = cents(parseFloat((veil.querySelector('#mzcm-amount') || {}).value)) / 100;
    if (!(amount > 0)) { ctx.toast(tr('Saisissez un montant')); return; }
    const custom = String((veil.querySelector('#mzcm-custom') || {}).value || '').trim().slice(0, 80);
    const picked = picker ? picker.read() : null;
    if (picked && !picked.ok) { ctx.toast(picked.message); return; }
    if (!picked && reason === 'Autre' && !custom) {
      ctx.toast(tr(type === 'in' ? "Précisez le motif de l'entrée" : 'Précisez le motif de la sortie'));
      return;
    }
    const how = paid && picked ? paid.read() : null, off = !!how && how.source !== DRAWER, seller = picked && picked.payee && picked.payee.kind === 'supplier' ? picked.payee : null;
    if (off && how.source === 'later' && !seller) { ctx.toast(pt('needSupplier', L())); return; }
    const said = picked ? picked.reason : reason === 'Autre' ? custom : reason;
    const category = picked ? picked.category : '';
    /* Une sortie de caisse justifie un tiroir plus léger : sans code, quiconque
       devant une caisse ouverte pouvait couvrir un manque. Comme le restaurant
       (requireTillOperator), le mouvement n'existe qu'une fois approuvé, et il
       porte le nom de celui qui l'a approuvé. ctx.approve refuse (fermé) quand
       le portier manque sur une vraie boutique. */
    const asked = ctx.approve(`${tr(type === 'in' ? 'Entrée' : 'Sortie')} · ${ctx.fmt(amount)} · ${said}${off ? ' · ' + pt(how.source, L()) : ''}`, type, (who) => {
      const s = ctx.shift();
      if (!s) { close(); return; }
      if (off) {
        const at = Date.now(), id = newPaidId(), detail = String((veil.querySelector('#mzcm-detail') || {}).value || '').trim().slice(0, 80);
        const kept = !ctx.real || !ctx.real() || sendPaid({ id, method: how.source, category, amountCents: cents(amount), occurredAt: at, note: detail,
          ...(seller ? { supplierId: seller.id === NEW ? '' : seller.id, supplierName: seller.name, goods: how.goods } : {}), ...(how.source === 'later' ? { dueDays: how.days } : {}),
          ...(picked.payee && !seller ? { payeeName: picked.payee.name } : {}) });
        if (!kept) { ctx.toast(pt('refused', L())); return; }
        s.offMoves = mzOffMoves(s).concat([{ id, ts: at, type: 'out', amount, reason: said, source: how.source, by: String((who && who.name) || ctx.actor() || '').slice(0, 80) }]);
        ctx.save(); ctx.toast(`${ctx.fmt(amount)} · ${said} · ${pt(how.source, L())}`); close();
        return;
      }
      const move = { id: 'mzcm-' + Date.now(), ts: Date.now(), type, amount, reason: said, by: String((who && who.name) || ctx.actor() || '').slice(0, 80) };
      if (category) move.category = category;
      const payee = picked && picked.counterpartyActorId ? picked.counterpartyActorId : '';
      if (payee) move.payee = payee;
      s.moves = mzMoves(s).concat([move]);
      ctx.save();
      try { ctx.emit(type, cents(amount), move.reason, who, category, payee, how && seller ? { payeeGoods: how.goods, payeeName: seller.name } : null); } catch (_) {}
      ctx.toast(`${tr(type === 'in' ? 'Entrée' : 'Sortie')} · ${ctx.fmt(amount)} · ${move.reason}`);
      close();
      if (ctx.drawer) ctx.drawer();   /* le supermarché : l'argent bouge, le tiroir s'ouvre */
    });
    if (asked === false) ctx.toast(tr('Code manager ou propriétaire requis'));
  };
  veil.onclick = (e) => {
    if (e.target === veil || e.target.closest('[data-mzcm-cancel]')) { close(); return; }
    const t = e.target.closest('[data-mzcm-type]');
    if (t) {
      const keep = (veil.querySelector('#mzcm-amount') || {}).value || '';
      type = t.dataset.mzcmType; reason = REASONS[type][0]; paint();
      const a = veil.querySelector('#mzcm-amount'); if (a) a.value = keep;
      return;
    }
    const r = e.target.closest('[data-mzcm-reason]');
    if (r) {
      const keep = (veil.querySelector('#mzcm-amount') || {}).value || '';
      reason = r.dataset.mzcmReason; paint();
      const a = veil.querySelector('#mzcm-amount'); if (a) a.value = keep;
      const c = veil.querySelector('#mzcm-custom'); if (c && reason === 'Autre') c.focus();
      return;
    }
    if (e.target.closest('[data-mzcm-confirm]')) confirm();
  };
  veil.onkeydown = (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); confirm(); } };
  paint();
  veil.classList.add('is-open');
  /* Le montant prend le focus à l'ouverture, sauf si la personne a déjà touché la
     feuille (montant tapé, catégorie choisie) : sinon ce minuteur volait le focus
     et remontait la feuille sous le doigt, les lettres suivantes tombant dans le montant. */
  setTimeout(() => {
    const a = veil.querySelector('#mzcm-amount');
    const on = typeof document !== 'undefined' ? document.activeElement : null;
    if (a && !(on && typeof veil.contains === 'function' && veil.contains(on))) a.focus();
  }, 60);
}

/* La caisse maison branchée sur la feuille. pos-maison.js ne passe que ses
 * accesseurs : t = { shift(), save(), cashToday() espèces du jour en MAD,
 * real() vraie boutique, emit(type, extra) = bqCashEvent, name() caissière,
 * fmt, toast }. L'attendu est celui de la clôture : fond + espèces + entrées −
 * sorties. Sur une vraie boutique, le code responsable (vérifié par le
 * serveur) autorise chaque mouvement ; sans portier, rien n'est écrit. */
export function mzCashMoveFor(t, preset) {
  const off = () => { try { const C = window.KiwiConfig; return !!(C && typeof C.off === 'function' && (C.off('cash-move') || C.off('cashMove'))); } catch (_) { return false; } };
  const expected = () => { const s = t.shift(), mv = mzMoveTotals(s); return Math.round(((s ? +s.float || 0 : 0) + (+t.cashToday() || 0) + mv.movesIn - mv.movesOut) * 100) / 100; };
  openMzCashMove({
    shift: t.shift, save: t.save, off, expected, fmt: t.fmt, toast: t.toast, actor: t.name, drawer: t.drawer, market: t.market, real: t.real, preset: t.market ? preset : null,
    approve: (label, kind, go) => {
      if (!t.real()) { go(null); return true; }
      if (typeof window.requireManager !== 'function') return false;
      if (window.KiwiAuthAct) window.KiwiAuthAct({ kind: kind === 'in' ? 'cash_in' : 'cash_out', key: kind === 'in' ? 'act.cash_in' : 'act.cash_out', args: { amount: label } });
      window.requireManager(label, go);
      return true;
    },
    emit: (kind, amountCents, reason, who, category, payee, more) => t.emit('movement', Object.assign({ movementKind: kind, movementAmountCents: amountCents, movementReason: reason, expectedCents: Math.round(expected() * 100) },
      who && who.id ? { actorId: String(who.id).slice(0, 96) } : {}, category ? { movementCategory: category } : {}, payee ? { counterpartyActorId: payee } : {}, more || {})),
  });
}
