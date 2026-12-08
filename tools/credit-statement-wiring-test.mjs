#!/usr/bin/env node
/* Carnet de crédit · la forme du dépôt autour du relevé et du plafond (texte seul,
 * déclaré « structure » dans tools/source-assertion-manifest.json).
 *
 * bump-stamp ne suit pas les import('./x.js?v=N') imbriqués dans le JavaScript :
 * cette suite tient que chaque caisse et le tableau de bord importent la version
 * que le service worker met en cache, que le module exporte ce que les caisses
 * appellent, et que le registre paresseux de pages-pro connaît l'action du relevé.
 * Le comportement (le texte, le geste, le total du serveur) est dans
 * credit-statement-test.mjs, qui fait tourner les modules. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const sw = read('kiwi-sw.js');

const tillCredit = read('assets/pos-boutique/checkout.js').match(/import\('\.\.\/credit-book\/till-credit\.js\?v=(\d+)'\)/);
assert.ok(tillCredit, 'le « Compte client » boutique charge till-credit.js');
assert.ok(sw.includes(`/assets/credit-book/till-credit.js?v=${tillCredit[1]}'`), 'boutique : même empreinte que le précache');
assert.match(read('assets/credit-book/till-credit.js'), /export (async )?function accountCheckout/);

const statement = read('assets/pos-epicerie/carnet.js').match(/import\('\.\.\/credit-book\/statement\.js\?v=(\d+)'\)/);
assert.ok(statement, 'le carnet épicerie charge le relevé partagé');
assert.ok(sw.includes(`/assets/credit-book/statement.js?v=${statement[1]}'`), 'épicerie : précache aligné');
assert.ok(read('assets/pages-pro/credit-book.js').includes(`import('../credit-book/statement.js?v=${statement[1]}')`), 'le tableau de bord charge la même version');
assert.match(read('assets/pages-pro.js'), /credit-book\.js\?v=\d+', handlers: \[[^\]]*"credit-statement"/, 'le registre paresseux connaît l’action');

console.log('credit-statement-wiring-test: empreintes, export et registre alignés');
