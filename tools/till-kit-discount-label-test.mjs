#!/usr/bin/env node
/* The 2027 bill's discount line speaks the till language (rating 22: till#A0,
 * till#B0, i18n#A0, i18n#B0, skins#A0). tillKitDiscount used to build
 * « Remise » / « Remise 10 % » in French; the 2027 bill is shadow DOM, so the
 * French observer in caisse-lang.js never translated it. This suite runs the
 * real tillKitDiscount with the real kit string tables in fr, en and ar. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { declaration } from './js-declarations.cjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const FRAME = read('assets/caisse/till-frame.js');
let n = 0;
for (const lang of ['fr', 'en', 'ar']) {
  const ctx = vm.createContext({ console, Intl, globalThis: {} });
  ctx.self = ctx;
  for (const f of ['till.fr', 'till.en', 'till.ar']) vm.runInContext(read(`assets/kit/strings/${f}.js`), ctx);
  vm.runInContext(read('assets/kit/strings.js'), ctx);
  ctx.KiwiStrings.setLocale(lang);
  /* same shape as caisse-kitchen.js kkt: kit text with the bidi isolates removed */
  ctx.kkt = (k, a) => String(ctx.KiwiStrings.t(k, a)).replace(/[⁦-⁩]/g, '');
  ctx.globalThis.window = { KiwiCaisseLang: { tr: (s) => (lang === 'fr' ? s : '[' + lang + ']' + s) } };
  vm.runInContext(declaration(FRAME, 'tillKitDiscount') + '; globalThis.tkd = tillKitDiscount;', ctx);
  const pct = ctx.globalThis.tkd({ kind: 'pct', value: 10 }, 4.5);
  const flat = ctx.globalThis.tkd({ kind: 'amount', value: 5 }, 5);
  const want = { fr: ['Remise 10 %', 'Remise'], en: ['Discount 10 %', 'Discount'], ar: ['خصم 10 %', 'خصم'] }[lang];
  assert.equal(pct.label, want[0], lang + ': a percentage discount reads in the till language'); n++;
  assert.equal(flat.label, want[1], lang + ': an amount discount reads in the till language'); n++;
  if (lang !== 'fr') { assert.doesNotMatch(pct.label + flat.label, /Remise/, lang + ': no French « Remise » on the 2027 bill'); n++; }
  assert.equal(pct.amount, -4.5, 'the amount is the discount, negative'); n++;
  assert.equal(ctx.globalThis.tkd({ kind: 'pct', value: 10 }, 0), null, 'no discount line at 0'); n++;
  const reward = ctx.globalThis.tkd({ reward: { label: 'Café offert' } }, 15);
  assert.ok(reward.label.endsWith('Café offert'), 'a loyalty reward keeps its own label'); n++;
}
console.log(`✓ till-kit-discount-label: ${n} checks (2027 discount line in fr, en, ar)`);
