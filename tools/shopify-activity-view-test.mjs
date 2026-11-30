#!/usr/bin/env node
/* Shopify › « Activité récente », l'affichage (assets/channel-activity.js).
 * Le serveur (functions/api/shopify/_activity.js, tools/shopify-activity-test.mjs)
 * donne des faits ; ici, chacun devient une ligne lisible avec son ton, dans la
 * langue de l'écran (FR, EN, AR), au singulier comme au pluriel, avec une heure
 * relative en chiffres latins même en arabe, et un état vide qui dit quoi attendre.
 *   node tools/shopify-activity-view-test.mjs */
import assert from 'node:assert/strict';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
let LANG = 'fr';
globalThis.window = { KiwiI18n: { getLang: () => LANG } };
globalThis.localStorage = { getItem: () => null };
const { describe, when, fullTime, collapsed, namesLine, orderLink } = await import('../assets/channel-activity.js');

const ITEMS = [
  { kind: 'order', state: 'done', ref: '#1047' }, { kind: 'order', state: 'pending', ref: '#1048' },
  { kind: 'order', state: 'dead', ref: '#1043' }, { kind: 'order', state: 'cancelled', ref: '#1039' },
  { kind: 'push', state: 'pending', n: 1 }, { kind: 'push', state: 'pending', n: 3 },
  { kind: 'push', state: 'failed', n: 1 }, { kind: 'push', state: 'failed', n: 4 },
  { kind: 'hook', topic: 'inventory_levels/update', n: 1 }, { kind: 'hook', topic: 'inventory_levels/update', n: 5 },
  { kind: 'hook', topic: 'refunds/create', n: 1 }, { kind: 'hook', topic: 'refunds/create', n: 2 },
  { kind: 'sync' }, { kind: 'connected', shop: 'atlas.myshopify.com' },
  { kind: 'push', state: 'pushed', n: 1 }, { kind: 'push', state: 'pushed', n: 7 },
  { kind: 'push', state: 'drift', n: 1 }, { kind: 'push', state: 'drift', n: 2 },
  { kind: 'push', state: 'gone', n: 1 }, { kind: 'push', state: 'gone', n: 3 },
];
const TONES = ['ok', 'wait', 'bad', 'neutral', 'wait', 'wait', 'bad', 'bad', 'neutral', 'neutral', 'neutral', 'neutral', 'ok', 'ok', 'ok', 'ok', 'wait', 'wait', 'bad', 'bad'];
for (const l of ['fr', 'en', 'ar']) {
  const lines = ITEMS.map((x) => describe(x, l));
  ok(lines.every((d) => d && d.text && !/\{\w+\}/.test(d.text)), `${l}: every fact becomes a filled line`);
  ok(new Set(lines.map((d) => d.text)).size === lines.length, `${l}: no two different facts read the same`);
  ok(lines.every((d, i) => d.tone === TONES[i]), `${l}: tones: done/sync/connected ok, waiting amber, failures red, the rest neutral`);
  ok(lines[0].text.includes('#1047') && lines[13].text.includes('atlas.myshopify.com'), `${l}: the order number and the shop are named`);
  ok(lines[5].text.includes('3') && !lines[4].text.includes('{n}'), `${l}: counts are written in`);
  ok(!/—/.test(lines.map((d) => d.text).join(' ')), `${l}: no em dash`);
}
ok(describe({ kind: 'unknown' }, 'fr') === null, 'an unknown kind is skipped, not shown blank');
ok(/1 article à envoyer/.test(describe(ITEMS[4], 'fr').text) && /3 articles à envoyer/.test(describe(ITEMS[5], 'fr').text), 'fr: singular and plural, and the same word as the other push lines (« articles »)');

const now = Date.UTC(2026, 10, 30, 21, 0);
ok(/5\s*min/.test(when(now - 5 * 60e3, 'fr', now)), 'fr: five minutes ago: ' + when(now - 5 * 60e3, 'fr', now));
ok(/^hier$/i.test(when(now - 26 * 3600e3, 'fr', now)), 'fr: yesterday reads « hier »: ' + when(now - 26 * 3600e3, 'fr', now));
ok(/nov/.test(when(now - 9 * 86400e3, 'fr', now)), 'fr: beyond a week, a short date: ' + when(now - 9 * 86400e3, 'fr', now));
const ar = when(now - 9 * 86400e3, 'ar', now) + when(now - 3 * 3600e3, 'ar', now);
ok(/\d/.test(ar) && !/[٠-٩]/.test(ar), 'ar: Latin digits: ' + ar);
const full = fullTime(now, 'ar') + ' ' + fullTime(now, 'fr');
ok(/2026/.test(full) && !/[٠-٩]/.test(full), 'the hover title gives the exact moment, Latin digits in Arabic: ' + full);

/* Fable, 30 Nov: orders by their Shopify number, linked to the admin; failed pushes name their articles. */
const order = { kind: 'order', state: 'dead', ref: '5688123456789', name: '#1047' };
const d = describe(order, 'fr', 'atlas-test.myshopify.com');
ok(d.text === 'Commande #1047 · à traiter à la main' && d.link.href === 'https://atlas-test.myshopify.com/admin/orders/5688123456789' && d.link.label === '#1047', 'an order reads « #1047 » and links to its page in the Shopify admin');
ok(!describe(order, 'fr', '').link && !describe(order, 'fr', 'evil.example.com').link && !orderLink({ ref: '#1047' }, 'atlas-test.myshopify.com'), 'no link without a real myshopify shop and a numeric id');
ok(describe({ kind: 'order', state: 'done', ref: '5688000000001' }, 'fr').text.includes('5688000000001'), 'an older order without a name still reads by its id');
const push = { kind: 'push', state: 'failed', n: 4, names: ['Chemise lin · Blanc M', 'Jean droit · 32'] };
ok(namesLine(push, 'fr') === 'Chemise lin · Blanc M, Jean droit · 32 et 2 autres' && namesLine(push, 'en').endsWith('and 2 more') && namesLine({ ...push, n: 3 }, 'en').endsWith('and 1 more'), 'a failed push names its articles, and says how many more: ' + namesLine(push, 'fr'));
ok(namesLine(push, 'ar').includes('، ') && namesLine({ ...push, n: 2 }, 'fr') === 'Chemise lin · Blanc M, Jean droit · 32' && namesLine({ kind: 'push', n: 2 }, 'fr') === '', 'Arabic comma; nothing left over says nothing; no names, no line');

const many = Array.from({ length: 12 }, (_, i) => ({ kind: 'order', state: 'done', ref: String(i), ts: 100 - i })).concat([{ kind: 'sync', ts: 99.5 }, { kind: 'connected', ts: 1 }]).sort((a, b) => b.ts - a.ts);
const short = collapsed(many);
ok(short.length === 8 && short.some((x) => x.kind === 'sync') && short.at(-1).kind === 'connected' && short.every((x, i) => i === 0 || short[i - 1].ts >= x.ts), 'the collapsed card keeps the latest lines, the sync and the connection, in order');

console.log(`✓ shopify-activity-view · ${checks} checks`);
