/* Kiwi AI · la première phrase : elle répond au mot près à ce qui a été demandé.
 *
 * « à quelle heure je vends le plus ? » et « combien j'ai fait ? » lisent les mêmes ventes ; la
 * question donne l'angle (`focus`), et l'angle donne la phrase. Une fonction rend le texte entier,
 * ou { before } quand la phrase habituelle (say.mjs) doit suivre. `talk` : bonjour, merci, et ce
 * que Kiwi AI refuse. */
import { of, say, comma } from './say.mjs';
import fr from './lead/fr.mjs';
import en from './lead/en.mjs';
import ar from './lead/ar.mjs';
import { dj, az } from './lead/darija.mjs';
import { decideWords } from './say/decide.mjs';
import { latestWords } from './say/latest.mjs';
import { preciseWords } from './say/precise.mjs';
import { nearerWords } from './say/nearer.mjs';

const MAKERS = { fr, en, ar, dj, az }, made = {};
const on = (lang) => { const l = MAKERS[lang] ? lang : 'fr', S = of(l); return made[l] || (made[l] = MAKERS[l](S.u, S.by)); };
const clean = (t) => String(t || '').replace(/ +/g, ' ').replace(/…\./g, '…').trim();

/* « Hicham, hier, en espèces ? » : la phrase nomme la personne, et ce sont ses ventes, pas celles de la boutique. */
const theirs = (z, who, lang) => (z.includes(who) ? z : `**${who}**${lang === 'fr' ? ' :' : ':'} ${lang === 'fr' ? z[0].toLowerCase() + z.slice(1) : z}`.replace('de vos ventes', 'de ses ventes').replace('of your sales', 'of their sales').replace('من مبيعاتك', 'من هذه المبيعات').replace('من البيع ديالك', 'من هاد المبيعات').replace('men lbi3 dyalek', 'men had lmabi3at'));
export function lead(name, r, focus, lang, about) {
  const L = on(lang), f = r.facts || {}, old = L.lead[name] || {}, T = { ...old, ...of(lang).first[name] };
  Object.assign(T, decideWords(of(lang).u, MAKERS[lang] ? lang : 'fr', of(lang).by)[name] || {}, latestWords(MAKERS[lang] ? lang : 'fr')[name] || {}, preciseWords(MAKERS[lang] ? lang : 'fr')[name] || {}, nearerWords(MAKERS[lang] ? lang : 'fr')[name] || {});
  /* « un résumé » : le total d'abord, puis le classement. */
  if (focus === 'summary') return f.split === 'item' && f.tickets ? { text: say(name, { facts: { ...f, split: undefined, sorted_by: undefined, rows: undefined } }, lang) } : null;
  const fn = focus === 'sure' ? T.sure || L.sure : T[focus]; if (!fn) return null;
  try { const t = fn(f, about, r.args || {}) || (old[focus] && old[focus] !== fn ? old[focus](f, about, r.args || {}) : ''); const C = (z) => comma(clean(name === 'sales' && f.seller && /^(?:cash|card|transfer|cheque)$/.test(focus) ? theirs(z, f.seller, lang) : z), lang); return !t ? null : t.before ? { text: C(t.before) } : { text: C(t), only: true }; } catch (_) { return null; }
}
export const talk = (key, lang) => on(lang).talk[key] || on(lang).talk.empty;
