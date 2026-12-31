/* Kiwi · the last till, on the home page under the living sky.
 *
 * The first thing an owner asks in the morning: was the till closed, by whom, and was anything missing? Today's page
 * speaks only of a gap (the bell, « Pour vous ») and says nothing when all is well, which leaves the question open.
 * One line answers it, from what the till itself kept: the drawers of the last day that has any, today's once they are
 * all closed. A press opens that day's report, where the count is written line by line.
 *
 * What is never said: « nothing is missing » for a drawer nobody counted, or when two drawers make up for each other;
 * a gap found when one person handed the till to another counts as much as the one found at night. A shop whose till
 * keeps no drawer has no line. Like the bell, it speaks to the owner alone.
 * tools/sky-last-till-test.mjs */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky')) return;
  const W = {
    fr: { d0: 'Caisse du jour', d1: 'Caisse d’hier', dN: 'Caisse de {d}', ok: '{c}, rien ne manque', less: '{c}, il manque {a}', more: '{c}, {a} de trop', both: '{c}, il manque {a} et {b} de trop', nc: '{c}, tiroir non compté', ncN: '{c}, {n} tiroirs non comptés', open: '{c}, pas encore fermée', end: 'Fermée à {h}', endN: '{n} tiroirs, le dernier fermé à {h}', from: 'Ouverte à {h}', by: ' par {n}', left: ', {n} non compté', leftN: ', {n} non comptés', hand: ', dont {a} à la passation' },
    en: { d0: 'Today’s till', d1: 'Yesterday’s till', dN: '{d}’s till', ok: '{c}, nothing missing', less: '{c}, {a} short', more: '{c}, {a} over', both: '{c}, {a} short and {b} over', nc: '{c}, drawer not counted', ncN: '{c}, {n} drawers not counted', open: '{c}, not closed yet', end: 'Closed at {h}', endN: '{n} drawers, the last closed at {h}', from: 'Opened at {h}', by: ' by {n}', left: ', {n} not counted', leftN: ', {n} not counted', hand: ', {a} of it at the handover' },
    ar: { d0: 'صندوق اليوم', d1: 'صندوق الأمس', dN: 'صندوق {d}', ok: '{c}، لا ينقص شيء', less: '{c}، ينقص {a}', more: '{c}، زيادة {a}', both: '{c}، ينقص {a} وزيادة {b}', nc: '{c}، لم يُعدّ', ncN: '{c}، صناديق لم تُعدّ: {n}', open: '{c}، لم يُغلق بعد', end: 'أُغلق على {h}', endN: 'عدد الصناديق {n}، أُغلق آخرها على {h}', from: 'فُتح على {h}', by: ' من طرف {n}', left: '، لم يُعدّ منها {n}', leftN: '، لم يُعدّ منها {n}', hand: '، منها {a} عند تسليم الصندوق' }
  }, lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o = {}) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]);
  const D = () => window.KiwiDayReport, H = () => window.KiwiSkyHome, cents = (v) => Math.round((+v || 0) * 100);

  /* what the till kept of a day; the sample shop lends its own (sample-week.js) */
  const lent = (day) => { let own = null; dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'day', day, take(x) { own = x; } } })); if (!own || !own.openedAt) return null; const C = window.KiwiDemoClock; return D().build({ day, sales: C.getDaySales(day), session: own, store: {}, source: 'dashboard' }); };
  /* the last day that has drawers, a week back at most. Today's are spoken of once the last one is closed */
  function find() {
    const R = D(), now = R.today(), real = R.isReal(), kept = new Map(real ? R.list().slice(0, 9).map((r) => [r.day, r]) : []);
    for (let i = 0; i < 7; i++) {
      const day = R.shiftDay(now, -i), r = real ? kept.get(day) : lent(day), S = r ? R.drawerSessions(r) : [], shut = S.filter((s) => s.closedAt); if (!S.length || !i && shut.length < S.length) continue;
      if (!shut.length) return { day, ago: i, open: 1, at: S[S.length - 1].openedAt, who: S[S.length - 1].openedBy || '' };
      const last = shut.reduce((a, b) => (b.closedAt > a.closedAt ? b : a)), counted = shut.filter((s) => s.cash.counted != null), hand = shut.map((s) => cents(R.drawerGap(s.cash))), G = counted.map((s) => cents(s.cash.ecart)).concat(hand);
      return { day, ago: i, n: shut.length, none: shut.length - counted.length, hand: hand.reduce((n, g) => n + g, 0), less: -G.reduce((n, g) => n + Math.min(0, g), 0), more: G.reduce((n, g) => n + Math.max(0, g), 0), at: last.closedAt, who: last.closedBy || '' };
    }
    return null;
  }
  /* the reports of a big shop are long to read: once, then again only when the till sends something. The sample shop's own
     till is still on its way when the home is first written: « nothing yet » is not kept there */
  let memo = null; const last = () => { const k = window.KiwiSkyBooks.shop() + '|' + D().today() + '|' + D().isReal(); if (!memo || memo.k !== k || !memo.v && !D().isReal()) memo = { k, v: find() }; return memo.v; };

  const mad = (c) => H().num(c / 100, c % 100 ? 2 : 0) + '\u00a0' + H().unit(), tag = () => ({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' })[lang()];
  const name = (x) => (x.ago < 2 ? w('d' + x.ago) : w('dN', { d: new Intl.DateTimeFormat(tag(), { weekday: 'long' }).format(new Date(x.day + 'T12:00:00')) })), hour = (t) => new Intl.DateTimeFormat(tag(), { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: D().timezone() }).format(t);
  function read() {
    if (!D() || (window.__kiwiRole || 'owner') !== 'owner') return null; const x = last(); if (!x) return null;
    const c = name(x), h = hour(x.at), by = x.who ? w('by', { n: /* a short name is never cut in two */ x.who.length < 24 ? x.who.replace(/ /g, '\u00a0') : x.who }) : ''; if (x.open) return { day: x.day, t: w('open', { c }), s: w('from', { h }) + by };
    const gap = x.less || x.more, t = x.less && x.more ? w('both', { c, a: mad(x.less), b: mad(x.more) }) : gap ? w(x.less ? 'less' : 'more', { c, a: mad(gap) }) : x.none ? w(x.none > 1 ? 'ncN' : 'nc', { c, n: x.none }) : w('ok', { c });
    const sign = x.hand && '\u2066' + (x.hand < 0 ? '−' : '+') + mad(Math.abs(x.hand)) + '\u2069';
    return { day: x.day, t, s: (x.n > 1 ? w('endN', { n: x.n, h }) : w('end', { h })) + by + (gap && x.none ? w(x.none > 1 ? 'leftN' : 'left', { n: x.none }) : '') + (sign ? w('hand', { a: sign }) : '') };
  }
  /* the reports' own file may come after the home is first written: whichever is last signs up for what the till sends, or
     an early « nothing » would stay there until the page is loaded again */
  let sheet = null, heard = false; const again = () => { memo = null; sheet.refresh(); }, hear = () => { if (heard || !sheet || !D() || !D().subscribe) return false; heard = true; D().subscribe(again); return true; };
  addEventListener('kiwi:sheet', (e) => { sheet = e.detail; sheet.till(read); hear(); }); addEventListener('kiwi-day-report-ready', () => { if (hear()) again(); });
})();
