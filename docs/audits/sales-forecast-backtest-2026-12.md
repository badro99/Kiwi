# Prévision par article · banc d'essai du 5 décembre 2026

Ce que « À préparer demain » a dû prouver avant d'être affiché, commerce par commerce,
sur les ventes réelles de prod (D1, lecture seule, exportées sur ce Mac et jamais
envoyées ailleurs). Ce fichier ne contient que des mesures : aucun nom d'article,
aucun volume.

## Méthode

- **Origine glissante** sur chaque jour d'historique : le modèle ne voit que les
  ventes avant l'origine, puis prévoit. Restaurant : le matin du jour J (J-1 clos),
  la demande de J+1, article par article. Boutique : la demande des 7 jours après
  demain (réassort). Les jours fermés ne sont ni appris ni notés.
- **Modèles** : naïf saisonnier (même jour la dernière semaine ouverte ; boutique :
  les 7 derniers jours), lissage exponentiel (niveau + profil hebdomadaire
  multiplicatif, un niveau Ramadan et un niveau hors Ramadan), arbres boostés
  (LAD, 120 arbres, profondeur 3, un modèle par commerce sur tous ses articles,
  24 variables dont le calendrier marocain), mélange des deux. Références : zéro
  et moyenne 28 jours.
- **Règle de choix** (`summarize`, `functions/api/_sales-forecast.js`) : au moins
  28 jours notés ; WAPE au moins 10 % sous le naïf sur tout l'historique et 5 % sur
  les 28 derniers jours ; WAPE au plus 90 % (tout) et 95 % (récent), sinon « prévoir
  zéro » ferait aussi bien. Sinon : aucun modèle, la carte le dit.
- Tiers A/B/C : 80/15/5 % du volume. WAPE = Σ|erreur| / Σ réel. Biais = Σ erreur / Σ réel.
- Rejouer : `KIWI_FORECAST_DATA=~/Developer/kiwi-forecast-data node tools/sales-forecast-bench.mjs --md`.

## Résultat

| Commerce | Profil | Jours ouverts | Jours notés | Naïf WAPE | Meilleur | Retenu |
|---|---|---|---|---|---|---|
| Pasta Corner | restaurant | 94 | 72 | 77,2 % | arbres 61,5 % (28 j : 67,8 % contre 91,1 %) | **arbres, gain 20,3 %** |
| Amira Cafe | restaurant | 40 | 19 | 245,7 % | arbres 109,6 % | aucun (moins de 28 jours notés, et pire que zéro) |
| Browse | restaurant | 19 | 0 | · | · | aucun (historique trop court) |
| Jon's Burgers | restaurant | 11 | 0 | · | · | aucun (ventes depuis le 24 nov. ; aucune ligne « Ventes antérieures » en prod) |
| Mixmax | restaurant | 7 | 0 | · | · | aucun |
| Santos | boutique | 125 | 102 | 157 % | arbres 170 % | aucun |
| La Maison en Vogue | boutique | 117 | 105 | 215 % | arbres 169 % | aucun |
| Maison-121 | boutique | 34 | 13 | 115 % | moy. 28 j 83 % | aucun |
| Chictratec | boutique | 64 | 65 | 2 500 % | arbres 1 510 % | aucun |
| Amira Boutique | boutique | 30 | 7 | 168 % | arbres 101 % | aucun |
| Mabs | boutique | 13 | 0 | · | · | aucun |

Pasta Corner, tier A : naïf 68,4 %, arbres 54,5 %. Biais : naïf +9,1 %, arbres −3,1 %.
Lissage 72,4 %, mélange 64,1 %, moyenne 28 j 66,7 %.

**Une seule prévision passe la barre : Pasta Corner.** En boutique, aucun modèle ne
fait mieux que « prévoir zéro » à 7 jours : la demande par article y est trop
clairsemée (Santos : 99 % des lignes à 7 unités ou moins, les lignes de 10 et plus
ne pèsent que 2,7 % des unités, ce n'est donc pas du vrac). Pas d'alerte de stock
bas fondée sur la prévision tant que ça ne change pas ; le chemin boutique existe et
reste fermé par la même règle.

## Le calendrier et la météo

- **Calendrier marocain** (Ramadan et ses dix dernières nuits, Aïd al-Fitr, Aïd
  al-Adha, fêtes nationales, veilles, lendemains, vacances scolaires 2025-2027 selon
  la décision 047.26, vendredi, fin de mois) : modélisé, mais **pas encore mesurable**.
  Pasta Corner, variables calendrier retirées : 60,5 % contre 60,8 % avec. Son
  historique ne contient que 3 jours fériés et aucun Ramadan. Ramadan 2027 commence
  vers le 9 février : c'est là que le régime Ramadan du lissage et des arbres sera
  jugé. D'ici là, la carte prévient quand demain est une fête que les ventes n'ont
  jamais vue (« vérifiez la liste »).
- Sans les jours de semaine non plus : 62,2 %. Le profil hebdomadaire porte l'essentiel.
- **Météo** (Open-Meteo, archive, coordonnées de la ville seulement, aucune donnée de
  vente envoyée) : 61,3 % contre 61,5 %. Pas de gain, la production n'en lit pas.

## Production

- `GET /api/forecast` recalcule au premier appel après la bascule de 5 h et range le
  résultat dans `store_docs` (feature `sales-forecast`) : pas de cron, pas de
  migration. Le banc se refait chaque semaine sur les 56 dernières origines.
- Coût mesuré (Node, Pasta Corner) : banc ≈ 2,5 s de CPU une fois par semaine,
  prévision ≈ 0,4 s une fois par jour.

## Détail par commerce

Sortie brute de `tools/sales-forecast-bench.mjs --md` (· = pas de valeur).

### amira-boutique

Boutique : demande des 7 jours après demain · 30 jours ouverts · 7 jours notés (2026-11-22 → 2026-11-28) · 79 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | 168.1 % | 168.1 % | · | 158.2 % | 207.1 % | · | 70.7 % | 101.4 % |
| ets | 157.4 % | 157.4 % | 6.4 % | 146.3 % | 201.2 % | · | 38.7 % | 87.1 % |
| gbt | 101.1 % | 101.1 % | 39.9 % | 101.5 % | 99.6 % | · | 99.8 % | -97.6 % |
| blend | 118.0 % | 118.0 % | 29.8 % | 116.9 % | 122.2 % | · | 57.4 % | -5.3 % |
| zero | 100.0 % | 100.0 % | · | 100.0 % | 100.0 % | · | 100.0 % | -100.0 % |
| ma28 | 139.9 % | 139.9 % | · | 147.6 % | 109.9 % | · | 42.7 % | 40.7 % |

### amira-cafe

Restaurant : demain, article par article · 40 jours ouverts · 19 jours notés (2026-09-28 → 2026-12-05) · 256 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | 245.7 % | 245.7 % | · | 193.8 % | 800.0 % | 800.0 % | 107.9 % | 85.7 % |
| ets | 412.5 % | 412.5 % | -67.9 % | 335.8 % | 1369.9 % | 952.7 % | 77.8 % | 311.6 % |
| gbt | 109.6 % | 109.6 % | 55.4 % | 105.3 % | 142.9 % | 180.7 % | 97.4 % | -85.2 % |
| blend | 245.8 % | 245.8 % | -0.0 % | 203.9 % | 756.4 % | 566.7 % | 59.6 % | 113.2 % |
| zero | 100.0 % | 100.0 % | · | 100.0 % | 100.0 % | 100.0 % | 100.0 % | -100.0 % |
| ma28 | 473.0 % | 473.0 % | · | 434.3 % | 1001.1 % | 655.1 % | 69.0 % | 336.0 % |

### browse

Restaurant : demain, article par article · 19 jours ouverts · 0 jours notés (· → ·) · 0 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | · | · | · | · | · | · | · | · |
| ets | · | · | · | · | · | · | · | · |
| gbt | · | · | · | · | · | · | · | · |
| blend | · | · | · | · | · | · | · | · |
| zero | · | · | · | · | · | · | · | · |
| ma28 | · | · | · | · | · | · | · | · |

### chictratec-sl

Boutique : demande des 7 jours après demain · 64 jours ouverts · 65 jours notés (2026-09-25 → 2026-11-28) · 143 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | 2500.0 % | 1250.0 % | · | 2500.0 % | · | · | 200.0 % | 2500.0 % |
| ets | 3849.8 % | 1900.8 % | -54.0 % | 3849.8 % | · | · | 110.2 % | 3849.8 % |
| gbt | 1510.3 % | 631.5 % | 39.6 % | 1510.3 % | · | · | 3.6 % | 1510.3 % |
| blend | 2680.0 % | 1266.2 % | -7.2 % | 2680.0 % | · | · | 56.9 % | 2680.0 % |
| zero | 100.0 % | 100.0 % | · | 100.0 % | · | · | 100.0 % | -100.0 % |
| ma28 | 3453.6 % | 1779.9 % | · | 3453.6 % | · | · | 64.3 % | 3325.0 % |

### jon-s-burgers-blue-tacos

Restaurant : demain, article par article · 11 jours ouverts · 0 jours notés (· → ·) · 0 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | · | · | · | · | · | · | · | · |
| ets | · | · | · | · | · | · | · | · |
| gbt | · | · | · | · | · | · | · | · |
| blend | · | · | · | · | · | · | · | · |
| zero | · | · | · | · | · | · | · | · |
| ma28 | · | · | · | · | · | · | · | · |

### la-maison-en-vogue

Boutique : demande des 7 jours après demain · 117 jours ouverts · 105 jours notés (2026-08-17 → 2026-11-29) · 4438 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | 214.7 % | 219.7 % | · | 234.3 % | 171.7 % | 160.0 % | 91.3 % | 117.0 % |
| ets | 395.6 % | 295.5 % | -84.2 % | 477.1 % | 216.3 % | 167.9 % | 86.5 % | 318.8 % |
| gbt | 169.0 % | 139.8 % | 21.3 % | 168.1 % | 195.8 % | 123.8 % | 56.2 % | 48.7 % |
| blend | 273.0 % | 206.5 % | -27.2 % | 312.2 % | 199.6 % | 139.8 % | 57.8 % | 183.8 % |
| zero | 100.0 % | 100.0 % | · | 100.0 % | 100.0 % | 100.0 % | 100.0 % | -100.0 % |
| ma28 | 237.7 % | 255.7 % | · | 267.8 % | 185.7 % | 126.9 % | 43.5 % | 152.9 % |

### mabs-outfitters

Boutique : demande des 7 jours après demain · 13 jours ouverts · 0 jours notés (· → ·) · 0 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | · | · | · | · | · | · | · | · |
| ets | · | · | · | · | · | · | · | · |
| gbt | · | · | · | · | · | · | · | · |
| blend | · | · | · | · | · | · | · | · |
| zero | · | · | · | · | · | · | · | · |
| ma28 | · | · | · | · | · | · | · | · |

### maison-121

Boutique : demande des 7 jours après demain · 34 jours ouverts · 13 jours notés (2026-09-28 → 2026-10-10) · 334 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | 115.5 % | 115.5 % | · | 105.6 % | 151.8 % | 387.5 % | 114.9 % | 65.7 % |
| ets | 177.8 % | 177.8 % | -54.0 % | 175.9 % | 162.4 % | 387.2 % | 147.6 % | 140.3 % |
| gbt | 175.2 % | 175.2 % | -51.7 % | 166.1 % | 202.0 % | 472.6 % | 124.6 % | 96.8 % |
| blend | 170.2 % | 170.2 % | -47.3 % | 163.8 % | 182.2 % | 426.4 % | 128.3 % | 118.6 % |
| zero | 100.0 % | 100.0 % | · | 100.0 % | 100.0 % | 100.0 % | 100.0 % | -100.0 % |
| ma28 | 83.4 % | 83.4 % | · | 68.2 % | 173.1 % | 268.1 % | 71.8 % | 17.6 % |

### pasta-corner

Restaurant : demain, article par article · 94 jours ouverts · 72 jours notés (2026-09-25 → 2026-12-05) · 2928 article-jours · modèle retenu : **gbt**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | 77.2 % | 91.1 % | · | 68.4 % | 100.1 % | 135.2 % | 95.7 % | 9.1 % |
| ets | 72.4 % | 88.8 % | 6.1 % | 63.2 % | 96.0 % | 134.4 % | 89.8 % | 20.3 % |
| gbt | 61.5 % | 67.8 % | 20.3 % | 54.5 % | 81.5 % | 103.1 % | 70.4 % | -3.1 % |
| blend | 64.1 % | 75.0 % | 17.0 % | 56.3 % | 84.5 % | 115.0 % | 77.7 % | 8.6 % |
| zero | 100.0 % | 100.0 % | · | 100.0 % | 100.0 % | 100.0 % | 100.0 % | -100.0 % |
| ma28 | 66.7 % | 84.5 % | · | 58.5 % | 87.2 % | 121.7 % | 85.4 % | 13.9 % |

### restaurant-mixmax

Restaurant : demain, article par article · 7 jours ouverts · 0 jours notés (· → ·) · 0 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | · | · | · | · | · | · | · | · |
| ets | · | · | · | · | · | · | · | · |
| gbt | · | · | · | · | · | · | · | · |
| blend | · | · | · | · | · | · | · | · |
| zero | · | · | · | · | · | · | · | · |
| ma28 | · | · | · | · | · | · | · | · |

### santos-store

Boutique : demande des 7 jours après demain · 125 jours ouverts · 102 jours notés (2026-08-20 → 2026-11-29) · 3446 article-jours · modèle retenu : **aucun**

| Modèle | WAPE tout | WAPE 28 j | Gain vs naïf | WAPE A | WAPE B | WAPE C | MAPE A | Biais |
|---|---|---|---|---|---|---|---|---|
| naive | 157.2 % | 186.0 % | · | 181.6 % | 110.8 % | 120.5 % | 369.1 % | 55.1 % |
| ets | 429.8 % | 393.5 % | -173.4 % | 565.8 % | 188.0 % | 178.2 % | 1219.2 % | 340.1 % |
| gbt | 169.7 % | 149.1 % | -7.9 % | 181.9 % | 137.7 % | 174.6 % | 472.4 % | 62.9 % |
| blend | 295.5 % | 259.7 % | -88.0 % | 369.0 % | 159.3 % | 174.7 % | 837.9 % | 201.5 % |
| zero | 100.0 % | 100.0 % | · | 100.0 % | 100.0 % | 100.0 % | 100.0 % | -100.0 % |
| ma28 | 183.4 % | 203.6 % | · | 207.6 % | 136.5 % | 149.1 % | 373.8 % | 66.9 % |

## Jon's Burgers et l'historique importé

Au 5 décembre, la table `sales` de prod ne contient pour Jon's Burgers aucune ligne
du canal `historique` : l'historique Excel n'y a pas été importé. Dès qu'il le sera
par « Ventes antérieures » en tickets avec leurs articles (`/api/past-sales`,
lignes `{ n, q }`, le même format qu'une vente de caisse), `/api/forecast` les lira
sans changement, dans sa fenêtre de 150 jours, et le banc suivant (au plus une
semaine) dira si une liste passe la barre. Une saisie par jour sans articles ne sert
pas à la prévision par article.
