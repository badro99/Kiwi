#!/usr/bin/env node
/* Les packs dans l'app serveur (Browse, 21 déc. 2026).
 *
 *   node tools/packs-serveur-test.mjs
 *
 * « Brunch it » à +50 MAD sur La Béné : le serveur coche le pack, puis choisit
 * une boisson chaude, une froide et un yaourt. Sans la case, ces questions
 * n'existent pas. Ce banc lit les vraies fonctions de l'app (lecture de la
 * carte, feuille d'options, toucher, ajout, lot envoyé) et rejoue le lot
 * contre le vrai juge du prix (functions/api/order/_guest-pricing.js) :
 *   1. un pack qui ne peut pas se finir (étape vidée, étape absente) ne se
 *      propose pas ; une formule n'en propose jamais ;
 *   2. cocher montre les étapes, décocher les cache et oublie leurs réponses ;
 *   3. « Ajouter » reste éteint tant qu'une étape attend ;
 *   4. le prix compte le pack une fois (+50), l'avis lit « Brunch it ·
 *      Cappuccino · Jus d'orange · Granola & Fruit » ;
 *   5. le lot envoyé est accepté par priceOrder, au même total que l'écran. */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import serveurSource from './serveur-source.cjs';
import { priceOrder } from '../functions/api/order/_guest-pricing.js';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));   // values from the vm realm
const eq = (a, b, msg) => { assert.deepEqual(plain(a), plain(b), msg); checks++; };

/* ── La carte publiée ─────────────────────────────────────────────────── */
const MENU = {
  cats: [{ id: 'cat_brunch', name: 'Brunch' }, { id: 'cat_drinks', name: 'Boissons' }],
  items: [
    { id: 'it_bene', name: 'La Béné', price: 70, catId: 'cat_brunch', avail: true, packs: ['p_brunch'] },
    { id: 'it_dolce', name: 'Dolce Vita', price: 65, catId: 'cat_brunch', avail: true, opts: ['g_eggs'], packs: ['p_brunch'] },
    { id: 'it_croissant', name: 'El Croissant', price: 40, catId: 'cat_brunch', avail: true, packs: ['p_sold', 'p_broken'] },
    { id: 'it_formule', name: 'Formule Brunch', price: 99, catId: 'cat_brunch', avail: true, packs: ['p_brunch'],
      formula: { slots: [{ id: 'sl_drink', label: 'Boisson', min: 1, max: 1, choices: [{ itemId: 'it_capp' }, { itemId: 'it_esp' }] }] } },
    { id: 'it_capp', name: 'Cappuccino', price: 18, catId: 'cat_drinks', avail: true },
    { id: 'it_esp', name: 'Espresso', price: 12, catId: 'cat_drinks', avail: true },
    { id: 'it_oj', name: "Jus d'orange", price: 20, catId: 'cat_drinks', avail: true },
    { id: 'it_gran', name: 'Granola & Fruit', price: 25, catId: 'cat_drinks', avail: true },
    { id: 'it_smoothie', name: 'Smoothie', price: 30, catId: 'cat_drinks', avail: false },
  ],
  opts: [
    { id: 'g_eggs', name: 'Œufs', kind: 'one', required: true, choices: [{ id: 'c_brouilles', name: 'Brouillés' }, { id: 'c_plat', name: 'Au plat', price: 3 }] },
    { id: 'p_brunch', name: 'Brunch it', pack: true, kind: 'one', required: false, price: 50, steps: ['s_hot', 's_cold', 's_yog'],
      choices: [{ id: 'c_brunch', name: 'Brunch it', price: 0 }] },
    { id: 's_hot', name: 'Boisson chaude', packOf: 'p_brunch', kind: 'one', required: true, min: 1,
      choices: [{ id: 'c_capp', name: 'Cappuccino', itemId: 'it_capp' }, { id: 'c_esp', name: 'Espresso', itemId: 'it_esp' }] },
    { id: 's_cold', name: 'Boisson froide', packOf: 'p_brunch', kind: 'one', required: true, min: 1,
      choices: [{ id: 'c_oj', name: "Jus d'orange", itemId: 'it_oj' }, { id: 'c_lim', name: 'Citronnade', price: 5 }, { id: 'c_smoo', name: 'Smoothie', itemId: 'it_smoothie' }] },
    { id: 's_yog', name: 'Yaourt', packOf: 'p_brunch', kind: 'one', required: true, min: 1,
      choices: [{ id: 'c_gran', name: 'Granola & Fruit', itemId: 'it_gran' }] },
    /* Un pack dont l'unique étape n'a plus que des articles épuisés. */
    { id: 'p_sold', name: 'Smoothie it', pack: true, kind: 'one', price: 30, steps: ['s_sold'], choices: [{ id: 'c_sold', name: 'Smoothie it' }] },
    { id: 's_sold', name: 'Smoothie', packOf: 'p_sold', kind: 'one', required: true, choices: [{ id: 'c_s', name: 'Smoothie', itemId: 'it_smoothie' }] },
    /* Un pack dont une étape a disparu de la bibliothèque. */
    { id: 'p_broken', name: 'Broken it', pack: true, kind: 'one', price: 20, steps: ['s_hot2', 's_gone'], choices: [{ id: 'c_broken', name: 'Broken it' }] },
    { id: 's_hot2', name: 'Boisson chaude', packOf: 'p_broken', kind: 'one', required: true, choices: [{ id: 'c_capp2', name: 'Cappuccino', itemId: 'it_capp' }] },
  ],
};

/* ── Un DOM minimal : la feuille se lit dans le HTML qu'elle écrit ────────── */
const unescape = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const classList = (el) => ({
  set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); },
  contains(c) { return this.set.has(c); }, toggle(c, on) { if (on === undefined ? !this.set.has(c) : on) this.set.add(c); else this.set.delete(c); return this.set.has(c); },
});
function sheetBody() {
  let html = '', pills = [], steps = [], confirm = null, sub = null;
  const parse = () => {
    pills = [...html.matchAll(/<button class="(opt-pill[^"]*)"([^>]*)>/g)].map((m) => {
      const attr = (n) => { const a = m[2].match(new RegExp(n + '="([^"]*)"')); return a ? unescape(a[1]) : undefined; };
      const el = { classList: classList(), dataset: { optGroup: attr('data-opt-group'), optVal: attr('data-opt-val') }, attrs: { 'aria-pressed': attr('aria-pressed') },
        setAttribute(k, v) { this.attrs[k] = v; }, closest(sel) { return sel === '.opt-pill' ? el : null; } };
      m[1].split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
      return el;
    });
    steps = [...html.matchAll(/<div class="opt-group ([^"]*)" data-pack-step-of="([^"]*)"( hidden)?>/g)].map((m) => {
      const el = { hidden: !!m[3], dataset: { packStepOf: unescape(m[2]) }, classList: classList() };
      m[1].split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
      return el;
    });
    const c = html.match(/<button class="td-btn primary" id="opt-confirm"( disabled)?>([^<]*)<\/button>/);
    confirm = c ? { disabled: !!c[1], textContent: unescape(c[2]), closest(sel) { return sel === '#opt-confirm' ? confirm : null; } } : null;
    const s = html.match(/<p class="modal-subtle">([^<]*)<\/p>/);
    sub = s ? { textContent: unescape(s[1]), offsetHeight: 0, style: {} } : null;
  };
  return {
    get innerHTML() { return html; }, set innerHTML(v) { html = v; parse(); },
    querySelectorAll(sel) { return sel === '.opt-pill' ? pills : sel === '.opt-group[data-pack-step-of]' ? steps : []; },
    querySelector(sel) { return sel === '#opt-confirm' ? confirm : sel === '.modal-subtle' ? sub : null; },
    get pills() { return pills; }, get steps() { return steps; }, get confirm() { return confirm; },
  };
}
const body = sheetBody();
const modal = { classList: classList(), listener: null, addEventListener(_t, fn) { this.listener = fn; } };
const toasts = [];

const ctx = vm.createContext({
  console, Intl, window: {}, SV_DEMO: false,
  document: {
    getElementById: (id) => (id === 'opt-modal-body' ? body : null),
    querySelector: (sel) => (sel === '#opt-modal-body .modal-subtle' ? body.querySelector('.modal-subtle') : null),
    querySelectorAll: () => [],
  },
  $: (sel) => (sel === '#opt-modal' ? modal : sel === '#opt-modal-body' ? body : null),
  employeeLanguage: 'fr',
  EMPLOYEE_TRANSLATIONS: { word: (_l, k) => ({ opt_required: 'Obligatoire', custom_note_optional: 'Optionnel', btn_add: 'Ajouter' }[k] || k) },
  toast: (m) => toasts.push(m),
  svStations: [], svFormulaItems: [], optionGroups: {}, itemOptions: {}, catLabels: { all: 'Tout' }, catOrder: ['all'],
  menuItems: [], activeCat: 'all', svCats: [], svPromos: [], optDraft: null, menuContextId: '4', tableOrders: { 4: [] },
  renderCatPills() {}, renderMenu() {}, renderCartBar() {}, markDirty() {},
  svWhenIdle: (_k, fn) => fn(), svSheetSig: () => null, svSheetsAfterCarte() {},
  newLineUid: () => 'ln-' + (++ctx.uidN), uidN: 0,
  svAddLine: (tableId, line) => { (ctx.tableOrders[tableId] = ctx.tableOrders[tableId] || []).push(line); },
  /* svSendOrderBatch : le lot s'écrit, puis la route n'est pas jointe (pas de boutique). */
  svReadPending: () => null, svWritePending: (_t, p) => { ctx.sent = p; }, svCourseAsk: () => undefined, svSlug: () => '',
});
vm.runInContext([
  serveurSource.core('    const madFormat', '    const fmtMADcents'),
  serveurSource.core('    const itemHasOptions', '    /* small inline sliders glyph'),
  serveurSource.core('    const esc = ', '    /* Ce que le serveur sait déjà'),
  serveurSource.functions(['svApplyCarte', 'optsFromSel', 'optsSummary', 'svPacks', 'svPackQuestions', 'svDishGroups', 'svPackTaken',
    'svPackStepsMissing', 'svPromoPrice', 'svPromoKey', 'openOptionsSheet', 'closeOptionsSheet', 'renderOptionsSheet', 'svPackCardHTML',
    'confirmOptions', 'addConfiguredLine', 'svOptSubtitle', 'svOptReserve', 'svOptSync', 'svPackSync', 'svPackStaleSteps', 'employeePick', 'svSendOrderBatch']),
  serveurSource.core("    $('#opt-modal').addEventListener('click'", '    /* ---------- Formule'),
  'this.read = (n) => eval(n); this.write = (n, v) => eval(n + " = v");',
].join('\n'), ctx);
const get = (n) => ctx.read(n);

ok(ctx.svApplyCarte(JSON.parse(JSON.stringify(MENU))), 'the published menu reaches the waiter app');
const items = get('menuItems'), groups = get('optionGroups'), attached = get('itemOptions');
const bene = items.find((m) => m.id === 'it_bene');
eq(bene.packs, ['p_brunch'], 'svApplyCarte keeps item.packs');
eq([groups.p_brunch.pack, groups.p_brunch.steps, groups.s_hot.packOf], [true, ['s_hot', 's_cold', 's_yog'], 'p_brunch'], 'the group fields pack / steps / packOf survive the mapping');
eq(groups.s_cold.vals.map((v) => v.n), ["Jus d'orange", 'Citronnade'], 'a sold-out step choice is hidden');

/* 1 · Un pack qui ne peut pas se finir ne se propose pas ; une formule n'en propose jamais. */
eq(attached.it_bene, ['p_brunch'], 'La Béné opens its sheet on the pack alone (steps wait for the tick)');
eq(attached.it_dolce, ['g_eggs', 'p_brunch'], 'options first, then packs');
eq(attached.it_croissant, undefined, 'a pack whose step is sold out, or whose step is missing, is never offered');
eq(attached.it_formule, undefined, 'a formula never offers packs');
eq(items.find((m) => m.id === 'it_formule').packs, [], 'formula items carry no packs');
ok(!('s_sold' in groups), 'the emptied step is out of the library');

/* 2 · La feuille. */
const tap = (val, group) => {
  const pill = body.pills.find((p) => p.dataset.optVal === val && (!group || p.dataset.optGroup === group));
  assert.ok(pill, 'pill ' + val);
  modal.listener({ target: pill });
};
const tapConfirm = () => { if (!body.confirm.disabled) modal.listener({ target: body.confirm }); };
const price = () => Number(body.confirm.textContent.split(' · ').pop().replace(/[^\d]/g, ''));
const shown = () => body.steps.filter((s) => !s.hidden).map((s) => s.dataset.packStepOf);

ctx.openOptionsSheet('it_bene');
ok(/data-pack="p_brunch"/.test(body.innerHTML) && /Brunch it · <span class="opt-pr">\+50 MAD<\/span>/.test(body.innerHTML), 'the pack card reads « Brunch it · +50 MAD »');
ok(!/\+0/.test(body.innerHTML), 'a price of 0 shows nothing');
eq(body.steps.length, 3, 'the three steps are laid out in advance');
eq(shown(), [], 'unticked: no step is visible');
ok(!body.confirm.disabled, 'unticked: « Ajouter » is on (the pack is optional)');
eq(price(), 70, 'unticked: the dish alone');

tap('Brunch it');
eq(shown(), ['p_brunch', 'p_brunch', 'p_brunch'], 'ticking reveals the steps');
ok(body.pills.find((p) => p.dataset.optVal === 'Brunch it').classList.contains('on'), 'the pack tile is ticked');
ok(body.confirm.disabled, 'required steps block « Ajouter »');
eq(price(), 120, 'the price includes the pack: 70 + 50');
tap('Cappuccino'); tap("Jus d'orange");
ok(body.confirm.disabled, 'two answers out of three: still blocked');
tapConfirm();
eq(get('tableOrders')[4].length, 0, 'a disabled « Ajouter » adds nothing');

/* Décocher oublie les réponses ; recocher repart de zéro. */
tap('Brunch it');
eq(shown(), [], 'unticking hides the steps');
eq([get('optDraft').sel.s_hot, get('optDraft').sel.s_cold], [null, null], 'unticking drops the step picks');
ok(!body.confirm.disabled && price() === 70, 'unticked again: the dish alone, « Ajouter » on');
eq(ctx.optsFromSel('it_bene', get('optDraft').sel), [], 'nothing of the pack would be sent');
tap('Brunch it');
ok(body.pills.filter((p) => p.dataset.optGroup !== 'p_brunch').every((p) => !p.classList.contains('on')), 're-ticked: every step starts empty');
tap('Cappuccino'); tap("Jus d'orange"); tap('Granola & Fruit');
ok(!body.confirm.disabled, 'every step answered: « Ajouter » lights up');
eq(price(), 120, '+50 once, step drinks are included');
tapConfirm();

const line = get('tableOrders')[4][0];
ok(line && line.price === 120 && line.basePrice === 70, 'the line is one dish line at 120');
eq(ctx.optsSummary(line.opts), "Brunch it · Cappuccino · Jus d'orange · Granola & Fruit", 'the line label');
ok(toasts.some((t) => t === "La Béné ajouté · Brunch it · Cappuccino · Jus d'orange · Granola & Fruit"), 'the toast reads the same label');
ok(!modal.classList.contains('is-open') && get('optDraft') === null, 'the sheet closes');

/* Options d'abord, puis le pack ; une étape payante compte. */
ctx.openOptionsSheet('it_dolce');
tap('Au plat'); tap('Brunch it'); tap('Espresso'); tap('Citronnade'); tap('Granola & Fruit');
eq(price(), 65 + 3 + 50 + 5, 'option + pack + priced step');
tapConfirm();
eq(ctx.optsSummary(get('tableOrders')[4][1].opts), 'Au plat · Brunch it · Espresso · Citronnade · Granola & Fruit', 'options first, then the pack and its steps');

/* Sans le pack : la Béné nue. */
ctx.openOptionsSheet('it_bene');
tapConfirm();
eq(get('tableOrders')[4][2].opts, [], 'no pack: nothing extra');

/* 5 · Le lot envoyé, rejugé par le serveur. */
await ctx.svSendOrderBatch('4');
const payload = ctx.sent.lines;
eq(payload[0].optionChoices, [{ group: 'p_brunch', label: 'Brunch it' }, { group: 's_hot', label: 'Cappuccino' }, { group: 's_cold', label: "Jus d'orange" }, { group: 's_yog', label: 'Granola & Fruit' }],
  'the structured picks: the pack choice, then one per step');
const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ data: JSON.stringify(MENU), updated_ts: 1 }) }) }) } };
const priced = await priceOrder(env, 'browse', JSON.parse(JSON.stringify(payload)), { now: Date.UTC(2026, 11, 21, 11) });
eq([priced.invalidOptions, priced.unavailable, priced.unknown], [[], [], []], 'priceOrder accepts every line');
eq(priced.lines.map((l) => l.unitPrice), [120, 123, 70], 'each line priced as the screen showed it');
const local = get('tableOrders')[4].reduce((s, l) => s + l.price * l.qty, 0);
eq(priced.total, local, 'the optimistic total equals the server total (' + local + ' MAD)');
eq(priced.lines[0].options, "Brunch it · Boisson chaude: Cappuccino · Boisson froide: Jus d'orange · Yaourt: Granola & Fruit", 'the kitchen label (packLabel)');

/* Une boisson du pack sans le pack : refusée, comme le serveur le veut. */
const stray = await priceOrder(env, 'browse', [{ id: 'it_bene', qty: 1, optionChoices: [{ group: 's_hot', label: 'Cappuccino' }] }], { now: 1 });
eq(stray.invalidOptions, ['La Béné'], 'a step without its pack is refused (the app never sends one)');

console.log(`✓ packs-serveur-test · ${checks} checks`);
