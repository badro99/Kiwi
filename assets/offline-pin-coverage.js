/* Identity-only coverage notice. Never receives verifier material. */
/* « 25 décembre à 07:52 », in the till's language: the device's own format read « 12/25/2026, 7:52:46 AM ». */
function until(ts) {
  const lang = String((typeof document !== 'undefined' && document.documentElement.lang) || 'fr').slice(0, 2);
  return new Date(ts).toLocaleString({ ar: 'ar-MA', en: 'en-GB' }[lang] || 'fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}
export function coverageText(names, tr, available = true, endsAt = null) {
  if (!available) return tr('Ouverture sans internet indisponible sur ce navigateur. Une connexion est nécessaire.');
  /* Plain words (owner, 2026-10-27): who can open this till without internet,
     and what the others must do first. */
  return (names.length
    ? tr('Sans internet, ces employés peuvent ouvrir la caisse :') + ' ' + names.join(', ') + ' ' + tr('(72 heures au plus).') + ' ' +
      tr('Les autres doivent entrer leur code une fois avec internet.')
    : tr('Sans internet, personne ne peut encore ouvrir cette caisse.') + ' ' +
      tr('Chaque employé doit d’abord entrer son code une fois avec internet.')) +
    (endsAt ? ' ' + tr('Jusqu’au') + ' ' + until(endsAt) : '');
}
export function showCoverage(screen, names, tr, available = true, endsAt = null) {
  if (!screen) return;
  /* Online with nobody covered yet, the notice read as an error on a working
     till (« personne ne peut encore ouvrir cette caisse » under a full Wi-Fi
     bar, owner's screenshot 2026-12-02), and it changes nothing: entering a
     code now is exactly what covers that person. It shows the moment the
     connection drops, and whenever someone is covered (who can, and until when). */
  const paint = () => {
    const old = screen.querySelector('[data-offline-coverage]');
    if (old) old.remove();
    if (available && !names.length && !(typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    const notice = document.createElement('p');
    notice.setAttribute('data-offline-coverage', '');
    notice.style.cssText = 'font-size:12px;line-height:1.5;max-width:40ch;margin:12px auto;overflow-wrap:anywhere;';
    notice.textContent = coverageText(names, tr, available, endsAt);
    (screen.querySelector('.pin-card') || screen).appendChild(notice);
  };
  paint();
  if (!screen.__kiwiCoverageNet && typeof window !== 'undefined') {
    screen.__kiwiCoverageNet = true;
    const again = () => { if (typeof screen.__kiwiCoveragePaint === 'function') screen.__kiwiCoveragePaint(); };
    window.addEventListener('online', again);
    window.addEventListener('offline', again);
  }
  screen.__kiwiCoveragePaint = paint;
}
