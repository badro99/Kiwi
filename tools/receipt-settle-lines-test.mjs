/* Le ticket maison (Vogue Home, 4 déc. 2026) : le TOTAL est celui de la vente,
 * jamais 0 ; « Règlement par acompte » / « Règlement par avoir » / parts ;
 * les réseaux sous le nom au choix ; les retours à la ligne de la politique. */
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const ctx = { console, navigator: { language: 'fr' }, localStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 } };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['assets/escpos.js', 'assets/receipt-social.js', 'assets/receipt.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
const K = ctx.KiwiReceipt;
const config = { look: { header: 'Vogue Home' }, msg: { social: 'Instagram @voguehome_tangier', socialAt: 'top', policy: 'Retours 72H.\nRemboursement en bon d’avoir uniquement.\nAvoir valable 1 mois.' }, show: { customer: true } };
const base = { ref: '12685', lines: [{ qty: 1, name: 'Nappe450', total: 450 }], subtotal: 450, discount: 90, customer: { name: 'Rim', owed: 2510 } };
const txt = (s) => { const b = K.escpos(K.build(s, { config, business: { name: 'la maison en vogue' } })); return Buffer.from(b).toString('latin1').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, ''); };
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const compte = txt({ ...base, total: 360, acompte: { total: 360, paid: 0, remaining: 360, brief: 2 }, pay: [{ label: 'Règlement par acompte', amount: 360 }] });
ok(/TOTAL\s+360 MAD/.test(compte), 'TOTAL = la vente, pas 0');
ok(/Règlement par acompte\s+360 MAD/.test(compte), 'règlement par acompte');
ok(!/Total de la note|Payé à ce jour|Reste à régler/.test(compte), 'brief 2 : pas de détail de note');
ok(/Total dû\s+2 510 MAD/.test(compte), 'Total dû sous le nom');
ok(compte.indexOf('Vogue Home') < compte.indexOf('@voguehome_tangier') && compte.indexOf('@voguehome_tangier') < compte.indexOf('ACOMPTE'), 'réseaux sous le nom');
ok(compte.split('@voguehome_tangier').length === 2, 'réseaux une seule fois');
ok(/Retours 72H\.\n/.test(compte) && /uniquement\.\n/.test(compte), 'politique : une ligne par retour à la ligne');
const ws = Buffer.from(K.escpos(K.build({ ...base, total: 360 }, { config, business: { name: 'x', legal: { address: 'Av. Youssef Ibn Tachfine, Lots Chahbae RDC.', city: 'Tanger' } } }))).toString('latin1');
ok(/Lots Chahbae RDC\.\nTanger\n/.test(ws), 'la ville sur sa propre ligne, jamais coupée');
ok(ws.includes('\n ' + '-'.repeat(46) + '\n'), '80 mm : toute la largeur (48 colonnes, une de marge de chaque côté)');
ok(/\x1bM\x01[\s\S]*Retours 72H[\s\S]*\x1bM\x00/.test(ws), 'la politique en petite police (Font B)');
const partiel = txt({ ...base, total: 360, acompte: { total: 360, paid: 100, remaining: 260, brief: 1 }, pay: [{ label: 'espèces', amount: 100 }] });
ok(/Reste à régler\s+260 MAD/.test(partiel) && !/Total de la note/.test(partiel), 'brief 1 : reste à régler seul');
const tranche = txt({ ...base, total: 500, acompte: { total: 1650, paid: 500, remaining: 1150 }, pay: [{ label: 'espèces', amount: 500 }] });
ok(/Total de la note/.test(tranche) && /Reste à régler\s+1 150 MAD/.test(tranche), 'versement : détail complet (ancien figé compris)');
const bottom = K.build({ ...base, total: 360 }, { config: { ...config, msg: { ...config.msg, socialAt: '' } } });
ok(bottom.foot.socialAt === '' && K.normalizeConfig({ msg: { socialAt: 'top' } }).msg.socialAt === 'top', 'socialAt normalisé');
/* Mise en page « épurée » (Vogue Home, 1er janv. 2027) : total, règlement, TVA, HT ; le logo d'Instagram tient lieu de @ ; le nom cède au logo imprimé, jamais sans lui. */
vm.runInContext(fs.readFileSync('assets/receipt-social.js', 'utf8'), ctx);   // les logos, chargés après receipt.js comme à la caisse
const vat = { mode: 'rate', rate: 20, included: true }, vente = { ...base, customer: null, discount: 0, subtotal: 640, total: 640, pay: [{ label: 'Espèces', amount: 640 }] };
const raw = (look, o) => Buffer.from(K.escpos(K.build(vente, { config: { ...config, vat, look: { ...config.look, ...look } }, business: { name: 'x' } }), o)).toString('latin1');
const clean = raw({ layout: 'clean' }), logo = raw({ layout: 'clean' }, { logoRaster: [0x1B, 0x32] }), usual = raw({});
const order = (t, ...w) => w.map((x) => t.indexOf(x)).every((x, i, a) => x > 0 && (!i || x > a[i - 1]));
ok(order(clean, 'TOTAL', 'Esp', 'TVA 20 %', 'Total HT'), 'épurée : le total d’abord, puis le règlement, la TVA et le HT');
ok(order(usual, 'Total HT', 'TVA 20 %', 'TOTAL', 'Esp') && usual.includes('@voguehome_tangier'), 'les autres tickets gardent leur ordre et leur @');
ok(!clean.includes('@voguehome') && clean.includes('voguehome_tangier'), 'épurée : le logo à la place du @');
ok(clean.includes('Vogue Home') && !logo.includes('Vogue Home'), 'le nom ne disparaît que si le logo s’imprime');
ok(/\x1bM\x01Powered by/.test(clean) && !/\x1bM\x01Powered by/.test(usual), 'épurée : « Powered by » en petit');
ok(K.fromSnapshot(K.snapshot(K.build(vente, { config: { ...config, look: { layout: 'clean' } } }))).layout === 'clean', 'un duplicata garde la mise en page de la vente');
const src = fs.readFileSync('assets/pos-boutique/receipt-doc.js', 'utf8');   // maisonDocInput
ok(/'Règlement par avoir '/.test(src) && /'Réglé par avoir '/.test(src) && /'Règlement par acompte'/.test(src), 'maison : libellés de règlement');
ok(/opts\.acompte && !opts\.balanceExisting \? opts\.acompte\.total : opts\.amount/.test(src), 'maison : TOTAL de la vente');
console.log(`✓ receipt-settle-lines-test · ${n} checks`);
