/* La caisse boutique · VENTE EN GROS (Mabs Outfitters, 28 nov. 2026 : « add
 * selling with big quantities here, vendre en gros »).
 *
 * Depuis « Mouvements de stock » › Sortie › « Vente en gros », on choisit les
 * articles et les quantités comme pour une sortie, avec un prix par pièce. Ce
 * n'est PAS une sortie du registre : une vente en gros encaisse de l'argent.
 * Les lignes partent donc sur le ticket de la caisse, au prix de gros (le
 * « prix convenu » de la ligne, line.agreed, jamais au-dessus du prix public),
 * et la vente suit le chemin de toutes les ventes : paiement, reçu, rapport Z,
 * tableau de bord. Le stock bouge à l'ajout sur le ticket, comme une vente, et
 * revient si le ticket est vidé.
 *
 * Le ticket en cours doit être vide : on ne mélange pas la cliente du comptoir
 * et un client en gros (« Garder ouvert » met le ticket en cours de côté). */
import { P, state, stockAdd, availableStock, promoFor, switchView, renderBadges } from '../pos-boutique.js?v=440';
import { ticketOwner } from './ticket-owner.js?v=10';
import { renderTicket, renderGrid, icons } from './sales.js?v=334';

/* Le prix public d'une pièce : la promotion du moment si elle est plus basse. */
export function publicPrice(pid) {
  const p = P[pid];
  if (!p) return 0;
  const pr = promoFor(pid);
  return pr && +pr.price > 0 && +pr.price < +p.price ? +pr.price : +p.price || 0;
}

/* Le prix de gros d'une pièce : jamais au-dessus du prix public, jamais négatif,
   au centime. Un champ vide ou illisible garde le prix public. */
export function grosUnit(raw, base) {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw == null ? '' : raw).replace(/\s/g, '').replace(',', '.'));
  if (!(n >= 0) || !Number.isFinite(n)) return base;
  return Math.min(base, Math.round(n * 100) / 100);
}

/* La couleur de la caisse pour une déclinaison du catalogue (même règle que
   la douchette, sales.js). */
function tillColor(p, v) {
  if (v.colorId && p.colors.includes(v.colorId)) return v.colorId;
  if (v.colorFamily && p.colors.includes(v.colorFamily)) return v.colorFamily;
  return p.colors[0];
}

/* lines : [{ pid, size, colorId, colorFamily, qty, unit, name }].
   Rend { ok: true, pieces, total } ou { ok: false, reason: 'ticket'|'article'|'stock', line }. */
export function grosToTicket(lines) {
  if (!state.ticket || !Array.isArray(lines) || !lines.length) return { ok: false, reason: 'article' };
  if (state.ticket.lines && state.ticket.lines.length) return { ok: false, reason: 'ticket' };
  const plan = [];
  for (const l of lines) {
    const p = P[l.pid];
    if (!p) return { ok: false, reason: 'article', line: l };
    const color = tillColor(p, l);
    const qty = Math.max(1, Math.trunc(+l.qty || 0));
    if (availableStock(l.pid, l.size, color, state.ticket) < qty) return { ok: false, reason: 'stock', line: l };
    const base = publicPrice(l.pid);
    const unit = grosUnit(l.unit, base);
    plan.push({ pid: l.pid, size: l.size, color, qty, unit, base });
  }
  let pieces = 0, total = 0;
  plan.forEach((x) => {
    stockAdd(x.pid, x.size, -x.qty);
    const pr = promoFor(x.pid);
    const promo = pr ? { price: pr.price, badge: pr.badge, name: pr.promo.name, id: pr.promo.id } : null;
    ticketOwner.addLine(state.ticket, Object.assign({ pid: x.pid, size: x.size, color: x.color, qty: x.qty, remise: 0, promo }, x.unit < x.base ? { agreed: x.unit } : {}));
    pieces += x.qty; total += x.qty * x.unit;
  });
  switchView('ventes');
  renderTicket(); renderGrid(); renderBadges(); icons();
  return { ok: true, pieces, total: Math.round(total * 100) / 100 };
}
