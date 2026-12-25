// Le reçu par WhatsApp : un seul texte pour toutes les caisses, fait du ticket que le commerce a réglé.
// Sans la remise, les lignes dépassaient le TOTAL et le seul mot entre les deux était le mode de paiement : la
// cliente lisait « Espèces » là où elle avait eu une remise (Santos, 20 nov. 2026). Et un numéro noté « 06 12… »
// ouvrait wa.me/0612…, que WhatsApp refuse (25 déc. 2026). On charge les VRAIS modules.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function till(lang = 'fr') {
  const opened = [], said = [], kept = new Map([['kiwiLang', lang]]);
  const w = { console, navigator: { language: lang }, KiwiCaisseLang: { get: () => lang }, KiwiCaisseToast: (title, _ms, _kind, desc) => said.push(title + ' ' + desc),
    open: (url) => { opened.push(url); }, addEventListener() {}, location: { search: '' },
    localStorage: { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem() {}, removeItem() {}, key: () => null, length: 0 },
    document: { readyState: 'complete', documentElement: { lang }, addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({}) } };
  w.window = w; vm.createContext(w);
  for (const f of ['phone', 'escpos', 'receipt', 'receipt-whatsapp']) vm.runInContext(fs.readFileSync(`assets/${f}.js`, 'utf8'), w, { filename: f });
  const K = w.KiwiReceipt, build = (s) => K.build(s, { lang, config: { look: { header: 'Boutique Yto' } }, business: { name: 'Boutique Yto' } });
  return { K, wa: K.ext.wa, opened, said, build, lines: (s) => K.ext.wa.text(build(s)).split('\n').map((l) => l.replace(/[\u00a0\u202f]/g, ' ')) };
}
const at = (rows, re) => rows.findIndex((l) => re.test(l));
const T = till();

/* 1 · l'argent, dans l'ordre d'un ticket */
const full = T.lines({ ref: '1042', lines: [{ name: 'Caftan M', qty: 1, total: 300 }, { name: 'Foulard', qty: 2, total: 30 }], subtotal: 330, promo: { amount: 30, label: 'Soldes −10 %' }, discount: 50, total: 250, pay: [{ label: 'espèces', amount: 250 }] });
const total = at(full, /^\*TOTAL · 250 MAD\*$/);
assert.ok(total > 0, 'le total, en gras · ' + full.join(' | '));
assert.deepEqual(full.slice(total - 3, total), ['Sous-total · 330 MAD', 'Soldes −10 % · −30 MAD', 'Remise · −50 MAD'], 'le reçu WhatsApp place la remise juste avant le TOTAL');
assert.deepEqual([full[0], full[3], full[4], full[total + 1]], ['*Boutique Yto*', '1 × Caftan M · 300 MAD', '2 × Foulard · 30 MAD', 'Espèces · 250 MAD'], 'le nom, une ligne par article, puis le paiement');
assert.match(full[1], /1042 · \d/, 'le numéro du ticket et sa date');
const bare = T.lines({ ref: '7', lines: [{ name: 'Foulard', qty: 1, total: 100 }], total: 100, pay: [{ label: 'carte', amount: 100 }] });
assert.equal(at(bare, /Sous-total|Remise/), -1, 'sans remise, rien ne s’ajoute');
const tip = T.lines({ ref: '8', lines: [{ name: 'Couscous', qty: 1, total: 90 }], subtotal: 90, discount: 10, tip: 15, total: 80, pay: [{ label: 'carte', amount: 95 }] });
assert.ok(at(tip, /^Remise · −10 MAD/) === at(tip, /^\*TOTAL · 95 MAD/) - 1, 'avec un pourboire aussi, la remise touche le total · ' + tip.join(' | '));

/* 1 bis · ce que la caisse boutique donne au ticket : lignes, sous-total et remise s'additionnent. La ligne disait
   déjà 134,55, le sous-total 149,50 et la remise se lisait une seconde fois. */
const { receiptDocInput } = await import('../assets/pos-boutique/receipt-doc.js');
const sold = (more = {}, parts = [{ m: 'espèces', amount: 824.55 }]) => T.build(receiptDocInput({ ref: '12', lines: [{ qty: 1, name: 'Abaya Nour M', amount: 621, full: 690 }, { qty: 1, name: 'Foulard', amount: 134.55, full: 149.5 }], subtotal: 839.5, discount: 83.95, amount: 755.55, ...more }, parts, 'Nadia'));
{
  const doc = sold(), cents = (n) => Math.round(n * 100), t = doc.totals;
  assert.equal(doc.lines.reduce((s, l) => s + cents(l.total), 0), cents(t.subtotal), 'les lignes font le sous-total');
  assert.equal(cents(t.subtotal) - cents(t.promo) - cents(t.discount), cents(t.total), 'et le sous-total moins la remise fait le total');
  const flat = (x) => x.replace(/[\u00a0\u202f]/g, ' ');
  for (const said of [flat(T.wa.text(doc)), flat(T.K.text(doc))]) assert.ok(/Foulard[^\n]*149,50/.test(said) && !/134,55/.test(said), 'le papier et WhatsApp disent le prix du rayon sur la ligne · ' + said);
}
{
  const kept = sold({ discount: 0, subtotal: 839.5, amount: 100, acompte: { total: 839.5, paid: 100, remaining: 739.5, untilText: '31/12' } }, [{ m: 'espèces', amount: 100 }]), rows = T.wa.text(kept).split('\n').map((l) => l.replace(/[\u00a0\u202f]/g, ' '));
  assert.ok(rows.includes('*TOTAL · 839,50 MAD*') && rows.includes('Espèces · 100,00 MAD') && rows.includes('Reste à régler · 739,50 MAD') && rows.includes('Pièce gardée jusqu’au 31/12'), 'un acompte : le total de la vente, ce qui est payé, ce qui reste · ' + rows.join(' | '));
  const account = sold({ discount: 0, amount: 0, acompte: { total: 839.5, paid: 0, remaining: 839.5 } }, [{ m: 'compte', amount: 839.5 }]);
  assert.ok(/TOTAL · 839,50 MAD\*\nSur le compte client · 839,50 MAD/.test(T.wa.text(account).replace(/[\u00a0\u202f]/g, ' ')), 'un achat sur le compte client ne dit jamais TOTAL 0 · ' + T.wa.text(account));
}

/* 2 · ce qui n'est pas encore payé se lit */
const cod = T.lines({ ref: '9', lines: [{ name: 'Robe', qty: 1, total: 450 }], total: 450, pay: [{ label: 'livraison', amount: 400 }, { label: 'chèque', amount: 50 }] });
assert.ok(cod.includes('À payer à la livraison · 400 MAD') && cod.includes('Chèque · 50 MAD'), 'la livraison et le chèque ont un nom de client · ' + cod.join(' | '));
const deposit = { ref: '10', lines: [{ name: 'Robe', qty: 1, total: 450 }], total: 450, pay: [{ label: 'espèces', amount: 100 }], acompte: { total: 450, paid: 100, remaining: 350, untilText: '31/12' } };
const dep = T.lines(deposit);
assert.ok(dep.includes('Payé à ce jour · 100 MAD') && dep.includes('Reste à régler · 350 MAD') && dep.includes('Pièce gardée jusqu’au 31/12'), 'l’acompte : payé, reste, jusqu’à quand');

/* 3 · la langue du ticket, partout : l'acompte restait en français sur un ticket arabe ou anglais */
for (const [lang, words] of [['en', ['Paid so far', 'Left to pay', 'Item held until']], ['ar', ['المدفوع إلى الآن', 'الباقي للأداء', 'القطعة محجوزة حتى']]]) {
  const L = till(lang), rows = L.lines(deposit).join('\n'), paper = L.K.text(L.build(deposit));
  for (const word of words) assert.ok(rows.includes(word) && paper.includes(word), `${lang} : « ${word} » sur WhatsApp et sur le papier`);
  assert.ok(!/Reste à|Payé à|Pièce gardée|ACOMPTE/.test(rows + paper), lang + ' : plus un mot français dans l’acompte');
}

/* 4 · le numéro, tel que WhatsApp l'attend */
const doc = T.build(deposit), dial = (phone) => { T.opened.length = 0; T.wa.send(doc, { phone, name: 'Salma Idrissi' }); return T.opened[0].split('?')[0]; };
assert.equal(dial('06 12 34 56 78'), 'https://wa.me/212612345678', 'un 06 devient 212 6');
assert.equal(dial('+33 6 12 34 56 78'), 'https://wa.me/33612345678', 'un numéro étranger garde son indicatif');
assert.equal(dial(''), 'https://wa.me/', 'sans numéro, WhatsApp demande à qui');
assert.equal(decodeURIComponent(T.opened[0].split('text=')[1]), T.wa.text(doc), 'le brouillon est le reçu, entier');
assert.match(T.said[0], /WhatsApp ouvert pour Salma Appuyez sur envoyer/, 'et la caisse sait ce qu’il reste à faire');
assert.equal(T.wa.offer(doc, { phone: '' }), false, 'rien n’est proposé sans numéro');

// Le duplicata recomposé dit aussi sa remise. Une vente boutique encaissée
// sans ticket imprimé n'a pas de `rc` : la réimpression la recompose (docFrom),
// et sans la remise ses lignes dépassaient le total, suivi du seul « Espèces ».
const stubNode = () => ({ style: {}, classList: { add() {}, remove() {}, contains: () => false }, appendChild() {}, setAttribute() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
const reprintWin = { KiwiPosSale: { isReal: () => true, today: () => [] }, addEventListener() {} };
const reprintBox = vm.createContext({ window: reprintWin, document: { getElementById: () => null, createElement: stubNode, querySelector: () => null, querySelectorAll: () => [], body: stubNode(), head: { appendChild() {} }, addEventListener() {} }, setTimeout() {}, clearTimeout() {}, console });
vm.runInContext(fs.readFileSync('assets/pos-reprint.js', 'utf8'), reprintBox);
const RP = reprintWin.KiwiPosReprint;
const dup = RP.docFrom({ ts: 1, total: 250, method: 'espèces', ref: 'B-7', discount: 50, promo: 30, lines: [{ name: 'Caftan S', qty: 1, total: 300 }] });
assert.equal(dup.discount, 50, 'la remise suit le duplicata');
assert.equal(dup.promo.amount, 30, 'la promotion suit le duplicata');
assert.equal(dup.subtotal, 330, 'le sous-total remonte du payé : total + remise + promotion');
const plain = RP.docFrom({ ts: 1, total: 84.5, method: 'espèces', ref: 'T-1', lines: [{ name: 'Pain', qty: 2, total: 84.5 }] });
assert.ok(plain.discount == null && plain.subtotal == null && plain.promo == null, 'sans remise, rien n’est inventé');

// Et la boutique lui passe la remise et les promotions de la vente, sauf sur
// un acompte, dont le total n'est que la part encaissée.
const bq = fs.readFileSync('assets/pos-boutique.js', 'utf8');
const prov = bq.slice(bq.indexOf("provide('boutique'"), bq.indexOf("provide('boutique'") + 1400);
assert.match(prov, /discount: s\.kind === 'acompte' \? 0 : s\.discount, promo: s\.kind === 'acompte' \? 0 : s\.promoOff/, 'le fournisseur boutique passe remise et promotions');

console.log('✓ boutique-wa-receipt-test · le reçu WhatsApp et le duplicata recomposé portent sous-total, promotion et remise avant le TOTAL');
