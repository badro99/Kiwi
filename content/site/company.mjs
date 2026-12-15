/* Qui est Kiwi, pour Google et les assistants (données structurées
 * Organization). Une seule source pour l'accueil, les pages métier, les
 * fonctionnalités, les guides et llms.txt. Villes : propriétaire, 15 déc. 2026. */
export const APP_STORE = 'https://apps.apple.com/ma/app/kiwi-pro/id6807952061';
export const INSTAGRAM = 'https://www.instagram.com/kiwi.os.ma/';
export const CITIES = ['Tanger', 'Casablanca'];

export const COMPANY = {
  email: 'contact@kiwi-os.com',
  telephone: '+212624495159',
  sameAs: [INSTAGRAM, APP_STORE],
  address: [
    { '@type': 'PostalAddress', addressLocality: 'Tanger', addressRegion: 'Tanger-Tétouan-Al Hoceïma', addressCountry: 'MA' },
    { '@type': 'PostalAddress', addressLocality: 'Casablanca', addressRegion: 'Casablanca-Settat', addressCountry: 'MA' },
  ],
  areaServed: { '@type': 'Country', name: 'Morocco' },
  founder: [
    { '@type': 'Person', name: 'Badr-Eddin Bakkioui', jobTitle: 'CEO' },
    { '@type': 'Person', name: 'Zakariae Attahiri', jobTitle: 'CTO' },
  ],
};
