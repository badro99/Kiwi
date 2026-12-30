/* Kiwi · the till and its screens, under the living sky. Inert unless <html data-sky>.
 *
 * Two windows of today's, drawn here: the one behind the till's button at the top of the menu (caisse-link.js), and
 * the code that opens the kitchen screen or a waiter's phone and nothing else (device-access.js). They keep doing
 * the work: the code is made, timed and renewed by them, and is only shown here.
 * A shop without a kitchen is not offered a kitchen screen. In the sample no till can be linked, and it says so. */
(function () {
  'use strict';
  const F = window.KiwiSkyForm, K = F && F.kit, S = window.KiwiSkyDrawing; if (!F || !S) return; const root = document.documentElement, esc = F.esc;
  const W = {
    fr: { name: 'Caisse et écrans', sub: 'Relier la caisse, la cuisine, les serveurs', subT: 'Relier la caisse et les téléphones de l’équipe', on: 'Votre caisse est reliée', onS: 'Chaque vente arrive ici aussitôt.', away: 'Votre caisse ne répond pas', awayS: 'Éteinte, ou sans internet.', seen: 'Dernier signe {d}.', off: 'Reliez votre caisse', offS: 'Chaque vente arrivera ici aussitôt.', here: 'Ouvrir la caisse sur cet appareil', else_: 'Sur une tablette ou un terminal, ouvrez Kiwi Caisse et connectez-vous avec ce même compte.', kit: 'Écran de la cuisine', kitS: 'Un code pour la tablette seulement', wait: 'Téléphone d’un serveur', waitS: 'Chacun entre ensuite avec son code', team: 'Téléphone de l’équipe', list: 'Vos caisses', drop: 'Retirer', sure: 'Confirmer', was: 'Retirée', lone: 'Une caisse déjà en service apparaît ici à sa prochaine ouverture.', demo: 'Dans votre propre établissement, la caisse et les écrans se relient d’ici.', kitT: 'Il ouvre l’écran de la cuisine, jamais la caisse ni ce tableau de bord.', waitT: 'Il ouvre l’app de l’équipe. Chacun entre ensuite avec son e-mail et son code.', valid: 'Encore {t}', dead: 'Ce code a expiré', steps: ['Sur l’appareil, ouvrez Kiwi Pro.', 'Touchez « Cuisine ou serveur ».', 'Scannez ce carré, ou tapez le code.'], cam: 'Sans l’app, l’appareil photo suffit.', once: 'Il sert une fois, pour un seul écran.', many: 'Toute l’équipe peut le scanner pendant quinze minutes.', at: 'à', le: 'le ' },
    en: { name: 'Till and screens', sub: 'Link the till, the kitchen, the waiters', subT: 'Link the till and the team’s phones', on: 'Your till is linked', onS: 'Every sale arrives here at once.', away: 'Your till is not answering', awayS: 'Switched off, or offline.', seen: 'Last seen {d}.', off: 'Link your till', offS: 'Every sale will arrive here at once.', here: 'Open the till on this device', else_: 'On a tablet or a terminal, open Kiwi Till and sign in with this same account.', kit: 'Kitchen screen', kitS: 'A code for the tablet only', wait: 'A waiter’s phone', waitS: 'Each person then signs in with their code', team: 'The team’s phones', list: 'Your tills', drop: 'Remove', sure: 'Confirm', was: 'Removed', lone: 'A till already in use appears here the next time it opens.', demo: 'In your own shop, the till and the screens are linked from here.', kitT: 'It opens the kitchen screen, never the till or this dashboard.', waitT: 'It opens the team app. Each person then signs in with their email and code.', valid: '{t} left', dead: 'This code has expired', steps: ['On the device, open Kiwi Pro.', 'Tap “Kitchen or waiter”.', 'Scan this square, or type the code.'], cam: 'Without the app, the camera is enough.', once: 'It works once, for one screen.', many: 'The whole team can scan it for fifteen minutes.', at: 'at', le: '' },
    ar: { name: 'الصندوق والشاشات', sub: 'ربط الصندوق والمطبخ والنادلين', subT: 'ربط الصندوق وهواتف الفريق', on: 'صندوقك مرتبط', onS: 'كل عملية بيع تصل إلى هنا فوراً.', away: 'صندوقك لا يستجيب', awayS: 'مطفأ أو بلا إنترنت.', seen: 'آخر ظهور {d}.', off: 'اربط صندوقك', offS: 'ستصل كل عملية بيع إلى هنا فوراً.', here: 'فتح الصندوق على هذا الجهاز', else_: 'على لوحة أو جهاز آخر، افتح Kiwi Caisse وسجّل الدخول بهذا الحساب نفسه.', kit: 'شاشة المطبخ', kitS: 'رمز للوحة فقط', wait: 'هاتف نادل', waitS: 'ثم يدخل كل واحد برمزه', team: 'هواتف الفريق', list: 'صناديقك', drop: 'إزالة', sure: 'تأكيد', was: 'أزيل', lone: 'الصندوق المستعمل حالياً يظهر هنا عند فتحه القادم.', demo: 'في منشأتك الخاصة، يُربط الصندوق والشاشات من هنا.', kitT: 'يفتح شاشة المطبخ، ولا يفتح الصندوق ولا لوحة التحكم هذه.', waitT: 'يفتح تطبيق الفريق، ثم يدخل كل واحد ببريده ورمزه.', valid: 'متبقٍ {t}', dead: 'انتهت صلاحية هذا الرمز', steps: ['على الجهاز، افتح Kiwi Pro.', 'اضغط «المطبخ أو النادل».', 'امسح هذا المربع أو اكتب الرمز.'], cam: 'بدون التطبيق، تكفي الكاميرا.', once: 'يُستعمل مرة واحدة لشاشة واحدة.', many: 'يمكن للفريق كله مسحه خلال خمس عشرة دقيقة.', at: 'على', le: 'يوم ' }
  }, w = (k, o) => Object.entries(o || {}).reduce((s, [a, b]) => s.replace('{' + a + '}', b), (W[root.lang] || W.fr)[k]);
  const V = () => window.KiwiVenue, eats = () => ((V() && V().getVenueType && V().getVenueType()) || 'restaurant') === 'restaurant', sample = () => root.classList.contains('kiwi-local-demo') && !window.KiwiEnv.isReal();

  /* ── how the till is: what it says of itself (its button in the menu), else what this browser remembers ── */
  const state = (d) => { const c = document.getElementById('kcl-chip'), s = c && c.dataset.state; const t = s || (d.querySelector('.kcl-status.on') ? 'on' : 'off'); /* some tills give no sign between two sales: they are known, and that is all that is said */ return t === 'off' && d.querySelector('.kcl-dev:not(.off)') ? 'known' : t; };
  const when = (t) => { const d = new Date(t), n = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(t).setHours(12, 0, 0, 0)) / 864e5), l = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[root.lang] || 'fr-FR', h = d.toLocaleTimeString(l, { hour: '2-digit', minute: '2-digit' }); return (n ? w('le') + d.toLocaleDateString(l, { day: 'numeric', month: 'long' }) + ' ' : '') + w('at') + '\u00a0' + h; };
  const last = () => { const p = window.KiwiTillPresence; return p && p.seen ? ' ' + w('seen', { d: when(p.seen) }) : ''; };

  F.add('.kcl-status', { w: 560, main: '#kcl-open', title: (d) => w(sample() || state(d) === 'known' ? 'name' : state(d)), sub: (d) => { if (sample()) return w('demo'); const s = state(d); return w((s === 'known' ? 'on' : s) + 'S') + (s === 'away' ? last() : ''); }, on: [
    ['.kcl-lead,.kcl-status', () => null],
    ['#kcl-open', (e) => ({ k: 'act', el: e, t: w('here') })],
    ['.kcl-hint', (e) => ({ k: 'text', el: e, t: w('else_') })],
    ['.kcl-staff', (e, a) => { const [k, s] = a.$$('button', e), L = []; if (k && eats()) L.push({ el: k, t: w('kit'), s: w('kitS'), ic: a.mi('tablet_mac'), off: sample() }); if (s) L.push({ el: s, t: w(eats() ? 'wait' : 'team'), s: w('waitS'), ic: a.mi('smartphone'), off: sample() }); return K.go(L, { cls: sample() ? 'still' : '', find: false }); }],
    ['.kcl-devices', (e, a) => {
      if (e.hidden) return null; const R = a.$$('.kcl-dev', e), one = (r) => { const b = a.$('button', r), c = a.$('code', r); return { k: 'took', el: r, t: a.tx(a.$('b', r), 'code'), s: [a.tx(a.$('small', r)).replace(/^./, (x) => x.toUpperCase()), c ? a.tx(c).replace(/^·+/, 'n°\u00a0') : ''].filter(Boolean).join(S.CM), btns: b ? [K.btn(b, w(b.matches('.kcl-confirm') ? 'sure' : 'drop'))] : [] }; };
      return [{ k: 'head', el: a.$('h4', e), t: w('list') }, ...(R.length ? R.map(one) : [{ k: 'text', el: a.$('p', e), t: w('lone') }])];
    }]] });

  /* ── the code of a screen ── */
  const role = (d) => (/room_service/.test(d.querySelector('.kda-badge').innerHTML) ? 'wait' : 'kit');
  F.add('.kda-sheet', { w: 720, title: (d) => w(role(d) === 'kit' ? 'kit' : eats() ? 'wait' : 'team'), sub: (d) => w(role(d) + 'T'), on: [
    ['.kda-x,.kda-head,.kda-store,.kda-lead', () => null],
    ['.kda-grid', (e, a) => {
      const [again, copy] = a.$$('.kda-acts button', e), svg = a.$('.kda-qr svg', e), bad = a.$('.kda-err', e), code = a.tx(a.$('.kda-code', e)), ready = !!svg && /^\d+$/.test(code), old = a.$('.kda-qr', e).matches('.off'), r = role(e.closest('.kda')), btn = (n, i, t) => `<button type="button" data-b="${n}">${a.mi(i)}<span>${esc(t)}</span></button>`;
      return { k: 'own', el: e, cls: 'wide fm-cod', btns: [again, copy], html: `<div class="q${ready && !old ? '' : ' no'}">${ready ? svg.outerHTML : bad ? `<p role="alert">${esc(a.tx(bad))}</p>` : '<i class="ld"></i>'}</div><div class="t">${ready ? `<b dir="ltr">${esc(code.slice(0, 3))}<i></i>${esc(code.slice(3))}</b>` : ''}<small data-left></small><p class="bs">${ready && !old ? btn(1, 'content_copy', a.tx(copy)) : ''}${ready || bad ? btn(0, 'refresh', a.tx(again)) : ''}</p><ol>${w('steps').map((x) => `<li>${esc(x)}</li>`).join('')}</ol><p class="n">${esc(w('cam'))} ${esc(w(r === 'kit' ? 'once' : 'many'))}</p></div>` };
    }]],
  /* the time that is left moves every second: only its own words are written again */
  live(host, d) { const l = host.querySelector('[data-left]'), t = d.querySelector('.kda-time'), m = t && /\d+:\d+/.exec(t.textContent), s = m ? w('valid', { t: m[0] }) : t && t.matches('.off') ? w('dead') : ''; if (l && l.textContent !== s) l.textContent = s; } });

  /* ── the way to it: a line of the settings (page-set.js) and the guides that speak of the tills (page-help.js) ── */
  function open(from) {
    const L = window.KiwiCaisseLink; if (!sample()) { if (L) L.openPanel(); return; }
    window.Kiwi.drawer({ title: w('name'), body: '<div class="kcl-status"></div><section class="kcl-staff"><button type="button"></button><button type="button"></button></section>' });
  }
  addEventListener('kiwi:till', (e) => { const d = e.detail || {}, L = window.KiwiCaisseLink; if (d.take && (sample() || L && L.currentBiz && L.currentBiz())) d.take({ name: w('name'), sub: w(eats() ? 'sub' : 'subT'), ic: F.mi('tablet_mac'), open }); });
})();
