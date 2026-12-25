/* Kiwi AI · les conversations passées. Elles restent sur cet appareil, rangées par compte, par
 * commerce et par personne (un gérant ne rouvre pas celles du patron), et ne partent nulle part. */
const MOST = 30, WEIGHT = 260000;
export function shelf(key) {
  const read = () => { try { const l = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(l) ? l.filter((t) => t && t.id && Array.isArray(t.turns)) : []; } catch (_) { return []; } };
  /* Trop lourd : les fiches des plus anciennes partent d'abord, puis les conversations elles-mêmes. */
  const write = (l) => {
    l = l.slice(0, MOST); let s = JSON.stringify(l);
    for (let i = l.length - 1; s.length > WEIGHT && i > 0; i--) { l[i] = { ...l[i], turns: l[i].turns.map((t) => ({ ...t, cards: [] })) }; s = JSON.stringify(l); }
    while (s.length > WEIGHT && l.length > 1) { l.pop(); s = JSON.stringify(l); }
    try { localStorage.setItem(key, s); } catch (_) { /* appareil plein : la conversation reste à l'écran */ }
  };
  return {
    list: read,
    save(T) { if (!T.turns.length) return; write([{ id: T.id, at: Date.now(), title: T.turns[0].q.slice(0, 80), turns: T.turns.slice(-20) }, ...read().filter((t) => t.id !== T.id)]); },
    remove(id) { write(read().filter((t) => t.id !== id)); },
  };
}
