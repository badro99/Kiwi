#!/usr/bin/env node
/* Caisse restaurant › la note d'équipe de la fiche client s'affiche sous le
 * client de la note (item 732, assets/caisse-accounting/sale-client.js).
 *   · client attaché avec une note : une ligne « Note équipe · … » juste
 *     après la pastille, texte brut (jamais du HTML), coupée à 280 signes,
 *     le texte entier en infobulle ;
 *   · client sans note, client détaché, carnet clients absent : rien ;
 *   · EN et AR traduisent l'étiquette ; le fichier livré reste la
 *     concaténation exacte de ses parties. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tillLanguage from './caisse-lang-source.cjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const SRC = read('assets/caisse-accounting/sale-client.js');

function till(clients) {
  const el = () => ({ hidden: false, textContent: '', classList: { add() {}, remove() {} }, focus() {} });
  const nodes = {};
  const btn = Object.assign(el(), { insertAdjacentElement: (where, node) => { assert.equal(where, 'afterend'); nodes[node.id] = node; node.remove = () => { delete nodes[node.id]; }; } });
  const els = { '#rp-client': btn, '#rp-client-label': el(), '#rp-client-clear': el() };
  const document = {
    querySelector: () => null,
    getElementById: (id) => nodes[id] || (id === 'rp-client' ? { addEventListener() {} } : null),
    createElement: () => ({ style: {}, setAttribute(k, v) { this[k] = v; } }),
  };
  const ctx = {
    console, setTimeout, document,
    mode: 'vrap', vrapEditingNum: null, selectedId: null, saleClient: null, kdsOrders: [],
    storeIsReal: () => true, $: (s) => els[s] || el(), toast() {},
    clientModal: { classList: { remove() {} } },
    KiwiCaisseLang: { tr: (s) => (s === 'Note équipe' ? 'Note équipe' : s) },
    KiwiClients: { bookId: () => 'b', get: (id) => clients[id] || null, loyaltyOn: () => false },
    KiwiSaleReward: { sync() {}, paint() {}, settle() {}, rekey() {} },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC + '\nthis.__api = { attachClient, renderSaleClient };', ctx);
  return { ctx, nodes, api: ctx.__api, btn };
}
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

test('a client with a team note: the note shows right under the client, as plain text', () => {
  const t = till({ c1: { id: 'c1', name: 'Salma', notes: 'Allergie aux noix <b>grave</b> · table 4' } });
  t.api.attachClient({ id: 'c1', name: 'Salma' });
  const note = t.nodes['rp-client-note'];
  assert.ok(note, 'note line created');
  assert.equal(note.textContent, 'Note équipe · Allergie aux noix <b>grave</b> · table 4');
  assert.equal(note.role, 'note');
  assert.equal(note.title, 'Allergie aux noix <b>grave</b> · table 4');
  assert.ok(!('innerHTML' in note), 'never written as HTML');
});
test('a long note is cut at 280 characters on screen, whole in the tooltip', () => {
  const long = 'x'.repeat(400);
  const t = till({ c1: { id: 'c1', name: 'Salma', notes: long } });
  t.api.attachClient({ id: 'c1', name: 'Salma' });
  assert.equal(t.nodes['rp-client-note'].textContent.length, 'Note équipe · '.length + 280);
  assert.equal(t.nodes['rp-client-note'].title, long);
});
test('detaching the client, or a client without a note, leaves no line', () => {
  const t = till({ c1: { id: 'c1', name: 'Salma', notes: 'VIP' }, c2: { id: 'c2', name: 'Omar', notes: '   ' } });
  t.api.attachClient({ id: 'c1', name: 'Salma' });
  assert.ok(t.nodes['rp-client-note']);
  t.ctx.saleClient = null; t.api.renderSaleClient();
  assert.equal(t.nodes['rp-client-note'], undefined);
  t.api.attachClient({ id: 'c2', name: 'Omar' });
  assert.equal(t.nodes['rp-client-note'], undefined);
});
test('no client book on this till: the pill is hidden and no note is shown', () => {
  const t = till({ c1: { id: 'c1', name: 'Salma', notes: 'VIP' } });
  t.ctx.KiwiClients.bookId = () => '';
  t.api.attachClient({ id: 'c1', name: 'Salma' });
  assert.equal(t.nodes['rp-client-note'], undefined);
});
test('the label is translated in EN and AR; the shipped bundle is its parts', () => {
  assert.match(tillLanguage(), /'Note équipe': \['Team note', 'ملاحظة الفريق'\]/);
  const map = JSON.parse(read('tools/fixtures/caisse-accounting/split.json'));
  assert.equal(read('assets/caisse-accounting.js'), map.bundles[0].parts.map((p) => read(p.file)).join(''));
  assert.ok(!/—/.test(SRC));
});
console.log(`caisse-client-note: ${n} cases`);
