#!/usr/bin/env node
/* L'avis App Store (app/src/native-review.js) : dix clôtures sans écart, puis
 * une demande, puis plus rien pendant quatre mois. Un écart remet le compte à
 * zéro ; une démo, un navigateur ou une ancienne coque ne demandent jamais. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const code = fs.readFileSync(fileURLToPath(new URL('../app/src/native-review.js', import.meta.url)), 'utf8');
const DAY = 86400000;
let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n++; };

function device({ caps = { review: 1 }, real = true, full = false } = {}) {
  const store = new Map(), posted = [], heard = [], clock = { now: 1766300000000 };
  const page = {
    window: null, isFinite, Math, JSON,
    Date: { now: () => clock.now },
    setTimeout: (fn, ms) => { ok(ms >= 2000, 'la demande attend que la clôture soit affichée'); fn(); },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); store.set(k, v); } },
    document: { addEventListener: (type, fn) => { if (type === 'kiwi:till-closed') heard.push(fn); } },
  };
  page.window = { __kiwiHostCaps: caps, KiwiEnv: { isReal: () => real }, webkit: { messageHandlers: { kiwiShell: { postMessage: (m) => posted.push(m) } } } };
  vm.runInNewContext(code, page);
  const close = (detail = {}) => heard.forEach((fn) => fn({ detail: { slug: 'boutique', gapCents: 0, ...detail } }));
  return { posted, close, clock, heard, times: (k, d) => { for (let i = 0; i < k; i++) close(d); } };
}

const a = device();
a.times(9);
ok(a.posted.length === 0, 'neuf clôtures justes : rien encore');
a.close();
ok(a.posted.length === 1 && a.posted[0].review === 1 && Object.keys(a.posted[0]).length === 1, 'la dixième demande l’avis, une fois, sans aucune donnée');
a.times(40);
ok(a.posted.length === 1, 'pas de seconde demande dans les quatre mois');
a.clock.now += 121 * DAY;
a.close();
ok(a.posted.length === 2, 'quatre mois plus tard, elle peut revenir');

const b = device();
b.times(9); b.close({ gapCents: -2000 }); b.times(9);
ok(b.posted.length === 0, 'un écart de caisse remet le compte à zéro');
b.close({ gapCents: 500 });
ok(b.posted.length === 1, 'cinq dirhams d’écart : la ligne reste verte, comme sur la feuille de clôture');

const c = device();
c.times(30, { zIssue: true }); c.times(30, { gapCents: undefined }); c.times(30, { slug: '' });
ok(c.posted.length === 0, 'Z non sécurisé, écart inconnu ou caisse sans boutique : jamais');
const d = device({ real: false }); d.times(30);
ok(d.posted.length === 0, 'une démonstration ne demande rien');
ok(device({ caps: { sheet: 2, push: 1, scan: 1 } }).heard.length === 0, 'une coque plus ancienne : le fichier dort');
const f = device({ full: true }); f.times(30);
ok(f.posted.length === 0, 'stockage plein : mieux vaut ne pas demander que demander chaque soir');

const swift = fs.readFileSync(fileURLToPath(new URL('../app/ios/App/App/KiwiNativeShell.swift', import.meta.url)), 'utf8');
ok(swift.indexOf('body["review"] != nil') > 0 && swift.indexOf('body["review"] != nil') < swift.indexOf('model.accept(message.body)'), 'la coque traite la demande avant de lire un contexte d’écran');
console.log(`native-review-test: ${n} vérifications tenues`);
