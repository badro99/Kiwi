/* Rapports › Résumé · « Argent du patron » (Athletica Wear, 15 déc. 2026).
 *
 * Ce qui n'est ni une vente ni une dépense : l'argent que le patron a mis dans
 * le commerce, un prêt reçu, ce qu'il a repris pour lui, un remboursement, et
 * la marchandise payée qui n'est pas encore arrivée. Sans ça, « Où est votre
 * argent » ne peut pas dire si le commerce a gagné ou perdu depuis l'ouverture.
 *
 * Le document `capital` (KiwiStore, copie serveur par cloud-doc.js), lu et écrit
 * par le patron seul (functions/api/_store-tier.js, comme `expenses`). Le calcul
 * est au serveur (functions/api/_reports-capital.js) ; ce fichier tient la
 * liste et rafraîchit le rapport quand le serveur a la copie.
 *
 * Boutique et maison seulement : le serveur ne rend `money.capital` que pour
 * elles, et le bouton n'apparaît que là. */
(function () {
  'use strict';
  const V = () => window.KiwiReportViews;
  const L = (fr, en, ar) => V().L(fr, en, ar);
  const esc = (s) => V().esc(s);
  const mad = (c) => V().mad0(c);
  const KINDS = ['own', 'loan', 'draw', 'repay', 'transit'];
  const IN = new Set(['own', 'loan']);
  const P = {
    wallet: 'M200-200v-560 560Zm0 80q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v100h-80v-100H200v560h560v-100h80v100q0 33-23.5 56.5T760-120H200Zm320-160q-33 0-56.5-23.5T440-360v-240q0-33 23.5-56.5T520-680h280q33 0 56.5 23.5T880-600v240q0 33-23.5 56.5T800-280H520Zm280-80v-240H520v240h280Zm-117.5-77.5Q700-455 700-480t-17.5-42.5Q665-540 640-540t-42.5 17.5Q580-505 580-480t17.5 42.5Q615-420 640-420t42.5-17.5Z',
    del: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z',
    check: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z',
  };
  const icon = (k) => `<svg class="cp-i" width="18" height="18" viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="${P[k]}"/></svg>`;

  const label = (k) => ({
    own: L('Apport', 'Money put in', 'مساهمة'),
    loan: L('Prêt reçu', 'Loan received', 'سلف'),
    draw: L('Retrait', 'Taken out', 'سحب'),
    repay: L('Remboursement', 'Loan repaid', 'خلاص السلف'),
    transit: L('Marchandise en route', 'Goods on the way', 'سلعة فالطريق'),
  })[k] || k;
  const hint = (k) => ({
    own: L('L’argent que vous avez mis dans le commerce, au départ ou en renfort. Ce n’est pas une vente.',
      'Money you put into the business, at the start or later. It is not a sale.',
      'الفلوس اللي حطيتي فالمحل، فالبداية ولا من بعد. ماشي مبيعات.'),
    loan: L('Un prêt de la banque ou d’un proche. Il entre, et il reste à rembourser.',
      'A loan from a bank or someone close. It comes in, and it has to be paid back.',
      'سلف من البنك ولا من شي حد. كيدخل، وخاصو يتخلص.'),
    draw: L('L’argent que vous avez repris pour vous. Ce n’est pas une dépense du commerce.',
      'Money you took out for yourself. It is not a business expense.',
      'الفلوس اللي خديتي ليك. ماشي مصروف ديال المحل.'),
    repay: L('Ce que vous avez rendu sur le prêt. La dette baisse d’autant.',
      'What you paid back on the loan. The debt goes down by that much.',
      'داكشي اللي رجعتي من السلف. الدين كينقص بيه.'),
    transit: L('Marchandise payée au fournisseur, pas encore arrivée. Ne la saisissez pas aussi dans Dépenses. Quand elle arrive, touchez « Reçue » : la ligne disparaît, et vous ajoutez les pièces dans Inventaire produits avec leur prix d’achat, livraison comprise.',
      'Goods paid to the supplier, not arrived yet. Do not also enter them in Expenses. When they arrive, tap “Received”: the line goes away, and you add the pieces in Product inventory at their purchase price, delivery included.',
      'سلعة مخلصة للمورّد وباقي ما وصلاتش. ما تزيدهاش حتى فالمصاريف. ملي توصل، ضغط على « وصلات » : السطر كيتمسح، ودخل القطع فالمخزون بثمن الشرا ديالها، التوصيل محسوب.'),
  })[k] || '';

  const CSS = `
.cp{display:grid;gap:14px}
.cp p{margin:0}
.cp .cp-lede{color:var(--n-500,#6F6C65);font-size:13px;line-height:1.45}
.cp-seg{display:flex;flex-wrap:wrap;gap:6px}
.cp-seg button{border:1px solid var(--n-200,rgba(10,15,13,.12));background:transparent;border-radius:999px;padding:7px 12px;font:inherit;font-size:13px;cursor:pointer;color:inherit}
.cp-seg button[aria-pressed="true"]{background:var(--atlas,#0B6E4F);border-color:var(--atlas,#0B6E4F);color:var(--paper,#F7F5F0)}
.cp-hint{font-size:12.5px;color:var(--n-500,#6F6C65);line-height:1.45}
.cp-row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.cp label{display:grid;gap:4px;font-size:12px;color:var(--n-500,#6F6C65)}
.cp input{font:inherit;font-size:15px;padding:9px 11px;border-radius:10px;border:1px solid var(--n-200,rgba(10,15,13,.14));background:var(--paper,#F7F5F0);color:inherit}
.cp-err{color:var(--danger,#B3261E);font-size:13px}
.cp-go{justify-self:end;border:1px solid var(--atlas,#0B6E4F);background:var(--atlas,#0B6E4F);color:var(--paper,#F7F5F0);border-radius:10px;padding:9px 16px;font:inherit;font-size:14px;font-weight:500;cursor:pointer}
.cp-sum{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px}
.cp-sum div{border-radius:12px;background:var(--n-100,rgba(10,15,13,.05));padding:9px 11px;display:grid;gap:2px}
.cp-sum span{font-size:12px;color:var(--n-500,#6F6C65)}
.cp-sum b{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
.cp-list{display:grid;gap:6px}
.cp-it{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--n-100,rgba(10,15,13,.08))}
.cp-it .t{display:grid;gap:2px;min-width:0}
.cp-it .t b{font-weight:600;font-size:14px}
.cp-it .t span{font-size:12px;color:var(--n-500,#6F6C65);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-it .a{font-weight:600;font-variant-numeric:tabular-nums}
.cp-it .a.in{color:var(--atlas,#0B6E4F)}
.cp-it .x{display:flex;gap:4px}
.cp-it .x button{border:0;background:transparent;border-radius:8px;padding:6px;cursor:pointer;color:var(--n-500,#6F6C65);display:inline-flex;align-items:center;gap:4px;font:inherit;font-size:12px}
.cp-it .x button:hover{background:var(--n-100,rgba(10,15,13,.06))}
.cp-it .x button.sure{color:var(--danger,#B3261E)}
.cp-it .x button[data-cp="received"].sure{color:var(--atlas,#0B6E4F);font-weight:600}
.cp-i{width:18px;height:18px;flex:none}
.mn-cap{display:inline-flex;align-items:center;gap:6px;justify-self:start;border:1px solid var(--n-200,rgba(10,15,13,.14));background:transparent;color:inherit;border-radius:10px;padding:8px 12px;font:inherit;font-size:13.5px;font-weight:500;cursor:pointer}
.mn-cap:hover{background:var(--n-100,rgba(10,15,13,.05))}
html[data-theme="dark"] .mn-cap{border-color:rgba(255,255,255,.16)}
html[data-theme="dark"] .cp input{background:rgba(255,255,255,.06)}
html[data-theme="dark"] .cp-sum div{background:rgba(255,255,255,.06)}
html[data-theme="dark"] .cp-seg button[aria-pressed="true"]{background:var(--mint,#7DF2B0);border-color:var(--mint,#7DF2B0);color:var(--ink,#0A0F0D)}
`;
  function css() {
    if (document.getElementById('cp-css')) return;
    const s = document.createElement('style');
    s.id = 'cp-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const clean = (r) => {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id || !isDay(r.date) || !KINDS.includes(r.kind)) return null;
    const out = { id: r.id.slice(0, 80), date: r.date, kind: r.kind, amountCents: Math.max(0, Math.min(1e11, Math.round(Number(r.amountCents) || 0))),
      note: String(r.note == null ? '' : r.note).slice(0, 160), createdAt: Number(r.createdAt) || 0, updatedAt: Number(r.updatedAt) || 0 };
    if (r.kind === 'transit' && r.received) { out.received = true; if (isDay(r.receivedDate)) out.receivedDate = r.receivedDate; }
    if (r.deleted) out.deleted = true;
    return out;
  };
  const normalize = (d) => ({ list: (d && Array.isArray(d.list) ? d.list : []).map(clean).filter(Boolean) });
  /* Fusion par ligne : la plus récente gagne, une suppression est une pierre tombale. */
  function merge(mine, theirs) {
    const by = new Map();
    [...normalize(theirs).list, ...normalize(mine).list].forEach((r) => {
      const p = by.get(r.id);
      if (!p || r.updatedAt > p.updatedAt || (r.updatedAt === p.updatedAt && r.deleted && !p.deleted)) by.set(r.id, r);
    });
    return { list: [...by.values()] };
  }

  let store = null;
  function getStore() {
    if (!store && window.KiwiStore && window.KiwiStore.define) {
      store = window.KiwiStore.define('capital', {
        cloud: 'capital', blank: () => ({ list: [] }), merge,
        isEmpty: (d) => !(d && Array.isArray(d.list) && d.list.length),
      });
      /* Une copie arrivée d'un autre appareil pendant que la fiche est ouverte. */
      try { store.subscribe(() => { if (open && open.root.isConnected) open.paint(); }); } catch (_) { /* rendu explicite */ }
    }
    return store;
  }
  const doc = () => { const s = getStore(); return normalize((s && s.get()) || { list: [] }); };
  const here = () => { try { return window.KiwiCloudDoc?.currentSlug?.() || ''; } catch (_) { return ''; } };
  const today = () => { try { return window.KiwiDayReport?.businessDay?.(Date.now()) || new Date().toISOString().slice(0, 10); } catch (_) { return new Date().toISOString().slice(0, 10); } };
  const stamp = (prev) => Math.max(Date.now(), (Number(prev) || 0) + 1);

  /* Ce que tape le patron : « 21 700 », « 1.234,50 », « 1,234.50 ». */
  function cents(text) {
    const s = String(text == null ? '' : text).replace(/[\s  ]/g, '').replace(/[^\d.,]/g, '');
    if (!/\d/.test(s)) return 0;
    const m = s.match(/^(.*)[.,](\d{1,2})$/);
    const c = Number((m ? m[1] : s).replace(/[.,]/g, '') || '0') * 100 + Number(m ? m[2].padEnd(2, '0') : '0');
    return Number.isFinite(c) && c > 0 && c <= 1e11 ? c : 0;
  }

  /* Le bouton du Résumé : seulement quand le serveur a rendu « Argent du
     patron » (boutique, maison) et que le rapport montre CE magasin, celui
     dont la liste s'écrit ici. */
  function canEdit(d) {
    return !!(d && d.money && d.money.capital && d.site && d.site !== 'all' && d.site === here());
  }
  function button() {
    css();          // le style du bouton et de son icône, avant que la fiche ne s'ouvre jamais
    return `<button type="button" class="kb ghost mn-cap" data-rp-capital>${icon('wallet')}<span>${esc(L('Argent du patron', 'Owner’s money', 'فلوس مول المحل'))}</span></button>`;
  }

  function dayTxt(d) {
    try { return V().dayTxt ? V().dayTxt(d) : d; } catch (_) { return d; }
  }

  let open = null;
  function sheet() {
    if (!getStore() || !window.Kiwi || !window.Kiwi.modal) return;
    css();
    let kind = KINDS[0];
    const dlg = window.Kiwi.modal({ title: L('Argent du patron', 'Owner’s money', 'فلوس مول المحل'), body: '<div class="cp"></div>', width: 560 });
    const root = dlg.el.querySelector('.cp');
    open = { paint, root };
    let confirming = '';

    function paint() {
      /* Une marchandise reçue sort de la liste : le stock saisi la remplace. */
      const list = doc().list.filter((r) => !r.deleted && !(r.kind === 'transit' && r.received)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.updatedAt - a.updatedAt));
      const sum = list.reduce((t, r) => { t[r.kind] = (t[r.kind] || 0) + r.amountCents; return t; }, { own: 0, loan: 0, draw: 0, repay: 0 });
      const net = sum.own - sum.draw, debt = Math.max(0, sum.loan - sum.repay);
      const route = list.filter((r) => r.kind === 'transit' && !r.received).reduce((t, r) => t + r.amountCents, 0);
      const keep = root.querySelector('form');
      const typed = keep ? { a: keep.elements.amount.value, d: keep.elements.date.value, n: keep.elements.note.value } : null;
      root.innerHTML = `
        <p class="cp-lede">${esc(L('Ce qui n’est ni une vente ni une dépense. Kiwi s’en sert pour dire si votre commerce a gagné ou perdu de l’argent depuis l’ouverture.',
          'What is neither a sale nor an expense. Kiwi uses it to tell whether your business has made or lost money since it opened.',
          'داكشي اللي ماشي مبيعات وماشي مصاريف. Kiwi كيستعملو باش يقول ليك واش المحل ربح ولا خسر من نهار تحل.'))}</p>
        <div class="cp-sum">
          <div><span>${esc(L('Apporté par vous, net', 'Put in by you, net', 'اللي حطيتي، صافي'))}</span><b>${esc(net < 0 ? '−' + mad(-net) : mad(net))}</b></div>
          <div><span>${esc(L('Prêt à rembourser', 'Loan to repay', 'السلف اللي باقي'))}</span><b>${esc(mad(debt))}</b></div>
          <div><span>${esc(L('Marchandise en route', 'Goods on the way', 'سلعة فالطريق'))}</span><b>${esc(mad(route))}</b></div>
        </div>
        <form novalidate class="cp">
          <div class="cp-seg" role="group" aria-label="${esc(L('Type', 'Type', 'النوع'))}">${KINDS.map((k) => `<button type="button" data-kind="${k}" aria-pressed="${k === kind}">${esc(label(k))}</button>`).join('')}</div>
          <p class="cp-hint">${esc(hint(kind))}</p>
          <div class="cp-row2">
            <label>${esc(L('Montant', 'Amount', 'المبلغ'))}<input name="amount" type="text" inputmode="decimal" autocomplete="off" value="${esc(typed ? typed.a : '')}"></label>
            <label>${esc(L('Date', 'Date', 'التاريخ'))}<input name="date" type="date" max="${esc(today())}" value="${esc(typed && isDay(typed.d) ? typed.d : today())}"></label>
          </div>
          <label>${esc(L('Note', 'Note', 'ملاحظة'))}<input name="note" type="text" maxlength="160" autocomplete="off" value="${esc(typed ? typed.n : '')}" placeholder="${esc(L('Par exemple : investissement de départ', 'For example: starting investment', 'مثلا : رأس المال ديال البداية'))}"></label>
          <p class="cp-err" role="alert" hidden></p>
          <button type="submit" class="kb primary cp-go">${esc(L('Enregistrer', 'Save', 'سجّل'))}</button>
        </form>
        <div class="cp-list">${list.length ? list.map((r) => {
          const sign = IN.has(r.kind) ? '+' : '−';
          const sub = [dayTxt(r.date), r.kind === 'transit' ? L('pas encore reçue', 'not received yet', 'باقي ما وصلات') : '', r.note].filter(Boolean).join(' · ');
          return `<div class="cp-it" data-id="${esc(r.id)}">
            <div class="t"><b>${esc(label(r.kind))}</b><span>${esc(sub)}</span></div>
            <span class="a${IN.has(r.kind) ? ' in' : ''}">${esc(sign + mad(r.amountCents))}</span>
            <div class="x">${r.kind === 'transit' && !r.received ? `<button type="button" data-cp="received" class="${confirming === 'r:' + r.id ? 'sure' : ''}">${icon('check')}<span>${esc(confirming === 'r:' + r.id ? L('Reçue ? Elle sort de la liste', 'Received? It leaves the list', 'وصلات؟ غادي تتمسح') : L('Reçue', 'Received', 'وصلات'))}</span></button>` : ''}
              <button type="button" data-cp="delete" class="${confirming === r.id ? 'sure' : ''}" aria-label="${esc(L('Supprimer', 'Delete', 'مسح'))}">${icon('del')}${confirming === r.id ? `<span>${esc(L('Supprimer ?', 'Delete?', 'نمسح؟'))}</span>` : ''}</button></div>
          </div>`;
        }).join('') : `<p class="cp-hint">${esc(L('Rien encore. Commencez par l’argent mis au départ.', 'Nothing yet. Start with the money put in at the start.', 'والو باقي. بدا بالفلوس اللي حطيتي فالبداية.'))}</p>`}</div>`;
    }

    function write(fn) {
      const d = doc();
      fn(d);
      getStore().set(d);
      paint();
    }

    root.addEventListener('click', (e) => {
      const k = e.target.closest('[data-kind]');
      if (k) { kind = k.dataset.kind; paint(); return; }
      const b = e.target.closest('[data-cp]');
      if (!b) return;
      const id = b.closest('[data-id]')?.dataset.id;
      if (b.dataset.cp === 'received') {
        if (confirming !== 'r:' + id) { confirming = 'r:' + id; paint(); return; }
        confirming = '';
        write((d) => { const r = d.list.find((x) => x.id === id); if (r) { r.received = true; r.receivedDate = today(); r.updatedAt = stamp(r.updatedAt); } });
        try { window.Kiwi.toast(L('Ajoutez maintenant les pièces dans Inventaire produits, avec leur prix d’achat livraison comprise.',
          'Now add the pieces in Product inventory, at their purchase price with delivery included.',
          'دابا دخل القطع فالمخزون، بثمن الشرا ديالها والتوصيل محسوب.'), { type: 'success' }); } catch (_) {}
      } else if (b.dataset.cp === 'delete') {
        if (confirming !== id) { confirming = id; paint(); return; }
        confirming = '';
        write((d) => { const r = d.list.find((x) => x.id === id); if (r) { r.deleted = true; r.updatedAt = stamp(r.updatedAt); } });
      }
    });
    root.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const c = cents(f.elements.amount.value);
      const err = root.querySelector('.cp-err');
      if (!c) { err.textContent = L('Indiquez un montant.', 'Enter an amount.', 'دخّل المبلغ.'); err.hidden = false; f.elements.amount.focus(); return; }
      const date = isDay(f.elements.date.value) && f.elements.date.value <= today() ? f.elements.date.value : today();
      const now = Date.now();
      const row = { id: 'cp_' + now.toString(36) + Math.random().toString(36).slice(2, 8), date, kind, amountCents: c,
        note: f.elements.note.value.trim().slice(0, 160), createdAt: now, updatedAt: now };
      f.elements.amount.value = ''; f.elements.note.value = '';
      write((d) => { d.list.push(row); });
      try { window.Kiwi.toast(L('Enregistré', 'Saved', 'تسجّل'), { type: 'success' }); } catch (_) {}
    });
    paint();
    setTimeout(() => { try { root.querySelector('input[name="amount"]').focus(); } catch (_) {} }, 60);
  }

  /* Le rapport se relit quand le serveur a accepté la copie : c'est lui qui
     calcule, il doit avoir la ligne avant qu'on redemande. */
  window.addEventListener('kiwi:doc-push', (e) => {
    const x = e && e.detail;
    if (!x || x.feature !== 'capital' || !x.ok) return;
    try { if (document.querySelector('[data-rp-capital]')) window.Kiwi?.handlers?.['rp-refresh']?.(); } catch (_) {}
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('[data-rp-capital]')) { e.preventDefault(); sheet(); }
  });
  window.addEventListener('kiwi:langchange', () => { if (open && open.root.isConnected) open.paint(); });

  window.KiwiReportCapital = { canEdit, button, merge, normalize, cents };
})();
