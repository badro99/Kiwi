-- 0048 · Site public : le compte du jour par page et par bouton (21 déc. 2026).
-- Rien sur le visiteur : ni adresse IP, ni identifiant, ni heure précise.

CREATE TABLE IF NOT EXISTS site_counts (
  day    TEXT NOT NULL,
  page   TEXT NOT NULL,
  event  TEXT NOT NULL,
  n      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, page, event)
);
