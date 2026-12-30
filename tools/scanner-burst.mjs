/* Une douchette, comme en magasin : les frappes partent d'affilée, sans attendre la page.
 *
 * La caisse reconnaît un scan à son rythme (moins de 50 ms entre deux chiffres, assets/scan-wedge.js,
 * mesuré sur l'heure d'ÉMISSION de la touche). Les épreuves tapaient chiffre par chiffre en attendant
 * la réponse de la page à chacun : sur une machine chargée le premier prenait plus de 50 ms, il était
 * perdu, et la caisse voyait un code inconnu (contrôle complet de la 1.0.19, 30 décembre 2026). Une
 * vraie douchette n'attend personne : une page figée 300 ms ne lui fait rien perdre. */
export async function scannerBurst(page, code) {
  await Promise.all([...String(code), 'Enter'].flatMap((c) => [page.keyboard.down(c), page.keyboard.up(c)]));
}
