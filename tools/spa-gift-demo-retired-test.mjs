/* Spa › fiche cliente : la « carte cadeau » de démonstration est retirée
 * (Fable, 1er déc. 2026, 1,5/10 : « un modal de démo du spa sans rien derrière ;
 * le retirer ou l'étiqueter pour qu'on ne le prenne pas pour une fonction »).
 * Le bouton « + Émettre une carte » affichait « QR + email livrés · solde 500 MAD
 * activé » sans rien émettre. Les vraies cartes cadeaux passeront par le registre
 * des avoirs (functions/api/store-credits.js) ; d'ici là, aucune surface n'en promet. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readStylesheet } from './stylesheet-source.cjs';

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed += 1; console.log('  ✓ ' + m); };
const spa = fs.readFileSync('assets/pages-pro-spa-starter.js', 'utf8');
ok(!/spa-cli-gift|sc-gift|giftBalance/.test(spa), 'the spa client sheet has no gift-card block, balance or handler');
ok(!/Carte cadeau émise|Émettre une carte cadeau/.test(spa), 'no toast claims a card was issued');
for (const f of ['assets/production-action-guard.js', 'tools/controller-interfaces.json', 'assets/dashboard-shell.css', 'assets/pages-pro.css', 'assets/design-vexel.css']) {
  ok(!/spa-cli-gift|sc-gift|vx-gift-muted/.test(f.endsWith('.css') ? readStylesheet(f) : fs.readFileSync(f, 'utf8')), `${f} keeps no trace of it`);
}
console.log(`\nspa-gift-demo-retired: ${passed} passed`);
