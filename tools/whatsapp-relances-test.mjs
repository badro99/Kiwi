#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · RELANCES WHATSAPP DEPUIS LA TABLETTE      (assets/pos-boutique/relances.js)
 * ---------------------------------------------------------------------------
 * Les règles qui décident qui reçoit quoi, et ce que dit le message :
 *   · un avoir qui expire bientôt se rappelle à son porteur, même sans
 *     consentement marketing (c'est son argent), jamais un avoir sans date,
 *     déjà expiré, vide ou d'un client sans numéro ;
 *   · une offre (anniversaire, retour, fidèle, nouveau) ne va qu'à un client
 *     qui a accepté WhatsApp, et seulement quand une remise est choisie ;
 *   · ce qui est parti ne repart pas : un rappel par avoir et par date, une
 *     offre par offre, un anniversaire par an ;
 *   · le lien est un wa.me au bon indicatif, le texte au prénom, en français,
 *     en anglais ou en darija, sans espace orphelin.
 * ═══════════════════════════════════════════════════════════════════════════ */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = { KiwiPhone: null };
const R = await import(pathToFileURL(path.join(root, 'assets/pos-boutique/relances.js')).href);
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const DAY = 86400000;
const NOW = new Date(2026, 10, 28, 15, 0).getTime();
const iso = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

const clients = [
  { id: 'c1', name: 'Lalla Khadija El Fassi', phone: '0661421830', consent: true, visits: 9, spend: 12400, firstSeen: NOW - 200 * DAY, lastSeen: NOW - 3 * DAY, birthday: iso(NOW + 3 * DAY).replace(/^\d{4}/, '1985') },
  { id: 'c2', name: 'Salma Bennani', phone: '06 62 33 44 55', consent: false, visits: 4, spend: 2200, firstSeen: NOW - 60 * DAY, lastSeen: NOW - 8 * DAY },
  { id: 'c3', name: 'Imane Alaoui', phone: '0655778899', consent: true, visits: 1, spend: 850, firstSeen: NOW - 6 * DAY, lastSeen: NOW - 6 * DAY },
  { id: 'c4', name: 'Nawal Idrissi', phone: '+33 6 12 34 56 78', consent: true, visits: 6, spend: 5400, firstSeen: NOW - 300 * DAY, lastSeen: NOW - 75 * DAY },
  { id: 'c5', name: 'Karim Sans Numéro', phone: '', consent: true, visits: 3, firstSeen: NOW - 90 * DAY, lastSeen: NOW - 90 * DAY },
  { id: 'c7', name: 'Omar Refus', phone: '0677889900', consent: false, visits: 5, spend: 15000, firstSeen: NOW - 10 * DAY, lastSeen: NOW - 80 * DAY, birthday: iso(NOW + 2 * DAY) },
  { id: 'c8', name: 'Yasmina Alaoui', phone: '0667315508', consent: 1, visits: 14, spend: 31200, firstSeen: NOW - 500 * DAY, lastSeen: NOW - 6 * DAY },
  { id: 'c6', name: 'Effacée', phone: '0612345678', consent: true, deleted: true, lastSeen: NOW - 100 * DAY },
];
const avoirs = [
  { code: 'AV-101', balance: 250, holderId: 'c2', until: new Date(NOW + 5 * DAY), status: 'active' },     // sans consentement : rappelé quand même
  { code: 'AV-102', balanceCents: 18000, customerId: 'c1', expiresAt: NOW + 2 * DAY, status: 'active' },   // forme serveur
  { code: 'AV-103', balance: 90, holderId: 'c3', until: new Date(NOW + 40 * DAY) },                         // trop loin
  { code: 'AV-104', balance: 60, holderId: 'c4', until: new Date(Date.UTC(2999, 11, 31)) },                  // sans limite
  { code: 'AV-105', balance: 0, holderId: 'c4', until: new Date(NOW + 3 * DAY) },                            // vide
  { code: 'AV-106', balance: 70, holderId: 'c4', until: new Date(NOW - DAY) },                               // expiré
  { code: 'AV-107', balance: 70, holderId: 'c5', until: new Date(NOW + 3 * DAY) },                           // pas de numéro
  { code: 'AV-108', balance: 70, holderId: 'c4', until: new Date(NOW + 3 * DAY), status: 'cancelled' },      // annulé
];
// KiwiClients.segment's order (functions/api/_rules-segments.js): dormant first, then VIP; here a trade whose dormant threshold is 60 days.
const segment = (c) => (c.lastSeen && NOW - c.lastSeen > 60 * DAY ? 'win' : (c.spend || 0) >= 10000 ? 'vip' : 'reg');
const offer = { id: 'o1', pct: 15, until: NOW + 7 * DAY, at: NOW };

// 1 · Avoirs
{
  const q = R.buildQueues({ clients, avoirs, offer, now: NOW, avoirDays: 14, segment });
  ok(JSON.stringify(q.avoir.map((x) => x.code)) === JSON.stringify(['AV-102', 'AV-101']), `only reachable, dated, live credits within 14 days, soonest first → ${q.avoir.map((x) => x.code)}`);
  ok(q.avoir[0].amount === 180, 'the server shape (balanceCents) reads as 180 MAD');
  const wide = R.buildQueues({ clients, avoirs, offer, now: NOW, avoirDays: 60, segment });
  ok(wide.avoir.some((x) => x.code === 'AV-103'), 'widening the window to 60 days brings the later credit in');
  const none = R.buildQueues({ clients, avoirs, offer, now: NOW, avoirDays: 1, segment });
  ok(none.avoir.length === 0, 'a 1-day window keeps nothing (soonest is 2 days away)');
}
// 2 · Offres : consentement et remise obligatoires
{
  const q = R.buildQueues({ clients, avoirs, offer, now: NOW, segment });
  ok(JSON.stringify(q.winback.map((x) => x.client.id)) === JSON.stringify(['c4']), `win back: consented, unseen for 60+ days, with a number → ${q.winback.map((x) => x.client.id)}`);
  ok(JSON.stringify(q.vip.map((x) => x.client.id)) === JSON.stringify(['c8']), `loyal: the consented VIP; the VIP with a birthday this week gets the birthday offer only → ${q.vip.map((x) => x.client.id)}`);
  ok(JSON.stringify(q.fresh.map((x) => x.client.id)) === JSON.stringify(['c3']), 'new: first visit within 30 days, two visits at most');
  ok(JSON.stringify(q.birthday.map((x) => x.client.id)) === JSON.stringify(['c1']), 'birthday within 7 days');
  const all = [...q.winback, ...q.vip, ...q.fresh, ...q.birthday].map((x) => x.client.id);
  ok(!all.includes('c2') && !all.includes('c7'), 'no offer to a customer who did not accept WhatsApp, even one who would qualify for all four');
  ok(!all.includes('c5') && !all.includes('c6'), 'no offer without a number, none to a deleted record');
  const noOffer = R.buildQueues({ clients, avoirs, offer: null, now: NOW, segment });
  ok(!noOffer.winback.length && !noOffer.vip.length && !noOffer.fresh.length && !noOffer.birthday.length, 'without a chosen discount, no offer is prepared');
  ok(noOffer.avoir.length === 2, 'and credit reminders still are');
}
// 3 · Ce qui est parti ne repart pas
{
  const first = R.buildQueues({ clients, avoirs, offer, now: NOW, segment });
  const sent = {};
  [first.avoir[0], first.winback[0], first.birthday[0]].forEach((it) => { sent[it.key] = NOW; });
  const again = R.buildQueues({ clients, avoirs, offer, sent, now: NOW + 60000, segment });
  ok(again.avoir.length === 1 && again.avoir[0].code === 'AV-101', 'a reminded credit leaves the queue');
  ok(!again.winback.length && !again.birthday.length, 'an offered customer leaves the queue, a wished birthday too');
  const newOffer = R.buildQueues({ clients, avoirs, offer: { ...offer, id: 'o2', pct: 20 }, sent, now: NOW + DAY, segment });
  ok(newOffer.winback.length === 1, 'a new offer can go to the same customer again');
  ok(!newOffer.birthday.length, 'but a birthday is wished once a year');
  const vipSent = { [first.vip[0].key]: NOW };
  const cross = R.buildQueues({ clients: clients.map((c) => (c.id === 'c8' ? { ...c, lastSeen: NOW - 70 * DAY } : c)), avoirs, offer, sent: vipSent, now: NOW, segment });
  ok(!cross.winback.some((x) => x.client.id === 'c8'), 'an offer sent under one moment is not sent again under another');
  const moved = avoirs.map((a) => (a.code === 'AV-102' ? { ...a, expiresAt: NOW + 10 * DAY } : a));
  ok(R.buildQueues({ clients, avoirs: moved, offer, sent, now: NOW, segment }).avoir.some((x) => x.code === 'AV-102'), 'a credit whose date was extended can be reminded again');
}
// 4 · Messages
{
  const q = R.buildQueues({ clients, avoirs, offer, now: NOW, segment });
  const fr = R.messageOf(q.avoir[0], { lang: 'fr', shop: 'Elham Brand', offer });
  ok(/^Bonjour Lalla Khadija, c’est Elham Brand\./.test(fr), `French credit reminder, first name kept with « Lalla » → ${fr}`);
  ok(/AV-102 de 180 MAD expire le \d{1,2} (novembre|décembre)/.test(fr), `names the code, the amount and the date → ${fr}`);
  const ar = R.messageOf(q.avoir[0], { lang: 'ar', shop: 'Elham Brand', offer });
  ok(/^السلام Lalla Khadija/.test(ar) && /180 درهم/.test(ar) && /غادي يسالي/.test(ar), `Darija credit reminder → ${ar}`);
  const en = R.messageOf(q.winback[0], { lang: 'en', shop: 'Elham Brand', offer });
  ok(/^Hello Nawal, we miss you at Elham Brand! .*15% off until \d{1,2} December/.test(en), `English win-back with the discount and its end → ${en}`);
  const noShop = R.messageOf(q.vip[0], { lang: 'fr', shop: '', offer });
  ok(!/[ \t\n][,.!]/.test(noShop) && !/\s{2}/.test(noShop), `no orphan space when the shop name is unknown → ${noShop}`);
  /* Le français met une espace fine insécable avant « ! » (capture du 29 nov. :
     « chez Maison Mansour! »). */
  const frWin = R.messageOf(q.winback[0], { lang: 'fr', shop: 'Elham Brand', offer });
  ok(/chez Elham Brand\u202F! Pour/.test(frWin), `French keeps a narrow no-break space before « ! » → ${frWin}`);
  ok(/À très vite\u202F!$/.test(fr), `and at the end of the credit reminder → ${fr}`);
  ok(!/\s!/.test(R.messageOf(q.winback[0], { lang: 'en', shop: 'Elham Brand', offer }).replace(/\u202F/g, 'X')), 'English never puts a space before « ! »');
  /* Le darija ne colle jamais une lettre arabe à un nom latin (« فMaison Mansour »). */
  for (const kind of R.__test.ORDER) {
    const item = q[kind] && q[kind][0];
    if (!item) continue;
    const text = R.messageOf(item, { lang: 'ar', shop: 'Maison Mansour', offer });
    ok(!/[\u0621-\u064A][A-Za-z]|[A-Za-z][\u0621-\u064A]/.test(text), `ar/${kind}: no Arabic letter glued to the shop name → ${text}`);
  }
  for (const lang of ['fr', 'en', 'ar']) for (const kind of R.__test.ORDER) {
    const text = R.__test.MESSAGES[lang][kind];
    ok(typeof text === 'string' && text.length > 40 && !/—/.test(text), `${lang}/${kind}: written, no em dash`);
  }
}
// 5 · Liens
{
  ok(R.waLink('0661421830', 'Salut') === 'https://wa.me/212661421830?text=Salut', 'Moroccan 06 → 2126…');
  ok(R.waLink('+33 6 12 34 56 78', 'a b').startsWith('https://wa.me/33612345678?text=a%20b'), 'a foreign number keeps its country code');
  ok(R.waLink('', 'x') === '' && R.waLink('12', 'x') === '', 'no link without a usable number');
  globalThis.window.KiwiPhone = { whatsapp: () => '212700000000' };
  ok(R.waLink('anything', 'x').startsWith('https://wa.me/212700000000'), 'the shared phone rule (assets/phone.js) wins when loaded');
  globalThis.window.KiwiPhone = null;
}
// 6 · Journal partagé
{
  const merged = R.mergeOutreach({ sent: { a: NOW - DAY, b: NOW }, offer: { id: 'o1', pct: 10, at: NOW - DAY } }, { sent: { a: NOW, c: NOW }, offer: { id: 'o2', pct: 20, at: NOW } });
  ok(merged.sent.a === NOW && merged.sent.b === NOW && merged.sent.c === NOW, 'two tablets merge their logs, keeping the latest send');
  ok(merged.offer.id === 'o2', 'the latest offer wins');
  const old = R.pruneSent({ x: NOW - 200 * DAY, y: NOW }, NOW);
  ok(!old.x && old.y, 'sends older than six months are dropped');
  ok(Object.keys(R.__test.MESSAGES.fr).every((k) => Object.keys(R.__test.MESSAGES).every((l) => R.__test.MESSAGES[l][k])), 'every message exists in every language');
  ok(Object.values(R.__test.PHRASES).every((p) => Array.isArray(p) && p.length === 2 && p.every((s) => s && !/—/.test(s))), 'every screen phrase has English and Arabic, no em dash');
}
// 7 · Un seul client, depuis sa fiche (openOne)
{
  const one = (id, extra = {}) => R.oneChoices(Object.assign({ client: clients.find((c) => c.id === id), avoirs, now: NOW, segment: (c) => (c.visits >= 8 ? 'vip' : 'reg') }, extra));
  const kinds = (r) => r.list.map((it) => it.kind);
  const k1 = one('c1');
  ok(k1.reach && k1.consent && kinds(k1)[0] === 'note' && k1.pick === 'avoir' && kinds(k1).includes('birthday'), 'one client: a free message always; her credit note expiring in 2 days comes first, as in the queues, then her birthday');
  ok(one('c1', { avoirs: [] }).pick === 'birthday', 'one client without a credit note: her birthday in 3 days is suggested');
  ok(kinds(k1).includes('vip') && !kinds(k1).includes('fresh') && !kinds(k1).includes('winback'), 'one client: seen 3 days ago with 9 visits, no « we miss you » and no welcome');
  const k2 = one('c2');
  ok(!k2.consent && kinds(k2).join() === 'note,avoir' && k2.pick === 'avoir', 'one client without WhatsApp consent: a plain message or her credit reminder, never an offer');
  ok(one('c2', { noAvoirs: true }).list.length === 1, 'a restaurant (no credit notes) offers the free message only to a client without consent');
  const k4 = one('c4');
  ok(k4.pick === 'winback' && kinds(k4).includes('winback'), 'one client away for 75 days: « we miss you » is suggested');
  ok(one('c3').pick === 'fresh', 'one client on a first visit 6 days ago: the welcome offer is suggested');
  ok(!one('c5').reach && one('c5').list.length === 0, 'no usable number: nothing can be prepared');
  const avItem = k2.list.find((it) => it.kind === 'avoir');
  ok(/AV-101/.test(R.messageOf(avItem, { lang: 'fr', shop: 'Maison Mansour', offer: null })), 'the credit reminder names her credit note');
  const note = R.messageOf(k1.list[0], { lang: 'fr', shop: 'Maison Mansour', offer: null });
  ok(note === 'Bonjour Lalla Khadija, c’est Maison Mansour.', 'the free message opens with the first name and the shop → ' + note);
  ok(Object.values(R.__test.ONE_LABEL).every((l) => R.__test.PHRASES[l]), 'every message choice is translated');
}
// N · Un seul journal : une offre partie du tableau de bord (Fidélisation) compte aussi à la caisse
{
  const base = R.buildQueues({ clients, avoirs, offer, now: NOW, segment });
  const id = base.winback[0].client.id;
  const fromDash = { [R.sentKey('retention', id, 'inactive|percent|10')]: NOW - 2 * DAY };
  const q = R.buildQueues({ clients, avoirs, sent: fromDash, offer, now: NOW, segment });
  ok(!q.winback.some((x) => x.client.id === id), 'a customer offered from the dashboard this week gets no second offer at the till');
  ok(q.avoir.length === base.avoir.length, 'credit reminders are never held back by an offer');
  const later = R.buildQueues({ clients, avoirs, sent: { [R.sentKey('retention', id, 'inactive|percent|10')]: NOW - 8 * DAY }, offer, now: NOW, segment });
  ok(later.winback.some((x) => x.client.id === id), 'after a week the till may offer again');
  ok(R.__test.PHRASES[R.__test.MOMENT_TITLE('retention')], 'the recent list names a dashboard offer, translated');
}
console.log(`✓ whatsapp relances: ${n} checks (credit reminders, consented offers, sent once, wa.me links, three languages)`);
