-- Kiwi Live Link — Cloudflare D1 schema.
-- The whole database as it should be. It reaches a database through the
-- numbered files in migrations/ (wrangler d1 migrations, docs/ops/MIGRATIONS.md):
--   npx wrangler d1 migrations apply kiwi-sales --remote -c wrangler.d1.toml
-- Change this file AND add a migration: tools/d1-migrations-test.mjs fails the
-- gate when migrations/ applied to an empty database is not exactly this file.
-- `node tools/d1-migrations.mjs --draft` writes the migration's first draft.

CREATE TABLE IF NOT EXISTS sales (
  id       TEXT PRIMARY KEY,   -- client-supplied unique id
  merchant     TEXT NOT NULL,      -- tenant key (one value for the pilot)
  amount       INTEGER NOT NULL,   -- legacy whole MAD; retained for backward compatibility with pre-migration rows and unmigrated readers
  amount_cents INTEGER,            -- centimes; authoritative when present. Legacy rows use amount (whole MAD).
  gross_amount_cents INTEGER,      -- nullable: gross before an approved discount
  discount_amount_cents INTEGER,   -- nullable: bounded, never greater than gross
  discount_reason TEXT,            -- nullable enum: commercial|loyal-customer|kitchen-error|other
  discount_actor_id TEXT,          -- nullable staff/account id, never a PIN or code
  method       TEXT NOT NULL,      -- cash | card | transfer | cheque | split | tap | qr | wallet
  payment_parts TEXT,             -- immutable JSON tender split for one retail receipt
  label    TEXT,               -- "À emporter #12", "Table 4", …
  ref      TEXT,               -- caisse receipt ref
  ts       INTEGER NOT NULL,   -- epoch ms of the sale
  session_id TEXT,              -- restaurant visit link, never a payment identity
  split_flow_id TEXT,           -- one bill split; distinct even when a stale visit is reused
  tip_cents INTEGER,            -- tip entered at payment, in centimes, OUTSIDE amount; NULL = none recorded (sale.js heals the column on first use)
  -- What was actually in the basket: JSON [{n:name, q:qty, t:total}], capped at
  -- 40 lines. NULL for every row written before this column existed, and for
  -- any surface that genuinely has no line detail (a payment link, a hotel
  -- folio) — readers must treat absent as unknown, never as zero.
  --
  -- Why it is here: the till recorded its lines locally and KiwiLive.postSale()
  -- dropped them, so the server only ever held {amount, method, label}. `label`
  -- is a ticket SUMMARY ("Pain +3 art."), so ranking it would have ranked
  -- tickets while claiming to rank products. The consequence was that "quel est
  -- mon produit le plus vendu" could only be answered when the caisse happened
  -- to run in the same browser as the dashboard — which, for a merchant with a
  -- till at the counter and a dashboard in the back office, is never.
  lines    TEXT,

  -- Where the money was earned. Unlike `method` (how it was paid), this is the
  -- operational surface: dining, terrace, takeaway, delivery, orderpro…
  -- Optional for historical rows; /api/feed reconstructs safe restaurant
  -- cases from their table visit / frozen receipt label.
  channel  TEXT,

  -- ── VENTE DE TEST : annulée, jamais effacée ────────────────────────────────
  -- Une installation, une formation, un essai d'imprimante laissent de vraies
  -- lignes dans les livres d'un vrai commerçant. L'opérateur doit pouvoir les
  -- sortir des chiffres — mais SUPPRIMER la ligne serait détruire une écriture
  -- financière, et une console d'assistance qui efface des ventes est une
  -- console qui, un jour, effacera la mauvaise.
  --
  -- `void_ts` non NULL = la vente est neutralisée : /api/feed cesse de la servir,
  -- donc elle disparaît du chiffre d'affaires, du nombre de ventes, du panier
  -- moyen, du classement produits, de la répartition des encaissements, du
  -- rapport journalier, des exports et des calculs de Kiwi AI — tout cela
  -- recalcule depuis le flux. La LIGNE, elle, reste, avec son montant, son
  -- panier et son horodatage d'origine. Remettre void_ts à NULL rend la vente
  -- aux livres à l'identique : c'est ce qui rend le geste réversible.
  --
  -- Le motif est obligatoire côté serveur (functions/api/admin/sales.js) et
  -- l'auteur est celui du code opérateur, pas une IP — voir sale_audit.
  void_ts     INTEGER,          -- epoch ms de l'annulation ; NULL = vente vivante
  received_ts INTEGER,          -- epoch ms à l'arrivée au serveur ; NULL = avant la migration 0023
  device_ts   INTEGER,          -- heure de l'appareil à l'encaissement (ts est l'heure corrigée) ; NULL = non envoyée
  void_reason TEXT,             -- onboarding|imprimante|formation|doublon|installation|autre
  void_note   TEXT,             -- l'explication écrite, obligatoire quand reason='autre'
  void_actor  TEXT,             -- libellé du code opérateur, ou 'equipe'
  void_actor_id TEXT,           -- operators.id quand il est connu

  -- Présentes en production (constaté le 2026-10-19), lues par AUCUN code
  -- aujourd'hui, et absentes de tout l'historique git de functions/. Déclarées ici
  -- pour que schema.sql décrive la base réelle ; les retirer serait effacer des
  -- données, donc c'est une décision du propriétaire, pas d'une migration.
  seller_id   TEXT,
  seller_name TEXT,

  -- ── QUI A ÉCRIT LA VENTE ───────────────────────────────────────────────────
  -- Lu par /api/sale dans l'identité AUTHENTIFIÉE de la requête, jamais dans le
  -- corps (id, canal et libellé sont choisis par le client) :
  --   'till:<appareil>'   une caisse appairée prouvée par son jeton d'appareil,
  --                       sans autre identité dans le même navigateur ;
  --   'shared:<appareil>' la même caisse, mais le navigateur porte aussi une
  --                       session de compte ou d'employé (tableau de bord ou
  --                       app serveur ouverts sur la tablette : indiscernables) ;
  --   'till'              un ancien jeton de caisse, sans appareil ;
  --   'employee'          l'app employé (serveur en service) ;
  --   'account'           le propriétaire ou un opérateur.
  -- NULL pour toute vente écrite avant cette colonne, et pour les
  -- remboursements et encaissements de livraison (autres routes). Le Z d'une
  -- caisse ne certifie que les reçus 'till:<son appareil>' : tout le reste reste
  -- une information (z-reconciliation.js), jamais une fausse alerte.
  written_by  TEXT,

  -- La cliente de la vente : l'id de sa fiche du carnet (clients.id), envoyé par la
  -- caisse. NULL pour toute vente écrite avant cette colonne : l'écran dit
  -- « client non renseigné ». Un avoir émis contre une vente importée retrouve
  -- ainsi la bonne fiche.
  client_id   TEXT,

  -- Le tarif appliqué à la vente (price_lists.id) ; NULL = prix principal du
  -- catalogue. Écrit par _sale-stamp.js, jamais déplacé par un renvoi.
  price_list_id TEXT
);

-- Atomic invalidations for every sales mutation, including rowid reuse.
CREATE TABLE IF NOT EXISTS sale_changes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant TEXT NOT NULL,
  sale_rowid INTEGER NOT NULL,
  sale_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_sale_changes_merchant_seq ON sale_changes (merchant, seq);

CREATE TRIGGER IF NOT EXISTS sales_change_log AFTER UPDATE ON sales BEGIN
  INSERT INTO sale_changes (merchant, sale_rowid, sale_id)
    SELECT OLD.merchant, OLD.rowid, OLD.id
    WHERE OLD.merchant IS NOT NEW.merchant OR OLD.rowid IS NOT NEW.rowid OR OLD.id IS NOT NEW.id;
  INSERT INTO sale_changes (merchant, sale_rowid, sale_id) VALUES (NEW.merchant, NEW.rowid, NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS sales_change_insert AFTER INSERT ON sales BEGIN
  INSERT INTO sale_changes (merchant, sale_rowid, sale_id) VALUES (NEW.merchant, NEW.rowid, NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS sales_change_delete AFTER DELETE ON sales BEGIN
  INSERT INTO sale_changes (merchant, sale_rowid, sale_id) VALUES (OLD.merchant, OLD.rowid, OLD.id);
END;

-- Customer-facing receipt value is distinct from attributed merchant revenue.
-- A Maison consignment sale can have 0 MAD of owner revenue while the customer
-- still holds a valid 1,200 MAD receipt. Returns and credits validate against
-- this immutable gross ticket amount without inflating sales reporting.
CREATE TABLE IF NOT EXISTS sale_receipts (
  merchant TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  gross_ticket_cents INTEGER NOT NULL,
  consigned_cents INTEGER NOT NULL DEFAULT 0,
  created_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, sale_id)
);

-- A delivery sold on cash-on-delivery is a 0 MAD sale (settlementKind
-- 'receivable'). Each time the courier pays, all or part, /api/receivables
-- writes ONE ordinary sale for the amount received and links it here. The sum
-- never exceeds what was owed. Cash only from a paired till (it is in that
-- till's drawer); transfer and cheque from the owner too. collected_by_* is the
-- staff identity verifyStaffPin returned, never a code.
-- functions/api/receivables.js heals this table on first use.
CREATE TABLE IF NOT EXISTS delivery_collections (
  merchant TEXT NOT NULL,
  collection_sale_id TEXT NOT NULL,  -- the sale that brought the money in
  sale_id TEXT NOT NULL,             -- the delivery sale
  method TEXT NOT NULL,              -- cash | transfer | cheque
  amount_cents INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  collected_by_id TEXT,
  collected_by_name TEXT,
  PRIMARY KEY (merchant, collection_sale_id)
);
CREATE INDEX IF NOT EXISTS delivery_collections_sale ON delivery_collections (merchant, sale_id);

-- Retail down-payments: the bill remains open independently of daily receipts.
-- Existing D1 databases must run migrations/legacy/2026-09-27-retail-balances.sql.
CREATE TABLE IF NOT EXISTS retail_balances (
  merchant TEXT NOT NULL, id TEXT NOT NULL, customer_id TEXT NOT NULL,
  ticket_ref TEXT NOT NULL, total_cents INTEGER NOT NULL CHECK(total_cents > 0),
  created_ts INTEGER NOT NULL,
  -- 0028 · L'avance (acompte) : 'avance' quand la cliente a versé une partie
  -- pour qu'on lui garde la pièce, 'credit' quand tout le ticket part sur son
  -- compte. Vide = note ouverte avant 0028, jamais expirée d'office.
  kind TEXT NOT NULL DEFAULT '',
  expires_ts INTEGER,            -- fin de l'avance (réglage « Validité d'une avance ») ; NULL = sans limite
  lines TEXT,                    -- les pièces gardées, JSON [{pid,size,color,qty,name,barcode}]
  closed_ts INTEGER,             -- avance expirée : pièces scannées, remises en stock
  close_reason TEXT,             -- 'avance-expired'
  close_credit_code TEXT,        -- l'avoir né de l'argent versé
  PRIMARY KEY (merchant, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS retail_balances_ticket ON retail_balances(merchant, ticket_ref);
CREATE INDEX IF NOT EXISTS retail_balances_customer ON retail_balances(merchant, customer_id, created_ts DESC);
CREATE TABLE IF NOT EXISTS retail_balance_receipts (
  merchant TEXT NOT NULL, balance_id TEXT NOT NULL, sale_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0), method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','posted')),
  created_ts INTEGER NOT NULL, PRIMARY KEY (merchant, sale_id),
  FOREIGN KEY (merchant, balance_id) REFERENCES retail_balances(merchant, id)
);
CREATE INDEX IF NOT EXISTS retail_balance_receipts_by_balance
  ON retail_balance_receipts(merchant, balance_id, created_ts);
-- Carnet de crédit du patron (21 nov. 2026, functions/api/_credit-accounts.js).
-- Ce qui est dû reste lu dans l'ardoise (store_docs 'creditbook') et dans
-- retail_balances ; une ligne par client garde le plafond, la langue des
-- rappels, le dernier rappel et l'échéancier (JSON, écrit en compare-and-swap
-- sur rev). Ce que les règlements couvrent se recalcule à chaque lecture
-- (baseline_paid_cents : le total versé quand les lignes ont été écrites,
-- pool_cents : l'argent alors posé sur la ligne des échéances, voir _credit-plan.js). credit_settings :
-- le délai accordé à une dette sans échéance (30 jours par défaut).
CREATE TABLE IF NOT EXISTS credit_accounts (
  merchant TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('carnet','client')),
  customer_key TEXT NOT NULL,
  limit_cents INTEGER CHECK(limit_cents IS NULL OR limit_cents >= 0),
  lang TEXT NOT NULL DEFAULT '',
  baseline_paid_cents INTEGER NOT NULL DEFAULT 0,
  pool_cents INTEGER NOT NULL DEFAULT 0,
  reminded_ts INTEGER NOT NULL DEFAULT 0,
  schedule TEXT NOT NULL DEFAULT '[]',
  rev INTEGER NOT NULL DEFAULT 0,
  updated_ts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (merchant, source, customer_key)
);
CREATE TABLE IF NOT EXISTS credit_events (
  merchant TEXT NOT NULL, id TEXT NOT NULL,
  source TEXT NOT NULL, customer_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('schedule','limit','limit-override','limit-used','limit-unapproved','collected','reminded','promise','settings')),
  amount_cents INTEGER NOT NULL DEFAULT 0,
  actor TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '',
  ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, id)
);
CREATE INDEX IF NOT EXISTS credit_events_customer ON credit_events(merchant, source, customer_key, ts DESC);
CREATE TABLE IF NOT EXISTS credit_settings (
  merchant TEXT PRIMARY KEY,
  term_days INTEGER NOT NULL DEFAULT 30 CHECK(term_days >= 0 AND term_days <= 365),
  updated_ts INTEGER NOT NULL DEFAULT 0
);
-- Existing databases: add the column in place. SQLite has no
-- ADD COLUMN IF NOT EXISTS, so this errors harmlessly ("duplicate column name")
-- when re-run on a schema that already has it — the rest of the file still
-- applies. See docs/ops/LIVE_LINK.md.
-- `node tools/d1-schema.mjs` les nomme, `--apply --yes` les pose.
-- Tant que ces colonnes manquent, tout continue de fonctionner : /api/feed
-- retombe sur sa requête d'origine et la console refuse l'annulation en le
-- disant, plutôt que d'échouer en silence.

-- The dashboard polls "WHERE merchant = ? AND rowid > ? ORDER BY rowid".
-- Index on merchant alone is enough: on a rowid table SQLite implicitly
-- appends rowid to every index, so this covers the (merchant, rowid) order.
-- (You cannot name rowid in CREATE INDEX — SQLite rejects it.)
CREATE INDEX IF NOT EXISTS idx_sales_merchant ON sales (merchant);
CREATE INDEX IF NOT EXISTS idx_sales_merchant_seller_ts ON sales (merchant, seller_id, ts);
-- /api/sales-summary and /api/feed?from= read one store over a date window.
CREATE INDEX IF NOT EXISTS idx_sales_merchant_ts ON sales (merchant, ts);
-- Explicit stream predicate avoids changing the legacy latest-500 query plan.
CREATE INDEX IF NOT EXISTS idx_sales_merchant_void_ts ON sales (merchant, void_ts) WHERE void_ts >= 0;

-- Numeric receipt references are allocated independently from the money ledger.
-- `next_value` is the first number that has never been reserved. A till advances
-- it atomically by a small range, persists that lease locally, and can therefore
-- continue offline without colliding with another till. Gaps are intentional:
-- losing an unused lease must never make its numbers available to somebody else.
CREATE TABLE IF NOT EXISTS ticket_sequences (
  merchant   TEXT NOT NULL,
  period     INTEGER NOT NULL, -- calendar year; keeps the visible ref at <= 5 digits
  next_value INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, period)
);

-- Restaurant order numbers are operational call numbers, reset weekly. They
-- cannot be derived from MAX(orders.number): support may delete a test/cancelled
-- row, and that must create a gap rather than make the next guest reuse it.
CREATE TABLE IF NOT EXISTS order_sequences (
  merchant   TEXT NOT NULL,
  period     INTEGER NOT NULL, -- Monday 00:00 Africa/Casablanca, epoch ms
  next_value INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, period)
);

-- ── Accounts (merchant login + lead capture) ────────────────────────────────
-- One row per merchant who signs up. Passwords are PBKDF2-SHA256: `salt` and
-- `hash` are hex; the plaintext password is never stored. This table doubles as
-- the leads list (email/name/business/created_ts); signups are also mirrored to
-- a Google Sheet via LEADS_WEBHOOK. See functions/auth/*.
CREATE TABLE IF NOT EXISTS accounts (
  id         TEXT PRIMARY KEY,       -- "acc-<uuid>"
  email      TEXT NOT NULL UNIQUE,   -- normalized lowercase, login key
  name       TEXT,                   -- contact name
  business   TEXT,                   -- établissement
  salt       TEXT NOT NULL,          -- PBKDF2 salt (hex)
  hash       TEXT NOT NULL,          -- PBKDF2 derived key (hex)
  created_ts INTEGER NOT NULL,       -- epoch ms of signup
  status     TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'suspended' (frozen for non-payment)

  -- ── LES TROIS ADRESSES D'UN CLIENT ────────────────────────────────────────
  -- `email` ci-dessus est l'adresse de CONNEXION : la clé unique, celle que le
  -- client tape pour entrer. Ce n'était pas seulement ça jusqu'ici, c'était
  -- aussi la seule — donc corriger une adresse de connexion mal saisie changeait
  -- du même geste l'adresse à laquelle Kiwi écrit, et inversement.
  --
  -- Les deux suivantes séparent enfin les rôles. Elles sont FACULTATIVES et
  -- vides par défaut : vide ⇒ « la même que la connexion », ce qui est le vrai
  -- état de tous les comptes existants. On ne recopie pas `email` dedans à la
  -- migration — une copie ne saurait plus dire si le client a choisi cette
  -- adresse pour sa facturation ou si personne n'a jamais posé la question.
  contact_email TEXT,                -- l'adresse à laquelle Kiwi écrit au commerce
  billing_email TEXT,                -- facturation / comptabilité, quand elle diffère
  session_epoch INTEGER NOT NULL DEFAULT 0, -- password recovery revokes older signed sessions
  -- Le slug d'établissement réservé à l'inscription (functions/auth/signup.js).
  -- Le contrôle « nom déjà pris » lisait puis écrivait en deux temps : deux
  -- inscriptions simultanées sous deux e-mails pouvaient revendiquer le même
  -- slug, donc le même locataire. L'index unique ci-dessous fait perdre la
  -- seconde. NULL pour les comptes antérieurs (jamais recopié : les anciens
  -- comptes « client » partagent ce slug, un index unique les refuserait) ;
  -- le balayage de signup.js continue de les couvrir.
  business_slug TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_business_slug ON accounts (business_slug) WHERE business_slug IS NOT NULL;

-- Sessions propriétaire fermées par /auth/logout, par sid (le jeton est signé et
-- sans état : sans cette ligne une copie restait valable jusqu'à son échéance).
-- expires_ts = dernière échéance possible d'un jeton de la session ; au-delà la
-- ligne ne sert plus et logout la purge.
CREATE TABLE IF NOT EXISTS session_revocations (
  sid        TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  expires_ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_revocations_expires ON session_revocations (expires_ts);

-- Palier de la session, par appareil (sid) : qui a déverrouillé ce tableau de
-- bord avec son code. owner | manager | reception. Inscrit par /api/pin/verify et
-- /api/pin/face, lu par les routes du patron (functions/auth/_session-tier.js).
-- Pas de ligne = palier d'avant (patron) ; la ligne vit en base, pas dans un
-- cookie, pour qu'effacer ses cookies ne rende jamais le palier du patron.
CREATE TABLE IF NOT EXISTS session_tiers (
  sid        TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  tier       TEXT NOT NULL,
  staff_id   TEXT,
  updated_ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_tiers_updated ON session_tiers (updated_ts);

-- Sessions dont le tableau de bord est verrouillé (functions/auth/_dashboard-lock.js).
-- Posée à chaque chargement du tableau de bord (et par POST /api/pin/lock pour
-- l'app native), retirée par un code prouvé (/api/pin/verify) ou par Face ID au
-- palier qu'un code a prouvé sur ce sid. Verrouillée, la session n'a que la porte
-- et ce que le comptoir lit. Seulement pour un compte qui a au moins un code.
CREATE TABLE IF NOT EXISTS session_locks (
  sid        TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  locked_ts  INTEGER NOT NULL
);

-- Droits de l'équipe, par personne (functions/api/_permissions.js,
-- assets/permissions-catalog.js). `staff_key` est l'identifiant du membre dans
-- le document `team` (stable), sinon « name:<nom normalisé> ». Aucun code ici.
-- Rien ne s'applique avant l'activation par le propriétaire
-- (staff_permission_settings.activated_ts) : chaque route garde sa règle d'avant.
CREATE TABLE IF NOT EXISTS staff_permissions (
  merchant   TEXT NOT NULL,
  staff_key  TEXT NOT NULL,
  preset     TEXT NOT NULL,
  grants     TEXT NOT NULL DEFAULT '[]',
  denies     TEXT NOT NULL DEFAULT '[]',
  name       TEXT NOT NULL DEFAULT '',
  updated_ts INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  held_ts    INTEGER NOT NULL DEFAULT 0,
  held_by    TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, staff_key)
);
-- Les rôles par défaut modifiés par le propriétaire.
CREATE TABLE IF NOT EXISTS staff_permission_presets (
  merchant   TEXT NOT NULL,
  preset     TEXT NOT NULL,
  perms      TEXT NOT NULL DEFAULT '[]',
  updated_ts INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, preset)
);
-- Activation, seuil de remise libre et reprise des anciens réglages du navigateur.
CREATE TABLE IF NOT EXISTS staff_permission_settings (
  merchant           TEXT PRIMARY KEY,
  free_discount_pct  INTEGER NOT NULL DEFAULT 10,
  legacy_doc         TEXT,
  legacy_imported_ts INTEGER,
  activated_ts       INTEGER NOT NULL DEFAULT 0,
  activated_by       TEXT NOT NULL DEFAULT '',
  updated_ts         INTEGER NOT NULL,
  updated_by         TEXT NOT NULL DEFAULT ''
);
-- Journal : qui a changé quoi, quand. Lu par le propriétaire seul.
CREATE TABLE IF NOT EXISTS staff_permission_audit (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant      TEXT NOT NULL,
  ts            INTEGER NOT NULL,
  actor         TEXT NOT NULL,
  actor_label   TEXT NOT NULL DEFAULT '',
  subject       TEXT NOT NULL,
  subject_label TEXT NOT NULL DEFAULT '',
  change        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_staff_permission_audit ON staff_permission_audit (merchant, ts);
-- La preuve d'un geste (espèces, tiroir, clôture, remise) ne couvre qu'un fait :
-- la première route qui la consomme y attache sa référence (functions/api/_act-proof.js).
CREATE TABLE IF NOT EXISTS staff_permission_proofs (
  merchant TEXT NOT NULL,
  jti      TEXT NOT NULL,
  kind     TEXT NOT NULL,
  ref      TEXT NOT NULL,
  staff_id TEXT NOT NULL DEFAULT '',
  used_ts  INTEGER NOT NULL,
  PRIMARY KEY (merchant, jti)
);
-- Base déjà déployée : `node tools/d1-schema.mjs` dit ce qui manque.
-- The site gate (functions/_middleware.js → accountActive) revokes a live
-- session as soon as its account row is missing (deleted) or status='suspended'.

-- ── Operator console (Kiwi's own back-office) ───────────────────────────────
-- Operator access codes for kiwi-admin.html. Hashed exactly like account
-- passwords (PBKDF2-SHA256, per-code salt); plaintext is never stored. Add/delete
-- from the console's "Opérateurs" panel. Bootstrap the first code via the staff
-- bypass (owner/partner). See docs/ops/ADMIN.md.
CREATE TABLE IF NOT EXISTS operators (
  id         TEXT PRIMARY KEY,       -- "op-<uuid>"
  label      TEXT,                   -- human name for the code ("Badr", "Partner")
  salt       TEXT NOT NULL,
  hash       TEXT NOT NULL,
  created_ts INTEGER NOT NULL
);

-- Staff PINs per merchant — what the caisse/serveur PIN pad resolves to a role.
-- Managed remotely from the console so an owner never has to. role is free text
-- (serveur | plongeur | caisse | manager | …). pin is 4 digits, unique per
-- merchant. Absent for a merchant ⇒ the app falls back to its hardcoded defaults.
CREATE TABLE IF NOT EXISTS staff_pins (
  id         TEXT PRIMARY KEY,       -- "pin-<uuid>"
  merchant   TEXT NOT NULL,
  pin        TEXT NOT NULL,          -- 4-digit
  name       TEXT,                   -- staff member name
  role       TEXT NOT NULL,
  created_ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pins_merchant ON staff_pins (merchant);

-- Per-STORE config, and the store registry. One row per merchant slug, two jobs:
--
--  1. FEATURE FLAGS — operator-only (maps to pricing tiers). `features` is a JSON
--     object of module→bool; a missing key means the module is ON (current
--     behavior), so an absent row = the full interface. Toggling a module OFF
--     hides it in that merchant's real app on next load.
--
--  2. WHO OWNS THE STORE — account_id + name. One login can hold SEVERAL
--     établissements (a boutique and a restaurant): the dashboard's venue
--     switcher creates them, and each has its own slug, its own till, its own
--     staff and its own money. Without an owner column the server could not tell
--     a client's second shop from a stranger's, so every store on an account was
--     forced onto the ONE slug derived from accounts.business — which meant the
--     second store silently overwrote the first one's type, shared its staff
--     PINs, and reached the operator console as a nameless, ownerless row filed
--     under "démos". account_id is claimed first-write-wins by the account that
--     syncs the slug (functions/api/config.js) and is what lets a store be read
--     and written by its owner and only its owner. name is the store's own
--     display name, so the console prints "Café Nord", not a bare slug.
--
-- account_id NULL = a row from before the registry, or a demo store an operator
-- seeded. Those keep working exactly as before; the first sync from the matching
-- account adopts them.
CREATE TABLE IF NOT EXISTS merchant_config (
  test_account INTEGER NOT NULL DEFAULT 0 CHECK (test_account IN (0, 1)),
  poll_checked_ts INTEGER,
  poll_mode TEXT,
  merchant   TEXT PRIMARY KEY,       -- slugMerchant(store name)
  features   TEXT NOT NULL,          -- JSON: {"stock":false,"reservations":false,…}
  plan       TEXT,                   -- basic | pro | ultra | ultimate (optional)
  type       TEXT,                   -- business subtype from onboarding kiwiBizType
                                     -- (restaurant|cafe|boutique|pharmacie|spa|coiffure|…);
                                     -- decides which module set the operator console shows
  account_id TEXT,                   -- accounts.id of the owner ("acc-<uuid>"); NULL = unclaimed
  name       TEXT,                   -- the store's own name ("Café Nord")
  -- active | pending | suspended, PER STORE. `pending` is a fully onboarded
  -- establishment that may explore Kiwi but has not yet been accepted as a
  -- subscriber by God Mode. Existing/legacy NULL rows remain active.
  -- accounts.status freezes a whole LOGIN, which
  -- is the wrong instrument for a client who runs a boutique and a café and has
  -- stopped paying for one of them: freezing the login takes down the shop that
  -- is paid up too. A suspended store keeps every byte it owns — this only cuts
  -- what it can DO: no new sale, no write, no public ordering page.
  -- NULL is read as active, so every row that predates the column is untouched.
  status     TEXT,

  -- ── LE MILLÉSIME DES CAISSES ──────────────────────────────────────────────
  -- Le jeton de caisse (`kiwi_till`) était HMAC(secret, 'kiwi-till-v1:' + slug) :
  -- une fonction pure du nom de la boutique. La même valeur pour tous les
  -- appareils, sans expiration, et RIEN dans le dépôt ne pouvait l'annuler —
  -- alors que le code promettait « jusqu'à ce que le commerçant dépaire ». Un
  -- téléphone d'employé parti gardait donc l'accès au carnet clients et au stock,
  -- et la seule coupure possible, la rotation d'AUTH_SECRET, aurait déconnecté
  -- tous les commerçants en même temps.
  --
  -- Le jeton porte maintenant ce nombre, et il entre dans la signature.
  -- L'incrémenter (POST /api/pair/revoke) périme toutes les caisses de CETTE
  -- boutique. Tant qu'il vaut 0, l'ancienne forme reste acceptée : aucun
  -- comptoir en service ne tombe au déploiement.
  till_epoch INTEGER NOT NULL DEFAULT 0,

  -- ── LA VILLE, ET CE QUE CET ÉTABLISSEMENT NOUS RAPPORTE ───────────────────
  -- La ville peut être posée par le propriétaire à la création du magasin, si
  -- elle est encore vide, puis complétée par l'opérateur. Le MRR reste réservé
  -- à l'opérateur. Ces colonnes n'existaient nulle part : ni le compte ni la fiche magasin ne
  -- portaient de ville, et rien dans la base ne disait ce qu'un abonnement vaut.
  -- La vue d'ensemble en avait besoin pour répondre à « dans quelles villes
  -- sommes-nous » et « combien faisons-nous par mois » avec des chiffres réels
  -- plutôt qu'avec une estimation présentée comme un fait.
  --
  -- `city` est saisie à la main et NULL tant que personne ne l'a posée. La vue
  -- compte les non-renseignés à part et le dit — « 12 sur 18 situés » — parce
  -- qu'un classement de villes construit sur la moitié du parc et présenté
  -- comme complet est un chiffre faux.
  --
  -- `mrr` est le montant mensuel CONVENU pour cet établissement, en dirhams
  -- entiers. NULL = rien de convenu à la main, donc le tarif public du palier
  -- s'applique (basic 199 · pro 399 · ultra 1 499). Il existe pour Ultimate,
  -- qui est sur devis et n'a donc pas de prix public : sans cette colonne un
  -- client Ultimate compte pour zéro dans le total, ce qui est pire qu'un
  -- inconnu affiché comme inconnu. Renseigné, il l'emporte sur le tarif du
  -- palier — c'est ce qui permet aussi d'inscrire une remise consentie.
  city       TEXT,
  mrr        INTEGER,

  -- ── CYCLE COMMERCIAL ────────────────────────────────────────────────────
  -- Ces champs sont administrés uniquement depuis God Mode. `billing_cycle`
  -- décrit la périodicité du contrat payant ; les dates ISO (YYYY-MM-DD)
  -- restent lisibles dans D1 et évitent les décalages de fuseau horaire.
  -- `subscription_kind=trial` donne accès au magasin via status=active, tout en
  -- conservant une échéance distincte et visible par l'opérateur.
  subscription_kind  TEXT,          -- paid | trial (NULL = ancien contrat payé)
  billing_cycle      TEXT,          -- monthly | annual
  subscription_start TEXT,          -- YYYY-MM-DD
  subscription_end   TEXT,          -- YYYY-MM-DD
  trial_start        TEXT,          -- YYYY-MM-DD
  trial_end          TEXT,          -- YYYY-MM-DD
  trial_days         INTEGER,       -- durée convenue, en jours
  updated_ts INTEGER NOT NULL,
  -- Fuseau et heure de bascule de la journée commerciale (functions/api/timezone.js,
  -- _business-day.js). Posées à l'exécution par timezone.js en production.
  timezone        TEXT,             -- IANA, ex. Africa/Casablanca ; NULL = défaut
  business_cutoff INTEGER,          -- heure de bascule 0–12 ; NULL = 05:00 historique
  -- Pays d'exploitation (assets/country-catalog.js, réglé dans la console God Mode,
  -- functions/api/admin/country.js) : devise, TVA/IVA, identifiant fiscal. NULL = Maroc.
  country         TEXT
);
-- Base déjà déployée : `node tools/d1-schema.mjs` dit ce qui manque.
-- Tant que city/mrr manquent, la console reste utilisable : /api/admin/overview
-- retombe sur une requête sans elles et répond `columns:{city:false,mrr:false}`,
-- que la vue d'ensemble affiche telle quelle au lieu de montrer « 0 ville ».
CREATE INDEX IF NOT EXISTS idx_config_account ON merchant_config (account_id);
-- Mirrored up from the client at onboarding (assets/onboarding.js → KiwiConfig
-- .syncType → POST /api/config); the console reads it to show boutique modules
-- for a boutique, restaurant modules for a restaurant, etc.

-- ── Caisse pairing (dashboard ⇄ caisse, cross-device) ───────────────────────
-- One row per 6-digit pairing code the dashboard issues (functions/api/pair/
-- create.js). A caisse on any device redeems it (functions/api/pair/redeem.js) to
-- become that merchant's store, of the right trade. Single-use: redeem stamps
-- used_ts in one atomic UPDATE. The partial unique index guarantees at most one
-- LIVE (unused) code per value at a time; expired/used rows keep the code free
-- for reuse. Codes carry the store's type/subtype/name so the caisse boots the
-- matching vertical with no extra lookup.
CREATE TABLE IF NOT EXISTS pairings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL,
  merchant    TEXT NOT NULL,
  type        TEXT,
  subtype     TEXT,
  name        TEXT,
  account_id  TEXT,
  created_ts  INTEGER NOT NULL,
  expires_ts  INTEGER NOT NULL,
  used_ts     INTEGER,
  -- NULL = code de caisse ; 'cuisine' = écran cuisine seul ; 'serveur' = app serveur seule.
  role        TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS pairings_code_live ON pairings(code) WHERE used_ts IS NULL;

-- Failed-redeem counter, one row per client IP. /api/pair/redeem cannot require a
-- session (a till has no login), so a 6-digit code was the only thing standing
-- between a script and binding its own device to somebody else's store: 900 000
-- codes with no attempt cap is a few hours of grinding for whatever codes happen
-- to be live. This caps the guessing per source. A SUCCESSFUL redeem clears the
-- row, so a shop fumbling its own code is never punished for long, and rows older
-- than the window are ignored (and overwritten) rather than needing a sweeper.
CREATE TABLE IF NOT EXISTS pair_attempts (
  ip            TEXT PRIMARY KEY,
  fails         INTEGER NOT NULL DEFAULT 0,
  first_ts      INTEGER NOT NULL,
  blocked_until INTEGER
);

-- ── Paired till devices (per-device revocation) ──────────────────────────────
-- A till token names its device (functions/auth/_lib.js › tillDeviceToken).
-- Pairing records the device; the owner can revoke ONE device through
-- /api/pair/devices without moving till_epoch for every till. Created on first
-- use by ensureTillDevices(): prod D1 may not have it yet, and a missing table
-- means no device was ever revoked.
CREATE TABLE IF NOT EXISTS till_devices (
  merchant     TEXT NOT NULL,
  device_id    TEXT NOT NULL,
  label        TEXT,
  paired_ts    INTEGER,
  last_seen_ts INTEGER,
  revoked_ts   INTEGER,
  PRIMARY KEY (merchant, device_id)
);

-- ── Espace comptable (accès en lecture seule d'un expert-comptable) ──────────
-- Le propriétaire invite son comptable (functions/api/comptable/access.js) : un
-- lien comptable.html#<jeton>, montré UNE fois. Seule l'empreinte SHA-256 du
-- jeton est stockée. L'échange du lien (session.js) pose le cookie `kiwi_acct`
-- que seul books.js honore. Créée au premier usage par ensureAccountantAccess() :
-- la production a toujours du retard sur ce fichier.
CREATE TABLE IF NOT EXISTS accountant_access (
  id           TEXT PRIMARY KEY,
  merchant     TEXT NOT NULL,
  label        TEXT,
  email        TEXT,
  token_hash   TEXT NOT NULL UNIQUE,
  created_ts   INTEGER NOT NULL,
  created_by   TEXT NOT NULL,      -- accounts.id, ou 'op:<operators.id>'
  last_seen_ts INTEGER,
  revoked_ts   INTEGER,
  expires_ts   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_accountant_access_merchant ON accountant_access (merchant, created_ts);

-- ── Published menu (customer QR self-order → kiwi-order.html) ────────────────
-- One row per merchant: the carte a customer sees after scanning the table QR.
-- The merchant's dashboard menu lives client-side (localStorage, per-venue, via
-- assets/menu-catalog.js) — a record NO customer device can read. This table is
-- the PUBLISHED copy: the dashboard mirrors its menu up here (functions/api/menu
-- .js POST, merchant derived from the session) and the customer page reads it
-- back (GET, public — see the allow-list in functions/_middleware.js). It holds
-- ONLY what a customer is meant to see: the display name, the trade type, and the
-- menu itself. Never PINs, sales, or any account data.
--   data JSON shape (mirrors assets/menu-catalog.js's store):
--     { cats:  [{ id, name, sub:[{id,name}] }],
--       items: [{ id, name, price, catId, subId, desc, avail }] }
CREATE TABLE IF NOT EXISTS menus (
  merchant   TEXT PRIMARY KEY,         -- slugMerchant(business) — the QR's ?merchant=
  name       TEXT,                     -- display name shown to the customer
  type       TEXT,                     -- trade (cafe|restaurant|…), for future theming
  data       TEXT NOT NULL,            -- JSON: { cats:[…], items:[…] }
  updated_ts INTEGER NOT NULL
);
-- OrderPro reuses this row rather than adding a second published-catalogue
-- table. Two things changed, both additive and both backward-compatible with
-- every menu published before them:
--   · items may carry `photo` / `video` — /api/media/… URLs, never bytes (the
--     files live in R2; see functions/api/media/).
--   · when `type` = 'boutique', `data` holds STOCK instead of a carte:
--       { categories:[{id,name}],
--         products:  [{id,name,categoryId,priceMAD,photo}],
--         variants:  [{id,productId,colorId,size,stock,barcodes:[…]}],
--         colors:    [{id,label,hex}] }
--     `type` decides which sanitizer runs on write and read, so the two shapes
--     can never be confused (functions/api/menu.js).

-- ── OrderPro · order relay (customer phone → caisse → kitchen) ───────────────
-- One row per order a phone sends after tapping an NFC tag. The customer's phone
-- and the till share no browser, no storage and no Bluetooth — this table is the
-- entire link between them.
--
-- The caisse polls its own slug for rows that changed, staff ACCEPT one, and only
-- then is it a kitchen ticket. Nothing auto-accepts and no timeout ever promotes
-- an order: a ticket the kitchen never saw is worse than a customer who waited to
-- be told. The phone polls the same row, so what it shows is the real state.
--
-- `number` is the per-week human ticket number the customer reads out at the
-- counter ("commande 047"). It is assigned inside the INSERT (one statement), so
-- two phones ordering in the same second can never be handed the same number.
CREATE TABLE IF NOT EXISTS orders (
  id         TEXT PRIMARY KEY,   -- "ord-<ts>-<rand>"
  merchant   TEXT NOT NULL,      -- tenant key (slugMerchant — same spine as sales/menus)
  number     INTEGER NOT NULL,   -- human ticket number (per merchant, Mon–Sun)
  mode       TEXT NOT NULL,      -- 'table' | 'takeout'
  table_no   TEXT,               -- table number for dine-in, empty for takeout
  total      INTEGER NOT NULL,   -- MAD, whole dirhams
  lines      TEXT NOT NULL,      -- JSON: [{id,name,qty,unitPrice,options,note}]
  status     TEXT NOT NULL,      -- 'pending' | 'accepted' | 'ready' | 'served' | 'rejected' | 'archived' (paid takeout, not a sale reversal)
  created_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  -- ── OrderPro · session de table (voir table_sessions, plus bas) ───────────
  -- Toute lecture qui les nomme garde son repli (queue.js) tant que la base
  -- déployée ne les a pas reçues : `node tools/d1-schema.mjs` dit lesquelles
  -- lui manquent, et `--apply --yes` les pose.
  session_id  TEXT,               -- table_sessions.id qui a passé la commande
  server_name TEXT,               -- le serveur affecté à la table, posé à l'acceptation
  menu_rev    INTEGER,            -- menus.updated_ts ayant servi à tarifer
  priced_ts   INTEGER,            -- NULL = prix jamais recalculés côté serveur
  client_ref  TEXT,               -- clé d'idempotence du téléphone
  paid_ts     INTEGER,            -- encaissée (au comptoir, ou avec l'addition de la table)
  cancel_actor_id TEXT NOT NULL DEFAULT '',
  cancel_actor_name TEXT NOT NULL DEFAULT '',
  cancel_ts INTEGER,
  -- ── Canaux extérieurs (voir le commentaire sous la table) ────────────────
  -- Elles n'étaient déclarées QUE dans un ALTER commenté : une base neuve ne
  -- les recevait donc jamais, et le repli en cascade de queue.js masquait leur
  -- absence en rendant `channel = 'kiwi'` et `ext_ref = ''` pour tout le monde.
  -- Une commande Glovo y perdait le numéro du prestataire — le seul mot commun
  -- entre son écran et le nôtre pour traiter une réclamation.
  channel     TEXT,               -- NULL/'kiwi' = relais OrderPro · 'glovo', 'shopify', 'generic'…
  ext_ref     TEXT,               -- le numéro que le prestataire imprime sur son bordereau
  customer    TEXT                -- JSON {name, phone, address, note} — le client, pas le coursier
);
-- The caisse polls "WHERE merchant = ? AND updated_ts > ?" — this index covers
-- both that and the per-merchant daily number lookup.
CREATE INDEX IF NOT EXISTS idx_orders_merchant ON orders (merchant, updated_ts);

-- ── CANAUX EXTÉRIEURS · une commande Glovo est une commande ─────────────────
-- Le coursier attend devant le comptoir que l'imprimante DU PRESTATAIRE sorte
-- son étiquette. Kiwi connaît déjà le chemin « commande extérieure → ticket
-- cuisine → imprimante » : c'est exactement ce que fait OrderPro depuis le
-- téléphone d'un client. Une commande de livraison n'est pas un autre objet,
-- c'est la même commande avec une autre provenance.
--
-- D'où trois colonnes sur `orders` plutôt qu'une deuxième table : la caisse qui
-- interroge sa file, l'écran cuisine, l'acceptation par le personnel et
-- l'impression fonctionnent alors sans une ligne de code de plus. Une table
-- parallèle aurait imposé de tout écrire deux fois, et de se tromper une fois.
--
--   channel   NULL/'kiwi' = le relais OrderPro d'origine. 'glovo', 'shopify',
--             'generic'… = une commande arrivée par /api/channel/order.
--   ext_ref   le numéro que le prestataire imprime sur son propre bordereau.
--             C'est le seul mot commun entre son écran et le nôtre quand il
--             faut réconcilier une réclamation ; sans lui, « la commande 4712 »
--             ne désigne rien chez nous.
--   customer  JSON {name, phone, address, note}. Le coursier n'est pas le
--             client : un ticket de livraison sans adresse ni téléphone oblige
--             à retourner voir la tablette du prestataire, ce qui annule tout
--             le bénéfice.
--
-- Les trois colonnes sont déclarées dans le CREATE TABLE ci-dessus. Elles ne
-- l'étaient PAS avant le 2026-08-11 — seul un ALTER commenté les portait, donc
-- aucune base neuve ne les recevait, et le repli de queue.js rendait l'absence
-- invisible. Base déjà déployée : `node tools/d1-schema.mjs`.

-- Le jeton qu'un prestataire présente pour déposer une commande.
--
-- Pourquoi pas la porte du site : Glovo, Shopify ou un relais Make n'ont ni
-- session ni cookie et n'en auront jamais. Il leur faut une clé porteuse, donc
-- une clé qui ne vaut QUE ça — déposer une commande chez UN commerçant. Elle ne
-- lit rien, n'accepte rien, ne voit aucune autre commande.
--
-- Le secret n'est jamais stocké en clair : la ligne ne garde qu'un SHA-256.
-- SHA-256 et non PBKDF2 (contrairement aux mots de passe et aux codes
-- opérateur) parce qu'un jeton de 32 octets tirés au hasard n'a pas de
-- dictionnaire à lui opposer — l'étirement ne protégerait de rien et coûterait
-- 100 000 itérations à chaque commande déposée.
--
-- `id` voyage DANS le jeton (kwc.<id>.<secret>) : sans lui il faudrait
-- parcourir toutes les lignes pour retrouver à qui appartient un secret.
CREATE TABLE IF NOT EXISTS channel_links (
  id         TEXT PRIMARY KEY,   -- "chl-<uuid>", la partie publique du jeton
  merchant   TEXT NOT NULL,      -- slugMerchant — même colonne vertébrale que sales/orders
  channel    TEXT NOT NULL,      -- 'glovo' | 'shopify' | 'generic' | …
  label      TEXT,               -- ce que le commerçant a écrit ("Glovo Maarif")
  hash       TEXT NOT NULL,      -- SHA-256 hex du secret ; le secret n'est montré qu'UNE fois
  config     TEXT,               -- JSON propre au canal (domaine boutique, …)
  status     TEXT NOT NULL DEFAULT 'active',   -- 'active' | 'paused'
  created_ts INTEGER NOT NULL,
  last_ts    INTEGER,            -- dernière commande reçue — « ça marche » se lit ici
  last_err   TEXT                -- dernier refus, pour diagnostiquer sans les logs
);
-- Un commerçant peut avoir plusieurs clés par canal (une par établissement, ou
-- une de rechange le temps d'une rotation), d'où l'index plutôt qu'une clé
-- primaire composite.
CREATE INDEX IF NOT EXISTS idx_channel_links_merchant ON channel_links (merchant, channel);

-- ── GLOVO · l'API Partners, sans clé par commerçant ─────────────────────────
-- Glovo n'a qu'UN jeton pour toute l'intégration Kiwi (functions/api/channel/
-- glovo/). Le commerçant se lit donc dans le corps de la notification : le
-- `store_id` que NOUS avons donné à Glovo pour cette adresse de magasin. Cette
-- table est la seule à le traduire ; un store_id absent ou en pause n'écrit rien.
CREATE TABLE IF NOT EXISTS glovo_stores (
  store_id     TEXT PRIMARY KEY,   -- l'« external id » de l'adresse chez Glovo
  merchant     TEXT NOT NULL,      -- slugMerchant
  prep_minutes INTEGER NOT NULL DEFAULT 15,  -- heure promise à l'acceptation
  status       TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'paused'
  created_ts   INTEGER NOT NULL,
  updated_ts   INTEGER NOT NULL,
  last_ts      INTEGER,            -- dernière commande reçue
  last_err     TEXT,               -- dernier refus, lisible sans les logs
  marketplace  INTEGER NOT NULL DEFAULT 0,  -- 1 = le magasin livre lui-même (Marketplace)
  closing_until TEXT,              -- fermeture temporaire demandée par Kiwi (ISO), NULL = ouvert
  closing_ts   INTEGER,            -- quand cette fermeture a été demandée
  menu_tx      TEXT,               -- dernier envoi du menu : transaction Glovo
  menu_status  TEXT,               -- 'PROCESSING' | 'SUCCESS' | 'FETCH_MENU_INVALID_PAYLOAD' | … | 'refused'
  menu_ts      INTEGER,
  menu_detail  TEXT,               -- erreurs lisibles (JSON court)
  menu_day     TEXT,               -- jour UTC des envois comptés (Glovo : 5 envois du menu par jour)
  menu_count   INTEGER NOT NULL DEFAULT 0,
  bulk_tx      TEXT,               -- dernière mise à jour en lot (dispo, prix)
  bulk_status  TEXT,               -- 'SUCCESS' | 'PROCESSING' | 'PARTIALLY_PROCESSED' | … | 'refused'
  bulk_ts      INTEGER,
  bulk_detail  TEXT,
  api_err      TEXT,               -- dernier refus de l'API Glovo (429, 503…), lisible par l'opérateur
  api_err_ts   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_glovo_stores_merchant ON glovo_stores (merchant);

-- Ce que Glovo sait déjà de la carte, article par article : la mise à jour en
-- lot n'envoie que ce qui a changé depuis (dispo, prix). kind = 'product' |
-- 'attribute' ; price_cents en centimes, envoyé à Glovo en dirhams.
CREATE TABLE IF NOT EXISTS glovo_menu_state (
  store_id    TEXT NOT NULL,
  kind        TEXT NOT NULL,
  item_id     TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  available   INTEGER NOT NULL,
  updated_ts  INTEGER NOT NULL,
  PRIMARY KEY (store_id, kind, item_id)
);

-- La limite de Glovo : 120 appels par minute et par adresse de magasin, tous
-- appels confondus. Un compteur par minute ; Kiwi s'arrête avant.
CREATE TABLE IF NOT EXISTS glovo_rate (
  store_id TEXT NOT NULL,
  minute   INTEGER NOT NULL,       -- floor(ms / 60000)
  n        INTEGER NOT NULL,
  PRIMARY KEY (store_id, minute)
);

-- Une commande Glovo ↔ son ticket Kiwi. La clé primaire est l'order_id de
-- Glovo : leurs relances (jusqu'à 3) retombent sur la même ligne, jamais sur un
-- second ticket. Elle garde aussi ce qu'il faut pour répondre à Glovo
-- (acceptée, prête, retirée) sans relire leur corps.
CREATE TABLE IF NOT EXISTS glovo_orders (
  order_id      TEXT PRIMARY KEY,
  store_id      TEXT NOT NULL,
  merchant      TEXT NOT NULL,
  kiwi_order_id TEXT NOT NULL,     -- orders.id
  order_code    TEXT,
  pickup        INTEGER NOT NULL DEFAULT 0,  -- 1 = le client vient chercher
  created_ts    INTEGER NOT NULL,
  cancelled_ts  INTEGER,
  cancel_reason TEXT,
  last_call     TEXT,              -- 'accept' | 'ready_for_pickup' | 'customer_picked_up'
  last_call_ts  INTEGER,
  last_call_err TEXT,
  picked_up_ts  INTEGER,           -- webhook « Order Picked Up » : le coursier Glovo l'a prise
  out_ts        INTEGER,           -- Marketplace : partie avec le livreur du magasin
  delivered_ts  INTEGER,           -- Marketplace : livrée (annoncée à Glovo)
  pickup_at     TEXT               -- heure de retrait annoncée (acceptation ou ajustement), ISO UTC
);
CREATE INDEX IF NOT EXISTS idx_glovo_orders_kiwi ON glovo_orders (kiwi_order_id);
CREATE INDEX IF NOT EXISTS idx_glovo_orders_merchant ON glovo_orders (merchant, created_ts);

-- ── SHOPIFY · connecteur d'inventaire invisible ───────────────────────────
-- Le commerçant autorise Kiwi depuis Intégrations ; aucun jeton Shopify ne
-- traverse le navigateur. Les jetons sont chiffrés en AES-GCM avec
-- SHOPIFY_TOKEN_KEY avant d'entrer dans D1. `channel_links` reste le chemin des
-- anciennes connexions webhook-only et porte aussi l'URL de webhook créée par
-- OAuth, mais jamais le jeton Admin API.
CREATE TABLE IF NOT EXISTS shopify_connections (
  merchant          TEXT PRIMARY KEY,
  shop_domain       TEXT NOT NULL UNIQUE,
  access_token_enc  TEXT NOT NULL,
  refresh_token_enc TEXT,
  token_expires_ts  INTEGER NOT NULL DEFAULT 0,
  refresh_expires_ts INTEGER NOT NULL DEFAULT 0,
  scopes            TEXT NOT NULL DEFAULT '',
  location_id       TEXT NOT NULL DEFAULT '',
  location_name     TEXT NOT NULL DEFAULT '',
  channel_link_id   TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL DEFAULT 'needs_location',
  connected_ts      INTEGER NOT NULL,
  updated_ts        INTEGER NOT NULL,
  last_sync_ts      INTEGER NOT NULL DEFAULT 0,
  last_error        TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_shopify_connections_shop
  ON shopify_connections (shop_domain, status);

-- L'état OAuth est une capacité courte, à usage unique. Seul son SHA-256 est
-- stocké ; voler une copie de D1 ne donne donc pas une URL de callback valide.
CREATE TABLE IF NOT EXISTS shopify_oauth_states (
  state_hash  TEXT PRIMARY KEY,
  merchant    TEXT NOT NULL,
  shop_domain TEXT NOT NULL,
  created_ts  INTEGER NOT NULL,
  expires_ts  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shopify_oauth_states_expiry
  ON shopify_oauth_states (expires_ts);

-- Une correspondance exacte lie une variante Kiwi à l'InventoryItem Shopify
-- d'un emplacement précis. Les noms ne sont jamais une clé : barcode d'abord,
-- SKU unique ensuite, sinon la ligne reste non liée.
CREATE TABLE IF NOT EXISTS shopify_variant_links (
  merchant             TEXT NOT NULL,
  kiwi_variant_id      TEXT NOT NULL,
  shopify_variant_id   TEXT NOT NULL,
  inventory_item_id    TEXT NOT NULL,
  location_id          TEXT NOT NULL,
  match_method         TEXT NOT NULL,
  last_shopify_quantity INTEGER,
  status               TEXT NOT NULL DEFAULT 'active',
  updated_ts            INTEGER NOT NULL,
  PRIMARY KEY (merchant, kiwi_variant_id),
  UNIQUE (merchant, shopify_variant_id, location_id)
);
CREATE INDEX IF NOT EXISTS idx_shopify_variant_links_inventory
  ON shopify_variant_links (merchant, inventory_item_id, location_id);

-- File durable et coalescée : dix ventes rapides d'une même variante donnent
-- une seule cible finale. Le passage caisse reste réussi même si Shopify est
-- indisponible ; le connecteur réessaie en arrière-plan.
CREATE TABLE IF NOT EXISTS shopify_sync_outbox (
  id               TEXT PRIMARY KEY,
  merchant         TEXT NOT NULL,
  kiwi_variant_id  TEXT NOT NULL,
  target_quantity  INTEGER NOT NULL,
  source_rev       INTEGER NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'pending',
  attempts         INTEGER NOT NULL DEFAULT 0,
  next_attempt_ts  INTEGER NOT NULL DEFAULT 0,
  last_error       TEXT NOT NULL DEFAULT '',
  created_ts       INTEGER NOT NULL,
  updated_ts       INTEGER NOT NULL,
  UNIQUE (merchant, kiwi_variant_id)
);
CREATE INDEX IF NOT EXISTS idx_shopify_sync_outbox_ready
  ON shopify_sync_outbox (status, next_attempt_ts, updated_ts);

-- Shopify peut livrer un webhook plusieurs fois. Son identifiant de livraison
-- est la clé d'idempotence, pas l'heure ni le corps de la commande.
CREATE TABLE IF NOT EXISTS shopify_webhook_events (
  shop_domain  TEXT NOT NULL,
  webhook_id   TEXT NOT NULL,
  topic        TEXT NOT NULL,
  received_ts  INTEGER NOT NULL,
  PRIMARY KEY (shop_domain, webhook_id)
);
CREATE INDEX IF NOT EXISTS idx_shopify_webhook_events_received
  ON shopify_webhook_events (received_ts);

-- ── BOUTIQUE · inventaire (le stock privé du commerçant) ────────────────────
-- Le catalogue d'une boutique — produits, déclinaisons couleur × taille, stock
-- et codes-barres — vivait UNIQUEMENT dans le localStorage du navigateur qui
-- l'avait saisi. Une fenêtre privée, un deuxième appareil ou un cache vidé et
-- l'inventaire n'existait plus : rien n'en gardait copie. C'est cette table.
--
-- Pourquoi PAS la table `menus` : `GET /api/menu` est PUBLIC (le client qui
-- scanne un QR n'a ni compte ni cookie de porte). `menus` ne contient donc que
-- ce qu'une boutique CHOISIT de publier. Ici c'est l'inventaire de travail —
-- stock réel, tous les codes-barres, articles non publiés — et sa lecture exige
-- toujours une preuve d'identité (session du compte, caisse appairée, ou
-- opérateur). Les deux ne doivent jamais se confondre.
--
-- Un seul document JSON par boutique, remplacé à chaque écriture : le catalogue
-- est petit (quelques milliers de variantes au plus) et les deux surfaces qui
-- l'éditent — le tableau de bord et la caisse — appartiennent au MÊME
-- commerçant. `rev` s'incrémente côté serveur à chaque écriture ; le client
-- renvoie la révision sur laquelle il s'est basé, et une écriture basée sur une
-- révision périmée est refusée (409) plutôt qu'écrasée. Le client fusionne alors
-- et réessaie, pour qu'un produit ajouté à la caisse ne disparaisse jamais parce
-- que le tableau de bord a enregistré une seconde plus tard.
CREATE TABLE IF NOT EXISTS catalogs (
  merchant   TEXT PRIMARY KEY,   -- slugMerchant(nom de la boutique) — même colonne vertébrale que sales/menus
  data       TEXT NOT NULL,      -- JSON : { v, categories[], products[], variants[], seq }
  rev        INTEGER NOT NULL,   -- révision monotone, incrémentée par le serveur
  updated_ts INTEGER NOT NULL
);

-- Un catalogue au-delà de 1,5 Mo ne tient plus dans une valeur D1 (2 Mo max).
-- Ses listes products / variants / moves sont alors réparties ici, en parts
-- d'éléments entiers ; la ligne `catalogs` garde une tête qui désigne la
-- génération courante. Voir functions/api/_catalog-parts.js. Les petits
-- catalogues ne lisent ni n'écrivent jamais cette table.
CREATE TABLE IF NOT EXISTS catalog_parts (
  merchant TEXT NOT NULL,       -- slugMerchant, comme catalogs.merchant
  gen      TEXT NOT NULL,       -- génération : celle que la tête désigne est la bonne
  part     INTEGER NOT NULL,    -- 0…n-1, dans l'ordre du document
  data     TEXT NOT NULL,       -- {"k":"products|variants|moves","items":[…]}
  PRIMARY KEY (merchant, gen, part)
);

-- ── LES AUTRES DONNÉES D'UN ÉTABLISSEMENT (carte, équipe, fidélité, plan…) ───
-- L'inventaire d'une boutique a eu sa copie serveur (table `catalogs`). Tout le
-- reste de ce qu'un commerçant configure vivait encore UNIQUEMENT dans le
-- localStorage du navigateur qui l'avait saisi : sa carte, son équipe et ses
-- plannings de paie, son programme de fidélité, son plan de salle. Un deuxième
-- appareil, une fenêtre privée ou un cache vidé, et l'établissement était vide.
-- Ressaisir vingt salariés et quatre semaines de planning parce qu'on a ouvert
-- Kiwi sur l'iPad du comptoir n'est pas acceptable.
--
-- Une seule table pour toutes ces fonctionnalités, plutôt qu'une table et un
-- endpoint chacune : six copies de la même logique de révision, ce sont six
-- occasions de se tromper sur la tenancy. C'est déjà la forme qu'impose
-- assets/venue-store.js côté navigateur — `kiwi:<feature>:v1:<venue>` contient
-- un objet, et un seul. Le serveur ne fait que lui donner où survivre.
--
-- `merchant` est le slug du NOM du magasin (slugMerchant), jamais l'identifiant
-- de venue du navigateur : celui-ci est tiré de l'horloge à la création
-- (venues.js `'v' + Date.now()`) ou du slug à l'adoption (`'v-' + slug`), donc
-- deux navigateurs du même commerçant ne tombent JAMAIS sur le même. Le slug,
-- lui, est ce que la caisse et le tableau de bord calculent tous les deux à
-- l'identique — la même colonne vertébrale que sales / menus / catalogs.
--
-- La liste des `feature` autorisées est fermée côté serveur (functions/api/
-- store.js → FEATURES) : sans elle, un client authentifié pourrait semer autant
-- de lignes qu'il veut sous des noms inventés.
--
-- Note sur l'équipe : ce document contient des salaires, des CIN et les codes
-- d'accès du personnel. C'est un choix assumé — les codes atteignent déjà D1 par
-- staff_pins, et un roster amputé de ses codes obligerait le commerçant à tout
-- reconfigurer sur chaque appareil. La lecture exige toujours une preuve
-- d'identité sur CE magasin ; rien ici n'est jamais public.
CREATE TABLE IF NOT EXISTS store_docs (
  merchant   TEXT NOT NULL,      -- slugMerchant(nom du magasin)
  feature    TEXT NOT NULL,      -- 'menu' | 'team' | 'fidelity' | 'floorplan' | …
  data       TEXT NOT NULL,      -- JSON : le document de la fonctionnalité, tel quel
  rev        INTEGER NOT NULL,   -- révision monotone, incrémentée par le serveur
  updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, feature)
);
-- Reads by feature across stores: the tenant guard on every save
-- (functions/api/_tenant-guard.js foreignCopy) and the employee login
-- (functions/auth/_lib.js findEmployeeCredential). The primary key leads with
-- merchant, so without this each of them read every document of every store.
CREATE INDEX IF NOT EXISTS idx_store_docs_feature ON store_docs (feature, merchant);

-- L'archive des rapports journaliers, une ligne par journée commerciale
-- (functions/api/day-reports.js, assets/day-report-archive.js). Le classeur
-- `dayreports` ci-dessus est borné et s'élague ; ici chaque Z reste entier,
-- sans limite de durée. Une écriture ne perd jamais une clôture.
CREATE TABLE IF NOT EXISTS day_reports (
  merchant     TEXT NOT NULL,
  day          TEXT NOT NULL,      -- AAAA-MM-JJ, journée commerciale du magasin
  data         TEXT NOT NULL,      -- JSON : le rapport de la journée, détail compris
  closed_count INTEGER NOT NULL DEFAULT 0,
  updated_ts   INTEGER NOT NULL,
  PRIMARY KEY (merchant, day)
);

-- Versions précédentes des documents et des cartes, avant écrasement
-- (functions/api/_tenant-guard.js › keepHistory) : une au plus toutes les
-- 10 minutes par document, 30 gardées. Jamais servie par une route ; c'est la
-- restauration d'un seul client sans remonter toute la base dans le temps.
CREATE TABLE IF NOT EXISTS doc_history (
  merchant   TEXT NOT NULL,
  kind       TEXT NOT NULL,      -- 'store' | 'menu'
  feature    TEXT NOT NULL,      -- fonctionnalité de store_docs, ou 'menu'
  data       TEXT NOT NULL,
  rev        INTEGER NOT NULL DEFAULT 0,
  updated_ts INTEGER NOT NULL,   -- l'updated_ts de la version gardée
  saved_ts   INTEGER NOT NULL    -- le moment où on l'a gardée
);
CREATE INDEX IF NOT EXISTS idx_doc_history ON doc_history(merchant, kind, feature, saved_ts);

-- Écritures refusées parce qu'elles apportaient les enregistrements d'un autre
-- établissement (functions/api/_tenant-guard.js). Chaque ligne veut dire qu'un
-- appareil garde encore une copie étrangère ; God Mode les affiche.
CREATE TABLE IF NOT EXISTS tenant_guard_events (
  ts              INTEGER NOT NULL,
  merchant        TEXT NOT NULL,   -- l'établissement qui a tenté d'écrire
  feature         TEXT NOT NULL,
  source_merchant TEXT NOT NULL,   -- celui dont les enregistrements venaient
  kind            TEXT NOT NULL,   -- 'whole' | 'records'
  matched         INTEGER NOT NULL,
  sampled         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tenant_guard_ts ON tenant_guard_events(ts);

-- Append-only, non-PII hotel stay history. `srv_cursor` reuses the monotonic
-- reservations-document revision; gaps are valid and batch imports may use
-- `event_ordinal` for several stay events committed under one revision.
CREATE TABLE IF NOT EXISTS hotel_stay_events (
  merchant      TEXT NOT NULL,
  id            TEXT NOT NULL,
  stay_id       TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  payload_json  TEXT NOT NULL,
  occurred_ts   INTEGER NOT NULL,
  srv_cursor    INTEGER NOT NULL,
  event_ordinal INTEGER NOT NULL DEFAULT 0,
  actor_id      TEXT NOT NULL,
  actor_role    TEXT NOT NULL,
  PRIMARY KEY (merchant, id),
  UNIQUE (merchant, srv_cursor, event_ordinal)
);
CREATE INDEX IF NOT EXISTS idx_hotel_stay_events_stay
  ON hotel_stay_events (merchant, stay_id, srv_cursor);

-- ── RÉSERVATIONS D'HÔTEL · STOCK RELATIONNEL ET DISPONIBILITÉS ───────────
-- Complément relationnel du document store_docs (feature='reservations').
-- Porte l'autorité de disponibilité pour les séjours au-delà de la fenêtre
-- chaude opérationnelle ([-3j, +14j]), évitant le surbooking sur la longue traîne.
CREATE TABLE IF NOT EXISTS hotel_reservations (
  merchant        TEXT NOT NULL,
  id              TEXT NOT NULL,
  code            TEXT NOT NULL,
  room_id         TEXT NOT NULL,
  room_type_id    TEXT NOT NULL,
  start_at        INTEGER NOT NULL,
  end_at          INTEGER NOT NULL,
  check_in        TEXT NOT NULL,
  check_out       TEXT NOT NULL,
  status          TEXT NOT NULL,
  channel         TEXT NOT NULL DEFAULT 'direct',
  external_ref    TEXT NOT NULL DEFAULT '',
  customer_name   TEXT NOT NULL DEFAULT '',
  customer_phone  TEXT NOT NULL DEFAULT '',
  customer_email  TEXT NOT NULL DEFAULT '',
  party_size      INTEGER NOT NULL DEFAULT 1,
  rate            INTEGER NOT NULL DEFAULT 0,
  total           INTEGER NOT NULL DEFAULT 0,
  raw_json        TEXT NOT NULL,
  created_ts      INTEGER NOT NULL,
  updated_ts      INTEGER NOT NULL,
  PRIMARY KEY (merchant, id)
);
CREATE INDEX IF NOT EXISTS idx_hotel_reservations_room_dates
  ON hotel_reservations (merchant, room_id, status, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_hotel_reservations_dates
  ON hotel_reservations (merchant, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_hotel_reservations_lookup
  ON hotel_reservations (merchant, status, check_in, check_out);

-- ── STOCK RÉEL · REGISTRE DE MOUVEMENTS ──────────────────────────────────
-- Une quantité de stock n'est jamais écrasée : elle est la somme de ce journal
-- append-only. L'identifiant vient du client et rend le rejeu hors-ligne
-- idempotent. `qty_milli` stocke l'unité de référence × 1 000 (g, ml, pièce),
-- donc 1,250 kg ou 0,5 pièce traversent SQLite sans flottant cumulatif.
CREATE TABLE IF NOT EXISTS inventory_movements (
  id              TEXT PRIMARY KEY,
  merchant        TEXT NOT NULL,
  item_id         TEXT NOT NULL,
  variant_id      TEXT NOT NULL DEFAULT '',
  location_id     TEXT NOT NULL DEFAULT 'principal',
  qty_milli       INTEGER NOT NULL,              -- signé : entrée +, sortie −
  reason          TEXT NOT NULL,                 -- opening|receipt|sale|count|loss|transfer-*|production-*|return
  unit_cost_cents INTEGER,                       -- coût d'entrée gelé ; NULL si inconnu (lecteurs historiques)
  unit_cost_rate  INTEGER,                       -- TAUX ×1e-4 ; prime sur les centimes (0,0045 MAD/g survivra)
  payload_hash    TEXT NOT NULL DEFAULT '',       -- immutable movement identity binding
  currency        TEXT NOT NULL DEFAULT 'MAD',
  ref_type        TEXT NOT NULL DEFAULT '',       -- sale|receipt|count|transfer|production|manual
  ref_id          TEXT NOT NULL DEFAULT '',
  note            TEXT NOT NULL DEFAULT '',
  actor           TEXT NOT NULL DEFAULT '',
  occurred_ts     INTEGER NOT NULL,
  srv_ts          INTEGER NOT NULL,              -- curseur serveur monotone par magasin
  reversal_of     TEXT NOT NULL DEFAULT '',       -- correction append-only, jamais DELETE
  meta            TEXT,
  created_ts      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_merchant_cursor
  ON inventory_movements (merchant, srv_ts);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_merchant_item
  ON inventory_movements (merchant, item_id, occurred_ts);
-- Coût théorique et réel (functions/api/cost-variance.js) : toutes ses sommes
-- portent sur une période d'un magasin ; sans cet index, chaque rapport lisait
-- tout l'historique du magasin.
CREATE INDEX IF NOT EXISTS idx_inventory_movements_merchant_time
  ON inventory_movements (merchant, occurred_ts);
-- Valeur du stock sans relire l'historique : sommes par article jusqu'à un
-- curseur srv_ts (functions/api/cost-variance.js › stockBlock). Un cache
-- recalculable, jamais une écriture comptable : le supprimer ne perd rien.
CREATE TABLE IF NOT EXISTS cost_stock_snapshots (
  merchant   TEXT PRIMARY KEY,
  cursor     INTEGER NOT NULL,
  items_json TEXT NOT NULL,
  updated_ts INTEGER NOT NULL
);
-- Le seuil de marge minimum fixé par le propriétaire (Coût réel).
CREATE TABLE IF NOT EXISTS cost_targets (
  merchant       TEXT PRIMARY KEY,
  min_margin_pct REAL NOT NULL,
  updated_ts     INTEGER NOT NULL,
  updated_by     TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS inventory_sync_sequences (
  merchant TEXT PRIMARY KEY,
  last_ts   INTEGER NOT NULL
);

-- ── CARNET CLIENTS · fidélité ───────────────────────────────────────────────
-- assets/clients-store.js appelle /api/clients depuis la livraison de la
-- fidélité. L'endpoint n'existait pas : les trois appels tombaient sur un 404
-- avalé en silence, donc une caisse sur tablette et un tableau de bord sur
-- portable tenaient deux carnets séparés et comptaient deux fois les points.
--
-- Des LIGNES, pas un document JSON comme store_docs : un carnet grossit sans
-- plafond naturel, et deux caisses qui servent deux clients différents ne
-- doivent pas se croiser. Dernier écrivain gagne PAR FICHE, sur `updated_ts`
-- (l'horloge de la fiche) ; une écriture plus ancienne que la base est ignorée,
-- donc une caisse qui rejoue sa file après une coupure ne rétrograde rien.
--
-- `srv_ts` est autre chose que `updated_ts` : une horloge SERVEUR strictement
-- croissante par magasin, qui ne sert qu'au curseur de synchronisation. Sur
-- l'horloge des fiches, une tablette mal réglée de trois jours écrirait dans le
-- passé du curseur et sa cliente n'apparaîtrait jamais sur les autres appareils.
--
-- `deleted` est une pierre tombale : sans elle, l'appareil qui n'a pas vu la
-- suppression repousse la fiche au prochain encaissement et le client supprimé
-- ressuscite en boucle. Les champs personnels sont vidés à la suppression — il
-- ne reste que l'identifiant, le temps que les autres appareils apprennent.
CREATE TABLE IF NOT EXISTS clients (
  merchant      TEXT NOT NULL,   -- slugMerchant(nom du magasin)
  id            TEXT NOT NULL,   -- l'id de la fiche, généré par le client
  name          TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  birthday      TEXT NOT NULL DEFAULT '',
  gender        TEXT NOT NULL DEFAULT '',
  city          TEXT NOT NULL DEFAULT '',
  address       TEXT NOT NULL DEFAULT '',
  notes         TEXT NOT NULL DEFAULT '',
  hospitality   TEXT NOT NULL DEFAULT '{}', -- hotel identity, preferences, allergies
  points        INTEGER NOT NULL DEFAULT 0,
  stamps        INTEGER NOT NULL DEFAULT 0,
  visits        INTEGER NOT NULL DEFAULT 0,
  spend         INTEGER NOT NULL DEFAULT 0,
  consent       INTEGER NOT NULL DEFAULT 0,
  consent_email INTEGER NOT NULL DEFAULT 0,
  source        TEXT NOT NULL DEFAULT 'caisse',
  first_seen    INTEGER NOT NULL DEFAULT 0,
  last_seen     INTEGER NOT NULL DEFAULT 0,
  updated_ts    INTEGER NOT NULL DEFAULT 0,  -- horloge de la FICHE → arbitrage
  srv_ts        INTEGER NOT NULL DEFAULT 0,  -- horloge SERVEUR → curseur
  deleted       INTEGER NOT NULL DEFAULT 0,
  tags          TEXT NOT NULL DEFAULT '[]', -- étiquettes du carnet (JSON, « vip », « grossiste »…)
  spend_cents   INTEGER,                    -- dépense en centimes entiers ; lue seule, `spend` reste écrite pendant la transition (NULL = ancienne ligne, retombe sur spend)
  PRIMARY KEY (merchant, id)
);
-- Le seul parcours de lecture : « WHERE merchant = ? AND srv_ts > ? ORDER BY srv_ts ».
CREATE INDEX IF NOT EXISTS idx_clients_sync ON clients (merchant, srv_ts);

-- Atomic cursor allocator for /api/clients. Reading MAX(srv_ts) and then
-- writing Date.now() is racy: two tills can receive the same cursor, causing a
-- third device to skip one of the two records forever after advancing `since`.
CREATE TABLE IF NOT EXISTS client_sync_sequences (
  merchant TEXT PRIMARY KEY,
  last_ts  INTEGER NOT NULL
);

-- Idempotence for loyalty credited by an on-duty employee. A payment screen
-- can be retried after weak Wi-Fi; the same table settlement must never award
-- points twice.
CREATE TABLE IF NOT EXISTS employee_loyalty_events (
  merchant  TEXT NOT NULL,
  ref       TEXT NOT NULL,
  client_id TEXT NOT NULL,
  amount    INTEGER NOT NULL DEFAULT 0,
  created_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, ref)
);

-- ── Journal des modules (qui a activé/désactivé quoi, où, quand) ────────────
-- Une ligne PAR MODULE CHANGÉ, écrite par functions/api/admin/config.js à chaque
-- PUT de l'opérateur. Couper un module n'efface jamais ses données — la table
-- `store_docs`, le catalogue, les réservations restent en place et reviennent
-- telles quelles à la réactivation. Ce journal est donc le seul endroit qui
-- garde la trace du geste lui-même, ce que l'état courant de merchant_config ne
-- dit pas : il ne montre que la dernière valeur.
--
-- `actor` est l'identité du CODE OPÉRATEUR utilisé, pas une adresse IP : le
-- cookie kiwi_op est le même pour tout le monde (HMAC du secret), donc
-- functions/_middleware.js pose en plus un cookie kiwi_op_id signé au moment où
-- un code est vérifié. Sans lui (accès par le laissez-passer équipe, ou session
-- ouverte avant cette version) on inscrit 'equipe' — honnête plutôt que faux.
CREATE TABLE IF NOT EXISTS config_audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant   TEXT NOT NULL,          -- l'établissement touché (slug)
  feature    TEXT NOT NULL,          -- la clé de module ('terminaux', 'orderpro', …)
  enabled    INTEGER NOT NULL,       -- 1 = activé, 0 = désactivé
  actor      TEXT NOT NULL DEFAULT '',  -- libellé du code opérateur, ou 'equipe'
  actor_id   TEXT NOT NULL DEFAULT '',  -- operators.id quand il est connu
  ts         INTEGER NOT NULL           -- epoch ms
);
CREATE INDEX IF NOT EXISTS idx_audit_merchant ON config_audit (merchant, ts);

-- ── Journal des ventes de test (qui a sorti quelle vente des livres) ────────
-- Une ligne par geste — annulation ET remise —, écrite par functions/api/admin/
-- sales.js. Jamais supprimée, y compris quand la vente est remise dans les
-- livres : « cette vente a été sortie le 12, remise le 14 » est précisément ce
-- qu'un litige demande, et un journal qui s'efface quand on annule l'annulation
-- ne répond à rien.
--
-- Les colonnes montant / méthode / référence / sale_ts sont RECOPIÉES depuis la
-- vente au moment du geste. C'est volontairement redondant avec `sales` : le
-- journal doit rester lisible même si le compte est supprimé plus tard (la
-- « zone dangereuse » de la console efface les ventes), et une écriture datée
-- qui renvoie à une ligne disparue n'est pas une trace.
--
-- `impact` est l'instantané JSON de ce que la console a MONTRÉ à l'opérateur
-- avant qu'il confirme — chiffres retirés, lignes de stock concernées, jour
-- commercial touché, avertissements affichés. Sans lui, on saurait qu'une vente
-- a été sortie, pas ce qu'on avait dit qu'elle emporterait avec elle.
CREATE TABLE IF NOT EXISTS sale_audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  merchant   TEXT NOT NULL,             -- l'établissement, jamais un autre (voir sales.js)
  sale_id    TEXT NOT NULL,             -- sales.id
  action     TEXT NOT NULL,             -- 'void' | 'restore' | 'refund' (paired till counter-entry)
  reason     TEXT NOT NULL DEFAULT '',  -- le motif imposé
  note       TEXT NOT NULL DEFAULT '',  -- l'explication écrite
  actor      TEXT NOT NULL DEFAULT '',  -- libellé du code opérateur, ou 'equipe'
  actor_id   TEXT NOT NULL DEFAULT '',  -- operators.id quand il est connu
  amount       INTEGER NOT NULL DEFAULT 0, -- legacy whole MAD
  amount_cents INTEGER,                    -- centimes; authoritative when present. Legacy rows use amount (whole MAD).
  method       TEXT NOT NULL DEFAULT '',
  ref        TEXT NOT NULL DEFAULT '',
  sale_ts    INTEGER NOT NULL DEFAULT 0,
  impact     TEXT NOT NULL DEFAULT '',  -- JSON : ce qui était annoncé comme touché
  ts         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sale_audit_merchant ON sale_audit (merchant, ts);
CREATE INDEX IF NOT EXISTS idx_sale_audit_sale ON sale_audit (sale_id);

-- ── Journal des comptes (adresses e-mail, envois de réinitialisation) ───────
-- Changer l'adresse de connexion d'un client, c'est changer la clé de sa porte.
-- Le geste doit donc laisser exactement la même trace qu'une coupure de module :
-- quoi, pour qui, par qui, quand, et pourquoi.
--
-- `prev` / `next` portent les adresses AVANT et APRÈS. C'est ce qui rend la
-- reprise possible : si le client conteste, la console relit la dernière ligne
-- et remet l'ancienne adresse (une nouvelle ligne 'email-revert', jamais une
-- suppression).
--
-- Pour une réinitialisation de mot de passe, `next` porte l'adresse de
-- destination MASQUÉE (b••••@domaine.ma) et RIEN D'AUTRE. Le lien lui-même
-- n'entre jamais ici : un journal consultable par tout opérateur qui
-- contiendrait des liens de réinitialisation valides serait un trousseau de
-- clés des comptes clients.
CREATE TABLE IF NOT EXISTS account_audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL DEFAULT '',
  merchant   TEXT NOT NULL DEFAULT '',  -- l'établissement ouvert dans la console, pour retrouver la ligne par magasin
  action     TEXT NOT NULL,             -- 'email' | 'email-revert' | 'contact' | 'billing' | 'reset'
  prev       TEXT NOT NULL DEFAULT '',
  next       TEXT NOT NULL DEFAULT '',
  reason     TEXT NOT NULL DEFAULT '',
  actor      TEXT NOT NULL DEFAULT '',
  actor_id   TEXT NOT NULL DEFAULT '',
  detail     TEXT NOT NULL DEFAULT '',  -- JSON : état d'envoi, vérification
  ts         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_audit ON account_audit (account_id, ts);
CREATE INDEX IF NOT EXISTS idx_account_audit_merchant ON account_audit (merchant, ts);

-- ── Help Centre: published knowledge + a real, auditable support queue ─────
-- Articles are intentionally global product knowledge. `store_types` scopes
-- what a merchant sees; all three languages are mandatory before publication.
CREATE TABLE IF NOT EXISTS support_articles (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  category      TEXT NOT NULL,
  store_types   TEXT NOT NULL DEFAULT '["all"]',
  feature_key   TEXT NOT NULL DEFAULT '',
  feature_hash  TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'draft',
  revision      INTEGER NOT NULL DEFAULT 1,
  title_fr      TEXT NOT NULL DEFAULT '',
  title_en      TEXT NOT NULL DEFAULT '',
  title_ar      TEXT NOT NULL DEFAULT '',
  body_fr       TEXT NOT NULL DEFAULT '',
  body_en       TEXT NOT NULL DEFAULT '',
  body_ar       TEXT NOT NULL DEFAULT '',
  created_ts    INTEGER NOT NULL,
  updated_ts    INTEGER NOT NULL,
  published_ts  INTEGER,
  actor         TEXT NOT NULL DEFAULT 'system'
);
CREATE INDEX IF NOT EXISTS idx_support_articles_status ON support_articles (status, category, updated_ts);

CREATE TABLE IF NOT EXISTS support_article_versions (
  id          TEXT PRIMARY KEY,
  article_id  TEXT NOT NULL,
  revision    INTEGER NOT NULL,
  snapshot    TEXT NOT NULL,
  actor       TEXT NOT NULL,
  ts          INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_support_article_revision ON support_article_versions (article_id, revision);

CREATE TABLE IF NOT EXISTS support_tickets (
  id              TEXT PRIMARY KEY,
  reference       TEXT NOT NULL UNIQUE,
  merchant        TEXT NOT NULL,
  store_type      TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL,
  priority        TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'open',
  channel         TEXT NOT NULL,
  contact         TEXT NOT NULL,
  summary         TEXT NOT NULL,
  diagnostics     TEXT NOT NULL DEFAULT '{}',
  assignee        TEXT NOT NULL DEFAULT '',
  created_ts      INTEGER NOT NULL,
  updated_ts      INTEGER NOT NULL,
  closed_ts       INTEGER,
  -- Tri automatique Clef (JSON : probabilités, modèle, verdict) et état de
  -- l'alerte équipe. Jamais montrés au commerçant. NULL = demande non triée.
  triage          TEXT,
  triage_alert    TEXT
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_queue ON support_tickets (status, priority, updated_ts);
CREATE INDEX IF NOT EXISTS idx_support_tickets_merchant ON support_tickets (merchant, updated_ts);

CREATE TABLE IF NOT EXISTS support_messages (
  id          TEXT PRIMARY KEY,
  ticket_id   TEXT NOT NULL,
  kind        TEXT NOT NULL,
  channel     TEXT NOT NULL,
  author      TEXT NOT NULL,
  body        TEXT NOT NULL,
  delivery    TEXT NOT NULL DEFAULT '',
  ts          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON support_messages (ticket_id, ts);

-- Demandes de démo du site public (POST /api/demo-request, console « Démos »).
-- functions/api/_demo-requests.js la crée aussi au premier usage.
CREATE TABLE IF NOT EXISTS demo_requests (
  id          TEXT PRIMARY KEY,
  reference   TEXT NOT NULL UNIQUE,
  created_ts  INTEGER NOT NULL,
  first_name  TEXT NOT NULL,
  business    TEXT NOT NULL,
  trade       TEXT NOT NULL DEFAULT '',
  phone       TEXT NOT NULL,
  email       TEXT NOT NULL DEFAULT '',
  slot_day    TEXT NOT NULL DEFAULT '',
  slot_part   TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  lang        TEXT NOT NULL DEFAULT '',
  page        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'new',
  handled_by  TEXT NOT NULL DEFAULT '',
  notified    TEXT NOT NULL DEFAULT '',
  updated_ts  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_demo_requests_created ON demo_requests(created_ts);

CREATE TABLE IF NOT EXISTS support_attachments (
  id          TEXT PRIMARY KEY,
  ticket_id   TEXT NOT NULL,
  merchant    TEXT NOT NULL,
  object_key  TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  mime        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  created_ts  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_attachments_ticket ON support_attachments (ticket_id, created_ts);

-- Failed searches are deliberately anonymous: no merchant/account/IP column.
CREATE TABLE IF NOT EXISTS support_searches (
  id          TEXT PRIMARY KEY,
  phrase      TEXT NOT NULL,
  lang        TEXT NOT NULL,
  store_type  TEXT NOT NULL DEFAULT '',
  ts          INTEGER NOT NULL
);
-- Every help search first looks for the same phrase in the last minutes
-- (functions/api/support/articles.js); the log only grows.
CREATE INDEX IF NOT EXISTS idx_support_searches_phrase
  ON support_searches (phrase, lang, store_type, ts);

CREATE TABLE IF NOT EXISTS support_feedback (
  id          TEXT PRIMARY KEY,
  article_id  TEXT NOT NULL,
  helpful     INTEGER NOT NULL,
  store_type  TEXT NOT NULL DEFAULT '',
  ts          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_feedback_article ON support_feedback (article_id, ts);

-- ── Liens de réinitialisation de mot de passe ───────────────────────────────
-- Le lien vaut « je suis ce commerçant » : il est donc traité comme un mot de
-- passe, et stocké comme un mot de passe — c'est-à-dire pas stocké du tout.
--
-- Le jeton envoyé au client s'écrit "<selector>.<verifier>". Seul `selector`
-- sert à retrouver la ligne ; de `verifier` on ne garde que le HMAC. Une fuite
-- de cette table ne donne donc AUCUN lien utilisable, et c'est la raison d'être
-- de la découpe en deux moitiés : chercher directement par le secret obligerait
-- à l'indexer en clair.
--
-- Usage unique : la consommation fait « UPDATE … SET used_ts = ? WHERE selector
-- = ? AND used_ts IS NULL » en UN énoncé, donc deux ouvertures simultanées du
-- même lien ne peuvent pas réussir toutes les deux. Une réinitialisation
-- réussie périme en plus tous les autres liens vivants du compte : le client
-- qui a demandé trois fois ne laisse pas deux clés dans la nature.
--
-- Les lignes périmées ne sont pas balayées par une tâche de fond : elles sont
-- inoffensives (expires_ts est vérifié à la lecture) et la demande suivante
-- pour le même compte les efface.
CREATE TABLE IF NOT EXISTS reset_tokens (
  selector   TEXT PRIMARY KEY,          -- moitié publique du jeton, l'index
  account_id TEXT NOT NULL,
  verifier   TEXT NOT NULL,             -- HMAC de la moitié secrète, jamais la moitié elle-même
  created_ts INTEGER NOT NULL,
  expires_ts INTEGER NOT NULL,
  used_ts    INTEGER,                   -- non NULL = déjà consommé, plus jamais valable
  actor      TEXT NOT NULL DEFAULT '',  -- l'opérateur qui a déclenché l'envoi ('client' si demandé depuis l'écran de connexion)
  actor_id   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_reset_account ON reset_tokens (account_id, created_ts);

-- Vérification en deux étapes du compte (TOTP, RFC 6238), functions/auth/_totp.js.
-- `secret` est scellé (AES-GCM, clé dérivée de AUTH_SECRET), jamais en clair ;
-- `recovery` ne garde que les HMAC des dix codes de secours. enabled_ts NULL :
-- secret tiré mais pas encore confirmé par un code juste. last_step : le dernier
-- pas de 30 s accepté, pour qu'un code ne serve qu'une fois.
CREATE TABLE IF NOT EXISTS account_totp (
  account_id TEXT PRIMARY KEY,
  secret     TEXT NOT NULL,
  enabled_ts INTEGER,
  last_step  INTEGER NOT NULL DEFAULT 0,
  recovery   TEXT NOT NULL DEFAULT '[]',
  created_ts INTEGER NOT NULL
);

-- ═══════════════════════════════════════════════════════════════════════════
-- ORDERPRO · LA SESSION DE TABLE — le téléphone du client, assis quelque part
-- ═══════════════════════════════════════════════════════════════════════════
-- Jusqu'ici, savoir le slug d'un commerce suffisait à commander chez lui, pour
-- toujours, depuis n'importe où. Le relais était donc honnête (le personnel
-- accepte chaque commande à la main) mais sans mémoire : rien ne distinguait le
-- client assis en terrasse de quelqu'un qui a gardé le lien et commande de chez
-- lui à deux heures du matin.
--
-- Une session est ce qui manquait : un lien VIVANT entre un téléphone et une
-- table, qui s'ouvre au moment où le client pose son téléphone sur le tag, et
-- que la caisse peut FERMER. Encaisser l'addition la ferme ; à partir de là le
-- téléphone n'affiche plus la carte mais un remerciement, et ses commandes sont
-- refusées jusqu'au prochain contact avec le tag.
--
-- `id` EST la capacité — pas de mot de passe à côté, comme /api/order?id=… qui
-- fonctionne déjà ainsi. D'où 22 caractères tirés au sort (≈130 bits) et non un
-- compteur : un identifiant devinable rendrait la fermeture décorative.
--
-- Ce que ça ne prétend PAS être : une identité. On ne sait pas QUI est assis là,
-- on ne le stocke pas, et on ne veut pas le savoir. Une session ne porte aucune
-- donnée personnelle — juste « un téléphone est en train de commander à la 7 ».
CREATE TABLE IF NOT EXISTS table_sessions (
  id          TEXT PRIMARY KEY,               -- "tsx-<22 caractères aléatoires>" ; c'est le secret
  merchant    TEXT NOT NULL,                  -- slugMerchant — même colonne vertébrale que sales/orders/menus
  mode        TEXT NOT NULL DEFAULT 'table',  -- 'table' | 'takeout'
  table_no    TEXT NOT NULL DEFAULT '',       -- vide pour un retrait au comptoir
  status      TEXT NOT NULL DEFAULT 'open',   -- 'open' | 'closed'
  closed_by   TEXT NOT NULL DEFAULT '',       -- 'settle' | 'caisse' | 'expiry' — pourquoi elle s'est fermée
  closed_actor_id TEXT NOT NULL DEFAULT '',
  closed_actor_name TEXT NOT NULL DEFAULT '',
  opened_ts   INTEGER NOT NULL,
  seen_ts     INTEGER NOT NULL,               -- dernier signe de vie du téléphone : c'est LUI qui allume la table sur le plan de salle
  closed_ts   INTEGER
);
-- Une seule session VIVANTE par table. L'index PARTIEL est ce qui rend la règle
-- vraie sans balayage : les sessions closes s'empilent sans jamais bloquer le
-- client suivant. Même figure que pairings_code_live.
--
-- La table EST l'unité, pas le téléphone : deux personnes attablées ensemble
-- partagent la session, donc la même addition — et l'encaisser les libère
-- toutes les deux. C'est ce qu'on veut.
--
-- `mode = 'table'` dans la condition, sinon la règle mordrait aussi sur les
-- retraits au comptoir : ils ont tous `table_no = ''`, et le deuxième client à
-- commander à emporter se serait heurté à l'unicité du premier.
CREATE UNIQUE INDEX IF NOT EXISTS table_sessions_live
  ON table_sessions (merchant, table_no) WHERE status = 'open' AND mode = 'table';
-- La caisse relève « qui est assis en ce moment » à chaque tour de sondage.
CREATE INDEX IF NOT EXISTS idx_tsess_live ON table_sessions (merchant, status, seen_ts);

-- ── TABLE TRANSFERS & MERGES · Traçabilité des déplacements de tables ───────
-- Déplacer ou fusionner une table ne doit jamais effacer l'historique comptable.
-- Chaque déplacement d'une session ou d'une commande est consigné ici, avec la
-- table d'origine, la table de destination, le serveur et l'horodatage.
CREATE TABLE IF NOT EXISTS table_transfers (
  id           TEXT PRIMARY KEY,  -- "trf-<uuid>"
  merchant     TEXT NOT NULL,
  from_table   TEXT NOT NULL,
  to_table     TEXT NOT NULL,
  session_id   TEXT,
  server       TEXT,
  covers       INTEGER,
  orders_count INTEGER,
  is_merge     INTEGER NOT NULL DEFAULT 0,  -- 1 si fusion de tables
  created_ts   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_table_transfers_live ON table_transfers (merchant, created_ts);

-- ── KITCHEN VOIDS & PERTES · Traçabilité des annulations et pertes cuisine ──
-- Annuler ou modifier un plat envoyé en cuisine ne doit jamais effacer l'écriture.
-- Chaque annulation est tracée avec son motif (erreur, changement client, perte, retour),
-- l'impact perte matière éventuel et l'accord de la cuisine.
CREATE TABLE IF NOT EXISTS kitchen_voids (
  id           TEXT PRIMARY KEY,  -- "voi-<uuid>"
  merchant     TEXT NOT NULL,
  -- Contraintes alignées sur la production (posée depuis
  -- migrations/legacy/2026-08-17-kitchen-voids.sql) : queue.js écrit toujours
  -- '' plutôt que NULL, donc ces NOT NULL ne refusent rien.
  order_id     TEXT NOT NULL,
  table_no     TEXT NOT NULL,
  item_id      TEXT,
  item_name    TEXT NOT NULL,
  qty          INTEGER NOT NULL DEFAULT 1,
  price        NUMERIC(10,2) NOT NULL DEFAULT 0,
  reason       TEXT NOT NULL DEFAULT 'client_change', -- 'client_change' | 'order_error' | 'kitchen_waste' | 'quality_return'
  is_waste     INTEGER NOT NULL DEFAULT 0,  -- 1 si perte matière réelle
  actor        TEXT,             -- serveur ou caissier
  status       TEXT NOT NULL DEFAULT 'approved', -- 'pending' | 'approved' | 'rejected'
  created_ts   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kitchen_voids_live ON kitchen_voids (merchant, created_ts);

-- ── PRÉSENCE DE LA CAISSE · le service est-il ouvert ? ──────────────────────
-- La protection contre la commande passée de chez soi ne peut pas venir du
-- téléphone : il ment. Elle vient d'ici. La caisse interroge déjà sa file toutes
-- les six secondes avec une requête authentifiée ; on en note l'heure, et ouvrir
-- une session exige que le comptoir ait donné signe de vie récemment.
--
-- Conséquence voulue : commerce fermé ⇒ caisse éteinte ⇒ aucune session ne
-- s'ouvre, et le téléphone dit « le service n'est pas ouvert » — ce qui est vrai.
-- C'est une porte qui se ferme toute seule le soir, sans horaire à saisir.
CREATE TABLE IF NOT EXISTS order_desk (
  merchant TEXT PRIMARY KEY,     -- slugMerchant
  seen_ts  INTEGER NOT NULL      -- dernier sondage authentifié de /api/order/queue
);

-- ── LA BASE DÉJÀ DÉPLOYÉE ──────────────────────────────────────────────────
-- « CREATE TABLE IF NOT EXISTS » ne touche jamais une table qui existe : tout
-- ce que ce fichier ajoute après le premier déploiement n'atteint la production
-- que si quelqu'un le pose à la main. Cette consigne a été portée pendant un an
-- par des ALTER en commentaire, et elle a échoué trois fois — toujours en
-- silence, parce que chaque lecture qui nomme une colonne absente échoue à
-- l'intérieur d'un `catch` qui la traduit en réponse vide ou en refus :
--
--   · 2026-07-28  merchant_config.status absente → /api/config a rendu
--     `{features:{}, pins:[]}` à TOUS les commerçants pendant 45 minutes.
--   · 2026-08-08  la même → /api/employee refusait chaque employé, bon code en
--     main, avec « Email ou code personnel incorrect. »
--   · 2026-08-11  orders.channel/ext_ref/customer n'ont JAMAIS été déclarées
--     dans le CREATE TABLE : aucune base neuve ne les avait, et le repli en
--     cascade de queue.js rendait l'absence invisible.
--
-- La consigne n'est donc plus écrite ici. Elle se lit :
--
--   node tools/d1-schema.mjs              # ce qui manque à la base déployée
--   node tools/d1-schema.mjs --apply --yes  # le poser
--
-- L'outil DÉDUIT l'écart de ce fichier — il n'a pas de liste à tenir à jour, et
-- ne peut donc pas dériver de lui. `tools/d1-schema-test.mjs` verrouille cette
-- propriété : ajouter une colonne ici sans que l'outil sache la lire fait
-- échouer le test, tout de suite, au lieu de la production dans trois semaines.
--
-- Chaque colonne additive est NULL pour toute ligne écrite avant elle, et toute
-- lecture qui les nomme garde son repli — sans quoi une base pas encore migrée
-- renverrait une file VIDE au lieu d'une erreur, et le comptoir ne verrait plus
-- rien sans que personne ne le signale.
CREATE INDEX IF NOT EXISTS idx_orders_session ON orders (session_id);
-- Un double-tap sur « Commander », ou un réseau qui repasse, ne doit pas
-- imprimer deux tickets. Index PARTIEL : les commandes sans client_ref (toutes
-- celles d'avant, et les canaux extérieurs qui ont déjà leur ext_ref) n'y
-- entrent pas et ne peuvent donc pas se gêner entre elles.
CREATE UNIQUE INDEX IF NOT EXISTS orders_client_ref
  ON orders (merchant, client_ref) WHERE client_ref IS NOT NULL;
-- Les prestataires et Shopify rejouent leurs webhooks. La relecture dans les
-- handlers évite le cas normal, cet index tranche la course où deux requêtes
-- ont fait cette relecture avant que l'une des deux n'insère.
CREATE UNIQUE INDEX IF NOT EXISTS orders_ext_ref
  ON orders (merchant, channel, ext_ref)
  WHERE ext_ref IS NOT NULL AND ext_ref <> '';

-- ── Quota journalier de l'assistant IA côté serveur ───────────────────────
-- /api/ai/ask est le modèle de SECOURS, proposé seulement aux appareils qui ne
-- peuvent pas faire tourner l'assistant dans le navigateur (pas de WebGPU, pas
-- de place, pas de mémoire). Il est facturé à l'appel, donc il se compte.
--
-- Le plafond est un garde-fou de DÉPENSE, pas une punition : il existe pour
-- qu'une boucle de câblage cassée ne consomme pas l'allocation du compte en une
-- nuit. La borne qui marche toujours reste `max_tokens` côté endpoint ; cette
-- table n'est que la seconde ligne.
--
-- Tant qu'elle n'est PAS passée sur la base déjà déployée, functions/api/ai/
-- ask.js laisse passer les appels — livrer une fonctionnalité morte serait pire
-- qu'un compteur absent. À appliquer à la main, comme les ALTER ci-dessus.
CREATE TABLE IF NOT EXISTS ai_usage (
  merchant TEXT    NOT NULL,     -- slugMerchant
  day      TEXT    NOT NULL,     -- AAAA-MM-JJ, UTC
  calls    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (merchant, day)
);

CREATE TABLE IF NOT EXISTS ai_usage_kind (
  merchant TEXT    NOT NULL,     -- slugMerchant
  day      TEXT    NOT NULL,     -- AAAA-MM-JJ, UTC
  kind     TEXT    NOT NULL,     -- 'ask', 'invoice', 'index', 'resolve', 'transcribe', 'image'
  calls    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (merchant, day, kind)
);

-- ═══════════════════════════════════════════════════════════════════════════
-- KIWI OPERATIONS · commandes durables vers les fournisseurs externes
-- ═══════════════════════════════════════════════════════════════════════════
-- Un bouton qui appelle WhatsApp, un prestataire de paiement, un export de
-- paie ou un flux d'achat n'est pas un toast : c'est une commande métier. Elle
-- garde le même identifiant quand le réseau revient, appartient explicitement
-- à un établissement, expose son vrai état (bloquée si le fournisseur manque)
-- et laisse une trace append-only de chaque transition.
CREATE TABLE IF NOT EXISTS operational_commands (
  id              TEXT PRIMARY KEY,
  merchant        TEXT NOT NULL,
  domain          TEXT NOT NULL,
  action          TEXT NOT NULL,
  status          TEXT NOT NULL,
  provider        TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL,
  payload         TEXT NOT NULL,
  result          TEXT,
  requested_by    TEXT NOT NULL DEFAULT '',
  attempt_count   INTEGER NOT NULL DEFAULT 0,
  last_error      TEXT NOT NULL DEFAULT '',
  created_ts      INTEGER NOT NULL,
  updated_ts      INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ops_merchant_idempotency
  ON operational_commands (merchant, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_ops_merchant_domain_time
  ON operational_commands (merchant, domain, updated_ts DESC);

CREATE TABLE IF NOT EXISTS operational_events (
  id          TEXT PRIMARY KEY,
  command_id  TEXT NOT NULL,
  merchant    TEXT NOT NULL,
  event       TEXT NOT NULL,
  status      TEXT NOT NULL,
  detail      TEXT,
  created_ts  INTEGER NOT NULL,
  -- Chaîne d'empreintes append-only (functions/api/operations.js) : chaque
  -- événement scelle le précédent, un trou dans `seq` se voit.
  prev_hash   TEXT NOT NULL DEFAULT '',
  hash        TEXT NOT NULL DEFAULT '',
  seq         INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ops_events_command
  ON operational_events (merchant, command_id, created_ts);

-- Plafond de débit des commandes, par établissement et par fenêtre.
CREATE TABLE IF NOT EXISTS operational_rate (
  merchant  TEXT NOT NULL,
  bucket    TEXT NOT NULL,
  window_ts INTEGER NOT NULL,
  hits      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (merchant, bucket, window_ts)
);

-- Santé des appareils (caisses, imprimantes) et alertes ouvertes : Terminaux.
CREATE TABLE IF NOT EXISTS device_health (
  merchant           TEXT NOT NULL,
  device_id          TEXT NOT NULL,
  app                TEXT NOT NULL DEFAULT '',
  label              TEXT NOT NULL DEFAULT '',
  online             INTEGER NOT NULL DEFAULT 1,
  standalone         INTEGER NOT NULL DEFAULT 0,
  printer_configured INTEGER NOT NULL DEFAULT 0,
  printer_connected  INTEGER NOT NULL DEFAULT 0,
  alert              TEXT NOT NULL DEFAULT '',
  alert_since_ts     INTEGER NOT NULL DEFAULT 0,
  acked_ts           INTEGER NOT NULL DEFAULT 0,
  acked_by           TEXT NOT NULL DEFAULT '',
  beats              INTEGER NOT NULL DEFAULT 0,
  first_seen_ts      INTEGER NOT NULL,
  last_seen_ts       INTEGER NOT NULL,
  custom_label       TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, device_id)
);
CREATE INDEX IF NOT EXISTS idx_device_seen ON device_health (merchant, last_seen_ts);

CREATE TABLE IF NOT EXISTS device_alerts (
  id        TEXT PRIMARY KEY,
  merchant  TEXT NOT NULL,
  device_id TEXT NOT NULL,
  code      TEXT NOT NULL,
  opened_ts INTEGER NOT NULL,
  closed_ts INTEGER NOT NULL DEFAULT 0,
  acked_ts  INTEGER NOT NULL DEFAULT 0,
  acked_by  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_device_alert_open ON device_alerts (merchant, device_id, closed_ts);

-- ═══════════════════════════════════════════════════════════════════════════
-- OBSERVABILITÉ · Rapporteur d'erreurs client & télémétrie fail-soft
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS client_errors (
  id            TEXT PRIMARY KEY,
  merchant      TEXT NOT NULL DEFAULT '',
  message       TEXT NOT NULL,
  file          TEXT NOT NULL DEFAULT '',
  line          INTEGER NOT NULL DEFAULT 0,
  col           INTEGER NOT NULL DEFAULT 0,
  stack         TEXT NOT NULL DEFAULT '',
  url           TEXT NOT NULL DEFAULT '',
  version       TEXT NOT NULL DEFAULT '',
  user_agent    TEXT NOT NULL DEFAULT '',
  count         INTEGER NOT NULL DEFAULT 1,
  first_seen_ts INTEGER NOT NULL,
  last_seen_ts  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_client_errors_seen ON client_errors (merchant, last_seen_ts);
CREATE INDEX IF NOT EXISTS idx_client_errors_sig ON client_errors (merchant, file, line, message);
-- The 90-day purge runs on every new error report (functions/api/error.js)
-- and God Mode lists recent errors across stores, both by last_seen_ts alone.
CREATE INDEX IF NOT EXISTS idx_client_errors_last_seen ON client_errors (last_seen_ts);

-- ═══════════════════════════════════════════════════════════════════════════
-- FACTURES DE VENTE · Émission et numérotation D1 idempotente
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS sale_invoices (
  merchant   TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  number     TEXT NOT NULL,
  sale_id    TEXT NOT NULL,
  customer   TEXT,
  snapshot   TEXT NOT NULL,
  created_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, sale_id),
  UNIQUE (merchant, number)
);
CREATE INDEX IF NOT EXISTS idx_sale_invoices_merchant_seq ON sale_invoices (merchant, seq);

-- FACTURATION v2 · documents saisis (factures, avoirs, devis) et leurs règlements.
-- Le DDL jumeau vit dans functions/api/_invoice-series.js (la production a du
-- retard sur ce fichier : les tables se créent au premier usage) ; le banc
-- tools/invoices-v2-test.mjs vérifie que les deux disent la même chose.
-- Les montants sont en centimes entiers, calculés par le serveur seul.
-- invoice_series : UNE série par (établissement, préfixe F | AV | D), partagée
-- avec sale_invoices pour F. Un numéro n'est jamais réutilisé ni supprimé.
CREATE TABLE IF NOT EXISTS invoice_series (
  merchant   TEXT NOT NULL,
  prefix     TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  number     TEXT NOT NULL,
  doc_ref    TEXT,
  created_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, prefix, number)
);
CREATE TABLE IF NOT EXISTS invoice_docs (
  id                TEXT PRIMARY KEY,
  merchant          TEXT NOT NULL,
  type              TEXT NOT NULL,
  status            TEXT NOT NULL,
  number            TEXT,
  seq               INTEGER,
  issue_date        TEXT,
  due_date          TEXT,
  terms_days        INTEGER,
  valid_until       TEXT,
  customer          TEXT NOT NULL,
  seller            TEXT,
  lines             TEXT NOT NULL,
  totals            TEXT NOT NULL,
  ttc_cents         INTEGER NOT NULL DEFAULT 0,
  payment_method    TEXT,
  note              TEXT,
  exemption_mention TEXT,
  internal_note     TEXT,
  original_id       TEXT,
  source_quote_id   TEXT,
  reason            TEXT,
  created_ts        INTEGER NOT NULL,
  updated_ts        INTEGER NOT NULL,
  issued_ts         INTEGER,
  sent_ts           INTEGER,
  cancelled_ts      INTEGER,
  created_by        TEXT,
  legacy_ref        TEXT,
  price_list_id     TEXT              -- le tarif choisi pour le document ; NULL = prix principal
);
CREATE INDEX IF NOT EXISTS idx_invoice_docs_merchant ON invoice_docs (merchant, type, issue_date);
CREATE INDEX IF NOT EXISTS idx_invoice_docs_original ON invoice_docs (merchant, original_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoice_docs_number ON invoice_docs (merchant, number) WHERE number IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoice_docs_legacy ON invoice_docs (merchant, legacy_ref) WHERE legacy_ref IS NOT NULL;
CREATE TABLE IF NOT EXISTS invoice_payments (
  id           TEXT PRIMARY KEY,
  merchant     TEXT NOT NULL,
  doc_id       TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  date         TEXT,
  method       TEXT,
  reference    TEXT,
  created_ts   INTEGER NOT NULL,
  created_by   TEXT
);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_doc ON invoice_payments (merchant, doc_id);
-- Phase AI 1d-a: durable, append-only sale cancellation facts. The actor is an
-- account/team id, never a PIN or operator code. `sales.void_*` remains the
-- mutable reconciliation state consumed by /api/feed.
CREATE TABLE IF NOT EXISTS sale_void_history (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  voided_ts INTEGER NOT NULL,
  reason TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  UNIQUE (merchant, sale_id)
);
CREATE INDEX IF NOT EXISTS idx_sale_void_history_merchant_ts
  ON sale_void_history (merchant, voided_ts);

-- Phase AI 1d-c: terminal-bound, append-only financial reconciliation events.
CREATE TABLE IF NOT EXISTS cash_session_events (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  session_id TEXT NOT NULL,
  terminal_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('open','movement','handover','close')),
  expected_cents INTEGER,
  counted_cents INTEGER,
  gap_cents INTEGER,
  movement_kind TEXT,
  movement_amount_cents INTEGER,
  movement_reason TEXT,
  gap_reason TEXT,              -- why a close differs from expected (counting|change|unrecorded|other), outside tolerance; NULL = none given
  actor_id TEXT NOT NULL,
  counterparty_actor_id TEXT,
  opened_ts INTEGER NOT NULL,
  occurred_ts INTEGER NOT NULL,
  movement_category TEXT        -- a cash out's expense category, picked at the till (assets/till-categories.js); NULL = none picked
);
CREATE INDEX IF NOT EXISTS idx_cash_session_events_merchant_ts
  ON cash_session_events (merchant, occurred_ts);
CREATE INDEX IF NOT EXISTS idx_cash_session_events_terminal_session
  ON cash_session_events (merchant, terminal_id, session_id, occurred_ts);

-- Phase AI 1d-d: one immutable timestamp per canonical order-course milestone.
CREATE TABLE IF NOT EXISTS order_course (
  merchant TEXT NOT NULL,
  order_id TEXT NOT NULL,
  order_number INTEGER,
  accepted_ts INTEGER,
  sent_ts INTEGER,
  ready_ts INTEGER,
  served_ts INTEGER,
  closed_ts INTEGER,
  created_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, order_id)
);

-- Plats annoncés « à suivre » sur un bon de caisse (functions/api/order/queue.js,
-- cleanFollowing). Créée aussi au premier usage. cleared_ts : la suite est partie.
CREATE TABLE IF NOT EXISTS order_following (
  order_id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  table_no TEXT,
  items TEXT NOT NULL,
  created_ts INTEGER NOT NULL,
  cleared_ts INTEGER
);
-- A course order clears the table's other open announcements
-- (functions/api/order/_queue-courses.js, _queue-create.js). Rows are never
-- deleted, so without this every table order read the whole history.
CREATE INDEX IF NOT EXISTS idx_order_following_open
  ON order_following (merchant, table_no) WHERE cleared_ts IS NULL;
CREATE INDEX IF NOT EXISTS idx_order_course_merchant_sent
  ON order_course (merchant, sent_ts);

-- ── Relais d'impression (migrations/legacy/2026-08-21-print-relay.sql) ─────────────

CREATE TABLE IF NOT EXISTS print_bridges (
  id           TEXT PRIMARY KEY,
  merchant     TEXT NOT NULL,
  name         TEXT,
  platform     TEXT,
  version      TEXT,
  token_hash   TEXT NOT NULL UNIQUE,   -- sha256 du jeton porteur, jamais le jeton
  created_ts   INTEGER NOT NULL,
  last_seen_ts INTEGER,
  revoked_ts   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_print_bridges_merchant ON print_bridges (merchant, revoked_ts);

CREATE TABLE IF NOT EXISTS print_bridge_codes (
  code       TEXT NOT NULL,
  merchant   TEXT NOT NULL,
  created_ts INTEGER NOT NULL,
  expires_ts INTEGER NOT NULL,
  used_ts    INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_print_bridge_codes_live ON print_bridge_codes (code) WHERE used_ts IS NULL;

CREATE TABLE IF NOT EXISTS print_jobs (
  id         TEXT PRIMARY KEY,
  merchant   TEXT NOT NULL,
  bridge_id  TEXT,                       -- NULL = n'importe quel pont du commerce
  kind       TEXT,                       -- receipt · kitchen · label · test · drawer
  target     TEXT NOT NULL,              -- JSON {ip,port} | {osPrinter}
  data_b64   TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'queued', -- queued · claimed · done · failed · expired
  created_ts INTEGER NOT NULL,
  expires_ts INTEGER NOT NULL,
  claimed_ts INTEGER,
  done_ts    INTEGER,
  bytes      INTEGER,
  error      TEXT,
  connect_ms INTEGER,                    -- mesures du pont à l'accusé (migration 0039) :
  write_ms   INTEGER,                    -- ouverture de la prise, écriture,
  reused     INTEGER                     -- prise déjà ouverte (1) ou neuve (0)
);
CREATE INDEX IF NOT EXISTS idx_print_jobs_queue ON print_jobs (merchant, status, created_ts);

-- ── Inventaire physique universel & validation propriétaire (migrations/legacy/2026-08-22-inventory-counts.sql)

CREATE TABLE IF NOT EXISTS inventory_counts (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  engine TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  store_id TEXT NOT NULL DEFAULT '',
  store_name TEXT NOT NULL DEFAULT '',
  employee_id TEXT NOT NULL DEFAULT '',
  employee_name TEXT NOT NULL DEFAULT '',
  employee_role TEXT NOT NULL DEFAULT '',
  submitted_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewer_id TEXT DEFAULT '',
  reviewer_name TEXT DEFAULT '',
  review_decision TEXT DEFAULT '',
  review_note TEXT DEFAULT '',
  applied_at INTEGER,
  total_lines INTEGER NOT NULL DEFAULT 0,
  total_counted REAL NOT NULL DEFAULT 0,
  total_system REAL NOT NULL DEFAULT 0,
  total_diff REAL NOT NULL DEFAULT 0,
  total_variance_cost_mad REAL NOT NULL DEFAULT 0,
  abs_variance_cost_mad REAL NOT NULL DEFAULT 0,
  lines_json TEXT NOT NULL DEFAULT '[]',
  meta_json TEXT DEFAULT '{}',
  created_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inventory_counts_merchant_date ON inventory_counts (merchant, submitted_at);
CREATE INDEX IF NOT EXISTS idx_inventory_counts_merchant_status ON inventory_counts (merchant, status);

-- Supplier purchase orders are commitments until a receipt is recorded.  The
-- line identities deliberately retain the catalogue item/variant/location so
-- receiving can write the same append-only inventory ledger used by Maison.
CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  seq INTEGER NOT NULL,
  number TEXT NOT NULL,
  supplier TEXT NOT NULL,
  status TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'MAD',
  expected_date TEXT NOT NULL DEFAULT '',
  total_cents INTEGER NOT NULL DEFAULT 0,
  invoiced_cents INTEGER NOT NULL DEFAULT 0,
  command_id TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  -- suppliers.id (0030). `supplier` reste le nom imprimé sur le bon, pour l'histoire.
  supplier_id TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_po_number ON purchase_orders (merchant, number);
CREATE UNIQUE INDEX IF NOT EXISTS idx_po_seq ON purchase_orders (merchant, seq);
CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders (merchant, status, updated_ts DESC);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  number TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  sku TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  item_id TEXT NOT NULL DEFAULT '',
  variant_id TEXT NOT NULL DEFAULT '',
  location_id TEXT NOT NULL DEFAULT 'principal',
  unit TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL,
  unit_cents INTEGER NOT NULL,
  received_qty INTEGER NOT NULL DEFAULT 0,
  returned_qty INTEGER NOT NULL DEFAULT 0,
  created_ts INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_po_line_sku ON purchase_order_lines (merchant, number, sku);

-- Maison store credit is a server-side liability ledger.  The current balance
-- is materialized for fast checkout; store_credit_events is the immutable
-- audit and idempotency boundary for issue/redeem/cancel.
CREATE TABLE IF NOT EXISTS store_credits (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  code TEXT NOT NULL,
  customer_id TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  original_sale_id TEXT NOT NULL DEFAULT '',
  original_ref TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL,
  balance_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  expires_ts INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  issued_by TEXT NOT NULL DEFAULT '',
  last_event_id TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_credit_code ON store_credits (merchant, code);
CREATE INDEX IF NOT EXISTS idx_store_credit_customer ON store_credits (merchant, customer_id, updated_ts DESC);
CREATE INDEX IF NOT EXISTS idx_store_credit_sale ON store_credits (merchant, original_sale_id);

CREATE TABLE IF NOT EXISTS store_credit_events (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  credit_id TEXT NOT NULL,
  code TEXT NOT NULL,
  action TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  balance_after_cents INTEGER NOT NULL,
  ref_id TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_store_credit_events_credit ON store_credit_events (merchant, credit_id, ts);
CREATE INDEX IF NOT EXISTS idx_store_credit_events_sale ON store_credit_events (merchant, ref_id, action);

CREATE TABLE IF NOT EXISTS inventory_count_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  count_id TEXT NOT NULL,
  merchant TEXT NOT NULL,
  event TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT,
  via TEXT,
  note TEXT,
  ts INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inventory_count_events_merchant_count ON inventory_count_events (merchant, count_id, ts);
CREATE TABLE IF NOT EXISTS hotel_internal_requests (
  merchant TEXT NOT NULL,
  id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'draft',
  cancelled INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  create_key TEXT NOT NULL,
  last_command_key TEXT NOT NULL DEFAULT '',
  requester_id TEXT NOT NULL DEFAULT '',
  requester_name TEXT NOT NULL DEFAULT '',
  review_revision INTEGER NOT NULL DEFAULT 0,
  accepted_revision INTEGER NOT NULL DEFAULT 0,
  fulfilment_method TEXT NOT NULL DEFAULT 'pickup',
  delivery_started_ts INTEGER,
  disputed INTEGER NOT NULL DEFAULT 0,
  created_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  submitted_ts INTEGER,
  closed_ts INTEGER,
  PRIMARY KEY (merchant, id),
  UNIQUE (merchant, create_key)
);
CREATE TABLE IF NOT EXISTS hotel_internal_request_lines (
  merchant TEXT NOT NULL,
  request_id TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  unit TEXT NOT NULL,
  conversion_snapshot TEXT NOT NULL,
  qty_requested_base_milli INTEGER NOT NULL,
  qty_requested REAL NOT NULL,
  qty_approved REAL NOT NULL DEFAULT 0,
  qty_prepared REAL NOT NULL DEFAULT 0,
  qty_received REAL NOT NULL DEFAULT 0,
  resolution TEXT NOT NULL DEFAULT 'pending',
  substitute_for TEXT NOT NULL DEFAULT '',
  substitute_unit TEXT NOT NULL DEFAULT '',
  substitute_conversion_snapshot TEXT NOT NULL DEFAULT '{}',
  substitute_reason TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, request_id, line_no)
);
CREATE TABLE IF NOT EXISTS hotel_internal_request_events (
  merchant TEXT NOT NULL,
  id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  event TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  payload TEXT NOT NULL DEFAULT '{}',
  ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, id),
  UNIQUE (merchant, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_hotel_requests_unit
  ON hotel_internal_requests (merchant, unit_id, updated_ts);
CREATE INDEX IF NOT EXISTS idx_hotel_request_events
  ON hotel_internal_request_events (merchant, request_id, revision);

-- Non-guest room-charge audit. Guest identity and room assignment remain in
-- the hotel folio; this table carries only sale, outlet, shift and cashier
-- attribution needed for exactly-once reversal and management reporting.
CREATE TABLE IF NOT EXISTS hotel_room_charge_events (
  merchant TEXT NOT NULL,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  outlet_id TEXT NOT NULL,
  shift_id TEXT NOT NULL,
  cashier_id TEXT NOT NULL,
  cashier_name TEXT NOT NULL DEFAULT '',
  stay_id TEXT NOT NULL DEFAULT '',
  room_id TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL,
  occurred_ts INTEGER NOT NULL,
  reversal_of TEXT NOT NULL DEFAULT '',
  reversed_by_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, id),
  UNIQUE (merchant, sale_id, kind)
);
CREATE INDEX IF NOT EXISTS idx_hotel_room_charge_shift
  ON hotel_room_charge_events (merchant, shift_id, occurred_ts);
CREATE INDEX IF NOT EXISTS idx_hotel_room_charge_stay
  ON hotel_room_charge_events (merchant, stay_id, occurred_ts);

-- ── Enregistrement des jetons de notification Push ──────────────────────────
-- Enregistrés par POST /api/push/register (Capacitor iOS, Android, PWA Web).
-- Un jeton est un secret matériel : jamais journalisé, jamais exposé par un GET.
CREATE TABLE IF NOT EXISTS push_tokens (
  merchant TEXT NOT NULL,
  token TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'caisse',
  employee_id TEXT,
  platform TEXT NOT NULL CHECK(platform IN ('ios', 'android', 'web')),
  device_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  lang TEXT NOT NULL DEFAULT '',  -- fr|en|ar|'' ; langue du point du matin. Posé par register.js (colonne ajoutée à la volée si la base est ancienne)
  PRIMARY KEY (merchant, token)
);
CREATE INDEX IF NOT EXISTS idx_push_tokens_target ON push_tokens (merchant, role);

-- « Le point du matin » (POST /api/push/morning) : une ligne (merchant, day) par
-- magasin et par journée commerciale close, posée quand chaque appareil a reçu
-- l'envoi ou l'a refusé pour de bon ; un second appel du même jour est alors
-- inoffensif. Avant cela, une ligne par appareil (day = « AAAA-MM-JJ#empreinte
-- SHA-256 du jeton ») : sent_ts négatif = bail en cours, positif = définitif.
-- Créée aussi à la volée par la route (la base de production retarde sur ce
-- fichier).
CREATE TABLE IF NOT EXISTS push_morning_sent (
  merchant TEXT NOT NULL,
  day      TEXT NOT NULL,        -- journée commerciale notifiée, AAAA-MM-JJ
  sent_ts  INTEGER NOT NULL,
  PRIMARY KEY (merchant, day)
);

-- ── Guichet unique documentaire (slice 1 : factures fournisseur PDF) ───────
-- Registre des dépôts : l'empreinte SHA-256 du fichier est l'identifiant, donc
-- un re-dépôt du même papier converge vers la même ligne (idempotence). Les
-- octets vivent en R2 (préfixe intake/), jamais en D1 : cette table ne porte
-- que le statut du brouillon (received → confirmed), la preuve d'archive
-- (has_object) et le hash du brouillon relu qui arbitre les reprises. Aucune
-- donnée extraite ni écriture métier ne transite par ici.
CREATE TABLE IF NOT EXISTS intake_docs (
  merchant   TEXT    NOT NULL,             -- slugMerchant (tenantFor strict)
  doc_id     TEXT    NOT NULL,             -- SHA-256 hex des octets déposés
  mime       TEXT    NOT NULL DEFAULT '',
  size       INTEGER NOT NULL DEFAULT 0,   -- octets annoncés au commit, vérifiés à l'upload
  r2_key     TEXT    NOT NULL DEFAULT '',
  has_object INTEGER NOT NULL DEFAULT 0,   -- 1 une fois l'objet R2 écrit et vérifié
  status     TEXT    NOT NULL DEFAULT 'received', -- received | confirmed
  doc_type   TEXT    NOT NULL DEFAULT '',  -- supplier_invoice (V1)
  source     TEXT    NOT NULL DEFAULT '',  -- ex. stock-scan
  posting_hash TEXT  NOT NULL DEFAULT '',  -- SHA-256 du brouillon relu ; jamais son contenu
  posting_count INTEGER NOT NULL DEFAULT 0, -- nb de mouvements requis avant confirmed
  created_ts INTEGER NOT NULL DEFAULT 0,
  updated_ts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (merchant, doc_id)
);
CREATE INDEX IF NOT EXISTS idx_intake_docs_status ON intake_docs (merchant, status);

-- Operator work records, migration 2026-09-07-operator-workspace.sql.
CREATE TABLE IF NOT EXISTS operator_tasks (
  id TEXT PRIMARY KEY, merchant TEXT NOT NULL, signal_key TEXT,
  title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 3 CHECK(priority BETWEEN 1 AND 4),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','snoozed','resolved')),
  assignee TEXT NOT NULL DEFAULT '', due_ts INTEGER, snoozed_until INTEGER,
  outcome TEXT NOT NULL DEFAULT '', source_ts INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1, mutation_id TEXT NOT NULL,
  created_ts INTEGER NOT NULL, updated_ts INTEGER NOT NULL, created_by TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_operator_task_signal ON operator_tasks(merchant, signal_key) WHERE signal_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_operator_task_queue ON operator_tasks(status, updated_ts DESC);
CREATE INDEX IF NOT EXISTS idx_operator_task_merchant ON operator_tasks(merchant, updated_ts DESC);
CREATE TABLE IF NOT EXISTS operator_task_events (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL, merchant TEXT NOT NULL,
  actor_id TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '', ts INTEGER NOT NULL,
  FOREIGN KEY(task_id) REFERENCES operator_tasks(id)
);
CREATE INDEX IF NOT EXISTS idx_operator_task_events ON operator_task_events(merchant,ts DESC);
CREATE TABLE IF NOT EXISTS operator_notes (
  id TEXT PRIMARY KEY, merchant TEXT NOT NULL, body TEXT NOT NULL,
  actor_id TEXT NOT NULL, actor TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_operator_notes ON operator_notes(merchant,ts DESC);

-- Durable external effects, migration 2026-09-08-audit-payment-shopify-outboxes.sql.
CREATE TABLE IF NOT EXISTS payment_refund_reservations (
  merchant TEXT NOT NULL, command_id TEXT NOT NULL, reference TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), status TEXT NOT NULL,
  provider_ref TEXT NOT NULL DEFAULT '', created_ts INTEGER NOT NULL, updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, command_id)
);
CREATE INDEX IF NOT EXISTS idx_refund_reservation_reference
  ON payment_refund_reservations(merchant, reference, status);
CREATE TABLE IF NOT EXISTS shopify_inbound_stock (
  merchant TEXT NOT NULL, order_ref TEXT NOT NULL, payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
  next_ts INTEGER NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL, updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, order_ref)
);
CREATE INDEX IF NOT EXISTS idx_shopify_inbound_due ON shopify_inbound_stock(status, next_ts);

-- Inventory/loyalty audit remediation, migration 2026-09-08-audit-remediation-inventory-loyalty.sql.
CREATE TABLE IF NOT EXISTS inventory_request_reservations (
  merchant TEXT NOT NULL, request_id TEXT NOT NULL, line_no INTEGER NOT NULL,
  item_id TEXT NOT NULL, location_id TEXT NOT NULL, qty_milli INTEGER NOT NULL,
  review_revision INTEGER NOT NULL, created_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, request_id, line_no)
);
CREATE INDEX IF NOT EXISTS idx_inventory_request_reservations_stock
  ON inventory_request_reservations(merchant, item_id, location_id);
CREATE TABLE IF NOT EXISTS client_purchase_events (
  merchant TEXT NOT NULL, ref TEXT NOT NULL, client_id TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0,
  stamps INTEGER NOT NULL DEFAULT 0, visits INTEGER NOT NULL DEFAULT 1,
  created_ts INTEGER NOT NULL, srv_ts INTEGER NOT NULL DEFAULT 0,
  method TEXT NOT NULL DEFAULT '', items TEXT NOT NULL DEFAULT '[]',
  sale_ref TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, ref)
);
CREATE INDEX IF NOT EXISTS idx_client_purchase_events_sync ON client_purchase_events(merchant, srv_ts);

CREATE TABLE IF NOT EXISTS client_reward_events (
  merchant TEXT NOT NULL, ref TEXT NOT NULL, client_id TEXT NOT NULL,
  points_delta INTEGER NOT NULL DEFAULT 0, stamps_delta INTEGER NOT NULL DEFAULT 0,
  created_ts INTEGER NOT NULL, srv_ts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (merchant, ref)
);
CREATE INDEX IF NOT EXISTS idx_client_reward_events_sync ON client_reward_events(merchant, srv_ts);

CREATE TABLE IF NOT EXISTS employee_auth_versions (
  merchant TEXT NOT NULL, member_id TEXT NOT NULL,
  auth_version INTEGER NOT NULL DEFAULT 0, pin_digest TEXT NOT NULL,
  updated_ts INTEGER NOT NULL, PRIMARY KEY (merchant, member_id)
);
-- No index on merchant alone: the primary key (merchant, member_id) already
-- serves every `merchant = ?` read (migrations/0045_hot_path_indexes.sql).

-- ═══════════════════════════════════════════════════════════════════════════
-- KIWI TICKETS · problème → à tester → corrigé et testé
-- ═══════════════════════════════════════════════════════════════════════════
-- Outil interne accessible par son lien. Le numéro est un AUTOINCREMENT afin
-- qu'un ticket supprimé après sa rétention ne rende jamais son numéro au ticket
-- suivant. Les photos vivent dans R2 ; cette table ne garde que leurs clés.
CREATE TABLE IF NOT EXISTS kiwi_tickets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  body         TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  status       TEXT NOT NULL DEFAULT 'problem'
               CHECK (status IN ('problem', 'testing', 'done')),
  kind         TEXT NOT NULL DEFAULT 'unsorted',
  area         TEXT,
  subkind      TEXT,
  money_at_risk INTEGER NOT NULL DEFAULT 0,
  created_ts   INTEGER NOT NULL,
  updated_ts   INTEGER NOT NULL,
  completed_ts INTEGER,
  expires_ts   INTEGER,
  -- Clé d'idempotence fournie par le tableau : un renvoi identique après une
  -- réponse perdue retrouve le premier ticket au lieu d'en créer un second.
  client_key   TEXT
);
CREATE INDEX IF NOT EXISTS idx_kiwi_tickets_status_expiry
  ON kiwi_tickets (status, expires_ts);
CREATE INDEX IF NOT EXISTS idx_kiwi_tickets_filters
  ON kiwi_tickets (status, money_at_risk DESC, kind, area, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_kiwi_tickets_client_key
  ON kiwi_tickets (client_key);

CREATE TABLE IF NOT EXISTS kiwi_ticket_followups (
  id         TEXT PRIMARY KEY,
  ticket_id  INTEGER NOT NULL REFERENCES kiwi_tickets(id) ON DELETE CASCADE,
  body       TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kiwi_ticket_followups_ticket
  ON kiwi_ticket_followups (ticket_id, created_ts);

CREATE TABLE IF NOT EXISTS kiwi_ticket_images (
  id           TEXT PRIMARY KEY,
  ticket_id    INTEGER NOT NULL REFERENCES kiwi_tickets(id) ON DELETE CASCADE,
  object_key   TEXT NOT NULL UNIQUE,
  filename     TEXT NOT NULL DEFAULT '',
  content_type TEXT NOT NULL,
  byte_size    INTEGER NOT NULL DEFAULT 0,
  followup_id  TEXT,
  created_ts   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kiwi_ticket_images_ticket
  ON kiwi_ticket_images (ticket_id, created_ts);

-- Private agent gateway. Tokens are shown once and stored only as SHA-256.
-- A key is bound to its original owner/session epoch and ONE claimed merchant.
CREATE TABLE IF NOT EXISTS agent_keys (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  account_id TEXT NOT NULL,
  account_epoch INTEGER NOT NULL,
  label TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  scopes TEXT NOT NULL,
  -- 'active', 'paused' or 'revoked'; checked in functions/, not by the table
  -- (the live table and the migrations carry no CHECK, 26 October).
  status TEXT NOT NULL DEFAULT 'active',
  created_ts INTEGER NOT NULL,
  expires_ts INTEGER NOT NULL,
  last_used_ts INTEGER NOT NULL DEFAULT 0,
  -- 'owner' (account_id = the store's owner account) or 'operator'
  -- (account_id = a named God Mode operator id, key capped at 7 days).
  issuer TEXT NOT NULL DEFAULT 'owner'
);
CREATE INDEX IF NOT EXISTS idx_agent_keys_owner ON agent_keys (account_id, merchant);
CREATE TABLE IF NOT EXISTS agent_audit (
  id TEXT PRIMARY KEY,
  key_id TEXT NOT NULL,
  merchant TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  input_hash TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL,
  UNIQUE (key_id, request_id)
);
CREATE INDEX IF NOT EXISTS idx_agent_audit_merchant ON agent_audit (merchant, created_ts);

-- The remote Kiwi connector (functions/api/agent/_oauth.js). A registered
-- client grants nothing on its own; a code is single-use, five minutes,
-- PKCE-bound, and approved by the store's OWNER account. The access token it
-- yields is an ordinary row of agent_keys. Both tables are also created on
-- first use (ensureOAuthTables), so an unmigrated D1 does not fail closed.
CREATE TABLE IF NOT EXISTS agent_oauth_clients (
  client_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  redirect_uris TEXT NOT NULL,      -- JSON array, https or loopback http only
  created_ts INTEGER NOT NULL,
  last_used_ts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS agent_oauth_codes (
  code_hash TEXT PRIMARY KEY,       -- sha-256 of the code; the code itself is never stored
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  merchant TEXT NOT NULL,
  account_id TEXT NOT NULL,
  account_epoch INTEGER NOT NULL,
  scopes TEXT NOT NULL,
  challenge TEXT NOT NULL,          -- PKCE S256 challenge
  created_ts INTEGER NOT NULL,
  expires_ts INTEGER NOT NULL,
  used_ts INTEGER
);

-- Closed-register comparison only. It never creates sales or reconstructs receipts.
CREATE TABLE IF NOT EXISTS z_reconciliations (
  merchant TEXT NOT NULL,
  business_day TEXT NOT NULL,
  terminal_id TEXT NOT NULL,
  reported_count INTEGER NOT NULL,
  reported_cents INTEGER NOT NULL,
  server_count INTEGER NOT NULL,
  server_cents INTEGER NOT NULL,
  missing_count INTEGER NOT NULL,
  missing_cents INTEGER NOT NULL,
  mismatch_count INTEGER NOT NULL,
  extra_count INTEGER NOT NULL,
  status TEXT NOT NULL,
  result_json TEXT NOT NULL,
  updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, business_day, terminal_id)
);

CREATE TABLE IF NOT EXISTS sale_sync_conflicts (
  merchant TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  method TEXT NOT NULL,
  first_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, sale_id)
);

CREATE TABLE IF NOT EXISTS sale_settlement_keys (
  merchant TEXT NOT NULL,
  session_id TEXT NOT NULL,
  order_number TEXT NOT NULL,
  business_day TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  created_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, session_id, order_number, business_day)
);

-- ── Coût simple · fiches de coût (option `simple_food_cost`, opt-in) ─────────
-- Une calculatrice, pas un inventaire : aucune de ces tables ne touche au stock.
-- Lues et écrites par la session du propriétaire ou un opérateur nommé
-- (functions/api/foodcost.js), jamais par une caisse appairée. `version`
-- monte à chaque enregistrement ; foodcost_snapshots garde chaque version
-- telle qu'enregistrée, qui et quand, et n'est jamais modifiée. La route crée
-- ces tables à la première utilisation (ensureSchema).
CREATE TABLE IF NOT EXISTS foodcost_sheets (
  merchant TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'sheet', data TEXT NOT NULL,
  version INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0,
  created_ts INTEGER NOT NULL, updated_ts INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, id)
);
CREATE INDEX IF NOT EXISTS idx_foodcost_sheets_upd ON foodcost_sheets (merchant, updated_ts DESC);
CREATE TABLE IF NOT EXISTS foodcost_snapshots (
  merchant TEXT NOT NULL, sheet_id TEXT NOT NULL, version INTEGER NOT NULL,
  name TEXT NOT NULL, data TEXT NOT NULL, actor TEXT NOT NULL DEFAULT '',
  actor_kind TEXT NOT NULL DEFAULT '', ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, sheet_id, version)
);

-- Order Pro · les quiz de la salle (functions/api/order/game.js). Une ligne
-- par pseudo, par quiz, par visite (et par manche) : on y garde le MEILLEUR
-- score, pas une ligne par partie. Créée aussi au premier usage
-- (ensureScoresTable), la base de production pouvant être en retard.
CREATE TABLE IF NOT EXISTS game_scores (
  id         TEXT PRIMARY KEY,   -- merchant|mois|session|quiz|pseudo|manche
  merchant   TEXT NOT NULL,
  month      TEXT NOT NULL,      -- 'YYYY-MM' dans le fuseau du magasin
  session_id TEXT NOT NULL,      -- table_sessions.id de la visite
  table_no   TEXT,
  quiz_id    TEXT NOT NULL,
  round_id   TEXT NOT NULL DEFAULT '',
  nickname   TEXT NOT NULL,
  nick_key   TEXT NOT NULL,
  score      INTEGER NOT NULL,
  correct    INTEGER NOT NULL,
  total      INTEGER NOT NULL,
  created_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_scores_month ON game_scores (merchant, month);

-- Durable reward refusals, independent of each device cache.
CREATE TABLE IF NOT EXISTS client_reward_refusals (
  merchant TEXT NOT NULL, ref TEXT NOT NULL, client_id TEXT NOT NULL,
  error TEXT NOT NULL, created_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, client_id, ref)
);
CREATE INDEX IF NOT EXISTS idx_hotel_reservations_activity ON hotel_reservations (merchant, updated_ts);

CREATE INDEX IF NOT EXISTS client_reward_refusals_day ON client_reward_refusals (merchant, created_ts);
-- Short-lived origin handoffs. Only SHA-256 digests, never bearer values.
CREATE TABLE IF NOT EXISTS origin_handoffs (
  token_hash TEXT PRIMARY KEY,
  preferences TEXT NOT NULL DEFAULT '{}',
  merchant TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('till', 'kitchen', 'employee', 'waiter')),
  device_id TEXT NOT NULL,
  staff_id TEXT,
  auth_version INTEGER NOT NULL,
  expires_ts INTEGER NOT NULL,
  used_ts INTEGER
);
CREATE INDEX IF NOT EXISTS idx_origin_handoffs_expiry ON origin_handoffs(expires_ts);

-- Hashed device identity, never a cookie or pairing credential.
CREATE TABLE IF NOT EXISTS origin_devices (
  merchant TEXT NOT NULL,
  device_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (merchant, device_hash)
);
CREATE INDEX IF NOT EXISTS idx_origin_devices_seen ON origin_devices(last_seen);

-- Bound hot polling probes to matching ranges, rather than merchant history.
CREATE INDEX IF NOT EXISTS idx_print_jobs_recent ON print_jobs (merchant, created_ts);
CREATE INDEX IF NOT EXISTS idx_print_jobs_expiry ON print_jobs (merchant, status, expires_ts);
CREATE INDEX IF NOT EXISTS idx_print_jobs_claimed ON print_jobs (merchant, status, claimed_ts);
CREATE INDEX IF NOT EXISTS idx_sales_linked_refunds ON sales (merchant, id)
  WHERE void_ts IS NULL AND COALESCE(amount_cents, amount * 100) < 0;
CREATE INDEX IF NOT EXISTS idx_sale_audit_refund_note ON sale_audit (merchant, note, sale_id)
  WHERE action = 'refund';

-- Tables the routes used to create on first use (migration 0017): operations
-- notifications, accounting ledger, payroll, payment links, and the hotel
-- monthly declarations ledger.
CREATE TABLE IF NOT EXISTS notification_prefs (
  merchant TEXT NOT NULL,
  kind TEXT NOT NULL,
  channels TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, kind)
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  command_id TEXT NOT NULL,
  dedupe_key TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL,
  recipient TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notify_dedupe ON notification_deliveries (merchant, dedupe_key, created_ts DESC);

CREATE INDEX IF NOT EXISTS idx_notify_command ON notification_deliveries (merchant, command_id);

CREATE TABLE IF NOT EXISTS accounting_documents (
  id TEXT PRIMARY KEY, merchant TEXT NOT NULL, kind TEXT NOT NULL,
  series TEXT NOT NULL, seq INTEGER NOT NULL, number TEXT NOT NULL,
  doc_date TEXT NOT NULL, currency TEXT NOT NULL DEFAULT 'MAD',
  total_cents INTEGER NOT NULL, tax_cents INTEGER NOT NULL DEFAULT 0,
  customer TEXT NOT NULL DEFAULT '', parent_number TEXT NOT NULL DEFAULT '',
  command_id TEXT NOT NULL DEFAULT '', created_ts INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_acc_seq ON accounting_documents (merchant, series, seq);

CREATE UNIQUE INDEX IF NOT EXISTS idx_acc_number ON accounting_documents (merchant, number);

CREATE INDEX IF NOT EXISTS idx_acc_parent ON accounting_documents (merchant, parent_number);

CREATE TABLE IF NOT EXISTS accounting_entries (
  id TEXT PRIMARY KEY, merchant TEXT NOT NULL, document_id TEXT NOT NULL,
  number TEXT NOT NULL, doc_date TEXT NOT NULL, account TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '', debit_cents INTEGER NOT NULL DEFAULT 0,
  credit_cents INTEGER NOT NULL DEFAULT 0, created_ts INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_acc_entries_period ON accounting_entries (merchant, doc_date);

CREATE TABLE IF NOT EXISTS accounting_periods (
  merchant TEXT NOT NULL, period TEXT NOT NULL, locked_ts INTEGER NOT NULL,
  locked_by TEXT NOT NULL DEFAULT '', command_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, period)
);

CREATE TABLE IF NOT EXISTS payslips (
  id TEXT PRIMARY KEY, merchant TEXT NOT NULL, period TEXT NOT NULL,
  member_id TEXT NOT NULL, member_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '', rate_set TEXT NOT NULL DEFAULT '',
  base_cents INTEGER NOT NULL DEFAULT 0, overtime_cents INTEGER NOT NULL DEFAULT 0,
  bonus_cents INTEGER NOT NULL DEFAULT 0, advance_cents INTEGER NOT NULL DEFAULT 0,
  gross_cents INTEGER NOT NULL, capped_cents INTEGER NOT NULL DEFAULT 0,
  cnss_cents INTEGER NOT NULL DEFAULT 0, amo_cents INTEGER NOT NULL DEFAULT 0,
  igr_cents INTEGER NOT NULL DEFAULT 0, employer_cents INTEGER NOT NULL DEFAULT 0,
  net_cents INTEGER NOT NULL, dependents INTEGER NOT NULL DEFAULT 0,
  command_id TEXT NOT NULL DEFAULT '', created_ts INTEGER NOT NULL, updated_ts INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payslip_member ON payslips (merchant, period, member_id);

CREATE INDEX IF NOT EXISTS idx_payslip_period ON payslips (merchant, period);

CREATE TABLE IF NOT EXISTS payroll_periods (
  merchant TEXT NOT NULL, period TEXT NOT NULL, status TEXT NOT NULL,
  employees INTEGER NOT NULL DEFAULT 0, gross_cents INTEGER NOT NULL DEFAULT 0,
  net_cents INTEGER NOT NULL DEFAULT 0, employer_cents INTEGER NOT NULL DEFAULT 0,
  journal_number TEXT NOT NULL DEFAULT '', declaration TEXT NOT NULL DEFAULT '',
  updated_ts INTEGER NOT NULL, PRIMARY KEY (merchant, period)
);

CREATE TABLE IF NOT EXISTS payment_links (
  merchant TEXT NOT NULL, reference TEXT NOT NULL, seq INTEGER NOT NULL,
  command_id TEXT NOT NULL DEFAULT '', provider_ref TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '', amount_cents INTEGER NOT NULL,
  paid_cents INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'MAD',
  description TEXT NOT NULL DEFAULT '', customer TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL, created_ts INTEGER NOT NULL, updated_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, reference)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_seq ON payment_links (merchant, seq);

CREATE TABLE IF NOT EXISTS payment_refunds (
  id TEXT PRIMARY KEY, merchant TEXT NOT NULL, reference TEXT NOT NULL,
  number TEXT NOT NULL, amount_cents INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '',
  command_id TEXT NOT NULL DEFAULT '', provider_ref TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_refund_number ON payment_refunds (merchant, number);

CREATE INDEX IF NOT EXISTS idx_pay_refund_ref ON payment_refunds (merchant, reference, created_ts);

-- Hotel monthly declarations and revisions ledger (append-only), from the
-- legacy dated file, unchanged. Immutability enforced by triggers.
CREATE TABLE IF NOT EXISTS hotel_monthly_declarations (
  merchant TEXT NOT NULL,
  month TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL DEFAULT 'closed',
  source_cursor INTEGER NOT NULL DEFAULT 0,
  -- Required: every seal or rectification carries a client-generated key, so a
  -- retried request replays instead of forking the revision chain.
  idempotency_key TEXT NOT NULL,
  canonical_hash TEXT NOT NULL,
  previous_hash TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  lineage_json TEXT NOT NULL DEFAULT '{}',
  closed_at INTEGER NOT NULL,
  closed_by_user_id TEXT NOT NULL DEFAULT '',
  closed_by_name TEXT NOT NULL DEFAULT '',
  rectification_reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (merchant, month, revision),
  UNIQUE (merchant, idempotency_key)
);

-- The primary key above is already the (merchant, month, revision) index; a
-- second copy only doubled every write (dropped in 0045_hot_path_indexes.sql).

-- Triggers enforcing that finalized declaration rows are strictly immutable
CREATE TRIGGER IF NOT EXISTS prevent_declaration_update
BEFORE UPDATE ON hotel_monthly_declarations BEGIN
  SELECT RAISE(ABORT, 'hotel_monthly_declarations rows are immutable; append a new revision');
END;

CREATE TRIGGER IF NOT EXISTS prevent_declaration_delete
BEFORE DELETE ON hotel_monthly_declarations BEGIN
  SELECT RAISE(ABORT, 'hotel_monthly_declarations rows cannot be deleted');
END;

-- Ozon Express (functions/api/ozon/). The merchant's own Ozon account: the API
-- key is stored encrypted (AES-GCM, functions/api/ozon/_lib.js) and never
-- leaves the server. pickup_mode is Ozon's parcel-stock: 0 = Ozon picks up at
-- the shop (ramassage), 1 = Ozon ships from its own stock.
CREATE TABLE IF NOT EXISTS ozon_accounts (
  merchant TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  api_key_enc TEXT NOT NULL,
  pickup_mode INTEGER NOT NULL DEFAULT 0,
  connected_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT ''
);

-- One Ozon parcel per delivery sale. status is Kiwi's reading of Ozon's label
-- (pending | in_transit | delivered | paid | returned | refused | cancelled);
-- status_label keeps Ozon's own words for the screen. Fees are Ozon's prices
-- for that city at creation time.
CREATE TABLE IF NOT EXISTS ozon_parcels (
  merchant TEXT NOT NULL,
  tracking TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  receiver TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  city_id INTEGER NOT NULL,
  city_name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  fee_delivered_cents INTEGER NOT NULL DEFAULT 0,
  fee_returned_cents INTEGER NOT NULL DEFAULT 0,
  fee_refused_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  status_label TEXT NOT NULL DEFAULT '',
  status_ts INTEGER NOT NULL DEFAULT 0,
  checked_ts INTEGER NOT NULL DEFAULT 0,
  paid_ts INTEGER NOT NULL DEFAULT 0,
  bl_ref TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, tracking)
);
CREATE UNIQUE INDEX IF NOT EXISTS ozon_parcels_sale ON ozon_parcels (merchant, sale_id);
CREATE INDEX IF NOT EXISTS ozon_parcels_open ON ozon_parcels (merchant, status, checked_ts);

-- Ozon delivery notes (bons de livraison): the PDF links are derived from ref.
CREATE TABLE IF NOT EXISTS ozon_delivery_notes (
  merchant TEXT NOT NULL,
  ref TEXT NOT NULL,
  parcels INTEGER NOT NULL DEFAULT 0,
  created_ts INTEGER NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, ref)
);

-- Kiwi Commerce (functions/api/shop/). The cash-on-delivery orders a merchant's
-- online shop sends in. An order waits `pending` until staff confirm it (it
-- becomes a delivery sale, `sale_id`) or decline it. `client_ref` is the
-- storefront's idempotency key: a retried order is the same row.
CREATE TABLE IF NOT EXISTS web_orders (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  number TEXT NOT NULL,
  client_ref TEXT NOT NULL,
  link_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  customer TEXT NOT NULL,
  lines TEXT NOT NULL,
  subtotal_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  delivery_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  created_ts INTEGER NOT NULL,
  decided_ts INTEGER NOT NULL DEFAULT 0,
  decided_by TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  sale_id TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS web_orders_ref ON web_orders (merchant, client_ref);
CREATE INDEX IF NOT EXISTS web_orders_queue ON web_orders (merchant, status, created_ts);

-- Payroll: advances per staff and period, and the immutable pay-statement archive (migrations/0022_pay_statements.sql).
CREATE TABLE IF NOT EXISTS pay_advances (
  merchant TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  member_id TEXT NOT NULL,
  advance_cents INTEGER NOT NULL DEFAULT 0,
  updated_ts INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, period_start, period_end, member_id)
);

CREATE TABLE IF NOT EXISTS pay_statements (
  id TEXT NOT NULL,
  merchant TEXT NOT NULL,
  year INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  number TEXT NOT NULL,
  member_id TEXT NOT NULL,
  member_name TEXT NOT NULL DEFAULT '',
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  gross_cents INTEGER NOT NULL,
  advance_cents INTEGER NOT NULL DEFAULT 0,
  net_cents INTEGER NOT NULL,
  rated INTEGER NOT NULL DEFAULT 0,
  snapshot TEXT NOT NULL,
  replaces_id TEXT,
  issued_ts INTEGER NOT NULL,
  issued_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (merchant, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS pay_statements_seq ON pay_statements (merchant, year, seq);

CREATE UNIQUE INDEX IF NOT EXISTS pay_statements_number ON pay_statements (merchant, number);

CREATE UNIQUE INDEX IF NOT EXISTS pay_statements_replaces ON pay_statements (merchant, replaces_id) WHERE replaces_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS pay_statements_period ON pay_statements (merchant, period_start, period_end);

-- A statement is a document: it is never edited or deleted, a correction is a new one.
CREATE TRIGGER IF NOT EXISTS pay_statements_no_update BEFORE UPDATE ON pay_statements BEGIN
  SELECT RAISE(ABORT, 'pay-statement-immutable');
END;

CREATE TRIGGER IF NOT EXISTS pay_statements_no_delete BEFORE DELETE ON pay_statements BEGIN
  SELECT RAISE(ABORT, 'pay-statement-immutable');
END;

-- ── Annuaire Kiwi (functions/api/_directory.js) ─────────────────────────────
-- Une ligne par fiche. `kind` = public (un commerce qui s'inscrit, modéré) ou
-- client (un client Kiwi qui allume sa fiche depuis son tableau de bord ;
-- `merchant` est alors son slug, une seule fiche par magasin). `status` :
-- pending → approved | rejected, removed (retirée par l'équipe), off (client
-- éteint). contact_* et dedupe_key ne sortent jamais vers une page publique :
-- seule la console opérateur les lit. Le téléphone n'est public que si
-- show_phone = 1. Les pages lisent la table en tolérant son absence.
CREATE TABLE IF NOT EXISTS directory_listings (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  kind          TEXT NOT NULL DEFAULT 'public',
  merchant      TEXT,
  status        TEXT NOT NULL DEFAULT 'pending',
  name          TEXT NOT NULL,
  trade         TEXT NOT NULL,
  city          TEXT NOT NULL,
  address       TEXT NOT NULL DEFAULT '',
  description   TEXT NOT NULL DEFAULT '',
  website       TEXT NOT NULL DEFAULT '',
  show_phone    INTEGER NOT NULL DEFAULT 0,
  whatsapp      INTEGER NOT NULL DEFAULT 0,
  contact_name  TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  dedupe_key    TEXT NOT NULL DEFAULT '',
  lang          TEXT NOT NULL DEFAULT '',
  created_ts    INTEGER NOT NULL,
  updated_ts    INTEGER NOT NULL,
  reviewed_ts   INTEGER NOT NULL DEFAULT 0,
  reviewed_by   TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_directory_merchant ON directory_listings(merchant) WHERE merchant IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_directory_place ON directory_listings(status, city, trade);
CREATE INDEX IF NOT EXISTS idx_directory_dedupe ON directory_listings(dedupe_key);
-- Signalements et demandes de retrait ou de correction, depuis chaque fiche.
-- `contact` est privé (console opérateur seulement).
CREATE TABLE IF NOT EXISTS directory_requests (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL,
  kind        TEXT NOT NULL,
  message     TEXT NOT NULL DEFAULT '',
  contact     TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open',
  created_ts  INTEGER NOT NULL,
  updated_ts  INTEGER NOT NULL DEFAULT 0,
  handled_by  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_directory_requests_open ON directory_requests(status, created_ts);
-- Le logo facultatif d'une inscription publique (déc. 2026) : PNG, JPEG ou
-- WebP en base64, 600 Ko au plus, vérifié à ses premiers octets. Public
-- seulement avec sa fiche approuvée (functions/api/directory/logo.js).
CREATE TABLE IF NOT EXISTS directory_logos (
  listing_id  TEXT PRIMARY KEY NOT NULL,
  mime        TEXT NOT NULL,
  data        TEXT NOT NULL,
  updated_ts  INTEGER NOT NULL
);

-- Site public : le compte du jour par page et par bouton (functions/api/site-event.js).
-- Rien sur le visiteur : ni adresse IP, ni identifiant, ni heure précise.
CREATE TABLE IF NOT EXISTS site_counts (
  day    TEXT NOT NULL,
  page   TEXT NOT NULL,
  event  TEXT NOT NULL,
  n      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, page, event)
);

-- ── LES TARIFS (listes de prix : détail, gros / jomla, en ligne, livraison) ──
-- Le tarif PRINCIPAL n'est pas dupliqué ici : c'est le prix du catalogue
-- (catalogs, priceMAD). Une ligne is_main = 1 ne porte que son nom affiché.
-- Un article sans prix dans un tarif retombe sur le prix principal.
-- channels : JSON ["till","online","invoices","delivery"] ; sites : JSON des
-- boutiques soeurs (même famille de catalogue) où le tarif vaut aussi.
CREATE TABLE IF NOT EXISTS price_lists (
  merchant        TEXT NOT NULL,
  id              TEXT NOT NULL,
  name            TEXT NOT NULL,
  is_main         INTEGER NOT NULL DEFAULT 0,
  channels        TEXT NOT NULL DEFAULT '[]',
  sites           TEXT NOT NULL DEFAULT '[]',
  archived        INTEGER NOT NULL DEFAULT 0,
  sort            INTEGER NOT NULL DEFAULT 0,
  created_ts      INTEGER NOT NULL,
  updated_ts      INTEGER NOT NULL,
  PRIMARY KEY (merchant, id)
);
-- Un prix par (tarif, article, déclinaison) ; variant_key '' = toutes les
-- déclinaisons de l'article. Centimes entiers.
CREATE TABLE IF NOT EXISTS item_prices (
  merchant     TEXT NOT NULL,
  list_id      TEXT NOT NULL,
  item_key     TEXT NOT NULL,
  variant_key  TEXT NOT NULL DEFAULT '',
  price_cents  INTEGER NOT NULL,
  free         INTEGER NOT NULL DEFAULT 0,   -- 1 : offert exprès par le patron (seul cas d'un prix à 0)
  updated_ts   INTEGER NOT NULL,
  PRIMARY KEY (merchant, list_id, item_key, variant_key),
  CHECK (price_cents > 0 OR free = 1)
);
CREATE INDEX IF NOT EXISTS idx_item_prices_item ON item_prices (merchant, item_key);
-- Le tarif par défaut d'une fiche client (clients.id) : appliqué tout seul à la
-- caisse et sur les factures quand la cliente est attachée.
CREATE TABLE IF NOT EXISTS price_list_clients (
  merchant    TEXT NOT NULL,
  client_id   TEXT NOT NULL,
  list_id     TEXT NOT NULL,
  updated_ts  INTEGER NOT NULL,
  PRIMARY KEY (merchant, client_id)
);
CREATE INDEX IF NOT EXISTS idx_price_list_clients_list ON price_list_clients (merchant, list_id);
-- Fournisseurs et grand livre d'argent signé (0030, functions/api/_ledger.js).
-- `suppliers` est la source de vérité des fournisseurs ; ceux du document
-- `procurement` y sont importés avec le même id (functions/api/_suppliers.js).
CREATE TABLE IF NOT EXISTS suppliers (
  merchant     TEXT NOT NULL,
  id           TEXT NOT NULL,
  name         TEXT NOT NULL,
  phone        TEXT NOT NULL DEFAULT '',
  email        TEXT NOT NULL DEFAULT '',
  ice          TEXT NOT NULL DEFAULT '',
  rib          TEXT NOT NULL DEFAULT '',
  bank         TEXT NOT NULL DEFAULT '',
  address      TEXT NOT NULL DEFAULT '',
  notes        TEXT NOT NULL DEFAULT '',
  terms_days   INTEGER NOT NULL DEFAULT 0,
  archived     INTEGER NOT NULL DEFAULT 0,
  source       TEXT NOT NULL DEFAULT '',
  created_ts   INTEGER NOT NULL,
  updated_ts   INTEGER NOT NULL,
  PRIMARY KEY (merchant, id)
);
CREATE INDEX IF NOT EXISTS idx_suppliers_name ON suppliers (merchant, archived, name);

-- Une ligne = un mouvement d'argent ou de valeur entre le commerçant et un
-- tiers, vu du commerçant : `in` = il a reçu (marchandise, espèces), `out` =
-- il a donné (paiement, marchandise à crédit). Solde d'un tiers = Σ in − Σ out
-- sur les lignes vivantes (archived = 0, deleted_ts NULL, internal = 0, status = 'posted') :
-- positif = le commerçant doit au tiers, négatif = le tiers doit au commerçant.
CREATE TABLE IF NOT EXISTS money_ledger (
  id                TEXT PRIMARY KEY,
  merchant          TEXT NOT NULL,
  idem_key          TEXT NOT NULL,
  entry_date        TEXT NOT NULL,
  amount_cents      INTEGER NOT NULL CHECK (amount_cents > 0),
  direction         TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  party_type        TEXT NOT NULL CHECK (party_type IN ('customer', 'supplier', 'cashbook')),
  party_id          TEXT NOT NULL DEFAULT '',
  kind              TEXT NOT NULL DEFAULT 'manual',
  method            TEXT NOT NULL DEFAULT 'other',
  note              TEXT NOT NULL DEFAULT '',
  -- Référence structurée (n° de bon, de facture) : l'écran la met en mots
  -- dans la langue du lecteur ; le serveur n'écrit jamais de libellé.
  ref               TEXT NOT NULL DEFAULT '',
  attachment_ref    TEXT NOT NULL DEFAULT '',
  sale_id           TEXT,
  purchase_order_id TEXT,
  expense_id        TEXT,
  cheque_id         TEXT,
  archived          INTEGER NOT NULL DEFAULT 0,
  internal          INTEGER NOT NULL DEFAULT 0,
  -- 'posted' compte dans les soldes ; 'pending' attend l'accord du patron
  -- (réception de bon saisie par un employé), hors soldes jusque-là.
  status            TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'pending')),
  deleted_ts        INTEGER,
  created_by        TEXT NOT NULL DEFAULT '',
  approved_by       TEXT NOT NULL DEFAULT '',
  voided_by         TEXT NOT NULL DEFAULT '',
  created_at        INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_money_ledger_idem ON money_ledger (merchant, idem_key);
CREATE INDEX IF NOT EXISTS idx_money_ledger_party ON money_ledger (merchant, party_type, party_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_money_ledger_po ON money_ledger (merchant, purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_money_ledger_expense ON money_ledger (merchant, expense_id);

-- Où en est l'import (identité des fournisseurs seulement, jamais de montant)
-- du document `procurement` pour un commerçant : la révision déjà lue, et
-- l'instant où le grand livre a démarré pour lui.
CREATE TABLE IF NOT EXISTS supplier_ledger_state (
  merchant         TEXT PRIMARY KEY,
  started_ts       INTEGER NOT NULL,
  procurement_rev  INTEGER NOT NULL DEFAULT 0,
  updated_ts       INTEGER NOT NULL
);

-- Portefeuille de chèques et d'effets (lettres de change, LCN), reçus d'un
-- client ou émis à un fournisseur (functions/api/_cheques.js). Le papier vit
-- ici ; l'argent qu'il représente vit dans money_ledger, où un mouvement
-- n'écrit que lorsque l'argent change vraiment de main (rejet, règlement
-- d'un rejet, chèque émis = paiement du fournisseur). Montants en centimes,
-- dates 'YYYY-MM-DD'. Statuts et passages permis : TRANSITIONS dans
-- _cheques.js ; tout autre passage est refusé (409) par le serveur.
CREATE TABLE IF NOT EXISTS cheques (
  merchant      TEXT NOT NULL,
  id            TEXT NOT NULL,
  idem_key      TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'cheque' CHECK (kind IN ('cheque', 'lcn')),
  direction     TEXT NOT NULL CHECK (direction IN ('received', 'issued')),
  amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
  number        TEXT NOT NULL DEFAULT '',
  -- banque de remise (où le commerçant dépose ou d'où il paie) ; la banque
  -- tirée, imprimée sur le chèque, est drawer_bank.
  bank          TEXT NOT NULL DEFAULT '',
  drawer_name   TEXT NOT NULL DEFAULT '',
  drawer_bank   TEXT NOT NULL DEFAULT '',
  reception_date TEXT NOT NULL,
  due_date      TEXT,
  deposit_date  TEXT,
  settle_date   TEXT,
  deposit_slip  TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL CHECK (status IN ('received', 'deposited', 'collected', 'rejected', 'in_litigation', 'replaced', 'cancelled', 'issued', 'debited')),
  party_type    TEXT NOT NULL DEFAULT '' CHECK (party_type IN ('', 'customer', 'supplier')),
  party_id      TEXT NOT NULL DEFAULT '',
  party_name    TEXT NOT NULL DEFAULT '',
  photo_ref     TEXT NOT NULL DEFAULT '',
  note          TEXT NOT NULL DEFAULT '',
  source        TEXT NOT NULL DEFAULT 'dashboard',
  -- 1 tant qu'un rejet a remis la somme au compte du tiers sans qu'elle soit
  -- encore réglée (encaissement après représentation, autre moyen).
  debt_open     INTEGER NOT NULL DEFAULT 0,
  version       INTEGER NOT NULL DEFAULT 1,
  created_by    TEXT NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  PRIMARY KEY (merchant, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cheques_idem ON cheques (merchant, idem_key);
CREATE INDEX IF NOT EXISTS idx_cheques_status_due ON cheques (merchant, status, due_date);
CREATE INDEX IF NOT EXISTS idx_cheques_party ON cheques (merchant, party_type, party_id);
CREATE INDEX IF NOT EXISTS idx_cheques_slip ON cheques (merchant, deposit_slip);

-- Ce qu'un chèque règle : une ou plusieurs ventes, lignes du grand livre ou
-- bons de commande (un chèque peut couvrir plusieurs tickets).
CREATE TABLE IF NOT EXISTS cheque_links (
  merchant      TEXT NOT NULL,
  cheque_id     TEXT NOT NULL,
  link_type     TEXT NOT NULL CHECK (link_type IN ('sale', 'ledger', 'purchase_order')),
  link_id       TEXT NOT NULL,
  amount_cents  INTEGER,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (merchant, cheque_id, link_type, link_id)
);
CREATE INDEX IF NOT EXISTS idx_cheque_links_target ON cheque_links (merchant, link_type, link_id);

-- Historique en ajout seul : qui a bougé le chèque, de quel statut à quel
-- statut, quand et pourquoi. request_id = la clé du geste envoyée par
-- l'appareil (un double appui ou une requête rejouée retombe sur la même
-- ligne). ledger_entry_id = la ligne du grand livre que ce geste a écrite.
CREATE TABLE IF NOT EXISTS cheque_history (
  merchant        TEXT NOT NULL,
  id              TEXT NOT NULL,
  cheque_id       TEXT NOT NULL,
  request_id      TEXT NOT NULL,
  action          TEXT NOT NULL CHECK (action IN ('create', 'move', 'edit')),
  from_status     TEXT NOT NULL DEFAULT '',
  to_status       TEXT NOT NULL,
  event_date      TEXT NOT NULL,
  reason          TEXT NOT NULL DEFAULT '',
  detail          TEXT NOT NULL DEFAULT '',
  ledger_entry_id TEXT,
  actor           TEXT NOT NULL DEFAULT '',
  at              INTEGER NOT NULL,
  PRIMARY KEY (merchant, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cheque_history_request ON cheque_history (merchant, request_id);
CREATE INDEX IF NOT EXISTS idx_cheque_history_cheque ON cheque_history (merchant, cheque_id, at);

-- Accords du patron (functions/api/_owner-approvals.js, 25 nov. 2026). Une
-- sortie d'espèces ou une annulation devient une demande que le patron accepte
-- ou refuse depuis son téléphone ; rien ne bouge avant son accord, un refus
-- reste au journal. La route crée aussi ces tables à la première utilisation.
CREATE TABLE IF NOT EXISTS owner_approvals (
  id TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  kind TEXT NOT NULL,                     -- cash-out | void-sent | cancel-sale
  ref TEXT NOT NULL DEFAULT '',           -- la vente ou la ligne visée
  label TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  requested_by TEXT NOT NULL DEFAULT '',
  requested_by_id TEXT NOT NULL DEFAULT '',
  terminal TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | granted | used | refused | withdrawn | expired
  created_ts INTEGER NOT NULL,
  decided_ts INTEGER,
  decided_by TEXT NOT NULL DEFAULT '',
  granted_ts INTEGER,
  used_ts INTEGER
);
CREATE INDEX IF NOT EXISTS idx_owner_approvals_merchant ON owner_approvals (merchant, created_ts);
CREATE TABLE IF NOT EXISTS owner_approval_settings (
  merchant TEXT PRIMARY KEY,
  cash_out INTEGER NOT NULL DEFAULT 0,
  cancel INTEGER NOT NULL DEFAULT 0,
  manager_fallback INTEGER NOT NULL DEFAULT 1,
  min_cents INTEGER NOT NULL DEFAULT 0,
  updated_ts INTEGER NOT NULL DEFAULT 0
);
-- Les téléphones du patron qui reçoivent les demandes : une table à part, car
-- push_tokens ne garde qu'un rôle par jeton (le point du matin y vit déjà).
CREATE TABLE IF NOT EXISTS owner_approval_devices (
  merchant TEXT NOT NULL,
  token TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, token)
);
-- Cartes Wallet (Apple / Google / web) des clients d'un commerce
-- (functions/api/wallet/, docs/superpowers/specs/2026-11-27-wallet-loyalty-card-design.md).
-- serial : l'identifiant public de la carte ; auth_token : le secret qu'Apple
-- renvoie en « ApplePass <jeton> » ; last_balance : la dernière vue poussée, pour
-- ne pousser qu'un vrai changement de solde.
CREATE TABLE IF NOT EXISTS wallet_cards (
  serial TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  client_id TEXT NOT NULL,
  auth_token TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'web',
  created_ts INTEGER NOT NULL,
  updated_ts INTEGER NOT NULL,
  last_balance TEXT NOT NULL DEFAULT '',
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_wallet_cards_client ON wallet_cards (merchant, client_id);
-- Les iPhone qui portent une carte : un jeton APNs par appareil et par carte.
CREATE TABLE IF NOT EXISTS wallet_devices (
  device_id TEXT NOT NULL,
  serial TEXT NOT NULL,
  push_token TEXT NOT NULL,
  created_ts INTEGER NOT NULL,
  PRIMARY KEY (device_id, serial)
);
CREATE INDEX IF NOT EXISTS idx_wallet_devices_serial ON wallet_devices (serial);
-- Un ticket de caisse ne crédite qu'une carte, une seule fois (QR du reçu).
CREATE TABLE IF NOT EXISTS wallet_claims (
  merchant TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  claimed_ts INTEGER NOT NULL,
  PRIMARY KEY (merchant, sale_id)
);
-- QR affiché par la caisse pour remettre sa carte à un client déjà connu :
-- usage unique, dix minutes.
CREATE TABLE IF NOT EXISTS wallet_tokens (
  token TEXT PRIMARY KEY,
  merchant TEXT NOT NULL,
  client_id TEXT NOT NULL,
  expires_ts INTEGER NOT NULL
);

-- ═══════════════════════════════════════════════════════════════════════════
-- CLÉS PRIMAIRES TEXTE : jamais NULL
-- ═══════════════════════════════════════════════════════════════════════════
-- SQLite laisse une clé primaire TEXT (table à rowid) recevoir NULL, et plusieurs
-- fois : une ligne que personne ne peut plus adresser. Ajouter NOT NULL demande de
-- reconstruire la table ; ces déclencheurs refusent la même chose sans toucher
-- aux lignes existantes (migrations/0046_pk_not_null_guards.sql). Une table
-- nouvelle écrit `id TEXT PRIMARY KEY NOT NULL` (tools/d1-key-guard-test.mjs).
CREATE TRIGGER IF NOT EXISTS account_totp_pk_not_null BEFORE INSERT ON account_totp WHEN NEW.account_id IS NULL BEGIN SELECT RAISE(ABORT, 'account_totp.account_id NULL'); END;
CREATE TRIGGER IF NOT EXISTS accountant_access_pk_not_null BEFORE INSERT ON accountant_access WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'accountant_access.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS accounting_documents_pk_not_null BEFORE INSERT ON accounting_documents WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'accounting_documents.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS accounting_entries_pk_not_null BEFORE INSERT ON accounting_entries WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'accounting_entries.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS accounts_pk_not_null BEFORE INSERT ON accounts WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'accounts.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS agent_audit_pk_not_null BEFORE INSERT ON agent_audit WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'agent_audit.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS agent_keys_pk_not_null BEFORE INSERT ON agent_keys WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'agent_keys.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS agent_oauth_clients_pk_not_null BEFORE INSERT ON agent_oauth_clients WHEN NEW.client_id IS NULL BEGIN SELECT RAISE(ABORT, 'agent_oauth_clients.client_id NULL'); END;
CREATE TRIGGER IF NOT EXISTS agent_oauth_codes_pk_not_null BEFORE INSERT ON agent_oauth_codes WHEN NEW.code_hash IS NULL BEGIN SELECT RAISE(ABORT, 'agent_oauth_codes.code_hash NULL'); END;
CREATE TRIGGER IF NOT EXISTS cash_session_events_pk_not_null BEFORE INSERT ON cash_session_events WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'cash_session_events.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS catalogs_pk_not_null BEFORE INSERT ON catalogs WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'catalogs.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS channel_links_pk_not_null BEFORE INSERT ON channel_links WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'channel_links.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS client_errors_pk_not_null BEFORE INSERT ON client_errors WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'client_errors.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS client_sync_sequences_pk_not_null BEFORE INSERT ON client_sync_sequences WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'client_sync_sequences.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS cost_stock_snapshots_pk_not_null BEFORE INSERT ON cost_stock_snapshots WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'cost_stock_snapshots.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS cost_targets_pk_not_null BEFORE INSERT ON cost_targets WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'cost_targets.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS credit_settings_pk_not_null BEFORE INSERT ON credit_settings WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'credit_settings.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS demo_requests_pk_not_null BEFORE INSERT ON demo_requests WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'demo_requests.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS device_alerts_pk_not_null BEFORE INSERT ON device_alerts WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'device_alerts.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS directory_listings_pk_not_null BEFORE INSERT ON directory_listings WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'directory_listings.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS directory_requests_pk_not_null BEFORE INSERT ON directory_requests WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'directory_requests.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS game_scores_pk_not_null BEFORE INSERT ON game_scores WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'game_scores.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS glovo_orders_pk_not_null BEFORE INSERT ON glovo_orders WHEN NEW.order_id IS NULL BEGIN SELECT RAISE(ABORT, 'glovo_orders.order_id NULL'); END;
CREATE TRIGGER IF NOT EXISTS glovo_stores_pk_not_null BEFORE INSERT ON glovo_stores WHEN NEW.store_id IS NULL BEGIN SELECT RAISE(ABORT, 'glovo_stores.store_id NULL'); END;
CREATE TRIGGER IF NOT EXISTS inventory_counts_pk_not_null BEFORE INSERT ON inventory_counts WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'inventory_counts.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS inventory_movements_pk_not_null BEFORE INSERT ON inventory_movements WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'inventory_movements.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS inventory_sync_sequences_pk_not_null BEFORE INSERT ON inventory_sync_sequences WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'inventory_sync_sequences.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS invoice_docs_pk_not_null BEFORE INSERT ON invoice_docs WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'invoice_docs.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS invoice_payments_pk_not_null BEFORE INSERT ON invoice_payments WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'invoice_payments.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS kitchen_voids_pk_not_null BEFORE INSERT ON kitchen_voids WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'kitchen_voids.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS kiwi_ticket_followups_pk_not_null BEFORE INSERT ON kiwi_ticket_followups WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'kiwi_ticket_followups.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS kiwi_ticket_images_pk_not_null BEFORE INSERT ON kiwi_ticket_images WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'kiwi_ticket_images.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS menus_pk_not_null BEFORE INSERT ON menus WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'menus.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS merchant_config_pk_not_null BEFORE INSERT ON merchant_config WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'merchant_config.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS money_ledger_pk_not_null BEFORE INSERT ON money_ledger WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'money_ledger.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS notification_deliveries_pk_not_null BEFORE INSERT ON notification_deliveries WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'notification_deliveries.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS operational_commands_pk_not_null BEFORE INSERT ON operational_commands WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'operational_commands.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS operational_events_pk_not_null BEFORE INSERT ON operational_events WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'operational_events.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS operator_notes_pk_not_null BEFORE INSERT ON operator_notes WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'operator_notes.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS operator_task_events_pk_not_null BEFORE INSERT ON operator_task_events WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'operator_task_events.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS operator_tasks_pk_not_null BEFORE INSERT ON operator_tasks WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'operator_tasks.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS operators_pk_not_null BEFORE INSERT ON operators WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'operators.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS order_desk_pk_not_null BEFORE INSERT ON order_desk WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'order_desk.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS order_following_pk_not_null BEFORE INSERT ON order_following WHEN NEW.order_id IS NULL BEGIN SELECT RAISE(ABORT, 'order_following.order_id NULL'); END;
CREATE TRIGGER IF NOT EXISTS orders_pk_not_null BEFORE INSERT ON orders WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'orders.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS origin_handoffs_pk_not_null BEFORE INSERT ON origin_handoffs WHEN NEW.token_hash IS NULL BEGIN SELECT RAISE(ABORT, 'origin_handoffs.token_hash NULL'); END;
CREATE TRIGGER IF NOT EXISTS owner_approval_settings_pk_not_null BEFORE INSERT ON owner_approval_settings WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'owner_approval_settings.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS owner_approvals_pk_not_null BEFORE INSERT ON owner_approvals WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'owner_approvals.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS ozon_accounts_pk_not_null BEFORE INSERT ON ozon_accounts WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'ozon_accounts.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS pair_attempts_pk_not_null BEFORE INSERT ON pair_attempts WHEN NEW.ip IS NULL BEGIN SELECT RAISE(ABORT, 'pair_attempts.ip NULL'); END;
CREATE TRIGGER IF NOT EXISTS payment_refunds_pk_not_null BEFORE INSERT ON payment_refunds WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'payment_refunds.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS payslips_pk_not_null BEFORE INSERT ON payslips WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'payslips.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS print_bridges_pk_not_null BEFORE INSERT ON print_bridges WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'print_bridges.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS print_jobs_pk_not_null BEFORE INSERT ON print_jobs WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'print_jobs.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS purchase_order_lines_pk_not_null BEFORE INSERT ON purchase_order_lines WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'purchase_order_lines.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS purchase_orders_pk_not_null BEFORE INSERT ON purchase_orders WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'purchase_orders.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS reset_tokens_pk_not_null BEFORE INSERT ON reset_tokens WHEN NEW.selector IS NULL BEGIN SELECT RAISE(ABORT, 'reset_tokens.selector NULL'); END;
CREATE TRIGGER IF NOT EXISTS sale_void_history_pk_not_null BEFORE INSERT ON sale_void_history WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'sale_void_history.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS sales_pk_not_null BEFORE INSERT ON sales WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'sales.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS session_locks_pk_not_null BEFORE INSERT ON session_locks WHEN NEW.sid IS NULL BEGIN SELECT RAISE(ABORT, 'session_locks.sid NULL'); END;
CREATE TRIGGER IF NOT EXISTS session_revocations_pk_not_null BEFORE INSERT ON session_revocations WHEN NEW.sid IS NULL BEGIN SELECT RAISE(ABORT, 'session_revocations.sid NULL'); END;
CREATE TRIGGER IF NOT EXISTS session_tiers_pk_not_null BEFORE INSERT ON session_tiers WHEN NEW.sid IS NULL BEGIN SELECT RAISE(ABORT, 'session_tiers.sid NULL'); END;
CREATE TRIGGER IF NOT EXISTS shopify_connections_pk_not_null BEFORE INSERT ON shopify_connections WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'shopify_connections.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS shopify_oauth_states_pk_not_null BEFORE INSERT ON shopify_oauth_states WHEN NEW.state_hash IS NULL BEGIN SELECT RAISE(ABORT, 'shopify_oauth_states.state_hash NULL'); END;
CREATE TRIGGER IF NOT EXISTS shopify_sync_outbox_pk_not_null BEFORE INSERT ON shopify_sync_outbox WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'shopify_sync_outbox.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS staff_permission_settings_pk_not_null BEFORE INSERT ON staff_permission_settings WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'staff_permission_settings.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS staff_pins_pk_not_null BEFORE INSERT ON staff_pins WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'staff_pins.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS store_credit_events_pk_not_null BEFORE INSERT ON store_credit_events WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'store_credit_events.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS store_credits_pk_not_null BEFORE INSERT ON store_credits WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'store_credits.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS supplier_ledger_state_pk_not_null BEFORE INSERT ON supplier_ledger_state WHEN NEW.merchant IS NULL BEGIN SELECT RAISE(ABORT, 'supplier_ledger_state.merchant NULL'); END;
CREATE TRIGGER IF NOT EXISTS support_article_versions_pk_not_null BEFORE INSERT ON support_article_versions WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'support_article_versions.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS support_articles_pk_not_null BEFORE INSERT ON support_articles WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'support_articles.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS support_attachments_pk_not_null BEFORE INSERT ON support_attachments WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'support_attachments.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS support_feedback_pk_not_null BEFORE INSERT ON support_feedback WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'support_feedback.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS support_messages_pk_not_null BEFORE INSERT ON support_messages WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'support_messages.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS support_searches_pk_not_null BEFORE INSERT ON support_searches WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'support_searches.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS support_tickets_pk_not_null BEFORE INSERT ON support_tickets WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'support_tickets.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS table_sessions_pk_not_null BEFORE INSERT ON table_sessions WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'table_sessions.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS table_transfers_pk_not_null BEFORE INSERT ON table_transfers WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'table_transfers.id NULL'); END;
CREATE TRIGGER IF NOT EXISTS wallet_cards_pk_not_null BEFORE INSERT ON wallet_cards WHEN NEW.serial IS NULL BEGIN SELECT RAISE(ABORT, 'wallet_cards.serial NULL'); END;
CREATE TRIGGER IF NOT EXISTS wallet_tokens_pk_not_null BEFORE INSERT ON wallet_tokens WHEN NEW.token IS NULL BEGIN SELECT RAISE(ABORT, 'wallet_tokens.token NULL'); END;
CREATE TRIGGER IF NOT EXISTS web_orders_pk_not_null BEFORE INSERT ON web_orders WHEN NEW.id IS NULL BEGIN SELECT RAISE(ABORT, 'web_orders.id NULL'); END;
