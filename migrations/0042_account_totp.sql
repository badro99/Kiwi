-- Vérification en deux étapes du compte (TOTP), functions/auth/_totp.js.
-- Avant cette migration, la connexion reste celle d'avant et l'activation répond indisponible.

CREATE TABLE IF NOT EXISTS account_totp (
  account_id TEXT PRIMARY KEY,
  secret     TEXT NOT NULL,
  enabled_ts INTEGER,
  last_step  INTEGER NOT NULL DEFAULT 0,
  recovery   TEXT NOT NULL DEFAULT '[]',
  created_ts INTEGER NOT NULL
);

