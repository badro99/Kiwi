/* Kiwi · page-template-lib.mjs : opens every dashboard subpage of every trade
 * and measures it against the one page template (docs/specs/page-template.md).
 *
 * Used by tools/page-template-browser-test.mjs (the guard) and by hand while a
 * page is being worked on:
 *   node tools/page-template-browser-test.mjs --store boutique --nav promos --shots /tmp/out
 *
 * STORES: the three demo stores, the hotel demo, and one locally seeded store
 * per exact trade (empty books: what a new merchant sees). */
import fs from 'node:fs';
import { demoPage, sleep, SIZES } from './surface-matrix-lib.mjs';

Object.assign(SIZES, {
  wide: { width: 1440, height: 900 }, laptop: { width: 1024, height: 800 },
  portrait: { width: 834, height: 1112, isMobile: true, hasTouch: true },
});

/* Trade families. `demo` reads the demo's own data; `seed` is a local store. */
const seed = (type, subtype) => ({ seed: { id: 'v-tpl-' + subtype, name: 'Maison Témoin', fullDisplay: 'Maison Témoin', slug: 'tpl-' + subtype, type, subtype, custom: true, status: 'En service' } });
export const STORES = {
  cafe: { demo: '' }, boutique: { demo: 'maisonMansour' }, spa: { demo: 'spaBahia' }, hotel: { type: 'hotel' },
  fastfood: seed('restaurant', 'fastfood'), bakery: seed('restaurant', 'bakery'), pizzeria: seed('restaurant', 'pizzeria'),
  traiteur: seed('restaurant', 'traiteur'), foodtruck: seed('restaurant', 'foodtruck'), coffee: seed('restaurant', 'cafe'),
  maison: seed('boutique', 'maison'), epicerie: seed('boutique', 'epicerie'), pressing: seed('boutique', 'pressing'),
  pharmacie: seed('boutique', 'pharmacie'), librairie: seed('boutique', 'librairie'), fleuriste: seed('boutique', 'fleuriste'),
  autre: seed('boutique', 'autre'), coiffure: seed('spa', 'coiffure'), sport: seed('spa', 'sport'), newhotel: seed('hotel', 'hotel'),
};
/* The home page and the pages that are the same code in every trade. */
export const SHARED = ['transactions', 'rapport', 'reports', 'expenses', 'cheques', 'equipe', 'payroll', 'reservations', 'clients-directory'];

export async function openStore(h, name, { locale = 'fr', size = 'wide', theme = 'light', data = null } = {}) {
  const s = STORES[name];
  if (!s) throw new Error('unknown store ' + name + ' · ' + Object.keys(STORES).join(', '));
  const extra = { kiwiDashTheme: theme, kiwiTheme: theme };
  if (s.seed) Object.assign(extra, { kiwiCustomVenues: JSON.stringify([s.seed]), kiwiVenue: s.seed.id, kiwiLiveMerchant: s.seed.slug, kiwiOnboarded: '1' });
  const { ctx, page } = await demoPage(h, locale, size, { ...extra, ...(data?.storage || {}) }, data?.routes || {}, { lean: true });
  if (data?.zone) await page.emulateTimezone(data.zone);   // un écran loin du commerce : même instant, autre horloge
  if (data?.before) await page.evaluateOnNewDocument(data.before);   // un navigateur plus ancien : ce qu'il ne connaît pas
  await page.goto(h.base + '/dashboard.html' + (s.seed ? '' : '?demo=1'), { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.KiwiVenue && window.Kiwi && window.Kiwi.handlers && document.querySelector('.sidebar [data-nav="transactions"]'), { timeout: 30000 });
  await sleep(1200);
  await page.evaluate(() => { const e = [...document.querySelectorAll('button,a')].find((x) => /Entrer dans la d|Enter the demo|ادخل إلى العرض/.test(x.textContent)); if (e) e.click(); });
  await sleep(900);
  if (s.demo) await page.evaluate((id) => window.KiwiVenue.setVenue(id), s.demo);
  if (s.type) await page.evaluate((t) => window.KiwiVenue.applyServerType(t), s.type);
  await sleep(900);
  return { ctx, page };
}

/* Pages the server fills: tools/page-template-data/<nav>.mjs holds invented answers. */
export async function dataPages() {
  const dir = new URL('./page-template-data/', import.meta.url), out = {};
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mjs')).sort()) out[f.slice(0, -4)] = (await import(new URL(f, dir).href)).default;
  return out;
}

/* Dépenses has no demo books: without rows only its empty screen is measured. */
export function seedExpenses(page) {
  return page.evaluate(() => {
    const day = (n) => { const d = new Date(); d.setDate(Math.max(1, Math.min(d.getDate(), n))); return d.toISOString().slice(0, 10); };
    const row = (i, n, supplier, category, amountCents, method) => ({ id: 'x-tpl-' + i, date: day(n), supplier, category, amountCents, method, note: '', source: 'manual', createdAt: Date.now() - i, updatedAt: Date.now() - i });
    const s = window.KiwiStore.define('expenses', { blank: () => ({ list: [] }) });
    s.set({ list: [row(1, 3, 'Boucherie Atlas', 'meat', 124000, 'cash'), row(2, 5, 'Lydec', 'energy', 86050, 'transfer'), row(3, 9, 'Marjane', 'grocery', 41250, 'card'), row(4, 12, 'Souk Lakhdar', 'produce', 63000, 'cash'), row(5, 12, '', 'transport', 4500, 'cash')] });
  });
}

export function navsOf(page) {
  /* Some entries carry an action instead of a nav name (Clients): they are pages all the same. */
  return page.evaluate(() => [...document.querySelectorAll('.sidebar nav a:is([data-nav], [data-action])')]
    .filter((a) => getComputedStyle(a).display !== 'none' && a.dataset.nav !== 'accueil').map((a) => a.dataset.nav || a.dataset.action));
}

export async function openNav(page, nav) {
  await page.keyboard.press('Escape');
  await page.evaluate((id) => {
    document.querySelectorAll('.kiwi-backdrop .kiwi-modal-close, .kiwi-drawer .kiwi-drawer-close').forEach((b) => b.click());
    const a = document.querySelector('.sidebar [data-nav="' + id + '"], .sidebar nav a[data-action="' + id + '"]');
    if (a) a.click(); else if (window.Kiwi.handlers['nav-' + id]) window.Kiwi.handlers['nav-' + id](); else throw new Error('no destination ' + id);
  }, nav);
  await sleep(1100);
}

/* Runs in the page. Returns { page, title, kind, issues: [{ rule, at, got }], actions }. */
export function audit(page) {
  return page.evaluate(() => {
    const px = (v) => Math.round(parseFloat(v) * 10) / 10;
    const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
    const main = document.querySelector('#kw-main');
    const host = [...main.querySelectorAll('.kpg')].find(vis);
    const phone = innerWidth < 640, wide = innerWidth >= 1280, rtl = document.documentElement.dir === 'rtl';
    const dark = document.documentElement.dataset.theme === 'dark' || document.body.dataset.vexelMode === 'dark';
    const issues = [], seen = new Map();
    const name = (e) => { const c = (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.'); return e.tagName.toLowerCase() + (c ? '.' + c : ''); };
    const add = (rule, at, got) => { const k = rule + '|' + at + '|' + got; if (seen.has(k)) { seen.get(k).n++; return; } const o = { rule, at, got: String(got), n: 1 }; seen.set(k, o); issues.push(o); };
    const out = { nav: window.Kiwi.activePage, title: '', issues, actions: [] };
    if (!host) { add('host', 'body', 'no .kpg page on screen'); return out; }
    const free = (e) => !!e.closest('[data-kpg-exempt], svg, .kw-lens');
    const all = [...host.querySelectorAll('*')].filter((e) => vis(e) && !free(e));
    const rgba = (c) => { const m = c.match(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?/); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]]; const n = (c.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); return [n[0], n[1], n[2], n[3] === undefined ? 1 : n[3]]; };
    const isBrand = (c) => { const [r, g, b, a] = rgba(c); return a > 0.8 && g > r + 25 && g > b && r < 60 && g < 140; };
    const probe = (v) => { const i = document.createElement('i'); i.style.cssText = 'position:absolute;background:' + v; host.appendChild(i); const c = getComputedStyle(i).backgroundColor; i.remove(); return c; };

    /* 1 · header */
    const h1s = all.filter((e) => e.tagName === 'H1');
    out.title = h1s[0] ? h1s[0].textContent.trim() : '';
    const head = host.querySelector('[data-zone="head"]');
    if (h1s.length !== 1) add('head', 'h1', h1s.length + ' titles');
    if (!head || !head.contains(h1s[0] || null)) add('head', 'h1', 'title outside the header zone');
    else {
      const s = getComputedStyle(h1s[0]);
      const want = phone ? 28 : wide ? 42 : 32, r = h1s[0].getBoundingClientRect(), hr = host.getBoundingClientRect();
      if (innerWidth <= 834 || wide) if (px(s.fontSize) !== want) add('head', 'h1', 'size ' + px(s.fontSize) + ', expected ' + want);
      /* The title never moves from one page to the next: same height, same edge. */
      if (Math.abs(r.top - hr.top - 4) > 1) add('head', 'h1', 'starts ' + Math.round(r.top - hr.top) + ' px down the page, expected 4');
      const edge = Math.round(rtl ? hr.right - r.right : r.left - hr.left); if (Math.abs(edge) > 1) add('head', 'h1', 'starts ' + edge + ' px from the page edge');
      if (!head.querySelector('p')) add('head', 'p', 'no context line');
      const bad = [...head.querySelectorAll('input,select,table')].filter(vis)[0]; if (bad) add('head', name(bad), 'a filter in the header');
    }
    /* 2 · zone order */
    const ORDER = ['head', 'tabs', 'toolbar', 'notice', 'figures', 'content', 'foot'];
    const zones = [...host.querySelectorAll('[data-zone]')].filter((z) => vis(z) && !free(z) && !(z.parentElement.closest('[data-zone="content"]')));
    zones.map((z) => ({ i: ORDER.indexOf(z.dataset.zone), z, top: z.getBoundingClientRect().top })).sort((a, b) => a.top - b.top)
      .forEach((z, i, l) => { if (z.i < 0) add('order', z.z.dataset.zone, 'unknown zone'); if (i && z.i < l[i - 1].i) add('order', z.z.dataset.zone, 'sits below ' + l[i - 1].z.dataset.zone); });

    /* 2b · the same 16 px between every two zones */
    zones.filter((z) => z.dataset.zone !== 'head' && !zones.some((o) => o !== z && o.contains(z))).map((z) => ({ z, r: z.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top)
      .forEach((x, i, l) => { if (!i || x.r.top < l[i - 1].r.top + 2) return; const g = Math.round(x.r.top - l[i - 1].r.bottom); if (g < 13 || g > 20) add('gap', l[i - 1].z.dataset.zone + ' to ' + x.z.dataset.zone, g + ' px, expected 16'); });
    if (!zones.some((z) => z.dataset.zone === 'content')) add('order', 'page', 'no content zone');
    const stray = zones.filter((z) => z.dataset.zone === 'toolbar').flatMap((z) => [...z.querySelectorAll('.kb, .btn-slim')]).filter((e) => vis(e) && !e.closest('[data-kw-lens]')); stray.forEach((e) => add('actions', name(e), 'action in the toolbar: ' + e.textContent.trim().slice(0, 30)));

    /* 3 · controls */
    const track = (e) => e.closest('[data-kw-lens]');
    const isRow = (e) => e.matches('tr, .kpg-row, .kx-kpi, [data-kpg-row]') || (e.matches('button,a,[role=button]') && e.getBoundingClientRect().height > 56);
    const controls = all.filter((e) => e.matches('button, a[role=button], a.kb, label.kb, label.kpg-btn') && !track(e) && !isRow(e) && !e.closest('.kpg-chips') && !e.matches('.kiwi-select-trigger, [role=switch], [role=checkbox], .kpg-link'));
    let primaries = [];
    controls.forEach((e) => {
      const s = getComputedStyle(e), r = e.getBoundingClientRect(), at = name(e);
      if (isBrand(s.backgroundColor) || /gradient/.test(s.backgroundImage)) primaries.push(e);
      if (![36, 44].some((v) => Math.abs(r.height - v) <= 1)) add('button', at, 'height ' + Math.round(r.height));
      if (![10, 12].includes(px(s.borderTopLeftRadius))) add('button', at, 'radius ' + px(s.borderTopLeftRadius));
      if (e.textContent.trim() && ![13, 14].includes(px(s.fontSize))) add('button', at, 'font ' + px(s.fontSize));
      if (e.textContent.trim() && s.fontWeight !== '500') add('button', at, 'weight ' + s.fontWeight);
      if (s.backgroundImage !== 'none') add('button', at, 'gradient');
      if (s.boxShadow !== 'none' && !e.matches(':focus-visible, .kb.atlas')) /* the one filled button keeps the brand's glow, everywhere the same */ add('button', at, 'shadow');
      if (!e.textContent.trim() && !e.getAttribute('aria-label') && !e.title) add('button', at, 'icon without a name');
    });
    /* 4 · the one primary */
    const inEmpty = (e) => e.closest('.kpg-empty, .kx-empty, [data-zone="foot"]');
    const act = head && head.querySelector('.kpg-actions');
    const headPrim = primaries.filter((e) => head && head.contains(e));
    primaries.forEach((e) => { if (!(head && head.contains(e)) && !inEmpty(e)) add('primary', name(e), 'filled button outside the header: ' + e.textContent.trim().slice(0, 30)); });
    if (headPrim.length > 1) add('primary', 'head', headPrim.length + ' filled buttons in the header');
    if (act) {
      const kids = [...act.children].filter(vis);
      if (headPrim[0] && kids[kids.length - 1] !== headPrim[0] && !phone) add('primary', name(headPrim[0]), 'not the last action');
      const cap = phone ? 2 : innerWidth < 1000 ? 3 : 4; if (kids.length > cap) add('actions', 'head', kids.length + ' visible, max ' + cap);
    }
    /* 5 · selection */
    all.filter((e) => e.matches('.on, .active, .is-active, [aria-selected="true"], [aria-pressed="true"]') && e.matches('button, a, [role=tab], [role=button]')).forEach((e) => {
      if (e.closest('.kpg-chips') || isRow(e)) return;
      const t = track(e), bg = getComputedStyle(e);
      if (!t) { add('selection', name(e), 'no lens'); return; }
      const lensEl = t.querySelector('.kw-lens'); const lensBg = lensEl && getComputedStyle(lensEl).backgroundColor;
      if (lensBg && isBrand(lensBg)) add('selection', name(t), 'lens painted solid, not soft');
      if (rgba(bg.backgroundColor)[3] > 0.02 || bg.backgroundImage !== 'none') add('selection', name(e), 'paints itself');
    });
    /* 6 · type */
    const SIZES = [12, 13, 14, 16, 20, 28];
    all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.tagName !== 'H1').forEach((e) => {
      const s = getComputedStyle(e), f = px(s.fontSize);
      if (s.textTransform === 'uppercase') add('type', name(e), 'capitals');
      if (s.fontStyle === 'italic') add('type', name(e), 'italic');
      if (!/Inter|Plex|apple|BlinkMac|system-ui/i.test(s.fontFamily.split(',')[0])) add('type', name(e), 'font ' + s.fontFamily.split(',')[0]);
      if (!SIZES.includes(f)) add('type', name(e), 'size ' + f);
      if (Number(s.fontWeight) > 600) add('type', name(e), 'weight ' + s.fontWeight);
    });
    /* 7 · cards */
    all.filter((e) => !e.matches('table, tr, td, th, input, textarea, select, button, a, label, summary, thead, tbody, .kiwi-select-trigger') && !track(e) && !e.closest('.kiwi-select')).forEach((e) => {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      if (r.width < 160 || r.height < 56) return;
      const boxed = ['Top', 'Right', 'Bottom', 'Left'].every((k) => parseFloat(s['border' + k + 'Width']) >= 1 && rgba(s['border' + k + 'Color'])[3] > 0.02);
      if (s.boxShadow !== 'none' && !/inset/.test(s.boxShadow)) add('card', name(e), 'shadow');
      if (!boxed) return;
      const up = e.parentElement.closest('.kpg-card'); const want = up ? [12, 18] : [18];
      if (!want.includes(px(s.borderTopLeftRadius))) add('card', name(e), 'radius ' + px(s.borderTopLeftRadius));
      const nx = e.nextElementSibling;
      if (nx && vis(nx) && nx.matches('.kpg-card, .kx-empty') && e.matches('.kpg-card, .kx-empty')) { const d = Math.round(nx.getBoundingClientRect().top - e.getBoundingClientRect().bottom); if (d >= 0 && Math.abs(d - 16) > 1) add('gap', name(nx), d + ' px under the card above, 16 expected'); }
      const w = new Set(['Top', 'Right', 'Bottom', 'Left'].map((k) => s['border' + k + 'Width'] + s['border' + k + 'Color'])); if (w.size > 1) add('card', name(e), 'uneven border');
    });
    /* 8 · figures */
    const figs = all.filter((e) => e.matches('.kx-kpi')); if (figs.length > 8) add('figures', 'page', figs.length + ' figures, max 8');
    const hot = figs.filter((e) => e.matches('.warn, .good, .hot')); if (hot.length > 1) add('figures', 'page', hot.length + ' highlighted figures, max 1');
    host.querySelectorAll('.kx-kpi .v').forEach((e) => { if (!vis(e)) return; if (e.scrollWidth > e.clientWidth + 1) add('figures', name(e), 'amount cut: ' + e.textContent.trim().slice(0, 20)); const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()); if (own.some((n) => /\d.*(MAD|DH|درهم)/.test(n.textContent))) add('figures', name(e), 'currency not in .u: ' + e.textContent.trim().slice(0, 20)); });
    host.querySelectorAll('.kpg-badge').forEach((e) => { if (vis(e) && (e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 2)) add('layout', name(e), 'text spills out of its badge: ' + e.textContent.trim().slice(0, 24)); });
    host.querySelectorAll('.kx-kpi-strip').forEach((e) => { const l = [...e.children].filter(vis).pop(); if (!l || !vis(e)) return; const a = e.getBoundingClientRect(), b = l.getBoundingClientRect(); if ((rtl ? b.left - a.left : a.right - b.right) > 8) add('figures', name(e), 'an empty cell in the strip'); });
    { const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const x = n.textContent.trim(); if (x.length > 16 || !/^[−+-]?\d[\d\s.,]*(MAD|DH|%)$/.test(x) || !vis(n.parentElement)) continue; const g = document.createRange(); g.selectNodeContents(n); if (new Set([...g.getClientRects()].map((r) => Math.round(r.top))).size > 1) add('layout', name(n.parentElement), 'amount on two lines: ' + x); } }
    host.querySelectorAll('[data-kpg-lens]').forEach((e) => { const a = vis(e) && [...e.querySelectorAll('[data-kpg-item]')].find((i) => i.matches('.on,[aria-selected="true"],[aria-pressed="true"]')); if (!a) return; const r = a.getBoundingClientRect(), b = e.getBoundingClientRect(); if (r.left < b.left - 2 || r.right > b.right + 2) add('layout', name(e), 'the selected option is out of sight: ' + a.textContent.trim().slice(0, 24)); });
    if (phone) host.querySelectorAll('table.kpg-rows tbody tr').forEach((e) => { const k = [...e.children].filter((d) => d.matches('td.k') && d.textContent.trim() && vis(d)); if (k.length > 1) add('table', name(e), k.length + ' key figures without a label on one folded row: ' + k.map((d) => d.textContent.trim()).join(' | ').slice(0, 40)); });
    host.querySelectorAll('[data-kpg-lens]').forEach((e) => { if (!vis(e)) return; const it = [...e.querySelectorAll('[data-kpg-item]')].filter(vis)[0]; if (it && e.clientHeight < it.offsetHeight - 1) add('layout', name(e), 'filters squashed to ' + e.clientHeight + ' px'); const t = new Set([...e.querySelectorAll('[data-kpg-item]')].filter(vis).map((i) => Math.round(i.getBoundingClientRect().top))); if (t.size > 1) add('layout', name(e), 'filters on ' + t.size + ' lines'); });
    /* A phone number or an amount keeps its order in Arabic: the first digit is left of the last one. */
    if (rtl) { const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!vis(n.parentElement)) continue; for (const m of n.textContent.matchAll(/(?<![\d/:])\d+(?:[ \u00a0\u202f]\d+)+(?![\d/:])/g)) { const at = (i) => { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); return g.getBoundingClientRect(); }; const f = at(m.index), l = at(m.index + m[0].length - 1); if (f.width && Math.abs(f.top - l.top) < 4 && f.left > l.left) add('bidi', name(n.parentElement), 'number reads backwards: ' + m[0].slice(0, 20)); } } }
    /* Words for developers have no place in a merchant's page. */
    { const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const x = n.textContent.trim(); if (/^(offline|unauthorized|forbidden|not[- ]found|null|undefined|NaN|\[object Object\]|error|received|pending|timeout|invoice|no-code|till|owner|cashier|cash|card)$/i.test(x) && vis(n.parentElement) && document.documentElement.lang !== 'en') add('words', name(n.parentElement), 'raw server word: ' + x); if (/\b(migrations? (à confirmer|de production)|Discovery [A-Z]\b|aucune donnée fabriquée|undefined|NaN)/i.test(x) && vis(n.parentElement)) add('words', name(n.parentElement), 'developer note: ' + x.slice(0, 40)); } }
    /* 9 · layout */
    const over = document.documentElement.scrollWidth - innerWidth; if (over > 1) add('layout', 'page', 'scrolls sideways by ' + over);
    all.forEach((e) => { const r = e.getBoundingClientRect(); const hr = host.getBoundingClientRect(); if (r.width > 40 && (r.right > hr.right + 2 || r.left < hr.left - 2)) { let p = e.parentElement, ok = false; while (p && p !== host) { if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) { ok = true; break; } p = p.parentElement; } if (!ok) add('layout', name(e), 'sticks out of the page'); } });
    /* 9b · cells that run into each other, or a table cut off on a phone */
    host.querySelectorAll('tr, [role="row"]').forEach((row) => { if (!vis(row)) return; const c = [...row.children].filter(vis); c.forEach((e) => { if (e.scrollWidth > e.clientWidth + 2 && !/hidden|clip|auto|scroll/.test(getComputedStyle(e).overflowX) && c.length > 1) add('layout', name(e), 'text runs into the next cell'); }); });
    if (phone) host.querySelectorAll('table').forEach((t) => { if (!vis(t) || t.closest('[data-kpg-exempt]')) return; let p = t; while (p && p !== host) { if (p.scrollWidth > p.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(p).overflowX)) { add('layout', name(t), 'table cut off, needs two-line rows'); break; } p = p.parentElement; } });
    /* 9c · a button cut by its own edge, a heading squeezed by its hint, a word column */
    host.querySelectorAll('button, .kb').forEach((e) => { if (!vis(e) || e.closest('[data-kpg-exempt]')) return; const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.getBoundingClientRect(); if (e.textContent.trim().length > 1 && t.width > 0 && (t.right > b.right + 2 || t.left < b.left - 2)) add('layout', name(e), 'button words are cut'); });
    host.querySelectorAll('h2, h3, p, b, strong, small, span, div').forEach((e) => { if (!vis(e) || e.children.length || e.closest('[data-kpg-exempt], svg')) return; const t = e.textContent.trim(); if (t.length < 14 || !/\s/.test(t)) return; const s = getComputedStyle(e), b = e.getBoundingClientRect(), lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4, lines = Math.round(b.height / lh); if (lines >= 3 && b.width < parseFloat(s.fontSize) * 7) add('layout', name(e), 'words squeezed into a ' + Math.round(b.width) + 'px column'); });
    /* 10 · contrast, where a solid ground is known */
    const ground = (e) => { for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (/gradient|url/.test(s.backgroundImage)) return null; const c = rgba(s.backgroundColor); if (c[3] > 0.95) return c; if (c[3] > 0.02) return null; } return null; };
    const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !e.closest('[disabled], [aria-disabled="true"]')).forEach((e) => { const g = ground(e); if (!g) return; const c = rgba(getComputedStyle(e).color); if (c[3] < 0.95) return; const a = lum(g), b = lum(c), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (k < 3) add('contrast', name(e), k.toFixed(1)); });
    if (dark) { const g = ground(host); if (g && lum(g) > 0.08) add('dark', 'page', 'ground is light'); const w = all.filter((e) => { const c = rgba(getComputedStyle(e).backgroundColor); return c[3] > 0.9 && lum(c) > 0.75 && e.getBoundingClientRect().width > 120; })[0]; if (w) add('dark', name(w), 'white surface'); }
    void probe;
    /* Every function the page offers, hidden or folded ones included: data-action
     * and each page's own data-xx-act. None may disappear in a restyle. */
    const acts = new Set(); host.querySelectorAll('*').forEach((e) => { for (const at of e.attributes) if (/^data-([a-z0-9]+-)*act(ion)?$/.test(at.name) && /^[a-z][a-z-]{1,40}$/i.test(at.value)) acts.add(at.name === 'data-action' ? at.value : at.name.slice(5) + '=' + at.value); });
    out.actions = [...acts].sort();
    out.kind = document.body.className.match(/page-[a-z-]+/g);
    return out;
  });
}
