/* Stock · loss. Fonctions privées, installées au premier usage. */
window.KiwiStockInternal.install('loss', (S) => {
  'use strict';
  const { ct, ctMad, ctNum, ctReason, ctUnit, ctWasteNote, ctWhen, ctWho, esc, getInv, kit, render, stShowReal, stockLocationId, subViews, svg } = S;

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
      const q = S.stWasteSearch.toLowerCase();
      wasteRows = wasteRows.filter(r => {
        const it = getInv().find(x => x.id === r.itemId);
        const name = (it ? it.name : r.itemId).toLowerCase();
        const actor = `${r.actor || ''} ${ctWho(r.actor || '')}`.toLowerCase();
        const note = `${r.note || ''} ${ctWasteNote(r.note || '')}`.toLowerCase();
        return name.includes(q) || actor.includes(q) || note.includes(q);
      });
    }

    return wasteRows;
  }

  function renderWasteJournal() {
    const rows = getWasteMovements();
    const inv = getInv();
    const totalQty = rows.reduce((acc, r) => acc + Math.abs(+r.qty || 0), 0);
    const totalVal = rows.reduce((acc, r) => {
      const it = inv.find(x => x.id === r.itemId);
      const cost = r.unitCost != null ? r.unitCost : (it ? it.costPerUnit : 0);
      return acc + Math.abs(+r.qty || 0) * cost;
    }, 0);

    const K = kit();
    const when = (ts) => { const w = ctWhen(ts); return w.date + ' ' + w.time; };
    return `
      <div data-zone="toolbar">
        ${subViews()}
        ${K.lens('stock-waste-range', 'range', [['aujourdhui', ct('rangeToday')], ['7j', ct('range7')], ['30j', ct('range30')], ['tout', ct('rangeAll')]], S.stWasteDateRange, ct('thDate'))}
        ${K.lens('stock-waste-reason', 'reason', [['all', ct('reasonAll')], ['perime', ct('rsPerime')], ['casse', ct('rsCasse')], ['avarie', ct('rsAvarieShort')], ['offert', ct('rsOffert')], ['repas-equipe', ct('rsStaff')], ['vol', ct('rsVol')]], S.stWasteFilterReason, ct('thReason'))}
        ${K.search('data-stock-waste-search', S.stWasteSearch, ct('wasteSearchPh'))}
      </div>
      ${K.figures([
        [ct('kpiLostValue'), K.amount(ctMad(totalVal)), esc(ct('kpiLostRecords', rows.length)), { warn: totalVal > 0 }],
        [ct('kpiLostVolume'), ctNum(Math.round(totalQty * 10) / 10), esc(ct('kpiLostVolumeSub'))],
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
          const undo = stShowReal() && !isReversal;
          return `<tr>
            <td class="s">${esc(when(r.occurredTs))}</td>
            <td><b>${esc(it.name)}</b>${r.meta?.lotId ? `<small>${esc(ct('lot', r.meta.lotId))}</small>` : ''}</td>
            <td class="n" data-l="${esc(ct('thQty'))}">${+r.qty < 0 ? '−' : '+'}${ctNum(Math.abs(+r.qty || 0))}</td>
            <td class="s">${esc(ctUnit(it.unit))}</td>
            <td>${K.badge(isReversal ? 'neutral' : 'warn', reasonLabel)}</td>
            <td class="n k">${ctMad(valMAD)}</td>
            <td class="s${who ? '' : ' z'}">${esc(who)}</td>
            <td class="s st-clip${note ? '' : ' z'}" title="${esc(note)}">${esc(note)}</td>
            <td class="n${undo ? '' : ' z'}">${undo ? `<button class="kb sm" type="button" data-action="stock-cancel-waste" data-movement-id="${esc(r.id)}" title="${esc(ct('cancelLossTitle'))}">${esc(ct('cancel'))}</button>` : ''}</td>
          </tr>`;
        }).join('')}</tbody>
      </table><p class="st-foot">${ct('wasteFoot', rows.length, ctMad(totalVal))}</p></section>`}</div>`;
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
      const valMAD = Math.abs(+r.qty || 0) * cost;
      const d = civilStamp(r.occurredTs);
      lines.push([
        d,
        csvSafe(it.name),
        Math.abs(+r.qty || 0),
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

  function openDeclareWasteModal(prefill) {
    prefill = prefill || {};
    const items = getInv();
    const prefillId = prefill.itemId || (items[0] && items[0].id) || '';
    const prefillQty = prefill.qty != null ? prefill.qty : 1;
    const prefillReason = prefill.reason || 'perime';

    const itemOptions = items.map(it => `
      <option value="${esc(it.id)}"${it.id === prefillId ? ' selected' : ''}>
        ${esc(it.name)} (${ctNum(it.currentStock)} ${esc(ctUnit(it.unit || 'unité'))})
      </option>
    `).join('');

    const html = `
      <div class="st-modal-head">
        <div>
          <h3>${esc(ct('declareTitle'))}</h3>
          <p style="margin:2px 0 0;font-size:12.5px;color:var(--n-500);">${esc(ct('declareSub'))}</p>
        </div>
        <button class="st-modal-x" type="button" data-action="stock-modal-close">${svg('x', 18)}</button>
      </div>
      <form class="st-form" id="st-waste-declare-form" style="padding:16px 20px;">
        <div class="st-field" style="margin-bottom:12px;">
          <label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:var(--ink);">${esc(ct('declareItem'))}</label>
          <select class="st-select" id="st-wf-item" required style="width:100%;">
            ${itemOptions}
          </select>
        </div>
        <div style="display:flex;gap:10px;margin-bottom:12px;">
          <div class="st-field" style="flex:1;">
            <label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:var(--ink);">${esc(ct('declareQty'))}</label>
            <input class="st-input" id="st-wf-qty" type="number" step="any" min="0.001" value="${prefillQty}" required style="width:100%;" />
          </div>
          <div class="st-field" style="flex:1.5;">
            <label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:var(--ink);">${esc(ct('declareReason'))}</label>
            <select class="st-select" id="st-wf-reason" style="width:100%;">
              <option value="perime"${prefillReason === 'perime' || prefillReason === 'Péremption' || prefillReason === 'expiry' ? ' selected' : ''}>${esc(ct('optPerime'))}</option>
              <option value="casse"${prefillReason === 'casse' ? ' selected' : ''}>${esc(ct('optCasse'))}</option>
              <option value="avarie"${prefillReason === 'avarie' ? ' selected' : ''}>${esc(ct('optAvarie'))}</option>
              <option value="offert"${prefillReason === 'offert' ? ' selected' : ''}>${esc(ct('optOffert'))}</option>
              <option value="repas-equipe"${prefillReason === 'repas-equipe' ? ' selected' : ''}>${esc(ct('optStaff'))}</option>
              <option value="vol"${prefillReason === 'vol' ? ' selected' : ''}>${esc(ct('optVol'))}</option>
              <option value="autre"${prefillReason === 'autre' ? ' selected' : ''}>${esc(ct('optOther'))}</option>
            </select>
          </div>
        </div>
        <div class="st-field" style="margin-bottom:16px;">
          <label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;color:var(--ink);">${esc(ct('declareNote'))}</label>
          <input class="st-input" id="st-wf-note" type="text" placeholder="${esc(ct('declareNotePh'))}" style="width:100%;" />
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button class="st-btn secondary" type="button" data-action="stock-modal-close">${esc(ct('cancel'))}</button>
          <button data-activation=write class="st-btn primary" type="submit" style="background:#b91c1c;border-color:#991b1b;color:#fff;">
            ${svg('trash2', 14)}<span style="margin-left:4px;">${esc(ct('declareSave'))}</span>
          </button>
        </div>
      </form>
    `;

    openModal(html);

    const form = document.getElementById('st-waste-declare-form');
    if (form) {
      form.onsubmit = (e) => {
        e.preventDefault();
        const itemId = document.getElementById('st-wf-item')?.value;
        const qty = parseFloat(document.getElementById('st-wf-qty')?.value) || 0;
        const reason = document.getElementById('st-wf-reason')?.value || 'perime';
        const note = (document.getElementById('st-wf-note')?.value || '').trim();
        if (!itemId || !(qty > 0)) {
          window.Kiwi?.toast?.(ct('qtyInvalid'), { type: 'warn' });
          return;
        }
        if (window.KiwiInventory) {
          const it = items.find(x => x.id === itemId);
          const unitCost = it ? (it.costPerUnit || it.cost || null) : null;
          window.KiwiInventory.add({
            locationId: stockLocationId(),
            itemId,
            qty: -qty,
            /* « loss » : le motif que le serveur connaît. « waste » était refusé
               et bloquait la file de stock de l'appareil. */
            reason: 'loss',
            refType: 'waste',
            refId: 'waste-' + Date.now().toString(36),
            unitCost,
            note: note || `Déclaration perte · ${reason}`,
            meta: {
              wasteReason: reason,
              actor: 'Propriétaire',
              actorId: 'owner'
            }
          });
          window.KiwiInventory.sync();
          window.Kiwi?.toast?.(ct('lossSavedToast'), { type: 'success' });
          closeModal();
          if (S.stPageActive) render();
        }
      };
    }
  }

  return { getWasteMovements, renderWasteJournal, exportWasteCsv, openDeclareWasteModal };
});
