/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Mon profil, the three actions that used to claim things they did not
 * do (Fable review, 30 Nov 2026):
 *   · « Mot de passe › Modifier » said a link had gone out by SMS. Kiwi has no
 *     SMS: it now changes the password for real (functions/auth/password.js).
 *   · « Rétrograder » / « Résilier » wrote kiwiSet:plan on the device and said
 *     « Demande enregistrée ». A real account now sends a support ticket and
 *     shows its reference; the demo says it sent nothing.
 * account.js renders the rows; this file owns what they do.
 * ─────────────────────────────────────────────────────────────────────────── */
(() => {
  'use strict';
  const Kiwi = window.Kiwi;
  if (!Kiwi) return;
  const handlers = Kiwi.handlers;
  const lang = () => (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pick = (o) => (o && (o[lang()] != null ? o[lang()] : o.fr)) || '';
  const isReal = () => !!(window.KiwiEnv?.isReal?.() || window.KiwiMe);
  const meVal = (k) => { try { return (window.KiwiMe && window.KiwiMe[k]) || ''; } catch (_) { return ''; } };
  const PLAN_LADDER = ['basic', 'plus', 'pro', 'ultra', 'ultimate'];
  const PLAN_INFO = { basic: { name: 'Kiwi Basic' }, plus: { name: 'Kiwi Plus' }, pro: { name: 'Kiwi Pro' }, ultra: { name: 'Kiwi Ultra' }, ultimate: { name: 'Kiwi Ultimate' } };
  const curPlan = () => { try { return localStorage.getItem('kiwiSet:plan') || 'pro'; } catch (_) { return 'pro'; } };
  const realPlan = () => { const raw = String(window.KiwiVenue?.getPlan?.() || '').toLowerCase(); return PLAN_LADDER.find((id) => raw.includes(id)) || ''; };

  const PW_FIELDS = {
    current: { k: 'current', ac: 'current-password', label: { fr: 'Mot de passe actuel', en: 'Current password', ar: 'كلمة المرور الحالية' } },
    next: { k: 'next', ac: 'new-password', label: { fr: 'Nouveau mot de passe (10 caractères au moins)', en: 'New password (at least 10 characters)', ar: 'كلمة المرور الجديدة (10 أحرف على الأقل)' } },
  };

  /* ── Mot de passe › Modifier, en connaissant l'actuel. ── */
  function changePassword() {
    if (!isReal()) { Kiwi.toast(pick({ fr: 'Démo : aucun mot de passe à changer.', en: 'Demo: no password to change.', ar: 'عرض تجريبي: لا توجد كلمة مرور لتغييرها.' }), { type: 'info', force: true }); return; }
    const fld = 'width:100%;padding:11px 13px;border:1px solid var(--n-200);border-radius:10px;font-family:var(--sans);font-size:14px;color:var(--ink);background:var(--surface);box-sizing:border-box;';
    const lbl = 'display:block;font-size:12px;font-weight:500;color:var(--n-600);margin:16px 0 6px;';
    const inp = ({ k, ac, label: t }) => `<label style="${lbl}" for="accpw-${k}">${esc(pick(t))}</label><input class="acc-f" id="accpw-${k}" data-pw="${k}" type="password" autocomplete="${ac}" maxlength="200" style="${fld}"/>`;
    const m = Kiwi.modal({
      tag: pick({ fr: 'SÉCURITÉ', en: 'SECURITY', ar: 'الأمان' }), title: pick({ fr: 'Changer de mot de passe', en: 'Change password', ar: 'تغيير كلمة المرور' }), width: 460,
      body: inp(PW_FIELDS.current)
        + inp(PW_FIELDS.next)
        + `<label style="display:flex;gap:10px;align-items:flex-start;margin-top:16px;font-size:13px;color:var(--n-600);line-height:1.45;"><input type="checkbox" data-pw-others style="margin-top:3px;"/><span>${esc(pick({ fr: 'Déconnecter aussi mes autres appareils. Une caisse ouverte avec ce compte devra se reconnecter.', en: 'Also sign out my other devices. A till open with this account will need to sign in again.', ar: 'تسجيل الخروج من أجهزتي الأخرى أيضاً. أي صندوق مفتوح بهذا الحساب سيحتاج إلى تسجيل الدخول من جديد.' }))}</span></label>`
        + '<p data-pw-err role="alert" style="color:var(--danger,#b42318);font-size:13px;margin:12px 0 0;min-height:18px;"></p>',
      foot: `<button class="kb atlas" data-pw-save type="button" style="width:100%;justify-content:center;padding:12px;font-size:15px;">${esc(pick({ fr: 'Changer le mot de passe', en: 'Change password', ar: 'تغيير كلمة المرور' }))}</button>`,
    });
    const err = m.el.querySelector('[data-pw-err]');
    const WHY = { 'wrong-current': { fr: 'Le mot de passe actuel ne correspond pas.', en: 'The current password does not match.', ar: 'كلمة المرور الحالية غير صحيحة.' }, short: { fr: 'Le nouveau mot de passe doit faire 10 caractères au moins.', en: 'The new password needs at least 10 characters.', ar: 'يجب أن تتكون كلمة المرور الجديدة من 10 أحرف على الأقل.' }, common: { fr: 'Ce mot de passe est trop courant. Choisissez une phrase à vous.', en: 'This password is too common. Pick a phrase of your own.', ar: 'كلمة المرور هذه شائعة جداً. اختر عبارة خاصة بك.' }, personal: { fr: 'Évitez votre e-mail ou le nom du commerce.', en: 'Avoid your e-mail or business name.', ar: 'تجنب بريدك الإلكتروني أو اسم المحل.' }, same: { fr: 'Le nouveau mot de passe est le même que l’actuel.', en: 'The new password is the same as the current one.', ar: 'كلمة المرور الجديدة هي نفسها الحالية.' }, auth: { fr: 'Votre session a expiré. Reconnectez-vous puis recommencez.', en: 'Your session expired. Sign in again and retry.', ar: 'انتهت جلستك. سجّل الدخول من جديد ثم أعد المحاولة.' } };
    m.el.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-pw-save]'); if (!btn || btn.disabled) return;
      const val = (k) => m.el.querySelector(`[data-pw="${k}"]`).value;
      btn.disabled = true; err.textContent = '';
      let j = {}, ok = false;
      try { const r = await fetch('/auth/password', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: val('current'), password: val('next'), signOutOthers: m.el.querySelector('[data-pw-others]').checked }) }); j = await r.json().catch(() => ({})); ok = r.ok && j.ok === true; } catch (_) {}
      btn.disabled = false;
      if (!ok) { err.textContent = pick(WHY[j.reason] || WHY[j.error] || { fr: 'Mot de passe inchangé. Vérifiez la connexion et réessayez.', en: 'Password unchanged. Check your connection and retry.', ar: 'لم تتغير كلمة المرور. تحقق من الاتصال وأعد المحاولة.' }); return; }
      m.close();
      Kiwi.toast(pick({ fr: 'Mot de passe changé', en: 'Password changed', ar: 'تم تغيير كلمة المرور' }), { type: 'success', force: true });
    });
  }

  /* ── Changement de formule / résiliation: a support ticket, the queue
   * upgrade-plan and the help centre use. Never a local plan. ── */
  function planChangeModal(kind) {
    const cancel = kind === 'cancel';
    const ti = PLAN_INFO[PLAN_LADDER[Math.max(0, PLAN_LADDER.indexOf(curPlan()) - 1)]];
    const m = Kiwi.modal({
      tag: pick(cancel ? { fr: 'RÉSILIATION', en: 'CANCELLATION', ar: 'إلغاء الاشتراك' } : { fr: 'CHANGEMENT DE FORMULE', en: 'PLAN CHANGE', ar: 'تغيير الباقة' }),
      title: cancel ? pick({ fr: 'Résilier votre abonnement\u202f?', en: 'Cancel your subscription?', ar: 'إلغاء اشتراكك؟' }) : pick({ fr: `Passer à ${ti.name}\u202f?`, en: `Switch to ${ti.name}?`, ar: `الانتقال إلى ${ti.name}؟` }), width: 460,
      body: `<p style="font-size:14px; color:var(--n-600); line-height:1.6; margin:0;">${esc(pick({
        fr: 'Votre demande part à l’équipe Kiwi, qui vous répond par e-mail pour la confirmer. Rien ne s’arrête ni ne change avant cette réponse : vos caisses et vos données restent ouvertes.',
        en: 'Your request goes to the Kiwi team, who reply by e-mail to confirm it. Nothing stops or changes before that reply: your tills and data stay open.',
        ar: 'يصل طلبك إلى فريق Kiwi الذي يرد عليك بالبريد الإلكتروني لتأكيده. لا شيء يتوقف أو يتغير قبل هذا الرد: صناديقك وبياناتك تبقى مفتوحة.' }))}</p>`,
      foot: `<button class="kb ghost" data-cancel type="button" style="flex:1;justify-content:center;">${esc(cancel ? pick({ fr: 'Garder mon abonnement', en: 'Keep my plan', ar: 'الاحتفاظ باشتراكي' }) : pick({ fr: 'Retour', en: 'Back', ar: 'رجوع' }))}</button><button class="kb atlas" data-confirm type="button" style="flex:1;justify-content:center;">${esc(pick({ fr: 'Envoyer la demande', en: 'Send the request', ar: 'إرسال الطلب' }))}</button>`,
    });
    m.el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-cancel]')) { m.close(); return; }
      const btn = e.target.closest('[data-confirm]'); if (!btn || btn.disabled) return;
      if (!isReal()) { m.close(); Kiwi.toast(pick({ fr: 'Démo : aucune demande envoyée', en: 'Demo: no request sent', ar: 'عرض تجريبي: لم يُرسل أي طلب' }), { type: 'info', force: true }); return; }
      const merchant = (() => { try { return window.KiwiCloudDoc?.currentSlug?.() || ''; } catch (_) { return ''; } })(), email = String(meVal('email') || '').trim();
      btn.disabled = true;
      let j = null;
      try { const r = await fetch('/api/support/tickets', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant, channel: 'email', contact: email, summary: `${cancel ? 'Demande de résiliation de l’abonnement' : 'Demande de passage à ' + ti.name} (formule actuelle : ${realPlan() || 'inconnue'}). Demande faite depuis Mon profil, à confirmer avec le commerçant avant tout changement.`, client: { page: 'dashboard/account-cancel', language: document.documentElement.lang || 'fr', online: navigator.onLine } }) }); const b = await r.json().catch(() => null); if (r.ok && b && b.ok && b.ticket) j = b; } catch (_) {}
      btn.disabled = false;
      if (!j) { Kiwi.toast(pick({ fr: 'Demande non envoyée', en: 'Request not sent', ar: 'لم يُرسل الطلب' }), { type: 'warning', force: true, desc: pick({ fr: 'Écrivez-nous depuis le Centre d’aide.', en: 'Write to us from the Help centre.', ar: 'راسلنا من مركز المساعدة.' }) }); return; }
      m.close();
      Kiwi.toast(pick({ fr: `Demande de résiliation envoyée · ${j.ticket.reference}`, en: `Cancellation request sent · ${j.ticket.reference}`, ar: `تم إرسال طلب الإلغاء · ${j.ticket.reference}` }), { type: 'success', force: true, desc: pick({ fr: `L’équipe Kiwi vous répond à ${email}.`, en: `The Kiwi team will reply to ${email}.`, ar: `سيرد فريق Kiwi على ${email}.` }) });
    });
  }
  handlers['account-change-pw'] = changePassword;
  /* Confirmer l'adresse e-mail (functions/auth/verify-email.js) : renvoyer le lien,
     et dire ce que le lien ouvert depuis l'e-mail a donné (?email=verified|expired). */
  handlers['account-verify-email'] = async (el) => {
    if (el) el.setAttribute('aria-disabled', 'true');
    let j = null;
    try { const r = await fetch('/auth/verify-email', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' }); j = await r.json().catch(() => null); if (!r.ok) j = null; } catch (_) {}
    if (el) el.removeAttribute('aria-disabled');
    if (j && j.verified) { if (window.KiwiMe) window.KiwiMe.emailVerified = true; Kiwi.toast(pick({ fr: 'Adresse déjà confirmée', en: 'Address already confirmed', ar: 'العنوان مؤكَّد مسبقاً' }), { type: 'success' }); return; }
    if (j && j.sent) { Kiwi.toast(pick({ fr: 'Lien envoyé', en: 'Link sent', ar: 'تم إرسال الرابط' }), { type: 'success', desc: pick({ fr: `Ouvrez l’e-mail envoyé à ${meVal('email')}.`, en: `Open the e-mail sent to ${meVal('email')}.`, ar: `افتح الرسالة المرسلة إلى ${meVal('email')}.` }) }); return; }
    if (j && j.wait) { Kiwi.toast(pick({ fr: 'Un lien vient de partir', en: 'A link was just sent', ar: 'أُرسل رابط للتو' }), { type: 'info', desc: pick({ fr: 'Attendez deux minutes avant d’en demander un autre.', en: 'Wait two minutes before asking for another.', ar: 'انتظر دقيقتين قبل طلب رابط آخر.' }) }); return; }
    Kiwi.toast(pick({ fr: 'Lien non envoyé', en: 'Link not sent', ar: 'لم يُرسل الرابط' }), { type: 'warning', force: true, desc: pick({ fr: 'Réessayez plus tard ou écrivez au support Kiwi sur WhatsApp.', en: 'Try again later or message Kiwi support on WhatsApp.', ar: 'أعد المحاولة لاحقاً أو راسل دعم Kiwi عبر واتساب.' }) });
  };
  try {
    const q = new URLSearchParams(location.search), st = q.get('email');
    if (st === 'verified' || st === 'expired') {
      q.delete('email'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
      setTimeout(() => {
        if (st === 'verified') { if (window.KiwiMe) window.KiwiMe.emailVerified = true; Kiwi.toast(pick({ fr: 'Adresse e-mail confirmée', en: 'E-mail address confirmed', ar: 'تم تأكيد البريد الإلكتروني' }), { type: 'success' }); }
        else Kiwi.toast(pick({ fr: 'Lien expiré ou déjà remplacé', en: 'Link expired or replaced', ar: 'الرابط منتهي أو مُستبدَل' }), { type: 'warning', desc: pick({ fr: 'Demandez-en un nouveau depuis Mon profil.', en: 'Ask for a new one from My profile.', ar: 'اطلب رابطاً جديداً من ملفي الشخصي.' }) });
      }, 1200);
    }
  } catch (_) {}
  handlers['account-plan-downgrade'] = () => planChangeModal('down');
  handlers['account-plan-cancel'] = () => planChangeModal('cancel');
})();
