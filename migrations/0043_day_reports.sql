-- L'archive des rapports journaliers, une ligne par journée commerciale
-- (functions/api/day-reports.js, assets/day-report-archive.js, scorecard 91).
-- Avant cette migration, /api/day-reports répond 503 not-migrated et la caisse
-- garde le classeur `dayreports` seul, comme avant.

CREATE TABLE IF NOT EXISTS day_reports (
  merchant     TEXT NOT NULL,
  day          TEXT NOT NULL,      -- AAAA-MM-JJ, journée commerciale du magasin
  data         TEXT NOT NULL,      -- JSON : le rapport de la journée, détail compris
  closed_count INTEGER NOT NULL DEFAULT 0,
  updated_ts   INTEGER NOT NULL,
  PRIMARY KEY (merchant, day)
);
