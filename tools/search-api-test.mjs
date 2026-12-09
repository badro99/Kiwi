/* ⌘K sur le serveur (functions/api/search.js, assets/search-records.js ; audit du
 * 9 déc. 2026) : ventes des 180 derniers jours par ticket, article ou montant exact,
 * commandes en ligne et QR par numéro, nom ou téléphone, carnet de clients ;
 * un seul commerce, plafonné, sans code ; la palette ouvre la fiche, pas une liste. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { searchFor, onRequestGet, amountCents, likeOf, phoneDigits, saleLines, CAP, SALES_DAYS } from '../functions/api/search.js';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const DAY = 86400000, now = Date.UTC(2026, 11, 9, 12);
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync('schema.sql', 'utf8'));
  const q = (sql, ...a) => db.prepare(sql).run(...a);
  const sale = (id, m, ref, label, lines, cents, ts, extra = {}) => q(`INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, void_ts, void_reason, seller_name)
    VALUES (?, ?, ?, ?, 'cash', ?, ?, ?, ?, ?, ?, ?)`, id, m, Math.round(cents / 100), cents, label, ref, ts, JSON.stringify(lines), extra.void || null, extra.reason || null, extra.seller || '');
  sale('s1', 'shop', 'T-1042', 'Chemise lin +1', [{ n: 'Chemise lin', q: 1, t: 450, u: '450' }, { n: 'Ceinture', q: 2, t: 200 }], 65000, now - 40 * DAY, { seller: 'Nadia' });
  sale('s2', 'shop', 'Table 5 #33', 'Table 5 #33', [{ name: 'Tajine', qty: 2, price: 85 }], 17000, now - 2 * DAY, { void: now - DAY, reason: 'erreur' });
  sale('s3', 'shop', 'T-0001', 'Chemise ancienne', [{ n: 'Chemise', q: 1, t: 99 }], 9900, now - 200 * DAY);   // over 180 days
  sale('s4', 'other', 'T-1042', 'Chemise lin', [{ n: 'Chemise lin', q: 1, t: 450 }], 45000, now - DAY);       // another shop
  sale('s5', 'shop', 'T-2000', 'Café', [], 1250, now - 3 * DAY);
  for (let i = 0; i < 15; i++) sale('m' + i, 'shop', 'M-' + i, 'Menu midi', [{ n: 'Menu midi', q: 1, t: 60 }], 6000, now - i * 3600e3);
  q(`INSERT INTO web_orders (id, merchant, number, client_ref, customer, lines, subtotal_cents, total_cents, created_ts, status)
    VALUES ('w1', 'shop', 'W-77', 'cr1', ?, ?, 30000, 30000, ?, 'pending')`, JSON.stringify({ name: 'Mahmoud Jabri', phone: '+212666029425', address: 'Villa 26' }), JSON.stringify([{ name: 'Reversible Jackett', qty: 1, unitPrice: 300, options: 'Beige / M' }]), now - 3600e3);
  q(`INSERT INTO orders (id, merchant, number, mode, total, lines, status, created_ts, updated_ts, customer)
    VALUES ('o1', 'shop', 58, 'delivery', 120, ?, 'accepted', ?, ?, ?)`, JSON.stringify([{ name: 'Pizza', qty: 1, price: 120 }]), now - 7200e3, now - 7200e3, JSON.stringify({ name: 'Souad', phone: '0661 23 45 67' }));
  const client = (id, m, name, phone, email, deleted = 0) => q(`INSERT INTO clients (merchant, id, name, phone, email, city, visits, spend_cents, last_seen, deleted)
    VALUES (?, ?, ?, ?, ?, 'Tanger', 3, 120000, ?, ?)`, m, id, name, phone, email, now - DAY, deleted);
  client('c1', 'shop', 'Souad Benali', '06 61 23 45 67', 'souad@example.com');
  client('c2', 'shop', 'Karim', '+212 7 00 00 00 01', '');
  client('c3', 'shop', 'Souad Effacée', '0600000000', '', 1);
  client('c4', 'other', 'Souad Ailleurs', '0661234567', '');
  return { prepare(sql) { let args = []; const st = { bind(...v) { args = v; return st; }, async all() { return { results: db.prepare(sql).all(...args) }; } }; return st; } };
}

await ok('query helpers: amounts, LIKE escaping, Moroccan phone forms', () => {
  assert.equal(amountCents('120'), 12000); assert.equal(amountCents('120,5'), 12050); assert.equal(amountCents('120.50 MAD'), 12050); assert.equal(amountCents('12 dh'), 1200);
  assert.equal(amountCents('chemise'), null); assert.equal(amountCents('1.2.3'), null);
  assert.equal(likeOf('100%_a'), '%100\\%\\_a%');
  assert.equal(phoneDigits('06 61 23'), '066123'); assert.equal(phoneDigits('+212 661'), '0661'); assert.equal(phoneDigits('chemise'), ''); assert.equal(phoneDigits('12'), '');
  assert.deepEqual(saleLines(JSON.stringify([{ n: 'A', q: 2, t: 10 }, { name: 'B', qty: 1, price: 5, options: 'XL' }, { x: 1 }, 'bad'])),
    [{ name: 'A', qty: 2, total: 10, opts: '' }, { name: 'B', qty: 1, total: 5, opts: 'XL' }]);
  assert.deepEqual(saleLines('{not json'), []);
});
await ok('sales: by ticket, label, line name or exact amount, this shop and 180 days only', async () => {
  const db = fixture();
  const ref = await searchFor(db, 'shop', 'T-1042', now);
  assert.deepEqual(ref.sales.map((s) => s.id), ['s1'], 'not the other shop’s T-1042');
  assert.deepEqual(ref.sales[0].lines, [{ name: 'Chemise lin', qty: 1, total: 450, opts: '' }, { name: 'Ceinture', qty: 2, total: 200, opts: '' }]);
  assert.equal(ref.sales[0].seller, 'Nadia'); assert.equal(ref.sales[0].cents, 65000);
  assert.deepEqual((await searchFor(db, 'shop', 'ceinture', now)).sales.map((s) => s.id), ['s1'], 'a line inside the ticket');
  assert.deepEqual((await searchFor(db, 'shop', 'chemise', now)).sales.map((s) => s.id), ['s1'], 'older than ' + SALES_DAYS + ' days is left out');
  assert.deepEqual((await searchFor(db, 'shop', '12,50', now)).sales.map((s) => s.id), ['s5'], 'the exact amount');
  assert.deepEqual((await searchFor(db, 'shop', '450', now)).sales.map((s) => s.id), [], 'a number is not a price inside a line');
  assert.deepEqual((await searchFor(db, 'shop', '1042', now)).sales.map((s) => s.id), ['s1'], 'a number still finds its ticket');
  const t = (await searchFor(db, 'shop', 'tajine', now)).sales[0];
  assert.ok(t.voided > 0 && t.voidReason === 'erreur', 'a cancelled sale says so');
  const many = await searchFor(db, 'shop', 'menu midi', now);
  assert.equal(many.sales.length, CAP, 'capped'); assert.equal(many.sales[0].id, 'm0', 'newest first');
});
await ok('orders: online and QR, by number, customer or phone however it is typed', async () => {
  const db = fixture();
  assert.deepEqual((await searchFor(db, 'shop', 'W-77', now)).orders.map((o) => o.id), ['w1']);
  const jab = (await searchFor(db, 'shop', 'jabri', now)).orders[0];
  assert.deepEqual({ src: jab.source, name: jab.customer.name, lines: jab.lines[0].name, cents: jab.cents }, { src: 'web', name: 'Mahmoud Jabri', lines: 'Reversible Jackett', cents: 30000 });
  assert.ok(!JSON.stringify(jab).includes('Villa'), 'the address stays on the order page');
  assert.deepEqual((await searchFor(db, 'shop', '58', now)).orders.map((o) => o.id), ['o1']);
  assert.equal((await searchFor(db, 'shop', 'pizza', now)).orders[0].cents, 12000);
});
await ok('clients: by name, e-mail or phone in any spacing, deleted and foreign ones left out', async () => {
  const db = fixture();
  assert.deepEqual((await searchFor(db, 'shop', 'souad', now)).clients.map((c) => c.id), ['c1']);
  assert.deepEqual((await searchFor(db, 'shop', '0661234', now)).clients.map((c) => c.id), ['c1'], 'typed without spaces');
  assert.deepEqual((await searchFor(db, 'shop', '+212 700', now)).clients.map((c) => c.id), ['c2'], 'typed with the country code');
  assert.deepEqual((await searchFor(db, 'shop', 'example.com', now)).clients.map((c) => c.id), ['c1']);
  assert.deepEqual(await searchFor(db, 'shop', 'a', now), { q: 'a', sales: [], orders: [], clients: [] }, 'one letter asks nothing');
  assert.deepEqual((await searchFor(db, 'shop', '%', now)).clients, [], 'a wildcard is a character');
});
await ok('the route: bad slug, no session, permissions, fast-route table', async () => {
  const env = { DB: fixture(), AUTH_SECRET: 'x'.repeat(40) };
  assert.equal((await onRequestGet({ request: new Request('https://x/api/search?merchant=../x&q=ab'), env })).status, 400);
  assert.equal((await onRequestGet({ request: new Request('https://x/api/search?merchant=shop&q=ab'), env })).status, 403);
  assert.match(fs.readFileSync('functions/api/_permissions.js', 'utf8'), /\['\/api\/search', 'GET', 'reports\.revenue'\]/);
  assert.match(fs.readFileSync('functions/auth/_session-tier.js', 'utf8'), /\['\/api\/search', 'manager'\]/);
  assert.match(fs.readFileSync('functions/_fast-routes.js', 'utf8'), /api\/search\.js/);
});

/* ── the palette side ──────────────────────────────────────────────────── */
function records(lang = 'fr', calls = [], extra = {}) {
  const window = { KiwiI18n: { getLang: () => lang }, Kiwi: { handlers: {
    'bqx-open': (_e, id) => calls.push(['bqx-open', id]), 'nav-transactions-day': (_e, d) => calls.push(['day', d]),
    'clients-directory': (_e, id) => calls.push(['clients', id]), 'nav-equipe': () => calls.push(['equipe']),
  }, drawer: (o) => { calls.push(['drawer', o]); return { el: { addEventListener() {} }, close() {} }; } }, ...extra };
  vm.runInNewContext(fs.readFileSync('assets/search-records.js', 'utf8'), { window, setTimeout: (f) => { calls.push(['timeout']); return 0; }, clearTimeout() {}, Intl, Date });
  return window.KiwiSearchRecords;
}
await ok('each local result opens its own record, not a list page', () => {
  const calls = [], R = records('fr', calls);
  const idx = [
    { group: 'sale', rec: { id: 's1', ref: 'T-1042', label: 'Chemise', amount: 650, ts: now, method: 'cash', lines: [{ name: 'Chemise lin', qty: 1, price: 450 }] }, extra: 'Chemise lin' },
    { group: 'product', rec: { id: 'p9', name: 'Chemise', priceMAD: 450, categoryId: 'c' } },
    { group: 'client', rec: { id: 'c1', name: 'Souad' } },
  ];
  R.decorate(idx);
  assert.ok(idx[0].extra.includes('T-1042'), 'the ticket ref becomes searchable');
  idx[0].run();
  const d = calls.find((c) => c[0] === 'drawer')[1];
  assert.ok(d.title === 'Chemise' && d.body.includes('T-1042') && d.body.includes('Chemise lin') && d.body.includes('Espèces') && d.foot.includes('Voir la journée'));
  idx[1].run(); assert.deepEqual(calls.at(-1), ['bqx-open', 'p9'], 'the product sheet itself');
  idx[2].run(); assert.deepEqual(calls.find((c) => c[0] === 'clients'), ['clients', 'c1'], 'the client’s card in the directory');
  assert.equal(R._tillDay(new Date(2026, 11, 9, 3).getTime()), '2026-12-08', 'a 3 am sale belongs to the evening before');
  assert.equal(R._tillDay(new Date(2026, 11, 9, 6).getTime()), '2026-12-09');
});
await ok('server results become palette rows, never twice, in three languages', () => {
  for (const [lang, word] of [['fr', 'historique'], ['en', 'history'], ['ar', 'السجل']]) {
    const R = records(lang);
    const idx = [{ group: 'sale', rec: { id: 's1', ref: 'T-1042' } }];
    R.decorate(idx);
    const body = { q: 'chem', sales: [{ id: 's1', ref: 'T-1042', ts: now, cents: 100, lines: [] }, { id: 's9', ref: 'T-9', label: 'Chemise', ts: now, cents: 45000, method: 'card', lines: [{ name: 'Chemise', qty: 1, total: 450 }] }],
      orders: [{ source: 'web', id: 'w1', number: 'W-77', status: 'pending', ts: now, cents: 30000, customer: { name: 'Mahmoud', phone: '+212666' }, lines: [] }],
      clients: [{ id: 'c1', name: 'Souad', phone: '0661', city: 'Tanger' }] };
    const rows = R._entriesFrom(body, idx);
    assert.deepEqual(Array.from(rows, (r) => r.group), ['sale', 'sale', 'client'], lang + ': the local sale is not repeated');
    assert.ok(rows[0].sub.includes(word) && rows[0].extra.includes('chem'), lang);
    assert.equal(R._entriesFrom(body, idx).length, 0, 'a second answer adds nothing');
    for (const r of rows) assert.ok(!/—|undefined|NaN|\{\w+\}/.test(r.title + r.sub + (r.amount || '')), lang + ' clean ' + r.title + r.sub);
  }
});
await ok('the demo keeps its local search: no call without a real session', () => {
  const calls = [], R = records('fr', calls, { KiwiEnv: { isReal: () => false } });
  R.remote('chemise', [], () => calls.push(['add']), () => calls.push(['status']));
  assert.deepEqual(calls, []);
  const src = fs.readFileSync('assets/search-records.js', 'utf8');
  assert.ok(!/—/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')) && !/font-style:\s*italic/.test(src));
  const startup = fs.readFileSync('assets/pages/dashboard-startup.js', 'utf8'), sw = fs.readFileSync('kiwi-sw.js', 'utf8');
  const v = (startup.match(/'assets\/search-records\.js\?v=(\d+)'/) || [])[1];
  assert.ok(v && sw.includes(`'/assets/search-records.js?v=${v}'`), 'loaded with the dashboard and precached at the same stamp');
});

console.log(`search-api: ${n} passed`);
