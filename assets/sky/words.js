/* Kiwi · plain words under the living sky.
 * The shop's own pages keep their trade words; the new look says the same thing the way an owner says it.
 * The till's « Autre » is a transfer, and its own Z says so: every page says the same word.
 * Only whole labels are changed, never a word inside a sentence and never a name someone typed. */
(function () {
  'use strict';
  const root = document.documentElement, /* each language has its own list: what its page writes, then what an owner says */ list = (o) => new Map(Object.entries(o)), M = {
    fr: list({ 'Menu & modificateurs': 'Menu', 'Stock & approvisionnement': 'Stock', 'Réservations & RDV': 'Réservations', 'Personnaliser ce plan': 'Utiliser ce plan', 'Kiwi Wallet': 'Virement', 'Kiwi Wallet QR': 'Virement', 'QR / Wallet': 'Virement', 'QR Wallet': 'Virement', 'Wallet': 'Virement', 'Portefeuille': 'Virement', 'CA TTC': 'Ventes, TVA comprise', 'CA HT': 'Ventes hors TVA', 'CA par jour': 'Ventes par jour', 'du CA HT': 'des ventes hors TVA', 'Du CA HT': 'Des ventes hors TVA', 'Coût matière théorique': 'Coût matière selon vos recettes', 'Coût matière réel': 'Coût matière selon vos inventaires', 'sur le coût théorique': 'selon vos recettes', 'Sur le coût théorique': 'Selon vos recettes', 'Prime cost': 'Matière et personnel', 'Marge de contribution': 'Reste avant personnel et charges', Contribution: 'Reste', 'Contribution %': 'Reste, en %', 'Main d’oeuvre': 'Personnel', 'Marquer 86 sur menu': 'Masquer les plats', 'Marquer 86': 'Masquer les plats', 'Alertes 86': 'Épuisés', 'Aucune alerte 86.': 'Rien n’est épuisé.', '86 · indisponible': 'Épuisé', 'Opportunités ouvertes': 'Services à pourvoir', 'Taux succès': 'Paiements réussis', Ressource: 'Où' }),
    en: list({ 'Menu & modifiers': 'Menu', 'Open opportunities': 'Open shifts', 'Stock & procurement': 'Stock', 'Reservations & appointments': 'Bookings', 'Customise this plan': 'Use this plan', 'Kiwi Wallet': 'Bank transfer', 'Kiwi Wallet QR': 'Bank transfer', 'QR / Wallet': 'Bank transfer', 'QR Wallet': 'Bank transfer', 'Wallet': 'Bank transfer', 'Theoretical food cost': 'Food cost by your recipes', 'Actual food cost': 'Food cost by your stock counts', 'Prime cost': 'Food and staff', 'Mark 86 on menu': 'Hide the dishes', 'Mark 86': 'Hide the dishes', '86 Alerts': 'Sold out', 'No 86 alerts.': 'Nothing is sold out.', '86 · unavailable': 'Sold out', 'Success rate': 'Payments completed', Resource: 'Where' }),
    ar: list({ 'القائمة والإضافات': 'القائمة', 'فرص مفتوحة': 'ورديات شاغرة', 'المخزون والتموين': 'المخزون', 'الحجوزات والمواعيد': 'الحجوزات', 'خصّص هذا المخطط': 'استعمل هذا المخطط', 'Kiwi Wallet': 'تحويل بنكي', 'Kiwi Wallet QR': 'تحويل بنكي', 'QR / Wallet': 'تحويل بنكي', 'QR / محفظة': 'تحويل بنكي', 'محفظة': 'تحويل بنكي', 'المحفظة الإلكترونية': 'تحويل بنكي', 'تكلفة المواد النظرية': 'تكلفة المواد حسب وصفاتكم', 'تكلفة المواد الفعلية': 'تكلفة المواد حسب الجرد', 'التكلفة الأساسية': 'المواد واليد العاملة', 'على التكلفة النظرية': 'حسب وصفاتكم', 'وضع علامة 86': 'إخفاء الأطباق', 'تنبيهات 86': 'الأصناف النافدة', 'لا توجد تنبيهات 86.': 'لا شيء نافد.', '86 · غير متاح': 'نافد', 'نسبة النجاح': 'المدفوعات الناجحة' })
  };
  /* the sample shop brings the names of its own goods in the three languages (sample-recipes.js, demo only) */
  /* the first of a month is said « 1er janvier », « vendredi 1er ». Asked for where a date is written, so a name someone typed is left alone */
  const FIRST = /(^|[\s(])1(?=\s(?:janv(?:ier|\.)?|févr(?:ier|\.)?|mars|avr(?:il|\.)?|mai|juin|juil(?:let|\.)?|août|sept(?:embre|\.)?|oct(?:obre|\.)?|nov(?:embre|\.)?|déc(?:embre|\.)?)(?!\p{L}))/gu, DAY = /((?:lun|mar|mercre|jeu|vendre|same)di|dimanche)(\s)1(?![\d\p{L}])/giu;
  const first = (t) => (root.lang !== 'en' && root.lang !== 'ar' && typeof t === 'string' && t.includes('1') ? t.replace(FIRST, '$11er').replace(DAY, '$1$21er') : t);
  window.KiwiSkyWords = Object.assign((t) => (M[root.lang] || M.fr).get(t) || t, { fit, more: (o) => Object.keys(o).forEach((l) => (Array.isArray(o[l]) ? o[l] : Object.entries(o[l])).forEach(([k, v]) => M[l].set(k, v))), keep, first, agree: (t) => agree(t) });
  /* this file comes first: what an iPad from before 2024 does not know is given to it here, and every page may count on it */
  const El = window.Element && window.Element.prototype;
  if (El && !El.checkVisibility) El.checkVisibility = function (o) {
    const see = o || {}, own = getComputedStyle(this); if (!this.isConnected || own.display === 'contents' || (see.visibilityProperty || see.checkVisibilityCSS) && own.visibility !== 'visible') return false;
    for (let e = this; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || (see.opacityProperty || see.checkOpacity) && +c.opacity === 0) return false; } return true;
  };
  /* Read from right to left, a sign goes to the far side of its number (« 28%+ ») and a phone number turns around, pair by pair:
     each is kept whole, wherever a page of the new look writes one. What the shop's own page holds underneath is left as it is. */
  function keep(t) { return String(t).replace(/^([+−]) (?=\d)/, '$1\u00a0').replace(/(^|[\s\u00a0(،])(\+\d{1,3}(?:[ \u00a0]\d{1,4}){2,5}(?!\d)|0\d(?:[ \u00a0]\d\d){4}(?!\d)|[+\-−]\u00a0?\d(?:[\d.,\u00a0\u202f]*\d)?(?:\u00a0?%)?(?!\d| \d))/g, '$1\u2066$2\u2069'); }
  /* Arabic counts one way from three to ten (« 8 طلبات ») and another from eleven on (« 25 طلبًا ») : the words of a page know the first only */
  const NOUN = { 'طلبات': 'طلبًا', 'مبيعات': 'مبيعة', 'أيام': 'يومًا', 'أشخاص': 'شخصًا', 'أطباق': 'طبقًا', 'منتجات': 'منتجًا', 'إلغاءات': 'إلغاءً', 'فواتير': 'فاتورة', 'شيكات': 'شيكًا', 'حجوزات': 'حجزًا', 'طاولات': 'طاولة', 'زبائن': 'زبونًا', 'مرات': 'مرة' }, TWO = { 'طلبات': 'طلبين', 'مبيعات': 'مبيعتين', 'أيام': 'يومين', 'أشخاص': 'شخصين', 'أطباق': 'طبقين', 'منتجات': 'منتجين', 'شيكات': 'شيكين', 'حجوزات': 'حجزين', 'طاولات': 'طاولتين', 'مرات': 'مرتين' };
  const MANY = new RegExp('(^|[^\\d.,:/\u00a0\u202f-])(\\d{1,3}(?:[\u00a0\u202f]\\d{3})+|\\d+)([ \u00a0])(' + Object.keys(NOUN).join('|') + ')(?![\u0600-\u06ff])( أخرى)?', 'g');
  const agree = (s) => s.replace(MANY, (m, a, d, gap, noun, more) => { const n = +d.replace(/\D/g, ''), r = n % 100, o = more || ''; if (n === 2 && TWO[noun] && !o) return a + TWO[noun]; if (n < 11 || r > 2 && r < 11) return m; const x = NOUN[noun], t = r > 10 ? x : x.replace(/ًا$|ً$/, ''); return a + d + gap + t + (o && !/ة$/.test(x) ? ' آخر' : o); });
  /* What an order holds is often longer than its line: it stops after a whole dish and says how many are left (« Thé à la menthe, +2 »),
     never in the middle of a word. Everything is read first and written after; on a line that has room nothing is touched. */
  let pen = null;
  function fit(...hosts) {
    const L = hosts.flatMap((h) => [...h.querySelectorAll('.ns-m>b,.ns-m>small')]).filter((e) => e._all || /[,،] /.test(e.textContent)), rtl = root.dir === 'rtl'; if (!L.length) return;
    L.forEach((e) => { if (e._all && e.textContent === e._cut) e.textContent = e._all; e._all = e._cut = ''; });
    const over = (e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2;
    const M = L.map((e) => { if (!e.clientWidth || !over(e)) return null; const c = getComputedStyle(e), all = e.textContent, sep = all.includes('، ') ? '،' : ','; return { e, all, sep, P: all.split(sep + ' '), W: e.clientWidth - 2, n: +c.webkitLineClamp || 1, f: `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`, s: parseFloat(c.letterSpacing) || 0 }; }).filter(Boolean); if (!M.length) return;
    const said = (m, k) => { const left = '+' + (m.P.length - k); return m.P.slice(0, k).join(m.sep + ' ') + m.sep + '\u00a0' + (rtl ? '\u2066' + left + '\u2069' : left); }, put = (m) => { m.e.textContent = m.e._cut = said(m, m.k); m.e._all = m.all; };
    if (!pen) pen = document.createElement('canvas').getContext('2d');
    M.forEach((m) => {
      pen.font = m.f; const wide = (t) => pen.measureText(t).width + t.length * m.s, gap = wide(' '), lines = (t) => { let n = 1, x = 0; for (const q of t.split(' ')) { const v = wide(q); if (v > m.W) return 99; if (x && x + gap + v > m.W) { n++; x = v; } else x += (x ? gap : 0) + v; } return n; };
      m.k = m.P.length - 1; while (m.k && lines(said(m, m.k)) > m.n) m.k--; if (m.k) put(m);
    });
    /* the page has the last word: a line still too long gives up one more dish */
    for (let i = 0; i < 3; i++) { const bad = M.filter((m) => m.k > 1 && over(m.e)); if (!bad.length) break; bad.forEach((m) => { m.k--; put(m); }); }
  }
  /* and in English a percentage touches its number (« 43% ») : the shop's page writes them all the French way */
  const tight = (n) => { const s = n.data; if (!s.includes('%')) return; const t = s.replace(/(^|\d)[ \u00a0\u202f]+%/g, '$1%'), p = n.parentElement; if (t !== s && p && p.closest(OURS + ',.sk-hero,.dash-hero') && !p.closest('textarea,script,style')) n.data = t; };
  if (!window.MutationObserver || !document.addEventListener) return; const OURS = '.sk-own,.ns,.sk-top,.pp,.sk-cal', sign = (n) => { const s = n.data; if (s.length < 2 || !/[+\-−][\u00a0 ]?\d|0\d[ \u00a0]\d\d[ \u00a0]|\d[ \u00a0][\u0600-\u06ff]/.test(s)) return; const p = n.parentElement, t = agree(keep(s)); if (t !== s && p && p.closest(OURS) && !p.closest('[dir=ltr],textarea,script,style')) n.data = t; };
  let one = sign; const all = (n) => { if (n.nodeType === 3) one(n); else if (n.nodeType === 1) { const w = document.createTreeWalker(n, 4); while (w.nextNode()) one(w.currentNode); } }, eye = new MutationObserver((L) => L.forEach((m) => (m.type === 'characterData' ? one(m.target) : m.addedNodes.forEach(all))));
  const set = () => { eye.disconnect(); const en = root.lang === 'en'; if ((root.dir === 'rtl' || en) && document.body) { one = en ? tight : sign; all(document.body); eye.observe(document.body, { childList: true, characterData: true, subtree: true }); } }; new MutationObserver(set).observe(root, { attributes: true, attributeFilter: ['dir', 'lang'] }); set();
})();
