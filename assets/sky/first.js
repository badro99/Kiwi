/* Kiwi · the first days of a shop, on the home page under the living sky.
 *
 * A shop that has never sold saw a giant 0 and three more zeros. Now the sky says where the first
 * sale will rise (over the hour it is, which is where its bar will stand), and the sheet opens on
 * the shop's first steps instead of the zeros.
 *
 * Nothing here is guessed. The steps and what is done come from the server, which counts them in
 * the shop's own books (/api/merchant-health › activation, read by assets/merchant-health.js); they
 * are asked again when the owner comes back to this page. The first sale itself is seen on the live
 * figures of the home page, so the page turns over the moment it arrives. Sixty days after it, or
 * once every step is done, the server says nothing any more and neither does this.
 *
 * Drawn by sheet.js (its « first » part). tools/sky-first-browser-test.mjs */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)');
  const W = {
    fr: { t: 'Vos premiers pas', of: '{a} sur {b}', done: 'Fait', set: 'Paramètres', sky: 'Votre première vente se lèvera ici', skyS: 'Dès que la caisse l’encaisse.', stay: 'Votre premier encaissement se lèvera ici', stayS: 'Dès que la réception l’enregistre.',
      identity: ['Votre nom sur le ticket', 'Le nom, le logo et les mentions que vos clients liront.'], menu: ['Votre carte', 'Quelques plats suffisent pour commencer.'], catalog: ['Vos premiers articles', 'Quelques articles suffisent pour commencer.'], 'pressing-prices': ['Vos tarifs', 'Le prix de chaque pièce, au lavage et au repassage.'], services: ['Vos prestations', 'Leur durée et leur prix.'], rooms: ['Vos chambres', 'Leur numéro et leur type.'],
      codes: ['Les codes de l’équipe', 'Chacun entre à la caisse avec le sien.'], 'first-sale': ['Une première vente', 'Encaissez-la à la caisse, elle arrive ici.'], 'first-stay': ['Un premier séjour', 'Enregistrez une arrivée à la réception.'], 'first-close': ['Une première clôture', 'Le soir, la caisse compte et ferme la journée.'] },
    en: { t: 'Your first steps', of: '{a} of {b}', done: 'Done', set: 'Settings', sky: 'Your first sale will rise right here', skyS: 'As soon as the till rings it up.', stay: 'Your first payment will rise right here', stayS: 'As soon as the front desk records it.',
      identity: ['Your name on the receipt', 'The name, logo and legal details your customers will read.'], menu: ['Your menu', 'A few dishes are enough to start.'], catalog: ['Your first products', 'A few products are enough to start.'], 'pressing-prices': ['Your prices', 'What each garment costs to wash and to press.'], services: ['Your services', 'How long each one takes, and its price.'], rooms: ['Your rooms', 'Their number and their type.'],
      codes: ['Your team’s codes', 'Everyone signs in at the till with their own.'], 'first-sale': ['A first sale', 'Ring it up at the till, it arrives here.'], 'first-stay': ['A first stay', 'Check a guest in at the front desk.'], 'first-close': ['A first closing', 'In the evening, the till counts and closes the day.'] },
    ar: { t: 'خطواتكم الأولى', of: '{a} من {b}', done: 'تم', set: 'الإعدادات', sky: 'ستُشرق أول عملية بيع لكم هنا', skyS: 'فور تسجيلها في الصندوق.', stay: 'سيُشرق أول تحصيل لكم هنا', stayS: 'فور تسجيله في الاستقبال.',
      identity: ['اسمكم على التذكرة', 'الاسم والشعار والبيانات القانونية التي سيقرأها زبناؤكم.'], menu: ['قائمة الطعام', 'بضعة أطباق تكفي للبداية.'], catalog: ['أولى منتجاتكم', 'بضعة منتجات تكفي للبداية.'], 'pressing-prices': ['أسعاركم', 'ثمن غسل كل قطعة وثمن كيّها.'], services: ['خدماتكم', 'مدة كل خدمة وثمنها.'], rooms: ['غرفكم', 'رقم كل غرفة ونوعها.'],
      codes: ['رموز الفريق', 'كل واحد يدخل إلى الصندوق برمزه.'], 'first-sale': ['أول عملية بيع', 'سجّلوها في الصندوق فتصل إلى هنا.'], 'first-stay': ['أول إقامة', 'سجّلوا وصول ضيف في الاستقبال.'], 'first-close': ['أول إغلاق', 'في المساء يحسب الصندوق ويغلق اليوم.'] }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k) => W[lang()][k], esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const I = { ok: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z', go: 'M647-440H160v-80h487L423-744l57-56 320 320-320 320-57-56 224-224Z' }, ic = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`;
  const health = () => window.KiwiMerchantHealth;
  let kept = null, sold = false, day1 = false, asked = 0, lit = -1e6, sky = null, shown = false;

  /* what the server last said; while it is asked again, that still holds */
  function said() { const s = health() && health().state; if (s && s.status === 'ready' && s.data) kept = s.data; return kept && kept.activation && Array.isArray(kept.activation.steps) ? kept.activation : null; }
  /* the server keeps a new shop's answer five seconds: asked sooner, it is asked again when those are over */ let later = 0;
  function again() { clearTimeout(later); if (!said()) return; const left = 5400 - (performance.now() - asked); if (asked && left > 0) { later = setTimeout(() => { if (root.dataset.sky === 'home' && !document.hidden) again(); }, left); return; } asked = performance.now(); health().reload(); }

  /* a page the server does not name: a dry cleaner's prices */ const OWN = { 'pressing-prices': { feature: 'pressing-services' } };
  /* the page a step is done on: the shop's own menu says it. A page this shop does not have is not offered */
  function door(nav) {
    if (!nav) return null; if (nav.href) return { till: 1 }; if (nav.action === 'settings') return { to: 'settings', word: w('set') };
    const a = nav.feature && $(`.sidebar nav a[data-feature="${nav.feature}"]`); if (!a || a.hidden || getComputedStyle(a).display === 'none') return null; const to = a.dataset.nav || a.dataset.action, s = $('[data-i18n],span', a); return to ? { to, word: (s || a).textContent.trim() } : null;
  }
  function read() {
    const a = said(); if (!a) { day1 = false; soon(); return null; }
    const h = window.KiwiDateRange.home() || {}, first = a.steps.find((x) => /^first-(sale|stay)$/.test(x.id)), now = !!first && (first.done || (h.hero || {}).amount > 0 || ((h.feed || {}).rows || []).length > 0);
    if (now && !sold) { sold = true; if (day1) risen(); } const was = day1; day1 = !!first && !sold; if (was && !day1) say(); else soon();
    let next = false; const steps = a.steps.map((x) => { const t = w(x.id); if (!t) return null; const done = x.done || (sold && x === first), d = done || (x.id === 'first-close' && !sold) ? null : door(x.nav || OWN[x.id]), o = { id: x.id, t: t[0], s: t[1], done, ...(d || {}), can: !!d, next: !!d && !next }; if (d) next = true; return o; }).filter(Boolean), n = steps.filter((x) => x.done).length;
    return n === steps.length ? null : { day1, stay: !!first && first.id === 'first-stay', steps, n };
  }
  const draw = (d) => `<header class="ns-h" data-r><div><h3>${w('t')}</h3></div><p class="nf-n">${w('of').replace('{a}', `<b>${d.n}</b>`).replace('{b}', d.steps.length)}</p></header><ol class="nf-l" style="--n:${d.steps.length}">${d.steps.map((x, i) => { const T = x.can ? 'button' : 'div', at = x.can ? ` type="button"${x.to ? ` data-to="${esc(x.to)}" data-word="${esc(x.word)}"` : ` data-action="merchant-health-go" data-mhc-go="${esc(x.id)}" data-mhc-step`}` : ''; return `<li data-r><${T} class="nf-c${x.done ? ' ok' : x.next ? ' is' : ''}"${at}><i>${x.done ? ic('ok') : `<bdi>${i + 1}</bdi>`}</i><span>${esc(x.t)}</span><small>${esc(x.done ? w('done') : x.s)}</small>${x.can ? ic('go') : ''}</${T}></li>`; }).join('')}</ol>`;

  /* ── in the sky, over the hour it is ── */
  let due = 0; const soon = () => { if (!due) due = requestAnimationFrame(() => { due = 0; say(); }); };
  function say() {
    const top = $('.sk-top'), H = window.KiwiSkyHome; if (!top || !H || !H.up) return; if (top.hasAttribute('data-day1') !== day1) top.toggleAttribute('data-day1', day1);
    const S = H.data, at = day1 && S && S.now >= 0 && root.classList.contains('sk-ready') ? H.bars.tip(S.now) : null; if (!at) { if (sky && shown) away(); return; }
    if (!sky) { sky = document.createElement('p'); sky.className = 'nf-sky'; sky.innerHTML = '<b></b><small></small><i></i>'; top.append(sky); }
    const stay = kept.activation.steps.some((x) => x.id === 'first-stay'), [b, s] = sky.children; if (b.textContent !== w(stay ? 'stay' : 'sky')) { b.textContent = w(stay ? 'stay' : 'sky'); s.textContent = w(stay ? 'stayS' : 'skyS'); }
    /* it stands over its hour, and never leaves the page: near an edge the words stop and the light goes on alone */
    const r = top.getBoundingClientRect(), half = sky.offsetWidth / 2, x = at[0] - r.left, pad = innerWidth > 860 ? 30 : 20, mid = Math.min(r.width - half - pad, Math.max(half + pad, x)); sky.style.setProperty('--x', (mid - half).toFixed(1) + 'px'); sky.style.setProperty('--d', (x - mid).toFixed(1) + 'px');
    if (shown) return; shown = true; sky.hidden = false; if (!calm.matches && window.gsap) window.gsap.fromTo([...sky.children], { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: 1.1, stagger: .09, delay: say.once ? 0 : .7, ease: 'expo.out', clearProps: 'transform,opacity' }); say.once = true;
  }
  function away() { shown = false; const e = sky; if (calm.matches || !window.gsap) { e.hidden = true; return; } window.gsap.to([...e.children], { y: -14, opacity: 0, duration: .13, ease: 'none', onComplete: () => { if (!shown) e.hidden = true; window.gsap.set([...e.children], { clearProps: 'all' }); } }); }

  /* ── the first sale: the light goes out over the whole sky, the figures take the place of the steps ── */
  function risen() {
    lit = performance.now(); const H = window.KiwiSkyHome, S = H.data, g = window.gsap; setTimeout(() => { asked = 0; again(); }, 1500); if (root.dataset.sky !== 'home' || calm.matches) return;
    const t = scrollY < 300 && S && S.now >= 0 && H.bars.tip(S.now); if (t) [0, 260, 620].forEach((ms, i) => setTimeout(() => window.KiwiSky.ripple(t[0], t[1], 2.2 - i * .5), ms));
    const N = $('.ns'); if (g && N) { N.dataset.rise = ''; /* they are drawn before they rise: not seen until then */ requestAnimationFrame(() => requestAnimationFrame(() => { const L = $$('.ns-figs>*'); if (L.length) g.fromTo(L, { y: 34, opacity: 0 }, { y: 0, opacity: 1, duration: .9, stagger: .05, ease: 'expo.out', clearProps: 'transform,opacity' }); delete N.dataset.rise; })); }
  }

  window.KiwiSkyFirst = { read, draw };
  addEventListener('resize', soon); addEventListener('kiwi:langchange', soon); /* the words are gone before the bar passes where they stood */ addEventListener('kiwi:home-model', () => { if (day1) read(); else soon(); });
  addEventListener('kiwi:venuechange', (e) => { asked = 0; if (!(e.detail && e.detail.same)) { kept = null; sold = day1 = false; } soon(); });
  let before = root.dataset.sky; new MutationObserver(() => { const s = root.dataset.sky; soon(); if (s === before) return; if (s === 'home' && before !== 'home') again(); before = s; }).observe(root, { attributes: true, attributeFilter: ['data-sky', 'class'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && root.dataset.sky === 'home') again(); });
  /* paper confetti in the greens of before has no place in this sky: it answers with its own light */
  const rain = () => new MutationObserver((L) => L.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList && n.classList.contains('kiwi-confetti') && !calm.matches && !day1 && performance.now() - lit > 3000 /* the first sale has its own */) window.KiwiSky.ripple(innerWidth / 2, innerHeight * .45, 1.8); }))).observe(document.body, { childList: true }); if (document.body) rain(); else document.addEventListener('DOMContentLoaded', rain, { once: true });
})();
