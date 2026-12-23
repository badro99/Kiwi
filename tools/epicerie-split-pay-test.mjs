/* Épicerie · « une partie en espèces, le reste à l'ardoise » (scorecard 405).
 *
 * A neighbour hands over 50 MAD for 120 MAD of shopping: the till takes the
 * 50 in cash and puts 70 on their tab. The tab keeps the truth (the whole
 * basket as a debt, then the cash as a repayment, through the same
 * commitRepayment as any settlement: journal, intent log, day cash), and the
 * day counts 50 cash and 70 credit, never 120 twice. */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import tillLanguage from './caisse-lang-source.cjs';

const read = (p) => fs.readFileSync(p, 'utf8');
const language = tillLanguage(), carnet = read('assets/pos-epicerie/carnet.js'), till = read('assets/pos-epicerie.js');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

function runtime(lang = 'fr', { total = 120, journalOk = true } = {}) {
  const nodes = new Map();
  const element = () => ({ style: {}, dataset: {}, classList: { values: new Set(), add(v) { this.values.add(v); }, remove(v) { this.values.delete(v); }, toggle() {}, contains(v) { return this.values.has(v); } }, attributes: [], childNodes: [], children: [], value: '', innerHTML: '', setAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; }, removeAttribute() {}, appendChild() {}, insertBefore() {}, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'loading', documentElement: element(), body: element(), head: element(), addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, getElementById() { return null; }, createElement: element, createTreeWalker() { return { nextNode() { return null; } }; } };
  const store = new Map([['kiwiCaisseLang', lang]]);
  const localStorage = { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const journal = [];
  const window = { KiwiPosDispatch: {}, crypto: webcrypto, localStorage, KiwiPosSale: { stamp: (r) => r + '-T1', today: () => journal, hasRef: (_, ref) => journal.some((s) => s.ref === ref) } };
  const context = vm.createContext({ window, document, localStorage, navigator: { onLine: true }, Date, console, Intl, setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {}, NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 } });
  vm.runInContext(language, context); vm.runInContext(carnet, context);
  const $ = (selector) => { if (!nodes.has(selector)) nodes.set(selector, element()); return nodes.get(selector); };
  const notices = [], events = [];
  const pick = [];
  const host = {
    $, $$: (selector) => (selector === '[data-ep-cp]' ? pick : []),
    esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;'), r2: (n) => Math.round(n * 100) / 100,
    icons() {}, initials: () => 'TK', politeName: (s) => s, pvReal: () => true, pvName: () => '',
    toast: (s) => notices.push(s), state: { ticket: { lines: [{ itemId: 'lait', qty: 2 }] }, carnetQuery: '' },
    day: { especes: 0, carte: 0, creditAdded: 0, tickets: 0 }, epicerieOps: { venue: () => 'test-hanout', save() {} }, root: {},
    ITEMS: { lait: { label: 'Lait' } }, ticketTotal: () => total, ticketCount: () => 2,
    openVeil: (id) => $(id).classList.add('is-open'), closeVeil: (id) => $(id).classList.remove('is-open'), focusModal() {},
    postDay: (amt, method, label, ref, lines) => { events.push('journal'); if (!journalOk) return null; const rec = { amt, method, label, ref, lines }; journal.push(rec); return rec; },
    decrementStock: () => events.push('stock'), freshTicket: () => { events.push('fresh'); host.state.ticket = { lines: [] }; },
    renderTicket() {}, renderGrid() {}, renderBadges() {}, queueIfOffline: (k) => events.push('queue:' + k), focusScan() {}, nextTicket: () => events.push('next'),
  };
  const book = window.KiwiPosDispatch.createEpicerieCarnet(host);
  const c = { id: 'test-client', name: 'TEST KIWI', phone: '0600000000', hist: [] };
  book.CARNET.push(c); book.CRED[c.id] = c;
  const b = element(); b.dataset.epCp = c.id; pick.push(b);
  const settle = () => new Promise((r) => setImmediate(r));
  return { book, host, nodes, $, notices, events, journal, c, button: b, settle, window };
}

/* ── 50 MAD in cash, 70 on the tab ─────────────────────────────────────── */
{
  const r = runtime('fr');
  r.book.openCarnetPick(true, 50);
  const sheet = r.$('#ep-carnetpickm').innerHTML;
  ok(/70 MAD/.test(sheet) && /espèces reçues 50 MAD/.test(sheet), 'the sheet names what goes on the tab (70) and the cash taken (50)');
  r.button.onclick(); await r.settle();
  const [debt, pay] = r.c.hist;
  ok(r.c.hist.length === 2 && debt.type === 'debt' && debt.amt === 120 && pay.type === 'pay' && pay.amt === 50, 'the tab holds the whole basket, then the cash as a repayment');
  ok(r.book.balanceOf(r.c) === 70, 'the neighbour owes 70');
  ok(r.journal.length === 1 && r.journal[0].amt === 50 && r.journal[0].method === 'especes' && /^ARD-/.test(r.journal[0].ref), 'the journal (dashboard, drawer) gets the 50 MAD cash, with its ARD reference');
  ok(r.host.day.especes === 50 && r.host.day.creditAdded === 70 && r.host.day.tickets === 1, 'the day counts 50 cash and 70 credit, one ticket, not 120 twice');
  ok(r.events.includes('stock') && r.events.includes('fresh') && r.events.includes('queue:Ardoise'), 'stock leaves, the next ticket starts, offline queue noted');
  ok(r.notices.some((s) => /TEST KIWI/.test(s) && /70/.test(s) && /50/.test(s)), 'the toast says both amounts');
}

/* ── The journal refuses the cash: nothing half done ───────────────────── */
{
  const r = runtime('fr', { journalOk: false });
  r.book.openCarnetPick(true, 50);
  r.button.onclick(); await r.settle();
  ok(r.c.hist.length === 0, 'cash not recorded: the basket is not left on the tab either');
  ok(!r.events.includes('stock') && !r.events.includes('fresh'), 'and the ticket stays open, stock untouched, to try again');
  ok(r.host.day.creditAdded === 0 && r.host.day.especes === 0, 'the day did not move');
}

/* ── A neighbour with an advance ───────────────────────────────────────── */
{
  const r = runtime('fr');
  r.c.hist.push({ id: 'x1', type: 'pay', amt: 100, at: new Date(), label: 'Avance' });
  r.book.openCarnetPick(true, 50);
  r.button.onclick(); await r.settle();
  ok(r.c.hist.length === 1 && r.journal.length === 0 && !r.events.includes('stock'), 'cash larger than what would be owed after an advance is refused before anything moves');
  ok(r.notices.some((s) => /avance/i.test(s)), 'with a reason the cashier can act on');
}

/* ── The whole basket on the tab is unchanged ──────────────────────────── */
{
  const r = runtime('fr');
  r.book.openCarnetPick(true);
  r.button.onclick(); await r.settle();
  ok(r.c.hist.length === 1 && r.c.hist[0].amt === 120 && r.journal.length === 0 && r.host.day.creditAdded === 120, 'no cash: the whole basket goes on the tab as before');
}

/* ── Arabic and English sheets carry no French ─────────────────────────── */
for (const lang of ['en', 'ar']) {
  const r = runtime(lang);
  r.book.openCarnetPick(true, 50);
  const visible = r.$('#ep-carnetpickm').innerHTML.replace(/<[^>]*>/g, '');
  ok(!/espèces|reçues|ardoise|voisin|carnet/.test(visible), lang + ' split sheet has no French: ' + visible.replace(/\s+/g, ' ').slice(0, 160));
  r.button.onclick(); await r.settle();
  ok(r.notices.length && !/espèces|reçues|ardoise/.test(r.notices.at(-1)), lang + ' split toast has no French: ' + r.notices.at(-1));
}

/* ── The cash step offers it ───────────────────────────────────────────── */
ok(/id="ep-cash-ard"/.test(till) && /openCarnetPick\(true, received\)/.test(till), 'the cash step has « Le reste à l\'ardoise », handing the cash received to the carnet');
ok(/ardBtn\.hidden = !\(received > 0\.0001 && received < total - 0\.0001\)/.test(till), 'offered only when some cash, but not enough, was received');

console.log('✓ epicerie split pay: ' + checks + ' checks');
