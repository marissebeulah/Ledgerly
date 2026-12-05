-- Subscriptions, confirmed emails, password reset, and the platform admin.
--
-- Every store runs on a plan. A new store starts a free trial (the Worker sets
-- trial_ends_at when it creates the store). Stores that existed before
-- subscriptions get free access ('comp') until the admin changes them, so
-- nobody already using Ledgerly is locked out by this migration.
ALTER TABLE stores ADD COLUMN plan TEXT NOT NULL DEFAULT 'trial'
  CHECK (plan IN ('trial', 'monthly', 'annual', 'lifetime', 'comp'));
ALTER TABLE stores ADD COLUMN trial_ends_at TEXT;
ALTER TABLE stores ADD COLUMN paid_until TEXT;
ALTER TABLE stores ADD COLUMN suspended_at TEXT;
ALTER TABLE stores ADD COLUMN suspended_reason TEXT NOT NULL DEFAULT '';
UPDATE stores SET plan = 'comp';

-- Payments the admin records. They are the platform's own sales records, so
-- they keep the store's name and owner email as they were when paid and stay
-- when a store is deleted (no foreign key to stores).
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL,
  store_name TEXT NOT NULL DEFAULT '',
  owner_email TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL CHECK (plan IN ('monthly', 'annual', 'lifetime')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  method TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  access_until TEXT,
  recorded_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS payments_store ON payments(store_id, id);

-- One live code per user and purpose: 'verify' confirms the email address at
-- sign-up, 'reset' sets a new password. Only a hash of the code is stored.
CREATE TABLE IF NOT EXISTS email_codes (
  user_id INTEGER NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, purpose),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Accounts that finished sign-up before email confirmation existed count as
-- confirmed; a password reset confirms the address again anyway.
ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
UPDATE users SET email_verified = 1 WHERE totp_enabled = 1;

-- The person who runs Ledgerly itself (not a store owner). Set by hand:
--   UPDATE users SET platform_admin = 1 WHERE email = '...';
ALTER TABLE users ADD COLUMN platform_admin INTEGER NOT NULL DEFAULT 0;

-- Settings the admin edits in the app: payment instructions, support contact,
-- business name.
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
