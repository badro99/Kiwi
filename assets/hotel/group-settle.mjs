/* B34 · Hotel Chellah QA, 29 Nov. A tour-operator group could only leave room by
 * room, and nothing recorded what the agency paid: the pre-invoice stayed at
 * 7 200 MAD owed forever. Two blocks in the dossier, under the pre-invoice:
 *  - « Départ du groupe »: every room still in house leaves in one gesture.
 *    Rooms sold to the agency are billed to its account (no code), a late
 *    departure is answered once for the whole group, and a room with its own
 *    unpaid balance is left in house and named, to settle on its note.
 *  - « Règlements de l'agence »: what the agency owes on this dossier, what it
 *    paid (transfer, cheque, cash, card), what is left. A payment is never
 *    edited or deleted, only voided with a reason. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const METHODS = ['transfer', 'cheque', 'cash', 'card'];

function methodLabel(tx, m) {
  return { transfer: tx('Virement'), cheque: tx('Chèque'), cash: tx('Espèces'), card: tx('Carte') }[m] || m;
}

function sheet(kit, title, desc, body, wire) {
  return new Promise(resolve => {
    const modal = kit.modal({ title, desc, body });
    const form = modal.el.querySelector('form');
    let done = false;
    const finish = value => { if (done) return; done = true; observer.disconnect(); modal.close(); resolve(value); };
    const observer = new MutationObserver(() => { if (!modal.el.classList.contains('in') || !modal.el.isConnected) finish(null); });
    observer.observe(modal.el, { attributes: true, attributeFilter: ['class', 'style'] });
    wire(form, finish);
  });
}

/* Which rooms the group button acts on: in house now. */
export function inHouseRooms(data) {
  return (data?.source?.rooms || []).filter(r => r.status === 'checked_in');
}

/* What each account owes on this dossier, from the draft on screen. */
export function accountBalances(draft, payments) {
  const paid = new Map();
  for (const p of payments || []) if (p && !p.voidedAt && p.amountCents > 0) paid.set(p.payer, (paid.get(p.payer) || 0) + p.amountCents);
  return (draft?.payers || []).filter(p => String(p.id).startsWith('account:'))
    .map(p => ({ id: p.id, name: p.name, dueCents: p.amountCents, paidCents: paid.get(p.id) || 0, leftCents: Math.max(0, p.amountCents - (paid.get(p.id) || 0)) }));
}

export function panelHtml({ data, tx, money, today }) {
  const rooms = inHouseRooms(data), draft = data.stale ? data.preview : (data.saved?.draft || data.preview);
  const balances = draft ? accountBalances(draft, data.payments) : [];
  const late = rooms.filter(r => r.checkOut && r.checkOut < today).length;
  const depart = rooms.length ? `<article class="hx-billing-notice" data-hx-group-depart-box><b>${tx('Départ du groupe')}</b>
    <p>${tx('{n} chambre(s) encore en maison. Les chambres vendues à l’agence sont facturées à son compte, sans code.', { n: rooms.length })}${late ? ' ' + tx('{n} chambre(s) après la date prévue : vous choisirez une fois pour tout le groupe.', { n: late }) : ''}</p>
    <div class="hx-room-form-actions"><button data-activation=write type="button" class="hx-btn atlas" data-hx-group-depart>${tx('Enregistrer le départ du groupe · {n} chambre(s)', { n: rooms.length })}</button></div></article>` : '';
  if (!balances.length) return depart;
  const list = (data.payments || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0));
  const payerName = id => esc(balances.find(b => b.id === id)?.name || tx('Compte'));
  const options = balances.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
  const firstLeft = balances[0]?.leftCents || 0;
  return `${depart}<section class="hx-billing" data-hx-agency-pay><header class="hx-commercial-hero"><div><span class="hx-commercial-eyebrow">${tx('RÈGLEMENTS DE L’AGENCE')}</span><h2>${tx('Ce que l’agence doit sur ce dossier.')}</h2><p>${tx('Un virement, un chèque ou des espèces de l’agence se saisissent ici, pour tout le groupe.')}</p></div></header>
    <div class="hx-billing-summary">${balances.map(b => `<span>${esc(b.name)} · ${tx('dû')} <b dir="ltr">${money(b.dueCents)} MAD</b> · ${tx('reçu')} <b dir="ltr">${money(b.paidCents)} MAD</b> · ${tx('reste')} <b dir="ltr" data-hx-agency-left="${esc(b.id)}">${money(b.leftCents)} MAD</b></span>`).join('')}</div>
    ${list.length ? `<div class="hx-dossier-rooms">${list.map(p => `<article${p.voidedAt ? ' style="opacity:.55"' : ''}><b dir="ltr">${money(p.amountCents)} MAD</b><span>${esc(p.date)} · ${esc(methodLabel(tx, p.method))}${p.reference ? ' · ' + esc(p.reference) : ''} · ${payerName(p.payer)}</span>${p.voidedAt ? `<span>${tx('Annulé')} · ${esc(p.voidReason || '')}</span>` : `<button data-activation=write type="button" class="hx-btn ghost" data-hx-pay-void="${esc(p.id)}">${tx('Annuler ce règlement')}</button>`}</article>`).join('')}</div>` : `<p>${tx('Aucun règlement de l’agence enregistré.')}</p>`}
    <form data-hx-pay-form class="hx-room-form hx-type-form">
      ${balances.length > 1 ? `<label><span>${tx('Payeur')}</span><select name="payer">${options}</select></label>` : `<input type="hidden" name="payer" value="${esc(balances[0].id)}">`}
      <label><span>${tx('Montant reçu · MAD')}</span><input name="amount" inputmode="decimal" dir="ltr" value="${firstLeft ? (firstLeft / 100).toFixed(2) : ''}" required></label>
      <label><span>${tx('Moyen')}</span><select name="method">${METHODS.map(m => `<option value="${m}">${esc(methodLabel(tx, m))}</option>`).join('')}</select></label>
      <label><span>${tx('Référence (n° de virement, de chèque)')}</span><input name="reference" maxlength="120"></label>
      <label><span>${tx('Date de réception')}</span><input name="date" type="date" value="${esc(today)}" required></label>
      <p role="status" data-hx-pay-error></p>
      <div class="hx-room-form-actions"><button data-activation=write type="submit" class="hx-btn atlas">${tx('Enregistrer le règlement')}</button></div>
    </form></section>`;
}

function payError(tx, code) {
  if (code === 'payment-exceeds-balance') return tx('Ce montant dépasse ce que le compte doit encore sur ce dossier.');
  if (code === 'payments-stale') return tx('Un autre appareil a enregistré un règlement. Rouvrez le dossier.');
  if (code === 'payment-amount-invalid') return tx('Montant invalide.');
  if (code === 'payment-date-invalid') return tx('Date invalide.');
  if (code === 'void-reason-required') return tx('Indiquez le motif de l’annulation.');
  return tx('Enregistrement refusé. Vérifiez les montants et les payeurs.');
}

/* Wires both blocks. `request(url, opts)` is the editor's authenticated fetch;
 * `onBooking(booking)` keeps the reception cache current; `reopen()` repaints
 * the dossier from the server. */
export function wirePanel({ host, data, kit, tx, money, merchant, dossierId, request, onBooking, reopen, today, isCurrent = () => true }) {
  const say = (sel, msg) => { const el = host.querySelector(sel); if (el) el.textContent = msg; };
  const departBtn = host.querySelector('[data-hx-group-depart]');
  if (departBtn) departBtn.onclick = async () => {
    const rooms = inHouseRooms(data), late = rooms.some(r => r.checkOut && r.checkOut < today);
    const choice = await sheet(kit, tx('Départ du groupe'), tx('{n} chambre(s) quittent l’hôtel. Chaque chambre passe à nettoyer.', { n: rooms.length }),
      `<form class="hx-room-form hx-proof-form">${late ? `<div class="hx-proof-actions hx-proof-stack">
        <label class="hx-check-row"><input type="radio" name="overstay" value="bill" checked> <span>${tx('Facturer les nuits en plus aux chambres parties après la date prévue')}</span></label>
        <label class="hx-check-row"><input type="radio" name="overstay" value="correct"> <span>${tx('Corriger : le groupe est parti à la date prévue')}</span></label></div>` : ''}
        <div class="hx-proof-actions"><button type="submit" class="hx-btn atlas">${tx('Confirmer le départ du groupe')}</button></div></form>`,
      (form, finish) => { form.onsubmit = e => { e.preventDefault(); finish({ overstay: form.elements.overstay?.value || '' }); }; });
    if (!choice || !isCurrent()) return;
    departBtn.disabled = true;
    const done = [], left = [], failed = [];
    for (const r of rooms) {
      try {
        const extra = { settle: 'account', ...(choice.overstay ? { overstay: choice.overstay } : {}) };
        const res = await request('/api/hotel/stays', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'status', merchant, id: r.id, status: 'completed', ...extra }) });
        const body = await res.json().catch(() => ({}));
        if (!isCurrent()) return;
        if (res.ok && body.booking) { done.push(r); onBooking(body.booking); }
        else if (body.error === 'stay-unpaid') left.push({ ...r, owedCents: body.owedCents });
        else failed.push(r);
      } catch (_) { failed.push(r); }
    }
    const parts = [tx('{n} départ(s) enregistré(s).', { n: done.length })];
    if (left.length) parts.push(tx('Restent en maison, solde à régler sur leur note : {list}.', { list: left.map(r => r.code + ' (' + money(r.owedCents || 0) + ' MAD)').join(', ') }));
    if (failed.length) parts.push(tx('Non enregistrés, réessayez : {list}.', { list: failed.map(r => r.code).join(', ') }));
    kit.toast?.(tx('Départ du groupe'), { type: left.length || failed.length ? 'warn' : 'success', desc: parts.join(' ') });
    reopen();
  };

  const form = host.querySelector('[data-hx-pay-form]');
  let pending = null;
  const send = async body => {
    const res = await request('/api/hotel/billing-draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { res, body: await res.json().catch(() => ({})) };
  };
  if (form) {
    form.addEventListener('input', () => { pending = null; });
    form.onsubmit = async e => {
      e.preventDefault(); if (form.__saving) return;
      const raw = String(form.elements.amount.value || '').trim().replace(/\s/g, '').replace(',', '.');
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) { say('[data-hx-pay-error]', tx('Montant invalide.')); return; }
      pending ||= { action: 'record-payment', merchant, dossierId, payRev: data.payRev || 0, commandId: 'pay-' + crypto.randomUUID(),
        payer: form.elements.payer.value, amountCents: Math.round(Number(raw) * 100), method: form.elements.method.value,
        reference: form.elements.reference.value, date: form.elements.date.value };
      form.__saving = true; say('[data-hx-pay-error]', tx('Enregistrement serveur…'));
      try {
        const { res, body } = await send(pending);
        if (!isCurrent()) return;
        if (!res.ok) { say('[data-hx-pay-error]', payError(tx, body.error)); if (body.error !== 'payments-stale') pending = null; return; }
        kit.toast?.(tx('Règlement enregistré'), { type: 'success', desc: tx('{amount} MAD reçus de l’agence.', { amount: money(pending.amountCents) }) });
        reopen();
      } catch (_) { say('[data-hx-pay-error]', tx('Réponse non reçue. Réessayez sans modifier les champs pour conserver la même référence.')); }
      finally { form.__saving = false; }
    };
  }
  host.querySelectorAll('[data-hx-pay-void]').forEach(button => {
    button.onclick = async () => {
      const reason = await sheet(kit, tx('Annuler ce règlement'), tx('Le règlement reste au dossier, barré, et sort des totaux.'),
        `<form class="hx-room-form hx-proof-form"><label>${tx('Motif *')}<input name="reason" maxlength="300" required></label>
          <div class="hx-proof-actions"><button type="submit" class="hx-btn warn">${tx('Annuler ce règlement')}</button></div></form>`,
        (f, finish) => { f.onsubmit = e => { e.preventDefault(); const v = String(f.elements.reason.value || '').trim(); if (v.length >= 3) finish(v); }; });
      if (!reason || !isCurrent()) return;
      button.disabled = true;
      try {
        const { res, body } = await send({ action: 'void-payment', merchant, dossierId, payRev: data.payRev || 0, commandId: 'void-' + crypto.randomUUID(), paymentId: button.dataset.hxPayVoid, reason });
        if (!isCurrent()) return;
        if (!res.ok) { say('[data-hx-pay-error]', payError(tx, body.error)); return; }
        reopen();
      } catch (_) { say('[data-hx-pay-error]', tx('Réponse non reçue. Réessayez sans modifier les champs pour conserver la même référence.')); }
      finally { button.disabled = false; }
    };
  });
}
