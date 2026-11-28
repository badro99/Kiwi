/* « Modifier l'avoir » : à qui il est inscrit, et son motif.
 *
 * Mabs, 28 nov. 2026 : un échange vers une pièce moins chère laisse un avoir
 * « Porteur du bon ». La cliente revient, ou laisse ce bon comme avance pour
 * une autre pièce : la caisse doit pouvoir l'inscrire à son nom et noter
 * pourquoi on le garde, sans réémettre un bon.
 *
 * Jamais le montant ni l'échéance : le solde se corrige au registre des avoirs
 * du tableau de bord, par un responsable (« adjust »). Ici, le serveur
 * (/api/store-credits, action « edit ») garde l'avant et l'après au journal,
 * et refuse sans responsable de passer un avoir d'une cliente à une autre.
 * Chargé au premier tap (checkout.js › openVoucher). */

const tr = (s) => (globalThis.window?.KiwiCaisseLang || { tr: (x) => x }).tr(s);
export const BEARER = 'Porteur du bon';

/* La règle que le serveur applique, pour le dire avant d'envoyer. */
export function needsManager(before, after) {
  const named = !!(before && (before.holderId || (before.holderName && before.holderName !== BEARER)));
  return named && ((after.holderId || null) !== (before.holderId || null) || (after.holderId ? after.holderName : BEARER) !== before.holderName);
}

export function editMessage(code) {
  if (code === 'manager-required') return tr('Changer la cliente d’un avoir déjà nominatif demande un responsable.');
  if (code === 'credit-changed') return tr('Cet avoir vient de changer sur une autre caisse. Rouvrez-le et recommencez.');
  if (code === 'credit-consumed' || code === 'credit-cancelled') return tr('Cet avoir n’est plus actif.');
  return tr('Registre des avoirs injoignable. Rien n’a changé.');
}

/* d = ce que checkout.js prête : el (la fenêtre de l'avoir), esc, fmtMAD,
   icons, toast, IS_DEMO, AVOIRS, persistAvoirs, renderBadges, creditRequest,
   creditFromServer, creditIntent, openClientModal, reopen(av). */
export function openAvoirEdit(av, d) {
  if (!av || !d || !d.el) return;
  const draft = { holderId: av.holderId || null, holderName: av.holderName || BEARER, motif: av.motif || '' };
  let busy = false;
  const paint = () => {
    d.el.innerHTML = `
      <button class="bq-modal-x" data-ae-back aria-label="${d.esc(tr('Retour'))}"><img src="assets/icons/material/close.svg" alt=""></button>
      <h3 class="modal-title">${d.esc(tr('Modifier l’avoir'))} ${d.esc(av.code)}</h3>
      <p class="modal-subtle">${d.fmtMAD(av.balance)} · ${d.esc(tr('le montant ne change pas ici'))}</p>
      <div class="row" style="display:flex;align-items:center;gap:10px;margin:14px 0 6px;">
        <span style="flex:1;"><b>${d.esc(tr('Inscrit à'))}</b><br><span data-ae-holder>${d.esc(draft.holderId ? draft.holderName : tr(BEARER))}</span></span>
        <button class="bq-btn secondary" data-ae-pick><img src="assets/icons/material/person.svg" alt="">${d.esc(tr('Choisir la cliente'))}</button>
        ${draft.holderId ? `<button class="bq-btn secondary" data-ae-bearer><img src="assets/icons/material/person_remove.svg" alt="">${d.esc(tr(BEARER))}</button>` : ''}
      </div>
      ${needsManager(av, draft) ? `<p class="modal-subtle" data-ae-warn>${d.esc(tr('Changer la cliente d’un avoir déjà nominatif demande un responsable.'))}</p>` : ''}
      <div style="margin-top:10px;">
        <label class="bq-f-lbl" for="bq-ae-motif">${d.esc(tr('Motif ou note'))}</label>
        <input class="bq-input" id="bq-ae-motif" data-ae-motif type="text" maxlength="160" value="${d.esc(draft.motif)}" placeholder="${d.esc(tr('Ex. avance pour la robe bleue, taille M'))}" />
      </div>
      <div class="bq-sheet-foot">
        <button class="bq-btn secondary" data-ae-back>${d.esc(tr('Retour'))}</button>
        <button class="bq-btn primary" data-ae-save><img src="assets/icons/material/check.svg" alt="">${d.esc(tr('Enregistrer'))}</button>
      </div>`;
    const q = (s) => d.el.querySelector(s);
    const keepMotif = () => { const i = q('[data-ae-motif]'); if (i) draft.motif = i.value; };
    d.el.querySelectorAll('[data-ae-back]').forEach((b) => { b.onclick = () => d.reopen(av); });
    q('[data-ae-pick]').onclick = () => {
      keepMotif();
      d.openClientModal({ amount: av.balance, onPick: (c) => {
        if (c) { draft.holderId = c.id || null; draft.holderName = c.name || tr('Cliente'); }
        else { draft.holderId = null; draft.holderName = BEARER; }
        paint();
      }, onCancel: () => {} });
    };
    const bearer = q('[data-ae-bearer]');
    if (bearer) bearer.onclick = () => { keepMotif(); draft.holderId = null; draft.holderName = BEARER; paint(); };
    q('[data-ae-save]').onclick = async () => {
      if (busy) return;
      keepMotif();
      const motif = draft.motif.trim().slice(0, 160) || av.motif;
      if ((draft.holderId || null) === (av.holderId || null) && motif === av.motif) { d.reopen(av); return; }
      busy = true;
      try {
        let next;
        if (d.IS_DEMO) {
          const moved = (draft.holderId || null) !== (av.holderId || null);
          next = { ...av, holderId: draft.holderId, holderName: !moved ? av.holderName : draft.holderId ? draft.holderName : BEARER, motif };
        } else {
          /* Le titulaire ne part que s'il change : un motif seul ne touche pas au nom. */
          const holder = (draft.holderId || null) !== (av.holderId || null)
            ? { customerId: draft.holderId || '', customerName: draft.holderId ? draft.holderName : '' } : {};
          const data = await d.creditRequest({ action: 'edit', id: d.creditIntent('credit-edit'), code: av.code, ...holder, reason: motif });
          next = d.creditFromServer(data.credit);
        }
        const at = d.AVOIRS.findIndex((item) => item.code === av.code);
        if (at >= 0) d.AVOIRS.splice(at, 1, next); else d.AVOIRS.unshift(next);
        d.persistAvoirs(); d.renderBadges();
        d.toast(tr('Avoir modifié'), `${next.code} · ${next.holderName}`);
        d.reopen(next);
      } catch (error) {
        busy = false;
        d.toast(tr('Avoir non modifié'), editMessage(error && error.code));
      }
    };
    if (d.icons) d.icons();
  };
  paint();
}
