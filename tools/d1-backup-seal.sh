#!/bin/sh
# Chiffre une copie de la base : sh tools/d1-backup-seal.sh <export.sql> <sortie.sql.gz.gpg>
# La phrase vient de BACKUP_PASSPHRASE, jamais de la ligne de commande.
set -eu
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE manque}"
gzip -9 -c "$1" > "$2.gz"
printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 0 \
  --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 --output "$2" "$2.gz"
rm -f "$2.gz"
