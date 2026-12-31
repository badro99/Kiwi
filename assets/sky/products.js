/* Kiwi · every product, under the living sky (owner, 29 Dec 2026: « a whole section with all the
 * bestsellers, worst, best margins...etc »). Opened from « Les plus vendus » on the home page.
 *
 * One list, seven ways to rank it; the rows fly to their new place. The figures are those of the
 * Produits report: /api/reports in a real shop, the shop's own tickets in the sample one
 * (assets/pages-pro/reports-demo-tickets.js), over the period of the home page. What the menu or the
 * catalogue holds and nobody bought is listed too: it is what sells least. Nothing is guessed: with
 * no known cost there is no margin, and with no right to see costs there is no margin at all. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)'), g = () => window.gsap, Hm = () => window.KiwiSkyHome, Dr = () => window.KiwiDateRange, R = () => window.KiwiDayReport;
  const I = { edit: 'M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z', top: 'M280-120v-80h160v-124q-49-11-87.5-41.5T296-442q-75-9-125.5-65.5T120-640v-40q0-33 23.5-56.5T200-760h80v-80h400v80h80q33 0 56.5 23.5T840-680v40q0 76-50.5 132.5T664-442q-18 46-56.5 76.5T520-324v124h160v80H280Zm0-408v-152h-80v40q0 38 22 68.5t58 43.5Zm285 93q35-35 35-85v-240H360v240q0 50 35 85t85 35q50 0 85-35Zm115-93q36-13 58-43.5t22-68.5v-40h-80v152Zm-200-52Z', low: 'M240-840h440v520L400-40l-50-50q-7-7-11.5-19t-4.5-23v-14l44-174H120q-32 0-56-24t-24-56v-80q0-7 2-15t4-15l120-282q9-20 30-34t44-14Zm360 80H240L120-480v80h360l-54 220 174-174v-406Zm0 406v-406 406Zm80 34v-80h120v-360H680v-80h200v520H680Z', margin: 'M300-520q-58 0-99-41t-41-99q0-58 41-99t99-41q58 0 99 41t41 99q0 58-41 99t-99 41Zm0-80q25 0 42.5-17.5T360-660q0-25-17.5-42.5T300-720q-25 0-42.5 17.5T240-660q0 25 17.5 42.5T300-600Zm360 440q-58 0-99-41t-41-99q0-58 41-99t99-41q58 0 99 41t41 99q0 58-41 99t-99 41Zm42.5-97.5Q720-275 720-300t-17.5-42.5Q685-360 660-360t-42.5 17.5Q600-325 600-300t17.5 42.5Q635-240 660-240t42.5-17.5ZM216-160l-56-56 584-584 56 56-584 584Z', thin: 'M440-800v487L216-537l-56 57 320 320 320-320-56-57-224 224v-487h-80Z', up: 'm136-240-56-56 296-298 160 160 208-206H640v-80h240v240h-80v-104L536-320 376-480 136-240Z', down: 'M640-240v-80h104L536-526 376-366 80-664l56-56 240 240 160-160 264 264v-104h80v240H640Z', push: 'M423.5-103.5Q400-127 400-160h160q0 33-23.5 56.5T480-80q-33 0-56.5-23.5ZM320-200v-80h320v80H320Zm10-120q-69-41-109.5-110T180-580q0-125 87.5-212.5T480-880q125 0 212.5 87.5T780-580q0 81-40.5 150T630-320H330Zm24-80h252q45-32 69.5-79T700-580q0-92-64-156t-156-64q-92 0-156 64t-64 156q0 54 24.5 101t69.5 79Zm126 0Z', find: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z' };
  const W = {
    fr: { dish: 'Tous les plats', service: 'Toutes les prestations', product: 'Tous les produits', find: 'Chercher', menu: 'Gérer le menu', cat: 'Gérer le catalogue', aujourdhui: 'Aujourd’hui', hier: 'Hier', septJours: '7 jours', trenteJours: '30 jours', cal: 'Dates', all: 'Tout', rank: 'Classer par',
      top: 'Les plus vendus', low: 'Les moins vendus', margin: 'Meilleures marges', thin: 'Petites marges', up: 'En hausse', down: 'En baisse', push: 'À mettre en avant', money: 'En dirhams', count: 'En quantité', pct: 'En %', earn: 'En dirhams',
      sTop: '{n} fait {p} % de vos ventes.', sTopK: '{n} est ce qu’on vous demande le plus : {k} vendus.', sLow: '{n} ferme la marche avec {v}.', sNever: '{k} sur {t} n’ont pas été vendus.', sNever1: '{n} n’a pas été vendu.', sMargin: '{n} vous laisse {p} % de marge, le meilleur taux.', sEarn: '{n} est ce qui vous rapporte le plus : {v} de marge.', sThin: '{n} vous laisse {p} % de marge, le taux le plus bas.', sUp: '{n} progresse le plus : {v} de plus.', sDown: '{n} recule le plus : {v} de moins.', sPush: '{n} vous laisse {p} % de marge et se vend encore peu.',
      eTop: 'Rien n’a été vendu sur cette période.', eMargin: 'Ajoutez vos prix d’achat ou vos recettes : les marges s’afficheront ici.', eUp: 'Rien ne progresse sur cette période.', eDown: 'Rien ne recule sur cette période.', ePush: 'Aucun produit à la fois rentable et peu vendu sur cette période.', eFind: 'Rien ne porte ce nom.', rule: 'Marge au-dessus de la moyenne, ventes en dessous.', vs: 'Comparé à la même durée juste avant.', vsT: 'Comparé à hier, à la même heure.', vsY: 'Comparé à avant-hier.',
      never: 'pas vendu', sold: '{k} vendus', sold1: '{k} vendu', new: 'nouveau', mg: 'marge {p} %', hN: 'Produit', hK: 'Quantité', hV: 'Ventes', hM: 'Marge', hE: 'Évolution', load: 'Lecture de vos ventes', fail: 'Les ventes n’ont pas pu être lues. Vérifiez la connexion, puis réessayez.', deny: 'Ce code n’ouvre pas les chiffres par produit. Le patron ou un gérant peut les voir.', again: 'Réessayer', cut: 'Les {n} produits les plus vendus sont affichés.' },
    en: { dish: 'All dishes', service: 'All services', product: 'All products', find: 'Search', menu: 'Manage the menu', cat: 'Manage the catalogue', aujourdhui: 'Today', hier: 'Yesterday', septJours: '7 days', trenteJours: '30 days', cal: 'Dates', all: 'All', rank: 'Rank by',
      top: 'Best sellers', low: 'Least sold', margin: 'Best margins', thin: 'Thin margins', up: 'Rising', down: 'Falling', push: 'Worth pushing', money: 'In dirhams', count: 'In quantity', pct: 'In %', earn: 'In dirhams',
      sTop: '{n} makes {p}% of your sales.', sTopK: '{n} is what people ask for most: {k} sold.', sLow: '{n} comes last with {v}.', sNever: '{k} of {t} did not sell.', sNever1: '{n} did not sell.', sMargin: '{n} leaves you a {p}% margin, the best rate.', sEarn: '{n} earns you the most: {v} of margin.', sThin: '{n} leaves you a {p}% margin, the lowest rate.', sUp: '{n} is rising the most: {v} more.', sDown: '{n} is falling the most: {v} less.', sPush: '{n} leaves you a {p}% margin and still sells little.',
      eTop: 'Nothing was sold in this period.', eMargin: 'Add your purchase prices or your recipes: margins will show here.', eUp: 'Nothing is rising in this period.', eDown: 'Nothing is falling in this period.', ePush: 'No product is both profitable and rarely sold in this period.', eFind: 'Nothing has that name.', rule: 'Margin above average, sales below.', vs: 'Compared with the same length of time just before.', vsT: 'Compared with yesterday at the same time.', vsY: 'Compared with the day before.',
      never: 'not sold', sold: '{k} sold', sold1: '{k} sold', new: 'new', mg: '{p}% margin', hN: 'Product', hK: 'Quantity', hV: 'Sales', hM: 'Margin', hE: 'Change', load: 'Reading your sales', fail: 'Sales could not be read. Check the connection, then try again.', deny: 'This code does not open figures by product. The owner or a manager can see them.', again: 'Try again', cut: 'The {n} best-selling products are shown.' },
    ar: { dish: 'كل الأطباق', service: 'كل الخدمات', product: 'كل المنتجات', find: 'بحث', menu: 'إدارة القائمة', cat: 'إدارة الكتالوج', aujourdhui: 'اليوم', hier: 'أمس', septJours: '7 أيام', trenteJours: '30 يومًا', cal: 'التواريخ', all: 'الكل', rank: 'الترتيب حسب',
      top: 'الأكثر مبيعًا', low: 'الأقل مبيعًا', margin: 'أفضل الهوامش', thin: 'هوامش ضعيفة', up: 'في ارتفاع', down: 'في انخفاض', push: 'تستحق الإبراز', money: 'بالدرهم', count: 'بالكمية', pct: 'بالنسبة', earn: 'بالدرهم',
      sTop: '{n} يمثل {p}% من مبيعاتك.', sTopK: '{n} هو الأكثر طلبًا: {k} مبيعة.', sLow: '{n} في آخر الترتيب بـ {v}.', sNever: '{k} من أصل {t} لم تُبَع.', sNever1: '{n} لم يُبَع.', sMargin: '{n} يترك لك هامش {p}%، أفضل نسبة.', sEarn: '{n} هو الأكثر ربحًا لك: {v} من الهامش.', sThin: '{n} يترك لك هامش {p}%، أضعف نسبة.', sUp: '{n} الأكثر ارتفاعًا: زيادة {v}.', sDown: '{n} الأكثر انخفاضًا: نقص {v}.', sPush: '{n} يترك لك هامش {p}% ومبيعاته ما زالت قليلة.',
      eTop: 'لم يُبَع شيء في هذه الفترة.', eMargin: 'أضف أثمنة الشراء أو الوصفات وستظهر الهوامش هنا.', eUp: 'لا شيء في ارتفاع خلال هذه الفترة.', eDown: 'لا شيء في انخفاض خلال هذه الفترة.', ePush: 'لا يوجد منتج مربح وقليل البيع في هذه الفترة.', eFind: 'لا شيء بهذا الاسم.', rule: 'هامش فوق المتوسط ومبيعات تحته.', vs: 'مقارنة بالمدة نفسها قبلها مباشرة.', vsT: 'مقارنة بأمس في الساعة نفسها.', vsY: 'مقارنة بأول أمس.',
      never: 'لم يُبَع', sold: 'بيع {k}', sold1: 'بيع {k}', new: 'جديد', mg: 'هامش {p}%', hN: 'المنتج', hK: 'الكمية', hV: 'المبيعات', hM: 'الهامش', hE: 'التطور', load: 'قراءة مبيعاتك', fail: 'تعذّرت قراءة المبيعات. تحقق من الاتصال ثم أعد المحاولة.', deny: 'هذا الرمز لا يفتح أرقام المنتجات. يمكن للمالك أو المسير الاطلاع عليها.', again: 'أعد المحاولة', cut: 'تُعرض {n} منتجًا الأكثر مبيعًا.' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]), esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), fig = (x) => `<bdi dir="${/[\u0600-\u06ff]/.test(x) ? 'auto' : 'ltr'}">${esc(x)}</bdi>`, icon = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`;
  const num = (v, d = 0) => new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: d }).format(v).replace(/\u202f/g, '\u00a0'), unit = () => (Dr().home().hero || {}).unit || 'MAD', mad = (c) => num(Math.round(c / 100)) + '\u00a0' + unit(), flat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').trim();
  const demo = () => window.KiwiHomeChannels.demo(), LENS = ['top', 'low', 'margin', 'thin', 'up', 'down', 'push'], PER = ['aujourdhui', 'hier', 'septJours', 'trenteJours', 'personnalise'], CAP = 2000, photo = (n) => { const P = window.KiwiSkyPages.rapport; return P && P.photo ? P.photo(n) : ''; };
  const trade = () => { const t = document.body.dataset.venueType || 'restaurant'; return t === 'restaurant' ? 'dish' : t === 'spa' || t === 'hotel' ? 'service' : 'product'; };
  let Un = null /* unsold.js */, host, sc, el = {}, on = false, S = null, seq = 0, sig = '', V = [], F = { lens: 'top', by: 'a', cat: '', q: '' }; const pool = new Map();

  /* ── reading ── */
  function span() {
    const D = Dr(), r = D.getDateRange(); if (r !== 'personnalise') return { preset: PER.includes(r) ? r : 'septJours' };
    const [a, z] = D.bounds(r), day = (t) => R().businessDay(t); return { preset: r, from: day(a), to: day(z - 1) };
  }
  /* the sample shop's reports arrive with the first use of Rapports: they are asked for, unseen */
  async function sample(p) {
    if (!window.KiwiReportDemo) { const hush = (e) => { if (!e.detail.take) e.detail.take = () => {}; }; document.addEventListener('kiwi-reports-ask', hush); try { await window.Kiwi.handlers['rp-refresh'](); } finally { document.removeEventListener('kiwi-reports-ask', hush); } }
    const at = Dr().__internal.getCurrentVenue(); return { card: [], ...window.KiwiReportDemo.build({ report: 'products', ...p, site: at, anchor: at, offset: 0, csv: true }, Date.now()) };
  }
  async function shop(p, signal) {
    const at = window.KiwiCloudDoc && window.KiwiCloudDoc.currentSlug() || ''; let all = [], first = null, total = 1;
    for (let offset = 0; offset < Math.min(total, CAP); offset += 200) {
      const q = new URLSearchParams({ merchant: at, site: at, report: 'products', limit: '200', offset: String(offset) }); if (p.from) { q.set('from', p.from); q.set('to', p.to); } else q.set('preset', p.preset);
      const r = await fetch('/api/reports?' + q, { signal, credentials: 'same-origin', headers: { Accept: 'application/json' } }); if (!r.ok) throw Object.assign(new Error('reports'), { deny: r.status === 403 }); const d = await r.json(); if (!first) { first = d; total = d.page.total; } all = all.concat(d.rows); if (!d.rows.length) break;
    }
    return { ...first, rows: all, cut: total > all.length };
  }
  /* A large catalogue or sort yields between frames. A newer request owns the next frame. */
  let building = 0, ranking = 0, request, revision = 0, unsubscribe, typing = 0, scroll = 0, resize;
  function prepare(job, done, model = false) {
    const resume = () => {
      const until = performance.now() + 4;
      do {
        const part = job.next();
        if (part.done) { if (model) building = 0; else ranking = 0; done(part.value); return; }
      } while (performance.now() < until);
      if (model) building = requestAnimationFrame(resume); else ranking = requestAnimationFrame(resume);
    };
    resume();
  }
  /* Read sizes only for products that could be the base of a sold variant. */
  function* fold(d) {
    const B = window.KiwiBoutiqueCatalog, N = window.KiwiMenuStore, at = new Map(), out = new Map(), cats = new Map(), L = [], sold = [];
    let items = d.card, labels, boutique = false;
    if (!items) {
      if (trade() === 'product' && B) { boutique = true; items = B.listProducts(); labels = B.listCategories(); }
      else if (trade() === 'dish' && N) { const data = N.data(); items = data.items; labels = data.cats; }
    }
    const names = new Map((labels || []).map(x => [x.id, x.name])), category = x => d.card ? x.category : names.get(boutique ? x.categoryId : x.catId);
    let i = 0;
    for (const x of items || []) { if (!(++i % 512)) yield; if (x && x.name && !x.archived && x.active !== false) at.set(flat(x.name), x); }
    const mine = (name) => {
      const f = flat(name); if (at.has(f)) return f; const b = f.split(' · ')[0]; if (at.has(b)) return b;
      const i = b.lastIndexOf(' '), x = i > 0 && at.get(b.slice(0, i)); if (!x) return f;
      const size = b.slice(i + 1); return (boutique ? B.listVariants(x.id).some(v => flat(v.size) === size) : x.sizes && x.sizes.includes(size)) ? b.slice(0, i) : f;
    };
    const total = d.totals.lines;
    for (const r of d.rows) {
      const f = mine(r.name), c = at.get(f), x = out.get(f) || { id: f, n: c ? c.name : r.name, c: r.category || (c && category(c)) || '', k: 0, v: 0, was: 0, kw: 0, m: null, cost: 0 };
      x.k += r.qty; x.v += r.net; x.was += r.prevNet; x.kw += r.prevQty || 0; x.p = x.of ? null : r.marginPct; x.of = (x.of || 0) + 1;
      if (r.margin != null) { x.m = (x.m || 0) + r.margin; x.cost += r.cost; } out.set(f, x);
      if (!(++i % 512)) yield;
    }
    const normalized = new Map(), add = x => { if (!normalized.has(x.c)) normalized.set(x.c, flat(x.c)); x.search = x.id + ' ' + normalized.get(x.c); if (x.c) cats.set(x.c, 1 + (cats.get(x.c) || 0)); L.push(x); };
    for (const x of out.values()) {
      if (d.cut && !x.k && !x.v) continue;
      x.k = Math.round(x.k * 1000) / 1000; x.p = x.of === 1 ? x.p : x.m != null && x.m + x.cost > 0 ? Math.round(x.m / (x.m + x.cost) * 1000) / 10 : null;
      x.d = x.v - x.was; x.ch = x.was > 0 ? x.d / x.was * 100 : null; x.share = total === 0 ? 0 : Math.round(x.v / total * 1000) / 10;
      add(x); sold.push(x);
    }
    /* A partial report cannot tell us which items never sold. */
    if (!d.cut) for (const [id, c] of at) {
      if (!(++i % 512)) yield;
      if (!out.has(id)) add({ id, n: c.name, c: category(c) || '', k: 0, v: 0, was: 0, m: null, cost: 0, p: null, d: 0, ch: null, share: 0 });
    }
    return { L, sold, cats, indexes: new Map(), cost: d.showCost !== false, cut: d.cut, fetched: d.rows.length };
  }
  /* What has sold over thirty days and what has not, whatever the period on screen: asked for by unsold.js. A shop that
     was not selling before those thirty days cannot be told that something stopped, nor can a list that was cut short. */
  const month = async () => {
    const p = { preset: 'trenteJours' }, d = await (demo() ? sample(p) : shop(p)), job = fold(d); let part; while (!(part = job.next()).done) await new Promise(requestAnimationFrame);
    return { L: d.cut ? [] : part.value.L, sold: part.value.sold, old: d.rows.some((r) => r.prevQty > 0) };
  };
  addEventListener('kiwi:unsold', (e) => e.detail.take(month));
  async function load(o = {}) {
    if (!on) return; clearTimeout(mount.t); cancelAnimationFrame(building); if (request) request.abort(); request = new AbortController();
    const p = span(), my = ++seq, key = JSON.stringify(p) + lang(); if (key !== load.key) { host.classList.add('waits'); if (!S) say(w('load')); }
    try {
      const d = await (demo() ? sample(p) : shop(p, request.signal)); if (my !== seq || !on) return;
      const s = key + JSON.stringify([revision, d.merchant, d.showCost, d.cut, d.totals.lines, d.rows, d.card]);
      if (s === sig && !o.force) { load.at = Date.now(); host.classList.remove('waits'); return; }
      prepare(fold(d), data => {
        load.key = key; load.at = Date.now(); host.classList.remove('waits'); sig = s; S = data;
        if (!S.cost && /^(margin|thin|push)$/.test(F.lens)) F.lens = 'top'; draw(o);
      }, true);
    } catch (e) { if (my !== seq || !on) return; cancelAnimationFrame(ranking); sig = load.key = ''; S = null; host.classList.remove('waits'); fail(e.deny); }
  }

  /* ── ranking ── */
  const by = () => (/^(top|low)$/.test(F.lens) ? (F.by === 'b' ? 'k' : 'v') : /^(margin|thin)$/.test(F.lens) ? (F.by === 'b' ? 'm' : 'p') : F.lens === 'push' ? 'p' : 'd');
  /* Sort short runs, then merge them without blocking a frame on a million names. */
  function* sorted(list, compare) {
    const step = 1024; let a = new Array(list.length), b = list.length > step ? new Array(list.length) : [];
    for (let i = 0; i < list.length; i += step) { const run = list.slice(i, i + step).sort(compare); for (let j = 0; j < run.length; j++) a[i + j] = run[j]; yield; }
    for (let n = step; n < a.length; n *= 2) {
      for (let i = 0; i < a.length; i += n * 2) {
        const mid = Math.min(i + n, a.length), end = Math.min(mid + n, a.length); let l = i, r = mid;
        for (let j = i; j < end; j++) { b[j] = r === end || l < mid && compare(a[l], a[r]) <= 0 ? a[l++] : a[r++]; if (!(j % 2048)) yield; }
      }
      [a, b] = [b, a];
    }
    return a;
  }
  function* ranked() {
    const k = by(), lens = F.lens, key = lens + k, up = /^(low|thin|down)$/.test(lens) ? 1 : -1;
    let index = S.indexes.get(key);
    if (!index) {
      const list = lens === 'low' ? S.L : S.sold.filter(x => lens === 'up' ? x.d > 0 : lens === 'down' ? x.d < 0 : x.v > 0 && (lens === 'top' || x.p != null));
      const rows = yield* sorted(list, (a, b) => up * (a[k] - b[k] || a.v - b.v) || a.n.localeCompare(b.n));
      index = { rows }; S.indexes.set(key, index);
    }
    const all = !F.cat && !F.q;
    if (all && index.full) return index.full;
    let rows = all ? index.rows : [], top = 1, never = 0, first, i = 0;
    for (const x of index.rows) {
      if (!(++i % 2048)) yield;
      if (F.cat && x.c !== F.cat || F.q && !x.search.includes(F.q)) continue;
      if (!all) rows.push(x); if (!x.k && !x.v) { never++; first = x; }
      top = Math.max(top, Math.abs(k === 'p' ? 100 : x[k]));
    }
    if (lens === 'push') {
      const mp = rows.reduce((n, x) => n + x.p, 0) / rows.length, mk = rows.reduce((n, x) => n + x.k, 0) / rows.length;
      rows = rows.filter(x => x.p > mp && x.k < mk);
    }
    const result = { rows, top, never, first }; if (all) index.full = result; return result;
  }
  const main = (x) => { const k = by(); return !x.k && !x.v && k !== 'd' ? w('never') : k === 'v' ? mad(x.v) : k === 'k' ? num(x.k, 2) : k === 'p' ? num(x.p, 1) + '\u00a0%' : k === 'm' ? mad(x.m) : (x.d > 0 ? '+' : '−') + mad(Math.abs(x.d)); };
  const move = (x) => (!x.v && !x.was ? '' : !x.was ? w('new') : x.ch == null ? '' : Math.abs(x.ch) < .5 ? '=' : (x.ch > 0 ? '+' : '−') + num(Math.abs(x.ch), 1) + '\u00a0%'), way = (x) => (x.was && x.d ? (x.d > 0 ? ' up' : ' dn') : '');
  const under = (x, k = by()) => [k !== 'k' && x.k ? w(Math.abs(x.k) < 2 ? 'sold1' : 'sold', { k: num(x.k, 2) }) : '', k !== 'v' && x.v ? mad(x.v) : '', k !== 'p' && x.p != null ? w('mg', { p: num(x.p, 1) }) : ''].filter(Boolean).slice(0, 2).join(', ');
  function sentence(result) {
    const x = V[0]; if (!x) return w(F.q ? 'eFind' : { top: 'eTop', low: 'eTop', margin: 'eMargin', thin: 'eMargin', up: 'eUp', down: 'eDown', push: 'ePush' }[F.lens]); const p = x.p == null ? '' : num(x.p, 1), k = by();
    if (F.lens === 'top') return k === 'k' ? w('sTopK', { n: x.n, k: num(x.k, 2) }) : w('sTop', { n: x.n, p: num(x.share, 1) }); if (F.lens === 'low') { const z = result.never; return z > 1 ? w('sNever', { k: num(z), t: num(V.length) }) : z ? w('sNever1', { n: result.first.n }) : w('sLow', { n: x.n, v: mad(x.v) }); }
    if (F.lens === 'margin') return k === 'm' ? w('sEarn', { n: x.n, v: mad(x.m) }) : w('sMargin', { n: x.n, p }); if (F.lens === 'thin') return k === 'm' ? `${x.n}, ${mad(x.m)}` : w('sThin', { n: x.n, p }); if (F.lens === 'push') return w('sPush', { n: x.n, p }); return w(F.lens === 'up' ? 'sUp' : 'sDown', { n: x.n, v: mad(Math.abs(x.d)) });
  }

  /* ── drawing ── */
  const say = (t) => { el.say.textContent = t; }, wide = () => innerWidth > 720, high = () => (wide() ? 74 : 82);
  function fail(deny) { say(w(deny ? 'deny' : 'fail')); el.note.innerHTML = deny ? '' : `<button type="button" class="ns-l" data-x="again"><span>${esc(w('again'))}</span></button>`; el.pod.innerHTML = ''; pool.forEach((n) => n.remove()); pool.clear(); V = []; el.list.style.height = 0; el.head.hidden = true; }
  function draw(o = {}) {
    cancelAnimationFrame(ranking); ranking = 0;
    if (!S || !on) return;
    if (F.cat && !S.cats.has(F.cat)) F.cat = '';
    if (el.chips._cats !== S.cats) {
      el.chips._cats = S.cats; el.chips.hidden = S.cats.size < 2;
      el.chips.innerHTML = [['', S.L.length], ...S.cats].map(([c, n]) => `<button type="button" data-cat="${esc(c)}">${esc(c || w('all'))}<b>${num(n)}</b></button>`).join('');
    }
    $$('button', el.chips).forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === F.cat));
    let active;
    $$('button', el.nav).forEach((b) => { b.hidden = !S.cost && /^(margin|thin|push)$/.test(b.dataset.lens); const is = b.dataset.lens === F.lens; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); if (is) active = b; });
    if (active && el.nav.scrollWidth > el.nav.clientWidth) { const x = active.offsetLeft - (el.nav.clientWidth - active.offsetWidth) / 2; if (o.first || calm.matches || !g()) el.nav.scrollLeft = x; else g().to(el.nav, { scrollLeft: x, duration: .6, ease: 'expo.out' }); }
    const r = Dr().getDateRange(); $$('button', el.per).forEach((b) => { const is = b.dataset.r === r; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); }); const two = { top: ['money', 'count'], low: ['money', 'count'], margin: ['pct', 'earn'], thin: ['pct', 'earn'] }[F.lens]; el.by.hidden = !two; if (two) $$('button', el.by).forEach((b, i) => { b.textContent = w(two[i]); const is = F.by === b.dataset.by; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); });
    host.dispatchEvent(new Event('kw:drawn', { bubbles: true }));
    prepare(ranked(), result => show(result, r, o));
  }
  /* while the page is still arriving, a report that comes in joins that arrival: two would fight over the same words */
  let born = 0;
  function show(result, r, o) {
    const none = el.un.hidden, before = new Map([...pool].map(([k, n]) => [k, n._y]));
    V = result.rows; rows.top = result.top; /* nothing at all on these days: no family to choose from either */ el.chips.hidden = S.cats.size < 2 || !V.length && !F.cat && !F.q && F.lens !== 'low'; say(sentence(result)); el.note.textContent = F.lens === 'push' && V.length ? w('rule') : /^(up|down)$/.test(F.lens) ? w(r === 'aujourdhui' ? 'vsT' : r === 'hier' ? 'vsY' : 'vs') : S.cut ? w('cut', { n: num(S.fetched) }) : ''; const still = Un && F.lens === 'low' && !F.q && !F.cat && Un.draw([w('low'), w(r === 'personnalise' ? 'cal' : r)]), pod = !still && !F.q && V.length > 4 ? V.slice(0, 3) : []; if (!still) el.un.hidden = true; else { if (still.say) say(still.say); el.note.textContent = still.note; }
    el.pod.hidden = !pod.length; el.pod.innerHTML = pod.map((x, i) => { const u = photo(x.n), m = main(x), q = /^(.*\d)\u00a0(\D+)$/.exec(m); return `<article class="p${i}${u ? '' : ' np'}">${u ? `<img src="${esc(u)}" alt="" decoding="async">` : ''}<h4>${esc(x.n)}</h4><p>${esc(under(x) || x.c)}</p><b>${q ? `${fig(q[1])}<em>${esc(q[2])}</em>` : fig(m)}</b></article>`; }).join('');
    rows(before, o); if (performance.now() < born || o.quiet && !(still && none) || calm.matches || !g()) return; g().killTweensOf([el.say, el.note, el.un, el.pod]); g().set(el.pod, { clearProps: 'transform,opacity' }); g().fromTo([el.say, el.note, ...(still ? [el.un] : el.pod.children)], { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: .7, stagger: .05, ease: 'expo.out', clearProps: 'transform,opacity' });
  }
  function rows(before, o = {}) {
    const H = high(), top = rows.top, skip = el.pod.hidden ? 0 : 3, height = (V.length - skip) * H; el.list.dataset.by = by(); el.list.classList.toggle('bare', !V.slice(0, 300).some((x) => photo(x.n))); el.list.style.height = height + 'px'; el.head.hidden = V.length <= skip;
    /* A browser may cap the height of the spacer. Scale the scroll distance, never the rows. */
    rows.at = { H, top, skip, height, physical: el.list.offsetHeight || height }; pool.forEach((n) => { n._k = 0; }); see(before, o);
  }
  /* only the rows on screen exist, however long the catalogue; one that stays flies to its new place */
  function see(before, o = {}) {
    if (!on || !S || !rows.at || ranking) return;
    const { H, top, skip, height, physical } = rows.at, h = sc.clientHeight, y0 = el.list.getBoundingClientRect().top - sc.getBoundingClientRect().top;
    const shift = height > physical ? Math.round((height - physical) * Math.max(0, Math.min(1, -y0 / (physical - h)))) : 0;
    const a = Math.max(0, Math.floor((shift - y0) / H) - 3), z = Math.min(V.length - skip, Math.ceil((h + shift - y0) / H) + 3), want = new Set(); let fresh = 0;
    for (let i = a; i < z; i++) {
      const x = V[i + skip], y = i * H - shift; want.add(x.id); let n = pool.get(x.id); const isNew = !n; if (isNew) { n = document.createElement('div'); n.className = 'pr-r'; n.setAttribute('role', 'row'); el.list.append(n); pool.set(x.id, n); } if (n._k === rows.at) { if (n._y !== y) { n._y = y; n.style.transform = `translateY(${y}px)`; } continue; } n._k = rows.at; const from = before && before.has(x.id) ? before.get(x.id) : null; n._y = y; line(n, x, i + skip + 1, Math.max(0, Math.abs(by() === 'p' ? x.p : x[by()] || 0) / top));
      if (!g() || calm.matches || !before || o.first) { n.style.transform = `translateY(${y}px)`; n.style.opacity = ''; continue; } g().killTweensOf(n);
      if (from != null && !isNew) g().fromTo(n, { y: Math.max(y - 900, Math.min(y + 900, from)) }, { y, duration: .75, ease: 'expo.inOut', opacity: 1 }); else g().fromTo(n, { y: y + 34, opacity: 0 }, { y, opacity: 1, duration: .6, delay: .12 + Math.min(fresh++, 12) * .02, ease: 'expo.out' });
    }
    pool.forEach((n, k) => { if (want.has(k)) return; pool.delete(k); if (before && g() && !calm.matches && !o.first) g().to(n, { opacity: 0, duration: .18, onComplete: () => n.remove() }); else n.remove(); });
  }
  function line(n, x, i, p) {
    const u = photo(x.n), none = '<bdi class="z">·</bdi>', m = main(x); n.setAttribute('aria-rowindex', i);
    n.innerHTML = `<i style="--p:${p.toFixed(4)}"></i><small class="no">${i}</small>${u ? `<img src="${esc(u)}" alt="" decoding="async">` : '<u></u>'}<span class="n${x.n.length > 32 ? ' xl' : ''}"><b>${esc(x.n)}</b><small>${esc(x.c)}</small><small class="ph">${esc(under(x) || x.c)}</small></span><span class="c k">${x.k ? fig(num(x.k, 2)) : none}</span><span class="c v">${x.v ? fig(mad(x.v)) : `<bdi class="z">${esc(w('never'))}</bdi>`}</span>${S.cost ? `<span class="c m p">${x.p != null ? `${fig(num(x.p, 1) + '\u00a0%')}<small>${esc(mad(x.m))}</small>` : none}</span>` : ''}<span class="c d${way(x)}">${move(x) ? fig(move(x)) : none}${x.was && x.d ? `<small>${esc((x.d > 0 ? '+' : '−') + mad(Math.abs(x.d)))}</small>` : ''}</span><span class="mn${by() === 'd' ? way(x) : ''}">${fig(m)}</span>`;
  }

  function mount(h) {
    host = h; sc = h.closest('.sk-in'); h.innerHTML = `<div class="op-top"><label class="op-find">${icon('find')}<input type="search" autocomplete="off" enterkeyhint="search"></label><button type="button" class="ns-l" data-action="menu-edit">${icon('edit')}<span></span></button></div>
      <nav class="rs-nav pr-nav">${LENS.map((k) => `<button type="button" data-lens="${k}">${icon(k)}<span></span></button>`).join('')}</nav><div class="op-bar"><div class="sk-mode op-per" data-lens-demo role="group">${PER.map((r) => `<button type="button" data-lens-item data-r="${r}"></button>`).join('')}</div><div class="sk-mode op-per pr-by" data-lens-demo role="group"><button type="button" data-lens-item data-by="a"></button><button type="button" data-lens-item data-by="b"></button></div></div>
      <p class="rs-say" aria-live="polite"></p><p class="rs-when"></p><section class="un" hidden></section><div class="rp-top pr-top"></div><div class="op-chips pr-chips" role="group"></div><div class="pr-t" role="table"><div class="pr-h" role="row"></div><div class="pr-l" role="rowgroup"></div></div>`;
    el = { find: $('input', h), nav: $('.pr-nav', h), per: $('.op-per', h), by: $('.pr-by', h), say: $('.rs-say', h), note: $('.rs-when', h), un: $('.un', h), pod: $('.pr-top', h), chips: $('.pr-chips', h), head: $('.pr-h', h), list: $('.pr-l', h) }; words();
    dispatchEvent(new CustomEvent('kiwi:products', { detail: { box: el.un, take(x) { Un = x; }, again() { if (on && S && !ranking && F.lens === 'low') draw({ quiet: true }); } } }));
    h.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || el.un.contains(b)) return; born = 0; const q = b.dataset, r = (b._by || b).getBoundingClientRect(); if (q.x === 'again') { load(); return; } if (q.r === 'personnalise') { Hm().calendar(b); return; } if (q.r) { Dr().setDateRange(q.r); return; } if (!S) return; if (q.lens) { if (q.lens === F.lens) return; F.lens = q.lens; F.by = 'a'; if (Un) Un.first(); window.KiwiSky.ripple(r.left + r.width / 2, r.top + 20, .6); draw(); } else if (q.by) { F.by = q.by; draw(); } else if (q.cat != null) { F.cat = q.cat; draw(); } });
    el.find.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { F.q = flat(el.find.value); if (on && S) draw(); }, 60); });
    sc.addEventListener('scroll', () => { if (!scroll && on) scroll = requestAnimationFrame(() => { scroll = 0; see(); }); }, { passive: true });
    resize = new ResizeObserver(() => { if (on && S && rows.at) { if (rows.at.H !== high()) rows(null); else see(); } });
    const reload = () => { if (on) load(); }; reload.page = true; Dr().subscribe(reload);
    addEventListener('kiwi:langchange', () => { words(); if (on) load({ force: true }); }); addEventListener('kiwi:home-model', () => { if (on && S && (demo() || Date.now() - load.at > 60000)) { clearTimeout(mount.t); mount.t = setTimeout(load, 400); } });
  }
  function words() { if (!host) return; $$('button', el.nav).forEach((b) => { $('span', b).textContent = w(b.dataset.lens); }); $$('button', el.per).forEach((b) => { b.textContent = w(b.dataset.r === 'personnalise' ? 'cal' : b.dataset.r); }); el.find.placeholder = w('find'); el.find.setAttribute('aria-label', w('find')); { const b = $('[data-action=menu-edit]', host), t = w(trade() === 'dish' ? 'menu' : 'cat'); $('span', b).textContent = t; b.setAttribute('aria-label', t); } el.nav.setAttribute('aria-label', w('rank')); el.head.innerHTML = [['n', 'hN'], ['c k', 'hK'], ['c v', 'hV'], ['c m p', 'hM'], ['c d', 'hE']].map(([c, k]) => `<span role="columnheader" class="${c}">${esc(w(k))}</span>`).join(''); }
  Object.assign(window.KiwiSkyPages, { products: {
    title: () => w(trade()), mount,
    enter(arg) { on = true; resize.observe(sc);
      const store = trade() === 'product' ? window.KiwiBoutiqueCatalog : window.KiwiMenuStore;
      if (!demo() && store && store.subscribe) unsubscribe = store.subscribe(() => { revision++; if (on) { clearTimeout(mount.t); mount.t = setTimeout(load, 100); } });
      S = null; sig = load.key = ''; el.find.value = arg && arg.q || ''; F = { lens: LENS.includes(arg) ? arg : 'top', by: 'a', cat: '', q: flat(el.find.value) }; if (Un) Un.first(); born = performance.now() + 1100; load({ first: true }); if (!g() || calm.matches) return; g().fromTo([$('.op-top', host), el.nav, ...$('.op-bar', host).children, el.say, el.note, el.un, el.pod, el.chips, $('.pr-t', host)], { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: .85, stagger: .045, ease: 'expo.out', clearProps: 'transform,opacity' }); },
    ask(x) { if (x.q == null) return; el.find.value = x.q; F.q = flat(x.q); if (S) draw(); }, leave() { on = false; seq++; if (request) request.abort(); if (typeof unsubscribe === 'function') unsubscribe(); unsubscribe = null;
      resize.disconnect(); clearTimeout(typing); clearTimeout(mount.t); cancelAnimationFrame(scroll); scroll = 0; cancelAnimationFrame(ranking); cancelAnimationFrame(building);
      if (g()) g().killTweensOf($$('*', host)); host.getAnimations?.({ subtree: true }).forEach(a => a.cancel());
      el.list.replaceChildren(); pool.clear(); rows.at = S = null; V = []; sig = '';
    }, back() { if (document.activeElement === el.find && el.find.value) { el.find.value = ''; F.q = ''; draw(); return true; } return !el.un.hidden && !!Un && Un.close(); }, get state() { return { S, V, F }; }
  } });
})();
