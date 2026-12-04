/* Kiwi · ACCÈS APPAREIL  (assets/device-access.js)
 * ---------------------------------------------------------------------------
 * Une tablette de cuisine ou le téléphone d'un serveur n'a pas à recevoir les
 * identifiants du patron. Le tableau de bord crée ici un code à six chiffres et
 * son QR, valables quinze minutes, qui n'ouvrent QUE leur écran :
 *   · « Écran cuisine » (role 'cuisine') : la tablette reçoit la preuve cuisine
 *     (functions/auth/_kitchen-proof.js), jamais la caisse ni ce tableau de bord.
 *   · « App serveur » (role 'serveur') : le téléphone ouvre Kiwi Équipe ; chaque
 *     serveur entre ensuite avec son e-mail et son code personnel.
 * Le code se tape dans l'app Kiwi Pro (« Code ou QR ») ou sur la page cuisine ;
 * le QR s'y scanne, ou avec l'appareil photo du téléphone.
 * Ouvert par data-action="device-access" data-arg="cuisine|serveur" et par
 * KiwiDeviceAccess.open(role). Le serveur décide (POST /api/pair/create). */
(function () {
  'use strict';
  var TTL = 15 * 60 * 1000;
  var lang = function () { var l = ''; try { l = localStorage.getItem('kiwiLang') || document.documentElement.lang || 'fr'; } catch (_) { l = 'fr'; } return /^ar/.test(l) ? 2 : /^en/.test(l) ? 1 : 0; };
  var T = {
    cuisine: ['Écran cuisine', 'Kitchen screen', 'شاشة المطبخ'],
    serveur: ['App serveur', 'Waiter app', 'تطبيق النادل'],
    leadcuisine: ['Reliez la tablette de la cuisine sans vos identifiants. Ce code n’ouvre que l’écran cuisine : ni la caisse, ni ce tableau de bord.', 'Link the kitchen tablet without your sign-in. This code only opens the kitchen screen: never the till, never this dashboard.', 'اربط لوحة المطبخ دون بيانات دخولك. هذا الرمز يفتح شاشة المطبخ فقط، لا الصندوق ولا لوحة التحكم.'],
    leadserveur: ['Ouvrez l’app serveur sur le téléphone d’un employé. Chaque serveur entre ensuite avec son e-mail et son code personnel.', 'Open the waiter app on a team member’s phone. Each waiter then signs in with their own email and personal code.', 'افتح تطبيق النادل على هاتف الموظف. يدخل كل نادل بعد ذلك ببريده ورمزه الشخصي.'],
    step1: ['Sur l’appareil, ouvrez l’app Kiwi Pro.', 'On the device, open the Kiwi Pro app.', 'على الجهاز، افتح تطبيق Kiwi Pro.'],
    step2: ['Touchez « Cuisine ou serveur · code ou QR ».', 'Tap “Kitchen or waiter · code or QR”.', 'اضغط «المطبخ أو النادل · رمز أو QR».'],
    step3: ['Scannez ce QR ou tapez le code.', 'Scan this QR or type the code.', 'امسح رمز QR أو اكتب الرمز.'],
    camera: ['Sans l’app : scannez le QR avec l’appareil photo.', 'Without the app: scan the QR with the camera.', 'بدون التطبيق: امسح QR بكاميرا الهاتف.'],
    code: ['Code', 'Code', 'الرمز'],
    valid: ['Valable encore', 'Valid for', 'صالح لمدة'],
    expired: ['Code expiré', 'Code expired', 'انتهت صلاحية الرمز'],
    again: ['Nouveau code', 'New code', 'رمز جديد'],
    copy: ['Copier', 'Copy', 'نسخ'],
    copied: ['Copié', 'Copied', 'تم النسخ'],
    close: ['Fermer', 'Close', 'إغلاق'],
    once: ['Utilisable une fois, sur un seul écran.', 'Works once, on one screen.', 'يُستعمل مرة واحدة على شاشة واحدة.'],
    many: ['Plusieurs serveurs peuvent le scanner pendant quinze minutes.', 'Several waiters can scan it for fifteen minutes.', 'يمكن لعدة نُدُل مسحه خلال خمس عشرة دقيقة.'],
    making: ['Création du code…', 'Creating the code…', 'جارٍ إنشاء الرمز…'],
    signin: ['Connectez-vous avec le compte du commerce pour créer un code.', 'Sign in with the business account to create a code.', 'سجّل الدخول بحساب المحل لإنشاء رمز.'],
    soon: ['Les codes d’appareil arrivent sur votre compte. Réessayez un peu plus tard.', 'Device codes are coming to your account. Try again a little later.', 'رموز الأجهزة في الطريق إلى حسابك. أعد المحاولة بعد قليل.'],
    failed: ['Création impossible pour l’instant. Vérifiez la connexion et réessayez.', 'Could not create the code. Check the connection and try again.', 'تعذر إنشاء الرمز. تحقق من الاتصال وأعد المحاولة.'],
  };
  function t(k) { return (T[k] || [k])[lang()] || T[k][0]; }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function icon(name) { return '<span class="kda-i" aria-hidden="true" style="--i:url(&quot;assets/icons/material/' + name + '.svg&quot;)"></span>'; }
  function origin() { return /^https?:$/.test(location.protocol) && location.hostname !== 'localhost' ? location.origin : 'https://kiwi-os.com'; }
  function linkFor(role, code) { return origin() + (role === 'cuisine' ? '/kiwi-cuisine?pair=1&code=' : '/kiwi-serveur?code=') + code; }
  function biz() {
    try { var b = window.KiwiCaisseLink && window.KiwiCaisseLink.currentBiz && window.KiwiCaisseLink.currentBiz(); if (b && b.merchant) return b; } catch (_) {}
    return null;
  }

  function css() {
    if (document.getElementById('kda-style')) return;
    var s = document.createElement('style'); s.id = 'kda-style';
    s.textContent =
      '.kda,.kda *{box-sizing:border-box}' +
      '.kda{position:fixed;inset:0;z-index:10040;display:grid;place-items:center;padding:16px;background:rgba(5,20,14,.56);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}' +
      '.kda-sheet{position:relative;width:min(720px,100%);max-height:100%;overflow:auto;padding:32px;border-radius:28px;background:var(--k-surface-1,#FFFDFA);color:var(--k-ink-1,#0A0F0D);box-shadow:0 30px 80px -30px rgba(5,20,14,.55);font-family:inherit}' +
      '.kda-head{display:flex;align-items:center;gap:14px;margin:0 48px 6px 0}.kda-head h2{margin:0;font-size:24px;font-weight:600;letter-spacing:-.01em}' +
      '.kda-badge{flex:none;width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:color-mix(in srgb,var(--atlas,#0B6E4F) 12%,transparent);color:var(--atlas,#0B6E4F)}' +
      '.kda-i{display:inline-block;width:22px;height:22px;background:currentColor;-webkit-mask:var(--i) center/contain no-repeat;mask:var(--i) center/contain no-repeat}' +
      '.kda-store{margin:0 0 4px 58px;font-size:14px;color:var(--k-ink-3,#666B65)}' +
      '.kda-lead{margin:18px 0 0;font-size:15px;line-height:1.5;color:var(--k-ink-2,#454B47)}' +
      '.kda-grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:32px;margin-top:24px;align-items:start}' +
      '.kda-steps{margin:0;padding:0;list-style:none;display:grid;gap:14px;counter-reset:kda}' +
      '.kda-steps li{counter-increment:kda;display:grid;grid-template-columns:28px 1fr;gap:12px;align-items:start;font-size:15px;line-height:1.45}' +
      '.kda-steps li::before{content:counter(kda);width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:600;background:var(--k-surface-2,#EFECE5);color:var(--k-ink-1,#0A0F0D)}' +
      '.kda-note{margin:20px 0 0;padding:14px 16px;border-radius:16px;background:var(--k-surface-2,#EFECE5);font-size:13.5px;line-height:1.45;color:var(--k-ink-2,#454B47)}' +
      '.kda-card{display:grid;gap:14px;justify-items:center;padding:20px;border-radius:24px;background:var(--riad,#053B2C);color:#F7F5F0}' +
      '.kda-qr{position:relative;width:100%;aspect-ratio:1;padding:12px;border-radius:16px;background:#FFFFFF;display:grid;place-items:center}.kda-qr svg{display:block;width:100%;height:auto}' +
      '.kda-qr.off svg{filter:blur(5px);opacity:.25}.kda-qr .kda-wait{font-size:13px;color:#454B47;text-align:center}' +
      '.kda-code{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:32px;font-weight:600;letter-spacing:.22em;text-indent:.22em;color:var(--mint,#7DF2B0);line-height:1;direction:ltr}' +
      '.kda-time{font-size:13px;color:rgba(247,245,240,.78);font-variant-numeric:tabular-nums}.kda-time.off{color:#F0B3A4}' +
      '.kda-acts{display:flex;gap:8px;width:100%}.kda-acts button{flex:1;min-height:44px;padding:0 12px;white-space:nowrap;border-radius:12px;border:1px solid rgba(247,245,240,.22);background:rgba(247,245,240,.08);color:#F7F5F0;font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}' +
      '.kda-acts button:hover{background:rgba(247,245,240,.16)}.kda-acts .kda-i{width:18px;height:18px}' +
      '.kda-err{margin:0;font-size:14px;line-height:1.45;text-align:center;color:#F7F5F0}' +
      '.kda-x{position:absolute;top:20px;inset-inline-end:20px;width:44px;height:44px;border-radius:14px;border:0;background:var(--k-surface-2,#EFECE5);color:var(--k-ink-1,#0A0F0D);display:grid;place-items:center;cursor:pointer}' +
      '.kda button:focus-visible{outline:3px solid var(--mint,#7DF2B0);outline-offset:2px}' +
      '[dir="rtl"] .kda-head{margin:0 0 6px 48px}[dir="rtl"] .kda-store{margin:0 58px 4px 0}' +
      '@media (max-width:700px){.kda{padding:0;place-items:end stretch}.kda-sheet{border-radius:28px 28px 0 0;padding:24px 16px calc(24px + var(--kiwi-safe-bottom, env(safe-area-inset-bottom,0px)))}.kda-grid{grid-template-columns:1fr}.kda-card{order:-1;max-width:340px;justify-self:center;width:100%}}';
    document.head.appendChild(s);
  }

  var open_ = null;
  /* `given` : le magasin d'une caisse appairée (assets/caisse/kds-pair.js), qui n'a
     pas KiwiCaisseLink. Le serveur décide de toute façon ce que l'appelant peut créer. */
  function open(role, given) {
    role = role === 'serveur' ? 'serveur' : 'cuisine';
    var store = given && given.merchant ? given : biz();
    if (open_) open_.close();
    css();
    var veil = document.createElement('div');
    veil.className = 'kda';
    veil.setAttribute('role', 'dialog'); veil.setAttribute('aria-modal', 'true'); veil.setAttribute('aria-labelledby', 'kda-title');
    veil.innerHTML = '<div class="kda-sheet">' +
      '<button type="button" class="kda-x" data-kda="close" aria-label="' + esc(t('close')) + '">' + icon('close') + '</button>' +
      '<div class="kda-head"><span class="kda-badge">' + icon(role === 'cuisine' ? 'restaurant' : 'room_service') + '</span><h2 id="kda-title">' + esc(t(role)) + '</h2></div>' +
      (store && store.name ? '<p class="kda-store">' + esc(store.name) + '</p>' : '') +
      '<p class="kda-lead">' + esc(t('lead' + role)) + '</p>' +
      '<div class="kda-grid"><div><ol class="kda-steps"><li>' + esc(t('step1')) + '</li><li>' + esc(t('step2')) + '</li><li>' + esc(t('step3')) + '</li></ol>' +
      '<p class="kda-note">' + esc(t('camera')) + ' ' + esc(t(role === 'cuisine' ? 'once' : 'many')) + '</p></div>' +
      '<div class="kda-card" aria-live="polite"><div class="kda-qr off" id="kda-qr"><span class="kda-wait">' + esc(t('making')) + '</span></div>' +
      '<div class="kda-code" id="kda-code" aria-label="' + esc(t('code')) + '">······</div><div class="kda-time" id="kda-time">&nbsp;</div>' +
      '<div class="kda-acts"><button type="button" data-kda="again">' + icon('refresh') + '<span>' + esc(t('again')) + '</span></button>' +
      '<button type="button" data-kda="copy">' + icon('content_copy') + '<span>' + esc(t('copy')) + '</span></button></div></div></div></div>';
    document.body.appendChild(veil);
    var prevFocus = document.activeElement;
    var state = { code: '', exp: 0, timer: 0, gen: 0 };
    function $(id) { return veil.querySelector('#' + id); }
    function close() {
      clearInterval(state.timer); state.gen++;
      document.removeEventListener('keydown', onKey, true);
      if (veil.parentNode) veil.parentNode.removeChild(veil);
      open_ = null;
      try { if (prevFocus && prevFocus.focus) prevFocus.focus(); } catch (_) {}
    }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    function paintTime() {
      var left = state.exp - Date.now(), el = $('kda-time');
      if (!el || !state.code) return;
      if (left <= 0) { el.textContent = t('expired'); el.classList.add('off'); $('kda-qr').classList.add('off'); clearInterval(state.timer); return; }
      var s = Math.ceil(left / 1000);
      el.textContent = t('valid') + ' ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }
    function fail(key) {
      state.code = ''; clearInterval(state.timer);
      $('kda-qr').classList.add('off'); $('kda-qr').innerHTML = '<p class="kda-err" style="color:#454B47">' + esc(t(key)) + '</p>';
      $('kda-code').textContent = '······'; $('kda-time').textContent = '';
    }
    function make() {
      var gen = ++state.gen;
      clearInterval(state.timer);
      $('kda-qr').classList.add('off'); $('kda-qr').innerHTML = '<span class="kda-wait">' + esc(t('making')) + '</span>';
      $('kda-time').classList.remove('off'); $('kda-time').innerHTML = '&nbsp;';
      var body = { role: role };
      if (store) { body.merchant = store.merchant; body.name = store.name; body.type = store.type || ''; }
      fetch('/api/pair/create', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { r: r, j: j }; }); })
        .then(function (x) {
          if (gen !== state.gen) return;
          if (x.r.status === 401 || x.r.status === 403) return fail('signin');
          if (x.j && x.j.error === 'pairing-role-unavailable') return fail('soon');
          if (!x.r.ok || !x.j || !x.j.ok || !/^\d{6}$/.test(String(x.j.code || ''))) return fail('failed');
          state.code = String(x.j.code); state.exp = Number(x.j.expires_ts) || (Date.now() + TTL);
          var qr = $('kda-qr');
          qr.classList.remove('off');
          qr.innerHTML = window.KiwiQR && window.KiwiQR.svg ? window.KiwiQR.svg(linkFor(role, state.code), { size: 240, margin: 1, ecl: 'M', dark: '#0A0F0D', light: '#FFFFFF' }) : '';
          $('kda-code').textContent = state.code;
          paintTime(); state.timer = setInterval(paintTime, 1000);
        })
        .catch(function () { if (gen === state.gen) fail('failed'); });
    }
    veil.addEventListener('click', function (e) {
      if (e.target === veil) { close(); return; }
      var b = e.target.closest('[data-kda]'); if (!b) return;
      var what = b.getAttribute('data-kda');
      if (what === 'close') close();
      else if (what === 'again') make();
      else if (what === 'copy' && state.code) {
        try { navigator.clipboard.writeText(state.code); } catch (_) {}
        var label = b.querySelector('span:last-child'); if (label) { label.textContent = t('copied'); setTimeout(function () { label.textContent = t('copy'); }, 1400); }
      }
    });
    document.addEventListener('keydown', onKey, true);
    try { veil.querySelector('.kda-x').focus(); } catch (_) {}
    make();
    open_ = { close: close };
    return open_;
  }

  window.KiwiDeviceAccess = { open: open, linkFor: linkFor };
  function register() {
    if (window.Kiwi && window.Kiwi.handlers) { window.Kiwi.handlers['device-access'] = function (_el, arg) { open(arg); }; return true; }
    return false;
  }
  if (!register()) document.addEventListener('DOMContentLoaded', register);
})();
