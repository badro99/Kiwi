#!/usr/bin/env node
/* Le comptage à l'aveugle, côté serveur (Jon's Burgers, 29 déc. 2026).
 *
 * La caisse ne dit plus rien à l'équipe : le patron doit donc apprendre CHAQUE
 * résultat, zéro compris, et relire les écarts de chaque jour. Vrai schéma, vrais
 * modules :
 *   1 · la règle est la même à la caisse, au tableau de bord et au serveur ;
 *   2 · une clôture juste prévient (téléphone, cloche) sans courriel, et seulement
 *       chez un commerce qui compte à l'aveugle ;
 *   3 · la page des écarts : le mois, la journée de 5 h, les noms, jamais un code ;
 *       ni une caisse ni un inconnu ne la lisent. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { blindCountRule, BLIND_COUNT_SHOPS } from '../functions/api/_blind-count.js';
import { alertCloseGap, gapMessage } from '../functions/api/_close-gap-alert.js';
import { notificationsFor } from '../functions/api/notifications.js';
import { onRequestGet as counts } from '../functions/api/cash-counts.js';
import { terminalToken } from '../functions/auth/_lib.js';

/* 1 */
const till = fs.readFileSync('assets/caisse/blind-count.js', 'utf8'), page = fs.readFileSync('assets/cash-gaps.js', 'utf8');
const grab = (src, from, to) => { const i = src.indexOf(from); assert.ok(i >= 0, from); return src.slice(i, src.indexOf(to, i) + to.length); };
const tillRule = vm.runInNewContext(grab(till, 'const BLIND_COUNT_SHOPS', ';') + grab(till, 'function blindCountRule', '\n    }\n') + ';blindCountRule');
const pageRule = vm.runInNewContext(grab(page, 'var SHOPS', ';') + grab(page, 'function rule', '\n  }\n') + ';rule');
const J = BLIND_COUNT_SHOPS[0];
for (const [slug, f, want] of [
  [J, { mallRestaurant: true }, true], [J, { mallRestaurant: true, blindCount: false }, false], [J, {}, false], [J, { mallRestaurant: false, blindCount: true }, false],
  ['autre', { mallRestaurant: true }, false], ['autre', { mallRestaurant: true, blindCount: true }, true], ['autre', { blindCount: true }, false], ['autre', null, false],
]) assert.deepEqual([blindCountRule(f, slug), tillRule(slug, f, true, null), pageRule(f, slug)], [want, want, want], slug + ' ' + JSON.stringify(f));
assert.deepEqual([tillRule(J, {}, false, null), tillRule('autre', {}, false, null), tillRule('autre', {}, false, true), tillRule(J, {}, false, false)], [true, false, true, false],
  'offline at start: the last known setting, else hidden for a listed shop');
console.log('  ✓ one rule: till, dashboard and server agree');

/* 2 */
const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync('schema.sql', 'utf8'));
const DB = { prepare(sql) { let a = []; const st = { bind: (...v) => { a = v; return st; }, first: async () => db.prepare(sql).get(...a) || null, all: async () => ({ results: db.prepare(sql).all(...a) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...a).changes) } }) }; return st; } };
const put = (table, row) => db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`).run(...Object.values(row));
const now = Date.parse('2026-12-29T22:30:00Z');
put('merchant_config', { merchant: J, features: '{"mallRestaurant":true}', updated_ts: 1 }); put('merchant_config', { merchant: 'autre', features: '{}', updated_ts: 1 });
for (const m of [J, 'autre']) for (const [id, name, role] of [['st1', 'Sara B.', 'cashier'], ['st2', 'Othmane', 'manager']]) put('staff_pins', { id: m + id, merchant: m, name, role, pin: 'sealed-' + m + id, created_ts: 1 });
const ev = (merchant, id, type, at, expected, counted, o = {}) => put('cash_session_events', { id: merchant + id, merchant, session_id: 's', terminal_id: 't', event_type: type, expected_cents: expected, counted_cents: counted, gap_cents: counted == null ? null : counted - expected, actor_id: merchant + 'st1', opened_ts: 1, occurred_ts: at, ...o });
let mails = 0; const realFetch = globalThis.fetch; globalThis.fetch = async () => { mails++; return new Response('{}'); };
const env = { DB, MAIL_WEBHOOK: 'https://mail.kiwi.test/hook', AUTH_SECRET: crypto.randomBytes(24).toString('hex') };
const tell = (merchant, id, gapCents) => alertCloseGap(env, merchant, { ref: merchant + id, gapCents, expectedCents: 100000, countedCents: 100000 + gapCents, byId: merchant + 'st1', by: 'Sara B.', at: now - 60e3 });
for (const m of [J, 'autre']) { ev(m, 'exact', 'close', now - 60e3, 100000, 100000); ev(m, 'coins', 'close', now - 120e3, 100000, 100050); ev(m, 'short', 'close', now - 180e3, 520000, 500000); ev(m, 'old', 'close', now - 30 * 3600e3, 90000, 90000); }
assert.equal((await tell('autre', 'exact', 0)).skipped, 'no-gap', 'everyone else keeps the silence of a balanced drawer');
assert.equal((await tell(J, 'exact', 0)).skipped, undefined); assert.equal(mails, 0, 'no e-mail for a difference of zero');
assert.deepEqual(['fr', 'en', 'ar'].map((l) => gapMessage(l, { gapCents: 0, expectedCents: 100000, countedCents: 100000, by: 'Sara' }).title), ['Caisse juste, écart 0 MAD', 'Till balanced, difference 0 MAD', 'الصندوق مضبوط، الفرق 0 MAD']);
const bell = async (m) => (await notificationsFor(DB, m, now)).items.filter((x) => /^close-/.test(x.kind)).map((x) => [x.kind, x.severity, x.cents, x.by, x.nav.arg].join(' '));
assert.deepEqual(await bell(J), ['close-gap action -20000  2026-12-29', 'close-ok info 0 Sara B. 2026-12-29', 'close-ok info 50  2026-12-29'], 'the real gap to check, the others told for a day');
assert.deepEqual(await bell('autre'), ['close-gap action -20000  2026-12-29'], 'elsewhere the bell is unchanged');
globalThis.fetch = realFetch;
console.log('  ✓ every closing is told at a blind-count shop, zero included, without an e-mail; nothing moves elsewhere');

/* 3 */
ev(J, 'night', 'close', Date.parse('2027-01-01T01:30:00Z'), 100, 100); ev(J, 'nov', 'close', Date.parse('2026-12-01T02:00:00Z'), 100, 90);
ev(J, 'ho', 'handover', now - 6 * 3600e3, 50000, 48000, { actor_id: 'SaraB.', counterparty_actor_id: J + 'st2' }); ev(J, 'none', 'close', now - 50 * 3600e3, 7000, null, { actor_id: 'parti' });
ev(J, 'move', 'movement', now - 60e3, 1, null, { movement_kind: 'in', movement_amount_cents: 5, movement_reason: 'x' });
const ask = (q, cookie = '') => counts({ env, request: new Request('https://kiwi.test/api/cash-counts?' + q, { headers: cookie ? { cookie } : {} }) });
assert.equal((await ask(`merchant=${J}&month=2026-12`)).status, 403, 'a stranger reads nothing');
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.AUTH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const legacy = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('kiwi-till-v1:' + J))).toString('hex');
assert.equal((await ask(`merchant=${J}&month=2026-12`, `kiwi_till=${legacy}; kiwi_terminal=${await terminalToken(env.AUTH_SECRET, J, 'term-blind-123456')}`)).status, 403, 'nor does the till the team works on');
assert.equal((await ask(`merchant=${J}&month=2026-13`)).status, 400);
/* Le contenu, sans la porte (sans AUTH_SECRET entitledMerchant rend le commerce demandé) : la porte est tenue au-dessus. */
const read = async (month) => (await (await counts({ env: { DB }, request: new Request(`https://kiwi.test/api/cash-counts?merchant=${J}&month=${month}`) })).json()).counts;
const dec = await read('2026-12'), row = (id) => { const c = dec.find((x) => x.id === J + id); return c && [c.type, c.day, c.expected, c.counted, c.gap, c.by, c.to].join('|'); };
assert.equal(row('night'), 'close|2026-12-31|100|100|0|Sara B.|', 'a close at 2:30 belongs to the evening before, so to December');
assert.equal(row('nov'), undefined, 'and the first night of the month belongs to November'); assert.equal((await read('2026-11')).length, 1);
assert.equal(row('ho'), 'handover|2026-12-29|50000|48000|-2000|Sara B.|Othmane', 'a handover names both people');
assert.equal(row('none'), 'close|2026-12-27|7000||||', 'an uncounted drawer has no difference, and nobody is invented');
assert.equal(row('exact'), 'close|2026-12-29|100000|100000|0|Sara B.|', 'a difference of zero is a line like the others');
assert.equal(dec.length, 7, 'closings and handovers only');
assert.ok(!/sealed-/.test(JSON.stringify(dec)), 'no code ever leaves');
console.log('  ✓ the differences page: the month, the business day, names, no code; the owner only');
