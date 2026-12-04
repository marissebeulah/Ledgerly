-- Stores: one GCash wallet shared by an owner and the cashiers they invite.
-- Every existing account becomes the owner of its own store, and the store
-- takes the same id as the user so existing wallets and ledgers map 1:1.

CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '',
  owner_user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO stores (id, name, owner_user_id, created_at)
SELECT id, name, id, created_at FROM users;

ALTER TABLE users ADD COLUMN store_id INTEGER;
UPDATE users SET store_id = id, role = 'owner';
CREATE INDEX IF NOT EXISTS users_store_id ON users(store_id);

-- Re-key the wallet from the user to the store.
CREATE TABLE gcash_wallets_by_store (
  store_id INTEGER PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  qr_data TEXT NOT NULL DEFAULT '',
  balance_cents INTEGER NOT NULL DEFAULT 0,
  balance_synced_at TEXT,
  fee_rules TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
);

INSERT INTO gcash_wallets_by_store
  (store_id, display_name, mobile, qr_data, balance_cents, balance_synced_at, fee_rules, created_at, updated_at)
SELECT user_id, display_name, mobile, qr_data, balance_cents, balance_synced_at, fee_rules, created_at, updated_at
FROM gcash_wallets
WHERE user_id IN (SELECT id FROM stores);

-- Stores whose owner never had a wallet row still get one.
INSERT INTO gcash_wallets_by_store (store_id)
SELECT id FROM stores WHERE id NOT IN (SELECT store_id FROM gcash_wallets_by_store);

DROP TABLE gcash_wallets;
ALTER TABLE gcash_wallets_by_store RENAME TO gcash_wallets;

-- Transactions: store, GCash receipt reference, cash movement, shift, offline
-- idempotency key, and void audit trail.
ALTER TABLE transactions ADD COLUMN store_id INTEGER;
ALTER TABLE transactions ADD COLUMN gcash_reference TEXT NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN cash_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN shift_id INTEGER;
ALTER TABLE transactions ADD COLUMN client_id TEXT NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN voided_at TEXT;
ALTER TABLE transactions ADD COLUMN voided_by INTEGER;
ALTER TABLE transactions ADD COLUMN void_reason TEXT NOT NULL DEFAULT '';

UPDATE transactions SET store_id = user_id;
-- Cash into the drawer is positive (cash-in: amount + fee), cash handed out is
-- negative (cash-out: amount - fee).
UPDATE transactions SET cash_cents = CASE
  WHEN type = 'in' THEN amount_cents + fee_cents
  ELSE -(amount_cents - fee_cents)
END;

CREATE INDEX IF NOT EXISTS transactions_store_created ON transactions(store_id, created_at);
CREATE INDEX IF NOT EXISTS transactions_shift ON transactions(shift_id);
-- A GCash receipt can be recorded once per store (a voided record frees it).
CREATE UNIQUE INDEX IF NOT EXISTS transactions_store_gcash_ref
  ON transactions(store_id, gcash_reference) WHERE gcash_reference != '' AND voided_at IS NULL;
-- An offline-queued record is stored once, however many times it is retried.
CREATE UNIQUE INDEX IF NOT EXISTS transactions_store_client_id
  ON transactions(store_id, client_id) WHERE client_id != '';

-- Cash drawer shifts: opening float, expected cash at close, counted cash.
CREATE TABLE IF NOT EXISTS shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  opened_at TEXT NOT NULL DEFAULT (datetime('now')),
  opening_cash_cents INTEGER NOT NULL,
  closed_at TEXT,
  expected_cash_cents INTEGER,
  counted_cash_cents INTEGER,
  note TEXT NOT NULL DEFAULT '',
  FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS shifts_one_open_per_user ON shifts(user_id) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS shifts_store_opened ON shifts(store_id, opened_at);

-- One-time invite codes an owner gives a cashier to join the store.
CREATE TABLE IF NOT EXISTS store_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_by INTEGER,
  FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS store_invites_store ON store_invites(store_id);
