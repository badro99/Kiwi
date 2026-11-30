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
const { describe, when, fullTime, paintActivity } = await import('../assets/channel-activity.js');

const ITEMS = [
  { kind: 'order', state: 'done', ref: '#1047' }, { kind: 'order', state: 'pending', ref: '#1048' },
  { kind: 'order', state: 'dead', ref: '#1043' }, { kind: 'order', state: 'cancelled', ref: '#1039' },
  { kind: 'push', state: 'pending', n: 1 }, { kind: 'push', state: 'pending', n: 3 },
  { kind: 'push', state: 'failed', n: 1 }, { kind: 'push', state: 'failed', n: 4 },
  { kind: 'hook', topic: 'inventory_levels/update', n: 1 }, { kind: 'hook', topic: 'inventory_levels/update', n: 5 },
  { kind: 'hook', topic: 'refunds/create', n: 1 }, { kind: 'hook', topic: 'refunds/create', n: 2 },
  { kind: 'sync' }, { kind: 'connected', shop: 'atlas.myshopify.com' },
];
const TONES = ['ok', 'wait', 'bad', 'neutral', 'wait', 'wait', 'bad', 'bad', 'neutral', 'neutral', 'neutral', 'neutral', 'ok', 'ok'];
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
ok(/variante à envoyer/.test(describe(ITEMS[4], 'fr').text) && /variantes à envoyer/.test(describe(ITEMS[5], 'fr').text), 'fr: singular and plural');

const now = Date.UTC(2026, 10, 30, 21, 0);
ok(/5\s*min/.test(when(now - 5 * 60e3, 'fr', now)), 'fr: five minutes ago: ' + when(now - 5 * 60e3, 'fr', now));
ok(/^hier$/i.test(when(now - 26 * 3600e3, 'fr', now)), 'fr: yesterday reads « hier »: ' + when(now - 26 * 3600e3, 'fr', now));
ok(/nov/.test(when(now - 9 * 86400e3, 'fr', now)), 'fr: beyond a week, a short date: ' + when(now - 9 * 86400e3, 'fr', now));
const ar = when(now - 9 * 86400e3, 'ar', now) + when(now - 3 * 3600e3, 'ar', now);
ok(/\d/.test(ar) && !/[٠-٩]/.test(ar), 'ar: Latin digits: ' + ar);
const full = fullTime(now, 'ar') + ' ' + fullTime(now, 'fr');
ok(/2026/.test(full) && !/[٠-٩]/.test(full), 'the hover title gives the exact moment, Latin digits in Arabic: ' + full);

/* paintActivity against a tiny DOM double: structure, tone attribute, empty state. */
const el = (tag) => ({ tag, children: [], attrs: {}, textContent: '', className: '', set dateTime(v) { this.attrs.datetime = v; },
  setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); } });
const head = el('head'); const doc = { head, createElement: el, querySelector: (q) => head.children.find((c) => q.includes('data-shp-activity-css') && 'data-shp-activity-css' in c.attrs) || null };
const slot = { ownerDocument: doc, children: [], set textContent(v) { this.children = []; }, appendChild(c) { this.children.push(c); return c; } };
LANG = 'en';
paintActivity(slot, ITEMS.slice(0, 3).map((x, i) => ({ ...x, ts: now - (i + 1) * 3600e3 })), now);
const card = slot.children[0], ol = card.children[1];
ok(card.attrs['data-shp-activity'] === '' && card.children[0].textContent === 'Recent activity', 'en: the card has its title');
ok(ol.children.length === 3 && ol.children.map((li) => li.attrs['data-tone']).join() === 'ok,wait,bad', 'one row per fact, with its tone');
ok(ol.children[0].children[1].textContent === 'Order #1047 · stock taken in Kiwi' && /1\s*hr|1 hour/.test(ol.children[0].children[2].textContent), 'a row reads the fact and when: ' + ol.children[0].children[2].textContent);
ok(head.children.length === 1, 'styles are added once');
paintActivity(slot, [], now);
ok(slot.children.length === 1 && slot.children[0].children[1].tag === 'p' && /Nothing yet/.test(slot.children[0].children[1].textContent), 'empty: says what will appear, the slot is repainted not stacked');
ok(head.children.length === 1, 'repainting does not add styles twice');

console.log(`✓ shopify-activity-view · ${checks} checks`);
