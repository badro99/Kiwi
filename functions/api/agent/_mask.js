/* Kiwi AI · les noms des gens ne partent pas.
 *
 * Avant d'envoyer quoi que ce soit au modèle, chaque nom de client et d'employé devient un code
 * ([C1], [E2]). Le modèle raisonne avec les codes ; les vrais noms reviennent ici, sur le serveur de
 * Kiwi, juste avant l'écran du patron. Un numéro de téléphone n'existe pas dans les faits
 * (assets/kiwi-ai/core/people.mjs), et ceux que quelqu'un tape sont cachés pareil. */
import { norm } from '../../../assets/kiwi-ai/core/read/norm.mjs';

const LETTER = '\\p{L}\\p{M}', esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const flat = (s) => norm(String(s || '')).trim();
/* Neuf chiffres et plus à la suite, avec ou sans espaces : un téléphone, un IBAN, un identifiant. */
const PHONE = /(?<![\d.,])(?:\+|00)?\d(?:[\s.-]?\d){8,}(?![\d])/g;

export function makeMask({ clients = [], team = [] } = {}) {
  const code = new Map(), real = new Map(), count = { C: 0, E: 0, T: 0 };
  const token = (name, kind) => { const k = flat(name) || name; if (!code.has(k)) { const t = `[${kind}${++count[kind]}]`; code.set(k, t); real.set(t, name); } return code.get(k); };
  /* Une équipe tient dans une ligne ; un carnet peut avoir vingt mille noms : on les range par nom entier et par mot. */
  const whole = new Map(), word = new Map();
  const learn = (list, kind) => { for (const n of list) { const name = String(n || '').trim(), k = flat(name); if (k.length < 2) continue; if (!whole.has(k)) whole.set(k, [name, kind]); for (const w of k.split(' ')) if (w.length > 2) { const s = word.get(w) || word.set(w, new Map()).get(w); s.set(k, [name, kind]); } } };
  learn(team, 'E'); learn(clients, 'C');
  const known = (s) => whole.get(flat(s));

  /* La question du patron : « combien me doit Karim ? ». Le nom entier d'abord, puis un prénom écrit avec une majuscule ou connu d'une seule personne. */
  function question(text) {
    let s = String(text || '').replace(PHONE, (p) => { const t = `[T${++count.T}]`; real.set(t, p); return t; });
    const f = flat(s), hit = new Map();
    for (const w of new Set(f.split(' '))) for (const [k, v] of word.get(w) || []) if (k.includes(' ') && ` ${f} `.includes(` ${k} `)) hit.set(k, v);
    for (const [, [name, kind]] of [...hit].sort((a, b) => b[0].length - a[0].length)) { const r = new RegExp(`(?<![${LETTER}])${name.split(/\s+/).map(esc).join('\\s+')}(?![${LETTER}])`, 'giu'); s = s.replace(r, token(name, kind)); }
    return s.replace(new RegExp(`(?<![${LETTER}\\[])[${LETTER}]{3,}(?![${LETTER}\\]])`, 'gu'), (w, at) => {
      const own = word.get(flat(w)); if (!own) return w; const people = [...own.values()], arabic = /[\u0600-\u06ff]/.test(w), cap = /^\p{Lu}/u.test(w) && at > 0;
      if (!cap && !arabic) return w; const same = people.filter(([n]) => flat(n).split(' ')[0] === flat(w)); if (!same.length && !cap) return w;
      return people.length === 1 ? token(people[0][0], people[0][1]) : token(w, (same[0] || people[0])[1]);
    });
  }
  /* Les faits d'une recherche : un nom exact, ou un nom au milieu d'une phrase. */
  const line = (s) => {
    const w = known(s); if (w) return token(w[0], w[1]); let out = s.replace(PHONE, '[number hidden]');
    const f = flat(s); if (f.length > 4) for (const x of new Set(f.split(' '))) for (const [k, [name, kind]] of word.get(x) || []) if (k.includes(' ') && ` ${f} `.includes(` ${k} `)) out = out.replace(new RegExp(`(?<![${LETTER}])${name.split(/\s+/).map(esc).join('\\s+')}(?![${LETTER}])`, 'giu'), token(name, kind));
    return out;
  };
  const deep = (v) => (typeof v === 'string' ? line(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [whole.has(flat(k)) && flat(k).includes(' ') ? line(k) : k, deep(x)])) : v);
  /* Le chemin du retour, sur du texte et sur les réglages d'une recherche. Un code inventé ne montre rien d'étrange. */
  const show = (s) => String(s).replace(/(\b[Dd]e|\b[Qq]ue) (?=\[([CE])\s?(\d+)\])/g, (t, w, k, n) => (/^[aeiouàâéèêëîïôûAEIOUÀÂÉÈÊËÎÏÔÛ]/.test(real.get(`[${k}${n}]`) || '') ? w.slice(0, -1) + '’' : t)).replace(/\[([CET])\s?(\d+)\]/g, (t, k, n) => real.get(`[${k}${n}]`) || '');
  const back = (v) => (typeof v === 'string' ? show(v) : Array.isArray(v) ? v.map(back) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x)])) : v);
  return { question, facts: deep, show, back, size: () => code.size };
}
