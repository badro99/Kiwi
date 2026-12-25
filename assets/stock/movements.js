/* Stock movement journal. Reads only injected helpers and declared browser services. */
window.KiwiStockInternal.install('movements', (S) => {
  'use strict';
  const { esc, fmtMad, fmtUnit, lang, stOverlayRaw, stShowReal, svg, t, ctReason, ctUnit, ctWasteNote } = S;

  /* La fiche d'un article était en français dans les trois langues (25 déc. 2026). */
  const W = {
    fr: { opening: 'Solde initial', receipt: 'Réception', 'supplier-return': 'Retour fournisseur', sale: 'Vente', 'sale-reversal': 'Annulation de vente', 'production-input': 'Matière consommée', 'production-output': 'Production', 'transfer-out': 'Transfert sortant', 'transfer-in': 'Transfert entrant', loss: 'Perte', expiry: 'Périmé', gift: 'Offert', 'staff-meal': 'Consommation équipe', count: 'Écart de comptage', return: 'Retour client', manual: 'Ajustement manuel',
      move: 'Mouvement', actT: 'Activité enregistrée', inL: 'Entrées fournisseur', outL: 'Sorties enregistrées', movesL: 'Mouvements', built: 'Le stock affiché est reconstruit depuis le registre de mouvements.', none: 'Aucun mouvement n’a encore été enregistré pour cet article.',
      chance: 'Meilleur prix :', offer: (b, pb, a, pa) => `${b} propose ${pb} (${pa} chez ${a}).`, swap: 'Définir en fournisseur principal (dès la prochaine livraison)', histT: 'Historique des mouvements', histNone: 'Aucun mouvement enregistré.',
      lossT: 'Pertes et sorties exceptionnelles', lossN: (n) => `${n} déclaration${n > 1 ? 's' : ''}`, undo: 'Annuler', undoTip: 'Annuler cette perte', atTill: 'saisi à la caisse', atScan: 'créé au scan' },
    en: { opening: 'Opening balance', receipt: 'Delivery', 'supplier-return': 'Supplier return', sale: 'Sale', 'sale-reversal': 'Sale cancelled', 'production-input': 'Used in production', 'production-output': 'Production', 'transfer-out': 'Transfer out', 'transfer-in': 'Transfer in', loss: 'Loss', expiry: 'Expired', gift: 'On the house', 'staff-meal': 'Staff meal', count: 'Count difference', return: 'Customer return', manual: 'Manual adjustment',
      move: 'Movement', actT: 'Recorded activity', inL: 'Supplier deliveries', outL: 'Recorded outflows', movesL: 'Movements', built: 'The stock shown is worked out from the movement log.', none: 'No movement has been recorded for this item yet.',
      chance: 'Better price:', offer: (b, pb, a, pa) => `${b} offers ${pb} (${pa} at ${a}).`, swap: 'Make this the main supplier (from the next delivery)', histT: 'Movement history', histNone: 'No movement recorded.',
      lossT: 'Losses and exceptional outflows', lossN: (n) => `${n} report${n === 1 ? '' : 's'}`, undo: 'Cancel', undoTip: 'Cancel this loss', atTill: 'entered at the till', atScan: 'created by scanning' },
    ar: { opening: 'الرصيد الافتتاحي', receipt: 'استلام', 'supplier-return': 'إرجاع إلى المورّد', sale: 'بيع', 'sale-reversal': 'إلغاء بيع', 'production-input': 'مادة مستهلكة', 'production-output': 'إنتاج', 'transfer-out': 'تحويل صادر', 'transfer-in': 'تحويل وارد', loss: 'خسارة', expiry: 'منتهي الصلاحية', gift: 'ضيافة', 'staff-meal': 'وجبة الفريق', count: 'فرق الجرد', return: 'إرجاع من العميل', manual: 'تعديل يدوي',
      move: 'حركة', actT: 'الحركة المسجلة', inL: 'الوارد من الموردين', outL: 'الخارج المسجّل', movesL: 'عدد الحركات', built: 'المخزون المعروض محسوب من سجل الحركات.', none: 'لم تُسجَّل أي حركة لهذه السلعة بعد.',
      chance: 'سعر أفضل:', offer: (b, pb, a, pa) => `${b} يعرض ${pb} (مقابل ${pa} عند ${a}).`, swap: 'اجعله المورّد الرئيسي (ابتداءً من الاستلام القادم)', histT: 'سجل الحركات', histNone: 'لا توجد حركات مسجّلة.',
      lossT: 'الخسائر والخارج الاستثنائي', lossN: (n) => `عدد التصريحات: ${n}`, undo: 'إلغاء', undoTip: 'إلغاء هذه الخسارة', atTill: 'سُجّلت من الصندوق', atScan: 'أُنشئت عند المسح' },
  };
  const w = () => W[lang()] || W.fr;
  /* Les notes que Kiwi écrit lui-même : redites du motif, ou traduites ; celle du commerçant reste telle quelle. */
  const OWN = { 'Solde initial migré': '', 'Ajustement issu du comptage': '', 'Vente annulée': '', 'Mouvement saisi depuis la caisse': 'atTill', 'Stock initial · création au scan': 'atScan' };
  const noteOf = (r) => { const own = OWN[r.note]; return own == null ? ctWasteNote(r.note) || r.refId || '' : own ? w()[own] : /^sale/.test(r.reason) ? r.refId || '' : ''; };
  function movementLabel(reason) {
    return w()[reason] || reason || w().move;
  }

  function itemHistory(it) {
    try { return window.KiwiInventory?.history?.(it.id) || []; } catch (_) { return []; }
  }

  function renderRealItemMovementSummary(it) {
    const rows = itemHistory(it);
    const received = rows.filter(r => r.reason === 'receipt').reduce((n, r) => n + Math.max(0, +r.qty || 0), 0);
    const consumed = rows.filter(r => (+r.qty || 0) < 0).reduce((n, r) => n + Math.abs(+r.qty || 0), 0);
    return `
      <div class="st-md-col-t">${esc(w().actT)}</div>
      <div class="st-md-pair"><span class="l">${esc(w().inL)}</span><span class="v">${esc(fmtUnit(received, it.unit))}</span></div>
      <div class="st-md-pair"><span class="l">${esc(w().outL)}</span><span class="v">${esc(fmtUnit(consumed, it.unit))}</span></div>
      <div class="st-md-pair"><span class="l">${esc(w().movesL)}</span><span class="v">${rows.length}</span></div>
      <div class="st-notice ${rows.length ? 'ok' : 'warn'}" style="margin-top:12px;">
        ${svg(rows.length ? 'checkCircle' : 'alertTriangle', 14)}
        <div>${esc(rows.length ? w().built : w().none)}</div>
      </div>`;
  }

  function renderRealItemHistory(it) {
    const raw = stOverlayRaw();
    const sub = (raw.subcategories || []).find(s => s.id === it.id);
    const cards = sub && Array.isArray(sub.suppliers) ? sub.suppliers : [];
    let advisoryHtml = '';
    if (cards.length >= 2) {
      const c1 = cards[0];
      const c2 = cards[1];
      if (c2.defaultPrice != null && c1.defaultPrice != null && c2.defaultPrice < c1.defaultPrice) {
        advisoryHtml = `
          <div class="st-notice info" style="margin:10px 0; display:flex; align-items:flex-start; gap:8px;">
            ${svg('info', 16)}
            <div style="flex:1;">
              <div><b>${esc(w().chance)}</b> ${esc(w().offer(c2.supplierName, `${fmtMad(c2.defaultPrice)} / ${ctUnit(sub.unit)}`, c1.supplierName, `${fmtMad(c1.defaultPrice)} / ${ctUnit(sub.unit)}`))}</div>
              <button class="st-btn small" type="button" data-stock-swap-ranks data-item-id="${esc(it.id)}" style="margin-top:6px;">
                ${esc(w().swap)}
              </button>
            </div>
          </div>
        `;
      }
    }
    const rows = itemHistory(it).slice(0, 12);
    return `
      ${advisoryHtml}
      <div class="st-md-section">
        <div class="st-md-section-t">${esc(t('mItSuppliersT'))}</div>
        <div class="st-md-list">
          ${cards.length ? cards.map(c => `
            <div class="st-md-list-row">
              <div>
                <span class="n">${esc(c.supplierName)}</span>
                <span class="${c.rank === 1 ? 'status-ok' : 'status-warn'}" style="margin-inline-start:8px; font-size:11px; padding:2px 6px; border-radius:4px;">
                  ${c.rank === 1 ? esc(t('supRankPrincipal')) : `${esc(t('supRankBackup'))} ${c.rank - 1}`}
                </span>
              </div>
              <div class="v">${c.defaultPrice != null ? `${esc(fmtMad(c.defaultPrice))} / ${esc(ctUnit(sub?.unit || it.unit || 'unité'))}` : '·'}</div>
            </div>`).join('') : `<div style="padding:9px 4px; font-size:12.5px; color:var(--n-500);">${esc(t('mItNoSuppliers'))}</div>`}
        </div>
        <button data-activation=write class="st-btn small" type="button" data-stock-add-backup-supplier data-item-id="${esc(it.id)}" style="margin-top:8px;">
          ${svg('plus', 12)}<span>${esc(t('mItAddBackupSup'))}</span>
        </button>
      </div>
      <div class="st-md-section">
        <div class="st-md-section-t" data-st-mv-history>${esc(w().histT)}</div>
        <div class="st-md-list">
          ${rows.length ? rows.map(r => `
            <div class="st-md-list-row">
              <div><span class="n">${esc(movementLabel(r.reason))}</span><span class="d" style="margin-inline-start:6px;">${esc(noteOf(r))}</span></div>
              <div class="v" style="color:${(+r.qty || 0) >= 0 ? 'var(--atlas)' : 'var(--danger)'};">${(+r.qty || 0) > 0 ? '+' : ''}${esc(fmtUnit(+r.qty || 0, it.unit))}</div>
              <div class="d">${esc(new Date(r.occurredTs || Date.now()).toLocaleDateString(lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-MA'))}</div>
            </div>`).join('') : `<div style="padding:12px 4px; font-size:12.5px; color:var(--n-500);">${esc(w().histNone)}</div>`}
        </div>
      </div>
      ${(function(){
        const wasteMoves = rows.filter(r => r && (r.refType === 'waste' || ['loss', 'expiry', 'gift', 'staff-meal'].includes(r.reason)));
        if (!wasteMoves.length) return '';
        return `
          <div class="st-md-section" style="margin-top:16px;">
            <div class="st-md-section-t" style="display:flex;justify-content:space-between;align-items:center;">
              <span>${esc(w().lossT)}</span>
              <span style="font-size:11.5px;color:#b91c1c;font-weight:600;">${esc(w().lossN(wasteMoves.length))}</span>
            </div>
            <div class="st-md-list">
              ${wasteMoves.map(r => {
                const loc = lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-FR', d = new Date(r.occurredTs || Date.now());
                const dateStr = d.toLocaleDateString(loc) + ' ' + d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
                const reasonLabel = ctReason((r.meta && r.meta.wasteReason) || r.reason);
                const isReversal = !!r.reversalOf;
                return `
                  <div class="st-md-list-row" style="${isReversal ? 'opacity:0.5;' : ''}">
                    <div>
                      <span class="n" style="color:#b91c1c;">${esc(reasonLabel)}</span>
                      <span class="d" style="margin-inline-start:6px;">${esc(r.actor || '·')} ${r.note && noteOf(r) ? `· ${esc(noteOf(r))}` : ''}</span>
                    </div>
                    <div class="v" style="color:#b91c1c;font-weight:600;">−${esc(fmtUnit(Math.abs(+r.qty || 0), it.unit))}</div>
                    <div class="d" style="display:flex;align-items:center;gap:6px;">
                      <span>${dateStr}</span>
                      ${stShowReal() && !isReversal ? `
                        <button class="st-btn small" type="button" data-action="stock-cancel-waste" data-movement-id="${esc(r.id)}" title="${esc(w().undoTip)}" style="color:#b91c1c;padding:1px 6px;font-size:11px;">
                          ${esc(w().undo)}
                        </button>
                      ` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      })()}`;
  }

  return { movementLabel, itemHistory, renderRealItemMovementSummary, renderRealItemHistory };
});
