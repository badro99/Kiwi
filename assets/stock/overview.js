/* Stock overview. Reads only the listed bridge dependencies and declared browser services. */
window.KiwiStockInternal.install('overview', (S) => {
  'use strict';
  const { esc, fmtDateShort, fmtMad, fmtPct, fmtUnit, foodCostMonth, getInv, getSup, isFusion, isRetailStock, kit, monthlyRevenue, overviewAlertRows, realOrders, renderAlertCard, retailProcurementDoc, setupNotices, setupList, stShowReal, statusOf, stockBusinessDateDate, stockCalendarDates, t, totalValue, weeklyRevenue } = S;

  function renderOverview() {
    const items = getInv();
    const { out, low, tierLow, alerts, totalAlertCount } = overviewAlertRows(items);
    if (isRetailStock()) {
      const d = retailProcurementDoc(), gone = items.reduce((n, it) => n + (it.gone || []).length, 0);   // tailles épuisées d'articles encore en stock
      const since = Date.now() - 30 * 86400000;
      const spend = (d.receipts || []).filter((r) => (+r.receivedAt || +r.createdAt || 0) >= since)
        .reduce((sum, r) => sum + (r.lines || []).reduce((s, line) => s + (+line.qty || 0) * (+line.unitCost || 0), 0), 0);
      const activeOrders = (d.orders || []).filter((o) => !['received', 'cancelled'].includes(o.status)).length;
      return kit().figures([
        [t('kpiValueL'), kit().amount(fmtMad(totalValue(items))), esc(t('kpiValueSub', items.length))],
        [t('kpiAlertL'), String(totalAlertCount), esc([totalAlertCount ? t('kpiAlertSub', out.length, low.length + tierLow.length) : gone ? '' : t('kpiAlertOk'), gone ? t('goneN', gone) : ''].filter(Boolean).join(' · ')), { warn: totalAlertCount > 0 }],
        [t('buyL'), kit().amount(fmtMad(spend)), esc(t('buySub', (d.receipts || []).length))],
        [t('ordStatActive'), String(activeOrders), esc(t('supSub', getSup().length))],
      ]) + `<div data-zone="content">${alertsCard(items, alerts, expiringCard())}</div>`;
    }
    const totalVal = totalValue(items);
    const costMonth = foodCostMonth(items);
    /* Chez un vrai commerçant, un coût nul n'est pas un coût bas : c'est
       qu'aucun article ne porte encore de consommation chiffrée. « 0 MAD ·
       ratio 0,0 % » s'affichait face à de vraies ventes. */
    const costKnown = !stShowReal() || costMonth > 0;
    /* Chez un vrai commerçant, coût et ventes sur la MÊME semaine. L'ancien
       calcul extrapolait la semaine à un mois (× 4,33), la redivisait par 4
       pour l'afficher, puis la comparait aux ventes RÉELLES de 30 jours : un
       commerce ouvert depuis huit jours lisait 15,7 % pour 3,6 % réels. */
    const costWeek = !costKnown ? null : stShowReal() ? costMonth / 4.33 : costMonth / 4;
    const wRev = stShowReal() ? weeklyRevenue() : null;
    const mRev = stShowReal() ? null : lent() ? lent().week * 4 : monthlyRevenue();
    const ratio = !costKnown ? null
      : stShowReal() ? (wRev > 0 ? (costWeek / wRev) * 100 : null)
      : (mRev > 0 ? (costMonth / mRev) * 100 : null);
    const nextDelivery = computeNextDelivery();

    return `
      ${setupNotices()}
      ${renderKpiCards({ totalVal, items, out, low, tierLow, costWeek, ratio })}
      <div data-zone="content">
        ${alertsCard(items, alerts, expiringCard())}
        ${setupList()}
        ${kit().card(t('calT'), `<span>${esc(nextDelivery.cost == null ? `${nextDelivery.when}. ${nextDelivery.supplier}` : `${t('kpiDelivL')} : ${nextDelivery.when} · ${nextDelivery.supplier} · ${fmtMad(nextDelivery.cost)}`)}</span>`, renderDeliveryStrip())}
        ${stShowReal() ? '' : kit().card(t('aiT'), '', renderAiCard(t('aiVarianceT'), lent() ? lent().tell(t('aiVarianceB')) : t('aiVarianceB'), t('aiVarianceA')) + renderAiCard(t('aiPriceT'), t('aiPriceB'), t('aiPriceA')))}
      </div>`;
  }

  /* À traiter maintenant : une carte, une ligne par article. */
  /* Un lot périmé au-dessus de « Aucune alerte » se contredirait : la carte se tait alors. */
  function alertsCard(items, alerts, dated = '') {
    if (dated && !alerts.length) return dated;
    return dated + kit().card(t('alertsT'), '', alerts.length ? alerts.map(renderAlertCard).join('')
      : `<p class="st-calm">${kit().ic('check')}<span>${esc(t(items.length ? 'alertsEmpty' : 'alertsNone'))}</span></p>`);
  }

  function expiringCard() {
    const lots = (window.KiwiInventoryConsumption?.expiring && window.KiwiInventoryConsumption.expiring({ horizonDays: 7, items: getInv() })) || [];
    if (!lots.length) return '';
    return kit().card(t('expT'), '', lots.map(l => {
      const day = fmtDateShort(l.expiresAt);
      const label = l.status === 'expired' ? t('expDone', day) : l.daysLeft === 0 ? t('expToday') : t('expIn', l.daysLeft, day);
      return `<div class="st-line"><div><b>${esc(l.name)} ${kit().badge(l.status === 'expired' ? 'bad' : 'warn', label)}</b>
          <small>${esc([t('expLeft', fmtUnit(l.remainingQty, l.unit)), l.supplierName ? `${t('supplier')} : ${l.supplierName}` : '', l.totalCostMAD ? `${t('expValue')} : ${fmtMad(l.totalCostMAD)}` : ''].filter(Boolean).join(' · '))}</small></div>
        <div class="st-acts"><button class="kb sm" type="button" data-action="stock-declare-waste-prefill" data-item-id="${esc(l.itemId)}" data-qty="${l.remainingQty}" data-reason="perime">${esc(t('expWaste'))}</button></div></div>`;
    }).join(''));
  }

  function renderKpiCards({ totalVal, items, out, low, tierLow = [], costWeek, ratio }) {
    const alertCount = out.length + low.length + tierLow.length;
    return kit().figures([
      [t('kpiValueL'), kit().amount(fmtMad(totalVal)), esc(t('kpiValueSub', items.length))],
      [t('kpiAlertL'), String(alertCount), esc(alertCount === 0 ? t(items.length ? 'kpiAlertOk' : 'kpiAlertNone') : t('kpiAlertSub', out.length, low.length + tierLow.length)), { warn: alertCount > 0 }],
      [t('kpiCostL'), costWeek == null ? '·' : kit().amount(fmtMad(costWeek)), `<span title="${esc(t('kpiCostTip'))}">${esc(ratio == null ? (costWeek == null ? t('kpiCostNone') : '') : t('kpiCostSub', fmtPct(ratio, 1).replace('+', '')))}</span>`, { attrs: 'data-stock-live-foodcost' }],
    ]);
  }

  function renderAiCard(title, body, action) {
    return `<div class="st-advice"><b>${esc(title)}</b><p>${esc(body)}</p><p>${esc(String(action).replace(/^→\s*/, ''))}</p></div>`;
  }

  function renderDeliveryStrip() {
    const items = [], real = realOrders();   /* un vrai commerce lit ses commandes (stock/orders.js) */
    const dayNames = [t('daySun'), t('dayMon'), t('dayTue'), t('dayWed'), t('dayThu'), t('dayFri'), t('daySat')];
    const dates = stockCalendarDates();
    for (let i = 0; i < dates.length; i++) {
      const d = dates[i];
      const dow = d.getDay();
      const iso = d.toISOString().slice(0, 10), monthLabel = fmtDateShort(iso);
      const isToday = i === 0;
      const sups = real ? real.onDay(iso) : computeDeliveriesForDay(dow);
      items.push(`<button type="button" class="st-day${isToday ? ' on' : ''}" data-action="stock-day-detail" data-day="${dow}" data-date="${iso}" data-day-name="${esc(dayNames[dow])}">
          <b>${esc(isToday ? t('today') : dayNames[dow])}</b><small>${esc(monthLabel)}</small>
          ${sups.length === 0 ? `<span><small>${esc(t('calEmpty'))}</small></span>` : sups.map(s => `<span>${esc(s.name)}<small${s.late ? ' class="is-late"' : ''}>${esc(real ? [real.note(s), fmtMad(s.cost)].filter(Boolean).join(' · ') : `${s.time} · ${fmtMad(s.cost)}`)}</small></span>`).join('')}
        </button>`);
    }
    return `<div class="st-days">${items.join('')}</div>`;
  }

  /* la démo du café : ses livraisons sont celles de ses dépenses (assets/sky/sample-week.js) */
  const lent = () => { let l = null; if (!stShowReal() && typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('kiwi:sample', { bubbles: true, detail: { page: 'stock', take: (x) => { l = x; } } })); return l; };
  function computeDeliveriesForDay(dow) {
    // Real / custom store → no demo supplier deliveries (this is the single
    // source for both the delivery strip and the "next delivery" KPI).
    if (stShowReal()) return [];
    if (lent()) return lent().day(dow);
    const wkdayMap = {
      0: [], // Sun — most closed
      1: [{ name: 'Centrale Danone', time: '07h', cost: 1240 }, { name: 'Avicole Atlas', time: '08h', cost: 480 }, { name: 'Marché Inezgane', time: '06h', cost: 1840 }], // Mon
      2: [{ name: 'Boucherie Errazi', time: '09h', cost: 3840 }, { name: 'Marché Central · Port', time: '06h', cost: 820 }, { name: 'Fruits Premium', time: '11h', cost: 1240 }], // Tue
      3: [{ name: 'Marché Inezgane', time: '06h', cost: 1840 }, { name: 'Bakery El Ouafy', time: '07h', cost: 320 }], // Wed
      4: [{ name: 'Métro Casablanca', time: '14h', cost: 4620 }, { name: 'Centrale Danone', time: '07h', cost: 1240 }, { name: 'Avicole Atlas', time: '08h', cost: 480 }, { name: 'Minoterie Lazaar', time: '10h', cost: 480 }], // Thu
      5: [{ name: 'Boucherie Errazi', time: '09h', cost: 3840 }, { name: 'Fruits Premium', time: '11h', cost: 1240 }, { name: 'Marché Inezgane', time: '06h', cost: 1840 }, { name: 'NABC', time: '13h', cost: 2160 }, { name: 'Bakery El Ouafy', time: '07h', cost: 320 }], // Fri
      6: [{ name: 'Marché Central · Port', time: '06h', cost: 820 }, { name: 'Sidi Ali · Distributeur', time: '11h', cost: 1080 }], // Sat
    };
    return wkdayMap[dow] || [];
  }

  function computeNextDelivery() {
    if (realOrders()) return realOrders().next();
    const today = stockBusinessDateDate();
    for (let i = 1; i <= 7; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const sups = computeDeliveriesForDay(d.getDay());
      if (sups.length > 0) {
        const dayNames = [t('daySun'), t('dayMon'), t('dayTue'), t('dayWed'), t('dayThu'), t('dayFri'), t('daySat')];
        return {
          when: i === 1 ? `${t('ramTomorrow')} · ${sups[0].time}` : `${dayNames[d.getDay()]} · ${sups[0].time}`,
          supplier: sups[0].name,
          cost: sups[0].cost,
        };
      }
    }
    return { when: t('noDeliveryPlanned'), supplier: t('noDeliveryHint'), cost: null };
  }

  function openDayDetail(dow, dayName, iso) {
    if (realOrders()) return realOrders().day(iso);
    const sups = computeDeliveriesForDay(+dow);
    window.Kiwi.modal({
      title: t('mDayTitle', dayName),
      width: 560,
      body: sups.length === 0
        ? `<div style="padding:24px; text-align:center; color:var(--n-500);">${esc(t('calEmpty'))}</div>`
        : `
          <div class="st-md-list">
            ${sups.map(s => `
              <div class="st-md-list-row">
                <div><span class="n">${esc(s.name)}</span> <span class="d" style="margin-left:6px;">${esc(s.time)}</span></div>
                <div class="v">${esc(fmtMad(s.cost))}</div>
                <div class="status-ok" style="font-size:11px;">Confirmée</div>
              </div>
            `).join('')}
          </div>
        `,
      foot: `<button class="st-btn" data-dismiss-modal>${esc(t('mItClose'))}</button>`,
    });
  }

  return { renderOverview, renderKpiCards, renderAiCard, renderDeliveryStrip, computeDeliveriesForDay, computeNextDelivery, openDayDetail };
});
