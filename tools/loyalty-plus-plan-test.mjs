#!/usr/bin/env node
/* Loyalty+ (scorecard 761, 2 Dec 2026): one sentence, one rule, one gate.
 *   - functions/api/_rules-plans.js: Loyalty+ comes with Plus and above; a shop
 *     with no plan on file keeps it (the venue limit's rule);
 *   - the Wallet card server reads the rule: an explicit Basic shop's card is
 *     off (no enrolment, no pass, no push), whatever its switch says;
 *   - the dashboard's Wallet section and the till's WhatsApp tab carry the same
 *     rule (shared copy) and show the upgrade instead of the feature;
 *   - the site and the plan picker say what Loyalty+ is, in every language. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { planOffers, PLAN_ORDER } from '../functions/api/_rules-plans.js';
import { loadMerchant } from '../functions/api/wallet/_merchant.js';
import { walletDb } from './wallet-d1-shim.mjs';

let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/* The rule */
ok(planOffers('plus', true, 'loyaltyPlus') && planOffers('pro', true, 'loyaltyPlus') && planOffers('ultra', true, 'loyaltyPlus') && planOffers('ultimate', true, 'loyaltyPlus'), 'Plus and above offer Loyalty+');
ok(!planOffers('basic', true, 'loyaltyPlus'), 'an explicit Basic does not');
ok(planOffers('basic', false, 'loyaltyPlus'), 'a Basic only inferred (no plan on file) keeps it');
ok(planOffers('', true, 'loyaltyPlus') && planOffers(null, true, 'loyaltyPlus') && planOffers('gold', true, 'loyaltyPlus'), 'no plan or an unknown one keeps it');
ok(planOffers(' BASIC ', true, 'loyaltyPlus') === false, 'the plan is read like config.js reads it (trimmed, lower case)');
ok(planOffers('basic', true, 'somethingElse'), 'an offer the rule does not know is not held back');
assert.deepEqual(PLAN_ORDER, ['basic', 'plus', 'pro', 'ultra', 'ultimate']); n++;

/* The Wallet server */
const { sql, DB } = walletDb();
const shop = (slug, plan) => {
  sql.prepare('INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?,?,?,1,1)').run(slug, 'wallet', JSON.stringify({ on: true, name: slug }));
  if (plan !== undefined) sql.prepare('INSERT INTO merchant_config (merchant, features, plan, updated_ts) VALUES (?, ?, ?, 1)').run(slug, '{}', plan);
};
shop('shop-basic', 'basic'); shop('shop-plus', 'plus'); shop('shop-pro', 'Pro'); shop('shop-none', null); shop('shop-noconfig', undefined);
ok((await loadMerchant(DB, 'shop-basic')).on === false, 'explicit Basic: the card is off');
ok((await loadMerchant(DB, 'shop-basic')).planHeld === true, 'and the reason is the plan, not the switch');
ok((await loadMerchant(DB, 'shop-plus')).on === true && (await loadMerchant(DB, 'shop-pro')).on === true, 'Plus and Pro: on');
ok((await loadMerchant(DB, 'shop-none')).on === true && (await loadMerchant(DB, 'shop-noconfig')).on === true, 'no plan on file: on');
ok((await loadMerchant(DB, 'shop-plus')).planHeld === false, 'nothing held back on Plus');

/* The browser copies */
const reg = JSON.parse(read('tools/shared-rules.json')).rules.find((r) => r.name === 'KiwiPlanRules');
ok(reg && reg.source === 'functions/api/_rules-plans.js', 'the rule is registered for copying');
for (const target of ['assets/wallet-dashboard.js', 'assets/clients-book/whatsapp-tab.js']) {
  ok(reg.targets.includes(target), target + ' gets the copy');
  const src = read(target);
  ok(/GENERATED SHARED KiwiPlanRules BEGIN/.test(src) && /KiwiPlanRules\.planOffers\(/.test(src), target + ' asks the rule');
}

/* The Wallet section: an explicit Basic sees the upgrade, not the switch */
function walletSection(cfg) {
  const made = [];
  const node = (tag) => { const n = { tag, children: [], attrs: {}, className: '', textContent: '', style: {}, classList: { add() {}, toggle() {} },
    appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
    addEventListener() {}, querySelector() { return null }, querySelectorAll() { return []; }, remove() {}, insertBefore(c) { this.children.push(c); return c; } };
    made.push(n); return n; };
  const ctx = { window: { addEventListener() {} }, document: { createElement: node, getElementById: () => null, head: node('head'), documentElement: { lang: 'fr', getAttribute: () => 'fr' }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] },
    MutationObserver: class { observe() {} }, setTimeout, fetch: async () => ({ ok: true, json: async () => ({}) }), localStorage: { getItem: () => null }, console };
  ctx.window.KiwiConfig = cfg; ctx.window.document = ctx.document; ctx.window.fetch = ctx.fetch;
  vm.runInNewContext(read('assets/wallet-dashboard.js'), ctx);
  return ctx.window.KiwiWalletDashboard;
}
const api = walletSection({ plan: 'basic', planExplicit: true });
ok(api && typeof api.held === 'function', 'the Wallet section says whether the plan holds the card back');
ok(api.held() === true, 'explicit Basic: held back');
ok(walletSection({ plan: 'plus', planExplicit: true }).held() === false, 'Plus: not held back');
ok(walletSection({ plan: 'basic', planExplicit: false }).held() === false, 'inferred Basic: not held back');
ok(/'upgrade-pro'/.test(read('assets/wallet-dashboard.js')), 'the upgrade opens the plan picker (interactive/handlers.js › upgrade-pro)');
ok(/heldTill/.test(read('assets/clients-book/whatsapp-tab.js')), 'the till tab says where the owner changes plan');

/* One sentence everywhere */
const landing = JSON.parse(read('content/landing-pricing.json'));
for (const [lang, L] of Object.entries(landing)) {
  const plus = (L.tiers || L.plans || []).find ? (L.tiers || L.plans).find((t) => t.signupPlan === 'plus') : null;
  const feats = plus ? plus.features : JSON.stringify(L);
  const line = (Array.isArray(feats) ? feats : []).find((f) => /Loyalty\+/.test(f)) || '';
  ok(/Wallet/.test(line) && /WhatsApp/.test(line), lang + ': Loyalty+ says Wallet and WhatsApp (' + line + ')');
}
const win = {}; vm.runInNewContext(read('assets/plan-catalog.js'), { window: win });
for (const lang of ['fr', 'en', 'ar']) {
  const line = win.KiwiPlanCatalog[lang].tiers.plus.feats.find((f) => /Loyalty\+/.test(f)) || '';
  ok(/Wallet/.test(line) && /WhatsApp/.test(line), 'plan picker ' + lang + ': ' + line);
}
console.log('✓ loyalty-plus-plan: ' + n + ' checks');
