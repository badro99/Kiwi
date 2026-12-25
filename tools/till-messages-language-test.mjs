#!/usr/bin/env node
/* Les messages des caisses restaurant, boutique et maison, dans la langue du comptoir.
 *
 * Un message écrit « ${n} commandes envoyées en cuisine » n'est pas une clé du
 * dictionnaire : tant que personne n'ajoute son gabarit (« {n} commandes … »),
 * une caisse en arabe l'affiche en français, sans aucune erreur. Le 24 déc. 2026,
 * 129 des 735 messages étaient dans ce cas, dont « commande envoyée en cuisine ».
 *
 * Ce test lit chaque toast(…) de ces caisses, remplit ses trous avec de vraies
 * valeurs (un prénom arabe, un nombre au singulier puis au pluriel, un montant),
 * le passe par la vraie traduction de la caisse et refuse tout mot français qui
 * reste. L'anglais suit : caisse-lang-test.js exige qu'une clé ait ses deux langues.
 *   node tools/till-messages-language-test.mjs [--list]
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

/* ── la vraie langue de la caisse, sans navigateur ── */
function till() {
  const node = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, attributes: [], childNodes: [], children: [],
    setAttribute() {}, getAttribute: () => null, hasAttribute: () => false, removeAttribute() {}, appendChild() {}, insertBefore() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const store = new Map();
  const document = { readyState: 'complete', documentElement: node(), body: node(), head: node(), createElement: node, getElementById: () => null, querySelector: () => null,
    querySelectorAll: () => [], addEventListener() {}, createTreeWalker: () => ({ nextNode: () => null }) };
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const window = { localStorage };
  const source = ['assets/caisse-lang.js', 'assets/caisse-lang-words.js', 'assets/caisse-strings.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n');
  vm.runInNewContext(source, { window, document, localStorage, console, MutationObserver: class { observe() {} disconnect() {} }, NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0 }, { filename: 'caisse-lang.js' });
  window.KiwiCaisseLang.set('ar');
  return { L: window.KiwiCaisseLang, KEYS: window.KiwiCaisseStrings.entries };
}
const { L, KEYS } = till();

/* ── lire un message : ses littéraux, ses trous, ses « si » ── */
const NAME = 'سارة';
const CLOSE = { '(': ')', '[': ']', '{': '}' };
function literal(s, i) {          // renvoie [fin, morceaux] du littéral qui commence en i
  const q = s[i], parts = []; let cur = '';
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') {
      if (s[j + 1] === 'u') { cur += String.fromCharCode(parseInt(s.slice(j + 2, j + 6), 16)); j += 5; continue; }
      cur += s[j + 1] === 'n' ? ' ' : s[j + 1]; j++; continue;
    }
    if (q === '`' && s[j] === '$' && s[j + 1] === '{') { const end = balance(s, j + 1); parts.push(cur, { x: s.slice(j + 2, end - 1) }); cur = ''; j = end - 1; continue; }
    if (s[j] === q) return [j + 1, [...parts, cur]];
    cur += s[j];
  }
  return [s.length, [...parts, cur]];
}
function balance(s, i) {          // renvoie l'index juste après la parenthèse/accolade fermante
  const want = CLOSE[s[i]]; let j = i + 1;
  while (j < s.length) {
    const c = s[j];
    if (c === want) return j + 1;
    if (c === '"' || c === "'" || c === '`') { j = literal(s, j)[0]; continue; }
    if (c === '/' && s[j + 1] === '*') { j = s.indexOf('*/', j) + 2; continue; }
    if (CLOSE[c]) { j = balance(s, j); continue; }
    j++;
  }
  return j;
}
function split(s, isCut) {        // coupe au niveau zéro ; isCut(s, i) rend la longueur du séparateur
  const out = []; let from = 0, i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') { i = literal(s, i)[0]; continue; }
    if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i) + 2; continue; }
    if (CLOSE[c]) { i = balance(s, i); continue; }
    const n = isCut(s, i); if (n) { out.push(s.slice(from, i)); i += n; from = i; continue; }
    i++;
  }
  return [...out, s.slice(from)];
}
function ternary(s) {             // [condition, alors, sinon] ou null
  let depth = 0, q = -1, colon = -1;
  split(s, (t, i) => {
    if (t[i] === '?' && t[i + 1] !== '.' && t[i + 1] !== '?' && t[i - 1] !== '?') { if (q < 0) q = i; else if (colon < 0) depth++; }
    else if (t[i] === ':' && q >= 0 && colon < 0) { if (depth) depth--; else colon = i; }
    return 0;
  });
  return q < 0 || colon < 0 ? null : [s.slice(0, q).trim(), s.slice(q + 1, colon), s.slice(colon + 1)];
}
/* Le petit dictionnaire que certains fichiers portent eux-mêmes : 'phrase': ['en', 'ar']. */
let OWN = new Map();
function ownPhrases(s) {
  const map = new Map();
  for (const m of s.matchAll(/(["'])(?:(?!\1)[^\\\n]|\\.)+\1(?=\s*:\s*\[)/g)) {
    const at = m.index + m[0].length, open = s.indexOf('[', at), cells = split(s.slice(open + 1, balance(s, open) - 1), (t, i) => (t[i] === ',' ? 1 : 0)).map((c) => c.trim());
    if (cells.length >= 2 && /^["'`]/.test(cells[1])) map.set(literal(m[0], 0)[1].join(''), literal(cells[1], 0)[1].join(''));
  }
  return map;
}
const COUNT = /^(?:Number\()?([\w.$]+(?:\([^()]*\))?)\)?\s*(?:>\s*1|!==?\s*1|>=\s*2)$/;
function value(src, env) {        // la valeur affichée de l'expression, avec les choix de env
  const s = src.trim();
  const tern = ternary(s);
  if (tern) {
    if (!env.has(tern[0])) env.set(tern[0], false);
    return value(env.get(tern[0]) ? tern[1] : tern[2], env);
  }
  const plus = split(s, (t, i) => (t[i] === '+' && t[i + 1] !== '+' && t[i - 1] !== '+' ? 1 : 0));
  if (plus.length > 1) return plus.map((p) => value(p, env)).join('');
  if (/^["'`]/.test(s)) { const [end, parts] = literal(s, 0); if (end >= s.length) return parts.map((p) => (typeof p === 'string' ? p : value(p.x, env))).join(''); }
  if (s[0] === '(' && balance(s, 0) === s.length) return value(s.slice(1, -1), env);
  for (const m of s.matchAll(/\btr\(/g)) {               // tr('…'), avec ou sans .replace('{name}', …) derrière
    const open = m.index + m[0].length - 1, end = balance(s, open);
    if (end !== s.length && !s.startsWith('.replace(', end)) continue;
    const text = value(split(s.slice(open + 1, end - 1), (t, i) => (t[i] === ',' ? 1 : 0))[0], env);
    return KEYS[text] ? KEYS[text].ar : OWN.get(text) || L.tr(text);
  }
  for (const [cond, yes] of env) { const m = COUNT.exec(cond); if (m && m[1] === s) return yes ? '3' : '1'; }
  if (/fmtMAD|money|\bmad\(|amount|montant/i.test(s)) return '170,00 MAD';
  if (/clock|heure|hhmm|sentAt/i.test(s)) return '13:12';
  if (/ticketNo\(|^label$/.test(s)) return 'OP-3';
  if (s === 'by') return ' · ' + NAME;                   // « · Karim », le responsable qui a autorisé
  if (/(?:^|\.|_|\()(?:n|no|id|qty|count|len|length|num|number|seq|added|dropped|held|total|tot|pct|sent|max|maxQty|before|points|pieces|refused|unresolved|needed|onHand|table|tableId|selectedId|opened|tid|from|to|source|target)\)?(?:\s*\|\|.*)?$|Qty\(|Seq$|\.size$|Count$/i.test(s)) return '3';
  return NAME;
}
function messages(arg) {          // toutes les phrases qu'un même toast(…) peut afficher
  const out = new Set(), queue = [new Map()];
  for (let turn = 0; queue.length && turn < 200; turn++) {
    const env = queue.shift(), known = new Set(env.keys()), text = value(arg, env);
    const asked = [...env.keys()].find((cond) => !known.has(cond));
    if (asked == null) { out.add(text); continue; }
    for (const yes of [false, true]) queue.push(new Map([...[...env].filter(([cond]) => known.has(cond)), [asked, yes]]));
  }
  return [...out];
}

/* ── ce qui peut rester en lettres latines dans une phrase arabe ── */
const BRANDS = /MAD|SOS|OrderPro|WhatsApp|Kiwi|Wallet|Bluetooth|Glovo|Yassir|Kooul|Ozon|Express|Shopify|KDS|EAN-?1?3?|ICE|USB|PDF|QR|TVA|CSV|IP|Wi-?Fi|Chrome|Android|iPad/g;
const left = (s) => (s.replace(/[⁦-⁩]/g, '').replace(/\{\w+\}|\bOP-3\b/g, '').replace(BRANDS, '').match(/[A-Za-zÀ-ÿŒœ][A-Za-zÀ-ÿŒœ'’-]*[A-Za-zÀ-ÿŒœ]/g) || []).filter((w) => w.length > 1);

const FILES = ['assets/caisse-app.js', 'assets/caisse-takeaway-more.js', 'assets/pos-boutique.js', 'assets/pos-maison.js', 'assets/orderpro-inbox.js', 'assets/kitchen-print-queue.js', 'assets/caisse-hardware.js', 'assets/retail-avance.js', 'assets/pos-inventory-count.js',
  'assets/pos-dispatch.js', 'assets/retail-sale-hold.js', 'assets/retail-scan.js', 'assets/printer-bridge.js', 'assets/caisse-loyalty-reward.js', 'assets/clients-store.js', 'assets/clients-store-vault.js'];
for (const dir of ['caisse', 'caisse-floor', 'caisse-kitchen', 'caisse-accounting', 'caisse-pairing', 'pos-boutique', 'pos-maison']) {
  for (const f of fs.readdirSync(path.join(ROOT, 'assets', dir)).sort()) if (f.endsWith('.js')) FILES.push(`assets/${dir}/${f}`);
}
const CALL = /(?:^|[^\w.])(?:(?:ctx|deps|d|o|k|t)\.)?(?:toast|bqToast|mzToast|(?:window|globalThis)\.KiwiCaisseToast)\(/g;
const faults = []; let calls = 0, sentences = 0;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const shared = ownPhrases(read('assets/pos-maison/ticket-remise.js'));
for (const file of FILES) {
  const s = read(file);
  OWN = new Map([...(/\bmzTr\b/.test(s) ? shared : []), ...ownPhrases(s)]);
  for (const m of s.matchAll(CALL)) {
    if (/function\s*$/.test(s.slice(Math.max(0, m.index - 10), m.index + 1))) continue;
    const at = m.index + m[0].length - 1, args = split(s.slice(at + 1, balance(s, at) - 1), (t, i) => (t[i] === ',' ? 1 : 0));
    /* le message, et l'explication qui le suit : 4e argument, ou 2e quand c'est un texte et non une durée */
    const said = [args[0], args[3], args[1]].filter((a) => a && /["'`]/.test(a) && !/^\s*["'`]\w*["'`]\s*$/.test(a));
    if (!said.length) continue;
    calls++;
    for (const arg of said) for (const text of messages(arg)) {
      if (!text.trim()) continue;
      sentences++;
      const shown = L.tr(text);
      if (left(shown).length) { faults.push({ where: `${file}:${s.slice(0, at).split('\n').length}`, text, said: shown }); break; }
    }
  }
}
if (process.argv.includes('--list')) for (const f of faults) console.log(`${f.where}\n   ${f.text}\n   ${f.said}`);

let failed = 0;
const ok = (cond, label) => { if (cond) console.log('  ✓ ' + label); else { failed++; console.log('  ✗ ' + label); } };
ok(calls > 250, `${calls} messages lus, ${sentences} phrases avec de vraies valeurs`);
ok(messages("`${n} commande${n > 1 ? 's' : ''} envoyée${n > 1 ? 's' : ''}`").sort().join('|') === '1 commande envoyée|3 commandes envoyées', 'le singulier et le pluriel sont lus ensemble');
ok(messages("ok ? `Table ${id} prête` : 'Rien à ' + verb").length === 2, 'les deux branches d’un « si » sont lues');
ok(left('أُرسل إلى المطبخ · Table').join() === 'Table' && !left('تم الإرسال عبر WhatsApp · 170,00 MAD').length, 'un mot français qui reste se voit, une marque non');
for (const no of ['Truc inconnu non enregistré', 'Aucun truc enregistré', 'Ce truc n’est plus sur le ticket']) ok(L.tr(no) === no, `« ${no} » ne devient jamais son contraire`);
ok(!faults.length, faults.length ? `${faults.length} message(s) de caisse restent en français sur une caisse en arabe :\n` + faults.slice(0, 12).map((f) => `      ${f.where} · ${f.text}`).join('\n') + '\n      ajoutez leur gabarit ({n} nombre, {x} nom) à assets/caisse-lang-words.js' : 'aucun message ne reste en français sur une caisse en arabe');
/* Le métier sous le prénom, dans le menu de la personne : « Propriétaire » restait en français (25 déc. 2026). */
const staff = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/staff-roles.js'), 'utf8'), staff);
const roles = staff.window.KiwiRoles, jobs = [...new Set(['owner', 'cashier', 'staff', ...['restaurant', 'cafe', 'fastfood', 'bakery', 'pizzeria', 'foodtruck', 'boutique', 'epicerie'].flatMap((t) => roles.forType(t))].map(roles.label))];
const french = jobs.filter((job) => !/[\u0600-\u06FF]/.test(L.tr(job)));
ok(jobs.length > 20 && !french.length, `les ${jobs.length} métiers qu’un commerce peut choisir se lisent en arabe${french.length ? ' · il manque ' + french.join(', ') : ''}`);
process.exit(failed ? 1 : 0);
