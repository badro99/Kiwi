#!/usr/bin/env node
/* Une commande porte deux numéros : le compteur de la caisse (`num`) et celui du
 * serveur (`opNum`), le seul que la cuisine et le client voient. L'écran a montré
 * « 26 » sur la carte et « #25 » sur l'addition (Amira Café, 19 déc. 2026). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = (f) => fs.readFileSync(f, 'utf8');
const src = read('assets/caisse-kitchen.js') + read('assets/caisse/receipts.js');
const fn = (name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i > 0, name); return src.slice(i, src.indexOf('\n    }\n', i) + 6); };
const ctx = vm.createContext({ kdsOrders: [], setTimeout: (f) => setTimeout(f, 20), Promise, String });
vm.runInContext(['orderServerInitials', 'ticketNo', 'ticketNoOf', 'whenNumbered'].map(fn).join('\n'), ctx);
const sent = { num: 25, opNum: 26, opChannel: 'caisse' }, flying = { num: 27, opNum: null, canonicalNumberPromise: {} };
ctx.kdsOrders.push(sent, flying, { num: 30, opNum: null });
assert.equal(ctx.ticketNoOf(25), '26', 'le numéro du serveur, pas le compteur');
assert.equal(ctx.ticketNoOf(27), 'L27', 'pas encore numérotée : un numéro local se voit');
assert.equal(ctx.ticketNoOf(30), '30', 'jamais envoyée : même numéro que sa carte');
const order = { num: 25, opNum: null, opChannel: 'caisse' };
order.canonicalNumberPromise = new Promise((r) => setTimeout(() => { order.opNum = 26; r(); }, 5));
assert.equal(await new Promise((r) => ctx.whenNumbered(order, r)), '26', 'l’annonce attend le numéro du serveur');
assert.equal(await new Promise((r) => ctx.whenNumbered({ num: 25, opNum: null, canonicalNumberPromise: new Promise(() => {}) }, r)), 'L25', 'serveur muet : annoncé comme local');
assert.equal(await new Promise((r) => ctx.whenNumbered({ num: 25, opNum: null, canonicalNumberPromise: Promise.reject(new Error('x')) }, r)), 'L25');
/* Aucun texte de la caisse n'imprime le compteur brut. */
const bad = [];
for (const f of ['assets/caisse-kitchen.js', 'assets/caisse-floor.js', ...fs.readdirSync('assets/caisse').filter((x) => x.endsWith('.js')).map((x) => 'assets/caisse/' + x)]) {
  read(f).split('\n').forEach((l, i) => {
    if (/#\$\{(?:vrapEditingNum|(?:o|order|sent)\.num)\}/.test(l) && !/aria-label|sourceLabel|et non `/.test(l)) bad.push(`${f}:${i + 1}`);
  });
}
assert.deepEqual(bad, [], 'ces lignes montrent le compteur local : ticketNo / ticketNoOf / whenNumbered');
console.log('✓ order-number-shown-test : la caisse ne montre que le numéro du serveur');
