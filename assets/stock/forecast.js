/* Stock · forecast. A real 7-day forecast for a real store, computed on the
 * device from the item's own movement journal: no model, no service, no cost.
 *
 * Method (said on screen, so the owner can trust or ignore it):
 *   - consumption per business day = sales, recipe inputs, losses, expiry,
 *     gifts and staff meals, minus sale reversals and customer returns;
 *   - each coming day is forecast from the same weekday over the last four
 *     weeks, blended with the plain daily average while fewer than three weeks
 *     are on record (one busy Saturday must not set the whole order);
 *   - with under a week of journal, the plain average of the days on record;
 *     with no journal at all, the recipe usage of the last 7 days divided by 7;
 *   - the shortfall day is the first day the projected stock falls to the
 *     reorder level (or to zero when none is set), and the order-by day comes
 *     that many supplier lead days earlier.
 * The suggested quantity brings the stock back to the par level (or to the
 * reorder level plus one week of use) after covering the lead time. */
window.KiwiStockInternal.install('forecast', (S) => {
  'use strict';
  const { esc, fmtMad, fmtUnit, getInv, getSup, currentStockFor, itemHistory, kit, stockBusinessDate, theoreticalUsageFor, lang } = S;

  const OUT = new Set(['sale', 'production-input', 'loss', 'expiry', 'gift', 'staff-meal']);
  const BACK = new Set(['sale-reversal', 'return']);
  const DAY = 86400000;

  const COPY = {
    fr: {
      title: 'Prévisions sur 7 jours', sub: 'Calculées sur vos mouvements de stock, jour de semaine par jour de semaine (4 dernières semaines).',
      shortT: 'Ruptures à venir', shortSub: 'Le jour où le stock passe sous votre seuil de réappro, et quand commander.',
      none: 'Aucune rupture prévue cette semaine pour les articles suivis.', okN: (n) => (n > 1 ? `${n} articles tiennent la semaine.` : '1 article tient la semaine.'),
      emptyT: 'Pas encore assez d’historique', emptyP: 'Les prévisions apparaissent dès que quelques jours de ventes, de recettes ou de pertes sont enregistrés sur vos articles. Les alertes de stock bas fonctionnent déjà sur la vue d’ensemble.',
      out: (d) => `rupture prévue ${d}`, order: (q, d) => `commander ${q} ${d}`, by: (d) => `avant ${d}`, today: 'aujourd’hui',
      left: (n) => `${n} j de stock`, perDay: (q) => `${q} par jour`,
      m: { weekday: '4 semaines', avg: (n) => `moyenne ${n} j`, recipe: 'recettes' },
      orderT: 'Commande suggérée', orderSub: 'Regroupée par fournisseur, avec le délai de livraison de chacun.',
      noSup: 'Sans fournisseur', wa: 'Envoyer sur WhatsApp', total: 'Total estimé', hello: 'Bonjour, merci de nous livrer :', thanks: 'Merci.',
    },
    en: {
      title: '7-day forecast', sub: 'Computed from your stock movements, weekday by weekday (last 4 weeks).',
      shortT: 'Coming shortfalls', shortSub: 'The day stock falls under your reorder level, and when to order.',
      none: 'No shortfall expected this week for the tracked items.', okN: (n) => (n > 1 ? `${n} items last the week.` : '1 item lasts the week.'),
      emptyT: 'Not enough history yet', emptyP: 'Forecasts appear once a few days of sales, recipe use or losses are recorded on your items. Low-stock alerts already work on the overview.',
      out: (d) => `runs out ${d}`, order: (q, d) => `order ${q} ${d}`, by: (d) => `by ${d}`, today: 'today',
      left: (n) => `${n} d of stock`, perDay: (q) => `${q} a day`,
      m: { weekday: '4 weeks', avg: (n) => `${n}-day average`, recipe: 'recipes' },
      orderT: 'Suggested order', orderSub: 'Grouped by supplier, with each one’s delivery time.',
      noSup: 'No supplier', wa: 'Send on WhatsApp', total: 'Estimated total', hello: 'Hello, please deliver:', thanks: 'Thank you.',
    },
    ar: {
      title: 'توقعات 7 أيام', sub: 'محسوبة من حركات مخزونك، يومًا بيوم من الأسبوع (آخر 4 أسابيع).',
      shortT: 'نفاد متوقع', shortSub: 'اليوم الذي ينزل فيه المخزون تحت حد إعادة الطلب، ومتى تطلب.',
      none: 'لا نفاد متوقع هذا الأسبوع للمواد المتابعة.', okN: (n) => `${n} مادة تكفي الأسبوع.`,
      emptyT: 'لا يوجد سجل كافٍ بعد', emptyP: 'تظهر التوقعات بعد تسجيل بضعة أيام من المبيعات أو استهلاك الوصفات أو الخسائر على موادك. تنبيهات انخفاض المخزون تعمل بالفعل في النظرة العامة.',
      out: (d) => `نفاد متوقع ${d}`, order: (q, d) => `اطلب ${q} ${d}`, by: (d) => `قبل ${d}`, today: 'اليوم',
      left: (n) => `${n} يوم مخزون`, perDay: (q) => `${q} في اليوم`,
      m: { weekday: '4 أسابيع', avg: (n) => `متوسط ${n} أيام`, recipe: 'الوصفات' },
      orderT: 'طلبية مقترحة', orderSub: 'مجمعة حسب المورد، مع مدة توصيل كل واحد.',
      noSup: 'بدون مورد', wa: 'إرسال عبر واتساب', total: 'المجموع التقديري', hello: 'مرحبًا، المرجو توصيل:', thanks: 'شكرًا.',
    },
  };
  const L = () => COPY[lang()] || COPY.fr;

  const keyOf = (ts) => stockBusinessDate(ts);
  const weekday = (key) => new Date(key + 'T12:00:00Z').getUTCDay();
  const num = (v) => (Number.isFinite(+v) ? +v : 0);

  /* Consumption per business-day key from one item's journal. */
  function dailyUse(rows) {
    const byDay = new Map();
    let first = null;
    for (const r of rows || []) {
      const ts = num(r.occurredTs || r.ts || r.at);
      if (!ts) continue;
      const k = keyOf(ts);
      if (first == null || k < first) first = k;
      const q = num(r.qty);
      let use = 0;
      if (OUT.has(r.reason) && q < 0) use = -q;
      else if (BACK.has(r.reason) && q > 0) use = -q;
      if (use) byDay.set(k, (byDay.get(k) || 0) + use);
    }
    return { byDay, first };
  }

  /* Forecast the next `days` business days for one item. Pure apart from the
   * injected business-day function; `now` is a timestamp. */
  function forecastUse(rows, now, opts) {
    const o = opts || {};
    const days = o.days || 7;
    const { byDay, first } = dailyUse(rows);
    const today = keyOf(now);
    const past = [];
    for (let d = 1; d <= 28; d += 1) {
      const k = keyOf(now - d * DAY);
      if (k === today || (past.length && past[past.length - 1].k === k)) continue;
      if (first == null || k < first) continue;
      past.push({ k, wd: weekday(k), use: Math.max(0, byDay.get(k) || 0) });
    }
    const coming = [];
    for (let d = 0; d < days; d += 1) {
      const k = keyOf(now + d * DAY);
      if (coming.length && coming[coming.length - 1].k === k) continue;
      coming.push({ k, wd: weekday(k) });
    }
    while (coming.length < days) {
      const last = coming[coming.length - 1];
      const k = keyOf(Date.parse(last.k + 'T12:00:00Z') + DAY);
      coming.push({ k, wd: weekday(k) });
    }
    const total = past.reduce((n, p) => n + p.use, 0);
    if (past.length >= 2 && total > 0) {
      const avg = total / past.length;
      if (past.length < 7) return { method: 'avg', observed: past.length, daily: coming.map((c) => ({ ...c, use: avg })) };
      const weeks = Math.floor(past.length / 7);
      const w = weeks >= 3 ? 1 : 0.6;
      return {
        method: 'weekday', observed: past.length,
        daily: coming.map((c) => {
          const same = past.filter((p) => p.wd === c.wd);
          const wdAvg = same.length ? same.reduce((n, p) => n + p.use, 0) / same.length : avg;
          return { ...c, use: w * wdAvg + (1 - w) * avg };
        }),
      };
    }
    const recipe = num(o.recipeWeek);
    if (recipe > 0) return { method: 'recipe', observed: 0, daily: coming.map((c) => ({ ...c, use: recipe / 7 })) };
    return null;
  }

  const stepFor = (unit) => (/^(kg|l|litre|litres|g|ml)$/i.test(String(unit || '').trim()) ? 0.5 : 1);
  const roundUp = (q, unit) => { const s = stepFor(unit); return Math.ceil(q / s - 1e-9) * s; };

  /* Project stock over the forecast and size the order. */
  function planItem(it, fc, leadDays) {
    const stock = num(it.currentStock);
    const reorder = num(it.reorderLevel) > 0 ? num(it.reorderLevel) : 0;
    const par = num(it.parLevel) > 0 ? num(it.parLevel) : 0;
    const week = fc.daily.reduce((n, d) => n + d.use, 0);
    const perDay = week / fc.daily.length;
    let s = stock, hit = -1;
    fc.daily.forEach((d, i) => { s -= d.use; if (hit < 0 && s <= reorder + 1e-9) hit = i; });
    const lead = Math.max(0, Math.round(num(leadDays)));
    const leadUse = perDay * lead;
    const target = par || (reorder + week);
    const qty = hit < 0 ? 0 : roundUp(Math.max(0, target + leadUse - Math.max(0, stock)), it.unit);
    return {
      id: it.id, name: it.name, unit: it.unit, stock, perDay, week, hit, lead,
      orderBy: hit < 0 ? -1 : Math.max(0, hit - lead), qty, cost: qty * num(it.costPerUnit),
      daysLeft: perDay > 0 ? Math.max(0, Math.floor((stock - reorder) / perDay)) : null,
      method: fc.method, observed: fc.observed, daily: fc.daily,
    };
  }

  function supplierFor(it, sups) {
    const name = String(it.supplier || '').trim().toLowerCase();
    const id = String(it.supplierId || '');
    return sups.find((s) => (id && String(s.id) === id) || (name && String(s.name || '').trim().toLowerCase() === name)) || null;
  }

  function plans(now) {
    const t = now == null ? Date.now() : now;
    const sups = (() => { try { return getSup() || []; } catch (_) { return []; } })();
    const out = [];
    for (const raw of getInv() || []) {
      const it = { ...raw, currentStock: currentStockFor(raw) };
      let recipeWeek = 0;
      try { recipeWeek = num(theoreticalUsageFor(raw)); } catch (_) {}
      const fc = forecastUse(itemHistory(raw), t, { recipeWeek });
      if (!fc) continue;
      const sup = supplierFor(it, sups);
      const lead = sup ? parseInt(String(sup.deliverySchedule || ''), 10) || 0 : 0;
      out.push({ ...planItem(it, fc, lead || 1), supplier: sup });
    }
    return out;
  }

  function dayName(key, idx) {
    const C = L();
    if (idx === 0) return C.today;
    try {
      const loc = lang() === 'ar' ? 'ar-MA' : (lang() === 'en' ? 'en-GB' : 'fr-FR');
      return new Date(key + 'T12:00:00Z').toLocaleDateString(loc, { weekday: 'long', timeZone: 'UTC' });
    } catch (_) { return key; }
  }

  function waPhone(raw) {
    let d = String(raw || '').replace(/\D+/g, '');
    if (!d) return '';
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length === 10 && d.startsWith('0')) d = '212' + d.slice(1);
    return d.length >= 9 ? d : '';
  }

  function renderReal() {
    const C = L();
    const rows = plans();
    if (!rows.length) {
      return `<div data-zone="content">${kit().empty('monitoring', C.emptyT, C.emptyP)}</div>`;
    }
    const short = rows.filter((r) => r.hit >= 0).sort((a, b) => a.hit - b.hit || b.cost - a.cost);
    const fine = rows.length - short.length;
    const method = (r) => (r.method === 'weekday' ? C.m.weekday : r.method === 'avg' ? C.m.avg(r.observed) : C.m.recipe);
    const shortHtml = short.map((r) => {
      const day = dayName(r.daily[r.hit].k, r.hit);
      const by = r.orderBy === 0 ? C.today : C.by(dayName(r.daily[r.orderBy].k, r.orderBy));
      return `<div class="st-line" data-forecast-item="${esc(r.id)}"><div><b>${esc(r.name)} · ${esc(C.out(day))}</b>
          <small>${esc(C.order(fmtUnit(r.qty, r.unit), by))} · ${esc(C.perDay(fmtUnit(Math.round(r.perDay * 10) / 10, r.unit)))} · ${esc(method(r))}</small></div></div>`;
    }).join('');

    const groups = new Map();
    for (const r of short) {
      if (!(r.qty > 0)) continue;
      const k = r.supplier ? String(r.supplier.id || r.supplier.name) : '';
      if (!groups.has(k)) groups.set(k, { sup: r.supplier, lines: [] });
      groups.get(k).lines.push(r);
    }
    const venue = (() => { try { return window.KiwiVenue?.current?.()?.name || ''; } catch (_) { return ''; } })();
    const orderHtml = [...groups.values()].map((g) => {
      const total = g.lines.reduce((n, r) => n + r.cost, 0);
      const phone = waPhone(g.sup && g.sup.contact);
      const text = [C.hello, ...g.lines.map((r) => `- ${r.name} : ${fmtUnit(r.qty, r.unit)}`), C.thanks, venue].filter(Boolean).join('\n');
      return `<div class="st-line"><div><b>${esc((g.sup && g.sup.name) || C.noSup)}</b>
          <small>${g.lines.map((r) => `${esc(r.name)} ${esc(fmtUnit(r.qty, r.unit))}`).join(' · ')}</small></div>
        <div class="st-acts">${total > 0 ? `<b class="st-amount">${esc(fmtMad(total))}</b>` : ''}${phone ? `<a class="kb sm" href="https://wa.me/${phone}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${esc(C.wa)}</a>` : ''}</div></div>`;
    }).join('');
    const grand = short.reduce((n, r) => n + r.cost, 0);

    return `<div data-zone="content">
        ${kit().card(C.shortT, `<span>${esc(C.shortSub)}</span>`, (shortHtml || `<p class="st-calm">${kit().ic('check')}<span>${esc(C.none)}</span></p>`) + (fine ? `<p class="st-foot">${esc(C.okN(fine))}</p>` : ''))}
        ${orderHtml ? kit().card(C.orderT, `<span>${esc(C.orderSub)}</span>`, orderHtml + (grand > 0 ? `<div class="st-line st-sum"><div><b>${esc(C.total)}</b></div><div class="st-acts"><b class="st-amount">${esc(fmtMad(grand))}</b></div></div>` : '')) : ''}
      </div>`;
  }

  return { forecastUse, planItem, dailyUse, waPhone, plans, renderReal };
});
