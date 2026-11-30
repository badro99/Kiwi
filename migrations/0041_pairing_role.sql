-- Codes d'appareil : un code qui n'ouvre que l'écran cuisine ('cuisine') ou
-- l'app serveur ('serveur'). NULL reste le code de caisse (functions/api/pair/).
ALTER TABLE pairings ADD COLUMN role TEXT;
