#!/usr/bin/env node
const retailSource = require('./pos-retail-test-source.cjs');
'use strict';

const fs = require('fs');
const path = require('path');
const src = retailSource(fs.readFileSync(path.join(__dirname, '..', 'assets', 'pos-boutique.js'), 'utf8'));
// La page Retours du tableau de bord vit dans sa section chargée au premier usage.
const dash = fs.readFileSync(path.join(__dirname, '..', 'assets', 'pages-pro', 'boutique-promos-returns.js'), 'utf8');
const rxView = fs.readFileSync(path.join(__dirname, '..', 'assets', 'returns-ledger.js'), 'utf8');
const feed = fs.readFileSync(path.join(__dirname, '..', 'functions', 'api', 'feed.js'), 'utf8');

const checks = [
  ['Échanges relit les sept jours réels du magasin', /retShiftDay\(retDayKey\(tillNow\(\)\), -\(retainDays\(\) - 1\)\)[\s\S]*KiwiPosSale\?\.feedDay[\s\S]*'\/api\/feed\?merchant='/.test(src)],
  ['la requête garde le cookie de la caisse appairée', /syncReturnSales[\s\S]*credentials: 'same-origin'/.test(src)],
  ['une référence déjà locale gagne sur la copie serveur (et la même vente relue par son id serveur aussi)', /SALES\.some\(\(s\) => s && \(?s\.id === ref(?:\)| \|\| \(row\.id && s\.serverId === String\(row\.id\)\)\)\))/.test(src)],
  ['les tickets serveur sont fusionnés dans le journal des échanges', /serverId:[\s\S]*remote: true/.test(src)],
  ['un ticket sans article identifiable ne devient pas un faux échange', /if \(!lines\.length\) return/.test(src)],
  ['une copie d’une autre caisse ne rend pas deux fois le stock sur un void', /if \(sale\.remote\) return/.test(src)],
  ['le montage déclenche effectivement la synchronisation', /renderAll\(\);\s*syncReturnSales\(\);/.test(src)],
  ['Aujourd’hui et Hier sont des choix directs', /data-bq-ret-day="\$\{todayKey\}"[\s\S]*data-bq-ret-day="\$\{yesterdayKey\}"/.test(src)],
  ['le sélecteur de date reste borné à sept jours', /id="bq-ret-date"[\s\S]*min="\$\{oldestKey\}" max="\$\{todayKey\}"/.test(src)],
  ['la liste montre toutes les ventes du jour choisi', /dateKey\(s\.at\) === state\.retDate/.test(src)],
  ['un retour terminé est écrit dans le document partagé', /feature: 'returns'[\s\S]*recordReturn\(sale, idxs, amount/.test(src)],
  ['les échanges sont eux aussi journalisés', /recordReturn\(sale, \[ex\.idx\], paidUnit\(sale, ln\)/.test(src)],
  ['une ligne multiple conserve le nombre exact de pièces retournées', /function lineReturnedQty\(ln\)[\s\S]*ln\.returnedQty/.test(src)],
  ['la quantité retournée est choisissable sans dépasser le solde vendu', /data-bq-ret-qty=[\s\S]*Math\.min\(lineAvailableQty/.test(src)],
  ['un échange déplace une pièce à la fois, les autres pièces cochées attendent leur tour', /exchangeQueue\(ret\.picks, \(i\) => pickedQty\(ret, i, sale\.lines\[i\]\)\)[\s\S]*(?:state\.exchange = |ticketOwner\.startReturn\(state, )\{ saleId: ret\.saleId, idx: queue\[0\], qty: 1,/.test(src) && /state\.exchange = nextExchange\(ex\)/.test(src)],
  ['le motif choisi suit l’échange jusqu’au registre', /(?:state\.exchange = |ticketOwner\.startReturn\(state, )\{[^}]*motif: ret\.motif/.test(src) && /recordReturn\(sale, \[ex\.idx\], paidUnit\(sale, ln\), ex\.motif \|\| 'Non précisé', 'echange'/.test(src)],
  ['l’avoir utilise la quantité choisie et non toute la ligne', /const quantities = new Map\(idxs\.map[\s\S]*paidAmount\(sale, sale\.lines\[i\], quantities\.get\(i\)/.test(src)],
  ['seules les pièces réellement rendues reviennent au stock', /const restored = persistStock\(ln\.pid, ln\.size, ln\.color, qty,[\s\S]*markLineReturned\(ln, qty, restored/.test(src)],
  ['le journal propriétaire reçoit la quantité partielle exacte', /const motif = ret\.motif \|\| 'Non précisé'[\s\S]*recordReturn\(sale, idxs, amount, motif, 'avoir', av\.code, quantities\)/.test(src)],
  ['aucun motif n’est inventé quand la vendeuse n’en choisit pas', /state\.ret = \{ saleId, picks: new Set\(\), quantities: new Map\(\), motif: null \}/.test(src)],
  ['la pastille du dashboard se lit sur le type, pas sur le libellé', /kind: ret\.kind \|\| 'avoir'/.test(rxView) && /r\.kind === 'echange' \? '(?:<span[^>]*>)?Échangé(?:<\/span>)?' : '(?:<span[^>]*>)?Retourné(?:<\/span>)?'/.test(dash)],
  ['le dashboard lit le même document de retours', /feature: 'returns'[\s\S]*liveReturnsCache[\s\S]*rxView\.returnRows\(shownReturns\(\), _rL\)/.test(dash)],
  ['le dashboard réel n’affiche plus les exemples', /const pending = real \? rxView\.returnRows\(shownReturns\(\)/.test(dash)],
  ['les échanges de la caisse entrent dans la liste du dashboard', /l\.kind === 'echange'\) out\.push\(l\)/.test(dash)],
  ['le serveur ne tronque pas une semaine active à 300 tickets', /const DAY_LIMIT = 2000/.test(feed)],
];

/* Run: mutation paidUnit rounds up instead of down; the source contracts
 * survive but partial returns exceed the paid per-piece centimes. */
{
  const vm = require('node:vm'), strict = require('node:assert/strict');
  const { declaration } = require('./js-declarations.cjs');
  const live = fs.readFileSync(path.join(__dirname, '../assets/pos-boutique/checkout.js'), 'utf8');
  const ctx = vm.createContext({});
  const shared = fs.readFileSync(path.join(__dirname, '../assets/pos-boutique/paid-share.js'), 'utf8').replace(/^export /gm, '');
  vm.runInContext(shared + '\nObject.assign(globalThis, { paidCents });', ctx);
  vm.runInContext(['lineReturnedQty', 'lineAvailableQty', 'markLineReturned', 'paidAmount', 'paidUnit']
    .map(name => declaration(live.slice(live.indexOf('  function ' + name + '(')), name)).join('\n'), ctx);
  const line = { qty: 3, unit: 10 };
  const sale = { lines: [line], reward: true, balanceTotal: 20 };
  strict.equal(Math.round(ctx.paidUnit(sale, line) * 100), 666, 'run: partial refund rounds down to paid centimes');
  ctx.markLineReturned(line, 1, 'partial');
  strict.equal(ctx.lineAvailableQty(line), 2); strict.equal(line.returned, false);
  /* r20: the remaining two pieces return the rest of the 20.00 paid, to the centime (6.66 + 6.67 + 6.67). */
  strict.equal(Math.round(ctx.paidAmount(sale, line, 2) * 100), 1334, 'run: what is left to refund is the paid balance, not two floored pieces');
  ctx.markLineReturned(line, 99, 'rest');
  strict.equal(ctx.lineAvailableQty(line), 0); strict.equal(line.returnedQty, 3);
  strict.equal(ctx.lineReturnedQty({ qty: 2, returned: true }), 2, 'run: legacy returned tickets stay exhausted');
  strict.equal(ctx.paidUnit({ lines: [line], total: 30 }, line), 0, 'run: nothing left to refund once every piece is back');
  const fresh = { qty: 3, unit: 10 };
  strict.equal(ctx.paidUnit({ lines: [fresh], total: 30 }, fresh), 10);
}

const failed = checks.filter(([, ok]) => !ok);
if (failed.length) {
  failed.forEach(([name]) => console.error('  ✗ ' + name));
  process.exit(1);
}
console.log(`  ✓ échanges & avoirs (${checks.length} contrôles : 7 jours, dates, retours partagés, dashboard réel)`);

// Wave S: exercise the real asynchronous reader, including page two and failure.
(async () => {
  const assert = require('node:assert/strict'), vm = require('node:vm');
  const start = dash.indexOf('  const loadReturnsLedger =');
  assert.ok(start >= 0, 'server ledger reader exists');
  /* La page et la tuile « Taux retour » lisent le registre par le même module :
     on y branche le vrai returns-ledger.js (fetch du test en global). */
  const view = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'assets', 'returns-ledger.js')).href);
  assert.ok(dash.includes('ledger.readReturnsLedger(slug, period)'), 'the page reads the shared ledger module');
  const reader = dash.slice(start, dash.indexOf('  function loadLiveCredits', start))
    .replace("await import('../returns-ledger.js')", 'ledgerModule');
  /* The real « is Returns on screen » helper travels with the reader. */
  const onReturns = dash.match(/^  const onReturns = .*$/m);
  assert.ok(onReturns, 'the reader repaints through onReturns()');
  async function run(fail, screen = 'returns') {
    const cache = [{ id: 'cached', items: [] }];
    const context = vm.createContext({ rxView: view, ledgerPeriod: '', ledgerChanged: false, liveReturns: cache, liveReturnsSlug: 'shop', returnsLoading: false,
      returnsState: '', returnsServer: false, encodeURIComponent, Number, Error,
      document: { querySelector: () => ({}) }, calls: [], ledgerModule: view, repaints: 0, window: { Kiwi: { activePage: screen } },
      fetch: async (url, options) => {
        context.calls.push(url); assert.equal(options.credentials, 'same-origin');
        const offset = Number(new URL(url, 'https://kiwi.test').searchParams.get('offset'));
        if (fail === true || (fail === 'second' && offset)) throw new Error('offline');
        return { ok: true, json: async () => ({ ok: true,
          list: Array.from({ length: offset ? 100 : 500 }, (_, i) => ({ id: 'server-' + (i + offset), ts: 1, amount: 2, reason: 'size', saleRef: 'ticket-' + i })),
          next: offset ? null : 500 }) };
      } });
    vm.runInContext("const handlers = { 'nav-returns': () => { repaints++; } };\n" + onReturns[0] + '\n' + reader + ';this.readLedger = loadReturnsLedger;', context);
    globalThis.fetch = context.fetch;
    await context.readLedger('shop');
    return context;
  }
  const full = await run(false);
  assert.equal(full.liveReturns.length, 600); assert.equal(full.calls.length, 2);
  assert.equal(full.liveReturns[599].id, 'server-599'); assert.equal(full.returnsState, 'ready');
  assert.equal(full.repaints, 1, 'new rows repaint the Returns page on screen');
  assert.equal((await run(false, 'equipe')).repaints, 0, 'and never bring back a page that was left');
  const partial = await run('second');
  assert.equal(partial.liveReturns[0].id, 'cached', 'a failed second page never exposes a partial history as complete');
  const offline = await run(true);
  assert.equal(offline.liveReturns[0].id, 'cached'); assert.equal(offline.returnsState, 'failed');
  assert.match(dash, /role="status"[\s\S]*historique incomplet/);
  const binding = dash.slice(dash.indexOf('  function bindLiveReturns()'), dash.indexOf('  const loadReturnsLedger ='));
  const cachedContext = vm.createContext({ window: { KiwiCloudDoc: { currentSlug: () => 'shop', attach: () => ({ bind() {} }) } },
    realReturnsStore: () => true, liveReturnsSlug: '', liveReturns: [], liveReturnsCloud: null,
    returnsState: '', returnsServer: false, liveReturnsCache: [], loadReturnsLedger() {}, rxView: null,
    localStorage: { getItem: () => JSON.stringify({ m: 'shop', list: [{ id: 'disk-cache' }] }) } });
  vm.runInContext(binding + ';bindLiveReturns();', cachedContext);
  assert.equal(cachedContext.liveReturns[0].id, 'disk-cache', 'failure fallback loads the till cache');
  cachedContext.liveReturnsSlug = ''; cachedContext.localStorage.getItem = () => JSON.stringify({ m: 'other', list: [{ id: 'wrong-shop' }] });
  vm.runInContext('bindLiveReturns()', cachedContext);
  assert.equal(cachedContext.liveReturns.length, 0, 'another merchant cache never appears');
  const node = () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
    querySelector: () => node(), querySelectorAll: () => [], addEventListener() {}, setAttribute() {} });
  function render(rows, state, lang = 'fr') {
    let body;
    const handlers = {};
    const source = dash.replace('let liveReturns = [];', 'let liveReturns = ' + JSON.stringify(rows) + ';')
      .replace("let liveReturnsSlug = '';", "let liveReturnsSlug = 'shop';")
      .replace("let returnsState = ''", 'let returnsState = ' + JSON.stringify(state))
      .replace('let rxView = null;', 'let rxView = __rxView;')
      .replace(/import\('\.\/returns-policy\.js\?v=\d+'\)/g, 'Promise.resolve({ mount() {}, save() {} })');
    vm.runInNewContext(source, { window: { Kiwi: { handlers, appPage: (_, options) => { body = options.body; return { el: node() }; } },
      KiwiEnv: { isReal: () => true }, KiwiI18n: { getLang: () => lang },
      KiwiCloudDoc: { currentSlug: () => 'shop', attach: () => ({ bind() {} }) } },
      document: { getElementById: () => null, createElement: () => node(), head: { appendChild() {} }, querySelector: () => null },
      setTimeout() {}, clearTimeout() {}, __rxView: view });
    handlers['nav-returns']();
    return body;
  }
  const html = render(full.liveReturns, 'ready');
  assert.equal((html.match(/data-ret-row /g) || []).length, 600, 'register renders all 600 server events');
  assert.ok(html.includes('ticket-99')); assert.ok(html.includes('size'));
  for (const [lang, notice] of [['fr', 'historique incomplet'], ['en', 'history is incomplete'], ['ar', 'السجل غير مكتمل']]) {
    const fallback = render([{ id: 'cached', ts: 1, amount: 2, saleRef: 'cached-ticket' }], 'failed', lang);
    assert.ok(fallback.includes(notice)); assert.ok(fallback.includes('cached-ticket'));
  }

  console.log('  ✓ Wave S: 600 server returns and explicit incomplete-cache fallback');

  /* Play-test Amira (29/10) : période du sélecteur, montant crédité, ticket. */
  const rL = (fr) => fr;
  const ledger = [
    { id: 'credit:credit-issue:sale-9ee00752:0-2:38000:issue', ts: 500, amount: 380, saleRef: '22503', kind: 'avoir', items: [{ name: 'Jean White', size: 'XS', qty: 2, amount: 380 }] },
    { id: 'RET-22512-1793273943782', ts: 400, amount: 90, saleRef: '22512', kind: 'echange', items: [{ name: 'Normal Shirt', size: 'S', qty: 1, amount: 90 }] },
    { id: 'credit:old', ts: 50, amount: 171, saleRef: '16501', kind: 'avoir', items: [{ name: 'Hoodie Gris', size: 'M', qty: 1, amount: 190 }] },
  ];
  const all = view.returnRows(ledger, rL);
  assert.equal(all.find((r) => r.ticket === 'Ticket 16501').amt, 171, 'the row shows the credited 171, not the 190 line price');
  assert.ok(all.every((r) => !/credit:|RET-/.test(r.ticket + r.name)), 'no internal id in the shown ticket or article');
  assert.equal(view.returnRows([{ ts: 1, amount: 100, items: [{ name: 'A', amount: 60 }, { name: 'B', amount: 90 }] }], rL).reduce((t, r) => t + r.amt, 0), 100, 'a multi-item credit is split pro rata');
  globalThis.window = { KiwiDateRange: { bounds: () => [100, Infinity], getDateRange: () => 'aujourdhui' } };
  const today = view.returnRows(ledger, rL);
  assert.deepEqual([today.length, today.reduce((t, r) => t + r.amt, 0), today.reduce((t, r) => t + r.qty, 0)], [2, 470, 3], 'Aujourd’hui leaves the 23/10 return out');
  assert.equal(view.periodLabel(rL), "Aujourd'hui");
  delete globalThis.window;
  console.log('  ✓ retours : période du sélecteur, montant crédité, ticket d’origine');
})().catch(error => { console.error(error); process.exitCode = 1; });
