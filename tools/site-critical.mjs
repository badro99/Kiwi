/* Le premier écran des pages publiques, dessiné sans attendre une seule feuille.
 *
 * Une page du site liait quatre feuilles dans son <head> (43 Ko compressés) : rien ne s'affichait
 * avant qu'elles soient toutes là, et elles partageaient la ligne avec la fonte, les captures et les
 * scripts. Sur une 4G lente, la première image tombait à 2,4 s alors que la page, elle, était arrivée
 * à 0,7 s (23 déc. 2026).
 *
 * `paintFirst(html)` écrit dans la page les règles que l'en-tête et le premier bloc de <main>
 * peuvent utiliser, et pose les feuilles entières juste après ce bloc :
 *   - le navigateur peint l'en-tête et le héros tout de suite, puis attend les feuilles pour la
 *     suite : le bas de la page ne s'affiche jamais sans style ;
 *   - les scripts attendent toujours les feuilles, donc leurs mesures ne changent pas ;
 *   - les feuilles gardent leur ordre et leur contenu : rien d'autre ne bouge dans la cascade ;
 *   - les icônes de la page y sont dessinées sur place (l'accueil en demandait 45, une requête
 *     chacune). icons.css reste liée pour celles qu'un script choisit après coup.
 * Un `<link rel="preload">` des feuilles ne fait rien gagner : il les remet devant la fonte.
 * Le tri est large exprès : une règle est gardée dès qu'elle PEUT viser un élément du premier écran
 * (états, `:not()` et positions sont tenus pour vrais). tools/site-critical-test.mjs tient le tri,
 * tools/site-critical-browser-test.mjs compare le premier écran avec et sans les feuilles. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compounds, simples, splitList } from './css-cost.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|path|circle|rect|line|polyline|polygon|ellipse|use|stop)$/i;

/* ── La page, lue ─────────────────────────────────────────────────────────── */
/** Les éléments d'un morceau de page générée : { tag, id, classes, attrs, parent, before }. */
export function elements(html) {
  const out = [], stack = [], last = new Map();
  const add = (tag, raw, closed) => {
    const attrs = new Map(); for (const m of raw.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '');
    const parent = stack[stack.length - 1] || null;
    const e = { tag: tag.toLowerCase(), id: attrs.get('id') || '', classes: new Set((attrs.get('class') || '').split(/\s+/).filter(Boolean)), attrs, parent, before: last.get(parent) || null };
    last.set(parent, e); out.push(e); if (!closed && !VOID.test(tag)) stack.push(e);
  };
  for (const m of html.replace(/<!--[\s\S]*?-->/g, '').replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, '$1$3').matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g)) {
    if (!m[1]) { add(m[2], m[3], m[3].endsWith('/')); continue; }
    const at = stack.map((e) => e.tag).lastIndexOf(m[2].toLowerCase()); if (at >= 0) stack.length = at;
  }
  return out;
}

/** Le premier écran : <html>, <body>, tout ce qui précède <main>, et le premier bloc de <main>. */
export function firstScreen(html) {
  const body = html.search(/<body\b/), main = html.search(/<main\b/);
  if (body < 0 || main < body) throw new Error('page sans <main>');
  const start = html.indexOf('>', main) + 1, end = blockEnd(html, start);
  return { end, html: html.match(/<html\b[^>]*>/)[0] + html.slice(body, end) + '</main></body></html>' };
}
/** La fin du premier vrai bloc à partir de `from` (un ciel décoratif, un avis caché : on continue). */
function blockEnd(html, from) {
  const tag = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|<!--[\s\S]*?-->/g; tag.lastIndex = from;
  let depth = 0, name = '', hidden = false;
  for (let m; (m = tag.exec(html));) {
    if (!m[2]) continue;
    if (!depth) { if (m[1]) return m.index; if (VOID.test(m[2]) || m[3].endsWith('/')) continue; name = m[2].toLowerCase(); hidden = /\baria-hidden="true"/.test(m[3]); depth = 1; continue; }
    if (m[2].toLowerCase() !== name) continue;
    if (m[1]) { if (!--depth && !hidden) return tag.lastIndex; } else if (!m[3].endsWith('/')) depth++;
  }
  throw new Error('premier bloc de <main> jamais fermé');
}

/* ── Une règle peut-elle viser ces éléments ? ─────────────────────────────── */
/* `peut` seulement : une classe posée par un script, un état, une position ou un `:not()` comptent
 * pour vrais. La classe `js` est posée dans le <head>. */
const MAYBE = new Set(['js', 'menu-open', 'is-stuck', 'on', 'open']);
function holds(e, text) {
  return simples(text).every((s) => {
    if (s.kind === 'tag') return s.text === '*' || s.name.toLowerCase() === e.tag;
    if (s.kind === 'id') return e.id === unescape_(s.name);
    if (s.kind === 'class') { const name = unescape_(s.name); return e.classes.has(name) || MAYBE.has(name); }
    if (s.kind === 'attr') {
      const m = /^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*("[^"]*"|'[^']*'|[^\s\]]+))?/.exec(s.text), had = e.attrs.get(m[1].toLowerCase());
      if (m[1].toLowerCase() === 'open' || /^(aria-(pressed|expanded|current|selected)|data-scroll|hidden)$/.test(m[1])) return true;
      if (had === undefined) return false; if (!m[2]) return true;
      const v = m[3].replace(/^["']|["']$/g, '');
      return m[2] === '=' ? had === v : m[2] === '~=' ? had.split(/\s+/).includes(v) : m[2] === '|=' ? had === v || had.startsWith(v + '-') : m[2] === '^=' ? had.startsWith(v) : m[2] === '$=' ? had.endsWith(v) : had.includes(v);
    }
    if (s.kind === 'pseudo' && s.name === 'root') return e.tag === 'html';
    if (s.kind === 'pseudo' && /^(is|where)$/.test(s.name)) return splitList(s.args).some((one) => reaches(e, one));
    return true;
  });
}
const unescape_ = (name) => name.replace(/\\(.)/g, '$1');
const reaches = (e, sel) => chain(e, compounds(sel.replace(/\/\*[\s\S]*?\*\//g, '').trim()));
function chain(e, parts) {
  const last = parts[parts.length - 1]; if (!holds(e, last.text)) return false; if (parts.length === 1) return true;
  const rest = parts.slice(0, -1);
  if (last.comb === '>') return !!e.parent && chain(e.parent, rest);
  if (last.comb === '+' || last.comb === '~') { for (let p = e.before; p; p = last.comb === '~' ? p.before : null) if (chain(p, rest)) return true; return last.comb === '+' ? false : false; }
  for (let p = e.parent; p; p = p.parent) if (chain(p, rest)) return true;
  return false;
}
/** Ce sélecteur peut-il viser un de ces éléments ? */
export const canMatch = (list, sel) => /^::view-transition/.test(sel.trim()) || list.some((e) => reaches(e, sel));

/* ── Les feuilles, triées ─────────────────────────────────────────────────── */
const parsed = new Map();
/** Une feuille → ses blocs : { head, body } ; `body` est le texte entre les accolades. */
export function parse(css) {
  if (parsed.has(css)) return parsed.get(css);
  const out = []; let from = 0; parsed.set(css, out);
  const skip = (k) => { const c = css[k]; if (c === '\\') return k + 1; if (c === '"' || c === "'") { for (k++; css[k] !== c; k++) if (css[k] === '\\') k++; return k; } if (c === '/' && css[k + 1] === '*') return css.indexOf('*/', k + 2) + 1; return k; };
  for (let k = 0; k < css.length; k++) {
    const j = skip(k); if (j !== k) { k = j; continue; }
    if (css[k] === ';') { out.push({ head: css.slice(from, k), body: null }); from = k + 1; }
    if (css[k] !== '{') continue;
    let depth = 1, e = k + 1; for (; depth; e++) { const n = skip(e); if (n !== e) { e = n; continue; } if (css[e] === '{') depth++; if (css[e] === '}') depth--; }
    out.push({ head: css.slice(from, k), body: css.slice(k + 1, e - 1) }); k = e - 1; from = e;
  }
  return out;
}
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
/** Sans commentaires ni blancs inutiles ; une chaîne n'est jamais touchée. */
const tight = (s) => bare(s).split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/).map((x, i) => i % 2 ? x : x.replace(/\s+/g, ' ').replace(/\s*([;{}])\s*/g, '$1').replace(/:\s+/g, ':').replace(/,\s+/g, ',')).join('').trim().replace(/;$/, '');
const absolute = (css, href) => css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, u) => /^(data:|#|\/|https?:)/.test(u) ? all : `url("${path.posix.normalize(path.posix.join(path.posix.dirname(href), u))}")`);

/** Les règles de ces feuilles que ces éléments peuvent utiliser ; `text` = les caractères affichés. */
export function critical(list, sheets, { arabic = true } = {}) {
  const frames = new Map(); let out = '';
  const keep = (css) => parse(css).map(({ head, body }) => {
    const name = bare(head).trim();
    if (body === null) return '';
    if (/^@(media|supports|container|layer)\b/i.test(name)) { if (/^@media\s+print\b/i.test(name)) return ''; const inner = keep(body); return inner ? `${tight(name)}{${inner}}` : ''; }
    if (/^@keyframes\s/i.test(name)) { frames.set(name.split(/\s+/)[1], `${tight(name)}{${tight(body)}}`); return ''; }
    if (/^@font-face/i.test(name)) return arabic || !/U\+0600/i.test(body) ? `@font-face{${tight(body)}}` : '';
    if (name[0] === '@') return `${tight(name)}{${tight(body)}}`;
    if (/^\.ms--[\w-]+$/.test(name)) return ''; // une icône : iconRule() la dessine
    const used = splitList(head).map((s) => bare(s).trim()).filter((s) => s && canMatch(list, s));
    return used.length && tight(body) ? `${used.map((s) => s.replace(/\s+/g, ' ')).join(',')}{${tight(body)}}` : '';
  }).join('');
  for (const { href, css } of sheets) out += absolute(keep(css), href);
  const moves = [...frames].filter(([n]) => new RegExp(`animation(?:-name)?:(?:[^;}]*[\\s,])?${n}(?=[\\s,;}]|$)`).test(out)).map(([, css]) => css).join('');
  return out + moves;
}

/* ── Les icônes, sur place ────────────────────────────────────────────────── */
/** nom de classe → fichier, tel que les feuilles liées le disent (la dernière l'emporte). */
export function iconFiles(sheets) {
  const out = new Map();
  for (const { css } of sheets) for (const m of bare(css).matchAll(/\.ms--([\w-]+)\s*\{\s*--ms:\s*url\(["']?(\/assets\/icons\/material\/[\w.-]+\.svg)["']?\)\s*;?\s*\}/g)) out.set(m[1], m[2]);
  return out;
}
/** Le dessin dans la règle. Deux classes : la règle d'icons.css, qui arrive après, ne la reprend pas. */
const iconRule = (name, svg) => `.ms.ms--${name}{--ms:url("data:image/svg+xml,${svg.trim().replace(/\s(?:width|height)="[^"]*"/g, '').replace(/"/g, "'").replace(/\s+/g, ' ').replace(/[%#<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}")}`;
const iconsIn = (html) => new Set([...html.matchAll(/\bms--([\w-]+)/g)].map((m) => m[1]));

/* ── La page réécrite ─────────────────────────────────────────────────────── */
const files = new Map();
const fromDisk = (href) => { if (!files.has(href)) files.set(href, fs.readFileSync(path.join(ROOT, href), 'utf8')); return files.get(href); };
const LATE = /(?:\n    <style data-icons>[\s\S]*?<\/style>)?\n    ((?:<link rel="stylesheet" href="[^"]+">)+)<script> <\/script>/;
/** L'inverse, pour un générateur qui relit la page qu'il a écrite (tools/build-legal.mjs). */
export function unpaint(html) {
  const late = LATE.exec(html); if (!late || !html.includes('<style data-first>')) return html;
  const links = [...late[1].matchAll(/<link [^>]+>/g)].map((m) => '\n' + m[0]).join('');
  return html.replace(LATE, '').replace(/\n *<style data-first>[\s\S]*?<\/style>/, () => links);
}
const LINK = /\n?[ \t]*<link rel="stylesheet" href="(\/assets\/[^"?]+)(\?[^"]*)?">/g;
/** La page, avec le style du premier écran dans son <head> et ses feuilles après le premier bloc. */
export function paintFirst(html, read = fromDisk) {
  const cut = html.indexOf('</head>'), head = html.slice(0, cut), links = [...head.matchAll(LINK)];
  if (!links.length || html.includes('<style data-first>')) return html;
  const screen = firstScreen(html), list = elements(screen.html);
  const sheets = links.map((m) => ({ href: m[1], css: read(m[1]) })), icons = iconFiles(sheets);
  const draw = (names) => [...names].filter((n) => icons.has(n)).map((n) => iconRule(n, read(icons.get(n)))).join('');
  const above = iconsIn(screen.html), below = new Set([...iconsIn(html)].filter((n) => !above.has(n)));
  const css = critical(list, sheets, { arabic: /[\u0600-\u06ff]/.test(screen.html.replace(/<details[\s\S]*?<\/details>/g, '').replace(/<[^>]+>/g, '')) }) + draw(above), rest = draw(below);
  if (/<\/style/i.test(css + rest)) throw new Error('</style dans une feuille');
  const hrefs = links.map((m) => m[1] + (m[2] || ''));
  let first = true;
  const newHead = head.replace(LINK, () => { if (!first) return ''; first = false; return `\n  <style data-first>${css}</style>`; });
  /* L'espace dans <script> </script> : Firefox peindrait la suite sans style ; un script, lui, attend les feuilles. */
  const late = `${rest ? `\n    <style data-icons>${rest}</style>` : ''}\n    ${hrefs.map((h) => `<link rel="stylesheet" href="${h}">`).join('')}<script> </script>`;
  return newHead + html.slice(cut, screen.end) + late + html.slice(screen.end);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2], html = fs.readFileSync(file, 'utf8'), out = paintFirst(html);
  const css = /<style data-first>([\s\S]*?)<\/style>/.exec(out);
  if (process.argv[3]) fs.writeFileSync(process.argv[3], out);
  console.log(`${file} : ${css ? (css[1].length / 1024).toFixed(1) : 0} Ko de style dans la page`);
}
