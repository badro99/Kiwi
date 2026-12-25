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
const WORD = new RegExp(`\\[[CET]\\s?\\d+\\]|[${L}]{2,}`, 'gu');
/* Neuf chiffres et plus à la suite, avec ou sans espaces : un téléphone, un IBAN, un identifiant. */
const PHONE = /(?<![\d.,])(?:\+|00)?\d(?:[\s.-]?\d){8,}(?![\d])/g;

/* Un mot du carnet n'est pas toujours un nom.
 *   rien      le, caisse, société, Ben, Si : jamais un nom à lui seul.
 *   grammaire quel, hier, tout : pareil, sauf pour quelqu'un de l'équipe.
 *   double    lina (« à nous »), rani (« je suis »), علي (« sur moi »), mai, Noël : un prénom ET un petit mot. La phrase tranche.
 *   prenom    Rose, Olive, حسن : le vocabulaire les connaît, mais si quelqu'un s'appelle ainsi, c'est lui.
 *   courant   café, bijou : un nom seulement en entier (« Café Atlas »).
 *   autre     tout le reste : dès qu'il figure dans un nom, c'est un nom. */
const PLAIN = new Set(('le la les un une des du de au aux mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs ce cet cette ces chez the my our el al ben bel ait ould bent abd abou bou ibn oum si haj hajj hajja lalla moulay mr mme mlle dr monsieur madame mister miss sa ste sarl sarlau eurl ets societe '
  + 'caisse caissier caissiere serveur serveuse cuisine cuisinier cuisiniere chef bar barman barmaid vendeur vendeuse livreur manager gerant gerante patron patronne admin staff equipe employe employee responsable stagiaire extra test client cliente clients cashier waiter waitress seller owner driver '
  + 'mad dh dhs dirham dirhams eur euro usd kg gr ml cl cm mm km kwh xl xxl xs tva cnss amo ice rib iban ir is cpu ae dgi ttc ht qr درهم '
  + 'hotel restaurant resto snack traiteur boulangerie patisserie epicerie superette supermarche pharmacie garage salon coiffure clinique cabinet agence bureau magasin boutique atelier usine ferme cooperative association club centre center groupe group holding service services import export trading concept design digital studio event events food riad residence villa immeuble syndic lycee universite commune ministere banque assurance transport logistique construction travaux btp '
  + 'maroc morocco france casa casablanca rabat sale marrakech tanger agadir fes meknes oujda tetouan kenitra mohammedia essaouira nador المغرب الرباط مراكش طنجه اكادير فاس مكناس وجده تطوان '
  + 'midi matin matins matinee nuit nuits apres weekend saison printemps automne table tables terrasse salle comptoir maison marche ecole fete passage famille house home school party family garden sba7 lil 3chiya dar souk على الصباح صباح الليل ليل المساء مساء العشيه الدار دار السوق سوق العائله عائله السيد السيده سي لالا مولاي الحاج الحاجه بن بنت ابن ال').split(' '));
const DOUBLE = new Set('ana dima hadi safi lina rani may mai will bill kamel sidi kbir sghir zid kay kat noel summer june april august avril mars ramadan بها هنا علي لينا هادي كامل كامله زيد عيد رمضان جمعه كبير الكبير'.split(' ')), DATE = new Set('may mai noel summer june april august avril mars ramadan عيد رمضان جمعه'.split(' '));
const GIVEN = new Set('lia tina bahia rose olive blanche raja zara tim rod sunny حسن انس غيثه كريمه'.split(' '));
/* Ce qui, à côté d'un mot double, en fait quelqu'un : « doit lina », « rani a payé », « et lina ? ». */
const AHEAD = new Set('doit doivent devait client cliente klient kliyan kliyana monsieur madame mme mlle mr mister miss si lalla haj hajja appelle appeler contacte contacter relance relancer employe employee salarie salariee vendeur vendeuse serveur serveuse livreur caissier caissiere cuisinier nomme nommee named called customer kaysalni katsalni kisalni ktsalni kaysal katsal smito smitha smiytha الزبون الزبونه العميل العميله السيد السيده الموظف الموظفه البايع البايعه النادل النادله كيسالني كتسالني كيسال كتسال سميتو سميتها اسمه اسمها'.split(' '));
const NEAR = new Set('a pour de avec chez par for to from with by does did dial dyal m3a 3nd 3end ديال مع عند'.split(' '));
const AFTER = new Set('me m nous doit devait travaille travaillait bosse paye paie vient achete commande gagne vend pointe owes owe works worked paid bought sells sold came 3ndha 3ndo 3ndou 3andha 3ando kaysalni katsalni kaysal katsal khdam khddam khedam khdama khddama khedama jat khlls khllsat khelles khellsat عندو عندها كيسالني كتسالني كيسال كتسال خدام خدامه جات خلص خلصات كيخدم كتخدم شرات خدمت حضرت'.split(' ')), BESIDE = new Set('a est etait has is was ja جا'.split(' '));
const LINK = new Set('et w o ou and alors puis donc sinon what about و'.split(' '));
const seen = new Map();
const sort = (k) => { if (seen.size > 4000) seen.clear(); let v = seen.get(k); if (!v) seen.set(k, v = /^\d+$/.test(k) || PLAIN.has(k) ? 'rien' : DOUBLE.has(k) ? 'double' : GIVEN.has(k) ? 'prenom' : FILLER.has(k) || when(k, '2026-01-15').found.length ? 'grammaire' : ordinary(k) ? 'courant' : k.length < 3 ? 'double' : 'autre'); return v; };
/* La phrase parle-t-elle de quelqu'un ? s : le texte, i et n : où est le mot. */
const someone = (s, i, n, k) => {
  const pre = flat(s.slice(0, i)).split(' ').filter(Boolean), post = flat(s.slice(i + n)).split(' ').filter(Boolean), p = pre[pre.length - 1], q = post[0], date = DATE.has(k);
  if (AHEAD.has(p) || AFTER.has(q) || (!date && (NEAR.has(p) || BESIDE.has(q)))) return true; if (!date && [...pre, ...post].every((x) => LINK.has(x))) return true;
  return /^\p{Lu}/u.test(s.slice(i)) && !/(?:^|[.!?:\n])\s*$/.test(s.slice(0, i));
};

export function makeMask({ clients = [], team = [] } = {}) {
  const code = new Map(), real = new Map(), count = { C: 0, E: 0, T: 0 };
  /* Un carnet peut avoir vingt mille noms : rangés par nom entier et par mot. first : les prénoms ; mate : ceux de l'équipe ; met : ceux des gens dont on parle déjà. */
  const whole = new Map(), word = new Map(), first = new Set(), mate = new Set(), met = new Set();
  const call = (W) => W.find((w) => w.length > 1 && sort(w) !== 'rien') || W[0];
  const token = (name, kind) => { const k = flat(name) || name; if (!code.has(k)) { const t = `[${kind}${++count[kind]}]`; code.set(k, t); real.set(t, name); met.add(call(k.split(' '))); } return code.get(k); };
  const learn = (list, kind) => { for (const n of list) { const name = String(n || '').trim(), k = flat(name); if (k.length < 2) continue; if (!whole.has(k)) whole.set(k, [name, kind]); const W = k.split(' '), c = call(W); first.add(c); if (kind === 'E') mate.add(c); for (const w of W) if (w.length > 1) (word.get(w) || word.set(w, new Map()).get(w)).set(k, [name, kind]); } };
  learn(team, 'E'); learn(clients, 'C');

  /* Les noms entiers au milieu d'une phrase, le plus long d'abord ; un chiffre collé (« Karim Lahlou2 ») ne les cache pas. */
  const apart = (f) => f.replace(/(\p{L})(?=\p{N})|(\p{N})(?=\p{L})/gu, '$1$2 ');
  const wholes = (s) => {
    const f = flat(s), T = ` ${f} | ${apart(f)} `, hit = new Map(); if (f.length > 4) for (const w of new Set(T.split(/[ |]+/))) for (const [k, v] of word.get(w) || []) if (k.includes(' ') && T.includes(` ${k} `)) hit.set(k, v);
    for (const [k, [name, kind]] of [...hit].sort((x, y) => y[0].length - x[0].length)) { const n = name.split(/\s+/), side = (c) => (/\p{N}/u.test(c) ? L : '\\p{L}\\p{M}'); s = s.replace(new RegExp(`(?<![${side(name[0])}])${k.split(' ').length === n.length ? n.map(esc).join('\\s+') : esc(name)}(?![${side(name[name.length - 1])}])`, 'giu'), token(name, kind)); } return s;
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
  /* Un prénom ou un nom seul : « Bonjour karim », « imane travaille demain ? ». typed : ce que le patron a tapé, où « lina » peut vouloir dire « à nous ». */
  const lone = (s, typed) => s.replace(WORD, (w, i, all) => {
    if (w[0] === '[') return w; const k = flat(w), as = PLAIN.has(w) ? 'rien' : sort(k); if (as === 'rien') return w; let own = word.get(k); const exact = (kind) => token(w[0].toUpperCase() + w.slice(1), kind), one = () => exact([...own.values()][0][1]);
    if (as !== 'autre') {
      if (!own) return w; const mine = first.has(k), us = mate.has(k);
      if (as === 'prenom') return mine ? one() : w; if (as === 'double' || (as === 'grammaire' && us)) return mine && (!typed || met.has(k) || someone(all, i, w.length, k)) ? one() : w;
      return as === 'courant' && (us || (whole.has(k) && (!typed || !/^\p{Ll}/u.test(w) || someone(all, i, w.length, k)))) ? one() : w;
    }
    /* « Karim2 », « 2karim » : le nom est dans les lettres. */
    if (!own && /\p{N}/u.test(k) && /\p{L}/u.test(k)) return w.replace(/[\p{L}\p{M}]{3,}/gu, (part) => (word.has(flat(part)) ? lone(part, typed) : part));
    /* « ولينا ؟ », « ميساج لعلي » : le petit mot collé devant. */
    const bare = typed && !own ? strip(k) : k, two = bare !== k && first.has(bare) && sort(bare); if ((two === 'double' || two === 'prenom') && (two === 'prenom' || /^[lدلd]/.test(k) || met.has(bare) || someone(all, i, w.length, bare))) return w.slice(0, w.length - bare.length) + token(bare, [...word.get(bare).values()][0][1]);
    if (!own && typed && sort(strip(k)) === 'autre') own = other(k); if (!own || !own.size) return w; const people = [...own.values()];
    /* Trois Karim au carnet : si l'un d'eux est déjà dans la conversation, c'est de lui qu'on parle. */
    if (typed) { const known = people.length === 1 ? people : people.filter(([n]) => code.has(flat(n))); if (known.length === 1) return token(known[0][0], known[0][1]); }
    return exact(people[0][1]);
  });
  /* Ce que le patron a tapé : la question, une note, le réglage d'une recherche. */
  const question = (text) => lone(wholes(String(text || '').replace(PHONE, (p) => { const t = `[T${++count.T}]`; real.set(t, p); return t; })), true);
  /* Les faits d'une recherche et les réponses déjà écrites : un nom exact, un nom dans une phrase, un prénom. */
  const line = (s) => { const k = flat(s), w = whole.get(k); return w && !/^\d{1,4}$/.test(k) ? token(w[0], w[1]) : lone(wholes(s.replace(PHONE, '[number hidden]')), false); };
  const isName = (k) => /^\p{Lu}|[\u0600-\u06ff]/u.test(k) || (whole.has(flat(k)) && (k.includes(' ') || /^(?:autre|prenom|double)$/.test(sort(flat(k)))));
  const deep = (v) => (typeof v === 'string' ? line(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [isName(k) ? line(k) : k, deep(x)])) : v);
  /* Les réglages d'une recherche, tels que le modèle les verra. spec : { clé: { e: [valeurs fixes] } } ; une date ou une valeur fixe n'est pas un nom. */
  const typed = (v) => (typeof v === 'string' ? question(v) : Array.isArray(v) ? v.map(typed) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typed(x)])) : v);
  const args = (a, spec = {}) => Object.fromEntries(Object.entries(a || {}).map(([k, v]) => [k, (spec[k] && (spec[k].e || (spec[k].of && spec[k].of.enum))) || /^(?:period|compare|date|month)$/.test(k) ? v : typed(v)]));
  /* Le chemin du retour, sur du texte et sur les réglages d'une recherche. Un code inventé ne montre rien d'étrange. */
  const show = (s) => String(s).replace(/(\b[Dd]e|\b[Qq]ue) (?=\[([CE])\s?(\d+)\])/g, (t, w, k, n) => (/^[aeiouàâéèêëîïôûAEIOUÀÂÉÈÊËÎÏÔÛ]/.test(real.get(`[${k}${n}]`) || '') ? w.slice(0, -1) + '’' : t)).replace(/\[([CET])\s?(\d+)\]/g, (t, k, n) => real.get(`[${k}${n}]`) || '');
  const back = (v) => (typeof v === 'string' ? show(v) : Array.isArray(v) ? v.map(back) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x)])) : v);
  return { question, facts: deep, args, show, back, size: () => code.size };
}
