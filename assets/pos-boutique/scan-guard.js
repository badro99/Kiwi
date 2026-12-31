/* Kiwi · la douchette ne remplit pas un montant (supermarché)
 *
 * On scanne en rafale : l'article suivant passe souvent pendant qu'une fenêtre est
 * ouverte. La douchette « tape » alors son code dans le champ actif : 15,50 reçus
 * devenaient un billet à treize chiffres, 7,50 devenait 7,56. Ici on retient ce que
 * portait le champ au PREMIER chiffre d'une rafale ; si elle finit par Entrée à la
 * vitesse d'une douchette, le champ reprend sa valeur, Entrée ne valide rien, et la
 * caisse dit de terminer la fenêtre.
 *
 * Un champ fait pour un code (avoir, carte, recherche, réception) garde son scan : on
 * ne garde que les montants, les quantités, les téléphones et « sans étiquette ».
 * Une pesée ou « Nouvel article » se gardent seuls (market.js › sheet). */
import { isMarket, holdsScan, tr } from './market.js?v=47';

const GAP = 50, MIN = 8;
const AMOUNT = 'input[type="number"],input[type="tel"],input[inputmode="decimal"],input[inputmode="numeric"],input[inputmode="tel"],.odd-box input';
const forCode = (el) => /scan|ean|code|barcode/i.test((el.id || '') + ' ' + (el.name || ''));

function guardAmounts(root, toast) {
  let n = 0, first = 0, last = 0, field = null, was = '';
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !isMarket() || holdsScan()) { n = 0; return; }
    const now = e.timeStamp || Date.now();
    if (e.key === 'Enter') {
      const burst = n >= MIN && now - last <= GAP * 2 && (last - first) / (n - 1) <= GAP;
      n = 0;
      if (!burst || !field || !field.isConnected) return;
      const takes = field.closest('.modal-veil')?.querySelector('#bsm-lines');   // vente en gros, mouvement : la fenêtre attend des scans
      if (!takes) { e.preventDefault(); e.stopImmediatePropagation(); }
      if (field.matches('input')) { field.value = was; field.dispatchEvent(new Event('input', { bubbles: true })); }
      else field.dispatchEvent(new CustomEvent('kiwi:unscan'));
      if (!takes) toast(tr('Terminez la fenêtre ouverte avant de scanner'), undefined, 'warn');
      return;
    }
    if (!e.key || e.key.length !== 1) return;
    if (!n || now - last > GAP) {
      const el = e.target, open = el && el.closest && el.closest('.modal-veil.is-open');
      n = 0; first = now; field = null;
      if (open && root.contains(open)) {
        if (el.matches(AMOUNT) && !forCode(el)) { field = el; was = el.value; }
        else if (!el.matches('input,textarea,select')) field = open.querySelector('.odd-box:not(.mk-box)');
        if (field && !field.matches('input')) field.dispatchEvent(new CustomEvent('kiwi:prescan'));
      }
    }
    n += 1; last = now;
  }, true);
}

export { guardAmounts };
