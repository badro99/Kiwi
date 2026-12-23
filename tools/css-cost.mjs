/* Ce que coûte une règle CSS au navigateur, et comment l'écrire pour qu'elle ne coûte rien.
 *
 * Un navigateur range chaque règle sous l'identifiant, la classe, l'attribut ou la balise de son
 * SUJET (le dernier morceau du sélecteur), puis n'essaie sur un élément que les règles rangées sous
 * ce qu'il porte. `body.design-vexel :is(.p-card, .cf-card)` n'a rien de tout ça à son dernier
 * morceau : elle est essayée sur chaque élément de la page, et le tableau de bord en avait 161.
 * Écrite en liste (`body.design-vexel .p-card, body.design-vexel .cf-card`), elle ne l'est plus que
 * sur les cartes. 23 déc. 2026 : 60 % du temps de dessin d'une page partait là.
 *
 *   node tools/css-cost.mjs                    les règles essayées partout, par feuille
 *   node tools/css-cost.mjs --fix a.css b.css  les déplie, à cascade égale
 *
 * La réécriture ne change ni les éléments touchés ni la spécificité :
 *   - `P :is(A, B) S` devient `P A S, P B S` quand A pèse autant que B ;
 *   - s'il pèse moins, on lui rend le poids manquant avec `:not(.\_)` (vrai pour tout élément) ;
 *   - s'il ne peut pas être rendu ainsi (`input` à côté de `.champ`), `:where(A):is(A, B)` ;
 *   - un morceau avec `:has()` ou `:focus-visible` reste sous `:is()` : un navigateur qui ne le
 *     connaît pas ignore ce morceau, et non toute la règle.
 * tools/css-cost-browser-test.mjs le vérifie dans Chromium, élément par élément et poids par poids. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLOSE = { '(': ')', '[': ']', '{': '}' };
/** Fin du groupe ouvert en `i`, chaînes et commentaires sautés. */
function closeOf(s, i) {
  const stack = [CLOSE[s[i]]];
  for (let k = i + 1; k < s.length; k++) {
    const c = s[k];
    if (c === '\\') k++;
    else if (c === '"' || c === "'") k = quoteEnd(s, k);
    else if (c === '/' && s[k + 1] === '*') k = s.indexOf('*/', k + 2) + 1;
    else if (CLOSE[c]) stack.push(CLOSE[c]);
    else if (c === stack[stack.length - 1]) { stack.pop(); if (!stack.length) return k; }
  }
  throw new Error('groupe jamais fermé : ' + s.slice(i, i + 60));
}
function quoteEnd(s, i) { for (let k = i + 1; k < s.length; k++) { if (s[k] === '\\') k++; else if (s[k] === s[i]) return k; } throw new Error('chaîne jamais fermée'); }

/** Découpe aux virgules du premier niveau ; chaque morceau garde ses blancs et ses commentaires. */
export function splitList(s) {
  const out = []; let from = 0;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (c === '\\') k++;
    else if (c === '"' || c === "'") k = quoteEnd(s, k);
    else if (c === '/' && s[k + 1] === '*') k = s.indexOf('*/', k + 2) + 1;
    else if (CLOSE[c]) k = closeOf(s, k);
    else if (c === ',') { out.push(s.slice(from, k)); from = k + 1; }
  }
  out.push(s.slice(from));
  return out;
}

/** Les règles de style d'une feuille : { from, to } du sélecteur. Les règles imbriquées sont laissées. */
export function rules(css) {
  const out = [];
  (function walk(i, end) {
    let from = i;
    for (let k = i; k < end; k++) {
      const c = css[k];
      if (c === '\\') k++;
      else if (c === '"' || c === "'") k = quoteEnd(css, k);
      else if (c === '/' && css[k + 1] === '*') k = css.indexOf('*/', k + 2) + 1;
      else if (c === '(' || c === '[') k = closeOf(css, k);
      else if (c === ';') from = k + 1;
      else if (c === '{') {
        const stop = closeOf(css, k), head = bare(css.slice(from, k));
        if (/^@(media|supports|container|layer|scope|starting-style)\b/i.test(head)) walk(k + 1, stop);
        else if (head && head[0] !== '@') out.push({ from, to: k, body: stop });
        k = stop; from = stop + 1;
      }
    }
  })(0, css.length);
  return out;
}
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').trim();

/** Les règles d'une feuille, lues : { at, list: ses sélecteurs, body: ses déclarations }. Un test y
 * cherche une règle par ce qu'elle vise, et non par la façon dont sa liste est écrite. */
export function blocks(css) {
  return rules(css).map((r) => ({ at: r.from, list: splitList(css.slice(r.from, r.to)).map((s) => bare(s).replace(/\s+/g, ' ')), body: css.slice(r.to + 1, r.body) }));
}

/** Un sélecteur → [{ comb, text }] ; `comb` relie le morceau au précédent. */
export function compounds(sel) {
  const out = []; let comb = '', cur = '';
  const push = () => { if (cur) { out.push({ comb, text: cur }); cur = ''; comb = ' '; } };
  for (let k = 0; k < sel.length; k++) {
    const c = sel[k];
    if (c === '\\') { cur += c + sel[++k]; continue; }
    if (c === '(' || c === '[') { const e = closeOf(sel, k); cur += sel.slice(k, e + 1); k = e; continue; }
    if (/\s/.test(c)) { push(); continue; }
    if (c === '>' || c === '+' || c === '~') { push(); comb = c; continue; }
    cur += c;
  }
  push();
  if (out.length) out[0].comb = '';
  return out;
}

/** Les parties d'un morceau : { kind: tag|class|id|attr|pseudo|element, name, args }. */
export function simples(text) {
  const out = [];
  for (let k = 0; k < text.length;) {
    const c = text[k];
    if (c === '[') { const e = closeOf(text, k); out.push({ kind: 'attr', text: text.slice(k, e + 1), name: text.slice(k + 1, e).match(/^\s*([\w-]+)/)[1].toLowerCase() }); k = e + 1; continue; }
    const m = /^(?:\.|#|::?|)(?:\\.|[\w-]|[^\x00-\x7f])+|^\*/.exec(text.slice(k));
    if (!m) throw new Error('sélecteur illisible : ' + text);
    let t = m[0], args = null; k += t.length;
    if (t[0] === ':' && text[k] === '(') { const e = closeOf(text, k); args = text.slice(k + 1, e); t += text.slice(k, e + 1); k = e + 1; }
    const name = m[0].replace(/^[.#:]+/, '');
    const kind = t[0] === '.' ? 'class' : t[0] === '#' ? 'id' : t.startsWith('::') || /^:(before|after|first-line|first-letter)$/.test(t) ? 'element' : t[0] === ':' ? 'pseudo' : 'tag';
    out.push({ kind, text: t, name, args });
  }
  return out;
}

const more = (a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);
const heaviest = (list) => splitList(list).map((s) => weight(bare(s))).sort(more).pop();
/** Spécificité [id, classe, balise]. */
export function weight(sel) {
  const w = [0, 0, 0], add = (x) => x.forEach((n, i) => { w[i] += n; });
  for (const { text } of compounds(sel)) for (const s of simples(text)) {
    if (s.kind === 'id') w[0]++;
    else if (s.kind === 'class' || s.kind === 'attr') w[1]++;
    else if (s.kind === 'tag') w[2] += s.name === '*' || s.text === '*' ? 0 : 1;
    else if (s.kind === 'element') w[2]++;
    else if (s.name === 'where') continue;
    else if (/^(is|not|has|-webkit-any|-moz-any)$/.test(s.name)) add(heaviest(s.args));
    else if (/^nth-(last-)?child$/.test(s.name)) { w[1]++; const of = /\sof\s([\s\S]+)$/.exec(s.args); if (of) add(heaviest(of[1])); }
    else w[1]++;
  }
  return w;
}

const INDEXED_PSEUDO = /^(root|host|host-context|focus|focus-visible|link|visited|any-link|cue|-webkit-autofill)$/;
/** Le navigateur sait-il ranger ce morceau ? */
export function indexed(text) {
  return simples(text).some((s) => s.kind === 'id' || s.kind === 'class' || s.kind === 'attr' || (s.kind === 'tag' && s.text !== '*')
    || (s.kind === 'pseudo' && INDEXED_PSEUDO.test(s.name))
    || (s.kind === 'pseudo' && /^(is|where)$/.test(s.name) && splitList(s.args).length === 1 && indexed(compounds(bare(s.args)).pop().text)));
}

const PAGE_ROOT = /^(html|body|:root)/;
/* Les pseudo-classes que tout navigateur sachant lire `:is()` connaît aussi. */
const EVERY_BROWSER = /^(is|where|not|hover|active|focus|focus-within|disabled|enabled|checked|empty|root|target|link|visited|first-child|last-child|only-child|nth-child|nth-last-child|first-of-type|last-of-type|only-of-type|nth-of-type)$/;
const known = (sel) => compounds(sel).every((c) => simples(c.text).every((s) => s.kind !== 'element' && (s.kind !== 'pseudo' || (EVERY_BROWSER.test(s.name) && !/\sof\s/.test(s.args || '') && (!/^(is|where|not)$/.test(s.name) || splitList(s.args).every((a) => known(bare(a))))))));
/** Un sélecteur dont le sujet est une liste → les mêmes éléments, au même poids, en sélecteurs rangeables. */
export function unroll(sel) {
  const parts = compounds(sel), last = parts[parts.length - 1], inside = simples(last.text);
  if (indexed(last.text)) return null;
  const at = inside.findIndex((s) => s.kind === 'pseudo' && /^(is|where)$/.test(s.name) && splitList(s.args).length > 1
    && splitList(s.args).every((a) => indexed(compounds(bare(a)).pop().text) || canUnroll(bare(a))));
  if (at < 0) return null;
  const list = splitList(inside[at].args), where = inside[at].name === 'where', max = where ? [0, 0, 0] : heaviest(inside[at].args);
  const before = inside.slice(0, at).map((s) => s.text).join(''), after = inside.slice(at + 1).map((s) => s.text).join('');
  const head = parts.slice(0, -1).map((p, i) => (i ? glue(p.comb) : '') + p.text).join(''), join = parts.length > 1 ? glue(last.comb) : '';
  const above = parts.slice(0, -1).every((p) => PAGE_ROOT.test(p.text)) && (last.comb === ' ' || parts.length === 1);
  return list.map((raw) => {
    const one = bare(raw), chain = compounds(one), w = weight(one), own = chain[chain.length - 1];
    const lead = chain.slice(0, -1).map((p, i) => (i ? glue(p.comb) : '') + p.text).join('');
    const short = max.map((n, i) => n - w[i]);
    const free = known(one) && (chain.length === 1 || (above && !chain.some((p) => PAGE_ROOT.test(p.text))));
    let text;
    if (where) text = `${before}:where(${one})${after}`;
    else if (!free) text = more(max, w) === 0 ? `${before}:is(${one})${after}` : `${before}:where(${one}):is(${one}, ${heavy(max)})${after}`;
    else if (short.every((n) => n >= 0)) text = lead + (chain.length > 1 ? glue(own.comb) : '') + tagFirst(before, own.text) + ':not(#_)'.repeat(short[0]) + ':not(._)'.repeat(short[1]) + ':not(_)'.repeat(short[2]) + after;
    else text = `${before}:where(${one}):is(${one}, ${heavy(max)})${after}`;
    return { raw, text: head + join + text };
  });
}
const canUnroll = (sel) => { try { return !!unroll(sel); } catch (_) { return false; } };
const heavy = (w) => '_'.repeat(w[2] ? 1 : 0) + '#_'.repeat(w[0]) + '._'.repeat(w[1]) + (w[2] > 1 ? ':not(_)'.repeat(w[2] - 1) : '');
const glue = (c) => (c === ' ' ? ' ' : ` ${c} `);
/** Une balise s'écrit en tête du morceau. */
const tagFirst = (before, own) => (/^[a-zA-Z*]/.test(own) ? own + before : before + own);

/** Les sélecteurs d'une feuille que le navigateur essaie sur chaque élément. */
export function everywhere(css) {
  const out = [];
  for (const r of rules(css)) for (const raw of splitList(css.slice(r.from, r.to))) {
    const sel = bare(raw); if (!sel || sel.includes('&')) continue;
    const parts = compounds(sel); if (!indexed(parts[parts.length - 1].text)) out.push(sel);
  }
  return out;
}

/** La feuille, listes dépliées ; `count` règles touchées. Les sauts de ligne d'origine sont gardés. */
export function fix(css) {
  let out = '', from = 0, count = 0;
  for (const r of rules(css)) {
    const src = css.slice(r.from, r.to); let changed = false;
    const done = splitList(src).map((raw) => {
      const sel = bare(raw); if (!sel || sel.includes('&')) return raw;
      let list = [{ raw: '', text: sel }], again = true, touched = false;
      while (again) {
        again = false;
        list = list.flatMap((x) => { const u = unroll(x.text); if (!u) return [x]; again = touched = true; return u.map((y, i) => ({ raw: x.raw ? (i ? '' : x.raw) : y.raw, text: y.text })); });
      }
      if (!touched) return raw;
      changed = true;
      const lead = /^(?:\s|\/\*[\s\S]*?\*\/)*/.exec(raw)[0], tail = /\s*$/.exec(raw)[0], margin = /^\s*/.exec(lead.split('\n').pop())[0];
      return lead + list.map((x, i) => (i ? (/^\s*\n/.test(x.raw) ? '\n' + margin : ' ') : '') + x.text).join(',') + tail;
    });
    if (!changed) continue;
    count++; out += css.slice(from, r.from) + done.join(','); from = r.to;
  }
  return { css: out + css.slice(from), count };
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), write = args.includes('--fix'), files = args.filter((a) => !a.startsWith('--'));
  const all = files.length ? files : fs.readdirSync(path.join(root, 'assets'), { recursive: true }).filter((f) => f.endsWith('.css') && !/^(vendor|landing|articles|stamped)\b/.test(f)).map((f) => 'assets/' + f);
  let total = 0;
  for (const f of all) {
    const file = path.resolve(root, f), css = fs.readFileSync(file, 'utf8');
    if (write) { const r = fix(css); if (r.count) { fs.writeFileSync(file, r.css); console.log(`${String(r.count).padStart(4)} règles dépliées, ${css.length} → ${r.css.length} octets  ${f}`); } }
    else { const n = everywhere(css); total += n.length; if (n.length) console.log(String(n.length).padStart(4), f, args.includes('--list') ? '\n       ' + n.map((x) => x.slice(0, 160)).join('\n       ') : ''); }
  }
  if (!write) console.log(String(total).padStart(4), 'sélecteurs essayés sur chaque élément');
}
