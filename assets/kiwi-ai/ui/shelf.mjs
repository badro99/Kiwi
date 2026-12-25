/* Kiwi AI · les conversations passées. Elles restent sur cet appareil, rangées par compte, par
 * commerce et par personne (un gérant ne rouvre pas celles du patron), et ne partent nulle part.
 * La clé commence par « kiwi: » : assets/tenant-purge.js l'efface quand l'appareil change de commerçant.
 * Une fiche qui montre des gens (clients, dettes, équipe, message et son numéro) n'est pas gardée : la
 * phrase reste, et un doigt refait la recherche. */
const MOST = 30, WEIGHT = 260000;
const KEEP = new Set('sales why item menu stock order dead value shelf spend prices shock profit trend cash forecast goal vat ae flat ceiling dates law minimum note regimes rules propose'.split(' '));
export const shelfKey = (o) => `kiwi:ai:talks:${String(o.account || '').trim().toLowerCase()}:${o.merchant || ''}:${o.owner ? 'o' : 'm' + (o.person || '')}`;
/* Une proposition de dépense nomme un fournisseur, pas une personne ; un rappel est écrit par le patron. */
const light = (t) => { const cards = (t.cards || []).filter((c) => c && KEEP.has(c.type)); return { ...t, cards, ...(cards.length < (t.cards || []).length ? { again: true } : {}) }; };
export function shelf(key) {
  const read = () => { try { const l = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(l) ? l.filter((t) => t && t.id && Array.isArray(t.turns)) : []; } catch (_) { return []; } };
  /* Trop lourd : les fiches des plus anciennes partent d'abord, puis les conversations elles-mêmes. */
  const write = (l) => {
    if (typeof window !== 'undefined' && window.__kiwiTenantPurging) return; /* l'appareil change de commerçant : ne rien réécrire */
    l = l.slice(0, MOST); let s = JSON.stringify(l);
    for (let i = l.length - 1; s.length > WEIGHT && i > 0; i--) { l[i] = { ...l[i], turns: l[i].turns.map((t) => ({ ...t, cards: [], ...(t.cards.length ? { again: true } : {}) })) }; s = JSON.stringify(l); }
    while (s.length > WEIGHT && l.length > 1) { l.pop(); s = JSON.stringify(l); }
    try { localStorage.setItem(key, s); } catch (_) { /* appareil plein : la conversation reste à l'écran */ }
  };
  return {
    list: read,
    save(T) { if (!T.turns.length) return; write([{ id: T.id, at: Date.now(), title: T.turns[0].q.slice(0, 80), turns: T.turns.slice(-20).map(light) }, ...read().filter((t) => t.id !== T.id)]); },
    clear() { write([]); },
    remove(id) { write(read().filter((t) => t.id !== id)); },
  };
}
