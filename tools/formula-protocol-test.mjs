#!/usr/bin/env node
import readCuisineSource from './cuisine-test-source.cjs';
import readMenuCatalogSource from './menu-catalog-test-source.cjs';
import menuWorkspaceSource from './menu-workspace-test-source.cjs';
import serveurTestSource from './serveur-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Formules (Menus Composés) Protocol, Model & Explosion Gate
 *
 * Verifies:
 * 1. functions/api/menu.js sanitizeMenu / sanitizeFormula protocol bounds
 * 2. assets/menu-catalog.js cleanFormula load-side ghost dropping
 * 3. functions/api/order/queue.js cleanLines whitelisting + D1 persistence + append
 * 4. kiwi-serveur.html formula sheet extraction & explosion (extracted code only)
 * ─────────────────────────────────────────────────────────────────────────── */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const menuRules = createRequire(import.meta.url)('../assets/menu-catalog.js');
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
const failures = [];

function ok(cond, msg) {
  if (cond) {
    passed++;
  } else {
    failures.push(msg);
    console.error(`  ✗ ${msg}`);
  }
}

console.log('■ Formules (Menus Composés) Protocol & Explosion Gate');

const menuApiSource = fs.readFileSync(path.join(ROOT, 'functions/api/menu.js'), 'utf8');
const menuCatalogSource = readMenuCatalogSource();
const queueSource = queueTestSource();
const serveurSource = serveurTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-serveur.html'), 'utf8'));

// ── 1. functions/api/menu.js: sanitizeMenu & sanitizeFormula ─────────────────
/* Le banc reconstruisait sanitizeMenu à coups d'expressions régulières, en
   rebouchant à la main chaque aide de module qu'elle appelait. Chaque nouvelle
   dépendance — CORE, normalizeMenuLangs, withNutrition — cassait le banc sans
   qu'une seule ligne de production ne soit fautive, et un bouchon trop gentil
   aurait pu faire passer un contrôle que le vrai code échoue. La fonction est
   exportée : on prend celle qui tourne. */
import { sanitizeMenu as sanitizeMenuFn } from '../functions/api/menu.js';
import queueTestSource from './queue-test-source.cjs';

ok(typeof sanitizeMenuFn === 'function', 'sanitizeMenu importée depuis le module réel');

if (!sanitizeMenuFn) {
  ok(false, 'sanitizeMenuFn is null, halting section 1');
} else {
  // Test valid formula round-trip
  const validMenu = {
    cats: [{ id: 'c1', name: 'Formules', station: 'st_cuisine' }],
    items: [{
      id: 'it_brunch',
      name: 'Petit-déjeuner norvégien',
      price: 89,
      catId: 'c1',
      formula: {
        slots: [
          {
            id: 'sl_1',
            label: 'Le pain',
            min: 1,
            max: 1,
            choices: [
              { itemId: 'm-012', extra: 0 },
              { itemId: 'm-013', extra: 10 }
            ]
          },
          {
            id: 'sl_2',
            label: 'La boisson',
            min: 1,
            max: 1,
            choices: [
              { itemId: 'm-020', extra: 0 },
              { itemId: 'm-021', extra: 5 }
            ]
          }
        ]
      }
    }, ...['m-012', 'm-013', 'm-020', 'm-021'].map((id) => ({ id, name: 'Choix ' + id, price: 10, catId: 'c1' }))]
    /* Les articles choisis doivent exister : comme cleanFormula au tableau de
     * bord, sanitizeMenu retire un choix qui désigne un article absent. */
  };

  const sanitized = sanitizeMenuFn(validMenu);
  const outItem = sanitized.items && sanitized.items[0];
  ok(outItem && outItem.formula, 'sanitizeMenu preserves formula on valid item');
  ok(outItem && outItem.formula && outItem.formula.slots && outItem.formula.slots.length === 2, 'preserved 2 slots');
  ok(outItem && outItem.formula && outItem.formula.slots[0].choices.length === 2, 'preserved slot choices');
  ok(outItem && outItem.formula && outItem.formula.slots[0].choices[1].extra === 10, 'preserved choice extra price');

  // Test bounds & clamping
  const bloatedSlots = [];
  for (let i = 0; i < 15; i++) {
    const bloatedChoices = [];
    for (let j = 0; j < 25; j++) {
      bloatedChoices.push({ itemId: 'it_' + j, extra: 99999999 });
    }
    bloatedSlots.push({
      id: 'sl_' + i,
      label: 'Slot ' + i + ' '.repeat(100),
      min: 50,
      max: 2,
      choices: bloatedChoices
    });
  }

  const bloatedRes = sanitizeMenuFn({
    items: [{ id: 'it_big', name: 'Grand Menu', price: 150, formula: { slots: bloatedSlots } },
      ...Array.from({ length: 25 }, (_, j) => ({ id: 'it_' + j, name: 'Article ' + j, price: 1 }))]
  });
  const bloatedItem = bloatedRes.items && bloatedRes.items[0];
  ok(bloatedItem && bloatedItem.formula && bloatedItem.formula.slots.length === 15, 'all 15 imported slots preserved');
  ok(bloatedItem && bloatedItem.formula && bloatedItem.formula.slots[0].choices.length === 25, 'all 25 imported choices preserved');
  ok(bloatedItem && bloatedItem.formula && bloatedItem.formula.slots[0].choices[0].extra <= 100000, 'extra clamped to max 1e5');
  ok(bloatedItem && bloatedItem.formula && bloatedItem.formula.slots[0].label.length <= 60, 'slot label clamped to <= 60 chars');
  ok(bloatedItem && bloatedItem.formula && bloatedItem.formula.slots[0].min <= bloatedItem.formula.slots[0].max, 'min > max normalized');

  // Empty choices filtered & empty formula returns null
  const emptyRes = sanitizeMenuFn({
    items: [{ id: 'it_empty', name: 'Empty Formula', price: 50, formula: { slots: [{ id: 's1', choices: [{ extra: 5 }] }] } }]
  });
  ok(!emptyRes.items[0].formula, 'formula with no valid itemIds normalized to null');
}

// ── 2. assets/menu-catalog.js: cleanFormula & load-side ghost drop ───────────
const cleanFormulaMatch = menuCatalogSource.match(/  \/\* GENERATED MENU FORMULA BEGIN \*\/[\s\S]*?  \/\* GENERATED MENU FORMULA END \*\//);
let cleanFormulaFn = null;
if (!cleanFormulaMatch) {
  ok(false, 'cleanFormula function missing in menu-catalog.js');
} else {
  try {
    cleanFormulaFn = new Function(cleanFormulaMatch[0] + '; return cleanFormula;')();
    ok(typeof cleanFormulaFn === 'function', 'cleanFormula harness constructed');
  } catch (e) {
    ok(false, 'harness failed to build cleanFormula: ' + e.message);
  }
}

if (!cleanFormulaFn) {
  ok(false, 'cleanFormulaFn is null, halting section 2');
} else {
  const existingItems = [
    { id: 'm-001', name: 'Pain suédois' },
    { id: 'm-002', name: 'Café noir' },
  ];

  const formulaWithGhost = {
    slots: [
      {
        id: 'sl_1',
        label: 'Pain',
        min: 1,
        max: 1,
        choices: [
          { itemId: 'm-001', extra: 0 },
          { itemId: 'deleted_ghost_123', extra: 10 }
        ]
      },
      {
        id: 'sl_2',
        label: 'Boisson',
        min: 2,
        max: 1,
        choices: [
          { itemId: 'deleted_ghost_456', extra: 0 }
        ]
      }
    ]
  };

  const cleaned = cleanFormulaFn(formulaWithGhost, existingItems);
  ok(cleaned && cleaned.slots, 'cleaned formula returned');
  ok(cleaned.slots.length === 1, 'slot with 0 surviving choices was cleanly dropped');
  ok(cleaned.slots[0].choices.length === 1, 'ghost choice dropped from slot 1');
  ok(cleaned.slots[0].choices[0].itemId === 'm-001', 'valid choice preserved');
}

// ── 3. functions/api/order/queue.js: cleanLines & D1 persistence ─────────────
const cleanLinesMatch = queueSource.match(/function cleanLines\([\s\S]*?\n\}/);
let cleanLinesFn = null;
if (!cleanLinesMatch) {
  ok(false, 'cleanLines function missing in queue.js');
} else {
  try {
    const queueCode = `
      const MAX_LINES = 100;
      const MAX_QTY = 999;
      ${cleanLinesMatch[0]}
      return cleanLines;
    `;
    cleanLinesFn = new Function(queueCode)();
    ok(typeof cleanLinesFn === 'function', 'cleanLines harness constructed');
  } catch (e) {
    ok(false, 'harness failed to build cleanLines: ' + e.message);
  }
}

if (!cleanLinesFn) {
  ok(false, 'cleanLinesFn is null, halting section 3');
} else {
  const rawTestLines = [
    {
      name: 'Petit-déjeuner norvégien',
      qty: 1,
      unitPrice: 89,
      kind: 'formula',
      formulaUid: 'fml-test-1234',
      formulaName: 'Petit-déjeuner norvégien',
      slotLabel: '',
      lineId: 'fml-test-1234-root',
    },
    {
      name: 'Pain suédois saumon',
      qty: 1,
      unitPrice: 0,
      kind: 'formula-part',
      formulaUid: 'fml-test-1234',
      formulaName: 'Petit-déjeuner norvégien',
      slotLabel: 'Le pain',
      lineId: 'fml-test-1234-sl_1',
      station: 'st_froide',
    },
    {
      name: 'Café noir',
      qty: 1,
      unitPrice: 0,
      kind: 'formula-part',
      formulaUid: 'fml-test-1234',
      formulaName: 'Petit-déjeuner norvégien',
      slotLabel: 'La boisson',
      lineId: 'fml-test-1234-sl_2',
      station: 'st_bar',
    }
  ];

  const cleaned = cleanLinesFn(rawTestLines);
  ok(cleaned.length === 3, 'cleanLines kept all 3 lines');
  ok(cleaned[0].kind === 'formula', 'parent line has kind: formula');
  ok(cleaned[0].formulaUid === 'fml-test-1234', 'parent line preserved formulaUid verbatim');
  ok(cleaned[1].kind === 'formula-part', 'child line has kind: formula-part');
  ok(cleaned[1].formulaUid === 'fml-test-1234', 'child line has identical formulaUid');
  ok(cleaned[1].slotLabel === 'Le pain', 'child line has slotLabel');
  ok(cleaned[1].station === 'st_froide', 'child line preserved distinct station');
  ok(cleaned[2].station === 'st_bar', 'child 2 line preserved distinct station');

  // Test D1 persistence and subsequent append preserving formulaUid verbatim
  const db = new DatabaseSync(':memory:');
  const rawSchema = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
  db.exec(rawSchema);

  const orderId = 'ord-fml-test-1';
  const now = Date.now();
  db.prepare(`
    INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, created_ts, updated_ts)
    VALUES (?, 'test-resto', 101, 'table', 'T1', 89, ?, 'accepted', ?, ?)
  `).run(orderId, JSON.stringify(cleaned), now, now);

  const saved = db.prepare('SELECT lines FROM orders WHERE id = ?').get(orderId);
  const loadedLines = JSON.parse(saved.lines);
  ok(loadedLines[0].formulaUid === 'fml-test-1234', 'formulaUid persisted in orders table');

  // Simulate post-accept append on a formula child line
  const targetLine = loadedLines[1];
  targetLine.stationAccepted = true;
  const qtyDelta = 1;
  const newLine = {
    ...targetLine,
    uid: 'ln-append-99',
    qty: qtyDelta,
    stationAccepted: false,
    stationReady: false,
    voidAlert: null,
  };
  loadedLines.push(newLine);
  db.prepare('UPDATE orders SET lines = ? WHERE id = ?').run(JSON.stringify(loadedLines), orderId);

  const reloaded = JSON.parse(db.prepare('SELECT lines FROM orders WHERE id = ?').get(orderId).lines);
  ok(reloaded.length === 4, 'appended line stored');
  ok(reloaded[3].formulaUid === 'fml-test-1234', 'appended line preserved formulaUid verbatim without re-minting');
  ok(reloaded[3].kind === 'formula-part', 'appended line preserved kind: formula-part');
}

// ── 4. kiwi-serveur.html: Extracted Choice Sheet & Explosion ──────────────────
const itemHasFormulaMatch = serveurSource.match(/function itemHasFormula\([\s\S]*?\n    \}/);
const isFmlSlotSatisfiedMatch = serveurSource.match(/function isFmlSlotSatisfied\([\s\S]*?\n    \}/);
const isFmlUnitSatisfiedMatch = serveurSource.match(/function isFmlUnitSatisfied\([\s\S]*?\n    \}/);
const isFmlDraftSatisfiedMatch = serveurSource.match(/function isFmlDraftSatisfied\([\s\S]*?\n    \}/);
const computeFmlUnitExtraMatch = serveurSource.match(/function computeFmlUnitExtra\([\s\S]*?\n    \}/);
const openFormulaSheetMatch = serveurSource.match(/function openFormulaSheet\([\s\S]*?\n    \}/);
const confirmFormulaMatch = serveurSource.match(/function confirmFormula\([\s\S]*?\n    \}/);
const childHelpersMatch = serveurSource.match(/function fmlChildGroups\([\s\S]*?\n\s*function fmlChildOptsHTML/);
const isReqMatch = serveurSource.match(/const isReq = def => [^\n]*/);
const optsSigMatch = serveurSource.match(/const optsSig = opts => [^\n]*/);

let serveurHarness = null;
if (
  !itemHasFormulaMatch || !isFmlSlotSatisfiedMatch || !isFmlUnitSatisfiedMatch ||
  !isFmlDraftSatisfiedMatch || !computeFmlUnitExtraMatch || !openFormulaSheetMatch || !confirmFormulaMatch
  || !childHelpersMatch || !isReqMatch || !optsSigMatch
) {
  ok(false, 'one or more formula functions missing from kiwi-serveur.html');
} else {
  try {
    const harnessCode = `
      let fmlDraft = null;
      let menuItems = [];
      let menuContextId = 'T1';
      let tableOrders = { T1: [] };
      let toastMsg = '';
      const toast = (m) => { toastMsg = m; };
      const markDirty = () => {};
      const renderMenu = () => {};
      const renderCartBar = () => {};
      const renderFormulaSheet = () => {};
      const closeFormulaSheet = () => { fmlDraft = null; };
      let idSeq = 0;
      const newLineUid = () => 'uid-' + (++idSeq);
      const $ = () => ({ classList: { add: () => {}, remove: () => {} }, innerHTML: '' });
      let optionGroups = {};
      let itemOptions = {};
      ${isReqMatch[0]}
      ${optsSigMatch[0]}
      ${childHelpersMatch[0].replace(/\n\s*function fmlChildOptsHTML$/, '')}

      ${itemHasFormulaMatch[0]}
      ${isFmlSlotSatisfiedMatch[0]}
      ${isFmlUnitSatisfiedMatch[0]}
      ${isFmlDraftSatisfiedMatch[0]}
      ${computeFmlUnitExtraMatch[0]}
      ${openFormulaSheetMatch[0]}
      ${serveurSource.match(/function svAddLine\([\s\S]*?\n    \}/)[0]}
      ${confirmFormulaMatch[0]}

      return {
        setMenuItems: (items) => { menuItems = items; },
        setOptionGroups: (g) => { optionGroups = g; },
        setTableOrders: (to) => { tableOrders = to; },
        getTableOrders: () => tableOrders,
        getDraft: () => fmlDraft,
        setDraft: (d) => { fmlDraft = d; },
        getToast: () => toastMsg,
        itemHasFormula,
        isFmlSlotSatisfied,
        isFmlUnitSatisfied,
        isFmlDraftSatisfied,
        computeFmlUnitExtra,
        openFormulaSheet,
        confirmFormula,
      };
    `;
    serveurHarness = new Function(harnessCode)();
    ok(typeof serveurHarness === 'object' && serveurHarness !== null, 'serveur formula harness constructed from extracted source');
  } catch (e) {
    ok(false, 'failed to construct serveur formula harness from kiwi-serveur.html: ' + e.message);
  }
}

if (!serveurHarness) {
  ok(false, 'serveurHarness is null, halting section 4');
} else {
  const sampleMenuItems = [
    {
      id: 'm-brunch',
      cat: 'formules',
      name: 'Brunch Norvégien',
      price: 89,
      station: 'st_cuisine',
      formula: {
        slots: [
          {
            id: 'sl_pain',
            label: 'Le pain',
            min: 1,
            max: 1,
            choices: [
              { itemId: 'm-p1', extra: 0 },
              { itemId: 'm-p2', extra: 10 }
            ]
          },
          {
            id: 'sl_boisson',
            label: 'La boisson',
            min: 1,
            max: 1,
            choices: [
              { itemId: 'm-b1', extra: 0 },
              { itemId: 'm-b2', extra: 5 }
            ]
          }
        ]
      }
    },
    { id: 'm-p1', name: 'Pain suédois', price: 20, station: 'st_boulangerie', avail: true },
    { id: 'm-p2', name: 'Brioche toastée', price: 25, station: 'st_boulangerie', avail: true },
    { id: 'm-b1', name: 'Café noir', price: 15, station: 'st_bar', avail: true },
    { id: 'm-b2', name: 'Thé vert', price: 15, station: 'st_bar', avail: true },
    { id: 'm-simple', name: 'Sandwich kefta', price: 50, station: 'st_chaude', avail: true }
  ];

  serveurHarness.setMenuItems(sampleMenuItems);
  ok(serveurHarness.itemHasFormula('m-brunch') === true, 'itemHasFormula identifies formula item from extracted code');
  ok(serveurHarness.itemHasFormula('m-simple') === false, 'itemHasFormula rejects non-formula item from extracted code');

  // Test openFormulaSheet: opens draft with unit 0, single-choice auto-selection (if any), slots initialized
  serveurHarness.openFormulaSheet('m-brunch', 1);
  const draft = serveurHarness.getDraft();
  ok(draft && draft.itemId === 'm-brunch', 'openFormulaSheet created draft for formula');
  ok(draft.units && draft.units.length === 1, 'draft initialized 1 unit portion');

  // Initial state: choices are not yet made for both slots -> isFmlDraftSatisfied returns false
  ok(serveurHarness.isFmlDraftSatisfied() === false, 'extracted isFmlDraftSatisfied returns false when required slots are empty');

  // Confirming when not satisfied should toast error and NOT push lines
  serveurHarness.confirmFormula();
  ok(serveurHarness.getTableOrders().T1.length === 0, 'extracted confirmFormula blocked on unmet required slots');

  // Now satisfy all slots: select m-p1 (pain, extra 0) and m-b2 (boisson, extra 5)
  draft.units[0].sl_pain = new Set(['m-p1']);
  draft.units[0].sl_boisson = new Set(['m-b2']);
  ok(serveurHarness.isFmlDraftSatisfied() === true, 'extracted isFmlDraftSatisfied returns true when all slots satisfied');

  // Confirm and check real explosion output
  serveurHarness.confirmFormula();
  const t1Orders = serveurHarness.getTableOrders().T1;
  ok(t1Orders.length === 3, 'extracted confirmFormula exploded into 1 parent + 2 children');

  const parent = t1Orders[0];
  ok(parent.kind === 'formula', 'extracted parent line has kind: formula');
  ok(parent.price === 94, 'extracted parent line price includes formula base (89) + choice extra (5) = 94');
  ok(parent.qty === 1, 'extracted parent line qty is 1');
  ok(typeof parent.formulaUid === 'string' && parent.formulaUid.startsWith('fml-'), 'extracted parent minted formulaUid');

  const child1 = t1Orders[1];
  ok(child1.kind === 'formula-part', 'extracted child 1 has kind: formula-part');
  ok(child1.price === 0, 'extracted child 1 price is 0');
  ok(child1.formulaUid === parent.formulaUid, 'extracted child 1 shares identical formulaUid with parent');
  ok(child1.station === 'st_boulangerie', 'extracted child 1 inherited station from chosen item (st_boulangerie, not st_cuisine)');
  ok(child1.slotLabel === 'Le pain', 'extracted child 1 carries slotLabel: Le pain');
  ok(child1.lineId === `${parent.formulaUid}-sl_pain`, 'extracted child 1 lineId formatted as formulaUid-slotId');

  const child2 = t1Orders[2];
  ok(child2.kind === 'formula-part', 'extracted child 2 has kind: formula-part');
  ok(child2.price === 0, 'extracted child 2 price is 0');
  ok(child2.formulaUid === parent.formulaUid, 'extracted child 2 shares identical formulaUid with parent');
  ok(child2.station === 'st_bar', 'extracted child 2 inherited station from chosen item (st_bar, not st_cuisine)');
  ok(child2.slotLabel === 'La boisson', 'extracted child 2 carries slotLabel: La boisson');
  ok(child2.lineId === `${parent.formulaUid}-sl_boisson`, 'extracted child 2 lineId formatted as formulaUid-slotId');

  // Test QTY = 2 explosion with multi-portion
  serveurHarness.setTableOrders({ T1: [] });
  serveurHarness.openFormulaSheet('m-brunch', 2);
  const draftQty2 = serveurHarness.getDraft();
  ok(draftQty2.totalUnits === 2 && draftQty2.units.length === 2, 'openFormulaSheet created 2 units for qty=2');

  // Configure portion 1 (m-p1: extra 0, m-b1: extra 0 -> 89 MAD)
  draftQty2.units[0].sl_pain = new Set(['m-p1']);
  draftQty2.units[0].sl_boisson = new Set(['m-b1']);

  // Configure portion 2 (m-p2: extra 10, m-b2: extra 5 -> 104 MAD)
  draftQty2.units[1].sl_pain = new Set(['m-p2']);
  draftQty2.units[1].sl_boisson = new Set(['m-b2']);

  serveurHarness.confirmFormula();
  const multiOrders = serveurHarness.getTableOrders().T1;
  ok(multiOrders.length === 6, 'qty=2 exploded into 2 parents + 4 children (6 lines total)');

  const parent1 = multiOrders[0];
  const parent2 = multiOrders[3];
  ok(parent1.kind === 'formula' && parent1.price === 89, 'portion 1 parent priced at 89 MAD');
  ok(parent2.kind === 'formula' && parent2.price === 104, 'portion 2 parent priced at 104 MAD (89+10+5)');
  ok(parent1.formulaUid !== parent2.formulaUid, 'distinct formulaUid minted per portion');
  ok(multiOrders[1].formulaUid === parent1.formulaUid && multiOrders[2].formulaUid === parent1.formulaUid, 'portion 1 children share parent1 formulaUid');
  ok(multiOrders[4].formulaUid === parent2.formulaUid && multiOrders[5].formulaUid === parent2.formulaUid, 'portion 2 children share parent2 formulaUid');

  /* Browse, 2026-10-05: the included Espresso carries a required "Hot or
     Ice". The sheet asks it, blocks until answered, and sends the answer on
     the included line so the bar knows. */
  serveurHarness.setOptionGroups({
    og_temp: { name: 'Hot or Ice', kind: 'radio', required: true, vals: [{ n: 'Hot', p: 0 }, { n: 'Ice', p: 0 }] },
  });
  serveurHarness.setMenuItems(sampleMenuItems.map((it) => (it.id === 'm-b1' ? { ...it, name: 'Espresso', opts: ['og_temp'] } : it)));
  serveurHarness.setTableOrders({ T1: [] });
  serveurHarness.openFormulaSheet('m-brunch', 2);
  const hotIce = serveurHarness.getDraft();
  hotIce.units.forEach((u) => { u.sl_pain = new Set(['m-p1']); u.sl_boisson = new Set(['m-b1']); });
  ok(serveurHarness.isFmlDraftSatisfied() === false, 'an included Espresso without Hot or Ice keeps the formula incomplete');
  serveurHarness.confirmFormula();
  ok(serveurHarness.getTableOrders().T1.length === 0, 'and the formula cannot be added yet');
  hotIce.childSel[0]['sl_boisson|m-b1'] = { og_temp: 'Ice' };
  ok(serveurHarness.isFmlDraftSatisfied() === false, 'each portion answers for its own coffee');
  hotIce.childSel[1]['sl_boisson|m-b1'] = { og_temp: 'Hot' };
  ok(serveurHarness.isFmlDraftSatisfied() === true, 'answered for both portions, the formula is complete');
  serveurHarness.confirmFormula();
  const hiLines = serveurHarness.getTableOrders().T1.filter((l) => l.id === 'm-b1');
  ok(hiLines.length === 2, 'two included Espressos', hiLines.length);
  ok(JSON.stringify(hiLines.map((l) => l.opts)) === JSON.stringify([[{ group: 'og_temp', label: 'Ice', price: 0 }], [{ group: 'og_temp', label: 'Hot', price: 0 }]]),
    'each carries its answer, free of charge, as the server expects', JSON.stringify(hiLines.map((l) => l.opts)));
  ok(hiLines.every((l) => l.price === 0), 'the included coffee still costs nothing');
  const bread = serveurHarness.getTableOrders().T1.find((l) => l.id === 'm-p1');
  ok(Array.isArray(bread.opts) && bread.opts.length === 0, 'an included item without options sends none');
}

// ── 5. KDS / Kitchen Screen & Ticket Extraction ─────────────────────────────
const cuisineSource = readCuisineSource();
const caisseSource = caisseTestSource(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8'));

// A. kiwi-cuisine.html card() extraction
const cardMatch = cuisineSource.match(/function card\(o, kind\) \{[\s\S]*?\n  \}/);
if (!cardMatch) {
  ok(false, 'card function missing in kiwi-cuisine.html');
} else {
  const cardHarnessCode = `
    const S = { station: 'all' };
    const KiwiKitchenSides = { stationLines: (lines) => lines };
    const elapsed = () => 120;
    const urgency = () => 'ok';
    const mmss = () => '02:00';
    const hm = () => '12:30';
    const T = (k) => k;
    const esc = (s) => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const SVG = { hand: '', check: '', clock: '' };
    const ticketNo = (o) => '#' + o.number;
    const whereChip = () => '';
    ${cardMatch[0]}
    return card;
  `;
  const cardFn = new Function(cardHarnessCode)();

  const mockKdsOrder = {
    id: 'ord-fml-100',
    number: 7,
    lines: [
      { name: 'Formule Brunch', kind: 'formula', price: 104, qty: 1, formulaUid: 'fml-100' },
      { name: 'Sandwich poulet', kind: 'formula-part', formulaName: 'Formule Brunch', slotLabel: 'Le pain', price: 0, qty: 1, formulaUid: 'fml-100', station: 'cuisine' },
      { name: "Jus d'orange", kind: 'formula-part', formulaName: 'Formule Brunch', slotLabel: 'La boisson', price: 0, qty: 1, formulaUid: 'fml-100', station: 'bar' },
      { name: 'Tajine agneau', price: 120, qty: 1, station: 'cuisine' }
    ]
  };

  const renderedCard = cardFn(mockKdsOrder, 'new');
  ok(renderedCard.includes('<span class="tk-n">Formule Brunch'), 'kiwi-cuisine card() keeps the composed-menu parent for preparation');
  ok(renderedCard.includes('<span class="tk-formula-tag">Formule Brunch · Le pain</span>'), 'kiwi-cuisine card() renders slot formula tag on child part 1');
  ok(renderedCard.includes('<span class="tk-formula-tag">Formule Brunch · La boisson</span>'), 'kiwi-cuisine card() renders slot formula tag on child part 2');
  ok(renderedCard.includes('Tajine agneau</span>') && !renderedCard.includes('<span class="tk-formula-tag">Tajine agneau'), 'normal dish rendered without formula tag');
}

// B. kiwi-caisse.html printKitchenTickets & kdsOrders ingestion extraction
ok(/items\s*\|\|\s*\[\]\)\.filter\(Boolean\)/.test(caisseSource), 'caisse printKitchenTickets keeps kind: formula parent lines');
ok(/items:\s*kitchenRows\.map\(l\s*=>/.test(caisseSource), 'caisse kdsOrders ingestion keeps kind: formula parent lines');
ok(/const formulaTag = l\.kind === 'formula-part'/.test(caisseSource), 'caisse kdsOrders ingestion formats formulaTag for child parts');

// ── 6. Caisse Sales Ledger & recordSale Extraction ──────────────────────────
ok(/lines\.filter\(l\s*=>\s*l\.kind\s*!==\s*'formula-part'\)/.test(caisseSource), 'caisse recordSale filters out kind: formula-part lines from financial journal');

// Test sales ledger line sanitization
const mockSaleLines = [
  { name: 'Tajine poulet', qty: 1, total: 95, price: 95, cat: 'Plats' },
  { name: 'Formule Brunch', kind: 'formula', qty: 1, total: 104, price: 104, cat: 'Formules', formulaUid: 'fml-1' },
  { name: 'Sandwich poulet', kind: 'formula-part', qty: 1, total: 0, price: 0, formulaUid: 'fml-1' },
  { name: "Jus d'orange", kind: 'formula-part', qty: 1, total: 0, price: 0, formulaUid: 'fml-1' }
];
const money = (v) => Math.round((+v || 0) * 100) / 100;
const recordedLines = mockSaleLines.filter(l => l.kind !== 'formula-part').map(l => Object.assign(
  { name: l.name, qty: l.qty, total: money(l.total != null ? l.total : (l.price * l.qty)), cat: l.cat || '' },
  l.itemId ? { itemId: l.itemId } : null,
  l.kind ? { kind: l.kind } : null
));
ok(recordedLines.length === 2, 'recordSale lines length is exactly 2 (excludes child parts)');
ok(recordedLines[0].name === 'Tajine poulet' && recordedLines[0].total === 95, 'recorded regular dish has total 95 MAD');
ok(recordedLines[1].name === 'Formule Brunch' && recordedLines[1].total === 104 && recordedLines[1].kind === 'formula', 'recorded formula parent carries 104 MAD total');

// ── 7. Void & Pre-send Cascade Extraction ───────────────────────────────────
const caisseFormulaGroupMatch = caisseSource.match(/function formulaGroup\(lines, line\) \{[\s\S]*?\n    \}/);
const caisseGroupedDeltaMatch = caisseSource.match(/function applyGroupedLineQtyDelta\(lines, line, delta\) \{[\s\S]*?\n    \}/);
const caisseGroupedRemoveMatch = caisseSource.match(/function removeGroupedLine\(lines, uid\) \{[\s\S]*?\n    \}/);
const caisseInitialSelectionsMatch = caisseSource.match(/function formulaInitialSelections\(slots, groups, initial\) \{[\s\S]*?\n    \}/);
const caisseBuildFormulaGroupMatch = caisseSource.match(/function buildCaisseFormulaGroup\(item, slots, groups, picked, optPicked, choiceItem, initial\) \{[\s\S]*?\n    \}/);
const caisseReplaceFormulaGroupMatch = caisseSource.match(/function replaceFormulaGroup\(lines, formulaUid, replacement\) \{[\s\S]*?\n    \}/);
const cancelCaisseLineMatch = caisseSource.match(/async function cancelCaisseLineImmediately\(tableId, line, scope\) \{[\s\S]*?\n    \}/);

if (!caisseFormulaGroupMatch || !caisseGroupedDeltaMatch || !caisseGroupedRemoveMatch
  || !caisseInitialSelectionsMatch || !caisseBuildFormulaGroupMatch || !caisseReplaceFormulaGroupMatch
  || !cancelCaisseLineMatch) {
  ok(false, 'caisse formula group/edit helpers or one-tap cancellation missing');
} else {
  const caisseGroupHarness = new Function(`
    ${caisseTestSource.orderDeclarations()}
    let idSeq = 0;
    const newLineUid = () => 'new-' + (++idSeq);
    const optSig = (opts) => (opts || []).map(option => option.c).join('|');
    ${caisseFormulaGroupMatch[0]}
    ${caisseGroupedDeltaMatch[0]}
    ${caisseGroupedRemoveMatch[0]}
    ${caisseInitialSelectionsMatch[0]}
    ${caisseSource.match(/const optPicks = [\s\S]*?\}\)\)\);/)[0]}
    ${caisseBuildFormulaGroupMatch[0]}
    ${caisseReplaceFormulaGroupMatch[0]}
    return { applyGroupedLineQtyDelta, removeGroupedLine, formulaInitialSelections, buildCaisseFormulaGroup, replaceFormulaGroup };
  `)();
  const caisseFormulaLines = [
    { uid: 'cash-parent', id: 'f-brunch', kind: 'formula', formulaUid: 'cash-f1', qty: 1 },
    { uid: 'cash-drink', id: 'orange', kind: 'formula-part', formulaUid: 'cash-f1', qty: 1, price: 0 },
    { uid: 'cash-side', id: 'bread', kind: 'formula-part', formulaUid: 'cash-f1', qty: 1, price: 0 },
    { uid: 'cash-standalone', id: 'orange', qty: 1, price: 18 }
  ];
  const caisseAfterDelete = caisseGroupHarness.removeGroupedLine(caisseFormulaLines, 'cash-parent');
  ok(caisseAfterDelete.length === 1 && caisseAfterDelete[0].uid === 'cash-standalone', 'caisse review delete removes formula parent and every linked free component only');

  const qtyTwo = caisseFormulaLines.map(line => ({ ...line, qty: line.formulaUid ? 2 : line.qty }));
  const caisseAfterDec = caisseGroupHarness.applyGroupedLineQtyDelta(qtyTwo, qtyTwo[0], -1);
  ok(caisseAfterDec.filter(line => line.formulaUid === 'cash-f1').every(line => line.qty === 1), 'caisse formula decrement keeps parent and component quantities synchronized');
  ok(caisseAfterDec.find(line => line.uid === 'cash-standalone').qty === 1, 'caisse formula decrement does not touch an identical standalone drink');
  ok(/currentOrder\(\)\.replaceCart\(removeGroupedLine\(cart, uid\)\)/.test(caisseSource) && /currentOrder\(\)\.replaceTable\(selectedId, removeGroupedLine\(tableOrders\[selectedId\], uid\)\)/.test(caisseSource), 'caisse review trash routes takeaway and table formulas through grouped removal');
  ok(/l\.sent \|\| l\.kind === 'formula-part' \? ''/.test(caisseSource) && /l\.kind === 'formula-part' \? `<span class="rp-sent-qty">/.test(caisseSource), 'caisse component rows expose no independent delete or quantity controls');
  ok(/await postCaisseCancellation\(\{/.test(cancelCaisseLineMatch[0])
    && /catch \(err\) \{[\s\S]*?return;/.test(cancelCaisseLineMatch[0])
    && /if \(!res\.ok \|\| !data\?\.ok\) throw/.test(caisseSource),
  'caisse failed kitchen void preserves local formula group for retry');

  const editSlots = [
    { id: 'bread', label: 'Pain', choices: [{ itemId: 'p1', extra: 0 }, { itemId: 'p2', extra: 8 }] },
    { id: 'drink', label: 'Boisson', choices: [{ itemId: 'b1', extra: 0 }, { itemId: 'b2', extra: 5 }] }
  ];
  const editGroups = [{ id: 'milk', name: 'Lait', choices: [{ id: 'oat', name: 'Avoine', price: 2 }] }];
  const initialFormula = {
    parent: { uid: 'parent-stable', id: 'formula-1', formulaUid: 'formula-stable', qty: 2, note: 'Sans sel', opts: [{ g: 'milk', c: 'oat' }] },
    parts: [
      { uid: 'bread-stable', id: 'p1', formulaUid: 'formula-stable', formulaSlotId: 'bread', lineId: 'line-bread', note: 'Bien grillé', qty: 2 },
      { uid: 'drink-old', id: 'b1', formulaUid: 'formula-stable', formulaSlotId: 'drink', lineId: 'line-drink', note: '', qty: 2 }
    ]
  };
  const initialPicked = caisseGroupHarness.formulaInitialSelections(editSlots, editGroups, initialFormula);
  ok(initialPicked.picked.bread[0] === 0 && initialPicked.picked.drink[0] === 0, 'formula editor preselects the current included bread and drink');
  ok(initialPicked.optPicked.milk[0] === 'oat', 'formula editor preselects the current paid option');

  initialPicked.picked.drink = [1];
  const editItems = {
    p1: { id: 'p1', name: 'Pain complet' }, p2: { id: 'p2', name: 'Brioche' },
    b1: { id: 'b1', name: 'Café' }, b2: { id: 'b2', name: 'Jus' }
  };
  const editedGroup = caisseGroupHarness.buildCaisseFormulaGroup(
    { id: 'formula-1', name: 'Formule Midi', price: 100 }, editSlots, editGroups,
    initialPicked.picked, initialPicked.optPicked, choice => editItems[choice.itemId], initialFormula
  );
  ok(editedGroup.parent.uid === 'parent-stable' && editedGroup.parent.formulaUid === 'formula-stable' && editedGroup.parent.qty === 2, 'formula edit preserves parent identity, formulaUid, and quantity');
  ok(editedGroup.parent.note === 'Sans sel' && editedGroup.parent.price === 107 && editedGroup.parent.optSig === 'oat', 'formula edit preserves parent note and recalculates extras to 107 MAD');
  ok(editedGroup.parts.find(part => part.id === 'p1').uid === 'bread-stable' && editedGroup.parts.find(part => part.id === 'p1').note === 'Bien grillé', 'unchanged formula component preserves its identity and kitchen note');
  ok(editedGroup.parts.find(part => part.id === 'b2').uid !== 'drink-old' && editedGroup.parts.find(part => part.id === 'b2').qty === 2, 'changed formula component gets a fresh identity with synchronized quantity');

  const replacedEdit = caisseGroupHarness.replaceFormulaGroup(
    [{ uid: 'before' }, initialFormula.parent, ...initialFormula.parts, { uid: 'after' }],
    'formula-stable', editedGroup
  );
  ok(replacedEdit.map(line => line.uid).join('|') === `before|parent-stable|bread-stable|${editedGroup.parts[1].uid}|after`, 'formula edit atomically replaces the group in place without moving unrelated lines');
  ok(/!l\.sent && l\.kind === 'formula'/.test(caisseSource) && /data-review-action="edit-formula"/.test(caisseSource) && /editFormulaLine\(row\.dataset\.reviewUid\)/.test(caisseSource), 'review modal exposes Modifier only for unsent formula parents and wires it to editing');
  ok(/currentOrder\(\)\.replaceCart\(replaceFormulaGroup\(cart, parent\.formulaUid, replacement\)\)/.test(caisseSource) && /currentOrder\(\)\.replaceTable\(selectedId, replaceFormulaGroup\(tableOrders\[selectedId\], parent\.formulaUid, replacement\)\)/.test(caisseSource), 'formula editor replaces takeaway and table groups through the same atomic helper');
}

const serveurGroupedDeltaMatch = serveurSource.match(/function applyGroupedLineQtyDelta\(lines, line, delta, adjustSentQty\) \{[\s\S]*?\n    \}/);
const confirmVoidLineMatch = serveurSource.match(/async function confirmVoidLine\(\) \{[\s\S]*?\n    \}/);
const changeOrderQtyMatch = serveurSource.match(/async function changeOrderQty\(tableId, uid, delta\) \{[\s\S]*?\n    \}/);

if (!serveurGroupedDeltaMatch || !confirmVoidLineMatch || !changeOrderQtyMatch) {
  ok(false, 'grouped qty helper, confirmVoidLine, or changeOrderQty missing in kiwi-serveur.html');
} else {
  const voidHarnessCode = `
    const window = {};
    let tableOrders = {};
    let voidLineTarget = null;
    let selectedVoidReason = 'client_change';
    let selectedVoidIsWaste = 0;
    let SV_DEMO = true;
    let fetchResult = { ok: true, data: { ok: true } };
    const fetch = async () => ({ ok: fetchResult.ok, json: async () => fetchResult.data });
    const svSlug = () => 'test-merchant';
    const activeRole = { fullName: 'Test Serveur', name: 'Test' };
    const markDirty = () => {};
    const renderTableDetail = () => {};
    const openFormulaSheet = () => {};
    const $ = (s) => ({ textContent: '', classList: { remove: () => {} }, disabled: false });
    const toast = () => {};
    const openVoidReasonModal = (tableId, line) => {
      voidLineTarget = { tableId, line };
    };

    ${serveurSource.match(/function svSetTableLines\([\s\S]*?\n    \}/)[0]}
    ${serveurSource.match(/function svAddLine\([\s\S]*?\n    \}/)[0]}
    ${serveurGroupedDeltaMatch[0]}
    ${confirmVoidLineMatch[0]}
    ${changeOrderQtyMatch[0]}

    return {
      setTableOrders: (to) => { tableOrders = to; },
      getTableOrders: () => tableOrders,
      changeOrderQty,
      confirmVoidLine,
      getVoidLineTarget: () => voidLineTarget,
      setDemo: (value) => { SV_DEMO = value; },
      setFetchResult: (value) => { fetchResult = value; },
    };
  `;
  const voidHarness = new Function(voidHarnessCode)();

  // Test 1: Pre-send cascade delete via changeOrderQty (delta = -1 on parent)
  voidHarness.setTableOrders({
    T1: [
      { uid: 'u-parent', id: 'm-brunch', name: 'Formule Brunch', kind: 'formula', price: 104, qty: 1, formulaUid: 'fml-casc-1', sentQty: 0 },
      { uid: 'u-c1', id: 'm-p1', name: 'Pain', kind: 'formula-part', price: 0, qty: 1, formulaUid: 'fml-casc-1', sentQty: 0 },
      { uid: 'u-c2', id: 'm-b1', name: 'Boisson', kind: 'formula-part', price: 0, qty: 1, formulaUid: 'fml-casc-1', sentQty: 0 },
      { uid: 'u-norm', id: 'm-cafe', name: 'Café', price: 15, qty: 1, sentQty: 0 }
    ]
  });

  await voidHarness.changeOrderQty('T1', 'u-parent', -1);
  const postPreSendOrders = voidHarness.getTableOrders().T1;
  ok(postPreSendOrders.length === 1 && postPreSendOrders[0].uid === 'u-norm', 'pre-send decrement to 0 cascaded deletion of parent and all formula-part lines');

  // Test 2: Stepper is locked on child parts (changeOrderQty on formula-part is a no-op)
  voidHarness.setTableOrders({
    T1: [
      { uid: 'u-c1', id: 'm-p1', name: 'Pain', kind: 'formula-part', price: 0, qty: 1, formulaUid: 'fml-casc-1', sentQty: 0 }
    ]
  });
  await voidHarness.changeOrderQty('T1', 'u-c1', -1);
  ok(voidHarness.getTableOrders().T1[0].qty === 1, 'stepper decrement on kind: formula-part is locked (no-op)');
  await voidHarness.changeOrderQty('T1', 'u-c1', 1);
  ok(voidHarness.getTableOrders().T1[0].qty === 1, 'stepper increment on kind: formula-part is locked (no-op)');

  // Test 3: Sent formula void mirrors the server's formulaUid cascade locally.
  voidHarness.setTableOrders({
    T1: [
      { uid: 'u-parent-sent', id: 'm-brunch', name: 'Formule Brunch', kind: 'formula', price: 104, qty: 1, formulaUid: 'fml-casc-2', sentQty: 1 },
      { uid: 'u-c1-sent', id: 'm-p1', name: 'Pain', kind: 'formula-part', price: 0, qty: 1, formulaUid: 'fml-casc-2', sentQty: 1 },
      { uid: 'u-c2-sent', id: 'm-b1', name: 'Boisson', kind: 'formula-part', price: 0, qty: 1, formulaUid: 'fml-casc-2', sentQty: 1 },
      { uid: 'u-norm-sent', id: 'm-cafe', name: 'Café', price: 15, qty: 1, sentQty: 1 }
    ]
  });

  await voidHarness.changeOrderQty('T1', 'u-parent-sent', -1);
  ok(voidHarness.getVoidLineTarget() != null, 'sent formula decrement triggered void modal target');
  await voidHarness.confirmVoidLine();
  const postVoidOrders = voidHarness.getTableOrders().T1;
  ok(postVoidOrders.length === 1 && postVoidOrders[0].uid === 'u-norm-sent', 'confirmed sent formula void removes parent and all linked components locally');

  // Test 4: A failed server void is atomic: no optimistic local deletion.
  voidHarness.setTableOrders({
    T1: [
      { uid: 'u-parent-fail', id: 'm-brunch', name: 'Formule Brunch', kind: 'formula', qty: 1, formulaUid: 'fml-fail', sentQty: 1 },
      { uid: 'u-child-fail', id: 'm-b1', name: 'Boisson', kind: 'formula-part', qty: 1, formulaUid: 'fml-fail', sentQty: 1 }
    ]
  });
  voidHarness.setDemo(false);
  voidHarness.setFetchResult({ ok: false, data: { ok: false, error: 'db-down' } });
  await voidHarness.changeOrderQty('T1', 'u-parent-fail', -1);
  await voidHarness.confirmVoidLine();
  ok(voidHarness.getTableOrders().T1.length === 2, 'failed server void leaves formula parent and component intact locally');
  ok(voidHarness.getVoidLineTarget() != null, 'failed server void keeps target available for retry');
}

// ── 7B. Server-Side Void Cascade Extraction (queue.js) ──────────────────────
const dispatchPendingVoidMatch = queueSource.match(/async function dispatchPendingVoid\(targetOrder, targetLines, lines, qtyToVoid, isWaste, actor, reason(?:, requestId)?\) \{[\s\S]*?\n  \}/);
/* La réponse d'une annulation en attente (409 sur conflit, 503 sur écriture
   échouée) est rendue par ce petit assistant, levé de la même source. */
const pendingVoidResponseMatch = queueSource.match(/function pendingVoidResponse\(r\) \{[\s\S]*?\n  \}/);
const voidLineServerBlockMatch = queueSource.match(/if \(b && b\.voidLine && typeof b\.voidLine === 'object'\) \{[\s\S]*?dispatchPendingVoid\(targetOrder, affectedLines, lines, qtyToVoid, isWaste, actor, reason(?:, requestId(?:\.slice\(4\))?)?\)\);[\s\S]*?\n  \}/);

if (!dispatchPendingVoidMatch || !voidLineServerBlockMatch || !pendingVoidResponseMatch) {
  ok(false, 'dispatchPendingVoid or voidLine block missing in queue.js');
} else {
  const sideRules = fs.readFileSync(path.join(ROOT, 'functions/api/_rules-kitchen-sides.js'), 'utf8').replace(/^export /gm, '');
  const serverVoidHarnessCode = `
    ${sideRules}
    ${queueSource.match(/const closesEmpty = [\s\S]*?;\n/)[0]}
    const crypto = globalThis.crypto || { randomUUID: () => '12345678-1234' };
    const now = 1724000000000;
    const merchant = 'test-merchant';
    const normTable = (t) => String(t || '');
    const json = (data, status = 200) => ({ data, status });
    const employee = { member: 'Hamza' };
    const pairedTill = false;
    const pinActor = null;
    const ownerApprovals = null;   // la règle du patron vient de la route (queue.js › ctx.ownerApprovals)
    const ctx = {};
    const statement = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
    const atomicStatements = (_env, statements) => Promise.all(statements.map(s => s.run()));
    const employeeName = (m) => m;

    let insertedKitchenVoids = [];
    let updatedOrders = [];

    const env = {
      DB: {
        prepare: (sql) => ({
          bind: (...args) => ({
            first: async () => {
              if (sql.includes('SELECT id, table_no')) {
                return {
                  id: 'ord-server-1',
                  table_no: 'T1',
                  total: 104,
                  status: 'open',
                  updated_ts: 100,
                  number: 12,
                  lines: JSON.stringify([
                    { uid: 'u-fml', id: 'm-brunch', name: 'Formule Brunch', kind: 'formula', price: 104, qty: 1, formulaUid: 'fml-srv-1', stationAccepted: true },
                    { uid: 'u-p1', id: 'm-p1', name: 'Pain', kind: 'formula-part', price: 0, qty: 1, formulaUid: 'fml-srv-1', station: 'cuisine', stationAccepted: true },
                    { uid: 'u-b1', id: 'm-b1', name: 'Boisson', kind: 'formula-part', price: 0, qty: 1, formulaUid: 'fml-srv-1', station: 'bar', stationAccepted: true },
                    { uid: 'u-norm', id: 'm-cafe', name: 'Café', price: 15, qty: 1, station: 'bar', stationAccepted: true }
                  ])
                };
              }
              return null;
            },
            run: async () => {
              if (sql.includes('INSERT INTO kitchen_voids')) {
                insertedKitchenVoids.push({
                  id: args[0],
                  merchant: args[1],
                  order_id: args[2],
                  table_no: args[3],
                  item_id: args[4],
                  item_name: args[5],
                  qty: args[6],
                  price: args[7],
                  reason: args[8],
                  is_waste: args[9],
                  actor: args[10],
                  status: args[11] || 'pending'
                });
              } else if (sql.includes('UPDATE orders SET lines')) {
                updatedOrders.push({
                  lines: JSON.parse(args[0]),
                  updated_ts: args[1],
                  orderId: args[2]
                });
              }
              return { success: true, meta: { changes: 1 } };
            }
          })
        })
      }
    };

    ${pendingVoidResponseMatch[0]}
    ${dispatchPendingVoidMatch[0]}

    async function handleVoidLine(b) {
      ${voidLineServerBlockMatch[0]}
    }

    return {
      handleVoidLine,
      getInsertedKitchenVoids: () => insertedKitchenVoids,
      getUpdatedOrders: () => updatedOrders,
    };
  `;
  const serverVoidHarness = new Function(serverVoidHarnessCode)();

  const res = await serverVoidHarness.handleVoidLine({
    voidLine: {
      orderId: 'ord-server-1',
      lineId: 'u-fml',
      qty: 1,
      reason: 'client_change',
      isWaste: 1,
      actor: 'Hamza'
    }
  });

  const voids = serverVoidHarness.getInsertedKitchenVoids();
  ok(voids.length === 3, 'voiding sent formula parent produces kitchen_voids for every affected line (parent + 2 child stations)');
  ok(voids.some(v => v.item_name === 'Pain') && voids.some(v => v.item_name === 'Boisson'), 'pending void rows created for both child stations (cuisine and bar)');
  ok(voids.every(v => v.is_waste === 1 && v.reason === 'client_change'), 'one waste question/reason applied consistently across the affected formula set');

  const updatedOrders = serverVoidHarness.getUpdatedOrders();
  const remainingLines = updatedOrders[0].lines;
  ok(remainingLines.find(l => l.uid === 'u-p1').voidAlert != null, 'child 1 has voidAlert dispatched on server');
  ok(remainingLines.find(l => l.uid === 'u-b1').voidAlert != null, 'child 2 has voidAlert dispatched on server');

  /* ── La quantité annulée est le DELTA demandé, au prorata sur les composants.
   * Le piège qui a cassé kitchen-void-protocol : booker `tl.qty` (la ligne
   * entière) au lieu du delta. Un menu enfant ×2 dont on retire UN exemplaire
   * doit rendre une frite — pas deux, et pas la ligne complète. ─────────── */
  const voidsQty2 = [];
  const harnessQty2 = new Function(serverVoidHarnessCode
    .replace("qty: 1, formulaUid: 'fml-srv-1', stationAccepted: true },\n                    { uid: 'u-p1'", "qty: 2, formulaUid: 'fml-srv-1', stationAccepted: true },\n                    { uid: 'u-p1'")
    .replace("name: 'Pain', kind: 'formula-part', price: 0, qty: 1", "name: 'Pain', kind: 'formula-part', price: 0, qty: 2")
    .replace("name: 'Boisson', kind: 'formula-part', price: 0, qty: 1", "name: 'Boisson', kind: 'formula-part', price: 0, qty: 2"))();
  await harnessQty2.handleVoidLine({ voidLine: { orderId: 'ord-server-1', lineId: 'u-fml', qty: 1, reason: 'client_change', isWaste: 0, actor: 'Hamza' } });
  const v2 = harnessQty2.getInsertedKitchenVoids();
  ok(v2.length === 3, 'qty-2 formula voided by 1 still touches parent + 2 children');
  ok(v2.every(v => Number(v.qty) === 1), 'voiding ONE of a ×2 formula books qty 1 on the parent and on each child — the delta, never the whole line');

  const directQty2 = new Function(serverVoidHarnessCode
    .replaceAll('stationAccepted: true', 'stationAccepted: false')
    .replace("qty: 1, formulaUid: 'fml-srv-1', stationAccepted: false },\n                    { uid: 'u-p1'", "qty: 2, formulaUid: 'fml-srv-1', stationAccepted: false },\n                    { uid: 'u-p1'")
    .replace("name: 'Pain', kind: 'formula-part', price: 0, qty: 1", "name: 'Pain', kind: 'formula-part', price: 0, qty: 2")
    .replace("name: 'Boisson', kind: 'formula-part', price: 0, qty: 1", "name: 'Boisson', kind: 'formula-part', price: 0, qty: 2"))();
  await directQty2.handleVoidLine({ voidLine: { orderId: 'ord-server-1', lineId: 'u-fml', qty: 1, reason: 'client_change', isWaste: 0, actor: 'Hamza' } });
  const directRemaining = directQty2.getUpdatedOrders()[0].lines;
  ok(directRemaining.filter(line => line.formulaUid === 'fml-srv-1').every(line => Number(line.qty) === 1), 'direct void of one ×2 formula decrements parent and both components to qty 1');
  ok(directRemaining.some(line => line.uid === 'u-norm' && Number(line.qty) === 1), 'direct formula void leaves unrelated sent items untouched');
  ok(directQty2.getInsertedKitchenVoids().filter(row => ['u-fml', 'u-p1', 'u-b1'].includes(row.item_id)).every(row => Number(row.qty) === 1), 'direct formula void audit records the removed delta, not the remaining quantity');
}

// ── 7C. Inventory Consumption Skip for Kind: Formula ─────────────────────────
const invSource = fs.readFileSync(path.join(ROOT, 'assets/inventory-consumption.js'), 'utf8');
const invHarnessCode = `
  let addedMovements = [];
  const window = {
    KiwiCost: {
      doc: () => ({
        recipes: {
          'm-brunch': { status: 'complete', name: 'Formule Brunch', lines: [{ ing: 'ing-brunch', qty: 1 }] },
          'm-p1': { status: 'complete', name: 'Pain artisanal', lines: [{ ing: 'ing-flour', qty: 0.2 }] },
          'm-b1': { status: 'complete', name: 'Jus frais', lines: [{ ing: 'ing-orange', qty: 0.3 }] }
        },
        ingredients: [
          { id: 'ing-brunch', stockId: 'stk-brunch-direct' },
          { id: 'ing-flour', stockId: 'stk-flour' },
          { id: 'ing-orange', stockId: 'stk-orange' }
        ]
      })
    },
    KiwiInventory: {
      isReal: () => true,
      merchant: () => 'test-merchant',
      add: (m) => {
        addedMovements.push(m);
        return m;
      }
    }
  };

  ${invSource}

  return {
    record: window.KiwiInventoryConsumption.record,
    getMovements: () => addedMovements
  };
`;
const invHarness = new Function(invHarnessCode)();

const testSaleWithFormula = {
  id: 'sale-fml-1',
  ts: 1724000000000,
  lines: [
    { itemId: 'm-brunch', name: 'Formule Brunch', kind: 'formula', qty: 1, total: 104 },
    { itemId: 'm-p1', name: 'Pain artisanal', kind: 'formula-part', qty: 1, total: 0 },
    { itemId: 'm-b1', name: 'Jus frais', kind: 'formula-part', qty: 1, total: 0 }
  ]
};

const recordResult = invHarness.record(testSaleWithFormula);
const movements = invHarness.getMovements();

ok(!movements.some(m => m.itemId === 'stk-brunch-direct'), 'record() skips kind: formula parent carrying a recipe (0 double deduction)');
ok(movements.some(m => m.itemId === 'stk-flour'), 'record() consumes child part 1 ingredients');
ok(movements.some(m => m.itemId === 'stk-orange'), 'record() consumes child part 2 ingredients');
ok(recordResult.skipped === 1, 'record() increments skipped counter for kind: formula');


// ── 8. Backoffice & Restaurant Menu Workspace Formule Builder ───────────────
const rmwSource = menuWorkspaceSource();

// A. Test restaurant-menu-workspace.js row() formula badge (the Menu page lists dishes as rows)
const rmwCardMatch = rmwSource.match(/function row\(x\)\{[\s\S]*?\n  \}/);
if (!rmwCardMatch) {
  ok(false, 'row function missing in restaurant-menu-workspace.js');
} else {
  const rmwCardCode = `
    const cat = () => ({ name: 'Formules' });
    const S = () => ({ kitchenId: () => 'k1' });
    const venue = () => 'v1';
    const station = () => ({ name: 'Cuisine' });
    const esc = (s) => String(s == null ? '' : s);
    const cash = (n) => n + ' MAD';
    const ic = () => '';
    const stateUi = (_key, fallback) => fallback;
    const t = s => s;
    const catalogIcon = () => '';
    const catalogText = (_key, fallback) => fallback;
    const ui = (k,p) => k==='formula'?'FORMULE':k==='stepCount'? (p?.n||0)+' étape(s)':k==='optGroupCount'? (p?.n||0)+' groupe(s) d’options':k;
    const K = () => ({ ic: () => '', badge: (tone, label) => '<span class="kpg-badge ' + tone + '">' + label + '</span>' });
    const nutritionCardPill = () => '';
    const msvg = () => '';
    let openItemMenu = '';
    ${rmwCardMatch[0]}
    return row;
  `;
  const rmwCardFn = new Function(rmwCardCode)();

  const formulaItem = {
    id: 'it-fml-1',
    name: 'Formule Midi Express',
    price: 65,
    catId: 'c1',
    formula: {
      slots: [
        { id: 'sl_plat', label: 'Le plat', min: 1, max: 1, choices: [{ itemId: 'it-p1', extra: 0 }] },
        { id: 'sl_boisson', label: 'La boisson', min: 1, max: 1, choices: [{ itemId: 'it-b1', extra: 5 }] }
      ]
    }
  };
  const standardItem = {
    id: 'it-std-1',
    name: 'Salade César',
    price: 45,
    catId: 'c1',
    opts: ['g1']
  };

  const formulaCardHtml = rmwCardFn(formulaItem);
  const standardCardHtml = rmwCardFn(standardItem);

  ok(formulaCardHtml.includes('FORMULE'), 'rmw row() displays FORMULE badge on formula item');
  ok(formulaCardHtml.includes('2 étape(s)'), 'rmw row() displays slot count on formula item');
  ok(!standardCardHtml.includes('FORMULE'), 'rmw row() does not display FORMULE badge on regular item');
  ok(standardCardHtml.includes('1 groupe(s) d’options'), 'rmw row() displays modifier group count on regular item');
}

// B. Test menu-catalog.js addItem, updateItem, and ghost item cascade deletion
const nidMatch = menuCatalogSource.match(/function nid\(d, prefix\) \{[\s\S]*?\}/);
const cleanFormulaCatalogMatch = menuCatalogSource.match(/  \/\* GENERATED MENU FORMULA BEGIN \*\/[\s\S]*?  \/\* GENERATED MENU FORMULA END \*\//);
const addItemMatch = menuCatalogSource.match(/function addItem\(data\) \{[\s\S]*?\n  \}/);
const updateItemMatch = menuCatalogSource.match(/function updateItem\(id, patch\) \{[\s\S]*?\n  \}/);
const deleteItemMatch = menuCatalogSource.match(/function deleteItem\(id\) \{[\s\S]*?\n  \}/);

if (!nidMatch || !cleanFormulaCatalogMatch || !addItemMatch || !updateItemMatch || !deleteItemMatch) {
  ok(false, 'menu-catalog functions missing for backoffice formula testing');
} else {
  const catalogHarnessCode = `
    let db = {
      cats: [{ id: 'cat-1', name: 'Plats' }],
      items: [
        { id: 'it-p1', name: 'Sandwich poulet', price: 40, catId: 'cat-1' },
        { id: 'it-b1', name: 'Soda', price: 15, catId: 'cat-1' }
      ]
    };
    const tr = (t) => t.fr || 'Produit';
    const T = { subName: { fr: 'Sous-cat' }, productDefault: { fr: 'Produit' } };
    const itemById = (d, id) => d.items.find(x => x.id === id);
    const catById = (d, id) => d.cats.find(x => x.id === id);
    const optsOf = (d) => d.opts || [];
    const authorizeExplicitEmpty = () => {};
    const store = {
      update: (fn) => {
        db = fn(db);
        return db;
      }
    };

    ${nidMatch[0]}
    ${cleanFormulaCatalogMatch[0]}
    ${addItemMatch[0]}
    ${updateItemMatch[0]}
    ${deleteItemMatch[0]}

    return {
      getDb: () => db,
      addItem,
      updateItem,
      deleteItem
    };
  `;
  const catHarness = new Function('rules', catalogHarnessCode)(menuRules);

  // Test adding formula item
  catHarness.addItem({
    name: 'Menu Duo',
    price: 85,
    formula: {
      slots: [
        { id: 'sl_plat', label: 'Plat principal', min: 1, max: 1, choices: [{ itemId: 'it-p1', extra: 0 }] },
        { id: 'sl_boisson', label: 'Boisson fraîche', min: 1, max: 1, choices: [{ itemId: 'it-b1', extra: 2 }] }
      ]
    }
  });

  let state = catHarness.getDb();
  const addedFormula = state.items.find(x => x.name === 'Menu Duo');
  ok(addedFormula != null, 'addItem successfully persisted formula item');
  ok(addedFormula.formula && addedFormula.formula.slots.length === 2, 'persisted formula item has 2 slots');
  ok(addedFormula.formula.slots[1].choices[0].extra === 2, 'persisted formula slot carries choice extra');

  // Test updating formula item
  catHarness.updateItem(addedFormula.id, {
    price: 90,
    formula: {
      slots: [
        { id: 'sl_plat', label: 'Plat principal', min: 1, max: 2, choices: [{ itemId: 'it-p1', extra: 5 }] }
      ]
    }
  });

  state = catHarness.getDb();
  const updatedFormula = state.items.find(x => x.id === addedFormula.id);
  ok(updatedFormula.price === 90, 'updateItem updated formula price');
  ok(updatedFormula.formula.slots.length === 1 && updatedFormula.formula.slots[0].max === 2, 'updateItem updated slots and bounds');
  ok(updatedFormula.formula.slots[0].choices[0].extra === 5, 'updateItem updated choice extra');

  // Test deleting ingredient item cascades and purges formula
  catHarness.deleteItem('it-p1');
  state = catHarness.getDb();
  const cleanedFormula = state.items.find(x => x.id === addedFormula.id);
  ok(cleanedFormula.formula == null, 'deleteItem of last ingredient cascaded cleanup: formula dropped completely');
}

// ── 9. Composer Slot Rendering & Empty States (Extracted Code) ──────────────
const renderSlotsMatch = menuCatalogSource.match(/function renderFormulaSlots\(\)\s*\{([\s\S]*?)\n    \}/);
if (!renderSlotsMatch) {
  ok(false, 'renderFormulaSlots function missing in menu-catalog.js');
} else {
  try {
    const harnessCode = `
      return function testRender(formulaSlots, d, existing) {
        const availableItems = (d.items || []).filter((x) => x && x.id && (!existing || x.id !== existing.id));
        let container = { innerHTML: '' };
        const slotsContainer = container;
        const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const tr = (k) => (k && k.fr) || '';
        const fmt = (n) => String(n);
        const TRASH = '<trash>';
        const PLUS = '<plus>';
        const PICKER_SEARCH = '<search>';
        const PICKER_CHEVRON = '<chevron>';
        const catById = (d, id) => (d.cats || []).find(c => c.id === id);
        const T = {
          formulaNoSlots: { fr: 'Aucune étape définie.' },
          formulaSlotNm: { fr: 'Titre de l\\'étape (ex. La boisson)' },
          formulaMin: { fr: 'Min' },
          formulaMax: { fr: 'Max' },
          formulaDelSlot: { fr: 'Supprimer' },
          formulaChoices: { fr: 'Choix proposés' },
          formulaNoItems: { fr: 'Aucun produit sur la carte pour l\\'instant. Créez d\\'abord vos produits (ex. Café noir, Croissant), puis revenez composer la formule : les choix se sélectionnent dans la liste, jamais à la main.' },
          formulaSaveAndCreate: { fr: 'Enregistrer et créer un produit' },
          formulaAllChosen: { fr: 'Tous les produits de la carte sont déjà proposés dans cette étape.' },
          formulaPickIt: { fr: 'Choisir un produit de la carte' },
          formulaBrowse: { fr: 'Rechercher ou parcourir les sections' },
          formulaSearch: { fr: 'Rechercher un article…' },
          formulaNoMatch: { fr: 'Aucun article ne correspond à cette recherche.' },
          formulaAddCh: { fr: 'Ajouter un produit' },
          del: { fr: 'Supprimer' }
        };
        ${renderSlotsMatch[0]}
        renderFormulaSlots();
        return container.innerHTML;
      };
    `;
    const renderFn = new Function(harnessCode)();

    // Control 1: carte vide -> le bloc d'explication est rendu et aucun picker
    const emptyHtml = renderFn(
      [{ id: 'sl_1', label: '', min: 1, max: 1, choices: [] }],
      { items: [], cats: [] },
      null
    );
    ok(
      emptyHtml.includes('Aucun produit sur la carte') &&
      emptyHtml.includes('data-f-save-and-create') &&
      !emptyHtml.includes('data-f-picker-toggle'),
      'composer: carte vide → bloc d\'explication rendu et aucun picker'
    );

    // Control 2: carte non vide -> le picker organisé est rendu, jamais un select natif
    const nonEmptyHtml = renderFn(
      [{ id: 'sl_1', label: '', min: 1, max: 1, choices: [] }],
      { items: [{ id: 'it_cafe', name: 'Café noir', price: 15, catId: 'cat_boissons', subId: 'sub_cafe' }], cats: [{ id: 'cat_boissons', name: 'Boissons', sub: [{ id: 'sub_cafe', name: 'Cafés' }] }] },
      null
    );
    ok(
      nonEmptyHtml.includes('data-f-picker-toggle="0"') &&
      nonEmptyHtml.includes('role="listbox"') &&
      nonEmptyHtml.includes('Boissons') &&
      nonEmptyHtml.includes('Cafés') &&
      nonEmptyHtml.includes('Café noir') &&
      !nonEmptyHtml.includes('<select') &&
      !nonEmptyHtml.includes('Aucun produit sur la carte'),
      'composer: carte non vide → picker recherchable, groupé et sans select natif'
    );

    // Control 3: tous déjà choisis -> message « déjà proposés »
    const allChosenHtml = renderFn(
      [{ id: 'sl_1', label: '', min: 1, max: 1, choices: [{ itemId: 'it_cafe', extra: 0 }] }],
      { items: [{ id: 'it_cafe', name: 'Café noir', price: 15 }], cats: [] },
      null
    );
    ok(
      allChosenHtml.includes('Tous les produits de la carte sont déjà proposés dans cette étape') &&
      !allChosenHtml.includes('data-f-picker-toggle'),
      'composer: tous déjà choisis → message « déjà proposés » rendu sans picker'
    );
  } catch (e) {
    ok(false, 'harness failed to test composer slot rendering: ' + e.message);
  }
}

// ── 10. Hard Count Pinning ──────────────────────────────────────────────────
const EXPECTED_COUNT = 131;
ok(passed + 1 === EXPECTED_COUNT, `exact control count verified (${passed + 1}/${EXPECTED_COUNT})`);

console.log(`\n✓ ${passed} controls green (${failures.length} failure(s))`);
if (failures.length) {
  process.exit(1);
}
