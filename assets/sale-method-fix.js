/* Kiwi · « Corriger le paiement » au tableau de bord Â· window.Kiwi.saleMethod
 * ---------------------------------------------------------------------------
 * Une vente payée en espèces mais encaissée « carte » (ou l'inverse, ou un
 * virement) : le propriétaire la corrige depuis Ventes & activité, sans
 * l'annuler ni la refaire sous un autre numéro. Le serveur fait le travail
 * (functions/api/sale/method.js, source 'dashboard' : 31 jours, permission
 * sales.cancel, accord du propriétaire pour un gérant) ; ici on ne propose le
 * bouton qu'aux ventes qu'il accepterait, on demande le vrai mode, puis on
 * pose ce mode sur la copie locale (KiwiSales.annotate) pour que les chiffres
 * du tableau de bord et le rapport du jour suivent sans attendre le flux.
 *
 * Seulement sur une vraie session : la démo reste la démo. Jamais un paiement
 * partagé, un chèque, un crédit, une livraison, un remboursement, une vente
 * d'avant Kiwi, ni une vente déjà remboursée ou annulée.
 *
 * Les pages appellent Kiwi.saleMethod.button(vente, classe) dans leur rangée ;
 * le clic est pris ici, par délégation.
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  const K = window.Kiwi;
  if (!K) return;

  const FIX = ['cash', 'card', 'transfer'];
  const DAYS = 31;
  const ICON = '<svg viewBox="0 -960 960 960" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M280-160 80-360l200-200 56 57-103 103h287v80H233l103 103-56 57Zm400-240-56-57 103-103H440v-80h287L624-743l56-57 200 200-200 200Z"/></svg>';
  const STR = {
    fr: {
      action: 'Corriger le paiement', tag: 'Ticket', picked: 'Payé en réalité', current: 'actuel',
      cash: 'Espèces', card: 'Carte', transfer: 'Virement',
      desc: (ref, amount, from) => `${ref} · ${amount} MAD · encaissé en ${from}. Le numéro, le montant et les articles ne changent pas. La correction est inscrite au journal à votre nom.`,
      cancel: 'Annuler', go: 'Corriger', goTo: (m) => `Corriger en ${m}`, sending: 'Correction…',
      done: (ref, m) => `Paiement corrigé · ${ref} · ${m}`, same: (m) => `Déjà enregistrée en ${m}`,
      choose: 'Choisissez comment la vente a été payée.',
      err: {
        forbidden: 'Votre accès ne permet pas de corriger un paiement. Demandez au propriétaire.',
        owner: 'Le propriétaire doit faire cette correction lui-même, depuis son tableau de bord.',
        missing: 'Vente introuvable sur le serveur. Elle n’est peut-être pas encore synchronisée.',
        cancelled: 'Cette vente est annulée.', split: 'Un paiement partagé ne se corrige pas ici.',
        method: 'Seuls espèces, carte et virement se corrigent ici.', nothing: 'Cette vente n’a rien encaissé.',
        old: 'Seules les ventes des 31 derniers jours se corrigent.', collected: 'Une livraison déjà encaissée ne se corrige pas ici.',
        refunded: 'Cette vente a déjà un retour ou un avoir : son paiement ne se corrige plus.',
        changed: 'La vente vient de changer. Rouvrez la page et réessayez.',
        busy: 'Le service est momentanément indisponible. Réessayez dans un instant.',
        offline: 'Pas de connexion. Réessayez quand le réseau revient.', generic: 'La correction n’a pas abouti. Réessayez.',
      },
    },
    en: {
      action: 'Correct the payment', tag: 'Receipt', picked: 'Actually paid by', current: 'current',
      cash: 'Cash', card: 'Card', transfer: 'Bank transfer',
      desc: (ref, amount, from) => `${ref} · ${amount} MAD · taken as ${from}. The number, amount and items stay the same. The correction is logged under your name.`,
      cancel: 'Cancel', go: 'Correct', goTo: (m) => `Correct to ${m}`, sending: 'Correcting…',
      done: (ref, m) => `Payment corrected · ${ref} · ${m}`, same: (m) => `Already recorded as ${m}`,
      choose: 'Choose how the sale was paid.',
      err: {
        forbidden: 'Your access does not allow payment corrections. Ask the owner.',
        owner: 'The owner has to make this correction from their own dashboard.',
        missing: 'Sale not found on the server. It may not be synced yet.',
        cancelled: 'This sale is cancelled.', split: 'A split payment cannot be corrected here.',
        method: 'Only cash, card and bank transfer can be corrected here.', nothing: 'Nothing was collected on this sale.',
        old: 'Only sales from the last 31 days can be corrected.', collected: 'A delivery already collected cannot be corrected here.',
        refunded: 'This sale already has a return or a credit note, so its payment can no longer be corrected.',
        changed: 'The sale just changed. Reopen the page and try again.',
        busy: 'The service is briefly unavailable. Try again in a moment.',
        offline: 'No connection. Try again when the network is back.', generic: 'The correction did not go through. Try again.',
      },
    },
    ar: {
      action: 'تصحيح طريقة الأداء', tag: 'التذكرة', picked: 'طريقة الأداء الفعلية', current: 'الحالية',
      cash: 'نقدًا', card: 'بطاقة', transfer: 'تحويل بنكي',
      desc: (ref, amount, from) => `${ref} · ${amount} درهم · سُجّلت ${from}. الرقم والمبلغ والأصناف تبقى كما هي. يُدوَّن التصحيح في السجل باسمك.`,
      cancel: 'إلغاء', go: 'تصحيح', goTo: (m) => `تصحيح إلى: ${m}`, sending: 'جارٍ التصحيح…',
      done: (ref, m) => `صُحّحت طريقة الأداء · ${ref} · ${m}`, same: (m) => `مسجّلة أصلًا: ${m}`,
      choose: 'اختر كيف دُفعت هذه البيعة.',
      err: {
        forbidden: 'صلاحياتك لا تسمح بتصحيح الأداء. اطلب ذلك من صاحب المحل.',
        owner: 'يجب على صاحب المحل أن يقوم بهذا التصحيح بنفسه من لوحة التحكم.',
        missing: 'البيعة غير موجودة على الخادم. ربما لم تتم مزامنتها بعد.',
        cancelled: 'هذه البيعة ملغاة.', split: 'الأداء المقسّم لا يُصحَّح هنا.',
        method: 'يُصحَّح هنا النقد والبطاقة والتحويل فقط.', nothing: 'لم يُحصَّل أي مبلغ في هذه البيعة.',
        old: 'تُصحَّح فقط مبيعات آخر 31 يومًا.', collected: 'توصيل مُحصَّل لا يُصحَّح هنا.',
        refunded: 'لهذه البيعة إرجاع أو قسيمة، فلم يعد أداؤها قابلًا للتصحيح.',
        changed: 'تغيّرت البيعة للتو. أعد فتح الصفحة وحاول مرة أخرى.',
        busy: 'الخدمة غير متاحة مؤقتًا. حاول بعد لحظة.',
        offline: 'لا يوجد اتصال. حاول عند عودة الشبكة.', generic: 'لم يتم التصحيح. حاول مرة أخرى.',
      },
    },
  };
  const ERR = {
    'forbidden-dashboard': 'forbidden', 'permission-denied': 'forbidden', 'manager-required': 'forbidden',
    'owner-approval-required': 'owner', 'sale-not-found': 'missing', 'already-cancelled': 'cancelled',
    'split-payment': 'split', 'method-not-correctable': 'method', 'nothing-paid': 'nothing', 'sale-too-old': 'old',
    'sale-has-collections': 'collected', 'sale-has-refunds': 'refunded', 'sale-changed': 'changed',
    'migration-needed': 'busy', 'permissions-unavailable': 'busy', 'approval-unavailable': 'busy',
    'store-credit-unavailable': 'busy', 'no-db': 'busy', 'atomic-method-unavailable': 'busy', offline: 'offline',
  };
  /* Les refus qui ne changeront pas en réessayant : le bouton se ferme. */
  const FINAL = /^(owner|missing|cancelled|split|method|nothing|old|collected|refunded|forbidden)$/;

  function lang() { const l = window.KiwiI18n?.getLang?.() || document.documentElement.lang || 'fr'; return STR[l] ? l : 'fr'; }
  function str() { return STR[lang()]; }
  /* Une phrase par clé, dans la langue du tableau de bord (les fonctions reçoivent leurs valeurs). */
  function t(key, ...args) { const v = str()[key]; return typeof v === 'function' ? v(...args) : v; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function money(n) { return Number(n || 0).toLocaleString(lang() === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function venue() { try { return window.KiwiVenue?.getVenue?.(); } catch (_) { return undefined; } }
  function refOf(s) { return String(s.receiptRef || s.ref || s.label || '').trim().slice(0, 40) || String(s.saleId || '').slice(-8); }

  /* Les ventes déjà remboursées, relues au plus une fois par seconde : la
     liste d'un jour appelle button() pour chaque rangée. */
  let refundedAt = 0, refunded = new Set();
  function refundedIds() {
    if (Date.now() - refundedAt < 1000) return refunded;
    refundedAt = Date.now();
    try { refunded = new Set((window.KiwiRefunds?.list?.(venue()) || []).map((r) => String(r && r.saleId || '')).filter(Boolean)); } catch (_) { refunded = new Set(); }
    return refunded;
  }

  /* La règle du serveur, vue d'ici : ce qu'il refuserait, on ne le propose pas. */
  function eligible(s, now) {
    if (!s || !window.KiwiEnv?.isReal?.()) return false;
    try { if (window.KiwiLive?.snapshotStatus?.()) return false; } catch (_) { return false; }   // vue opérateur : lecture seule
    if (s.kind === 'refund' || s.voided || s.voidTs || !(Number(s.amount) > 0)) return false;
    if (!s.saleId || !s.cursor || !FIX.includes(String(s.method || ''))) return false;
    if (/^(historique|refund|delivery|livraison)$/i.test(String(s.channel || ''))) return false;
    const parts = (Array.isArray(s.paymentParts) ? s.paymentParts : []).filter((p) => p && Number(p.amountCents) > 0);
    if (parts.length > 1 || (parts.length === 1 && String(parts[0].method || '') !== String(s.method))) return false;
    const ts = Number(s.ts) || 0;
    if (!ts || (now || Date.now()) - ts > DAYS * 86400000) return false;
    return !refundedIds().has(String(s.saleId));
  }

  function button(s, cls) {
    if (!eligible(s)) return '';
    const L = str();
    return `<button class="${esc(cls || 'kb')}" type="button" data-activation="write" data-sale-method-fix="${esc(s.cursor)}" title="${esc(L.action)}" aria-label="${esc(L.action + ' · ' + refOf(s))}">${ICON}</button>`;
  }

  function find(cursor) {
    try { return (window.KiwiSales?.list?.(venue()) || []).find((s) => String(s && s.cursor) === String(cursor)) || null; } catch (_) { return null; }
  }

  function post(sale, method) {
    const merchant = window.KiwiLive?.merchant?.() || '';
    return fetch('/api/sale/method', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant, id: sale.saleId, method, source: 'dashboard' }),
    }).then((r) => r.json().catch(() => ({})).then((j) => {
      if (!r.ok || !j || !j.ok) { const e = new Error('method'); e.code = (j && j.error) || 'method-failed'; throw e; }
      return j;
    }), () => { const e = new Error('offline'); e.code = 'offline'; throw e; });
  }

  /* La copie locale prend le mode du serveur : KPI, rapport du jour et liste
     se redessinent par l'abonnement de KiwiSales. Le flux (journal des
     modifications) arrivera au même résultat au prochain sondage. */
  function apply(sale, method, trigger) {
    try { window.KiwiSales?.annotate?.(venue(), sale.cursor, { method }); } catch (_) {}
    try { document.dispatchEvent(new CustomEvent('kiwi-sale-method', { detail: { rows: [{ id: sale.saleId, ref: sale.ref || '', ts: sale.ts, method }], merchant: window.KiwiLive?.merchant?.() || '', source: 'dashboard' } })); } catch (_) {}
    const cell = trigger && trigger.isConnected && trigger.closest('tr')?.querySelector('[data-tx-method]');
    if (cell) cell.textContent = str()[method];
  }

  function open(sale, trigger) {
    const L = str();
    const from = String(sale.method);
    const ref = refOf(sale);
    let picked = '', busy = false;
    const options = FIX.map((m) => `<button type="button" class="smf-opt" role="radio" data-smf-m="${m}" aria-checked="false"${m === from ? ' disabled' : ''}><span>${esc(L[m])}</span>${m === from ? `<small>${esc(L.current)}</small>` : ''}</button>`).join('');
    const box = K.modal({
      title: t('action'), tag: `${t('tag')} ${ref}`, width: 460,
      desc: esc(t('desc', ref, money(sale.amount), t(from).toLowerCase())),
      body: `<div class="smf" data-sale-method-sheet><p class="smf-label" id="smf-l">${esc(L.picked)}</p><div class="smf-opts" role="radiogroup" aria-labelledby="smf-l">${options}</div><p class="smf-err" role="alert" data-smf-err></p></div>`,
      foot: `<button class="kb" type="button" data-dismiss>${esc(L.cancel)}</button><button class="kb primary" type="button" data-smf-go disabled>${esc(L.go)}</button>`,
    });
    const root = box.el;
    const go = root.querySelector('[data-smf-go]');
    const err = root.querySelector('[data-smf-err]');
    root.querySelectorAll('[data-smf-m]').forEach((opt) => opt.addEventListener('click', () => {
      if (busy || opt.disabled) return;
      picked = opt.getAttribute('data-smf-m');
      root.querySelectorAll('[data-smf-m]').forEach((o) => o.setAttribute('aria-checked', o === opt ? 'true' : 'false'));
      go.disabled = false; go.textContent = L.goTo(L[picked].toLowerCase()); err.textContent = '';
    }));
    go.addEventListener('click', () => {
      if (busy) return;
      if (!picked) { err.textContent = L.choose; return; }
      busy = true; go.disabled = true; go.textContent = L.sending; err.textContent = '';
      post(sale, picked).then((res) => {
        const to = res.method || picked;
        if (!res.unchanged || sale.method !== to) apply(sale, to, trigger);
        box.close();
        K.toast?.(res.unchanged ? t('same', t(to)) : t('done', ref, t(to)), { type: 'success' });
      }).catch((e) => {
        busy = false;
        const key = ERR[e && e.code] || 'generic';
        err.textContent = L.err[key];
        if (FINAL.test(key)) { go.disabled = true; go.textContent = L.go; } else { go.disabled = false; go.textContent = L.goTo(L[picked].toLowerCase()); }
      });
    });
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-sale-method-fix]');
    if (!btn) return;
    e.preventDefault();
    const sale = find(btn.getAttribute('data-sale-method-fix'));
    if (!sale || !eligible(sale)) { K.toast?.(str().err.generic, { type: 'error' }); return; }
    open(sale, btn);
  });

  (function style() {
    if (document.getElementById('smf-style')) return;
    const css = document.createElement('style');
    css.id = 'smf-style';
    css.textContent = '.smf-label{margin:0 0 10px;font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--n-600,#4B4944)}'
      + '.smf-opts{display:grid;gap:8px}'
      + '.smf-opt{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;padding:0 16px;border:1px solid var(--n-200,#E8E6E0);border-radius:14px;background:var(--paper,#F7F5F0);color:var(--ink,#0A0F0D);font:inherit;font-size:15px;font-weight:500;text-align:start;cursor:pointer;transition:border-color .2s,box-shadow .2s}'
      + '.smf-opt:hover:not(:disabled){border-color:var(--n-300,#D4D1C8)}'
      + '.smf-opt[aria-checked="true"]{border-color:var(--atlas,#0B6E4F);box-shadow:inset 0 0 0 1px var(--atlas,#0B6E4F)}'
      + '.smf-opt:disabled{cursor:default;opacity:.55}'
      + '.smf-opt small{font-size:12px;font-weight:500;color:var(--n-500,#6F6C65)}'
      + '.smf-opt:focus-visible{outline:2px solid var(--atlas,#0B6E4F);outline-offset:2px}'
      + '.smf-err{min-height:1.4em;margin:12px 0 0;font-size:13px;line-height:1.45;color:var(--danger,#C94A3A)}';
    (document.head || document.documentElement).appendChild(css);
  })();

  K.saleMethod = Object.freeze({ button, eligible, open: (cursor) => { const s = find(cursor); if (s && eligible(s)) open(s, null); } });
})();
