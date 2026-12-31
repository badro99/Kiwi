/* Kiwi · invoices past their date, for « Ce qui vous attend » on the home page (due.js asks through « kiwi:late »).
 *
 * The figures are those of the Invoicing page, never counted a second time: a real shop reads the register's own summary
 * (GET /api/invoices?summary=1), the sample shop reads the sample register with the page's own module and writes nothing.
 * The register is the owner's: nobody else asks for it. What did not answer is not known, and is not said.
 * The sample register is also lent to Kiwi AI (ai-shop.js, « kiwi:sample », page « register »). tools/sky-late-test.mjs */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const HALF = 18e5, safe = (f) => { try { return f(); } catch (_) { return null; } }, num = (v) => Number(v) || 0, shop = () => String(safe(() => window.KiwiVenue.getVenue()) || 'demo');
  const real = () => { try { return window.KiwiEnv.isReal() || window.KiwiVenue.isCustom(); } catch (_) { return true; } }, mine = () => { const p = (window.KiwiSkyPages || {}).invoicing; return !!p && !p.shut; };

  /* ── the sample register, as the page opens it ── */
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date()), shift = (n, from) => { const d = new Date((from || today()) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  function computeTotals(L) { const by = new Map(); let ht = 0; for (const l of L) { const v = Math.round(num(l.qty) * num(l.unitHT) * (1 - num(l.discountPct) / 100)); ht += v; by.set(l.vatRate, (by.get(l.vatRate) || 0) + v); } const vat = [...by].reduce((n, [rate, v]) => n + Math.round(v * rate / 100), 0); return { htCents: ht, vatCents: vat, ttcCents: ht + vat }; }
  async function register() {
    const { createTransport } = await import(new URL('assets/invoicing/transport.js', document.baseURI).href), get = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
    const T = createTransport({ TYPES: ['invoice', 'quote', 'credit_note'], computeTotals, getSeller: () => ({ name: (safe(() => window.KiwiVenue.getCurrentVenueData()) || {}).name || '' }), iceProblem: () => '', lsGet: get, lsSet: () => true, merchantSlug: () => '', ownData: () => false, shift, today, venueId: shop });
    return (await T.api('GET', { type: 'invoice' })).docs || [];
  }

  /* rows of the register in, one sentence's worth out: how many, how much, and who has waited longest. No document id: the sample register gives new ones at each reading, and
   * a line that seems to change would be drawn again under the finger; the page finds the invoice by itself */
  function late(rows) {
    const L = rows.filter((d) => d.displayStatus === 'overdue' && d.balanceCents > 0).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)), f = L[0];
    return f ? { n: L.length, cents: L.reduce((n, d) => n + d.balanceCents, 0), name: String((f.customer || {}).name || '').trim(), due: f.dueDate } : null;
  }
  const told = (s) => (s && s.lateCount > 0 && s.oldest ? { n: s.lateCount, cents: s.late, name: String(s.oldest.name || '').trim(), due: s.oldest.due } : null);
  async function ask() {
    if (!real()) return late(await register());
    const slug = safe(() => window.KiwiStore.slugFor()); if (!slug) return null;
    const r = await fetch('/api/invoices?summary=1&merchant=' + encodeURIComponent(slug), { credentials: 'same-origin' }); return r.ok ? told((await r.json()).summary) : null;
  }

  let had = null, asked = 0, whose = '', busy = '';
  function read(again) {
    const id = shop(); if (whose !== id) { whose = id; had = null; asked = 0; }
    if (!mine()) return null;
    if (busy !== id && !document.hidden && (again || Date.now() - asked > HALF)) {
      asked = Date.now(); busy = id;
      ask().then((x) => { if (whose !== id) return; const new1 = JSON.stringify(x) !== JSON.stringify(had); had = x; if (new1) dispatchEvent(new Event('kiwi:due')); }).catch(() => { /* not known, not said */ }).finally(() => { if (busy === id) busy = ''; });
    }
    return had;
  }
  addEventListener('kiwi:late', (e) => e.detail.take(read(e.detail.again)));
  addEventListener('kiwi:sample', (e) => { if (e.detail.page === 'register' && !real()) e.detail.take(register()); });
  /* the sample home arrives whole: its register is read before the door opens */
  if (!real()) read(true);
  window.KiwiSkyLate = Object.freeze({ late, told });
})();
