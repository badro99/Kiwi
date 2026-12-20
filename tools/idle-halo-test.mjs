/* Les écrans au repos (20 décembre 2026). Trois causes faisaient recalculer la
 * page 60 à 100 fois par seconde sans que personne n'y touche :
 *  1. un halo dessiné en box-shadow (ou le rayon r d'un cercle) dans une
 *     animation sans fin : seuls transform et opacity restent sur la carte
 *     graphique ;
 *  2. les photos paresseuses d'une grille cachée, en attente derrière chaque
 *     caisse (assets/kit/till.js, holdPics) ;
 *  3. le carnet clients qui réécrivait le même mot dans le rail et réveillait
 *     son propre observateur.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

/* 1 · Les points toujours à l'écran. */
const always = { 'assets/caisse-dna.css': ['kiwi-halo'], 'assets/dashboard-shell.css': ['kw-halo', 'rev-live-pulse'], 'assets/dashboard-shell-lock.css': ['kw-lock-pulse'] };
for (const [file, names] of Object.entries(always)) for (const name of names) {
  const body = new RegExp(`@keyframes ${name}\\s*\\{((?:[^{}]*\\{[^{}]*\\})*)`).exec(read(file))?.[1];
  assert.ok(body, `${file}: @keyframes ${name} introuvable`);
  for (const [, props] of body.matchAll(/\{([^{}]*)\}/g)) for (const p of props.split(';').map((x) => x.split(':')[0].trim()).filter(Boolean)) {
    assert.ok(['transform', 'opacity'].includes(p), `${file}: ${name} anime « ${p} », qui recalcule la page à chaque image`);
  }
}
for (const f of fs.readdirSync(path.join(root, 'assets')).filter((x) => /^(pos-.*|pressing-caisse)\.css$/.test(x))) {
  const dot = /\.[a-z]{2}-net-dot\s*\{([^}]*)\}/.exec(read('assets/' + f));
  if (dot) assert.ok(!/animation|box-shadow/.test(dot[1]), `${f}: le halo du point « en ligne » vit dans caisse-dna.css`);
}

/* 2 · holdPics, sur la vraie source, avec un faux observateur de taille. */
const src = read('assets/kit/till.js');
const fn = /  function holdPics\(host, R\) \{[\s\S]*?\n  \}\n/.exec(src)?.[0];
assert.ok(fn, 'holdPics introuvable');
assert.match(src, /holdPics\(this, this\.shadowRoot\);\n    \},\n    \/\* The qty badge/, 'chaque dessin de la grille passe par holdPics');
assert.match(read('kiwi-caisse.html'), /id="menu-grid" data-hold-pics/, 'la grille livrée, cachée, rend aussi ses photos');
let fire = null;
class RO { constructor(cb) { fire = (width) => cb([{ contentRect: { width } }]); } observe() {} }
const img = (src, complete) => { const a = { loading: 'lazy', src }; return { complete, a, getAttribute: (k) => a[k], setAttribute: (k, v) => { a[k] = v; }, removeAttribute: (k) => { delete a[k]; } }; };
let pics = [img('a.webp', true), img('b.webp', false)];
const R = { querySelectorAll: (q) => pics.filter((p) => (q.includes('data-held') ? 'data-held' in p.a : 'src' in p.a)) };
const holdPics = Function('root', `${fn}; return holdPics;`)({ ResizeObserver: RO });
const host = {};
holdPics(host, R);
assert.equal(pics[1].a.src, 'b.webp', 'rien ne change avant la première mesure');
fire(0);
assert.deepEqual([pics[0].a.src, pics[1].a.src, pics[1].a['data-held']], ['a.webp', undefined, 'b.webp'], 'cachée : la photo en attente est rendue, la photo chargée reste');
pics = [img('c.webp', false)]; holdPics(host, R);
assert.equal(pics[0].a.src, undefined, 'redessinée cachée : retenue aussitôt');
fire(320);
assert.deepEqual([pics[0].a.src, 'data-held' in pics[0].a], ['c.webp', false], 'de retour à l\'écran : la photo revient');
pics = [img('d.webp', false)]; holdPics(host, R);
assert.equal(pics[0].a.src, 'd.webp', 'visible : on ne retient rien');

/* 4 · Un :has() dont la cible est <html>, <body>, « * » ou une balise nue fait
   recalculer toutes ces balises à chaque texte qui change : 107 ms par geste sur
   la caisse boutique avec 3 000 articles. La cible porte une classe, un id ou un
   attribut, ou la condition devient un attribut posé par le code. */
const COMMON = /^(?:\*|html|body|div|span|b|i|p|a|em|small|strong|button|label|input|svg|img)?(?![a-z0-9-])(?!.*[.#\[])/i;
const bad = [];
const sheets = fs.readdirSync(path.join(root, 'assets'), { recursive: true }).map(String).filter((f) => /^(pos-[^/]*|pressing-caisse|caisse-[^/]*|retail-[^/]*|kit\/[^/]*)\.css$/.test(f)).map((f) => [f, read('assets/' + f)]);
sheets.push(['staff-perms-till.js', (/textContent = '([\s\S]*?)';/.exec(read('assets/staff-perms-till.js')) || ['', ''])[1].replace(/' \+\s*'/g, '')]);
for (const [f, css] of sheets) for (const [, head] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|[{};])\s*([^{};@]*:has\([^{};]*)\{/g)) {
  for (const sel of head.split(/,(?![^(]*\))/)) {
    if (!sel.includes(':has(')) continue;
    /* Seule compte la condition portée par un ANCÊTRE : sur la cible elle-même, un seul élément est relu. */
    const cut = sel.trim().replace(/\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, (m, at, all) => (/:(?:is|not|where)$/.test(all.slice(0, at)) ? m.replace(/[\s>+~,]/g, '') : ''));
    const parts = cut.split(/\s*[>+~]\s*|\s+/).filter(Boolean), last = parts.at(-1) || '';
    const onAncestor = parts.slice(0, -1).some((x) => x.includes(':has')), root = parts.length <= 2 && /^(html|body)\b/.test(last) && last.includes(':has') || /^(html|body)$/.test(last);
    if (root || (onAncestor && COMMON.test(last))) bad.push(f + ' · ' + sel.trim().slice(0, 140));
  }
}
assert.deepEqual(bad, [], 'un :has() vise une balise nue :\n' + bad.join('\n'));

/* 3 · Le carnet n'écrit que ce qui change. */
const book = read('assets/clients-book.js');
assert.match(book, /label && label\.textContent !== entryLabel\) label\.textContent = entryLabel/);
assert.match(book, /if \(b\.__face !== face\) \{ b\.__face = face; b\.innerHTML = face; \}/);
console.log('✓ idle-halo · halos sur la carte graphique, photos cachées rendues, carnet silencieux');
