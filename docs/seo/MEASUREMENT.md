# Mesure SEO et AEO des guides Kiwi

Le contrôle automatique prouve que les pages sont publiables et accessibles. Il ne prouve pas qu’elles sont indexées, bien classées ou citées par un moteur de réponse.

## Contrat automatique

Chaque lundi, `.github/workflows/seo-watch.yml` vérifie depuis le dépôt principal :

- la génération déterministe des guides et du sitemap ;
- l’âge des pages qui portent des affirmations fiscales, sanitaires ou administratives ;
- les redirections permanentes vers l’origine canonique ;
- toutes les URL manifestées (24 actuellement), leur statut 200 direct, leur canonical, leurs alternates exacts et leur présence dans le sitemap ;
- la découverte des six guides depuis chaque landing locale.

Les dates de revue juridique vivent dans `content/guides/manifest.mjs` sous `legalReviewDate`. Une date n’est avancée qu’après relecture des sources primaires et mise à jour du texte. Le job planifié échoue au-delà de 90 jours.

## Baseline Search Console

Aucun chiffre n’est inventé dans le dépôt. Une fois l’accès à la propriété de domaine `kiwi-os.com` disponible :

1. soumettre `https://kiwi-os.com/sitemap.xml` ;
2. enregistrer une baseline de 28 jours avant toute conclusion ;
3. filtrer les pages contenant `/guides/`, puis séparer FR, EN et AR ;
4. suivre clics, impressions, CTR et position par page, requête, pays et appareil ;
5. séparer les requêtes de marque des requêtes non marque ;
6. annoter chaque date de publication ou modification dans le journal de mesure.

Le tableau mensuel doit montrer les pages manifestées valides et indexées, les requêtes non marque qui gagnent ou perdent des impressions, les pages proches des positions 4 à 20 et les contenus sans impression après un cycle complet. Les impressions précèdent les clics ; le trafic précède les demandes commerciales.

### Point zéro · 24 août 2026

- propriété de domaine `kiwi-os.com` vérifiée par enregistrement DNS TXT ;
- `https://kiwi-os.com/sitemap.xml` soumis et accepté avec le statut `Success` ;
- 24 pages découvertes, 0 vidéo ;
- performances, indexation, expérience et enrichissements encore indiqués comme « Processing data » par Search Console ;
- clics, impressions, CTR et position non disponibles à ce stade, donc aucune valeur zéro n'est enregistrée à leur place ;
- première revue glissante de 28 jours prévue le 21 septembre 2026, puis revue mensuelle par locale et par guide.

## Mesure côté page · couche d'événements, pas de traceur

Depuis le 11 octobre 2026, `assets/articles/article.js` émet les événements que
la bibliothèque et les articles produisent : `library_view`, `article_view`,
`card_click`, `library_search` (terme et nombre de résultats),
`library_filter_category`, `library_filter_goal`, `library_sort`,
`library_reset`, `path_click`, `sequence_click`, `related_click`,
`cta_click` et `read_depth` aux paliers 25, 50, 75 et 100 %.

Chaque événement est poussé dans `window.kiwiGuides.events` (file bornée à 200)
et diffusé sur `document` sous le nom `kiwi:guides`.

**Rien n'est transmis, rien n'est stocké, aucun identifiant n'est fabriqué.**
C'est délibéré, pour trois raisons :

- le dépôt n'embarque aucune dépendance et `tools/article-template-test.mjs`
  interdit tout script externe sur une page publiée ;
- un traceur tiers imposerait une bannière de consentement et une mise à jour
  de la page de confidentialité, décisions qui appartiennent au propriétaire ;
- la règle « aucun chiffre inventé » de ce document vaut aussi pour l'audience.

### Le compteur du site · 21 décembre 2026

Le propriétaire a demandé de savoir quelle page amène des commerçants. Le compteur
est maison et anonyme : `assets/landing-demo-funnel.js` envoie un mot par visite et
par bouton à `POST /api/site-event`, qui ajoute 1 au total du jour de cette page
(table `site_counts`, migration 0048). Ni cookie, ni adresse IP, ni identifiant ;
un navigateur en « ne pas me suivre » n'est pas compté.

- mots : `view`, `whatsapp`, `trial` (essai gratuit), `demo` (bouton), `demo-sent`
  (demande enregistrée), `try` (caisse d'essai), `app` (App Store), `call` ;
- lecture : console opérateur, page « Site », sur 7, 30 ou 90 jours ;
- sous vingt visites, le rapport clics sur visites reste vide ;
- les robots qui lancent les scripts sont comptés comme les autres : lire les
  écarts entre pages, pas le nombre absolu ;
- les événements `kiwi:guides` ci-dessus restent locaux à la page.

## Conversion et AEO

Pour les guides, la conversion utile est un clic vers la démonstration WhatsApp ou une autre prise de contact confirmée. La page « Site » de la console donne ces clics par guide.

La revue AEO mensuelle reste manuelle : tester les questions principales en français, anglais et arabe, noter si Kiwi est cité, quelle URL est reprise et si la réponse respecte les limites du guide. Une citation isolée n’est pas une tendance ; conserver la date, le moteur, la question exacte et une capture.
