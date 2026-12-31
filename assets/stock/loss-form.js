/* Stock · déclarer une perte, l'annuler. Fonctions privées, installées au premier usage.
 *
 * 24 déc. 2026. « Déclarer une perte » n'ouvrait plus rien depuis le 22 août :
 * la fenêtre appelait openModal(), que rien ne définit. Et dans une boutique la
 * perte n'aurait touché que le registre, jamais la taille : le produit restait
 * en vente. Ici la fenêtre passe par Kiwi.modal, comme les autres fenêtres du
 * stock, et chaque métier écrit là où son stock vit : le registre pour un
 * restaurant, la taille ET le registre pour une boutique (KiwiMaisonStock). */
window.KiwiStockInternal.install('lossForm', (S) => {
  'use strict';
  const { ct, ctNum, ctReason, ctUnit, currentStockFor, esc, getInv, isRetailStock, lang, moveStock, render, retailCatalog, stDemoNote, stockLocationId, stShowReal, svg } = S;

  const COPY = {
    fr: {
      title: 'Déclarer une perte', sub: 'Le stock baisse tout de suite. La perte reste dans le journal.', item: 'Article', qty: 'Quantité perdue', reason: 'Motif', note: 'Note',
      notePh: 'Ex. : bocal tombé à la mise en rayon', notePhRetail: 'Ex. : fermeture cassée', save: 'Enregistrer la perte', saved: 'Perte enregistrée et déduite du stock',
      find: 'Nom de l’article', findRetail: 'Nom ou code-barres', none: 'Aucun article ne correspond.', empty: 'Aucun article en stock pour l’instant.',
      change: 'Changer', left: (q) => q + ' en stock', size: 'Taille ou couleur', less: 'Moins', more: 'Plus', optional: 'facultatif',
      after: (a, b) => 'Stock : ' + a + ' → ' + b, under: 'C’est plus que le stock affiché. La perte s’enregistre quand même.',
      pickItem: 'Choisissez l’article.', pickSize: 'Choisissez la taille ou la couleur.', pickReason: 'Choisissez le motif.',
      whole: 'Indiquez un nombre entier, au moins 1.', amount: 'Indiquez une quantité.',
      noSize: 'Ce produit n’a pas encore de taille. Ajoutez-en une depuis sa fiche.', failed: 'La perte n’a pas pu être enregistrée. Réessayez.',
    },
    en: {
      title: 'Record a loss', sub: 'Stock goes down at once. The loss stays in the journal.', item: 'Item', qty: 'Quantity lost', reason: 'Reason', note: 'Note',
      notePh: 'E.g. jar dropped while shelving', notePhRetail: 'E.g. broken zip', save: 'Record the loss', saved: 'Loss recorded and deducted from stock',
      find: 'Item name', findRetail: 'Name or barcode', none: 'No item matches.', empty: 'No item in stock yet.',
      change: 'Change', left: (q) => q + ' in stock', size: 'Size or colour', less: 'Less', more: 'More', optional: 'optional',
      after: (a, b) => 'Stock: ' + a + ' → ' + b, under: 'That is more than the stock shown. The loss is still recorded.',
      pickItem: 'Choose the item.', pickSize: 'Choose the size or colour.', pickReason: 'Choose the reason.',
      whole: 'Enter a whole number, at least 1.', amount: 'Enter a quantity.',
      noSize: 'This product has no size yet. Add one from its sheet.', failed: 'The loss could not be recorded. Try again.',
    },
    ar: {
      title: 'تسجيل خسارة', sub: 'ينقص المخزون فورًا، وتبقى الخسارة في السجل.', item: 'المنتج', qty: 'الكمية المفقودة', reason: 'السبب', note: 'ملاحظة',
      notePh: 'مثال: برطمان سقط أثناء الترتيب', notePhRetail: 'مثال: سحّاب مكسور', save: 'تسجيل الخسارة', saved: 'سُجّلت الخسارة وخُصمت من المخزون',
      find: 'اسم المنتج', findRetail: 'الاسم أو الباركود', none: 'لا يوجد منتج بهذا الاسم.', empty: 'لا يوجد أي منتج في المخزون بعد.',
      change: 'تغيير', left: (q) => q + ' في المخزون', size: 'المقاس أو اللون', less: 'أقل', more: 'أكثر', optional: 'اختياري',
      after: (a, b) => 'المخزون: من ' + a + ' إلى ' + b, under: 'هذا أكثر من المخزون الظاهر. تُسجَّل الخسارة على كل حال.',
      pickItem: 'اختر المنتج.', pickSize: 'اختر المقاس أو اللون.', pickReason: 'اختر السبب.',
      whole: 'أدخل عددا صحيحا، 1 على الأقل.', amount: 'أدخل الكمية.',
      noSize: 'ليس لهذا المنتج أي مقاس بعد. أضف مقاسا من بطاقته.', failed: 'تعذّر تسجيل الخسارة. أعد المحاولة.',
    },
  };
  const c = () => COPY[lang()] || COPY.fr;

  /* Le motif lu à l'écran, celui du registre (liste fermée du serveur,
   * functions/api/inventory/movements.js) et le type de sortie d'une boutique. */
  const REASONS = {
    perime: { ledger: 'expiry', type: 'perte' },
    casse: { ledger: 'loss', type: 'casse' },
    avarie: { ledger: 'loss', type: 'perte' },
    offert: { ledger: 'gift', type: 'echantillon' },
    'repas-equipe': { ledger: 'staff-meal', type: 'usage-interne' },
    vol: { ledger: 'loss', type: 'perte' },
    autre: { ledger: 'loss', type: 'perte' },
  };
  const reasonsFor = (retail) => (retail ? ['casse', 'vol', 'offert', 'autre'] : ['perime', 'casse', 'avarie', 'offert', 'repas-equipe', 'vol', 'autre']);
  const reasonOf = (r) => ({ expiry: 'perime', 'Péremption': 'perime', 'staff-meal': 'repas-equipe', gift: 'offert' }[r] || r || '');

  const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe');
  const signed = (n) => (n < 0 ? '−' : '') + ctNum(Math.abs(n));
  const round = (n) => Math.round(n * 1000) / 1000;
  const typed = (n) => (lang() === 'en' ? String(n) : String(n).replace('.', ','));
  /* « 1,5 », « 1.5 » et les chiffres arabes disent la même quantité. */
  const readQty = (s) => {
    const v = String(s == null ? '' : s).replace(/\s/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,٫]/, '.');
    return /^\d*\.?\d+$|^\d+\.$/.test(v) ? round(parseFloat(v)) : NaN;
  };

  const sizeLabel = (v) => (window.KiwiMaisonStock && window.KiwiMaisonStock.variantLabel(v)) || v.size || c().size;

  function openDeclareWasteModal(prefill) {
    const K = window.Kiwi;
    if (!K || typeof K.modal !== 'function') return null;
    prefill = prefill || {};
    const retail = isRetailStock() && !!retailCatalog();
    const items = getInv();
    const sizesOf = (it) => (retail && it ? retailCatalog().listVariants(it.id) || [] : []);
    const pick = { item: items.find((x) => x.id === prefill.itemId) || null, size: '', reason: '' };
    const wanted = reasonOf(prefill.reason);
    if (reasonsFor(retail).includes(wanted)) pick.reason = wanted;

    const field = (label, inner, key, extra) => `<div class="st-mb-field st-lf-f" data-lf-wrap="${key}"${extra || ''}><span class="st-mb-label" id="st-lf-l-${key}">${label}</span>${inner}<span class="st-lf-err" data-lf-err="${key}" role="alert" hidden></span></div>`;
    const fields = () => `<div class="st-lf" data-lf>
        ${field(esc(c().item), '<div data-lf-item></div>', 'item')}
        ${retail ? field(esc(c().size), '<div class="st-lf-chips" role="radiogroup" aria-labelledby="st-lf-l-size" data-lf-sizes></div>', 'size', ' hidden') : ''}
        ${field(esc(c().qty), `<div class="st-lf-qty">
          <button type="button" class="st-lf-step" data-lf-step="-1" aria-label="${esc(c().less)}">${svg('minus', 18)}</button>
          <input class="st-mb-input" data-lf-qty inputmode="${retail ? 'numeric' : 'decimal'}" autocomplete="off" aria-labelledby="st-lf-l-qty" value="${typed(prefill.qty > 0 ? round(+prefill.qty) : 1)}" />
          <button type="button" class="st-lf-step" data-lf-step="1" aria-label="${esc(c().more)}">${svg('plus', 18)}</button>
          <span class="st-lf-unit" data-lf-unit></span><span class="st-lf-after" data-lf-after aria-live="polite"></span></div>`, 'qty')}
        ${field(esc(c().reason), `<div class="st-lf-chips" role="radiogroup" aria-labelledby="st-lf-l-reason">${reasonsFor(retail).map((r) => `<label class="st-lf-chip"><input type="radio" name="st-lf-reason" value="${r}"${r === pick.reason ? ' checked' : ''} /><span>${esc(ctReason(r))}</span></label>`).join('')}</div>`, 'reason')}
        ${field(esc(c().note) + ` <i>${esc(c().optional)}</i>`, `<input class="st-mb-input" data-lf-note maxlength="200" autocomplete="off" aria-labelledby="st-lf-l-note" placeholder="${esc(retail ? c().notePhRetail : c().notePh)}" />`, 'note')}
        <p class="st-lf-err" data-lf-err="save" role="alert" hidden></p></div>`;
    const buttons = () => `<button class="st-btn" type="button" data-dismiss>${esc(ct('cancel'))}</button><button data-activation=write class="st-btn primary" type="button" data-lf-save${items.length ? '' : ' disabled'}>${esc(c().save)}</button>`;
    const m = K.modal({
      title: c().title,
      desc: esc(c().sub),
      width: 560,
      body: fields(),
      foot: buttons(),
    });
    const root = m && m.el;
    if (!root) return m || null;
    const q = (s) => root.querySelector(s);
    const err = (key, msg) => {
      const e = q(`[data-lf-err="${key}"]`), w = q(`[data-lf-wrap="${key}"]`);
      if (e) { e.textContent = msg || ''; e.hidden = !msg; }
      if (w) w.classList.toggle('is-bad', !!msg);
    };
    const sizes = () => sizesOf(pick.item);
    const size = () => sizes().find((v) => v.id === pick.size) || null;
    const stockNow = () => {
      if (!pick.item) return null;
      if (!retail) return round(+currentStockFor(pick.item) || 0);
      const v = size();
      return v ? +(v.ledgerStock == null ? v.stock : v.ledgerStock) || 0 : null;
    };
    const unit = () => (pick.item && !retail ? ' ' + ctUnit(pick.item.unit || 'unité') : '');
    const qty = () => readQty(q('[data-lf-qty]').value);
    const stockLine = (it) => {
      const n = retail ? sizesOf(it).reduce((s, v) => s + (+(v.ledgerStock == null ? v.stock : v.ledgerStock) || 0), 0) : round(+currentStockFor(it) || 0);
      return c().left(signed(n) + (retail ? '' : ' ' + ctUnit(it.unit || 'unité', n)));
    };

    function paintAfter() {
      const out = q('[data-lf-after]'), before = stockNow(), n = qty();
      q('[data-lf-unit]').textContent = unit().trim();
      const known = before != null && n > 0, after = known ? round(before - n) : 0;
      out.textContent = known ? c().after(signed(before), signed(after)) : '';
      out.classList.toggle('is-under', known && after < 0);
      if (known && after < 0) out.insertAdjacentHTML('beforeend', `<small>${esc(c().under)}</small>`);
    }
    function paintSizes() {
      const w = q('[data-lf-wrap="size"]');
      if (!w) return;
      const list = sizes();
      if (list.length === 1) pick.size = list[0].id;
      w.hidden = !pick.item || list.length < 2;
      q('[data-lf-sizes]').innerHTML = list.map((v) => `<label class="st-lf-chip"><input type="radio" name="st-lf-size" value="${esc(v.id)}"${v.id === pick.size ? ' checked' : ''} /><span>${esc(sizeLabel(v))}<b>${signed(+(v.ledgerStock == null ? v.stock : v.ledgerStock) || 0)}</b></span></label>`).join('');
      err('item', pick.item && retail && !list.length ? c().noSize : '');
    }
    function results(text) {
      const words = fold(text).split(/\s+/).filter(Boolean);
      return items.filter((it) => { const name = fold(it.name); return words.every((w) => name.includes(w)); }).slice(0, 6);
    }
    function paintResults() {
      const list = results(q('[data-lf-find]').value);
      q('[data-lf-list]').innerHTML = list.length
        ? list.map((it) => `<button type="button" class="st-lf-hit" data-lf-id="${esc(it.id)}"><b>${esc(it.name)}</b><span>${esc(stockLine(it))}</span></button>`).join('')
        : `<p class="st-lf-none">${esc(items.length ? c().none : c().empty)}</p>`;
    }
    function paintItem() {
      const box = q('[data-lf-item]');
      if (pick.item) {
        box.innerHTML = `<div class="st-lf-item"><b>${esc(pick.item.name)}</b><span>${esc(stockLine(pick.item))}</span><button type="button" class="st-btn" data-lf-change>${esc(c().change)}</button></div>`;
      } else {
        box.innerHTML = `<input class="st-mb-input st-lf-find" data-lf-find data-autofocus type="search" autocomplete="off" aria-labelledby="st-lf-l-item" placeholder="${esc(retail ? c().findRetail : c().find)}" /><div class="st-lf-list" data-lf-list></div>`;
        paintResults();
      }
      paintSizes(); paintAfter();
    }
    function choose(item, sizeId) {
      pick.item = item || null; pick.size = sizeId || '';
      err('item', ''); err('size', ''); err('qty', '');
      paintItem();
      const next = pick.item ? (retail && !pick.size ? q('[name="st-lf-size"]') : q('[data-lf-qty]')) : q('[data-lf-find]');
      if (next) { next.focus(); if (next.select && next.type !== 'radio') next.select(); }
    }

    function save() {
      err('save', '');
      const list = sizes(), n = qty(), whole = retail ? Number.isInteger(n) : true;
      const bad = [
        ['item', pick.item ? (retail && !list.length ? c().noSize : '') : c().pickItem],
        ['size', pick.item && retail && list.length > 1 && !size() ? c().pickSize : ''],
        ['qty', n > 0 && whole ? '' : retail ? c().whole : c().amount],
        ['reason', pick.reason ? '' : c().pickReason],
      ];
      bad.forEach(([k, msg]) => err(k, msg));
      const first = bad.find(([, msg]) => msg);
      if (first) {
        const f = q(`[data-lf-wrap="${first[0]}"] input, [data-lf-wrap="${first[0]}"] button`);
        if (f) f.focus();
        return;
      }
      const before = stockNow(), why = REASONS[pick.reason];
      const note = q('[data-lf-note]').value.trim() || 'Déclaration perte · ' + pick.reason;
      if (!write(pick.item, size(), n, why, note)) { err('save', c().failed); return; }
      m.close();
      const name = pick.item.name + (retail && list.length > 1 ? ' · ' + sizeLabel(size()) : '');
      K.toast(c().saved + stDemoNote(), { type: 'success', desc: name + ' · ' + c().after(signed(before), signed(round(before - n))) + unit() });
      if (S.stPageActive) render();
    }
    function write(item, v, n, why, note) {
      const M = window.KiwiMaisonStock, I = window.KiwiInventory;
      if (retail) {
        if (!M || !v) return false;
        return !!M.recordOnce(M.isMaison() ? 'maison' : 'boutique', {
          productId: item.id, variantId: v.id, type: why.type, qty: n, negative: true, source: 'dashboard',
          refType: 'waste', wasteReason: pick.reason, note, actor: stShowReal() ? 'Propriétaire' : '',
        }).ok;
      }
      const meta = { wasteReason: pick.reason, actor: 'Propriétaire', actorId: 'owner' }, ref = 'waste-' + Date.now().toString(36);
      if (!stShowReal()) { moveStock(item, -n, why.ledger, 'waste', ref, note, null, meta); return true; }
      const row = I && I.add({
        locationId: stockLocationId(), itemId: item.id, qty: -n, reason: why.ledger, refType: 'waste', refId: ref,
        unitCost: item.costPerUnit || item.cost || null, note, meta,
      });
      if (row) I.sync();
      return !!row;
    }

    root.addEventListener('click', (e) => {
      const hit = e.target.closest('[data-lf-id]'), step = e.target.closest('[data-lf-step]');
      if (hit) return choose(items.find((x) => String(x.id) === hit.dataset.lfId));
      if (e.target.closest('[data-lf-change]')) return choose(null);
      if (step) {
        const by = retail || !['kg', 'l', 'litre'].includes(fold(pick.item && pick.item.unit)) ? 1 : 0.5;
        const n = qty(), next = round((n > 0 ? n : 0) + by * +step.dataset.lfStep);
        q('[data-lf-qty]').value = typed(next > 0 ? next : n > 0 ? n : by);
        err('qty', ''); paintAfter();
        return undefined;
      }
      if (e.target.closest('[data-lf-save]')) save();
      return undefined;
    });
    /* Le premier toucher prend le nombre entier : « 1,5 » remplace le 1, sinon on lisait 11,5. */
    let fresh = false;
    root.addEventListener('focusin', (e) => { fresh = e.target.matches('[data-lf-qty]'); });
    root.addEventListener('mouseup', (e) => { if (fresh && e.target.matches('[data-lf-qty]')) { fresh = false; setTimeout(() => e.target.select(), 0); } });
    root.addEventListener('input', (e) => {
      if (e.target.matches('[data-lf-find]')) { err('item', ''); paintResults(); }
      if (e.target.matches('[data-lf-qty]')) { err('qty', ''); paintAfter(); }
    });
    root.addEventListener('change', (e) => {
      if (e.target.name === 'st-lf-size') { pick.size = e.target.value; err('size', ''); paintAfter(); }
      if (e.target.name === 'st-lf-reason') { pick.reason = e.target.value; err('reason', ''); }
    });
    /* Entrée : dans la recherche, prend le code-barres ou le premier article ;
       ailleurs, enregistre. La douchette finit par Entrée. */
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.matches('input')) return;
      e.preventDefault();
      if (!e.target.matches('[data-lf-find]')) { save(); return; }
      const text = e.target.value.trim();
      const scan = retail && text && retailCatalog().findByBarcode ? retailCatalog().findByBarcode(text) : null;
      const item = scan && scan.product ? items.find((x) => x.id === scan.product.id) : text ? results(text)[0] : null;
      if (item) choose(item, scan && scan.variant ? scan.variant.id : '');
    });
    paintItem();
    return m;
  }

  /* Une perte déjà annulée ne se rend pas deux fois. */
  function cancelledLosses() {
    const I = window.KiwiInventory;
    return new Set(((I && I.history && I.history()) || []).map((r) => r && r.reversalOf).filter(Boolean));
  }

  /* Annuler : le registre reçoit le mouvement inverse. Dans une boutique, la
   * pièce retourne aussi à sa taille : avant le 24 déc. 2026, seul le registre
   * bougeait, et « Perte annulée » laissait le produit hors de la vente. */
  function giveBack(row) {
    const M = window.KiwiMaisonStock, C = retailCatalog(), note = `Annulation perte ${row.refId || row.id}`;
    const v = C && row.variantId ? (C.listVariants(row.itemId) || []).find((x) => x.id === row.variantId) : null;
    if (M && v) {
      return M.recordOnce(row.meta && row.meta.module === 'boutique' ? 'boutique' : 'maison', {
        productId: row.itemId, variantId: v.id, type: 'correction-in', qty: Math.abs(+row.qty || 0), negative: true, source: 'dashboard',
        refType: 'waste', reversalOf: row.id, note, actor: 'Propriétaire',
      }).ok;
    }
    return !!window.KiwiInventory.reverse(row, 'manual', note);
  }

  function cancelWasteMovement(movementId) {
    if (!movementId || !window.KiwiInventory) return;
    const history = window.KiwiInventory.history() || [];
    const m = history.find(r => r.id === movementId);
    if (!m) { window.Kiwi?.toast?.(ct('moveNotFound'), { type: 'warn' }); return; }
    /* La question passe par la fenêtre partagée (Kiwi.modal), comme l'achat et
       la réception : traduite, focus dedans puis rendu au bouton d'origine,
       Échap, la croix ou le fond ferment sans rien écrire. Le focus part sur
       « Garder la perte » : le choix sûr est celui par défaut. Plus de boîte
       native (confirm). Sans Kiwi.modal, rien n'est écrit. */
    const K = window.Kiwi;
    if (!K || typeof K.modal !== 'function') return;
    const md = K.modal({
      title: ct('cancelLossTitle'),
      width: 480,
      body: `<p style="margin:0; color:var(--n-700); line-height:1.55;">${esc(ct('cancelLossConfirm', ctNum(Math.abs(m.qty))))}</p>`,
      foot: `<button class="st-btn" type="button" data-dismiss data-autofocus data-stock-loss-keep>${esc(ct('keepLoss'))}</button><button class="st-btn primary" type="button" data-stock-loss-reverse>${esc(ct('cancelLossTitle'))}</button>`,
    });
    md?.el?.querySelector('[data-stock-loss-reverse]')?.addEventListener('click', () => {
      md.close();
      const rev = cancelledLosses().has(m.id) || giveBack(m);
      if (!rev) { window.Kiwi?.toast?.(ct('lossCancelFailed'), { type: 'warn' }); return; }
      window.KiwiInventory.sync();
      window.Kiwi?.toast?.(ct('lossCancelledToast'), { type: 'success' });
      if (S.stPageActive) render();
    });
  }

  /* Les motifs du métier, avec leurs mots : la fenêtre et les filtres du journal disent la même chose. */
  const lossReasons = () => reasonsFor(isRetailStock()).map((r) => [r, ctReason(r)]);

  return { openDeclareWasteModal, cancelWasteMovement, cancelledLosses, lossReasons, lossFormCopy: COPY };
});
