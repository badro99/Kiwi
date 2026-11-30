/* « Corriger le paiement » côté caisse boutique.
 *
 * Le serveur change le mode d'une vente à paiement unique
 * (functions/api/sale/method.js : carte ↔ espèces ↔ virement). Le tiroir et le
 * Z de la boutique se calculent sur SON journal (SALES, `methods` et `parts`),
 * pas sur le serveur : sans cette passe, une vente corrigée « espèces » restait
 * « carte » sur la tablette et le Z annonçait un écart de caisse qui n'existait
 * pas.
 *
 * On applique le mode du serveur à la vente locale qui porte le même identifiant
 * (ou, à défaut, le même numéro de ticket dans les 36 heures), seulement quand
 * les deux modes sont de ceux qu'on corrige et que la vente locale n'a qu'un
 * paiement. Une livraison, un avoir, un paiement partagé ne bougent jamais ici.
 * Entrées : l'annonce de la caisse qui vient de corriger (événement
 * 'kiwi-sale-method') et la relecture des ventes au montage (syncReturnSales). */
const LOCAL = { cash: 'espèces', card: 'carte', transfer: 'virement' };
const SERVER = { 'espèces': 'cash', carte: 'card', virement: 'transfer' };
const NEAR = 36 * 3600000;

/* L'identifiant serveur d'une vente locale : celui que le serveur a rendu, ou
   celui que live-link dérive de son syncId (le même que le Z, bqZJournal). */
function serverIdOf(sale, merchant) {
  if (sale.serverId) return String(sale.serverId);
  const Live = globalThis.window && window.KiwiLive;
  try { return sale.syncId && Live && Live.saleIdFor ? String(Live.saleIdFor({ id: sale.syncId }, merchant) || '') : ''; } catch (_) { return ''; }
}

export function applySaleMethods(sales, rows, merchant) {
  let changed = 0;
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    if (!row || row.voided || row.voidTs || row.void_ts || row.voidedAt) return;
    const to = LOCAL[String(row.method || '')];
    if (!to) return;
    const id = String(row.id || ''), ref = String(row.ref || ''), ts = Number(row.ts) || 0;
    const sale = (sales || []).find((s) => {
      if (!s || s.voided) return false;
      const known = serverIdOf(s, merchant);
      return known ? !!id && known === id
        : !!ref && s.id === ref && (!ts || Math.abs(new Date(s.at).getTime() - ts) < NEAR);
    });
    if (!sale) return;
    const parts = Array.isArray(sale.parts) ? sale.parts.filter((p) => p && +p.amount > 0) : [];
    if (parts.length > 1) return;
    const from = parts.length ? parts[0].m : sale.methods;
    if (!SERVER[from] || from === to || sale.methods !== from) return;
    sale.methods = to;
    if (parts.length) parts[0].m = to;
    changed++;
  });
  return changed;
}
