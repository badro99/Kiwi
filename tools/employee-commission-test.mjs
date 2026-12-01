/* App employé › « Mes ventes » : le vendeur voit ses ventes et sa commission
 * du mois (Fable, 1er déc. 2026 : « la commission n'entre ni dans la paie ni
 * dans l'appli employé »).
 *
 * Sur la vraie base (schema.sql) et les vraies routes : le propriétaire
 * enregistre l'équipe par /api/store, la vendeuse se connecte par
 * /api/employee, les ventes sont dans `sales`.
 *   - le sondage dit seulement si la carte existe (sellerCommission), sans chiffre :
 *     le calcul ne se fait qu'à la demande (?view=commission) ;
 *   - la vendeuse lit SES tickets, ventes nettes et commission du mois, les
 *     mêmes que le propriétaire dans Équipe › Commissions, rien d'une collègue ;
 *   - sans taux, ou commerce sans l'option : aucune carte, aucun chiffre ;
 *   - sans session : 401 ;
 *   - la carte (assets/serveur/my-commission.js) s'affiche sous les heures,
 *     en français, anglais et arabe, et se cache quand l'option s'éteint.
 * Codes de test générés ici, jamais imprimés. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost as storePost } from '../functions/api/store.js';
import { onRequestGet as employeeGet, onRequestPost as employeePost } from '../functions/api/employee.js';
import { onRequestGet as commissionsGet } from '../functions/api/commissions.js';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { businessDate, businessBoundary, addBusinessDays } from '../functions/api/_business-day.js';

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed += 1; console.log('  ✓ ' + m); };

const AUTH_SECRET = 'employee-commission-secret-0123456789';
const SHOP = 'test-kiwi-commission';
const zone = 'Africa/Casablanca';
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync('schema.sql', 'utf8'));
db.prepare("INSERT INTO accounts (id,email,business,salt,hash,created_ts,status) VALUES ('acc-1','o@example.test','TEST KIWI','s','h',1,'active')").run();
db.prepare("INSERT INTO merchant_config (merchant,features,plan,type,account_id,name,status,till_epoch,updated_ts) VALUES (?, ?, 'plus', 'boutique', 'acc-1', 'TEST KIWI', 'active', 0, 1)").run(SHOP, JSON.stringify({ sellerCommissions: true }));
const env = { AUTH_SECRET, DB: {
  prepare(q) {
    const st = db.prepare(q);
    const bound = (p) => ({
      async first() { const row = st.get(...p.map((v) => (v === undefined ? null : v))); return row === undefined ? null : row; },
      async all() { return { results: st.all(...p.map((v) => (v === undefined ? null : v))) }; },
      async run() { const r = st.run(...p.map((v) => (v === undefined ? null : v))); return { meta: { changes: r.changes }, success: true }; },
    });
    return { bind(...p) { return bound(p); }, ...bound([]) };
  },
  async batch(stmts) { db.exec('BEGIN'); try { const out = []; for (const s of stmts) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; } },
} };

const code = () => String(1000 + Math.floor(Math.random() * 8999));
const salmaCode = code(), raniaCode = code() === salmaCode ? '7' + salmaCode.slice(1) : code();
const member = (id, first, email, pin, extra = {}) => ({ id, firstName: first, lastName: 'T.', email, function: 'Vendeuse', department: 'Boutique', pinCode: pin, password: pin, ...extra });
const owner = sessionCookie(await makeSession('acc-1', AUTH_SECRET));
const team = { members: [member('mem-salma', 'Salma', 'salma@example.test', salmaCode, { commissionRate: 5 }), member('mem-rania', 'Rania', 'rania@example.test', raniaCode === salmaCode ? '1111' : raniaCode)], hours: {}, shifts: {} };
const saved = await storePost({ request: new Request('https://k/api/store', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: owner, 'CF-Connecting-IP': '10.9.9.9' },
  body: JSON.stringify({ feature: 'team', merchant: SHOP, data: team, baseRev: 0 }) }), env });
assert.equal(saved.status, 200, 'owner saves the team');
const login = async (email, pin) => {
  const res = await employeePost({ request: new Request('https://k/api/employee', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.1.1.' + email.length },
    body: JSON.stringify({ action: 'login', email, pin }) }), env });
  assert.equal(res.status, 200, 'login ' + email);
  return (res.headers.get('Set-Cookie') || '').split(';')[0];
};
const salma = await login('salma@example.test', salmaCode);
const rania = await login('rania@example.test', team.members[1].pinCode);
const get = async (cookie, q = '') => { const r = await employeeGet({ request: new Request('https://k/api/employee' + q, { headers: { Cookie: cookie, 'CF-Connecting-IP': '10.1.1.1' } }), env }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

/* Sales: this month for Salma and Rania, one refund on Salma's, one Salma sale last month. */
const today = businessDate(Date.now(), 5, zone);
const monthStart = today.slice(0, 8) + '01';
const at = businessBoundary(today, 5, zone) + 60e3;
const sale = (id, cents, sellerId, sellerName, ts = at) => db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ts, seller_id, seller_name) VALUES (?,?,?,?,?,?,?,?)').run(id, SHOP, Math.round(cents / 100), cents, 'cash', ts, sellerId, sellerName);
sale('a1', 100000, 'mem-salma', 'Salma T.');
sale('a2', 40000, 'mem-salma', 'Salma T.');
sale('b1', 900000, 'mem-rania', 'Rania T.');
sale('old', 777700, 'mem-salma', 'Salma T.', businessBoundary(addBusinessDays(monthStart, -3), 5, zone) + 60e3);
db.prepare("INSERT INTO sale_audit (merchant, sale_id, action, amount, amount_cents, ts) VALUES (?, 'a2', 'refund', 100, 10000, ?)").run(SHOP, at + 1000);

/* 1 · the poll only says whether the card exists */
const poll = await get(salma);
ok(poll.status === 200 && poll.body.sellerCommission && poll.body.sellerCommission.rate === 5, 'the poll tells Salma her card exists, with her rate');
ok(!JSON.stringify(poll.body.sellerCommission).match(/Cents|tickets/), 'the poll carries no sales figure (they are computed on demand)');
ok((await get(rania)).body.sellerCommission == null, 'a seller without a rate has no card');

/* 2 · on demand: her figures, the owner's figures */
const mine = await get(salma, '?view=commission');
const c = mine.body;
ok(mine.status === 200 && c.ok && c.from === monthStart && c.to === today, `the period is this month in business days (${c.from} → ${c.to})`);
ok(c.tickets === 2 && c.netCents === 130000 && c.commissionCents === 6500 && c.rate === 5, 'Salma reads her 2 tickets, 1 300 MAD net after the refund, 65 MAD of commission');
ok(!JSON.stringify(c).includes('900000') && !JSON.stringify(c).includes('Rania') && !JSON.stringify(c).includes('777700'), 'nothing of a colleague, nothing of last month');
const ownerView = await (await commissionsGet({ request: new Request(`https://k/api/commissions?merchant=${SHOP}&from=${monthStart}&to=${today}`, { headers: { Cookie: owner } }), env })).json();
const row = ownerView.sellers.find((s) => s.memberId === 'mem-salma');
ok(row && row.commissionCents === c.commissionCents && row.netCents === c.netCents && row.tickets === c.tickets, 'the same numbers the owner sees in Équipe › Commissions');
const r2 = (await get(rania, '?view=commission')).body;
ok(r2.ok && r2.rated === false && r2.commissionCents === undefined && r2.netCents === undefined, 'a seller without a rate gets no figures');
ok((await get('', '?view=commission')).status === 401, 'no session, no figures');

/* 3 · option off */
db.prepare("UPDATE merchant_config SET features = '{}' WHERE merchant = ?").run(SHOP);
const off = await get(salma, '?view=commission');
ok(off.body.ok && off.body.commissions === false && off.body.netCents === undefined && (await get(salma)).body.sellerCommission == null, 'option off: no card, no figures');
db.prepare("UPDATE merchant_config SET features = ? WHERE merchant = ?").run(JSON.stringify({ sellerCommissions: true }), SHOP);

/* 4 · the card itself */
function page(lang, answer) {
  const listeners = {}, fetched = [];
  const made = [];
  const el = (tag) => { const e = { tagName: tag, attrs: {}, children: [], innerHTML: '', hidden: false, className: '', setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; }, remove() { this.removed = true; } }; made.push(e); return e; };
  const hoursCard = { id: 'kg-hours-card', after(node) { this.next = node; node.parent = this; } };
  const document = {
    documentElement: { lang }, visibilityState: 'visible', readyState: 'complete',
    getElementById: (id) => (id === 'kg-hours-card' ? hoursCard : id === 'kg-my-commission' ? (hoursCard.next && !hoursCard.next.removed ? hoursCard.next : null) : null),
    createElement: el,
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    dispatchEvent(ev) { (listeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
  };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const window = { document, CustomEvent };
  const ctx = { window, document, CustomEvent, Intl, Date, Math, JSON, Number, String, setTimeout: (fn) => fn(), setInterval: () => 0, console,
    fetch: async (url) => { fetched.push(url); return { ok: true, json: async () => answer() }; } };
  window.fetch = ctx.fetch;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('assets/serveur/my-commission.js', 'utf8'), ctx);
  return { ctx, hoursCard, fetched, fire: (detail) => document.dispatchEvent(new CustomEvent('kiwi-employee-data', { detail })) };
}
const flush = () => new Promise((r) => setTimeout(r, 10));
const words = { fr: ['Mes ventes', 'Commission', 'ce mois'], en: ['My sales', 'Commission', 'this month'], ar: ['مبيعاتي', 'العمولة', 'هذا الشهر'] };
for (const lang of ['fr', 'en', 'ar']) {
  const P = page(lang, () => c);
  await flush();
  const card = P.hoursCard.next;
  ok(P.fetched.length === 1 && /\/api\/employee\?view=commission$/.test(P.fetched[0]) && card && words[lang].every((w) => card.innerHTML.includes(w)), `[${lang}] the card appears under the hours with « ${words[lang][0]} »`);
  ok(card.innerHTML.includes('65') && card.innerHTML.includes('300') && /5\s?(%|٪)/.test(card.innerHTML), `[${lang}] it shows the commission, the net sales and the rate`);
  ok(!/<script|onerror/i.test(card.innerHTML), `[${lang}] no markup from the server reaches the card`);
}
const P = page('fr', () => c);
await flush();
P.fire({ ok: true, sellerCommission: null });
ok(P.hoursCard.next.removed === true, 'when the option goes off, the card leaves');

/* 5 · the loader in assets/employee-live.js: the script arrives only for a seller with a rate */
{
  const src = fs.readFileSync('assets/employee-live.js', 'utf8');
  const block = src.slice(src.indexOf("  /* « Mes ventes »"), src.indexOf('  // App native (Capacitor)'));
  const listeners = {}, appended = [];
  const document = { head: { appendChild: (n) => appended.push(n) }, getElementById: (id) => (id === 'kg-hours-card' ? {} : null),
    querySelector: (q) => (q === 'script[data-my-commission]' && appended.length ? appended[0] : null),
    createElement: () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }),
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); } };
  vm.runInNewContext(block, { document });
  const fire = (detail) => listeners['kiwi-employee-data'].forEach((fn) => fn({ detail }));
  fire({ ok: true, sellerCommission: null });
  ok(appended.length === 0, 'no rate, no script: the card costs nothing to other employees');
  fire({ ok: true, sellerCommission: { rate: 5 } });
  fire({ ok: true, sellerCommission: { rate: 5 } });
  ok(appended.length === 1 && /^\/assets\/serveur\/my-commission\.js\?v=\d+$/.test(appended[0].src), 'a seller with a rate loads the card script once: ' + (appended[0] && appended[0].src));
}

console.log(`\nemployee-commission: ${passed} passed`);
