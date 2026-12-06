/* Service night · what must be true when the night is over.
 *
 * Read from the server's own database (the stack's sqlite file, read-only
 * here), from what the fake bridges actually « printed », from the till's
 * own screens and from the API the dashboard reads. Each check returns
 * { id, ok, title, detail[] } and never stops at the first mismatch: one
 * wrong figure must not hide the next. */
import { MENU, PRINTERS } from './stack.mjs';

const mad = (c) => (Number(c) / 100).toFixed(2).replace('.', ',');
const NAME_STATION = Object.fromEntries(MENU.items.map((i) => [i.name, i.station]));
const IP_STATION = Object.fromEntries(Object.entries(PRINTERS).map(([k, v]) => [v, k]));

/* A kitchen ticket as it came off the printer: its station header, its
   « Table 3 · #12 » or « #12 » line and its « 2× Tajine poulet » lines. */
export function parseKitchenTicket(rec) {
  const lines = String(rec.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const head = lines[0] || '';
  const ref = lines.find((l) => /#\s*L?\d+/.test(l)) || '';
  const m = /#\s*(L?)(\d+)/.exec(ref);
  const table = (/Table\s+(\S+)/i.exec(ref) || [])[1] || '';
  const items = [];
  for (const l of lines) {
    const it = /^(\d+)\s*×\s*(.+?)\s*$/.exec(l);
    if (it) items.push({ qty: Number(it[1]), name: it[2] });
  }
  /* « #L128 » : printed offline, before the server gave the order its number. */
  return { station: IP_STATION[rec.target && rec.target.ip] || '?', header: head, number: m && !m[1] ? Number(m[2]) : null, provisional: m && m[1] ? Number(m[2]) : null, table, items };
}

export function checkNight({ db, merchant, printed, parties, tillReports = [], dashboard = null, floorAfterJump = null, zReports = [], pageErrors = [], stackErrors = [] }) {
  const out = [];
  const add = (id, title, problems, info = []) => out.push({ id, title, ok: problems.length === 0, detail: problems.length ? problems : info });

  const orders = db.prepare('SELECT * FROM orders WHERE merchant = ? ORDER BY created_ts').all(merchant).map((o) => ({ ...o, lines: JSON.parse(o.lines || '[]') }));
  const sales = db.prepare('SELECT * FROM sales WHERE merchant = ? ORDER BY ts').all(merchant);
  const live = sales.filter((s) => !s.void_ts);
  const sessions = db.prepare('SELECT * FROM table_sessions WHERE merchant = ?').all(merchant);
  const liveOrder = (o) => o.status !== 'rejected' && !o.cancel_ts;
  const cents = (o) => Math.round(Number(o.total) * 100);
  /* A visit told in one line: when it opened and closed, its orders, its sales. */
  const t0 = orders.length ? orders[0].created_ts : 0, at = (ts) => (ts ? '+' + Math.round((ts - t0) / 1000) + 's' : '·');
  const visitLine = (v) => `visit ${String(v.id).slice(-6)} opened ${at(v.opened_ts)}${v.closed_ts ? ` closed ${at(v.closed_ts)} by ${v.closed_by}` : ' open'}: `
    + orders.filter((o) => o.session_id === v.id).map((o) => `#${o.number} ${o.channel || ''} ${at(o.created_ts)} ${mad(cents(o))} ${o.paid_ts ? 'paid ' + at(o.paid_ts) : o.status}`).join(', ')
    + (live.some((x) => x.session_id === v.id) ? ' · sales ' + live.filter((x) => x.session_id === v.id).map((x) => `${mad(x.amount_cents)} ${x.method} ${at(x.ts)} « ${x.label} »`).join(', ') : '');

  /* I1 · every paid order has exactly one sale (a split: its shares, no more). */
  {
    const p = [];
    const bySession = new Map();
    for (const o of orders.filter((o) => o.mode === 'table' && liveOrder(o))) {
      if (!bySession.has(o.session_id)) bySession.set(o.session_id, []);
      bySession.get(o.session_id).push(o);
    }
    let visits = 0;
    for (const [sid, list] of bySession) {
      const paid = list.filter((o) => o.paid_ts);
      if (!paid.length) continue;
      visits++;
      const owed = paid.reduce((s, o) => s + cents(o), 0);
      const got = live.filter((s) => s.session_id === sid);
      const gotC = got.reduce((s, x) => s + Number(x.amount_cents), 0);
      if (gotC !== owed) {
        p.push(`visit ${String(sid).slice(-6)} table ${list[0].table_no}: tickets ${mad(owed)} MAD paid, sales ${mad(gotC)} MAD (${got.length} sale${got.length > 1 ? 's' : ''}: ${got.map((x) => mad(x.amount_cents) + ' ' + x.method).join(' + ') || 'none'})`);
        const vs = sessions.filter((v) => String(v.table_no) === String(list[0].table_no)).sort((a, b) => a.opened_ts - b.opened_ts), i = vs.findIndex((v) => v.id === sid);
        if (i >= 0) p.push('  around it · ' + vs.slice(Math.max(0, i - 2), i + 2).map(visitLine).join(' | '));
      }
    }
    /* What the night meant to cash, party by party: no party paid twice. */
    for (const party of parties.filter((x) => x.kind !== 'takeaway' && x.sessionId)) {
      const got = live.filter((s) => s.session_id === party.sessionId);
      const want = party.paid ? party.tenders : 0;
      if (party.paid && got.length > want) p.push(`party ${party.id} (table ${party.table}): ${got.length} sales for ${want} intended tender${want > 1 ? 's' : ''} · ${got.map((x) => mad(x.amount_cents) + ' ' + x.method + ' ' + String(x.id).slice(-8)).join(', ')}`);
      if (party.paid && got.length === 0) p.push(`party ${party.id} (table ${party.table}): paid on the device, no sale on the server`);
    }
    const takeaways = parties.filter((x) => x.kind === 'takeaway' && x.paid);
    const tkSales = live.filter((s) => !s.session_id && /emporter/i.test(String(s.label || '')));
    if (tkSales.length !== takeaways.length) p.push(`takeaway: ${takeaways.length} rung, ${tkSales.length} on the server`);
    const tkWant = takeaways.reduce((s, x) => s + x.cents, 0), tkGot = tkSales.reduce((s, x) => s + Number(x.amount_cents), 0);
    if (takeaways.length && tkWant !== tkGot) p.push(`takeaway: ${mad(tkWant)} MAD rung, ${mad(tkGot)} MAD on the server`);
    const ids = new Map();
    for (const s of sales) ids.set(s.id, (ids.get(s.id) || 0) + 1);
    add('I1', 'every paid order has exactly one sale', p, [`${visits} table visits and ${takeaways.length} takeaways settled, ${live.length} live sales, ${sales.length - live.length} voided`]);
  }

  /* I2 · every kitchen ticket printed once, at the right station. */
  {
    const p = [];
    const tickets = printed.filter((r) => r.kind !== 'wake' && r.kind !== 'probe' && r.target && (r.target.ip === PRINTERS.cuisine || r.target.ip === PRINTERS.bar)).map(parseKitchenTicket);
    const seen = new Map();
    for (const t of tickets) {
      const k = t.number + '@' + t.station;
      seen.set(k, (seen.get(k) || 0) + 1);
      for (const it of t.items) {
        const want = NAME_STATION[it.name] || NAME_STATION[it.name.replace(/\s+\(.*\)$/, '')];
        if (want && want !== t.station) p.push(`ticket #${t.number} printed at ${t.station}: « ${it.qty}× ${it.name} » belongs to ${want}`);
      }
    }
    for (const [k, n] of seen) if (n > 1 && !k.startsWith('null@')) p.push(`ticket #${k.replace('@', ' at ')} printed ${n} times`);
    /* An order whose ticket went out offline wears « #L<n> »: claim the
       unclaimed provisional ticket with the same dishes at the same station. */
    const sig = (items) => items.map((x) => x.qty + '×' + x.name).sort().join('|');
    const unclaimed = tickets.filter((t) => t.provisional != null);
    for (const o of orders.filter(liveOrder)) {
      if (o.status === 'pending') continue;
      const stations = new Map();
      for (const l of o.lines) {
        const st = NAME_STATION[l.name] || l.station;
        if (!st) continue;
        stations.set(st, (stations.get(st) || 0) + (Number(l.qty ?? l.q) || 1));
      }
      for (const [st, qty] of stations) {
        let t = tickets.filter((x) => x.number === o.number && x.station === st);
        if (!t.length) {
          const want = sig(o.lines.filter((l) => (NAME_STATION[l.name] || l.station) === st).map((l) => ({ qty: Number(l.qty ?? l.q) || 1, name: l.name })));
          const i = unclaimed.findIndex((x) => x.station === st && sig(x.items) === want);
          if (i >= 0) t = unclaimed.splice(i, 1);
        }
        if (!t.length) { p.push(`order #${o.number} (${o.mode === 'table' ? 'table ' + o.table_no : 'à emporter'}): no ${st} ticket ever printed (${qty} item${qty > 1 ? 's' : ''})`); continue; }
        const printedQty = t[0].items.reduce((s, x) => s + x.qty, 0);
        if (printedQty !== qty) p.push(`order #${o.number} ${st}: ${qty} item(s) ordered, ${printedQty} on the printed ticket`);
      }
    }
    add('I2', 'every kitchen ticket printed once at the right station', p, [`${tickets.length} kitchen tickets printed for ${orders.filter(liveOrder).length} orders`]);
  }

  /* I3 · no table freed with unpaid items. */
  {
    const p = [];
    const closed = new Map(sessions.filter((s) => s.status === 'closed').map((s) => [s.id, s]));
    for (const o of orders.filter((o) => o.mode === 'table' && liveOrder(o) && !o.paid_ts)) {
      if (closed.has(o.session_id)) p.push(`table ${o.table_no}: visit closed (${closed.get(o.session_id).closed_by}) with order #${o.number} unpaid (${mad(cents(o))} MAD)`);
      else p.push(`table ${o.table_no}: order #${o.number} still unpaid at the end of the night (${mad(cents(o))} MAD, status ${o.status})`);
    }
    /* The table's story, so a failure explains itself: its visits and their orders, in time order. */
    for (const table of [...new Set(p.map((x) => /^table (\S+):/.exec(x)[1]))]) {
      const story = sessions.filter((v) => String(v.table_no) === table).sort((a, b) => a.opened_ts - b.opened_ts).slice(-3).map(visitLine);
      const loose = orders.filter((o) => String(o.table_no) === table && !sessions.some((v) => v.id === o.session_id));
      if (loose.length) story.push('no visit: ' + loose.map((o) => `#${o.number} ${at(o.created_ts)} session ${String(o.session_id || '').slice(-6) || 'none'}`).join(', '));
      p.push(`  table ${table} story · ` + story.join(' | '));
    }
    add('I3', 'no table freed with unpaid items', p, [`${sessions.length} visits, ${sessions.filter((s) => s.status === 'open').length} still open`]);
  }

  /* I4 · caisse and dashboard agree to the centime. */
  {
    const p = [];
    const ledger = live.reduce((s, x) => s + Number(x.amount_cents), 0);
    if (dashboard) {
      const dash = dashboard.cents - (dashboard.refundCents || 0);
      if (dash !== ledger) p.push(`dashboard (/api/sales-summary): ${mad(dash)} MAD over ${dashboard.count} sales, server ledger ${mad(ledger)} MAD over ${live.length}`);
      if (dashboard.count !== live.length) p.push(`dashboard counts ${dashboard.count} sales, server ledger ${live.length}`);
    }
    for (const r of tillReports) {
      if (r.error) { p.push(`${r.who}: report unreadable · ${r.error}`); continue; }
      if (r.net !== r.want) p.push(`${r.who} « Rapport du jour »: ${mad(r.net)} MAD, server says ${mad(r.want)} MAD for the same day (${r.day})${r.diff && r.diff.length ? ' · ' + r.diff.join(' / ') : ''}`);
    }
    add('I4', 'caisse and dashboard totals equal to the centime', p, [`server ledger ${mad(ledger)} MAD`]);
  }

  /* I5 · the Z balances. */
  {
    const p = [];
    for (const z of zReports) if (!z.ok) p.push(`${z.who}: ${z.detail}`);
    add('I5', 'Z report balanced', p, zReports.map((z) => `${z.who}: ${z.detail}`));
  }

  /* I6 · no table still « Réglée » 30 minutes after its payment. */
  if (floorAfterJump) {
    const p = [];
    for (const [table, st] of Object.entries(floorAfterJump.server || {})) if (st === 'khlass') p.push(`server floor: table ${table} still « Réglée » 31 min after payment`);
    for (const [who, map] of Object.entries(floorAfterJump.devices || {})) for (const [table, st] of Object.entries(map)) if (st === 'khlass') p.push(`${who}: table ${table} still « Réglée » 31 min after payment`);
    add('I6', 'no stuck « Réglée » table after 30 min', p, ['every table free again']);
  }

  /* I7 · nothing broke on a screen or on the server. */
  {
    const p = [...pageErrors.map((e) => 'script error · ' + e), ...stackErrors.map((e) => 'server · ' + e)];
    add('I7', 'no script error on a device, no 5xx on the server', p.slice(0, 40));
  }
  return out;
}
