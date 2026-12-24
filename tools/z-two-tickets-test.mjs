/* Le rapport Z de la boutique sort en deux tickets (magasin, puis livraisons).
 * Sans imprimante thermique, la caisse passe par la boîte d'impression du
 * système : le second ticket effaçait le premier avant l'ouverture de la boîte,
 * et seul le ticket livraisons sortait (signalé par le propriétaire, 30 oct.).
 * Ce test rejoue le tirage tel que zPrintPair l'enchaîne, et vérifie aussi
 * l'écran de clôture : la caisse hors livraisons, puis les livraisons. */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import printerSource from './printer-test-source.cjs';

function realm() {
  const byId = new Map(), timers = [], printed = [];
  const el = (tag) => ({ tag, id: '', innerHTML: '', attrs: {}, style: {},
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; },
    insertAdjacentHTML(_, html) { this.innerHTML += html; },
    remove() { if (byId.get(this.id) === this) byId.delete(this.id); },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
  const attach = (node) => { if (node.id) byId.set(node.id, node); return node; };
  const storage = new Map();
  const ctx = vm.createContext({ console, Promise, Uint8Array, AbortController, URLSearchParams,
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
    navigator: {}, location: { hostname: 'localhost', search: '', origin: 'http://localhost' },
    document: { createElement: el, getElementById: (id) => byId.get(id) || null,
      head: { appendChild: attach }, body: { appendChild: attach }, addEventListener() {}, querySelector() { return null; } },
    setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout() {},
    addEventListener() {}, dispatchEvent() {}, CustomEvent: class {},
    fetch: () => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve(null) }),
  });
  ctx.window = ctx;
  ctx.print = () => { const r = byId.get('kpr-print-root'); printed.push(r ? r.innerHTML : ''); };
  vm.runInContext(printerSource(), ctx);
  return { ctx, timers, printed, run() { while (timers.length) timers.shift()(); } };
}

const report = (net) => ({ day: '2026-10-30', net, txns: 1, sales: [], categories: [], payments: {}, cash: {} });
{
  const r = realm();
  const P = r.ctx.KiwiPrinter;
  assert.equal(typeof P.printDayReport, 'function');
  /* Exactement l'enchaînement de zPrintPair : le second part quand le premier a répondu. */
  const first = await P.printDayReport({ report: report(450), title: 'RAPPORT Z · HORS LIVRAISONS' });
  assert.ok(first.ok);
  const second = await P.printDayReport({ report: report(300), title: 'RAPPORT Z · LIVRAISONS', noDrawer: true });
  assert.ok(second.ok);
  r.run();
  assert.equal(r.printed.length, 1, 'une seule boîte d’impression pour les deux tickets');
  assert.match(r.printed[0], /HORS LIVRAISONS/, 'le ticket magasin est imprimé');
  assert.match(r.printed[0], /RAPPORT Z · LIVRAISONS/, 'le ticket livraisons est imprimé');
  assert.ok(r.printed[0].indexOf('HORS LIVRAISONS') < r.printed[0].indexOf('RAPPORT Z · LIVRAISONS'), 'magasin d’abord');
  assert.equal((r.printed[0].match(/class="kpr-page"/g) || []).length, 2, 'chaque ticket sur sa propre page');
  /* Une impression plus tard repart d'une page neuve. */
  await P.printDayReport({ report: report(10), title: 'RAPPORT JOURNALIER' });
  r.run();
  assert.equal(r.printed.length, 2);
  assert.doesNotMatch(r.printed[1], /HORS LIVRAISONS/, 'pas de reste du tirage précédent');
}

/* Santos, 31 oct. : une imprimante réglée (Windows via le pont) mais injoignable.
 * Chaque ticket tentait le pont, échouait plus tard, puis retombait seul sur la
 * boîte d'impression : le second n'y arrivait plus. zPrintPair les envoie
 * maintenant en un seul travail. */
{
  const r = realm();
  r.ctx.localStorage.setItem('kiwiPrinterCfg', JSON.stringify({ osPrinter: 'POS-80' }));
  let sent = 0;
  r.ctx.KiwiEscPos = { dayReport: (o) => { const b = new Uint8Array([1, 2, 3]); b.title = o.title; return b; }, toB64: () => '', unsupportedLines: () => 0 };
  r.ctx.fetch = () => { sent++; return new Promise((_, no) => r.timers.push(() => no(new Error('bridge down')))); };
  const P = r.ctx.KiwiPrinter;
  const src = fs.readFileSync('assets/pos-boutique/z-split.js', 'utf8').replace(/^export \{[^}]*\};?\s*$/m, '');
  vm.runInContext(src + ';globalThis.zPrintPairT = zPrintPair;', r.ctx);
  const print = (rep, copy, only) => P.printDayReport({ report: rep, title: only === 'delivery' ? 'RAPPORT Z · LIVRAISONS' : 'RAPPORT Z · HORS LIVRAISONS' });
  const done = r.ctx.zPrintPairT(print, { store: report(13150), delivery: report(0) }, '');
  for (let i = 0; i < 40; i++) { r.run(); await new Promise((ok) => setImmediate(ok)); }
  const res = await done;
  assert.ok(res.ok, 'le Z répond imprimé');
  assert.ok(sent >= 1, 'le pont a bien été tenté');
  assert.equal(r.printed.length, 1, 'une seule boîte Windows');
  assert.match(r.printed[0], /HORS LIVRAISONS/);
  assert.match(r.printed[0], /RAPPORT Z · LIVRAISONS/, 'le ticket livraisons sort aussi quand le pont est réglé mais injoignable');
  assert.equal((r.printed[0].match(/class="kpr-page"/g) || []).length, 2);
}

/* Santos, 13 nov. : par la boîte Windows, le Z sortait rogné à droite et coupé
 * après le quatrième rayon. `size: 80mm auto` n'est pas du CSS valide (ignoré :
 * la longueur de page venait du pilote) et le ticket faisait 74 mm pour 72 mm
 * imprimables. Chaque ticket a maintenant sa page, à sa hauteur mesurée. */
{
  const r = realm();
  const seen = [];
  r.ctx.print = () => {
    const pages = r.ctx.document.getElementById('kpr-print-pages');
    const css = r.ctx.document.getElementById('kpr-print-css');
    seen.push({ pages: pages ? pages.textContent : '', css: css ? css.textContent : '' });
  };
  const P = r.ctx.KiwiPrinter;
  await P.printDayReport({ report: report(450), title: 'RAPPORT Z · HORS LIVRAISONS' });
  await P.printDayReport({ report: report(300), title: 'RAPPORT Z · LIVRAISONS', noDrawer: true });
  const root = r.ctx.document.getElementById('kpr-print-root');
  const page = (px) => ({ classList: { contains: (c) => c === 'kpr-page' }, getBoundingClientRect: () => ({ height: px }) });
  root.children = [page(960), page(480)]; // 254 mm et 127 mm à 96 px/po
  r.run();
  assert.equal(seen.length, 1, 'une seule boîte');
  const { pages, css } = seen[0];
  assert.doesNotMatch(css, /mm auto/, 'plus de taille de page invalide');
  assert.match(css, /@page\{size:80mm \d+mm;/, 'page par défaut valide');
  const width = +((css.match(/\.kpr-ticket\{width:(\d+)mm/) || [])[1]);
  assert.ok(width > 0 && width <= 70, 'le ticket tient dans les 72 mm imprimables (' + width + ' mm)');
  assert.match(css, /white-space:pre-wrap/, 'un libellé long passe à la ligne');
  assert.match(pages, /@page kpr-p0\{size:80mm 262mm;/, 'ticket magasin : sa hauteur + la marge de coupe');
  assert.match(pages, /@page kpr-p1\{size:80mm 135mm;/, 'ticket livraisons : sa propre page');
  assert.match(pages, /nth-child\(1\)\{page:kpr-p0;\}/);
  assert.match(pages, /nth-child\(2\)\{page:kpr-p1;\}/);
  assert.equal(r.ctx.document.getElementById('kpr-print-pages'), null, 'les tailles partent avec le ticket');
}
{
  /* 58 mm : 48 mm imprimables. */
  const r = realm();
  let css = '';
  r.ctx.print = () => { css = r.ctx.document.getElementById('kpr-print-css').textContent; };
  r.ctx.localStorage.setItem('kiwiPrinterCfg', JSON.stringify({ paper: '58' }));
  await r.ctx.KiwiPrinter.printDayReport({ report: report(10), title: 'RAPPORT JOURNALIER', paper: '58' });
  r.run();
  assert.match(css, /@page\{size:58mm \d+mm;/);
  const width = +((css.match(/\.kpr-ticket\{width:(\d+)mm/) || [])[1]);
  assert.ok(width > 0 && width <= 46, '58 mm : ' + width + ' mm');
}

/* 24 déc. 2026 : quand l'imprimante du comptoir est réglée par poste (pont Android, relais, iPad), le Z ne savait pas
 * qu'elle existait et « Imprimer le rapport » ne sortait rien, dans les deux métiers. Il part maintenant par le même
 * chemin que le reçu, les deux tickets en un seul envoi. Le tableau de bord (`desk`) garde sa boîte d'impression : le
 * bureau du propriétaire n'imprime pas dans le magasin. */
{
  const counter = () => {
    const r = realm(), sent = [];
    r.ctx.localStorage.setItem('kiwiStationPrinters', JSON.stringify({ profiles: [{ id: 'p1', name: 'Comptoir', type: 'ip', ip: '192.168.1.199', port: 9100, paper: '58' }], bindings: { caisse: 'p1' } }));
    r.ctx.KiwiEscPos = { dayReport: (o) => { const b = new Uint8Array([o.title === 'RAPPORT Z · LIVRAISONS' ? 2 : 1]); b.paper = o.paper; papers.push(o.paper); return b; }, toB64: (b) => Array.from(b).join('+'), unsupportedLines: () => 0 };
    const papers = [];
    /* pas de pont sur cet appareil : le relais de la boutique dépose le papier chez le comptoir */
    r.ctx.fetch = (url, init) => { if (!String(url).includes('/api/print/jobs') || !init || !init.body) return Promise.reject(new Error('pas de pont ici')); sent.push(String(init.body)); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, id: 'j' + sent.length }) }); };
    return { r, sent, papers, P: r.ctx.KiwiPrinter };
  };
  const spin = async (r, done) => { for (let i = 0; i < 40; i++) { r.run(); await new Promise((ok) => setImmediate(ok)); } return done; };
  const till = counter();
  const src = fs.readFileSync('assets/pos-boutique/z-split.js', 'utf8').replace(/^export \{[^}]*\};?\s*$/m, '');
  vm.runInContext(src + ';globalThis.zPrintPairT = zPrintPair;', till.r.ctx);
  const print = (rep, copy, only) => till.P.printDayReport({ report: rep, title: only === 'delivery' ? 'RAPPORT Z · LIVRAISONS' : 'RAPPORT Z · HORS LIVRAISONS' });
  const res = await spin(till.r, till.r.ctx.zPrintPairT(print, { store: report(13150), delivery: report(0) }, ''));
  assert.ok(res.ok, 'le Z répond imprimé : ' + JSON.stringify(res));
  assert.equal(till.r.printed.length, 0, 'aucune boîte d’impression quand le comptoir a son imprimante');
  const z = till.sent.filter((b) => b.includes('192.168.1.199'));
  assert.equal(z.length, 1, 'un seul envoi à l’imprimante du comptoir : ' + till.sent.join(' '));
  assert.match(z[0], /1\+2/, 'les deux tickets dedans, magasin d’abord');
  assert.deepEqual(till.papers, ['58', '58'], 'à la largeur du rouleau de cette imprimante');
  const one = counter();
  assert.ok((await spin(one.r, one.P.printDayReport({ report: report(450), title: 'RAPPORT JOURNALIER' }))).ok);
  assert.equal(one.sent.filter((b) => b.includes('192.168.1.199')).length, 1, 'le Z du restaurant aussi');
  const desk = counter();
  await spin(desk.r, desk.P.printDayReport({ report: report(450), title: 'RAPPORT JOURNALIER', desk: true }));
  assert.equal(desk.sent.filter((b) => b.includes('192.168.1.199')).length, 0, 'le bureau n’imprime pas dans le magasin');
  assert.equal(desk.r.printed.length, 1, 'il ouvre sa boîte d’impression');
}

/* L'écran : les lignes et les deux chiffres d'après-clôture. */
{
  const src = fs.readFileSync('assets/pos-boutique/z-split.js', 'utf8').replace(/^export \{[^}]*\};?\s*$/m, '');
  const ctx = vm.createContext({ window: { KiwiCaisseLang: { get: () => 'fr', tr: (s) => s } } });
  ctx.globalThis = ctx;
  vm.runInContext(src + ';globalThis.Z = { zStoreHead, zDeliveryRows, zCloseTotals };', ctx);
  const fmt = (n) => n.toFixed(2) + ' MAD', esc = (s) => String(s).replace(/</g, '&lt;');
  assert.equal(JSON.stringify(ctx.Z.zStoreHead()), JSON.stringify(['Caisse · hors livraisons', '', false, 'head']));
  const rows = ctx.Z.zDeliveryRows({ txns: 3, items: 5, discounts: 0, delivery: 870 }, fmt);
  assert.equal(JSON.stringify(rows.map((x) => x[0])), JSON.stringify(['Livraisons', 'Ventes en livraison', 'Articles en livraison', 'Montant à recevoir']));
  assert.equal(rows.at(-1)[1], '870.00 MAD');
  const html = ctx.Z.zCloseTotals({ store: { net: 1200 }, delivery: { net: 0, receivable: 870 } }, 2070, fmt, esc);
  assert.match(html, /Caisse · hors livraisons.*1200\.00 MAD.*Livraisons · à recevoir.*870\.00 MAD/s);
  assert.doesNotMatch(html, /2070/, 'pas de total mélangé quand les deux tickets existent');
  assert.match(ctx.Z.zCloseTotals(null, 2070, fmt, esc), /2070\.00 MAD/);
  ctx.window.KiwiCaisseLang.get = () => 'en';
  assert.equal(ctx.Z.zStoreHead()[0], 'Till · excluding deliveries');
}
console.log('✓ z-two-tickets : deux tickets dans la même impression, écran en deux blocs');
