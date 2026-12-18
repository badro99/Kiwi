/* Opened from the avatar menu, never from the sidebar: the checker reaches it through its handler.
   Invented guides and two support requests, one answered and one resolved. */
const now = Date.now();
const articles = [
  { id: 'a1', category: 'caisse', title: 'Ouvrir et fermer la caisse en fin de journée', body: 'Ouvrez la caisse avec le fond de caisse du matin.\n\n**Fermeture** : comptez les espèces, validez le total, puis imprimez le rapport Z.' },
  { id: 'a2', category: 'caisse', title: 'Annuler un ticket déjà payé', body: 'Depuis le ticket, choisissez Annuler puis le motif. Le montant est rendu selon le mode de paiement d’origine.' },
  { id: 'a3', category: 'materiel', title: 'Connecter une imprimante de tickets', body: 'Branchez l’imprimante, ouvrez Terminaux puis suivez les étapes. Le test d’impression confirme la liaison.' },
  { id: 'a4', category: 'equipe', title: 'Donner un accès limité à un employé', body: 'Dans Équipe, ajoutez la personne et choisissez son rôle. Elle ne voit que ce que son rôle permet.' },
  { id: 'a5', category: 'stock', title: 'Compter le stock avec un inventaire', body: 'Lancez un inventaire, saisissez les quantités comptées puis validez pour corriger le stock.' },
  { id: 'a6', category: 'autre', title: 'Exporter vos ventes pour votre comptable', body: 'Dans Rapports, choisissez la période puis Exporter. Le fichier s’ouvre dans Excel.' },
];
const tickets = [
  { id: 't1', reference: 'KW-2041', status: 'waiting-client', channel: 'email', updated_ts: now - 3600000 },
  { id: 't2', reference: 'KW-1987', status: 'resolved', channel: 'whatsapp', updated_ts: now - 5 * 86400000 },
];
export default {
  stores: ['cafe'],
  routes: { 'GET /api/support/articles': { ok: true, articles }, 'GET /api/support/tickets': { ok: true, tickets } },
  prepare: (page) => page.evaluate(() => { const H = window.Kiwi.handlers; H['nav-account-help'] = H['account-help']; }),
  steps: ['[data-kh-cat="caisse"]', '[data-kh-article]'],
};
