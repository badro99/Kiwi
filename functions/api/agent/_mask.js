/* Kiwi AI · les noms des gens ne partent pas.
 *
 * Avant d'envoyer quoi que ce soit au modèle, chaque nom de client et d'employé devient un code
 * ([C1], [E2]), entier ou prénom seul, dans la question, les notes, les réglages et les résultats. Le
 * modèle raisonne avec les codes ; les vrais noms reviennent ici, sur le serveur de Kiwi, juste avant
 * l'écran du patron. Un numéro de téléphone n'existe pas dans les faits (assets/kiwi-ai/core/people.mjs),
 * et ceux que quelqu'un tape sont cachés pareil. */
import { norm, ARABIC } from '../../../assets/kiwi-ai/core/read/norm.mjs';
import { ordinary, sounds, skeleton, strip } from '../../../assets/kiwi-ai/core/read/names.mjs';
import { FILLER } from '../../../assets/kiwi-ai/core/read/words.mjs';
import { when } from '../../../assets/kiwi-ai/core/read/when.mjs';

/* Un mot, ici : des lettres et des chiffres (« 7assan », « Karim2 »). Le même découpage partout, sinon un nom passe entre les deux. */
const L = '\\p{L}\\p{M}\\p{N}', esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const flat = (s) => norm(String(s || '')).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ');
const WORD = new RegExp(`\\[[CET]\\s?\\d+\\]|[${L}]{3,}`, 'gu');
/* Neuf chiffres et plus à la suite, avec ou sans espaces : un téléphone, un IBAN, un identifiant. */
const PHONE = /(?<![\d.,])(?:\+|00)?\d(?:[\s.-]?\d){8,}(?![\d])/g;

/* Trois sortes de mots. « grammaire » : le, quel, hier, table ; jamais un nom, même pour un client nommé « Les Amis du Café ».
 * « courant » : rose, noël, café, et les petits mots qui sont aussi des prénoms (Lina, Rani, علي) ; un nom seulement si quelqu'un
 * s'appelle ainsi et que tout le dit. Le reste, dès qu'il figure dans un nom du carnet, est un nom. */
const PLAIN = new Set('midi matin matins matinee nuit nuits apres weekend saison printemps automne table tables terrasse salle comptoir maison marche ecole fete passage societe monsieur madame mlle mme famille house home school party family mister garden sba7 lil 3chiya dar souk الصباح صباح الليل ليل المساء مساء العشيه الدار دار السوق سوق العائله عائله السيد السيده'.split(' '));
const ALSO = new Set('lina rani may bahia علي لينا رمضان جمعه'.split(' '));
const seen = new Map();
const sort = (k) => { if (seen.size > 4000) seen.clear(); let v = seen.get(k); if (!v) seen.set(k, v = ALSO.has(k) ? 'courant' : /^\d+$/.test(k) || PLAIN.has(k) || FILLER.has(k) || when(k, '2026-01-15').found.length ? 'grammaire' : ordinary(k) ? 'courant' : 'autre'); return v; };

export function makeMask({ clients = [], team = [] } = {}) {
  const code = new Map(), real = new Map(), count = { C: 0, E: 0, T: 0 };
  /* Un carnet peut avoir vingt mille noms : rangés par nom entier et par mot. near : les prénoms de l'équipe et des gens dont on parle déjà. */
  const whole = new Map(), word = new Map(), first = new Set(), near = new Set();
  const token = (name, kind) => { const k = flat(name) || name; if (!code.has(k)) { const t = `[${kind}${++count[kind]}]`; code.set(k, t); real.set(t, name); near.add(k.split(' ')[0]); } return code.get(k); };
  const learn = (list, kind) => { for (const n of list) { const name = String(n || '').trim(), k = flat(name); if (k.length < 2) continue; if (!whole.has(k)) whole.set(k, [name, kind]); const W = k.split(' '); first.add(W[0]); if (kind === 'E') near.add(W[0]); for (const w of W) if (w.length > 2) (word.get(w) || word.set(w, new Map()).get(w)).set(k, [name, kind]); } };
  learn(team, 'E'); learn(clients, 'C');

  /* Les noms entiers au milieu d'une phrase, le plus long d'abord. */
  const wholes = (s) => {
    const f = ` ${flat(s)} `, hit = new Map(); if (f.length > 6) for (const w of new Set(f.trim().split(' '))) for (const [k, v] of word.get(w) || []) if (k.includes(' ') && f.includes(` ${k} `)) hit.set(k, v);
    for (const [k, [name, kind]] of [...hit].sort((x, y) => y[0].length - x[0].length)) s = s.replace(new RegExp(`(?<![${L}])${k.split(' ').length === name.split(/\s+/).length ? name.split(/\s+/).map(esc).join('\\s+') : esc(name)}(?![${L}])`, 'giu'), token(name, kind)); return s;
  };
  /* « كريم » pour Karim Lahlou, « salma » pour سلمى : le même nom dans l'autre écriture, reconnu à ses consonnes. Un nom de deux consonnes
   * (Imane, Saïd) ressemble à trop de mots : on ne le cherche que dans l'équipe et parmi les gens dont on parle déjà. */
  let heard = null; const mates = new Set(team.flatMap((n) => flat(n).split(' ')).filter((w) => w.length > 2));
  const other = (k) => {
    const ar = ARABIC.test(k), forms = [...new Set([k, strip(k)])], out = new Map(), add = (n) => { for (const [a, b] of word.get(n) || []) out.set(a, b); };
    if (!heard) { heard = new Map(); for (const n of word.keys()) { const b = skeleton(n), id = (ARABIC.test(n) ? 'a' : 'l') + b; if (b.length > 2) (heard.get(id) || heard.set(id, []).get(id)).push(n); } }
    for (const f of forms) { const b = skeleton(f); if (b.length > 2) (heard.get((ar ? 'l' : 'a') + b) || []).forEach(add); }
    if (!out.size) for (const n of [...mates, ...[...code.keys()].flatMap((x) => x.split(' '))]) if (n.length > 2 && ARABIC.test(n) !== ar && forms.some((f) => f.length > 2 && sounds(f, n))) add(n); return out;
  };
  /* Un prénom ou un nom seul : « Bonjour karim », « imane travaille demain ? ». typed : ce que le patron a tapé, où « rose » peut n'être qu'une couleur. */
  const lone = (s, typed) => s.replace(WORD, (w) => {
    if (w[0] === '[') return w; const k = flat(w), as = sort(k); if (as === 'grammaire') return w; const exact = (kind) => token(w[0].toUpperCase() + w.slice(1), kind);
    let own = word.get(k); if (as === 'courant') return own && first.has(k) && (!typed || near.has(k) || /^\p{Lu}/u.test(w)) ? exact([...own.values()][0][1]) : w;
    if (!own && typed && sort(strip(k)) === 'autre') own = other(k); if (!own || !own.size) return w; const people = [...own.values()];
    /* Trois Karim au carnet : si l'un d'eux est déjà dans la conversation, c'est de lui qu'on parle. */
    if (typed) { const met = people.length === 1 ? people : people.filter(([n]) => code.has(flat(n))); if (met.length === 1) return token(met[0][0], met[0][1]); }
    return exact(people[0][1]);
  });
  /* Ce que le patron a tapé : la question, une note, le réglage d'une recherche. */
  const question = (text) => lone(wholes(String(text || '').replace(PHONE, (p) => { const t = `[T${++count.T}]`; real.set(t, p); return t; })), true);
  /* Les faits d'une recherche et les réponses déjà écrites : un nom exact, un nom dans une phrase, un prénom. */
  const line = (s) => { const w = whole.get(flat(s)); return w && sort(flat(s)) !== 'grammaire' ? token(w[0], w[1]) : lone(wholes(s.replace(PHONE, '[number hidden]')), false); };
  const isName = (k) => /^\p{Lu}|[\u0600-\u06ff]/u.test(k) || (k.includes(' ') && whole.has(flat(k)));
  const deep = (v) => (typeof v === 'string' ? line(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [isName(k) ? line(k) : k, deep(x)])) : v);
  /* Les réglages d'une recherche, tels que le modèle les verra. spec : { clé: { e: [valeurs fixes] } } ; une date ou une valeur fixe n'est pas un nom. */
  const typed = (v) => (typeof v === 'string' ? question(v) : Array.isArray(v) ? v.map(typed) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typed(x)])) : v);
  const args = (a, spec = {}) => Object.fromEntries(Object.entries(a || {}).map(([k, v]) => [k, (spec[k] && (spec[k].e || (spec[k].of && spec[k].of.enum))) || /^(?:period|compare|date|month)$/.test(k) ? v : typed(v)]));
  /* Le chemin du retour, sur du texte et sur les réglages d'une recherche. Un code inventé ne montre rien d'étrange. */
  const show = (s) => String(s).replace(/(\b[Dd]e|\b[Qq]ue) (?=\[([CE])\s?(\d+)\])/g, (t, w, k, n) => (/^[aeiouàâéèêëîïôûAEIOUÀÂÉÈÊËÎÏÔÛ]/.test(real.get(`[${k}${n}]`) || '') ? w.slice(0, -1) + '’' : t)).replace(/\[([CET])\s?(\d+)\]/g, (t, k, n) => real.get(`[${k}${n}]`) || '');
  const back = (v) => (typeof v === 'string' ? show(v) : Array.isArray(v) ? v.map(back) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x)])) : v);
  return { question, facts: deep, args, show, back, size: () => code.size };
}
