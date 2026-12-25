/* Le reçu boutique porte son N° en Code 128 (receipt.js › ticketCode ; Santos,
 * 26 nov. 2026 : « il faut un code scannable pour retrouver le ticket »).
 *   · scanné à la douchette hors inventaire, il ouvre Échanges filtré sur ce N° ;
 *   · tapé ou scanné exact dans la recherche d'Échanges, il saute à sa journée.
 * Un article qui porte le même code garde la priorité, et une vente hors de la
 * fenêtre de retour n'ouvre aucune journée. Pur : la caisse passe ses données.
 * Le bon d'avoir et la carte cadeau ont aussi leur code : bonCode et useBon, en bas (Boutique et Maison). */

export function saleByTicket(sales, code) {
  const c = String(code || '').trim();
  return c ? (sales || []).find((s) => s && !s.voided && String(s.id) === c) || null : null;
}

/* La journée commerciale de ce ticket si elle est dans [oldestKey, todayKey], sinon ''. */
export function ticketDayIn(sales, code, dayKey, oldestKey, todayKey) {
  const sale = saleByTicket(sales, code);
  if (!sale) return '';
  const k = dayKey(sale.at);
  return k >= oldestKey && k <= todayKey ? k : '';
}

/* Un scan est un ticket quand aucun article ne porte ce code et qu'une vente a ce N°. */
export function isTicketScan(sales, code, isCatalogCode) {
  return !!code && !isCatalogCode(code) && !!saleByTicket(sales, code);
}

/* « AV- » et 14 signes, ou « CC- » et 12 : le code écrit comme sur le bon, sinon ''. Les torts des douchettes sont
 * redressés (tiret perdu, minuscules, « 6 » d'un clavier AZERTY) ; le registre dit ensuite si le bon vaut encore. */
export function bonCode(raw) {
  const c = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^AV6(?=[0-9A-Z]{14}$)/, 'AV').replace(/^CC6(?=[0-9A-Z]{12}$)/, 'CC');
  return /^(?:AV[0-9A-Z]{14}|CC[0-9A-Z]{12})$/.test(c) ? c.slice(0, 2) + '-' + c.slice(2) : '';
}

/* Un bon scanné, ou « Utiliser maintenant ». La fenêtre de paiement est ouverte : il s'y déduit (elle disait « Scannez le
 * bon » et le scan était refusé, 25 déc. 2026). Sinon l'encaissement du ticket s'ouvre avec lui. Sans article, il attend
 * cinq minutes, jamais la cliente d'après. Rend false quand une autre fenêtre est ouverte. `p` : « bq » ou « mz ». */
let waiting = 0;
export function useBon(code, { p, $, $$, root, state, switchView, toast, tr }) {
  const shelf = globalThis.window?.KiwiBoutiqueCatalog;
  if (shelf && [code, code.replace('-', '')].some((c) => shelf.resolveScan(c))) return false;   // un article du rayon porte ce code
  const pay = `#${p}-pay-veil.is-open `, opt = $(`${pay}[data-${p}-m=avoir]`, root);
  if (opt) opt.click();
  const input = $(`${pay}#${p}-av-code`, root);
  if (input) { input.value = code; input.dispatchEvent(new Event('input')); input.form.requestSubmit(); return true; }
  if (state.checkoutBusy || $$('.modal-veil.is-open', root).length) return false;
  state.useAvoir = code;
  clearTimeout(waiting); waiting = setTimeout(() => { if (state.useAvoir === code) state.useAvoir = ''; }, 300000);
  if (state.view !== 'vente') switchView('vente');
  const go = $(`#${p}-validate:not([disabled])`, root);
  if (go) go.click(); else toast(code, tr('Ajoutez les articles, l’avoir se déduit à l’encaissement.'));
  return true;
}
