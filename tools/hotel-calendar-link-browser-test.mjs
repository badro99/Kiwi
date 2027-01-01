#!/usr/bin/env node
/* « Kiwi publie le calendrier de l'établissement en iCal. »
 *
 *   node tools/hotel-calendar-link-browser-test.mjs
 *
 * Avant le 31 décembre 2026, le lien à donner à Booking ou Airbnb n'existait qu'après avoir connecté leur calendrier :
 * un hôtel sans calendrier entrant n'en trouvait aucun. Joué ici : un hôtel neuf, le lien d'une chambre copié depuis
 * le tableau de bord, puis lu comme Booking le lirait, sans être connecté. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const DAY = 864e5, day = (n) => new Date(Date.now() - 5 * 3600e3 + n * DAY).toISOString().slice(0, 10), PIC = process.env.PICS;
const shop = await openShop({ type: 'hotel', name: 'lien-calendrier' });
const book = (id, n, channel, feedId, from, to) => {
  const now = Date.now(), b = { id, code: 'H-' + id, customer: { name: 'Client ' + id, phone: '', email: '' }, serviceId: 'rt_double', resourceId: 'room:t:' + n, startAt: Date.parse(day(from) + 'T15:00Z'), endAt: Date.parse(day(to) + 'T11:00Z'), partySize: 2, status: 'confirmed', source: 'staff', note: '', createdAt: now, updatedAt: now,
    hotel: { roomTypeName: 'Double', checkIn: day(from), checkOut: day(to), nights: to - from, rate: 600, total: 600 * (to - from), channel, feedId, dossierId: '', groupName: '' } };
  shop.db.prepare(`INSERT OR REPLACE INTO hotel_reservations (merchant,id,code,room_id,room_type_id,start_at,end_at,check_in,check_out,status,channel,external_ref,customer_name,customer_phone,customer_email,party_size,rate,total,raw_json,created_ts,updated_ts)
    VALUES (?,?,?,?,'rt_double',?,?,?,?,'confirmed',?,'',?,'','',2,600,?,?,?,?)`).run(shop.merchant, id, b.code, b.resourceId, b.startAt, b.endAt, b.hotel.checkIn, b.hotel.checkOut, channel, b.customer.name, b.hotel.total, JSON.stringify(b), now, now);
  return b;
};
shop.doc('rooms', { v: 4, baseRate: 600, roomTypes: [{ id: 'rt_double', name: 'Double', rate: 600, maxGuests: 2, updatedAt: 1 }], floors: [{ id: 'fl_1', name: '1er étage', updatedAt: 1 }],
  rooms: [102, 101].map((n) => ({ id: 'room:t:' + n, n, typeId: 'rt_double', typeName: 'Double', floorId: 'fl_1', floor: '1er étage', rate: null, status: 'libre', hk: 'clean', updatedAt: 1 })), folios: [] });
shop.doc('reservations', { v: 1, settings: {}, services: [], resources: [], blocked: [], bookings: [book('direct', 101, 'direct', '', 3, 5), book('imported', 101, 'booking', 'chl-old', 8, 9), book('next-door', 102, 'direct', '', 3, 4)] });

try {
  await shop.S.run('un hôtel sans calendrier connecté donne le sien à Booking', async (t) => {
    for (const size of ['desktop', 'phone']) {
      const d = await shop.dashboard(t, size, { nav: 'canaux' });
      assert.ok(await d.until(() => !!document.querySelector('[data-hx-kiwi-links=booking]'), null, 20000), 'le bouton est là sans rien connecter'); await sleep(900);
      if (PIC) await d.page.screenshot({ path: `${PIC}/cal-${size}.png`, fullPage: false });
      await d.tap('[data-hx-kiwi-links=booking]'); assert.ok(await d.until(() => document.querySelectorAll('.hx-hotel-modal [data-hx-channel-copy]').length === 2, null, 12000), 'un lien par chambre'); await sleep(500);
      const seen = await d.page.evaluate(() => { const m = document.querySelector('.hx-hotel-modal'); return { rooms: [...m.querySelectorAll('[data-hx-link-room]')].map((e) => e.textContent.trim()), links: [...m.querySelectorAll('input')].map((e) => e.value), wide: m.scrollWidth > m.clientWidth + 1, title: m.innerText.split('\n').slice(0, 3).join(' | ') }; });
      if (PIC) await d.page.screenshot({ path: `${PIC}/cal-open-${size}.png` });
      assert.deepEqual(seen.rooms, ['Chambre 101', 'Chambre 102']); assert.match(seen.title, /Booking\.com/); assert.equal(seen.wide, false, 'rien ne dépasse');
      const url = new URL(seen.links[0]), res = await fetch(url), ics = await res.text();
      assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /text\/calendar/);
      assert.deepEqual([...ics.matchAll(/DTSTART;VALUE=DATE:(\d+)/g)].map((m) => m[1]), [day(3).replace(/-/g, '')], 'la réservation directe ferme la chambre ; celle venue de Booking ne lui revient pas');
      assert.doesNotMatch(ics, /Client/, 'aucun nom de client');
      assert.equal((await fetch(url.href.slice(0, -2) + 'xx')).status, 404, 'un lien modifié ne lit rien');
      await d.page.evaluate(() => { navigator.clipboard.writeText = async (x) => { window.__copied = x; }; }); await d.tap('.hx-hotel-modal [data-hx-channel-copy]'); await sleep(200);
      assert.equal(await d.page.evaluate(() => window.__copied), seen.links[0]);
      const airbnb = await d.page.evaluate(async (m) => (await (await fetch('/api/hotel/channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'links', merchant: m, channel: 'airbnb' }) })).json()).links[0].url, shop.merchant);
      /* Un calendrier déjà connecté a donné son propre lien : il s'arrête avec les autres. */
      shop.db.prepare("INSERT OR REPLACE INTO channel_links (id,merchant,channel,label,hash,config,status,created_ts,last_err) VALUES ('chl-played',?,'booking','Joué','h',?,'paused',?,'')").run(shop.merchant, JSON.stringify({ v: 1, roomId: 'room:t:101' }), Date.now());
      const linked = () => d.page.evaluate(async (m) => (await (await fetch('/api/hotel/channels?merchant=' + m)).json()).channels.find((c) => c.id === 'chl-played').exportUrl, shop.merchant), before = await linked();
      assert.equal((await fetch(before)).status, 200);
      await d.tap('[data-hx-link-replace]'); await sleep(200); assert.equal((await fetch(url)).status, 200, 'un seul appui prévient et n’arrête rien'); assert.match(await d.text('[data-hx-link-note]'), /s’arrêtent aussitôt/);
      if (PIC) await d.page.screenshot({ path: `${PIC}/cal-sure-${size}.png` });
      await d.tap('[data-hx-link-replace]'); assert.ok(await d.until(() => !document.querySelector('[data-hx-link-replace]'), null, 12000));
      const fresh = await d.page.evaluate(() => document.querySelector('.hx-hotel-modal input').value);
      assert.equal((await fetch(url)).status, 404, 'le lien remplacé ne lit plus rien'); assert.equal((await fetch(fresh)).status, 200, 'le nouveau marche'); assert.equal((await fetch(before)).status, 404, 'celui du calendrier connecté aussi'); assert.equal((await fetch(await linked())).status, 200); assert.equal((await fetch(airbnb)).status, 200, 'ceux d’Airbnb ne bougent pas');
      assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);
    }
  });
  await shop.S.run('le nouveau tableau de bord donne le même lien, sans montrer son jeton', async (t) => {
    const d = await shop.dashboard(t, 'phone', { nav: 'canaux', storage: { kiwiSky: '1' } }), page = d.page;
    await page.evaluate(() => { navigator.clipboard.writeText = async (x) => { window.__copied = x; }; });
    const press = (re, where) => page.waitForFunction((re, where) => { const b = [...document.querySelectorAll(where + ' button')].find((x) => x.checkVisibility() && new RegExp(re).test(x.innerText)); if (b) b.click(); return !!b; }, { timeout: 20000 }, re, where);
    await press('^Donner le calendrier Kiwi', '.sk-own.is'); await page.waitForFunction(() => document.querySelectorAll('.pp.fm .fm-tk').length === 2, { timeout: 12000 }); await sleep(600);
    const win = () => page.evaluate(() => { const e = [...document.querySelectorAll('.pp.fm')].pop(); return e ? { t: e.innerText.replace(/\s+/g, ' '), wide: e.scrollWidth > e.clientWidth + 1 } : { t: '' }; });
    const w = await win(); assert.match(w.t, /Le calendrier Kiwi pour Booking\.com.*Chambre 101 Copier Chambre 102 Copier/); assert.doesNotMatch(w.t, /token=|http/); assert.equal(w.wide, false);
    await press('^Copier', '.pp.fm'); await sleep(300); assert.match(await page.evaluate(() => window.__copied || ''), /^https?:\/\/.+\/api\/hotel\/ical\?token=/);
    await press('^Remplacer les liens', '.pp.fm'); await sleep(500); assert.match((await win()).t, /s’arrêtent aussitôt.*Oui, les remplacer/, 'remplacer se confirme');
  });
} finally { process.exit(await shop.S.finish({ exit: false })); }
