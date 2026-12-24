# La vitesse de Kiwi, avant et après · 23 et 24 décembre 2026

Même Mac, même nuit, l'ancienne version (`1dfe60ab2`, en ligne le 23 décembre) puis la nouvelle,
l'une après l'autre. Un téléphone moyen simulé (processeur ralenti 4 fois) sur une 4G ordinaire, un
restaurant fictif de 10 000 ventes, deux à trois passages par ligne. Outil : `tools/speed-bench.mjs`
(`avant.json` et `apres.json` ici même), mode d'emploi dans [ops/SPEED.md](../../ops/SPEED.md).

| Ce qu'on ressent | Avant | Après |
| --- | --- | --- |
| **Site public**, première image, 4G lente | 2,25 s | **0,81 s** |
| Site public, fichiers demandés au premier écran | 81 | **41** |
| Site public, images en retard pendant un défilement | 53 % | **0,5 %** |
| Site public au repos, processeur occupé (globe visible) | 7 à 11 % | **3 à 5 %** |
| **Tableau de bord**, fichiers à recevoir avant les chiffres | 334 · 4,1 Mo | **187 · 1,9 Mo** |
| Tableau de bord, code tapé tout de suite | 8 s, puis une erreur | **accepté** |
| Du dernier chiffre du code aux montants lisibles, ouverture courante | 1,10 à 1,16 s | **0,90 à 0,94 s** |
| Demandes au serveur à une ouverture courante | 81 · 566 Ko | **47 · 13 Ko** |
| Toucher « 30 jours », 10 000 ventes | 0,96 s | **0,30 s** |
| Toucher « 7 jours » | 0,43 s | **0,21 s** |
| Ouvrir Menu, 220 plats | 0,32 s | **0,14 s** |
| Première ouverture de Rapports | 1,39 s | **0,52 s** |
| Première ouverture du plan de salle | 1,06 s | **0,55 s** |
| **Caisse** appairée, rien en cache, première image | 2,2 s | **0,76 s** |
| Caisse au repos, demandes par minute | 68 | **19** |
| Une vente arrivée d'ailleurs, demandes par caisse | 23 à 28 | **4 à 6** |
| **Serveur**, première image | 0,95 s | **0,58 s** |
| **Cuisine**, première image | 0,66 s | **0,50 s** |
| Cuisine, saut de l'écran à l'ouverture (Google : bien sous 0,1) | 0,13 à 0,19 | **0,06, puis 0,0002** |
| Réception de l'hôtel, premier code | 3,36 s | **0,31 s** |
| **Prévision des ventes** | 15,9 s | **1,6 s** |
| Page de 500 ventes, allers-retours à la base | 43 | **8** |
| **App iPhone et iPad**, contenu embarqué | 82 Mo | **34 Mo** |
| App, poids à télécharger (contenu zippé) | 59,6 Mo | **18,0 Mo** |

## Ce qui a changé

- **Tableau de bord.** Il se charge en deux vagues : 187 fichiers au lieu de 334 avant les premiers
  chiffres. Le code se tape dès que l'écran s'affiche, et l'accueil se dessine derrière la porte
  avant qu'elle s'ouvre. Un appareil garde les ventes qu'il a déjà : la seconde ouverture demande 8 Ko
  de ventes au lieu de 545.
- **Caisse.** Ses feuilles de style et ses polices n'attendent plus personne, elle ne télécharge que
  sa langue, et au repos elle pose 19 questions par minute au serveur au lieu de 68.
- **Serveur.** Une page de 500 ventes demande 8 allers-retours à la base au lieu de 43, un mois 8 au
  lieu de 148. La prévision des ventes est 8 à 10 fois plus légère, au même résultat.
- **Mises à jour.** Une version nouvelle ne fait reprendre que les fichiers qui ont changé.
- **App iPhone et iPad.** Le contenu embarqué passe de 82 à 34 Mo, les 19 métiers ouverts un par un
  depuis le paquet allégé.
- **Site public.** Premier écran dessiné sans attendre les feuilles de style, polices réduites aux
  lettres utilisées, défilement sans recalcul de la page entière.

## Bugs trouvés en mesurant, corrigés

- Sur une caisse avec clavier, le code tapé dès l'ouverture se perdait une fois sur deux.
- Une fonction morte aurait pu ouvrir la caisse sans code.
- La traduction de la carte pouvait s'écrire dans le commerce ouvert entre-temps.
- « Copie cloud non confirmée » s'affichait alors que la copie était faite.
- La barre du bas rallumait Accueil après un toucher sur Commandes.
- Avec le Wi-Fi mais sans internet, la caisse restait blanche plus de 25 secondes.

## Ménage

78 fichiers que rien n'appelait (4,3 Mo), 59 règles de style et environ 80 fonctions mortes (45 Ko),
dont un ancien écran Menu entier. Chaque retrait a passé trois contrôles : rien ne le nomme, aucune
page ni adresse n'y mène, aucun test ni aucune app n'en a besoin. Tout reste dans l'historique Git.

## Sans gain, dit franchement

- La caisse appairée d'un appareil neuf affiche son pavé en 2,9 s, comme avant : il attend tout son
  code. Depuis le cache, 0,6 s.
- L'accueil du site public travaille encore 4 à 5 % d'un processeur tant que le globe tourne à
  l'écran (11 % avant).
- La console et le défilement des cartes de menu étaient déjà bons, rien n'y a bougé.
- La page de commande du client peint son premier trait 0,07 s plus tard dans ce banc : elle attend sa
  propre police au lieu d'en changer sous les yeux, et l'image complète arrive plus tôt (0,71 s au lieu
  de 0,78). L'ancienne demandait sa police à Google, ce que le banc fermé ne lui fait pas payer.
