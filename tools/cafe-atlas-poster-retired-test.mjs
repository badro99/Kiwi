#!/usr/bin/env node
/* La page de démo « Café Atlas, Self-order QR » est retirée (Fable, 1er déc.
 * 2026) : une maquette à part, ses propres verts hors des jetons de marque,
 * des polices tirées de Google, qui rejouait ce que OrderPro.html?s=demo fait
 * déjà avec le vrai code (orderpro-demo.js : menu Café Atlas, commande
 * acceptée, prête, servie, rien n'est enregistré).
 *
 * Tenu ici : cafe-atlas-qr.html n'est plus qu'un renvoi vers
 * OrderPro.html?s=demo (les liens déjà envoyés aux prospects marchent
 * encore) ; il ne charge ni police distante ni script ; la démo cible charge
 * bien le module de démonstration. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const page = read('cafe-atlas-qr.html');
ok(page.split('\n').length < 40, 'cafe-atlas-qr.html is a short redirect, not a mock-up');
ok(/<meta http-equiv="refresh" content="0; url=OrderPro\.html\?s=demo">/.test(page), 'meta refresh to OrderPro.html?s=demo');
ok(/location\.replace\('OrderPro\.html\?s=demo'\)/.test(page), 'location.replace keeps the poster out of history');
ok(/<a href="OrderPro\.html\?s=demo">/.test(page), 'a plain link for a browser without refresh');
ok(/<meta name="robots" content="noindex/.test(page), 'still out of the index');
ok(!/fonts\.googleapis|fonts\.gstatic/.test(page), 'no remote fonts');
ok(!/<script[^>]+src=/.test(page), 'loads no script file');
ok(!/#fff\b|#ffffff\b/i.test(page), 'no pure white background');
ok(!/—/.test(page), 'no em dash');

const order = read('OrderPro.html');
ok(/data-lazy="demo" src="assets\/orderpro-demo\.js\?v=\d+"/.test(order), 'OrderPro.html carries the demo module the redirect relies on');
ok(/OrderPro\.html\?s=demo loads it/.test(read('assets/orderpro-demo.js')), 'orderpro-demo.js answers for ?s=demo');

console.log(`✓ cafe-atlas-poster-retired · ${n} checks`);
