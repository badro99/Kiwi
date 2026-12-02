/* Trial to paid, in the ended-trial panel (Fable, 2 Dec 2026, scorecard 1037).
 *
 * assets/entitlements-v2.js builds the panel and, once the trial is over, says
 * so with a `kiwi-trial-panel` event carrying the card. This module adds the
 * choice: plan and cycle, at the public prices; « Envoyer ma demande » files
 * one task in the operator console (/api/support/plan-request). When Kiwi's
 * bank details are configured, the panel then shows them with the account's
 * transfer reference and « J'ai payé », which files a second task for the
 * operator to match against the bank statement. Nothing activates by itself:
 * the operator checks and switches the plan on. The till keeps selling
 * throughout, as the panel already says. */
(function () {
  'use strict';
  function L(fr, en, ar) { var l = String(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2); return l === 'ar' ? ar : l === 'en' ? en : fr; }
  function node(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function slug() { try { return (window.KiwiCloudDoc && window.KiwiCloudDoc.currentSlug && window.KiwiCloudDoc.currentSlug()) || ''; } catch (_) { return ''; } }
  function mad(n) { return Number(n).toLocaleString('fr-FR').replace(/ | /g, ' ') + L(' MAD', ' MAD', ' درهم'); }
  var URL_ = '/api/support/plan-request';

  function css() {
    if (document.getElementById('kiwi-plan-request-css')) return;
    var s = node('style'); s.id = 'kiwi-plan-request-css';
    s.textContent = '.kpr{display:grid;gap:10px;margin:14px 0 4px;text-align:start}'
      + '.kpr-row{display:flex;flex-wrap:wrap;gap:8px}'
      + '.kpr-chip{min-height:44px;padding:8px 14px;border-radius:12px;border:1px solid var(--line,rgba(10,15,13,.14));background:var(--paper,#F7F5F0);color:var(--ink,#0A0F0D);font:inherit;font-size:14px;cursor:pointer;display:grid;gap:2px;text-align:start}'
      + '.kpr-chip small{font-size:12px;color:var(--n-500,#5b625f)}'
      + '.kpr-chip[aria-pressed="true"]{border-color:var(--atlas,#0B6E4F);box-shadow:inset 0 0 0 1px var(--atlas,#0B6E4F)}'
      + '.kpr-chip:disabled{opacity:.45;cursor:not-allowed}'
      + '.kpr-send{min-height:48px;border-radius:12px;border:0;background:var(--atlas,#0B6E4F);color:var(--paper,#F7F5F0);font:inherit;font-weight:600;font-size:14px;cursor:pointer;padding:0 16px}'
      + '.kpr-send:disabled{opacity:.6;cursor:progress}'
      + '.kpr-note{margin:0;font-size:13px;line-height:1.5;color:var(--n-500,#5b625f)}'
      + '.kpr-bank{display:grid;gap:4px;padding:12px;border-radius:12px;border:1px solid var(--line,rgba(10,15,13,.14));font-size:13px}'
      + '.kpr-bank b{font-family:var(--mono,ui-monospace,monospace);font-weight:500;letter-spacing:.02em;direction:ltr;unicode-bidi:isolate}';
    document.head.appendChild(s);
  }

  function mount(card) {
    if (!card || card.querySelector('.kpr')) return;
    var merchant = slug(); if (!merchant) return;
    css();
    var box = node('section', 'kpr'); box.setAttribute('aria-label', L('Choisir votre formule', 'Choose your plan', 'اختر باقتك'));
    box.append(node('p', 'kpr-note', L('Lecture des formules…', 'Loading the plans…', 'جارٍ تحميل الباقات…')));
    var actions = card.querySelector('.kiwi-entitlement-actions');
    card.insertBefore(box, actions || null);
    fetch(URL_ + '?merchant=' + encodeURIComponent(merchant), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && Array.isArray(d.plans)) draw(box, merchant, d); else box.remove(); }, function () { box.remove(); });
  }

  function draw(box, merchant, d) {
    var state = { plan: 'plus', cycle: 'monthly', busy: false, request: d.request, paid: d.paid };
    function plan() { return d.plans.find(function (p) { return p.id === state.plan; }); }
    function render() {
      box.textContent = '';
      box.append(node('p', 'kpr-note', L('Choisissez la formule : votre demande part chez Kiwi, qui active votre compte dès réception du paiement.', 'Pick the plan: your request goes to Kiwi, who switches your account on as soon as the payment arrives.', 'اختر الباقة: يصل طلبك إلى كيوي، فيفعّل حسابك فور وصول الدفع.')));
      var plans = node('div', 'kpr-row'); plans.setAttribute('role', 'group'); plans.setAttribute('aria-label', L('Formule', 'Plan', 'الباقة'));
      d.plans.forEach(function (p) {
        var b = node('button', 'kpr-chip'); b.type = 'button'; b.setAttribute('aria-pressed', String(p.id === state.plan)); b.setAttribute('data-kpr-plan', p.id);
        b.append(node('span', '', p.name), node('small', '', mad(p.monthly) + L(' / mois', ' / month', ' / شهر')));
        b.onclick = function () { state.plan = p.id; if (!p.annual) state.cycle = 'monthly'; render(); };
        plans.append(b);
      });
      var cycles = node('div', 'kpr-row'); cycles.setAttribute('role', 'group'); cycles.setAttribute('aria-label', L('Cycle', 'Billing cycle', 'دورة الفوترة'));
      var p = plan();
      [['monthly', L('Mensuel', 'Monthly', 'شهري'), mad(p.monthly) + L(' / mois', ' / month', ' / شهر')],
       ['annual', L('Annuel', 'Yearly', 'سنوي'), p.annual ? mad(p.annual.total) + L(' / an, soit ', ' / year, i.e. ', ' / سنة، أي ') + mad(p.annual.monthly) + L(' / mois', ' / month', ' / شهر') : L('pas d’annuel pour cette formule', 'no yearly plan for this one', 'لا اشتراك سنوي لهذه الباقة')]].forEach(function (c) {
        var b = node('button', 'kpr-chip'); b.type = 'button'; b.setAttribute('aria-pressed', String(c[0] === state.cycle)); b.setAttribute('data-kpr-cycle', c[0]);
        b.disabled = c[0] === 'annual' && !p.annual;
        b.append(node('span', '', c[1]), node('small', '', c[2]));
        b.onclick = function () { state.cycle = c[0]; render(); };
        cycles.append(b);
      });
      var send = node('button', 'kpr-send', state.request && state.request.status !== 'resolved' ? L('Mettre à jour ma demande', 'Update my request', 'تحديث طلبي') : L('Envoyer ma demande', 'Send my request', 'أرسل طلبي'));
      send.type = 'button'; send.disabled = state.busy; send.setAttribute('data-kpr-send', '');
      send.onclick = function () { post('request'); };
      box.append(plans, cycles, send);
      if (state.request && state.request.status !== 'resolved') {
        box.append(node('p', 'kpr-note', L('Demande reçue par Kiwi. Un conseiller l’active dès réception du paiement.', 'Request received by Kiwi. An adviser switches it on as soon as the payment arrives.', 'وصل طلبك إلى كيوي. يفعّله أحد المستشارين فور وصول الدفع.')));
        if (d.bank) {
          var bank = node('div', 'kpr-bank');
          bank.append(node('span', '', L('Virement à l’ordre de ', 'Transfer to ', 'تحويل لفائدة ') + (d.bank.holder || 'Kiwi') + (d.bank.bank ? ' · ' + d.bank.bank : '')));
          var rib = node('span', '', L('RIB : ', 'RIB: ', 'RIB: ')); rib.append(node('b', '', d.bank.rib));
          var ref = node('span', '', L('Référence à indiquer : ', 'Reference to write: ', 'المرجع الذي تكتبه: ')); ref.append(node('b', '', d.reference));
          bank.append(rib, ref);
          var paid = node('button', 'kpr-send', state.paid && state.paid.status !== 'resolved' ? L('Paiement signalé, merci', 'Payment reported, thank you', 'تم الإبلاغ عن الدفع، شكرًا') : L('J’ai payé', 'I have paid', 'لقد دفعت'));
          paid.type = 'button'; paid.setAttribute('data-kpr-paid', ''); paid.disabled = state.busy || !!(state.paid && state.paid.status !== 'resolved');
          paid.onclick = function () { post('paid'); };
          box.append(bank, paid);
        }
      }
    }
    function post(action) {
      state.busy = true; render();
      fetch(URL_, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: merchant, action: action, plan: state.plan, cycle: state.cycle }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }, function () { return { ok: false, j: {} }; }); })
        .then(function (res) {
          state.busy = false;
          if (res.ok) { state.request = res.j.request; state.paid = res.j.paid; render(); return; }
          render(); box.append(node('p', 'kpr-note', L('La demande n’est pas partie. Réessayez, ou écrivez-nous sur WhatsApp.', 'The request did not go through. Try again, or message us on WhatsApp.', 'لم يُرسَل الطلب. حاول مجددًا أو راسلنا على واتساب.')));
        }, function () { state.busy = false; render(); box.append(node('p', 'kpr-note', L('Hors ligne : la demande n’est pas partie. Réessayez au retour du réseau.', 'Offline: the request did not go through. Try again when the network is back.', 'لا اتصال: لم يُرسَل الطلب. حاول مجددًا عند عودة الشبكة.'))); });
    }
    render();
  }

  document.addEventListener('kiwi-trial-panel', function (e) { mount(e && e.detail && e.detail.card); });
  /* Loaded after the panel was built: mount on the card that is already there. */
  mount(document.querySelector('.kiwi-entitlement-card[data-trial-ended]'));
  window.KiwiPlanRequest = { mount: mount };
})();
