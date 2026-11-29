/* The existing Kiwi modal owns focus, dismissal and keyboard navigation.
 * A code lives only in this sheet and the ensuing server request. */
function sheet(kit, title, desc, body, wire) {
  return new Promise(resolve => {
    const modal = kit.modal({ title, desc, body });
    const form = modal.el.querySelector('form');
    let done = false;
    const finish = value => { if (done) return; done = true; observer.disconnect(); if (form.elements.pin) form.elements.pin.value = ''; modal.close(); resolve(value); };
    const observer = new MutationObserver(() => { if (!modal.el.classList.contains('in') || !modal.el.isConnected) finish(null); });
    observer.observe(modal.el, { attributes: true, attributeFilter: ['class', 'style'] });
    wire(form, finish);
  });
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* B32 · Resolves the manager code (string), null when dismissed, or
 * { settle: 'folio' | 'account' } when the desk settles instead of forcing. */
export function checkoutProof(kit, tx, amount, opts = {}) {
  const alt = [
    opts.folio ? `<button type="button" class="hx-btn atlas" data-settle="folio">${tx('Encaisser sur la note')}</button>` : '',
    opts.account ? `<button type="button" class="hx-btn ghost" data-settle="account">${esc(tx('Facturer au compte {name}', { name: opts.account }))}</button>` : '',
  ].join('');
  return sheet(kit, tx('Départ avec solde impayé'),
    tx('Il reste {amount} MAD à régler. Confirmer le départ avec ce solde impayé ?', { amount }),
    `<form class="hx-room-form hx-proof-form">${alt ? `<div class="hx-proof-actions">${alt}</div>` : ''}
      <label>${tx('Code manager (facultatif pour le propriétaire)')}<input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="4"></label>
      <div class="hx-proof-actions"><button type="submit" class="hx-btn ${alt ? 'warn' : 'atlas'}">${tx('Confirmer le départ')}</button></div></form>`,
    (form, finish) => {
      form.onsubmit = event => { event.preventDefault(); finish(form.elements.pin.value); };
      form.querySelectorAll('[data-settle]').forEach(b => { b.onclick = () => finish({ settle: b.dataset.settle }); });
    });
}

/* B33 · A departure after the booked date: bill the extra nights, or correct the date. */
export function overstayChoice(kit, tx, money, late) {
  const nights = late.nights, extra = money(late.extraCents);
  return sheet(kit, tx('Départ après la date prévue'),
    tx('Départ prévu le {date}. Le client part {n} nuit(s) plus tard.', { date: late.bookedCheckOut, n: nights }),
    `<form class="hx-room-form hx-proof-form"><div class="hx-proof-actions hx-proof-stack">
      <button type="button" class="hx-btn atlas" data-choice="bill">${tx('Facturer {n} nuit(s) en plus · {amount} MAD', { n: nights, amount: extra })}</button>
      <button type="button" class="hx-btn ghost" data-choice="correct">${tx('Corriger : parti le {date}', { date: late.bookedCheckOut })}</button>
    </div></form>`,
    (form, finish) => {
      form.onsubmit = event => event.preventDefault();
      form.querySelectorAll('[data-choice]').forEach(b => { b.onclick = () => finish(b.dataset.choice); });
    });
}

/* B32 · B33 · Every departure path runs the same loop: a late departure is
 * answered first, then an unpaid balance (settle on the note, bill the
 * account, or confirm with a code). `send(extra)` posts the departure with
 * the answers so far; the result carries the final response and its body. */
export async function departure({ kit, tx, money, send, openFolio, isCurrent = () => true }) {
  let extra = {};
  for (let turn = 0; turn < 4; turn++) {
    const res = await send(extra), body = await res.json().catch(() => ({}));
    if (!isCurrent()) return { stale: true, res, body, extra };
    if (res.status === 409 && body.error === 'stay-overstay' && !extra.overstay) {
      const choice = await overstayChoice(kit, tx, money, body);
      if (!choice || !isCurrent()) return { cancelled: true, res, body, extra };
      extra = { ...extra, overstay: choice };
      continue;
    }
    if (res.status === 409 && body.error === 'stay-unpaid' && !extra.force && !extra.settle) {
      const account = body.accountId ? (body.accountName || tx('le compte')) : '';
      const choice = await checkoutProof(kit, tx, money(body.owedCents), { folio: typeof openFolio === 'function', account });
      if (choice === null || !isCurrent()) return { cancelled: true, res, body, extra };
      if (choice.settle === 'folio') { openFolio(); return { cancelled: true, settling: true, res, body, extra }; }
      extra = choice.settle === 'account' ? { ...extra, settle: 'account' } : { ...extra, force: true, pin: choice };
      continue;
    }
    return { res, body, extra };
  }
  return { cancelled: true, extra };
}
