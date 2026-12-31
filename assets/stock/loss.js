/* Stock · loss. Fonctions privées, installées au premier usage. */
window.KiwiStockInternal.install('loss', (S) => {
  'use strict';
  const { cancelledLosses, ct, ctMad, ctNum, ctReason, ctUnit, ctWasteNote, ctWhen, ctWho, esc, getInv, kit, lossReasons, stShowReal, subViews } = S;

  /* Heure civile du magasin, ni UTC ni l'horloge de l'appareil : un gérant à l'étranger lit dans l'export l'heure de ses écrans. */
  const civilStamp = (ts, dateOnly) => {
    const R = window.KiwiDayReport;
    let p;
    try { p = R.civilParts(ts, R.timezone()); } catch (_) { const iso = new Date(ts).toISOString(); p = { year: iso.slice(0, 4), month: iso.slice(5, 7), day: iso.slice(8, 10), hour: iso.slice(11, 13), minute: iso.slice(14, 16), second: iso.slice(17, 19) }; }
    return p.year + '-' + p.month + '-' + p.day + (dateOnly ? '' : ' ' + p.hour + ':' + p.minute + ':' + p.second);
  };

  function getWasteMovements() {
    const I = window.KiwiInventory;
    if (!I || !I.history) return [];
    const all = I.history() || [];
    let wasteRows = all.filter(r => r && (r.refType === 'waste' || ['loss', 'expiry', 'gift', 'staff-meal'].includes(r.reason)));
    
    // Apply date range filter
    const now = Date.now();
    const dayStart = (window.KiwiDayReport && window.KiwiDayReport.dayBounds)
      ? window.KiwiDayReport.dayBounds(window.KiwiDayReport.businessDay(now)).from
      : new Date().setHours(5, 0, 0, 0);
    
    if (S.stWasteDateRange === 'aujourdhui') {
      wasteRows = wasteRows.filter(r => (+r.occurredTs || 0) >= dayStart);
    } else if (S.stWasteDateRange === '7j') {
      wasteRows = wasteRows.filter(r => (+r.occurredTs || 0) >= now - 7 * 864e5);
    } else if (S.stWasteDateRange === '30j') {
      wasteRows = wasteRows.filter(r => (+r.occurredTs || 0) >= now - 30 * 864e5);
    }
    
    // Reason filter
    if (S.stWasteFilterReason !== 'all') {
      wasteRows = wasteRows.filter(r => {
        const fine = r.meta && r.meta.wasteReason;
        if (fine === S.stWasteFilterReason) return true;
        if (S.stWasteFilterReason === 'expiry' && r.reason === 'expiry') return true;
        if (S.stWasteFilterReason === 'gift' && r.reason === 'gift') return true;
        if (S.stWasteFilterReason === 'staff-meal' && r.reason === 'staff-meal') return true;
        if (S.stWasteFilterReason === 'loss' && r.reason === 'loss') return true;
        return false;
      });
    }

    // Search filter
    if (S.stWasteSearch) {
      const fold = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').toLowerCase(), q = fold(S.stWasteSearch);
      wasteRows = wasteRows.filter(r => {
        const it = getInv().find(x => x.id === r.itemId);
        const name = fold(it ? it.name : r.itemId);
        const actor = fold(`${r.actor || ''} ${ctWho(r.actor || '')}`);
        const note = fold(`${r.note || ''} ${ctWasteNote(r.note || '')}`);
        return name.includes(q) || actor.includes(q) || note.includes(q);
      });
    }

    return wasteRows;
  }

  function renderWasteJournal() {
    const rows = getWasteMovements();
    const inv = getInv();
    /* Une perte annulée n'est plus une perte : ni elle ni son contre-mouvement
       ne comptent (les deux s'ajoutaient, annuler doublait la valeur perdue). */
    const undone = cancelledLosses();
    const kept = rows.filter(r => +r.qty < 0 && !undone.has(r.id));
    /* Le motif qui coûte le plus : additionner des kilos, des litres et des pièces ne disait rien. */
    const byReason = new Map();
    const totalVal = kept.reduce((acc, r) => {
      const it = inv.find(x => x.id === r.itemId);
      const cost = r.unitCost != null ? r.unitCost : (it ? it.costPerUnit : 0);
      const val = Math.abs(+r.qty || 0) * cost, why = ctReason((r.meta && r.meta.wasteReason) || r.reason);
      byReason.set(why, (byReason.get(why) || 0) + val);
      return acc + val;
    }, 0);
    const top = [...byReason].sort((a, b) => b[1] - a[1])[0];

    const K = kit();
    const when = (ts) => { const w = ctWhen(ts); return w.date + ' ' + w.time; };
    return `
      <div data-zone="toolbar">
        ${subViews()}
        ${K.lens('stock-waste-range', 'range', [['aujourdhui', ct('rangeToday')], ['7j', ct('range7')], ['30j', ct('range30')], ['tout', ct('rangeAll')]], S.stWasteDateRange, ct('thDate'))}
        ${K.lens('stock-waste-reason', 'reason', [['all', ct('reasonAll')], ...lossReasons()], S.stWasteFilterReason, ct('thReason'))}
        ${K.search('data-stock-waste-search', S.stWasteSearch, ct('wasteSearchPh'))}
      </div>
      ${K.figures([
        [ct('kpiLostValue'), K.amount(ctMad(totalVal)), esc(ct('kpiLostRecords', kept.length)), { warn: totalVal > 0 }],
        [ct('kpiLostWhy'), top ? esc(top[0]) : '·', top ? ctMad(top[1]) : esc(ct('kpiLostWhyNone'))],
      ])}
      <div data-zone="content">${!rows.length ? K.empty('delete', ct('wasteEmpty')) : `<section class="kpg-card"><table class="st-table kpg-rows">
        <thead><tr><th>${esc(ct('thDate'))}</th><th>${esc(ct('thItem'))}</th><th class="n">${esc(ct('thQty'))}</th><th>${esc(ct('thUnit'))}</th><th>${esc(ct('thReason'))}</th><th class="n">${esc(ct('thValueMad'))}</th><th>${esc(ct('thEmployee'))}</th><th>${esc(ct('thNote'))}</th><th class="n">${esc(ct('thActions'))}</th></tr></thead>
        <tbody>${rows.map(r => {
          const it = inv.find(x => x.id === r.itemId) || { name: r.itemId, unit: 'unité', costPerUnit: r.unitCost || 0 };
          const cost = r.unitCost != null ? r.unitCost : (it.costPerUnit || 0);
          const valMAD = Math.abs(+r.qty || 0) * cost;
          const isReversal = !!r.reversalOf;
          const reasonLabel = ctReason((r.meta && r.meta.wasteReason) || r.reason, isReversal);
          const note = ctWasteNote(r.note || '');
          const who = ctWho(r.actor || (r.meta && r.meta.actor) || '');
          const cancelled = undone.has(r.id);
          const undo = stShowReal() && !isReversal && !cancelled;
          return `<tr>
            <td class="s">${esc(when(r.occurredTs))}</td>
            <td><b>${esc(it.name)}</b>${r.meta?.variant ? `<small>${esc(r.meta.variant)}</small>` : ''}${r.meta?.lotId ? `<small>${esc(ct('lot', r.meta.lotId))}</small>` : ''}</td>
            <td class="n" data-l="${esc(ct('thQty'))}">${+r.qty < 0 ? '−' : '+'}${ctNum(Math.abs(+r.qty || 0))}</td>
            <td class="s">${esc(ctUnit(it.unit))}</td>
            <td>${K.badge(isReversal ? 'neutral' : 'warn', reasonLabel)}</td>
            <td class="n k">${ctMad(valMAD)}</td>
            <td class="s${who ? '' : ' z'}">${esc(who)}</td>
            <td class="s st-clip${note ? '' : ' z'}" title="${esc(note)}">${esc(note)}</td>
            <td class="n${undo || cancelled ? '' : ' z'}">${cancelled ? K.badge('neutral', ct('lossCancelled')) : undo ? `<button class="kb sm" type="button" data-action="stock-cancel-waste" data-movement-id="${esc(r.id)}" title="${esc(ct('cancelLossTitle'))}">${esc(ct('cancel'))}</button>` : ''}</td>
          </tr>`;
        }).join('')}</tbody>
      </table><p class="st-foot">${ct('wasteFoot', kept.length, ctMad(totalVal))}</p></section>`}</div>`;
  }

  function exportWasteCsv() {
    const rows = getWasteMovements();
    const inv = getInv();
    function csvSafe(v) {
      let s = String(v == null ? '' : v);
      if (/^[\t\r ]*[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    }
    const header = ct('csvWaste');
    const lines = [header.join(';')];
    rows.forEach(r => {
      const it = inv.find(x => x.id === r.itemId) || { name: r.itemId, unit: 'unité', costPerUnit: r.unitCost || 0 };
      const cost = r.unitCost != null ? r.unitCost : (it.costPerUnit || 0);
      /* Une annulation sort en négatif : la somme de la colonne tombe juste. */
      const sign = r.reversalOf ? -1 : 1;
      const valMAD = sign * Math.abs(+r.qty || 0) * cost;
      const d = civilStamp(r.occurredTs);
      lines.push([
        d,
        csvSafe(it.name + (r.meta?.variant ? ' · ' + r.meta.variant : '')),
        sign * Math.abs(+r.qty || 0),
        csvSafe(ctUnit(it.unit)),
        csvSafe(ctReason((r.meta && r.meta.wasteReason) || r.reason, !!r.reversalOf)),
        valMAD.toFixed(2),
        csvSafe(ctWho(r.actor || '')),
        csvSafe(ctWasteNote(r.note || '')),
        r.id
      ].join(';'));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ct('csvWasteFile')}-${civilStamp(Date.now(), true)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
  }

  return { getWasteMovements, renderWasteJournal, exportWasteCsv };
});
