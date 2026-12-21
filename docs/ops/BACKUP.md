# Sauvegarde de la base

`.github/workflows/db-backup.yml` copie la base D1 `kiwi-sales` chaque nuit à
04:10 (heure du Maroc), la chiffre, la déchiffre, la recharge dans une base neuve
et vérifie que toutes les tables et colonnes de `schema.sql` sont revenues. Une
copie qui ne se restaure pas n'est pas gardée et le workflow passe au rouge.

Les copies sont dans la release `db-backup` de `zaka33333-hash/Kiwi` (privé),
30 jours. Coût : zéro, environ 90 minutes d'Actions par mois.

## Mise en service (une fois, par le propriétaire)

Dans `zaka33333-hash/Kiwi` › Settings › Secrets and variables › Actions :

| Secret | Valeur |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | un jeton neuf, limité à **Account › D1 › Edit** (l'export l'exige) |
| `CLOUDFLARE_ACCOUNT_ID` | l'identifiant du compte |
| `BACKUP_PASSPHRASE` | une phrase longue, tirée au hasard |

Gardez la phrase aussi dans votre gestionnaire de mots de passe. **Sans elle,
aucune copie ne s'ouvre, et personne ne peut la retrouver.**

Puis Actions › « Sauvegarde de la base » › Run workflow, et lire la ligne
« sauvegarde restaurée et vérifiée ». Tant qu'un secret manque, le workflow
affiche l'avertissement « AUCUNE sauvegarde ».

## Restaurer

```bash
gh release download db-backup --repo zaka33333-hash/Kiwi --pattern 'kiwi-sales-2026-12-22*'
```

Poser la phrase dans `BACKUP_PASSPHRASE`, ouvrir puis vérifier la copie :

```bash
sh tools/d1-backup-open.sh kiwi-sales-2026-12-22.sql.gz.gpg restored.sql
```

```bash
node tools/d1-backup-verify.mjs restored.sql
```

Ensuite, charger `restored.sql` dans une base **neuve** et basculer le binding,
comme décrit dans `MIGRATIONS.md` (« recovery »). Ne jamais recharger par-dessus
la base en service : les ventes arrivées après la copie seraient perdues. Pour
une erreur récente, essayer d'abord Time Travel (`wrangler d1 time-travel`).
Supprimer `restored.sql` après usage : il contient les données des commerçants en
clair.
