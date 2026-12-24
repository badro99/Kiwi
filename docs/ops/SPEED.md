# La vitesse de Kiwi : mesurer, garder, ne pas reperdre

Écrit le 24 décembre 2026, après la passe « smooth as butter ». Les mesures avant et après sont dans
[audits/speed-2026-12-23](../audits/speed-2026-12-23/README.md).

## Mesurer

```bash
node tools/speed-bench.mjs --runs=3 --out apres.json          # tous les écrans, première visite
node tools/speed-bench.mjs --only=landing,till                # certains
node tools/speed-bench.mjs --root ../kiwi-avant --out avant.json
node tools/speed-bench.mjs --compare avant.json apres.json
```

Le serveur est local et répond comme Cloudflare (HTTP/2, brotli, règles de cache de `_headers`). Le
processeur est ralenti 4 fois, un téléphone moyen, sur une 4G ordinaire (8 Mbit/s, 165 ms) ou, pour
le site public, la « 4G lente » de Google. Rien ne sort de la machine : une réponse venue du réseau
arrête l'outil.

Pour comparer, une copie de chaque version (`git worktree add ../kiwi-avant <commit>`), la même
machine, l'une après l'autre, rien d'autre qui tourne.

### Les pièges de la mesure

- **localhost est en mode démo** (`KiwiEnv.demosAllowed`). Le verrou, la première visite et les
  chiffres d'un vrai commerce se mesurent avec l'adresse simulée (`launch(pin, puppeteer, port)`).
- **Mesurer ce que l'œil voit, pas ce que la page contient.** Un montant écrit dans la page derrière
  un voile n'est pas lisible : opacité de la carte × ce qui la couvre.
- Le bonjour de la première ouverture de la journée ajoute 0,6 s, exprès. Le cas courant est la
  troisième ouverture.
- `performance.getEntriesByType('resource')` s'arrête à 250 : `setResourceTimingBufferSize(3000)`.
- Changer la taille d'écran émulée fait passer les décalages de la demi-seconde suivante pour des
  gestes : ils disparaissent de la mesure.
- Une mesure prise pendant qu'une suite de tests tourne ne vaut rien.
- Une adresse extérieure échoue tout de suite dans ce banc : une page qui dépend de Google ou d'un autre
  serveur y paraît plus rapide qu'elle ne l'est.

## Ce qui ralentit Kiwi, et la règle qui en sort

**Au chargement**
- Une feuille de style écrite par `document.write` est invisible au lecteur anticipé du navigateur :
  +1,4 s. Un `<link>` nu, ou rien.
- Une page à la demande qui attend chaque fichier avant de demander le suivant paie un aller-retour
  par fichier (hôtel, 19 fichiers : 3,36 s, puis 0,31 s). Les demander tous d'un coup.
- Le tableau de bord se charge en deux vagues (`<html data-kiwi-later>`,
  `assets/pages/dashboard-startup.js`) : ce que l'accueil montre d'abord, le reste derrière. Un module
  qui n'est pas sur le premier écran va dans la seconde.
- Les polices sont chez nous. Celles de Google bloquaient la caisse 25 s, page blanche, quand le Wi-Fi
  est là mais pas internet. Une lettre absente d'une police (« ʳᵉ ») en fait télécharger une autre de
  88 Ko : `tools/fonts/subset.py`.
- Un dictionnaire de trois langues n'a rien à faire sur une caisse française
  (`assets/caisse-lang-words.js`).
- `kiwi-sw.js` compare le contenu (bloc SUMS) : une mise à jour ne reprend que ce qui a changé. Ne pas
  y ajouter les images d'un seul métier.

**Pendant l'usage**
- Une boucle sur tout le livre ne demande **jamais** une date civile, une heure de bascule ou un
  réglage par vente : lire les bornes une fois, puis comparer des nombres (« 30 jours » : 17 000
  lectures, une seconde figée).
- `KiwiSales.list()` rend le même tableau figé tant que rien ne bouge : tout calcul sur le livre se
  garde sur ce tableau (`WeakMap`). Un tableau non figé se relit à chaque fois.
- Un chiffre qui défile réveille chaque `MutationObserver` à chaque image, 45 fois par geste. Ce
  qu'un observateur appelle doit déjà connaître sa réponse.
- Un état (`status()`) ne calcule que ce qu'on lui demande : des accesseurs pour ce qui coûte.
- Une horloge qui réécrit le même texte chaque seconde réveille toute la page. N'écrire que si le
  texte change, et remettre la mémoire à zéro quand quelqu'un d'autre écrit au même endroit.
- `getComputedStyle`, `getClientRects` ou `document.getAnimations()` juste après un changement de
  classe recalculent la page entière au milieu du geste.
- Un travail lourd se place là où rien ne bouge à l'écran, pas pendant une animation (l'accueil se
  dessine entre le code accepté et l'ouverture de la porte).

**Feuilles de style**
- Une règle qui finit par `:is(…)` ou `*` est essayée sur chaque élément :
  `node tools/css-cost.mjs --fix`, gardé par `css-cost-test`.
- Une propriété personnalisée posée sur `:root` au défilement recalcule toute la page. La poser sur
  l'élément qui s'en sert.
- Une animation sans fin continue hors de l'écran. L'arrêter quand elle en sort.

**Réseau et serveur**
- Une signature, une question : la prise en direct (`poke`) dit ce qui a bougé, et l'écran ne redemande
  que cela. Un message sans nom faisait 23 requêtes par vente.
- Un appareil garde les ventes qu'il a. Le serveur prouve leur nombre et leur total à chaque ouverture ;
  la relecture entière est hebdomadaire.
- Une requête par ligne dans une boucle se paie en allers-retours D1 : 148 pour un mois, 8 avec un `IN`.
- Une écriture qui n'a rien changé ne prévient personne.

## Ce qui empêche de reperdre

| Garde | Tient |
| --- | --- |
| `tools/home-sale-days-test.mjs`, `home-ledger-cost-test.mjs` | l'accueil lit le livre une fois |
| `tools/vexel-idle-test.mjs`, `tools/css-cost-test.mjs` | le repos et les règles de style |
| `tools/dashboard-first-use-test.mjs` | ce qui part dans la première vague |
| `tools/site-critical-browser-test.mjs`, `tools/site-critical.mjs` | le premier écran du site public |
| `tools/feed-kept-ledger-test.mjs`, `tools/feed-limit-test.mjs` | un appareil ne relit pas ses ventes |
| `tools/stamp-drift-test.js` | un fichier modifié change d'adresse, un fichier intact la garde |
| `tools/app-bundle-manifest.json` › `leftOut` | ce que l'app n'emporte pas |

## Reste un levier, et il est au propriétaire

Le site en ligne envoie son code tel qu'il est écrit. `tools/minify-deploy.mjs` le resserre au
déploiement (tableau de bord −32 %, caisse −38 %, serveur −34 %) sans toucher au dépôt. À activer
dans Cloudflare Pages, Settings, Build, Build configuration : commande
`node tools/minify-deploy.mjs`.
