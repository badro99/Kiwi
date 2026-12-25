#!/usr/bin/env node
const caisseTestSource = require('./caisse-test-source.cjs');
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CAISSE = caisseTestSource(fs.readFileSync(path.join(ROOT, "kiwi-caisse.html"), "utf8"));

let pass = 0;
const fails = [];
function ok(label, cond) { if (cond) pass++; else fails.push(label); }

// 1. closeRightPanel guards mode === "order"
const closeRightPanelIdx = CAISSE.indexOf("function closeRightPanel()");
const closeRightPanelFn = closeRightPanelIdx !== -1 ? CAISSE.slice(closeRightPanelIdx, closeRightPanelIdx + 400) : "";
ok("closeRightPanel exists", !!closeRightPanelFn);
ok("closeRightPanel calls backToSalle when mode === order",
  /if \(mode === .order.\)\s*\{\s*backToSalle\(\);\s*return;\s*\}/.test(closeRightPanelFn));

// 2. setMode clears cart on "order" and clears selectedId on "vrap"
const setModeIdx = CAISSE.indexOf("function setMode(newMode)");
const setModeFn = setModeIdx !== -1 ? CAISSE.slice(setModeIdx, setModeIdx + 4000) : "";
ok("setMode exists", !!setModeFn);
/* since 24 Dec 2026 the half-typed takeaway order is set aside (caisse/counter-flow.js) rather than erased: the cart is empty all the same */
const parkSource = fs.readFileSync(path.join(ROOT, "assets/caisse/counter-flow.js"), "utf8");
ok("setMode clears cart in order mode",
  /else if \(newMode === .order.\)\s*\{\s*if \(typeof takeawayPark === .function.\) takeawayPark\(\); else currentOrder\(\)\.replaceCart\(\[\]\);/.test(setModeFn));
ok("setting the takeaway order aside keeps a copy first, then empties the cart",
  /function takeawayPark\(\) \{[^}]*const was = takeawayCopy\(\);\s*if \(was\) takeawayWaiting\.push\(was\);\s*takeawayEmpty\(\);/.test(parkSource)
  && /function takeawayEmpty\(\) \{[^}]*own\.replaceCart\(\[\]\)/.test(parkSource));
ok("setMode releases table lock and clears selectedId in vrap mode",
  /if \(selectedId\) \{\s*setCaisseTableLock\(selectedId, .release.\);\s*selectedId = null;\s*\}/.test(setModeFn));

// 3. Table click directly opens order builder for a-commander or empty unbilled tables
ok("table click opens order builder for a-commander or empty tables",
  /if \(t\.status === .a-commander. \|\| \(!orders\[id\]\?\.length && !tableOrders\[id\]\?\.length && t\.status !== .bgha-ykhlass.\)\)\s*\{\s*resumeTableOrder\(id\);/
    .test(CAISSE));

// 4. Stepper and menu card clicks in mode === "order" never fall back to addToCart
const stepBtnIdx = CAISSE.indexOf("const stepBtn = e.target.closest('.step-btn');");
const stepBtnHandler = stepBtnIdx !== -1 ? CAISSE.slice(stepBtnIdx, stepBtnIdx + 800) : "";
ok("stepBtn handles order mode without falling back to addToCart on missing selectedId",
  /if \(mode === .order.\)\s*\{\s*if \(selectedId\)\s*\{[\s\S]*?\}\s*else\s*\{\s*toast\(tr\(.Aucune table sélectionnée.\)\);\s*backToSalle\(\);\s*\}/.test(stepBtnHandler));

const menuCardIdx = CAISSE.indexOf("const menuCard = e.target.closest('.menu-item');");
const menuCardHandler = menuCardIdx !== -1 ? CAISSE.slice(menuCardIdx, menuCardIdx + 800) : "";
ok("menuCard handles order mode without falling back to addToCart on missing selectedId",
  /if \(mode === .order.\)\s*\{\s*if \(selectedId\)\s*\{[\s\S]*?addToTableOrder\(selectedId[\s\S]*?\}\s*else\s*\{\s*toast\(tr\(.Aucune table sélectionnée.\)\);\s*backToSalle\(\);\s*\}/.test(menuCardHandler));

// 5. confirmNewTable stamps floor versions
const confirmNewTableIdx = CAISSE.indexOf("function confirmNewTable()");
const confirmNewTableFn = confirmNewTableIdx !== -1 ? CAISSE.slice(confirmNewTableIdx,
  CAISSE.indexOf("document.getElementById('new-table-modal')", confirmNewTableIdx)) : "";
ok("confirmNewTable stamps local and remote floor version",
  /serviceFloorLocalVersion\[newTableId\] = Date\.now\(\);/.test(confirmNewTableFn) &&
  /serviceFloorRemoteVersion\[newTableId\] = Math\.max\(/.test(confirmNewTableFn));

// 6. resumeTableOrder clears cart before order mode
const resumeTableOrderIdx = CAISSE.indexOf("function resumeTableOrder(id)");
const resumeTableOrderFn = resumeTableOrderIdx !== -1 ? CAISSE.slice(resumeTableOrderIdx, resumeTableOrderIdx + 800) : "";
ok("resumeTableOrder clears cart before order mode",
  /currentOrder\(\)\.replaceCart\(\[\]\);\s*setMode\(.order.\);/.test(resumeTableOrderFn));

// 7. sendToKitchen never dispatches tableOrders as takeaway
const sendToKitchenIdx = CAISSE.indexOf("function sendToKitchen(");   // sendToKitchen(course) depuis le service par plats (29 nov.)
const sendToKitchenFn = sendToKitchenIdx !== -1 ? CAISSE.slice(sendToKitchenIdx, sendToKitchenIdx + 3200) : "";
ok("sendToKitchen exists", !!sendToKitchenFn);
ok("sendToKitchen exits order mode cleanly if selectedId missing",
  /if \(mode === .order. && !selectedId\)\s*\{\s*backToSalle\(\);/.test(sendToKitchenFn));

// 8. closedSessions loop and pollEmployeeFloor guard active table in order mode
const closedSessionsIdx = CAISSE.indexOf("(closedSessions || []).forEach((closed) => {");
const closedSessionsSnippet = closedSessionsIdx !== -1 ? CAISSE.slice(closedSessionsIdx, closedSessionsIdx + 1200) : "";
ok("closedSessions loop protects actively edited table in order mode",
  /if \(mode === .order. && selectedId === id\) return;/.test(closedSessionsSnippet));

const pollEmployeeFloorIdx = CAISSE.indexOf("function pollEmployeeFloor()");
const pollEmployeeFloorSnippet = pollEmployeeFloorIdx !== -1 ? CAISSE.slice(pollEmployeeFloorIdx, pollEmployeeFloorIdx + 4000) : "";
ok("pollEmployeeFloor protects actively edited table in order mode",
  /if \(mode === .order. && selectedId === id\) return;/.test(pollEmployeeFloorSnippet));

// 9. recordSale always sets entry.table when settlementTable is passed
const recordSaleIdx = CAISSE.indexOf("function recordSale(");
/* The whole function, not a fixed window: a fixed length breaks every time
   something legitimate is added above the table branch. */
const recordSaleSnippet = recordSaleIdx !== -1 ? CAISSE.slice(recordSaleIdx, CAISSE.indexOf("\n    function ", recordSaleIdx + 30)) : "";
ok("recordSale always sets entry.table on table settlements",
  /if \(settlementTable\) \{\s*entry\.table = String\(settlementTable\);[\s\S]*?const visit = phoneSessionOf/.test(recordSaleSnippet));

/* Run: mutation const list = [] in sendToKitchen preserves text checks
 * but prevents an actual takeaway dispatch. */
{
  const vm = require('node:vm'), strict = require('node:assert/strict');
  const calls = [];
  const ctx = vm.createContext({ mode: 'order', selectedId: '2', cart: [{ qty: 2 }], typed: 2, tableFreshQty: () => ctx.typed, tableOrders: { 2: [{ qty: 1 }] },
    vrapEditingNum: null, validateOrder: id => calls.push('table:' + id),
    backToSalle: () => calls.push('salle'), toast() {},
    createTakeawayKitchenOrder: lines => { calls.push('takeaway:' + lines[0].qty); return { num: 1 }; },
    whenNumbered: (order, say) => say(String(order.num)),
    clearCart: () => calls.push('clear'), setVrapView: () => calls.push('board') });
  vm.runInContext(caisseTestSource.declarations('sendToKitchen'), ctx);
  ctx.sendToKitchen(); strict.deepEqual(calls, ['table:2'], 'run: table send never dispatches takeaway cart');
  /* Nothing typed on this page, but a guest's order waits on the bill: the same button accepts it, from the floor. */
  calls.length = 0; ctx.typed = 0; ctx.tableOrders[2][0].orderProPending = true;
  ctx.backToSalle = (keep) => { calls.push(keep ? 'salle:' + keep : 'salle'); ctx.mode = 'salle'; };
  ctx.tableSuiteOnly = () => false; ctx.courseMenuOn = () => false; ctx.renderRightPanel = () => {};
  ctx.dispatchTableUnsentToKitchen = (id) => { calls.push('kitchen:' + id); return { remote: 1, local: 0 }; };
  ctx.sendToKitchen(); strict.deepEqual(calls, ['salle:2', 'kitchen:2'], 'run: a waiting guest order is accepted from the open order page');
  calls.length = 0; ctx.mode = 'order'; ctx.typed = 1; ctx.sendToKitchen();
  strict.deepEqual(calls, ['table:2'], 'run: typed dishes go first, the waiting order stays to accept');
  calls.length = 0; ctx.selectedId = null; ctx.sendToKitchen();
  strict.deepEqual(calls, ['salle'], 'run: orphan order returns to floor');
  calls.length = 0; ctx.mode = 'vrap'; ctx.sendToKitchen();
  strict.deepEqual(calls, ['takeaway:2', 'clear', 'board'], 'run: takeaway dispatch precedes cart clearing');
}

console.log(`\nTable vs Takeaway routing tests: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  fails.forEach(f => console.error("  ✗", f));
  process.exit(1);
} else {
  console.log("  ✓ all table vs takeaway routing invariants hold\n");
  process.exit(0);
}
