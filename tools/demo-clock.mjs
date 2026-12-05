/* Une heure de service fixe pour les suites qui lisent le « aujourd'hui » de la
 * démo.
 *
 * La caisse et le tableau de bord comptent la journée à partir de 5 h. Entre
 * 5 h et la première vente de la démo, « aujourd'hui » est donc vide, et c'est
 * juste : rien n'est encore vendu, et il n'y a pas de « vs hier » honnête à
 * afficher. Mais une suite qui attend « 6 ventes », un montant du jour ou une
 * comparaison passait à 4 h 50 et tombait à 5 h 05 (mesuré le 2026-10-21 :
 * 13 échecs d'un coup, tous présents sur main intact).
 *
 * `pinTradingHour(page)` fige l'horloge de la page à 15 h, le même jour, avant
 * tout chargement : `Date.now()` et `new Date()` sans argument avancent à partir
 * de là, à la vitesse réelle. Les dates données explicitement (`new Date(ts)`)
 * ne bougent pas. La suite teste alors le comportement d'une après-midi de
 * service, quelle que soit l'heure à laquelle on la lance.
 *
 * `day` ('AAAA-MM-JJ') fige aussi la date. La démo change d'un jour à l'autre
 * (le conseil Kiwi Insights du jour, les écarts « vs hier ») : une suite qui
 * compare une mise en page à une empreinte revue passait le vendredi et tombait
 * le samedi (skin-matrix, 5 déc. 2026 : le conseil du samedi tenait sur deux
 * lignes et poussait les boutons « Pour vous » hors de la fenêtre mesurée).
 */
export function tradingHourMs(hour = 15, now = new Date()) {
  const d = new Date(now.getTime());
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

export async function pinTradingHour(page, hour = 15, day = null) {
  const target = tradingHourMs(hour, day ? new Date(day + 'T12:00:00') : new Date());
  /* The offset is fixed once, here: a reload keeps the clock running instead of
     snapping back to 15:00:00, as a real till's clock would. */
  const pinned = target - Date.now();
  await page.evaluateOnNewDocument((offset) => {
    const RealDate = Date;
    function FakeDate(...args) {
      if (!new.target) return new RealDate(RealDate.now() + offset).toString();
      return args.length ? new RealDate(...args) : new RealDate(RealDate.now() + offset);
    }
    FakeDate.prototype = RealDate.prototype;
    FakeDate.now = () => RealDate.now() + offset;
    FakeDate.UTC = RealDate.UTC;
    FakeDate.parse = RealDate.parse;
    Object.defineProperty(FakeDate, 'name', { value: 'Date' });
    globalThis.Date = FakeDate;
  }, pinned);
  return target;
}
