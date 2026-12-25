#!/usr/bin/env node
/* Le ticket en cours survit à la page, le tarif suit son ticket
 * (assets/retail-open-tickets.js, assets/till-price-list.js).
 *
 *   node tools/open-ticket-draft-test.mjs
 *
 * Relevé le 25 décembre 2026 sur une boutique d'essai :
 *   · la page de la caisse rechargée, tout le panier était à rescanner ;
 *   · un ticket mis de côté dont un article avait été supprimé ne se rouvrait
 *     plus, et le panier entier disparaissait de la liste ;
 *   · un ticket au prix de gros mis de côté : la cliente suivante payait le gros.
 * Chaque « page » d'ici est un vrai exemplaire du module, avec sa mémoire
 * d'onglet ; l'appareil porte le stockage et les verrous, comme un navigateur. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const moduleSource = read('assets/retail-open-tickets.js').replace(/^export \{([^}]*)\};?\s*$/m, 'globalThis.__x = {$1};');
assert.match(moduleSource, /globalThis\.__x = /, 'le module se charge comme un script');
const tick = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

/* ── l'appareil : un stockage, des verrous ── */
const boxOf = (map, limit = Infinity) => new Proxy({
  getItem: (k) => (map.has(k) ? map.get(k) : null),
  setItem: (k, v) => { if (String(v).length > limit.max) throw new Error('QuotaExceededError'); map.set(k, String(v)); },
  removeItem: (k) => { map.delete(k); },
}, { ownKeys: () => [...map.keys()], getOwnPropertyDescriptor: (_, k) => (map.has(k) ? { value: map.get(k), enumerable: true, configurable: true } : undefined) });
function device() {
  const held = new Map(), queue = [], dev = { store: new Map(), limit: { max: Infinity } };
  dev.free = (name, token) => { if (held.get(name)?.token !== token) return; held.delete(name); const i = queue.findIndex((w) => w.name === name && w.page.open); if (i >= 0) { const w = queue.splice(i, 1)[0]; grant(w); } };
  const grant = (w) => { const token = {}; held.set(w.name, { page: w.page, token }); Promise.resolve().then(() => w.fn({ name: w.name })).then(w.ok, w.no).finally(() => dev.free(w.name, token)); };
  dev.locks = (page) => ({ request: (name, a, b) => new Promise((ok, no) => {
    const fn = b || a, now = !b ? false : !!a.ifAvailable, w = { name, page, fn, ok, no };
    if (!held.has(name)) grant(w); else if (now) Promise.resolve(fn(null)).then(ok, no); else queue.push(w);
  }) });
  dev.close = (page) => { page.open = false; for (const [name, h] of [...held]) if (h.page === page) dev.free(name, h.token); };
  dev.copies = () => [...dev.store].filter(([k]) => k.startsWith('kiwi:ticketDraft')).map(([, v]) => JSON.parse(v));
  return dev;
}

/* ── une page de caisse : le vrai module, un ticket, un catalogue ── */
const SHELF = { robe: 420, foulard: 149.5, sac: 890 };
let sales = 0;
function page(dev, o = {}) {
  const p = { open: true, session: o.session || new Map(), shop: 'hanout', shelf: { ...SHELF }, stock: { robe: 5, foulard: 5, sac: 5 }, journal: o.journal || [], busy: false, price: null, says: [], held: [], gave: [], timers: [], screens: 0, day: () => true, ...o };
  p.ticket = { num: '', period: 202612, syncId: 'vente-' + ++sales, lines: [], client: null, remiseAuth: false };
  const move = (lines, by) => lines.forEach((l) => { if (l.pid in p.stock) p.stock[l.pid] += by * l.qty; });
  const ctx = vm.createContext({ window: { KiwiCloudDoc: p.cloud }, localStorage: boxOf(dev.store, dev.limit), sessionStorage: boxOf(p.session), navigator: o.locks === false ? {} : { locks: dev.locks(p) },
    setTimeout: (fn, ms) => p.timers.push({ fn, ms }), customElements: { get: () => null }, console });
  vm.runInContext(moduleSource, ctx);
  p.draw = () => p.desk.draft();
  p.desk = ctx.__x.openTickets({
    scope: o.scope || 'boutique', money: (n) => n + ' MAD', demo: () => !!o.demo, slug: () => p.shop, who: () => 'Sara', current: () => p.ticket, busy: () => p.busy,
    keep: ['num', 'period', 'syncId', 'numbering', 'numError'], blank: () => ({ lines: [], client: null, remiseAuth: false }),
    describe: (t) => ({ name: t.client || '', total: t.lines.reduce((s, l) => s + (p.shelf[l.pid] || 0) * l.qty, 0), count: t.lines.reduce((s, l) => s + l.qty, 0), items: t.lines.map((l) => (l.pid in p.shelf ? l.pid : '')) }),
    release: (lines) => move(lines, 1), hold: (lines, same) => { p.held.push(same ? 'même page' : 'liste'); move(lines, -1); }, giveBack: (lines) => p.gave.push(lines.map((l) => l.pid).join(' ')),
    after: (still) => { if (!still) p.screens++; p.draw(); },
    toast: (...a) => p.says.push(a.filter((x) => typeof x === 'string' && x !== 'warn').join(' / ')),
    today: (at) => p.day(at), sold: (kept) => p.journal.includes(kept.syncId), known: (l) => l.pid in p.shelf,
    price: { read: () => p.price, write: (x, ask) => { p.price = x ? { ...plain(x), ...(ask ? { asked: true } : {}) } : null; }, name: (x) => 'Tarif · ' + x.id, share: ({ approval, ...x }) => x },
  });
  p.add = (pid, qty = 1) => { p.ticket.lines.push({ pid, qty }); move([{ pid, qty }], -1); p.draw(); return p; };
  p.basket = () => p.ticket.lines.map((l) => l.pid + (l.qty > 1 ? '×' + l.qty : '')).join(' ');
  p.close = () => dev.close(p);
  /* la même page rechargée : même onglet, mémoire vide */
  p.reload = async (more = {}) => { const next = page(dev, { session: p.session, ...more }); next.draw(); await tick(1); p.close(); await tick(); return next; };
  p.wait = (ms) => { p.timers.splice(0).filter((x) => x.ms <= ms || (p.timers.push(x), false)).forEach((x) => x.fn()); };
  return p;
}
/* le document du magasin : chaque écriture arrive aux autres caisses */
function server() {
  const s = { doc: { list: [] }, tills: [] };
  s.cloud = { attach: (o) => { s.tills.push(o); return { bind() {}, push: () => { s.doc = plain(o.merge(o.read(), s.doc)); s.tills.forEach((x) => x !== o && x.write(plain(s.doc))); }, pull: async () => { o.write(plain(o.merge(o.read(), s.doc))); return true; } }; } };
  return s;
}
const start = async (dev, o) => { const p = page(dev, o); p.draw(); await tick(); return p; };
let n = 0;
const it = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };

console.log('\nLe panier en cours survit à la page');
await it('rechargée : mêmes lignes, même cliente, même remise, même numéro, réserve reprise', async () => {
  const dev = device(), a = await start(dev);
  assert.equal(dev.copies().length, 0, 'un ticket vide ne s’écrit pas');
  a.ticket.client = 'Leïla'; a.ticket.remise = { pct: 10 }; a.ticket.reward = { id: 'r1', reservation: 'resa-7' }; a.add('robe', 2).add('foulard');
  a.ticket.num = '1000'; a.draw();
  const id = a.ticket.syncId, b = await a.reload();
  assert.equal(b.basket(), 'robe×2 foulard');
  assert.deepEqual(plain([b.ticket.client, b.ticket.remise, b.ticket.num, b.ticket.syncId, b.ticket.period]), ['Leïla', { pct: 10 }, '1000', id, 202612], 'la vente garde son identité : rien ne se compte deux fois');
  assert.equal(b.ticket.reward.reservation, 'resa-7', 'la récompense réservée se rejoue');
  assert.deepEqual([b.stock.robe, b.stock.foulard], [3, 4], 'les pièces du ticket sont réservées');
  assert.deepEqual([b.says, b.screens], [['Ticket en cours retrouvé / 3 articles · 989.5 MAD'], 0], 'on le dit, sans changer d’écran');
  assert.equal(dev.copies().length, 1, 'une copie, la sienne');
  const c = await b.reload(); assert.equal(c.basket(), 'robe×2 foulard', 'et encore une fois');
});
await it('vendu, vidé, ou d’un autre jour : il ne revient pas', async () => {
  const dev = device(), a = (await start(dev)).add('robe');
  const b = await a.reload({ journal: [a.ticket.syncId] });
  assert.deepEqual([b.basket(), dev.copies().length, b.says], ['', 0, []], 'déjà au journal');
  b.add('sac'); const c = await b.reload({ day: () => false });
  assert.deepEqual([c.basket(), dev.copies().length], ['', 0], 'la journée est finie');
  c.add('sac'); c.ticket.lines = []; c.draw();
  assert.equal(dev.copies().length, 0, 'vidé');
});
await it('deux onglets : chacun son panier, celui d’un onglet fermé n’est pas perdu', async () => {
  const dev = device(), a = (await start(dev)).add('robe'), b = await start(dev);
  assert.deepEqual([a.basket(), b.basket()], ['robe', '']);
  b.add('foulard'); assert.equal(dev.copies().length, 2);
  a.close(); await tick(); assert.equal(b.basket(), 'foulard', 'rien ne saute dans un ticket commencé');
  const c = await start(dev); assert.deepEqual([c.basket(), b.basket()], ['robe', 'foulard'], 'le premier onglet rouvert retrouve le sien');
});
await it('onglet dupliqué : il ne prend pas le panier de l’autre, il l’hérite s’il se ferme', async () => {
  const dev = device(), a = (await start(dev)).add('robe'), twin = await start(dev, { session: new Map(a.session) });
  assert.deepEqual([a.basket(), twin.basket(), twin.says], ['robe', '', []]);
  a.close(); await tick(); assert.equal(twin.basket(), 'robe');
});
await it('deux paniers pour une seule page : le second attend dans les tickets ouverts', async () => {
  const dev = device(), a = (await start(dev)).add('robe'), b = (await start(dev)).add('foulard', 2); a.close(); b.close(); await tick();
  const c = await start(dev);
  assert.ok(['robe', 'foulard×2'].includes(c.basket()));
  assert.equal(c.desk.list().length, 1);
  assert.match(c.says[1], /^Ticket gardé ouvert \/ (1 article · 420|2 articles · 299) MAD$/, 'et on dit où il est');
  assert.equal(dev.copies().length, 1);
  assert.ok(!('kept' in JSON.parse(dev.store.get('kiwi:openTickets:v1:hanout')).list[0]), 'la liste partagée ne porte ni numéro ni identifiant de vente');
});
await it('ce que la tablette a gardé compté ne se recompte pas, et se rend si le panier n’est pas repris', async () => {
  const dev = device(), a = (await start(dev)).add('robe'), b = await a.reload();
  assert.deepEqual([b.held, b.gave], [['même page'], []], 'la caisse sait que ces pièces sont déjà sorties');
  b.desk.park(); await b.desk.resume(b.desk.list()[0].id); assert.equal(b.held.at(-1), 'liste', 'un ticket rouvert de la liste se réserve en entier');
  const paid = await b.reload({ journal: [b.ticket.syncId] }); assert.deepEqual([paid.held, paid.gave], [[], []], 'payé : ces pièces sont vendues');
  paid.add('sac'); const next = await paid.reload({ day: () => false }); assert.deepEqual([next.held, next.gave], [[], ['sac']], 'ni payé ni repris le lendemain : elles reviennent au rayon');
  next.close(); await tick();
  const one = (await start(dev)).add('robe'), two = (await start(dev)).add('foulard'); one.close(); two.close(); await tick();
  const c = await start(dev); assert.deepEqual([c.held, c.gave.length], [['même page'], 1], 'le second panier attend dans la liste, ses pièces rendues');
});
await it('un navigateur sans verrous le garde aussi', async () => {
  const dev = device(), a = (await start(dev, { locks: false })).add('sac'), b = await a.reload({ locks: false });
  assert.equal(b.basket(), 'sac');
});
await it('un échange ouvert, puis fermé : le panier revient après', async () => {
  const dev = device(), a = (await start(dev)).add('robe'), b = await a.reload({ busy: true });
  assert.deepEqual([b.basket(), dev.copies().length], ['', 1], 'il attend');
  b.busy = false; b.draw(); assert.equal(b.basket(), 'robe');
});
await it('un autre magasin sur la même tablette, ou la démo : jamais ce panier', async () => {
  const dev = device(), a = (await start(dev)).add('robe'), other = await a.reload({ shop: 'voisin' });
  assert.equal(other.basket(), ''); other.close(); await tick();
  const home = await start(dev, { scope: 'maison' }); assert.equal(home.basket(), '', 'ni l’autre métier'); home.close(); await tick();
  const demo = await start(dev, { demo: true }); demo.add('sac'); assert.deepEqual([demo.basket(), dev.copies().length], ['sac', 1], 'la démo n’écrit rien');
  const back = await start(dev); assert.equal(back.basket(), 'robe', 'il attendait sa boutique');
});
await it('stockage plein : pas de copie plutôt qu’un vieux panier', async () => {
  const dev = device(), a = (await start(dev)).add('robe');
  dev.limit.max = 40; a.add('foulard');
  assert.equal(dev.copies().length, 0);
  assert.equal(a.basket(), 'robe foulard', 'la vente continue');
});

console.log('\nUn article parti du catalogue');
await it('au démarrage : on attend le catalogue, puis on nomme ce qui manque', async () => {
  const dev = device(), a = (await start(dev)).add('robe').add('sac'), id = a.ticket.syncId;
  const late = await a.reload({ shelf: {} });
  assert.deepEqual([late.basket(), late.says, dev.copies().length], ['', [], 1], 'le catalogue n’est pas là : rien n’est jeté');
  late.shelf = { ...SHELF }; late.draw(); assert.equal(late.basket(), 'robe sac', 'il arrive : le panier aussi');
  const b = await late.reload({ shelf: { robe: 420 } }); assert.equal(b.basket(), '');
  b.wait(15000); assert.deepEqual([b.basket(), b.ticket.syncId], ['robe', id]);
  assert.deepEqual(b.says, ['Article retiré du catalogue / Retiré du ticket : sac', 'Ticket en cours retrouvé / 1 article · 420 MAD']);
  const c = await b.reload({ shelf: { foulard: 1 } }); c.wait(15000);
  assert.deepEqual([c.basket(), c.says, dev.copies().length], ['', ['Les articles de ce ticket ne sont plus au catalogue / robe'], 0]);
});
await it('mis de côté : il s’ouvre avec le reste, et reste dans la liste s’il ne reste rien', async () => {
  const dev = device(), a = (await start(dev)).add('robe').add('sac'); a.desk.park(); a.add('foulard'); a.desk.park();
  const [scarf, two] = a.desk.list().sort((x, y) => x.count - y.count);
  delete a.shelf.sac; delete a.shelf.foulard;
  assert.equal(await a.desk.resume(scarf.id), false);
  assert.deepEqual([a.says.at(-1), a.basket(), a.desk.list().length], ['Les articles de ce ticket ne sont plus au catalogue / foulard', '', 2], 'rien de perdu');
  assert.equal(await a.desk.resume(two.id), true);
  assert.deepEqual([a.basket(), a.says.slice(-2)], ['robe', ['Ticket rouvert / ', 'Article retiré du catalogue / Retiré du ticket : sac']]);
  assert.equal(a.desk.list().length, 1);
});

console.log('\nLe tarif suit son ticket');
const GROS = { id: 'gros', approval: 'preuve', approvedBy: 'Rachid', at: 1 };
await it('mis de côté : la cliente suivante paie le prix affiché ; rouvert, le gros revient', async () => {
  const dev = device(), a = await start(dev); a.price = { ...GROS }; a.add('robe');
  a.desk.park(); assert.equal(a.price, null, 'la suivante est au prix principal');
  const held = a.desk.list()[0]; assert.deepEqual(plain(held.price), { id: 'gros', approvedBy: 'Rachid', at: 1 });
  await a.desk.resume(held.id);
  assert.deepEqual(plain(a.price), { ...GROS, asked: true }, 'rouvert ici, avec son accord ; la caisse juge s’il est trop vieux');
  a.desk.park(); a.add('sac'); await a.desk.resume(a.desk.list()[0].id);
  const other = a.desk.list(); assert.deepEqual([a.basket(), a.price.id, other.length, other[0].price], ['robe', 'gros', 1, undefined], 'chacun le sien');
});
await it('l’accord du responsable reste sur la caisse où il a été donné', async () => {
  const shop = server(), A = device(), B = device(), has = (dev) => [...dev.store.values()].join().includes('preuve');
  let a = await start(A, { cloud: shop.cloud }); const b = await start(B, { cloud: shop.cloud }); a.desk.list(); b.desk.list();
  a.price = { ...GROS }; a.add('robe'); a.desk.park();
  assert.deepEqual([shop.doc.list.length, JSON.stringify(shop.doc).includes('preuve'), has(A), has(B)], [1, false, true, false], 'la liste du magasin dit le tarif, pas l’accord');
  const id = b.desk.list()[0].id;
  a = await a.reload({ cloud: shop.cloud }); b.add('sac'); b.desk.park(); assert.equal(a.desk.list().length, 2, 'une écriture d’une autre caisse arrive');
  await a.desk.resume(id); assert.deepEqual(plain(a.price), { ...GROS, asked: true }, 'ici, il revient avec son ticket, page rechargée ou non');
  assert.deepEqual(JSON.parse(A.store.get('kiwi:openTickets:v1:hanout')).own, {}, 'et ne traîne pas après');
  a.desk.park(); const again = b.desk.list().find((e) => e.price).id;
  await b.desk.resume(again); assert.deepEqual(plain(b.price), { id: 'gros', approvedBy: 'Rachid', at: 1, asked: true }, 'ailleurs, il arrive sans : cette caisse demandera le code');
  assert.deepEqual([JSON.parse(A.store.get('kiwi:openTickets:v1:hanout')).own, a.desk.list().some((e) => e.id === again)], [{}, false], 'repris ailleurs, l’accord part d’ici aussi');
  b.desk.park(); const slipped = b.desk.list().find((e) => e.price); slipped.price.approval = 'preuve'; a.desk.list().find((e) => e.id === slipped.id).price.approval = 'preuve';
  await a.desk.resume(slipped.id); assert.equal('approval' in a.price, false, 'un accord trouvé dans la liste partagée ne compte jamais');
});
await it('page rechargée : le tarif revient sans redemander le code', async () => {
  const dev = device(), a = await start(dev); a.price = { ...GROS }; a.draw();
  assert.equal(dev.copies().length, 1, 'choisi avant le premier article, il se garde déjà');
  a.add('robe'); const b = await a.reload(); assert.deepEqual(plain(b.price), GROS);
});
{
  /* le vrai module de tarifs : rendre un tarif, redemander un accord trop vieux */
  const store = new Map(), asks = []; let clock = Date.parse('2026-12-25T12:00:00Z');
  const snapshot = { ok: true, at: 1, lists: [{ id: 'main', name: 'Prix principal', isMain: true }, { id: 'pl_gros', name: 'Gros', channels: ['till'] }, { id: 'pl_haut', name: 'Aéroport', channels: ['till'] }], prices: { pl_gros: { robe: 30000 }, pl_haut: { robe: 50000 } }, free: {}, clients: { grossiste: 'pl_gros' } };
  const win = { KiwiLive: { merchant: () => 'hanout' }, KiwiEnv: { isReal: () => true }, KiwiCaissePairing: { lastManager: () => ({ name: 'Rachid', approval: 'preuve-' + asks.length }) }, KiwiCaisseLang: { get: () => 'fr' },
    requireManager: (label, ok, ctx) => { asks.push(ctx.listId); ok(); }, addEventListener() {} };
  const ctx = vm.createContext({ window: win, document: { addEventListener() {}, hidden: false, getElementById: () => ({}), head: { appendChild() {} } }, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    fetch: async () => ({ ok: true, json: async () => snapshot }), setInterval: () => 0, setTimeout: (fn) => fn(), Date: class extends Date { static now() { return clock; } }, console });
  vm.runInContext(read('assets/till-price-list.js'), ctx); await tick();
  const T = win.KiwiTillPriceList;
  await it('le tarif rendu porte la même preuve ; au-delà de quatre heures le code se redemande', async () => {
    assert.equal(T.held(), null, 'au principal, rien à garder');
    T.choose('pl_gros'); const was = plain(T.held()); T.reset();
    assert.deepEqual([T.current().isMain, was.id, was.approval], [true, 'pl_gros', 'preuve-1']);
    T.rehold(was, true); assert.deepEqual([T.saleFields().priceListApproval, asks.length], ['preuve-1', 1], 'le même accord, sans code');
    clock += 4 * 3600000 + 1; T.reset(); T.rehold(was, true);
    assert.deepEqual([T.saleFields().priceListApproval, asks.length], ['preuve-2', 2], 'un accord périmé ne passe pas en silence');
    T.reset(); T.rehold(was, false); assert.deepEqual([T.current().id, asks.length], ['pl_gros', 2], 'après un simple rechargement, on ne redemande pas');
    assert.equal(T.nameIn(was), 'Tarif · Gros');
    T.rehold({ id: 'supprimé' }, true); assert.deepEqual([T.current().isMain, T.nameIn({ id: 'supprimé' })], [true, ''], 'un tarif supprimé : le principal');
    T.rehold(null, true); assert.ok(T.current().isMain);
  });
  await it('le code se redemande selon ce que le tarif fait, pas selon ce que le ticket raconte', async () => {
    T.apply({ robe: { id: 'robe', price: 420 } }); T.choose('pl_gros'); const here = plain(T.held()), away = plain(T.shared(here)), codes = (was) => { const n0 = asks.length; T.reset(); T.rehold(was, true); return [asks.length - n0, T.current().id]; };
    assert.deepEqual([here.approval.startsWith('preuve-'), 'approval' in away, away.id], [true, false, 'pl_gros']);
    assert.deepEqual(codes(here), [0, 'pl_gros'], 'donné ici, à l’instant');
    assert.deepEqual(codes(away), [1, 'pl_gros'], 'venu d’une autre caisse');
    assert.deepEqual(codes({ ...here, approval: '' }), [0, 'pl_gros'], 'donné ici sans internet : pas de preuve, mais un accord');
    assert.deepEqual(codes({ id: 'pl_gros', why: 'client', approval: '', approvedBy: '', clientId: 'grossiste' }), [1, 'pl_gros'], 'un tarif de fiche qui s’est mis à baisser les prix pendant l’attente');
    assert.deepEqual(codes({ id: 'pl_haut', why: 'manager', approvedBy: 'Rachid', clientId: '' }), [0, 'pl_haut'], 'un tarif plus cher n’a besoin de personne');
    win.requireManager = (label, ok, info) => { asks.push(info.listId); }; assert.deepEqual(codes(away), [1, 'main'], 'code refusé : le prix principal');
  });
}
console.log(`\n✅ open-ticket-draft-test: ${n} cas`);
