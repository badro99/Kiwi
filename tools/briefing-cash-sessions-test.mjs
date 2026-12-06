#!/usr/bin/env node
/* Briefing · écart de caisse, de la clôture au geste du patron (r22, briefing#B2).
 *
 * Ce banc lisait surtout le code (28 assertions de texte sur 46 : la route, le
 * cookie de poste, le schéma, la caisse qui « contient » eventType: 'close').
 * Les gardes de la route et du poste sont jugées en vrai par
 * cash-sessions-auth-test, la file de la caisse par cash-outbox-quarantine-test.
 * Ici, un parcours réel, sans texte du code :
 *  1 · les règles de l'écart (seuil exact, langues, rôles, venue, jour de 5 h) ;
 *  2 · une caisse appairée tourne le vrai client (assets/cash-sessions.js) :
 *      ouverture à 500 MAD, clôture comptée 350 MAD ; la vraie route
 *      (functions/api/cash-sessions.js, SQLite depuis schema.sql) garde
 *      l'écart de −150 MAD ;
 *  3 · le tableau de bord du patron, sa vraie session, relit par la vraie route
 *      avec le même client ; le vrai briefing (assets/briefing*.js) en fait une
 *      carte « écart de caisse » au propriétaire, jamais au gérant ;
 *  4 · « Traité » pressé sur la carte (le vrai gestionnaire de clic) : la carte
 *      sort, l'accusé est écrit sur l'appareil et survit à un nouveau calcul
 *      quand la caisse annonce de nouveaux événements ;
 *  5 · un autre compte qui demande ce commerce reçoit une lecture masquée et
 *      aucune carte. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import briefingSource from './briefing-test-source.cjs';
import { deadlineVmSource, deadlineVmContext } from './deadline-vm-source.mjs';
import { onRequestGet, onRequestPost } from '../functions/api/cash-sessions.js';
import { terminalToken, makeSession, sessionCookie } from '../functions/auth/_lib.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'briefing-cash-journey-secret-0123456789';
const MERCHANT = 'cafe-atlas', TERMINAL = 'term-atlas-000001';
let checks = 0;
const ok = (value, label, detail) => { assert.ok(value, label + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); checks++; console.log('  ✓ ' + label); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label, ms = 8000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await sleep(25); } throw new Error('timeout: ' + label); }

/* ── Le vrai briefing dans une page simulée ───────────────────────────── */
function briefingPage({ merchant = MERCHANT, tier = 'owner', cash = null, storage = new Map() } = {}) {
  const listeners = {};
  const on = (map, name, fn) => { (map[name] = map[name] || []).push(fn); };
  const docListeners = {}, winListeners = {};
  /* L'emplacement de la carte sur l'accueil : render() y écrit son HTML. */
  const cardEl = { innerHTML: '', parentNode: {}, setAttribute() {}, querySelector() { return null; }, closest() { return null; } };
  const local = { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
  const context = {
    console, Date, Math, JSON, Number, String, Array, Object, Promise, Intl,
    localStorage: local,
    document: { readyState: 'loading', documentElement: { lang: 'fr' }, addEventListener(n, f) { on(docListeners, n, f); }, querySelector(sel) { return sel === '[data-briefing-card]' ? cardEl : null; }, getElementById() { return null; } },
    window: {
      KiwiEnv: { isReal: () => true }, KiwiAgentTier: () => tier, KiwiCashSessions: cash,
      KiwiCloudDoc: { currentSlug: () => merchant }, addEventListener(n, f) { on(winListeners, n, f); }, dispatchEvent() {},
    },
  };
  context.window.window = context.window;
  context.window.document = context.document;
  vm.runInNewContext(briefingSource(), context, { filename: 'assets/briefing.js' });
  const W = context.window;
  return {
    B: W.KiwiBriefing, T: W.KiwiBriefing._test, storage, listeners, html: () => cardEl.innerHTML,
    click(attr, value) { for (const f of docListeners.click || []) f({ target: { closest: (sel) => (sel === '[' + attr + ']' ? { getAttribute: () => value, disabled: false } : null) } }); },
  };
}

/* 1 · les règles de l'écart, sur des lignes à la main */
{
  const { B, T } = briefingPage();
  const day = '2026-08-20', at = Date.UTC(2026, 7, 20, 10, 0, 0);
  const row = (gap, merchant = MERCHANT, type = 'close') => ({ merchant, event_type: type, opened_ts: at, gap_cents: gap });
  const dayOf = () => day;
  const line = T.cashGapRule({ ready: true, merchant: MERCHANT, day, businessDay: dayOf, events: [row(10000)] });
  ok(line && line.kind === 'cash-gap' && line.evidence.count === 1 && line.evidence.window === day, 'a gap of exactly 100 MAD makes a cash-gap line for that day', line && line.evidence);
  ok(line.copy.fr.includes('100,00 MAD') && line.copy.en.includes('100.00 MAD') && line.copy.fr.includes('seuil visible 100,00 MAD'), 'it shows the measured gap and the threshold in each language number style');
  ok(T.visibleLines([line], 'owner').length === 1 && T.visibleLines([line], 'manager').length === 0 && T.visibleLines([line], 'staff').length === 0, 'the owner sees it, a manager or staff member does not');
  ok(T.cashGapRule({ ready: true, merchant: MERCHANT, day, businessDay: dayOf, events: [row(9999)] }) === null
    && T.cashGapRule({ ready: false, merchant: MERCHANT, day, businessDay: dayOf, events: [row(50000)] }) === null
    && T.cashGapRule({ ready: true, merchant: MERCHANT, day, businessDay: dayOf, events: [] }) === null, 'below the threshold, an unfinished read or no event: no line');
  ok(T.cashGapRule({ ready: true, merchant: MERCHANT, day, businessDay: dayOf, events: [row(50000, 'venue-b')] }) === null
    && T.cashGapRule({ ready: true, merchant: MERCHANT, day, businessDay: () => '2026-08-19', events: [row(50000)] }) === null, 'another venue or another business day: no line');
  ok(T.normalizeLine({ id: 'bad', roles: ['owner'], copy: { fr: 'x' } }) === null, 'a line without evidence is refused');
  ok(T.businessDay(new Date(2026, 7, 21, 4, 59).getTime()) === '2026-08-20' && T.businessDay(new Date(2026, 7, 21, 5, 0).getTime()) === '2026-08-21', 'the business day turns at 5 h');
  void B;
}

/* ── La vraie base, les vraies routes ─────────────────────────────────── */
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
db.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts) VALUES (?,?,?,?,?,?)').run('acc-atlas', 'owner@test', 'Cafe Atlas', 's', 'h', 1);
db.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts) VALUES (?,?,?,?,?,?)').run('acc-other', 'other@test', 'Riad Other', 's', 'h', 1);
db.prepare("INSERT INTO merchant_config (merchant, features, status, till_epoch, account_id, updated_ts) VALUES (?, '{}', 'active', 0, ?, ?)").run(MERCHANT, 'acc-atlas', Date.now());
const norm = (sql) => String(sql).replace(/\s+/g, ' ').trim();
const env = {
  AUTH_SECRET: SECRET,
  DB: { prepare(sql) { const q = norm(sql); let args = []; const s = {
    bind(...v) { args = v; return s; },
    async first() { return db.prepare(q).get(...args) || null; },
    async all() { return { results: db.prepare(q).all(...args) }; },
    async run() { const r = db.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; },
  }; return s; } },
};
async function tillToken(merchant) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('kiwi-till-v1:' + merchant)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
const tillCookie = `kiwi_till=${await tillToken(MERCHANT)}; kiwi_terminal=${await terminalToken(SECRET, MERCHANT, TERMINAL)}`;
const ownerCookie = sessionCookie(await makeSession('acc-atlas', SECRET)).split(';')[0];
const otherCookie = sessionCookie(await makeSession('acc-other', SECRET)).split(';')[0];
const calls = [];

/* Le vrai client de caisse, dans une page simulée ; fetch passe aux vraies routes avec le cookie de l'appareil. */
async function cashClient({ paired, cookie, merchant = MERCHANT }) {
  const memory = new Map([['kiwi:caisse:terminal-id:v1', TERMINAL]]);
  const storage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k), get length() { return memory.size; }, key: (i) => [...memory.keys()][i] };
  const events = [];
  const window = {
    localStorage: storage, KiwiEnv: { isReal: () => true }, KiwiCloudDoc: { currentSlug: () => merchant },
    KiwiCaissePairing: { isPaired: () => paired },
    addEventListener() {}, dispatchEvent(e) { events.push(e); },
  };
  const document = { readyState: 'complete', addEventListener() {}, dispatchEvent() {} };
  const fetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    const request = new Request('https://kiwi-os.com' + url, { method, headers: { ...(options.headers || {}), Cookie: cookie, Origin: 'https://kiwi-os.com' }, body: options.body });
    const response = method === 'POST' ? await onRequestPost({ request, env, waitUntil() {} }) : await onRequestGet({ request, env });
    calls.push({ method, url, status: response.status, body: options.body });
    return response;
  };
  const context = {
    console, Date, Map, JSON, Math, Promise, setTimeout, clearTimeout, Object, Array, String, Number,
    setInterval: () => 0, crypto, localStorage: storage, navigator: {}, document, window, fetch,
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
  };
  vm.createContext(deadlineVmContext(context));
  vm.runInContext(deadlineVmSource(fs.readFileSync(path.join(ROOT, 'assets/cash-sessions.js'), 'utf8')), context, { filename: 'assets/cash-sessions.js' });
  await sleep(10);
  return { api: window.KiwiCashSessions, events };
}

/* 2 · la caisse ouvre la veille à 500 MAD et clôture comptée à 350 MAD */
const probe = briefingPage();
const day = probe.T.businessDay(Date.now() - 86400000);
const openedAt = new Date(day + 'T12:00:00').getTime(), closedAt = openedAt + 9 * 3600000;
const till = await cashClient({ paired: true, cookie: tillCookie });
till.api.emit({ id: 'cash-open-atlas', sessionId: 'session-atlas', eventType: 'open', actorId: 'cashier-salma', expectedCents: 50000, openedAt, occurredAt: openedAt });
till.api.emit({ id: 'cash-close-atlas', sessionId: 'session-atlas', eventType: 'close', actorId: 'cashier-salma', expectedCents: 50000, countedCents: 35000, gapCents: -15000, openedAt, occurredAt: closedAt });
await until(() => till.api.status().pendingCount === 0, 'the till outbox drains');
const kept = db.prepare("SELECT event_type, gap_cents, terminal_id FROM cash_session_events WHERE merchant = ? ORDER BY occurred_ts").all(MERCHANT);
ok(kept.length === 2 && kept[1].event_type === 'close' && kept[1].gap_cents === -15000 && kept[1].terminal_id === TERMINAL, 'the paired till delivers its opening and its close through the real route; the server keeps the −150 MAD gap', kept);

/* 3 · le tableau de bord du patron relit et le briefing fait la carte */
const dash = await cashClient({ paired: false, cookie: ownerCookie });
await dash.api.refresh();
ok(dash.api.ready() && dash.api.list().some((e) => e.event_type === 'close' && e.gap_cents === -15000), 'the owner dashboard reads the close back through the real route with its own session');
const storage = new Map();
const owner = briefingPage({ cash: dash.api, storage });
const row = owner.T.compute();
const gapLine = (owner.B.lines('owner') || []).find((l) => l.kind === 'cash-gap');
ok(row && gapLine && gapLine.evidence.window === day && /150,00 MAD/.test(gapLine.copy.fr), 'the real briefing turns it into a cash-gap card for yesterday’s business day, with the 150,00 MAD gap', gapLine && gapLine.copy && gapLine.copy.fr);
ok(!(owner.B.lines('manager') || []).some((l) => l.kind === 'cash-gap'), 'a manager does not get the cash-gap card');
const html = owner.html();
ok(html.includes('data-briefing-handled="' + gapLine.id + '"') && html.includes('150,00 MAD'), 'the card painted on the home screen shows the gap and offers « Traité » for it');

/* 4 · « Traité » : la carte sort, l'accusé est gardé et survit au calcul suivant */
owner.click('data-briefing-handled', gapLine.id);
ok(!(owner.B.lines('owner') || []).some((l) => l.id === gapLine.id) && !owner.html().includes('data-briefing-handled="' + gapLine.id + '"'), 'pressing « Traité » takes the card out of the owner’s briefing and off the screen');
const saved = [...storage.entries()].filter(([k]) => /^kiwi:briefing:v1:/.test(k) && !/:cloud-save$/.test(k)).map(([, v]) => JSON.parse(v));
ok(saved.some((d) => (d.days || []).some((x) => x.handled && x.handled[gapLine.id] > 0)), 'the acknowledgement is written on the device');
owner.T.compute();
ok(!(owner.B.lines('owner') || []).some((l) => l.id === gapLine.id) && owner.T.read().days[0].lines.some((l) => l.id === gapLine.id), 'a recompute keeps the line in the record and keeps it handled');
const again = briefingPage({ cash: dash.api, storage });
again.T.compute();
ok(!(again.B.lines('owner') || []).some((l) => l.id === gapLine.id), 'after a reload the handled card stays out');

/* 5 · un autre compte qui demande ce commerce */
const stranger = await cashClient({ paired: false, cookie: otherCookie });
await stranger.api.refresh();
const strangerGet = calls.filter((c) => c.method === 'GET').pop();
ok(strangerGet.status === 200 && !stranger.api.ready() && stranger.api.list().length === 0, 'another account asking for this store gets a masked read', strangerGet);
const other = briefingPage({ cash: stranger.api });
other.T.compute();
ok(!(other.B.lines('owner') || []).some((l) => l.kind === 'cash-gap'), 'and no cash-gap card');

console.log(`✓ briefing-cash-sessions-test · ${checks} checks`);
