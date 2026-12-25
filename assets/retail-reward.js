/* La récompense fidélité des caisses boutique et maison : ce que la propriétaire a
 * écrit est ce que la caisse donne.
 *
 * Les deux caisses ne lisaient qu'un pourcentage : « 50 MAD de remise » retirait 10 %,
 * un chiffre que personne n'avait écrit, et « un foulard offert » retirait l'article le
 * moins cher d'un ticket sans foulard (25 déc. 2026). La lecture est désormais celle de
 * la fiche client (assets/pos-sale.js › rewardRead), le calcul celui de
 * functions/api/_rules-loyalty.js › rewardDiscount. */
import { wordMatcher } from './loyalty-rules.js?v=19';

const KC = () => (globalThis.window && window.KiwiClients) || null;
const program = () => { const K = KC(); return (K && K.config && K.config()) || {}; };
const tr = (s) => { const L = globalThis.window && window.KiwiCaisseLang; return L && L.tr ? L.tr(s) : s; };

/* Ce que donne la carte de cette cliente ; null sans programme et pour la cliente de
   passage. `names` n'existe que si la récompense désigne ses articles. */
export function clientReward(id) {
  const K = KC(), read = globalThis.window && window.KiwiPosSale && window.KiwiPosSale.rewardRead;
  const rec = K && read && id && id !== 'passage' ? K.get(id) : null;
  const rw = rec ? read(rec, program()) : null;
  if (!rw) return null;
  const pr = program().model === 'product' ? program().product || {} : null;
  const names = pr ? (pr.item ? [String(pr.item)] : []) : (rw.names || []), ids = pr ? [] : (rw.ids || []);
  const named = names.length || ids.length || (pr && Array.isArray(pr.ids) && pr.ids.length);
  return { ready: rw.ready, kind: rw.kind, value: rw.value, label: rw.label, points: rw.points, ...(rw.kind === 'free' && named ? { names, ids } : {}) };
}

/* Où en est la carte de cette cliente : « 240 pts », « 4/10 tampons », rien sans programme.
   Les caisses disaient « 0 pts » à une carte à tampons pleine. La démo tient ses fiches à part. */
export function cardLine(c) {
  const K = KC(), state = globalThis.window && window.KiwiPosSale && window.KiwiPosSale.cardState;
  const rec = K && K.get && state ? K.get(c.id) : null, s = rec ? state(rec) : null;
  if (!rec) return c.points + ' ' + tr('pts');
  return !s ? '' : s.of ? s.stamps + '/' + s.of + ' ' + tr('tampons') : s.points + ' ' + tr('pts');
}

/* L'article est-il un de ceux de la récompense ? Ceux du cadeau choisi, les articles liés
   au programme, ou son mot, lus comme au moment de tamponner la carte. */
export function rewardFits(reward, pid, product) {
  const pr = program().model === 'product' ? program().product || {} : {};
  if ([].concat(reward.ids || [], pr.ids || []).some((x) => String(x) === String(pid))) return true;
  return reward.names.some((word) => wordMatcher(word).matches(product && product.name));
}

const HINT = { percent: 'Remise fidélité sur ce ticket', amount: 'Remise fidélité sur ce ticket', free: 'Un article offert sur ce ticket' };
export const rewardHint = (rw) => tr(HINT[rw && rw.kind] || 'Cadeau à remettre avec ce ticket');
export const rewardCost = (reward) => tr(reward && reward.points ? 'Points débités à l’encaissement' : 'Carte utilisée à l’encaissement');

/* L'article offert a quitté le ticket : la carte ne se vide pas pour rien. Un cadeau
   écrit sans chiffre se remet à la main, il n'enlève rien et reste une récompense. */
export const rewardIsEmpty = (t, off) => !!t.reward && t.reward.clientId === t.client && t.reward.kind !== 'gift' && !(off > 0);

const missing = (rw, toast) => toast(tr('Ajoutez l’article de la récompense au ticket'), 5000, 'warn', (rw.names && rw.names[0]) || tr(rw.label));

/* « Utiliser » / « Annuler ». `put` pose ou retire la récompense, `off` dit ce qu'elle enlève. */
export function toggleReward(t, put, off, toast) {
  if (t.reward && t.reward.clientId === t.client) { put(null); toast(tr('Récompense retirée du ticket')); return; }
  const rw = clientReward(t.client);
  if (!rw || !rw.ready) { toast(tr('Pas encore de récompense pour cette cliente'), 0, 'warn'); return; }
  const { ready, ...reward } = rw;
  put({ clientId: t.client, ...reward });
  if (rw.kind === 'free' && t.lines.length && rewardIsEmpty(t, off())) { put(null); missing(rw, toast); return; }
  toast(tr('Récompense appliquée'), tr(rw.label));
}

/* Au moment d'encaisser. true : la récompense ne donnait plus rien, elle quitte le ticket
   et la caissière le lit avant de prendre l'argent. */
export function dropEmptyReward(t, off, put, toast) {
  if (!rewardIsEmpty(t, off)) return false;
  const rw = t.reward;
  put(null);
  missing(rw, toast);
  return true;
}
