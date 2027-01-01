#!/usr/bin/env node
/* Kiwi · l'icône d'un article de supermarché se trouve par son code-barres (assets/market-icons.js).
 *   1 · la liste et les fichiers disent la même chose, et chaque icône est légère ;
 *   2 · un code-barres trouve la sienne, avec ou sans zéro devant, et celle du même paquet dans une autre taille ;
 *   3 · la caisse et le tableau de bord la mettent avant la photo devinée d'après le nom, après la photo du commerçant ;
 *   4 · une boutique qui n'est pas un supermarché ne charge jamais la liste ;
 *   5 · l'app, qui ne les emporte pas, les demande au site ; celle qui n'arrive pas laisse sa place, jamais une image cassée. */
import assert from 'node:assert/strict';
import fs from 'node:fs'; import vm from 'node:vm';
import { iconFor, iconOf, COUNT } from '../assets/market-icons.js';

const at = (f) => new URL('../' + f, import.meta.url), src = fs.readFileSync(at('assets/market-icons.js'), 'utf8');
let pass = 0; const t = async (name, fn) => { await fn(); pass++; console.log('  ✓ ' + name); };
const OWN = src.match(/const OWN = '([^']*)'/)[1].split(' '), ALSO = src.match(/const ALSO = '([^']*)'/)[1].split(' ').map((x) => x.split(':'));
const NAMED = src.match(/const NAMED = '([^']*)'/)[1].split(';').map((x) => x.split('=')), LOOSE = [...new Set(NAMED.map((x) => x[1]))];
const files = fs.readdirSync(at('assets/market-icons/')).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5));

await t('every listed icon has its file, and no file is left over', () => {
  assert.ok(OWN.length > 700); assert.deepEqual([...files].sort(), [...OWN, ...LOOSE].sort()); assert.equal(new Set(OWN).size, OWN.length);
  for (const [c, own] of ALSO) { assert.match(c, /^\d{7,14}$/); assert.ok(OWN.includes(own), c); }
  assert.equal(COUNT, OWN.length + ALSO.length, 'no barcode listed twice');
});
await t('each icon is a small WebP, light enough for a slow line', () => {
  let all = 0;
  for (const f of files) { const b = fs.readFileSync(at(`assets/market-icons/${f}.webp`)); assert.equal(b.toString('latin1', 8, 12), 'WEBP', f); assert.ok(b.length < 20000, f + ' ' + b.length); all += b.length; }
  assert.ok(all / files.length < 9000, 'average ' + Math.round(all / files.length));
});
await t('a device downloads an icon once, and sales go before pictures', () => {
  assert.match(fs.readFileSync(at('_headers'), 'utf8'), /\n\/assets\/market-icons\/\*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000\n/);
  assert.match(iconFor(OWN[0]), /\?v=\d+$/, 'a year in the cache needs a version in the address');
});
await t('a barcode finds its icon, with or without the leading zeros', () => {
  const zero = OWN.find((c) => c.startsWith('0'));
  assert.match(iconFor(zero), new RegExp(`^/assets/market-icons/${zero}\\.webp\\?v=\\d+$`)); assert.equal(iconFor(zero.replace(/^0+/, '')), iconFor(zero)); assert.equal(iconFor('0' + zero), iconFor(zero));
  assert.equal(iconFor(ALSO[0][0]), iconFor(ALSO[0][1]));
});
await t('an unknown, short or empty code finds nothing', () => { for (const c of ['', null, undefined, '0', '250', '2000000000001', 'MK-12']) assert.equal(iconFor(c), ''); });
const cat = { listVariants: (id) => ({ two: [{ barcodes: [] }, { barcodes: [{ code: '2000000000001' }, { code: OWN[5] }] }], none: [{}] })[id] || [] };
await t('what has no barcode finds its picture by its exact name, in every spelling, and only then', () => {
  const see = (name, id = 'none') => iconOf({ id, name }, cat);
  for (const [n, f] of [['PAIN SEMOULE', 'n-pain-semoule'], ['pain petit', 'n-pain-petit'], ['OUEF', 'n-oeuf'], ['Œuf', 'n-oeuf'], ['  Oeuf  beldi ', 'n-oeuf-beldi'], ['BOUTA SRIRA', 'n-bouta-petite'], ['Halwa 0,5 dhs', 'n-halwa-petit']]) assert.match(see(n), new RegExp(`/${f}\\.webp\\?v=\\d+$`), n);
  for (const n of ['', 'PAIN SEMOULE CHOCOLAT', 'Oeuf en chocolat', 'Sel de bain']) assert.equal(see(n), '', n);
  assert.equal(see('OUEF', 'two'), iconFor(OWN[5]), 'a known barcode wins over the name');
  for (const [n, f] of NAMED) { assert.match(f, /^n-[a-z0-9-]+$/); assert.ok(n.length > 2, f); }
  assert.equal(new Set(NAMED.map((x) => x[0])).size, NAMED.length, 'no name listed twice');
});
await t('a product shows the first of its barcodes we know', () => {
  assert.equal(iconOf({ id: 'two' }, cat), iconFor(OWN[5])); assert.equal(iconOf({ id: 'none' }, cat), ''); assert.equal(iconOf({ id: 'gone' }, cat), ''); assert.equal(iconOf(null, cat), ''); assert.equal(iconOf({ id: 'two' }, undefined), '');
});

/* Sans code-barres connu, la photo vient du nom. Des Pringles au paprika ont eu un tas de paprika (Guelmim,
   1er janvier 2027) : un goût, un parfum ou un usage n'est pas l'article. Sans certitude, ses initiales. */
await t('a flavour, a scent or a use never chooses the picture', async () => {
  const w = { document: { currentScript: null, addEventListener() {}, querySelector: () => null }, location: { href: 'https://kiwi.test/' }, localStorage: { getItem: () => null }, console, Intl }; w.window = w;
  vm.runInNewContext(fs.readFileSync(at('assets/stock-pics.js'), 'utf8'), w); const K = w.KiwiStockPics;
  const { guessKey } = await import('../assets/' + fs.readFileSync(at('assets/market-form.js'), 'utf8').match(/market-shelf\.js\?v=\d+/)[0]), see = (name) => guessKey(K, { name });
  for (const n of ['Balbitos ketchup', 'my fakyat fromage', 'Fakiat fromage', 'COCA CAR', 'CORNET POULET ET CHILI', 'Pringles Paprika 165g', 'ACE 2.5L CITRON', 'Crème mains Nutrition', 'COLORATION CREME GLOSS 600', 'Lait corps réparateur', 'CHIPS FROMAGE 85G', 'Petit beurre bio', 'Dentifrice menthe', 'Serviettes hygiéniques', 'Shampoing amande', 'ASPIRATEUR SANS SAC 2,5L',
    'The Original Protein', 'Masque cheveux au miel', 'Biere pils 50cl canette', 'CHAUFFE-EAU 30L', 'ASSOUPLISSANT CONCENTRE 1L', 'Huile essentielle de citron', 'Lasagnes au fromage goût crème', 'بسكوت بالحليب']) assert.equal(see(n), '', n);
  for (const [n, key] of [['PAIN SEMOULE', 'pain_rond'], ['Semoule fine 1kg', 'semoule'], ['Tomates', 'tomate'], ['Botte de menthe', 'menthe'], ['Petits pois', 'petits_pois'], ['Pomme de terre', 'pomme_de_terre'], ['LAIT UHT ECREME 1L PRESIDENT', 'lait'], ['viva Emmental en tranches', 'emmental'], ['BEURRE MOULE DOUX 200G', 'beurre'], ['Crème fraîche 20cl', 'creme'],
    ['THON ENTIER A L’HUILE 80G', 'thon_conserve'], ['Sardines à la sauce tomate', 'sardines'], ['Chocolat au lait', 'chocolat'], ['Coca Cola 1L', 'canette_cola'], ['THE VERT EN GRAINS 200G', 'the_vert'], ['Œufs frais', 'oeufs'], ['Pain de mie nature', 'pain_mie'], ['طماطم', 'tomate'], ['حليب', 'lait']]) assert.equal(see(n), key, n);
  assert.equal(guessKey(K, { name: 'Crème mains', photoKey: 'creme' }), 'creme', 'the owner’s own choice always wins');
});

/* La vraie caisse et le vrai tableau de bord, avec le catalogue ci-dessus. */
const wait = () => new Promise((r) => setTimeout(r, 60));
const guess = { photoKey: () => 'lait', match: () => 'lait', src: (k) => '/assets/stock-photos/' + k + '.webp' };
const el = () => ({ setAttribute() {}, appendChild() {}, style: {} });
let trade = 'pap';
globalThis.localStorage = { getItem: (k) => (k === 'kiwiPairedVenue' ? JSON.stringify({ type: trade }) : null), setItem() {}, removeItem() {} };
globalThis.document = { getElementById: () => el(), createElement: el, head: el(), body: el(), querySelector: () => null, documentElement: { lang: 'en' }, baseURI: 'https://kiwi.test/', addEventListener() {} };
globalThis.window = { KiwiStockPics: guess, KiwiBoutiqueCatalog: cat, addEventListener() {}, KiwiI18n: { getLang: () => 'en' } };
globalThis.MutationObserver = class { observe() {} }; globalThis.NodeFilter = { SHOW_TEXT: 4 };
const load = (f, re) => { const m = fs.readFileSync(at(f), 'utf8').match(re); return import('../assets/' + m[1]); };
const till = await load('assets/pos-boutique/sales.js', /from '\.\/(market\.js\?v=\d+)'/).catch(() => null) || await import('../assets/pos-boutique/market.js');
const esc = (s) => String(s), milk = { id: 'two', name: 'Lait' };
await t('an ordinary boutique never asks for the list', async () => { assert.equal(till.marketArt(milk, esc), null); await wait(); });
await t('the till: our icon before the guess, the merchant’s own photo before both', async () => {
  trade = 'epicerie'; await new Promise((r) => setTimeout(r, 1050)); let ready = 0;
  assert.match(till.marketArt(milk, esc, () => ready++), /stock-photos\/lait/, 'the guess while the list loads'); await wait(); assert.equal(ready, 1);
  assert.ok(till.marketArt(milk, esc).includes(iconFor(OWN[5]))); assert.match(till.marketArt(milk, esc), /loading="lazy" decoding="async" fetchpriority="low"/); assert.match(till.marketArt({ id: 'none', name: 'Lait' }, esc), /stock-photos\/lait/);
  assert.equal(till.marketArt({ ...milk, photo: 'https://x.test/p.webp' }, esc), null);
});
await t('the dashboard shows the same one', async () => {
  const v = fs.readFileSync(at('assets/market-dash.js'), 'utf8').match(/market-form\.js\?v=\d+/)[0], { groceryPhoto } = await import('../assets/' + v);
  groceryPhoto(milk); await wait(); assert.equal(groceryPhoto(milk), iconFor(OWN[5])); assert.match(groceryPhoto({ id: 'none', name: 'Lait' }), /stock-photos\/lait/);
});
/* Le même écran, sans Internet : l'erreur de l'image est celle du navigateur. */
await t('the app asks the site for them, the web asks itself', () => {
  window.KiwiApiBase = { native: true, base: 'https://kiwi-os.com' }; const inApp = new URL(iconFor('3017620429484'), 'capacitor://localhost'); assert.equal(inApp.host + inApp.pathname, 'kiwi-os.com/assets/market-icons/3017620429484.webp');
  window.KiwiApiBase = { native: false, base: 'https://essai.test' }; assert.equal(new URL(iconFor('3017620429484'), 'http://localhost').host, 'essai.test', 'the package tried in a browser'); window.KiwiApiBase = { native: false, base: '' }; assert.equal(new URL(iconFor('3017620429484'), 'https://kiwi.test').host, 'kiwi.test'); delete window.KiwiApiBase;
});
await t('an icon that cannot arrive gives way to the usual picture, then to the initials, and is asked again once online', async () => {
  const heard = {}; document.addEventListener = (k, fn) => { heard[k] = fn; }; window.addEventListener = (k, fn) => { heard[k] = fn; };
  const { orElse } = await import('../assets/market-icon-lost.js'), A = '/assets/market-icons/a.webp?v=2', B = '/assets/market-icons/b.webp?v=2';
  const img = (address, cls) => ({ tagName: 'IMG', style: {}, classList: { contains: (c) => c === cls }, getAttribute: () => address, replaceWith(x) { this.now = x; } });
  assert.equal(orElse('', null), ''); assert.equal(orElse(A, { name: 'Lait Centrale' }), A); assert.equal(orElse(B, { name: 'Sidi Ali' }), B);
  const a = img(A, 'mk-pic'); heard.error({ target: a }); assert.equal(a.src, guess.src('lait')); assert.equal(orElse(A, { name: 'Lait Centrale' }), '', 'not asked again at the next drawing');
  guess.match = () => ''; const water = img(B, 'mk-pic'); heard.error({ target: water }); assert.equal(water.now.className, 'mk-ini'); assert.equal(water.now.textContent, 'SA');
  const c = img(B, ''); heard.error({ target: c }); assert.equal(c.style.visibility, 'hidden'); const other = img('/assets/x.webp', 'mk-pic'); heard.error({ target: other }); assert.equal(other.now, undefined, 'only our icons');
  heard.online(); assert.equal(orElse(A, { name: 'Lait Centrale' }), A); guess.match = () => 'lait';
});
console.log(`\n✓ market-icons : ${pass} vérifications, ${OWN.length} icônes, ${COUNT} codes-barres`);
