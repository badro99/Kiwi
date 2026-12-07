/* Service night · the devices of the restaurant.
 *
 * Browser devices run the shipped pages against the local stack and are
 * driven the way staff drive them: the Design 2027 till (kiwi-caisse.html,
 * kit components, k-bill / k-menu-grid / k-pay) by real taps, the waiter
 * phone (kiwi-serveur.html) by its cards and its own « Lancer » call.
 * Protocol devices are what has no screen worth driving: the print bridges
 * (the /api/print/jobs CloudPRNT protocol, Bearer token) and the QR guests
 * (the public /api/order relay).
 *
 * Every browser device can lose its network the way a counter does: offline
 * for a while (setOfflineMode), or « the request reached the server and the
 * answer was lost » (CDP Fetch at the response stage, then failRequest),
 * which is the one that makes double charges. */
import { openServiceFloat } from '../surface-matrix-credit-lib.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── a browser page, wired for the night ─────────────────────────────── */
export async function preparePage(browser, night, { who, viewport, cookies = [], storage = {}, clockSkewMs = 0, sw = false }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.who = who;
  page.errors = [];
  page.calls = [];
  page.on('pageerror', (e) => page.errors.push(who + ': ' + String(e && e.message || e).slice(0, 300)));
  page.on('response', (r) => {
    try {
      const u = new URL(r.url());
      if (!u.pathname.startsWith('/api/')) return;
      /* A refused write says which store document it carried (two tills racing on one doc answer 409 stale). */
      const f = r.status() >= 400 ? (String(r.request().postData() || '').match(/"feature"\s*:\s*"([\w-]+)"/) || [])[1] : '';
      page.calls.push({ t: Date.now(), m: r.request().method(), p: u.pathname, s: r.status(), ...(r.status() >= 400 ? { q: u.search.slice(0, 160) + (f ? ' feature=' + f : '') } : {}) });
      if (page.calls.length > 4000) page.calls.splice(0, 1000);
    } catch (_) {}
  });
  /* Sales-feed requests as they LEAVE the page: a feed that stops asking and one that asks and never hears back look the same in page.calls. */
  page.feedAsked = [];
  page.on('request', (r) => { try { const u = new URL(r.url()); if (u.pathname === '/api/feed') { page.feedAsked.push(Date.now()); if (page.feedAsked.length > 200) page.feedAsked.splice(0, 100); } } catch (_) {} });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.setViewport(viewport || { width: 1366, height: 900 });
  /* A device with `sw` runs the real service worker (kiwi-sw.js), the way a
     returning tablet does: that is what a deploy mid-rush has to get through. */
  await page.setBypassServiceWorker(!sw);
  await page.emulateTimezone('Africa/Casablanca');
  for (const c of cookies) await page.setCookie({ ...c, domain: 'localhost', path: '/' });
  await page.evaluateOnNewDocument((store, skew, keepSw) => {
    try { for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v); } catch (_) {}
    try { window.print = () => {}; } catch (_) {}
    if (!keepSw) { try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {} }
    /* The night's hour (the server runs on the same moved clock,
       tools/service-night/clock-preload.mjs) plus this device's own error: a
       tablet never synced, a phone on manual time. window.__simOffset moves
       with the server when the night jumps forward. */
    window.__simOffset = skew;
    {
      const Real = Date, realNow = Real.now.bind(Real);
      function D(...a) { if (!new.target) return new Real(realNow() + window.__simOffset).toString(); return a.length ? new Real(...a) : new Real(realNow() + window.__simOffset); }
      D.prototype = Real.prototype; D.now = () => realNow() + window.__simOffset; D.parse = Real.parse; D.UTC = Real.UTC;
      Object.setPrototypeOf(D, Real); window.Date = D;
    }
  }, storage, (night.clockOffsetMs || 0) + clockSkewMs, sw);
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(60000);
  page.ctx = ctx;
  page.cdp = await page.createCDPSession();
  page.dropNext = installAnswerLoss(page);
  return page;
}

/* The night jumps forward: every page's clock moves with the server's. */
export async function jumpPageClock(page, ms) {
  await page.evaluateOnNewDocument((d) => { window.__simOffset = (window.__simOffset || 0) + d; }, ms).catch(() => {});
  await page.evaluate((d) => { window.__simOffset = (window.__simOffset || 0) + d; }, ms).catch(() => {});
}

/* « Wifi drops mid-payment »: the request reaches the server, the server
 * writes, and the answer never comes back. Armed for one path; the next
 * matching response is failed as InternetDisconnected and the page is taken
 * offline for `offlineMs`, then brought back. */
function installAnswerLoss(page) {
  let armed = null;
  let enabled = false;
  page.cdp.on('Fetch.requestPaused', async (ev) => {
    const a = armed;
    if (a && ev.responseStatusCode && new URL(ev.request.url).pathname === a.path && ev.request.method === 'POST'
      && (!a.bodyHas || String(ev.request.postData || '').includes(a.bodyHas))) {
      armed = null;
      a.hits.push({ t: Date.now(), status: ev.responseStatusCode, body: ev.request.postData ? ev.request.postData.slice(0, 400) : '' });
      await page.cdp.send('Fetch.failRequest', { requestId: ev.requestId, errorReason: 'InternetDisconnected' }).catch(() => {});
      await page.setOfflineMode(true).catch(() => {});
      setTimeout(() => { page.setOfflineMode(false).catch(() => {}); page.evaluate(() => window.dispatchEvent(new Event('online'))).catch(() => {}); a.done && a.done(); }, a.offlineMs);
      return;
    }
    await page.cdp.send('Fetch.continueRequest', { requestId: ev.requestId }).catch(() => {});
  });
  return async (path, offlineMs = 4000, bodyHas = '') => {   // bodyHas: only a request whose body holds it (« Lancer », not « Installer »)
    if (!enabled) {
      enabled = true;
      await page.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*', requestStage: 'Response' }] });
    }
    const a = { path, offlineMs, bodyHas, hits: [] };
    a.finished = new Promise((r) => { a.done = r; });
    armed = a;
    return a;
  };
}

/* Tap a kit element (shadow DOM), finding it again if a poll repainted it. */
export async function kitClick(page, sel, timeout = 15000) {
  for (let i = 0; ; i++) {
    await page.waitForSelector(sel, { visible: true, timeout });
    try { await page.click(sel); return; } catch (e) {
      if (i >= 6 || !/detached|not clickable|not an Element|no longer|Node is either|not visible/i.test(e.message)) throw e;
      await sleep(250);
    }
  }
}

/* ── the Design 2027 restaurant till ──────────────────────────────────── */
export async function openTill(browser, night, { deviceId, who, clockSkewMs = 0, sw = false }) {
  const page = await preparePage(browser, night, {
    who, clockSkewMs, sw,
    cookies: await night.cookies.till(deviceId),
    storage: {
      /* The terminal id pairing stored, the one its terminal cookie proves. */
      'kiwi:caisse:terminal-id:v1': deviceId,
      kiwiPaired: '1', kiwiLiveMerchant: night.merchant, kiwiCaisseLang: 'fr', kiwiDemos: '0',
      kiwiPairedVenue: JSON.stringify({ merchant: night.merchant, type: 'restaurant', name: 'TEST KIWI Nuit de service', location: 'Casablanca' }),
      ['kiwiPlanDeSalle:slug:' + night.merchant]: JSON.stringify(night.plan),
      ['kiwiStationPrinters:' + night.merchant]: JSON.stringify(night.stationDoc),
      kiwiPrinterCfg: JSON.stringify({ ip: '192.168.1.199', port: 9100, auto: true, kitchen: true }),
    },
  });
  // coverage: surface=caisse-restaurant locale=fr viewport=desktop
  await page.goto(night.base + '/kiwi-caisse.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__kiwiCaisseBootedAsDemo === false, { timeout: 30000 });
  await openServiceFloat(page, 300);
  await page.waitForFunction(() => typeof tables !== 'undefined' && Object.keys(tables).length > 0, { timeout: 20000 });
  await toFloor(page);
  return page;
}
export async function toFloor(page) {
  if (await page.evaluate(() => mode !== 'salle')) {
    await kitClick(page, 'k-rail >>> [data-id="floor"]');
    await page.waitForFunction(() => mode === 'salle', { timeout: 8000 });
  }
}
export const tillSync = (page) => page.evaluate(() => { try { KiwiOrderInbox.refresh(); } catch (_) {} }).catch(() => {});
export const tillTableCents = async (page, t) => { await toFloor(page); return page.evaluate((id) => { openTable(id); return Math.round(currentTotal() * 100); }, t); };
export const tillTableStatus = (page, t) => page.evaluate((id) => (tables[id] || {}).status || 'absente', t);

/* A cashier's tap on the plan, with the mouse: it goes through the till's own
   tap handler (« Réglée » opens « Nouvelle commande », a seated phone table
   opens its bill), which calling openTable() directly skips. */
export async function tillTapTable(page, table) {
  /* The plan scrolls, and polls repaint it: a rect measured mid-scroll sent
     the click to the next table, which then got paid for this party. So the
     point is checked with elementFromPoint, and the tap counts only once the
     till shows this table (its bill, « Nouvelle table » or the carte). */
  let shieldWaits = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const at = await page.evaluate(async (id) => {
      const el = [...document.querySelectorAll(TBL_SEL)].find((e) => e.dataset.table === String(id) && e.getClientRects().length);
      if (!el) return null;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      let r = el.getBoundingClientRect();
      for (let i = 0; i < 20; i++) {
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
        const n = el.getBoundingClientRect();
        if (Math.abs(n.top - r.top) < 0.5 && Math.abs(n.left - r.left) < 0.5) break;
        r = n;
      }
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y), tbl = hit && hit.closest(TBL_SEL);
      return { x, y, ok: !!tbl && tbl.dataset.table === String(id), over: hit ? hit.outerHTML.replace(/>[\s\S]*$/, '>').slice(0, 120) + ' in ' + [hit.parentElement, hit.parentElement && hit.parentElement.parentElement].filter(Boolean).map((e) => e.tagName + '.' + String(e.className || '').split(' ')[0] + (e.id ? '#' + e.id : '')).join(' < ') : 'nothing' };
    }, table);
    if (!at) throw new Error(`table ${table} is not on the plan`);
    /* The 700 ms shield after a payment confirm (caisse-phone.js) takes every
       touch on purpose: a cashier's next tap waits it out, it is not a miss. */
    if (!at.ok && /z-index: 2147483000; background: transparent/.test(at.over) && shieldWaits++ < 6) { await sleep(800); attempt--; continue; }
    if (at.ok) {
      await page.mouse.click(at.x, at.y);
      const took = await page.waitForFunction((id) => String(selectedId) === String(id) || mode === 'order'
        || !!document.querySelector('#new-table-modal.is-open'), { timeout: 1500 }, String(table)).then(() => true).catch(() => false);
      if (took) return;
      (page.tapLog = page.tapLog || []).push(`table ${table}: clicked, not opened (${await page.evaluate(() => `mode ${mode}, sel ${selectedId}`)})`);
    } else (page.tapLog = page.tapLog || []).push(`table ${table}: point covered by ${at.over}`);
    page.tapMisses = (page.tapMisses || 0) + 1;
    await sleep(250);
  }
  throw new Error(`the tap on table ${table} never opened it`);
}

/* After a failed step the cashier closes what is open (« Annuler », Échap)
   and goes back to the plan: a window left open would make every next step
   on this till fail for a reason that is not its own. */
export async function tillRecover(page) {
  for (let i = 0; i < 3; i++) {
    const open = await page.evaluate(() => {
      const nt = document.querySelector('#new-table-modal.is-open');
      if (nt) { document.getElementById('nt-cancel').click(); return 'nouvelle table'; }
      if (window.KiwiTillFrame && window.KiwiTillFrame.paying()) return 'paiement';
      return '';
    }).catch(() => '');
    if (!open) break;
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(400);
  }
  await toFloor(page).catch(() => {});
}

/* Open a table at the till, add dishes on the carte, « Envoyer en cuisine ». */
export async function tillOrder(page, table, items) {
  await toFloor(page);
  await tillTapTable(page, table);
  /* A free table, or one still « Réglée » (tableStaysPaid), opens « Nouvelle
     table » first: « Ouvrir la table » / « Nouvelle commande ». */
  await sleep(300);
  if (await page.evaluate(() => !!document.querySelector('#new-table-modal.is-open'))) {
    await kitClick(page, '#nt-confirm', 8000);
    await sleep(300);
  }
  /* The kit opens a fresh table straight on the carte, a moment after « Ouvrir ». */
  await page.waitForFunction(() => mode === 'order', { timeout: 2500 }).catch(() => {});
  if (await page.evaluate(() => mode !== 'order')) {
    await kitClick(page, 'k-bill >>> [data-w="add-items"]', 10000);
  }
  await page.waitForFunction(() => mode === 'order', { timeout: 10000 });
  for (const id of items) { await kitClick(page, `k-menu-grid >>> [data-item="${id}"]`, 10000); await sleep(120); }
  await kitClick(page, 'k-bill >>> [data-w="send"]', 10000);
  await page.waitForFunction(() => mode === 'salle', { timeout: 15000 });
}

/* Cash or card on <k-pay>, the bill already open. */
async function tender(page, kind) {
  /* Who closes the payment under the cashier (chaos night 5: QR tables 11 and 12, the pane shut before « Valider »). */
  await page.evaluate(() => {
    const F = window.KiwiTillFrame; if (!F || F.__watched) return; F.__watched = true;
    const close = F.closePay;
    F.closePay = function () {
      if (F.paying() && !window.__tenderOk) window.__payClosedBy = { at: Date.now(), sel: String(selectedId), mode, rpHidden: !!(document.getElementById('rp-active') || {}).hidden, total: currentTotal(), stack: String(new Error().stack).split('\n').slice(1, 7).map((l) => l.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+\//, '').replace(/\?v=\d+/, '')).join(' < ') };
      return close.apply(this, arguments);
    };
  }).catch(() => {});
  await page.evaluate(() => { window.__payClosedBy = null; window.__tenderOk = false; }).catch(() => {});
  try {
    await kitClick(page, `k-pay >>> [data-method="${kind}"]`, 10000);
    if (kind === 'cash') await kitClick(page, 'k-pay >>> [data-chip]', 10000);
    await kitClick(page, 'k-pay >>> [data-w="confirm"]', 10000);
    await page.evaluate(() => { window.__tenderOk = true; }).catch(() => {});
  } catch (e) {
    const by = await page.evaluate(() => window.__payClosedBy).catch(() => null);
    if (by) e.message += ' · the payment was closed under the cashier: ' + JSON.stringify(by);
    throw e;
  }
}
async function payOpen(page) {
  for (let i = 0; i < 4 && !(await page.evaluate(() => window.KiwiTillFrame.paying())); i++) {
    await kitClick(page, 'k-bill >>> [data-w="pay"]', 10000);
    await page.waitForFunction(() => window.KiwiTillFrame.paying(), { timeout: 2500 }).catch(() => {});
  }
  if (!(await page.evaluate(() => window.KiwiTillFrame.paying()))) throw new Error('the payment never opened' + (page.lastTable ? ' · ' + await tillTableState(page, page.lastTable).catch(() => '') : ''));
}
/* Settle a table: one tender, or a split in equal shares (« Partager »). */
/* What the till holds for one table, for a failure message. */
export const tillTableState = (page, table) => page.evaluate((n) => {
  const id = caisseTableId(n), t = tables[id] || {}, k = tableKey(id);
  const seat = phoneSeats.get(k), inbox = Object.values((window.KiwiOrderInbox && window.KiwiOrderInbox.orders()) || {}).filter((o) => o && String(o.table) === String(n));
  return JSON.stringify({ status: t.status, timerSession: String(t.timerSession || '').slice(-6), sel: selectedId, mode, total: currentTotal(), disc: t.discount || null,
    lines: (tableOrders[id] || []).map((l) => `${l.qty}x${l.price}${l.sent ? 's' : ''}${l.orderProPending ? 'P' : ''}${l.voidPending ? 'V' : ''} ${String(l.orderSession || '').slice(-6)}`),
    seat: seat ? String(seat.session).slice(-6) + '@' + seat.since : null, closedAt: tableClosedAt[k] || 0, skew: serverClock.skew, now: Date.now(),
    inbox: inbox.map((o) => `#${o.number} ${String(o.session || '').slice(-6)} ${o.status}${o.paid ? ' paid' : ''} c${o.created_ts}`) });
}, String(table));
export async function tillPayTable(page, table, how) {
  await toFloor(page);
  page.lastTable = table;
  await tillTapTable(page, table);
  if (!(await page.evaluate((id) => String(selectedId) === String(id), String(table)))) throw new Error('the till did not open this bill · ' + await tillTableState(page, table).catch(() => ''));
  await page.waitForSelector('k-bill >>> [data-w="pay"]', { visible: true, timeout: 10000 });
  if (typeof how === 'string') {
    await payOpen(page);
    await tender(page, how);
  } else {
    await kitClick(page, 'k-bill >>> [data-w="split"]', 10000);
    await page.waitForFunction(() => { const k = document.querySelector('k-split'); return k && !k.hidden && k.getClientRects().length; }, { timeout: 10000 });
    for (let i = 0; i < 20; i++) {
      const cur = await page.evaluate(() => document.querySelector('k-split').plan().n);
      if (cur === how.length) break;
      await kitClick(page, `k-split >>> [data-st="n"] [data-st-dir="${cur < how.length ? 1 : -1}"]`);
      await sleep(120);
    }
    for (let i = 0; i < how.length; i++) {
      await kitClick(page, `k-split >>> [data-share="${i}"]`, 10000);
      await kitClick(page, 'k-split >>> [data-w="pay"]');
      await tender(page, how[i]);
      await page.waitForFunction(() => !window.KiwiTillFrame.paying(), { timeout: 10000 }).catch(() => {});
      await sleep(500);
    }
  }
  await page.waitForFunction(() => !window.KiwiTillFrame.paying(), { timeout: 15000 }).catch(() => {});
}
/* A counter sale (« À emporter »): carte, then one tender. */
export async function tillTakeaway(page, items, how) {
  for (let i = 0; i < 3; i++) {
    await kitClick(page, 'k-rail >>> [data-id="takeaway"]');
    if (await page.waitForFunction(() => mode === 'vrap', { timeout: 3500 }).then(() => true, () => false)) break;
    (page.tapLog = page.tapLog || []).push(`« À emporter » on the rail: clicked, still ${await page.evaluate(() => `mode ${mode}, paying ${window.KiwiTillFrame.paying()}, modal ${[...document.querySelectorAll('.is-open')].map((e) => e.id).filter(Boolean).join('+')}`)}`);
    page.tapMisses = (page.tapMisses || 0) + 1;
  }
  await page.waitForFunction(() => mode === 'vrap', { timeout: 3000 });
  const fresh = await page.$('#vrap-new-order');
  if (fresh && await fresh.evaluate((e) => e.offsetWidth > 0)) { await fresh.click(); await sleep(300); }
  for (const id of items) { await kitClick(page, `k-menu-grid >>> [data-item="${id}"]`, 10000); await sleep(120); }
  /* A tap the grid did not take leaves a dish off the ticket: the guest pays
     less than the sim rang (chaos night 4: one orange juice, 22,50 MAD). Tap
     again what is missing, so I1 judges the till and not the mouse. */
  const want = items.reduce((m, id) => ((m[id] = (m[id] || 0) + 1), m), {});
  const missing = () => page.evaluate((w) => { const have = {}; cart.forEach((l) => { have[l.id] = (have[l.id] || 0) + l.qty; }); return Object.entries(w).flatMap(([id, n]) => Array(Math.max(0, n - (have[id] || 0))).fill(id)).concat(Object.keys(have).filter((id) => have[id] > (w[id] || 0)).map((id) => '+' + id)); }, want);
  for (let i = 0; i < 2; i++) {
    const miss = await page.waitForFunction((w) => { const have = {}; cart.forEach((l) => { have[l.id] = (have[l.id] || 0) + l.qty; }); return Object.keys(w).every((id) => have[id] === w[id]) && Object.keys(have).every((id) => w[id]); }, { timeout: 2500 }, want).then(() => [], () => missing());
    if (!miss.length) break;
    (page.tapLog = page.tapLog || []).push(`à emporter · the ticket ${miss.some((m) => m[0] === '+') ? 'has extra' : 'lacks'} ${miss.join(', ')} after the taps${i ? ' (again)' : ''}`);
    page.tapMisses = (page.tapMisses || 0) + 1;
    if (miss.some((m) => m[0] === '+')) throw new Error('the takeaway ticket holds a dish nobody tapped: ' + miss.join(', '));
    for (const id of miss) { await kitClick(page, `k-menu-grid >>> [data-item="${id}"]`, 10000); await sleep(150); }
  }
  { const left = await missing(); if (left.length) throw new Error('the takeaway ticket never matched the taps: ' + left.join(', ')); }
  await payOpen(page);
  await tender(page, how);
  await page.waitForFunction(() => !window.KiwiTillFrame.paying(), { timeout: 15000 }).catch(() => {});
  await toFloor(page).catch(() => {});
}

/* The till's own « Rapport du jour » (Plus › Ventes › Résumé): the shift's
 * journal, as the cashier reads it. Returns the « Net après remboursements »
 * figure in centimes, or throws with what the drawer showed. */
export async function tillReportNet(page) {
  await toFloor(page);
  const text = await page.evaluate(async () => {
    const s = document.querySelector('k-sidebar');
    const row = () => s && s.shadowRoot && s.shadowRoot.querySelector('[data-id="m:sales"]');
    for (let i = 0; i < 3 && !(row() && row().getClientRects().length); i++) {
      document.querySelector('k-rail').shadowRoot.querySelector('[data-id="more"]').click();
      await new Promise((r) => setTimeout(r, 600));
    }
    row().click();
    await new Promise((r) => setTimeout(r, 1200));
    const tab = document.querySelector('[data-rp-tab="resume"]'); if (tab) tab.click();
    await new Promise((r) => setTimeout(r, 800));
    const d = document.getElementById('journal-drawer');
    const txt = d ? d.innerText : '';
    const c = document.getElementById('journal-drawer-close'); if (c) c.click();
    return txt;
  });
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const i = lines.findIndex((l) => /^NET APRÈS REMBOURSEMENTS$/i.test(l));
  if (i < 0) {
    if (lines.some((l) => /Aucune vente/i.test(l))) return 0;
    throw new Error('no « Net après remboursements » line: ' + lines.slice(0, 10).join(' | '));
  }
  const v = lines[i + 1].replace(/[\u00a0\u202f\s]/g, '');
  const m = /(-?)(\d+)(?:,(\d{1,2}))?/.exec(v);
  if (!m) throw new Error('unreadable net « ' + lines[i + 1] + ' »');
  return (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number((m[3] || '0').padEnd(2, '0')));
}

/* Close the register (« Clôturer »): the cashier counts the drawer and copies
 * the card terminal's Z, then the shipped closeRegister() writes the report,
 * the Z (sent to /api/z-reconciliation) and the cash-session close event.
 * The kit's count sheet only fills #clo-count / #clo-card-z and calls the same
 * closeRegister(); the operator code step in front of it is skipped (it is
 * auth, not money). Returns what the till itself expected. */
export async function tillCloseZ(page, { countedCents, cardCents }) {
  await toFloor(page);
  const seen = await page.evaluate(async (counted, card) => {
    openCloture();
    await new Promise((r) => setTimeout(r, 800));
    document.querySelectorAll('k-sheet[size="count"]').forEach((sh) => sh.removeAttribute('open'));
    const open = typeof openTableBills === 'function' ? openTableBills().map((b) => String(b.id)) : [];
    const ack = document.getElementById('clo-open-ack'); if (ack && open.length) ack.checked = true;
    document.getElementById('clo-count').value = (counted / 100).toFixed(2);
    document.getElementById('clo-card-z').value = (card / 100).toFixed(2);
    return { expectedCash: Math.round(drawerExpected() * 100), expectedCard: Math.round((typeof clotureCardExpected === 'number' ? clotureCardExpected : NaN) * 100), openBills: open };
  }, countedCents, cardCents);
  const nav = page.waitForNavigation({ timeout: 40000 }).catch(() => null);
  await page.evaluate(() => { closeRegister(); });
  await nav;
  return seen;
}

/* ── the waiter's phone ───────────────────────────────────────────────── */
export async function openWaiter(browser, night, { staffId, who, clockSkewMs = 0 }) {
  const cookie = await night.cookies.waiter(staffId);
  const page = await preparePage(browser, night, {
    who, clockSkewMs, viewport: { width: 390, height: 844 },
    cookies: [{ name: cookie.slice(0, cookie.indexOf('=')), value: cookie.slice(cookie.indexOf('=') + 1) }],
    storage: { kiwiEmployeeMerchant: night.merchant, ['kiwi-employee-language:' + night.merchant]: 'fr' },
  });
  // coverage: surface=employee locale=fr viewport=phone
  await page.goto(night.base + '/kiwi-serveur.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('screen-main')?.classList.contains('is-active'), { timeout: 30000 });
  await page.waitForSelector('.table-card[data-table]', { visible: true, timeout: 20000 });
  return page;
}
export const waiterSync = (page) => page.evaluate(() => { try { pollServiceSync(); } catch (_) {} }).catch(() => {});

async function waiterTap(page, sel) {
  for (let i = 0; ; i++) {
    /* A card low on the list sits under the floating tab bar: a thumb scrolls
       it up first, so the tap lands on the card, not on the bar. */
    await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'center' }); }, sel).catch(() => {});
    try { await page.click(sel); return; } catch (e) {
      if (i >= 5 || !/detached|not clickable|not visible|No element/i.test(e.message)) throw e;
      await sleep(350);
    }
  }
}
/* Back to the floor (Tables tab), from wherever the phone was left. */
export async function waiterToFloor(page) {
  if (await page.evaluate(() => document.getElementById('screen-table')?.classList.contains('is-active'))) {
    await waiterTap(page, '#td-back');
    await sleep(250);
  }
  await page.evaluate(() => { try { closeSheets && closeSheets(); } catch (_) {} });
  if (!(await page.evaluate(() => !!document.querySelector('.tab-tables.is-active')))) {
    await waiterTap(page, '.bt-btn[data-tab="tables"]');
    await page.waitForSelector('.tab-tables.is-active', { timeout: 8000 });
  }
}
/* Seat a free table (or reopen ours), take dishes, « Voir la commande »,
   « Lancer la commande »: the taps a waiter makes, and the phone's own send. */
export async function waiterOrder(page, table, items) {
  await waiterToFloor(page);
  const card = `.table-card[data-table="${table}"]`;
  await page.waitForSelector(card, { visible: true, timeout: 15000 });
  await waiterTap(page, card);
  /* A free table opens « Nouvelle table » (covers, « Ouvrir »); one still
     « Réglée » (tableStaysPaid) opens the same window with « Nouvelle commande ». */
  await page.waitForFunction(() => document.querySelector('#new-table-modal.is-open') || document.getElementById('screen-table')?.classList.contains('is-active'), { timeout: 8000 });
  if (await page.evaluate(() => !!document.querySelector('#new-table-modal.is-open'))) {
    await sleep(350);
    await waiterTap(page, '#nt-confirm');
    /* « ouverture non enregistrée, réessayez » (no answer, no network): the window stays open and the waiter taps again. */
    for (let i = 0; i < 2 && !(await page.waitForFunction(() => !document.querySelector('#new-table-modal.is-open'), { timeout: 14000 }).then(() => true, () => false)); i++) {
      page.openRetries = (page.openRetries || 0) + 1;
      await page.waitForFunction(() => !document.getElementById('nt-confirm')?.disabled, { timeout: 5000 }).catch(() => {});
      await waiterTap(page, '#nt-confirm');
    }
  }
  await page.waitForSelector('#td-footer [data-action="take-order"]', { visible: true, timeout: 15000 });
  await waiterTap(page, '#td-footer [data-action="take-order"]');
  await page.waitForSelector('.tab-menu.is-active', { timeout: 10000 });
  for (const id of items) {
    await page.waitForSelector(`.menu-item[data-menu-id="${id}"]`, { timeout: 15000 });
    await page.evaluate((id) => { document.querySelector(`.menu-item[data-menu-id="${id}"]`).click(); }, id);
    await sleep(150);
  }
  await waiterTap(page, '#menu-cart-bar');
  await page.waitForSelector('#td-footer [data-action="lancer"]', { visible: true, timeout: 10000 });
  const lancer = async () => {
    let sent = 0;
    const answer = new Promise((resolve) => {
      const done = (v) => { page.off('response', onRes); page.off('requestfailed', onFail); page.off('request', onReq); resolve(v); };
      const mine = (r) => new URL(r.url()).pathname === '/api/order/queue' && r.method() === 'POST';
      const onReq = (rq) => { if (mine(rq)) sent++; };
      const onRes = (r) => { if (mine(r.request())) r.json().then((j) => done({ ...j, http: r.status() }), () => done({ http: r.status() })); };
      const onFail = (rq) => { if (mine(rq)) done({ http: 0, failed: rq.failure() && rq.failure().errorText }); };
      page.on('request', onReq); page.on('response', onRes); page.on('requestfailed', onFail);
      /* Twenty seconds with no answer: say what the phone held, the screenshot comes after the floor. */
      setTimeout(() => page.evaluate((t) => {
        const own = (name) => { try { return eval(name); } catch (_) { return undefined; } };   // the app's script-scope names
        const lines = own('tableOrders') && own('tableOrders')[t] || [];
        const pend = typeof own('svReadPending') === 'function' ? own('svReadPending')(t) : null;
        const flights = own('svSendFlights');
        const btn = document.querySelector('#td-footer [data-action="lancer"]');
        return { flight: !!(flights && flights.has && flights.has(t)), offline: typeof own('svKnownOffline') === 'function' ? own('svKnownOffline')() : null,
          pending: pend ? { ref: pend.ref, lines: (pend.lines || []).length } : null, unsent: lines.filter((l) => (+l.qty || 0) > (+l.sentQty || 0)).length,
          status: own('tables') && own('tables')[t] && own('tables')[t].status, session: own('serviceTableSessions') && own('serviceTableSessions').get(t) || '',
          button: btn ? (btn.classList.contains('is-busy') ? 'busy' : 'idle') : 'gone', toast: (document.querySelector('.toast, #toast') || {}).textContent || '',
          screen: (document.querySelector('.screen.is-active, [id^="screen-"].is-active') || {}).id || '' };
      }, String(table)).catch((e) => ({ evalError: String(e).slice(0, 80) })).then((held) => done({ http: -1, timeout: true, sent, held })), 20000);
    });
    await waiterTap(page, '#td-footer [data-action="lancer"]');
    const r = await answer;
    await page.waitForFunction(() => !document.querySelector('#td-footer [data-action="lancer"].is-busy'), { timeout: 4000 }).catch(() => {});
    return r;
  };
  let res = await lancer();
  /* « la table a été réglée ou rouverte, rechargez-la » (409, retry) : the
     phone still held the visit the till just closed. The waiter waits for the
     next poll and taps « Lancer » again, once; the report counts it. */
  if (res.http === 409 && res.retry) {
    page.lancerRetries = (page.lancerRetries || 0) + 1;
    await sleep(2500);
    if (await page.evaluate(() => { const b = document.querySelector('#td-footer [data-action="lancer"]'); return !!b && !!b.getClientRects().length; })) res = await lancer();
    /* No « Lancer » left: the phone resent its held batch itself once it knew the visit was gone (svDrainPendingBatches).
       Sent means nothing unsent and no batch held for this table, within ten seconds. */
    else if (await page.waitForFunction((t) => { const own = (n) => { try { return eval(n); } catch (_) { return undefined; } };
      const lines = (own('tableOrders') || {})[t] || [];
      return !lines.some((l) => (+l.qty || 0) > (+l.sentQty || 0)) && !(typeof own('svReadPending') === 'function' && own('svReadPending')(t)); }, { timeout: 10000 }, String(table)).then(() => true, () => false)) {
      res = { http: 200, ok: true, resentByPhone: true };
    }
  }
  await waiterToFloor(page).catch(() => {});
  if (!(res.http === 200 && res.ok !== false)) throw new Error('« Lancer » answered ' + JSON.stringify(res).slice(0, res.held ? 700 : 200));
  return res;
}
/* « Encaisser » on the phone. A refusal (nothing to pay, lines not sent, no
   visit known yet) throws with what the phone held, so the night never takes
   an unpaid table for a paid one. */
export async function waiterPay(page, table, method) {
  const r = await page.evaluate(async (t, m) => {
    const why = { total: typeof getTableTotal === 'function' ? getTableTotal(t) : null, session: serviceTableSessions.get(t) || '',
      unsent: (tableOrders[t] || []).some((l) => (+l.qty || 0) > (+l.sentQty || 0)), dirty: dirtyOrders.has(t), status: tables[t] && tables[t].status,
      /* What the phone read last: the floor state it took (status, server time, writer), the visit's opening time and the orders it holds for the table (night 18, table 7 « Réglée » at 0 MAD under a new party). */
      floor: typeof serviceStateVersion !== 'undefined' ? serviceStateVersion.get(t) || null : null, openedTs: tables[t] && tables[t].openedTs, paidAt: tables[t] && tables[t].paidAt,
      lines: (tableOrders[t] || []).length, canonical: typeof serviceCanonicalOrders !== 'undefined' ? Array.from(serviceCanonicalOrders.values()).filter((o) => String(o.table) === String(t)).map((o) => ({ session: String(o.session || '').slice(-5), total: o.total, status: o.status })) : null,
      syncAgo: typeof svSync !== 'undefined' && svSync.lastOkAt ? Date.now() - svSync.lastOkAt : null };
    const ok = await markTablePaid(t, m);
    return { ok, why };
  }, table, method);
  if (r.ok === false) throw new Error('the phone refused « Encaisser » · ' + JSON.stringify(r.why));
  return r.ok;
}

/* What a thermal printer would show: ESC/GS command sequences dropped,
 * text decoded as the printers' code page (CP858 ≈ latin1 for French). */
export function escposText(buf) {
  const out = [];
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if (c === 0x1b) { const n = buf[i + 1]; i += (n === 0x40 ? 1 : n === 0x74 || n === 0x61 || n === 0x45 || n === 0x21 || n === 0x2d || n === 0x64 || n === 0x4d || n === 0x47 || n === 0x7b || n === 0x33 || n === 0x52 ? 2 : n === 0x70 ? 4 : 1); continue; }
    if (c === 0x1d) { const n = buf[i + 1]; i += (n === 0x56 ? (buf[i + 2] === 0x41 || buf[i + 2] === 0x42 ? 3 : 2) : n === 0x21 || n === 0x42 || n === 0x48 || n === 0x66 || n === 0x68 || n === 0x77 ? 2 : 1); continue; }
    if (c === 0x0a) { out.push('\n'); continue; }
    if (c < 0x20) continue;
    out.push(String.fromCharCode(c));
  }
  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ── a print bridge on the counter (protocol) ─────────────────────────── */
/* Polls /api/print/jobs like bridge ≥ 1.4.0, « prints » by recording each
 * job with the printer it was sent to, and acknowledges. Can be unplugged
 * (offline) and plugged back in, or made slow. */
export function bridge(night, b, { onPrint, log } = {}) {
  const state = { id: b.id, name: b.name, online: true, printed: [], acks: 0, errors: 0, polls: 0, stopped: false, ackDelayMs: 0, dropAcks: false };
  const headers = { Authorization: 'Bearer ' + b.token, 'Content-Type': 'application/json' };
  (async function loop() {
    while (!state.stopped) {
      if (!state.online) { await sleep(500); continue; }
      let wait = 1000;
      try {
        const r = await fetch(night.base + '/api/print/jobs', { headers });
        state.polls++;
        const j = await r.json().catch(() => null);
        if (r.ok && j && Array.isArray(j.jobs)) {
          wait = Math.min(Math.max(Number(j.poll) || 1000, 250), 2000);
          for (const job of j.jobs) {
            const bytes = job.dataB64 ? Buffer.from(job.dataB64, 'base64') : Buffer.alloc(0);
            const rec = { at: Date.now(), bridge: b.name, id: job.id, kind: job.kind, target: job.target, bytes, text: escposText(bytes) };
            state.printed.push(rec);
            onPrint && onPrint(rec);
            if (state.ackDelayMs) await sleep(state.ackDelayMs);
            if (state.dropAcks) continue;
            const a = await fetch(night.base + '/api/print/jobs', { method: 'POST', headers, body: JSON.stringify({ action: 'ack', id: job.id, ok: true, bytes: rec.bytes.length }) });
            if (a.ok) state.acks++; else state.errors++;
          }
        } else if (!r.ok) { state.errors++; log && log(`${b.name} poll ${r.status}`); }
      } catch (e) { state.errors++; }
      await sleep(wait);
    }
  })();
  return state;
}

/* ── a QR guest at a table (protocol, the public OrderPro relay) ──────── */
export async function guestOrder(night, table, items, { note = '' } = {}) {
  const jar = [];
  const call = async (method, p, body) => {
    const r = await fetch(night.base + p, {
      method, headers: { 'Content-Type': 'application/json', Origin: night.base, ...(jar.length ? { Cookie: jar.join('; ') } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    for (const c of set) jar.push(c.split(';')[0]);
    let j = null; try { j = await r.json(); } catch (_) {}
    return { status: r.status, body: j };
  };
  return { call, jar };
}
