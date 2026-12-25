#!/usr/bin/env node
/* Page Stock · l'historique d'un article se lit dans la langue de la page.
 *
 * 25 déc. 2026. En anglais et en arabe, la fiche d'un article gardait en français ses motifs (« Écart de comptage »),
 * ses titres, son conseil de prix et les notes que Kiwi écrit lui-même (« Solde initial migré »). Ce qui est STOCKÉ ne
 * bouge pas ; une note saisie par le commerçant reste la sienne. Le vrai module (assets/stock/movements.js) tourne ici.
 *   node tools/stock-item-history-language-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const HISTORY = process.env.HISTORY || 'assets/stock/movements.js';
const REASONS = ['opening', 'receipt', 'supplier-return', 'sale', 'sale-reversal', 'production-input', 'production-output', 'transfer-out', 'transfer-in', 'loss', 'expiry', 'gift', 'staff-meal', 'count', 'return', 'manual'];
function history(lang, rows, { cards = [], unit = 'kg' } = {}) {
  let factory;
  const window = { KiwiStockInternal: { install: (_, f) => { factory = f; } }, KiwiInventory: { history: () => rows, balance: () => 1 } };
  vm.runInNewContext(fs.readFileSync(HISTORY, 'utf8'), { window, Date, Intl, console });
  const S = new Proxy({ esc: (s) => String(s ?? ''), fmtMad: (n) => n + ' MAD', fmtUnit: (n, u) => `${n} ${u}`, lang: () => lang, stOverlayRaw: () => ({ subcategories: cards.length ? [{ id: 'i', unit, suppliers: cards }] : [] }), stShowReal: () => true, svg: () => '',
    t: (k) => `[${k}]`, ctReason: (c) => `[motif ${c}]`, ctUnit: (u) => `[${u}]`, ctWasteNote: (s) => (/^Déclaration perte/.test(s) ? '[perte déclarée]' : s) }, { get: (o, k) => (k in o ? o[k] : () => '') });
  const M = factory(S), it = { id: 'i', name: 'Poulet', unit };
  return { M, it, label: M.movementLabel, summary: M.renderRealItemMovementSummary(it), html: M.renderRealItemHistory(it) };
}
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
const at = Date.UTC(2026, 11, 25, 12), row = (reason, qty, more = {}) => ({ id: reason, reason, qty, occurredTs: at, ...more });
const FRENCH = /Solde|Réception|Vente|Perte|Annul|Écart|Offert|Périm|Transfert|Mouvement|Ajustement|Consommation|Retour|Entrées|Sorties|Activité|Aucun|Historique|déclaration|propose|Définir|migré|Matière|reconstruit|caisse|scan\b/;

ok('chaque motif a son mot dans les trois langues', () => {
  const words = Object.fromEntries(['fr', 'en', 'ar'].map((l) => [l, REASONS.map((r) => history(l, []).label(r))]));
  for (const l of ['fr', 'en', 'ar']) { assert.equal(new Set(words[l]).size, REASONS.length, l + ' : deux motifs portent le même mot'); assert.ok(words[l].every((w, i) => w && w !== REASONS[i]), l); }
  assert.ok(words.en.every((w) => !FRENCH.test(w)), words.en.join()); assert.ok(words.ar.every((w) => /[\u0600-\u06ff]/.test(w)), words.ar.join());
  assert.equal(words.fr[REASONS.indexOf('count')], 'Écart de comptage', 'le français d’avant ne change pas');
  assert.equal(history('en', []).label('un-motif-futur'), 'un-motif-futur');
});
ok('rien de français ne reste dans la fiche anglaise ou arabe, journal plein ou vide', () => {
  const rows = [row('opening', 5, { note: 'Solde initial migré' }), row('sale', -1, { refId: '1500' }), row('loss', -2, { refType: 'waste', note: 'Déclaration perte · casse', actor: 'Salma' }), row('count', 3, { note: 'Ajustement issu du comptage' }),
    row('sale-reversal', 1, { refId: '1500', note: 'Vente annulée' }), row('manual', 2, { note: 'Mouvement saisi depuis la caisse' }), row('opening', 1, { note: 'Stock initial · création au scan' })];
  for (const l of ['en', 'ar']) for (const list of [rows, []]) { const f = history(l, list), text = (f.summary + f.html).replace(/<[^>]+>/g, ' ').replace(/\[[^\]]*\]/g, ' '); assert.doesNotMatch(text, FRENCH, l + ' ' + (text.match(FRENCH) || [])[0]); }
  const fr = history('fr', rows); assert.match(fr.html, /Historique des mouvements/); assert.match(fr.summary, /Activité enregistrée/);
});
ok('une vente garde son numéro de ticket, une note du commerçant reste la sienne', () => {
  const f = history('ar', [row('sale', -1, { refId: '1500' }), row('manual', -1, { note: 'Prêté au voisin' }), row('sale-reversal', 1, { refId: '1500', note: 'Vente annulée' })]);
  assert.equal((f.html.match(/>1500</g) || []).length, 2); assert.ok(f.html.includes('Prêté au voisin')); assert.ok(!f.html.includes('Vente annulée'));
  assert.ok(history('fr', [row('manual', 2, { note: 'Mouvement saisi depuis la caisse' })]).html.includes('>saisi à la caisse<'));
});
ok('le repère que la concurrence des fournisseurs cherche est là', () => {
  assert.ok(history('fr', []).html.includes('data-st-mv-history')); assert.ok(fs.readFileSync('assets/stock/sourcing.js', 'utf8').includes("rest.indexOf('data-st-mv-history')"));
});
ok('le nombre et son sens : + à l’entrée, − à la perte, les dates dans la langue', () => {
  const f = history('fr', [row('receipt', 5), row('loss', -2, { refType: 'waste', meta: { wasteReason: 'casse' } })]);
  assert.ok(f.html.includes('+5 kg') && f.html.includes('−2 kg') && f.html.includes('[motif casse]') && f.html.includes('25/12/2026'));
});
ok('un deuxième fournisseur moins cher se dit dans la langue, avec l’unité et le geste', () => {
  const cards = [{ rank: 1, supplierName: 'Errazi', defaultPrice: 42 }, { rank: 2, supplierName: 'Atlas', defaultPrice: 39 }];
  assert.match(history('fr', [], { cards }).html, /Meilleur prix :<\/b> Atlas propose 39 MAD \/ \[kg\] \(42 MAD \/ \[kg\] chez Errazi\)\./);
  for (const l of ['en', 'ar']) { const text = history(l, [], { cards }).html.replace(/<[^>]+>/g, ' '); assert.ok(text.includes('Atlas') && text.includes('39 MAD / [kg]') && !FRENCH.test(text), l); }
  assert.ok(!history('fr', [], { cards: [cards[0], { ...cards[1], defaultPrice: 50 }] }).html.includes('data-stock-swap-ranks'), 'plus cher : aucun conseil');
});
console.log(`stock-item-history-language: ${n} passed`);
