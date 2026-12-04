/* Équipe › « Appli employé » : l'appli arrive chez chaque personne en un geste.
 *   · un QR à scanner au comptoir ;
 *   · le lien, à copier ;
 *   · un message WhatsApp par personne qui a un téléphone (prénom, lien, et
 *     « connecte-toi avec ton e-mail et ton code personnel »), plus un message
 *     sans destinataire pour les autres.
 * Le code personnel n'est JAMAIS dans le message ni sur cet écran : il reste sur
 * le profil, montré à la seule personne (CLAUDE.md § 6). Chargé à la demande
 * par team/profile-ui.js › kt-employee-app ; rien ne tourne avant le clic. */
(function () {
  'use strict';
  const T = {
    fr: {
      title: 'Inviter l’équipe dans l’appli', tag: 'Appli employé',
      desc: 'Chacun ouvre ce lien sur son téléphone, puis se connecte avec son e-mail et son code personnel.',
      scan: 'À scanner au comptoir', copy: 'Copier le lien', copied: 'Lien copié', open: 'Ouvrir l’appli',
      people: 'Envoyer à chacun', none: 'Pas de téléphone sur sa fiche', noEmail: 'Ajoutez son e-mail sur sa fiche pour qu’il puisse se connecter',
      anyone: 'Autre personne (WhatsApp)', send: 'WhatsApp',
      msg: 'Bonjour {name}, voici l’appli employé de {shop} : {url}\nConnecte-toi avec ton e-mail et ton code personnel (celui de la caisse).',
      msgAny: 'Voici l’appli employé de {shop} : {url}\nConnecte-toi avec ton e-mail et ton code personnel (celui de la caisse).',
    },
    en: {
      title: 'Invite your team to the app', tag: 'Employee app',
      desc: 'Each person opens this link on their phone, then signs in with their e-mail and personal code.',
      scan: 'Scan at the counter', copy: 'Copy link', copied: 'Link copied', open: 'Open the app',
      people: 'Send to each person', none: 'No phone on their profile', noEmail: 'Add their e-mail on their profile so they can sign in',
      anyone: 'Someone else (WhatsApp)', send: 'WhatsApp',
      msg: 'Hello {name}, here is the {shop} employee app: {url}\nSign in with your e-mail and your personal code (the till one).',
      msgAny: 'Here is the {shop} employee app: {url}\nSign in with your e-mail and your personal code (the till one).',
    },
    ar: {
      title: 'دعوة الفريق إلى التطبيق', tag: 'تطبيق الموظف',
      desc: 'يفتح كل واحد هذا الرابط على هاتفه، ثم يدخل ببريده الإلكتروني ورمزه الشخصي.',
      scan: 'للمسح عند الصندوق', copy: 'نسخ الرابط', copied: 'تم نسخ الرابط', open: 'فتح التطبيق',
      people: 'أرسل لكل واحد', none: 'لا يوجد هاتف في بطاقته', noEmail: 'أضف بريده الإلكتروني في بطاقته ليتمكن من الدخول',
      anyone: 'شخص آخر (واتساب)', send: 'واتساب',
      msg: 'السلام {name}، هذا تطبيق الموظفين ديال {shop}: {url}\nدخل ببريدك الإلكتروني والرمز الشخصي ديالك (ديال الصندوق).',
      msgAny: 'هذا تطبيق الموظفين ديال {shop}: {url}\nدخل ببريدك الإلكتروني والرمز الشخصي ديالك (ديال الصندوق).',
    },
  };
  const lang = () => { try { return (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; } };
  const L = () => T[lang()] || T.fr;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] == null ? '' : v[k]));
  const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';

  /* 06 12 34 56 78 → 212612345678 ; +212 / 00212 gardés ; un autre pays en 00 aussi. */
  function waPhone(raw) {
    let d = String(raw || '').replace(/[^\d+]/g, '');
    if (d.startsWith('+')) d = d.slice(1);
    else if (d.startsWith('00')) d = d.slice(2);
    else if (/^0[5-7]\d{8}$/.test(d)) d = '212' + d.slice(1);
    return /^\d{8,15}$/.test(d) ? d : '';
  }
  function message(member, url, shop) {
    const n = first(member && member.name);
    return n ? fill(L().msg, { name: n, url, shop }) : fill(L().msgAny, { url, shop });
  }
  const wa = (phone, text) => 'https://wa.me/' + (phone || '') + '?text=' + encodeURIComponent(text);

  function css() {
    if (document.getElementById('kt-inv-css')) return;
    const s = document.createElement('style'); s.id = 'kt-inv-css';
    s.textContent = '.kt-inv{display:grid;gap:18px;align-content:start}.kt-inv section{margin:0;padding:0;min-height:0}.kt-inv-top{display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center}'
      + '.kt-inv-qr{width:148px;height:148px;border-radius:12px;background:#F7F5F0;padding:8px;box-sizing:border-box}.kt-inv-qr svg{width:100%;height:100%;display:block}'
      + '.kt-inv-k{font-size:12px;color:var(--n-500)}.kt-inv-url{font:12px/1.4 "JetBrains Mono",ui-monospace,monospace;overflow-wrap:anywhere;margin:4px 0 10px}'
      + '.kt-inv-acts{display:flex;flex-wrap:wrap;gap:8px}.kt-inv h4{margin:0 0 8px;font-size:13px;font-weight:600}'
      + '.kt-inv ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}.kt-inv li{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:40px;padding:6px 0;border-top:1px solid var(--n-200,rgba(10,15,13,.1))}'
      + '.kt-inv li .who{display:grid;min-width:0}.kt-inv li .who span{font-size:12px;color:var(--n-500)}'
      + '@media (max-width:480px){.kt-inv-top{grid-template-columns:1fr;justify-items:start}}';
    document.head.appendChild(s);
  }

  /* members : [{ name, phone, email }] — jamais de code. */
  function open({ url, shop, members, toast }) {
    const S = L();
    css();
    const qr = window.KiwiQR && window.KiwiQR.svg ? window.KiwiQR.svg(url, { size: 256, margin: 1 }) : '';
    const rows = (members || []).filter((m) => m && m.name).map((m) => {
      const p = waPhone(m.phone);
      const note = !m.email ? S.noEmail : !p ? S.none : '';
      const act = p ? `<a class="btn-slim" href="${esc(wa(p, message(m, url, shop)))}" target="_blank" rel="noopener" data-kt-inv-wa>${esc(S.send)}</a>` : '';
      return `<li><span class="who"><b>${esc(m.name)}</b>${note ? `<span>${esc(note)}</span>` : ''}</span>${act}</li>`;
    }).join('');
    const body = `<div class="kt-inv" dir="${lang() === 'ar' ? 'rtl' : 'ltr'}">
      <div class="kt-inv-top">${qr ? `<div class="kt-inv-qr" role="img" aria-label="${esc(S.scan)}">${qr}</div>` : ''}
        <div><div class="kt-inv-k">${esc(S.scan)}</div><div class="kt-inv-url" dir="ltr">${esc(url)}</div>
          <div class="kt-inv-acts"><button type="button" class="btn-slim" data-kt-inv-copy>${esc(S.copy)}</button>
          <a class="btn-slim" href="${esc(wa('', message(null, url, shop)))}" target="_blank" rel="noopener">${esc(S.anyone)}</a></div></div></div>
      ${rows ? `<section><h4>${esc(S.people)}</h4><ul>${rows}</ul></section>` : ''}
    </div>`;
    const foot = `<a class="kb atlas" href="${esc(url)}" target="_blank" rel="noopener">${esc(S.open)}</a>`;
    const m = window.Kiwi && window.Kiwi.modal ? window.Kiwi.modal({ title: S.title, tag: S.tag, desc: esc(S.desc), body, foot, width: 560 }) : null;
    const root = document.querySelector('.kiwi-modal .kt-inv');
    const copy = root && root.querySelector('[data-kt-inv-copy]');
    if (copy) copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); if (toast) toast(S.copied, { type: 'success' }); }
      catch (_) { const u = root.querySelector('.kt-inv-url'); const r = document.createRange(); r.selectNodeContents(u); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
    });
    return m;
  }

  window.KiwiTeamInvite = Object.freeze({ open, waPhone, message });
  /* profile-ui.js › kt-employee-app passes its data here; a stray data-action click carries no url and does nothing. */
  /* Loaded on click, after interactive.js made Kiwi.handlers: register there, never create Kiwi a second time. */
  const core = window.Kiwi;
  if (core && core.handlers) core.handlers['kt-invite-open'] = (opts) => (opts && typeof opts.url === 'string' ? open(opts) : null);
})();
