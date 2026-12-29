/* Kiwi AI · « les œufs et le lait », « la harira et le jus d'orange », « Nadia et Youssef », « en 38 et 40 » : une recherche par nom.
 *
 * Les règles ne gardaient qu'un nom, et la réponse ne disait pas que l'autre manquait. On coupe donc la phrase à ses « et », on
 * cherche un nom dans chaque morceau, et la même recherche part une fois par nom (quatre au plus). Un nom qui contient lui-même un
 * « et » reste entier. */
import { motif as M } from './norm.mjs';
import { goodsWord, tokens } from './names.mjs';
import { FILLER } from './words.mjs';
import { halfHeard } from './gaps.mjs';

const CUT = / (?:et|and|w|o|puis|ainsi que|as well as|ou|or|و) (?=\S)| , | \+ | و(?=(?:ال|لل|ب|ف|د)?[\u0621-\u064a]{3,})/;
const OR = / (?:ou|or|wla|wlla|ola|او|ولا) /, VERSUS = M('compar\\w*|vs|versus|mieux|better|entre|between|lequel|laquelle|which|7sen|plus que|par rapport', 'قارن|مقارنه|احسن|افضل|بين|شمن|اي');
/* Ce que chaque recherche sait prendre comme nom. */
const SLOT = { stock: ['item', 'category'], item: ['item'], sales: ['item', 'category', 'seller'], owed: ['supplier'], expenses: ['supplier'], supplier_prices: ['item', 'supplier'], team: ['person'], salary: ['person'], customers: ['name'] };
const PRICED = ['price', 'percent', 'add', 'cost', 'ingredient', 'ingredient_price', 'target_margin_pct', 'target_margin'], one = (d, x) => (x.full || x.names.length === 1 ? x.names[0] : d.typed(x.said));

/* Le nom que ce morceau donne à la recherche : { key, value, said }. */
function nameIn(d, tool, slots) {
  if (slots.includes('person') || slots.includes('seller')) { const x = d.person(); if (x && !x.other) return { key: slots.includes('person') ? 'person' : 'seller', value: x.names[0], said: x.said }; }
  if (slots.includes('name')) { const x = d.client(); if (x) return { key: 'name', value: one(d, x), said: x.said }; }
  if (slots.includes('supplier')) { const x = d.supplier(); if (x && (x.full || x.said.length > 1 || x.said.some((w) => !d.known(w)))) return { key: 'supplier', value: x.names[0], said: x.said }; }
  if (!slots.includes('item')) return null;
  const buys = tool === 'stock' || tool === 'supplier_prices', it = d.item(), ing = buys ? d.ingredient() : null, cat = slots.includes('category') ? d.shelf() : null, x = buys && ing && !(it && it.full && !ing.full) ? ing : it;
  if (cat && cat.full && !(x && x.full)) return { key: 'category', value: cat.names[0], said: cat.said }; if (x) return { key: 'item', value: one(d, x), said: x.said, full: x.full };
  /* « kefta » quand le stock n'en a pas : la réponse dira qu'elle ne la trouve pas, au lieu de l'oublier. */
  const w = tokens(d.rest).filter((y) => !FILLER.has(y) && (goodsWord(y) || !d.known(y))), g = w.filter(goodsWord); return g.length && w.length <= g.length + 1 ? { key: 'item', value: d.typed(w), said: w } : null;
}
export function each(best, c, open) {
  if (!best || best.reply || best.compose || best.decided || best.whole || (best.calls || []).length !== 1 || best.focus === 'compare') return best;
  const k = best.calls[0], a = k.args || {}, slots = SLOT[k.name], who = c.person(); if (k.name === 'sales' && a.by === 'seller' && who && who.names.length > 1 && OR.test(` ${c.s0} `)) return { ...best, conf: Math.min(best.conf, 0.5), strong: undefined }; if (!slots || PRICED.some((p) => a[p] != null) || c.say(VERSUS) || a.by && a.by !== 'size') return best;
  const go = (L, key, said) => ({ ...best, calls: L, focuses: L.map(() => best.focus || null), heard: said, each: key });
  /* « 38 et 40 » */
  if (c.size && c.more.length && /^(?:stock|sales)$/.test(k.name) && (a.item || a.category)) return go([c.size, ...c.more].slice(0, 4).map((size) => ({ name: k.name, args: { ...a, size } })), 'size', []);
  const S = ` ${c.s0} `, segs = S.split(CUT).map((x) => x.trim()).filter(Boolean); if (segs.length < 2 || segs.length > 6) return best;
  const whole = c.item(), spans = whole && whole.full && whole.names.length === 1 && whole.said.length > 1 && !segs.some((s) => whole.said.every((w) => tokens(s).includes(w)));
  const found = []; for (const s of segs) { const x = nameIn(open(s), k.name, slots); if (x && !found.some((y) => y.value === x.value)) found.push(x); } if (/^(?:stock|item|salary)$/.test(k.name) && halfHeard(best, segs, open, found)) return { ...best, conf: Math.min(best.conf, 0.5), strong: undefined }; if (found.length < 2 || spans && !found.every((x) => x.full)) return best;
  /* un vendeur et un article (« Nadia et le café ») : deux filtres d'une même recherche, pas deux recherches */
  const people = found.filter((x) => /^(?:person|seller|name)$/.test(x.key)); if (people.length && people.length < found.length) return best;
  /* « notre meilleure cliente, Karim ou Leila ? » : il faut choisir entre les deux, pas les raconter l'un après l'autre. */
  if (OR.test(S) && c.has('best', 'worst', 'who')) return { ...best, conf: Math.min(best.conf, 0.5), strong: undefined };
  const calls = found.slice(0, 4).map((x) => { const args = { ...a }; for (const s of slots) if (args[s] != null && !(x.key === 'seller') === !(s === 'seller')) delete args[s]; args[x.key] = x.value; return { name: k.name, args }; });
  return go(calls, found[0].key, found.flatMap((x) => x.said));
}
