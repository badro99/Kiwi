#!/bin/sh
# Ouvre une copie : sh tools/d1-backup-open.sh <copie.sql.gz.gpg> <sortie.sql>
set -eu
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE manque}"
printf '%s' "$BACKUP_PASSPHRASE" | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 0 --decrypt --output "$2.gz" "$1"
gunzip -c "$2.gz" > "$2"
rm -f "$2.gz"
