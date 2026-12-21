-- 0047 · Annuaire Kiwi : le logo facultatif d'une inscription publique (21 déc. 2026).
-- Une table à part : les listes ne lisent que sa date, jamais l'image.

CREATE TABLE IF NOT EXISTS directory_logos (
  listing_id  TEXT PRIMARY KEY NOT NULL,
  mime        TEXT NOT NULL,
  data        TEXT NOT NULL,
  updated_ts  INTEGER NOT NULL
);

