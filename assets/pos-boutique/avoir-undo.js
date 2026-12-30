/* ── Un avoir ANNULÉ sans avoir servi défait son retour ────────────────────
 * Le registre serveur (functions/api/store-credits.js) le fait déjà : un avoir
 * annulé intact rend au ticket le montant qu'il avait retiré, le ticket peut
 * de nouveau être retourné. La caisse, elle, gardait sur la ligne la marque
 * « retournée » posée au moment du retour (returnedQty, journal local) et
 * refusait la pièce : « Pièce déjà retournée ». Mabs, ticket 2095, 1 déc. 2026,
 * un avoir saisi par erreur sur une vraie vente, annulé, et la vente restait
 * bloquée en « retour ».
 *
 * L'identifiant de l'avoir porte la ligne et la quantité cumulée après ce
 * retour (stableCreditIssueId : `credit-issue:<vente>:<idx>-<cumul>_…:<cents>`).
 * On ne défait que si la ligne en est restée exactement là (aucun retour posé
 * depuis), et une seule fois par avoir : la liste des avoirs déjà défaits est
 * gardée, sinon un vrai retour refait plus tard serait défait au sondage
 * suivant. Un avoir entamé avant l'annulation garde son retour : la
 * marchandise est partie. */
const DONE_KEY = 'kiwi:bqAvoirUndone';

function readDone() {
  try { const v = JSON.parse(localStorage.getItem(DONE_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; }
}

import { basePid, parseWeighed } from './by-weight.js?v=8';
export function undoCancelledReturns({ credits, SALES, lineReturnedQty, persistDay }) {
  if (!Array.isArray(credits) || !Array.isArray(SALES)) return 0;
  const done = readDone();
  let touched = 0;
  credits.forEach((c) => {
    if (!c || c.status !== 'cancelled' || done.includes(c.id)) return;
    const m = /^credit-issue:([^:]+):([0-9_-]+):(\d+)$/.exec(String(c.id || ''));
    if (!m) return;
    const events = Array.isArray(c.events) ? c.events : [];
    const issue = events.find((e) => e && e.action === 'issue');
    const cancel = events.find((e) => e && e.action === 'cancel');
    if (!issue || !cancel || Number(cancel.amountCents) < Number(issue.amountCents)) return;   // entamé : le retour tient
    const original = m[1];
    const sale = SALES.find((s) => s && !s.voided && (s.serverId === original || s.syncId === original || s.id === original))
      || SALES.find((s) => s && !s.voided && c.originalRef && s.id === c.originalRef);
    if (!sale || !Array.isArray(sale.lines)) return;
    const parts = m[2].split('_').map((p) => p.split('-').map(Number)).filter(([i, n]) => Number.isInteger(i) && n > 0);
    const issued = Array.isArray(issue.lines) ? issue.lines : [];
    let changed = false;
    parts.forEach(([idx, cumul], k) => {
      const ln = sale.lines[idx];
      if (!ln || lineReturnedQty(ln) !== cumul) return;
      const src = issued.find((l) => l && l.itemId === basePid(ln.pid) && String(l.size || '') === String(ln.size || '')) || issued[k];
      const qty = Math.max(1, Math.min(cumul, Math.round((Number(src && src.qty) || 0) / (parseWeighed(ln.pid)?.kg || 1)) || cumul));
      ln.returnedQty = cumul - qty;
      ln.returned = false;
      ln.note = ln.returnedQty ? ln.note : '';
      changed = true;
    });
    done.push(c.id);
    if (changed) touched++;
  });
  try { localStorage.setItem(DONE_KEY, JSON.stringify(done.slice(-200))); } catch (_) {}
  if (touched && typeof persistDay === 'function') persistDay();
  return touched;
}
