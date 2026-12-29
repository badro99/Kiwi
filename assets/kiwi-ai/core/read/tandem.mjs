/* Kiwi AI · le moteur et l'IA, à deux sur la même question.
 *
 * Mesuré le 29 déc. 2026 : les réponses à moitié venaient toutes du même endroit. « Combien aujourd'hui et qui me doit encore ? » : le
 * moteur était sûr d'une moitié, l'IA n'avait droit qu'à une recherche et répondait « il faut réfléchir », et Kiwi gardait la moitié.
 *
 *   draft(U)               ce que le moteur montre à l'IA : ses recherches, les mots qu'il n'a pas compris, et s'il sait avoir perdu un détail
 *   weave(U, R, W, prev)   ce qu'on fait de sa réponse (functions/api/agent/_reader.js) :
 *       { ok }              le brouillon dit tout : il part
 *       { calls, parts }    deux ou trois questions dans une : l'IA donne les mots de chacune, le moteur relit chaque part comme une
 *                           question entière, et les deux se mettent d'accord part par part (both.mjs)
 *       { think, missing }  des mots qu'aucune recherche ne sait porter : vérifiés dans la phrase, ils retirent au moteur sa réponse
 *       le reste            une seule lecture, comme avant (both.mjs › settle)
 * L'IA ne donne jamais un chiffre. Ce qu'elle avance se prouve dans la phrase, ou tombe. */
import { understand } from '../intent.mjs';
import { recheck, settle } from './both.mjs';
import { match } from '../match.mjs';
import { findName, tokens } from './names.mjs';
import { ARABIC, motif as M, norm } from './norm.mjs';
import { proven, written } from './proof.mjs';
import { tidy } from './slips.mjs';
import { uncarried } from './uncarried.mjs';
import { HOWTO, ONTICKET } from './unmet.mjs';
import { FILLER } from './words.mjs';

const focusAt = (U, i) => (U.focuses ? U.focuses[i] : i === 0 ? U.focus : null) || null;
export function draft(U) {
  if (U.reply || U.compose || U.decided || U.deep || !(U.calls || []).length || U.conf < 0.45) return null;
  const odd = [...new Set([...(U.odd || []), ...(U.loose || [])])].slice(0, 6);
  return { calls: U.calls.slice(0, 4).map((c, i) => ({ name: c.name, args: c.args, ...(typeof focusAt(U, i) === 'string' ? { focus: focusAt(U, i) } : {}) })), ...(odd.length ? { odd } : {}), ...(U.strict || (U.missed || []).length ? { lost: true } : {}) };
}

/* Les traces d'un doute n'ont plus lieu d'être une fois la lecture retenue. */
const clean = ({ doubt, maybe, deep, missed, odd, loose, strict, duel, about, amount, focuses, exact, ...rest }) => { void [doubt, maybe, deep, missed, odd, loose, strict, duel, about, amount, focuses, exact]; return rest; };
/* half : ce que le moteur tenait n'était qu'une partie (ui/ask.mjs garde sa réponse en réserve). */
const think = (U) => ({ ...U, sure: false, deep: true, half: true, by: 'ai' });
const heavy = (s) => tokens(norm(s)).filter((w) => w.length > 2 && !FILLER.has(w));
const has = (said, w) => said.includes(w.length > 4 ? w.slice(0, 4) : w);

/* Ce que l'IA dit manquant : des mots de la phrase, que les recherches du moteur ne portent pas déjà. */
function lost(U, missing, W) {
  const L = heavy(missing), said = norm(U.text || ''), dates = (understand(missing, W, null).saw || {}).periods || [], kept = norm((U.calls || []).flatMap((c) => Object.values(c.args || {}).flat()).filter((v) => typeof v === 'string').join(' '));
  if (!L.length || !L.every((w) => has(said, w)) || L.every((w) => has(kept, w))) return false;
  return !(dates.length && (U.calls || []).some((c) => Object.values(c.args || {}).some((v) => dates.includes(v))));
}

/* La part de la phrase que l'IA a découpée, si ce sont bien ses mots ; sinon la phrase entière. */
const NAMES = ['item', 'category', 'seller', 'person', 'name', 'to', 'supplier', 'ingredient', 'size', 'color'];
const share = (part, text) => { const L = tokens(norm(part || '')), said = norm(text); return L.length && L.filter((w) => said.includes(w)).length >= L.length * 0.8 ? String(part) : text; };
/* Des morceaux coupés dans l'ordre de la phrase vont chacun jusqu'au suivant : « le stock de pulls Atlas », « les robes », et « b kolchi
 * les tailles » entre les deux n'est à personne. Le mot oublié revient au morceau qui le précède, la fin au dernier. */
const LINK = /[\s,;:.!?،؛؟]*(?:\s(?:et|and|plus|puis|then|w|o|wa|aussi|also|و|ثم))*[\s,;:.!?،؛؟]*$/iu;
export function reach(parts, text) {
  const low = String(text).toLowerCase(), at = []; let from = 0; for (const p of parts || []) { const q = String(p || '').trim().toLowerCase(), i = q ? low.indexOf(q, from) : -1; if (i < 0) return null; at.push(i); from = i + q.length; }
  return at.length > 1 ? at.map((i, k) => String(text).slice(k ? i : 0, k + 1 < at.length ? at[k + 1] : undefined).replace(LINK, '')) : null;
}
const key = (c, f) => JSON.stringify([c.name, Object.entries(c.args).filter(([, v]) => v != null).sort(), f || null]);
/* Un bénéfice « du loyer » sans nouveau montant est le même bénéfice. */
const bare = (c) => key({ name: c.name, args: c.name === 'profit' && !(c.args.new_cost || c.args.add_cost || c.args.cost_percent) ? { ...c.args, cost: null } : c.args }, null);
/* « depuis lundi, cheesecake ou crème caramel ? » : la même mesure de deux choses nommées ; la date dite une fois vaut pour les deux. */
const WHOSE = ['item', 'category', 'seller', 'name', 'person', 'supplier'], faced = (L) => L.every((x) => x.name === L[0].name) && WHOSE.some((k) => L.every((x) => x.args[k] != null) && new Set(L.map((x) => x.args[k])).size === L.length);
function several(U, R, W, prev) {
  if (U.reply && U.sure) return { ...U, by: 'rules' };
  const text = U.text || '', all = norm(text), dates = (U.saw || {}).periods || [], names = [...((U.saw || {}).names || []), ...(U.calls || []).flatMap((c) => Object.values(c.args || {}))].filter((v) => typeof v === 'string'), got = [], wide = reach(R.parts, text), mine = (c) => { const j = (U.calls || []).findIndex((k) => key(k, null) === key(c, null)); return j < 0 ? null : focusAt(U, j); };
  for (let i = 0; i < R.calls.length; i++) {
    const c = R.calls[i], u = understand(wide ? wide[i] : share((R.parts || [])[i], text), W, prev, { screen: U.lang }), saw = u.saw || {}, own = (saw.periods || []).length > 0;
    /* Le moteur est sûr de ce morceau et l'IA dit la même chose, un détail en moins : sa lecture, avec le détail. */
    const k0 = (u.calls || [])[0], alike = u.sure && !u.reply && !u.decided && u.calls.length === 1 && k0.name === c.name && Object.entries(c.args).every(([x, v]) => v == null || k0.args[x] === v || x === 'period' && !own) && (!(R.focuses || [])[i] || R.focuses[i] === u.focus);
    const V = alike ? { ...u, calls: [{ name: k0.name, args: { ...k0.args } }] } : settle({ ...u, ...(u.reply ? { reply: undefined, sure: false, calls: [] } : {}), saw: { ...saw, names, said: saw.said || all, periods: own ? saw.periods : dates, year: saw.year || (U.saw || {}).year } }, { calls: [c], focus: (R.focuses || [])[i] || null, ...((R.abouts || [])[i] != null ? { about: R.abouts[i] } : {}), ...((R.days || [])[i] ? { days: R.days[i] } : {}) }, W, prev);
    if (u.reply === 'loan' && u.sure || !V.sure || V.reply || !(V.calls || []).length) return think(U);
    /* « la masse salariale par mois » : l'IA donne l'équipe, le moteur a lu de quoi on parle. */
    if (!V.focus && k0 && u.calls.length === 1 && k0.name === c.name && V.calls.length === 1 && typeof u.focus === 'string' && u.focus && proven(c.name, u.focus, saw.said || '')) { V.focus = u.focus; if (!c.args.period && k0.args.period) V.calls[0].args.period = k0.args.period; }
    V.calls.forEach((k, j) => {
      const a = { ...k.args }; if (j === 0 && k.name === c.name) {
        /* « les ventes et le bénéfice d'hier » : la date et le nom dits une fois valent pour les deux */
        if (!own && c.args.period && dates.includes(c.args.period)) a.period = c.args.period; else if (!own && dates.length === 1 && a.period && a.period !== dates[0] && faced(R.calls)) a.period = dates[0];
        for (const x of NAMES) if (a[x] == null && typeof c.args[x] === 'string' && written(c.args[x], all, names)) a[x] = c.args[x];
      }
      const f = focusAt(V, j) || mine({ name: k.name, args: a }); got.push({ c: { name: k.name, args: a }, f, b: j === 0 ? V.about : undefined, lost: j === 0 && !!(R.focuses || [])[i] && !f });
    });
  }
  /* « la quantité et le chiffre du jus d'orange » : la même phrase dit les deux */
  const twin = (x, i) => x.c.name === 'sales' && x.f === 'units' && got.some((y, j) => j !== i && !y.f && key(y.c, null) === key(x.c, null));
  const L = got.filter((x, i) => !twin(x, i) && got.findIndex((y) => key(y.c, y.f) === key(x.c, x.f)) === i).slice(0, 4), base = { ...clean(U), reply: undefined, compose: undefined, sure: true, conf: 0.9, by: 'ai' };
  /* Le moteur tenait déjà autant de moitiés : les siennes, il les a lues mot à mot. */
  const guide = (X) => X.some((c) => c.name === 'how_to'); if (U.sure && U.calls.length >= L.length && !(guide(U.calls) && !guide(L.map((x) => x.c))) && !(L.length > 1 && faced(L.map((x) => x.c)) && L[0].c.name === 'stock' && new Set(U.calls.map((c) => c.name)).size > 1)) return { ...U, by: 'rules' };
  /* « … et je peux payer le loyer ? » : la question précise n'a pas pu se prouver, et ce qui reste redit l'autre moitié. Une réponse manquerait. */
  if (got.some((x, i) => got.some((y, j) => j !== i && bare(y.c) === bare(x.c) && (x.lost || (x.f || null) === (y.f || null) && key(x.c, null) !== key(y.c, null))))) return think(U);
  if (L.length === 1) return { ...base, calls: [L[0].c], focus: L[0].f, ...(L[0].b != null ? { about: L[0].b } : {}) };
  return { ...base, calls: L.map((x) => x.c), focus: null, focuses: L.map((x) => x.f), abouts: L.map((x) => x.b ?? null) };
}

/* « la différence entre un ticket en attente et un crédit ? » : deux modes d'emploi côte à côte n'expliquent rien. « ajoute-lui qu'il reste à
 * confirmer », après un message préparé : le message, pas une note pour soi. Le grand modèle écrit les deux. */
const DIFF = /(?<![a-z])(?:differen(?:ce|t)\w*|lfer9|fer9|lfar9|far9)(?![a-z])|(?<![\u0621-\u064a])(?:ال)?فرق(?![\u0621-\u064a])/;
/* « الفطور البلدي », « عصير الأفوكادو » : l'IA rend le nom comme il est écrit. Le moteur sait à quel article de la boutique il correspond. */
const BOOK = { item: ['items', 'cats', 'ingredients'], items: ['items'], category: ['cats'], ingredient: ['ingredients'], supplier: ['suppliers'] };
/* « عباية بيرل » : un mot du rayon, deux de l'article. Le nom dit en entier passe avant le rayon, sinon le prix est celui d'une autre abaya. */
const entire = (v, W) => { const f = findName(tidy(norm(v)), W.items || [], norm); return f && f.full && f.names.length === 1 && f.said.length > 1 ? f.names[0] : null; };
/* `mine` : les noms que le moteur a trouvés dans la même phrase. « الكفتة المشوية » : un mot sur deux suffit quand il y a lu Kefta grillée, lui aussi. */
const ours = (v, L, W, mine) => {
  if (typeof v !== 'string' || v === 'all') return v; const ar = ARABIC.test(v);
  for (const l of L) { const m = match(v, W[l] || []); if (m.length) return ar ? (l === 'cats' && entire(v, W)) || (m.length === 1 ? m[0] : v) : v; }
  const said = tidy(norm(v)).replace(/(?<![a-z\u0621-\u064a])(?:(?:ال)?فطور|l?ftour|breakfast)(?![a-z\u0621-\u064a])/g, 'petit dejeuner').replace(/(?<![\u0621-\u064a])(?:د|ديال )?الجمعه(?![\u0621-\u064a])/g, 'vendredi'), heavyOnes = tokens(said).filter((w) => !FILLER.has(w)).length;
  for (const l of L) { const f = findName(said, W[l] || [], norm); if (f && f.names.length === 1 && (f.full || f.said.length >= heavyOnes || mine.includes(f.names[0]))) return f.names[0]; }
  return v;
};
/* … et ce nom-là compte comme écrit dans la phrase (proof.mjs). */
const told = (U, R, R0) => { const L = R && R !== R0 ? R.calls.flatMap((c, i) => Object.entries(c.args).filter(([k, v]) => BOOK[k] && JSON.stringify(v) !== JSON.stringify(R0.calls[i].args[k])).flatMap(([, v]) => v)) : []; return L.length ? { ...U, saw: { ...(U.saw || {}), names: [...((U.saw || {}).names || []), ...L] } } : U; };
/* « شحال باقي ديال لافوكا » : l'avocat du stock, pas le jus. Quand un plat et un ingrédient portent le mot, le moteur choisit avec sa règle. */
const both = (v, W) => typeof v === 'string' && ARABIC.test(v) && [W.items, W.ingredients].every((l) => match(v, l || []).length || findName(tidy(norm(v)), l || [], norm));
const found = (U) => [...((U.saw || {}).names || []), ...(U.calls || []).flatMap((c) => Object.values(c.args || {}).flat())].filter((v) => typeof v === 'string');
/* « سعر القهوة عند … » : ce qu'un fournisseur vend est un ingrédient avant d'être un plat. « باعت الكوزينة » : la cuisine n'est pas un rayon. */
const shelf = (c, k) => (k === 'item' && c.name === 'supplier_prices' ? ['ingredients', 'items'] : BOOK[k]);
const named = (R, W, U) => { if (!R || !R.calls) return R; const mine = found(U); return { ...R, calls: R.calls.map((c) => { const a = Object.fromEntries(Object.entries(c.args || {}).map(([k, v]) => [k, !BOOK[k] || c.name === 'stock' && k === 'item' && both(v, W) ? v : Array.isArray(v) ? v.map((x) => ours(x, shelf(c, k), W, mine)) : ours(v, shelf(c, k), W, mine)])); if (c.name === 'sales' && a.item && typeof a.category === 'string' && (W.items || []).includes(a.item) && !match(a.category, W.cats || []).length) delete a.category; return { ...c, args: a }; }) }; };
const beside = (U, R, prev) => { const L = R.calls || [], was = prev && prev.calls && prev.calls[prev.calls.length - 1]; return L.length > 1 && L.every((c) => c.name === 'how_to') && DIFF.test(norm(U.text || '')) || L.length === 1 && L[0].name === 'change' && L[0].args.kind === 'note' && !!was && was.name === 'message' && !(U.sure && (U.calls[0] || {}).name === 'change'); };
/* « comment j'annule un ticket » → « et ça revient dans le stock tout seul ? » : redire le même mode d'emploi ne répond pas. « je peux l'envoyer
 * direct à Samira ? » : une personne précise, aucun mode d'emploi ne parle d'elle. */
const SENDS = M('envo[iy]\\w*|send\\w*|sift\\w*|n?sifet\\w*|n?seft\\w*|partag\\w*|share', '(?:ن|كن)?(?:ا)?صيفط\\S*|نرسل\\S*|ارسل\\S*');
const parrot = (V, U, prev) => { const L = V.calls || [], was = prev && prev.calls && prev.calls[prev.calls.length - 1], s = ` ${(U.saw || {}).said || norm(U.text || '')} `; return !!V.sure && L.length === 1 && L[0].name === 'how_to' && (L[0].args.topic === 'promo' && ONTICKET.test(s) || !!was && was.name === 'how_to' && was.args.topic === L[0].args.topic && !HOWTO.test(s) || !!(U.saw || {}).client && SENDS.test(s)); };
export function weave(U0, R0, W, prev = null) {
  const R = named(R0, W, U0), U = told(U0, R, R0), V = woven(U, R, W, prev); if (parrot(V, U, prev)) return { ...U, sure: false, deep: true, by: 'ai' };
  /* Ce que la phrase dit et qu'aucune recherche ne porte (uncarried.mjs) : le grand modèle. */
  return V.sure && !V.reply && !V.decided && uncarried(V.calls, V.focuses || V.focus, (U.saw || {}).said || norm(U.text || '')) ? think(U) : V;
}
function woven(U, R, W, prev) {
  /* « annuler une vente payée par chèque » : le geste, pas la liste des annulations. Sûr de son mode d'emploi, le moteur le garde. */
  if (U.sure && !U.reply && [U.calls, (R || {}).calls].every((X) => X && X.length === 1 && X[0].name === 'how_to')) return { ...U, by: 'rules' };
  if (R && beside(U, R, prev)) return { ...U, sure: false, deep: true, by: 'ai' };
  /* « comment j'annule une vente payée par chèque ? » : le geste, pas l'écran où les annulations se lisent (mend.mjs le fait pour l'IA). */
  if (R && R.ok && !U.sure && (U.calls || []).length === 1 && U.calls[0].name === 'how_to' && U.calls[0].args.topic === 'cancelled') return settle(U, { calls: U.calls, focus: null }, W, prev);
  if (R && R.ok) return U.sure ? { ...U, by: 'both' } : draft(U) ? { ...clean(U), focus: U.focus, ...(U.focuses ? { focuses: U.focuses } : {}), ...(U.about != null ? { about: U.about } : {}), ...(U.amount != null ? { amount: U.amount } : {}), ...(U.duel ? { duel: U.duel } : {}), sure: true, conf: 0.9, by: 'ai' } : { ...U, by: 'rules' };
  /* « plutôt le midi ou le matin ? » : l'IA en fait deux demandes, le moteur a déjà la réponse qui les met face à face. La date de l'IA, si la
   * phrase n'en dit pas : celle de la question d'avant. */
  if (R && U.sure && !U.reply && U.focus === 'day_parts' && (R.calls || []).length === 2 && R.calls.every((c) => c.name === 'sales' && c.args.hours)) { const p = [...new Set(R.calls.map((c) => c.args.period))], k = U.calls[0]; return { ...U, calls: !((U.saw || {}).periods || []).length && p.length === 1 && p[0] ? [{ name: k.name, args: { ...k.args, period: p[0] } }] : U.calls, by: 'rules' }; }
  if (R && !R.decided && (R.calls || []).length > 1) return several(U, R, W, prev);
  /* « derb omar ou allal gros ? » : le moteur a lu les deux noms, l'IA n'en rend aucun ou un seul. Les siens, avec la date de l'IA si la phrase n'en dit pas. */
  if (R && !R.decided && !U.sure && !U.reply && (R.calls || []).length === 1 && (U.calls || []).length > 1 && U.calls.every((c) => c.name === R.calls[0].name) && faced(U.calls) && !U.strict) { const p = R.calls[0].args.period, own = ((U.saw || {}).periods || []).length > 0; return { ...clean(U), calls: U.calls.map((c) => ({ name: c.name, args: { ...c.args, ...(p && !own ? { period: p } : {}) } })), focus: null, focuses: U.calls.map((c, i) => focusAt(U, i) || (c.name === 'sales' && R.focus === 'units' ? 'units' : null)), abouts: U.calls.map(() => null), sure: true, conf: 0.9, by: 'ai' }; }
  if (R && R.think && R.missing && U.sure && !U.reply && lost(U, R.missing, W)) return think(U);
  return settle(U, R, W, prev);
}

/* La réponse finie, relue par l'IA (both.mjs › doubtful) : « il en manque une » vaut aussi à ce moment-là. */
export function review(U0, V, C0, W, prev = null) {
  const C = named(C0, W, U0), U = told(U0, C, C0);
  if (!C || !(C.calls && C.calls.length > 1 && !C.decided)) return recheck(U, V, C, W, prev);
  return several({ ...U, sure: false }, C, W, prev);
}
