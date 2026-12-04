/* Kiwi · « Fermer quand même ? » pendant les horaires d'ouverture.
 *
 * Owner, 28 nov. 2026 : quand on ferme la caisse pendant les horaires réglés
 * dans le tableau de bord (Réglages › Mes établissements, window.KiwiHours),
 * la caisse demande « Fermer quand même ? ». Oui : on ferme, tout de suite.
 * Non : c'est un simple rappel, le service continue.
 *
 * Ce n'est qu'un rappel, jamais un verrou (« la clôture ne bloque jamais »,
 * 22 nov.) : sans horaires réglés, hors horaires, ou si ce fichier ne charge
 * pas, la fermeture part sans question. Les trois caisses (boutique, maison,
 * restaurant) le chargent au clic par import(), les pages étant à leur plafond
 * de balises <script>.
 *
 *   closeInHours({ go, stay, now })
 *     go   · ferme (appelé tout de suite hors horaires, ou sur « Fermer quand même »)
 *     stay · « Continuer le service » : referme l'écran de clôture
 */
const T = {
  fr: { title: 'Vous êtes encore ouvert', ask: 'Fermer quand même ?', body: (h) => `D'après vos horaires d'ouverture, vous êtes ouvert jusqu'à ${h}.`, close: 'Fermer quand même', stay: 'Continuer le service' },
  en: { title: 'You are still open', ask: 'Close anyway?', body: (h) => `Your opening hours say you are open until ${h}.`, close: 'Close anyway', stay: 'Keep serving' },
  ar: { title: 'ما زلتم في أوقات العمل', ask: 'الإغلاق رغم ذلك؟', body: (h) => `حسب أوقات العمل المسجّلة، المحل مفتوح حتى ${h}.`, close: 'الإغلاق رغم ذلك', stay: 'مواصلة الخدمة' },
};
const lang = () => { try { const l = window.KiwiCaisseLang && window.KiwiCaisseLang.get && window.KiwiCaisseLang.get(); return T[l] ? l : 'fr'; } catch (_) { return 'fr'; } };
/* L'heure de fermeture se lit à l'horloge du commerce, celle des horaires
   saisis, pas à celle de l'appareil (une tablette réglée sur Paris disait
   une heure de trop). */
const hhmm = (ms) => {
  const H = window.KiwiHours;
  if (H && typeof H.wall === 'function') { const d = new Date(H.wall(ms)); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* Ouvert maintenant d'après les horaires du commerce ? null quand on ne sait pas. */
export function openNow(now) {
  try {
    const H = window.KiwiHours;
    if (!H || !H.isConfigured || !H.isConfigured()) return null;
    const st = H.statusAt(now || Date.now());
    return st && st.known && st.open ? st : null;
  } catch (_) { return null; }
}

export function closeInHours(o) {
  const go = o && o.go, stay = (o && o.stay) || (() => {});
  const st = openNow(o && o.now);
  if (!st) { go && go(); return false; }
  const L = T[lang()];
  const old = document.getElementById('kiwi-close-hours'); if (old) old.remove();
  const v = document.createElement('div');
  v.id = 'kiwi-close-hours';
  v.className = 'cloture-veil is-open';
  v.style.zIndex = '330';
  v.setAttribute('role', 'alertdialog');
  v.setAttribute('aria-modal', 'true');
  v.setAttribute('aria-labelledby', 'kiwi-close-hours-title');
  if (lang() === 'ar') v.setAttribute('dir', 'rtl');
  v.innerHTML = `<div class="cloture-card" style="max-width:420px">
      <div class="clo-eyebrow">${esc(L.title)}</div>
      <div class="clo-title" id="kiwi-close-hours-title" style="font-size:22px">${esc(L.ask)}</div>
      <div class="clo-meta" style="white-space:normal;line-height:1.45">${esc(L.body(st.closesAt ? hhmm(st.closesAt) : '·'))}</div>
      <div class="clo-actions">
        <button class="clo-btn secondary" type="button" data-close-hours="stay"><span>${esc(L.stay)}</span></button>
        <button class="clo-btn primary" type="button" data-close-hours="go"><span>${esc(L.close)}</span></button>
      </div>
    </div>`;
  const done = (fn) => { v.remove(); document.removeEventListener('keydown', onKey, true); fn && fn(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(stay); } };
  v.querySelector('[data-close-hours="go"]').onclick = () => done(go);
  v.querySelector('[data-close-hours="stay"]').onclick = () => done(stay);
  v.addEventListener('click', (e) => { if (e.target === v) done(stay); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(v);
  try { v.querySelector('[data-close-hours="stay"]').focus(); } catch (_) {}
  return true;
}

