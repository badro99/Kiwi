/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Réservations › « Lien de réservation », la feuille de partage.
 *
 * La feuille ne savait que copier le lien (note Fable du 30 nov. 2026, 6,5/7) :
 * pas de QR à poser sur la table ou la vitrine, pas de WhatsApp, pas de bouton
 * pour le site du commerce. Elle montre maintenant :
 *   · le QR du lien (assets/qrcode.js, scannable), téléchargeable en SVG pour
 *     l'imprimer à la taille voulue ;
 *   · « Envoyer sur WhatsApp » (wa.me, le commerçant choisit à qui) ;
 *   · le lien à copier, et un bouton HTML prêt à coller sur un site.
 * Rien ne part tout seul, rien ne coûte : wa.me ouvre WhatsApp, c'est tout.
 *
 * assets/reservations.js lance l'évènement annulable « kiwi-booking-share »
 * avec le lien ; cette feuille l'annule et s'ouvre. Sans ce fichier,
 * l'ancienne feuille (copier / ouvrir) reste là.
 * ─────────────────────────────────────────────────────────────────────────── */
(() => {
  'use strict';
  const lang = () => { try { const l = window.KiwiI18n?.getLang?.(); return ['fr', 'en', 'ar'].includes(l) ? l : 'fr'; } catch (_) { return 'fr'; } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const C = {
    fr: { title: 'Votre lien de réservation', body: 'Vos clients réservent sur ce lien, avec les mêmes disponibilités que ce tableau de bord.', copy: 'Copier le lien', copied: 'Lien copié', open: 'Ouvrir', wa: 'Envoyer sur WhatsApp', waText: (n, l) => `Réservez chez ${n} en ligne : ${l}`, qr: 'Télécharger le QR', qrHint: 'À imprimer pour la vitrine, les tables ou la carte.', qrSaved: 'QR téléchargé', site: 'Bouton pour votre site', siteHint: 'Collez ce code sur votre site : il ouvre la même page.', siteCopy: 'Copier le code', siteCopied: 'Code copié', book: 'Réserver' },
    en: { title: 'Your booking link', body: 'Your customers book on this link, with the same availability as this dashboard.', copy: 'Copy link', copied: 'Link copied', open: 'Open', wa: 'Send on WhatsApp', waText: (n, l) => `Book at ${n} online: ${l}`, qr: 'Download the QR', qrHint: 'Print it for the window, the tables or the menu.', qrSaved: 'QR downloaded', site: 'Button for your website', siteHint: 'Paste this code on your website: it opens the same page.', siteCopy: 'Copy the code', siteCopied: 'Code copied', book: 'Book' },
    ar: { title: 'رابط الحجز الخاص بك', body: 'يحجز زبناؤك عبر هذا الرابط، بنفس المواعيد المتاحة في لوحة التحكم.', copy: 'نسخ الرابط', copied: 'تم نسخ الرابط', open: 'فتح', wa: 'إرسال عبر واتساب', waText: (n, l) => `احجز عند ${n} عبر الإنترنت: ${l}`, qr: 'تنزيل رمز QR', qrHint: 'اطبعه للواجهة أو الطاولات أو قائمة الطعام.', qrSaved: 'تم تنزيل رمز QR', site: 'زر لموقعك', siteHint: 'الصق هذا الرمز في موقعك: يفتح نفس الصفحة.', siteCopy: 'نسخ الرمز', siteCopied: 'تم نسخ الرمز', book: 'احجز' },
  };
  const bizName = () => { try { const v = window.KiwiVenue?.getCurrentVenueData?.() || {}; return v.fullDisplay || v.name || 'Kiwi'; } catch (_) { return 'Kiwi'; } };
  const copyText = async (text) => { try { await navigator.clipboard.writeText(text); return true; } catch (_) { return false; } };

  /* The saved, printed QR and the button pasted on another site never follow our
   * dark theme: they take the LIGHT brand tokens of assets/tokens.css (--ink,
   * --paper, --atlas), never a pure white. tools/booking-share-browser-test.mjs
   * holds them equal to tokens.css. */
  const BRAND = Object.freeze({ ink: '#0A0F0D', paper: '#F7F5F0', atlas: '#0B6E4F' });
  /* The same QR at another size: only the SVG's width and height move. */
  const sized = (svg, px) => String(svg).replace(/width="\d+" height="\d+"/, () => 'width="' + px + '" height="' + px + '"');
  function open(link) {
    const Kiwi = window.Kiwi;
    const T = C[lang()];
    const name = bizName();
    const qr = window.KiwiQR?.svg ? window.KiwiQR.svg(link, { size: 196, margin: 2, ecl: 'M', dark: BRAND.ink, light: BRAND.paper }) : '';
    const snippet = `<a href="${esc(link)}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 22px;border-radius:10px;background:${BRAND.atlas};color:${BRAND.paper};font:600 15px/1 system-ui,sans-serif;text-decoration:none">${esc(T.book)} · ${esc(name)}</a>`;
    const wa = 'https://wa.me/?text=' + encodeURIComponent(T.waText(name, link));
    const m = Kiwi.modal({
      title: T.title, desc: esc(T.body), width: 580,
      body: `<div class="kr-share" data-bshare>
        <div class="kr-share-url">${esc(link)}</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">
          <button type="button" class="kr-btn ghost" data-bs-copy>${esc(T.copy)}</button>
          <a class="kr-btn ghost" data-bs-wa href="${esc(wa)}" target="_blank" rel="noopener">${esc(T.wa)}</a>
          <a class="kr-btn primary" href="${esc(link)}" target="_blank" rel="noopener">${esc(T.open)}</a>
        </div>
        ${qr ? `<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding-top:14px;border-top:1px solid var(--n-200);">
          <div data-bs-qr style="width:132px;height:132px;flex-shrink:0;border-radius:10px;overflow:hidden;background:${BRAND.paper};">${sized(qr, 132)}</div>
          <div style="flex:1;min-width:180px;display:flex;flex-direction:column;gap:10px;align-items:flex-start;">
            <span style="font-size:13px;color:var(--n-600);line-height:1.5;">${esc(T.qrHint)}</span>
            <button type="button" class="kr-btn ghost" data-bs-qrsave>${esc(T.qr)}</button>
          </div>
        </div>` : ''}
        <div style="display:flex;flex-direction:column;gap:8px;padding-top:14px;border-top:1px solid var(--n-200);">
          <span style="font-size:13px;font-weight:600;color:var(--ink);">${esc(T.site)}</span>
          <span style="font-size:12.5px;color:var(--n-600);">${esc(T.siteHint)}</span>
          <textarea readonly data-bs-snippet rows="4" dir="ltr" style="width:100%;box-sizing:border-box;font:500 11.5px/1.5 var(--mono);padding:10px;border:1px solid var(--n-200);border-radius:10px;background:var(--paper-soft);color:var(--ink);resize:none;">${esc(snippet)}</textarea>
          <div style="display:flex;justify-content:flex-end;"><button type="button" class="kr-btn ghost" data-bs-sitecopy>${esc(T.siteCopy)}</button></div>
        </div>
      </div>`,
    });
    m.el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-bs-copy]')) { if (await copyText(link)) Kiwi.toast(T.copied, { type: 'success' }); return; }
      if (e.target.closest('[data-bs-sitecopy]')) { if (await copyText(snippet)) Kiwi.toast(T.siteCopied, { type: 'success' }); return; }
      if (e.target.closest('[data-bs-qrsave]') && qr) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([sized(qr, 1024)], { type: 'image/svg+xml' }));
        a.download = 'qr-reservation.svg';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        Kiwi.toast(T.qrSaved, { type: 'success' });
      }
    });
  }

  document.addEventListener('kiwi-booking-share', (e) => {
    const link = e && e.detail && e.detail.link;
    if (!link || !window.Kiwi || !window.Kiwi.modal) return;
    e.preventDefault();
    open(String(link));
  });
})();
