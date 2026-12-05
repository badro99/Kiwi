  /* ── le calcul, pur ──────────────────────────────────────────────────── */
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0;
  function daysBetween(isoDay, today) {
    const a = Date.parse(isoDay + 'T00:00:00Z'), b = Date.parse(today + 'T00:00:00Z');
    return Number.isFinite(a) && new Date(a).toISOString().slice(0, 10) === isoDay && Number.isFinite(b) ? Math.round((b - a) / 864e5) : null;
  }
  function compute(sheet, opts) {
    const s = sheet || {}, o = opts || {};
    const convert = o.convert || ((q, a, b) => (a === b ? q : null));
    const currentDay = o.today || (typeof today === 'function' ? today() : (() => {
      const p = {};
      new (globalThis.KiwiZoneLaw?.DateTimeFormat || Intl.DateTimeFormat)('en-GB', { timeZone: o.timeZone || 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).forEach(v => { p[v.type] = v.value; });
      return new Date(Date.UTC(+p.year, +p.month - 1, +p.day - (+p.hour < 5 ? 1 : 0))).toISOString().slice(0, 10);
    })());
    const lines = (Array.isArray(s.lines) ? s.lines : []).map((l) => {
      const r = { id: l.id, name: l.name || '', type: l.type === 'packaging' ? 'packaging' : 'food', cost: null, reason: '', stale: false, undated: false, age: null };
      if (!isNum(l.packPrice)) r.reason = 'price';
      else if (!isNum(l.packQty) || +l.packQty <= 0) r.reason = 'packQty';
      else if (!isNum(l.useQty)) r.reason = 'useQty';
      else if (l.yieldPct != null && (!isNum(l.yieldPct) || +l.yieldPct <= 0 || +l.yieldPct > 100)) r.reason = 'yield';
      else {
        const raw = convert(+l.useQty, l.useUnit || l.packUnit, l.packUnit);
        const q = raw == null || raw === '' || typeof raw === 'boolean' ? NaN : Number(raw);
        if (!Number.isFinite(q) || q < 0) r.reason = 'unit';
        else {
          const y = isNum(l.yieldPct) && +l.yieldPct > 0 && +l.yieldPct <= 100 ? +l.yieldPct / 100 : 1;
          const cost = (+l.packPrice / +l.packQty) * q / y;
          /* Des entrées finies peuvent donner un coût infini (lot minuscule, prix énorme) : jamais un total « complet ». */
          if (Number.isFinite(cost)) r.cost = cost; else r.reason = 'overflow';
        }
      }
      if (l.priceDate) { r.age = daysBetween(l.priceDate, currentDay); r.stale = r.age != null && r.age > STALE_DAYS; }
      if (r.age == null && isNum(l.packPrice)) r.undated = true;
      return r;
    });
    let food = 0, pack = 0, known = 0;
    const unknown = [], stale = [];
    lines.forEach((r) => {
      if (r.cost == null) unknown.push(r); else { known += r.cost; if (r.type === 'packaging') pack += r.cost; else food += r.cost; }
      if (r.stale) stale.push(r);
    });
    const overflow = !Number.isFinite(known);
    if (overflow) { known = 0; food = 0; pack = 0; }
    const portions = isNum(s.portions) && +s.portions >= 1 && Number.isInteger(+s.portions) ? +s.portions : null;
    const complete = lines.length > 0 && !unknown.length && portions != null && !overflow;
    const vatOn = s.vatIncluded === true && isNum(s.vatRate) && +s.vatRate > 0;
    const price = isNum(s.sellingPrice) ? +s.sellingPrice : null;
    const priceHT = price == null ? null : (vatOn ? price / (1 + s.vatRate / 100) : price);
    const total = complete ? known : null;
    const perPortion = complete ? known / portions : null;
    const pctOfPrice = perPortion != null && priceHT > 0 ? perPortion / priceHT * 100 : null;
    const contribution = perPortion != null && priceHT != null ? priceHT - perPortion : null;
    const target = isNum(s.targetPct) && +s.targetPct > 0 ? +s.targetPct : null;
    const suggestedHT = perPortion != null && target ? perPortion / (target / 100) : null;
    const suggested = suggestedHT == null ? null : (vatOn ? suggestedHT * (1 + s.vatRate / 100) : suggestedHT);
    const status = !lines.length ? 'empty' : !complete ? 'incomplete' : stale.length ? 'stale' : 'ok';
    const fin = (v) => (v == null || Number.isFinite(v) ? v : null);
    return {
      lines, unknown, stale, complete, status, portions, vatOn, vatRate: vatOn ? +s.vatRate : null, overflow,
      known, food: complete ? food : null, packaging: complete ? pack : null, total, perPortion: fin(perPortion),
      knownPerPortion: portions == null || overflow ? null : fin(known / portions), price, priceHT: fin(priceHT), pct: fin(pctOfPrice), contribution: fin(contribution), target, suggested: fin(suggested),
    };
  }

