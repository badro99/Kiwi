-- Index pour les lectures chaudes qui parcouraient une table entière, et retrait
-- de deux index en double. Aucune donnée n'est touchée : CREATE INDEX et DROP
-- INDEX seulement, tous rejouables (IF [NOT] EXISTS).
--
-- Mesuré avec EXPLAIN QUERY PLAN sur schema.sql (tools/d1-query-plan-test.mjs) :
--   · store_docs : la garde anti-copie de chaque enregistrement et la connexion
--     employé filtrent par feature ; la clé primaire commence par merchant, donc
--     chaque requête lisait tous les documents de tous les magasins.
--   · order_following : chaque commande à plats d'une table éteint les annonces
--     de la table ; la table ne se vide jamais.
--   · support_searches : chaque recherche d'aide cherche la même phrase récente.
--   · client_errors : la purge des 90 jours suit chaque nouveau rapport d'erreur.

CREATE INDEX IF NOT EXISTS idx_store_docs_feature ON store_docs (feature, merchant);

CREATE INDEX IF NOT EXISTS idx_order_following_open
  ON order_following (merchant, table_no) WHERE cleared_ts IS NULL;

CREATE INDEX IF NOT EXISTS idx_support_searches_phrase
  ON support_searches (phrase, lang, store_type, ts);

CREATE INDEX IF NOT EXISTS idx_client_errors_last_seen ON client_errors (last_seen_ts);

-- Deux index qui recopiaient une clé primaire : (merchant, month, revision) est
-- exactement la clé de hotel_monthly_declarations, et (merchant) est le début
-- de celle d'employee_auth_versions. Chaque écriture les payait deux fois.
DROP INDEX IF EXISTS idx_hotel_decl_merchant_month;
DROP INDEX IF EXISTS idx_employee_auth_versions_merchant;
