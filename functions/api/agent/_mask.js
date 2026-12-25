/* Kiwi AI · les noms des gens ne partent pas.
 *
 * Avant d'envoyer quoi que ce soit au modèle, chaque nom de client et d'employé devient un code
 * ([C1], [E2]), entier ou prénom seul, dans la question, les notes, les réglages et les résultats. Le modèle raisonne avec les codes ; les vrais noms reviennent ici, sur le serveur de
 * Kiwi, juste avant l'écran du patron. Un numéro de téléphone n'existe pas dans les faits
 * (assets/kiwi-ai/core/people.mjs), et ceux que quelqu'un tape sont cachés pareil. */
import { norm, ARABIC } from '../../../assets/kiwi-ai/core/read/norm.mjs';
import { ordinary, sounds, skeleton, strip } from '../../../assets/kiwi-ai/core/read/names.mjs';
import { when } from '../../../assets/kiwi-ai/core/read/when.mjs';

const LETTER = '\\p{L}\\p{M}', esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const flat = (s) => norm(String(s || '')).trim();
/* Neuf chiffres et plus à la suite, avec ou sans espaces : un téléphone, un IBAN, un identifiant. */
const PHONE = /(?<![\d.,])(?:\+|00)?\d(?:[\s.-]?\d){8,}(?![\d])/g;

/* Un moment, un lieu, un mot du commerce : jamais un nom à lui seul, même si un client s'appelle « Table Terrasse » ou « Amine Midi ». */
const PLAIN = new Set('midi matin matins matinee nuit nuits apres weekend saison printemps automne table tables terrasse salle comptoir maison marche ecole fete passage societe monsieur madame mlle mme famille house home school party family mister table garden sba7 lil 3chiya dar souk الصباح صباح الليل ليل المساء مساء العشيه الدار دار السوق سوق العائله عائله السيد السيده'.split(' '));
const words = new Map(), plain = (k) => { if (words.size > 4000) words.clear(); if (!words.has(k)) words.set(k, PLAIN.has(k) || ordinary(k) || when(k, '2026-01-15').found.length > 0); return words.get(k); };

export function makeMask({ clients = [], team = [] } = {}) {
  const code = new Map(), real = new Map(), count = { C: 0, E: 0, T: 0 };
  const token = (name, kind) => { const k = flat(name) || name; if (!code.has(k)) { const t = `[${kind}${++count[kind]}]`; code.set(k, t); real.set(t, name); } return code.get(k); };
  /* Une équipe tient dans une ligne ; un carnet peut avoir vingt mille noms : on les range par nom entier et par mot. */
  const whole = new Map(), word = new Map();
  const learn = (list, kind) => { for (const n of list) { const name = String(n || '').trim(), k = flat(name); if (k.length < 2) continue; if (!whole.has(k)) whole.set(k, [name, kind]); for (const w of k.split(' ')) if (w.length > 2) { const s = word.get(w) || word.set(w, new Map()).get(w); s.set(k, [name, kind]); } } };
  learn(team, 'E'); learn(clients, 'C');
  const known = (s) => whole.get(flat(s));

  /* Les noms entiers au milieu d'une phrase, le plus long d'abord. */
  const wholes = (s) => {
    const f = flat(s), hit = new Map(); if (f.length > 4) for (const w of new Set(f.split(' '))) for (const [k, v] of word.get(w) || []) if (k.includes(' ') && ` ${f} `.includes(` ${k} `)) hit.set(k, v);
    for (const [, [name, kind]] of [...hit].sort((x, y) => y[0].length - x[0].length)) s = s.replace(new RegExp(`(?<![${LETTER}])${name.split(/\s+/).map(esc).join('\\s+')}(?![${LETTER}])`, 'giu'), token(name, kind)); return s;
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
  /* Trois Karim au carnet : si l'un d'eux est déjà dans la conversation, c'est de lui qu'on parle.
   * Un prénom ou un nom seul : « Bonjour Karim », « imane travaille demain ? ». Un mot de tous les jours reste un mot, même porté par un client (Mme Rose, M. Grand). */
  const WORD = new RegExp(`(?<![${LETTER}\\[])[${LETTER}]{3,}(?![${LETTER}\\]])`, 'gu'), lone = (s, typed) => s.replace(WORD, (w) => {
    const k = flat(w); if (plain(k) || (!typed && !/^\p{Lu}|[\u0600-\u06ff]/u.test(w))) return w; const own = word.get(k) || (typed && !plain(strip(k)) && other(k)); if (!own || !own.size) return w; const people = [...own.values()];
    if (typed) { const met = people.length === 1 ? people : people.filter(([n]) => code.has(flat(n))); if (met.length === 1) return token(met[0][0], met[0][1]); }
    return token(w[0].toUpperCase() + w.slice(1), people[0][1]);
  });
  /* Ce que le patron a tapé (question, note, réglage d'une recherche) : sans majuscules, un nom seul compte aussi. */
  const question = (text) => lone(wholes(String(text || '').replace(PHONE, (p) => { const t = `[T${++count.T}]`; real.set(t, p); return t; })), true);
  /* Les faits d'une recherche et les réponses déjà écrites. */
  const line = (s) => { const w = known(s); return w ? token(w[0], w[1]) : lone(wholes(s.replace(PHONE, '[number hidden]')), false); };
  const deep = (v) => (typeof v === 'string' ? line(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [/^\p{Lu}|[\u0600-\u06ff]/u.test(k) ? line(k) : k, deep(x)])) : v);
  /* Le chemin du retour, sur du texte et sur les réglages d'une recherche. Un code inventé ne montre rien d'étrange. */
  const show = (s) => String(s).replace(/(\b[Dd]e|\b[Qq]ue) (?=\[([CE])\s?(\d+)\])/g, (t, w, k, n) => (/^[aeiouàâéèêëîïôûAEIOUÀÂÉÈÊËÎÏÔÛ]/.test(real.get(`[${k}${n}]`) || '') ? w.slice(0, -1) + '’' : t)).replace(/\[([CET])\s?(\d+)\]/g, (t, k, n) => real.get(`[${k}${n}]`) || '');
  const back = (v) => (typeof v === 'string' ? show(v) : Array.isArray(v) ? v.map(back) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x)])) : v);
  /* Les réglages d'une recherche, tels que le modèle les verra. spec : { clé: { e: [valeurs fixes] } } ; une date ou une valeur fixe n'est pas un nom. */
  const typed = (v) => (typeof v === 'string' ? question(v) : Array.isArray(v) ? v.map(typed) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typed(x)])) : v);
  const args = (a, spec = {}) => Object.fromEntries(Object.entries(a || {}).map(([k, v]) => [k, (spec[k] && (spec[k].e || (spec[k].of && spec[k].of.enum))) || /^(?:period|compare|date|month)$/.test(k) ? v : typed(v)]));
  return { question, facts: deep, args, show, back, size: () => code.size };
}
