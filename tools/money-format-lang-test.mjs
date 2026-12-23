/* r21 i18n#B0 / boutiquetill#B2 : KiwiMoney.format suit la langue de la caisse (le vrai module). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let lang = 'fr';
globalThis.KiwiCaisseLang = { get: () => lang };
const money = require('../assets/money-cents.js');
const nb = (s) => s.replace(/[  ]/g, ' ');
assert.equal(nb(money.format(1250.5)), '1 250,50', 'français inchangé');
assert.equal(nb(money.format(1250)), '1 250');
lang = 'en';
assert.equal(money.format(1250.5), '1,250.50', 'anglais : virgule de milliers, point décimal');
assert.equal(money.format(1250), '1,250');
lang = 'ar';
assert.equal(money.format(1250.5), '1.250,50', 'arabe : chiffres latins, convention marocaine');
assert.match(money.format(12345), /^[0-9.,]+$/, 'aucun chiffre arabo-indien');
lang = 'xx';
assert.equal(nb(money.format(1250.5)), '1 250,50', 'langue inconnue : français');
assert.equal(money.format(1250.5, 'en'), '1,250.50', 'langue explicite prioritaire');
delete globalThis.KiwiCaisseLang;
assert.equal(nb(money.format(1250.5)), '1 250,50', 'sans caisse (tableau de bord) : français');

/* Près de deux cents fichiers formatent leurs nombres en direct. L'espace fine de
 * fr-FR (U+202F) se lisait collée, « 1535 MAD » : kiwi-env.js, chargé avant eux,
 * la rend en U+00A0. Le vrai bloc, rejoué dans une page neuve. */
const env = fs.readFileSync(new URL('../assets/kiwi-env.js', import.meta.url), 'utf8');
const page = vm.createContext({});
const says = (code) => String(vm.runInContext(code, page)).replace(/\u202f/g, '<fine>').replace(/\u00a0/g, '<large>');
assert.equal(says("(1535).toLocaleString('fr-FR')"), '1<fine>535', 'témoin : sans le bloc, l’espace est fine');
says("var early = new Intl.NumberFormat('fr-FR')");
for (let i = 0; i < 2; i++) vm.runInContext(env.slice(env.indexOf('/* Groupe des milliers lisible')), page);
for (const [code, want] of [
  ["(1535).toLocaleString('fr-FR')", '1<large>535'],
  ["new Intl.NumberFormat('fr-FR').format(1234567.5)", '1<large>234<large>567,5'],
  ['early.format(1535)', '1<large>535'],
  ["[1000, 25000].map(new Intl.NumberFormat('fr-FR').format).join(' ')", '1<large>000 25<large>000'],
  ["new Intl.NumberFormat('fr-FR').formatRange(1000, 2000)", '1<large>000–2<large>000'],
  ["new Intl.NumberFormat('fr-FR', { style: 'percent' }).format(0.61)", '61<large>%'],
  ["1535n.toLocaleString('fr-FR')", '1<large>535'],
  ["(1535).toLocaleString('en-GB')", '1,535'],
  ["early.format === early.format", 'true'],
  ["early.formatToParts(1535).map((p) => p.type).join()", 'integer,group,integer'],
]) assert.equal(says(code), want, code);
assert.equal((1535).toLocaleString('fr-FR').includes('\u00a0'), false, 'le bloc ne touche que sa page');
console.log('PASS money format follows the till language');
