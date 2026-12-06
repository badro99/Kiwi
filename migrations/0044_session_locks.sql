-- Le verrou serveur du tableau de bord (functions/auth/_dashboard-lock.js).
-- Avant cette migration, rien n'est verrouillé côté serveur : chaque lecture de
-- la table manquante retombe sur le comportement d'avant (écran de code seul).

CREATE TABLE IF NOT EXISTS session_locks (
  sid        TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  locked_ts  INTEGER NOT NULL
);
